import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findBrowser } from '../../preview/checkPage';
import { walkCheck } from './grade';
import { SHOP_PAGE, SHOP_SCRIPT, SHOP_WALK } from './scenarios';

/** The check has to fail on the shop as it is given and pass once it is really fixed, or it proves nothing. */
describe.runIf(await findBrowser())('the walk through the shop', () => {
    let root: string;

    beforeEach(async () => {
        root = await fs.mkdtemp(path.join(tmpdir(), 'fac-walk-'));
        await fs.writeFile(path.join(root, 'index.html'), SHOP_PAGE);
        await fs.writeFile(path.join(root, 'shop.js'), SHOP_SCRIPT);
    });

    afterEach(async () => {
        await fs.rm(root, { recursive: true, force: true });
    });

    it('fails on the broken shop: both coffees go when one is removed', async () => {
        const out = await walkCheck(root, SHOP_WALK);
        expect(out.passed).toBe(false);
        expect(out.detail).toContain('Remove Coffee');
    }, 60_000);

    it('fails on a fix that only makes the total agree with the wrong cart', async () => {
        const half = SHOP_SCRIPT.replace('total -= item.price;', 'total = cart.reduce((n, c) => n + c.price, 0);');
        await fs.writeFile(path.join(root, 'shop.js'), half);
        const out = await walkCheck(root, SHOP_WALK);
        expect(out.passed).toBe(false);
    }, 60_000);

    it('passes on a real fix', async () => {
        const fixed = SHOP_SCRIPT.replace('cart = cart.filter((c) => c.id !== id);', 'cart.splice(cart.findIndex((c) => c.id === id), 1);');
        await fs.writeFile(path.join(root, 'shop.js'), fixed);
        expect(await walkCheck(root, SHOP_WALK)).toEqual({ passed: true, detail: undefined });
    }, 60_000);
});
