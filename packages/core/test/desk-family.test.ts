import { describe, expect, it } from 'vitest';
import { composeScheme, pickAppFamily, schemeCss } from '../src/design/appFamilies';
import { backOffice, deskFor, landingPlan } from '../src/node/scaffold';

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
    // Material 3 in the desk's own colours (the owner, 22 Nov), solid surfaces only.
    expect(scheme.look).toBe('material');
    expect(scheme.colors.detail).not.toBe(scheme.colors.accentText);
    const css = schemeCss(scheme, family);
    expect(css).toContain('--color-detail:');
    expect(family.avoid).toContain('gradients on cards or tiles');
  });

  it("opens a tool for the business's own work on that work, in the brief's own words (22 Nov brief shots)", () => {
    const tuition = deskFor('FeeBook', 'Students and monthly fees for a home tuition teacher', 'airy', 'Make a small app for a home tuition teacher: students, monthly fees paid or due in rupees, who still owes, a dashboard of the month. Front end only.');
    expect(tuition?.map((s) => s.label)).toEqual(['Dashboard', 'Students', 'Fees']);
    // The file, the address and the name in the menu are one word, so a run fills these pages instead of adding its own.
    expect(tuition?.map((s) => [s.page, s.to])).toEqual([['Dashboard', '/'], ['Students', '/students'], ['Fees', '/fees']]);
    const clinic = deskFor('SmileCare', 'Appointments for a small dental clinic', 'airy', 'A dental clinic appointments app. Front end only.');
    expect(clinic?.map((s) => s.label)).toEqual(['Dashboard', 'Bookings']);
    // A business that asked for a page its customers see keeps the app with its landing page.
    expect(deskFor('Paws & Glow', 'A booking app for a small pet grooming salon', 'warm-playful', "Make a booking app for a small pet grooming salon: today's appointments, add, edit or cancel a booking, and a simple landing page. Front end only.")).toBeUndefined();
  });
});
