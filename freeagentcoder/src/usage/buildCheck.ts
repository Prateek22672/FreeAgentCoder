/**
 * Before a new build: are the keys enough for it? (the owner, 16 Dec: "if the keys are not sufficient before build ask
 * or inform in prior ... 4 or 5 or 6 keys is better ... inform once, with It's OK or Add keys, and a picture".)
 *
 * A build that runs out of its strong models half way does not stop at once: it changes model, starts cold, slows and
 * wanders (16 Dec: five Gemini models spent one after another, then NVIDIA for the rest; 2.6M tokens, 30 minutes). So
 * the person is told before it starts, in numbers they can see, and chooses.
 */
import { BUILD_PROVIDERS } from '../shared/keyFormat';

/** Model requests a new build takes, measured: kit builds 16–32 (16 Dec shop runs), other builds about 25–45. */
export const BUILD_REQUESTS = 35;
/** Gemini's free tier allows about this many requests a day on each model, until a key names its own limit. */
export const GEMINI_FREE_PER_MODEL = 20;

/**
 * What to add, by the providers the person has no key from yet: never a second account at one provider. Google limits
 * free use by project and restricts people who run several as one to get more; OpenRouter, Cohere and DeepSeek forbid
 * extra accounts outright (their own terms, read 17 Dec). A key from another provider is allowed everywhere.
 */
function whatHelps(have: Set<string>): string {
    const missing = BUILD_PROVIDERS.filter((p) => !have.has(p.id));
    if (missing.some((p) => p.id === 'nvidia')) {
        return 'A free NVIDIA key keeps it going when the others run out. It takes about a minute and needs no card.';
    }
    if (missing.some((p) => p.id === 'gemini')) {
        return 'A free Gemini key adds the strongest free models. It takes about a minute and needs no card.';
    }
    if (missing.length) {
        return `A free key from ${missing.map((p) => p.name).join(' or ')} adds one more model to fall back on. It takes about a minute and needs no card.`;
    }
    return 'You have a key from every free provider, so nothing more is needed: the daily limits come back by themselves.';
}

export interface Supply {
    /** The key's own name, as the person gave it. */
    key: string;
    provider: string;
    model: string;
    /** Requests left today; undefined when this provider has no daily limit we know of. */
    left?: number;
    /** Spent for the day: back at this time. */
    backAt?: number;
    /** A last resort, too weak or too small for a build (Groq's small requests, a free router). */
    fallback?: boolean;
}

export interface SourceLine {
    /** "Gemini · Personal". */
    name: string;
    /** Requests left today across its models, or undefined for no daily limit. */
    left?: number;
    models: number;
    spentModels: number;
    /** The earliest a spent model comes back. */
    backAt?: number;
}

export interface BuildCheck {
    level: 'ok' | 'tight' | 'short';
    need: number;
    /** Requests left today on the models a build does best on. */
    strongLeft: number;
    keys: number;
    sources: SourceLine[];
    title: string;
    detail: string;
}

const NAMES: Record<string, string> = { gemini: 'Gemini', nvidia: 'NVIDIA', groq: 'Groq', openrouter: 'OpenRouter', cohere: 'Cohere', trial: 'Free trial' };

export function checkBuildKeys(input: { need: number; supply: Supply[]; keys: number; now: number }): BuildCheck {
    const usable = input.supply.filter((s) => !s.fallback);
    const limited = usable.filter((s) => s.left !== undefined);
    const open = usable.filter((s) => s.left === undefined && !s.backAt);
    const strongLeft = limited.reduce((n, s) => n + (s.backAt ? 0 : (s.left ?? 0)), 0);
    const sources = linesOf(input.supply.filter((s) => !s.fallback));
    const need = input.need;
    const level: BuildCheck['level'] =
        limited.length && strongLeft < need ? (open.length ? 'tight' : 'short') : !limited.length && !open.length ? 'short' : 'ok';
    const takers = [...new Set(open.map((s) => NAMES[s.provider] ?? s.provider))];
    const after = `${takers.join(' and ')} ${takers.length > 1 ? 'take' : 'takes'}`;
    const title =
        level === 'short' ? 'Your keys may run out before this build is finished' : level === 'tight' ? 'Your best models may not last this whole build' : 'Your keys are enough for this build';
    const detail =
        level === 'ok'
            ? `A build like this needs about ${need} model requests, and your keys have room for it.`
            : `A build like this needs about ${need} model requests. Your strongest models have about ${strongLeft} left today. ${
                  level === 'tight' ? `After that, ${after} over, which is slower.` : 'No other key can take over, so the build may stop part way.'
              } ${whatHelps(new Set(input.supply.map((s) => s.provider)))}`;
    return { level, need, strongLeft, keys: input.keys, sources, title, detail };
}

/** One line per key: its requests left across its models, and how many of them are spent until when. */
function linesOf(supply: Supply[]): SourceLine[] {
    const byKey = new Map<string, Supply[]>();
    for (const s of supply) {
        const name = `${NAMES[s.provider] ?? s.provider} · ${s.key}`;
        byKey.set(name, [...(byKey.get(name) ?? []), s]);
    }
    return [...byKey].map(([name, list]) => {
        const spent = list.filter((s) => s.backAt);
        const limited = list.some((s) => s.left !== undefined);
        return {
            name,
            left: limited ? list.reduce((n, s) => n + (s.backAt ? 0 : (s.left ?? 0)), 0) : undefined,
            models: list.length,
            spentModels: spent.length,
            backAt: spent.length ? Math.min(...spent.map((s) => s.backAt!)) : undefined,
        };
    });
}

/** The key set, so "It's OK" holds until keys are added or removed. */
export function keySetOf(keyIds: string[]): string {
    return [...keyIds].sort().join(',');
}
