import 'server-only';
import { planCapacity, trialAverages, type Capacity, type TrialCapacity } from './capacity';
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
    return settings.autoCap && capacity && capacity.requests > 0 ? { ...settings, dailyCap: capacity.cap } : settings;
}

const shared = globalThis as unknown as { __trialCap?: { at: number; cap: number } };
const CAP_MS = 10 * 60_000;

/** The trial's settings for one request: the cap that follows the keys is worked out at most every ten minutes per instance. */
export async function liveTrialSettings(): Promise<ExtTrialSettings> {
    const settings = await readExtTrialSettings();
    if (!settings.autoCap) return settings;
    const cached = shared.__trialCap;
    if (cached && Date.now() - cached.at < CAP_MS) return { ...settings, dailyCap: cached.cap };
    try {
        const [pool, days] = await Promise.all([listPool(), extTrialStats(7)]);
        const capacity = capacityOf(pool, days);
        // No free key to plan with: the cap typed on the admin page stands.
        if (capacity.requests <= 0) return settings;
        shared.__trialCap = { at: Date.now(), cap: capacity.cap };
        return { ...settings, dailyCap: capacity.cap };
    } catch {
        return settings;
    }
}
