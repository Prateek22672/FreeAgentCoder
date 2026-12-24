import type { PartSet } from './appLook';
import { REFERENCE_THEMES, type ThemeReference } from './referenceThemes';

/**
 * The shape of each dashboard design, read off its picture (14 Dec 2026, the owner: "after extracting many designs it
 * still gives a similar UI every time"). A reference gave an app its colours, fonts and corners; its menu, figure
 * tiles, cards and buttons were picked by the app's category, and the design's own look was only a note the model could
 * ignore. Here each design says what it is made of, and code builds it: the new app's kit (look.css attributes, the
 * desk frame) and the stylesheet of an app that is upgraded (upgradeStyles.ts).
 */
export interface DesignDna {
  /** The menu: a side panel with names, a slim rail of icons with small names, or tabs across the top. */
  frame: 'side' | 'rail' | 'top';
  /** The side panel or rail is dark whatever the page is. */
  darkSide: boolean;
  /** The page open now, in the menu: an ink pill (inverted), the accent, or a soft tint. */
  active: 'ink' | 'accent' | 'tint';
  /**
   * The figure tiles. chip: an icon in a colour of its own; inline: the icon beside the figure; figure: the number
   * first and large; tint: each tile its own pale colour; lead: the first tile solid accent; strip: no boxes, big
   * numbers divided by hairlines.
   */
  tiles: 'chip' | 'inline' | 'figure' | 'tint' | 'lead' | 'strip';
  cards: 'line' | 'lift' | 'fill';
  buttons: 'pill' | 'rounded' | 'square';
  /** The whole app in one rounded panel on a backdrop. */
  shell: boolean;
  /** The page's title: a large greeting of a heading, or a plain one. */
  title: 'large' | 'plain';
}

type Short = [DesignDna['frame'] | 'side-dark' | 'rail-dark', DesignDna['active'], DesignDna['tiles'], DesignDna['cards'], DesignDna['buttons'], shell: 0 | 1, title: DesignDna['title']];

const DNA: Record<string, Short> = {
  'intelly-clinic-pastel-tiles': ['side-dark', 'accent', 'tint', 'fill', 'pill', 0, 'large'],
  'alexatel-telecom-dark-lavender': ['rail-dark', 'accent', 'inline', 'fill', 'pill', 0, 'plain'],
  'store-overview-dark-rings': ['side-dark', 'tint', 'strip', 'fill', 'pill', 0, 'large'],
  'vento-analytics-ai-tiles': ['side', 'tint', 'figure', 'line', 'rounded', 0, 'plain'],
  'icarepro-hospital-chips': ['side', 'tint', 'chip', 'line', 'rounded', 0, 'plain'],
  'zenwallet-black-lime': ['side-dark', 'accent', 'strip', 'fill', 'rounded', 0, 'large'],
  'cryptech-cream-lime-tiles': ['top', 'ink', 'tint', 'lift', 'pill', 0, 'plain'],
  'trackify-crm-purple-orange': ['side', 'tint', 'figure', 'line', 'rounded', 0, 'plain'],
  'loud-black-violet-lime': ['top', 'ink', 'strip', 'fill', 'pill', 0, 'large'],
  'noble-olive-lime': ['rail-dark', 'accent', 'figure', 'line', 'pill', 0, 'large'],
  'financia-black-neon-yellow': ['top', 'accent', 'strip', 'fill', 'pill', 0, 'plain'],
  'lumos-cream-orange': ['top', 'tint', 'figure', 'lift', 'pill', 0, 'large'],
  'exon-security-black-green': ['side-dark', 'tint', 'inline', 'line', 'square', 0, 'plain'],
  'rinesk-sage-lime': ['top', 'tint', 'strip', 'fill', 'pill', 1, 'large'],
  'salezy-blue-hatched': ['side', 'tint', 'chip', 'line', 'rounded', 0, 'plain'],
  'opspulse-frosted-yellow': ['top', 'tint', 'figure', 'lift', 'pill', 1, 'large'],
  'zetcrypto-light-tricolour': ['top', 'tint', 'strip', 'line', 'pill', 0, 'large'],
  'emaily-lavender-navy-pills': ['top', 'ink', 'figure', 'line', 'pill', 0, 'plain'],
  'quartrevenue-dark-teal': ['side-dark', 'tint', 'figure', 'fill', 'rounded', 0, 'large'],
  'orbix-white-ledger': ['side', 'tint', 'tint', 'line', 'rounded', 0, 'plain'],
  'analytics-pro-pastel-purple': ['side', 'tint', 'figure', 'line', 'rounded', 0, 'plain'],
  'rexora-sales-mint-orange': ['top', 'accent', 'inline', 'line', 'pill', 0, 'plain'],
  'noteflow-kanban-orange': ['top', 'ink', 'inline', 'line', 'pill', 1, 'large'],
  'orbix-health-lime-orange': ['rail', 'ink', 'lead', 'fill', 'pill', 0, 'large'],
  'finexy-green-lime': ['top', 'ink', 'lead', 'lift', 'pill', 0, 'large'],
  'company-overview-lavender': ['top', 'ink', 'strip', 'line', 'rounded', 0, 'large'],
  'learning-lavender-rail': ['rail', 'accent', 'figure', 'lift', 'pill', 0, 'plain'],
  'hr-cream-yellow-pill': ['top', 'ink', 'strip', 'fill', 'pill', 1, 'large'],
  'projects-green-hatched': ['side', 'tint', 'lead', 'lift', 'pill', 0, 'large'],
  'sales-cream-black-yellow': ['top', 'ink', 'chip', 'lift', 'pill', 1, 'large'],
  'profile-mint-pastel': ['rail-dark', 'ink', 'tint', 'fill', 'pill', 0, 'plain'],
  'performance-black-lime': ['top', 'ink', 'figure', 'fill', 'pill', 0, 'large'],
  'performance-sage-lime': ['rail', 'ink', 'figure', 'fill', 'pill', 0, 'large'],
};

const expand = ([frame, active, tiles, cards, buttons, shell, title]: Short): DesignDna => ({
  frame: frame === 'side-dark' ? 'side' : frame === 'rail-dark' ? 'rail' : frame,
  darkSide: frame === 'side-dark' || frame === 'rail-dark',
  active,
  tiles,
  cards,
  buttons,
  shell: shell === 1,
  title,
});

/** A design's shape; one added later and not listed here is read from what it says of its layout. */
export function dnaFor(ref: ThemeReference): DesignDna {
  const known = DNA[ref.id];
  if (known) return expand(known);
  const layout = ref.layout.toLowerCase();
  const frame: Short[0] = /icon (?:rail|sidebar)|\brail\b/.test(layout) ? 'rail' : /side ?bar|left (?:nav|panel)/.test(layout) ? 'side' : 'top';
  const corner = ref.radius.control >= 20 ? 'pill' : ref.radius.control >= 10 ? 'rounded' : 'square';
  return expand([frame, frame === 'top' ? 'ink' : 'tint', 'figure', ref.mode === 'dark' ? 'fill' : 'line', corner, 0, 'plain']);
}

/** The shape of the design a scheme or project wears, by id. */
export const dnaOf = (id: string | undefined): DesignDna | undefined => {
  const ref = id ? REFERENCE_THEMES.find((r) => r.id === id) : undefined;
  return ref && ref.kind === 'dashboard' ? dnaFor(ref) : undefined;
};

/** The kit's parts that make this shape (look.css, switched on <html>). */
export const dnaParts = (dna: DesignDna): PartSet => ({
  tiles: dna.tiles,
  cards: dna.cards,
  buttons: dna.buttons,
  tables: dna.cards === 'fill' ? 'striped' : 'lines',
  badges: dna.buttons === 'square' ? 'square' : 'soft',
  fields: dna.cards === 'fill' ? 'filled' : 'box',
});

/** The rest of the shape, as <html> attributes beside the parts'. */
export const dnaAttrs = (dna: DesignDna): string =>
  [`data-active="${dna.active}"`, `data-title="${dna.title}"`, ...(dna.darkSide ? ['data-side="dark"'] : []), ...(dna.shell ? ['data-shell="on"'] : [])].join(' ');
