import { contrast, hexOklch, oklchHex, readable } from './color';
import { fontHas } from './fonts';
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

/** Families whose apps are dashboards first: every app in them wears a reference, by fit or else by its name. */
const DASHBOARD_FAMILIES = new Set<AppFamilyId>(['soft-saas', 'night', 'corporate']);

/** FNV-1a: the same project, the same choice. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** How many of a reference's "fits" words the brief uses (a word counts by its first five letters: clinic, clinics). */
export function themeScore(ref: ThemeReference, brief: string): number {
  const text = ` ${brief.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  const words = new Set(ref.fits.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4));
  return [...words].filter((w) => text.includes(` ${w.slice(0, 5)}`)).length;
}

/**
 * The reference a project wears: the dashboard whose "fits" the brief names best (a hospital app gets a hospital
 * reference whatever its family), or, for a dashboard family, one of the family's own picked by the project's name.
 * None for a shop's desk (the owner's desk reference is its own) or a brief that names its own colour.
 */
export function themeFor(family: AppFamilyId, brief: string, seed: string): ThemeReference | undefined {
  if (family === 'desk') return undefined;
  const dashboards = REFERENCE_THEMES.filter((r) => r.kind === 'dashboard' && !themesOff.has(r.id));
  const scored = dashboards.map((r) => ({ r, score: themeScore(r, brief) + (r.family === family ? 0.5 : 0) }));
  const top = Math.max(0, ...scored.map((s) => s.score));
  if (top >= 1.5) {
    const best = scored.filter((s) => s.score === top).map((s) => s.r);
    return best[hash(`theme:${seed}`) % best.length];
  }
  if (!DASHBOARD_FAMILIES.has(family)) return undefined;
  const own = dashboards.filter((r) => r.family === family);
  return own.length ? own[hash(`theme:${seed}`) % own.length] : undefined;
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
