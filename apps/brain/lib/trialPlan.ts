import type { PoolTarget } from './keypool';

/**
 * How hard a request is, as the extension graded it: a quick step (a question, an explanation, a chore, a small
 * edit), a deep one (a build, a fix, a change), or a strong one (a hard task: a full-stack app, sign-in, a
 * database, payments, a migration, a specification). A strong step runs the deep models, strongest first.
 */
export type TrialTier = 'fast' | 'deep' | 'strong';
/** The model table's column for a tier: a strong step runs the deep model. */
const column = (tier: TrialTier): 'fast' | 'deep' => (tier === 'fast' ? 'fast' : 'deep');

/** The model each provider runs for a fast or a deep step. */
export const MODELS: Record<string, { fast: string; deep: string }> = {
    gemini: { fast: 'gemini-3.5-flash-lite', deep: 'gemini-3.8-flash' },
    groq: { fast: 'openai/gpt-oss-120b', deep: 'openai/gpt-oss-120b' },
    // Nemotron 3 Super was retired in November: every quick step sent to it failed until 24 Dec.
    nvidia: { fast: 'nvidia/nemotron-3.5-lightning-30b-a3b', deep: 'nvidia/nemotron-3-ultra-550b-a55b' },
    mistral: { fast: 'mistral-small-latest', deep: 'mistral-medium-latest' },
    cerebras: { fast: 'gpt-oss-120b', deep: 'gpt-oss-120b' },
    openrouter: { fast: 'openrouter/free', deep: 'openrouter/free' },
    openai: { fast: 'gpt-5-mini', deep: 'gpt-5' },
};
export const ORDER: Record<TrialTier, string[]> = {
    // Gemini first for quick steps: Flash-Lite allows 500 requests and 250,000 tokens a minute per key, and finished
    // 94% of quick tasks; Groq allows 8,000 tokens a minute and 200,000 a day, about eleven requests of ours.
    fast: ['gemini', 'groq', 'cerebras', 'nvidia', 'openrouter', 'mistral', 'custom', 'openai'],
    deep: ['gemini', 'nvidia', 'cerebras', 'mistral', 'groq', 'openrouter', 'custom', 'openai'],
    // A hard task: the strongest models first (the custom provider is Qwen3.8 Max), the weakest last.
    strong: ['custom', 'gemini', 'nvidia', 'openrouter', 'groq', 'cerebras', 'mistral', 'openai'],
};

/**
 * The model a key runs instead while its usual one is busy at the provider, or out of requests for the day: Gemini
 * counts each model's day apart, so a key whose 3.8 Flash has run out still has its 3.6 Flash, and the same for
 * Flash-Lite. Gemini's newest under high demand also sends nothing for minutes while an older one answers.
 */
export const BACKUP: Record<string, Partial<Record<'fast' | 'deep', string>>> = {
    gemini: { deep: 'gemini-3.6-flash', fast: 'gemini-3.1-flash-lite' },
    // Nemotron 3 Ultra went down on 20 Dec and answered 404 from 21 Dec, while NVIDIA's other models kept working.
    nvidia: { deep: 'nvidia/nemotron-3.5-super-vl-120b-a12b', fast: 'nvidia/nemotron-3.5-super-vl-120b-a12b' },
};
/** For someone sitting there waiting (the Fyx desktop assistant): the providers that answer fastest, in order. */
const QUICK_ORDER = ['groq', 'cerebras', 'gemini', 'nvidia', 'openrouter', 'mistral', 'custom', 'openai'];

/** The same keys, the fastest providers first. A plan for a coding task puts allowance first; this one puts time first. */
export function quickFirst(order: PoolTarget[]): PoolTarget[] {
    const rank = (t: PoolTarget) => {
        const at = QUICK_ORDER.indexOf(t.provider);
        return at < 0 ? QUICK_ORDER.length : at;
    };
    return order.map((t, i) => ({ t, i })).sort((a, b) => rank(a.t) - rank(b.t) || a.i - b.i).map(({ t }) => t);
}

/** Groq's smaller open model answers a short request in about a second. Everyone else runs what the plan says. */
export function quickModel(target: PoolTarget, model: string): string {
    return target.provider === 'groq' ? 'openai/gpt-oss-20b' : model;
}

/** How long a model that sent nothing in time, or said it is overloaded, is avoided by every request. */
export const BUSY_SECONDS = 600;

/** The model a key runs for this tier: a custom provider's own, otherwise the table above. */
export function modelFor(target: PoolTarget, tier: TrialTier): string | undefined {
    return target.models?.[column(tier)] ?? MODELS[target.provider]?.[column(tier)];
}

/** "provider:model"; a custom provider by its address, since two services never share a model's load. */
export function busyRef(target: PoolTarget, model: string): string {
    return `${target.provider === 'custom' ? target.baseURL : target.provider}:${model}`;
}

/** The models a key may run for this tier: its own, then its backup for when that one is busy or out for the day. */
export function modelsFor(target: PoolTarget, tier: TrialTier): string[] {
    const model = modelFor(target, tier);
    const backup = target.provider === 'custom' ? undefined : BACKUP[target.provider]?.[column(tier)];
    return model ? (backup && backup !== model ? [model, backup] : [model]) : [];
}

/** One key's model set aside after its provider said it is out of requests: "keyId:model". */
export const restRef = (target: PoolTarget, model: string) => `${target.id}:${model}`;

/**
 * The plan with busy and spent models stepped around. A key whose model is out of requests (rested) runs its
 * backup model, or is left out: it will not answer that model today. A key whose model is busy runs its backup if
 * that is free, otherwise it moves to the end, still there for when nothing else answers.
 */
export function avoidBusy(order: PoolTarget[], tier: TrialTier, busy: ReadonlySet<string>, rested: ReadonlySet<string> = new Set()): { target: PoolTarget; model: string }[] {
    const ready: { target: PoolTarget; model: string }[] = [];
    const later: { target: PoolTarget; model: string }[] = [];
    for (const target of order) {
        const usable = modelsFor(target, tier).filter((m) => !rested.has(restRef(target, m)));
        const [model, backup] = usable;
        if (!model) continue;
        if (!busy.has(busyRef(target, model))) ready.push({ target, model });
        else if (backup && !busy.has(busyRef(target, backup))) ready.push({ target, model: backup });
        else later.push({ target, model });
    }
    return [...ready, ...later];
}
/** Keys tried per provider before moving on, so a request never spends all its attempts on one provider that is out. */
const PER_PROVIDER = 2;
/** Keys of a task's own provider tried before it moves to another: each key is its own account, so another may answer. */
const PER_PROVIDER_STAYING = 4;

/** What "the same model" means across keys: the provider, or a custom provider by its address. */
export const groupOf = (t: PoolTarget) => (t.provider === 'custom' ? `custom:${t.baseURL}` : t.provider);

/** The provider and key that answered a task's last step (lib/trialTask.ts). */
export interface Stay {
    group: string;
    keyId?: string;
}

/**
 * Keys in the order to try, for a request this size: two of each provider in
 * the tier's order (least used first), then the rest. A request never spends
 * all its attempts on one provider that is out of requests. Keys marked "use
 * first" (a generous allowance worth using up) lead, in the same way.
 *
 * A task that is under way stays where its last step was answered: its key
 * first, then its provider's other keys, and only then another provider.
 *
 * Requests that start at the same moment are spread: within a provider, the first try is one of its three least-used
 * keys at random, not always the least used, which every one of them would pick (the counts move only after answers).
 */
export const SPREAD_AMONG = 3;

export function plan(targets: PoolTarget[], tier: TrialTier, size: number, stay?: Stay, random: () => number = Math.random): PoolTarget[] {
    const fits = targets.filter((t) => modelFor(t, tier) && size <= Math.min(t.maxRequestTokens ?? Infinity, t.contextWindow * 0.9));
    // Each custom provider is its own group: two keys of one service share its limit, two services do not.
    const staying = (t: PoolTarget) => !!stay && groupOf(t) === stay.group;
    const rank = (t: PoolTarget) => {
        const at = ORDER[tier].indexOf(t.provider);
        return (staying(t) ? -1_000 : 0) + (t.first ? -100 : 0) + (at < 0 ? ORDER[tier].length : at);
    };
    const own = (t: PoolTarget) => (stay?.keyId && t.id === stay.keyId ? -1 : 0);
    const groups = new Map<string, PoolTarget[]>();
    for (const t of [...fits].sort((a, b) => rank(a) - rank(b) || own(a) - own(b) || a.usedToday - b.usedToday)) {
        const key = `${t.first ? 'first:' : ''}${groupOf(t)}`;
        groups.set(key, [...(groups.get(key) ?? []), t]);
    }
    // Shuffled among the least used, except where a task stays: its own key stays first.
    const byProvider = [...groups.values()].map((keys) => {
        if (staying(keys[0]!) || keys.length < 2) return keys;
        const few = keys.slice(0, SPREAD_AMONG);
        for (let i = few.length - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            [few[i], few[j]] = [few[j]!, few[i]!];
        }
        return [...few, ...keys.slice(SPREAD_AMONG)];
    });
    const take = (keys: PoolTarget[]) => (staying(keys[0]!) ? PER_PROVIDER_STAYING : PER_PROVIDER);
    return [...byProvider.flatMap((keys) => keys.slice(0, take(keys))), ...byProvider.flatMap((keys) => keys.slice(take(keys)))];
}

