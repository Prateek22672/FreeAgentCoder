import { afterEach, describe, expect, it } from 'vitest';
import { DESIGN_LABELS, DOMAINS, MOODS, coverage, designMemory, hueFamily, readBrief, rememberDesign, setDesignMemory } from '../src/design/director';
import { REFERENCE_THEMES } from '../src/design/referenceThemes';
import { dashboardThemeFor, landingThemeFor, themeFor } from '../src/design/referenceScheme';
import { pickAppFamily } from '../src/design/appFamilies';
import { landingKind } from '../src/design/sections';

const NAMES = ['Paws', 'Woof', 'Groomly', 'Fluff', 'Bark', 'Whisker', 'Snip', 'Tail', 'Zoom', 'Nook', 'Amber', 'Basil', 'Cedar', 'Dune', 'Ember', 'Fable', 'Gale', 'Hazel', 'Iris', 'Juno'];

const app = (description: string, name: string): string | undefined => {
  const words = `${name}. ${description}`;
  return themeFor(pickAppFamily(words, `${name}|${description}`).id, words, `${name}|${description}`)?.id;
};
const page = (description: string, name: string): string | undefined => {
  const text = `${name}. ${description}`;
  const kind = landingKind(text);
  return kind ? landingThemeFor(kind, text, `${name}|${description}`)?.id : undefined;
};
const picks = (pick: (name: string) => string | undefined) => NAMES.map(pick);
const labelled = (id: string | undefined, domain: string): boolean => !!id && (DESIGN_LABELS[id]?.domains as string[] | undefined)?.includes(domain) === true;
const modeOf = (id: string | undefined) => REFERENCE_THEMES.find((r) => r.id === id)?.mode;

afterEach(() => setDesignMemory(undefined));

describe('every reference design is labelled (15 Dec: the picker reads labels, not prose)', () => {
  it('labels each design with domains and moods from the shared vocabulary, and no label is left over', () => {
    for (const ref of REFERENCE_THEMES) {
      const label = DESIGN_LABELS[ref.id];
      expect(label, `${ref.id} has no label: add it to DESIGN_LABELS in director.ts`).toBeDefined();
      expect(label!.domains.length, ref.id).toBeGreaterThan(0);
      expect(label!.moods.length, ref.id).toBeGreaterThan(0);
      for (const domain of label!.domains) expect(DOMAINS as readonly string[], `${ref.id} domain ${domain}`).toContain(domain);
      for (const mood of label!.moods) expect(MOODS as readonly string[], `${ref.id} mood ${mood}`).toContain(mood);
    }
    for (const id of Object.keys(DESIGN_LABELS)) expect(REFERENCE_THEMES.some((r) => r.id === id), `label for a design that is gone: ${id}`).toBe(true);
  });

  it('has a landing design and a dashboard for the kinds of product people ask for most', () => {
    // 15 Dec: 44 designs were collected for the kinds that had one or none (a dental, gym or vet page always wore the same
    // design; HR, telecom and project tools had no page, restaurants and hotels no dashboard). Two each, so a pick can vary.
    const landings = coverage(REFERENCE_THEMES, 'landing');
    for (const domain of DOMAINS.filter((d) => d !== 'general')) {
      expect(landings[domain].length, `fewer than two landing designs for ${domain}`).toBeGreaterThanOrEqual(2);
    }
    const boards = coverage(REFERENCE_THEMES, 'dashboard');
    for (const domain of DOMAINS.filter((d) => d !== 'general')) {
      expect(boards[domain].length, `no dashboard for ${domain}`).toBeGreaterThan(0);
    }
    for (const domain of ['food', 'logistics', 'property', 'hospitality', 'health', 'finance', 'commerce', 'sales', 'education', 'projects', 'events'] as const) {
      expect(boards[domain].length, `fewer than two dashboards for ${domain}`).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('reading a brief', () => {
  it('finds what it is about and how it should feel', () => {
    const pet = readBrief('Paws. A pet grooming salon booking app: services, groomers, appointments, customers');
    expect(Object.keys(pet.domains)).toEqual(expect.arrayContaining(['pet', 'beauty']));
    expect(pet.moods.playful).toBeGreaterThan(0);
    expect(readBrief('A crypto portfolio tracker with prices').domains.crypto).toBeGreaterThan(0);
    expect(readBrief('Dental clinic').domains.health).toBeGreaterThan(0);
  });

  it('takes light or dark only when it is said: "dark chocolate" and "green and black" are not a dark design', () => {
    expect(readBrief('A website for a dark chocolate bakery').mode).toBeUndefined();
    expect(readBrief('A cafe in green and black').mode).toBeUndefined();
    expect(readBrief('Make it dark mode please').mode).toBe('dark');
    expect(readBrief('a light theme dashboard').mode).toBe('light');
    expect(readBrief('A crypto wallet').lean).toBe('dark');
    expect(readBrief('A tattoo studio').lean).toBe('dark');
    expect(readBrief('A bakery').lean).toBe('light');
  });
});

describe('the pick fits what the brief is about (a gold set)', () => {
  it('gives each kind of business a design made for it, never one made for something else', () => {
    // Paired with what the old picker did: a dental page and a gym page both came out as the cyan payments design. The
    // library grows (15 Dec: designs collected for clinics, gyms, vets...), so the checks read the labels, not names.
    const dental = picks((n) => page('A website for a family dental clinic', n));
    for (const id of dental) expect(labelled(id, 'health'), `dental page wore ${id}`).toBe(true);
    expect(new Set(dental).size, 'a dental page has more than one design to wear').toBeGreaterThan(1);
    for (const id of picks((n) => page('A website for a gym and fitness training', n))) expect(labelled(id, 'fitness'), `gym page wore ${id}`).toBe(true);
    for (const id of picks((n) => page('A website for a tattoo studio', n))) expect(modeOf(id), `tattoo page wore ${id}`).toBe('dark');
    // 15 Dec: the tattoo page wore the right look but an agency's words ("Brands people remember"), because "studio" read
    // as an agency. A tattoo, dance or pilates studio is a local business; a design studio is still an agency.
    expect(landingKind('A website for a tattoo studio')).toBe('local');
    expect(landingKind('A website for a dance studio')).toBe('local');
    expect(landingKind('A website for a dog grooming salon')).toBe('local');
    expect(landingKind('A website for our design studio')).toBe('agency');
    for (const id of picks((n) => page('A website for a law firm', n))) expect(labelled(id, 'legal'), `law page wore ${id}`).toBe(true);
    for (const id of picks((n) => page('A website for an artisan bakery', n))) expect(labelled(id, 'food'), `bakery page wore ${id}`).toBe(true);
    for (const id of picks((n) => page('A website for a hair and beauty salon', n))) expect(labelled(id, 'beauty'), `salon page wore ${id}`).toBe(true);
  });

  it('does not dress a trade in the dark designs or a business in a design for another kind of business', () => {
    const plumber = new Set(picks((n) => page('A website for a plumbing company', n)));
    for (const id of plumber) expect(REFERENCE_THEMES.find((r) => r.id === id)!.mode, id).toBe('light');
    for (const id of plumber) expect(id).not.toMatch(/crumb|wine|fashion|moss/);
    for (const description of ['A pet grooming salon booking app', 'A tutor tracks students and fees', 'A recipe keeper']) {
      for (const id of picks((n) => app(description, n))) expect(id, description).not.toMatch(/crypto|zenwallet|zetcrypto|alexatel|exon|icarepro|intelly/);
    }
    for (const id of picks((n) => app('Clinic appointments, doctors and patients', n))) expect(labelled(id, 'health'), `clinic app wore ${id}`).toBe(true);
  });

  it('gives every business a design: no kind of site is left without one', () => {
    for (const description of ['a grocery delivery service', 'a payments app for small business', 'smart home devices', 'a preschool', 'an architecture firm', 'a travel agency']) {
      const text = `A website for ${description}`;
      const kind = landingKind(text);
      expect(kind, text).toBeDefined();
      expect(landingThemeFor(kind!, text, `Name|${text}`), text).toBeDefined();
    }
  });
});

describe('the pick varies, among designs that fit', () => {
  it('gives different projects of one kind different designs, and never a poor fit to do it', () => {
    expect(new Set(picks((n) => page('A website for a restaurant and cafe', n))).size).toBeGreaterThanOrEqual(3);
    expect(new Set(picks((n) => page('A website for a SaaS analytics platform', n))).size).toBeGreaterThanOrEqual(2);
    expect(new Set(picks((n) => page('A website for a law firm', n))).size).toBeGreaterThanOrEqual(2);
    expect(new Set(picks((n) => app('A pet grooming salon booking app', n))).size).toBeGreaterThanOrEqual(2);
    expect(new Set(picks((n) => app('Expense tracker with budgets', n))).size).toBeGreaterThanOrEqual(3);
    expect(new Set(picks((n) => app('A shop billing and inventory desk', n))).size).toBeGreaterThanOrEqual(4);
  });

  it('keeps the same design for the same project every time it is asked, with no memory', () => {
    for (const name of NAMES) {
      expect(app('A pet grooming salon booking app', name)).toBe(app('A pet grooming salon booking app', name));
      expect(page('A website for a restaurant and cafe', name)).toBe(page('A website for a restaurant and cafe', name));
    }
  });
});

describe('what a person was just given is held back', () => {
  const build = (name: string): string => {
    const description = 'A pet grooming salon booking app';
    const id = app(description, name)!;
    rememberDesign('dash', `${name}|${description}`, id);
    return id;
  };

  it('rotates a person building the same kind of app again and again, and keeps each project in its own design', () => {
    setDesignMemory({ recent: [], picks: {} });
    const built = NAMES.slice(0, 8).map(build);
    expect(new Set(built).size).toBeGreaterThanOrEqual(2);
    // The same pick twice in a row only when the library holds one real fit; here it holds two, so it alternates.
    for (let i = 1; i < built.length; i++) expect(built[i], `build ${i + 1}`).not.toBe(built[i - 1]);
    // Asked again for a project already built, whatever was built since: the same design.
    NAMES.slice(0, 8).forEach((name, i) => expect(app('A pet grooming salon booking app', name)).toBe(built[i]));
  });

  it('is kept by the editor between sessions, and costs nothing when there is no memory', () => {
    const saved: string[][] = [];
    setDesignMemory({ recent: [], picks: {} }, (m) => saved.push(m.recent));
    const id = build('Amber');
    expect(saved.at(-1)).toEqual([id]);
    expect(designMemory()?.picks['dash:Amber|A pet grooming salon booking app']).toBe(id);
    setDesignMemory(undefined);
    expect(designMemory()).toBeUndefined();
    rememberDesign('dash', 'x|y', 'profile-mint-pastel');
    expect(designMemory()).toBeUndefined();
  });
});

describe('colours rotate too, not only designs (16 Dec: three shops in three designs, all blue)', () => {
  it('names colour families as a person would', () => {
    expect(['#067ff5', '#1f76f9', '#2578ff'].map(hueFamily)).toEqual(['blue', 'blue', 'blue']);
    expect(hueFamily('#d4ff3a')).toBe('yellow');
    expect(hueFamily('#7c3aed')).toBe('purple');
    expect(hueFamily('#111111')).toBe('neutral');
  });

  it('gives the next build another colour than the last two when a good fit in one exists', () => {
    setDesignMemory({ recent: [], picks: {} });
    const brief = 'A jewellery shop desk: inventory, billing with GST, a dashboard of sales and stock';
    const colours = NAMES.slice(0, 6).map((name) => {
      const ref = dashboardThemeFor(`${name}. ${brief}`, `${name}|${brief}`);
      rememberDesign('upgrade', `${name}|${brief}`, ref.id);
      return hueFamily(ref.palette.accent);
    });
    for (let i = 1; i < colours.length; i++) expect(colours[i], `build ${i + 1}: ${colours.join(', ')}`).not.toBe(colours[i - 1]);
    expect(new Set(colours).size).toBeGreaterThanOrEqual(3);
  });
});
