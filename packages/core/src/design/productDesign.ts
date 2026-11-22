import type { AppScheme } from './appFamilies';
import { contrast, hexOklch, oklchHex, readable } from './color';
import { fontHas } from './fonts';
import { FONT_PAIRINGS, LANDING_PATTERNS, PRODUCTS, type FontPairing, type ProductKnowledge } from './productKnowledge';

/**
 * A brief matched to what it is a product of, from UI/UX Pro Max's knowledge (productKnowledge.ts, MIT): a pet salon is
 * a beauty and wellness service, a tuition tracker an education product, a ledger a fintech one. Each brings its own
 * palette by role, a style, a landing pattern, things to avoid and a font pairing, so two apps of different kinds no
 * longer share one look. On 22 Nov the owner: "the same design irrespective of the category; a pet salon gets a
 * marketing website dashboard look".
 */

/** Words that say nothing about what kind of product it is. */
const GENERIC = new Set(['app', 'apps', 'application', 'platform', 'tool', 'tools', 'service', 'services', 'online', 'management', 'system', 'general', 'tech', 'web', 'website', 'digital', 'business', 'mobile', 'e', 'new', 'small', 'simple', 'tracker', 'manager', 'booking', 'bookings', 'dashboard', 'portal', 'site', 'page', 'store', 'shop', 'b2b', 'b2c', 'local', 'home', 'house', 'personal', 'my']);

/**
 * Words people use for a kind of product that its keywords do not have, added to the brief before matching: "a home
 * tuition teacher" matched Smart Home until tuition meant education (22 Nov).
 */
const SAID_AS: [RegExp, string][] = [
  [/\b(?:tuition|tutor(?:ing)?|teacher|students?|classroom|coaching|homework|exam)\b/i, 'education school course'],
  [/\b(?:groom(?:ing|er)?|dog|cat|puppy|kitten|vet)\b/i, 'pet'],
  [/\b(?:hair ?cut|barber|nail|makeup|massage|facial|parlou?r)\b/i, 'salon beauty spa'],
  [/\b(?:caf[eé]|bistro|dhaba|eatery|canteen|tiffin)\b/i, 'restaurant food'],
  [/\b(?:gold|silver|jewell?(?:er|ery|ry)|ornaments?)\b/i, 'jewelry'],
  // A dentist is a Dental Practice of its own: adding "clinic healthcare" made it a general healthcare app (22 Nov).
  [/\b(?:patient|doctor|physio)\b/i, 'clinic healthcare'],
  [/\b(?:dentist|teeth|tooth)\b/i, 'dental'],
  [/\b(?:gym|workout|trainer)\b/i, 'fitness'],
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export interface ProductMatch {
  product: ProductKnowledge;
  score: number;
  /** The words of the brief that matched. */
  matched: string[];
}

/** The product type a brief is about, or undefined when nothing specific matches. */
export function matchProduct(text: string): ProductMatch | undefined {
  const brief = `${text} ${SAID_AS.filter(([re]) => re.test(text)).map(([, words]) => words).join(' ')}`.toLowerCase();
  let best: ProductMatch | undefined;
  for (const product of PRODUCTS) {
    let score = 0;
    const matched: string[] = [];
    for (const keyword of product.keywords) {
      if (keyword.length < 3 || GENERIC.has(keyword)) continue;
      // A plural or a verb form too: "groom" in "grooming", "salon" in "salons".
      if (new RegExp(`\\b${escape(keyword)}(?:s|es|ing|ed)?\\b`).test(brief)) {
        score += keyword.includes(' ') ? 3 : 2;
        matched.push(keyword);
      }
    }
    if (score > (best?.score ?? 0)) best = { product, score, matched };
  }
  return best && best.score >= 2 ? best : undefined;
}

/**
 * A business people visit or book as customers (a salon, a clinic, a restaurant, a shop, a gym, a school): its pages
 * lead with what it offers and how to book, never with a drawing of a software dashboard.
 */
const CUSTOMER_FACING = /restaurant|food|caf[eé]|coffee|bakery|bar\b|brewery|winery|beauty|spa\b|salon|wellness|barber|tattoo|pet|veterinary|hotel|hospitality|travel|tour|real estate|property|fitness|gym|yoga|wedding|event|photograph|florist|retail|fashion|jewel|furniture|home services|plumb|electrician|cleaning|laundry|moving|landscap|dental|clinic|medical|healthcare|hospital|church|school|tutor|kindergarten|daycare|childcare|museum|theater|theatre|cinema|concert|music venue|car dealer|auto|garage|library|nonprofit|charity|non-profit/i;

export function customerFacing(product: ProductKnowledge): boolean {
  return CUSTOMER_FACING.test(product.type);
}

/** A font pairing that suits the product, from fonts this engine can load (both in its library, with the weights). */
export function productFonts(product: ProductKnowledge, seed: string): FontPairing | undefined {
  const words = `${product.type} ${product.style} ${product.typeMood} ${product.mood}`.toLowerCase();
  const usable = FONT_PAIRINGS.filter((p) => fontHas(p.heading, { weights: [600] }) && fontHas(p.body, { weights: [400, 500, 600] }));
  const scored = usable
    .map((p) => ({ p, s: [...p.bestFor, ...p.mood].filter((w) => w.length > 3 && words.includes(w)).length }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s);
  if (!scored.length) return undefined;
  // Among the best few, the same brief always gets the same pairing and two briefs can differ.
  const top = scored.filter((x) => x.s >= scored[0]!.s - 1).slice(0, 3);
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return top[h % top.length]!.p;
}

/** The landing pattern the product recommends, by name (the knowledge names one or two joined by "+"). */
export function productPattern(product: ProductKnowledge): { name: string; sections: string } | undefined {
  const first = product.pattern.split('+')[0]!.trim().toLowerCase();
  const found = LANDING_PATTERNS.find((p) => p.name.toLowerCase() === first) ?? LANDING_PATTERNS.find((p) => first && p.name.toLowerCase().includes(first.split(' ')[0]!));
  return found ? { name: found.name, sections: found.sections } : undefined;
}

export interface ProductColors {
  theme: 'light' | 'dark';
  paper: string;
  surface: string;
  surface2: string;
  ink: string;
  muted: string;
  line: string;
  lineStrong: string;
  accent: string;
  onAccent: string;
  accentText: string;
  accentSoft: string;
  detail: string;
}

/**
 * The product's palette in this engine's roles, every text colour checked against the grounds it sits on (the knowledge
 * gives colours; whether they read is checked here, as composeScheme does for its own).
 */
export function productColors(product: ProductKnowledge): ProductColors {
  const p = product.palette;
  const dark = hexOklch(p.background).l < 0.5;
  const grounds = [p.background, p.card, p.muted];
  const worse = grounds.reduce((a, b) => (contrast(b, dark ? '#FFFFFF' : '#000000') < contrast(a, dark ? '#FFFFFF' : '#000000') ? b : a));
  const accent = p.primary;
  const onAccent = contrast(accent, p.onPrimary) >= 4.5 ? p.onPrimary : contrast(accent, '#FFFFFF') >= contrast(accent, '#111111') ? '#FFFFFF' : '#111111';
  const accentHue = hexOklch(accent);
  return {
    theme: dark ? 'dark' : 'light',
    paper: p.background,
    surface: p.card,
    surface2: p.muted,
    ink: readable(hexOklch(p.foreground), worse, 7),
    muted: readable(hexOklch(p.mutedForeground), worse, 4.6),
    line: p.border,
    lineStrong: readable(hexOklch(p.border), worse, 3),
    accent,
    onAccent,
    accentText: readable(accentHue, worse, 4.6),
    accentSoft: oklchHex({ l: dark ? 0.3 : 0.95, c: Math.min(0.05, accentHue.c * 0.35), h: accentHue.h }),
    detail: readable(hexOklch(p.accent), worse, 3),
  };
}

/**
 * A composed scheme in the product's own colours and fonts: its palette by role, the chart steps and status colours
 * worked out again on its grounds, its font pairing when both fonts are in the library, and the product noted.
 */
export function withProduct(scheme: AppScheme, match: ProductMatch, seed: string): AppScheme {
  const c = productColors(match.product);
  const dark = c.theme === 'dark';
  const worse = [c.paper, c.surface, c.surface2].reduce((a, b) => (contrast(b, dark ? '#FFFFFF' : '#000000') < contrast(a, dark ? '#FFFFFF' : '#000000') ? b : a));
  const hue = hexOklch(c.accent).h;
  const base = dark ? 0.72 : 0.58;
  const steps = [
    { l: base, c: 0.14, h: hue },
    { l: base + (dark ? -0.14 : 0.14), c: 0.09, h: hue },
    { l: base + (dark ? 0.1 : -0.1), c: 0.11, h: (hue + 32) % 360 },
    { l: base + (dark ? -0.24 : 0.24), c: 0.06, h: hue },
    { l: base, c: 0.05, h: (hue + 180) % 360 },
  ];
  const status = (h: number) => readable({ l: dark ? 0.75 : 0.52, c: 0.15, h }, worse, 4.6);
  const fonts = productFonts(match.product, seed);
  return {
    ...scheme,
    theme: c.theme,
    fonts: fonts ? { ...scheme.fonts, display: fonts.heading, body: fonts.body } : scheme.fonts,
    colors: {
      ...scheme.colors,
      paper: c.paper,
      surface: c.surface,
      surface2: c.surface2,
      ink: c.ink,
      muted: c.muted,
      line: c.line,
      lineStrong: c.lineStrong,
      accent: c.accent,
      onAccent: c.onAccent,
      accentText: c.accentText,
      accentSoft: c.accentSoft,
      detail: c.detail,
      success: status(150),
      warning: status(70),
      danger: status(25),
      chart: steps.map((step) => readable(step, worse, 3)),
    },
    product: { type: match.product.type, customerFacing: customerFacing(match.product), notes: productNotes(match), pattern: match.product.pattern },
  };
}

/** What the knowledge says about this kind of product, for AGENTS.md and DESIGN.md. */
export function productNotes(match: ProductMatch): string {
  const p = match.product;
  const pattern = productPattern(p);
  return [
    `- What it is: ${p.type} (from the brief's ${match.matched.slice(0, 4).map((w) => `"${w}"`).join(', ')}). Style: ${p.style}. Colour mood: ${p.mood}.`,
    pattern ? `- Its pages follow ${pattern.name}: ${pattern.sections}.` : '',
    p.considerations ? `- Keep in mind: ${p.considerations}` : '',
    p.avoid ? `- Avoid: ${p.avoid}.` : '',
    customerFacing(p) ? '- A business customers visit or book: lead with what it offers (its services or products, with prices), how to book or reach it, and real photos or an honest placeholder for them. Never a drawing of a software dashboard, KPI tiles or charts on its public pages.' : '',
  ]
    .filter(Boolean)
    .join('\n');
}
