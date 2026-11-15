import { describe, expect, it } from 'vitest';
import { composeScheme, pickAppFamily, schemeCss } from '../src/design/appFamilies';
import { backOffice, landingPlan } from '../src/node/scaffold';

const BRIEF = '1 Gram Jewelry Shop demo: inventory of seven items with stock you can add to, a search bar, billing with a cart, a PDF invoice with GST sent on WhatsApp, and pricing margins per category.';

describe("a shop's own back office is an app, in the desk family (15 Nov: the jewellery brief started as a marketing page)", () => {
  it('starts the jewellery desk as an app, and a software company or a shop page as a site', () => {
    expect(backOffice(BRIEF)).toBe(true);
    expect(landingPlan('1-dash-gram', BRIEF)).toBeUndefined();
    expect(landingPlan('Ledgerly', 'invoices for small teams, a SaaS platform')?.kind).toBe('saas');
    expect(landingPlan('Fernway Goods', 'handmade ceramics shop')?.kind).toBe('shop');
    // One sign alone is not a back office.
    expect(backOffice('a bakery with an online order form')).toBe(false);
  });

  it('dresses it as the desk: a deep primary, a gold detail, a serif title over a quiet sans, no gradients', () => {
    const family = pickAppFamily(BRIEF);
    expect(family.id).toBe('desk');
    const scheme = composeScheme(family, BRIEF);
    expect(['Playfair Display', 'Fraunces']).toContain(scheme.fonts.display);
    expect(scheme.look).toBe('canvas');
    expect(scheme.colors.detail).not.toBe(scheme.colors.accentText);
    const css = schemeCss(scheme, family);
    expect(css).toContain('--color-detail:');
    expect(family.avoid).toContain('gradients on cards or tiles');
  });
});
