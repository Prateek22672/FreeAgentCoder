import type { AppFamilyId } from './appFamilies';

/**
 * Dashboards the owner chose as the bar (15 Nov 2026, docs/research/design_references/dashboards-2026-11-15), each read
 * into a recipe the agent builds from: where things sit, what each card is, how charts and lists look, the colours and
 * the type. A family wears one of its references per project (picked by the project's name), and its recipe goes into
 * the project's design notes, so a dashboard is laid out like a real, good one instead of invented each time.
 *
 * Rules every recipe keeps (the owner: "subtle and good-looking colours, not the gradients"): solid colours only, never
 * a gradient on a card, a tile or a chart; one accent plus at most one quiet detail colour; neutrals tinted toward the
 * accent; one card style and one radius per app; type chosen for the kind of product.
 *
 * Colours marked "~" were read by eye from the pictures and are refined once the files are in the folder and sampled.
 */
export interface DesignReference {
  id: string;
  family: AppFamilyId;
  name: string;
  /** What kinds of product it suits. */
  fits: string;
  palette: { page: string; surface: string; ink: string; muted: string; accent: string; detail?: string; note?: string };
  fonts: string;
  radius: number;
  /** The frame: navigation, columns, what is on top. */
  layout: string;
  /** The parts, in the reference's own grammar. */
  parts: string[];
  avoid: string[];
}

export const DESIGN_REFERENCES: DesignReference[] = [
  {
    id: 'chatgpt-desk',
    family: 'desk',
    name: '1 Dash Gram jewellery desk (ChatGPT, the owner’s bar)',
    fits: 'a shop’s own back office: billing, inventory, pricing, orders',
    palette: { page: '#f6f7f4', surface: '#ffffff', ink: '#202b26', muted: '#7b847e', accent: '#1d3b30', detail: '#c6a76a', note: 'top bar #17231f, lines #e8eae5, wells #f3f4ef (sampled)' },
    fonts: 'Playfair Display 600 for page titles only; DM Sans for everything else',
    radius: 13,
    layout: 'a 70px top bar in the deepest primary (brand mark on a gold tile, name in letter-spaced capitals, a quiet status pill, avatar); a 225px white sidebar with a "WORKSPACE" label, icon + label nav, the current item on a soft green tint, a help card and Settings at the bottom; content max 1380px with 36-38px padding',
    parts: [
      'page head: gold eyebrow (9-10px, bold, letter-spaced capitals: the date or the section), Playfair title 32px, one muted line, one primary button on the right',
      'KPI row of 4: white card, 1px line, 31px icon chip on #f0f2eb, 10px muted label, 22px figure, 10px muted note (amber when it warns)',
      'a 1.3fr / 1fr grid: a bar trend (one green in steps, the current bar strongest, figures above) beside an attention list (count chip, a line icon on a soft tile, name, muted line, one outlined button)',
      // A line icon, not an emoji (the owner, 28 Nov), and the category as a small muted line, not tracked capitals.
      'product cards: 112px cream gradient-free well with a line icon from lucide-react, the category as a small muted line, name and weight in a line, SKU and stock muted, price 13px bold, "Add" on a soft green chip',
      'billing: products grid beside a sticky 315px bill card (lines with steppers, subtotal, discount in green, dashed rule, grand total large in the primary, full-width primary button)',
    ],
    avoid: ['coloured KPI cards', 'more than green and gold', 'heavy shadows', 'centred page titles'],
  },
  {
    id: 'coral-analytics',
    family: 'soft-saas',
    name: 'Social analytics, coral on warm grey',
    fits: 'social, marketing and content analytics; creator tools',
    palette: { page: '~#eeeceb', surface: '#ffffff', ink: '~#1f2128', muted: '~#8a8a93', accent: '~#ef6a7e', note: 'the rail ~#1f2128; soft chips ~#fde3e6' },
    fonts: 'a round geometric sans (Poppins, Plus Jakarta Sans) for all, the hero figure 32-36px semibold',
    radius: 22,
    layout: 'a slim dark icon rail on the left (current icon on a light pill), a top row with the title, a source picker, search and one dark pill button; a 3-column grid with a right column of small stat cards',
    parts: [
      'one hero metric card in the solid accent (not a gradient) with a thin line chart and three split figures under it',
      'a donut ring card with a two-item legend in coloured dots',
      'an activity table: rounded art tile, title and muted subline, a type column, a count with an eye icon, a delta chip (green up, red down), a ⋯ menu',
      'small right-column cards: a soft-tinted icon tile, a figure, and a thin progress bar in the accent',
    ],
    avoid: ['gradients on the hero card', 'more than one bright colour beside the accent'],
  },
  {
    id: 'lavender-projects',
    family: 'warm-playful',
    name: 'Projects dashboard, lavender',
    fits: 'project, task and team tools; personal productivity',
    palette: { page: '~#f3effb', surface: '#ffffff', ink: '~#2b2540', muted: '~#8e88a3', accent: '~#7f5bd5', detail: '~#f59e42', note: 'one orange pill for the date range only' },
    fonts: 'Poppins or DM Sans; titles 22-26px semibold',
    radius: 16,
    layout: 'a white left sidebar (logo, nav with the current item filled in the accent, an "Add new project" card at the bottom); a centre column; a right column with the profile, today\'s items and the team',
    parts: [
      'a welcome banner in a soft accent tint with a person photo and a progress line',
      'an activity line chart with one highlighted point; a progress ring card; two small count cards with soft icons',
      'project cards: a small coloured square, the title, a muted line',
      'list rows with a round soft icon, title, muted meta and a chevron; team rows with a status dot',
    ],
    avoid: ['purple gradients', 'more than one secondary colour'],
  },
  {
    id: 'fintech-mono',
    family: 'corporate',
    name: 'Portfolio finance, white with royal blue',
    fits: 'finance, banking, investments, accounting, SaaS billing',
    palette: { page: '#ffffff', surface: '#ffffff', ink: '~#0d0d12', muted: '~#7b7f8c', accent: '~#3346e8', note: 'one black promo card; blue bars in three tints' },
    fonts: 'Inter or Satoshi; figures 28-32px semibold with tabular numbers',
    radius: 14,
    layout: 'a slim icon rail (the current icon in a black square), a top row with greeting and date, a centred search, icon buttons and one black button; a bento grid of bordered cards',
    parts: [
      'stacked bars in three tints of the accent with small delta chips above each month',
      'a black promo card (white text, one light button)',
      'a contact list: avatar, name, role, one action icon',
      'a snapshot bar with a marker and three small ring stats',
    ],
    avoid: ['colour on every card', 'shadows; borders only'],
  },
  {
    id: 'clinic-calm',
    family: 'corporate',
    name: 'Clinic, calm green',
    fits: 'health, clinics, labs, wellbeing, care and appointments',
    palette: { page: '~#fafcfa', surface: '#ffffff', ink: '~#16211b', muted: '~#7c8a82', accent: '~#2f8a5b', detail: '~#e8a3a3', note: 'one solid green insight card; bars pale green with a soft pink series' },
    fonts: 'Inter or Manrope; greeting 24px semibold',
    radius: 14,
    layout: 'a top nav bar with pill links (the current one outlined), a greeting row with a date picker and one dark button; a 2/3 + 1/3 grid',
    parts: [
      'KPI row of 4 small cards: label, figure, a tiny icon chip in the corner',
      '"requiring review" person cards: avatar, name, test name, date',
      'a bar chart in pale green with a soft second series, a legend of dots',
      'a recent-activity list with small status icons, and one solid green insight card with a mini gauge',
    ],
    avoid: ['bright reds outside alerts', 'gradients'],
  },
  {
    id: 'education-lavender',
    family: 'airy',
    name: 'Learning, white on lavender',
    fits: 'learning, courses, schools, coaching, design tools',
    palette: { page: '~#efeaff', surface: '#ffffff', ink: '~#16161d', muted: '~#8b8a99', accent: '~#7a6cf0', note: 'black pill buttons; one soft lavender feature card' },
    fonts: 'Poppins or Outfit; KPI figures 28px semibold',
    radius: 18,
    layout: 'a slim icon rail, a search row with the profile; a main column and a right column of a feature card and a schedule list',
    parts: [
      'KPI row of 4: label, a figure, a small green delta line, an icon in the corner',
      'a soft line chart with a light fill under it and one tooltip',
      'course cards with a 3D illustration on a soft well, title and progress line; a full-width black pill button',
      'schedule rows: a small art tile, title, time on the right',
    ],
    avoid: ['gradient backgrounds behind cards', 'more than one accent'],
  },
  {
    id: 'crm-frosted',
    family: 'airy',
    name: 'CRM, frosted light with flat tiles',
    fits: 'CRM, sales, customer and contact management',
    palette: { page: '~#eef1f4', surface: '~#ffffffcc', ink: '~#15171c', muted: '~#7d838f', accent: '~#1f5bff', note: 'tiles in flat solids from one set (blue, teal, black, yellow), never gradients' },
    fonts: 'Inter or General Sans; titles 28px semibold',
    radius: 20,
    layout: 'a top pill nav (the current link a black pill), a floating icon rail, a main grid and a right profile column',
    parts: [
      'deal tiles in flat solid colours with a figure, a short label and stacked avatars',
      'a month calendar with coloured blocks',
      'a funnel of rounded bars with muted figures',
      'a profile card with action icons and a details list',
    ],
    avoid: ['gradients', 'more than four tile colours'],
  },
  {
    id: 'wellness-soft',
    family: 'airy',
    name: 'Wellness, soft frosted panels',
    fits: 'meditation, wellness, journaling, calm consumer apps',
    palette: { page: '~#f1eef4', surface: '~#ffffffb3', ink: '~#22202a', muted: '~#8d8a96', accent: '~#e8826f', note: 'a solid pastel page, not a gradient; frosted white panels' },
    fonts: 'a soft geometric sans (Outfit, Plus Jakarta Sans); greeting 22px medium',
    radius: 24,
    layout: 'a floating rounded sidebar card, a top row of segment pills and search; loose cards of different sizes',
    parts: ['image cards with a soft pastel photo and a play button', 'a greeting card with a small orb', 'chat bubbles in frosted panels', 'list items with soft icons'],
    avoid: ['rainbow gradients', 'hard borders'],
  },
  {
    id: 'loud-night',
    family: 'night',
    name: 'Money app, black with purple and lime',
    fits: 'personal finance, crypto, analytics with a bold feel',
    palette: { page: '~#0b0b0d', surface: '~#151518', ink: '#ffffff', muted: '~#8d8d96', accent: '~#7b61ff', detail: '~#d6f36b', note: 'heatmap and bars in purple tints; lime only for one series' },
    fonts: 'Inter or Satoshi; the big figure 44px with the decimals lighter',
    radius: 18,
    layout: 'a top pill nav with the current item a white pill, a period switch on the right; a hero figure row; three cards below',
    parts: ['a big balance with lighter decimals and two pill buttons', 'bars and a dashed average line', 'an activity heatmap in tints of the accent', 'transaction rows with a coloured dot category'],
    avoid: ['glows', 'more than purple and lime'],
  },
  {
    id: 'fitness-photo',
    family: 'night',
    name: 'Fitness, dark glass over a photo',
    fits: 'fitness, sport, health tracking with a strong mood',
    palette: { page: '~#0f0f10', surface: '~#1c1c1ecc', ink: '#ffffff', muted: '~#9a9a9f', accent: '~#f6812c', detail: '~#f4c84a' },
    fonts: 'a geometric sans; figures 26-32px semibold',
    radius: 18,
    layout: 'a full-bleed dark photo behind a centred ask bar; a slim icon rail; a row of dark glass cards and a large gauge card',
    parts: ['metric cards with an icon, a tiny chart in orange or amber bars, the figure and a muted unit', 'a semicircle gauge', 'thin line charts in two tones'],
    avoid: ['neon glows', 'many colours'],
  },
];

/** How many words of a reference's "fits" line the brief uses (a word counts by its first five letters: clinic, clinics). */
export function referenceScore(ref: DesignReference, brief: string): number {
  const text = ` ${brief.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  const words = new Set(ref.fits.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4));
  return [...words].filter((w) => text.includes(` ${w.slice(0, 5)}`)).length;
}

/**
 * A family's references, and the one this project wears: the one whose "fits" line the brief matches best (a travel
 * app no longer gets the learning recipe because of a hash), and among equals the same seed always picks the same one.
 */
export function referenceFor(family: AppFamilyId, seed: string, brief = ''): DesignReference | undefined {
  const own = DESIGN_REFERENCES.filter((r) => r.family === family);
  if (!own.length) return undefined;
  const scores = own.map((r) => referenceScore(r, brief));
  const top = Math.max(...scores);
  const best = own.filter((_, i) => scores[i] === top);
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 0x01000193);
  return best[(h >>> 0) % best.length];
}

/** The recipe as design notes for the project's AGENTS.md. */
export function referenceNotes(ref: DesignReference): string {
  return [
    `- Laid out after a reference the owner chose: ${ref.name}. Build in its grammar, in this project's own colours and fonts (above), with solid colours only (never a gradient on a card, tile or chart).`,
    `- Frame: ${ref.layout}.`,
    ...ref.parts.map((part) => `- ${part}.`),
    `- Avoid: ${ref.avoid.join('; ')}.`,
  ].join('\n');
}
