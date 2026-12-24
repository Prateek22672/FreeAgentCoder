import { contrast, hexOklch, readable } from './color';
import { fontHas, fontHrefs } from './fonts';
import { dnaFor, type DesignDna } from './designDna';
import { pickNav } from './deskFrame';
import { DESIGN_LABELS, readBrief } from './director';
import { dashboardThemeFor } from './referenceScheme';
import { REFERENCE_THEMES, type ThemeReference } from './referenceThemes';

/**
 * The design an app that already exists is given when its styling is bare (14 Dec 2026). Upgrading a shop app, the
 * agent wrote 1,281 lines of CSS by hand for 4M tokens, and the side menu it wrote could not be reached on a laptop.
 * The reference designs only dressed new projects. This is one plain stylesheet, with no build step or library: the
 * fonts, colours and shape of a reference design (its menu, figure tiles, cards and buttons: designDna.ts), in the
 * colour the person named when they named one, every ordinary element styled, and a menu that becomes a bottom tab bar
 * on a phone by itself.
 */

/** Colour words a brief may name, and the shade each means as a button colour. */
const NAMED: [words: string, name: string, hex: string][] = [
  ['royal[\\s-]?blue', 'royal blue', '#2347C5'],
  ['navy(?:[\\s-]?blue)?', 'navy', '#1F2F63'],
  ['sky[\\s-]?blue', 'sky blue', '#0369A1'],
  ['teal', 'teal', '#0F6E66'],
  ['emerald|forest[\\s-]green|dark[\\s-]green', 'deep green', '#146C43'],
  ['maroon|burgundy|wine[\\s-]red', 'maroon', '#7A1E33'],
  ['blue', 'blue', '#1F5FD1'],
  ['green', 'green', '#1B7A43'],
  ['red', 'red', '#B4232A'],
  ['pink', 'pink', '#B8246B'],
  ['purple|violet', 'purple', '#5B39B5'],
  ['orange', 'orange', '#B4510F'],
  ['yellow|gold(?:en)?', 'gold', '#E5B700'],
  ['brown', 'brown', '#7A4A24'],
  ['black', 'black', '#17181C'],
];

/** Words that make a colour word about the look ("royal blue and white", "a green theme"), not about the goods. */
const ABOUT_LOOK = /\b(?:colou?rs?|colou?red|theme|look|accent|palette|style|styled|design|ui|buttons?|background|and white|white and)\b/i;

/** The colour the person asked the app to wear, when they named one: a hex code, or a colour word said about the look. */
export function namedColour(brief: string): { name: string; hex: string } | undefined {
  const hex = /#([0-9a-f]{6})\b/i.exec(brief)?.[0];
  if (hex) return { name: hex, hex };
  for (const [words, name, shade] of NAMED) {
    const found = new RegExp(`\\b(?:${words})\\b`, 'i').exec(brief);
    if (!found) continue;
    // The words around it, up to the end of its sentence on each side.
    const before = brief.slice(Math.max(0, found.index - 50), found.index).split(/[.!?\n]/).pop() ?? '';
    const after = brief.slice(found.index, found.index + found[0].length + 30).split(/[.!?\n]/)[0] ?? '';
    if (ABOUT_LOOK.test(`${before} ${after}`)) return { name, hex: shade };
  }
  return undefined;
}

export interface UpgradeDesign {
  css: string;
  /** The reference design it wears, by name. */
  theme: string;
  themeId: string;
  /** The colour taken from the request, when it named one. */
  colour?: string;
  /** Why this design, in a few words from the request and the design's labels: "suits education; feels calm, clean". */
  why: string;
}

/** Why a reference suits a request: the kinds of product and the feel they share (director.ts's labels). */
export function whyDesign(brief: string, id: string, named = false): string {
  if (named) return 'the design asked for';
  const profile = readBrief(brief);
  const label = DESIGN_LABELS[id];
  const domains = Object.keys(profile.domains).filter((d) => label?.domains.includes(d as never));
  const moods = Object.keys(profile.moods).filter((m) => label?.moods.includes(m as never));
  return [domains.length ? `suits ${domains.join(' and ')}` : label?.domains.includes('general') ? 'suits any kind of business' : '', moods.length ? `feels ${moods.slice(0, 3).join(', ')}` : ''].filter(Boolean).join('; ') || 'a good fit for a working desk';
}

/** `from` moved toward `to` (sRGB) by the least step that stands apart from `from` by `min` contrast. */
function apart(from: string, to: string, min: number): string {
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  if (!/^#[0-9a-f]{6}$/i.test(from) || !/^#[0-9a-f]{6}$/i.test(to)) return from;
  const [a, b] = [rgb(from), rgb(to)];
  let out = from;
  for (let t = 0.01; t <= 0.5 && contrast(out, from) < min; t += 0.01) {
    out = `#${a.map((c, i) => Math.round(c + (b[i]! - c) * t).toString(16).padStart(2, '0')).join('')}`;
  }
  return out;
}

/** Grounds that suit any accent colour, for a brief that names its own. */
const NEUTRAL = {
  light: { page: '#F4F5F8', surface: '#FFFFFF', surface2: '#ECEEF3', ink: '#14161C', muted: '#5B6070', line: '#E2E4EA', positive: '#167047', warning: '#8A5A00', negative: '#B3261E' },
  dark: { page: '#111216', surface: '#1A1C22', surface2: '#242730', ink: '#F2F3F6', muted: '#A4A9B6', line: '#2D303A', positive: '#5FD39A', warning: '#E6B85C', negative: '#FF8A80' },
};

/**
 * The stylesheet for an existing app, from what the person asked and the project's name. `design` wears one reference
 * by its id instead of choosing (the kit lab and its tests render the same app in each design).
 */
export function upgradeDesign(brief: string, seed: string, design?: string): UpgradeDesign {
  const colour = namedColour(brief);
  const ref: ThemeReference = (design && REFERENCE_THEMES.find((r) => r.id === design)) || dashboardThemeFor(brief, seed);
  const dark = colour ? /\bdark\b/i.test(brief) : ref.mode === 'dark';
  const p = colour ? { ...ref.palette, ...NEUTRAL[dark ? 'dark' : 'light'], accent: colour.hex, onAccent: '#FFFFFF' } : ref.palette;
  // A dark design's cards measured off a photo can sit on the page's own colour (Financia: #181818 on #161616), so they
  // vanish: lifted toward the ink only until they show as cards, as they do in the picture (16 Dec).
  const flat = dark && contrast(p.surface, p.page) < 1.06;
  const surface = flat ? apart(p.page, p.ink, 1.12) : p.surface;
  const surface2 = flat ? apart(surface, p.ink, 1.08) : p.surface2;
  const line = flat ? apart(surface, p.ink, 1.22) : p.line;
  const against = dark ? '#FFFFFF' : '#000000';
  const worst = (list: string[]) => list.reduce((a, b) => (contrast(b, against) < contrast(a, against) ? b : a));
  const ground = worst([p.page, surface, surface2]);
  // Kept as measured when it reads; moved in lightness only as far as it must.
  const keep = (hex: string, min: number, on = ground) => (contrast(hex, on) >= min ? hex : readable(hexOklch(hex), on, min));

  let accent = p.accent;
  let onAccent = p.onAccent;
  if (contrast(accent, onAccent) < 4.5) {
    onAccent = contrast(accent, '#FFFFFF') >= contrast(accent, '#111111') ? '#FFFFFF' : '#111111';
    if (contrast(accent, onAccent) < 4.5) accent = readable(hexOklch(accent), onAccent, 4.5);
  }

  const heading = fontHas(ref.fonts.heading, { weights: [600, 700] }) ? ref.fonts.heading : 'Inter';
  const body = fontHas(ref.fonts.body, { weights: [400, 600] }) ? ref.fonts.body : 'Inter';
  const hrefs = fontHrefs(
    heading === body
      ? [{ name: body, weights: [400, 600, 700] }]
      : [
          { name: heading, weights: [600, 700] },
          { name: body, weights: [400, 600] },
        ],
  );
  // The design's shape, with its menu where the person works best with it: at the side unless they asked otherwise.
  const nav = pickNav(brief);
  const dna = { ...dnaFor(ref), frame: nav === 'sidebar' ? ('side' as const) : nav === 'rail' ? ('rail' as const) : ('top' as const) };
  const radius = Math.max(4, Math.min(20, Math.round(ref.radius.card)));
  const control = { pill: 999, rounded: 12, square: 6 }[dna.buttons];
  const chart = [accent, ...ref.palette.chart.filter((c) => c.toLowerCase() !== accent.toLowerCase())];
  const shadow = !ref.shadow || ref.shadow === 'none' || /[^0-9a-z .,()#%/-]/i.test(ref.shadow) ? 'none' : ref.shadow;

  const tokens = [
    ['page', p.page],
    ['surface', surface],
    ['surface-2', surface2],
    ['ink', keep(p.ink, 7)],
    ['muted', keep(p.muted, 4.5)],
    ['line', line],
    ['field-line', keep(line, 3, surface)],
    ['accent', accent],
    ['on-accent', onAccent],
    ['accent-text', keep(accent, 4.6)],
    ['good', keep(p.positive, 4.5)],
    ['warn', keep(p.warning ?? '#8A5A00', 4.5)],
    ['bad', keep(p.negative, 4.5)],
    ['radius', `${radius}px`],
    ['radius-control', `${control}px`],
    ['radius-box', `${Math.min(control, 14)}px`],
    ['shadow', shadow],
    ['c1', chart[0]!],
    ['c2', chart[1] ?? accent],
    ['c3', chart[2] ?? p.positive],
    ['c4', chart[3] ?? p.warning ?? accent],
    // The design's further colours, for pastel tiles: Intelly's olive and periwinkle came fifth and sixth, so its tiles
    // showed only pink and yellow (16 Dec).
    ['c5', chart[4] ?? chart[1] ?? accent],
    ['c6', chart[5] ?? chart[2] ?? accent],
    // How much of a chart colour a quiet bar keeps: more on a dark page, where a third of it is nearly black.
    ['bar-mix', dark ? '62%' : '34%'],
    ['font-head', `"${heading}", system-ui, sans-serif`],
    ['font', `"${body}", system-ui, sans-serif`],
  ];

  const css = `${hrefs.map((href) => `@import url('${href}');`).join('\n')}

/* The app's design: ${ref.name}${colour ? `, in ${colour.name}` : ''}. Change the colours and fonts here, in one place. */
:root {
${tokens.map(([name, value]) => `  --${name}: ${value};`).join('\n')}
  --accent-soft: color-mix(in srgb, var(--accent) 12%, var(--surface));
  color-scheme: ${dark ? 'dark' : 'light'};
}
${RULES}${shape(dna)}`;

  return { css, theme: ref.name, themeId: ref.id, why: whyDesign(brief, ref.id, !!design && ref.id === design), ...(colour ? { colour: colour.name } : {}) };
}

const RULES = `
*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
/* One type scale for every design, with ceilings (16 Dec: bold everywhere and 43-54px figures read as clumsy, not premium). */
body { margin: 0; background: var(--page); color: var(--ink); font: 14px/1.5 var(--font); }
h1, h2, h3 { font-family: var(--font-head); font-weight: 600; line-height: 1.2; margin: 0 0 8px; }
h1 { font-size: 24px; letter-spacing: -0.02em; }
h2 { font-size: 16px; }
h3 { font-size: 14px; }
strong, b { font-weight: 600; }
p { margin: 0 0 8px; }
a { color: var(--accent-text); }
img, svg { max-width: 100%; }
small, .muted { color: var(--muted); }

button, .btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 38px; padding: 8px 14px;
  font: 500 14px/1.2 var(--font); color: var(--ink); background: var(--surface); border: 1px solid var(--field-line);
  border-radius: var(--radius-control); cursor: pointer; text-decoration: none;
}
button:hover, .btn:hover { border-color: var(--accent); }
button:disabled { opacity: 0.5; cursor: default; }
button.primary, .btn.primary, button[type="submit"] { font-weight: 600; background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
button.quiet { background: transparent; border-color: transparent; }
button.danger, .btn.danger { color: var(--bad); }

input, select, textarea {
  width: 100%; max-width: 100%; min-height: 38px; padding: 8px 10px; font: 400 14px/1.3 var(--font); color: var(--ink);
  background: var(--surface); border: 1px solid var(--field-line); border-radius: var(--radius-box);
}
input[type="checkbox"], input[type="radio"] { width: auto; min-height: 0; accent-color: var(--accent); }
textarea { min-height: 88px; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
label { display: grid; gap: 4px; font-size: 13px; font-weight: 500; color: var(--muted); }

table { width: 100%; border-collapse: collapse; font-size: 14px; }
th { padding: 8px 10px; text-align: left; font-size: 12px; font-weight: 600; color: var(--muted); border-bottom: 1px solid var(--line); }
td { padding: 10px; border-bottom: 1px solid var(--line); vertical-align: middle; }
tr:last-child td { border-bottom: 0; }
td input, td select { min-width: 72px; }

/* The frame: a side menu on a wide screen, a tab bar along the bottom on a phone. */
.app { display: grid; grid-template-columns: 244px minmax(0, 1fr); min-height: 100vh; min-height: 100dvh; }
.side {
  position: sticky; top: 0; height: 100vh; height: 100dvh; display: flex; flex-direction: column; gap: 4px;
  padding: 20px 12px; overflow-y: auto; background: var(--surface); border-right: 1px solid var(--line);
}
.side ul, .side nav { display: contents; }
.side li { display: contents; }
.brand { display: flex; align-items: center; gap: 8px; padding: 0 10px 16px; font: 600 15px/1.3 var(--font-head); }
.side a, .side button {
  display: flex; align-items: center; justify-content: flex-start; gap: 10px; min-height: 40px; padding: 9px 10px;
  font: 500 14px/1.2 var(--font); color: var(--muted); background: transparent; border: 0;
  border-radius: var(--radius-box); text-decoration: none;
}
.side a:hover, .side button:hover { background: var(--surface-2); color: var(--ink); }
.side a.active, .side a[aria-current="page"], .side button.active, .side button[aria-current="page"] { font-weight: 600; background: var(--accent); color: var(--on-accent); }
.main { display: flex; flex-direction: column; gap: 18px; min-width: 0; padding: 24px 28px 40px; }
.head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 12px; }
.head p { margin: 0; color: var(--muted); }
/* The models often wrap a screen in a box of its own; its blocks are then spaced as if they were not wrapped. */
.main > div:only-child:not(:where(.card, .stat, .stats, .split, .grid, .list, .stack, .fields, .actions, .empty, .note, .overlay)) { display: contents; }

/* Parts */
.card, .stat {
  min-width: 0; padding: 18px; overflow-x: auto; background: var(--surface); border: 1px solid var(--line);
  border-radius: var(--radius); box-shadow: var(--shadow);
}
.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 14px; }
.stat span { display: block; font-size: 13px; color: var(--muted); }
.stat strong { display: block; font: 600 24px/1.2 var(--font-head); }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 14px; }
/* A button holding two lines (an item and its price) is a tile, not one run of centred words. */
.grid > button, .grid > .btn, button:has(> br) { flex-direction: column; align-items: flex-start; justify-content: center; gap: 2px; padding: 12px 14px; text-align: left; }
.grid > button > br, .grid > .btn > br, button:has(> br) > br { display: none; }
.grid > button.quiet, button.quiet:has(> br) { background: var(--surface); border-color: var(--line); }
.grid > button.quiet:hover, button.quiet:has(> br):hover { border-color: var(--accent); }
.split { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); align-items: start; gap: 14px; }
.stack { display: flex; flex-direction: column; gap: 14px; }
.list { margin: 0; padding: 0; list-style: none; }
.list > *, .row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--line); }
.list > *:last-child, .row:last-child { border-bottom: 0; }
.row > .grow, .list > * > .grow { flex: 1; min-width: 0; }
.fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; }
.total { display: flex; justify-content: space-between; gap: 12px; padding: 12px 0; font: 600 18px/1.3 var(--font-head); }
.badge { display: inline-block; padding: 2px 8px; font-size: 12px; font-weight: 600; border-radius: 999px; background: var(--accent-soft); color: var(--accent-text); }
.badge.good { background: color-mix(in srgb, var(--good) 14%, var(--surface)); color: var(--good); }
.badge.warn { background: color-mix(in srgb, var(--warn) 14%, var(--surface)); color: var(--warn); }
.badge.bad { background: color-mix(in srgb, var(--bad) 14%, var(--surface)); color: var(--bad); }
.note { padding: 10px 12px; background: var(--accent-soft); border-radius: var(--radius-box); }
.empty { padding: 28px 12px; text-align: center; color: var(--muted); }
.overlay { position: fixed; inset: 0; z-index: 40; display: grid; place-items: center; padding: 16px; background: rgba(10, 12, 20, 0.5); }
.dialog { width: min(520px, 100%); max-height: 90vh; overflow: auto; padding: 20px; background: var(--surface); border-radius: var(--radius); }

@media (max-width: 760px) {
  .app { grid-template-columns: minmax(0, 1fr); grid-auto-rows: min-content; }
  .side {
    position: fixed; top: auto; bottom: 0; left: 0; right: 0; z-index: 30; height: auto; flex-direction: row; gap: 2px;
    padding: 6px 4px calc(6px + env(safe-area-inset-bottom, 0px)); overflow-x: auto; border-right: 0; border-top: 1px solid var(--line);
  }
  .brand { display: none; }
  .side a, .side button { flex: 1 0 auto; flex-direction: column; justify-content: center; gap: 2px; padding: 6px 8px; font-size: 11px; }
  .main { padding: 16px 14px 92px; }
  .split { grid-template-columns: minmax(0, 1fr); }
  h1 { font-size: 22px; }
  /* 16px fields on a phone, so iOS does not zoom into one when it is tapped. */
  input, select, textarea { font-size: 16px; }
}
@media print {
  .side, button, .btn { display: none; }
  .app { display: block; }
  body { background: #fff; color: #000; }
}
`;

const CURRENT = '.side a.active, .side a[aria-current="page"], .side button.active, .side button[aria-current="page"]';
const wide = (rules: string) => `@media (min-width: 761px) {\n${rules}\n}`;

/** What makes this design's screens its own: where the menu is, how the figures, cards and titles look. */
function shape(dna: DesignDna): string {
  const out: string[] = [];
  if (dna.cards === 'line') out.push('.card, .stat { box-shadow: none; }');
  if (dna.cards === 'lift') out.push('.card, .stat { border-color: transparent; box-shadow: 0 1px 2px rgba(15, 18, 30, 0.06), 0 12px 28px -16px rgba(15, 18, 30, 0.22); }');
  if (dna.cards === 'fill') out.push('.card, .stat { border-color: transparent; box-shadow: none; }');

  if (dna.tiles === 'chip') out.push('.stat span::before { content: ""; display: inline-block; width: 10px; height: 10px; margin-right: 8px; border-radius: 3px; background: var(--c1); }\n.stat:nth-child(4n+2) span::before { background: var(--c2); }\n.stat:nth-child(4n+3) span::before { background: var(--c3); }\n.stat:nth-child(4n+4) span::before { background: var(--c4); }');
  if (dna.tiles === 'inline') out.push('.stat { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; border-left: 4px solid var(--accent); }');
  if (dna.tiles === 'figure') out.push('.stat { display: flex; flex-direction: column; gap: 6px; }\n.stat strong { order: -1; font-size: 30px; line-height: 1; }');
  if (dna.tiles === 'tint') out.push([1, 2, 3, 4].map((n) => `.stat:nth-child(4n+${n}) { border-color: transparent; background: color-mix(in srgb, var(--c${n}) 20%, var(--surface)); }`).join('\n'));
  if (dna.tiles === 'lead') out.push('.stat:first-child { border-color: transparent; background: var(--accent); }\n.stat:first-child span, .stat:first-child strong { color: var(--on-accent); }');
  if (dna.tiles === 'strip') out.push('.stats { gap: 0; row-gap: 16px; }\n.stat { padding: 4px 20px; background: transparent; border: 0; border-left: 1px solid var(--line); border-radius: 0; box-shadow: none; }\n.stat:first-child { padding-left: 0; border-left: 0; }\n.stat strong { margin-top: 6px; font-size: 30px; line-height: 1; }');

  if (dna.title === 'large') out.push('.head h1 { font-size: clamp(26px, 2.4vw, 30px); }');
  if (dna.darkSide) out.push('.side { --page: #15161b; --surface: #15161b; --surface-2: #262933; --ink: #f5f6f8; --muted: #a7abb7; --line: #2b2e38; --accent-soft: #2a2d38; --accent-text: #ffffff; color: var(--ink); }');
  if (dna.active === 'tint') out.push(`${CURRENT} { background: var(--accent-soft); color: var(--accent-text); }`);
  if (dna.active === 'ink') out.push(`${CURRENT} { background: var(--ink); color: var(--page); }`);

  if (dna.shell) {
    out.push(wide('body { padding: 16px; background: color-mix(in srgb, var(--accent) 22%, var(--surface-2)); }\n.app { min-height: calc(100vh - 32px); min-height: calc(100dvh - 32px); overflow: clip; background: var(--page); border-radius: 28px; box-shadow: 0 30px 60px -36px rgba(10, 12, 20, 0.45); }'));
    if (dna.frame !== 'top') out.push(wide('.side { top: 16px; height: calc(100vh - 32px); height: calc(100dvh - 32px); }'));
  }
  if (dna.frame === 'top') {
    out.push(wide('.app { grid-template-columns: minmax(0, 1fr); grid-auto-rows: min-content; align-content: start; }\n.side { z-index: 20; height: auto; flex-direction: row; align-items: center; padding: 12px 28px; border-right: 0; border-bottom: 1px solid var(--line); overflow-x: auto; }\n.brand { padding: 0 24px 0 0; white-space: nowrap; }\n.side a, .side button { min-height: 36px; padding: 8px 16px; white-space: nowrap; border-radius: 999px; }\n.main { width: 100%; max-width: 1240px; margin: 0 auto; }\n.side-label, .side-foot, .brand-text small { display: none; }'));
  }
  if (dna.frame === 'rail') {
    out.push(wide('.app { grid-template-columns: 96px minmax(0, 1fr); }\n.side { gap: 6px; padding: 16px 8px; }\n.brand { flex-direction: column; padding: 0 0 14px; font-size: 12px; text-align: center; overflow-wrap: anywhere; }\n.side a, .side button { flex-direction: column; justify-content: center; gap: 4px; padding: 10px 4px; font-size: 11px; text-align: center; }\n.side-label, .side-foot, .brand-text small, .side-count { display: none; }\n.brand-text strong { font-size: 12px; }'));
  }
  return `\n/* The shape of the design: its menu, figures, cards and titles. */\n${out.join('\n')}\n`;
}

/** How to write the pages so they wear it, told to the model once, by the tool that wrote it. */
export const UPGRADE_CLASSES = `Every plain element (button, input, select, textarea, table, h1-h3, label) is already styled. Lay the app out with these classes and write no CSS of your own for them:
<div className="app">
  <nav className="side"><div className="brand">Name</div> one NavLink or button per screen (icon then text; class "active" on the open one) </nav>
  <main className="main">
    <header className="head"><div><h1>Screen</h1><p>one line</p></div><button className="primary">Main action</button></header>
    <div className="stats"><div className="stat"><span>Label</span><strong>Value</strong></div></div>
    <div className="split"><section className="card">…</section><aside className="card">…</aside></div>
  </main>
</div>
The menu turns into a bottom tab bar on a phone by itself: write no menu button, drawer or media query for it.
Also: card, grid, stack, list (rows) or row (with "grow" on the middle part), fields (a form), actions (a row of buttons), total, badge (good, warn, bad), note, empty, overlay + dialog, button classes primary, quiet, danger.`;
