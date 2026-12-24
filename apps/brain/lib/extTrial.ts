import 'server-only';
import { cleanTrialUrl } from './trialAddress';
import { createHash } from 'node:crypto';
import { adminDay } from './adminClock';
import { settingsNeedStore, store } from './kv';

/**
 * The extension's free trial: someone who installs FreeAgentCoder and has no
 * key yet can still run real tasks, on the site's key pool, within a daily
 * allowance. After that they add their own free key, which is faster and
 * private, and the trial steps aside by itself.
 *
 * Three limits, all set from the admin page:
 *  - per install, a day: enough for one or two real tasks;
 *  - per network address, a day: a few installs' worth, so a fresh install id
 *    does not reset it, while a shared office or campus still gets through;
 *  - for everyone, a day: so the pool's free quota is never drained, and the
 *    site's own free trial keeps working.
 *
 * Counts are kept by day (UTC). An install is known only by a random id the
 * extension makes for this purpose, hashed before it is stored.
 */

export interface ExtTrialSettings {
    enabled: boolean;
    /** Model requests per install per day. One agent task is usually 8 to 15. */
    requestsPerInstall: number;
    /** Tokens per install per day, prompts and replies together. */
    tokensPerInstall: number;
    /** Model requests per network address per day. */
    requestsPerAddress: number;
    /** Model requests for everyone together per day, when the cap does not follow the keys. */
    dailyCap: number;
    /** The cap follows what the keys can answer in a day (lib/capacity.ts), rising as keys are added. */
    autoCap: boolean;
    /**
     * On a quiet day (under half the cap used so far), a person may use up to
     * this many times their allowance: what others are not using is shared,
     * and once the day is busy everyone is back to the allowance. 1 turns it off.
     */
    quietTimes: number;
    /** The one-time welcome bonus, in tokens: used when the daily allowance or the user's own keys run out. 0 turns it off. */
    bonusTokens: number;
    /** Bonuses handed out across everyone per day, so a wave of fresh installs cannot drain the pool. */
    bonusesPerDay: number;
    /**
     * Extra requests per install per day that let a task already running finish
     * after the limits above (and the bonus) run out, so no task stops halfway.
     */
    finishRequests: number;
    /** Fyx's own quota (lib/fyxAsk.ts), counted apart from everything above: what one person may ask it a day. 0 turns it off. */
    fyxAsksPerPerson: number;
    /** The same in tokens. One ask is about 1,900, so this is 30 asks, and stops one huge ask running on. */
    fyxTokensPerPerson: number;
    /** Fyx's asks for everyone together a day. 0: it follows the keys. */
    fyxAsksForEveryone: number;
    /**
     * Where extensions from 0.6.8 send the free trial ("" = this site), read from /api/config once a day: a Cloudflare
     * Workers address takes the trial's waiting off this site's free hosting. The extension accepts only https and
     * this site or a workers.dev address, and falls back to this site when the address fails.
     */
    trialUrl: string;
}


export const DEFAULT_EXT_TRIAL: ExtTrialSettings = {
    enabled: true,
    // One real build a day: a trial request is about 18K tokens, so 260K ran out after 14, before most tasks were done.
    // The cap that follows the keys keeps the pool safe, which the lower limits (26, 260K, 78) did by hand.
    requestsPerInstall: 40,
    tokensPerInstall: 600_000,
    requestsPerAddress: 120,
    dailyCap: 975,
    autoCap: true,
    quietTimes: 2,
    bonusTokens: 300_000,
    bonusesPerDay: 300,
    finishRequests: 40,
    fyxAsksPerPerson: 30,
    fyxTokensPerPerson: 60_000,
    fyxAsksForEveryone: 0,
    trialUrl: '',
};

const SETTINGS = 'pb:exttrial:settings';
const TEN_YEARS = 10 * 365 * 24 * 60 * 60;
const DAY_TTL = 40 * 24 * 60 * 60;
const ONE_DAY = 2 * 24 * 60 * 60;

export const today = (offset = 0) => new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);
const salt = () => process.env.BRAIN_TRIAL_SALT ?? 'project-brain';
export const hashOf = (value: string) => createHash('sha256').update(`${salt()}:${value}`).digest('hex').slice(0, 32);

export async function readExtTrialSettings(): Promise<ExtTrialSettings> {
    const [raw] = await store.getMany([SETTINGS]);
    if (!raw) return DEFAULT_EXT_TRIAL;
    try {
        return { ...DEFAULT_EXT_TRIAL, ...(JSON.parse(raw) as Partial<ExtTrialSettings>) };
    } catch {
        return DEFAULT_EXT_TRIAL;
    }
}

export async function writeExtTrialSettings(input: ExtTrialSettings): Promise<string | undefined> {
    if (settingsNeedStore) return 'Not saved: this deployment has no storage connected.';
    const whole = (n: number, max: number) => Number.isFinite(n) && n >= 0 && n <= max;
    if (
        !whole(input.requestsPerInstall, 10_000) ||
        !whole(input.requestsPerAddress, 100_000) ||
        !whole(input.dailyCap, 1_000_000) ||
        !whole(input.tokensPerInstall, 100_000_000) ||
        !whole(input.bonusTokens, 10_000_000) ||
        !whole(input.bonusesPerDay, 100_000) ||
        !whole(input.finishRequests, 10_000) ||
        !whole(input.quietTimes, 10) ||
        !whole(input.fyxAsksPerPerson, 10_000) ||
        !whole(input.fyxTokensPerPerson, 100_000_000) ||
        !whole(input.fyxAsksForEveryone, 10_000_000)
    ) {
        return 'Each limit must be a whole number, zero or more (a quiet day: 10 times at most).';
    }
    const trialUrl = cleanTrialUrl(input.trialUrl ?? '');
    if (trialUrl === undefined) {
        return 'The free trial address must be blank, or an https Cloudflare Workers address ending in /v1 (https://name.account.workers.dev/v1).';
    }
    const clean: ExtTrialSettings = {
        enabled: input.enabled,
        requestsPerInstall: Math.round(input.requestsPerInstall),
        tokensPerInstall: Math.round(input.tokensPerInstall),
        requestsPerAddress: Math.round(input.requestsPerAddress),
        dailyCap: Math.round(input.dailyCap),
        autoCap: input.autoCap,
        quietTimes: Math.max(1, Math.round(input.quietTimes)),
        bonusTokens: Math.round(input.bonusTokens),
        bonusesPerDay: Math.round(input.bonusesPerDay),
        finishRequests: Math.round(input.finishRequests),
        fyxAsksPerPerson: Math.round(input.fyxAsksPerPerson),
        fyxTokensPerPerson: Math.round(input.fyxTokensPerPerson),
        fyxAsksForEveryone: Math.round(input.fyxAsksForEveryone),
        trialUrl,
    };
    await store.put(SETTINGS, JSON.stringify(clean), TEN_YEARS);
    return undefined;
}

/** The trial id the extension sends: "fact_" and a UUID. */
export function installFrom(request: Request): string | undefined {
    const match = /^Bearer\s+fact_([0-9a-f-]{36})$/i.exec(request.headers.get('authorization') ?? '');
    return match?.[1]?.toLowerCase();
}

export function addressFrom(request: Request): string {
    const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
    return hashOf(`ip:${forwarded || request.headers.get('x-real-ip') || 'unknown'}`);
}

export interface Allowance {
    ok: boolean;
    /** Why it was refused, in words the extension shows. */
    reason?: string;
    code?: 'trial_off' | 'trial_daily_limit' | 'trial_closed';
    requestsLeft: number;
    tokensLeft: number;
    limit: number;
    /** Served from the welcome bonus: the daily allowance is spent (or the user's own keys are). */
    fromBonus?: boolean;
    bonusLeft?: number;
    /** Served past every limit so a task already running can finish. */
    fromFinish?: boolean;
    /** Requests still available to finish the running task today (0 when no task is running). */
    finishLeft: number;
}

/** How long a task id counts as running after its first request. */
const TASK_TTL = 3 * 60 * 60;
/** Without a task id (installs before 0.6.2): a request this soon after the last belongs to the same task. */
const RECENT_TTL = 10 * 60;
const taskKey = (who: string, task: string) => `pb:exttrial:task:${who}:${hashOf(task).slice(0, 16)}`;

/** The task id the extension sends with each request (0.6.2 and later): a random id per prompt. */
export function taskFrom(request: Request): string | undefined {
    const raw = request.headers.get('x-fac-task')?.trim();
    return raw && /^[A-Za-z0-9-]{8,64}$/.test(raw) ? raw : undefined;
}

/**
 * Remembers that a task is running, so it may finish past the limits later.
 * Only a task that started inside the allowance (or the bonus) is marked; one
 * that started after everything ran out is refused like any other request.
 */
export async function noteTaskRunning(install: string, task: string | undefined, startedInside: boolean): Promise<void> {
    const who = hashOf(install);
    await Promise.all([
        store.put(`pb:exttrial:recent:${who}`, '1', RECENT_TTL),
        task && startedInside ? store.firstIn(taskKey(who, task), TASK_TTL) : Promise.resolve(false),
    ]).catch(() => undefined);
}

const bonusKey = (install: string) => `pb:exttrial:bonus:${hashOf(install)}`;
const BONUS_TTL = 180 * 24 * 60 * 60;
/** About how many tokens one agent request uses, to show a bonus as requests. */
export const TOKENS_PER_REQUEST = 8_000;

export async function bonusLeft(install: string): Promise<number> {
    const b = await store.counts(bonusKey(install));
    return Math.max(0, (b.t ?? 0) - (b.used ?? 0));
}

/**
 * The one-time welcome bonus. One per install, one per network address in 30
 * days (so reinstalling does not mint more), and a cap on how many are given
 * out each day. Claiming it is never tied to sharing anything.
 */
export async function claimBonus(install: string, address: string, settings: ExtTrialSettings): Promise<{ ok: boolean; tokens: number; reason?: string }> {
    if (!settings.enabled || settings.bonusTokens <= 0) return { ok: false, tokens: 0, reason: 'The welcome bonus is not available right now.' };
    const left = await bonusLeft(install);
    const who = hashOf(install);
    if (!(await store.firstIn(`pb:exttrial:bonusclaimed:${who}`, BONUS_TTL))) {
        return left > 0 ? { ok: true, tokens: left } : { ok: false, tokens: 0, reason: 'This install has already used its welcome bonus.' };
    }
    const day = today();
    const given = await store.counts(`pb:exttrial:day:${day}`);
    if ((given.bonuses ?? 0) >= settings.bonusesPerDay) {
        return { ok: false, tokens: 0, reason: 'Today\u2019s welcome bonuses are all claimed. Try again tomorrow.' };
    }
    if (!(await store.firstIn(`pb:exttrial:bonusaddr:${address}`, 30 * 24 * 60 * 60))) {
        return { ok: false, tokens: 0, reason: 'A welcome bonus was already claimed on this network recently.' };
    }
    await Promise.all([store.addCounts(bonusKey(install), { t: settings.bonusTokens }, BONUS_TTL), store.addCounts(`pb:exttrial:day:${day}`, { bonuses: 1 }, DAY_TTL)]);
    return { ok: true, tokens: settings.bonusTokens };
}

const resetNote = 'It resets at 00:00 UTC. Add your own free Gemini or Groq key in Settings → API Keys to keep going now.';

/**
 * Whether this install may make one more request now, without counting it.
 * In order: the daily allowance, then the welcome bonus, then (for a task that
 * is already running) the requests that let it finish, so a task never stops
 * halfway because a limit ran out in the middle of it.
 */
export async function allowance(install: string, address: string, settings: ExtTrialSettings, task?: string): Promise<Allowance> {
    const day = today();
    const who = hashOf(install);
    const [mine, net, all, [running, recent]] = await Promise.all([
        store.counts(`pb:exttrial:i:${day}:${who}`),
        store.counts(`pb:exttrial:a:${day}:${address}`),
        store.counts(`pb:exttrial:day:${day}`),
        store.getMany([task ? taskKey(who, task) : `pb:exttrial:none:${who}`, `pb:exttrial:recent:${who}`]),
    ]);
    // A quiet day so far: what others are not using is shared, up to quietTimes the allowance.
    const times = settings.quietTimes > 1 && (all.requests ?? 0) < settings.dailyCap * 0.5 ? settings.quietTimes : 1;
    const perInstall = settings.requestsPerInstall * times;
    const perAddress = settings.requestsPerAddress * times;
    const requestsLeft = Math.max(0, perInstall - (mine.r ?? 0));
    const tokensLeft = Math.max(0, settings.tokensPerInstall * times - (mine.t ?? 0));
    // A task is running when its id was seen inside the allowance; without an id, when the last request was minutes ago.
    const inTask = task ? running !== null : recent !== null;
    const finishLeft = inTask ? Math.max(0, settings.finishRequests - (mine.f ?? 0)) : 0;
    const base = { requestsLeft, tokensLeft, limit: perInstall, finishLeft };
    const finish = (): Allowance | undefined => (finishLeft > 0 ? { ...base, ok: true, fromFinish: true } : undefined);
    const spentToo = inTask ? ' The extra requests that let a running task finish are used up too.' : '';
    if (!settings.enabled) return { ...base, finishLeft: 0, ok: false, code: 'trial_off', reason: 'The FreeAgentCoder free trial is switched off. Add your own free key in Settings → API Keys.' };
    if ((all.requests ?? 0) >= settings.dailyCap) {
        return finish() ?? { ...base, ok: false, code: 'trial_closed', reason: `FreeAgentCoder free trial: the shared allowance per day is used up for everyone today.${spentToo} ${resetNote}` };
    }
    // The daily allowance is spent (or this install has its own keys and they are): the welcome bonus carries on.
    if (requestsLeft <= 0 || tokensLeft <= 0 || (net.r ?? 0) >= perAddress) {
        const bonus = settings.bonusTokens > 0 ? await bonusLeft(install) : 0;
        if (bonus > 0) return { ...base, ok: true, fromBonus: true, bonusLeft: bonus };
    }
    if (requestsLeft <= 0 || tokensLeft <= 0) {
        return finish() ?? { ...base, ok: false, code: 'trial_daily_limit', reason: `FreeAgentCoder free trial: today's allowance per day is used up.${spentToo} ${resetNote}` };
    }
    if ((net.r ?? 0) >= perAddress) {
        return finish() ?? { ...base, ok: false, code: 'trial_daily_limit', reason: `FreeAgentCoder free trial: this network has used today's allowance per day.${spentToo} ${resetNote}` };
    }
    return { ...base, ok: true };
}

/** The clock hour (UTC) as YYYY-MM-DDTHH: the last hour or two of the trial, which the admin and the self-healing read. */
export const hourOf = (offset = 0) => new Date(Date.now() - offset * 3_600_000).toISOString().slice(0, 13);
const HOUR_TTL = 3 * 60 * 60;

/**
 * A request the extension sent here because the Cloudflare trial address could not answer it (x-fac-fallback), counted
 * for the admin with the reason it gave (x-fac-fallback-why, from 0.6.8: cf-1101, worker-calls, network, set-aside...).
 */
export async function noteFallback(why?: string | null): Promise<void> {
    const reason = why && /^[a-z0-9-]{1,24}$/.test(why) ? why : 'unknown';
    await Promise.all([
        store.addCounts(`pb:exttrial:day:${today()}`, { fallbacks: 1, [`fb:${reason}`]: 1 }, DAY_TTL),
        // The hour's counts keep the reason too: the self-healing counts only real failures (lib/trialRoute.ts).
        store.addCounts(`pb:exttrial:hour:${hourOf()}`, { fallbacks: 1, [`fb:${reason}`]: 1 }, HOUR_TTL),
    ]);
}

/** How many big requests the Worker has handed to this site today (each counted as it arrived there). */
export async function handedOverToday(): Promise<number> {
    return (await store.counts(`pb:exttrial:day:${today()}`))['fb:worker-big'] ?? 0;
}

/** Why the Worker could not answer a request it caught: each is answered by this site instead (the extension falls back). */
export type WorkerErrorKind = 'calls' | 'cpu' | 'network' | 'crash';
export const LAST_WORKER_ERROR = 'pb:trialworker:last';

/** Counted on the Worker when it catches its own failure, with the reason, and kept as the last one for the admin. */
export async function noteWorkerError(kind: WorkerErrorKind): Promise<void> {
    await Promise.all([
        store.addCounts(`pb:exttrial:day:${today()}`, { workerErrors: 1, [`werr:${kind}`]: 1 }, DAY_TTL),
        store.addCounts(`pb:exttrial:hour:${hourOf()}`, { workerErrors: 1 }, HOUR_TTL),
        store.put(LAST_WORKER_ERROR, JSON.stringify({ at: Date.now(), kind }), DAY_TTL),
    ]);
}

/** Where this trial code runs: the Cloudflare Worker says so in its settings (worker/wrangler.toml); otherwise this site. */
export const trialRuntime = (): 'cloudflare' | 'vercel' => (process.env.TRIAL_RUNTIME === 'cloudflare' ? 'cloudflare' : 'vercel');

/**
 * The install id of the extension's anonymous counts, which it sends with trial requests (x-fac-install) only while
 * the person shares counts, from the version after 0.7.1. It lets the admin count someone who uses both the trial and
 * their own keys once (lib/people.ts). A random id, never an account.
 */
export function sharedInstallFrom(request: Request): string | undefined {
    const raw = request.headers.get('x-fac-install')?.trim().toLowerCase();
    return raw && /^[a-f0-9-]{8,64}$/.test(raw) ? raw : undefined;
}

/**
 * The daily lists of people for the admin's one count of people (lib/people.ts), on India-time days (lib/adminClock.ts):
 * who used the trial, who was new, and which trial id goes with which counts install. 90 days, like the counts.
 * TRIAL_USERS_UTC is the trial's own list on its UTC day, which its daily figures and cap use; it is also where the
 * people counts read the days before the IST lists began.
 */
const PEOPLE_TTL = 90 * 24 * 60 * 60;
export const TRIAL_USERS_UTC = (day: string) => `pb:exttrial:users:${day}`;
export const TRIAL_USERS = (istDay: string) => `pb:people:trial:${istDay}`;
export const TRIAL_NEW = (istDay: string) => `pb:people:trialnew:${istDay}`;
export const TRIAL_PAIRS = (istDay: string) => `pb:people:pairs:${istDay}`;
export const trialSeenKey = (who: string) => `pb:exttrial:seen:${who}`;

/** Counts one answered request against the install, the address and the day. */
export async function charge(
    install: string,
    address: string,
    tokens: number,
    provider: string,
    from: 'allowance' | 'bonus' | 'finish' = 'allowance',
    tier: 'fast' | 'deep' | 'strong' = 'deep',
    shared?: string,
): Promise<void> {
    const day = today();
    const istDay = adminDay();
    const who = hashOf(install);
    await Promise.all([
        from === 'bonus'
            ? store.addCounts(bonusKey(install), { used: tokens }, BONUS_TTL).then(() => store.addCounts(`pb:exttrial:day:${day}`, { bonusTokens: tokens }, DAY_TTL))
            : from === 'finish'
              ? store.addCounts(`pb:exttrial:i:${day}:${who}`, { f: 1, t: tokens }, ONE_DAY).then(() => store.addCounts(`pb:exttrial:day:${day}`, { finish: 1 }, DAY_TTL))
              : store.addCounts(`pb:exttrial:i:${day}:${who}`, { r: 1, t: tokens }, ONE_DAY),
        store.addCounts(`pb:exttrial:a:${day}:${address}`, { r: 1 }, ONE_DAY),
        // Where it was answered (the Worker sets TRIAL_RUNTIME), so the admin shows how much of the trial each one carries.
        // `people`: answers whose person went on the IST lists below. Equal to `requests` once the site and the Worker both
        // run this version, which is how lib/people.ts knows an IST day's lists are whole.
        store.addCounts(`pb:exttrial:day:${day}`, { requests: 1, people: 1, tokens, [`p:${provider}`]: 1, [`t:${tier}`]: 1, [`via:${trialRuntime()}`]: 1 }, DAY_TTL),
        // The same by the hour, for the self-healing (lib/trialRoute.ts): how much of the last hour fell back.
        store.addCounts(`pb:exttrial:hour:${hourOf()}`, { requests: 1, [`via:${trialRuntime()}`]: 1 }, HOUR_TTL),
        store.addMember(TRIAL_USERS_UTC(day), who, PEOPLE_TTL),
        store.addMember(TRIAL_USERS(istDay), who, PEOPLE_TTL),
        store
            .firstIn(trialSeenKey(who), TEN_YEARS)
            .then((first) => (first ? Promise.all([store.addCounts(`pb:exttrial:day:${day}`, { newInstalls: 1 }, DAY_TTL), store.addMember(TRIAL_NEW(istDay), who, PEOPLE_TTL)]) : undefined)),
        // Only the hashed trial id and the counts' random install id: enough to count one person once, nothing more.
        shared ? store.addMember(TRIAL_PAIRS(istDay), `${who}|${shared}`, PEOPLE_TTL) : Promise.resolve(),
    ]);
}

/** Counts a refusal or a failure, so the admin page can show who is being turned away and why. */
export async function note(kind: 'refused_limit' | 'refused_closed' | 'refused_off' | 'failed', install?: string): Promise<void> {
    const day = today();
    await store.addCounts(`pb:exttrial:day:${day}`, { [kind]: 1 }, DAY_TTL);
    if (install && kind === 'refused_limit') await store.addMember(`pb:exttrial:capped:${day}`, hashOf(install), DAY_TTL);
}

export interface ExtTrialDay {
    day: string;
    installs: number;
    newInstalls: number;
    requests: number;
    tokens: number;
    reachedLimit: number;
    refusedLimit: number;
    refusedClosed: number;
    refusedOff: number;
    failed: number;
    /** Welcome bonuses claimed, and tokens spent from bonuses, that day. */
    bonuses: number;
    bonusTokens: number;
    /** Requests served past the limits so a running task could finish. */
    finish: number;
    /** Tasks that used the trial, those whose provider changed partway, how many changes, and attempts that failed before a key answered. */
    tasks: number;
    switchedTasks: number;
    switches: number;
    attemptsFailed: number;
    /** Requests by the extension's grade: quick steps, deep ones, and strong ones (hard tasks). Counted from 0.6.8's site on. */
    tiers: { fast: number; deep: number; strong: number };
    /** Requests answered on the Cloudflare Worker and on this site (every request before the Worker counted as this site's), and those the extension sent here because Cloudflare could not answer. */
    /**
     * Where requests were answered. fellBack: the fallbacks by the reason the extension gave; errors and why: those the
     * Worker caught itself, by reason.
     */
    via: { cloudflare: number; vercel: number; fallbacks: number; fellBack: Record<string, number>; errors: number; why: Partial<Record<WorkerErrorKind, number>> };
    providers: Record<string, number>;
}

/** Everyone who used the free trial over these days, each once. It needs no sharing of counts, so it is a check on the active figures. */
export async function extTrialPeople(days: number, from = 0): Promise<number> {
    const lists = await Promise.all(Array.from({ length: days }, (_, i) => store.members(TRIAL_USERS_UTC(today(from + i)), 5_000)));
    return new Set(lists.flat()).size;
}

/** The last `days` days, newest first, for the admin page. */
export async function extTrialStats(days = 7): Promise<ExtTrialDay[]> {
    const out: ExtTrialDay[] = [];
    for (let i = 0; i < days; i++) {
        const day = today(i);
        const [counts, installs, capped] = await Promise.all([
            store.counts(`pb:exttrial:day:${day}`),
            store.memberCount(TRIAL_USERS_UTC(day)),
            store.memberCount(`pb:exttrial:capped:${day}`),
        ]);
        const providers: Record<string, number> = {};
        for (const [field, value] of Object.entries(counts)) if (field.startsWith('p:')) providers[field.slice(2)] = value;
        out.push({
            day,
            installs,
            newInstalls: counts.newInstalls ?? 0,
            requests: counts.requests ?? 0,
            tokens: counts.tokens ?? 0,
            reachedLimit: capped,
            refusedLimit: counts.refused_limit ?? 0,
            refusedClosed: counts.refused_closed ?? 0,
            refusedOff: counts.refused_off ?? 0,
            failed: counts.failed ?? 0,
            bonuses: counts.bonuses ?? 0,
            bonusTokens: counts.bonusTokens ?? 0,
            finish: counts.finish ?? 0,
            tasks: counts.tasks ?? 0,
            switchedTasks: counts.switchedTasks ?? 0,
            switches: counts.switches ?? 0,
            attemptsFailed: counts.attemptsFailed ?? 0,
            tiers: { fast: counts['t:fast'] ?? 0, deep: counts['t:deep'] ?? 0, strong: counts['t:strong'] ?? 0 },
            via: {
                cloudflare: counts['via:cloudflare'] ?? 0,
                vercel: Math.max(0, (counts.requests ?? 0) - (counts['via:cloudflare'] ?? 0)),
                fallbacks: counts.fallbacks ?? 0,
                fellBack: Object.fromEntries(Object.entries(counts).filter(([field]) => field.startsWith('fb:')).map(([field, value]) => [field.slice(3), value])),
                errors: counts.workerErrors ?? 0,
                why: Object.fromEntries(Object.entries(counts).filter(([field]) => field.startsWith('werr:')).map(([field, value]) => [field.slice(5), value])),
            },
            providers,
        });
    }
    return out;
}
