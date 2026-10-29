import { describe, expect, it } from 'vitest';
import { DIRECTIONS } from '../src/design/directions';
import { directionFontAlternatives, FONT_LIBRARY, fontHas, fontHrefs, fontsFor, fontsLine } from '../src/design/fonts';

describe('the font library', () => {
  it('holds over a hundred families from the two free services, each named once with real weights', () => {
    expect(FONT_LIBRARY.length).toBeGreaterThanOrEqual(100);
    expect(new Set(FONT_LIBRARY.map((f) => f.name)).size).toBe(FONT_LIBRARY.length);
    for (const family of FONT_LIBRARY) {
      expect(['google', 'fontshare']).toContain(family.source);
      expect(family.weights.length, family.name).toBeGreaterThan(0);
      if (family.source === 'fontshare') expect(family.slug, family.name).toMatch(/^[a-z0-9-]+$/);
    }
  });

  it('asks Google and Fontshare only for what each family has, italics included', () => {
    const [google, fontshare] = fontHrefs([
      { name: 'Instrument Serif', weights: [400], italics: [400] },
      { name: 'DM Sans', weights: [300, 400, 500, 600] },
      { name: 'Zodiak', weights: [400], italics: [400] },
    ]);
    expect(google).toBe('https://fonts.googleapis.com/css2?family=Instrument+Serif:ital,wght@0,400;1,400&family=DM+Sans:wght@300;400;500;600&display=swap');
    // Fontshare's italic is its weight plus one.
    expect(fontshare).toBe('https://api.fontshare.com/v2/css?f[]=zodiak@400,401&display=swap');
  });
});

describe('fonts for each direction', () => {
  const all = directionFontAlternatives();

  it('names only directions that exist, and families that have every weight and italic their role uses', () => {
    const ids = new Set(DIRECTIONS.map((d) => d.id));
    for (const [id, { needs, alternatives }] of Object.entries(all)) {
      expect(ids.has(id), id).toBe(true);
      expect(alternatives.length, id).toBeGreaterThanOrEqual(4);
      for (const families of alternatives) {
        for (const [role, need] of Object.entries(needs)) {
          expect(fontHas(families[role]!, need), `${id}: ${families[role]} as ${role} needs ${JSON.stringify(need)}`).toBe(true);
        }
      }
    }
  });

  it('writes an alternative as a complete Fonts line with the tags that load it', () => {
    const line = fontsLine('quiet-luxury', { display: 'Zodiak', text: 'General Sans' })!;
    expect(line).toMatch(/^Fonts: Zodiak 400 roman and italic for headings.*General Sans 300\/400\/500\/600 for the rest/);
    expect(line).toContain('<link href="https://api.fontshare.com/v2/css?f[]=zodiak@400,401&f[]=general-sans@300,400,500,600&display=swap" rel="stylesheet">');
  });

  it("keeps a request's fonts the same, varies them across requests, and leaves the own fonts as one of the choices", () => {
    const requests = Array.from({ length: 40 }, (_, i) => `build a landing page for studio number ${i}`);
    const picks = requests.map((r) => fontsFor('quiet-luxury', r) ?? 'own');
    expect(fontsFor('quiet-luxury', requests[3]!)).toBe(fontsFor('quiet-luxury', requests[3]!));
    expect(new Set(picks).size).toBeGreaterThanOrEqual(4);
    expect(picks).toContain('own');
    expect(fontsFor('kinetic-poster', requests[0]!)).toBeUndefined();
  });

  it('draws the alternatives from over forty distinct families', () => {
    const used = new Set(Object.values(all).flatMap(({ alternatives }) => alternatives.flatMap((a) => Object.values(a))));
    expect(used.size).toBeGreaterThanOrEqual(40);
  });
});
