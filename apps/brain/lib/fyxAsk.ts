import 'server-only';
import { hashOf, today, type Allowance, type ExtTrialSettings } from './extTrial';
import { store } from './kv';

/**
 * Fyx's own free quota: what someone asks the desktop assistant has a daily allocation of its own, counted apart from the
 * extension's free trial. Asking Fyx never uses up a person's coding requests, and a day of heavy coding never stops Fyx.
 * Only counts are kept, by day and against a hashed id. What was asked passes through.
 */

const TWO_DAYS = 2 * 24 * 60 * 60;
const FORTY_DAYS = 40 * 24 * 60 * 60;
/** A shared office or campus still gets through; a fresh install id does not reset the day. */
const NETWORK_TIMES = 3;
/** The cap for everyone when the keys cannot be planned with. */
export const FYX_CAP_FALLBACK = 2_000;

const installKey = (install: string) => `pb:fyxask:i:${today()}:${hashOf(install)}`;
const addressKey = (address: string) => `pb:fyxask:a:${today()}:${address}`;
const dayKey = (day = today()) => `pb:fyxask:day:${day}`;
const usersKey = (day = today()) => `pb:fyxask:users:${day}`;
const cappedKey = (day = today()) => `pb:fyxask:capped:${day}`;

/** A request from the desktop assistant, which says so: someone is sitting there waiting. */
export const isFyxAsk = (request: Request) => request.headers.get('x-fac-speed') === 'instant';

const RESET = 'They are back at 00:00 UTC. Opening apps, to-dos and your mail still work, and your own free Groq key has no such limit.';

/** Whether one more may be asked now, without counting it. */
export async function fyxAskAllowance(install: string, address: string, settings: ExtTrialSettings): Promise<Allowance> {
    const [mine, net, all] = await Promise.all([store.counts(installKey(install)), store.counts(addressKey(address)), store.counts(dayKey())]);
    const requestsLeft = Math.max(0, settings.fyxAsksPerPerson - (mine.asks ?? 0));
    const tokensLeft = Math.max(0, settings.fyxTokensPerPerson - (mine.tokens ?? 0));
    const base = { requestsLeft, tokensLeft, limit: settings.fyxAsksPerPerson, finishLeft: 0 };
    if (!settings.enabled || settings.fyxAsksPerPerson <= 0) {
        return { ...base, ok: false, code: 'trial_off', reason: 'Fyx’s free answers are switched off for now. Your own free Groq key still works.' };
    }
    if ((all.asks ?? 0) >= (settings.fyxAsksForEveryone || FYX_CAP_FALLBACK)) {
        return { ...base, ok: false, code: 'trial_closed', reason: `Fyx’s free answers are used up for everyone today. ${RESET}` };
    }
    if (requestsLeft <= 0 || tokensLeft <= 0 || (net.asks ?? 0) >= settings.fyxAsksPerPerson * NETWORK_TIMES) {
        return { ...base, ok: false, code: 'trial_daily_limit', reason: `You have used today’s free answers from Fyx. ${RESET}` };
    }
    return { ...base, ok: true };
}

/** Counts one answered ask, against this allocation and no other. */
export async function chargeFyxAsk(install: string, address: string, tokens: number, provider: string): Promise<void> {
    await Promise.all([
        store.addCounts(installKey(install), { asks: 1, tokens }, TWO_DAYS),
        store.addCounts(addressKey(address), { asks: 1 }, TWO_DAYS),
        store.addCounts(dayKey(), { asks: 1, tokens, [`p:${provider}`]: 1 }, FORTY_DAYS),
        store.addMember(usersKey(), hashOf(install), FORTY_DAYS),
    ]);
}

/** Counts a refusal or a failure, for the admin page. */
export async function noteFyxAsk(kind: 'refused_limit' | 'refused_closed' | 'failed', install?: string): Promise<void> {
    await store.addCounts(dayKey(), { [kind]: 1 }, FORTY_DAYS);
    if (install && kind === 'refused_limit') await store.addMember(cappedKey(), hashOf(install), FORTY_DAYS);
}

export interface FyxAskDay {
    day: string;
    people: number;
    asks: number;
    tokens: number;
    hitLimit: number;
    refused: number;
    failed: number;
}

/** The last `days` days, newest first, for the admin page. */
export async function fyxAskStats(days = 7): Promise<FyxAskDay[]> {
    const out: FyxAskDay[] = [];
    for (let i = 0; i < days; i++) {
        const day = today(i);
        const [counts, people, capped] = await Promise.all([store.counts(dayKey(day)), store.memberCount(usersKey(day)), store.memberCount(cappedKey(day))]);
        out.push({
            day,
            people,
            asks: counts.asks ?? 0,
            tokens: counts.tokens ?? 0,
            hitLimit: capped,
            refused: (counts.refused_limit ?? 0) + (counts.refused_closed ?? 0),
            failed: counts.failed ?? 0,
        });
    }
    return out;
}


