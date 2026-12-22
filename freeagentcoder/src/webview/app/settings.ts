import { compactNumber, formatAgo, formatDate, formatDuration, formatLatency, formatUsd, fullNumber } from '../../shared/format';
import { detectProvider, FREE_KEYS, KEY_STEPS, KEYS_CHECKED, NOT_FREE_KEYS, RECOMMENDED_SETUP, SHARED_KEY_WARNING } from '../../shared/keyFormat';
import type {
    PlansView,
    CapacityWindow,
    ConfigKey,
    ConfigView,
    HealthEntry,
    HealthStatus,
    KeyView,
    LessonView,
    LogEntry,
    LogKind,
    McpCatalogView,
    PermissionMode,
    ProviderView,
    QuotaWindow,
    RoleHealth,
    SettingsSection,
    SettingsView,
    ToWebview,
    UsageCounts,
} from '../../shared/protocol';
import { crocsLine, crocsLink } from './crocs';
import { button, fill, h, handleContentClick, iconButton, send } from './dom';
import { byProvider, healthSummary, keepTogether, lastTryFailed, plainError, type ProviderHealth, type ProviderState } from './healthView';
import { icon, type IconName } from './icons';
import { keyAdvice } from './keyAdvice';
import { ALWAYS_ASKS, MODES } from './modes';
import { groupOf, NAV_GROUPS, TABS, tabOf } from './settingsNav';

type Msg<T extends ToWebview['type']> = Extract<ToWebview, { type: T }>;

/** The features each Behaviour page shows (the rest of a page is the VS Code settings with that page's name). */
const AGENT_FEATURES = new Set<string>(['autoRecovery']);
const QUALITY_FEATURES = new Set<string>(['seniorMode', 'codeSearch', 'readAttachments', 'localOcr', 'learning']);

/** The token limit's choices; a value set by hand in settings.json is offered too. */
const TOKEN_LIMITS = [250_000, 500_000, 1_000_000, 2_000_000, 5_000_000];

const DESCRIPTIONS: Record<SettingsSection, string> = {
    learning: 'What FreeAgentCoder has learned from your tasks on this computer, and whether it is getting better at them.',
    plans: 'What is free, and what the paid tier offers when your free limits run out.',
    overview: "Prompts left today, and this project's status.",
    agent: 'How it works through a task: what it does without asking, and what happens when limits run out.',
    quality: 'What it does to get the work right: checks, helpers and learning. Each one can be turned off.',
    desktop: 'Fyx on this computer, and how you hear about a task while you are in another app.',
    keys: 'One key from each provider: when one is busy or used up for the day, the next takes over.',
    mcp: 'Services the agent can use as it works: GitHub issues, a Supabase database, Vercel deploys, current docs, a real browser. Each starts only when a task uses it.',
    usage: 'Counted on this machine from every provider response, with advice on how many keys you need.',
    health: 'Each job FreeAgentCoder gives to its own models, and whether every key and model serving it is working right now.',
    history: 'Reopen, search and delete your past conversations.',
    model: 'How each request picks a model.',
    permissions: 'What FreeAgentCoder may do without asking first.',
    logs: 'Errors on this computer, and what FreeAgentCoder did about each one.',
};

function tokens(counts: UsageCounts): number {
    return counts.inputTokens + counts.outputTokens;
}

function statusText(key: KeyView): string {
    switch (key.status) {
        case 'active':
            return key.lastUsedAt ? `Active · used ${formatAgo(key.lastUsedAt)}` : 'Active · verified';
        case 'unverified':
            return 'Not used yet';
        case 'cooldown':
            return `Rate-limited${key.statusDetail ? ` · ${key.statusDetail.toLowerCase()}` : ''}`;
        case 'invalid':
            return 'Invalid key';
        case 'disabled':
            return 'Disabled';
    }
}

function tightest(windows: QuotaWindow[]): QuotaWindow | undefined {
    return [...windows].sort((a, b) => a.remaining / a.limit - b.remaining / b.limit)[0];
}

function bar(fraction: number): HTMLElement {
    const fill = h('div', { class: 'bar-fill' });
    fill.style.width = `${Math.max(2, Math.min(100, fraction * 100))}%`;
    return h('div', { class: 'bar' }, fill);
}

function quotaBar(window: QuotaWindow, compact: boolean): HTMLElement {
    const fraction = window.remaining / window.limit;
    const tone = fraction <= 0.1 ? 'bad' : fraction <= 0.3 ? 'warn' : 'ok';
    const now = Date.now();
    const reset = window.resetAt ? (window.resetAt > now ? `resets in ${formatDuration(window.resetAt - now)}` : 'has reset since') : '';
    const name = `${window.dimension.charAt(0).toUpperCase()}${window.dimension.slice(1)}${window.period ? ` per ${window.period}` : ''}`;
    return h(
        'div',
        { class: `quota ${tone}${compact ? ' compact' : ''}` },
        h(
            'div',
            { class: 'quota-line' },
            h('span', { text: name }),
            h('span', { class: 'muted', text: `${compactNumber(window.remaining)} of ${compactNumber(window.limit)} left${reset ? ` · ${reset}` : ''}` }),
        ),
        bar(fraction),
    );
}

function capacityBar(window: CapacityWindow, usableKeys: number): HTMLElement {
    const fraction = window.limit ? window.used / window.limit : 0;
    const tone = fraction >= 0.9 ? 'bad' : fraction >= 0.7 ? 'warn' : 'ok';
    const now = Date.now();
    const reset = window.resetAt && window.resetAt > now ? ` · resets in ${formatDuration(window.resetAt - now)}` : '';
    const coverage = window.reportingKeys < usableKeys ? ` · ${window.reportingKeys} of ${usableKeys} keys report it` : '';
    return h(
        'div',
        { class: `quota ${tone}` },
        h(
            'div',
            { class: 'quota-line' },
            h('span', { text: window.name }),
            h('span', { class: 'muted', text: `${compactNumber(window.used)} of ${compactNumber(window.limit)} used${reset}${coverage}` }),
        ),
        bar(fraction),
    );
}

function usageTable(rows: [string, UsageCounts][]): HTMLElement {
    return h(
        'table',
        { class: 'usage-table' },
        h('thead', {}, h('tr', {}, h('th', { text: '' }), h('th', { text: 'Requests' }), h('th', { text: 'Input' }), h('th', { text: 'Output' }))),
        h(
            'tbody',
            {},
            ...rows.map(([label, c]) =>
                h(
                    'tr',
                    {},
                    h('td', { text: label }),
                    h('td', { text: `${fullNumber(c.requests)}${c.errors ? ` (${c.errors} failed)` : ''}` }),
                    h('td', { text: compactNumber(c.inputTokens) }),
                    h('td', { text: compactNumber(c.outputTokens) }),
                ),
            ),
        ),
    );
}

function field(label: string, control: HTMLElement, hint?: string): HTMLElement {
    return h('label', { class: 'field' }, h('span', { class: 'field-label', text: label }), control, hint ? h('span', { class: 'field-hint', text: hint }) : null);
}

function radioCard(selected: boolean, iconName: IconName, title: string, description: string, onSelect: () => void, extra?: HTMLElement | null): HTMLElement {
    const card = h(
        'div',
        { class: `radio-card${selected ? ' selected' : ''}`, attrs: { role: 'radio', 'aria-checked': String(selected), tabindex: '0' } },
        h('div', { class: 'radio-main' }, h('span', { class: 'radio-dot' }), icon(iconName), h('div', { class: 'radio-text' }, h('strong', { text: title }), h('span', { text: description }))),
        extra ?? null,
    );
    card.addEventListener('click', (event) => {
        if (!(event.target as HTMLElement).closest('select, input, button')) {
            onSelect();
        }
    });
    card.addEventListener('keydown', (event) => {
        if ((event.key === 'Enter' || event.key === ' ') && event.target === card) {
            event.preventDefault();
            onSelect();
        }
    });
    return card;
}

function switchRow(label: string, on: boolean, description: string, onChange: (on: boolean) => void): HTMLElement {
    const toggle = h('button', { class: `switch${on ? ' on' : ''}`, attrs: { type: 'button', role: 'switch', 'aria-checked': String(on), 'aria-label': label } }, h('span', { class: 'switch-knob' }));
    toggle.addEventListener('click', () => onChange(!on));
    return h('div', { class: 'switch-row' }, h('div', { class: 'switch-text' }, h('strong', { text: label }), h('span', { class: 'muted small', text: description })), toggle);
}

/** A token count in words for the limit's choices: "500K tokens", "1M tokens". */
function tokenWords(value: number): string {
    return value >= 1_000_000 ? `${Number((value / 1_000_000).toFixed(1))}M tokens` : `${Math.round(value / 1_000)}K tokens`;
}

/**
 * One VS Code setting in the panel: a switch for a yes/no, a choice for the token limit. `onChange` sends it; the host
 * checks the key against its list before writing.
 */
function configRow(view: ConfigView, onChange: (value: boolean | number) => void): HTMLElement {
    if (typeof view.value === 'boolean') {
        return switchRow(view.label, view.value, view.description, (on) => onChange(on));
    }
    const current = view.value;
    const choices = [...new Set([0, ...TOKEN_LIMITS, current])].sort((a, b) => (a === 0 ? 1 : b === 0 ? -1 : a - b));
    const select = h('select', { class: 'input config-select', attrs: { 'aria-label': view.label } });
    for (const value of choices) {
        const words = value === 0 ? 'No limit' : tokenWords(value);
        const option = h('option', { text: value === view.fallback ? `${words} (default)` : words, attrs: { value: String(value) } });
        option.selected = value === current;
        select.append(option);
    }
    select.addEventListener('change', () => onChange(Number(select.value)));
    return h('div', { class: 'switch-row config-row' }, h('div', { class: 'switch-text' }, h('strong', { text: view.label }), h('span', { class: 'muted small', text: view.description })), select);
}

function trustCard(): HTMLElement {
    return h(
        'div',
        { class: 'trust-card' },
        icon('lock'),
        h(
            'div',
            {},
            h('strong', { text: 'Your API keys stay on this device' }),
            h('span', {
                text: "They're stored encrypted in VS Code Secret Storage (your operating system's keychain), never uploaded to FreeAgentCoder or anyone else, and sent only to the provider each key belongs to when you run a task. ",
            }),
            crocsLink(),
        ),
    );
}

function suggestionCard(s: SettingsView['suggestions'][number], onAddKey: (provider?: string) => void): HTMLElement {
    return h(
        'div',
        { class: `suggestion-card ${s.level}` },
        icon(s.level === 'warn' ? 'alert' : 'bulb'),
        h('div', { class: 'suggestion-text' }, h('strong', { text: s.title }), h('span', { text: s.detail })),
        s.action === 'addKey' ? button('Add key', 'secondary small', () => onAddKey(s.provider), 'plus') : null,
    );
}

/**
 * Beside the link to get a key: one key from each provider, and why. Said calmly, as information (the owner, 17 Dec: a
 * yellow warning twice on one page felt alarming). Provider terms, read 17 Dec: Google limits free use by project and
 * restricts several run as one; OpenRouter, Cohere and DeepSeek forbid extra accounts.
 */
export function oneKeyNote(): HTMLElement {
    return h(
        'div',
        { class: 'one-key-note' },
        icon('info'),
        h(
            'div',
            {},
            h('strong', { text: 'One key from each provider is all you need.' }),
            h('span', { text: " A second key from the same provider shares its limit, and providers don't allow extra accounts to get around their limits." }),
        ),
    );
}

function usableProviders(data: SettingsView): Set<string> {
    return new Set(data.keys.filter((k) => k.enabled && k.status !== 'invalid').map((k) => k.provider));
}

export function setupCount(data: SettingsView): number {
    const have = usableProviders(data);
    return RECOMMENDED_SETUP.filter(({ id }) => have.has(id)).length;
}

/**
 * Which providers give free keys and which need billing, as a quiet reference: a short table, each provider on its own
 * line, and when it was checked (the owner, 17 Dec: the old ticks and crosses in green and orange capitals read like an
 * old website; this is a guide sheet for Settings, not what greets someone).
 */
export function freeKeysCard(): HTMLElement {
    const rows = (items: { name: string; note: string }[], free: boolean) =>
        h('ul', { class: `keys-table${free ? ' free' : ''}` }, ...items.map((k) => h('li', {}, h('i', { class: 'keys-dot' }), h('strong', { text: k.name }), h('span', { text: k.note }))));
    return h(
        'div',
        { class: 'card free-keys' },
        h('div', { class: 'card-head' }, icon('key'), h('span', { class: 'card-title', text: 'Which providers are free' }), h('span', { class: 'keys-checked', text: `Checked ${KEYS_CHECKED}` })),
        h(
            'div',
            { class: 'card-body' },
            h('p', { class: 'keys-label', text: 'Free, no card' }),
            rows(FREE_KEYS, true),
            h('p', { class: 'keys-label', text: 'Need billing first' }),
            rows(NOT_FREE_KEYS, false),
            h('p', { class: 'keys-foot' }, icon('info'), h('span', { text: SHARED_KEY_WARNING })),
        ),
    );
}

/** The keys that would help this person most, and why, in their own numbers; none when theirs cover how they work. */
function adviceCard(data: SettingsView, onAdd: (provider: string) => void): HTMLElement | undefined {
    const advice = keyAdvice(data);
    if (!advice.tips.length && !advice.doubled.length) {
        return undefined;
    }
    const rows = advice.tips.flatMap(({ provider: id, why }) => {
        const provider = data.providers.find((p) => p.id === id);
        if (!provider) {
            return [];
        }
        const host = provider.signupUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');
        return [
            h(
                'div',
                { class: 'setup-row' },
                h('span', { class: 'setup-check' }, icon('key')),
                h(
                    'div',
                    { class: 'setup-text' },
                    h('strong', { text: provider.label }),
                    h('span', { class: 'muted', text: why }),
                    h('a', { class: 'setup-link', text: `${host} ↗`, title: `Opens ${provider.signupUrl} in your browser`, attrs: { href: provider.signupUrl, 'data-external': '1' } }),
                ),
                button('Add', 'secondary small', () => onAdd(id), 'plus'),
            ),
        ];
    });
    const names = (ids: string[]) => ids.map((id) => data.providers.find((p) => p.id === id)?.label ?? id).join(' and ');
    return h(
        'div',
        { class: 'card setup-guide' },
        h('div', { class: 'card-head' }, icon('bulb'), h('span', { class: 'card-title', text: rows.length ? 'Keys that would help you most' : 'Your keys' })),
        h(
            'div',
            { class: 'card-body' },
            h('p', { class: 'muted small', text: `${advice.usage}${rows.length ? '' : ' Your keys cover how you work.'}` }),
            rows.length ? h('div', { class: 'setup-rows' }, ...rows) : null,
            advice.doubled.length
                ? h('p', { class: 'muted small', text: `You have more than one ${names(advice.doubled)} key. Keys from one account share its limit, so a key from a provider you don’t have yet adds more.` })
                : null,
        ),
    );
}

export function setupGuide(data: SettingsView, onAdd: (provider: string) => void): HTMLElement | undefined {
    const have = usableProviders(data);
    const count = setupCount(data);
    if (count === RECOMMENDED_SETUP.length) {
        return undefined;
    }
    const rows = RECOMMENDED_SETUP.flatMap(({ id, goodFor }) => {
        const provider = data.providers.find((p) => p.id === id);
        if (!provider) {
            return [];
        }
        const done = have.has(id);
        const host = provider.signupUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');
        return [
            h(
                'div',
                { class: `setup-row${done ? ' done' : ''}` },
                h('span', { class: 'setup-check' }, icon(done ? 'check' : 'key')),
                h(
                    'div',
                    { class: 'setup-text' },
                    h('strong', { text: provider.label }),
                    h('span', { class: 'muted', text: goodFor }),
                    done ? null : h('a', { class: 'setup-link', text: `${host} ↗`, title: `Opens ${provider.signupUrl} in your browser`, attrs: { href: provider.signupUrl, 'data-external': '1' } }),
                ),
                done ? h('span', { class: 'tag free', text: 'ADDED' }) : button('Add', 'secondary small', () => onAdd(id), 'plus'),
            ),
        ];
    });
    return h(
        'div',
        { class: 'card setup-guide' },
        h(
            'div',
            { class: 'card-head' },
            icon('bulb'),
            h('span', { class: 'card-title', text: 'Best free setup: one key from each provider' }),
            h('span', { class: 'setup-progress', text: `${count} of ${RECOMMENDED_SETUP.length}` }),
        ),
        h(
            'div',
            { class: 'card-body' },
            h('p', { class: 'muted small', text: 'Each provider gives you its own free limit, and when one is busy the next takes over. Open a link, sign in, copy the key, then click Add.' }),
            h('div', { class: 'setup-rows' }, ...rows),
        ),
    );
}

const HEALTH_TEXT: Record<HealthStatus, string> = {
    healthy: 'Working',
    untested: 'Not used yet',
    cooldown: 'Rate-limited',
    exhausted: 'Daily limit used',
    failing: 'Failing',
    invalid: 'Key rejected',
    disabled: 'Disabled',
};

const HEALTH_DOT: Record<HealthStatus, string> = {
    healthy: 'active',
    untested: 'unverified',
    cooldown: 'cooldown',
    exhausted: 'cooldown',
    failing: 'invalid',
    invalid: 'invalid',
    disabled: 'disabled',
};

const ROLE_TEXT: Record<RoleHealth['status'], string> = {
    ok: 'Working',
    degraded: 'Working · some keys resting',
    down: 'Not working right now',
    unconfigured: 'Not set up',
};

const ROLE_DOT: Record<RoleHealth['status'], string> = { ok: 'active', degraded: 'cooldown', down: 'invalid', unconfigured: 'disabled' };

function healthEntryRow(entry: HealthEntry): HTMLElement {
    const model = entry.model.split('/').pop() ?? entry.model;
    const stats = entry.calls
        ? `${fullNumber(entry.calls)} request${entry.calls === 1 ? '' : 's'} · ${fullNumber(entry.failures)} failed${
              entry.avgLatencyMs !== undefined ? ` · ${formatLatency(entry.avgLatencyMs)} average` : ''
          }`
        : 'No requests since VS Code started';
    // Usable, but its last request failed: "Working" beside "1 failed" read as a contradiction.
    const retry = entry.status === 'healthy' && lastTryFailed(entry);
    // A limit already says why in its status line; Google's whole quota message under it only repeated it.
    const why = entry.lastError && (retry || entry.status === 'failing' || entry.status === 'invalid');
    return h(
        'div',
        { class: `health-entry ${entry.status}` },
        h('span', { class: `status-dot ${retry ? 'unverified' : HEALTH_DOT[entry.status]}` }),
        h(
            'div',
            { class: 'health-entry-main' },
            h('div', { class: 'health-entry-line' }, h('span', { class: 'health-model', text: model, title: entry.model }), h('span', { class: 'muted', text: entry.keyLabel })),
            h('div', { class: 'muted small', text: entry.statusDetail ? `${entry.statusDetail} · ${stats}` : stats }),
            why
                ? h('div', { class: 'health-error', text: `Last try${entry.lastErrorAt ? ` ${formatAgo(entry.lastErrorAt)}` : ''}: ${plainError(entry.lastError!)}`, title: entry.lastError })
                : null,
        ),
        h('span', { class: `health-pill ${retry ? 'untested' : entry.status}`, text: retry ? 'Ready' : HEALTH_TEXT[entry.status] }),
    );
}

const PROVIDER_TEXT: Record<ProviderState, string> = { working: 'Working', ready: 'Ready', waiting: 'Waiting', failing: 'Failing', rejected: 'Key rejected', off: 'Off' };
const PROVIDER_PILL: Record<ProviderState, HealthStatus> = { working: 'healthy', ready: 'untested', waiting: 'exhausted', failing: 'failing', rejected: 'invalid', off: 'disabled' };
const PROVIDER_DOT: Record<ProviderState, string> = { working: 'active', ready: 'active', waiting: 'cooldown', failing: 'invalid', rejected: 'invalid', off: 'disabled' };

/** One provider serving a job, in a line; its keys and models, one row each, fold out under it. */
function providerRow(line: ProviderHealth, open: boolean, toggled: (open: boolean) => void): HTMLElement {
    const what = [`${line.keys} key${line.keys === 1 ? '' : 's'}`, `${line.models} model${line.models === 1 ? '' : 's'}`].join(' · ');
    const row = h(
        'details',
        { class: `health-provider ${line.state}` },
        h(
            'summary',
            {},
            h('span', { class: `status-dot ${PROVIDER_DOT[line.state]}` }),
            h(
                'span',
                { class: 'health-entry-main' },
                h('span', { class: 'health-entry-line' }, h('strong', { text: line.label }), h('span', { class: 'muted small', text: what })),
                h('span', { class: 'health-provider-detail', text: keepTogether(line.detail) }),
            ),
            h('span', { class: `health-pill ${PROVIDER_PILL[line.state]}`, text: PROVIDER_TEXT[line.state] }),
            icon('chevron', 'health-caret'),
        ),
        h('div', { class: 'health-entries' }, ...line.entries.map(healthEntryRow)),
    );
    (row as HTMLDetailsElement).open = open;
    row.addEventListener('toggle', () => toggled((row as HTMLDetailsElement).open));
    return row;
}

function groupLabel(time: number, now: number): string {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const today = start.getTime();
    if (time >= today) {
        return 'Today';
    }
    if (time >= today - 86_400_000) {
        return 'Yesterday';
    }
    return time >= today - 7 * 86_400_000 ? 'Previous 7 days' : 'Older';
}

function logRow(entry: LogEntry): HTMLElement {
    return h(
        'div',
        { class: `log-row ${entry.recovered ? 'handled' : 'unresolved'}` },
        icon(entry.recovered ? 'check' : 'alert'),
        h(
            'div',
            { class: 'log-main' },
            h(
                'div',
                { class: 'log-head' },
                h('span', { class: 'tag', text: entry.kind === 'agent' ? 'TASK' : entry.kind.toUpperCase() }),
                h('span', { class: 'log-source', text: entry.source }),
                h('span', { class: 'muted', text: `${formatAgo(entry.at)}${entry.count > 1 ? ` · ×${entry.count}` : ''}` }),
            ),
            h('div', { class: 'log-message', text: entry.message, title: entry.message }),
            h('div', { class: 'log-action', text: entry.recovered ? `Handled: ${entry.action ?? 'recovered automatically'}` : `Not recovered${entry.action ? `: ${entry.action}` : ''}` }),
        ),
    );
}

class AddKeyForm {
    readonly el = h('div', { class: 'card add-key', hidden: true });
    private readonly provider = h('select', { class: 'input' });
    private readonly note = h('p', {});
    private readonly steps = h('ol', { class: 'key-steps' });
    private readonly getKey: HTMLButtonElement;
    private readonly name = h('input', { class: 'input', attrs: { type: 'text', placeholder: 'e.g. Personal, College, Work', maxlength: '40' } });
    private readonly secret = h('input', { class: 'input mono', attrs: { type: 'password', placeholder: 'Paste your API key', autocomplete: 'off', spellcheck: 'false' } });
    private readonly detected = h('span', { class: 'detected', hidden: true });
    private readonly error = h('div', { class: 'inline-result bad', hidden: true });
    private readonly reveal: HTMLButtonElement;
    private readonly paste: HTMLButtonElement;
    private readonly save: HTMLButtonElement;
    private providers: ProviderView[] = [];
    private requestId?: string;
    /** Set when the provider was chosen by the user, so pasting a key doesn't override them. */
    private pickedByUser = false;

    constructor() {
        this.reveal = iconButton('eye', 'Show or hide the key', () => {
            const show = this.secret.type === 'password';
            this.secret.type = show ? 'text' : 'password';
            this.reveal.replaceChildren(icon(show ? 'eyeOff' : 'eye'));
        });
        this.paste = iconButton('copy', 'Paste the key you just copied', () => send({ type: 'pasteClipboard' }));
        this.getKey = button('Get a free key', 'primary get-key', () => this.openSignup(), 'external');
        this.save = button('Save key', 'primary', () => this.submit(), 'check');
        this.provider.addEventListener('change', () => {
            this.pickedByUser = true;
            this.describe();
        });
        this.secret.addEventListener('input', () => this.onSecretChanged());
        this.secret.addEventListener('keydown', (event) => {
            if (event.key === 'Enter') {
                this.submit();
            }
        });
        this.el.append(
            h('div', { class: 'card-head' }, icon('key'), h('span', { class: 'card-title', text: 'Add API key' })),
            h(
                'div',
                { class: 'card-body form' },
                field('Provider', this.provider),
                h('div', { class: 'provider-note' }, this.note, this.steps, oneKeyNote(), this.getKey),
                field('Name', this.name, 'So you can tell your keys apart.'),
                field('API key', h('div', { class: 'secret-field' }, this.secret, this.paste, this.reveal), 'Checked with the provider, then stored encrypted on this device.'),
                this.detected,
                h(
                    'div',
                    { class: 'callout' },
                    icon('lock'),
                    h('span', {
                        text: 'Your key stays on this device, encrypted in VS Code Secret Storage. It is never uploaded to FreeAgentCoder or anyone else, and is sent only to this provider when you run a task.',
                    }),
                ),
                this.error,
                h('div', { class: 'form-actions' }, button('Cancel', 'secondary', () => this.close()), this.save),
            ),
        );
    }

    setProviders(providers: ProviderView[]): void {
        const selected = this.provider.value;
        this.providers = providers;
        this.provider.replaceChildren(
            ...providers.map((p) => {
                const option = h('option', { text: `${p.label} — ${p.tag === 'free' ? 'free tier' : p.tag === 'optional' ? 'optional, see the note' : 'paid'}`, attrs: { value: p.id } });
                option.selected = p.id === selected;
                return option;
            }),
        );
        this.describe();
    }

    open(providerId?: string): void {
        this.el.hidden = false;
        if (providerId) {
            this.provider.value = providerId;
            this.pickedByUser = true;
        }
        this.describe();
        this.error.hidden = true;
        (providerId ? this.secret : this.provider).focus();
        this.el.scrollIntoView({ block: 'nearest' });
    }

    /** The clipboard text, after the user pressed Paste. */
    clipboard(text: string): void {
        const key = text.trim();
        if (!key) {
            this.showError('The clipboard is empty. Copy your key from the provider first.');
            return;
        }
        this.secret.value = key;
        this.error.hidden = true;
        this.onSecretChanged();
        this.secret.focus();
    }

    result(message: Msg<'keyResult'>): boolean {
        if (message.requestId !== this.requestId) {
            return false;
        }
        this.requestId = undefined;
        this.setBusy(false);
        if (message.ok) {
            this.close();
            return true;
        }
        this.showError(message.message);
        return false;
    }

    private close(): void {
        this.el.hidden = true;
        this.name.value = '';
        this.secret.value = '';
        this.secret.type = 'password';
        this.reveal.replaceChildren(icon('eye'));
        this.error.hidden = true;
        this.detected.hidden = true;
        this.pickedByUser = false;
    }

    private openSignup(): void {
        const provider = this.current();
        const url = provider?.getKeyUrl || provider?.signupUrl;
        if (url) {
            send({ type: 'openExternal', url });
        }
    }

    /** A pasted key names its own provider, so switch to it unless the user chose one. */
    private onSecretChanged(): void {
        const provider = detectProvider(this.secret.value);
        const known = provider && this.providers.some((p) => p.id === provider);
        if (known && !this.pickedByUser && this.provider.value !== provider) {
            this.provider.value = provider;
            this.describe();
        }
        const label = known ? this.providers.find((p) => p.id === provider)?.label : undefined;
        const mismatch = known && this.provider.value !== provider;
        this.detected.hidden = !label;
        if (label) {
            this.detected.replaceChildren(
                icon(mismatch ? 'alert' : 'check'),
                h('span', {
                    text: mismatch
                        ? `That looks like a ${label} key, but ${this.current()?.label ?? 'another provider'} is selected.`
                        : `Recognised as a ${label} key.`,
                }),
            );
            this.detected.classList.toggle('warn', !!mismatch);
        }
    }

    private current(): ProviderView | undefined {
        return this.providers.find((p) => p.id === this.provider.value);
    }

    private describe(): void {
        const provider = this.current();
        this.note.textContent = provider?.note ?? '';
        this.getKey.hidden = !provider?.signupUrl;
        const label = this.getKey.querySelector('.btn-label');
        if (label && provider) {
            label.textContent = provider.tag === 'free' ? `Get a free ${provider.label} key` : `Get a ${provider.label} key`;
        }
        this.getKey.title = provider?.signupUrl ? `Opens ${provider.signupUrl} in your browser` : '';
        const steps = provider ? (KEY_STEPS[provider.id] ?? []) : [];
        this.steps.replaceChildren(...steps.map((step) => h('li', { text: step })));
        this.steps.hidden = !steps.length;
    }

    private submit(): void {
        if (this.requestId) {
            return;
        }
        const secret = this.secret.value.trim();
        if (!secret) {
            this.showError('Paste your API key.');
            return;
        }
        this.requestId = `key-${Date.now()}`;
        this.error.hidden = true;
        this.setBusy(true);
        send({ type: 'addKey', requestId: this.requestId, provider: this.provider.value, label: this.name.value, secret });
    }

    private showError(message: string): void {
        this.error.hidden = false;
        this.error.replaceChildren(icon('alert'), h('span', { text: message }));
    }

    private setBusy(busy: boolean): void {
        this.save.disabled = busy;
        const label = this.save.querySelector('.btn-label');
        if (label) {
            label.textContent = busy ? 'Verifying…' : 'Save key';
        }
    }
}

/** A link that opens in the browser, with the arrow that says so. */
const link = (text: string, url: string): HTMLAnchorElement => {
    const a = h('a', { class: 'mcp-link', attrs: { href: url }, text: `${text} ↗` });
    a.addEventListener('click', (event) => {
        event.preventDefault();
        send({ type: 'openExternal', url });
    });
    return a;
};

export class SettingsPanel {
    readonly el = h('div', { class: 'settings' });
    private readonly nav = h('nav', { class: 'settings-nav', attrs: { role: 'tablist', 'aria-label': 'Settings sections' } });
    /**
     * A narrow panel has no room for a rail of names beside the page: this button names the page open and its group,
     * and opens the same named list over the page (styles.css, "Settings in named groups").
     */
    private readonly switcher = h('button', { class: 'settings-switcher', title: 'All settings sections', attrs: { type: 'button', 'aria-expanded': 'false', 'aria-haspopup': 'true' } });
    private readonly body = h('div', { class: 'settings-body' });
    private navOpen = false;
    /** The free trial's switch, under the keys. */
    private readonly keyExtras = h('div', { class: 'feature-list' });
    private readonly plansBody = h('div', { class: 'plans' });
    private readonly mcpBody = h('div', { class: 'mcp' });
    private readonly scroller = h('div', { class: 'settings-scroll' });
    /** The version and build being used, always in view. */
    private readonly versionTag = h('span', { class: 'settings-version' });
    private readonly form = new AddKeyForm();
    private readonly keySummary = h('div', { class: 'key-summary' });
    private readonly keyGroups = h('div', { class: 'key-groups' });
    private readonly historySearch = h('input', { class: 'input', attrs: { type: 'search', placeholder: 'Search saved chats' } });
    private readonly historyList = h('div', { class: 'history-list' });
    private readonly sections: Record<SettingsSection, { el: HTMLElement; content: HTMLElement }>;
    private readonly expanded = new Set<string>();
    private readonly renaming = new Set<string>();
    private readonly testing = new Set<string>();
    /** The providers opened on the Health page (job:provider), kept open when it is drawn again. */
    private readonly healthOpen = new Set<string>();
    private readonly testResults = new Map<string, { ok: boolean; message: string }>();
    private active: SettingsSection = 'overview';
    /** More opened by a press, so its sections stay listed. */
    private moreOpen = false;
    private logFilter: 'all' | LogKind = 'all';
    private data?: SettingsView;
    private historyState?: Msg<'history'>;
    private logsState?: Msg<'logs'>;

    constructor(private readonly options: { close: () => void; toast: (message: string, level: 'info' | 'error') => void }) {
        const make = (id: SettingsSection, ...children: HTMLElement[]) => {
            const content = h('div', { class: 'section-content' }, ...children);
            const [, label, iconName] = tabOf(id);
            const el = h(
                'section',
                { class: 'settings-section', attrs: { role: 'tabpanel', 'aria-label': label } },
                h('h2', { class: 'section-head' }, icon(iconName), h('span', { text: label })),
                h('p', { class: 'section-desc', text: DESCRIPTIONS[id] }),
                content,
            );
            return { el, content };
        };
        this.sections = {
            overview: make('overview'),
            // Your keys come first; what is free and how keys are kept come after them.
            keys: make('keys', this.keySummary, button('Add API key', 'primary block', () => this.form.open(), 'plus'), this.form.el, this.keyGroups, this.keyExtras, trustCard()),
            mcp: make('mcp', this.mcpBody),
            plans: make('plans', this.plansBody),
            usage: make('usage'),
            health: make('health'),
            learning: make('learning'),
            history: make('history'),
            model: make('model'),
            permissions: make('permissions'),
            logs: make('logs'),
            agent: make('agent'),
            quality: make('quality'),
            desktop: make('desktop'),
        };
        this.historySearch.addEventListener('input', () => this.renderHistoryList());
        this.scroller.append(...Object.values(this.sections).map((s) => s.el));
        this.scroller.addEventListener('click', handleContentClick);
        const back = h('button', { class: 'settings-back', title: 'Back to chat (Esc)', attrs: { type: 'button' } }, icon('back'), h('span', { text: 'Back' }));
        back.addEventListener('click', options.close);
        this.switcher.addEventListener('click', () => this.openNav(!this.navOpen));
        this.body.append(this.switcher, this.nav, this.scroller);
        this.el.append(
            h('div', { class: 'settings-header' }, back, h('span', { class: 'settings-title', text: 'Settings' }), this.versionTag, button('Done', 'primary small', options.close, undefined, 'Back to chat (Esc)')),
            this.body,
        );
        this.el.addEventListener('keydown', (event) => {
            // Escape closes the open list of sections first, then leaves settings, unless a field is being typed in or a form is open to cancel first.
            if (event.key === 'Escape' && this.navOpen) {
                event.stopPropagation();
                this.openNav(false);
                this.switcher.focus();
                return;
            }
            if (event.key === 'Escape' && !(event.target as HTMLElement).closest('input, select, textarea')) {
                options.close();
            }
        });
        // A press anywhere else closes the list of sections. The path is the one at the press: More redraws the list, so
        // the button pressed is no longer in it by the time this runs.
        this.el.addEventListener('click', (event) => {
            const path = event.composedPath();
            if (this.navOpen && !path.includes(this.nav) && !path.includes(this.switcher)) {
                this.openNav(false);
            }
        });
        this.setActive('overview');
    }

    /** The list of sections over the page, in a narrow panel (a wide one shows it beside the page and ignores this). */
    private openNav(open: boolean): void {
        this.navOpen = open;
        this.body.classList.toggle('nav-open', open);
        this.switcher.setAttribute('aria-expanded', String(open));
    }

    update(data: SettingsView): void {
        this.data = data;
        this.showVersion(data.about);
        this.form.setProviders(data.providers);
        this.renderOverview();
        this.renderKeys();
        this.renderUsage();
        this.renderHealth();
        this.renderLearning();
        this.renderModel();
        this.renderPermissions();
        this.renderBehaviour();
    }

    /** The VS Code settings shown on one page, each sent as it is changed. */
    private configRows(section: SettingsSection): HTMLElement[] {
        return (this.data?.config ?? []).filter((view) => view.section === section).map((view) => configRow(view, (value) => this.setConfig(view.key, value)));
    }

    /**
     * Changed at once on screen, then sent: the host writes it to VS Code's settings (only a key on its list, with a
     * value of the right kind) and sends the settings back, which draws the page again from what was saved.
     */
    private setConfig(key: ConfigKey, value: boolean | number): void {
        const view = this.data?.config?.find((v) => v.key === key);
        if (view) {
            view.value = value;
            this.renderBehaviour();
        }
        send({ type: 'setConfig', key, value });
    }

    private featureRows(ids: Set<string>): HTMLElement[] {
        return (this.data?.overview.features ?? [])
            .filter((feature) => ids.has(feature.id))
            .map((feature) =>
                switchRow(feature.label, feature.on, feature.description, (on) => {
                    feature.on = on;
                    this.renderBehaviour();
                    send({ type: 'setFeature', id: feature.id, on });
                }),
            );
    }

    /** Agent, Quality and Desktop, and the free trial's switch under the keys: the settings that change how it works. */
    private renderBehaviour(): void {
        const data = this.data;
        if (!data) {
            return;
        }
        // Drawn again on every change: the control that had the keyboard keeps it.
        const focused = document.activeElement instanceof HTMLElement && this.scroller.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') : null;
        const mode = MODES[data.mode];
        const modeRow = h(
            'div',
            { class: 'switch-row mode-summary' },
            h('div', { class: 'switch-text' }, h('strong', {}, icon(mode.icon), h('span', { text: mode.label })), h('span', { class: 'muted small', text: `${mode.description}.` })),
            button('Change', 'secondary small', () => this.setActive('permissions'), undefined, 'Choose what it may do without asking'),
        );
        const keepGoing = switchRow(
            'Carry on by itself on long tasks',
            data.keepGoing === true,
            data.mode === 'auto'
                ? 'Full auto already works this way. In Manual or Auto-edit: routine steps of a long task go ahead without asking each time; risky ones still wait for you.'
                : 'Routine steps of a long task go ahead without asking each time. Risky commands and changes outside this folder still wait for you.',
            (on) => {
                data.keepGoing = on;
                this.renderBehaviour();
                send({ type: 'setKeepGoing', on });
            },
        );
        this.sections.agent.content.replaceChildren(
            h('div', { class: 'subhead', text: 'What it may do without asking' }),
            modeRow,
            keepGoing,
            h('div', { class: 'subhead', text: 'Limits and pauses' }),
            h('div', { class: 'feature-list' }, ...this.featureRows(AGENT_FEATURES), ...this.configRows('agent')),
        );
        this.sections.quality.content.replaceChildren(h('div', { class: 'feature-list' }, ...this.featureRows(QUALITY_FEATURES), ...this.configRows('quality')));
        this.sections.desktop.content.replaceChildren(h('div', { class: 'feature-list' }, ...this.configRows('desktop')));
        this.keyExtras.replaceChildren(...this.configRows('keys'));
        if (focused) {
            [...this.scroller.querySelectorAll<HTMLElement>('[aria-label]')].find((el) => el.getAttribute('aria-label') === focused && !el.closest('[hidden]'))?.focus();
        }
    }

    /** The connected MCP servers, each with whether it works now, and the checked ones that can be added. */
    mcp(message: Msg<'mcp'>): void {
        const connected = message.servers.length
            ? h(
                  'ul',
                  { class: 'mcp-list' },
                  ...message.servers.map((server) =>
                      h(
                          'li',
                          { class: 'mcp-row' },
                          h('span', { class: `mcp-dot ${message.loading ? 'checking' : server.ok ? 'ok' : 'error'}`, attrs: { 'aria-hidden': 'true' } }),
                          h(
                              'div',
                              { class: 'mcp-main' },
                              h('span', { class: 'mcp-name', text: server.name }),
                              h('span', {
                                  class: 'mcp-meta',
                                  text: message.loading ? `Checking… · ${server.source}` : server.ok ? `${server.tools} tool${server.tools === 1 ? '' : 's'} · ${server.source}` : `Not working: ${server.error ?? 'no answer'}`,
                              }),
                          ),
                          // A server that is not working and came from the checked list can be connected again (a new token, a new sign-in).
                          !message.loading && !server.ok && message.catalog.some((entry) => entry.id === server.name)
                              ? button('Reconnect', 'secondary small', () => this.startConnect(message.catalog.find((entry) => entry.id === server.name)!), 'refresh', `Connect ${server.name} again`)
                              : null,
                          server.removable ? button('Remove', 'secondary small danger', () => send({ type: 'mcpRemove', name: server.name }), undefined, `Remove ${server.name}`) : null,
                      ),
                  ),
              )
            : h('p', { class: 'muted', text: 'No MCP server is connected yet. Connect one below; nothing starts until a task uses it.' });
        // The ones that suit this project first: a suggestion, nothing more.
        const available = message.catalog.filter((entry) => !entry.connected).sort((a, b) => Number(!!b.suits) - Number(!!a.suits));
        this.lastMcp = message;
        fill(
            this.mcpBody,
            h('div', { class: 'mcp-head' }, h('strong', { text: 'Connected' }), message.servers.length && !message.loading ? button('Check again', 'link-button', () => send({ type: 'openMcp' })) : null),
            connected,
            available.length
                ? h(
                      'div',
                      { class: 'mcp-add' },
                      h('strong', { text: 'Add a server' }),
                      h('p', { class: 'muted small', text: 'All optional. Each one lets the agent see and do more for its kind of work; connect the ones you use.' }),
                      h('ul', { class: 'mcp-list' }, ...available.map((entry) => this.mcpRow(entry))),
                  )
                : null,
            this.customForm(),
            h('p', { class: 'muted small', text: "Your project's own .mcp.json or .vscode/mcp.json servers are listed too, and start only after you allow them." }),
        );
    }

    /** What the person typed into the own-server form, kept while it connects (the list is drawn again meanwhile). */
    private customDraft = { name: '', input: '', open: false };

    /**
     * Any other MCP server, added by hand: a command, an address (with a token if it needs one) or the JSON from the
     * server's own instructions. Saved like the ones above and started once to show it works.
     */
    private customForm(): HTMLElement {
        const result = this.mcpResults.get('custom');
        const draft = this.customDraft;
        if (!draft.open) {
            return h(
                'div',
                { class: 'mcp-add mcp-custom' },
                h('strong', { text: 'Your own server' }),
                h('p', { class: 'muted small', text: 'Any other MCP server: paste its command, its address, or the JSON from its instructions.' }),
                result && !result.busy ? h('span', { class: `mcp-result ${result.ok ? 'ok' : 'error'}`, attrs: { role: 'status' }, text: result.message }) : null,
                button('Add a server by hand', 'secondary small', () => {
                    draft.open = true;
                    this.redrawMcp();
                    this.mcpBody.querySelector<HTMLInputElement>('#mcp-custom-name')?.focus();
                }, 'plus'),
            );
        }
        const name = h('input', { class: 'input', attrs: { id: 'mcp-custom-name', type: 'text', autocomplete: 'off', spellcheck: 'false', placeholder: 'A short name, like my-database', value: draft.name } });
        const input = h('textarea', { class: 'input mono', attrs: { id: 'mcp-custom-input', rows: '4', spellcheck: 'false', placeholder: 'npx -y @scope/some-mcp-server --flag\nor https://example.com/mcp\nor { "mcpServers": { … } }' } });
        input.value = draft.input;
        const token = h('input', { class: 'input mono', attrs: { id: 'mcp-custom-token', type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: 'Token, only if the address needs one' } });
        const problem = h('p', { class: 'mcp-result error', attrs: { role: 'alert' }, hidden: true });
        const form = h(
            'form',
            { class: 'mcp-form mcp-custom' },
            h('strong', { text: 'Your own server' }),
            h('div', { class: 'mcp-field' }, h('label', { attrs: { for: 'mcp-custom-name' }, text: 'Name' }), name),
            h('div', { class: 'mcp-field' }, h('label', { attrs: { for: 'mcp-custom-input' }, text: 'Command, address or JSON' }), input),
            h('div', { class: 'mcp-field' }, h('label', { attrs: { for: 'mcp-custom-token' }, text: 'Token (optional, for an address)' }), token),
            h('p', { class: 'mcp-safe', text: "A token is kept in VS Code's secret storage on this computer and sent only to that server. A command runs on this computer, only when a task uses the server." }),
            result ? h('span', { class: `mcp-result ${result.busy ? 'busy' : result.ok ? 'ok' : 'error'}`, attrs: { role: 'status' }, text: result.message }) : null,
            problem,
            h(
                'div',
                { class: 'mcp-actions' },
                button('Cancel', 'secondary small', () => {
                    this.customDraft = { name: '', input: '', open: false };
                    this.mcpResults.delete('custom');
                    this.redrawMcp();
                }),
                h('button', { class: 'btn primary small', attrs: { type: 'submit' }, text: result?.busy ? 'Connecting…' : 'Add & connect' }),
            ),
        );
        form.addEventListener('submit', (event) => {
            event.preventDefault();
            if (!input.value.trim()) {
                problem.textContent = 'Paste a command, an address or the JSON first.';
                problem.hidden = false;
                input.focus();
                return;
            }
            this.customDraft = { name: name.value, input: input.value, open: true };
            this.mcpResults.set('custom', { ok: true, message: 'Connecting… a server started by npx can take a minute the first time.', busy: true });
            this.redrawMcp();
            send({ type: 'mcpAdd', name: name.value.trim(), input: input.value, ...(token.value.trim() ? { token: token.value.trim() } : {}) });
        });
        return form;
    }

    /** The last list of servers, drawn again when a connect starts or ends. */
    private lastMcp: Msg<'mcp'> | undefined;
    /** The server whose connect form is open. */
    private mcpOpen: string | undefined;
    /** What the last connect of each server said, or that it is under way. */
    private readonly mcpResults = new Map<string, { ok: boolean; message: string; busy?: boolean }>();

    /** How a connect from the panel went: said beside the server, not in a pop-up. */
    mcpResult(message: Msg<'mcpResult'>): void {
        this.mcpResults.set(message.id, { ok: message.ok, message: message.message });
        if (message.id === 'custom' && message.ok) {
            this.customDraft = { name: '', input: '', open: false };
        }
        if (this.lastMcp) {
            this.mcp(this.lastMcp);
        }
    }

    private redrawMcp(): void {
        if (this.lastMcp) {
            this.mcp(this.lastMcp);
        }
    }

    /** Connect: a server that needs a token or a value asks for it here, beside itself; one that needs nothing connects. */
    private startConnect(entry: McpCatalogView): void {
        if (entry.secret || entry.value) {
            this.mcpOpen = entry.id;
            this.redrawMcp();
            this.mcpBody.querySelector<HTMLInputElement>(`#mcp-input-${entry.id}`)?.focus();
            return;
        }
        this.connectNow(entry.id, {});
    }

    private connectNow(id: string, given: { secret?: string; value?: string }): void {
        this.mcpOpen = undefined;
        this.mcpResults.set(id, { ok: true, message: 'Connecting…', busy: true });
        this.redrawMcp();
        send({ type: 'mcpConnect', id, inPanel: true, ...given });
    }

    private mcpRow(entry: McpCatalogView): HTMLLIElement {
        const result = this.mcpResults.get(entry.id);
        const open = this.mcpOpen === entry.id;
        return h(
            'li',
            { class: `mcp-row${open ? ' open' : ''}` },
            h(
                'div',
                { class: 'mcp-main' },
                h('span', { class: 'mcp-name', text: entry.name }, entry.suits ? h('span', { class: 'mcp-suits', text: 'Suits this project', title: `Suggested because ${entry.suits}.` }) : null),
                h('span', { class: 'mcp-meta', text: entry.what }),
                h('span', { class: 'mcp-better', text: `Once connected, ${entry.better}` }),
                entry.needs ? h('span', { class: 'mcp-needs', text: `Needs ${entry.needs}.${entry.note && !entry.secret ? ` ${entry.note}` : ''}` }) : null,
                result ? h('span', { class: `mcp-result ${result.busy ? 'busy' : result.ok ? 'ok' : 'error'}`, attrs: { role: 'status' }, text: result.message }) : null,
                open ? this.mcpForm(entry) : null,
            ),
            open ? null : button(result?.busy ? 'Connecting…' : 'Connect', 'secondary small', () => this.startConnect(entry), 'plus', `Connect ${entry.name}`),
        );
    }

    /** The form beside a server that needs a token or a value: what it is for, where to get it, and how it is kept. */
    private mcpForm(entry: McpCatalogView): HTMLFormElement {
        const id = `mcp-input-${entry.id}`;
        const secret = entry.secret ? h('input', { class: 'input mono', attrs: { id, type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: 'Paste it here' } }) : undefined;
        const value = entry.value ? h('input', { class: 'input', attrs: { id: entry.secret ? `${id}-value` : id, type: 'text', autocomplete: 'off', spellcheck: 'false', placeholder: entry.value.placeholder } }) : undefined;
        const problem = h('p', { class: 'mcp-result error', attrs: { role: 'alert' }, hidden: true });
        const show = secret
            ? button('Show', 'link small', () => {
                  const shown = secret.type === 'text';
                  secret.type = shown ? 'password' : 'text';
                  show!.textContent = shown ? 'Show' : 'Hide';
              })
            : undefined;
        const cancel = () => {
            this.mcpOpen = undefined;
            this.redrawMcp();
        };
        const form = h(
            'form',
            { class: 'mcp-form' },
            entry.secret
                ? h(
                      'div',
                      { class: 'mcp-field' },
                      h('label', { attrs: { for: id }, text: entry.secret.prompt }),
                      h('div', { class: 'mcp-secret' }, secret!, show!),
                      h('p', { class: 'muted small', text: entry.secret.where }),
                      entry.secret.link ? link('Get a token', entry.secret.link) : null,
                  )
                : null,
            entry.value
                ? h('div', { class: 'mcp-field' }, h('label', { attrs: { for: value!.id }, text: entry.value.prompt }), value!)
                : null,
            entry.secret
                ? h('p', { class: 'mcp-safe', text: `Saved in VS Code's secret storage on this computer: never in your settings or a chat, and sent only to ${entry.name}.` })
                : entry.note
                  ? h('p', { class: 'muted small', text: entry.note })
                  : null,
            problem,
            h('div', { class: 'mcp-actions' }, button('Cancel', 'secondary small', cancel), h('button', { class: 'btn primary small', attrs: { type: 'submit' }, text: 'Save & connect' })),
        );
        form.addEventListener('submit', (event) => {
            event.preventDefault();
            if (secret && !secret.value.trim()) {
                problem.textContent = 'Paste the token first.';
                problem.hidden = false;
                secret.focus();
                return;
            }
            this.connectNow(entry.id, { secret: secret?.value.trim(), value: value?.value.trim() });
        });
        form.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                cancel();
            }
        });
        return form;
    }

    plans(message: Msg<'plans'>): void {
        this.renderPlans({ plans: message.plans, error: message.error });
    }

    private showVersion(about: SettingsView['about'] | undefined): void {
        if (!about?.version) {
            return;
        }
        const built = about.built ? new Date(about.built) : undefined;
        const when = built && !Number.isNaN(built.getTime()) ? built.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
        this.versionTag.textContent = when ? `v${about.version} · built ${when}` : `v${about.version}`;
        this.versionTag.title = `FreeAgentCoder ${about.version}${built ? `, built ${built.toLocaleString()}` : ''} · VS Code ${about.vscode}`;
    }

    /** Two tiers, plainly: the free one you are on, and the paid one if it exists yet. */
    private renderPlans(state: { loading?: boolean; plans?: PlansView; error?: string }): void {
        const keys = this.data?.keys.length ?? 0;
        const tier = (title: string, tag: string, lines: string[], ...actions: HTMLElement[]) =>
            h(
                'div',
                { class: 'trust-card plan' },
                h('div', {}, h('strong', { text: title }), h('span', { class: 'plan-tag', text: ` · ${tag}` }), ...lines.map((line) => h('span', { text: line })), ...actions),
            );
        const free = tier(
            'Free',
            'you are here',
            [
                `${keys} API key${keys === 1 ? '' : 's'} added.`,
                'Gemini, Groq, NVIDIA and OpenRouter give keys away with no card.',
                'Your code and prompts go only to the provider you chose, never through FreeAgentCoder.',
            ],
            button(keys ? 'Manage keys' : 'Add a free key', 'secondary block', () => this.setActive('keys'), 'key'),
        );
        let paid: HTMLElement;
        if (state.loading) {
            paid = h('p', { class: 'muted', text: 'Checking whether a paid tier is available…' });
        } else if (state.error) {
            paid = h('p', { class: 'muted', text: state.error });
        } else if (!state.plans?.enabled) {
            paid = h('p', { class: 'muted', text: 'There is no paid tier yet. The free tier is the whole product today.' });
        } else {
            const p = state.plans;
            const quota = p.weeklyTokens >= 1_000_000 ? `${(p.weeklyTokens / 1_000_000).toFixed(p.weeklyTokens % 1_000_000 ? 1 : 0)}M` : p.weeklyTokens.toLocaleString('en-US');
            paid = tier(
                'Paid',
                p.priceLabel || 'paid',
                [
                    p.weeklyTokens ? `${quota} tokens a week, used only when your free limits run out.` : 'Extra capacity when your free limits run out.',
                    'Paid requests go through FreeAgentCoder\u2019s server, unlike the free tier.',
                    ...(p.note ? [p.note] : []),
                ],
                ...(p.checkoutUrl ? [button('Get a licence', 'primary block', () => send({ type: 'openExternal', url: p.checkoutUrl }), 'plus')] : []),
            );
        }
        this.plansBody.replaceChildren(free, paid);
    }

    /** Opens the add-key form for a provider, from anywhere in the panel. */
    addKey(provider?: string): void {
        this.openAddKey(provider);
    }

    history(message: Msg<'history'>): void {
        this.historyState = message;
        this.renderHistory();
    }

    logs(message: Msg<'logs'>): void {
        this.logsState = message;
        this.renderLogs();
        this.renderTabs();
    }

    show(target?: SettingsSection): void {
        this.setActive(target ?? this.active);
        requestAnimationFrame(() => {
            if (this.active === 'keys' && this.data && !this.data.keys.length) {
                this.form.open();
            }
            if (this.active === 'history') {
                this.historySearch.focus();
            }
        });
    }

    keyResult(message: Msg<'keyResult'>): void {
        if (this.form.result(message)) {
            this.options.toast(message.message, 'info');
        }
    }

    clipboard(message: Msg<'clipboard'>): void {
        this.form.clipboard(message.text);
    }

    keyTest(message: Msg<'keyTest'>): void {
        this.testing.delete(message.id);
        this.testResults.set(message.id, { ok: message.ok, message: message.message });
        this.expanded.add(message.id);
        this.renderKeys();
    }

    private setActive(id: SettingsSection): void {
        this.active = id;
        if (id === 'plans') {
            // Asked for on opening, never in the background.
            this.renderPlans({ loading: true });
            send({ type: 'openPlans' });
        }
        if (id === 'mcp') {
            // Each server is checked when the section opens: that is what "working" means here.
            send({ type: 'openMcp' });
        }
        for (const [key, section] of Object.entries(this.sections) as [SettingsSection, { el: HTMLElement }][]) {
            section.el.hidden = key !== id;
        }
        this.scroller.scrollTop = 0;
        this.openNav(false);
        this.renderTabs();
    }

    /**
     * The pages in their named groups (settingsNav.ts): Essentials and Behaviour always listed, More folded until it is
     * opened or one of its pages is. More says when Logs has errors not recovered.
     */
    private renderTabs(): void {
        const unresolved = this.logsState?.stats.unresolved ?? 0;
        const moreGroup = NAV_GROUPS.find((group) => group.id === 'more')!;
        const inMore = groupOf(this.active).id === 'more';
        const showMore = this.moreOpen || inMore;
        const moreNames = moreGroup.sections.map((id) => tabOf(id)[1]).join(', ');
        const more = h(
            'button',
            {
                class: `nav-group-label nav-more${showMore ? ' open' : ''}`,
                title: showMore ? 'Hide the sections under More' : `More: ${moreNames}${unresolved ? ` (${unresolved} not recovered today)` : ''}`,
                attrs: { type: 'button', 'aria-expanded': String(showMore), 'aria-label': 'More sections' },
            },
            h('span', { class: 'nav-group-text', text: moreGroup.label }),
            !showMore && unresolved ? h('span', { class: 'nav-count', text: String(unresolved) }) : null,
            icon(showMore ? 'chevronDown' : 'chevron'),
        );
        more.addEventListener('click', () => {
            // Closing More while one of its sections is open goes back to the overview.
            this.moreOpen = !showMore;
            if (!this.moreOpen && inMore) {
                this.setActive('overview');
                return;
            }
            this.renderTabs();
        });
        const chip = ([id, label, iconName]: (typeof TABS)[number]) => {
            const count = id === 'logs' ? unresolved : 0;
            const el = h(
                'button',
                {
                    class: `nav-chip${this.active === id ? ' active' : ''}`,
                    title: count ? `${label}: ${count} not recovered today` : label,
                    attrs: { type: 'button', role: 'tab', 'aria-selected': String(this.active === id), 'aria-label': label },
                },
                icon(iconName),
                h('span', { class: 'nav-label', text: label }),
                count ? h('span', { class: 'nav-count', text: String(count) }) : null,
            );
            el.addEventListener('click', () => this.setActive(id));
            return el;
        };
        // The group names are read out with the pages they hold (role group), and shown above them.
        const groups = NAV_GROUPS.map((group) =>
            group.id === 'more'
                ? h('div', { class: `nav-group more${showMore ? ' open' : ''}`, attrs: { role: 'group', 'aria-label': group.label } }, more, ...(showMore ? group.sections.map((id) => chip(tabOf(id))) : []))
                : h(
                      'div',
                      { class: 'nav-group', attrs: { role: 'group', 'aria-label': group.label } },
                      h('div', { class: 'nav-group-label', attrs: { 'aria-hidden': 'true' } }, h('span', { class: 'nav-group-text', text: group.label })),
                      ...group.sections.map((id) => chip(tabOf(id))),
                  ),
        );
        this.nav.replaceChildren(...groups);
        // The narrow panel's button: the page open, its group, and whether Logs needs a look.
        const [, label, iconName] = tabOf(this.active);
        const logsWaiting = unresolved && this.active !== 'logs' ? unresolved : 0;
        fill(
            this.switcher,
            icon(iconName),
            h('span', { class: 'switcher-page', text: label }),
            h('span', { class: 'switcher-group', text: groupOf(this.active).label }),
            logsWaiting ? h('span', { class: 'nav-count', title: `Logs: ${logsWaiting} not recovered today`, text: String(logsWaiting) }) : null,
            // Says what the row is for: a page name and a small arrow read as a title, not a list (the owner, 22 Dec).
            h('span', { class: 'switcher-open', attrs: { 'aria-hidden': 'true' } }, 'All pages', icon('chevronDown', 'caret')),
        );
        this.switcher.setAttribute('aria-label', `Settings section: ${label}, in ${groupOf(this.active).label}. Show all sections`);
    }

    private openAddKey(provider?: string): void {
        this.setActive('keys');
        this.form.open(provider);
    }

    private renderKeys(): void {
        const data = this.data;
        if (!data) {
            return;
        }
        const keys = data.keys;
        const count = (predicate: (k: KeyView) => boolean) => keys.filter(predicate).length;
        const stats: [number, string, string][] = [
            [count((k) => k.status === 'active' || k.status === 'unverified'), 'active', 'ready'],
            [count((k) => k.status === 'cooldown'), 'cooldown', 'rate-limited'],
            [count((k) => k.status === 'invalid'), 'invalid', 'invalid'],
            [count((k) => k.status === 'disabled'), 'disabled', 'disabled'],
        ];
        // How many keys there are in all, and from whom, before how they are doing.
        const byProvider = data.providers.map((p) => [p.label, count((k) => k.provider === p.id)] as const).filter(([, n]) => n > 0);
        this.keySummary.replaceChildren(
            h('span', { class: 'pill-stat', title: byProvider.map(([label, n]) => `${label} ${n}`).join(' · ') }, icon('key'), `${keys.length} key${keys.length === 1 ? '' : 's'}`),
            ...stats
                .filter(([n], index) => n > 0 || (index === 0 && keys.length > 0))
                .map(([n, status, label]) => h('span', { class: 'pill-stat' }, h('span', { class: `status-dot ${status}` }), `${n} ${label}`)),
        );
        this.keySummary.hidden = !keys.length;

        const groups: HTMLElement[] = [];
        if (!keys.length) {
            groups.push(
                h(
                    'div',
                    { class: 'empty-card' },
                    icon('key'),
                    h('strong', { text: 'No API keys yet' }),
                    h('span', { text: 'Gemini, NVIDIA, Groq and OpenRouter give free keys that work straight away, with no card. Each takes about a minute.' }),
                ),
            );
        }
        for (const provider of data.providers) {
            const providerKeys = keys.filter((k) => k.provider === provider.id);
            if (!providerKeys.length) {
                continue;
            }
            groups.push(
                h(
                    'div',
                    { class: 'provider-group' },
                    h(
                        'div',
                        { class: 'provider-head' },
                        h('span', { class: 'provider-name', text: provider.label }),
                        h('span', { class: `tag ${provider.tag}`, text: provider.tag === 'free' ? 'FREE TIER' : provider.tag === 'optional' ? 'OPTIONAL' : 'PAID', title: provider.tag === 'optional' ? provider.note : '' }),
                        h('span', { class: 'muted', text: `${providerKeys.length} key${providerKeys.length === 1 ? '' : 's'}` }),
                        iconButton('plus', `Add another ${provider.label} key`, () => this.form.open(provider.id)),
                    ),
                    ...providerKeys.map((key) => this.keyCard(key)),
                ),
            );
        }

        // With no key yet the setup guide leads; once there are keys they come first, then the keys that would help
        // this person most, from how they work.
        const guide = keys.length ? adviceCard(data, (provider) => this.form.open(provider)) : setupGuide(data, (provider) => this.form.open(provider));
        if (guide) {
            if (keys.length) {
                groups.push(guide);
            } else {
                groups.splice(1, 0, guide);
            }
        }
        groups.push(freeKeysCard());
        this.keyGroups.replaceChildren(...groups);
    }

    private keyCard(key: KeyView): HTMLElement {
        const expanded = this.expanded.has(key.id);
        const card = h('div', { class: `key-card status-${key.status}${expanded ? ' expanded' : ''}` });
        const main = h(
            'button',
            { class: 'key-main', attrs: { type: 'button', 'aria-expanded': String(expanded) } },
            h('span', { class: `status-dot ${key.status}` }),
            h(
                'span',
                { class: 'key-text' },
                h(
                    'span',
                    { class: 'key-name' },
                    h('span', { text: key.label }),
                    key.source !== 'extension' ? h('span', { class: 'tag', text: key.source === 'env' ? 'ENV' : 'CLI', title: key.sourceDetail }) : null,
                ),
                h('span', { class: 'key-sub', text: `${statusText(key)} · ••••${key.last4}` }),
            ),
            h('span', { class: 'key-usage', text: `${compactNumber(tokens(key.today))} today` }),
            icon('chevronDown', 'caret'),
        );
        main.addEventListener('click', () => {
            if (this.expanded.has(key.id)) {
                this.expanded.delete(key.id);
            } else {
                this.expanded.add(key.id);
            }
            this.renderKeys();
        });
        card.append(main);
        const tight = key.quota ? tightest(key.quota.windows) : undefined;
        if (tight && !expanded) {
            card.append(quotaBar(tight, true));
        }
        if (expanded) {
            card.append(this.keyDetails(key));
        }
        return card;
    }

    private keyDetails(key: KeyView): HTMLElement {
        const facts: [string, string][] = [
            ['Provider', key.providerLabel],
            ['Key', `••••••••••••${key.last4}`],
            ['Source', key.source === 'extension' ? 'Added in FreeAgentCoder' : (key.sourceDetail ?? '')],
        ];
        if (key.createdAt) {
            facts.push(['Added', formatDate(key.createdAt)]);
        }
        if (key.verifiedAt) {
            facts.push(['Verified', formatAgo(key.verifiedAt)]);
        }
        facts.push(['Last used', key.lastUsedAt ? formatAgo(key.lastUsedAt) : 'Never']);
        facts.push(['Status', key.status === 'invalid' && key.statusDetail ? `Invalid — ${key.statusDetail}` : statusText(key)]);
        if (key.lastError) {
            facts.push(['Last error', `${key.lastError}${key.lastErrorAt ? ` (${formatAgo(key.lastErrorAt)})` : ''}`]);
        }

        const details = h(
            'div',
            { class: 'key-details' },
            h('dl', { class: 'facts' }, ...facts.flatMap(([label, value]) => [h('dt', { text: label }), h('dd', { text: value })])),
            h('div', { class: 'subhead', text: 'Usage' }),
            usageTable([
                ['Today', key.today],
                ['This window', key.window],
                ['Last 30 days', key.month],
            ]),
            h('div', { class: 'subhead', text: 'Provider quota' }),
        );

        if (!key.quota) {
            details.append(h('p', { class: 'muted small', text: 'Appears after the first request made with this key.' }));
        } else if (!key.quota.windows.length) {
            details.append(h('p', { class: 'muted small', text: `${key.providerLabel} doesn't report its limits, so only local usage is tracked for this key.` }));
        } else {
            details.append(...key.quota.windows.map((w) => quotaBar(w, false)), h('p', { class: 'muted small', text: `Reported by ${key.providerLabel} ${formatAgo(key.quota.capturedAt)}.` }));
        }

        const test = this.testResults.get(key.id);
        if (test) {
            details.append(h('div', { class: `inline-result ${test.ok ? 'ok' : 'bad'}` }, icon(test.ok ? 'check' : 'alert'), h('span', { text: test.message })));
        }

        if (this.renaming.has(key.id)) {
            const input = h('input', { class: 'input', attrs: { type: 'text', value: key.label, maxlength: '40' } });
            const save = () => {
                this.renaming.delete(key.id);
                if (input.value.trim() && input.value.trim() !== key.label) {
                    send({ type: 'renameKey', id: key.id, label: input.value.trim() });
                }
                this.renderKeys();
            };
            input.addEventListener('keydown', (event) => {
                if (event.key === 'Enter') {
                    save();
                } else if (event.key === 'Escape') {
                    this.renaming.delete(key.id);
                    this.renderKeys();
                }
            });
            details.append(h('div', { class: 'rename-row' }, input, button('Save', 'primary small', save)));
            requestAnimationFrame(() => input.select());
        }

        const testButton = button(
            this.testing.has(key.id) ? 'Testing…' : 'Test',
            'secondary small',
            () => {
                this.testing.add(key.id);
                this.testResults.delete(key.id);
                send({ type: 'testKey', id: key.id });
                this.renderKeys();
            },
            'refresh',
            'Check this key with the provider',
        );
        testButton.disabled = this.testing.has(key.id);
        const managed = key.source === 'extension';
        details.append(
            h(
                'div',
                { class: 'key-actions' },
                testButton,
                managed
                    ? button(
                          'Rename',
                          'secondary small',
                          () => {
                              this.renaming.add(key.id);
                              this.renderKeys();
                          },
                          'pencil',
                      )
                    : null,
                button(key.enabled ? 'Disable' : 'Enable', 'secondary small', () => send({ type: 'toggleKey', id: key.id, enabled: !key.enabled })),
                managed ? button('Remove', 'danger small', () => send({ type: 'removeKey', id: key.id }), 'trash') : null,
            ),
        );
        if (!managed) {
            details.append(h('p', { class: 'muted small', text: `Set outside FreeAgentCoder (${key.sourceDetail ?? 'external'}). Remove it there, or disable it here.` }));
        }
        return details;
    }

    private renderUsage(): void {
        const data = this.data;
        if (!data) {
            return;
        }
        const usage = data.usage;
        const tile = (label: string, counts: UsageCounts) =>
            h(
                'div',
                { class: 'tile' },
                h('div', { class: 'tile-label', text: label }),
                h('div', { class: 'tile-value', text: compactNumber(tokens(counts)) }),
                h('div', { class: 'tile-sub', text: `${fullNumber(counts.requests)} requests` }),
            );

        const suggestions = data.suggestions.map((s) => suggestionCard(s, (provider) => this.openAddKey(provider)));

        const capacity = data.capacity
            .filter((c) => c.usableKeys > 0)
            .map((c) =>
                h(
                    'div',
                    { class: 'capacity-card' },
                    h(
                        'div',
                        { class: 'capacity-head' },
                        h('strong', { text: `${c.label} · ${c.usableKeys} key${c.usableKeys === 1 ? '' : 's'}` }),
                        h('span', {
                            class: 'muted',
                            text: `Today: ${compactNumber(tokens(c.today))} tokens · ${fullNumber(c.today.requests)} requests${
                                c.rateLimitsToday ? ` · rate-limited ${c.rateLimitsToday} time${c.rateLimitsToday === 1 ? '' : 's'}` : ''
                            }`,
                        }),
                    ),
                    ...(c.windows.length
                        ? c.windows.map((w) => capacityBar(w, c.usableKeys))
                        : [h('p', { class: 'muted small', text: `${c.label} doesn't report its limits, so only your usage is shown.` })]),
                ),
            );

        const max = Math.max(1, ...usage.days.map((d) => d.tokens));
        const bars = h(
            'div',
            { class: 'bars' },
            ...usage.days.map((day) => {
                const fill = h('div', { class: 'bars-fill' });
                fill.style.height = `${(day.tokens / max) * 100}%`;
                const weekday = new Date(`${day.day}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short' });
                return h(
                    'div',
                    { class: 'bars-col', title: `${day.day}: ${fullNumber(day.tokens)} tokens, ${fullNumber(day.requests)} requests` },
                    h('div', { class: 'bars-track' }, fill),
                    h('span', { class: 'bars-label', text: weekday }),
                );
            }),
        );

        const active = data.keys.filter((k) => k.month.requests > 0).sort((a, b) => tokens(b.today) - tokens(a.today) || tokens(b.month) - tokens(a.month));
        const topToday = Math.max(1, ...active.map((k) => tokens(k.today)));
        const byKey = active.map((key) =>
            h(
                'div',
                { class: 'key-share' },
                h(
                    'div',
                    { class: 'key-share-line' },
                    h('span', { text: `${key.providerLabel} · ${key.label}` }),
                    h('span', { class: 'muted', text: `${compactNumber(tokens(key.today))} today · ${fullNumber(key.today.requests)} req` }),
                ),
                bar(tokens(key.today) / topToday),
            ),
        );

        this.sections.usage.content.replaceChildren(
            ...(suggestions.length ? [h('div', { class: 'subhead', text: 'Suggestions' }), ...suggestions] : []),
            ...data.warnings.map((w) => h('div', { class: 'callout warn' }, icon('alert'), h('span', { text: w }))),
            h('div', { class: 'tiles' }, tile('Today', usage.today), tile('This window', usage.window), tile('Last 30 days', usage.month)),
            h('div', {
                class: 'split',
                text: `Today: ${compactNumber(usage.today.inputTokens)} input · ${compactNumber(usage.today.outputTokens)} output${
                    usage.today.errors ? ` · ${usage.today.errors} failed requests` : ''
                }`,
            }),
            ...(capacity.length ? [h('div', { class: 'subhead', text: 'Limits across your keys' }), ...capacity] : []),
            h('div', { class: 'subhead', text: 'Last 7 days' }),
            bars,
            ...(byKey.length ? [h('div', { class: 'subhead', text: 'By key' }), ...byKey] : []),
            h(
                'div',
                { class: 'callout' },
                icon('info'),
                h('span', {
                    text: "Limits come only from what providers report in their responses (Groq, Mistral, OpenRouter, OpenAI and Anthropic do). Gemini doesn't, so Gemini shows your usage without a limit.",
                }),
            ),
        );
    }

    private renderHistory(): void {
        const state = this.historyState;
        const content = this.sections.history.content;
        if (!state) {
            content.replaceChildren(h('p', { class: 'muted small', text: 'Loading saved chats…' }));
            return;
        }
        const on = state.mode === 'on';
        const parts: HTMLElement[] = [
            h(
                'div',
                { class: 'export-row' },
                button('Export this chat', 'secondary small', () => send({ type: 'exportChat' }), 'download'),
                h('span', { class: 'muted small', text: 'Saves all of it as a file in your project, so it goes along when you zip it.' }),
            ),
            switchRow('Save chat history', on, 'Your chat history is saved only on this computer, in VS Code. When the agent works, your prompts and the code it reads still go to the AI provider in use. Turning this off keeps the chats already saved until you delete them.', (value) =>
                send({ type: 'setHistoryMode', mode: value ? 'on' : 'off' }),
            ),
        ];
        if (state.mode === 'ask') {
            parts.push(h('div', { class: 'callout' }, icon('info'), h('span', { text: "You haven't chosen yet. Turn this on to keep your chats, or you'll be asked after your next conversation." })));
        }
        if (state.chats.length) {
            parts.push(this.historySearch, this.historyList, button('Delete all history', 'danger small', () => send({ type: 'clearHistory' }), 'trash'));
        } else {
            parts.push(
                h(
                    'div',
                    { class: 'empty-card' },
                    icon('history'),
                    h('strong', { text: on ? 'No saved chats yet' : 'History is off' }),
                    h('span', { text: on ? 'Each chat is saved here after every reply.' : 'Turn on "Save chat history" to keep your conversations.' }),
                ),
            );
        }
        content.replaceChildren(...parts);
        this.renderHistoryList();
    }

    private renderHistoryList(): void {
        const state = this.historyState;
        if (!state) {
            return;
        }
        const query = this.historySearch.value.trim().toLowerCase();
        const chats = state.chats.filter((c) => !query || c.title.toLowerCase().includes(query) || (c.workspace ?? '').toLowerCase().includes(query));
        if (!chats.length) {
            this.historyList.replaceChildren(h('p', { class: 'muted small', text: query ? 'No chats match your search.' : '' }));
            return;
        }
        const now = Date.now();
        const nodes: HTMLElement[] = [];
        let group = '';
        for (const chat of chats) {
            const label = groupLabel(chat.updatedAt, now);
            if (label !== group) {
                group = label;
                nodes.push(h('div', { class: 'history-group-title', text: label }));
            }
            const current = chat.id === state.currentId;
            const open = h(
                'button',
                { class: 'history-open', title: current ? 'This chat is open' : 'Open this chat', attrs: { type: 'button' } },
                h('span', { class: 'history-title', text: chat.title || 'Untitled chat' }),
                h('span', {
                    class: 'history-meta',
                    text: [chat.workspace, `${chat.turns} prompt${chat.turns === 1 ? '' : 's'}`, formatAgo(chat.updatedAt)].filter(Boolean).join(' · '),
                }),
            );
            open.addEventListener('click', () => send({ type: 'openChat', id: chat.id }));
            nodes.push(
                h(
                    'div',
                    { class: `history-row${current ? ' current' : ''}` },
                    open,
                    current ? h('span', { class: 'tag', text: 'OPEN' }) : null,
                    iconButton('trash', 'Delete this chat', () => send({ type: 'deleteChat', id: chat.id })),
                ),
            );
        }
        this.historyList.replaceChildren(...nodes);
    }

    private renderLogs(): void {
        const state = this.logsState;
        const content = this.sections.logs.content;
        if (!state) {
            content.replaceChildren(h('p', { class: 'muted small', text: 'Loading…' }));
            return;
        }
        const { stats } = state;
        const tile = (label: string, value: number, sub: string) =>
            h('div', { class: 'tile' }, h('div', { class: 'tile-label', text: label }), h('div', { class: 'tile-value', text: fullNumber(value) }), h('div', { class: 'tile-sub', text: sub }));
        const filterNames: Record<'all' | LogKind, string> = { all: 'All', provider: 'Providers', agent: 'Tasks', extension: 'Extension' };
        const filters = h(
            'div',
            { class: 'filter-row' },
            ...(Object.keys(filterNames) as ('all' | LogKind)[]).map((kind) => {
                const chip = h('button', { class: `nav-chip${this.logFilter === kind ? ' active' : ''}`, text: filterNames[kind], attrs: { type: 'button' } });
                chip.addEventListener('click', () => {
                    this.logFilter = kind;
                    this.renderLogs();
                });
                return chip;
            }),
        );
        const entries = state.entries.filter((e) => this.logFilter === 'all' || e.kind === this.logFilter);

        content.replaceChildren(
            h('div', { class: 'tiles' }, tile('Today', stats.today, 'errors'), tile('Handled', stats.handled, 'recovered automatically'), tile('Need attention', stats.unresolved, 'not recovered')),
            ...(stats.topSources.length
                ? [
                      h('div', { class: 'subhead', text: 'Most frequent today' }),
                      ...stats.topSources.map((s) => h('div', { class: 'source-row' }, h('span', { text: s.source }), h('span', { class: 'muted', text: `×${s.count}` }))),
                  ]
                : []),
            h('div', { class: 'subhead', text: 'Recent' }),
            filters,
            entries.length
                ? h('div', { class: 'log-list' }, ...entries.slice(0, 100).map(logRow))
                : h('div', { class: 'empty-card' }, icon('check'), h('strong', { text: 'Nothing logged' }), h('span', { text: 'Errors and how they were handled will show up here.' })),
            h(
                'div',
                { class: 'key-actions' },
                button('Copy diagnostics', 'secondary small', () => send({ type: 'copyDiagnostics' }), 'copy', 'Copy a report with no API keys, to share when you ask for help'),
                state.entries.length ? button('Clear log', 'danger small', () => send({ type: 'clearLogs' }), 'trash') : null,
            ),
            h('div', { class: 'callout' }, icon('shield'), h('span', { text: 'Logs stay on this computer. API keys are never recorded, and anything that looks like a key is redacted.' })),
        );
    }

    private renderOverview(): void {
        const data = this.data;
        if (!data) {
            return;
        }
        const overview = data.overview;
        const left = overview.promptsLeft;
        const stats = overview.efficiency;
        const today = data.usage.today;
        const tile = (label: string, value: string, sub: string, primary = false) =>
            h('div', { class: `tile${primary ? ' primary' : ''}` }, h('div', { class: 'tile-label', text: label }), h('div', { class: 'tile-value', text: value }), h('div', { class: 'tile-sub', text: sub }));

        const parts: HTMLElement[] = [
            h(
                'div',
                { class: 'tiles' },
                tile(
                    'Prompts left today',
                    left.value === undefined ? '—' : left.atLeast ? `${fullNumber(left.value)}+` : `≈${fullNumber(left.value)}`,
                    left.value === undefined ? 'limits not reported yet' : `~${left.requestsPerPrompt} requests each`,
                    true,
                ),
                tile('Tokens today', compactNumber(tokens(today)), `${fullNumber(today.requests)} requests`),
                tile('Active keys', fullNumber(data.usableKeys), `of ${fullNumber(data.keys.length)} added`),
            ),
            h('div', { class: 'callout' }, icon('info'), h('span', { text: left.basis })),
            h(
                'div',
                { class: 'savings-card' },
                h(
                    'div',
                    { class: 'savings-main' },
                    h('span', { class: 'savings-label', text: 'Saved with your free keys · last 30 days' }),
                    h('span', { class: 'savings-value', text: `≈ ${formatUsd(overview.savings.usd30d)}` }),
                    h('span', { class: 'savings-sub', text: `${formatUsd(overview.savings.usdToday)} today · no subscription, no caps of ours` }),
                ),
                h('p', { class: 'savings-basis', text: overview.savings.basis }),
            ),
            ...data.suggestions.filter((s) => s.level === 'warn').slice(0, 2).map((s) => suggestionCard(s, (provider) => this.openAddKey(provider))),
            h('div', { class: 'subhead', text: 'This project' }),
        ];

        const project = overview.project;
        if (project) {
            const facts = [
                project.git ? 'Git repository' : 'Not a Git repository',
                project.indexedFiles ? `${fullNumber(project.indexedFiles)} files indexed for code search` : 'Code index builds on the first complex task',
                project.instructionsFile ? `Follows ${project.instructionsFile}` : 'No AGENTS.md or similar instructions file',
                `${overview.lessons.length} lesson${overview.lessons.length === 1 ? '' : 's'} in memory`,
            ];
            parts.push(
                h(
                    'div',
                    { class: 'project-card' },
                    h('div', { class: 'project-name' }, icon('folder'), h('span', { text: project.name })),
                    project.stack.length
                        ? h('div', { class: 'stack-list' }, ...project.stack.map((name) => h('span', { class: 'tag', text: name })))
                        : h('span', { class: 'muted small', text: 'Stack not detected from the files in the project root.' }),
                    h('div', { class: 'fact-line' }, ...facts.map((fact) => h('span', { text: fact }))),
                ),
            );
        } else {
            parts.push(h('p', { class: 'muted small', text: 'Open a folder to see its status.' }));
        }

        parts.push(h('div', { class: 'subhead', text: 'Last 7 days' }));
        parts.push(
            stats.tasks
                ? h(
                      'div',
                      { class: 'tiles' },
                      tile('Tasks', fullNumber(stats.tasks), `${Math.round((stats.completed / stats.tasks) * 100)}% completed`),
                      tile('Per task', formatDuration(stats.avgDurationMs), `${compactNumber(stats.avgTokens)} tokens · ${fullNumber(stats.avgRequests)} requests`),
                      tile('Auto-recovered', fullNumber(stats.recoveries), 'handled without stopping'),
                  )
                : h('p', { class: 'muted small', text: 'Stats appear after your first task.' }),
        );

        // The feature switches that were here are on the Behaviour pages now (Quality, and Agent for recovery): a pointer
        // for anyone who looks for them here.
        parts.push(
            h(
                'div',
                { class: 'callout' },
                icon('info'),
                h('span', {}, 'The switches for checks, helpers and learning are in Quality. Limits and working alone are in Agent. ', button('Open Quality', 'link-button', () => this.setActive('quality'))),
            ),
            trustCard(),
        );
        this.sections.overview.content.replaceChildren(...parts);
    }

    private renderLearning(): void {
        const data = this.data;
        if (!data) {
            return;
        }
        const { learning, lessons, features } = data.overview;
        const toggle = features.find((f) => f.id === 'learning');
        const [thisWeek, ...earlier] = learning.weeks;
        const rate = (w: { tasks: number; corrections: number }) => (w.tasks ? w.corrections / w.tasks : 0);
        const before = earlier.filter((w) => w.tasks > 0);
        const beforeRate = before.length ? before.reduce((n, w) => n + rate(w), 0) / before.length : undefined;
        const trend =
            thisWeek && thisWeek.tasks >= 3 && beforeRate !== undefined
                ? rate(thisWeek) < beforeRate
                    ? 'fewer corrections than before'
                    : rate(thisWeek) > beforeRate
                      ? 'more corrections than before'
                      : 'about the same as before'
                : 'needs a few more tasks';
        const tile = (label: string, value: string, sub: string) =>
            h('div', { class: 'tile', title: `${label}: ${value} · ${sub}` }, h('div', { class: 'tile-label', text: label }), h('div', { class: 'tile-value', text: value }), h('div', { class: 'tile-sub', text: sub }));

        type Item = { at: number; title: string; meta: string; icon: IconName; forget: () => void };
        const items: Item[] = [
            ...lessons.map((lesson) => ({
                at: lesson.createdAt,
                title: lesson.text,
                meta: `${lesson.source === 'user' ? 'You asked it to remember' : 'Learned from a correction'} · ${lesson.scope === 'global' ? 'all projects' : 'this project'}`,
                icon: 'brain' as IconName,
                forget: () => send({ type: 'deleteLesson', id: lesson.id }),
            })),
            ...learning.shortcuts.map((shortcut) => ({
                at: shortcut.learnedAt,
                title: `"${shortcut.prompt}" → ${shortcut.command}`,
                meta: `Fyx shortcut · used ${shortcut.uses} time${shortcut.uses === 1 ? '' : 's'} with no model`,
                icon: 'spark' as IconName,
                forget: () => send({ type: 'forgetShortcut', prompt: shortcut.prompt }),
            })),
        ].sort((a, b) => b.at - a.at);

        const sharingNote = h('button', { class: 'link-button', attrs: { type: 'button' }, text: 'See exactly what is sent' });
        sharingNote.addEventListener('click', () => send({ type: 'showShared' }));
        this.sections.learning.content.replaceChildren(
            ...(toggle ? [switchRow(toggle.label, toggle.on, toggle.description, (on) => send({ type: 'setFeature', id: 'learning', on }))] : []),
            learning.sharing === 'blocked'
                ? h('p', { class: 'muted small', text: "Sharing what it learns is off because VS Code's own telemetry is turned off. Nothing is sent." })
                : switchRow(
                      'Share what it learns with every user',
                      learning.sharing === 'on',
                      'Lessons from your corrections, error patterns and how tasks went (never your code, files or prompts) help the agent avoid mistakes for everyone, and their lessons come back to you.',
                      (on) => send({ type: 'setSharing', on }),
                  ),
            ...(learning.sharing === 'blocked' ? [] : [h('p', { class: 'small' }, sharingNote)]),
            crocsLine('Optional and never forced: you can change this any time, and everything works the same without it.', 'left'),
            h(
                'div',
                { class: 'tiles' },
                tile('Learned', fullNumber(lessons.length + learning.shortcuts.length), `${lessons.length} lesson${lessons.length === 1 ? '' : 's'} · ${learning.shortcuts.length} Fyx shortcut${learning.shortcuts.length === 1 ? '' : 's'}`),
                tile('Done with no model', fullNumber(learning.fyxTasks30d), `${compactNumber(learning.tokensSaved30d)} tokens saved, last 30 days`),
                tile('Corrections this week', thisWeek ? `${thisWeek.corrections} of ${thisWeek.tasks}` : '0', trend),
            ),
            h('div', { class: 'subhead', text: 'Week by week' }),
            h(
                'table',
                { class: 'usage-table' },
                h('thead', {}, h('tr', {}, ...['', 'Tasks', 'Finished', 'Corrected', 'Avg tokens', 'By Fyx'].map((t) => h('th', { text: t })))),
                h(
                    'tbody',
                    {},
                    ...learning.weeks.map((w) =>
                        h(
                            'tr',
                            {},
                            h('td', { text: w.label }),
                            h('td', { text: fullNumber(w.tasks) }),
                            h('td', { text: fullNumber(w.completed) }),
                            h('td', { text: fullNumber(w.corrections) }),
                            h('td', { text: w.avgTokens ? compactNumber(w.avgTokens) : '–' }),
                            h('td', { text: fullNumber(w.fyxTasks) }),
                        ),
                    ),
                ),
            ),
            h('div', { class: 'subhead', text: 'What it learned' }),
            items.length
                ? h(
                      'div',
                      { class: 'lesson-list' },
                      ...items.map((item) =>
                          h(
                              'div',
                              { class: 'lesson-item' },
                              icon(item.icon),
                              h('div', { class: 'lesson-main' }, h('div', { text: item.title }), h('div', { class: 'lesson-meta', text: `${item.meta} · ${formatAgo(item.at)}` })),
                              iconButton('trash', 'Forget this', item.forget),
                          ),
                      ),
                  )
                : h('p', { class: 'muted small', text: 'Nothing yet. It learns when you correct its work, when you say "remember that …", and when a short request is done with a single command that Fyx can repeat.' }),
            h(
                'div',
                { class: 'callout' },
                icon('lock'),
                h('span', { text: 'Everything here stays on this computer and is used as instructions for later tasks. It does not change the AI models themselves.' }),
            ),
        );
    }

    private renderHealth(): void {
        const data = this.data;
        if (!data) {
            return;
        }
        const { health } = data;
        const featureOn = (id: string) => data.overview.features.find((f) => f.id === id)?.on !== false;
        const configured = health.roles.filter((r) => r.status !== 'unconfigured');
        const working = configured.filter((r) => r.status === 'ok' || r.status === 'degraded').length;
        const tile = (label: string, value: string, sub: string, tone = '') =>
            h('div', { class: `tile${tone}` }, h('div', { class: 'tile-label', text: label }), h('div', { class: 'tile-value', text: value }), h('div', { class: 'tile-sub', text: sub }));

        const roleCard = (role: RoleHealth) => {
            let empty: HTMLElement | null = null;
            if (!role.entries.length) {
                const off =
                    ((role.id === 'vision' || role.id === 'documents') && !featureOn('readAttachments')) || (role.id === 'learning' && !featureOn('learning'));
                const needs =
                    role.id === 'vision'
                        ? 'No active key can read images. A free Gemini key does this best (Cohere, Mistral, OpenAI and Anthropic keys work too).'
                        : role.id === 'documents'
                          ? 'Scanned PDFs need a Gemini key.'
                          : 'No active key can serve this yet.';
                empty = h(
                    'div',
                    { class: 'health-empty' },
                    h('span', { class: 'muted small', text: off ? 'Turned off in Settings → Quality.' : needs }),
                    off ? null : button('Add a key', 'secondary small', () => this.openAddKey(role.id === 'quick' ? 'groq' : 'gemini'), 'plus'),
                );
            }
            return h(
                'div',
                { class: `health-role ${role.status}` },
                h(
                    'div',
                    { class: 'health-role-head' },
                    h('span', { class: `status-dot ${ROLE_DOT[role.status]}` }),
                    h('strong', { text: role.label }),
                    h('span', { class: 'health-role-status', text: ROLE_TEXT[role.status] }),
                ),
                h('p', { class: 'muted small health-role-desc', text: role.description }),
                empty ??
                    h(
                        'div',
                        { class: 'health-providers' },
                        ...byProvider(role.entries).map((line) => {
                            const id = `${role.id}:${line.provider}`;
                            return providerRow(line, this.healthOpen.has(id), (open) => (open ? this.healthOpen.add(id) : this.healthOpen.delete(id)));
                        }),
                    ),
            );
        };

        this.sections.health.content.replaceChildren(
            h(
                'div',
                { class: 'tiles' },
                tile('Jobs working', `${working} of ${configured.length || health.roles.length}`, 'have a ready key', working < configured.length ? ' warn' : ''),
                tile('Recovered today', fullNumber(health.recoveredToday), 'handled without stopping'),
                tile('Need attention', fullNumber(health.unresolvedToday), 'not recovered today', health.unresolvedToday ? ' warn' : ''),
            ),
            h('p', { class: 'health-summary', text: keepTogether(healthSummary(health.roles)) }),
            ...health.roles.map(roleCard),
            h(
                'div',
                { class: 'key-actions' },
                button('Open logs', 'secondary small', () => this.setActive('logs'), 'pulse'),
                button('Manage keys', 'secondary small', () => this.setActive('keys'), 'key'),
            ),
            h(
                'div',
                { class: 'callout' },
                icon('info'),
                h('span', {
                    text: 'Requests, failures and response times are counted on this computer since VS Code started. When a key fails or hits a limit, the next one in the same job takes over automatically.',
                }),
            ),
        );
    }

    private renderModel(): void {
        const data = this.data;
        if (!data) {
            return;
        }
        const content = this.sections.model.content;
        const isAuto = data.model === 'auto';
        const withKeys = new Set(data.keys.filter((k) => k.enabled && k.status !== 'invalid').map((k) => k.provider));
        const colon = data.model.indexOf(':');
        const selectedProvider = isAuto ? undefined : data.model.slice(0, colon);
        const selectedModel = isAuto ? undefined : data.model.slice(colon + 1);

        let picker: HTMLElement | null = null;
        if (!isAuto && selectedProvider) {
            const providerSelect = h('select', { class: 'input' });
            for (const p of data.providers) {
                const option = h('option', { text: `${p.label}${withKeys.has(p.id) ? '' : ' (no key)'}`, attrs: { value: p.id } });
                option.selected = p.id === selectedProvider;
                providerSelect.append(option);
            }
            const provider = data.providers.find((p) => p.id === selectedProvider);
            const models = [...new Set([...(provider?.models ?? []), selectedModel ?? ''])].filter(Boolean);
            const modelSelect = h('select', { class: 'input' });
            for (const m of models) {
                const option = h('option', { text: m, attrs: { value: m } });
                option.selected = m === selectedModel;
                modelSelect.append(option);
            }
            providerSelect.addEventListener('change', () => {
                const next = data.providers.find((p) => p.id === providerSelect.value);
                if (next) {
                    send({ type: 'setModel', model: `${next.id}:${next.defaultModel}` });
                }
            });
            modelSelect.addEventListener('change', () => send({ type: 'setModel', model: `${selectedProvider}:${modelSelect.value}` }));
            picker = h('div', { class: 'field-row' }, field('Provider', providerSelect), field('Model', modelSelect));
        }

        const routes = data.routes.map((route) =>
            h(
                'div',
                { class: 'route' },
                h('div', { class: 'route-title' }, h('strong', { text: route.title }), h('span', { class: 'muted', text: route.description })),
                route.steps.length
                    ? h('ol', { class: 'route-steps' }, ...route.steps.map((step) => h('li', { text: step })))
                    : h('p', { class: 'muted small', text: 'No active key can serve this route yet.' }),
            ),
        );

        content.replaceChildren(
            radioCard(
                isAuto,
                'spark',
                'Auto — smart routing',
                'Recommended. Quick questions and small edits go to the fastest model; building, debugging and multi-file work go to the strongest. When a key hits its limit, the next one takes over.',
                () => send({ type: 'setModel', model: 'auto' }),
            ),
            radioCard(
                !isAuto,
                'layers',
                'Specific model',
                'Always start with one model. Your other free keys still take over if it fails.',
                () => {
                    if (isAuto) {
                        const first = data.providers.find((p) => withKeys.has(p.id)) ?? data.providers[0];
                        send({ type: 'setModel', model: `${first.id}:${first.defaultModel}` });
                    }
                },
                picker,
            ),
            h('div', { class: 'subhead', text: 'Routing order with your keys' }),
            ...routes,
        );
    }

    private renderPermissions(): void {
        const data = this.data;
        if (!data) {
            return;
        }
        // One line each, the same words as the menu under the chat box (modes.ts); what asks in every mode is said once, below.
        const choose = (mode: PermissionMode) => {
            data.mode = mode;
            this.renderPermissions();
            this.renderBehaviour();
            send({ type: 'setMode', mode });
        };
        this.sections.permissions.content.replaceChildren(
            ...(Object.keys(MODES) as PermissionMode[]).map((mode) => radioCard(data.mode === mode, MODES[mode].icon, MODES[mode].label, `${MODES[mode].description}.`, () => choose(mode))),
            h('div', { class: 'callout' }, icon('shield'), h('span', { text: ALWAYS_ASKS })),
            h(
                'div',
                { class: 'callout' },
                icon('info'),
                h('span', {}, 'Long tasks can also carry on by themselves without asking at each routine step. ', button('Agent settings', 'link-button', () => this.setActive('agent'))),
            ),
        );
    }
}
