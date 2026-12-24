import { chooseDesign, fitOf, hueFamily, readBrief, type Choice } from '../design/director';
import { fontFamily, fontHrefs } from '../design/fonts';
import { REFERENCE_THEMES, type ThemeReference } from '../design/referenceThemes';
import { themeNotes } from '../design/referenceScheme';
import { whyDesign } from '../design/upgradeStyles';
import { luminance, parseColour, type SiteDesign } from './siteDesign';

/**
 * A new look for a site that already exists (21 Dec 2026, the owner: "is this able to redesign or change the UI to a
 * better and a different one?"). The restyle of 20 Dec kept a site's own design by rule, so four measured runs on 7books
 * left its first screen almost as it was. This picks another design from the reference library for the site, and moves
 * its colours and fonts over by code: every colour keeps its place between the page, the text and the accent, so a
 * tint of the old accent becomes the same tint of the new one, and nothing a page does is touched.
 */

type RGB = [number, number, number];

/** The colours a look is built on: every other colour sits between two of these. */
export interface LookAnchors {
  page: string;
  ink: string;
  accent: string;
  /** Cards and panels, when they differ from the page (white cards on a cream page). */
  surface?: string;
}

/** How far (0-441 in RGB) a colour may sit from the line between two anchors and still be moved with them. */
const REACH = 38;

const rgbOf = (hex: string): RGB | undefined => parseColour(hex)?.rgb;
const hexOf = (rgb: RGB) => `#${rgb.map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('')}`;
const between = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * t) as RGB;
const distance = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * `hex` in the new look: the same place between two of the new anchors as it had between the old ones. Undefined for a
 * colour that is not part of the look (a window's red, amber and green dots, a chart's own colours).
 */
export function remapColour(hex: string, from: LookAnchors, to: LookAnchors, reach = REACH): string | undefined {
  const c = rgbOf(hex);
  if (!c) return undefined;
  const keys = (['page', 'ink', 'accent', 'surface'] as const).filter((k) => from[k] && to[k] && rgbOf(from[k]!) && rgbOf(to[k]!));
  let best: { a: (typeof keys)[number]; b: (typeof keys)[number]; t: number; off: number } | undefined;
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      const a = rgbOf(from[keys[i]!]!)!;
      const b = rgbOf(from[keys[j]!]!)!;
      const span = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const length = span[0]! ** 2 + span[1]! ** 2 + span[2]! ** 2;
      const t = length ? Math.max(0, Math.min(1, ((c[0] - a[0]) * span[0]! + (c[1] - a[1]) * span[1]! + (c[2] - a[2]) * span[2]!) / length)) : 0;
      const off = distance(c, between(a, b, t));
      if (!best || off < best.off - 0.01) best = { a: keys[i]!, b: keys[j]!, t, off };
    }
  }
  if (!best || best.off > reach) return undefined;
  return hexOf(between(rgbOf(to[best.a]!)!, rgbOf(to[best.b]!)!, best.t));
}

/** Asked for a look without colour: black and white, monochrome, minimal. */
const MONO = /\b(?:black\s*(?:and|&|n)\s*white|b\s*&\s*w|mono(?:chrome)?|minimal(?:ist)?|gr[ae]yscale|no\s+colou?rs?)\b/i;

/** The old look's anchors, read from the site, with what a light or dark page usually has where it says nothing. */
export function siteAnchors(site: Pick<SiteDesign, 'page' | 'ink' | 'accent' | 'dark' | 'colours'>): LookAnchors | undefined {
  if (!site.accent) return undefined;
  const page = site.page ?? (site.dark ? '#0b0b0d' : '#ffffff');
  const ink = site.ink ?? (site.dark ? '#f4f4f5' : '#111111');
  // Cards in white on a cream page (or the other way round): white is a colour of its own then.
  const surface = !site.dark && page !== '#ffffff' ? '#ffffff' : undefined;
  return { page, ink, accent: site.accent, surface };
}

export const lookAnchors = (ref: ThemeReference): LookAnchors => ({ page: ref.palette.page, ink: ref.palette.ink, accent: ref.palette.accent, surface: ref.palette.surface });

/**
 * The design a site's new look comes from: one that suits what the site is and how it should feel, in its own light or
 * dark (unless the request names the other), and unlike what it has now: another accent colour and another font. A
 * dark accent that carries white text moves to an accent that does too, so its buttons stay readable.
 */
export function newLookChoice(site: Pick<SiteDesign, 'accent' | 'fonts' | 'dark'>, brief: string, seed: string, pinned?: string): Choice<ThemeReference> | undefined {
  const pin = pinned ? REFERENCE_THEMES.find((r) => r.id === pinned) : undefined;
  if (pin) return { ref: pin, score: 0, others: [] };
  const usable = REFERENCE_THEMES.filter((r) => r.kind === 'landing' && fontFamily(r.fonts.heading) && fontFamily(r.fonts.body));
  const profile = readBrief(brief);
  profile.mode = profile.mode ?? (site.dark ? 'dark' : 'light');
  const sameMode = usable.filter((r) => r.mode === profile.mode);
  const nowHue = site.accent ? hueFamily(site.accent) : undefined;
  const nowFont = site.fonts[0]?.toLowerCase();
  const unlike = sameMode.filter((r) => hueFamily(r.palette.accent) !== nowHue && r.fonts.heading.toLowerCase() !== nowFont && r.fonts.body.toLowerCase() !== nowFont);
  const whiteText = site.accent && rgbOf(site.accent) ? luminance(rgbOf(site.accent)!) < 0.3 : false;
  const readable = whiteText ? unlike.filter((r) => rgbOf(r.palette.onAccent) && luminance(rgbOf(r.palette.onAccent)!) > 0.6) : unlike;
  // "Different colours" for a site that has a colour means another colour, not none: black and white only when asked
  // (21 Dec: 7books' rust became black pills on white, clean but flatter than it was).
  const coloured = MONO.test(brief) || nowHue === 'neutral' ? readable : readable.filter((r) => hueFamily(r.palette.accent) !== 'neutral');
  const pool = coloured.length ? coloured : readable.length ? readable : unlike.length ? unlike : sameMode.length ? sameMode : usable;
  const hueOf = (id: string) => hueFamily(pool.find((r) => r.id === id)?.palette.accent ?? '');
  return chooseDesign('new-look', seed, pool.map((ref) => ({ ref, score: fitOf(ref, profile, brief).score })), hueOf);
}

/* ------------------------------------------------------------------ rewriting */

const HEX6 = /#[0-9a-fA-F]{6}\b/g;
const HEX3 = /#[0-9a-fA-F]{3}\b(?![0-9a-fA-F-])/g;
const RGBA = /\brgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*([\d.]+%?)\s*)?\)/g;

/**
 * `text` with each colour `to` maps replaced, written as it was (a hex stays a hex, rgba keeps its alpha). Black and
 * white with an alpha are shadows and glass, not the look, and stay. `short` lets #abc colours through (in a stylesheet;
 * in a page "#add" may be a link to a place).
 */
export function recolour(text: string, to: (hex: string) => string | undefined, short = false): { text: string; count: number } {
  let count = 0;
  const swap = (match: string, hex: string) => {
    const next = to(hex);
    if (!next || next === hex) return match;
    count++;
    return next;
  };
  let out = text.replace(HEX6, (m) => swap(m, m.toLowerCase()));
  if (short) out = out.replace(HEX3, (m) => swap(m, parseColour(m)!.hex));
  out = out.replace(RGBA, (m, r: string, g: string, b: string, a: string | undefined) => {
    const rgb: RGB = [Number(r), Number(g), Number(b)];
    if (a !== undefined && (rgb.every((n) => n === 0) || rgb.every((n) => n === 255))) return m;
    const next = to(hexOf(rgb));
    if (!next || next === hexOf(rgb)) return m;
    const [nr, ng, nb] = rgbOf(next)!;
    count++;
    return a === undefined ? `rgb(${nr}, ${ng}, ${nb})` : `rgba(${nr}, ${ng}, ${nb}, ${a})`;
  });
  return { text: out, count };
}

/** The parts of a stylesheet outside its @font-face blocks, changed by `change`: a face's own name is never renamed. */
function outsideFaces(css: string, change: (part: string) => string): string {
  const faces = /@font-face\s*\{[^}]*\}/g;
  let out = '';
  let last = 0;
  for (const m of css.matchAll(faces)) {
    out += change(css.slice(last, m.index)) + m[0];
    last = m.index! + m[0].length;
  }
  return out + change(css.slice(last));
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A stylesheet with the site's font replaced by `body` wherever a font is set (font-family and --font-* tokens). */
export function swapFonts(css: string, from: string, body: string): { text: string; count: number } {
  let count = 0;
  const name = new RegExp(`(["']?)${escape(from)}\\1(?=\\s*[,;}"'\\n]|\\s*$)`, 'gi');
  const text = outsideFaces(css, (part) =>
    part.replace(/((?:font-family|--font-[\w-]+)\s*:\s*)([^;{}]+)/g, (_m, prop: string, value: string) =>
      prop +
      value.replace(name, () => {
        count++;
        return `"${body}"`;
      }),
    ),
  );
  return { text, count };
}

/** The site's font named in quotes in a page (font-['Switzer'], fontFamily: "Switzer"), as the new one. */
export function swapQuotedFont(text: string, from: string, body: string): { text: string; count: number } {
  let count = 0;
  const out = text.replace(new RegExp(`(['"])${escape(from)}\\1`, 'g'), (_m, quote: string) => {
    count++;
    return `${quote}${body}${quote}`;
  });
  return { text: out, count };
}

/** Where the new fonts come from, at the weights a site uses. */
export function lookFontHrefs(ref: ThemeReference): string[] {
  const use = (name: string) => {
    const family = fontFamily(name);
    const weights = family ? [300, 400, 500, 600, 700].filter((w) => family.weights.includes(w)) : [400, 700];
    const italics = family ? [400].filter((w) => family.italics.includes(w)) : [];
    return { name, weights: weights.length ? weights : family?.weights.slice(0, 3) ?? [400], italics };
  };
  return fontHrefs(ref.fonts.heading === ref.fonts.body ? [use(ref.fonts.body)] : [use(ref.fonts.heading), use(ref.fonts.body)]);
}

/** The <link> tags that load them, for a page's <head>. */
export function lookFontTags(ref: ThemeReference): string {
  const hrefs = lookFontHrefs(ref);
  const google = hrefs.some((h) => h.includes('fonts.googleapis.com'));
  return [
    ...(google ? ['<link rel="preconnect" href="https://fonts.googleapis.com" />', '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />'] : []),
    ...hrefs.map((href) => `<link rel="stylesheet" href="${href.replace(/&/g, '&amp;')}" />`),
  ].join('\n    ');
}

/** The rule that sets the headings in the new heading font, beneath anything the site sets itself. */
export function headingRule(ref: ThemeReference, bodyStack: string): string {
  if (ref.fonts.heading === ref.fonts.body) return '';
  return `\n/* New look: ${ref.name}. Headings in ${ref.fonts.heading}; anything the site sets itself still wins. */\n@layer base {\n  h1, h2, h3 { font-family: "${ref.fonts.heading}", ${bodyStack}; }\n}\n`;
}

/** The new look in a few plain words, for the person: "Satoshi type and a blue accent on a light page". */
export function lookSaid(ref: ThemeReference): string {
  const type = ref.fonts.heading === ref.fonts.body ? `${ref.fonts.body} type` : `${ref.fonts.heading} headings and ${ref.fonts.body} text`;
  const hue = hueFamily(ref.palette.accent);
  return `${type} and ${hue === 'neutral' ? 'a black-and-white' : `a ${hue}`} accent on a ${ref.mode} page`;
}

/** Why the design suits the site: the kinds of product and the feel they share. */
export const whyLook = (brief: string, id: string): string => whyDesign(brief, id);

/* ------------------------------------------------------------------ the brief */

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, '')}…` : text);

/**
 * What a model giving a site a new look needs first: the design picked and why, to call apply_look once, and then what
 * the new design's pages look like. Data, about 450 tokens.
 */
export function newLookBrief(site: SiteDesign, ref: ThemeReference, why: string): string {
  const where = site.folder ? ` (in ${site.folder}/)` : '';
  const lines = [
    `Stack: ${site.kind}${site.tailwind ? `, Tailwind ${site.tailwind}` : ''}${where}. Stylesheets: ${site.stylesheets.join(', ') || 'none found'}.`,
    `Now: fonts ${site.fonts.slice(0, 2).join(', ') || 'unknown'}; colours ${site.colours.slice(0, 6).map((c) => `${c.name} ${c.value}`).join(', ')}${site.accent ? `; leads with ${site.accent}` : ''}.`,
    `Its own classes (restyle what they look like; never delete one a page uses): ${site.classes.slice(0, 20).map((c) => `.${c}`).join(' ')}.`,
  ];
  return `<site-design source="FreeAgentCoder">
This site gets a new look, from the design "${ref.name}" (${why}). The person asked for a different look: change it clearly, not a little.
First call apply_look once with design "${ref.id}": it moves every colour and font of the site to the new design by code, in every page.
Then change the pages toward the new design, one page at a time with small edits: its corners (cards ${ref.radius.card}px, buttons ${ref.radius.control === 999 ? 'pill' : `${ref.radius.control}px`}), shadows (${clip(ref.shadow, 80)}), spacing, the hero and section layouts, and the parts below. Keep how every page works (its buttons, forms, requests and state) and its words.
${lines.map((l) => `- ${l}`).join('\n')}
The new design:
${themeNotes(ref).replace(/^- Built in the theme of a design the owner chose: [^\n]*\n/, '')}
For motion (blur-in reveals, smooth scrolling, tilt, glow) call add_motion once and put data-fx attributes on elements; do not write keyframes or scroll code by hand.
</site-design>`;
}
