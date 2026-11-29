import { describe, expect, it } from 'vitest';
import { afterTask, firstRunView, isNewHere, NOT_NEW_AFTER } from './firstRun';

describe('the first-run checklist', () => {
    const here = { emptyFolder: false, canTest: true };

    it('offers three things to try, fitted to the folder', () => {
        expect(firstRunView(undefined, here)?.map((s) => s.title)).toEqual(['Ask about this project', 'Change something, with proof', 'Test your project']);
        const empty = firstRunView(undefined, { emptyFolder: true, canTest: false });
        expect(empty?.map((s) => s.id)).toEqual(['ask', 'build', 'test']);
        expect(empty?.[1]?.prompt).toMatch(/^Build a one-page to-do app/);
        // With nothing to run, the test step asks for the agentic test instead of a command.
        expect(empty?.[2]?.prompt).toMatch(/agentic test/);
        expect(firstRunView(undefined, here)?.[2]?.prompt).toBeUndefined();
    });

    it('ticks off what each finished task did, and goes once all three are done', () => {
        let state = afterTask(undefined, { completed: true, changedCode: false, tested: false });
        expect(firstRunView(state, here)?.filter((s) => s.done).map((s) => s.id)).toEqual(['ask']);
        state = afterTask(state, { completed: false, changedCode: true, tested: false });
        expect(state.done).toEqual(['ask']);
        state = afterTask(state, { completed: true, changedCode: true, tested: false });
        state = afterTask(state, { completed: true, changedCode: false, tested: true });
        expect(firstRunView(state, here)).toBeUndefined();
    });

    it('stays hidden once hidden, and never shows to someone who is not new', () => {
        expect(firstRunView({ done: [], hidden: true, tasks: 0 }, here)).toBeUndefined();
        expect(firstRunView({ done: [], hidden: false, tasks: NOT_NEW_AFTER }, here)).toBeUndefined();
    });

    it("says who is still new, for the home screen's line to the tour", () => {
        expect(isNewHere(undefined)).toBe(true);
        expect(isNewHere({ done: ['ask', 'build', 'test'], hidden: false, tasks: NOT_NEW_AFTER - 1 })).toBe(true);
        expect(isNewHere({ done: [], hidden: true, tasks: 0 })).toBe(false);
        expect(isNewHere({ done: [], hidden: false, tasks: NOT_NEW_AFTER })).toBe(false);
    });
});
