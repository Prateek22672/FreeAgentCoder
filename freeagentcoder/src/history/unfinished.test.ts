import { describe, expect, it } from 'vitest';
import type { Message } from '@agentic/core';
import { settledMessages } from '../agent/session';
import type { ToWebview } from '../shared/protocol';
import { CLOSED_MID_TASK, closeUnfinished } from './unfinished';

describe('a chat saved while its task ran (17 Dec: closing VS Code mid-build left nothing to continue)', () => {
    const call = (id: string) => ({ id, name: 'read_file', args: { path: 'a.ts' } });

    it('keeps only finished steps: a step whose tools have not answered is left out', () => {
        const done: Message[] = [
            { role: 'user', content: 'build a gym desk' },
            { role: 'assistant', content: '', toolCalls: [call('a1')] },
            { role: 'tool', toolCallId: 'a1', name: 'read_file', content: 'x' },
        ];
        expect(settledMessages(done)).toEqual(done);
        const halfway: Message[] = [...done, { role: 'assistant', content: '', toolCalls: [call('b1'), call('b2')] }, { role: 'tool', toolCallId: 'b1', name: 'read_file', content: 'y' }];
        expect(settledMessages(halfway)).toEqual(done);
        const talk: Message[] = [...done, { role: 'assistant', content: 'Done.' }];
        expect(settledMessages(talk)).toEqual(talk);
    });

    it('shows the unfinished task as stopped when the chat is opened again, with how to carry on', () => {
        const start = (turnId: string, quiet = false) => ({ type: 'turnStart', turnId, prompt: 'p', tier: 'deep', pinned: false, playbooks: [], at: 1, ...(quiet ? { quiet } : {}) }) as unknown as ToWebview;
        const end = (turnId: string) => ({ type: 'turnEnd', turnId, reason: 'completed', steps: 1, durationMs: 1, tokens: 1, files: [], canUndo: false }) as ToWebview;
        const finished = [start('t1'), end('t1')];
        expect(closeUnfinished(finished)).toEqual(finished);
        const closed = closeUnfinished([...finished, start('t2')]);
        expect(closed.slice(-2)).toEqual([
            { type: 'notice', turnId: 't2', message: CLOSED_MID_TASK, level: 'info' },
            { type: 'turnEnd', turnId: 't2', reason: 'aborted', steps: 0, durationMs: 0, tokens: 0, files: [], canUndo: false },
        ]);
        // A quiet reply after a finished task is not a task left running.
        expect(closeUnfinished([...finished, start('q', true)])).toHaveLength(3);
    });
});
