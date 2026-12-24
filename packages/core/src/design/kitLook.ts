import { luminance } from './color';
import { KIT_LOOKS, type KitLook } from './kitLooks';

export type { KitLook } from './kitLooks';

/**
 * How a finished-app kit's board is laid out for the design it wears (DESK.look): the design's own look from
 * kitLooks.ts, or undefined for a design that is not a dashboard (the board's plain look). A dark menu on a page
 * that is already dark is a panel: the board would draw it in the page's light ink.
 */
const MENU = { panel: 'a side menu', pill: 'a side menu of pill buttons', dark: 'a dark capsule menu' };
const FIGURES = { tiles: 'figure tiles', chart: 'figure tiles with small charts', strip: 'one strip of figures', breakdown: 'a breakdown card (lead figure, parts bar, small tiles)', blocks: 'big figures beside coloured blocks sized by share' };
const CHART = { area: 'an area chart', hatched: 'a striped area chart', bars: 'bars', thin: 'thin bars', stacked: 'stacked bars', dots: 'dot columns' };
const SHARE = { gauge: 'a gauge', segments: 'a parts bar', donut: 'a donut' };
const LIST = { lines: 'rows with avatars', table: 'a table with status filters', tinted: 'rows tinted by state with sized circles', cards: 'tinted cards with progress' };

/**
 * The design in one line for the hand-over: its name, why it was chosen, and what its first screen is built from
 * (the reply names it, so the person knows which design and why).
 */
export function designLine(theme: string, why: string, look: KitLook | undefined): string {
  return `Its design: "${theme}" (${why})${look ? `, its first screen laid out like that design's own dashboard: ${lookWords(look)}` : ''}. Name the design and why in one short line of your reply.`;
}

/** The board's layout in a line, for the hand-over: what the design's own dashboard is built from. */
export function lookWords(look: KitLook): string {
  const gauge = look.share === 'gauge' && look.gaugeStyle === 'segments' ? 'a segmented gauge' : SHARE[look.share];
  const parts = [MENU[look.menu], `${FIGURES[look.figures]}${look.icons ? ' with round icons' : ''}`, look.lead === 'list' ? `${LIST[look.list]} first` : `${CHART[look.chart]} and ${gauge}`, look.lead === 'list' ? `${CHART[look.chart]} and ${gauge} under it` : LIST[look.list]];
  return parts.join(', ');
}

export function lookFor(themeId: string, css: string): KitLook | undefined {
  const look = KIT_LOOKS[themeId];
  if (!look) return undefined;
  const page = /--page:\s*(#[0-9a-f]{6})\b/i.exec(css)?.[1];
  return look.menu === 'dark' && page && luminance(page) < 0.4 ? { ...look, menu: 'panel' } : { ...look };
}
