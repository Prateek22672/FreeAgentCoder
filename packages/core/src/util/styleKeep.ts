import type { Workspace } from '../workspace/types';

/**
 * Guards for a stylesheet change, run before it is written (write_file and every edit_file path).
 *
 * 20 Dec 2026: a person asked to improve the look of their finished site "without breaking anything". A weak model wrote
 * its index.css again whole nine times: seven classes the pages still used were deleted (the login fields, the small
 * labels on every section, the pop-in and float animations), the colours were written as Tailwind 3 channels
 * (`--color-ink: 31 31 31`) that Tailwind 4 reads as no colour (white text on white), and fifty copies of Tailwind's own
 * classes were written by hand with other values. 7.7M tokens, and the site ended worse than it began. Each of these
 * is refused here, with what to do instead; the model never has to find out from a broken page.
 */

const STYLE_FILE = /\.(?:css|scss|sass|less|pcss|postcss)$/i;
const MARKUP_FILE = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|html?|php|erb|hbs|ejs|njk|twig|liquid|mdx)$/i;
const SKIP_DIR = new Set(['node_modules', '.git', 'dist', 'build', 'out', '.next', '.nuxt', '.svelte-kit', '.output', 'coverage', 'vendor', '.freeagentcoder', '__pycache__', '.venv', 'venv', '.turbo', '.vercel', '.cache']);
const MAX_FILES = 1500;
const MAX_BYTES = 400_000;

export function isStyleFile(path: string): boolean {
  return STYLE_FILE.test(path);
}

function withoutComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, ' ');
}

/** The selector preludes of a stylesheet: the text before each `{`, from the last `;`, `{` or `}`. */
function preludes(css: string): string[] {
  const out: string[] = [];
  for (const m of withoutComments(css).matchAll(/([^{};]*)\{/g)) out.push(m[1]!.trim());
  return out;
}

const unescape = (name: string) => name.replace(/\\(.)/g, '$1');

/** Every class a stylesheet defines: in selectors (`.btn-ink:hover` gives btn-ink) and as Tailwind 4 `@utility` names. */
export function definedClasses(css: string): Map<string, string> {
  // name → the raw (escaped) form it was written in
  const found = new Map<string, string>();
  for (const prelude of preludes(css)) {
    const utility = /^@utility\s+([\w-]+)/.exec(prelude);
    if (utility) {
      found.set(utility[1]!, utility[1]!);
      continue;
    }
    if (prelude.startsWith('@')) continue;
    for (const m of prelude.matchAll(/\.((?:\\.|[A-Za-z_-])(?:\\.|[\w-])*)/g)) {
      const raw = m[1]!;
      if (/^-?\d/.test(raw)) continue;
      found.set(unescape(raw), raw);
    }
  }
  return found;
}

/**
 * The class names markup can be using: every word of every string in it (class="…", className="…", `…${x}`, cn("…"),
 * a variants object…), plus prefixes built at run time (`btn-${kind}` keeps every btn-…). A word that happens to be a
 * class name elsewhere only makes this keep more, never less.
 */
export function usedWords(source: string): { words: Set<string>; prefixes: Set<string> } {
  const words = new Set<string>();
  const prefixes = new Set<string>();
  const add = (text: string) => {
    for (const piece of text.split(/\$\{[^}]*\}/)) {
      for (const raw of piece.split(/[\s"'`{}(),;!?&|+=<>]+/)) {
        const word = raw.replace(/:$/, '');
        if (word && word.length < 120) words.add(word);
      }
    }
    for (const m of text.matchAll(/([\w-]+-)\$\{/g)) prefixes.add(m[1]!);
  };
  // Quoted strings stay on one line (an apostrophe in a sentence must not swallow the file); template strings may not.
  for (const m of source.matchAll(/"([^"\n\\]*(?:\\.[^"\n\\]*)*)"|'([^'\n\\]*(?:\\.[^'\n\\]*)*)'|`([^`\\]*(?:\\.[^`\\]*)*)`/g)) add(m[1] ?? m[2] ?? m[3] ?? '');
  return { words, prefixes };
}

export interface ProjectStyle {
  /** For each word, how many markup files use it and the first of them. */
  uses: Map<string, { count: number; first: string }>;
  prefixes: Set<string>;
  /** Classes defined in each stylesheet, by its path. */
  sheets: Map<string, Set<string>>;
}

/** Every stylesheet's classes and every word the markup uses, across the workspace (dependencies and builds left out). */
export async function scanProject(ws: Workspace): Promise<ProjectStyle> {
  const uses = new Map<string, { count: number; first: string }>();
  const prefixes = new Set<string>();
  const sheets = new Map<string, Set<string>>();
  let files = 0;
  const walk = async (dir: string, depth: number): Promise<void> => {
    if (depth > 9 || files >= MAX_FILES) return;
    const entries = await ws.listDir(dir).catch(() => []);
    for (const entry of entries) {
      if (files >= MAX_FILES) return;
      const abs = ws.join(dir, entry.name);
      if (entry.type === 'dir') {
        if (!entry.symlink && !SKIP_DIR.has(entry.name) && !entry.name.startsWith('.')) await walk(abs, depth + 1);
        continue;
      }
      const style = STYLE_FILE.test(entry.name);
      if (!style && !MARKUP_FILE.test(entry.name)) continue;
      const st = await ws.stat(abs).catch(() => null);
      if (!st || st.size > MAX_BYTES) continue;
      files++;
      const text = await ws.readFile(abs).catch(() => '');
      const shown = ws.relative(abs);
      if (style) {
        sheets.set(abs, new Set(definedClasses(text).keys()));
        continue;
      }
      const found = usedWords(text);
      for (const word of found.words) {
        const seen = uses.get(word);
        if (seen) seen.count++;
        else uses.set(word, { count: 1, first: shown });
      }
      for (const prefix of found.prefixes) prefixes.add(prefix);
    }
  };
  await walk(ws.root, 0);
  return { uses, prefixes, sheets };
}

/** Classes Tailwind makes itself, at its own sizes: hand-written copies override it with other values. */
const TAILWIND_OWN =
  /^-?(?:m|p)[trblxyse]?-(?:\d+(?:\.\d+)?|px|auto)$|^(?:w|h|min-w|max-w|min-h|max-h|size|gap|gap-[xy]|space-[xy]|inset|top|left|right|bottom|z|order|basis)-(?:\d+(?:\.\d+)?|px|auto|full|screen|\d+\/\d+|xs|sm|md|lg|xl|[2-7]xl|prose)$|^(?:grid-cols|col-span|row-span|columns)-\d+$|^text-(?:xs|sm|base|lg|xl|[2-9]xl)$|^rounded(?:-(?:none|sm|md|lg|xl|[23]xl|full))?$|^(?:flex|grid|hidden|block|inline|inline-flex|inline-block|contents|relative|absolute|fixed|sticky|static)$|^(?:flex-(?:row|col|wrap|1)|items-(?:start|center|end|stretch|baseline)|justify-(?:start|center|end|between|around|evenly)|leading-(?:none|tight|snug|normal|relaxed|loose))$/;

function isTailwindOwn(name: string, raw: string): boolean {
  // md:flex, hover:bg-x, w-[12px], w-1/2: a variant or an arbitrary value, only Tailwind's own.
  if (/\\[:[\]/]/.test(raw)) return true;
  return TAILWIND_OWN.test(name);
}

/** Whether the project holding `dir` uses Tailwind, and which major version: from the nearest package.json. */
export async function tailwindMajor(ws: Workspace, dir: string): Promise<number | undefined> {
  let current = dir;
  for (let i = 0; i < 6 && ws.isInside(current); i++) {
    const text = await ws.readFile(ws.join(current, 'package.json')).catch(() => undefined);
    if (text !== undefined) {
      if (/"@tailwindcss\/(?:vite|postcss|cli)"/.test(text)) return 4;
      const version = /"tailwindcss"\s*:\s*"[\^~>=\s]*(\d+)/.exec(text)?.[1];
      return version === undefined ? undefined : Number(version);
    }
    const parent = ws.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return undefined;
}

/** The text of every `@theme { … }` block (Tailwind 4), where `--color-*` must be whole colours. */
function themeBlocks(css: string): string[] {
  const text = withoutComments(css);
  const out: string[] = [];
  for (const m of text.matchAll(/@theme\b[^{]*\{/g)) {
    let depth = 0;
    const from = m.index! + m[0].length - 1;
    for (let i = from; i < text.length; i++) {
      if (text[i] === '{') depth++;
      else if (text[i] === '}' && --depth === 0) {
        out.push(text.slice(from + 1, i));
        break;
      }
    }
  }
  return out;
}

const CHANNELS = /(--color-[\w-]+)\s*:\s*(\d{1,3}(?:\.\d+)?%?(?:\s*,\s*|\s+)\d{1,3}(?:\.\d+)?%?(?:\s*,\s*|\s+)\d{1,3}(?:\.\d+)?%?)\s*(?:;|$)/gm;

/** Colours written as bare channels inside @theme (Tailwind 3 style), new in this change. */
export function channelColours(before: string, after: string): string[] {
  const old = new Set(themeBlocks(before).flatMap((block) => [...block.matchAll(CHANNELS)].map((m) => `${m[1]}:${m[2]}`)));
  const found: string[] = [];
  for (const block of themeBlocks(after)) {
    for (const m of block.matchAll(CHANNELS)) if (!old.has(`${m[1]}:${m[2]}`)) found.push(`${m[1]}: ${m[2]}`);
  }
  return found;
}

/** Tailwind's own classes written by hand, new in this change. */
export function handWrittenUtilities(before: string, after: string): string[] {
  const old = definedClasses(before);
  return [...definedClasses(after)].filter(([name, raw]) => !old.has(name) && isTailwindOwn(name, raw)).map(([name]) => name);
}

const list = (names: string[], max = 10) => names.slice(0, max).map((n) => `.${n}`).join(', ') + (names.length > max ? ` and ${names.length - max} more` : '');

/**
 * Why a change to a stylesheet must not be written, or undefined. `before` is the file as it is now (undefined for a
 * new file); `verb` is "Not written" or "Not changed".
 */
export async function styleProblem(ws: Workspace, abs: string, shown: string, before: string | undefined, after: string, verb = 'Not changed'): Promise<string | undefined> {
  if (!STYLE_FILE.test(abs) || before === after) return undefined;
  const major = await tailwindMajor(ws, ws.dirname(abs));

  if (major !== undefined && major >= 4) {
    const channels = channelColours(before ?? '', after);
    if (channels.length) {
      const [first] = channels;
      const [name, value] = first!.split(/:\s*/);
      const hex = value!.split(/[\s,]+/).map((n) => Math.round(Number(n.replace('%', ''))).toString(16).padStart(2, '0')).join('');
      return `${verb}: this project uses Tailwind 4, which reads a colour in @theme as a whole colour. \`${first}\` is three bare numbers (the Tailwind 3 way), so every text-, bg- and border- class using it gets no colour at all and text turns invisible. Write it as a colour: \`${name}: #${hex};\` (or rgb(${value!.split(/[\s,]+/).join(' ')}))${channels.length > 1 ? `, and the same for ${channels.length - 1} more (${channels.slice(1, 4).map((c) => c.split(':')[0]).join(', ')})` : ''}.`;
    }
  }
  if (major !== undefined) {
    const copies = handWrittenUtilities(before ?? '', after);
    if (copies.length) {
      return `${verb}: ${list(copies, 8)} ${copies.length === 1 ? 'is one of' : 'are'} Tailwind's own classes. Tailwind makes them from the markup at its own sizes; a hand-written copy overrides them with other values, on every page (a real one set md:max-w-6xl to 56rem instead of 72rem). Leave those rules out and use the classes in the markup as they are.`;
    }
  }
  if (before === undefined) return undefined;

  const kept = definedClasses(after);
  const removed = [...definedClasses(before)].filter(([name]) => !kept.has(name));
  if (!removed.length) return undefined;
  const project = await scanProject(ws);
  const elsewhere = new Set<string>();
  for (const [path, classes] of project.sheets) if (path !== abs) for (const name of classes) elsewhere.add(name);
  const lost = removed
    .filter(([name, raw]) => !elsewhere.has(name) && !(major !== undefined && isTailwindOwn(name, raw)))
    .map(([name]) => name)
    .filter((name) => project.uses.has(name) || [...project.prefixes].some((prefix) => name.startsWith(prefix)))
    .map((name) => ({ name, use: project.uses.get(name) }));
  if (!lost.length) return undefined;
  const shownLost = lost
    .slice(0, 10)
    .map(({ name, use }) => (use ? `.${name} (${use.count === 1 ? `in ${use.first}` : `${use.count} files, e.g. ${use.first}`})` : `.${name}`))
    .join(', ');
  return `${verb}: this would delete ${lost.length === 1 ? 'a style' : `${lost.length} styles`} the pages still use: ${shownLost}${lost.length > 10 ? ` and ${lost.length - 10} more` : ''}. Every element with ${lost.length === 1 ? 'that class' : 'those classes'} would lose its look. Keep ${lost.length === 1 ? 'that rule' : 'those rules'} in ${shown}: change ${lost.length === 1 ? 'its' : 'their'} values in place, or add new rules after ${lost.length === 1 ? 'it' : 'them'}. A class can only go once no markup uses it.`;
}

/** Workspaces where add_motion has run, or where animation written by hand was already sent back once. */
const motionSettled = new Set<string>();
/** add_motion has run here: animation written after it is the model's own business. */
export const motionAdded = (root: string): void => void motionSettled.add(root);

/**
 * New animation written by hand (keyframes, a scroll watcher) while add_motion is on offer and unused: sent back once.
 * On 20 Dec a model asked for a smoother site rewrote the stylesheet for its keyframes and broke the reveals.
 */
export function handWrittenMotion(ws: Workspace, abs: string, before: string | undefined, after: unknown, offered: ReadonlySet<string> | undefined): string | undefined {
  if (!offered?.has('add_motion') || typeof after !== 'string' || motionSettled.has(ws.root)) return undefined;
  const count = (text: string, re: RegExp) => (text.match(re) ?? []).length;
  const frames = STYLE_FILE.test(abs) && count(after, /@keyframes\s/g) > count(before ?? '', /@keyframes\s/g);
  const watcher = /\.[cm]?[jt]sx?$/.test(abs) && count(after, /IntersectionObserver|addEventListener\(\s*['"](?:scroll|wheel)['"]/g) > count(before ?? '', /IntersectionObserver|addEventListener\(\s*['"](?:scroll|wheel)['"]/g);
  if (!frames && !watcher) return undefined;
  motionSettled.add(ws.root);
  return 'Not written: add_motion gives this site its motion in one call (blur-in reveals as parts scroll into view, smooth scrolling, light orbs, tilt, glow, counters), tested, in a layer of its own that keeps the design as it is. Call add_motion first, then put data-fx attributes on the elements; write animation by hand only for what it does not cover.';
}
