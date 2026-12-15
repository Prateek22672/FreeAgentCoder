import type { Composition } from './siteWords';
import { contrast, hexOklch, oklchHex, readable } from './color';
import { fontHas, fontHrefs } from './fonts';
import type { Look } from './starters';
import type { Signature } from './sections';
import type { AppFamilyId, AppScheme } from './appFamilies';
import { REFERENCE_THEMES, type ThemeReference } from './referenceThemes';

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

/** FNV-1a: the same project, the same choice. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** Short words that do say what a product is (most of three letters do not: "app", "the", "ops"). */
const SHORT_WORDS = new Set(['pet', 'spa', 'gym', 'crm', 'tax', 'car', 'vet', 'bar', 'law', 'art']);

/** How many of a reference's "fits" words the brief uses (a word counts by its first five letters: clinic, clinics). */
export function themeScore(ref: ThemeReference, brief: string): number {
  const text = ` ${brief.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  const words = new Set(ref.fits.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 || SHORT_WORDS.has(w)));
  return [...words].filter((w) => (w.length >= 4 ? text.includes(` ${w.slice(0, 5)}`) : text.includes(` ${w} `) || text.includes(` ${w}s `))).length;
}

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
 * The dashboard an app wears: the one whose "fits" the brief names best (a hospital app gets a hospital reference
 * whatever its family), a design made for one kind of product only when the brief is about it; when nothing fits, one
 * of the designs that suit any product, of the app's own family where it has one. Every app wears one (14 Dec, the
 * owner: "use the dashboards of the many designs we extracted, not the routine ones"), a shop's desk too (14 Dec,
 * "it still gives a similar UI every time": desks were left out, and every one looked the same). The caller gives none to
 * a brief that names its own colour.
 */
export function themeFor(family: AppFamilyId, brief: string, seed: string): ThemeReference | undefined {
  const allowed = REFERENCE_THEMES.filter((r) => r.kind === 'dashboard' && !themesOff.has(r.id) && (ONLY_FOR[r.id]?.test(brief) ?? true));
  const scored = allowed.map((r) => {
    const named = themeScore(r, brief);
    // A design made for this kind of product needs only one of its words.
    return { r, score: named + (named && ONLY_FOR[r.id] ? 1 : 0) + (r.family === family ? 0.5 : 0) };
  });
  const top = Math.max(0, ...scored.map((s) => s.score));
  const best = scored.filter((s) => s.score === top).map((s) => s.r);
  const general = allowed.filter((r) => !ONLY_FOR[r.id]);
  const own = general.filter((r) => r.family === family);
  // The designs made for this kind of product (the sales ones for a shop, the money ones for expenses) are all about
  // it: one word matched in one of them gave every shop desk the same design.
  const kin = allowed.filter((r) => ONLY_FOR[r.id]);
  const named = top >= 1.5 && (best.length >= 3 || !best.some((r) => ONLY_FOR[r.id]));
  const pool = named ? best : kin.length >= 3 ? kin : top >= 1.5 ? best : own.length >= 3 ? own : general;
  return pool.length ? pool[hash(`theme:${seed}`) % pool.length] : undefined;
}

/**
 * The dashboard an app that already exists is dressed in (upgradeStyles.ts): it has no family, so the design whose
 * "fits" the brief names best, else one that suits any product. Light, unless the brief asks for dark.
 */
export function dashboardThemeFor(brief: string, seed: string): ThemeReference {
  const mode = /\bdark\b/i.test(brief) ? 'dark' : 'light';
  const boards = REFERENCE_THEMES.filter((r) => r.kind === 'dashboard' && r.mode === mode && !themesOff.has(r.id));
  const all = boards.length ? boards : REFERENCE_THEMES.filter((r) => r.kind === 'dashboard');
  const scored = all.filter((r) => ONLY_FOR[r.id]?.test(brief) ?? true).map((r) => ({ r, score: themeScore(r, brief) }));
  const top = Math.max(0, ...scored.map((s) => s.score));
  const best = scored.filter((s) => s.score === top).map((s) => s.r);
  const general = scored.filter((s) => !ONLY_FOR[s.r.id]).map((s) => s.r);
  // One matched word must not decide it: a shop brief said "stock" and every shop got that one design.
  const kin = scored.filter((s) => ONLY_FOR[s.r.id]).map((s) => s.r);
  const pool = top >= 2 ? best : kin.length >= 3 ? kin : general.length ? general : all;
  return pool[hash(`upgrade:${seed}`) % pool.length]!;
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
 * Words that only say what kind of site it is, which the kind has already settled: matched, they sent every SaaS page
 * to the one design that lists "saas".
 */
const KIND_WORDS = new Set(['saas', 'software', 'platform', 'dashboard', 'tool', 'business', 'services', 'startup', 'management', 'course', 'courses', 'event', 'shop', 'device', 'devices']);

/**
 * The landing design a business's page wears: among those for its kind, the one whose "fits" the brief names best, and
 * by the name among them all when it names none.
 */
export function landingThemeFor(kind: string, brief: string, seed: string): ThemeReference | undefined {
  const scored = REFERENCE_THEMES.filter((r) => r.kind === 'landing' && !themesOff.has(r.id))
    .map((r) => ({ r, score: themeScore({ ...r, fits: r.fits.split(/[,\s]+/).filter((w) => !KIND_WORDS.has(w.toLowerCase())).join(' ') }, brief) }))
    .filter(({ r, score }) => landingKindsOf(r.id).includes(kind) || (score > 0 && LANDING_USE[r.id]?.named?.includes(kind)));
  const top = Math.max(0, ...scored.map((s) => s.score));
  const best = scored.filter((s) => s.score === top).map((s) => s.r);
  return best.length ? best[hash(`landing:${seed}`) % best.length] : undefined;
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
