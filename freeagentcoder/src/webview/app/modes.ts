import type { PermissionMode } from '../../shared/protocol';
import type { IconName } from './icons';

/**
 * The three permission modes, each in one line, the same words wherever one is chosen: the menu under the chat box and
 * Settings > Permissions. What still asks in every mode is said once, under them (core agent/permissions.ts decides).
 */
export const MODES: Record<PermissionMode, { label: string; icon: IconName; description: string }> = {
    ask: { label: 'Manual', icon: 'shield', description: 'Reads freely; asks before every file change, command and web page' },
    'auto-edit': { label: 'Auto-edit', icon: 'pencil', description: 'Changes files by itself; asks before commands and web pages' },
    auto: { label: 'Full auto', icon: 'bolt', description: 'Changes files and runs commands by itself; asks only before risky ones' },
};

/** What asks, or is blocked, whatever the mode. */
export const ALWAYS_ASKS =
    'Every mode asks before risky commands, such as deleting files, deploys or installs for the whole computer, and before changing anything outside this folder. Commands that could wipe a disk are always blocked. Undo is there after each task that changes files.';
