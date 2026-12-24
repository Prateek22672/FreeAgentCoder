/**
 * OpenRouter's free models that can use tools, for the guide that lists them.
 *
 * The list changes every few weeks, and a hand-written one is wrong within a
 * month. OpenRouter publishes it with no key, so the page reads it once a day.
 * If OpenRouter cannot be reached the page shows the last list saved here, with
 * the day it was read: an old list that says so, never an empty page.
 */

export interface FreeModel {
    id: string;
    name: string;
    context: number;
    images: boolean;
    /** YYYY-MM-DD, the day OpenRouter added it. */
    added: string;
}

export interface FreeModelList {
    models: FreeModel[];
    /** YYYY-MM-DD, the day this list was read. */
    readOn: string;
}

const SOURCE = 'https://openrouter.ai/api/v1/models';
const ONE_DAY = 24 * 60 * 60;

/** Read by hand on 24 December 2026. */
export const SAVED: FreeModelList = {
    readOn: '2026-12-24',
    models: [
        { id: 'prime-intellect/intellect-4:free', name: 'Prime Intellect: INTELLECT-4', context: 1_048_576, images: false, added: '2026-12-19' },
        { id: 'particle-ai/particle-1:free', name: 'Particle AI: Particle-1', context: 1_048_576, images: true, added: '2026-10-28' },
        { id: 'z-ai/glm-5.3:free', name: 'Z.ai: GLM 5.3', context: 1_048_576, images: false, added: '2026-08-18' },
        { id: 'scaledown/toolcall:free', name: 'ScaleDown: Toolcall', context: 1_000_000, images: false, added: '2026-12-01' },
        { id: 'nvidia/nemotron-3.5-super-vl:free', name: 'NVIDIA: Nemotron 3.5 Super VL', context: 1_000_000, images: true, added: '2026-10-15' },
        { id: 'nvidia/nemotron-3.5-lightning:free', name: 'NVIDIA: Nemotron 3.5 Lightning', context: 1_000_000, images: false, added: '2026-08-11' },
        { id: 'nvidia/nemotron-3-ultra-550b-a55b:free', name: 'NVIDIA: Nemotron 3 Ultra', context: 1_000_000, images: false, added: '2026-06-04' },
        { id: 'recursive/flint-v1.1:free', name: 'Recursive: Flint 1.1', context: 262_144, images: false, added: '2026-12-02' },
        { id: 'liquid/lfm-3-1.7b:free', name: 'LiquidAI: LFM3-1.7B', context: 262_144, images: false, added: '2026-11-06' },
        { id: 'google/gemma-4-26b-a4b-it:free', name: 'Google: Gemma 4 26B A4B', context: 262_144, images: true, added: '2026-04-03' },
        { id: 'google/gemma-4-31b-it:free', name: 'Google: Gemma 4 31B', context: 262_144, images: true, added: '2026-04-02' },
        { id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', name: 'NVIDIA: Nemotron 3 Nano Omni', context: 256_000, images: true, added: '2026-04-28' },
    ],
};

interface RawModel {
    id?: unknown;
    name?: unknown;
    context_length?: unknown;
    created?: unknown;
    supported_parameters?: unknown;
    architecture?: { input_modalities?: unknown };
}

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The free, tool-using models in OpenRouter's answer, most context first. Anything malformed is left out. */
export function freeCodingModels(body: unknown): FreeModel[] {
    const data = (body as { data?: unknown } | null)?.data;
    if (!Array.isArray(data)) return [];
    return (data as RawModel[])
        .flatMap((raw): FreeModel[] => {
            const { id, name, context_length: context, created } = raw ?? {};
            // "~maker/model-latest:free" is a second name for a model that is already in the list.
            if (typeof id !== 'string' || !id.endsWith(':free') || id.startsWith('~')) return [];
            if (typeof name !== 'string' || typeof context !== 'number' || typeof created !== 'number') return [];
            if (!Array.isArray(raw.supported_parameters) || !raw.supported_parameters.includes('tools')) return [];
            const inputs = raw.architecture?.input_modalities;
            return [
                {
                    id,
                    name: name.replace(/\s*\(free\)\s*$/i, ''),
                    context,
                    images: Array.isArray(inputs) && inputs.includes('image'),
                    added: day(created * 1000),
                },
            ];
        })
        .sort((a, b) => b.context - a.context || b.added.localeCompare(a.added));
}

export async function readFreeModels(): Promise<FreeModelList> {
    try {
        const response = await fetch(SOURCE, { next: { revalidate: ONE_DAY }, signal: AbortSignal.timeout(10_000) });
        if (!response.ok) return SAVED;
        const models = freeCodingModels(await response.json());
        return models.length > 0 ? { models, readOn: day(Date.now()) } : SAVED;
    } catch {
        return SAVED;
    }
}

/** 1,048,576 as "1M", 262,144 as "262K". */
export function contextWords(tokens: number): string {
    return tokens >= 1_000_000 ? `${Math.round(tokens / 100_000) / 10}M` : `${Math.round(tokens / 1000)}K`;
}
