import { describe, expect, it } from 'vitest';
import { filterCommands, SLASH_COMMANDS, slashAt } from './slashCommands';

describe('the / commands in the message box', () => {
    it('open only for a / at the very start of the message, on its first line', () => {
        expect(slashAt('/', 1)).toBe('');
        expect(slashAt('/mo', 3)).toBe('mo');
        expect(slashAt('/put on', 7)).toBe('put on');
        expect(slashAt('fix /src', 8)).toBeUndefined();
        expect(slashAt('/src/app.ts is broken', 21)).toBeUndefined();
        expect(slashAt('/new\nmore', 9)).toBeUndefined();
        // Only what is before the caret counts.
        expect(slashAt('/model and more', 6)).toBe('model');
    });

    it('list everything for / alone, and narrow to the best fits as you type', () => {
        expect(filterCommands('')).toHaveLength(SLASH_COMMANDS.length);
        expect(filterCommands('new')[0]!.id).toBe('new');
        expect(filterCommands('deploy')[0]!.id).toBe('online');
        expect(filterCommands('online')[0]!.id).toBe('online');
        expect(filterCommands('upload')[0]!.id).toBe('attach');
        expect(filterCommands('git')[0]!.id).toBe('mcp');
        expect(filterCommands('help')[0]!.id).toBe('tour');
        expect(filterCommands('tutorial')[0]!.id).toBe('tour');
        expect(filterCommands('zzz')).toEqual([]);
    });

    it('have one of each, every one with a description', () => {
        expect(new Set(SLASH_COMMANDS.map((c) => c.id)).size).toBe(SLASH_COMMANDS.length);
        for (const command of SLASH_COMMANDS) {expect(command.description.length, command.id).toBeGreaterThan(10);}
    });
});
