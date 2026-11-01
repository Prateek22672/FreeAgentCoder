import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({}));

const { OFFER_AFTER, shouldOffer } = await import('./offer');

describe('"Want me on your desktop?"', () => {
    const ready = { url: 'ms-windows-store://pdp/?ProductId=9NFYX', platform: 'win32', tasksDone: OFFER_AFTER, offered: false, installed: false };

    it('is offered once, after a few finished tasks, on Windows', () => {
        expect(shouldOffer(ready)).toBe(true);
        expect(shouldOffer({ ...ready, tasksDone: OFFER_AFTER - 1 })).toBe(false);
        expect(shouldOffer({ ...ready, offered: true })).toBe(false);
        expect(shouldOffer({ ...ready, platform: 'darwin' })).toBe(false);
    });

    it('is never offered before Fyx has a store page, or where it already runs', () => {
        expect(shouldOffer({ ...ready, url: '' })).toBe(false);
        expect(shouldOffer({ ...ready, installed: true })).toBe(false);
    });
});
