import type { SettingsSection } from '../../shared/protocol';
import type { IconName } from './icons';

/** Every Settings page: its id (kept as it was: commands and the slash list open pages by it), its name and its icon. */
export const TABS: [SettingsSection, string, IconName][] = [
    ['overview', 'Overview', 'grid'],
    ['keys', 'API Keys', 'key'],
    ['model', 'Model', 'spark'],
    ['permissions', 'Permissions', 'shield'],
    ['agent', 'Agent', 'play'],
    ['quality', 'Quality', 'check'],
    ['desktop', 'Desktop', 'desktop'],
    ['history', 'History', 'history'],
    ['mcp', 'MCP servers', 'target'],
    ['plans', 'Plans', 'layers'],
    ['usage', 'Usage', 'gauge'],
    ['health', 'Health', 'health'],
    ['learning', 'Learning', 'brain'],
    ['logs', 'Logs', 'pulse'],
];

export type NavGroupId = 'essentials' | 'behaviour' | 'more';

/**
 * The pages in three named groups (UX phase 6: a row of icons said nothing until hovered): what a newcomer needs, how
 * the agent behaves, and the rest under More, which stays folded until opened (0.6.9: eleven pages were heavy for
 * someone new).
 */
export const NAV_GROUPS: { id: NavGroupId; label: string; sections: SettingsSection[] }[] = [
    { id: 'essentials', label: 'Essentials', sections: ['overview', 'keys', 'model', 'permissions'] },
    { id: 'behaviour', label: 'Behaviour', sections: ['agent', 'quality', 'desktop'] },
    { id: 'more', label: 'More', sections: ['history', 'mcp', 'plans', 'usage', 'health', 'learning', 'logs'] },
];

export function tabOf(id: SettingsSection): (typeof TABS)[number] {
    return TABS.find(([tab]) => tab === id) ?? TABS[0]!;
}

export function groupOf(id: SettingsSection): (typeof NAV_GROUPS)[number] {
    return NAV_GROUPS.find((group) => group.sections.includes(id)) ?? NAV_GROUPS[0]!;
}
