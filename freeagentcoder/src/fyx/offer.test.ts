import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({}));

const { AWAY_MS, OFFER_AFTER, offerText, shouldOffer } = await import('./offer');

describe('"Want me on your desktop?"', () => {
    const ready = { url: 'ms-windows-store://pdp/?ProductId=9NFYX', platform: 'win32', tasksDone: 1, offered: false, installed: false, awayMs: AWAY_MS };

    it('is offered once, when a task ran a minute or more while the person was in another app', () => {
        expect(shouldOffer(ready)).toBe(true);
        expect(shouldOffer({ ...ready, awayMs: AWAY_MS - 1 })).toBe(false);
        expect(shouldOffer({ ...ready, offered: true })).toBe(false);
        expect(shouldOffer({ ...ready, platform: 'darwin' })).toBe(false);
    });

    it('someone who never leaves VS Code is asked after a few tasks instead', () => {
        expect(shouldOffer({ ...ready, awayMs: 0, tasksDone: OFFER_AFTER })).toBe(true);
        expect(shouldOffer({ ...ready, awayMs: 0, tasksDone: OFFER_AFTER - 1 })).toBe(false);
    });

    it('speaks about the minutes just spent away', () => {
        expect(offerText(4 * 60_000)).toMatch(/that took 4 minutes\. Next time I can show you how it's going/);
        expect(offerText(0)).toMatch(/^Want me on your desktop\?/);
    });

    it('is never offered before Fyx has a store page, or where it already runs', () => {
        expect(shouldOffer({ ...ready, url: '' })).toBe(false);
        expect(shouldOffer({ ...ready, installed: true })).toBe(false);
    });
});
