import { describe, expect, it } from 'vitest';
import { STUCK_MS, StuckWatch } from './stuck';

const minute = 60_000;

describe('a task that stopped moving (the owner, 30 Nov: glitches, loops and faults)', () => {
    it('is called stuck after eight minutes with no model reply and no tool call, and asked about once', () => {
        const watch = new StuckWatch();
        watch.saw({ type: 'turnStart' }, 0);
        watch.saw({ type: 'text' }, 1 * minute);
        expect(watch.stalled(true, 1 * minute + STUCK_MS - 1)).toBeUndefined();
        expect(watch.stalled(true, 1 * minute + STUCK_MS)).toBe('model');
        watch.markAsked();
        expect(watch.stalled(true, 20 * minute)).toBeUndefined();
    });

    it('says which tool it stopped in, and never names a tool that may be the person’s (an MCP server’s)', () => {
        const watch = new StuckWatch();
        watch.saw({ type: 'turnStart' }, 0);
        watch.saw({ type: 'toolStart', tool: 'run_command', callId: 'a' }, 0);
        expect(watch.stalled(true, STUCK_MS)).toBe('tool:run_command');
        watch.saw({ type: 'toolEnd', tool: 'run_command', callId: 'a' }, minute);
        watch.saw({ type: 'toolStart', tool: 'mcp__acme-crm__lookup', callId: 'b' }, minute);
        expect(watch.stalled(true, minute + STUCK_MS)).toBe('tool:other');
    });

    it('is never stuck while waiting for the person’s OK, nor when no task is working', () => {
        const watch = new StuckWatch();
        watch.saw({ type: 'turnStart' }, 0);
        watch.saw({ type: 'approval' }, minute);
        expect(watch.stalled(true, 30 * minute)).toBeUndefined();
        watch.saw({ type: 'approvalResolved' }, 30 * minute);
        expect(watch.stalled(true, 30 * minute + STUCK_MS)).toBe('model');
        expect(watch.stalled(false, 30 * minute + STUCK_MS)).toBeUndefined();
        watch.saw({ type: 'turnEnd' }, 40 * minute);
        expect(watch.stalled(true, 60 * minute)).toBeUndefined();
    });

    it('counts any sign of life as progress, but not a notice', () => {
        const watch = new StuckWatch();
        watch.saw({ type: 'turnStart' }, 0);
        watch.saw({ type: 'toolOutput', callId: 'a' }, 7 * minute);
        expect(watch.stalled(true, 9 * minute)).toBeUndefined();
        watch.saw({ type: 'notice' }, 14 * minute);
        expect(watch.stalled(true, 15 * minute)).toBe('model');
    });

    it('asks again after another eight minutes when the person keeps waiting, and logs each stall once', () => {
        const watch = new StuckWatch();
        watch.saw({ type: 'turnStart' }, 0);
        expect(watch.stalled(true, STUCK_MS)).toBe('model');
        expect(watch.firstSight()).toBe(true);
        watch.markAsked();
        watch.waitMore(STUCK_MS);
        expect(watch.stalled(true, STUCK_MS + 7 * minute)).toBeUndefined();
        expect(watch.stalled(true, 2 * STUCK_MS)).toBe('model');
        expect(watch.firstSight()).toBe(false);
        // Moving again, then still again: a new stall.
        watch.saw({ type: 'usage' }, 20 * minute);
        expect(watch.stalled(true, 20 * minute + STUCK_MS)).toBe('model');
        expect(watch.firstSight()).toBe(true);
    });
});
