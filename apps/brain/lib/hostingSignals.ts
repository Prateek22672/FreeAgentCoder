import type { ExtTrialDay } from './extTrial';
import type { TrialMonitor } from './trialRoute';
import { fellBackWords, WORKER_WHY } from './trialWords';

/**
 * The admin's Hosting page, judged from the numbers by itself: each signal says how it is (ok, watch, act), what the
 * numbers are, and what to do. Nothing here acts: the acting is the self-healing (the extension's fallback and its
 * ten minutes set aside, and /api/config holding the address back, lib/trialRoute.ts). This says when a person is
 * needed, and for what.
 */

export type Level = 'ok' | 'watch' | 'act';

export interface Signal {
    key: string;
    level: Level;
    title: string;
    detail: string;
    action: string;
}

/** Requests a day on Cloudflare Workers' free plan; past it Cloudflare refuses until 00:00 UTC (and requests fall back). */
export const CLOUDFLARE_DAILY = 100_000;
/** The cap is worked out every ten minutes; older than this, the timer has stopped. */
export const CAP_STALE_MIN = 30;

const n = (value: number) => value.toLocaleString('en-US');
const pct = (part: number, whole: number) => `${whole ? Math.round((part / whole) * 100) : 0}%`;
const NOTHING = 'Nothing to do.';

function topReasons(counts: Record<string, number>, words: (key: string) => string, limit = 3): string {
    return Object.entries(counts)
        .filter(([, count]) => count > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit)
        .map(([key, count]) => `${words(key)} ${n(count)}`)
        .join(' · ');
}

export function hostingSignals(monitor: TrialMonitor | undefined, today: ExtTrialDay | undefined, now = Date.now()): Signal[] {
    if (!monitor) {
        return [
            {
                key: 'read',
                level: 'act',
                title: 'The trial’s state could not be read',
                detail: 'This site could not reach its storage just now.',
                action: 'Reload in a minute. If it stays, the storage itself is down, and the trial with it on both sides.',
            },
        ];
    }
    const via = today?.via ?? { cloudflare: 0, vercel: today?.requests ?? 0, fallbacks: 0, fellBack: {}, errors: 0, why: {} };
    const on = monitor.state !== 'off';
    const out: Signal[] = [];

    // Where the trial is answered.
    if (monitor.state === 'off') {
        out.push({
            key: 'route',
            level: 'watch',
            title: 'Cloudflare is not switched on',
            detail: 'Every trial request is answered by Vercel, and counts toward its free limits.',
            action: 'Fill in the Free trial address on Keys & trial.',
        });
    } else if (monitor.state === 'live') {
        out.push({ key: 'route', level: 'ok', title: 'Cloudflare answers the free trial', detail: 'Healthy: it answers, reaches the storage and unlocks the keys. Extensions are sent there.', action: NOTHING });
    } else if (monitor.health?.state === 'live') {
        out.push({
            key: 'route',
            level: 'watch',
            title: 'Cloudflare held back automatically',
            detail: `${monitor.why}. Extensions are sent to Vercel until fewer fall back.`,
            action: 'Nothing to do now: it comes back by itself. If it lasts more than two hours, read the reasons below.',
        });
    } else {
        out.push({
            key: 'route',
            level: 'act',
            title: 'Cloudflare is not healthy',
            detail: `${monitor.health?.detail ?? 'It did not answer its health check'}. Extensions are sent to Vercel meanwhile, so the trial keeps working.`,
            action: 'Open Cloudflare: Workers & Pages, freeagentcoder-trial, Logs. If it cannot reach the storage or unlock the keys, send the settings again from Keys & trial; if it fails to start, deploy it again (npx wrangler deploy in apps/brain/worker).',
        });
    }

    // How many fell back, and why.
    const sent = via.cloudflare + via.fallbacks;
    // Big requests the Worker hands over on purpose are not failures, and do not count against it.
    const failed = Math.max(0, via.fallbacks - (via.fellBack?.['worker-big'] ?? 0));
    if (on || via.fallbacks) {
        const reasons = topReasons(via.fellBack ?? {}, fellBackWords) || topReasons(via.why ?? {}, (k) => `the Worker: ${WORKER_WHY[k] ?? k}`);
        const share = pct(via.fallbacks, sent);
        if (!via.fallbacks) {
            out.push({ key: 'fallbacks', level: 'ok', title: 'No request fell back today', detail: `${n(via.cloudflare)} answered on Cloudflare.`, action: NOTHING });
        } else if (failed / sent < 0.05) {
            out.push({ key: 'fallbacks', level: 'ok', title: `${n(via.fallbacks)} of ${n(sent)} fell back today (${share})`, detail: reasons ? `Why: ${reasons}.` : 'Each was answered by Vercel within seconds.', action: NOTHING });
        } else if (failed < 10 || failed / sent < 0.25) {
            out.push({
                key: 'fallbacks',
                level: 'watch',
                title: `${n(via.fallbacks)} of ${n(sent)} fell back today (${share})`,
                detail: reasons ? `Why: ${reasons}. Each was answered by Vercel within seconds.` : 'Each was answered by Vercel within seconds.',
                action: 'Keep an eye on it. If one reason keeps growing, it is the one to fix.',
            });
        } else {
            out.push({
                key: 'fallbacks',
                level: 'act',
                title: `${n(via.fallbacks)} of ${n(sent)} fell back today (${share})`,
                detail: reasons ? `Why: ${reasons}. Self-healing already sends extensions to Vercel while this lasts.` : 'Self-healing already sends extensions to Vercel while this lasts.',
                action: 'Fix the top reason: a crash or the call limit is in the Worker (deploy a fix); "not reached" is Cloudflare itself (cloudflarestatus.com).',
            });
        }
    }

    // Failures the Worker caught itself.
    if (on || via.errors) {
        const reasons = topReasons(via.why ?? {}, (k) => WORKER_WHY[k] ?? k);
        if (!via.errors) {
            out.push({ key: 'errors', level: 'ok', title: 'No Worker errors today', detail: monitor.lastError ? 'The last one was on an earlier day.' : 'None recorded.', action: NOTHING });
        } else {
            out.push({
                key: 'errors',
                level: via.errors >= 10 ? 'act' : 'watch',
                title: `${n(via.errors)} Worker error${via.errors === 1 ? '' : 's'} today`,
                detail: `${reasons ? `${reasons}. ` : ''}Each was answered by Vercel instead.`,
                action: via.errors >= 10 ? 'One reason keeps coming: it needs a fix in the Worker. Ask the agent with the reason shown here.' : 'Nothing to do yet. If it keeps coming, it needs a fix.',
            });
        }
    }

    // The timer that works out the shared daily cap.
    if (on) {
        if (!monitor.capAt) {
            out.push({
                key: 'cap',
                level: 'watch',
                title: 'The daily cap has not been worked out yet',
                detail: 'Requests use the caps typed on Keys & trial until it is.',
                action: 'Wait ten minutes. If it stays, check the Worker’s timer in Cloudflare (Settings, Triggers: */10 * * * *).',
            });
        } else {
            const age = Math.max(0, Math.round((now - monitor.capAt) / 60_000));
            const by = monitor.capBy === 'vercel' ? 'by this site' : 'by Cloudflare’s timer';
            out.push(
                age > CAP_STALE_MIN
                    ? {
                          key: 'cap',
                          level: 'act',
                          title: `The daily cap is ${n(age)} minutes old`,
                          detail: `Last worked out ${by}; Cloudflare’s timer should do it every ten minutes. Requests use the last one meanwhile.`,
                          action: 'Check the timer in Cloudflare (Workers & Pages, freeagentcoder-trial, Settings, Triggers), or deploy the Worker again.',
                      }
                    : { key: 'cap', level: 'ok', title: `Daily cap worked out ${age ? `${n(age)} min ago` : 'just now'}`, detail: `${by[0]!.toUpperCase()}${by.slice(1)}.`, action: NOTHING },
            );
        }
    }

    // Cloudflare's free requests a day.
    if (on) {
        const used = via.cloudflare / CLOUDFLARE_DAILY;
        out.push({
            key: 'allowance',
            level: used >= 0.9 ? 'act' : used >= 0.7 ? 'watch' : 'ok',
            title: `${n(via.cloudflare)} of Cloudflare’s ${n(CLOUDFLARE_DAILY)} free requests today (${pct(via.cloudflare, CLOUDFLARE_DAILY)})`,
            detail: 'Past the limit Cloudflare refuses until 00:00 UTC, and every request falls back to Vercel.',
            action: used >= 0.7 ? 'If this happens on most days, Workers Paid is $5 a month for 10 million requests.' : NOTHING,
        });
    }

    // How much of the trial has moved off Vercel.
    if (on) {
        const all = via.cloudflare + via.vercel;
        out.push(
            !all
                ? { key: 'moved', level: 'ok', title: 'No trial requests yet today', detail: 'The counts start at 00:00 UTC.', action: NOTHING }
                : via.cloudflare / all >= 0.5
                  ? { key: 'moved', level: 'ok', title: `${pct(via.cloudflare, all)} of today’s trial ran on Cloudflare`, detail: `${n(via.vercel)} on Vercel (older versions, and fallbacks).`, action: NOTHING }
                  : {
                        key: 'moved',
                        level: 'watch',
                        title: `Only ${pct(via.cloudflare, all)} of today’s trial ran on Cloudflare`,
                        detail: `${n(via.vercel)} on Vercel: only 0.6.8 and later move, each within a day of updating.`,
                        action: 'Nothing to do: it grows as people update. Check Vercel’s Usage page every few days (CPU and memory should grow more slowly).',
                    },
        );
    }
    return out;
}

/** The page's one word: the worst of its signals. */
export function overall(signals: Signal[]): Level {
    return signals.some((s) => s.level === 'act') ? 'act' : signals.some((s) => s.level === 'watch') ? 'watch' : 'ok';
}
