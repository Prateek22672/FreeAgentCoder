import 'server-only';
import { hourOf, LAST_WORKER_ERROR, readExtTrialSettings, type WorkerErrorKind } from './extTrial';
import { store } from './kv';
import { SHARED_CAP } from './trialCapacity';
import { workerHealth, type WorkerHealth } from './trialHealth';

/**
 * Where the free trial is sent, watched and healed. Extensions get the Cloudflare address (the admin's "Free trial
 * address") only while the Worker is healthy and few of the last hour's requests fell back; otherwise /api/config
 * leaves it out, the extensions use this site, and it is handed out again once the Worker recovers.
 *
 * Two speeds: each single request Cloudflare cannot answer is answered by this site within seconds (the extension's
 * fallback); this hold is for a Worker that stays broken, and reaches extensions as they check in (once a day).
 */

/** Held back when at least this many requests fell back in the last hour or two... */
export const HOLD_MIN_FALLBACKS = 10;
/** ...and they are at least this share of the requests sent to Cloudflare. */
export const HOLD_SHARE = 0.25;

export interface TrialWindow {
    /** The start of the window: the previous clock hour. */
    since: number;
    cloudflare: number;
    vercel: number;
    fallbacks: number;
    /**
     * Of the fallbacks, those sent here only because an extension had set Cloudflare aside for 10 minutes after three
     * failures in a row, and the big ones the Worker hands over on purpose: neither is a failure of its own.
     */
    asides?: number;
    errors: number;
}

export interface TrialMonitor {
    /** off: no address. live: extensions are sent there. held: set, but held back by the self-healing, with why. */
    state: 'off' | 'live' | 'held';
    address?: string;
    why?: string;
    health?: WorkerHealth;
    window: TrialWindow;
    lastError?: { at: number; kind: WorkerErrorKind };
    /** When the shared daily cap was last worked out, and where: the Worker's timer, or this site as it answered. */
    capAt?: number;
    capBy?: 'cloudflare' | 'vercel';
}

/** Whether the self-healing holds the address back: the Worker is not healthy, or too much of the last hour fell back. */
export function holdReason(health: WorkerHealth | undefined, window: TrialWindow): string | undefined {
    if (health && health.state !== 'live') return `Cloudflare is not healthy: ${health.detail ?? 'no answer'}`;
    // Only real failures count: on 10 Nov three CPU-limit errors set Cloudflare aside in one extension, its next 67
    // requests came here, and the 70 together held Cloudflare back for everyone.
    const failed = Math.max(0, window.fallbacks - (window.asides ?? 0));
    const sent = window.cloudflare + failed;
    if (failed >= HOLD_MIN_FALLBACKS && failed >= sent * HOLD_SHARE) {
        return `${failed} of ${sent} requests sent to Cloudflare in the last hour or two failed there`;
    }
    return undefined;
}

function parse<T>(raw: string | null): T | undefined {
    if (!raw) return undefined;
    try {
        return JSON.parse(raw) as T;
    } catch {
        return undefined;
    }
}

export async function trialMonitor(check: (url: string) => Promise<WorkerHealth> = workerHealth): Promise<TrialMonitor> {
    const settings = await readExtTrialSettings();
    const address = settings.trialUrl || undefined;
    const [now, before, [last, cap], health] = await Promise.all([
        store.counts(`pb:exttrial:hour:${hourOf()}`),
        store.counts(`pb:exttrial:hour:${hourOf(1)}`),
        store.getMany([LAST_WORKER_ERROR, SHARED_CAP]),
        address ? check(address) : Promise.resolve(undefined),
    ]);
    const sum = (field: string) => (now[field] ?? 0) + (before[field] ?? 0);
    const since = new Date(`${hourOf(1)}:00:00.000Z`).getTime();
    const window: TrialWindow = {
        since,
        cloudflare: sum('via:cloudflare'),
        vercel: Math.max(0, sum('requests') - sum('via:cloudflare')),
        fallbacks: sum('fallbacks'),
        asides: sum('fb:set-aside') + sum('fb:worker-big'),
        errors: sum('workerErrors'),
    };
    const lastError = parse<{ at: number; kind: WorkerErrorKind }>(last);
    const kept = parse<{ at?: number; by?: 'cloudflare' | 'vercel' }>(cap);
    const base = { address, health, window, lastError, capAt: kept?.at, capBy: kept?.by };
    if (!address) return { ...base, state: 'off' };
    const why = holdReason(health, window);
    return why ? { ...base, state: 'held', why } : { ...base, state: 'live' };
}

const shared = globalThis as unknown as { __trialRoute?: { at: number; address?: string } };
const ROUTE_MS = 2 * 60_000;

/** The address /api/config hands to extensions now: the Cloudflare one while it is live, otherwise none (this site). */
export async function trialAddressNow(): Promise<string | undefined> {
    const cached = shared.__trialRoute;
    if (cached && Date.now() - cached.at < ROUTE_MS) return cached.address;
    const monitor = await trialMonitor();
    const address = monitor.state === 'live' ? monitor.address : undefined;
    shared.__trialRoute = { at: Date.now(), address };
    return address;
}
