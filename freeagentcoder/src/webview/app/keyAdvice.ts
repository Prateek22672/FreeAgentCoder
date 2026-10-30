import { compactNumber } from '../../shared/format';
import type { SettingsView } from '../../shared/protocol';

/**
 * Which keys to add, worked out from how this person uses FreeAgentCoder: the keys they have, how much they run, and
 * which provider is resting right now. The same five providers for everyone said nothing about whether a sixth key
 * would help; this says which one would, and why, in their own numbers.
 */
export interface KeyTip {
    provider: string;
    why: string;
}

export interface KeyAdvice {
    /** Their use in one line ("About 6 tasks a day, 210K tokens each…"), or how it starts for someone new. */
    usage: string;
    tips: KeyTip[];
    /** Providers with more than one key: from one account they share its limit. */
    doubled: string[];
}

/** Over this much a day, one provider's free limit runs out before the day does. */
const HEAVY_TOKENS = 1_500_000;
const HEAVY_TASKS = 6;
/**
 * Tasks this big are builds: one uses about the 20 big requests a free Gemini key has per model a day (the 0.6.8
 * release check ran a key dry in one full-stack build), so a second big-task provider helps even on a light week.
 */
const BUILD_TOKENS = 150_000;

export function keyAdvice(data: Pick<SettingsView, 'keys' | 'health' | 'overview'>): KeyAdvice {
    const usable = data.keys.filter((k) => k.enabled && k.status !== 'invalid');
    const have = new Set(usable.map((k) => k.provider));
    const count = new Map<string, number>();
    for (const key of usable) {
        count.set(key.provider, (count.get(key.provider) ?? 0) + 1);
    }
    // Resting: every key and model of the provider is at a limit right now (Gemini at its daily limit, as tonight).
    const entries = data.health.roles.flatMap((role) => role.entries);
    const resting = new Set(
        [...have].filter((provider) => {
            const own = entries.filter((e) => e.provider === provider);
            return own.length > 0 && own.every((e) => e.status === 'exhausted' || e.status === 'cooldown');
        }),
    );
    const { tasks, avgTokens } = data.overview.efficiency;
    const perDay = tasks / 7;
    const today = usable.reduce((sum, k) => sum + k.today.inputTokens + k.today.outputTokens, 0);
    const tokensPerDay = Math.max(today, perDay * avgTokens);
    const heavy = tokensPerDay >= HEAVY_TOKENS || perDay >= HEAVY_TASKS || resting.size > 0;
    const builds = tasks > 0 && avgTokens >= BUILD_TOKENS;

    const tips: KeyTip[] = [];
    if (!have.has('gemini')) {
        tips.push({ provider: 'gemini', why: 'Big builds and whole projects (it reads about 1M tokens at once), and the only free key that reads screenshots and scanned PDFs well.' });
    }
    if (!have.has('groq')) {
        tips.push({ provider: 'groq', why: 'Questions and small edits answered in a second or two, which keeps your other keys’ daily limits for big work.' });
    }
    if ((heavy || builds) && !have.has('nvidia')) {
        const now = resting.has('gemini') ? ' Gemini’s is used up right now, so this is the key that keeps you going today.' : '';
        const why = !heavy && builds
            ? `Your tasks are builds (about ${compactNumber(avgTokens)} tokens each), and one uses about the 20 big requests a free Gemini key has a day: NVIDIA, with no published daily limit, carries on when it runs out.`
            : `Big builds with no published daily limit, so they carry on when another key’s limit is used up.${now}`;
        tips.push({ provider: 'nvidia', why });
    }
    if (heavy && !have.has('openrouter')) {
        tips.push({ provider: 'openrouter', why: 'Free models from several makers on one key: 50 requests a day, or 1,000 a day once you add $10 of credit (kept, not spent on free models).' });
    }
    if (!have.has('cohere') && have.has('gemini') && resting.has('gemini')) {
        tips.push({ provider: 'cohere', why: 'Reads your screenshots while Gemini rests (1,000 calls a month, for personal use).' });
    }

    const usage =
        tasks === 0
            ? 'Start with these two: together they cover almost everything, free and with no card.'
            : `About ${perDay < 1 ? 'one task every few days' : `${Math.round(perDay)} task${Math.round(perDay) === 1 ? '' : 's'} a day`}, ${compactNumber(avgTokens)} tokens each (about ${compactNumber(tokensPerDay)} a day)${
                  resting.size ? `; ${[...resting].map(label).join(' and ')} ${resting.size === 1 ? 'is' : 'are'} at a limit right now` : ''
              }.`;
    return { usage, tips: tips.slice(0, 3), doubled: [...count].filter(([, n]) => n > 1).map(([provider]) => provider) };
}

const LABELS: Record<string, string> = { gemini: 'Gemini', groq: 'Groq', nvidia: 'NVIDIA', openrouter: 'OpenRouter', cohere: 'Cohere', mistral: 'Mistral' };

function label(provider: string): string {
    return LABELS[provider] ?? provider;
}
