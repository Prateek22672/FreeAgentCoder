import { describe, expect, it } from 'vitest';
import { firstQuestion, grillFor } from '../../agent/clarify';
import { SCENARIOS } from './scenarios';

/**
 * A release-check window has nobody to answer: a scenario whose prompt the panel asks about first would sit and wait
 * until it timed out. Every prompt must say enough to start (14 Nov: the "what should I build?" question), except a
 * scenario graded on asking.
 */
/** The scenario starts from a site of its own (seeded pages, or a person's own folder), so the look question could come. */
const siteIn = (s: (typeof SCENARIOS)[number]) => s.needs === 'FAC_RESTYLE_FROM' || Object.keys(s.seed ?? {}).some((file) => /(?:^|\/)index\.html$|\.(?:jsx|tsx|vue|svelte|astro)$/.test(file));

describe('the release check is never stopped by a question', () => {
    it('asks nothing about any scenario’s prompts, except where asking is what is graded', () => {
        const meantToAsk = new Set(SCENARIOS.filter((s) => s.graders.some((g) => g.type === 'asks')).map((s) => s.id));
        const asked = SCENARIOS.filter((s) => !meantToAsk.has(s.id)).flatMap((s) => s.prompts.filter((p) => grillFor(p) || firstQuestion(p, [], siteIn(s))).map((p) => `${s.id}: ${p.slice(0, 80)}`));
        expect(asked).toEqual([]);
        expect([...meantToAsk]).toEqual(['unclear']);
    });
});
