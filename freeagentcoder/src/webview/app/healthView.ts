import { formatLatency } from '../../shared/format';
import type { HealthEntry, RoleHealth } from '../../shared/protocol';

/**
 * The Health page in plain words. It listed every key and model of every job, 18 rows for complex tasks alone, with
 * "Healthy" beside "1 request · 1 failed" and Google's whole quota message on each Gemini row. Now each job shows one
 * line per provider, a sentence at the top says what works, and errors are said simply (the full text is a hover away).
 */

/** A time stays on one line: "16h 46m" broke after "16h". */
export function keepTogether(text: string): string {
    return text.replace(/(\d+[dhm]) (?=\d+[hms]\b)/g, '$1\u00a0').replace(/(\d+) (?=s\b)/g, '$1\u00a0');
}

/** A provider's error as a person would say it. */
export function plainError(raw: string): string {
    const text = raw.replace(/\s+/g, ' ').trim();
    const waited = /no reply from the model in (\d+)\s*s/i.exec(text);
    if (waited) {
        return `no answer in ${waited[1]} s`;
    }
    if (/exceeded your current quota|RESOURCE_EXHAUSTED|daily limit|quota/i.test(text)) {
        return 'its free limit was used up';
    }
    if (/rate.?limit|too many requests|\b429\b/i.test(text)) {
        return 'too many requests at once';
    }
    if (/high demand|overloaded|unavailable|\b50[23]\b|try again later/i.test(text)) {
        return 'the provider was busy';
    }
    if (/\b40[13]\b|invalid api key|unauthori[sz]ed|permission denied|invalid_api_key/i.test(text)) {
        return 'the key was rejected';
    }
    if (/ECONN|ENOTFOUND|ETIMEDOUT|fetch failed|network/i.test(text)) {
        return 'the provider could not be reached';
    }
    // Something else: its first sentence, without the "server:" kind of prefix, kept short.
    const sentence = text.replace(/^[a-z ]{3,16}:\s*/i, '').split(/(?<=\.)\s/)[0] ?? text;
    return sentence.length > 90 ? `${sentence.slice(0, 89)}…` : sentence;
}

/** The last request on this key and model failed, though the key is still usable. */
export function lastTryFailed(entry: HealthEntry): boolean {
    return !!entry.lastErrorAt && (!entry.lastOkAt || entry.lastErrorAt > entry.lastOkAt);
}

export type ProviderState = 'working' | 'ready' | 'waiting' | 'failing' | 'rejected' | 'off';

export interface ProviderHealth {
    provider: string;
    label: string;
    keys: number;
    models: number;
    state: ProviderState;
    /** What it means, in a few words: "Answering · 1.8 s average", "Daily limit used · checked again in 16h 46m". */
    detail: string;
    entries: HealthEntry[];
}

const RANK: Record<ProviderState, number> = { working: 0, ready: 1, waiting: 2, failing: 3, rejected: 4, off: 5 };

function stateOf(entry: HealthEntry): ProviderState {
    switch (entry.status) {
        case 'healthy':
            return entry.lastOkAt ? 'working' : 'ready';
        case 'untested':
            return 'ready';
        case 'cooldown':
        case 'exhausted':
            return 'waiting';
        case 'failing':
            return 'failing';
        case 'invalid':
            return 'rejected';
        case 'disabled':
            return 'off';
    }
}

/** One line per provider serving a job, in the order the job tries them; each says how its best key and model is doing. */
export function byProvider(entries: HealthEntry[]): ProviderHealth[] {
    const groups = new Map<string, HealthEntry[]>();
    for (const entry of entries) {
        groups.set(entry.provider, [...(groups.get(entry.provider) ?? []), entry]);
    }
    return [...groups.values()].map((group) => {
        const best = [...group].sort((a, b) => RANK[stateOf(a)] - RANK[stateOf(b)])[0]!;
        const state = stateOf(best);
        const latencies = group.filter((e) => stateOf(e) === 'working' && e.avgLatencyMs !== undefined).map((e) => e.avgLatencyMs!);
        let detail: string;
        if (state === 'working') {
            detail = latencies.length ? `Answering · ${formatLatency(Math.min(...latencies))} average` : 'Answering';
        } else if (state === 'ready') {
            const failed = group.find(lastTryFailed);
            detail = failed?.lastError ? `Ready · its last try failed: ${plainError(failed.lastError)}` : 'Ready · not used since VS Code started';
        } else if (state === 'waiting') {
            detail = best.statusDetail ?? 'Resting after a limit';
        } else if (state === 'failing') {
            detail = best.lastError ? `Failing: ${plainError(best.lastError)}` : 'Failing';
        } else if (state === 'rejected') {
            detail = 'Key rejected: check it in API Keys';
        } else {
            detail = 'Turned off in API Keys';
        }
        return {
            provider: best.provider,
            label: best.providerLabel,
            keys: new Set(group.map((e) => e.keyId)).size,
            models: new Set(group.map((e) => e.model)).size,
            state,
            detail,
            entries: group,
        };
    });
}

function list(items: string[]): string {
    return items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

function inSentence(role: RoleHealth): string {
    const label = role.label.charAt(0).toLowerCase() + role.label.slice(1);
    // "Quick tasks" reads as it is; a single reader or writer takes "the".
    return /s$/.test(label) ? label : `the ${label}`;
}

/** The sentence at the top of the page: what works right now and, for what does not, what it waits for. */
export function healthSummary(roles: RoleHealth[]): string {
    const configured = roles.filter((r) => r.status !== 'unconfigured');
    const working = configured.filter((r) => r.status === 'ok' || r.status === 'degraded');
    const down = configured.filter((r) => r.status === 'down');
    if (!configured.length) {
        return 'Nothing is set up yet: add a free key in API Keys and every job here gets to work.';
    }
    if (!down.length) {
        return working.some((r) => r.status === 'degraded')
            ? 'Everything works right now. Some keys are resting after a limit; the others carry on, and they come back by themselves.'
            : 'Everything works right now.';
    }
    const first = working.length ? `${capital(list(working.map(inSentence)))} work right now. ` : 'Nothing works right now. ';
    // Readers that wait for the same thing are said together: "The screenshot reader and the scanned PDF reader are…".
    const reasons = new Map<string, RoleHealth[]>();
    for (const role of down) {
        const line = byProvider(role.entries).find((l) => l.state === 'waiting') ?? byProvider(role.entries)[0];
        const why = !line
            ? 'not working: no key can do it yet'
            : line.state === 'waiting'
              ? `paused until ${line.label} is free again (${lower(line.detail)})`
              : `not working (${line.label}: ${lower(line.detail)})`;
        reasons.set(why, [...(reasons.get(why) ?? []), role]);
    }
    const rest = [...reasons].map(([why, group]) => `${capital(list(group.map(inSentence)))} ${group.length === 1 ? 'is' : 'are'} ${why}.`);
    return first + rest.join(' ');
}

function capital(text: string): string {
    return text.charAt(0).toUpperCase() + text.slice(1);
}

function lower(text: string): string {
    return text.charAt(0).toLowerCase() + text.slice(1);
}
