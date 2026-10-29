/**
 * How quickly each provider answers a small request on this computer: a running average, kept between sessions.
 * Quick tasks go to the providers that answer quickly here. A learned order put Gemini's Flash-Lite first for quick
 * work; on one person's key it took 18 to 25 seconds to say hello back, while NVIDIA answered in 4.
 */

export interface Speed {
    /** Running average time of a small request, in milliseconds. */
    ms: number;
    calls: number;
    /** The last call counted. */
    at: number;
}

/** A request this size or smaller is a quick one (a question, a chore, the request reader); bigger ones take longer by nature. */
export const SMALL_REQUEST_TOKENS = 12_000;
/** Slower than this on average, a provider is slow for quick work. */
export const SLOW_MS = 10_000;
/** Calls before an average counts: one slow answer can be bad luck. */
const MIN_CALLS = 2;
/** A slow spell passes: an average not updated for this long is forgotten. */
const FORGET_MS = 6 * 3_600_000;
/** The weight of the newest call, so a provider that speeds up again is trusted again within a few calls. */
const WEIGHT = 0.4;

/** The average after one more small request; other calls leave it as it was. */
export function nextSpeed(previous: Speed | undefined, call: { ms: number; inputTokens: number }, now = Date.now()): Speed | undefined {
    if (call.inputTokens <= 0 || call.inputTokens > SMALL_REQUEST_TOKENS || call.ms <= 0) {
        return previous;
    }
    if (!previous || now - previous.at > FORGET_MS) {
        return { ms: call.ms, calls: 1, at: now };
    }
    return { ms: Math.round(previous.ms * (1 - WEIGHT) + call.ms * WEIGHT), calls: previous.calls + 1, at: now };
}

/** Providers that have been slow to answer small requests here lately. */
export function slowProviders(speeds: Record<string, Speed>, now = Date.now()): Set<string> {
    return new Set(
        Object.entries(speeds)
            .filter(([, s]) => s.calls >= MIN_CALLS && s.ms > SLOW_MS && now - s.at <= FORGET_MS)
            .map(([provider]) => provider),
    );
}

/**
 * The same order with the slow providers moved after the quick ones, but still ahead of the backups (the free
 * router, trial keys): a slower Gemini beats whatever free model the router finds. Each group keeps its order.
 */
export function quickFirst(order: string[], slow: Set<string>, backups: Set<string> = new Set()): string[] {
    const main = order.filter((id) => !backups.has(id));
    return [...main.filter((id) => !slow.has(id)), ...main.filter((id) => slow.has(id)), ...order.filter((id) => backups.has(id))];
}
