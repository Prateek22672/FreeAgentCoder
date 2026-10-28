import { describe, expect, it } from 'vitest';
import { MOTIONS, nextMotion, nextWord, WORKING_WORDS } from './working';

describe('how the mark moves while it works', () => {
    it('has six movements and never repeats the one just shown', () => {
        expect(MOTIONS).toHaveLength(6);
        let motion: string | undefined = 'fit';
        for (let i = 0; i < 100; i++) {
            const next = nextMotion(motion);
            expect(next).not.toBe(motion);
            motion = next;
        }
    });
});

describe('the word while it works', () => {
    it('is ours: none of the words Claude Code shows', () => {
        const theirs = /cogitat|manifest|deliberat|ponder|ruminat|mull|noodl|percolat|marinat|simmer|brew|cook|forg|craft|hatch|conjur|vib|clauding|schlepp|reticulat/i;
        expect(WORKING_WORDS.filter((word) => theirs.test(word))).toEqual([]);
    });

    it('never shows the same word twice in a row', () => {
        let word: string | undefined;
        for (let i = 0; i < 200; i++) {
            const next = nextWord(word);
            expect(next).not.toBe(word);
            expect(WORKING_WORDS).toContain(next);
            word = next;
        }
        // Even at the very ends of the range.
        expect(nextWord(WORKING_WORDS[0], () => 0)).toBe(WORKING_WORDS[1]);
        expect(WORKING_WORDS).toContain(nextWord(undefined, () => 0.999999));
    });
});
