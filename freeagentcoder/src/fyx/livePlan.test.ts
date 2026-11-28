import { describe, expect, it } from 'vitest';
import type { ToWebview } from '../shared/protocol';
import { idleStatus, nextStatus } from './live';

describe("the plan's progress for Fyx's island (the owner, 28 Nov: show the task live)", () => {
  it('says which step of how many, and what that step is, while the task works', () => {
    let s = nextStatus(idleStatus('w', true, 0), { type: 'turnStart', turnId: 't', prompt: 'Make a tuition app', at: 1 } as unknown as ToWebview, 1, 'tuition');
    s = nextStatus(s, { type: 'todos', turnId: 't', todos: [{ content: 'Set up', status: 'completed' }, { content: 'Build the pages', status: 'in_progress' }, { content: 'Check it', status: 'pending' }] } as unknown as ToWebview, 2);
    expect(s.plan).toEqual({ done: 1, total: 3, now: 'Build the pages' });
    // A new task starts with no plan.
    s = nextStatus(s, { type: 'turnStart', turnId: 't2', prompt: 'Another', at: 3 } as unknown as ToWebview, 3, 'tuition');
    expect(s.plan).toBeUndefined();
  });

  it('is left alone when no task is running', () => {
    const idle = idleStatus('w', true, 0);
    expect(nextStatus(idle, { type: 'todos', turnId: 't', todos: [{ content: 'x', status: 'pending' }] } as unknown as ToWebview, 1)).toBe(idle);
  });
});
