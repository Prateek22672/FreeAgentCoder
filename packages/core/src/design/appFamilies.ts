import { referenceFor, referenceNotes } from './references';
import { themeById, themeNotes } from './referenceScheme';
import { contrast, hexOklch, oklchHex, readable, type Oklch } from './color';
import { CALM_LOOKS, LOOKS_FOR, type LookStyle } from './appLook';
import { fontHas } from './fonts';
import { KIT_API } from './appKit';

/**
 * Looks for the inside of an app (dashboards, bookings, trackers, shops), distilled from twelve app screens a person
 * chose as the standard (Nexus AI, CampaignIQ, Novéra, Triprise, Voyage, TripNest, Wandrly, Nestia, Hibeur, Travelo…).
 * Each family is rules, not a copy: a hue range, a page tint, surfaces, corners, density, font pairs, the components
 * that make it recognisable, and what it never does. composeScheme turns one into the colours, fonts and shapes of one
 * project, varied by its name, so two apps in a family do not look alike and none looks like the screen it came from.
 * Every app used to start with the same palette (Inter, near-black ink, one orange accent).
 */

export type AppFamilyId = 'soft-saas' | 'editorial-luxe' | 'airy' | 'night' | 'warm-playful' | 'corporate' | 'desk';

export interface AppFamily {
  id: AppFamilyId;
  name: string;
  fits: string;
  /** Words in a brief that point here. */
  tags: string[];
  theme: 'light' | 'dark';
  /** The page: its lightness and chroma, tinted by the accent's hue or a fixed one. */
  page: { l: number; c: number; hue?: number };
  /** Cards: white and lifted, outlined on the page, a tint of it, or (dark) a lighter step. */
  surface: 'raised' | 'outlined' | 'tinted';
  /** Accent hue ranges, one picked per project, with its lightness and chroma. */
  accent: { hues: [number, number][]; l: number; c: number };
  radius: number[];
  density: 'airy' | 'regular' | 'compact';
  nav: 'sidebar' | 'top' | 'pill';
  /** Heading and text families, from the font library; one pair per project. */
  fonts: [display: string, body: string][];
  displayWeight: number;
  displayCase: 'none' | 'uppercase';
  /** A second, quiet colour for small details (eyebrows, a mark, highlights): gold beside a deep green. */
  detail?: { hue: number; l: number; c: number };
  signature: string[];
  avoid: string[];
}

export const APP_FAMILIES: AppFamily[] = [
  {
    // A shop's or studio's own back office, after ChatGPT's 1 Dash Gram jewellery desk (15 Nov, the owner's bar): a
    // calm green-tinted page, white outlined cards, a deep primary with a gold detail, a serif title over a quiet sans.
    id: 'desk',
    name: 'Shop desk',
    fits: "a shop's or studio's own back office: point of sale and billing, inventory and stock, orders and restocking; a jewellery, boutique, pharmacy, salon or café desk",
    tags: ['inventory', 'stock', 'billing', 'bill', 'invoice', 'pos', 'point of sale', 'cashier', 'counter', 'restock', 'reorder', 'sku', 'jewellery', 'jewelry', 'jewel', 'gold', 'boutique', 'pharmacy', 'salon', 'cafe', 'shop', 'store', 'orders', 'gst', 'cart', 'desk'],
    theme: 'light',
    page: { l: 0.972, c: 0.007, hue: 125 },
    surface: 'outlined',
    accent: { hues: [[152, 166], [236, 250], [330, 344]], l: 0.33, c: 0.055 },
    radius: [12, 14],
    density: 'regular',
    nav: 'sidebar',
    fonts: [['Playfair Display', 'DM Sans'], ['Fraunces', 'Manrope'], ['Playfair Display', 'Manrope']],
    displayWeight: 600,
    displayCase: 'none',
    detail: { hue: 80, l: 0.72, c: 0.08 },
    signature: [
      // No accent slab across the top (the owner, 28 Nov: "looks like a ten-year-old government website"), and no
      // letter-spaced capitals for labels (a stock generic-AI marker): the name sits at the top of a light side panel.
      'a white side panel the full height of the page: the brand mark on a small tile in the accent and the name in the display face at its top, with a smaller muted line under it; nav items with an icon each, the current one on bg-accent-soft in the accent, a soft note card near the bottom; no coloured bar across the top',
      'every page head the same: a quiet muted line in normal case (the date or the section), the title in the display serif, one muted line under it, and one primary action (bg-accent) on the right',
      'KPI cards in a row: white, one hairline border, an icon on a small bg-accent-soft chip, a small muted label, the figure large in ink, a muted note; never a coloured or gradient card',
      'a bar trend in the accent in steps (the latest or today strongest, the rest lighter) with the figures above the bars, and an attention list with a count chip and one outlined button per row',
      'product cards: a line icon (from the kit\'s Icon) on a soft cream well with the category as a small muted line, the name bold and the weight on the right, the SKU and stock muted, the price large, and Add on a soft chip; filter pills, the current one filled in the accent',
    ],
    avoid: ['gradients on cards or tiles', 'more than one bright colour', 'a dark sidebar', 'a coloured bar across the top', 'shadows heavier than a hairline', 'orange or yellow pages', 'emoji anywhere (icons instead)', 'letter-spaced capital labels'],
  },
  {
    id: 'soft-saas',
    name: 'Soft SaaS',
    fits: 'dashboards, analytics, CRMs, admin panels, marketing and AI tools',
    tags: ['dashboard', 'analytics', 'saas', 'crm', 'admin', 'metrics', 'campaign', 'marketing', 'insight', 'kpi', 'report', 'startup', 'ai', 'leads', 'sales', 'pipeline', 'team', 'project management', 'okr'],
    theme: 'light',
    page: { l: 0.975, c: 0.012 },
    surface: 'raised',
    accent: { hues: [[262, 292], [200, 222]], l: 0.56, c: 0.2 },
    radius: [14, 16, 18],
    density: 'regular',
    nav: 'sidebar',
    fonts: [['Plus Jakarta Sans', 'Plus Jakarta Sans'], ['Manrope', 'Inter'], ['Onest', 'Onest'], ['Geist', 'Geist'], ['Figtree', 'Figtree'], ['Instrument Sans', 'Inter']],
    displayWeight: 700,
    displayCase: 'none',
    signature: [
      'KPI cards: a label, the figure large, a delta chip (green up, red down) and a row of mini bars in the accent',
      'time-range pills (7d, 30d, 90d) above the charts, the current one filled',
      'a right rail: live events as chips, quick actions, and one insight card in the solid accent',
      'tables with status pills on a soft tint of their colour',
    ],
    avoid: ['a dark page', 'serif headings', 'more than one gradient', 'a border and a shadow on the same card'],
  },
  {
    id: 'editorial-luxe',
    name: 'Editorial luxe',
    fits: 'fashion and lifestyle shops, boutiques, jewellery, beauty products, galleries, premium brands',
    tags: ['fashion', 'boutique', 'clothing', 'apparel', 'jewellery', 'jewelry', 'luxury', 'collection', 'perfume', 'cosmetics', 'skincare', 'wine', 'gallery', 'atelier', 'designer', 'store', 'shop', 'ecommerce', 'e-commerce'],
    theme: 'light',
    page: { l: 0.968, c: 0.01, hue: 80 },
    surface: 'outlined',
    accent: { hues: [[18, 32], [352, 360]], l: 0.5, c: 0.17 },
    radius: [0, 2, 4],
    density: 'airy',
    nav: 'top',
    fonts: [['Instrument Serif', 'Inter'], ['Playfair Display', 'DM Sans'], ['Cormorant Garamond', 'Manrope'], ['Bodoni Moda', 'Jost'], ['Gloock', 'Instrument Sans'], ['Fraunces', 'Figtree']],
    displayWeight: 400,
    displayCase: 'none',
    signature: [
      'an oversized serif wordmark or headline, one word in italic',
      'image cards with the name and price in a line under the picture, not on it',
      'badges ("New", "Best seller") as small capitals in the accent, never as bubbles',
      'a promo band in ink with one accent word, and a row of value props with thin icons',
    ],
    avoid: ['rounded pill cards', 'gradients', 'emoji', 'more than one accent', 'heavy shadows'],
  },
  {
    id: 'airy',
    name: 'Airy travel',
    fits: 'travel, trips, flights, holidays, tours and booking',
    tags: ['travel', 'trip', 'flight', 'holiday', 'vacation', 'tour', 'itinerary', 'explore', 'destination', 'journey', 'airline', 'getaway', 'trek', 'adventure'],
    theme: 'light',
    page: { l: 0.972, c: 0.022, hue: 228 },
    surface: 'tinted',
    accent: { hues: [[206, 236]], l: 0.6, c: 0.15 },
    radius: [20, 24, 28],
    density: 'airy',
    nav: 'pill',
    fonts: [['Outfit', 'Outfit'], ['Urbanist', 'Inter'], ['Sora', 'Inter'], ['Lexend', 'Lexend'], ['Red Hat Display', 'Red Hat Text']],
    displayWeight: 300,
    displayCase: 'uppercase',
    signature: [
      'a search card as the hero: from, to, dates and people as fields in one rounded card, with one round search button',
      'the current nav item as an ink pill, the others plain text',
      'category pills, and result rows with a dotted route line between two places',
      'a timeline rail beside the results: the trip day by day',
    ],
    avoid: ['a dark page', 'heavy headings', 'square corners', 'dense tables'],
  },
  {
    id: 'night',
    name: 'Night',
    fits: 'dashboards used for hours, music, games, streaming, crypto, developer tools, travel apps with photos',
    tags: ['music', 'game', 'gaming', 'streaming', 'crypto', 'wallet', 'nightlife', 'movie', 'cinema', 'podcast', 'developer', 'dark', 'night', 'focus', 'trading', 'esports'],
    theme: 'dark',
    page: { l: 0.17, c: 0.03 },
    surface: 'raised',
    accent: { hues: [[268, 292], [196, 214]], l: 0.7, c: 0.16 },
    radius: [14, 16, 20],
    density: 'regular',
    nav: 'sidebar',
    fonts: [['Sora', 'Inter'], ['Manrope', 'Manrope'], ['Space Grotesk', 'DM Sans'], ['General Sans', 'General Sans'], ['Outfit', 'Inter']],
    displayWeight: 600,
    displayCase: 'none',
    signature: [
      'a greeting header ("Good evening, Asha") with today in one line',
      'quick-action tiles in a row, each an icon and a word',
      'photo cards with their text on a dark scrim, and one promo card in the sidebar',
      'on phones a bottom tab bar instead of the sidebar',
    ],
    avoid: ['pure black', 'white cards', 'glows on everything', 'more than one accent'],
  },
  {
    id: 'warm-playful',
    name: 'Warm playful',
    fits: 'habits, hobbies, food and recipes, pets, kids and families, students, communities, planners',
    tags: ['habit', 'hobby', 'recipe', 'food', 'cook', 'pet', 'groom', 'grooming', 'dog', 'cat', 'vet', 'kid', 'family', 'student', 'school', 'tuition', 'tutor', 'teacher', 'class', 'learn', 'community', 'club', 'planner', 'journal', 'garden', 'plant', 'fitness', 'workout', 'yoga', 'dance', 'bakery', 'daycare', 'reading', 'book'],
    theme: 'light',
    page: { l: 0.972, c: 0.028, hue: 88 },
    surface: 'outlined',
    accent: { hues: [[86, 100], [28, 42]], l: 0.8, c: 0.17 },
    radius: [18, 22, 26],
    density: 'regular',
    nav: 'pill',
    fonts: [['Bricolage Grotesque', 'DM Sans'], ['Cabinet Grotesk', 'Figtree'], ['Fraunces', 'Figtree'], ['Chillax', 'Chillax'], ['Rethink Sans', 'Rethink Sans']],
    displayWeight: 700,
    displayCase: 'none',
    signature: [
      'a black pill nav with the current item in the accent',
      'filter chips, and cards with a round arrow button in a corner',
      'one featured card with two big stats',
      'simple line-art icons drawn in ink at one stroke width',
    ],
    avoid: ['grey on grey', 'thin weights', 'a cold blue as the main colour'],
  },
  {
    id: 'corporate',
    name: 'Clean corporate',
    fits: 'finance, expenses and invoices, bookings and appointments, hotels, logistics, HR, health, legal, insurance',
    tags: ['finance', 'bank', 'invoice', 'expense', 'budget', 'accounting', 'payroll', 'logistics', 'shipment', 'inventory', 'hr', 'employee', 'hospital', 'clinic', 'appointment', 'booking', 'schedule', 'hotel', 'reservation', 'legal', 'insurance', 'enterprise', 'b2b', 'warehouse'],
    theme: 'light',
    page: { l: 0.985, c: 0.005, hue: 250 },
    surface: 'outlined',
    accent: { hues: [[246, 262], [180, 194]], l: 0.52, c: 0.15 },
    radius: [6, 8, 10],
    density: 'compact',
    nav: 'top',
    fonts: [['Inter', 'Inter'], ['IBM Plex Sans', 'IBM Plex Sans'], ['Public Sans', 'Public Sans'], ['Libre Franklin', 'Libre Franklin'], ['Albert Sans', 'Albert Sans'], ['Hanken Grotesk', 'Hanken Grotesk']],
    displayWeight: 600,
    displayCase: 'none',
    signature: [
      'search fields as one row of boxes with one clear button',
      'a filter column with counts, and result cards with the price and one button',
      'a date strip of days to pick from',
      'a detail panel or map beside the list, and tables with status pills',
    ],
    avoid: ['gradients', 'playful shapes', 'decorative fonts', 'low-contrast greys'],
  },
];

export interface AppScheme {
  family: AppFamilyId;
  theme: 'light' | 'dark';
  /** What the brief is a product of, from the design knowledge (productDesign.ts), when one matched. */
  product?: { type: string; customerFacing: boolean; notes: string; pattern?: string };
  /** serif: the italic serif some headlines end in (Pyko, GroundAI, VineWinner). */
  fonts: { display: string; body: string; mono: string; serif: string };
  /** The style of its landing page, frame and sign-in pages (src/styles/look.css). */
  look: LookStyle;
  displayWeight: number;
  displayCase: 'none' | 'uppercase';
  colors: {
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
    /** Small details: eyebrows, a mark, highlights (the family's detail colour, or the accent's text colour). */
    detail: string;
    success: string;
    warning: string;
    danger: string;
    chart: string[];
  };
  radius: number;
  density: AppFamily['density'];
  nav: AppFamily['nav'];
  shadow: string;
  /** The owner's reference design it wears as its theme (referenceThemes.ts), when it wears one. */
  reference?: string;
}

/** FNV-1a: the same words, the same choice, every time. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

const pick = <T>(list: T[], seed: string) => list[hash(seed) % list.length]!;

export function appFamily(id: string): AppFamily | undefined {
  return APP_FAMILIES.find((f) => f.id === id);
}

/** The family a brief points to by its words, or one of the everyday four by its name. */
/**
 * Words for what an app does, which any kind of business has: they count half, so what the business is (a pet salon,
 * a home tutor) decides its look. A pet grooming salon's booking app went to the corporate family on "booking" and
 * "appointments" (28 Nov), and a tuition teacher's to an analytics look on "dashboard".
 */
const FUNCTION_WORDS = new Set(['booking', 'appointment', 'schedule', 'reservation', 'dashboard', 'report', 'orders', 'invoice', 'billing', 'bill', 'cart', 'store', 'shop', 'admin', 'metrics', 'kpi', 'team', 'planner', 'counter', 'desk']);

export function pickAppFamily(brief: string, seed = brief): AppFamily {
  const text = ` ${brief.toLowerCase()} `;
  let best: { family: AppFamily; score: number } | undefined;
  for (const family of APP_FAMILIES) {
    const score = family.tags
      .filter((tag) => new RegExp(`\\b${tag.replace(/[-]/g, '[- ]?')}(?:s|es)?\\b`).test(text))
      .reduce((sum, tag) => sum + (FUNCTION_WORDS.has(tag) ? 0.5 : 1), 0);
    if (score && (!best || score > best.score)) best = { family, score };
  }
  return best?.family ?? pick(APP_FAMILIES.filter((f) => ['soft-saas', 'corporate', 'warm-playful', 'airy'].includes(f.id)), `family:${seed}`);
}

/** A colour the brief names (#1a73e8), to start the accent from. */
export function briefColour(brief: string): string | undefined {
  return /#([0-9a-f]{6}|[0-9a-f]{3})\b/i.exec(brief)?.[0];
}

/**
 * One project's scheme: the accent hue from its name inside the family's range (or the brand colour), the page tinted
 * to it, text colours moved until they read (ink 7:1, quiet text and the accent as words 4.5:1 on the page and on
 * cards, text on the accent 4.5:1, chart series and input borders 3:1), a font pair and corners from the family's.
 */
/** The family's loud looks (glass, glow) for a brief that asks for one, else all its looks. */
function loudLooks(id: AppFamilyId): LookStyle[] {
  const loud = LOOKS_FOR[id].filter((l) => !CALM_LOOKS.includes(l));
  return loud.length ? loud : LOOKS_FOR[id];
}

/** A brief that asks for a loud look: neon, glass, glow, futuristic. */
// A word that names a style alone (neon, glassmorphism), or glow, glass, bold or vibrant when they describe the look: a
// salon called "Paws & Glow" was given the loud look by its name (22 Nov brief shots), as "Bold Coffee" would be.
const BOLD_LOOK =
  /\b(?:neon|glassmorphism|futuristic|cyber\w*|crypto|gaming|gamer|sci-?fi|flashy)\b|\b(?:glow(?:ing|y)?|glass(?:y)?|bold|vibrant|loud)\s+(?:look|style|design|theme|ui|effects?|colou?rs?|feel|aesthetic|cards?|gradients?|accents?)\b|\bwith\s+(?:a\s+)?(?:soft\s+)?glow\b/i;

export function composeScheme(family: AppFamily, seed: string, brand?: string): AppScheme {
  const range = pick(family.accent.hues, `range:${seed}`);
  const along = (hash(`hue:${seed}`) % 1000) / 1000;
  const fromBrand = brand ? hexOklch(brand) : undefined;
  const hue = fromBrand && fromBrand.c > 0.03 ? fromBrand.h : range[0] + (range[1] - range[0]) * along;
  const dark = family.theme === 'dark';
  const accentColour: Oklch = fromBrand && fromBrand.c > 0.03 ? { l: dark ? Math.max(0.62, fromBrand.l) : fromBrand.l, c: fromBrand.c, h: hue } : { l: family.accent.l, c: family.accent.c, h: hue };
  const tint = family.page.hue ?? hue;

  const paper = oklchHex({ l: family.page.l, c: family.page.c, h: tint });
  const surface =
    family.surface === 'raised' && !dark
      ? '#FFFFFF'
      : family.surface === 'tinted'
        ? oklchHex({ l: Math.min(0.995, family.page.l + 0.018), c: family.page.c * 0.5, h: tint })
        : dark
          ? oklchHex({ l: family.page.l + 0.055, c: family.page.c, h: tint })
          : oklchHex({ l: Math.min(0.997, family.page.l + 0.012), c: family.page.c * 0.6, h: tint });
  const surface2 = dark ? oklchHex({ l: family.page.l + 0.1, c: family.page.c, h: tint }) : oklchHex({ l: family.page.l - 0.035, c: family.page.c * 1.4, h: tint });
  // Text must read on the page, the cards and the wells: checked against the one it reads worst on.
  const worst = (grounds: string[]) => grounds.reduce((a, b) => (contrast(b, dark ? '#FFFFFF' : '#000000') < contrast(a, dark ? '#FFFFFF' : '#000000') ? b : a));
  const worse = worst([paper, surface, surface2]);
  const ink = readable({ l: dark ? 0.94 : 0.22, c: 0.02, h: tint }, worse, 7);
  const muted = readable({ l: dark ? 0.72 : 0.5, c: 0.025, h: tint }, worse, 4.6);
  const line = oklchHex({ l: dark ? family.page.l + 0.12 : family.page.l - 0.085, c: family.page.c, h: tint });
  const lineStrong = readable({ l: dark ? family.page.l + 0.25 : family.page.l - 0.3, c: family.page.c, h: tint }, worse, 3);

  let accent = oklchHex(accentColour);
  // Text on the accent: white, or the near-black ink for a light accent (a yellow), whichever reads. A blue or a teal
  // a little too light for white is darkened a step first: white on blue is what people expect of a button.
  const darkText = oklchHex({ l: 0.2, c: 0.02, h: hue });
  const yellowish = hue >= 60 && hue <= 112;
  if (!yellowish && contrast(accent, '#FFFFFF') < 4.5) {
    for (let l = accentColour.l - 0.01; l >= accentColour.l - 0.1; l -= 0.01) {
      const darker = oklchHex({ ...accentColour, l });
      if (contrast(darker, '#FFFFFF') >= 4.5) {
        accent = darker;
        accentColour.l = l;
        break;
      }
    }
  }
  let onAccent = contrast(accent, '#FFFFFF') >= contrast(accent, darkText) ? '#FFFFFF' : darkText;
  if (contrast(accent, onAccent) < 4.5) {
    // Neither reads well enough: the accent moves away from the text colour until one does.
    accent = readable(accentColour, onAccent, 4.5);
  }
  const accentSoft = oklchHex({ l: dark ? family.page.l + 0.09 : 0.94, c: Math.min(0.06, accentColour.c * 0.35), h: hue });
  // Links and chip words: on the page, the cards, the wells and the chips' own tint.
  const accentText = readable(accentColour, worst([paper, surface, surface2, accentSoft]), 4.6);

  const status = (h: number) => readable({ l: dark ? 0.75 : 0.52, c: 0.15, h }, worse, 4.6);
  // One colour family, not a rainbow (14 Nov, the owner: the expense dashboard looked "like cut pieces from different
  // places stuck together", its donut in five unrelated hues; ChatGPT's jewellery desk was calm because its charts were
  // one green in steps). The accent, a lighter and a deeper step, a neighbouring hue, and one quiet counter-tone.
  const base = dark ? 0.72 : 0.58;
  const steps = [
    { l: base, c: 0.14, h: hue },
    { l: base + (dark ? -0.14 : 0.14), c: 0.09, h: hue },
    { l: base + (dark ? 0.1 : -0.1), c: 0.11, h: (hue + 32) % 360 },
    { l: base + (dark ? -0.24 : 0.24), c: 0.06, h: hue },
    { l: base, c: 0.05, h: (hue + 180) % 360 },
  ];
  const chart = steps.map((step) => readable(step, worse, 3));

  const pair = family.fonts.filter(([display, body]) => fontHas(display, { weights: [family.displayWeight] }) && fontHas(body, { weights: [400, 500, 600] }));
  const [display, body] = pick(pair.length ? pair : family.fonts, `fonts:${seed}`);
  return {
    family: family.id,
    theme: family.theme,
    fonts: { display, body, mono: 'JetBrains Mono', serif: pick(['Instrument Serif', 'Playfair Display', 'Fraunces'], `serif:${seed}`) },
    // Calm unless asked (14 Nov, the owner: our apps looked "vibrant and hard" beside ChatGPT's): glow and glass only
    // when the brief wants that feel, otherwise the family's quiet look.
    look: BOLD_LOOK.test(seed) ? pick(loudLooks(family.id), `look:${seed}`) : (LOOKS_FOR[family.id].find((l) => CALM_LOOKS.includes(l)) ?? 'canvas'),
    displayWeight: family.displayWeight,
    displayCase: family.displayCase,
    colors: { paper, surface, surface2, ink, muted, line, lineStrong, accent, onAccent, accentText, accentSoft, detail: family.detail ? readable({ l: family.detail.l, c: family.detail.c, h: family.detail.hue }, worse, 3) : accentText, success: status(150), warning: status(70), danger: status(25), chart },
    radius: pick(family.radius, `radius:${seed}`),
    density: family.density,
    nav: family.nav,
    shadow:
      family.surface === 'raised' && !dark
        ? '0 1px 2px rgb(16 24 40 / 0.05), 0 10px 28px -14px rgb(16 24 40 / 0.16)'
        : dark
          ? 'inset 0 1px 0 rgb(255 255 255 / 0.05)'
          : 'none',
  };
}

/** The project's src/index.css: Tailwind's theme and the kit's tokens, from its scheme. */
export function schemeCss(s: AppScheme, family: AppFamily): string {
  const c = s.colors;
  const space = s.density === 'compact' ? 0.875 : s.density === 'airy' ? 1.125 : 1;
  return `@import "tailwindcss";

/*
 * This app's design: ${family.name} (${family.fits}). Change the look here, nowhere else: every page reads these.
 * paper is the page, surface the cards, surface-2 hover and wells; ink is text, muted quieter text; line divides,
 * line-strong outlines fields; accent is the one main action and the current item, accent-text the accent as words,
 * accent-soft behind chips; chart-1 to chart-5 are the series of a chart, in order.
 */
@theme {
  --font-sans: "${s.fonts.body}", ui-sans-serif, system-ui, sans-serif;
  --font-display: "${s.fonts.display}", ui-sans-serif, system-ui, sans-serif;
  --font-mono: "${s.fonts.mono}", ui-monospace, monospace;
  --font-serif: "${s.fonts.serif}", Georgia, serif;
  --color-paper: ${c.paper};
  --color-surface: ${c.surface};
  --color-surface-2: ${c.surface2};
  --color-ink: ${c.ink};
  --color-muted: ${c.muted};
  --color-line: ${c.line};
  --color-line-strong: ${c.lineStrong};
  --color-accent: ${c.accent};
  --color-on-accent: ${c.onAccent};
  --color-accent-text: ${c.accentText};
  --color-accent-soft: ${c.accentSoft};
  --color-detail: ${c.detail};
  --color-success: ${c.success};
  --color-warning: ${c.warning};
  --color-danger: ${c.danger};
${c.chart.map((hex, i) => `  --color-chart-${i + 1}: ${hex};`).join('\n')}
  /* A card's outline: none where cards are lifted by a shadow (never both on one card). */
  --color-card-line: ${s.shadow === 'none' ? c.line : 'transparent'};
  --radius-card: ${s.radius}px;
  --shadow-card: ${s.shadow};
}

/* The tokens the kit (src/kit) reads. */
:root {
  color-scheme: ${s.theme};
  --bg: var(--color-paper);
  --ink: var(--color-ink);
  --accent: var(--color-accent);
  --on-accent: var(--color-on-accent);
  --accent-text: var(--color-accent-text);
  --line: var(--color-line);
  --muted: var(--color-muted);
  --surface: var(--color-surface);
  --radius: ${s.radius}px;
  --space: ${space};
  /* The darkest colour of this app, for the deep bands of its look: the page in a dark theme, the ink in a light one. */
  --look-deep-base: ${s.theme === 'dark' ? `color-mix(in oklab, ${c.paper} 80%, black)` : `color-mix(in oklab, ${c.ink} 70%, black)`};
}

html {
  scroll-behavior: smooth;
}

body {
  background: var(--color-paper);
  color: var(--color-ink);
  font-family: var(--font-sans);
  -webkit-font-smoothing: antialiased;
}

@layer base {
  h1, h2, h3 {
    font-family: var(--font-display);
    font-weight: ${s.displayWeight};
  }${s.displayCase === 'uppercase' ? '\n  /* Capitals for the big headings only: on card and panel titles they shouted ("LAST TWELVE WEEKS", 28 Nov). */\n  h1, h2:not(.panel *, .card *, .kpi *) {\n    text-transform: uppercase;\n    letter-spacing: 0.02em;\n  }' : ''}
  /* Headings break into even lines, paragraphs without a lone last word. */
  h1, h2, h3 {
    text-wrap: balance;
  }
  p {
    text-wrap: pretty;
  }
}

/* For people who asked their system for less motion: no animation, no smooth scrolling. */
@media (prefers-reduced-motion: reduce) {
  *, ::before, ::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}

/*
 * Your own styles go in a layer: element rules (h1, a, button) in @layer base { },
 * your classes (.card) in @layer components { }. Outside a layer, CSS beats every
 * Tailwind class in the markup. Tailwind already resets margins and padding.
 */
`;
}

/**
 * The project's DESIGN.md (the format Google's design.md and ui-skills read): the tokens in its front matter, what each
 * is for underneath, so a later chat, another coding agent or a design tool keeps this app's design. Only what the
 * composed scheme defines; nothing derived from pages.
 */
export function designMd(s: AppScheme, family: AppFamily, name: string, description: string, prefix = ''): string {
  const q = (v: string | number) => (typeof v === 'number' ? String(v) : /^[\w.#-]+$/.test(v) && !/^#/.test(v) ? v : JSON.stringify(v));
  const colours: [string, string][] = [
    ['paper', s.colors.paper],
    ['surface', s.colors.surface],
    ['surface-2', s.colors.surface2],
    ['ink', s.colors.ink],
    ['muted', s.colors.muted],
    ['line', s.colors.line],
    ['line-strong', s.colors.lineStrong],
    ['accent', s.colors.accent],
    ['on-accent', s.colors.onAccent],
    ['accent-text', s.colors.accentText],
    ['accent-soft', s.colors.accentSoft],
    ['detail', s.colors.detail],
    ['success', s.colors.success],
    ['warning', s.colors.warning],
    ['danger', s.colors.danger],
    ...s.colors.chart.map((c, i): [string, string] => [`chart-${i + 1}`, c]),
  ];
  return [
    '---',
    'version: alpha',
    `name: ${JSON.stringify(name)}`,
    `description: ${JSON.stringify(`${description.trim().replace(/[.!]+$/, '')}. ${family.name}, ${s.theme}.`)}`,
    'colors:',
    ...colours.map(([k, v]) => `  ${k}: ${q(v)}`),
    'typography:',
    '  display:',
    `    fontFamily: ${q(s.fonts.display)}`,
    `    fontWeight: ${s.displayWeight}`,
    '  sans:',
    `    fontFamily: ${q(s.fonts.body)}`,
    '  mono:',
    `    fontFamily: ${q(s.fonts.mono)}`,
    'rounded:',
    `  card: ${s.radius}px`,
    '---',
    '',
    '## Overview',
    '',
    `${name}: ${description.trim()} Its design is ${family.name}, for ${family.fits}: ${s.theme === 'dark' ? 'a dark' : 'a light'} theme, ${s.density} spacing, solid colours.`,
    ...(s.product ? ['', '## What kind of product', '', s.product.notes, '', 'Colours, fonts and the guidance above are from UI/UX Pro Max (MIT) for this kind of product.'] : []),
    '',
    '## Colors',
    '',
    `The tokens live under @theme in ${prefix}src/index.css and are used as Tailwind classes (bg-paper, text-ink…), never as raw values. paper is the page, surface the cards, surface-2 hover and wells; ink the text, muted quieter text; line divides, line-strong frames fields; accent with on-accent is the one main action and the current item, accent-text links, accent-soft behind chips; detail for eyebrows and small highlights; success, warning and danger for status only; chart-1 to chart-5 for chart series, in order.`,
    '',
    '## Typography',
    '',
    `display (${s.fonts.display}${s.displayCase === 'uppercase' ? ', uppercase for h1 and h2' : ''}) for headings, sans (${s.fonts.body}) for everything else, mono for code and IDs. Headings balance their lines; figures use tabular numbers.`,
    '',
    '## Layout',
    '',
    `Navigation as ${s.nav === 'sidebar' ? 'a sidebar, a bottom tab bar on phones' : s.nav === 'pill' ? 'a pill bar with the current item filled' : 'a top bar'}. Pages fill min-h-dvh. Layers use z-10 to z-50 only.`,
    '',
    '## Components',
    '',
    `Compose screens from ${prefix}src/components/ui.tsx and widgets.tsx (Card, PageHeader, Button, Input, Select, Textarea, Field, Badge, Pill, StatCard, KpiTile, EmptyState, ConfirmDialog, Icon…). A new look is a variant there, not a restyle in a page.`,
    '',
    "## Do's and Don'ts",
    '',
    `- Do: ${family.signature.join('; ')}.`,
    '- Do: ask with ConfirmDialog before anything that cannot be undone; give every list an empty state with one next step; label every input and icon-only button.',
    `- Don't: ${family.avoid.join(', ')}.`,
    "- Don't: gradients, glow as decoration, raw colours or fonts, animation of size or position.",
    '',
  ].join('\n');
}

/** The scheme in words, for the project's AGENTS.md: what each colour is for, the fonts, and the family's rules. */
export function schemeNotes(s: AppScheme, family: AppFamily, prefix = '', brief = ''): string {
  return [
    `## Design: ${family.name}`,
    `For ${family.fits}. Its tokens are in ${prefix}src/index.css and its fonts are linked in ${prefix}index.html; use them as Tailwind classes, never a raw colour, font or arbitrary value.`,
    `- Colours: bg-paper for the page, bg-surface for cards (rounded-card shadow-card${s.shadow === 'none' ? ' border border-line' : ''}), bg-surface-2 for hover and wells; text-ink for text, text-muted for quieter text; border-line to divide, border-line-strong around fields; bg-accent text-on-accent for the one main action and the current item, text-accent-text for links, bg-accent-soft behind chips; text-detail for eyebrows and small highlights; text-success, text-warning, text-danger for status; chart-1 to chart-5 for chart series, in order.`,
    `- Type: ${s.fonts.display} ${s.displayWeight} for headings${s.displayCase === 'uppercase' ? ' (uppercase, tracked)' : ''}, ${s.fonts.body} for text (font-display, font-sans).`,
    // The kit's parts with their exact props (KIT_API): the names alone sent a model reading ui.tsx a dozen times.
    `- Building blocks: compose screens from them, and add a variant in ${prefix}src/components/ui.tsx rather than restyling one in a page.
${KIT_API}`,
    // The UI baseline (after ui-skills, MIT, tuned to this kit), short for free models; uiCheck flags the checkable ones after a build.
    `- Craft, on every screen: min-h-dvh, never h-screen; an icon-only button has a name (Button gives it one from icon or title; a bare <button> needs aria-label); every input has a label (Input label="…"); delete and anything that cannot be undone asks first with ConfirmDialog; an error sits next to the field or action it is about; figures and money in tabular-nums; one accent colour per view; an empty list says what to do next with one button; animate only transform and opacity, 200ms at most for feedback, nothing the person did not ask to move; z-index only 10, 20, 30, 40, 50; never block paste; no glow or blur as decoration.`,
    `- Shape: corners ${s.radius}px, ${s.density} spacing, navigation as ${s.nav === 'sidebar' ? 'a sidebar (a bottom tab bar on phones)' : s.nav === 'pill' ? 'a pill bar with the current item filled' : 'a top bar'}.`,
    `- What makes it this family: ${family.signature.join('; ')}.`,
    `- Never: ${family.avoid.join(', ')}.`,
    // What kind of product it is, from the design knowledge (productDesign.ts): its colours and fonts are above.
    ...(s.product ? [s.product.notes] : []),
    // The reference design it wears (referenceThemes.ts, 30 Nov): its frame, parts and charts. Else a real dashboard the
    // owner chose in this family, for its layout and parts (src/design/references.ts).
    ...(() => {
      const theme = themeById(s.reference);
      if (theme) return [themeNotes(theme)];
      const ref = referenceFor(family.id, `${s.colors.accent}|${s.fonts.display}|${s.radius}`, brief);
      return ref ? [referenceNotes(ref)] : [];
    })(),
  ].join('\n');
}
