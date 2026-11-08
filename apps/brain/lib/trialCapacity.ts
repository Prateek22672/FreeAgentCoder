import 'server-only';
import { fyxCap, planCapacity, trialAverages, type Capacity, type TrialCapacity } from './capacity';
import { extTrialStats, readExtTrialSettings, trialRuntime, type ExtTrialDay, type ExtTrialSettings } from './extTrial';
import { listPool, type PoolKeyView } from './keypool';
import { store } from './kv';

/** What the pool's keys can answer in a day, planned with this week's request size. */
export function capacityOf(pool: PoolKeyView[], days: ExtTrialDay[]): TrialCapacity {
    const { tokensPerRequest, requestsPerPerson } = trialAverages(days.slice(0, 7));
    const keys = pool.map((k) => ({ provider: k.provider, enabled: k.enabled, unusable: k.health?.state === 'invalid', full: k.full, best: k.best, limits: k.health?.limits }));
    return { ...planCapacity(keys, tokensPerRequest), requestsPerPerson };
}

/** The settings with the cap the trial uses now: the keys' own when the cap follows them. */
export function withCap(settings: ExtTrialSettings, capacity: Capacity | undefined): ExtTrialSettings {
    const fyx = !settings.fyxAsksForEveryone && capacity ? fyxCap(capacity) : 0;
    const out = fyx ? { ...settings, fyxAsksForEveryone: fyx } : settings;
    return out.autoCap && capacity && capacity.requests > 0 ? { ...out, dailyCap: capacity.cap } : out;
}

const shared = globalThis as unknown as { __trialCap?: { at: number; capacity: Capacity } };
const CAP_MS = 10 * 60_000;

/**
 * The cap last worked out, kept for the Cloudflare Worker. Working it out reads about 40 keys (a week of counts, two
 * weeks of key use), and a Worker request on the free plan may make only 50 calls in all: on a new instance that and
 * the request's own 20 or so went past it, and the request failed. So the Worker's timer works it out every ten
 * minutes on a call budget of its own, and a request reads this one key.
 */
export const SHARED_CAP = 'pb:trialcap';
const SHARED_TTL = 2 * 24 * 60 * 60;

/** What the keys can answer in a day, or nothing when there is no free key to plan with. */
async function workOutCapacity(): Promise<Capacity | undefined> {
    const [pool, days] = await Promise.all([listPool(), extTrialStats(7)]);
    const capacity = capacityOf(pool, days);
    return capacity.requests <= 0 && !capacity.quick.requests ? undefined : capacity;
}

/** Works the cap out and keeps it for the Worker: run by the Worker's timer (worker/index.ts), and by this site as it goes. */
export async function refreshSharedCapacity(): Promise<Capacity | undefined> {
    const capacity = await workOutCapacity();
    if (capacity) {
        shared.__trialCap = { at: Date.now(), capacity };
        // Not kept is no reason to lose it here: the next run tries again.
        await store.put(SHARED_CAP, JSON.stringify({ at: Date.now(), by: trialRuntime(), capacity }), SHARED_TTL).catch(() => undefined);
    }
    return capacity;
}

async function storedCapacity(): Promise<Capacity | undefined> {
    const [raw] = await store.getMany([SHARED_CAP]);
    if (!raw) return undefined;
    try {
        return (JSON.parse(raw) as { capacity?: Capacity }).capacity;
    } catch {
        return undefined;
    }
}

/** The trial's settings for one request: the cap that follows the keys is worked out at most every ten minutes per instance. */
export async function liveTrialSettings(): Promise<ExtTrialSettings> {
    const settings = await readExtTrialSettings();
    if (!settings.autoCap && settings.fyxAsksForEveryone) return settings;
    const cached = shared.__trialCap;
    if (cached && Date.now() - cached.at < CAP_MS) return withCap(settings, cached.capacity);
    try {
        if (trialRuntime() === 'cloudflare') {
            // One read. Missing only before the timer's first run, when the caps typed on the admin page stand.
            const capacity = await storedCapacity();
            if (capacity) shared.__trialCap = { at: Date.now(), capacity };
            return withCap(settings, capacity);
        }
        // This site works it out itself (no such limit here), and keeps it for the Worker too.
        const capacity = await refreshSharedCapacity();
        return capacity ? withCap(settings, capacity) : settings;
    } catch {
        return settings;
    }
}
