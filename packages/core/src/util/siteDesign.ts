import type { Workspace } from '../workspace/types';
import { definedClasses, scanProject, tailwindMajor } from './styleKeep';

/**
 * The design a site already has, read by code: its stack, stylesheets, fonts, colours, its own classes (most used
 * first) and what already moves. Asked to "improve the UI" of a finished site on 20 Dec 2026, a model that never looked
 * rewrote its stylesheet and lost seven of its classes; this is what it should have read first, in one look, for free.
 */

export type SiteKind = 'react' | 'vue' | 'svelte' | 'next' | 'html';

export interface SiteDesign {
  /** '' for the workspace itself; forward slashes from the workspace root. */
  folder: string;
  kind: SiteKind;
  /**
   * Where the motion kit is brought in: the script every page starts from (src/main.jsx), the Next.js root layout, or
   * for a plain site its pages. Undefined when the site has none this can safely change (SvelteKit, Nuxt, pages router).
   */
  link?: { how: 'import'; entry: string; page?: string } | { how: 'next'; entry: string } | { how: 'tags'; pages: string[] };
  stylesheets: string[];
  tailwind?: number;
  fonts: string[];
  colours: { name: string; value: string }[];
  /** The colour the site leads with (a button, a link, a highlight), as #rrggbb. */
  accent?: string;
  /** A dark page: light text on a dark background. */
  dark: boolean;
  /** The page's background and text colours, as #rrggbb, when the stylesheets say. */
  page?: string;
  ink?: string;
  /** What the site is, in its own words: its title and description (or package.json's). */
  about?: string;
  /** The site's own classes that its pages use, most used first. */
  classes: string[];
  /** What already moves: keyframes, motion classes, motion libraries. */
  motion: string[];
  /** It draws soft lights or blobs behind the page already. */
  orbs: boolean;
}

const SKIPPED = new Set(['node_modules', 'dist', 'build', 'out', '.git', '.next', 'coverage', 'vendor', '.freeagentcoder', '.vercel']);
const ENTRIES = ['src/main.jsx', 'src/main.tsx', 'src/main.js', 'src/main.ts', 'src/index.jsx', 'src/index.tsx', 'src/index.js', 'src/index.ts'];
const NEXT_LAYOUTS = ['app/layout.tsx', 'app/layout.jsx', 'app/layout.js', 'src/app/layout.tsx', 'src/app/layout.jsx', 'src/app/layout.js'];
const FRONT = /^(?:front(?:-?end)?|web|client|site|www|ui|app|landing)$/i;
const MOTION_LIBS = ['framer-motion', 'motion', 'gsap', 'lenis', '@studio-freight/lenis', 'aos', 'animate.css', 'react-spring', '@react-spring/web', 'locomotive-scroll', 'tailwindcss-animate', 'tw-animate-css', '@formkit/auto-animate'];
const MOTION_CLASS = /reveal|orb|blob|aurora|marquee|float|fade|shimmer|parallax|glow|tilt|spotlight|glass|pop-?in|slide-?in|animate/i;
const ORB = /orb|blob|aurora/i;
const STATE = /^(?:in|on|off|out|is-[\w-]+|has-[\w-]+|active|open|opened|closed|show|shown|hide|hidden|visible|selected|current|disabled|loading|done|dark|light|enter|leave|exit)$/;

const join = (...parts: string[]) => parts.filter(Boolean).join('/');
/**
 * The site's own stylesheets: not the motion kit's (fx/fx.css), whose default colours are not the site's. On 21 Dec a site
 * given a new look still read as its old rust accent from the kit's default.
 */
const ownSheets = (sheets: string[]) => [...new Set(sheets)].filter((sheet) => !/(?:^|\/)fx\/fx\.css$/.test(sheet));
const read = (ws: Workspace, file: string): Promise<string | undefined> => ws.readFile(ws.resolve(file)).catch(() => undefined);

/** `target` as `from` names it ("./a.css", "../b.css", "/c.css" from the site's folder). Undefined for a package or a web address. */
function resolveFrom(folder: string, from: string, target: string): string | undefined {
  if (/^[a-z]+:|^\/\//i.test(target)) return undefined;
  const parts = target.startsWith('/') ? folder.split('/').filter(Boolean) : from.split('/').slice(0, -1);
  for (const part of target.split(/[?#]/)[0]!.split('/')) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  return parts.join('/');
}

/** The stylesheets a script brings in itself (import './index.css'), in order. */
function cssImports(folder: string, file: string, text: string): string[] {
  return [...text.matchAll(/^\s*import\s+(?:[\w*{}\s,]+\s+from\s+)?['"](\.{1,2}\/[^'"]+\.(?:css|scss|sass|less))['"]/gm)]
    .map((m) => resolveFrom(folder, file, m[1]!))
    .filter((f): f is string => !!f);
}

function linkedSheets(folder: string, page: string, html: string): string[] {
  const out: string[] = [];
  for (const tag of html.matchAll(/<link\b[^>]*>/gi)) {
    if (!/rel\s*=\s*["']?stylesheet/i.test(tag[0])) continue;
    const href = /href\s*=\s*["']([^"']+)["']/i.exec(tag[0])?.[1];
    const file = href && resolveFrom(folder, page, href);
    if (file) out.push(file);
  }
  return out;
}

function fontName(pkg: string): string {
  return pkg
    .replace(/^@fontsource(?:-variable)?\//, '')
    .split('-')
    .map((w) => (w.length <= 3 && !['one', 'new', 'pro', 'the'].includes(w) ? w.toUpperCase() : w[0]!.toUpperCase() + w.slice(1)))
    .join(' ');
}

const firstFamily = (value: string) => value.split(',')[0]!.trim().replace(/^['"]|['"]$/g, '');
const GENERIC = /^(?:ui-sans-serif|ui-serif|ui-monospace|system-ui|sans-serif|serif|monospace|inherit|initial|var\(.*\)|-apple-system)$/i;

/** A colour as #rrggbb with its red, green and blue (0-255), from hex, rgb() or hsl(). Undefined for others (oklch, channels). */
export function parseColour(value: string): { hex: string; rgb: [number, number, number] } | undefined {
  const v = value.trim().toLowerCase();
  let rgb: [number, number, number] | undefined;
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(v)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? [...hex.slice(0, 3)].map((c) => c + c).join('') : hex.slice(0, 6);
    rgb = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
  }
  const fn = /^rgba?\(\s*(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)/.exec(v);
  if (fn) rgb = [Number(fn[1]), Number(fn[2]), Number(fn[3])];
  const hsl = /^hsla?\(\s*(\d+(?:\.\d+)?)(?:deg)?[\s,]+(\d+(?:\.\d+)?)%[\s,]+(\d+(?:\.\d+)?)%/.exec(v);
  if (hsl) {
    const h = Number(hsl[1]) / 360;
    const s = Number(hsl[2]) / 100;
    const l = Number(hsl[3]) / 100;
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const part = (t: number) => {
      const x = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
      return x < 1 / 6 ? p + (q - p) * 6 * x : x < 1 / 2 ? q : x < 2 / 3 ? p + (q - p) * (2 / 3 - x) * 6 : p;
    };
    rgb = [part(h + 1 / 3), part(h), part(h - 1 / 3)].map((x) => Math.round(x * 255)) as [number, number, number];
  }
  if (!rgb || rgb.some((n) => !Number.isFinite(n))) return undefined;
  return { hex: `#${rgb.map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('')}`, rgb };
}

const chroma = ([r, g, b]: [number, number, number]) => (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
export const luminance = ([r, g, b]: [number, number, number]) => {
  const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};

/** Mixes a colour with another: `amount` 0 keeps it, 1 is all the other. */
export function mix(hex: string, other: string, amount: number): string {
  const a = parseColour(hex)?.rgb;
  const b = parseColour(other)?.rgb;
  if (!a || !b) return hex;
  return `#${a.map((c, i) => Math.round(c + (b[i]! - c) * amount).toString(16).padStart(2, '0')).join('')}`;
}

const COLOUR_VALUE = /^(?:#[0-9a-f]{3,8}|rgba?\(.+\)|hsla?\(.+\)|oklch\(.+\)|oklab\(.+\)|\d{1,3}(?:\.\d+)?(?:deg)?\s+\d{1,3}(?:\.\d+)?%\s+\d{1,3}(?:\.\d+)?%)$/i;

/** The `--name: colour` tokens of @theme and :root blocks (the site's palette). */
function colourTokens(css: string): { name: string; value: string }[] {
  const out: { name: string; value: string }[] = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const block of text.matchAll(/(?:@theme(?:\s+\w+)?|:root)\s*\{([^{}]*)\}/g)) {
    for (const decl of block[1]!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
      const value = decl[2]!.trim();
      if (!COLOUR_VALUE.test(value)) continue;
      out.push({ name: decl[1]!.replace(/^--(?:color-)?/, ''), value });
    }
  }
  return out;
}

/** The page background a stylesheet sets on :root, html or body. */
function pageBackground(css: string): string | undefined {
  return rootValue(css, /(?:^|;|\s)background(?:-color)?\s*:\s*([^;]+)/);
}

/** A colour :root, html or body sets, the first that is one (body's "background: transparent" is not). */
function rootValue(css: string, property: RegExp): string | undefined {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const block of text.matchAll(/(?:^|[}\s,])(?::root|html|body)\s*\{([^{}]*)\}/g)) {
    const value = property.exec(block[1]!)?.[1]?.trim();
    if (value && parseColour(value)) return value;
  }
  return undefined;
}

/** The site's title and description, from its page's head. */
function aboutOf(html: string | undefined): string | undefined {
  if (!html) return undefined;
  const title = /<title>([^<]*)<\/title>/i.exec(html)?.[1]?.trim();
  const description = /<meta\b[^>]*name\s*=\s*["']description["'][^>]*content\s*=\s*["']([^"']*)["']/i.exec(html)?.[1]?.trim();
  return [title, description].filter(Boolean).join('. ') || undefined;
}

interface Found {
  folder: string;
  kind: SiteKind;
  link?: SiteDesign['link'];
  sheets: string[];
  deps: Record<string, string>;
  html?: string;
  about?: string;
}

async function siteIn(ws: Workspace, folder: string): Promise<Found | undefined> {
  const manifest = await read(ws, join(folder, 'package.json'));
  let pkg: { dependencies?: Record<string, string>; devDependencies?: Record<string, string>; description?: string } = {};
  try {
    pkg = manifest ? JSON.parse(manifest) : {};
  } catch {
    return undefined;
  }
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  const has = (name: string) => name in deps;
  const page = (await read(ws, join(folder, 'index.html'))) !== undefined ? join(folder, 'index.html') : (await read(ws, join(folder, 'public/index.html'))) !== undefined ? join(folder, 'public/index.html') : undefined;
  const html = page ? await read(ws, page) : undefined;
  const about = aboutOf(html) ?? (pkg.description?.trim() || undefined);
  const sheets: string[] = [];
  const firstOf = async (files: string[]) => {
    for (const file of files) if ((await read(ws, join(folder, file))) !== undefined) return join(folder, file);
    return undefined;
  };

  if (has('next')) {
    const layout = await firstOf(NEXT_LAYOUTS);
    if (layout) sheets.push(...cssImports(folder, layout, (await read(ws, layout)) ?? ''));
    return { folder, kind: 'next', link: layout ? { how: 'next', entry: layout } : undefined, sheets: ownSheets(sheets), deps, html, about };
  }
  const kind: SiteKind | undefined = has('react') || has('preact') ? 'react' : has('vue') || has('nuxt') ? 'vue' : has('svelte') ? 'svelte' : html !== undefined ? 'html' : undefined;
  if (!kind) return undefined;
  // A framework that owns its pages (SvelteKit, Nuxt, Astro, Remix): read, but nothing is linked into it.
  const owned = has('@sveltejs/kit') || has('nuxt') || has('astro') || has('@remix-run/react') || has('gatsby');

  // The script the page starts: the module script of index.html (Vite), else the usual entry files.
  let entry: string | undefined;
  const moduleSrc = html && /<script\b[^>]*type\s*=\s*["']module["'][^>]*src\s*=\s*["']([^"']+)["']/i.exec(html)?.[1];
  const fromPage = moduleSrc && page ? resolveFrom(folder, page, moduleSrc) : undefined;
  if (fromPage && /\.[cm]?[jt]sx?$/.test(fromPage) && (await read(ws, fromPage)) !== undefined) entry = fromPage;
  else if (kind !== 'html') entry = await firstOf(ENTRIES);

  if (entry) {
    sheets.push(...cssImports(folder, entry, (await read(ws, entry)) ?? ''));
    const dir = entry.split('/').slice(0, -1).join('/');
    for (const app of ['App.jsx', 'App.tsx', 'App.vue', 'App.svelte', 'App.js']) {
      const file = join(dir, app);
      const text = await read(ws, file);
      if (text !== undefined) sheets.push(...cssImports(folder, file, text));
    }
  }
  if (html && page) sheets.push(...linkedSheets(folder, page, html));
  if (!sheets.length) {
    const fallback = await firstOf(['src/index.css', 'src/App.css', 'src/styles.css', 'src/style.css', 'src/app.css', 'src/assets/main.css', 'styles.css', 'style.css', 'css/style.css', 'css/styles.css']);
    if (fallback) sheets.push(fallback);
  }

  let link: SiteDesign['link'];
  if (!owned && entry) link = { how: 'import', entry, page };
  else if (!owned && kind === 'html' && page) {
    // A plain site: every page in its folder.
    const pages = (await ws.listDir(ws.resolve(folder || '.')).catch(() => []))
      .filter((e) => e.type === 'file' && /\.html?$/i.test(e.name))
      .map((e) => join(folder, e.name))
      .slice(0, 40);
    link = { how: 'tags', pages };
  }
  return { folder, kind, link, sheets: ownSheets(sheets), deps, html, about };
}

async function findSite(ws: Workspace, folder?: string): Promise<Found | undefined> {
  if (folder !== undefined) return siteIn(ws, ws.relative(ws.resolve(folder || '.')).replace(/\\/g, '/').replace(/^\.$/, ''));
  const here = await siteIn(ws, '');
  if (here) return here;
  const found: Found[] = [];
  for (const entry of await ws.listDir(ws.root).catch(() => [])) {
    if (entry.type !== 'dir' || entry.symlink || SKIPPED.has(entry.name) || entry.name.startsWith('.')) continue;
    const site = await siteIn(ws, entry.name);
    if (site) found.push(site);
  }
  if (found.length <= 1) return found[0];
  const front = found.filter((s) => FRONT.test(s.folder) || /front|web|client|site/i.test(s.folder));
  return front.length === 1 ? front[0] : undefined;
}

/** The site in the workspace (or one folder down, a front end beside its server) and the design it already has. */
export async function readSiteDesign(ws: Workspace, folder?: string): Promise<SiteDesign | undefined> {
  const site = await findSite(ws, folder);
  if (!site) return undefined;
  const texts: string[] = [];
  for (const sheet of site.sheets) texts.push((await read(ws, sheet)) ?? '');
  const css = texts.join('\n');

  // Fonts: its own @font-face and font tokens, the families it sets, packaged and linked fonts.
  const fonts: string[] = [];
  const addFont = (name: string | undefined) => {
    const clean = name?.trim();
    if (clean && !GENERIC.test(clean) && !fonts.some((f) => f.toLowerCase() === clean.toLowerCase())) fonts.push(clean);
  };
  for (const m of css.matchAll(/--font-[\w-]+\s*:\s*([^;]+);/g)) addFont(firstFamily(m[1]!));
  for (const m of css.matchAll(/font-family\s*:\s*([^;}]+)/g)) addFont(firstFamily(m[1]!));
  for (const name of Object.keys(site.deps)) if (/^@fontsource(?:-variable)?\//.test(name)) addFont(fontName(name));
  for (const m of (site.html ?? '').matchAll(/fonts\.googleapis\.com\/css2?\?([^"']+)/g)) {
    for (const fam of m[1]!.matchAll(/family=([^:&"']+)/g)) addFont(decodeURIComponent(fam[1]!.replace(/\+/g, ' ')));
  }
  if (site.link?.how === 'next') {
    const layout = (await read(ws, site.link.entry)) ?? '';
    for (const m of layout.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]next\/font\/google['"]/g)) for (const n of m[1]!.split(',')) addFont(n.trim().split(/\s+as\s+/)[0]!.replace(/_/g, ' '));
  }

  // Colours: the palette's tokens, and a Tailwind 3 config's named colours.
  const colours = colourTokens(css);
  for (const config of ['tailwind.config.js', 'tailwind.config.ts', 'tailwind.config.cjs', 'tailwind.config.mjs']) {
    const text = await read(ws, join(site.folder, config));
    if (!text) continue;
    for (const m of text.matchAll(/['"]?([\w-]+)['"]?\s*:\s*['"](#[0-9a-fA-F]{3,8})['"]/g)) colours.push({ name: m[1]!, value: m[2]! });
    break;
  }
  const unique = colours.filter((c, i) => colours.findIndex((o) => o.name === c.name) === i).slice(0, 14);
  const parsed = unique.map((c) => ({ ...c, colour: parseColour(c.value) })).filter((c) => c.colour);
  const named = parsed.find((c) => /accent|primary|brand|cta|highlight/i.test(c.name) && chroma(c.colour!.rgb) > 0.12);
  const vivid = [...parsed].sort((a, b) => chroma(b.colour!.rgb) - chroma(a.colour!.rgb))[0];
  // No palette tokens (a plain site): the vivid colour its rules use most, a button's or a link's.
  const used = new Map<string, number>();
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g)) {
    const colour = parseColour(m[0]);
    if (colour && chroma(colour.rgb) > 0.35) used.set(colour.hex, (used.get(colour.hex) ?? 0) + 1);
  }
  const common = [...used].sort((a, b) => b[1] - a[1])[0]?.[0];
  const accent = named?.colour!.hex ?? (vivid && chroma(vivid.colour!.rgb) > 0.25 ? vivid.colour!.hex : common);

  const background = pageBackground(css) ?? parsed.find((c) => /^(?:bg|background|paper|base|surface|canvas|page)$/i.test(c.name))?.value;
  const bgColour = background ? parseColour(background) : undefined;
  const darkClasses = /<(?:html|body)\b[^>]*class\s*=\s*["'][^"']*\b(?:dark|bg-(?:black|(?:gray|slate|zinc|neutral|stone)-9\d0))\b/i.test(site.html ?? '');
  const dark = bgColour ? luminance(bgColour.rgb) < 0.2 : darkClasses;
  const inkValue = rootValue(css, /(?:^|;|\s)color\s*:\s*([^;]+)/) ?? parsed.find((c) => /^(?:ink|text|fg|foreground|body|copy)$/i.test(c.name))?.value;

  // Its own classes, the ones its pages use, most used first.
  const project = await scanProject(ws);
  // The first stylesheet's come first (the design system; later ones are often one screen's), and states (.in, .active)
  // and one- or two-letter names (also plain words in the text) are left out.
  const own = new Map<string, number>();
  texts.forEach((text, sheet) => {
    for (const [name, raw] of definedClasses(text)) if (!/\\[:[\]/]/.test(raw) && !name.startsWith('fx-') && !own.has(name)) own.set(name, sheet);
  });
  const classes = [...own]
    .filter(([name]) => name.length > 2 && !STATE.test(name))
    .map(([name, sheet]) => ({ name, sheet, count: project.uses.get(name)?.count ?? 0 }))
    .filter((c) => c.count > 0)
    .sort((a, b) => Math.min(a.sheet, 1) - Math.min(b.sheet, 1) || b.count - a.count)
    .map((c) => c.name)
    .slice(0, 30);

  // What moves already.
  const motion: string[] = [];
  const frames = [...new Set([...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]!))];
  if (frames.length) motion.push(`keyframes ${frames.slice(0, 10).join(', ')}`);
  const moving = [...own.keys()].filter((n) => MOTION_CLASS.test(n)).slice(0, 12);
  if (moving.length) motion.push(`classes ${moving.map((n) => `.${n}`).join(' ')}`);
  if (/backdrop-filter/.test(css)) motion.push('frosted glass (backdrop-filter)');
  const libs = MOTION_LIBS.filter((name) => name in site.deps);
  if (libs.length) motion.push(`libraries ${libs.join(', ')}`);
  const orbs = frames.some((f) => ORB.test(f)) || [...own.keys()].some((n) => ORB.test(n));

  return {
    folder: site.folder,
    kind: site.kind,
    link: site.link,
    stylesheets: site.sheets,
    tailwind: await tailwindMajor(ws, ws.resolve(site.folder || '.')),
    fonts: fonts.slice(0, 6),
    colours: unique,
    accent,
    dark,
    page: bgColour?.hex,
    ink: inkValue ? parseColour(inkValue)?.hex : undefined,
    about: site.about,
    classes,
    motion,
    orbs,
  };
}

const STACK: Record<SiteKind, string> = { react: 'React', vue: 'Vue', svelte: 'Svelte', next: 'Next.js', html: 'plain HTML' };

/**
 * What a model changing the look of a finished site needs to know first, in a few lines: what to keep, what to build
 * with, and how to add motion. Data read from the site, not advice; about 200 tokens.
 */
export function designBrief(design: SiteDesign): string {
  const lines: string[] = [];
  const where = design.folder ? ` (in ${design.folder}/)` : '';
  const tw = design.tailwind ? `, Tailwind ${design.tailwind}${design.tailwind >= 4 ? ' (colours in @theme are whole colours, like #b4553d)' : ''}` : '';
  lines.push(`Stack: ${STACK[design.kind]}${tw}${where}.`);
  if (design.stylesheets.length) lines.push(`Stylesheets: ${design.stylesheets.join(', ')}.`);
  if (design.fonts.length) lines.push(`Fonts: ${design.fonts.join(', ')}.`);
  if (design.colours.length) lines.push(`Colours: ${design.colours.slice(0, 10).map((c) => `${c.name} ${c.value}`).join(', ')}${design.accent ? `; it leads with ${design.accent}` : ''}${design.dark ? '; a dark page' : ''}.`);
  if (design.classes.length) lines.push(`Its own classes, most used first (build with these): ${design.classes.map((c) => `.${c}`).join(' ')}.`);
  if (design.motion.length) lines.push(`Already moving: ${design.motion.join('; ')}. Keep these.`);
  return `<site-design source="FreeAgentCoder">
This site has a finished design of its own: keep it, and make it better with what it already has.
${lines.map((l) => `- ${l}`).join('\n')}
Change the look in the pages (layout, spacing, sizes, copy) with these classes${design.tailwind ? ' and Tailwind utilities' : ''}. For motion (blur-in reveals, smooth scrolling, tilt, glow) call add_motion once and put data-fx attributes on elements; do not write keyframes or scroll code by hand. Change a stylesheet in small edits; never write it again whole, and never remove a class its pages use.
</site-design>`;
}
