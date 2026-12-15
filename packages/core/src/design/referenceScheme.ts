import type { Composition } from './siteWords';
import { contrast, hexOklch, oklchHex, readable } from './color';
import { fontHas, fontHrefs } from './fonts';
import type { Look } from './starters';
import type { Signature } from './sections';
import type { AppFamilyId, AppScheme } from './appFamilies';
import { REFERENCE_THEMES, type ThemeReference } from './referenceThemes';
import { chooseDesign, fitOf, readBrief, themeScore, type Choice, type Domain, type Fit } from './director';

/**
 * A project wears one of the owner's reference designs as its theme (30 Nov 2026, the owner: "extract the designs as
 * they are and build the whole product in the same theme, fonts and sizes"): the reference's measured colours, its fonts,
 * corners, spacing and shadow become the project's scheme, and its layout, parts and charts its design notes. Text is
 * only moved where it would not read (ink 7:1, quieter text and links 4.5:1, chart series and field borders 3:1), so the
 * look stays the reference's.
 */

/**
 * Themes the owner turned off in the admin (Reference library, Design themes), as the extension last downloaded them:
 * never worn by a new app.
 */
let themesOff = new Set<string>();
export function setThemesOff(ids: readonly string[]): void {
  themesOff = new Set(ids.filter((id) => typeof id === 'string'));
}

// How a brief is read and a design chosen lives in director.ts; the words-in-"fits" score it still uses is exported from here as before.
export { themeScore };

const MONEY = /\b(?:financ|money|expense|budget|wallet|bank|spend|invoic|payment|cash|accounting|bookkeep|saving|ledger|fintech)/i;
const SELLING = /\b(?:store|shop|sales|sell|orders?\b(?!\s+to\b)|products?\b|revenue|commerce|inventory|marketplace|retail|crm\b|deals?\b|pipeline|leads?\b)/i;
const HEALTH = /\b(?:clinic|hospital|patient|doctor|medical|dental|dentist|health|therap|physio|pharma|vet\b)/i;
// Not "stock" alone: that is a shop's inventory.
const CRYPTO = /\b(?:crypto|coins?\b|bitcoin|wallet|trading|invest|stock (?:market|portfolio|prices)|shares\b|exchange rate)/i;

/**
 * Designs drawn for one kind of product are worn only by a brief about it. Matched by words alone, a pet salon whose
 * services had "prices" came out as a crypto market (14 Dec).
 */
const ONLY_FOR: Record<string, RegExp> = {
  'zenwallet-black-lime': CRYPTO,
  'cryptech-cream-lime-tiles': CRYPTO,
  'zetcrypto-light-tricolour': CRYPTO,
  'intelly-clinic-pastel-tiles': HEALTH,
  'icarepro-hospital-chips': HEALTH,
  'orbix-health-lime-orange': /\b(?:health|fitness|workout|vitals?\b|patient|clinic|wellness|calorie|gym\b|diet)/i,
  'alexatel-telecom-dark-lavender': /\b(?:telecom|isp\b|broadband|mobile operator|tariff|network|call cent)/i,
  'exon-security-black-green': /\b(?:security|cyber|threat|firewall|server|network|devops|incident)/i,
  'emaily-lavender-navy-pills': /\b(?:e-?mail|newsletter|campaign|marketing)/i,
  'opspulse-frosted-yellow': /\b(?:ai\b|agents\b|llm|tokens?\b|api usage|automation|uptime|observab|latency|workflow)/i,
  'lumos-cream-orange': /\b(?:solar|energy|electric|power|battery|smart home|iot\b|utilit)/i,
  'learning-lavender-rail': /\b(?:course|learn|lesson|student|school|class|coach|tuition|train|academy|educat)/i,
  'rinesk-sage-lime': /\b(?:call cent|calls\b|support|helpdesk|help desk|customer service|telephon|contact cent)/i,
  'loud-black-violet-lime': MONEY,
  'noble-olive-lime': MONEY,
  'financia-black-neon-yellow': MONEY,
  'finexy-green-lime': MONEY,
  'orbix-white-ledger': MONEY,
  'store-overview-dark-rings': SELLING,
  'salezy-blue-hatched': SELLING,
  'rexora-sales-mint-orange': SELLING,
  'quartrevenue-dark-teal': SELLING,
  'sales-cream-black-yellow': SELLING,
  'trackify-crm-purple-orange': SELLING,
};

/**
 * Scored designs, kept to those made for this kind of product when there are any: a design labelled for something
 * else (a freight page for a design agency) is out however well its mood fits, and one that suits any product stays.
 */
function forThisProduct<T extends { id: string }>(fits: { ref: T; fit: { score: number; domain: number }; extra: number }[]): { ref: T; score: number }[] {
  const named = fits.some((f) => f.fit.domain >= 0.5);
  return fits.filter((f) => !named || f.fit.domain >= 0.2).map((f) => ({ ref: f.ref, score: f.fit.score + f.extra }));
}

/**
 * The dashboard an app wears: the one whose "fits" the brief names best (a hospital app gets a hospital reference
 * whatever its family), a design made for one kind of product only when the brief is about it; when nothing fits, one
 * of the designs that suit any product, of the app's own family where it has one. Every app wears one (14 Dec, the
 * owner: "use the dashboards of the many designs we extracted, not the routine ones"), a shop's desk too (14 Dec,
 * "it still gives a similar UI every time": desks were left out, and every one looked the same). The caller gives none to
 * a brief that names its own colour.
 */
export function themeFor(family: AppFamilyId, brief: string, seed: string): ThemeReference | undefined {
  return themeChoice(family, brief, seed)?.ref;
}

/**
 * The same pick with the other designs that fit nearly as well (director.ts): the brief is read for what it is about and
 * how it should feel, every design is scored on its labels, and the project's name chooses among the good fits.
 */
export function themeChoice(family: AppFamilyId, brief: string, seed: string): Choice<ThemeReference> | undefined {
  const profile = readBrief(brief);
  const allowed = REFERENCE_THEMES.filter((r) => r.kind === 'dashboard' && !themesOff.has(r.id) && (ONLY_FOR[r.id]?.test(brief) ?? true));
  // The family the app's words point to is a small lean, not a gate: a hospital app gets a hospital design in any family.
  return chooseDesign('dash', seed, forThisProduct(allowed.map((ref) => ({ ref, fit: fitOf(ref, profile, brief), extra: ref.family === family ? 0.3 : 0 }))));
}

/**
 * The dashboard an app that already exists is dressed in (upgradeStyles.ts): it has no family, so the design whose
 * "fits" the brief names best, else one that suits any product. Light, unless the brief asks for dark.
 */
export function dashboardThemeFor(brief: string, seed: string): ThemeReference {
  const profile = readBrief(brief);
  const mode = profile.mode === 'dark' || /\bdark\b(?!\s+(?:chocolate|roast|green|blue|red|wood|horse))/i.test(brief) ? 'dark' : 'light';
  const boards = REFERENCE_THEMES.filter((r) => r.kind === 'dashboard' && r.mode === mode && !themesOff.has(r.id));
  const all = boards.length ? boards : REFERENCE_THEMES.filter((r) => r.kind === 'dashboard');
  const fits = all.filter((r) => ONLY_FOR[r.id]?.test(brief) ?? true).map((ref) => ({ ref, fit: fitOf(ref, { ...profile, mode: undefined }, brief), extra: 0 }));
  return (chooseDesign('upgrade', seed, forThisProduct(fits)) ?? { ref: all[0]! }).ref;
}

/**
 * How each landing design is used: the kinds of business it suits (sections.ts), those it suits only when the brief
 * names it (a yoga studio for the moss one, a tattoo studio for the charcoal one), the openings that are built like its
 * picture, the small touches that go with it, and the pieces a page in it is built from (navigation, opening, offers,
 * points, photos, closing, footer), read off the same picture.
 */
const LANDING_USE: Record<string, { kinds: string[]; named?: string[]; heroes: string[]; touches: Partial<Signature>; build?: Composition }> = {
  'asha-portfolio-mono': { kinds: [], heroes: [], touches: {} },
  'crumb-bakery-oat-olive-italic': { kinds: ['food'], heroes: ['hero-editorial', 'hero-split'], touches: { words: 'italic', frame: 'soft' }, build: { nav: 'nav-bar', hero: 'hero-editorial', offers: 'offer-track', points: 'features-index', gallery: 'gallery-masonry', cta: 'cta-big', footer: 'footer-wordmark' } },
  'crumb-bakery-split-yellow-cta': { kinds: ['food'], heroes: ['hero-split', 'hero-card'], touches: { words: 'mark', button: 'circle' }, build: { nav: 'nav-strip', hero: 'hero-split', offers: 'offer-cards', points: 'features-checklist', gallery: 'gallery-grid', cta: 'cta-band', footer: 'footer-simple' } },
  'crumb-bakery-italic-photo': { kinds: ['food'], heroes: ['hero-bleed', 'hero-editorial'], touches: { words: 'italic' }, build: { nav: 'nav-bar', hero: 'hero-editorial', offers: 'offer-featured', points: 'features-grid', gallery: 'gallery-band', cta: 'cta-photo', footer: 'footer-minimal' } },
  'software-white-black-pill': { kinds: ['saas', 'agency', 'local', 'app'], heroes: ['hero-split', 'hero-center'], touches: { words: 'underline', label: 'dot', texture: 'none', frame: 'soft' }, build: { nav: 'nav-bar', hero: 'hero-split', offers: 'services-cards', points: 'features-checklist', gallery: 'gallery-grid', cta: 'cta-band', footer: 'footer-columns' } },
  'finance-mono-electric-blue': { kinds: ['saas', 'agency', 'app', 'property'], heroes: ['hero-center', 'hero-mock', 'hero-split'], touches: { opening: 'panel', words: 'mark', button: 'circle', texture: 'none' }, build: { nav: 'nav-pill', hero: 'hero-split', offers: 'services-cards', points: 'features-highlight', gallery: 'gallery-grid', cta: 'cta-band', footer: 'footer-simple' } },
  'logistics-teal-cream': { kinds: ['local', 'property', 'nonprofit', 'agency'], heroes: ['hero-center', 'hero-bleed', 'hero-split'], touches: { opening: 'accent', words: 'italic', label: 'mono', frame: 'inset', texture: 'lines' }, build: { nav: 'nav-bar', hero: 'hero-center', offers: 'services-cards', points: 'features-index', gallery: 'gallery-grid', cta: 'cta-card', footer: 'footer-columns' } },
  'home-white-violet': { kinds: ['saas', 'app', 'shop'], heroes: ['hero-mock', 'hero-collage', 'hero-split'], touches: { label: 'pill', frame: 'soft' }, build: { nav: 'nav-bar', hero: 'hero-collage', offers: 'offer-cards', points: 'features-grid', gallery: 'gallery-grid', cta: 'cta-card', footer: 'footer-columns' } },
  'saas-black-orange': { kinds: ['saas', 'app', 'event'], heroes: ['hero-mock', 'hero-center'], touches: { label: 'pill', texture: 'none', words: 'mark' }, build: { nav: 'nav-pill', hero: 'hero-center', offers: 'services-cards', points: 'features-grid', gallery: 'gallery-grid', cta: 'cta-card', footer: 'footer-simple' } },
  'bi-black-neon-green': { kinds: ['saas', 'app', 'event'], heroes: ['hero-mock', 'hero-center'], touches: { opening: 'accent', label: 'pill', words: 'mark' }, build: { nav: 'nav-pill', hero: 'hero-center', offers: 'offer-cards', points: 'features-highlight', gallery: 'gallery-grid', cta: 'cta-band', footer: 'footer-wordmark' } },
  'wine-oat-olive-serif': { kinds: ['food', 'shop', 'property'], heroes: ['hero-bleed', 'hero-editorial'], touches: { words: 'italic', frame: 'inset', label: 'rule', texture: 'grain' }, build: { nav: 'nav-bar', hero: 'hero-bleed', offers: 'services-list', points: 'features-index', gallery: 'gallery-band', cta: 'cta-card', footer: 'footer-minimal' } },
  'payments-white-cyan': { kinds: ['local', 'app', 'saas', 'course'], heroes: ['hero-center', 'hero-mock', 'hero-card'], touches: { label: 'pill', texture: 'none', frame: 'soft' }, build: { nav: 'nav-pill', hero: 'hero-center', offers: 'services-list', points: 'features-grid', gallery: 'gallery-grid', cta: 'cta-card', footer: 'footer-minimal' } },
  'fintech-grey-black-lime': { kinds: ['saas', 'app', 'course', 'event'], heroes: ['hero-mock', 'hero-center'], touches: { button: 'circle', texture: 'none', frame: 'soft' }, build: { nav: 'nav-pill', hero: 'hero-center', offers: 'services-cards', points: 'features-checklist', gallery: 'gallery-grid', cta: 'cta-big', footer: 'footer-simple' } },
  'learning-moss-serif': { kinds: ['course', 'nonprofit', 'event'], named: ['local'], heroes: ['hero-bleed', 'hero-center', 'hero-editorial'], touches: { opening: 'centred', words: 'italic', label: 'pill' }, build: { nav: 'nav-pill', hero: 'hero-bleed', offers: 'offer-cards', points: 'features-index', gallery: 'gallery-masonry', cta: 'cta-big', footer: 'footer-columns' } },
  'home-warm-beige': { kinds: ['local', 'property', 'shop'], heroes: ['hero-split', 'hero-card', 'hero-booking'], touches: { words: 'italic', frame: 'soft', label: 'dot', texture: 'none' }, build: { nav: 'nav-bar', hero: 'hero-split', offers: 'offer-featured', points: 'features-checklist', gallery: 'gallery-masonry', cta: 'cta-card', footer: 'footer-minimal' } },
  'fashion-charcoal-arches': { kinds: ['shop', 'event', 'agency'], named: ['local'], heroes: ['hero-center', 'hero-stack', 'hero-collage', 'hero-bleed'], touches: { opening: 'centred', words: 'underline', frame: 'arch', button: 'circle' }, build: { nav: 'nav-pill', hero: 'hero-stack', offers: 'offer-track', points: 'features-index', gallery: 'gallery-band', cta: 'cta-big', footer: 'footer-wordmark' } },
};

/** The kinds a landing design is used for; none for one nobody wears (the portfolio starter keeps its own looks). */
export const landingKindsOf = (id: string): string[] => LANDING_USE[id]?.kinds ?? [];

/**
 * What a kind of page is about when its words do not say: a bakery's page is about food, a course page about
 * learning. Weaker than a domain the words name.
 */
const KIND_DOMAINS: Record<string, Domain[]> = {
  food: ['food'],
  saas: ['software'],
  app: ['software'],
  agency: ['creative', 'marketing'],
  property: ['property'],
  shop: ['commerce'],
  event: ['events'],
  course: ['education'],
  nonprofit: ['nonprofit'],
};

/**
 * The landing design a business's page wears: every design is scored on how well it suits what the brief is about and
 * how it should feel (director.ts), and among those that fit nearly as well as the best the name chooses, without the
 * ones this person was just given. The kind of page only leans (a design built for it counts a little more), so a gym
 * is no longer limited to the four designs once drawn for "local".
 */
export function landingThemeFor(kind: string, brief: string, seed: string): ThemeReference | undefined {
  return landingChoice(kind, brief, seed)?.ref;
}

export function landingChoice(kind: string, brief: string, seed: string): Choice<ThemeReference> | undefined {
  const profile = readBrief(brief);
  for (const domain of KIND_DOMAINS[kind] ?? []) if (!profile.domains[domain]) profile.domains[domain] = 0.5;
  // The portfolio design belongs to the portfolio starter: it is in no kind's list.
  // With nothing in the words to say what it is, the kind of page decides which designs were made for it (a plumber's page
  // is not a bakery's); with a named kind of product, it only leans.
  const bonus = Object.keys(profile.domains).length ? 0.6 : 2.5;
  // A design drawn for a kind counts for it; one drawn for something narrower counts for it only when the words name that
  // thing (the charcoal one is a local page for a tattoo studio, not for a plumber).
  const madeFor = (id: string, fit: Fit): boolean => landingKindsOf(id).includes(kind) || (!!LANDING_USE[id]?.named?.includes(kind) && fit.domain >= 0.5);
  const fits = REFERENCE_THEMES.filter((r) => r.kind === 'landing' && !themesOff.has(r.id) && landingKindsOf(r.id).length).map((ref) => {
    const fit = fitOf(ref, profile, brief);
    return { ref, fit, extra: madeFor(ref.id, fit) ? bonus : 0 };
  });
  return chooseDesign('landing', seed, forThisProduct(fits));
}

/** The openings, touches and pieces that go with a landing design. */
export function landingTouches(id: string): { heroes: string[]; touches: Partial<Signature>; build?: Composition } {
  const use = LANDING_USE[id];
  return { heroes: use?.heroes ?? [], touches: use?.touches ?? {}, build: use?.build };
}

/** "28px / 600 / -0.01em / none": the weight. */
const weightOf = (line: string | null | undefined, fallback: number): number => {
  const w = Number(/\/\s*(\d{3})\b/.exec(line ?? '')?.[1]);
  return w >= 100 && w <= 900 ? w : fallback;
};

/** The navigation the reference's frame describes. */
function navOf(layout: string, fallback: AppScheme['nav']): AppScheme['nav'] {
  const text = layout.toLowerCase();
  if (/\bpill (?:nav|bar|tabs|links)|segmented (?:nav|tabs)|top pill|pill-shaped (?:nav|tab)/.test(text)) return 'pill';
  if (/side ?bar|icon rail|left rail|\brail\b|left nav/.test(text)) return 'sidebar';
  if (/top (?:nav|bar|menu)|header nav|nav links? (?:in|across) the top/.test(text)) return 'top';
  return fallback;
}

/** A shadow from the reference, or none; only the characters a box-shadow needs. */
const safeShadow = (shadow: string): string => (!shadow || shadow === 'none' || /[^0-9a-z .,()#%/-]/i.test(shadow) ? 'none' : shadow);

/** The project's scheme in the reference's own colours, fonts and shapes, read-safe. */
export function referenceScheme(ref: ThemeReference, base: AppScheme): AppScheme {
  const p = ref.palette;
  const dark = ref.mode === 'dark';
  const against = dark ? '#FFFFFF' : '#000000';
  const grounds = [p.page, p.surface, p.surface2];
  const worst = (list: string[]) => list.reduce((a, b) => (contrast(b, against) < contrast(a, against) ? b : a));
  const worse = worst(grounds);
  // Kept as measured when it reads; moved in lightness only as far as it must.
  const keep = (hex: string, min: number, on = worse) => (contrast(hex, on) >= min ? hex : readable(hexOklch(hex), on, min));

  let accent = p.accent;
  let onAccent = p.onAccent;
  if (contrast(accent, onAccent) < 4.5) {
    onAccent = contrast(accent, '#FFFFFF') >= contrast(accent, '#111111') ? '#FFFFFF' : '#111111';
    if (contrast(accent, onAccent) < 4.5) accent = readable(hexOklch(accent), onAccent, 4.5);
  }
  const a = hexOklch(accent);
  const accentSoft = oklchHex({ l: dark ? Math.min(0.42, hexOklch(p.page).l + 0.09) : 0.94, c: Math.min(0.06, a.c * 0.35), h: a.h });
  const chart = [...p.chart, ...base.colors.chart].slice(0, 5).map((c) => keep(c, 3));

  const display = fontHas(ref.fonts.heading, { weights: [weightOf(ref.type.pageTitle ?? ref.type.hero, 600)] }) ? ref.fonts.heading : base.fonts.display;
  const body = fontHas(ref.fonts.body, { weights: [400, 500, 600] }) ? ref.fonts.body : base.fonts.body;
  const displayWeight = display === ref.fonts.heading ? weightOf(ref.type.pageTitle ?? ref.type.hero, base.displayWeight) : base.displayWeight;

  return {
    ...base,
    theme: ref.mode,
    reference: ref.id,
    fonts: { ...base.fonts, display, body },
    displayWeight,
    colors: {
      paper: p.page,
      surface: p.surface,
      surface2: p.surface2,
      ink: keep(p.ink, 7),
      muted: keep(p.muted, 4.5),
      line: p.line,
      lineStrong: keep(p.line, 3),
      accent,
      onAccent,
      accentText: keep(accent, 4.6, worst([...grounds, accentSoft])),
      accentSoft,
      detail: p.detail ? keep(p.detail, 3) : keep(accent, 4.6, worst([...grounds, accentSoft])),
      success: keep(p.positive, 4.5),
      warning: keep(p.warning ?? base.colors.warning, 4.5),
      danger: keep(p.negative, 4.5),
      chart,
    },
    radius: Math.max(0, Math.min(32, Math.round(ref.radius.card))),
    density: ref.spacing.density,
    nav: navOf(ref.layout, base.nav),
    shadow: safeShadow(ref.shadow),
  };
}

/** A landing design as the look a page is built from: its measured colours, fonts and corners, read-safe. */
export function themeLook(ref: ThemeReference, base: Look): Look {
  const p = ref.palette;
  const against = ref.mode === 'dark' ? '#FFFFFF' : '#000000';
  const grounds = [p.page, p.surface, p.surface2];
  const worst = grounds.reduce((a, b) => (contrast(b, against) < contrast(a, against) ? b : a));
  const keep = (hex: string, min: number) => (contrast(hex, worst) >= min ? hex : readable(hexOklch(hex), worst, min));
  let accent = p.accent;
  let onAccent = p.onAccent;
  if (contrast(accent, onAccent) < 4.5) {
    onAccent = contrast(accent, '#FFFFFF') >= contrast(accent, '#111111') ? '#FFFFFF' : '#111111';
    if (contrast(accent, onAccent) < 4.5) accent = readable(hexOklch(accent), onAccent, 4.5);
  }
  const heading = ref.fonts.heading;
  const weight = weightOf(ref.type.hero ?? ref.type.pageTitle, 600);
  const display = fontHas(heading, { weights: [weight] }) ? heading : undefined;
  const body = fontHas(ref.fonts.body, { weights: [400, 500, 600] }) ? ref.fonts.body : undefined;
  if (!display || !body) return base;
  const serif = /serif/i.test(display);
  const mono = /mono/i.test(ref.fonts.numbers) && fontHas(ref.fonts.numbers, { weights: [400, 500] }) ? ref.fonts.numbers : undefined;
  const [fonts] = fontHrefs([
    { name: display, weights: [weight], italics: fontHas(display, { weights: [], italics: [weight] }) ? [weight] : [] },
    { name: body, weights: [400, 500, 600] },
    ...(mono ? [{ name: mono, weights: [400, 500] }] : []),
  ]);
  return {
    ...base,
    fonts: fonts ?? base.fonts,
    display: `"${display}"`,
    body: `"${body}"`,
    mono: `"${mono ?? body}"`,
    bg: p.page,
    ink: keep(p.ink, 7),
    accent,
    onAccent,
    accentText: keep(accent, 4.6),
    theme: ref.mode,
    displayWeight: weight,
    displayCase: 'none',
    displayTracking: serif ? -0.01 : -0.025,
    radius: Math.max(0, Math.min(28, Math.round(ref.radius.card))),
    buttonRadius: ref.radius.control >= 20 ? 999 : ref.radius.control,
    outline: false,
    displayScale: 1,
    glyph: serif ? 0.52 : 0.62,
    surface: p.surface,
    surface2: p.surface2,
    line: p.line,
    muted: keep(p.muted, 4.5),
  };
}

/** The reference a scheme wears, by id. */
export const themeById = (id: string | undefined): ThemeReference | undefined => (id ? REFERENCE_THEMES.find((r) => r.id === id) : undefined);

const clip = (text: string, max = 260) => (text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, '')}…` : text);

/**
 * A type line as an app can use it: its first size, held to what reads on a laptop (pictures cropped narrow scaled some
 * figures to 60-80 px), with its weight. "60px / 400 / -0.03em / …" for figures becomes "44px / 400".
 */
function typeLine(line: string | null | undefined, max: number): string {
  const m = /(\d+(?:\.\d+)?)\s*px\s*\/\s*(\d{3})/.exec(line ?? '');
  if (!m) return '';
  return `${Math.min(max, Math.round(Number(m[1])))}px / ${m[2]}`;
}

/** The reference's grammar for the project's AGENTS.md: kept short, as it is read on every task in the project. */
export function themeNotes(ref: ThemeReference): string {
  const t = ref.type;
  return [
    `- Built in the theme of a design the owner chose: ${ref.name}. Its colours, fonts, corners and spacing are this project's tokens (above); keep them, solid colours only.`,
    `- Frame: ${clip(ref.layout, 320)}`,
    ...ref.parts.slice(0, 4).map((part) => `- ${clip(part, 210)}`),
    ...(ref.charts.length ? [`- Charts: ${ref.charts.slice(0, 2).map((c) => clip(c, 160)).join('; ')}`] : []),
    `- Type: ${[
      ['titles', typeLine(t.pageTitle ?? t.hero, 40)],
      ['card titles', typeLine(t.cardTitle ?? t.sectionTitle, 22)],
      ['figures', typeLine(t.kpi, 44)],
      ['body', typeLine(t.body, 16)],
      ['labels', typeLine(t.label, 14)],
    ]
      .filter(([, v]) => v)
      .map(([k, v]) => `${k} ${v}`)
      .join(', ')}.`,
    `- Keep: ${clip(ref.signature, 220)}`,
    `- Avoid: ${ref.avoid.slice(0, 4).map((a) => clip(a, 90)).join('; ')}.`,
  ].join('\n');
}
