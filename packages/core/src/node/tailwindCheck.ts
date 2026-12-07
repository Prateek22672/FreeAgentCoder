import type { Workspace } from '../workspace/types';
import type { Problem } from './diagnose';

/**
 * Tailwind colour classes that name a colour the project never defines. Tailwind leaves an unknown class out without a
 * word, so the build passes and the page quietly loses its colour: a records page written with border-line, bg-bg,
 * text-muted and text-on-accent, in a project whose theme had only ink, paper, accent and accent-text, showed no borders,
 * no muted text and a button whose words took the ink colour on the accent. Tailwind 4 projects only, whose colours
 * live under @theme in their CSS: a tailwind.config file can define colours this check cannot see.
 */

const DEFAULT_COLOURS = new Set([
  'slate', 'gray', 'zinc', 'neutral', 'stone', 'red', 'orange', 'amber', 'yellow', 'lime', 'green', 'emerald', 'teal', 'cyan', 'sky', 'blue', 'indigo', 'violet', 'purple', 'fuchsia', 'pink', 'rose', 'mauve', 'olive', 'mist', 'taupe',
]);
const KEYWORDS = new Set(['black', 'white', 'transparent', 'current', 'inherit', 'none']);
/** A colour or font written past the tokens: bg-[#ff0066], font-['Comic_Sans'], style={{ color: '#333' }}. */
const RAW =
  /\b(?:bg|text|border|ring|fill|stroke|from|via|to|outline|decoration|shadow|accent|caret)-\[(?:#[0-9a-fA-F]{3,8}|(?:rgb|rgba|hsl|hsla|oklch)\([^\]]*\))\]|\bfont-\[['"]?[A-Za-z][^\]]*\]|\b(?:color|background|backgroundColor|borderColor|fill|stroke)\s*:\s*['"`](?:#[0-9a-fA-F]{3,8}|(?:rgb|rgba|hsl|hsla)\()|\bfontFamily\s*:\s*['"`]/g;

/**
 * A gradient, as a class or in CSS: in a composed app every surface is a solid colour (the owner's rule after comparing
 * the builds with ChatGPT's desk on 15 Nov: gradients on cards, tiles and charts read as cheap and "cut pieces").
 */
const GRADIENT = /\b(?:bg-gradient-to-[a-z]+|bg-linear-(?:to-[a-z]+|\d+)|bg-radial(?:-\[[^\]]*\])?|bg-conic(?:-\d+)?)(?![\w-])|\b(?:repeating-)?(?:linear|radial|conic)-gradient\(|<(?:linear|radial)Gradient\b/g;

/** Where a Tailwind 4 project keeps its theme. */
const CSS_FILES = ['src/index.css', 'src/styles.css', 'src/app.css', 'src/App.css', 'src/globals.css', 'src/styles/globals.css', 'app/globals.css', 'styles/globals.css', 'src/kit/kit.css'];

/** What follows each colour utility when it is not a colour: sizes, sides, styles and the like. */
const NOT_COLOUR: Record<string, RegExp> = {
  text: /^(?:xs|sm|base|lg|[2-9]?xl|left|center|right|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip|\d+|shadow(?:-[\w-]+)?)$/,
  bg: /^(?:auto|cover|contain|center|top|bottom|left|right|left-top|left-bottom|right-top|right-bottom|repeat|no-repeat|repeat-x|repeat-y|repeat-round|repeat-space|fixed|local|scroll|clip-border|clip-padding|clip-content|clip-text|origin-border|origin-padding|origin-content|blend-\w+|gradient-to-\w+|linear-to-\w+|linear-\d+|radial|conic(?:-\d+)?|size-[\w-]+|position-[\w-]+|top-\w+|bottom-\w+)$/,
  border: /^(?:\d+|x|y|t|r|b|l|s|e|x-\d+|y-\d+|t-\d+|r-\d+|b-\d+|l-\d+|s-\d+|e-\d+|solid|dashed|dotted|double|hidden|collapse|separate|spacing-[\w-]+)$/,
  ring: /^(?:\d+|inset|offset-[\w-]+)$/,
  outline: /^(?:\d+|hidden|solid|dashed|dotted|double|offset-\d+)$/,
  divide: /^(?:x|y|x-\d+|y-\d+|x-reverse|y-reverse|solid|dashed|dotted|double)$/,
  shadow: /^(?:2xs|xs|sm|md|lg|[2-9]?xl|inner)$/,
  decoration: /^(?:\d+|solid|double|dotted|dashed|wavy|from-font|clone|slice|auto)$/,
  accent: /^(?:auto)$/,
  fill: /^$/,
  stroke: /^(?:\d+)$/,
  from: /^(?:\d+%)$/,
  via: /^(?:\d+%)$/,
  to: /^(?:\d+%)$/,
  caret: /^$/,
  placeholder: /^$/,
};
const UTILITY = new RegExp(String.raw`^(?:[\w-]+:)*!?-?(${Object.keys(NOT_COLOUR).join('|')})-([a-z][\w-]*?)(?:\/[\w.]+)?!?$`);

/** The colour names a project's CSS defines (--color-ink under @theme), and its own @utility names. */
export function themeColours(css: string): { colours: Set<string>; utilities: Set<string>; vars: Set<string> } {
  const colours = new Set<string>();
  const utilities = new Set<string>();
  /** Every theme variable without its dashes (shadow-card, text-display): Tailwind makes each a class of its own. */
  const vars = new Set<string>();
  // Each @theme block to its own closing brace: one may hold @keyframes, with braces of their own.
  for (const start of css.matchAll(/@theme\b[^{]*\{/g)) {
    let depth = 1;
    let at = start.index + start[0].length;
    const from = at;
    while (at < css.length && depth > 0) {
      if (css[at] === '{') depth++;
      else if (css[at] === '}') depth--;
      at++;
    }
    for (const m of css.slice(from, at).matchAll(/--color-([\w-]+)\s*:/g)) colours.add(m[1]!);
    for (const m of css.slice(from, at).matchAll(/--([a-z][\w-]*)\s*:/g)) vars.add(m[1]!);
  }
  for (const m of css.matchAll(/@utility\s+([\w-]+)/g)) utilities.add(m[1]!);
  return { colours, utilities, vars };
}

/** Whether `name` (after "bg-", without the shade) is a colour Tailwind knows here. */
function known(name: string, colours: ReadonlySet<string>): boolean {
  if (KEYWORDS.has(name) || colours.has(name)) return true;
  const shade = /^([a-z]+)-(\d{2,3})$/.exec(name);
  if (shade && (DEFAULT_COLOURS.has(shade[1]!) || colours.has(shade[1]!))) return true;
  // A theme colour with its own shades (--color-brand-500) or a name that starts with one (--color-accent-text).
  return [...colours].some((c) => c === name || name.startsWith(`${c}-`) && /^\d{2,3}$/.test(name.slice(c.length + 1)));
}

/** The class strings in a file: className="…", class="…", and the strings inside cn(…)/clsx(…) calls. */
function classStrings(text: string): { value: string; index: number }[] {
  const out: { value: string; index: number }[] = [];
  for (const m of text.matchAll(/\bclass(?:Name)?\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*["'`]([^"'`]*)["'`]\s*\})/g)) {
    out.push({ value: m[1] ?? m[2] ?? m[3] ?? '', index: m.index });
  }
  return out;
}

/** Colour classes that name a colour the project does not define, one problem per file with the first line. */
export async function tailwindCheck(ws: Workspace, part: { dir: string; name: string }, files: string[]): Promise<Problem[]> {
  for (const config of ['tailwind.config.js', 'tailwind.config.ts', 'tailwind.config.cjs', 'tailwind.config.mjs']) {
    if (await ws.stat(ws.join(part.dir, config))) return [];
  }
  let css = '';
  for (const sheet of CSS_FILES) css += `${await ws.readFile(ws.resolve(ws.join(part.dir, sheet))).catch(() => '')}\n`;
  if (!/@import\s+["']tailwindcss["']/.test(css)) return [];
  const { colours, utilities, vars } = themeColours(css);
  // composeScheme's stylesheet says so in its first comment.
  const composed = css.includes("This app's design:");
  const problems: Problem[] = [];
  for (const file of files.filter((f) => /\.(?:[jt]sx|html|vue|svelte|astro)$/.test(f) && !/[\\/](?:node_modules|dist)[\\/]/.test(f))) {
    const text = await ws.readFile(file).catch(() => undefined);
    if (text === undefined) continue;
    const unknown = new Map<string, number>();
    for (const { value, index } of classStrings(text)) {
      if (value.includes('${')) continue;
      for (const cls of value.split(/\s+/).filter(Boolean)) {
        if (utilities.has(cls.replace(/^(?:[\w-]+:)+/, ''))) continue;
        const m = UTILITY.exec(cls);
        if (!m) continue;
        const [, utility, rest] = m;
        if (NOT_COLOUR[utility!]!.test(rest!) || /^\[/.test(rest!) || /^\(/.test(rest!) || vars.has(`${utility}-${rest}`)) continue;
        if (!known(rest!, colours) && !unknown.has(cls)) unknown.set(cls, text.slice(0, index).split('\n').length);
      }
    }
    const rel = ws.relative(file);
    const base = ws.relative(part.dir);
    const shown = base && rel.startsWith(`${base}/`) ? rel.slice(base.length + 1) : rel;
    // An app whose design was composed: a colour or a font written past its tokens splits it into two designs.
    if (composed) {
      const raw = [...text.matchAll(RAW)];
      if (raw.length) {
        const found = [...new Set(raw.map((m) => m[0].replace(/\s+/g, ' ')))];
        problems.push({
          part: part.name,
          stage: 'design',
          file: shown,
          line: text.slice(0, raw[0]!.index).split('\n').length,
          message: `${found.slice(0, 4).join(', ')}${found.length > 4 ? ` and ${found.length - 4} more` : ''}: a colour or font outside this app's design. Use its tokens (bg-accent, text-muted, bg-surface, font-display…; see the Design part of AGENTS.md), so the whole app stays one design; a colour it lacks goes under @theme in src/index.css.`,
        });
      }
      const gradients = [...text.matchAll(GRADIENT)];
      if (gradients.length) {
        problems.push({
          part: part.name,
          stage: 'design',
          file: shown,
          line: text.slice(0, gradients[0]!.index).split('\n').length,
          message: `${[...new Set(gradients.map((m) => m[0]))].slice(0, 3).join(', ')}: a gradient. This app's design is solid colours only: a card, tile, button or chart takes one colour (bg-surface, bg-accent-soft, bg-accent; a chart's area a faint solid fill), never a gradient.`,
        });
      }
    }
    if (!unknown.size) continue;
    const names = [...unknown.keys()];
    const defined = [...colours].sort();
    problems.push({
      part: part.name,
      stage: 'design',
      file: shown,
      line: [...unknown.values()][0],
      message: `${names.slice(0, 6).join(', ')}${names.length > 6 ? ` and ${names.length - 6} more` : ''} name${names.length === 1 ? 's' : ''} a colour this project does not define, so Tailwind leaves ${names.length === 1 ? 'it' : 'them'} out and the page loses that colour. Its colours: ${defined.join(', ') || 'none under @theme'}. Use one of them (text-ink/60 for quieter text, border-ink/10 for a line), or add the colour under @theme in the CSS (--color-muted: …).`,
    });
  }
  return problems;
}
