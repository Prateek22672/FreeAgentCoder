import { describe, expect, it } from 'vitest';
import type { SettingsSection } from '../../shared/protocol';
import { groupOf, NAV_GROUPS, TABS, tabOf } from './settingsNav';

/** Every page id the protocol knows; the Record makes this fail to compile when one is added and not listed here. */
const ALL: Record<SettingsSection, true> = {
    overview: true,
    keys: true,
    mcp: true,
    plans: true,
    usage: true,
    health: true,
    learning: true,
    history: true,
    model: true,
    permissions: true,
    logs: true,
    agent: true,
    quality: true,
    desktop: true,
};

describe('the Settings pages, in named groups', () => {
    it('has a name and icon for every page, and every page in exactly one group', () => {
        const ids = Object.keys(ALL) as SettingsSection[];
        expect(TABS.map(([id]) => id).sort()).toEqual([...ids].sort());
        for (const id of ids) {
            expect(NAV_GROUPS.filter((group) => group.sections.includes(id)), id).toHaveLength(1);
        }
    });

    it('keeps the essentials first and the old page ids working', () => {
        expect(NAV_GROUPS.map((g) => g.label)).toEqual(['Essentials', 'Behaviour', 'More']);
        expect(NAV_GROUPS[0]!.sections).toEqual(['overview', 'keys', 'model', 'permissions']);
        expect(NAV_GROUPS[1]!.sections).toEqual(['agent', 'quality', 'desktop']);
        // Opened by commands (extension.ts) and the slash list (main.ts).
        for (const id of ['keys', 'usage', 'plans', 'permissions', 'mcp', 'health', 'history', 'logs', 'model', 'overview'] as SettingsSection[]) {
            expect(tabOf(id)[0]).toBe(id);
        }
        expect(groupOf('logs').id).toBe('more');
        expect(groupOf('desktop').id).toBe('behaviour');
    });
});
