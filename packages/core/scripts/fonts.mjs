/**
 * Turns the font shortlist below into src/design/fontLibrary.ts, from Google Fonts' and Fontshare's own metadata:
 * every family as they serve it (its category, the weights and italics they really have), so a page never asks a
 * font server for a weight it does not have (Google answers such a request with an error, and the page falls back to
 * a system font). Only families both services publish under a licence that allows any site to use them: SIL OFL on
 * Google Fonts, the ITF Free Font License on Fontshare.
 *
 *   node scripts/fonts.mjs          (fetch the metadata and write)
 *   node scripts/fonts.mjs --check  (fail if the file is out of date)
 */
import { readFile, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'src', 'design', 'fontLibrary.ts');

/** Text and display families on Google Fonts, chosen for quality and range; the pairs in fonts.ts draw on them. */
const GOOGLE = `Inter, Inter Tight, Manrope, DM Sans, Plus Jakarta Sans, Outfit, Sora, Space Grotesk, Syne, Unbounded, Bricolage Grotesque,
Archivo, Archivo Black, Archivo Narrow, Schibsted Grotesk, Hanken Grotesk, Instrument Sans, Instrument Serif, Geist, Geist Mono, Figtree, Onest,
Lexend, Urbanist, Red Hat Display, Red Hat Text, Work Sans, Rubik, Nunito, Nunito Sans, Montserrat, Poppins, Epilogue, Chivo, Chivo Mono,
Public Sans, Albert Sans, Familjen Grotesk, Golos Text, Mona Sans, Hubot Sans, Be Vietnam Pro, IBM Plex Sans, IBM Plex Serif, IBM Plex Mono,
JetBrains Mono, Fira Code, DM Mono, Space Mono, Azeret Mono, Martian Mono, Host Grotesk, Funnel Display, Funnel Sans, Fraunces, Playfair Display,
Playfair, Cormorant Garamond, Cormorant, EB Garamond, Lora, Libre Baskerville, DM Serif Display, DM Serif Text, Newsreader, Literata,
Source Serif 4, Crimson Pro, Bodoni Moda, Young Serif, Gloock, Libre Caslon Text, Spectral, Petrona, Brygada 1918,
Bebas Neue, Oswald, Anton, Climate Crisis, Sansita Swashed, Caveat, Kalam, Shrikhand, Lobster, Righteous, Bungee,
Rubik Mono One, Tilt Warp, Dela Gothic One, Monoton, Gloria Hallelujah, Pacifico, Kalnia, Bagel Fat One, Rethink Sans, Wix Madefor Display,
Wix Madefor Text, Nata Sans, Afacad, Sometype Mono, Reddit Sans, Reddit Mono, Radio Canada, Gantari, Anybody, Darker Grotesque, Raleway,
Josefin Sans, Quicksand, Karla, Mulish, Barlow, Barlow Condensed, Teko, Rajdhani, Exo 2, Orbitron, Michroma, Major Mono Display,
Noto Serif Display, Gelasio, Merriweather, Cardo, Old Standard TT, Abril Fatface, Alfa Slab One, Roboto Slab, Zilla Slab, Arvo,
Libre Franklin, Overpass, Sen, Kumbh Sans, Jost, Questrial, Readex Pro, Encode Sans, Sofia Sans, Atkinson Hyperlegible`;

/** Fontshare (Indian Type Foundry): its own families, by slug, all under the ITF Free Font License. */
const FONTSHARE = `satoshi, clash-display, general-sans, cabinet-grotesk, ranade, chillax, clash-grotesk, switzer, panchang, zodiak, sentient,
supreme, boska, author, bespoke-serif, gambetta, tanker, excon, erode, bespoke-sans, synonym, recia, rowan, plein, melodrama, technor,
gambarino, neco, alpino, quilon, pally, bonny, telma, stardom, array, nippo, styro, bespoke-slab, hoover, tabular`;

/** Fontshare families that are display faces whatever their category says. */
const FONTSHARE_DISPLAY = new Set(['clash-display', 'panchang', 'tanker', 'melodrama', 'stardom', 'array', 'nippo', 'styro', 'gambarino']);

const list = (text) => text.split(',').map((s) => s.trim()).filter(Boolean);
const GOOGLE_KIND = { 'Sans Serif': 'sans', Serif: 'serif', Display: 'display', Monospace: 'mono', Handwriting: 'hand' };

async function json(url) {
  const response = await fetch(url, { headers: { 'user-agent': 'FreeAgentCoder font catalog' } });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return JSON.parse((await response.text()).replace(/^\)\]\}'/, ''));
}

const google = (await json('https://fonts.google.com/metadata/fonts')).familyMetadataList;
const fontshare = (await json('https://api.fontshare.com/v2/fonts?limit=200')).fonts;

const rows = [];
const missing = [];
for (const name of [...new Set(list(GOOGLE))]) {
  const family = google.find((f) => f.family === name);
  if (!family || !family.subsets?.includes('latin')) {
    missing.push(`Google: ${name}`);
    continue;
  }
  const keys = Object.keys(family.fonts);
  const weights = [...new Set(keys.filter((k) => !k.endsWith('i')).map(Number))].sort((a, b) => a - b);
  const italics = [...new Set(keys.filter((k) => k.endsWith('i')).map((k) => Number(k.slice(0, -1))))].sort((a, b) => a - b);
  rows.push({ name, source: 'google', kind: GOOGLE_KIND[family.category] ?? 'sans', weights, italics });
}
for (const slug of list(FONTSHARE)) {
  const font = fontshare.find((f) => f.slug === slug);
  if (!font || !['itf_ffl', 'sil_ofl'].includes(font.license_type)) {
    missing.push(`Fontshare: ${slug}`);
    continue;
  }
  // Variable styles are listed as weights 1 and 2; the real ones are 100 to 900, and +1 marks an italic.
  const real = font.styles.map((s) => ({ n: s.weight.number, italic: s.is_italic })).filter((s) => s.n >= 100);
  const weights = [...new Set(real.filter((s) => !s.italic).map((s) => s.n - (s.n % 100)))].sort((a, b) => a - b);
  const italics = [...new Set(real.filter((s) => s.italic).map((s) => s.n - (s.n % 100)))].sort((a, b) => a - b);
  const category = String(font.category).toLowerCase();
  const kind = FONTSHARE_DISPLAY.has(slug) ? 'display' : /script|handwritten/.test(category) ? 'hand' : /serif|slab/.test(category) && !/sans/.test(category) ? 'serif' : 'sans';
  rows.push({ name: font.name, source: 'fontshare', kind, weights, italics, slug });
}
if (missing.length) console.warn(`Left out (not found, no Latin, or another licence): ${missing.join(', ')}`);

const line = (r) => `    [${JSON.stringify(r.name)}, '${r.source}', '${r.kind}', [${r.weights.join(', ')}], [${r.italics.join(', ')}]${r.slug ? `, '${r.slug}'` : ''}],`;
const text = `// Generated by scripts/fonts.mjs from Google Fonts' and Fontshare's own metadata: run it again rather than editing.
// Every weight and italic here is one the service serves, so a page never asks for one it does not have.

export type FontSource = 'google' | 'fontshare';
export type FontKind = 'sans' | 'serif' | 'display' | 'mono' | 'hand';

export interface FontFamily {
    name: string;
    source: FontSource;
    kind: FontKind;
    weights: number[];
    italics: number[];
    /** Fontshare's id for the family in its CSS address. */
    slug?: string;
}

type Row = [string, FontSource, FontKind, number[], number[], string?];

const ROWS: Row[] = [
${rows.map(line).join('\n')}
];

export const FONT_LIBRARY: FontFamily[] = ROWS.map(([name, source, kind, weights, italics, slug]) => ({ name, source, kind, weights, italics, ...(slug ? { slug } : {}) }));
`;

if (process.argv.includes('--check')) {
  const current = await readFile(OUT, 'utf8').catch(() => '');
  if (current.replace(/\r\n/g, '\n') !== text) {
    console.error('src/design/fontLibrary.ts is out of date: run node scripts/fonts.mjs');
    process.exit(1);
  }
  console.log('fontLibrary.ts is up to date.');
} else {
  await writeFile(OUT, text, 'utf8');
  console.log(`Wrote ${rows.length} families (${rows.filter((r) => r.source === 'google').length} Google, ${rows.filter((r) => r.source === 'fontshare').length} Fontshare).`);
}
