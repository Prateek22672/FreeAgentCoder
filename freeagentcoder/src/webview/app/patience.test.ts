import { describe, expect, it } from 'vitest';
import { estimateLeft, patienceNote } from './patience';

describe('patienceNote', () => {
    it('stays quiet for the first 90 seconds', () => {
        expect(patienceNote(60_000, { done: 1, total: 4 })).toBeUndefined();
    });

    it('estimates the time left from the plan once a step is done', () => {
        expect(estimateLeft(120_000, { done: 2, total: 4 })).toBe(120_000);
        expect(estimateLeft(120_000, { done: 0, total: 4 })).toBeUndefined();
        expect(patienceNote(120_000, { done: 2, total: 4 })).toMatch(/2 of 4 steps done.*about 2 minutes/);
    });

    it('never says a number that scares: no guess from the first step, none over 15 minutes (25 for a big build)', () => {
        // The user's recipe box: "1 of 8 steps done. Hang tight, around 41 minutes to go." It took 19.
        const first = patienceNote(351_000, { done: 1, total: 8 });
        expect(first).not.toMatch(/minute/);
        expect(estimateLeft(351_000, { done: 1, total: 8 })).toBeUndefined();
        // 2 of 8 in 12 minutes would be 36 more: said without a number.
        expect(patienceNote(12 * 60_000, { done: 2, total: 8 })).toMatch(/^2 of 8 steps done|Making progress: 2 of 8 steps done/);
        expect(patienceNote(12 * 60_000, { done: 2, total: 8 })).not.toMatch(/\d+ minutes/);
        // 4 of 6 in 20 minutes is 10 more: said.
        expect(patienceNote(20 * 60_000, { done: 4, total: 6 })).toMatch(/around 10 minutes/);
        // 3 of 6 in 20 minutes is 20 more: too many for a task, fine for a big build.
        expect(patienceNote(20 * 60_000, { done: 3, total: 6 })).not.toMatch(/\d+ minutes/);
        expect(patienceNote(20 * 60_000, { done: 3, total: 6, big: true })).toMatch(/around 20 minutes/);
    });

    it('gives no number while only the last step, the checking, is left', () => {
        // 9 of 10 in 10.7 minutes averaged to "Give me about a minute more"; it took over four.
        const note = patienceNote(642_000, { done: 9, total: 10 });
        expect(note).toMatch(/^9 of 10 steps done\. (The last one is checking|Now testing)/);
        expect(note).not.toMatch(/minute more|minutes? left|to go/);
    });

    it('apologises warmly on a very long task without a plan', () => {
        expect(patienceNote(13 * 60_000, { done: 0, total: 0 })).toMatch(/Sorry|Thanks for hanging in/);
    });

    it('changes once a minute, not every second', () => {
        const a = patienceNote(150_000, { done: 0, total: 0 });
        expect(patienceNote(155_000, { done: 0, total: 0 })).toBe(a);
        expect(patienceNote(185_000, { done: 0, total: 0 })).not.toBe(a);
    });
});
