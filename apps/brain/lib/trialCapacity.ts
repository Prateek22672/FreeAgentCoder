import 'server-only';
import { fyxCap, planCapacity, trialAverages, type Capacity, type TrialCapacity } from './capacity';
import { extTrialStats, readExtTrialSettings, type ExtTrialDay, type ExtTrialSettings } from './extTrial';
import { listPool, type PoolKeyView } from './keypool';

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

/** The trial's settings for one request: the cap that follows the keys is worked out at most every ten minutes per instance. */
export async function liveTrialSettings(): Promise<ExtTrialSettings> {
    const settings = await readExtTrialSettings();
    if (!settings.autoCap && settings.fyxAsksForEveryone) return settings;
    const cached = shared.__trialCap;
    if (cached && Date.now() - cached.at < CAP_MS) return withCap(settings, cached.capacity);
    try {
        const [pool, days] = await Promise.all([listPool(), extTrialStats(7)]);
        const capacity = capacityOf(pool, days);
        // No free key to plan with: the caps typed on the admin page stand.
        if (capacity.requests <= 0 && !capacity.quick.requests) return settings;
        shared.__trialCap = { at: Date.now(), capacity };
        return withCap(settings, capacity);
    } catch {
        return settings;
    }
}
