import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({}));

const { mayOffer, offerText } = await import('./offer');

const DAY = 24 * 60 * 60 * 1000;
const ready = { url: 'ms-windows-store://pdp/?ProductId=9NFYX', platform: 'win32', installed: false, clicked: false, offers: {}, notNow: 0, now: 100 * DAY };

describe('"Add Fyx to your desktop", offered at a moment it would have helped', () => {
    it('each moment brings it once', () => {
        expect(mayOffer('browser', ready)).toBe(true);
        expect(mayOffer('browser', { ...ready, offers: { browser: 10 * DAY } })).toBe(false);
    });

    it('never twice within three days, whatever the moment', () => {
        expect(mayOffer('away', { ...ready, offers: { browser: ready.now - DAY } })).toBe(false);
        expect(mayOffer('away', { ...ready, offers: { browser: ready.now - 3 * DAY } })).toBe(true);
    });

    it('two "Not now"s, or one click, and it is never offered again', () => {
        expect(mayOffer('away', { ...ready, notNow: 2 })).toBe(false);
        expect(mayOffer('away', { ...ready, clicked: true })).toBe(false);
    });

    it('not before Fyx has a store page, not where it runs, not off Windows', () => {
        expect(mayOffer('away', { ...ready, url: '' })).toBe(false);
        expect(mayOffer('away', { ...ready, installed: true })).toBe(false);
        expect(mayOffer('away', { ...ready, platform: 'darwin' })).toBe(false);
    });

    it('says what Fyx would have done just then', () => {
        expect(offerText('away', 4 * 60_000)).toMatch(/that took 4 minutes\. Next time I can show you how it's going/);
        expect(offerText('browser')).toMatch(/^Checking it in the browser\? If something looks wrong there, press Ctrl\+Alt\+S/);
        expect(offerText('screenshot')).toMatch(/skip the screenshot/);
        expect(offerText('tasks')).toMatch(/^Want me on your desktop too\?/);
    });
});
