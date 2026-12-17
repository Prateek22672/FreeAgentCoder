import { describe, expect, it } from 'vitest';
import { contrast } from '../src/design/color';
import { appFamily, composeScheme, schemeNotes } from '../src/design/appFamilies';
import { REFERENCE_THEMES } from '../src/design/referenceThemes';
import { DESIGN_LABELS } from '../src/design/director';
import { landingKindsOf, landingThemeFor, referenceScheme, setThemesOff, themeFor, themeLook, themeNotes } from '../src/design/referenceScheme';
import { lookFor } from '../src/design/starters';
import { appDesign } from '../src/node/scaffold';

const dashboards = REFERENCE_THEMES.filter((r) => r.kind === 'dashboard');

describe('the owner’s reference designs as themes (30 Nov)', () => {
  it('has the extracted designs, each with a measured palette and free fonts', () => {
    expect(dashboards.length).toBeGreaterThanOrEqual(24);
    for (const r of REFERENCE_THEMES) {
      for (const hex of [r.palette.page, r.palette.surface, r.palette.ink, r.palette.accent]) expect(hex).toMatch(/^#[0-9a-f]{6}$/i);
      expect(r.fonts.heading.length).toBeGreaterThan(2);
    }
  });

  it('gives a hospital app a hospital reference and a crypto app a crypto one, whatever their family', () => {
    const clinic = themeFor('corporate', 'Hospital dashboard: appointments, doctors, patients and billing', 'Care|hospital');
    expect(clinic?.fits).toMatch(/hospital|clinic|patient/i);
    // Most of a person's crypto apps wear a crypto design; a money one that suits a wallet is the rest.
    const crypto = Array.from({ length: 20 }, (_, i) => themeFor('night', 'A crypto wallet with my coins, prices and portfolio', `Coins ${i}|wallet`));
    expect(crypto.filter((t) => /crypto/i.test(t?.fits ?? '')).length).toBeGreaterThanOrEqual(15);
  });

  it('never wears a theme the owner turned off in the admin, and wears it again once turned back on', () => {
    const brief = 'Hospital dashboard: appointments, doctors, patients and billing';
    const first = themeFor('corporate', brief, 'Care|hospital')!;
    setThemesOff([first.id]);
    try {
      expect(themeFor('corporate', brief, 'Care|hospital')?.id).not.toBe(first.id);
      // Every dashboard turned off: no theme, and the app keeps its family's own look.
      setThemesOff(dashboards.map((r) => r.id));
      expect(themeFor('corporate', brief, 'Care|hospital')).toBeUndefined();
    } finally {
      setThemesOff([]);
    }
    expect(themeFor('corporate', brief, 'Care|hospital')?.id).toBe(first.id);
  });

  it('dresses every app in one of the designs, a shop desk too, and not every desk in the same one', () => {
    const desks = new Set(Array.from({ length: 30 }, (_, i) => themeFor('desk', 'jewellery billing and inventory desk', `Gold ${i}|desk`)!.id));
    expect(desks.size).toBeGreaterThan(3);
    // The pet salon whose "services and prices" made it a crypto market (14 Dec).
    for (const seed of ['Paws|salon', 'Fluff|salon', 'Wag|salon']) {
      const salon = themeFor('warm-playful', 'a pet grooming salon where customers book a groom; services and prices', seed);
      expect(salon?.fits).toMatch(/salon|grooming|pet/);
      expect(salon?.name).not.toMatch(/crypto/i);
    }
    // Nothing fits: a design that suits any product, never one drawn for a particular kind.
    for (let i = 0; i < 40; i++) {
      const plain = themeFor('airy', 'a place to keep my recipes', `Recipes ${i}|x`);
      expect(plain).toBeDefined();
      expect(plain!.name).not.toMatch(/crypto|hospital|clinic|telecom|security/i);
    }
    // Words that only look like a subject: a shop's stock is not a stock market.
    expect(themeFor('corporate', 'keep the stock levels of my parts in order to reorder', 'Parts|x')?.name).not.toMatch(/crypto/i);
  });

  it('dresses a business page in a landing design that suits it', () => {
    const landing = (kind: string, brief: string) => Array.from({ length: 20 }, (_, i) => landingThemeFor(kind, brief, `${brief}|${i}`)!);
    expect(landing('food', 'a neighbourhood bakery').every((t) => /bakery|sourdough|wine/i.test(t.fits))).toBe(true);
    // A salon wears one of the designs labelled for beauty (director.ts), a clinic one labelled for health; before 15 Dec
    // every salon wore the same one and every clinic the cyan payments design.
    expect(landing('local', 'a friendly hair salon').every((t) => DESIGN_LABELS[t.id]!.domains.includes('beauty'))).toBe(true);
    expect(landing('local', 'a family dental clinic').every((t) => DESIGN_LABELS[t.id]!.domains.includes('health'))).toBe(true);
    // "SaaS" says only what the kind already did: several designs, not one.
    expect(new Set(landing('saas', 'a SaaS platform for small teams').map((t) => t.id)).size).toBeGreaterThan(2);
    // The dark ones for a named few never dress a plumber.
    expect(landing('local', 'a plumbing company').some((t) => /moss|charcoal/i.test(t.name))).toBe(false);
  });

  it('keeps every landing design readable and in free fonts when it becomes a page', () => {
    const landings = REFERENCE_THEMES.filter((r) => r.kind === 'landing' && landingKindsOf(r.id).length);
    expect(landings.length).toBeGreaterThanOrEqual(15);
    for (const ref of landings) {
      const look = themeLook(ref, lookFor());
      expect(look.bg, ref.id).toBe(ref.palette.page);
      expect(look.fonts, ref.id).toMatch(/^https:\/\/(fonts\.googleapis\.com\/css2\?family=|api\.fontshare\.com\/v2\/css\?f\[\]=)/);
      // Every family the page names is loaded: a Fontshare heading over a Google body needs both stylesheets (15 Dec).
      const loaded = `${look.fonts} ${look.fontsMore ?? ''}`.toLowerCase().replace(/[^a-z]/g, '');
      for (const family of [ref.fonts.heading, ref.fonts.body]) expect(loaded, `${ref.id} loads ${family}`).toContain(family.toLowerCase().replace(/[^a-z]/g, ''));
      expect(look.display, ref.id).toBe(`"${ref.fonts.heading}"`);
      for (const ground of [look.bg, look.surface!, look.surface2!]) {
        expect(contrast(look.ink, ground), `${ref.id} ink`).toBeGreaterThanOrEqual(6.9);
        expect(contrast(look.muted!, ground), `${ref.id} muted`).toBeGreaterThanOrEqual(4.4);
        expect(contrast(look.accentText, ground), `${ref.id} accent text`).toBeGreaterThanOrEqual(4.4);
      }
      expect(contrast(look.accent, look.onAccent), `${ref.id} on-accent`).toBeGreaterThanOrEqual(4.4);
    }
  });

  it('keeps every reference readable: ink 7:1, quieter text and links 4.5:1, text on the accent 4.5:1, series 3:1', () => {
    for (const ref of dashboards) {
      const family = appFamily(ref.family)!;
      const s = referenceScheme(ref, composeScheme(family, ref.id));
      const c = s.colors;
      const grounds = [c.paper, c.surface, c.surface2];
      for (const g of grounds) {
        expect(contrast(c.ink, g), `${ref.id} ink on ${g}`).toBeGreaterThanOrEqual(6.9);
        expect(contrast(c.muted, g), `${ref.id} muted on ${g}`).toBeGreaterThanOrEqual(4.4);
        for (const series of c.chart) expect(contrast(series, g), `${ref.id} chart ${series} on ${g}`).toBeGreaterThanOrEqual(2.9);
      }
      expect(contrast(c.accent, c.onAccent), `${ref.id} on-accent`).toBeGreaterThanOrEqual(4.4);
      expect(s.reference).toBe(ref.id);
      expect(s.theme).toBe(ref.mode);
    }
  });

  it('keeps the reference’s own colours where they read: its page, cards and accent are as measured', () => {
    const ref = dashboards.find((r) => r.mode === 'light')!;
    const s = referenceScheme(ref, composeScheme(appFamily(ref.family)!, ref.id));
    expect([s.colors.paper, s.colors.surface]).toEqual([ref.palette.page, ref.palette.surface]);
  });

  it('writes short notes with the frame, the parts and the type, sizes held to what reads', () => {
    for (const ref of dashboards) {
      const notes = themeNotes(ref);
      expect(notes).toContain('- Frame:');
      expect(notes.length).toBeLessThan(2400);
      for (const px of notes.match(/figures (\d+)px/g) ?? []) expect(Number(/\d+/.exec(px)![0])).toBeLessThanOrEqual(44);
    }
  });

  it('builds a hospital dashboard project in its reference theme, with the reference in its notes', () => {
    const design = appDesign('CarePoint', 'Hospital admin panel to manage appointments, doctors, patients and billing', 'react');
    expect(design?.scheme.reference).toBeTruthy();
    const ref = REFERENCE_THEMES.find((r) => r.id === design!.scheme.reference)!;
    expect(design!.scheme.colors.paper).toBe(ref.palette.page);
    expect(schemeNotes(design!.scheme, design!.family, '', 'Hospital admin panel')).toContain(ref.name);
    // A colour the brief names is the person's own: no reference theme then.
    expect(appDesign('CarePoint', 'Hospital admin panel to manage appointments in #0f766e', 'react')?.scheme.reference).toBeUndefined();
  });
});
