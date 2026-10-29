import { describe, expect, it } from 'vitest';
import { currentPrompt, promptLabel } from './promptMarks';

describe('the rail of your messages', () => {
    it('shows the first line of each, short', () => {
        expect(promptLabel('Build a landing page\nfor a bakery called Crumb & Co')).toBe('Build a landing page for a bakery called Crumb & Co');
        expect(promptLabel('x'.repeat(120), 20)).toBe(`${'x'.repeat(19)}…`);
    });

    it('marks the message being read: the last one whose top has passed the upper third of the view', () => {
        const tops = [0, 900, 2000, 3400];
        expect(currentPrompt(tops, 0, 800)).toBe(0);
        expect(currentPrompt(tops, 700, 800)).toBe(1);
        expect(currentPrompt(tops, 1800, 800)).toBe(2);
        expect(currentPrompt(tops, 5000, 800)).toBe(3);
    });
});
