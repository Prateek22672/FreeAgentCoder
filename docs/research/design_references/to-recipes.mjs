// Turns each dashboard design's layout in the component catalogue (components-2026-12-15.json) into a recipe the
// first screen is built from: how the page opens (a band, a greeting or a title), rows of parts with their widths, and
// a side column when the design has one. Every catalogue part maps to one of the kit's coded parts (SLOT below); parts
// with no coded match yet fall back to the nearest kind, and frames and controls are left to the frame and the pages.
//   node docs/research/design_references/to-recipes.mjs   writes packages/core/src/design/designRecipes.ts
import { readFileSync, writeFileSync } from 'node:fs';

const here = new URL('.', import.meta.url);
const catalogue = JSON.parse(readFileSync(new URL('components-2026-12-15.json', here), 'utf8'));

/** Catalogue part (canonical id) → the coded part that stands in for it. null: not a part of the page body. */
const SLOT = {
  'kpi-hero-chart': 'hero', 'kpi-balance-actions': 'hero', 'kpi-nested-panels': 'hero', 'kpi-float-card': 'hero',
  'kpi-tile': 'tile', 'kpi-strip': 'tiles', 'kpi-stat-tabs': 'tiles', 'kpi-illustrated': 'tile', 'kpi-countdown': 'tile', 'kpi-rating': 'tile',
  'media-photo-stat': 'tile', 'media-item-card': 'tile', 'media-payment-cards': 'tile', 'profile-entity-stats': 'tile', 'media-photo-framed': 'tile',
  'kpi-tile-chart': 'tile-chart', 'kpi-tile-breakdown': 'tile-share',
  'chart-area-lines': 'area', 'chart-candles': 'area', 'chart-range-marker': 'area',
  'chart-bars': 'bars', 'chart-bars-grouped': 'bars', 'chart-bars-stacked': 'bars', 'chart-lollipop': 'bars', 'chart-funnel': 'bars',
  'chart-bars-hatched': 'bars-hatched', 'chart-tick-strip': 'bars-thin',
  'chart-dot-matrix': 'dots', 'chart-heatmap': 'dots', 'grid-status-cells': 'dots',
  'chart-gauge': 'gauge', 'chart-clock-dial': 'gauge', 'chart-dial-pies': 'gauge', 'chart-liquid-fill': 'gauge',
  'chart-donut': 'donut', 'chart-rings-concentric': 'donut', 'chart-radar': 'donut',
  'chart-rings-row': 'rings',
  'chart-bar-segmented': 'segments', 'progress-bar-card': 'segments',
  'progress-item-card': 'progress', 'list-folder-tiles': 'progress',
  'table-rows': 'table', 'table-toolbar': 'table', 'table-sparkline': 'table', 'table-tile-rows': 'table',
  'list-avatar-rows': 'people', 'list-thumb-rows': 'people', 'list-avatar-unread': 'people', 'list-inbox-cards': 'people', 'profile-card': 'people',
  'list-incident-cards': 'people', 'list-mini-cards': 'people', 'list-icon-rows': 'people', 'list-activity-feed': 'people', 'quote-cards': 'people', 'list-accordion': 'people',
  'list-ranked': 'ranked', 'list-chip-cloud': 'ranked', 'list-chip-strip': 'ranked',
  'list-tasks': 'tasks', 'list-checklist': 'tasks', 'board-task-card': 'tasks', 'list-numbered-steps': 'tasks',
  'calendar-month': 'calendar', 'calendar-day-timeline': 'calendar', 'calendar-next-event': 'calendar', 'list-date-rows': 'calendar', 'list-timeline-strip': 'calendar', 'board-resource-timeline': 'calendar',
  'assistant-prompt-card': 'shortcuts', 'assistant-chat': 'shortcuts', 'assistant-insight-note': 'shortcuts', 'control-quick-actions': 'shortcuts', 'control-tiles': 'shortcuts',
  'promo-upgrade-card': 'notice', 'promo-notice': 'notice', 'promo-lock-overlay': 'notice',
  'map-status-pins': 'latest', 'map-route-line': 'latest', 'map-world': 'latest', 'detail-map-popover': null, 'detail-key-value': 'latest', 'detail-record-panel': 'latest',
  'detail-hero-diagram': 'latest', 'media-hero-cutout': 'latest', 'media-product-callouts': 'latest', 'profile-photo-card': 'latest', 'board-kanban': 'latest',
};
const TOP = { 'header-band': 'band', 'header-greeting': 'greeting' };

/** A part's variant, read from the name the design gave it (a segmented gauge, a target line, hatched bars). */
function variant(slot, name, details) {
  if (slot === 'gauge') return /segment/.test(name) ? 'gauge:segments' : /arc|semi|half/.test(name) ? 'gauge:arc' : 'gauge';
  if (slot === 'area') return /target|forecast/.test(name) || /forecast|target/i.test(details) ? 'area:target' : /pill/i.test(details) ? 'area:ends' : 'area';
  if (slot === 'bars' && /hatch|stripe/.test(name)) return 'bars-hatched';
  if (slot === 'segments' && /tick/.test(name + details)) return 'segments:ticks';
  return slot;
}

const recipes = {};
const report = [];
for (const design of catalogue.designs.filter((d) => d.kind === 'dashboard')) {
  const canonOf = Object.fromEntries(design.components.map((c) => [c.name, c.canon]));
  const details = design.details.join('; ');
  // How the page opens, from the design's parts (a band can be named outside the grid's brackets).
  const canons = design.components.map((c) => c.canon);
  let top = canons.includes('header-band') ? 'band' : canons.includes('header-greeting') ? 'greeting' : 'title';
  const rows = [];
  const side = [];
  const unknown = [];
  // Areas: the page, then a right panel or column (after ';'); rows inside an area are split by ' / '.
  for (const area of design.pattern.grid.split(/;\s*/)) {
    if (/^\s*floating/i.test(area)) continue;
    const isSide = /^\s*(?:right|side)\b/i.test(area);
    for (const row of area.split(/\s+\/\s+/)) {
      const cols = [];
      for (const [, token] of row.matchAll(/\[([^\]]+)\]/g)) {
        const name = token.match(/^[a-z0-9-]+/)?.[0] ?? '';
        const canon = canonOf[name] ?? name;
        if (canon.startsWith('header-') || canon.startsWith('frame-')) {
          if (TOP[canon] && top === 'title') top = TOP[canon];
          continue;
        }
        const slot = SLOT[canon];
        if (slot === undefined) {
          if (!canon.startsWith('control-')) unknown.push(canon);
          continue;
        }
        if (slot === null) continue;
        // "a over b": two parts stacked in one column.
        const under = token.match(/\bover ([a-z0-9-]+)/)?.[1];
        const underSlot = under ? SLOT[canonOf[under] ?? under] : undefined;
        const count = Number(token.match(/\bx(\d)\b/)?.[1] ?? (/2x2/.test(token) ? 4 : 1));
        const fr = Number(token.match(/([\d.]+)fr/)?.[1] ?? (token.match(/(\d+)%/) ? Number(token.match(/(\d+)%/)[1]) / 50 : 1));
        let part = variant(slot, name, details);
        if ((part === 'tile' || part === 'tile-chart') && count > 1) part = part === 'tile' ? 'tiles' : 'tiles-chart';
        const stack = underSlot ? [part, variant(underSlot, under, details)] : [part];
        cols.push({ fr: Math.round(fr * 100) / 100, stack });
      }
      if (!cols.length) continue;
      // One figure tile across a whole row is a row of figures.
      if (!isSide && cols.length === 1 && cols[0].stack.length === 1 && /^tile(-chart)?$/.test(cols[0].stack[0])) cols[0].stack = [cols[0].stack[0] === 'tile' ? 'tiles' : 'tiles-chart'];
      if (isSide) side.push(...cols.map((c) => c.stack).flat());
      else rows.push({ cols: cols.slice(0, 4).map((c) => c.fr), slots: cols.slice(0, 4).map((c) => (c.stack.length > 1 ? c.stack : c.stack[0])) });
    }
  }
  const recipe = { top, rows: rows.slice(0, 4), ...(side.length ? { side: side.slice(0, 4) } : {}) };
  if (!recipe.rows.length) recipe.rows.push({ cols: [1], slots: ['tiles'] }, { cols: [1.6, 1], slots: ['area', 'people'] });
  recipes[design.id] = recipe;
  report.push(`${design.id}: ${top} | ${recipe.rows.map((r) => r.slots.map((s) => [s].flat().join('+')).join(' ')).join(' / ')}${side.length ? ' || side: ' + side.join(' ') : ''}${unknown.length ? '   (no match: ' + unknown.join(', ') + ')' : ''}`);
}

const ts = `// Generated by docs/research/design_references/to-recipes.mjs from the component catalogue. Do not edit by hand.
/**
 * The first screen of each dashboard design, as its picture lays it out: how the page opens, rows of parts (each a coded
 * part of the kit, read by recipeHome.ts) with their widths, and a side column when the design has one.
 */
export type RecipeSlot =
  | 'hero' | 'tile' | 'tiles' | 'tile-chart' | 'tiles-chart' | 'tile-share'
  | 'area' | 'area:target' | 'area:ends' | 'bars' | 'bars-hatched' | 'bars-thin' | 'dots'
  | 'gauge' | 'gauge:arc' | 'gauge:segments' | 'donut' | 'rings' | 'segments' | 'segments:ticks' | 'progress'
  | 'table' | 'people' | 'ranked' | 'tasks' | 'calendar' | 'shortcuts' | 'notice' | 'latest';

export interface DesignRecipe {
  top: 'band' | 'greeting' | 'title';
  rows: { cols: number[]; slots: (RecipeSlot | RecipeSlot[])[] }[];
  side?: RecipeSlot[];
}

export const DESIGN_RECIPES: Record<string, DesignRecipe> = {
${Object.entries(recipes).map(([id, r]) => `  '${id}': ${JSON.stringify(r).replace(/"(\w+)":/g, '$1: ').replace(/"/g, "'").replace(/,(?=\S)/g, ', ')},`).join('\n')}
};
`;
writeFileSync(new URL('../../../packages/core/src/design/designRecipes.ts', here), ts);
console.log(report.join('\n'));
console.log(Object.keys(recipes).length, 'recipes');
