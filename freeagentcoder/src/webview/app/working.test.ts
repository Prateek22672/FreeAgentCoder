import { describe, expect, it } from 'vitest';
import { nextWord, WORKING_WORDS } from './working';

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
