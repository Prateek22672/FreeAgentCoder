import { describe, expect, it } from 'vitest';
import { requestView } from '../src/agent/view';
import type { Message } from '../src/types';

const brief = ['## How to work', '1. Preflight: check node.', '2. Plan with todo_write.', '3. Work in few replies.', '- Next.js when asked.', '- A portfolio: fill site.ts.', '## Request', 'Build a pet salon app'].join('\n');
const setupLines = {
    react: ['1. Preflight: check node.', '2. Plan with todo_write.', '- Next.js when asked.', '- A portfolio: fill site.ts.'],
    'react:portfolio': ['1. Preflight: check node.', '2. Plan with todo_write.', '- Next.js when asked.'],
};

function setUp(kind: string, starter?: string, isError = false): Message[] {
    return [
        { role: 'user', content: brief, setupLines },
        { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'create_project', args: { kind, folder: 'app', ...(starter ? { starter } : {}) } }] },
        { role: 'tool', toolCallId: 'c1', name: 'create_project', content: isError ? 'Failed' : 'Set up', ...(isError ? { isError: true } : {}) },
    ];
}

describe('a request without its setup lines once the project is set up', () => {
    it('sends the whole request, without the field, until create_project has succeeded', () => {
        const before = requestView([{ role: 'user', content: brief, setupLines }]);
        expect(before[0]!.content).toBe(brief);
        expect(before[0]).not.toHaveProperty('setupLines');
        expect(requestView(setUp('react', undefined, true))[0]!.content).toBe(brief);
    });

    it('leaves out the lines for the kind it was set up as, keeping the rest in order', () => {
        const view = requestView(setUp('react'));
        expect(view[0]!.content).toBe(['## How to work', '3. Work in few replies.', '## Request', 'Build a pet salon app'].join('\n'));
        expect(view[0]).not.toHaveProperty('setupLines');
    });

    it('takes the most specific kind first, and leaves a kind it has no lines for whole', () => {
        expect(requestView(setUp('react', 'portfolio'))[0]!.content).toContain('- A portfolio: fill site.ts.');
        expect(requestView(setUp('react', 'portfolio'))[0]!.content).not.toContain('Next.js');
        expect(requestView(setUp('static'))[0]!.content).toBe(brief);
    });
});
