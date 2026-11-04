import 'server-only';
import { recentEvents } from '@/lib/events';
import { extTrialStats, readExtTrialSettings } from '@/lib/extTrial';
import { insights, type Insight } from '@/lib/insights';
import { PHOTO_SIGNUP, PUBLISHED_LIMITS } from '@/lib/keyhealth';
import { KEY_LINKS } from '@/lib/keylinks';
import { checkPoolKeys, listPool } from '@/lib/keypool';
import { kvConfigured } from '@/lib/kv';
import { modelScores, type ModelScore } from '@/lib/learning';
import { marketplaceStats } from '@/lib/marketplace';
import { readScore } from '@/lib/score';
import { readStats } from '@/lib/stats';
import { capacityOf, withCap } from '@/lib/trialCapacity';
import { fyxAskStats } from '@/lib/fyxAsk';

const safe = <T,>(p: Promise<T>, fallback: T) => p.catch(() => fallback);

/** Everything the Overview and the Keys page show, and the actions computed from it. */
export async function adminData({ check = true }: { check?: boolean } = {}) {
    // Keys not checked in the last half hour are checked now (a few seconds at most), so health is never stale.
    if (check) await checkPoolKeys().catch(() => undefined);
    const [market, stats, score, trialDays, trialStored, pool, models, events, fyxDays] = await Promise.all([
        safe(marketplaceStats(), undefined),
        readStats(30),
        readScore(30),
        safe(extTrialStats(14), []),
        readExtTrialSettings(),
        safe(listPool(), []),
        safe(modelScores(14), [] as ModelScore[]),
        safe(recentEvents(7), []),
        safe(fyxAskStats(7), []),
    ]);
    // What the keys can answer in a day; the cap every page and action uses follows it when the setting says so.
    const capacity = capacityOf(pool, trialDays);
    const trialSettings = withCap(trialStored, capacity);
    const actions: Insight[] = insights({
        pool: pool.map((k) => ({
            provider: k.provider,
            label: k.label,
            enabled: k.enabled,
            benched: k.benched,
            resting: k.resting,
            state: k.health?.state,
            okToday: k.today.ok,
            failedToday: k.today.failed,
            first: k.custom?.first,
            noPlan: k.health?.noPlan,
        })),
        trialDays,
        trial: trialSettings,
        active: stats.active,
        daily: stats.daily,
        failures: stats.failures,
        models,
        events,
        scoreTrend: score.trend,
        storeDurable: kvConfigured,
        signup: { ...KEY_LINKS, ...PHOTO_SIGNUP },
        published: PUBLISHED_LIMITS,
    });
    return { market, stats, score, trialDays, trialSettings, trialStored, capacity, pool, models, events, actions, fyxDays };
}
