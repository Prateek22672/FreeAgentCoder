/**
 * Recognising a key by its prefix, so pasting one picks the right provider
 * by itself. Mistral has no stable public prefix, so it stays undetected.
 */
const PREFIXES: [prefix: string, provider: string][] = [
    ['sk-or-v1-', 'openrouter'],
    ['sk-ant-', 'anthropic'],
    ['AIza', 'gemini'],
    ['gsk_', 'groq'],
    ['nvapi-', 'nvidia'],
    ['csk-', 'cerebras'],
    ['sk-proj-', 'openai'],
    ['sk-', 'openai'],
];

/** The provider a pasted key belongs to, when its prefix gives it away. */
export function detectProvider(secret: string): string | undefined {
    const key = secret.trim();
    return PREFIXES.find(([prefix]) => key.startsWith(prefix))?.[1];
}

/**
 * The recommended free setup: one key from each provider, most useful first.
 * Different providers have separate limits; a second key from the same
 * account shares that account's limits, so it adds little or nothing.
 */
export const RECOMMENDED_SETUP: { id: string; goodFor: string }[] = [
    { id: 'gemini', goodFor: 'Complex builds and big projects: a 1M-token context' },
    { id: 'nvidia', goodFor: "NVIDIA's Nemotron models for complex builds" },
    { id: 'groq', goodFor: 'Very fast answers and small edits' },
    { id: 'openrouter', goodFor: 'Free models from several makers behind one key' },
    { id: 'cohere', goodFor: 'Optional: 1,000 calls a month, for trying things out' },
];

/** The free providers a build can lean on, in the order worth adding, for the welcome card and the key check. */
export const BUILD_PROVIDERS: { id: string; name: string; gives: string }[] = [
    { id: 'gemini', name: 'Gemini', gives: 'The strongest free models' },
    { id: 'nvidia', name: 'NVIDIA', gives: 'Big models for long builds' },
    { id: 'groq', name: 'Groq', gives: 'The fastest replies' },
    { id: 'openrouter', name: 'OpenRouter', gives: 'Many free models, one key' },
];

/** What the user will see on the provider's site, so they don't have to hunt for it. */
export const KEY_STEPS: Record<string, string[]> = {
    gemini: ['Sign in with your Google account.', 'Click "Create API key" and pick any project.', 'Copy the key — it starts with AIza.'],
    groq: ['Sign in with Google or GitHub.', 'Click "Create API Key" and name it.', 'Copy it straight away — it starts with gsk_ and is shown only once.'],
    cohere: ['Sign up; no card is asked for.', 'Your trial key is on the API Keys page. Copy it.', 'Trial keys allow 1,000 calls a month, for trying things out, not for live products.'],
    mistral: ["Mistral's free plan no longer includes the API: a key works only after you add credit or choose a paid plan.", 'Open API Keys, create one, and copy it.'],
    nvidia: ['Sign in or create a free NVIDIA developer account; no card is asked for.', 'Open any model page (for example Nemotron 3 Ultra) and click "Get API Key", then "Generate Key".', 'Copy it — it starts with nvapi-. Other NVIDIA keys (such as NGC registry keys) do not work here.'],
    openrouter: ['Sign in with Google or GitHub.', 'Click "Create Key" and copy it — it starts with sk-or-v1-.'],
    openai: ['Open API keys in your OpenAI account.', 'Create a new secret key and copy it — it is shown only once.'],
    anthropic: ['Open API keys in the Anthropic console.', 'Create a key and copy it — it starts with sk-ant-.'],
};

/**
 * Which keys work on a free tier with no card, and which do not, said plainly
 * where keys are added. Checked against each provider's own pages (KEYS_CHECKED).
 */
export const KEYS_CHECKED = '17 Dec 2026';

export const FREE_KEYS: { name: string; note: string }[] = [
    { name: 'Google Gemini', note: 'A free daily limit on each model' },
    { name: 'NVIDIA', note: 'About 40 requests a minute' },
    { name: 'Groq', note: 'About 100 requests a day on its big models' },
    { name: 'OpenRouter', note: 'Free models, 50 requests a day' },
    { name: 'Cohere', note: '1,000 calls a month, for trying things out' },
];

export const NOT_FREE_KEYS: { name: string; note: string }[] = [
    { name: 'Mistral', note: 'Its free plan no longer includes the API' },
    { name: 'Cerebras', note: '$5 of trial credit, with a card' },
    { name: 'OpenAI', note: 'Paid only' },
    { name: 'Anthropic (Claude)', note: 'Paid only' },
    { name: 'DeepSeek', note: 'Needs a top-up' },
    { name: 'Together AI', note: 'Needs a $15 purchase' },
    { name: 'Moonshot (Kimi)', note: 'Needs a $1 top-up' },
];

export const SHARED_KEY_WARNING = 'Use keys you made yourself. Keys copied from websites, videos or GitHub are found and switched off within hours.';
