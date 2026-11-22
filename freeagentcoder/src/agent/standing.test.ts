import { describe, expect, it } from 'vitest';
import { memoryNote, problemLine, standingOf } from './standing';

describe('where a task that did not finish stands (22 Nov: nine pauses with no word of what was done)', () => {
  it('says what is done, what it was on and what never started, from the plan', () => {
    const todos = [
      { content: 'Rebrand to Demo', status: 'completed' },
      { content: 'Build the billing desk', status: 'completed' },
      { content: 'Run build checks and verify all features', status: 'in_progress' },
      { content: 'Write the README', status: 'pending' },
    ];
    expect(standingOf(todos)).toEqual({ done: 2, total: 4, doing: 'Run build checks and verify all features', left: ['Write the README'] });
    expect(standingOf([])).toBeUndefined();
  });

  it('names the last failed check in one plain line: the reason the page check found, first', () => {
    const page = 'Loaded http://localhost:5173/ in a browser: 1 error.\n- Uncaught TypeError: onCompleteSale is not a function\nYour script threw: "2000" never appeared. The reason: Pressing "Complete Sale" made the app throw TypeError: onCompleteSale is not a function (BillingDesk.jsx near line 169). Fix that code (often…)';
    expect(problemLine(page)).toBe('Pressing "Complete Sale" made the app throw TypeError: onCompleteSale is not a function (BillingDesk.jsx near line 169)');
    expect(problemLine('$ npm run build\nExit code 1\nsrc/App.tsx(4,10): error TS2305: Module has no exported member.')).toBe('src/App.tsx(4,10): error TS2305: Module has no exported member.');
    expect(standingOf([], 'Build fails')).toEqual({ done: 0, total: 0, left: [], problem: 'Build fails' });
  });

  it('writes the note a new chat starts from, in the dot-agents memory folder', () => {
    const note = memoryNote({ done: 2, total: 3, doing: 'Wire the returns screen', left: [], problem: 'Build fails' }, 'Upgrade the shop app', 'budget', new Date(Date.UTC(2026, 10, 22, 12, 30)));
    expect(note).toContain('Task: Upgrade the shop app');
    expect(note).toContain('Stopped: 2026-11-22 12:30 UTC, paused at the token limit.');
    expect(note).toContain('- Done: 2 of 3 steps of the plan.\n- It was on: Wire the returns screen\n- Still not working: Build fails');
  });
});
