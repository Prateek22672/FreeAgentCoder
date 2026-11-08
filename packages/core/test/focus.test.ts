import { describe, expect, it } from 'vitest';
import { focusOn } from '../src/node/fetch-url';

const PAGE = ['# Stamp duty in Vizag', 'Buying a home is a big step.', 'Our team can help you.', 'Stamp duty in Andhra Pradesh is 5% of the market value.', 'The registration fee is 1%.', 'Transfer duty of 1.5% is charged by the local body.', 'Contact us today.', ...Array.from({ length: 200 }, (_, i) => `Unrelated line ${i} about interiors and loans.`)].join('\n');

describe('reading only what a task needs from a page', () => {
    it('keeps the passages about it, with a line around each, and says when there are none', () => {
        const out = focusOn(PAGE, 'stamp duty registration transfer duty %');
        expect(out).toContain('Stamp duty in Andhra Pradesh is 5%');
        expect(out).toContain('Transfer duty of 1.5%');
        expect(out).not.toContain('Unrelated line 150');
        expect(out.length).toBeLessThan(PAGE.length / 5);
        expect(focusOn(PAGE, 'capital gains indexation')).toMatch(/^Nothing on this page mentions capital gains indexation/);
    });
});
