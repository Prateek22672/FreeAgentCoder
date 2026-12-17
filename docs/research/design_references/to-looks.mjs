/**
 * Each reference design's look for the finished-app kits (their board, Board.jsx), from what the component catalogue
 * found in its picture: which frame, figures, charts and lists it is built from, and the details that make it itself.
 * Writes packages/core/src/design/kitLooks.ts.
 *
 *   node docs/research/design_references/to-looks.mjs          (write)
 *   node docs/research/design_references/to-looks.mjs --check  (fail if out of date)
 *
 * 16 Dec: every kit wore its design's colours, fonts and corners only, so a tuition desk given "Classroom progress"
 * (traffic-light tiles, tinted rows, sized circles) looked like every other desk: about 3 out of 10 beside its picture.
 */
import { readFile, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const catalogue = JSON.parse(await readFile(path.join(here, 'components-2026-12-15.json'), 'utf8'));
/** The designs' own notes (layout, parts, the solid stand-in for a fade), for the colours the component catalogue does not keep. */
const notes = new Map();
for (const file of ['references-2026-11-30.json', 'references-2026-12-12.json', 'references-2026-12-15.json']) {
  const list = JSON.parse(await readFile(path.join(here, file), 'utf8'));
  for (const d of Array.isArray(list) ? list : (list.designs ?? [])) notes.set(d.id, { text: `${d.layout ?? ''} ${d.solidNote ?? ''}`, parts: d.parts ?? [], chart: d.palette?.chart ?? [] });
}

const has = (canon, ...names) => names.some((n) => canon.includes(n));
const first = (canon, table) => canon.map((c) => table[c]).find(Boolean);

/** The main chart, as the board draws it: the first chart in the picture's own order that the board has. */
const CHARTS = {
  'chart-bars-stacked': 'stacked',
  'chart-area-lines': 'area',
  'chart-bars-hatched': 'hatched',
  'chart-dot-matrix': 'dots',
  'chart-bars': 'bars',
  'chart-tick-strip': 'thin',
  'chart-lollipop': 'thin',
  'chart-bars-grouped': 'bars',
  'chart-candles': 'bars',
};
/** The part of a whole: a dial, a ring or a segment bar. */
const SHARES = {
  'chart-gauge': 'gauge',
  'chart-donut': 'donut',
  'chart-rings-concentric': 'donut',
  'chart-dial-pies': 'donut',
  'chart-bar-segmented': 'segments',
  'chart-liquid-fill': 'gauge',
};

function lookOf(design) {
  const canon = design.components.map((c) => c.canon);
  const text = [design.name, design.pattern?.frame ?? '', design.pattern?.rhythm ?? '', ...(design.details ?? [])].join(' \n ').toLowerCase();
  const frame = (design.pattern?.frame ?? '').toLowerCase();
  const look = {};

  // The side menu (the owner, 16 Dec: a side menu with labels unless the person asks otherwise): a dark one where the
  // picture's rail or side panel is dark, capsules where its menu is a top bar of pills or a light rail, else a panel.
  if (has(canon, 'frame-icon-rail', 'frame-side-panel') && /\b(dark|black|charcoal|navy|ink)\b[^.;]*\b(rail|side|panel|sidebar|capsule)/.test(frame)) look.menu = 'dark';
  else if (has(canon, 'frame-top-bar', 'frame-icon-rail')) look.menu = 'pill';
  else look.menu = 'panel';

  look.head = has(canon, 'header-band') ? 'band' : has(canon, 'header-greeting') ? 'greeting' : 'title';
  if (look.head === 'band') {
    // The band's own colour where the design names one ("a deep navy header band (#2b3150)"); else it is the accent.
    const named = /band \((#[0-9a-f]{6})\)|solid [a-z ]{0,20}(#[0-9a-f]{6}) (?:header )?band/i.exec(notes.get(design.id)?.text ?? '');
    if (named) look.band = (named[1] ?? named[2]).toLowerCase();
    // Figure cards that straddle the band's lower edge, as white cards, instead of sitting inside it.
    look.over = /\b(straddl\w*|overlap\w*)\b[^.;]{0,30}\bband\b|\bkpi[^.;]{0,30}\b(straddl\w*|overlap\w*)/.test(`${design.pattern?.grid ?? ''} ${design.pattern?.rhythm ?? ''}`.toLowerCase());
  }

  // Figures: coloured blocks sized by share, one wide breakdown card, a strip, tiles with a small chart, or tiles.
  if (has(canon, 'chart-bar-segmented') && /traffic|proportional|touching|blocks?|tiles? sized/.test(text)) look.figures = 'blocks';
  else if (has(canon, 'kpi-tile-breakdown')) look.figures = 'breakdown';
  else if (has(canon, 'kpi-strip')) look.figures = 'strip';
  else if (has(canon, 'kpi-tile-chart', 'kpi-hero-chart')) look.figures = 'chart';
  else look.figures = 'tiles';

  // A band of thin ticks under the strip's figures, each figure in one of the design's own chart colours (Financia's
  // category band, its most striking part). White and near-black chart colours are left out: they vanish on the page.
  if (look.figures === 'strip' && has(canon, 'chart-tick-strip')) {
    const light = (hex) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const colours = (notes.get(design.id)?.chart ?? []).filter((hex) => /^#[0-9a-f]{6}$/i.test(hex) && light(hex) > 0.08 && light(hex) < 0.85).map((hex) => hex.toLowerCase());
    if (colours.length >= 2) look.ticks = colours.slice(0, 4);
  }
  // The main chart; where the tick band is drawn under the figures, the picture's next chart (Financia's dot matrix).
  look.chart = first(look.ticks ? canon.filter((c) => c !== 'chart-tick-strip') : canon, CHARTS) ?? (has(canon, 'kpi-hero-chart', 'kpi-tile-chart') ? 'area' : 'bars');
  look.share = first(canon, SHARES) ?? 'segments';
  if (look.share === 'gauge' && /segment/.test(text)) look.gaugeStyle = 'segments';

  // The main list: rows tinted by their state, a table, cards, or plain rows with avatars.
  if (has(canon, 'table-tile-rows')) look.list = 'tinted';
  else if (has(canon, 'table-rows', 'table-toolbar', 'table-sparkline')) look.list = 'table';
  else if (has(canon, 'progress-item-card', 'media-item-card', 'list-mini-cards', 'list-incident-cards', 'board-task-card', 'list-folder-tiles')) look.list = 'cards';
  else look.list = 'lines';

  // What leads the page: a design with no chart whose table or cards carry it (Orbix's ledger) puts the list first,
  // full width; the rest lead with their charts.
  const charted = first(canon, CHARTS) || first(canon, SHARES) || has(canon, 'kpi-hero-chart', 'kpi-tile-chart', 'chart-bar-segmented');
  look.lead = (!charted && look.list !== 'lines') || /\b(table|ledger) (dominates|leads)|dominant table/.test(text) ? 'list' : 'charts';
  // A month calendar beside the lists, where the picture has one (Intelly, Profile and projects).
  if (has(canon, 'calendar-month')) look.calendar = 'month';
  // Figure tiles in the design's own soft colours, where the picture's tiles or cards are pastel (Intelly, Vet).
  look.tint = /(pastel|tinted|coloured|colored|soft[- ]colou?red)[^.;]{0,30}\b(tiles?|cards?|kpi)/.test([design.name, design.pattern?.rhythm ?? '', design.pattern?.grid ?? '', ...(design.details ?? [])].join(' ').toLowerCase());
  // The tiles' own solid colours, where the notes name them ("Pastel stat tile: solid fill (#eac856 yellow, #deaed2
  // pink, #93a23a olive, #b0bfdc periwinkle)"): drawn as they are, not softened into the card.
  const tileNote = (notes.get(design.id)?.parts ?? []).find((p) => /^[^:]*\b(tiles?|kpi|stat)\b[^:]*:[^.]*\bsolid fill\b/i.test(p));
  const tiles = tileNote ? [...(/solid fill \(([^)]*)\)/i.exec(tileNote)?.[1] ?? '').matchAll(/#[0-9a-f]{6}/gi)].map((m) => m[0].toLowerCase()) : [];
  if (tiles.length >= 2) {
    look.tint = true;
    look.tiles = tiles;
  }
  // Round icons on the figure tiles, where the picture's tiles carry them.
  look.icons = has(canon, 'kpi-tile-icon') || /(icon (chip|circle|badge|square|tile|disc)s?|round(ed)? icons?|circled icons?)[^.;]*\b(kpi|tile|card|figure|stat)/.test(text) || /\b(kpi|tile|stat|summary) (cards?|tiles?) (with|carry|carrying) (an? )?(small )?(round |circular )?icons?/.test(text);

  look.labels = /upper ?case|all caps|caps labels|small caps|tracked/.test(text) ? 'caps' : 'plain';
  look.figure = /regular[- ]weight|light[- ]weight|thin figures|light figures/.test(text) ? 'regular' : /very large|huge|oversized|display (title|figure)|giant/.test(text) ? 'display' : 'bold';
  look.surface = /no borders|tone only|by tone|borderless|no shadows/.test(text) ? 'tone' : /\bshadow/.test(text) && !/no shadow/.test(text) ? 'shadow' : 'line';
  // Status pills: soft tints unless the picture's own status pills are outlined or solid ("outlined pill selects" in
  // Orbix's rows are controls, its status pills are pastel).
  look.pills = /(pastel|soft|tinted|light) (status )?(pills?|chips?|badges?)/.test(text)
    ? 'soft'
    : /outlined (status )?pills?|outline pills?|pill outlines?|outlined (status|chip)/.test(text)
      ? 'outline'
      : /(solid|filled|black) (status )?pills?/.test(text)
        ? 'solid'
        : 'soft';
  return look;
}

// What the picture shows but the catalogue's words missed, checked by eye against the picture (16 Dec).
const SEEN = {
  'orbix-white-ledger': { icons: true },
};

const looks = Object.fromEntries(catalogue.designs.filter((d) => d.kind === 'dashboard').map((d) => [d.id, { ...lookOf(d), ...SEEN[d.id] }]));

const output = `/* Generated by docs/research/design_references/to-looks.mjs from components-2026-12-15.json. Do not edit by hand. */

/**
 * How a finished-app kit's board (starters/shop-desk/src/desk/board/Board.jsx) is laid out for each reference
 * dashboard: its menu, header, figures, charts, list and the small details (labels, figures, cards, pills), from the
 * components the catalogue found in the picture. Kits write it into config.js as DESK.look.
 */
export interface KitLook {
  menu: 'panel' | 'pill' | 'dark';
  head: 'title' | 'greeting' | 'band';
  /** The band's own colour, where the design names one (else the accent). */
  band?: string;
  /** The figure cards straddle the band's lower edge. */
  over?: boolean;
  figures: 'tiles' | 'chart' | 'strip' | 'breakdown' | 'blocks';
  chart: 'area' | 'hatched' | 'bars' | 'thin' | 'stacked' | 'dots';
  share: 'gauge' | 'segments' | 'donut';
  gaugeStyle?: 'segments';
  list: 'lines' | 'table' | 'tinted' | 'cards';
  lead: 'charts' | 'list';
  /** A month calendar beside the lists, where the design has one. */
  calendar?: 'month';
  icons: boolean;
  tint: boolean;
  /** The tiles' own solid colours, where the design names them. */
  tiles?: string[];
  /** A band of thin ticks under each strip figure, its last days as their heights, in these solid colours. */
  ticks?: string[];
  labels: 'plain' | 'caps';
  figure: 'bold' | 'regular' | 'display';
  surface: 'line' | 'tone' | 'shadow';
  pills: 'soft' | 'outline' | 'solid';
}

export const KIT_LOOKS: Record<string, KitLook> = ${JSON.stringify(looks, null, 2)};
`;

const target = path.join(root, 'packages', 'core', 'src', 'design', 'kitLooks.ts');
if (process.argv.includes('--check')) {
  const current = await readFile(target, 'utf8').catch(() => '');
  if (current.replace(/\r\n/g, '\n') !== output) {
    console.error('kitLooks.ts is out of date: run node docs/research/design_references/to-looks.mjs');
    process.exit(1);
  }
  console.log('kitLooks.ts is up to date');
} else {
  await writeFile(target, output);
  const count = (key) => Object.values(looks).reduce((n, l) => ((n[l[key]] = (n[l[key]] ?? 0) + 1), n), {});
  console.log(`wrote kitLooks.ts: ${Object.keys(looks).length} looks`);
  for (const key of ['menu', 'head', 'figures', 'chart', 'share', 'list', 'lead', 'icons', 'tint', 'labels', 'figure', 'surface', 'pills']) console.log(key, JSON.stringify(count(key)));
}
