import { landingKindsOf, REFERENCE_THEMES } from '@agentic/core';
import { store } from '@/lib/kv';

/**
 * The owner's reference designs, worn by the apps and business pages FreeAgentCoder builds (packages/core
 * referenceThemes.ts), can be turned off here one by one: the list goes to every extension with the daily config, and a theme that is off is never
 * worn by a new app. Kept like the reference library, in the settings store.
 */
const KEY = 'design-themes-off';
const TEN_YEARS = 10 * 365 * 24 * 60 * 60;

export const DESIGN_THEMES = REFERENCE_THEMES.filter((r) => r.kind === 'dashboard' || landingKindsOf(r.id).length > 0);

export async function themesOff(): Promise<string[]> {
    const [raw] = await store.getMany([KEY]);
    try {
        const list: unknown = JSON.parse(raw ?? '[]');
        return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string' && DESIGN_THEMES.some((r) => r.id === id)) : [];
    } catch {
        return [];
    }
}

export async function setThemeOff(id: string, off: boolean): Promise<void> {
    if (!DESIGN_THEMES.some((r) => r.id === id)) return;
    const now = new Set(await themesOff());
    if (off) now.add(id);
    else now.delete(id);
    await store.put(KEY, JSON.stringify([...now]), TEN_YEARS);
}
