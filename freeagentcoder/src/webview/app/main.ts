import './fonts.css';
import './styles.css';
import { mentionAtCaret } from '../../agent/mentions';
import { compactNumber, formatAgo } from '../../shared/format';
import { PICKER_ACCEPT } from '../../shared/formats';
import type { AttachmentInput, PermissionMode, ServerView, SettingsSection, SettingsView, ToWebview, UpdateView } from '../../shared/protocol';
import { runningWords } from '../../servers/view';
import type { SuggestionCategory, WelcomeSuggestion } from '../../welcome/suggest';
import { crocsLine, crocsLink, openCrocs, setCrocsSharing } from './crocs';
import { triesFor } from '../../fyx/tries';
import { Pet } from './pet';
import { fyxButton, fyxEdge, fyxInstall, fyxIslandEl, fyxIslandLive, fyxOut, fyxPage, fyxTask, fyxTries, setFyx } from './fyxCard';
import { bonusClaimed, openWelcome } from './welcome';
import { button, fill, h, iconButton, send } from './dom';
import { icon, type IconName } from './icons';
import { PlanBar } from './plan';
import { parseEstimate } from './taskTime';
import { PromptRail } from './promptRail';
import { BUILD_PROVIDERS } from '../../shared/keyFormat';
import { freeKeysCard, SettingsPanel, setupGuide } from './settings';
import { filterCommands, SLASH_COMMANDS, slashAt, type SlashCommand, type SlashId } from './slashCommands';
import { friendlyModel, Transcript } from './transcript';
import { workingMark } from './working';
import fyxHero from './fyx/hero.webp';
// The permission modes in one line each, the same words as Settings > Permissions.
import { MODES } from './modes';
import { modelPill, noteModel, noteSwitch, type LiveModel } from './modelPill';

/** The model answering the running task, and whether it moved to another one; none between tasks. */
let liveModel: LiveModel | undefined;


type MenuItem =
    | { kind: 'header'; label: string }
    | { kind: 'item'; label: string; description?: string; icon?: IconName; selected?: boolean; run: () => void };

let settings: SettingsView | undefined;
let running = false;
/** Messages waiting for the running task, as the extension last sent them. */
let queued: string[] = [];
let hasWorkspace = true;
let lastPrompt = '';
let usage: { sessionTokens: number; contextTokens: number; contextLimit: number; contextParts?: { instructions: number; tools: number; chat: number; results: number } } = { sessionTokens: 0, contextTokens: 0, contextLimit: 0 };
let attachments: AttachmentInput[] = [];
let correctionMode = false;

const ACCEPT = PICKER_ACCEPT;
const MAX_ATTACHMENTS = 10;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const LONG_PASTE_CHARS = 4_000;
const LONG_PASTE_LINES = 80;
const PLACEHOLDER = 'Ask FreeAgentCoder to build, fix or explain… (@ for a file, / for commands)';

/** The message box's hint, short enough for the panel's width: in a narrow panel its second line was cut in half. */
function idlePlaceholder(): string {
    const width = document.documentElement.clientWidth;
    return width < 360 ? 'Build or fix… (@ file, / commands)' : width < 500 ? 'Build, fix or explain… (@ for a file, / for commands)' : PLACEHOLDER;
}

const app = document.getElementById('app') as HTMLElement;

// The tab already says FreeAgentCoder, so the header names the chat instead: "New chat", then its first request.
const chatName = h('span', { class: 'chat-name-text', text: 'New chat' });
const chatButton = h('button', { class: 'chat-name', attrs: { type: 'button' }, title: 'All chats' }, chatName, icon('chevronDown', 'caret'));
chatButton.addEventListener('click', () => openSettings('history'));
const header = h(
    'header',
    { class: 'app-header' },
    // The chat's name alone: the editor tab (or the activity bar) already shows the mark just above it.
    h('div', { class: 'brand' }, chatButton),
    h(
        'div',
        { class: 'header-actions' },
        fyxButton(),
        iconButton('plus', 'New chat', () => send({ type: 'newChat' })),
        iconButton('history', 'Chat history', () => openSettings('history')),
        iconButton('gear', 'Settings', () => openSettings()),
    ),
);
/**
 * The dev servers running on this computer, always in sight: a green button in the header with how many, and a list
 * under it (and on the home screen) with each address, its project, and Open and Stop. Two servers from an old test
 * held 5173 and 4000 with nothing anywhere to say so.
 */
let servers: ServerView[] = [];
const runningLabel = h('span', { class: 'running-long', text: '' });
/** On a narrow panel: the count alone beside the dot. */
const runningShort = h('span', { class: 'running-short', text: '' });
const runningButton = h('button', { class: 'running-pill', hidden: true, attrs: { type: 'button', 'aria-expanded': 'false' } }, h('span', { class: 'running-dot', attrs: { 'aria-hidden': 'true' } }), runningLabel, runningShort);
// In the composer's row with the mode and the model, and its list opens just above the box, where the eyes already are
// (the owner, 28 Nov: "like Claude's 1 agent", not a panel dropping from the top).
const runningPanel = h('div', { class: 'running-panel', hidden: true, attrs: { role: 'region', 'aria-label': 'Running servers' } });

/** The address with its port standing out; a click copies it, and says so. */
function serverAddress(server: ServerView): HTMLElement {
    const host = server.url.replace(/^https?:\/\//, '').replace(/\/$/, '');
    const cut = host.lastIndexOf(':') + 1;
    const copied = h('span', { class: 'server-copied', attrs: { 'aria-live': 'polite' } });
    const address = h(
        'button',
        { class: 'server-url', attrs: { type: 'button' }, title: `Copy ${server.url}` },
        h('span', { text: host.slice(0, cut) }),
        h('strong', { class: 'server-port', text: host.slice(cut) }),
        // Shown on hover, so the copy is found without another icon on every row.
        h('span', { class: 'server-copy-icon', attrs: { 'aria-hidden': 'true' } }, icon('copy')),
        copied,
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    address.addEventListener('click', () => {
        send({ type: 'copy', text: server.url });
        copied.textContent = 'Copied';
        clearTimeout(timer);
        timer = setTimeout(() => (copied.textContent = ''), 1500);
    });
    return address;
}

/** Each server where it is in its life: running (Open, Stop), starting (Stop), stopping, or failed with why. */
function serverList(list: ServerView[]): HTMLElement {
    return h(
        'ul',
        { class: 'server-list' },
        ...list.map((server) => {
            const meta = `${server.project} · ${server.tool}${server.ours ? '' : ' · started outside FreeAgentCoder'}`;
            const state = server.state;
            const head =
                state === 'failed'
                    ? h('span', { class: 'server-state failed', text: `Failed: ${server.detail ?? 'it stopped'}`, title: server.detail })
                    : state === 'starting' && !server.url
                      ? h('span', { class: 'server-state', text: 'Starting…', title: server.detail })
                      : serverAddress(server);
            const status = state === 'starting' ? ' · starting' : state === 'stopping' ? ' · stopping…' : '';
            // Beside "running": whether the site's pages reach their API, and whether a server that does not reload
            // by itself needs a restart for what changed.
            const reaches = server.reaches
                ? h('span', {
                      class: `server-hint${server.reaches.ok ? ' ok' : ' warn'}`,
                      text: server.reaches.ok ? `Reaches its API on :${server.reaches.port}` : `Its API on :${server.reaches.port} is not running, so the pages cannot load data`,
                  })
                : null;
            const restart = server.restart?.length
                ? h('span', {
                      class: 'server-hint warn',
                      text: `Restart needed: ${server.restart.join(', ')} changed, and it does not reload by itself. Stop it and start it again.`,
                  })
                : null;
            return h(
                'li',
                { class: `server-row${state ? ` is-${state}` : ''}` },
                h('span', { class: `running-dot${state ? ` ${state}` : ''}`, attrs: { 'aria-hidden': 'true' } }),
                h('div', { class: 'server-main' }, head, h('span', { class: 'server-meta', text: meta + status, title: `${meta}${server.pid ? ` · process ${server.pid}` : ''}` }), reaches, restart),
                state === undefined ? button('Open', 'secondary small', () => send({ type: 'openServer', url: server.url }), 'external', `Open ${server.url}`) : null,
                state === undefined || (state === 'starting' && server.pid)
                    ? button('Stop', 'secondary small danger', () => send({ type: 'stopServer', pid: server.pid }), 'stop', state === 'starting' ? 'Stop it while it starts' : `Stop the server on port ${server.port}`)
                    : null,
            );
        }),
    );
}

function renderRunning(): void {
    // Always there, as Claude's "0 agents" is (the owner, 28 Nov): the count in words, a green dot that glows while
    // something runs, a plain dark one when nothing does.
    runningButton.hidden = false;
    runningLabel.textContent = runningWords(servers) || '0 running';
    runningShort.textContent = String(servers.length);
    runningButton.setAttribute('aria-label', `Servers: ${runningLabel.textContent}`);
    runningButton.classList.toggle('idle', !servers.length);
    runningButton.classList.toggle('has-failed', servers.some((s) => s.state === 'failed'));
    runningButton.title = servers.length
        ? servers.map((s) => `${s.url || s.detail || ''} · ${s.project}${s.state ? ` (${s.state})` : ''}`).join('\n')
        : 'Nothing is running on this computer. An app the agent starts shows here, with Open and Stop.';
    if (!runningPanel.hidden) {
        // A close button beside Refresh (22 Nov): the only way to put it away was the header's chip again.
        const close = iconButton('close', 'Close', closeRunning);
        fill(
            runningPanel,
            h('div', { class: 'running-head' }, h('span', { text: 'Running on this computer' }), h('span', { class: 'running-actions' }, button('Refresh', 'link-button', () => send({ type: 'refreshServers' })), close)),
            servers.length ? serverList(servers) : h('p', { class: 'running-none', text: 'Nothing is running. An app the agent starts shows here, with its address, Open and Stop.' }),
        );
    }
}

// Drawn at once, "0 running", before the first list of servers comes.
renderRunning();

/** The servers panel takes or gives back height: someone following the newest rows stays with them. */
function keepFollowing(): void {
    const following = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
    if (following) {
        requestAnimationFrame(() => (scroller.scrollTop = scroller.scrollHeight));
    }
}

function closeRunning(): void {
    keepFollowing();
    runningPanel.hidden = true;
    runningButton.setAttribute('aria-expanded', 'false');
    runningButton.focus();
}

runningPanel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
        closeRunning();
    }
});

runningButton.addEventListener('click', () => {
    keepFollowing();
    runningPanel.hidden = !runningPanel.hidden;
    runningButton.setAttribute('aria-expanded', String(!runningPanel.hidden));
    renderRunning();
    if (!runningPanel.hidden) {
        send({ type: 'refreshServers' });
    }
});

/**
 * A newer version is out, or this one was just installed: a card under the header, on the home screen and in a chat,
 * until it is dismissed. A notification in the corner was gone in seconds and easy to miss.
 */
const updateBox = h('div', { class: 'update-card', hidden: true, attrs: { role: 'status' } });

function renderUpdate(notice: UpdateView | null): void {
    if (!notice) {
        updateBox.hidden = true;
        fill(updateBox);
        return;
    }
    if (notice.kind === 'rate') {
        fill(
            updateBox,
            h(
                'div',
                { class: 'update-head' },
                icon('mark'),
                h('span', { class: 'update-title', text: 'Is FreeAgentCoder helping you?' }),
                iconButton('close', 'Not now', () => send({ type: 'updateAction', action: 'dismiss' })),
            ),
            h('p', { class: 'update-text', text: notice.text }),
            h(
                'div',
                { class: 'update-actions' },
                button('Rate it', 'primary small', () => send({ type: 'updateAction', action: 'rate' })),
                button('Not now', 'secondary small', () => send({ type: 'updateAction', action: 'dismiss' })),
            ),
        );
        updateBox.hidden = false;
        return;
    }
    const available = notice.kind === 'available';
    // The first line leads; any after it are a short list.
    const [lead, ...points] = notice.text.split('\n');
    fill(
        updateBox,
        h(
            'div',
            { class: 'update-head' },
            icon(available ? 'spark' : 'check'),
            h('span', { class: 'update-title', text: available ? `Update available: FreeAgentCoder ${notice.version}` : `Updated to FreeAgentCoder ${notice.version}` }),
            iconButton('close', 'Dismiss', () => send({ type: 'updateAction', action: 'dismiss' })),
        ),
        h('p', { class: 'update-text', text: lead }),
        points.length ? h('ul', { class: 'update-list' }, ...points.map((point) => h('li', { text: point }))) : null,
        h(
            'div',
            { class: 'update-actions' },
            available ? button('Update', 'primary small', () => send({ type: 'updateAction', action: 'update' }), 'refresh') : null,
            available ? null : button('Got it', 'primary small', () => send({ type: 'updateAction', action: 'dismiss' }), 'check'),
            button(available ? 'What’s new' : 'See all changes', 'secondary small', () => send({ type: 'updateAction', action: 'notes' })),
            available ? button('Later', 'secondary small', () => send({ type: 'updateAction', action: 'dismiss' })) : null,
        ),
    );
    updateBox.hidden = false;
}

/** The open project in one quiet line: its name, git branch and what it is built with (four, then "+2"). */
function projectHeader(project: { name: string; branch?: string; tech: string[] }): HTMLElement {
    const shown = project.tech.slice(0, 4);
    const more = project.tech.length - shown.length;
    return h(
        'div',
        { class: 'project-line', title: [project.name, project.branch && `branch ${project.branch}`, project.tech.join(', ')].filter(Boolean).join(' · ') },
        icon('folder'),
        h('span', { class: 'project-name', text: project.name }),
        project.branch ? h('span', { class: 'project-branch' }, icon('branch'), h('span', { text: project.branch })) : null,
        ...shown.map((name) => h('span', { class: 'project-tech', text: name })),
        more > 0 ? h('span', { class: 'project-tech more', text: `+${more}` }) : null,
    );
}

/**
 * On the home screen: the servers still running, in one slim line, so a person sees them before starting something new
 * without a card pushing what to start below the box (the redesign brief, 16 Dec). Its press opens the full list with
 * Open and Stop, the same one the composer's "2 running" opens.
 */
function runningLine(): HTMLElement | null {
    if (!servers.length) {
        return null;
    }
    const failed = servers.some((s) => s.state === 'failed');
    const ports = servers.map((s) => (s.url ? `:${s.url.replace(/\/$/, '').split(':').pop()}` : '')).filter(Boolean);
    const line = h(
        'button',
        { class: 'running-line', attrs: { type: 'button' }, title: 'Show the servers, with Open and Stop' },
        h('span', { class: `running-dot${failed ? ' failed' : ''}`, attrs: { 'aria-hidden': 'true' } }),
        h('span', { class: 'running-line-words', text: `Servers: ${runningWords(servers)}` }),
        ports.length ? h('span', { class: 'running-line-ports', text: `localhost${ports.join(' · ')}` }) : null,
        h('span', { class: 'running-line-open', text: 'Open or stop' }),
    );
    line.addEventListener('click', () => {
        if (runningPanel.hidden) {
            runningButton.click();
        }
        runningPanel.querySelector<HTMLElement>('button')?.focus();
    });
    return line;
}

const banner = h('button', { class: 'banner', hidden: true, attrs: { type: 'button' } });
banner.addEventListener('click', () => openSettings(settings?.usableKeys ? 'usage' : 'keys'));

/** Fyxie, the pet on the box's top edge: only on a fresh page with no task (pet.ts). */
const pet = new Pet();
const welcome = h('div', { class: 'welcome' });
const list = h('div', { class: 'transcript' });
const scroller = h('main', { class: 'scroller' }, welcome, list);
const planBar = new PlanBar(scroller);
const promptRail = new PromptRail(scroller, list);
const transcript = new Transcript(scroller, list, () => updateEmpty(), (plan) => planBar.show(plan));

const input = h('textarea', { class: 'composer-input', attrs: { rows: '1', placeholder: idlePlaceholder() } });
const modeButton = h('button', { class: 'pill', attrs: { type: 'button' } });
const modelButton = h('button', { class: 'pill', attrs: { type: 'button' } });
const sendButton = h('button', { class: 'send-btn', attrs: { type: 'button' } });
const menu = h('div', { class: 'menu', hidden: true });
const fileInput = h('input', { hidden: true, attrs: { type: 'file', multiple: '', accept: ACCEPT } });
// "+" holds what can go with a message (files, a project file, a web page) and the way to every command.
const addButton = iconButton('plus', 'Add files, a project file or a web page. Type / for every command.', () => openAddMenu());
// Every command, one press away, as Claude's composer has it (the owner, 28 Nov).
const slashButton = h('button', { class: 'icon-btn slash-btn', title: 'Commands (or type / at the start of a message)', attrs: { type: 'button', 'aria-label': 'Commands' } }, h('span', { class: 'slash-glyph', text: '/' }));
slashButton.addEventListener('click', (event) => {
    event.stopPropagation();
    if (slash && !menu.hidden) {
        closeMenu();
        return;
    }
    writeAtStart('/');
    checkSlash();
});
const attachRow = h('div', { class: 'attach-row', hidden: true });
/** Messages typed while a task runs: sent when it finishes, or one of them now, as a note it reads at its next step. */
const queueBox = h('div', { class: 'queue-box', hidden: true, attrs: { role: 'region', 'aria-label': 'Messages waiting for this task' } });
function renderQueue(items: string[]): void {
    queueBox.hidden = !items.length;
    fill(
        queueBox,
        h('div', { class: 'queue-head', text: items.length === 1 ? 'Sent when this task finishes' : `${items.length} messages, sent together when this task finishes` }),
        ...items.map((text, index) =>
            h(
                'div',
                { class: 'queue-item' },
                h('span', { class: 'queue-text', text, attrs: { title: text } }),
                running ? button('Send as a note now', 'link-button', () => send({ type: 'steer', index }), undefined, 'The agent reads it before its next step, without stopping') : null,
                iconButton('close', 'Remove this message', () => send({ type: 'unqueue', index })),
            ),
        ),
    );
}
const composer = h(
    'div',
    { class: 'composer' },
    menu,
    queueBox,
    attachRow,
    input,
    h('div', { class: 'composer-bar' }, addButton, slashButton, modeButton, modelButton, runningButton, h('span', { class: 'spacer' }), sendButton),
    fileInput,
);
/** The ring of colour that sweeps once around the box when a prompt is sent. */
const sendGlow = h('div', { class: 'send-glow', attrs: { 'aria-hidden': 'true' } });
sendGlow.addEventListener('animationend', () => sendGlow.classList.remove('go'));
function playSendGlow(): void {
    // Start the sweep at the send button, wherever the box's shape puts it.
    const box = sendGlow.getBoundingClientRect();
    const target = sendButton.getBoundingClientRect();
    if (box.width && target.width) {
        const dx = target.left + target.width / 2 - (box.left + box.width / 2);
        const dy = target.top + target.height / 2 - (box.top + box.height / 2);
        sendGlow.style.setProperty('--start', `${(Math.atan2(dx, -dy) * 180) / Math.PI}deg`);
    }
    sendGlow.classList.remove('go');
    void sendGlow.offsetWidth; // restart the animation when prompts are sent in quick succession
    sendGlow.classList.add('go');
}
const foot = h('div', { class: 'composer-foot' });
const toast = h('div', { class: 'toast', hidden: true, attrs: { role: 'status' } });

const settingsPanel = new SettingsPanel({ close: closeSettings, toast: showToast });
app.append(h('div', { class: 'chat' }, header, updateBox, banner, h('div', { class: 'chat-body' }, fyxIslandEl(), scroller, planBar.el, promptRail.el), h('div', { class: 'composer-wrap' }, runningPanel, h('div', { class: 'composer-shell' }, sendGlow, pet.el, composer), foot)), settingsPanel.el, toast);

function openSettings(section?: SettingsSection): void {
    closeMenu();
    app.classList.add('show-settings');
    settingsPanel.show(section);
}

function closeSettings(): void {
    app.classList.remove('show-settings');
    input.focus();
}

function modelName(ref: string): string {
    if (ref === 'fyx') {
        return 'Fyx';
    }
    const colon = ref.indexOf(':');
    return colon > 0 ? (ref.slice(colon + 1).split('/').pop() ?? ref) : ref;
}

/** A welcome bonus not yet claimed: one click on the welcome screen. */
let bonusOffer: number | undefined;
/** The bonus not yet claimed, as a quiet link in the footer: a gift pill on the home screen read as an advert. */
/** A status line item's words, in full and short: a narrow panel shows the short ones, so nothing stacks or hides. */
function footWords(long: string, short: string): HTMLElement {
    return h('span', { class: 'foot-words' }, h('span', { class: 'foot-long', text: long }), short ? h('span', { class: 'foot-short', text: short }) : null);
}

function bonusLink(): HTMLElement | null {
    if (!bonusOffer) {
        return null;
    }
    const link = h(
        'button',
        { class: 'foot-link foot-bonus', title: `${compactNumber(bonusOffer)} free bonus tokens, once: they are used when your keys or the daily trial run out. Click to claim them.`, attrs: { type: 'button' } },
        footWords(`+${compactNumber(bonusOffer)} bonus · Claim`, `+${compactNumber(bonusOffer)}`),
    );
    link.addEventListener('click', () => {
        link.setAttribute('disabled', '');
        send({ type: 'claimBonus' });
    });
    return link;
}

/**
 * The mark on the home screen, in its three pieces: its brackets ease apart and fit back once when the panel opens,
 * the movement the status line makes while a task works. Only the first time: the home screen is drawn again as
 * settings arrive, and a mark that moved each time would fidget.
 */
let markShown = false;
function welcomeMark(): HTMLElement {
    const mark = workingMark();
    mark.classList.add('welcome-mark');
    if (markShown) {
        mark.classList.add('still');
    }
    markShown = true;
    return mark;
}

/** The key setup was opened from the gentle trial offer; hidden again by Not now. Kept for this view only, not saved. */
let keyOfferOpen = false;
let offerDismissed = false;
/** How many suggestions the home screen shows before "More ideas", and how many recent chats. */
const QUICK_SHOWN = 4;
const RECENT_SHOWN = 3;
let moreIdeasOpen = false;

function renderWelcome(): void {
    // Once the page is drawn, the otter takes the side with no small buttons.
    queueMicrotask(() => pet.settle());
    // A new person builds on the free trial right away: the wall of key cards only comes up when the trial is off or spent
    // (the owner, 30 Nov: "the first screen dumped keys on them; it looked like it only works by adding keys"). On the trial,
    // one calm line until their first build, then a gentle "add a free key for no daily cap" offer they can open or wave away.
    const hasKeys = (settings?.usableKeys ?? 0) > 0;
    const onTrial = !hasKeys && !!settings?.trialReady;
    // Not before the settings have arrived: the key list flashed up for a moment on every start (22 Dec).
    const needsKey = !!settings && !hasKeys && !onTrial;
    // A task left paused is a chat to go back to: it leads the recent chats, above what to start next.
    const items = settings?.welcome?.items ?? [];
    const paused = items.filter((item) => item.action === 'openChat' && item.chatId);
    const ideas = items.filter((item) => !paused.includes(item));
    const checklist = hasWorkspace && !needsKey && settings?.firstRun?.length ? firstRunCard(settings.firstRun) : null;
    fill(
        welcome,
        fyxEdge(),
        // The mark beside the name, one line: the way the brand is written, not a logo above a heading.
        h('h1', { class: 'welcome-brand' }, welcomeMark(), h('span', { text: 'FreeAgentCoder' })),
        h('p', { class: 'welcome-sub', text: 'Builds, fixes, runs and tests your app, on free AI models.' }),
        // The project and the promise about its chats, on one quiet line under the name.
        h(
            'div',
            { class: 'welcome-meta' },
            hasWorkspace && settings?.welcome?.project ? projectHeader(settings.welcome.project) : null,
            // Exact: the chats stay here, and the link says what does reach an AI provider (the CROCS page).
            crocsLine('Chats stay on this computer.', 'center', 'What is sent'),
        ),
        tourLine(),
        !hasWorkspace
            ? h(
                  'div',
                  { class: 'card setup' },
                  h('div', { class: 'card-head' }, icon('folder'), h('span', { class: 'card-title', text: 'Open a project folder' })),
                  h('div', { class: 'card-body' }, h('p', { class: 'muted', text: 'FreeAgentCoder works inside a folder so it can read, create and run files.' }), button('Open Folder', 'primary small', () => send({ type: 'openFolder' }), 'folder')),
              )
            : null,
        // The true wall (no key and no trial): the key setup, as before.
        needsKey && settings
            ? setupGuide(settings, (provider) => {
                  openSettings('keys');
                  settingsPanel.addKey(provider);
              })
            : null,
        needsKey ? h('p', { class: 'welcome-note' }, icon('lock'), 'Keys stay on this device, encrypted in VS Code Secret Storage. ', crocsLink()) : null,
        needsKey ? freeKeysCard() : null,
        // On the trial: a calm line, or (after the first build) the gentle offer, or the key setup once they open it.
        ...(onTrial && settings ? trialKeyArea(settings) : []),
        // One order, nothing twice (the owner, 21 Nov: "prioritizing and managing them, not clumsy and stacked"): what a
        // new person must do first (a folder, a key, above), then their next step (the checklist), then a task left
        // paused and the last three chats, then what to start (only once the checklist is done: it already holds them), and
        // only then what is running (the redesign brief, 16 Dec: the servers card pushed every suggestion under the box).
        // Fyx last.
        checklist,
        hasWorkspace ? pickUp(paused) : null,
        // Someone who comes back mostly carries on: their last three chats, slim, before new ideas (the owner, 22 Dec). Six
        // of them had pushed the ideas under the box; three do not. A new person has none and starts with the ideas.
        hasWorkspace ? recentChats((settings?.welcome?.recent ?? []).filter((chat) => !paused.some((item) => item.chatId === chat.id)).slice(0, RECENT_SHOWN)) : null,
        checklist
            ? null
            : hasWorkspace && settings?.welcome && ideas.length
            ? personalSuggestions(settings.welcome.heading, ideas, needsKey)
            : startCards(hasWorkspace && !needsKey),
        hasWorkspace ? runningLine() : null,
        // Fyx, coming soon: one quiet line, after everything there is to do now. Once it can be downloaded, the
        // header's icon and the new-chat edge tab offer it.
        teaserOnThisVisit() && !fyxOut() ? fyxTeaser() : null,
        // The keys and the model are said once, in the footer and on the model button, not again here.
    );
}

/**
 * On the free trial, nothing about keys is pushed before the first build: one calm line that it is enough to start. After
 * their first build, a gentle card that the daily cap can be lifted with a free key — opened only if they want it, or waved
 * away (the owner, 30 Nov: "after the first build, a clean 'want more?' — only bring the key setup if they show interest").
 */
function trialKeyArea(s: SettingsView): (Node | null)[] {
    if (keyOfferOpen) {
        return [
            h('p', { class: 'welcome-note' }, icon('lock'), 'Keys stay on this device, encrypted in VS Code Secret Storage. ', crocsLink()),
            setupGuide(s, (provider) => {
                openSettings('keys');
                settingsPanel.addKey(provider);
            }) ?? null,
            // Which other providers are free is a reference, kept in Settings: not stacked here (the owner, 17 Dec).
            linkButton('Not now', 'welcome-later', () => {
                keyOfferOpen = false;
                renderWelcome();
            }),
        ];
    }
    if (!s.builtOnce || offerDismissed) {
        return [h('p', { class: 'welcome-trial' }, icon('spark'), h('span', { text: 'On the free trial — enough to start building now, no key needed.' }))];
    }
    return [moreCapacityCard()];
}

/**
 * After the first build: the key setup as kit worth having, not a warning (the owner, 17 Dec: "a must dev gear... more
 * beautiful and premium", "more keys, unstoppable"). What each free provider brings, in one line each, and one button.
 * Shown only on the trial, once something was built, until it is opened or waved away.
 */
function moreCapacityCard(): HTMLElement {
    return h(
        'div',
        { class: 'card trial-offer key-kit' },
        h('p', { class: 'key-kit-eyebrow', text: 'Your first build is done' }),
        h('h2', { class: 'key-kit-title', text: 'Make the next ones unstoppable' }),
        h('p', {
            class: 'key-kit-lead',
            text: 'The free trial has a daily limit, and its models are shared with everyone. Your own free keys give you your own limits, and when one provider is busy, the next takes over.',
        }),
        h(
            'ul',
            { class: 'key-kit-grid' },
            ...BUILD_PROVIDERS.map((p) => h('li', {}, h('strong', { text: p.name }), h('span', { text: p.gives }))),
        ),
        h('p', { class: 'key-kit-facts' }, icon('lock'), h('span', { text: 'About a minute each · no card · keys stay on this computer' })),
        h(
            'div',
            { class: 'trial-offer-acts' },
            button('Set up my free keys', 'primary small', () => {
                keyOfferOpen = true;
                renderWelcome();
            }, 'key'),
            linkButton('Maybe later', '', () => {
                offerDismissed = true;
                renderWelcome();
            }),
        ),
    );
}

function linkButton(text: string, cls: string, onClick: () => void): HTMLElement {
    const el = h('button', { class: `link-button ${cls}`.trim(), attrs: { type: 'button' }, text });
    el.addEventListener('click', onClick);
    return el;
}

/**
 * For someone new, one quiet line to VS Code's own Getting started walkthrough, high up so the key cards below cannot bury
 * it (the owner, 30 Nov: a clear tutorial, simple and skippable, no paragraphs). It goes once they are not new.
 */
function tourLine(): HTMLElement | null {
    if (!settings?.newHere) {
        return null;
    }
    const link = h('button', { class: 'link-button', attrs: { type: 'button' }, text: 'Take the 1-minute tour' });
    link.addEventListener('click', () => send({ type: 'openTour' }));
    return h('p', { class: 'welcome-tour' }, h('span', { text: 'New here? ' }), link);
}

/**
 * The suggestions made for this folder and this person: a paused task to pick up first, then what fits the project
 * and what they do most. A prompt that ends open ("for ", ": ") is left in the box for them to finish.
 *
 * Cards, in a grid that follows the panel's width (the owner, 4 Dec: full-width bars "look cheap" beside the task
 * cards). Each one is the same thing to read: the icon in its own tile, what it does, one line saying how, and the
 * tag. The task left paused keeps the whole first row, since it is the one thing to pick up.
 */
function personalSuggestions(heading: string, items: WelcomeSuggestion[], needsKey: boolean): HTMLElement {
    // Only what can be done here and now: the checks need a model (a key or the trial), and "Run it locally" says nothing
    // while this project's own server is already running (the running line under the ideas shows it, with Open).
    const name = settings?.welcome?.project?.name;
    const serving = !!name && servers.some((s) => !s.state && s.project.split(' · ')[0] === name);
    const fitting = items.filter((item) => (!needsKey || item.action !== 'test') && !(serving && item.id === 'run'));
    // The best four in the first view (the redesign brief, 16 Dec: 3–4 quick actions in sight); the rest one press away,
    // grouped by what they do, so the whole range is there to explore without scrolling past it every time.
    const quick = fitting.slice(0, QUICK_SHOWN);
    const rest = fitting.slice(QUICK_SHOWN);
    const more = rest.length
        ? linkButton(moreIdeasOpen ? 'Fewer ideas' : `More ideas (${rest.length})`, 'suggestions-more', () => {
              moreIdeasOpen = !moreIdeasOpen;
              renderWelcome();
          })
        : null;
    more?.setAttribute('aria-expanded', String(moreIdeasOpen));
    return h(
        'div',
        { class: 'suggestions' },
        h('div', { class: 'suggestions-head', text: heading }),
        ...quick.map((item) => {
            // A chore done on this computer with no model says so in its tag ("Instant · no AI tokens"); its icon now says
            // what the task is (a play for run, an archive for zip), so the tag is what marks it.
            const kind = item.action === 'openChat' ? ' resume' : item.action === 'test' ? ' test' : item.note === INSTANT ? ' fyx' : '';
            // Why it is offered now, when a fact says so ("Uncommitted changes in git"); otherwise how it is done.
            const line = item.because || item.line;
            const el = h(
                'button',
                { class: `suggestion${kind}`, attrs: { type: 'button' }, title: item.why },
                icon(item.icon),
                h('span', { class: 'suggestion-label', text: item.label }),
                line ? h('span', { class: 'suggestion-line', text: line }) : null,
                item.note ? h('span', { class: 'suggestion-note', text: item.note }) : null,
            );
            el.addEventListener('click', () => useSuggestion(item));
            return el;
        }),
        more,
        moreIdeasOpen && rest.length ? ideasByGroup(rest) : null,
    );
}

/** The groups of "More ideas", in the order they are listed. */
const IDEA_GROUPS: [SuggestionCategory, string][] = [
    ['build', 'Build'],
    ['fix', 'Fix'],
    ['check', 'Check'],
    ['ship', 'Ship'],
    ['learn', 'Learn'],
];

/** The rest of the ideas, a slim row each under its group's name, with why each is offered when a fact says so. */
function ideasByGroup(items: WelcomeSuggestion[]): HTMLElement {
    return h(
        'div',
        { class: 'ideas-all', attrs: { role: 'group', 'aria-label': 'More ideas' } },
        ...IDEA_GROUPS.flatMap(([category, name]) => {
            const group = items.filter((item) => (item.category ?? 'build') === category);
            if (!group.length) {
                return [];
            }
            return [
                h(
                    'div',
                    { class: 'ideas-group' },
                    h('div', { class: 'ideas-group-head', text: name }),
                    ...group.map((item) => {
                        const reason = item.because || item.line;
                        const row = h(
                            'button',
                            { class: 'idea-row', attrs: { type: 'button' }, title: item.why },
                            icon(item.icon),
                            h('span', { class: 'idea-label', text: item.label }),
                            reason ? h('span', { class: 'idea-because', text: reason }) : null,
                        );
                        row.addEventListener('click', () => useSuggestion(item, true));
                        return row;
                    }),
                ),
            ];
        }),
    );
}

/**
 * A suggestion pressed: the checks run and a paused chat reopens as before; a request goes in the box to read and send.
 * From the full list it goes only into an empty box, or over the last idea put there: words being written stay as they are.
 */
function useSuggestion(item: WelcomeSuggestion, onlyIntoEmpty = false): void {
    if (item.action === 'test') {
        send({ type: 'testProject' });
        return;
    }
    if (item.action === 'openChat' && item.chatId) {
        send({ type: 'openChat', id: item.chatId });
        return;
    }
    if (onlyIntoEmpty && input.value.trim() && input.value !== offered.full) {
        input.focus();
        showToast('Your words are in the box: send or clear them first, then pick an idea.', 'info');
        return;
    }
    offerText(item.prompt ?? item.label);
    input.setSelectionRange(input.value.length, input.value.length);
}

/** A task left paused, above everything to start: the one thing to pick up, in one click. */
function pickUp(paused: WelcomeSuggestion[]): HTMLElement | null {
    if (!paused.length) {
        return null;
    }
    return h(
        'div',
        { class: 'recent-chats pick-up' },
        ...paused.map((item) => {
            const title = item.label.replace(/^Pick up:\s*/i, '');
            const row = h(
                'button',
                { class: 'recent-chat paused', attrs: { type: 'button' }, title: [item.because, item.why || title].filter(Boolean).join('. ') },
                icon('history'),
                h('span', { class: 'recent-title', text: title }),
                // When it stopped ("Paused 5 hours ago"), so it is clear this is still the one to pick up.
                item.because ? h('span', { class: 'recent-meta', text: item.because }) : null,
                h('span', { class: 'recent-pick', text: 'Pick up' }),
            );
            row.addEventListener('click', () => send({ type: 'openChat', id: item.chatId! }));
            return row;
        }),
    );
}

/**
 * Under what to start: the last few chats and the way to all of them (a paused task has its own row at the top,
 * pickUp). Three, so they never push the suggestions out of the first view.
 */
function recentChats(chats: NonNullable<NonNullable<SettingsView['welcome']>['recent']>): HTMLElement | null {
    if (!chats.length) {
        return null;
    }
    const all = button('All chats', 'link-button', () => openSettings('history'));
    return h(
        'div',
        { class: 'recent-chats' },
        h('div', { class: 'recent-head' }, h('span', { text: 'Recent chats' }), all),
        ...chats.map((chat) => {
            const open = h(
                'button',
                { class: 'recent-chat', attrs: { type: 'button' }, title: chat.title },
                icon('history'),
                h('span', { class: 'recent-title', text: chat.title }),
                h('span', { class: 'recent-meta', text: [chat.workspace, formatAgo(chat.updatedAt)].filter(Boolean).join(' · ') }),
            );
            open.addEventListener('click', () => send({ type: 'openChat', id: chat.id }));
            // Rename and delete on hover or keyboard focus, so the list stays calm; delete still asks first.
            return h(
                'div',
                { class: 'recent-chat-row' },
                open,
                h(
                    'span',
                    { class: 'recent-actions' },
                    iconButton('pencil', `Rename "${chat.title}"`, () => send({ type: 'renameChat', id: chat.id })),
                    iconButton('trash', `Delete "${chat.title}"`, () => send({ type: 'deleteChat', id: chat.id })),
                ),
            );
        }),
    );
}

/**
 * A first look at what comes next, on the home screen until waved away: Fyx, a beta, with the next update. Only a
 * teaser in 0.6.8 (the owner's choice): no download and no button but the dismiss; Get Fyx comes with Fyx itself.
 */
// One slim row by default, so the home screen's chats and suggestions stay in view; Learn more opens it in place.
let fyxTeaserOpen = false;
/** Whether this visit to the home screen shows the teaser: decided once a visit, then kept even as its count runs out. */
let teaserThisVisit: boolean | undefined;

function teaserOnThisVisit(): boolean {
    if (teaserThisVisit === undefined && settings) {
        teaserThisVisit = settings.fyxTeaser === true;
        if (teaserThisVisit) {
            send({ type: 'fyxTeaserShown' });
        }
    }
    return teaserThisVisit === true;
}

const FYX_POINTS = [
    'Follows your tasks across every app, and tells you the moment one needs you',
    'Keeps your day in view: what you are building, what is next, time to focus',
    'Ask by typing or by voice, without leaving what you are doing',
];

function lessLink(onClick: () => void): HTMLElement {
    const link = h('button', { class: 'link-button fyx-teaser-less', attrs: { type: 'button', 'aria-expanded': 'true' }, text: 'Show less' });
    link.addEventListener('click', onClick);
    return link;
}

function fyxTeaser(): HTMLElement {
    const kicker = h('span', { class: 'fyx-teaser-kicker', text: 'Coming soon' });
    const title = h('span', { class: 'fyx-teaser-title', text: 'Fyx. More than an assistant.' });
    const flip = () => {
        fyxTeaserOpen = !fyxTeaserOpen;
        card.replaceWith(fyxTeaser());
    };
    const body = fyxTeaserOpen
        ? h(
              'div',
              { class: 'fyx-teaser-open' },
              h('img', { class: 'fyx-teaser-pic', attrs: { src: fyxHero, alt: 'A first look at Fyx: your task, its progress and your day, in three designs' } }),
              kicker,
              title,
              h('p', { class: 'fyx-teaser-text', text: 'A new agentic companion, made only for developers, that works beside you personally.' }),
              h('ul', { class: 'fyx-teaser-points' }, ...FYX_POINTS.map((point) => h('li', {}, icon('check'), h('span', { text: point })))),
              lessLink(flip),
          )
        : h(
              'button',
              { class: 'fyx-teaser-row', attrs: { type: 'button', 'aria-expanded': 'false' }, title: 'Learn more about Fyx' },
              h('img', { class: 'fyx-teaser-thumb', attrs: { src: fyxHero, alt: '' } }),
              h('span', { class: 'fyx-teaser-body' }, kicker, title, h('span', { class: 'fyx-teaser-more', text: 'Learn more ›' })),
          );
    if (!fyxTeaserOpen) {
        body.addEventListener('click', flip);
    }
    const card: HTMLElement = h(
        'div',
        { class: `fyx-teaser${fyxTeaserOpen ? ' open' : ''}`, attrs: { role: 'note' } },
        body,
        iconButton('close', 'Dismiss', () => {
            teaserThisVisit = false;
            card.remove();
            send({ type: 'dismissFyxTeaser' });
        }),
    );
    return card;
}

/** The tag on a chore done on this computer with no model ("Fyx" is now the name of the coming companion). */
const INSTANT = 'Instant · no AI tokens';


/** Runs the project's own checks and explains any failure, without the user having to know the commands. */
/**
 * The first-run checklist: three things to try, each with Show me, ticked off as they are done (the extension keeps
 * what is done). Show me puts the request in the box to read and send; the test step runs the project's checks.
 */
function firstRunCard(steps: NonNullable<SettingsView['firstRun']>): HTMLElement {
    const done = steps.filter((step) => step.done).length;
    const card = h(
        'section',
        { class: 'card first-run', attrs: { 'aria-label': 'Three things to try' } },
        h(
            'div',
            { class: 'card-head' },
            icon('spark'),
            h('span', { class: 'card-title', text: 'Three things to try' }),
            h('span', { class: 'first-count', text: `${done} of ${steps.length}` }),
            iconButton('close', 'Hide this list', () => {
                card.remove();
                send({ type: 'dismissFirstRun' });
            }),
        ),
        h(
            'ol',
            { class: 'first-steps' },
            ...steps.map((step) =>
                h(
                    'li',
                    { class: `first-step${step.done ? ' done' : ''}` },
                    h('span', { class: 'first-tick', attrs: { 'aria-label': step.done ? 'Done' : 'Not yet' } }, step.done ? icon('check') : null),
                    h('div', { class: 'first-text' }, h('b', { text: step.title }), h('span', { text: step.why })),
                    step.done
                        ? null
                        : button('Show me', 'secondary small', () => {
                              if (step.prompt) {
                                  offerText(step.prompt);
                              } else {
                                  send({ type: 'testProject' });
                              }
                          }),
                ),
            ),
        ),
    );
    return card;
}

/**
 * Where to start, as four cards that say what the agent can do (a review of the panel, 29 Nov, the owner agreeing): build,
 * fix, run and test, each with its icon and one line. A start that needs words (what to build, what is wrong) is left in the
 * box to finish; Test runs the project's own checks at once.
 */
const START_CARDS: { icon: Parameters<typeof icon>[0]; title: string; line: string; prompt?: string; test?: boolean }[] = [
    { icon: 'spark', title: 'Build a feature', line: 'Make something new', prompt: 'Build ' },
    { icon: 'alert', title: 'Fix a bug', line: 'Find it and repair it', prompt: 'Fix this: ' },
    { icon: 'terminal', title: 'Run my project', line: 'Start it, open a preview', prompt: 'Run the project and open it in a preview' },
    { icon: 'shield', title: 'Test my app', line: 'Run checks, explain fails', test: true },
];

function startCards(canTest: boolean): HTMLElement {
    const cards = START_CARDS.filter((card) => !card.test || canTest);
    return h(
        'div',
        { class: 'start-cards' },
        h('div', { class: 'suggestions-head', text: 'Start with a task' }),
        h(
            'div',
            // How many, so the rows come out even: four go two by two or four across, three go three across.
            { class: `start-grid n${cards.length}` },
            ...cards.map((card) => {
                const el = h('button', { class: 'start-card', attrs: { type: 'button' } }, icon(card.icon), h('span', { class: 'start-title', text: card.title }), h('span', { class: 'start-line', text: card.line }));
                el.addEventListener('click', () => {
                    if (card.test) {
                        send({ type: 'testProject' });
                        return;
                    }
                    offerText(card.prompt ?? card.title);
                    input.setSelectionRange(input.value.length, input.value.length);
                });
                return el;
            }),
        ),
    );
}


/** The open chat's name as the person gave it (Rename); otherwise its first request names it. */
let givenTitle: string | undefined;

function updateEmpty(): void {
    const empty = transcript.isEmpty;
    const title = givenTitle ?? transcript.title;
    chatName.textContent = title ?? 'New chat';
    chatButton.title = title ? `${title}\n\nClick for all chats` : 'All chats';
    welcome.hidden = !empty;
    pet.show(empty && !running);
    fyxPage(empty);
    if (empty) {
        renderWelcome();
    } else {
        // A chat is open: going back to the home screen is a new visit for the teaser.
        teaserThisVisit = undefined;
        fyxTeaserOpen = false;
    }
}

function renderComposer(): void {
    // While a task runs, Fyx's tab sits at the top of the chat and offers to follow it outside VS Code; the home screen
    // puts it back in its own corner when it is drawn.
    fyxTask(running);
    pet.show(transcript.isEmpty && !running);
    if (running) {
        document.querySelector('.chat-body')?.append(fyxEdge());
    }
    const mode = MODES[settings?.mode ?? 'auto-edit'];
    // The words are a class of their own: on a narrow panel they give way and the icon stays, as Claude's do (a rule
    // that hid every span hid the icons too, and left two blank buttons, 28 Nov).
    modeButton.replaceChildren(icon(mode.icon), h('span', { class: 'pill-label', text: mode.label }), icon('chevronDown', 'caret'));
    modeButton.title = `Permissions: ${mode.label}. ${mode.description}`;
    modeButton.setAttribute('aria-label', `Permissions: ${mode.label}`);
    renderModelPill();
    renderSendButton();
    input.placeholder = running ? 'Add a message: it is sent when this task finishes' : idlePlaceholder();
    renderFoot();
}

/**
 * The model pill: the choice between tasks; while one runs, the model actually answering, and "Switched to …" with a
 * dot while the task is on another model than the one it started on (UX phase 6; the task card says the same).
 */
function renderModelPill(): void {
    const model = settings?.model ?? 'auto';
    const chosen = model === 'auto' ? 'Best model' : modelName(model);
    const pill = modelPill(chosen, running ? liveModel : undefined);
    modelButton.classList.toggle('switched', pill.switched);
    fill(
        modelButton,
        icon(model === 'auto' ? 'spark' : model === 'fyx' ? 'bolt' : 'layers'),
        pill.switched ? h('span', { class: 'pill-dot', attrs: { 'aria-hidden': 'true' } }) : null,
        h('span', { class: 'pill-label', text: pill.label }),
        icon('chevronDown', 'caret'),
    );
    modelButton.title = pill.title || (model === 'auto' ? 'Model: Best model. Smart routing: fast models for quick tasks, strong models for builds' : `Model: ${model}`);
    modelButton.setAttribute('aria-label', pill.title ? `Model: ${pill.label}. ${pill.title}` : `Model: ${chosen}`);
}

/** Send; while a task runs, Stop, or (with something typed) Queue it for when the task finishes. */
function renderSendButton(): void {
    const queueing = running && !!input.value.trim();
    sendButton.replaceChildren(icon(running && !queueing ? 'stop' : 'send'));
    sendButton.title = queueing ? 'Queue (Enter): sent when this task finishes' : running ? 'Stop (Esc)' : 'Send (Enter)';
    sendButton.classList.toggle('stop', running && !queueing);
    sendButton.disabled = !running && !input.value.trim() && !attachments.length;
}

/**
 * Two levels, so it reads calmly: what matters while working (keys, prompts left, the chat's context) on top, and the
 * rest (tokens today, CROCS, the bonus) quieter beneath it.
 */
function renderFoot(): void {
    const parts: Node[] = [];
    const quiet: Node[] = [];
    if (settings) {
        const count = settings.usableKeys;
        // No key yet but the trial is live: "Free trial" in a calm dot, not a red "0 keys" that reads as broken (the owner,
        // 30 Nov: "it looked like it only works by adding keys"). With keys, the count as before.
        const onTrialOnly = count === 0 && !!settings.trialReady;
        const keysTitle = count
            ? `${count} API key${count === 1 ? ' is' : 's are'} working now. When one reaches its limit, FreeAgentCoder moves on to the next. Click to see and manage them.`
            : onTrialOnly
            ? 'Running on the free trial, a daily allowance on our keys. Click to add your own free key for no daily cap.'
            : 'No API key is working now. Click to add a free one in a minute.';
        const keyWords = count ? `${count} API key${count === 1 ? '' : 's'}` : onTrialOnly ? 'Free trial' : '0 keys';
        const keyShort = count ? `${count} key${count === 1 ? '' : 's'}` : onTrialOnly ? 'Trial' : '0 keys';
        const keys = h('button', { class: 'foot-link', title: keysTitle, attrs: { type: 'button' } }, h('span', { class: `status-dot ${count || onTrialOnly ? 'active' : 'invalid'}` }), footWords(keyWords, keyShort));
        keys.addEventListener('click', () => openSettings('keys'));
        const today = settings.usage.today.inputTokens + settings.usage.today.outputTokens;
        const usageLink = h(
            'button',
            { class: 'foot-link', title: 'Tokens FreeAgentCoder used today on this computer, across your keys and the free trial. Click for usage and limits.', attrs: { type: 'button' } },
            icon('gauge'),
            footWords(`${compactNumber(today)} used today`, compactNumber(today)),
        );
        usageLink.addEventListener('click', () => openSettings('usage'));
        parts.push(keys);
        quiet.push(usageLink);
        const left = settings.overview.promptsLeft;
        if (left.value !== undefined && settings.usableKeys > 0) {
            const low = !left.atLeast && left.value < 15;
            const leftLink = h(
                'button',
                { class: `foot-link${low ? ' warn' : ''}`, title: `${left.basis} Click for details.`, attrs: { type: 'button' } },
                icon('spark'),
                footWords(`${left.atLeast ? `${left.value}+` : `≈${left.value}`} prompts left`, left.atLeast ? `${left.value}+` : `≈${left.value}`),
            );
            leftLink.addEventListener('click', () => openSettings('overview'));
            parts.push(leftLink);
        }
    }
    if (usage.contextLimit > 0 && usage.contextTokens > 0) {
        // A ring that fills, and on hover what fills it (master plan §5.2 #2): context stays visible, never hidden.
        const percent = Math.min(100, Math.round((usage.contextTokens / usage.contextLimit) * 100));
        const p = usage.contextParts;
        const breakdown = p
            ? `\n\nInstructions ${compactNumber(p.instructions)} · tool definitions ${compactNumber(p.tools)}\nThe conversation ${compactNumber(p.chat)} · tool results ${compactNumber(p.results)}`
            : '';
        const ring = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        ring.setAttribute('viewBox', '0 0 16 16');
        ring.setAttribute('class', 'ctx-ring');
        ring.setAttribute('aria-hidden', 'true');
        ring.innerHTML = `<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-opacity=".25" stroke-width="2.2"/><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" pathLength="100" stroke-dasharray="${percent} 100" transform="rotate(-90 8 8)"/>`;
        parts.push(
            h(
                'span',
                {
                    class: `foot-ctx${percent >= 80 ? ' warn' : ''}`,
                    title: `This chat uses ${compactNumber(usage.contextTokens)} of ${compactNumber(usage.contextLimit)} context tokens.${breakdown}\n\nOlder steps are summarized by themselves when it fills up.`,
                    attrs: { 'aria-label': `Context ${percent}% used` },
                },
                ring as unknown as HTMLElement,
                h('span', { text: `${percent}%` }),
            ),
        );
    }
    const shield = h('button', { class: 'foot-link foot-crocs', title: 'Private: chats stay on this computer and secrets are hidden from the model (CROCS Security). Learn more.', attrs: { type: 'button', 'aria-label': 'Private: CROCS Security' } }, icon('shield'), footWords('Private', ''));
    shield.addEventListener('click', () => openCrocs());
    quiet.push(shield);
    const bonus = bonusLink();
    if (bonus) {
        quiet.push(bonus);
    }
    foot.replaceChildren(h('div', { class: 'foot-main' }, ...parts), h('div', { class: 'foot-sub' }, ...quiet));
}

function renderBanner(): void {
    const warnings = settings?.warnings ?? [];
    banner.hidden = !warnings.length || (settings?.keys.length === 0 && transcript.isEmpty);
    fill(
        banner,
        icon('alert'),
        h('span', { class: 'banner-text', text: warnings[0] ?? '' }),
        warnings.length > 1 ? h('span', { class: 'banner-more', text: `+${warnings.length - 1} more` }) : null,
        icon('chevron'),
    );
    banner.title = warnings.join('\n');
}

let menuAnchor: HTMLElement | undefined;

function openMenu(anchor: HTMLElement, items: MenuItem[]): void {
    if (menuAnchor === anchor && !menu.hidden) {
        closeMenu();
        return;
    }
    menuAnchor = anchor;
    menu.replaceChildren(
        ...items.map((item) => {
            if (item.kind === 'header') {
                return h('div', { class: 'menu-header', text: item.label });
            }
            const row = h(
                'button',
                { class: `menu-item${item.selected ? ' selected' : ''}`, attrs: { type: 'button' } },
                item.icon ? icon(item.icon) : h('span', { class: 'icon' }),
                h('span', { class: 'menu-text' }, h('span', { class: 'menu-label', text: item.label }), item.description ? h('span', { class: 'menu-desc', text: item.description }) : null),
                item.selected ? icon('check', 'menu-check') : null,
            );
            row.addEventListener('click', (event) => {
                // An item may open the next list (All commands, Choose the model), which this click must not close.
                event.stopPropagation();
                closeMenu();
                item.run();
            });
            return row;
        }),
    );
    menu.hidden = false;
}

function closeMenu(): void {
    menu.hidden = true;
    menuAnchor = undefined;
    mention = undefined;
    slash = undefined;
}

function openAddMenu(): void {
    const commands = SLASH_COMMANDS.filter((command) => command.group === 'Context');
    openMenu(addButton, [
        ...commands.map((command): MenuItem => ({ kind: 'item', label: command.label, description: command.description, icon: command.icon, run: () => runSlash(command.id) })),
        { kind: 'header', label: '' },
        {
            kind: 'item',
            label: 'All commands',
            description: 'Or type / at the start of a message',
            icon: 'list',
            run: () => {
                writeAtStart('/');
                checkSlash();
            },
        },
    ]);
}

// @-mentions: typing @ suggests project files; the chosen one is written in as @path.
let mention: { start: number; files: string[]; index: number } | undefined;
let mentionSeq = 0;
let mentionTimer = 0;
let mentionStart = -1;

function checkMention(): void {
    const found = mentionAtCaret(input.value, input.selectionStart ?? input.value.length);
    clearTimeout(mentionTimer);
    if (!found) {
        if (mention) {
            closeMenu();
        }
        return;
    }
    mentionStart = found.start;
    const id = ++mentionSeq;
    mentionTimer = window.setTimeout(() => send({ type: 'findFiles', id, query: found.query }), 60);
}

function showMention(id: number, files: string[]): void {
    if (id !== mentionSeq || mentionStart < 0) {
        return;
    }
    if (!files.length) {
        if (mention) {
            closeMenu();
        }
        return;
    }
    mention = { start: mentionStart, files, index: 0 };
    renderMention();
    menuAnchor = input;
    menu.hidden = false;
}

function renderMention(): void {
    if (!mention) {
        return;
    }
    const current = mention;
    menu.replaceChildren(
        h('div', { class: 'menu-header', text: 'Files' }),
        ...current.files.map((file, index) => {
            const slash = file.lastIndexOf('/');
            const row = h(
                'button',
                { class: `menu-item${index === current.index ? ' active' : ''}`, attrs: { type: 'button' } },
                icon('file'),
                h('span', { class: 'menu-text' }, h('span', { class: 'menu-label', text: file.slice(slash + 1) }), slash > 0 ? h('span', { class: 'menu-desc', text: file.slice(0, slash) }) : null),
            );
            // mousedown, so the input keeps focus and its caret.
            row.addEventListener('mousedown', (event) => {
                event.preventDefault();
                pickMention(index);
            });
            return row;
        }),
    );
}

function pickMention(index: number): void {
    const file = mention?.files[index];
    if (!mention || !file) {
        return;
    }
    const caret = input.selectionStart ?? input.value.length;
    const text = `@${file} `;
    input.value = input.value.slice(0, mention.start) + text + input.value.slice(caret);
    const at = mention.start + text.length;
    closeMenu();
    input.focus();
    input.setSelectionRange(at, at);
    autosize();
    renderComposer();
}

/** Arrow keys, Enter and Tab work the file list while it is open; true when the key was used. */
function mentionKey(event: KeyboardEvent): boolean {
    if (!mention || menu.hidden) {
        return false;
    }
    const count = mention.files.length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        mention.index = (mention.index + (event.key === 'ArrowDown' ? 1 : count - 1)) % count;
        renderMention();
    } else if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') {
        pickMention(mention.index);
    } else if (event.key === 'Escape') {
        closeMenu();
    } else {
        return false;
    }
    event.preventDefault();
    return true;
}

// "/" at the start of the box lists the panel's commands, narrowing as you type (slashCommands.ts).
let slash: { commands: SlashCommand[]; index: number; query: string } | undefined;

function checkSlash(): void {
    const query = slashAt(input.value, input.selectionStart ?? input.value.length);
    const commands = query === undefined ? [] : filterCommands(query);
    if (query === undefined || !commands.length) {
        if (slash) {
            closeMenu();
        }
        return;
    }
    slash = { commands, index: 0, query };
    renderSlash();
    menuAnchor = input;
    menu.hidden = false;
}

function renderSlash(): void {
    if (!slash) {
        return;
    }
    const current = slash;
    const rows: HTMLElement[] = [];
    let group = '';
    current.commands.forEach((command, index) => {
        // In their groups for "/" alone; once narrowed, best first, so the groups would only repeat.
        if (!current.query.trim() && command.group !== group) {
            group = command.group;
            rows.push(h('div', { class: 'menu-header', text: group }));
        }
        // One line each, as Claude's "/" list: the name, and on the right what is set now (the model, the permissions);
        // what it does is its tooltip. Rows with a line under each made a short list fill the panel (28 Nov).
        const value = command.id === 'model' ? (settings?.model ?? 'auto') === 'auto' ? 'Best model' : modelName(settings!.model) : command.id === 'mode' ? MODES[settings?.mode ?? 'auto-edit'].label : undefined;
        const row = h(
            'button',
            { class: `menu-item slash-row${index === current.index ? ' active' : ''}`, title: command.description, attrs: { type: 'button' } },
            h('span', { class: 'menu-label', text: command.label }),
            value ? h('span', { class: 'menu-value', text: value }) : null,
        );
        // The box keeps its focus and caret; the click itself must not close a list the command opens.
        row.addEventListener('mousedown', (event) => event.preventDefault());
        row.addEventListener('click', (event) => {
            event.stopPropagation();
            pickSlash(index);
        });
        rows.push(row);
    });
    menu.replaceChildren(...rows);
    menu.querySelector('.menu-item.active')?.scrollIntoView({ block: 'nearest' });
}

function pickSlash(index: number): void {
    const command = slash?.commands[index];
    if (!command) {
        return;
    }
    // The command's own text goes; anything written after it stays for the request.
    input.value = input.value.slice(input.selectionStart ?? input.value.length).replace(/^\s+/, '');
    closeMenu();
    input.focus();
    input.setSelectionRange(0, 0);
    autosize();
    renderComposer();
    runSlash(command.id);
}

function slashKey(event: KeyboardEvent): boolean {
    if (!slash || menu.hidden) {
        return false;
    }
    const count = slash.commands.length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        slash.index = (slash.index + (event.key === 'ArrowDown' ? 1 : count - 1)) % count;
        renderSlash();
    } else if ((event.key === 'Enter' && !event.shiftKey && !event.isComposing) || event.key === 'Tab') {
        pickSlash(slash.index);
    } else if (event.key === 'Escape') {
        closeMenu();
    } else {
        return false;
    }
    event.preventDefault();
    return true;
}

/** What the last suggestion wrote in the box, and the person's own words it went after. */
let offered = { base: '', full: '' };

/**
 * A suggestion, a start card, a first-run step or a prefill goes in the box without wiping what was typed (the redesign
 * brief, 16 Dec: a click replaced half-written requests). An empty box, or one holding only the last suggestion as it
 * was put there, takes it; typed words stay, and it goes after them on its own line. Returns where it starts.
 */
function offerText(text: string): number {
    const same = !!offered.full && input.value === offered.full;
    const base = same ? offered.base : input.value.trim() ? input.value.replace(/\s+$/, '') : '';
    input.value = base ? `${base}\n\n${text}` : text;
    offered = { base, full: input.value };
    autosize();
    renderComposer();
    input.focus();
    return base ? base.length + 2 : 0;
}

/** Writes text at the start of the box, with the caret after it. */
function writeAtStart(text: string): void {
    input.value = text + input.value;
    input.focus();
    input.setSelectionRange(text.length, text.length);
    autosize();
    renderComposer();
}

/** Sends a request as if typed; while a task runs it waits in the box instead, since sending then stops the task. */
function ask(text: string): void {
    input.value = input.value.trim() ? `${text} ${input.value.trim()}` : text;
    autosize();
    renderComposer();
    if (running) {
        input.focus();
        showToast('Your request is in the box: send it when this task is done.', 'info');
    } else {
        submit();
    }
}

function copyConversation(): void {
    document.body.classList.add('copying');
    try {
        const text = list.innerText.trim();
        if (text) {
            send({ type: 'copy', text });
        }
        showToast(text ? 'Copied the whole conversation.' : 'Nothing in this chat to copy yet.', 'info');
    } finally {
        document.body.classList.remove('copying');
    }
}

function runSlash(id: SlashId): void {
    switch (id) {
        case 'attach':
            fileInput.click();
            break;
        case 'mention':
            writeAtStart('@');
            checkMention();
            break;
        case 'web':
            writeAtStart('Read this page: ');
            break;
        case 'plan':
            // What to plan is typed after it: "Plan first: a habit tracker with streaks".
            input.value = `Plan first: ${input.value.trim()}`;
            autosize();
            renderComposer();
            input.focus();
            input.setSelectionRange(input.value.length, input.value.length);
            break;
        case 'explain':
            ask('Explain how this project is structured');
            break;
        case 'fix':
            ask('Find and fix bugs in the current code');
            break;
        case 'run':
            ask('Run this project and show it to me.');
            break;
        case 'test':
            send({ type: 'testProject' });
            break;
        case 'online':
            ask('Put this project online and give me the live link.');
            break;
        case 'new':
            send({ type: 'newChat' });
            break;
        case 'chats':
            openSettings('history');
            break;
        case 'export':
            send({ type: 'exportChat' });
            break;
        case 'copy':
            copyConversation();
            break;
        case 'undo':
            if (!transcript.undoLast()) {
                showToast('No task in this chat has changes left to undo.', 'info');
            }
            break;
        case 'model':
            modelButton.click();
            break;
        case 'mode':
            modeButton.click();
            break;
        case 'keys':
        case 'mcp':
        case 'usage':
        case 'health':
            openSettings(id);
            break;
        case 'tour':
            send({ type: 'openTour' });
            break;
    }
}

modeButton.addEventListener('click', () => {
    const current = settings?.mode ?? 'auto-edit';
    openMenu(
        modeButton,
        (Object.keys(MODES) as PermissionMode[]).map((mode) => ({
            kind: 'item',
            label: MODES[mode].label,
            description: MODES[mode].description,
            icon: MODES[mode].icon,
            selected: mode === current,
            run: () => {
                if (settings) {
                    settings.mode = mode;
                }
                renderComposer();
                send({ type: 'setMode', mode });
            },
        })),
    );
});

modelButton.addEventListener('click', () => {
    const current = settings?.model ?? 'auto';
    const setModel = (model: string) => {
        if (settings) {
            settings.model = model;
        }
        renderComposer();
        send({ type: 'setModel', model });
    };
    const items: MenuItem[] = [
        { kind: 'item', label: 'Best model', description: 'Fast models for quick tasks, strongest for builds', icon: 'spark', selected: current === 'auto', run: () => setModel('auto') },
        {
            kind: 'item',
            label: 'Fyx · 0 tokens',
            description: 'For basic tasks: zip, git, install, run the project, file chores. Done on your machine with no AI model. Not for complex work: those go to Auto',
            icon: 'bolt',
            selected: current === 'fyx',
            run: () => setModel('fyx'),
        },
    ];
    const withKeys = new Set((settings?.keys ?? []).filter((k) => k.enabled && k.status !== 'invalid').map((k) => k.provider));
    for (const provider of settings?.providers ?? []) {
        if (!withKeys.has(provider.id)) {
            continue;
        }
        // The truth about each provider before it is picked (master plan §5.2 #8): keys ready, what is left today, or
        // when it can answer again.
        const state = providerState(provider.id);
        items.push({ kind: 'header', label: state ? `${provider.label} · ${state}` : provider.label });
        for (const model of provider.models) {
            const ref = `${provider.id}:${model}`;
            items.push({ kind: 'item', label: model, icon: 'layers', selected: current === ref, run: () => setModel(ref) });
        }
    }
    items.push({ kind: 'header', label: '' }, { kind: 'item', label: 'Keys and routing…', icon: 'gear', run: () => openSettings('model') });
    openMenu(modelButton, items);
});

document.addEventListener('click', (event) => {
    const target = event.target as Node;
    if (!menu.hidden && !menu.contains(target) && !menuAnchor?.contains(target)) {
        closeMenu();
    }
});

/** A provider's state in a few words: "2 of 3 keys ready · 182 requests left today", or "resting until 14:32". */
function providerState(provider: string): string {
    const now = Date.now();
    const keys = (settings?.keys ?? []).filter((k) => k.provider === provider && k.enabled && k.status !== 'invalid');
    if (!keys.length) {
        return '';
    }
    const resting = keys.filter((k) => k.status === 'cooldown' || (k.cooldownUntil ?? 0) > now);
    if (resting.length === keys.length) {
        const back = Math.min(...resting.map((k) => k.cooldownUntil ?? now));
        return back > now ? `resting until ${new Date(back).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'resting';
    }
    const ready = keys.length - resting.length;
    const day = settings?.capacity.find((c) => c.provider === provider)?.windows.find((w) => w.dimension === 'requests' && /day/i.test(w.period ?? w.name) && w.limit > 0);
    const left = day ? Math.max(0, day.limit - day.used) : undefined;
    return [keys.length > 1 ? `${ready} of ${keys.length} keys ready` : ready ? 'ready' : '', left !== undefined ? `${left.toLocaleString()} requests left today` : ''].filter(Boolean).join(' · ');
}

function autosize(): void {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 220)}px`;
}

function formatSize(bytes: number): string {
    if (bytes < 1024) {
        return `${bytes} B`;
    }
    return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function renderAttachments(): void {
    const chips: HTMLElement[] = [];
    if (correctionMode) {
        chips.push(
            h(
                'span',
                { class: 'attach-chip correction', title: 'Each point you describe is fixed precisely and verified separately' },
                icon('target'),
                h('span', { class: 'attach-name', text: 'Correction mode' }),
                iconButton('close', 'Turn off correction mode', () => {
                    correctionMode = false;
                    renderAttachments();
                }),
            ),
        );
    }
    attachments.forEach((item, index) => {
        chips.push(
            h(
                'span',
                { class: 'attach-chip', title: item.name },
                item.thumb ? h('img', { attrs: { src: item.thumb, alt: '' } }) : icon(item.kind === 'text' ? 'list' : 'file'),
                h('span', { class: 'attach-name', text: item.name }),
                h('span', { class: 'attach-size', text: formatSize(item.size) }),
                iconButton('close', `Remove ${item.name}`, () => {
                    attachments.splice(index, 1);
                    renderAttachments();
                    renderComposer();
                }),
            ),
        );
    });
    fill(attachRow, ...chips);
    attachRow.hidden = !chips.length;
    input.placeholder = correctionMode ? "Describe what's wrong and what it should be. Paste a screenshot if it helps…" : idlePlaceholder();
}

function readAsDataUrl(file: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error ?? new Error('The file could not be read.'));
        reader.readAsDataURL(file);
    });
}

function base64Of(dataUrl: string): string {
    return dataUrl.slice(dataUrl.indexOf(',') + 1);
}

/** Screenshots are scaled to at most 2000px (plenty for reading text) and get a small preview for the chat. */
async function imageAttachment(file: File, name: string): Promise<AttachmentInput> {
    const dataUrl = await readAsDataUrl(file);
    const image = new Image();
    image.src = dataUrl;
    await image.decode();
    const draw = (max: number, type: string, quality: number) => {
        const scale = Math.min(1, max / Math.max(image.naturalWidth, image.naturalHeight, 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL(type, quality);
    };
    const thumb = draw(160, 'image/jpeg', 0.7);
    const supported = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type);
    const oversized = Math.max(image.naturalWidth, image.naturalHeight) > 2000 || file.size > 4 * 1024 * 1024;
    if (supported && (!oversized || file.type === 'image/gif')) {
        return { name, kind: 'image', mimeType: file.type, size: file.size, data: base64Of(dataUrl), thumb };
    }
    const type = file.type === 'image/png' || file.type === 'image/svg+xml' ? 'image/png' : 'image/jpeg';
    const data = base64Of(draw(2000, type, 0.9));
    return { name, kind: 'image', mimeType: type, size: Math.round(data.length * 0.75), data, thumb };
}

async function addFiles(files: File[]): Promise<void> {
    for (const file of files) {
        if (attachments.length >= MAX_ATTACHMENTS) {
            showToast(`You can attach up to ${MAX_ATTACHMENTS} files to a message.`, 'error');
            break;
        }
        if (file.size > MAX_FILE_BYTES) {
            showToast(`${file.name || 'That file'} is larger than 25 MB.`, 'error');
            continue;
        }
        const name = file.name || `pasted-image-${new Date().toTimeString().slice(0, 8).replace(/:/g, '')}.png`;
        try {
            if (file.type.startsWith('image/')) {
                attachments.push(await imageAttachment(file, name));
            } else {
                attachments.push({ name, kind: 'document', mimeType: file.type || 'application/octet-stream', size: file.size, data: base64Of(await readAsDataUrl(file)) });
            }
        } catch (error) {
            showToast(`Couldn't attach ${name}: ${error instanceof Error ? error.message : String(error)}`, 'error');
        }
    }
    renderAttachments();
    renderComposer();
}

fileInput.addEventListener('change', () => {
    void addFiles(Array.from(fileInput.files ?? []));
    fileInput.value = '';
});

input.addEventListener('paste', (event) => {
    const data = event.clipboardData;
    if (!data) {
        return;
    }
    const files = Array.from(data.files);
    if (files.length) {
        event.preventDefault();
        void addFiles(files);
        return;
    }
    const text = data.getData('text/plain');
    const lines = text.split('\n').length;
    if ((text.length > LONG_PASTE_CHARS || lines > LONG_PASTE_LINES) && attachments.length < MAX_ATTACHMENTS) {
        event.preventDefault();
        attachments.push({ name: `Pasted text (${lines} lines)`, kind: 'text', mimeType: 'text/plain', size: text.length, data: text });
        renderAttachments();
        renderComposer();
    }
});

composer.addEventListener('dragover', (event) => {
    if (event.dataTransfer?.types.includes('Files')) {
        event.preventDefault();
        composer.classList.add('dragging');
    }
});
composer.addEventListener('dragleave', () => composer.classList.remove('dragging'));
composer.addEventListener('drop', (event) => {
    composer.classList.remove('dragging');
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length) {
        event.preventDefault();
        void addFiles(files);
    }
});

window.addEventListener('fac:correct', () => {
    correctionMode = true;
    renderAttachments();
    closeSettings();
});

// A message's Edit: it goes back in the box, to change and send again.
window.addEventListener('fac:edit', (event) => {
    offerText(String((event as CustomEvent<string>).detail ?? ''));
    input.setSelectionRange(input.value.length, input.value.length);
});

// Try Fyx on the island: its small job sent as if typed, straight away (fyxCard.ts). Never over a running task.
window.addEventListener('fac:try', (event) => {
    const prompt = String((event as CustomEvent<string>).detail ?? '').trim();
    if (running || !prompt) {
        return;
    }
    lastPrompt = prompt;
    send({ type: 'send', text: prompt });
    playSendGlow();
});

function submit(): void {
    if (running) {
        const typed = input.value.trim();
        if (typed) {
            // Kept for when the task finishes, or sent into it as a note from the queue.
            send({ type: 'queue', text: typed });
            input.value = '';
            autosize();
            renderSendButton();
        } else {
            send({ type: 'stop' });
        }
        return;
    }
    const text = input.value.trim();
    if (!text && !attachments.length) {
        return;
    }
    lastPrompt = text;
    send({ type: 'send', text, attachments: attachments.length ? attachments : undefined, correction: correctionMode || undefined });
    playSendGlow();
    input.value = '';
    attachments = [];
    correctionMode = false;
    renderAttachments();
    autosize();
    renderComposer();
}

input.addEventListener('input', () => {
    autosize();
    pet.reading();
    checkMention();
    checkSlash();
    renderSendButton();
    // While a request is being written, the home screen keeps only what to start (the redesign brief, 16 Dec).
    welcome.classList.toggle('typing', !!input.value.trim());
});

/**
 * Select and copy, as anywhere else. After a task the cursor is back in the message box, where Ctrl+A selected only the
 * empty box; in the empty box, or outside a text field, Ctrl+A now selects the conversation. VS Code does not always
 * hand a copy to a panel like this one ("selected, pressed Ctrl+C, nothing copied"), so whatever is selected, in the
 * panel or in the message box, goes to VS Code's clipboard itself: from Ctrl+C and from the right-click Copy.
 */
function selectedText(): string {
    const active = document.activeElement;
    if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
        const start = active.selectionStart ?? 0;
        const end = active.selectionEnd ?? 0;
        return active.type === 'password' || end <= start ? '' : active.value.slice(start, end);
    }
    // A command's output is folded to one line, but a copy of the chat takes all of it: for the moment of reading the
    // selection the outputs are drawn (styles.css: .copying), which the selection only counts when they are.
    document.body.classList.add('copying');
    try {
        return window.getSelection()?.toString() ?? '';
    } finally {
        document.body.classList.remove('copying');
    }
}

function copySelection(): void {
    const text = selectedText();
    if (text.trim()) {
        send({ type: 'copy', text });
    }
}

document.addEventListener('copy', copySelection);

function selectConversation(): void {
    const range = document.createRange();
    range.selectNodeContents(list);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
}

document.addEventListener(
    'keydown',
    (event) => {
        if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) {
            return;
        }
        const key = event.key.toLowerCase();
        const active = document.activeElement;
        const field = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement;
        if (key === 'a' && (!field || (active === input && !input.value)) && list.childElementCount) {
            event.preventDefault();
            input.blur();
            selectConversation();
        } else if (key === 'c') {
            copySelection();
        }
    },
    true,
);

input.addEventListener('keydown', (event) => {
    if (mentionKey(event) || slashKey(event)) {
        return;
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        // While a task runs, Enter queues what was typed; an empty box never stops it.
        if (!running || input.value.trim()) {
            submit();
        }
    } else if (event.key === 'Escape') {
        if (!menu.hidden) {
            closeMenu();
        } else if (running) {
            send({ type: 'stop' });
        }
    } else if (event.key === 'ArrowUp' && !input.value && lastPrompt) {
        event.preventDefault();
        input.value = lastPrompt;
        autosize();
        renderComposer();
    }
});

sendButton.addEventListener('click', submit);

let toastTimer = 0;
function showToast(message: string, level: 'info' | 'error'): void {
    toast.className = `toast ${level}`;
    toast.replaceChildren(icon(level === 'error' ? 'alert' : 'check'), h('span', { text: message }));
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
        toast.hidden = true;
    }, 4_500);
}
toast.addEventListener('click', () => {
    toast.hidden = true;
});

function applySettings(): void {
    if (!settings) {
        return;
    }
    setCrocsSharing(settings.overview.learning.sharing);
    settingsPanel.update(settings);
    // Try Fyx's small jobs: only where Fyx does chores and a folder is open (the git ones in a repository).
    const project = settings.welcome?.project;
    fyxTries(settings.fyx && project ? triesFor(!!project.branch) : []);
    renderComposer();
    renderBanner();
    updateEmpty();
}

let consentCard: HTMLElement | undefined;
function showHistoryConsent(): void {
    consentCard?.remove();
    const choose = (mode: 'on' | 'off') => {
        consentCard?.remove();
        consentCard = undefined;
        send({ type: 'setHistoryMode', mode });
    };
    consentCard = h(
        'div',
        { class: 'card consent' },
        h('div', { class: 'card-head' }, icon('history'), h('span', { class: 'card-title', text: 'Save your chats?' })),
        h(
            'div',
            { class: 'card-body' },
            h('p', { class: 'muted', text: 'FreeAgentCoder can keep your chats on this computer so you can reopen them later. They are saved only here; when the agent works, your prompts still go to the AI provider in use. You can change this or delete saved chats in Settings → History.' }),
            h('div', { class: 'consent-actions' }, button('Save chats', 'primary small', () => choose('on'), 'check'), button("Don't save", 'small', () => choose('off'))),
        ),
    );
    list.append(consentCard);
    scroller.scrollTop = scroller.scrollHeight;
}

let reportedErrors = 0;
function reportError(message: string): void {
    if (reportedErrors >= 20 || !message) {
        return;
    }
    reportedErrors++;
    send({ type: 'logError', message: message.slice(0, 2_000) });
}
window.addEventListener('error', (event) => reportError(event.error instanceof Error ? (event.error.stack ?? event.error.message) : event.message));
window.addEventListener('unhandledrejection', (event) => {
    const reason: unknown = event.reason;
    reportError(reason instanceof Error ? (reason.stack ?? reason.message) : String(reason));
});

window.addEventListener('fac:open-settings', (event) => openSettings((event as CustomEvent<SettingsSection>).detail));

window.addEventListener('message', (event: MessageEvent<ToWebview>) => {
    const message = event.data;
    switch (message.type) {
        case 'fyx':
            setFyx(message);
            break;
        case 'state':
            settings = message.settings;
            running = message.running;
            hasWorkspace = message.hasWorkspace;
            applySettings();
            break;
        case 'settings':
            settings = message.settings;
            applySettings();
            break;
        case 'update':
            renderUpdate(message.notice);
            break;
        case 'mcp':
            settingsPanel.mcp(message);
            break;
        case 'mcpResult':
            settingsPanel.mcpResult(message);
            break;
        case 'queue':
            queued = message.items;
            renderQueue(queued);
            break;
        case 'servers':
            servers = message.servers;
            renderRunning();
            if (!welcome.hidden) {
                renderWelcome();
            }
            break;
        case 'usage':
            usage = { sessionTokens: message.sessionTokens, contextTokens: message.contextTokens, contextLimit: message.contextLimit, contextParts: message.contextParts };
            renderFoot();
            break;
        case 'chatTitle':
            givenTitle = message.title;
            updateEmpty();
            break;
        case 'reset':
            givenTitle = undefined;
            transcript.clear();
            // A new chat, or another one opened (its tasks replay after this): nothing of the last task stays on the island.
            fyxIslandLive({ type: 'reset' });
            running = false;
            renderComposer();
            renderBanner();
            break;
        case 'toast':
            showToast(message.message, message.level);
            break;
        case 'keyResult':
            settingsPanel.keyResult(message);
            break;
        case 'keyTest':
            settingsPanel.keyTest(message);
            break;
        case 'clipboard':
            settingsPanel.clipboard(message);
            break;
        case 'history':
            settingsPanel.history(message);
            break;
        case 'plans':
            settingsPanel.plans(message);
            break;
        case 'logs':
            settingsPanel.logs(message);
            break;
        case 'historyConsent':
            showHistoryConsent();
            break;
        case 'welcome':
            openWelcome(message, (share) => {
                if (share) {
                    input.focus();
                }
            });
            break;
        case 'bonus':
            bonusClaimed(message);
            if (bonusOffer) {
                bonusOffer = undefined;
                renderWelcome();
                renderFoot();
                showToast(message.ok ? `${compactNumber(message.tokens)} bonus tokens added. They kick in when your keys or the daily trial run out.` : (message.reason ?? 'The bonus could not be claimed right now.'), message.ok ? 'info' : 'error');
            }
            break;
        case 'bonusOffer':
            bonusOffer = message.tokens;
            renderWelcome();
            renderFoot();
            break;
        case 'crocs':
            openCrocs();
            break;
        case 'showSettings':
            openSettings(message.section);
            break;
        case 'fileMatches':
            showMention(message.id, message.files);
            break;
        case 'focusInput':
            closeSettings();
            if (message.prefill) {
                // Written in, never sent: the user reads it and presses Send themselves. Words already typed stay above it.
                const from = offerText(message.prefill);
                // A reference to fill in ("`src/app.ts:12` ") puts the caret after it; a full request starts at its top for reading.
                const at = from + (message.prefill.endsWith(' ') ? message.prefill.length : 0);
                input.setSelectionRange(at, at);
                if (!from && !at) {
                    input.scrollTop = 0;
                }
            }
            if (message.note) {
                showToast(message.note, 'info');
            }
            break;
        default:
            if (message.type === 'turnStart') {
                running = true;
                liveModel = undefined;
                renderComposer();
                renderQueue(queued);
                if (!message.quiet) {
                    // Its own clock: a chat shown again replays its tasks, and their time is not now.
                    fyxIslandLive({ type: 'start', prompt: message.prompt, at: message.at });
                }
            } else if (message.type === 'turnEnd') {
                running = false;
                renderComposer();
                renderQueue(queued);
                // An answer given at once on this computer is not a task: the island keeps what it had.
                if (!message.quiet) {
                    fyxIslandLive({ type: 'end', reason: message.reason, idle: message.idle, durationMs: message.durationMs });
                }
            } else if (message.type === 'todos') {
                fyxIslandLive({ type: 'plan', todos: message.todos });
            } else if (message.type === 'approval') {
                fyxIslandLive({ type: 'waiting' });
            } else if (message.type === 'approvalResolved') {
                fyxIslandLive({ type: 'resumed' });
            } else if (message.type === 'toolStart') {
                // What it is doing right now, for the open island.
                fyxIslandLive({ type: 'doing', tool: message.tool, label: message.label });
            } else if (message.type === 'resumeAt' || message.type === 'resumeCancelled') {
                // A pause that picks itself up again, or not after all.
                fyxIslandLive({ type: 'resumeAt', at: message.type === 'resumeAt' ? message.at : undefined });
            } else if (message.type === 'fyxInstall') {
                fyxInstall(message);
            } else if (message.type === 'model') {
                // The model a call went to: the pill under the chat box names the one actually answering.
                liveModel = noteModel(liveModel, friendlyModel(message.model), message.providerLabel);
                renderModelPill();
            } else if (message.type === 'notice') {
                // The task's estimate (read once, taskTime.ts): a big one lets the island say a time left up to 25 minutes.
                const estimate = parseEstimate(message.message);
                if (estimate) {
                    fyxIslandLive({ type: 'estimate', big: estimate.big });
                }
                // A switch to another model, for the pill.
                const before = liveModel;
                liveModel = noteSwitch(liveModel, message.message);
                if (liveModel !== before) {
                    renderModelPill();
                }
            }
            transcript.handle(message);
    }
});

renderComposer();
updateEmpty();
// The hint follows the panel's width as it is dragged wider or narrower.
window.addEventListener('resize', () => {
    if (!running && !correctionMode) {
        input.placeholder = idlePlaceholder();
    }
});

send({ type: 'ready' });
