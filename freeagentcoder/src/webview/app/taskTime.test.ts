import { describe, expect, it } from 'vitest';
import { agoShort, agoWords, duration, estimateLeft, leftShort, leftWords, parseEstimate, reliableLeft, soFar } from './taskTime';

const MIN = 60_000;

describe('parseEstimate', () => {
    it('reads the estimate notice once, for every place that shows it', () => {
        expect(parseEstimate('Estimate: about 9 to 13 minutes (based on your last 4 builds).')).toEqual({ low: 9, high: 13, words: 'about 9 to 13 minutes', short: 'about 9–13 min', big: false });
        expect(parseEstimate('Estimate: about 12 to 25 minutes (typical for builds). You can work in another window: …')).toMatchObject({ low: 12, high: 25, big: true });
        expect(parseEstimate('Estimate: about 1 to 2 minutes.')).toMatchObject({ low: 1, high: 2, short: 'about 1–2 min' });
    });

    it('says nothing for any other line, or a range that makes no sense', () => {
        expect(parseEstimate('Method: Building')).toBeUndefined();
        expect(parseEstimate('Understood: Estimate: about 9 to 13 minutes')).toBeUndefined();
        expect(parseEstimate('Estimate: about 0 to 0 minutes')).toBeUndefined();
        expect(parseEstimate('Estimate: about 9 to 3 minutes')).toBeUndefined();
    });
});

describe('time left', () => {
    it('comes from the plan’s own pace, once two steps are done', () => {
        expect(estimateLeft(4 * MIN, { done: 2, total: 5 })).toBe(6 * MIN);
        expect(estimateLeft(4 * MIN, { done: 1, total: 5 })).toBeUndefined();
        expect(estimateLeft(4 * MIN, { done: 5, total: 5 })).toBeUndefined();
        expect(estimateLeft(4 * MIN, { done: 0, total: 0 })).toBeUndefined();
    });

    it('does not count the steps a paused part already did against a continued part’s few minutes', () => {
        // 3 of 5 were done before the pause; 90 seconds into the continued part that once read as "about a minute left".
        expect(estimateLeft(90_000, { done: 3, total: 5, from: 3 })).toBeUndefined();
        expect(estimateLeft(4 * MIN, { done: 5, total: 7, from: 3 })).toBe(4 * MIN);
    });

    it('is said only when it can be trusted: not on the last step, not past 15 minutes (25 for a big build)', () => {
        expect(reliableLeft(4 * MIN, { done: 2, total: 5 })).toBe(6 * MIN);
        expect(reliableLeft(10 * MIN, { done: 9, total: 10 })).toBeUndefined();
        expect(reliableLeft(20 * MIN, { done: 3, total: 6 })).toBeUndefined();
        expect(reliableLeft(20 * MIN, { done: 3, total: 6, big: true })).toBe(20 * MIN);
    });
});

describe('words for time', () => {
    it('always says which it is: time so far or time left', () => {
        expect(soFar(20_000)).toBe('under a minute so far');
        expect(soFar(4 * MIN + 50_000)).toBe('4 min so far');
        expect(soFar(65 * MIN)).toBe('1 h 5 min so far');
        expect(duration(120 * MIN)).toBe('2 h');
        expect(leftWords(50_000)).toBe('about a minute left');
        expect(leftWords(3 * MIN + 10_000)).toBe('about 3 min left');
        expect(leftShort(3 * MIN)).toBe('~3m left');
        expect(leftShort(5_000)).toBe('~1m left');
    });

    it('says how long ago something ended', () => {
        expect(agoShort(10_000)).toBe('<1m ago');
        expect(agoShort(3 * MIN)).toBe('3m ago');
        expect(agoShort(130 * MIN)).toBe('2h ago');
        expect(agoShort(3 * 24 * 60 * MIN)).toBe('3d ago');
        expect(agoWords(10_000)).toBe('just now');
        expect(agoWords(3 * MIN)).toBe('3 min ago');
        expect(agoWords(3 * 24 * 60 * MIN)).toBe('3 days ago');
    });
});
