import { describe, expect, it } from 'vitest';
import { APP_FAMILIES, briefColour, composeScheme, pickAppFamily, schemeCss, schemeNotes } from '../src/design/appFamilies';
import { contrast, hexOklch, oklchHex } from '../src/design/color';
import { fontHas } from '../src/design/fonts';
import { themeColours } from '../src/node/tailwindCheck';

const NAMES = Array.from({ length: 300 }, (_, i) => `App ${i} | ${['habits', 'trips', 'notes', 'invoices', 'orders', 'songs'][i % 6]}`);

describe('colour in OKLCH', () => {
  it('goes to hex and back, and keeps a colour a screen cannot show to its most colourful version', () => {
    const teal = hexOklch('#1F7A6B');
    expect(oklchHex(teal)).toBe('#1F7A6B');
    expect(oklchHex({ l: 0.7, c: 0.4, h: 150 })).toMatch(/^#[0-9A-F]{6}$/);
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
  });
});

describe('app families: a look of its own for each project, that always reads', () => {
  for (const family of APP_FAMILIES) {
    it(`${family.name}: every text colour reads on every surface, for 300 projects`, () => {
      for (const name of NAMES) {
        const s = composeScheme(family, name);
        const c = s.colors;
        for (const ground of [c.paper, c.surface, c.surface2]) {
          expect(contrast(c.ink, ground), `${name} ink`).toBeGreaterThanOrEqual(7);
          expect(contrast(c.muted, ground), `${name} muted`).toBeGreaterThanOrEqual(4.5);
          expect(contrast(c.accentText, ground), `${name} accent text`).toBeGreaterThanOrEqual(4.5);
          for (const status of [c.success, c.warning, c.danger]) expect(contrast(status, ground), `${name} status`).toBeGreaterThanOrEqual(4.5);
          for (const series of c.chart) expect(contrast(series, ground), `${name} chart`).toBeGreaterThanOrEqual(3);
          expect(contrast(c.lineStrong, ground), `${name} field outline`).toBeGreaterThanOrEqual(3);
        }
        expect(contrast(c.accentText, c.accentSoft), `${name} chip`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(c.onAccent, c.accent), `${name} button`).toBeGreaterThanOrEqual(4.5);
        // Light pages stay light and dark ones dark: the family's character survives the fixes.
        expect(hexOklch(c.paper).l > 0.5).toBe(family.theme === 'light');
      }
    });

    it(`${family.name}: its fonts exist in the library at the weights it uses`, () => {
      for (const [display, body] of family.fonts) {
        expect(fontHas(display, { weights: [family.displayWeight] }), display).toBe(true);
        expect(fontHas(body, { weights: [400, 500, 600] }), body).toBe(true);
      }
    });
  }

  it('varies by project inside the family, and gives a project the same scheme every time', () => {
    const family = APP_FAMILIES.find((f) => f.id === 'soft-saas')!;
    const accents = new Set(NAMES.slice(0, 40).map((n) => composeScheme(family, n).colors.accent));
    const fonts = new Set(NAMES.slice(0, 40).map((n) => composeScheme(family, n).fonts.display));
    expect(accents.size).toBeGreaterThan(25);
    expect(fonts.size).toBeGreaterThan(3);
    expect(composeScheme(family, 'Ledger')).toEqual(composeScheme(family, 'Ledger'));
  });

  it("starts from the brand's own colour when the brief names one", () => {
    expect(briefColour('A booking app for Glow salon, brand colour #E4405F')).toBe('#E4405F');
    const s = composeScheme(APP_FAMILIES.find((f) => f.id === 'corporate')!, 'Glow', '#E4405F');
    expect(Math.abs(hexOklch(s.colors.accent).h - hexOklch('#E4405F').h)).toBeLessThan(4);
  });

  it('picks the family a brief points to', () => {
    expect(pickAppFamily('An analytics dashboard for our marketing campaigns').id).toBe('soft-saas');
    expect(pickAppFamily('A booking app for flights and holidays').id).toBe('airy');
    expect(pickAppFamily('A fashion boutique shop with a collection page').id).toBe('editorial-luxe');
    expect(pickAppFamily('An expense tracker with invoices and a budget').id).toBe('corporate');
    expect(pickAppFamily('A habit tracker for students').id).toBe('warm-playful');
    expect(pickAppFamily('A music streaming app').id).toBe('night');
    expect(['soft-saas', 'corporate', 'warm-playful', 'airy']).toContain(pickAppFamily('A notes app').id);
  });

  it('writes a stylesheet whose theme defines every colour its notes tell the model to use', () => {
    for (const family of APP_FAMILIES) {
      const s = composeScheme(family, 'Ledger');
      const css = schemeCss(s, family);
      const { colours } = themeColours(css);
      const notes = schemeNotes(s, family);
      const used = [...notes.matchAll(/\b(?:bg|text|border)-([a-z][\w-]*)/g)].map((m) => m[1]!);
      for (const name of used) expect(colours.has(name), `${family.id}: ${name}`).toBe(true);
      // And the names the starter's own pages use.
      for (const name of ['ink', 'paper', 'accent', 'accent-text']) expect(colours.has(name)).toBe(true);
    }
  });
});

describe('what the business is decides its look, not what the app does (the owner, 28 Nov)', () => {
  it('gives a pet salon’s booking app and a home tutor’s fee tracker the warm family, not corporate or analytics', () => {
    const pet = "Make a booking app for a small pet grooming salon: today's appointments, add, edit or cancel a booking (ask before cancelling), a services list with prices in rupees, and a simple landing page. Front end only, save in the browser.";
    const tuition = 'Make a small app for a home tuition teacher: a list of students with their class and phone, monthly fees marked paid or due in rupees, a reminder list of who still owes this month, and a simple dashboard of the month’s collection. Front end only, save in the browser.';
    expect(pickAppFamily(pet).id).toBe('warm-playful');
    expect(pickAppFamily(tuition).id).toBe('warm-playful');
  });

  it('still gives a clinic’s appointments and a shop’s billing desk their own families', () => {
    expect(pickAppFamily('Appointments and patient records for a dental clinic').id).toBe('corporate');
    expect(pickAppFamily('A billing desk for my jewellery shop with GST invoices and stock').id).toBe('desk');
  });
});
