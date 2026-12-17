import { PRESETS } from '@agentic/core';
import { AUTO_MODEL, type ProviderView, type Tier } from '../shared/protocol';
import { getKeyUrl } from '../shared/site';
import { quickFirst } from '../usage/speed';

/** Providers a user adds keys for, in display order. */
// Gemini, Groq, NVIDIA and OpenRouter are the dependable free ones; Cohere (1,000 calls a month) is an optional
// extra, and Mistral needs billing (its free plan works only in its own console). Cerebras is gone: its free keys stopped working.
export const KEY_PROVIDERS = ['gemini', 'groq', 'nvidia', 'openrouter', 'mistral', 'cohere', 'openai', 'anthropic'];

/**
 * Quick work on Gemini Flash-Lite first: 500 requests a day and 250,000 tokens a minute per free key, and it finished
 * 94% of quick tasks across every user. Groq next: it answers in a second or two but takes 8,000 tokens a minute, so a
 * quick step with the project in it often does not fit. A provider slow here lately still goes behind the quick ones
 * (quickFirst). Cohere last: 1,000 calls a month.
 */
export const FAST_ORDER = ['gemini', 'groq', 'nvidia', 'mistral', 'openrouter', 'cohere', 'trial'];
/**
 * Strongest first: Gemini's 1M-token context carries long, multi-file work. OpenRouter's free router comes last:
 * it hands each request to whichever free model is idle, and those repeat the same mistakes on real builds.
 */
// The free trial runs strong models (Qwen3.8 Max, Gemini) and comes before Cohere's trial key, whose code a real task had to undo.
export const DEEP_ORDER = ['gemini', 'nvidia', 'mistral', 'groq', 'trial', 'cohere', 'openrouter'];
/** Paid keys are only routed automatically when no free key is active. */
export const PAID_ORDER = ['anthropic', 'openai'];

/**
 * Models per provider and tier, best first. Free limits are per model, so when
 * one is busy or out of quota the same key carries on with the next before the
 * work moves to another provider.
 */
export const TIER_MODELS: Record<string, Record<Tier, string[]>> = {
    groq: { fast: ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b'], deep: ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b'] },
    cerebras: { fast: ['gpt-oss-120b'], deep: ['gpt-oss-120b'] },
    gemini: {
        fast: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.5-flash-lite'],
        // 3.6 before 3.7: over 14 days to 2026-10-29, 3.6 finished 44% of 85 big tasks and 3.7 24% of 50.
        // 30 Nov: Gemini 4 Hydrogen (GA 12 Nov, on the free tier, made for coding and agent work) leads. Free limits are per
        // model (about 20 requests a day each), so it also adds 20 requests a day a key can give a build.
        deep: ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.7-flash', 'gemini-3.5-flash'],
    },
    // Big open models on NVIDIA's free developer tier: strong at long, tool-heavy builds.
    nvidia: {
        // Measured 2026-10-11: Nemotron answers in 1-16 s with correct tool calls; Kimi K3 and DeepSeek V4.1 Flash did not answer within 3 minutes.
        // 28 Nov: Nemotron 3 Super and GLM-5.3 were retired (gone from NVIDIA's model list), so every build fell on Ultra
        // alone; their successors are here instead. Not yet measured on a real build.
        fast: ['nvidia/nemotron-3.5-lightning-30b-a3b', 'z-ai/glm-5.3-flash'],
        deep: ['nvidia/nemotron-3-ultra-550b-a55b', 'z-ai/glm-5.3-flash', 'nvidia/nemotron-3.5-super-vl-120b-a12b'],
    },
    mistral: { fast: ['mistral-small-latest'], deep: ['mistral-medium-latest'] },
    cohere: { fast: ['command-a-plus-05-2026'], deep: ['command-a-plus-05-2026'] },
    // The free trial picks the real model on the server; it only needs to know the tier.
    trial: { fast: ['fast'], deep: ['deep'] },
    // Deep work pins OpenRouter's strong free Nemotron Ultra (its auto-router "openrouter/free" can land on a 1.7B model
    // that stalls a build); the auto-router stays as the last fallback. Quick tasks keep the auto-router: light is fine (30 Nov).
    openrouter: { fast: ['openrouter/free'], deep: ['nvidia/nemotron-3-ultra-550b-a55b:free', 'openrouter/free'] },
    openai: { fast: ['gpt-5-mini'], deep: ['gpt-5'] },
    anthropic: { fast: ['claude-haiku-4-5'], deep: ['claude-sonnet-5'] },
};

const SHORT_LABELS: Record<string, string> = {
    gemini: 'Gemini',
    groq: 'Groq',
    cerebras: 'Cerebras (paid)',
    cohere: 'Cohere',
    trial: 'Free trial',
    mistral: 'Mistral',
    openrouter: 'OpenRouter',
    nvidia: 'NVIDIA',
    openai: 'OpenAI',
    anthropic: 'Anthropic',
};

export function providerLabel(id: string): string {
    return SHORT_LABELS[id] ?? PRESETS[id]?.label ?? id;
}

/** Needs billing to use from an app, whatever the provider's console offers: shown as paid, never as a free tier. */
const BILLED_PROVIDERS = new Set(['mistral']);

/**
 * The models the menu offers for a provider: the ones Auto routes to, big work's first, then the provider's own list.
 * On 17 Dec the owner saw only 3.8 Flash, 3.7 Flash and 3.5 Flash-Lite there and asked why Gemini 4 Hydrogen was not
 * used, when Auto already leads with it: the menu showed the core preset's list, not the routing.
 */
export function menuModels(id: string, preset: string[]): string[] {
    const tiers = TIER_MODELS[id];
    return [...new Set([...(tiers?.deep ?? []), ...(tiers?.fast ?? []), ...preset])];
}

export function providerViews(version = '0.0.0'): ProviderView[] {
    return KEY_PROVIDERS.map((id) => PRESETS[id]).filter((p) => p !== undefined).map((p) => ({
        id: p.id,
        label: providerLabel(p.id),
        free: p.free,
        tag: BILLED_PROVIDERS.has(p.id) ? ('paid' as const) : p.free ? ('free' as const) : ('paid' as const),
        models: menuModels(p.id, p.models),
        defaultModel: p.defaultModel,
        signupUrl: p.signupUrl,
        getKeyUrl: p.signupUrl ? getKeyUrl(p.id, version) : '',
        note: p.note,
    }));
}

export function parseModelChoice(choice: string): { provider: string; model: string } | undefined {
    const colon = choice.indexOf(':');
    if (colon <= 0) {
        return undefined;
    }
    const provider = choice.slice(0, colon);
    const model = choice.slice(colon + 1).trim();
    return KEY_PROVIDERS.includes(provider) && model ? { provider, model } : undefined;
}

/** Fyx picked in the model menu: basic tasks with no model; anything else goes to Auto. */
export const FYX_CHOICE = 'fyx';

export function isValidModelChoice(choice: unknown): choice is string {
    return typeof choice === 'string' && (choice === AUTO_MODEL || choice === FYX_CHOICE || parseModelChoice(choice) !== undefined);
}

export interface KeyRef {
    id: string;
    provider: string;
    label: string;
}

export interface RouteStep<K extends KeyRef> {
    provider: string;
    model: string;
    keys: K[];
}

/**
 * The ordered model chain for one request. Every key of a provider becomes its
 * own step entry, least-used today first, so load spreads across keys and a
 * rate-limited key hands over to the next one.
 */
/**
 * The default order with the providers real outcomes rank best moved to the
 * front, in that order. Providers the outcomes do not rank keep their place
 * after them; OpenRouter's free router and the trial always stay last.
 */
export function orderWith(defaults: string[], learned: string[] = []): string[] {
    const ranked = learned.filter((id, i) => defaults.includes(id) && !KEEP_PLACE.has(id) && learned.indexOf(id) === i);
    return [...ranked, ...defaults.filter((id) => !ranked.includes(id))];
}

/**
 * Providers a learned order never moves up; they keep their place in the
 * built-in order. Cohere's free key is a trial of about 1,000 calls a month,
 * Mistral answers nothing until a phone check, the free trial is everyone's
 * backup, and the free router picks any model. A learned order once put
 * Cohere straight after Gemini for every user, and with the trial forced to
 * the very end, each complex task went to a trial key that looped whenever
 * Gemini was busy, instead of to NVIDIA or the free trial.
 */
const KEEP_PLACE = new Set(['cohere', 'mistral', 'trial', 'openrouter']);

export function planRoute<K extends KeyRef>(
    keys: K[],
    choice: string,
    tier: Tier,
    load: (keyId: string) => number,
    learned?: { fast?: string[]; deep?: string[] },
    /** Providers slow to answer small requests here lately: quick work goes to the others first. */
    slow?: Set<string>,
): { steps: RouteStep<K>[]; note?: string } {
    const byProvider = new Map<string, K[]>();
    for (const key of keys) {
        const list = byProvider.get(key.provider) ?? [];
        list.push(key);
        byProvider.set(key.provider, list);
    }
    for (const list of byProvider.values()) {
        list.sort((a, b) => load(a.id) - load(b.id));
    }

    const steps: RouteStep<K>[] = [];
    const addOne = (provider: string, model: string) => {
        const list = byProvider.get(provider);
        if (list?.length && model && !steps.some((s) => s.provider === provider && s.model === model)) {
            steps.push({ provider, model, keys: list });
        }
    };
    const add = (provider: string, models: string | string[]) => {
        for (const model of typeof models === 'string' ? [models] : models) {
            addOne(provider, model);
        }
    };

    const selected = parseModelChoice(choice);
    if (selected) {
        add(selected.provider, selected.model);
        for (const id of DEEP_ORDER) {
            if (id !== selected.provider) {
                add(id, TIER_MODELS[id].deep);
            }
        }
        return { steps };
    }

    // Quick work is about the answer coming quickly; deep work keeps the strongest first however long it takes.
    const order = orderWith(tier === 'fast' ? FAST_ORDER : DEEP_ORDER, learned?.[tier]);
    for (const id of tier === 'fast' && slow?.size ? quickFirst(order, slow, KEEP_PLACE) : order) {
        add(id, TIER_MODELS[id][tier]);
    }
    if (!steps.length) {
        for (const id of PAID_ORDER) {
            add(id, TIER_MODELS[id][tier]);
        }
        if (steps.length) {
            const names = [...new Set(steps.map((s) => providerLabel(s.provider)))].join(' and ');
            return { steps, note: `No free-tier key is active, so Auto is using your paid ${names} key.` };
        }
    }
    return { steps };
}

const FOLLOW_UP = /^(y|yes|yep|yeah|ok|okay|sure|continue|continue where you left off|go on|go ahead|proceed|do it|keep going|next|retry|try again)[.!\s]*$/i;
const QUESTION = /^(what|why|how|where|which|who|when|explain|describe|summari[sz]e|show|list|find|search|read|tell|is|are|does|do|can|could|should|would)\b/i;
export function isFollowUp(text: string): boolean {
    return FOLLOW_UP.test(text.trim());
}

const FILE_OPERATION = /^(please\s+)?(create|make|add|delete|remove|rename|move|copy)\s+(an?\s+|the\s+)?(new\s+|empty\s+)?(file|folder|directory|dir)\b/i;
const SMALL_EDIT = /\b(typo|rename|small|tiny|quick|simple|one[- ]liner?|comment|format|spelling|wording)\b/i;
const COMPLEX =
    /\b(build|create|scaffold|implement|develop|architect|refactor|migrate|port|rewrite|convert|integrate|deploy|dockeri[sz]e|set ?up|configure|optimi[sz]e|debug|fix|investigate|feature|endpoint|api|auth\w*|login|tests?|full[- ]?stack|end[- ]to[- ]end|database|backend|frontend|server|production|pipeline|ci|project|app|application|website|site|dashboard|landing page|component|page|screen)\b/gi;

/**
 * Picks a tier without spending a model call: quick questions and small
 * edits go to the fast models, builds and multi-step work to the deep ones.
 */
export function classifyTask(prompt: string, previous?: Tier): { tier: Tier; reason: string } {
    const text = prompt.trim();
    const words = text.split(/\s+/).filter(Boolean).length;

    if (previous && FOLLOW_UP.test(text)) {
        return { tier: previous, reason: 'Continuing the previous task' };
    }
    if (FILE_OPERATION.test(text) && words <= 12) {
        return { tier: 'fast', reason: 'Simple file operation' };
    }
    if (words > 60 || (text.includes('```') && words > 25)) {
        return { tier: 'deep', reason: 'Detailed request' };
    }
    const complexHits = new Set((text.match(COMPLEX) ?? []).map((w) => w.toLowerCase())).size;
    if (SMALL_EDIT.test(text) && complexHits <= 1 && words <= 25) {
        return { tier: 'fast', reason: 'Small edit' };
    }
    if (complexHits >= 2) {
        return { tier: 'deep', reason: 'Multi-step build or change' };
    }
    if (QUESTION.test(text) && words <= 30) {
        return { tier: 'fast', reason: 'Quick question' };
    }
    if (complexHits === 1) {
        return { tier: 'deep', reason: 'Changes code' };
    }
    if (words <= 12) {
        return { tier: 'fast', reason: 'Short request' };
    }
    return { tier: 'deep', reason: 'General task' };
}
