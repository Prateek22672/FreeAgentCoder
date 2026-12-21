import { definedClasses } from './styleKeep';

/**
 * Changing the look of a site that already exists ("improve the UI of my site, only the UI, don't break anything"). On
 * 20 Dec 2026 a real user's run of this took 7.7M tokens and left the site worse: it rewrote the stylesheet, reordered
 * package.json and patched forward for an hour. These read the ask, and say what such a task may touch and run.
 */

const BETTER =
  /\b(?:improve|enhance|polish|redesign|re-?style|revamp|refresh|moderni[sz]e|modern|upgrade|beautify|elevate|refine|rework|uplift|better|nicer|prettier|premium|sleek|smooth(?:er)?|animat(?:e|ed|ion|ions)|motion|blur(?:ry)?|parallax|glass(?:morphism)?|makeover|face-?lift|new look|outdated|old-fashioned|ugly|aesthetic|stunning|beautiful|attractive|elegant|eye-catching|professional(?:-looking)?)\b|\blooks?\s+(?:so\s+|too\s+|very\s+|really\s+|kind of\s+|a bit\s+)?(?:old|dated|plain|bland|basic|boring|dull|cheap|amateur\w*|generic|bad|off)\b/i;
const SURFACE = /\b(?:ui|ux|design|look|looks|style|styles|styling|visuals?|interface|site|website|web ?site|landing|pages?|homepage|theme|layout|feel|scroll(?:ing)?|animations?|effects?|front-?end)\b|\bui's\b/i;
// "Make the landing page look premium" is the page that is there; "make a landing page" is a new one.
const NEW = /\b(?:build|create|make|start|generate|scaffold|add)\s+(?:me\s+|us\s+)?(?:a|an|another)\s+(?:\w+\s+){0,3}(?:site|website|app|page|landing|project)\b/i;

/** The request asks to make an existing site look or move better, not to build a new one. */
export function asksRestyle(prompt: string): boolean {
  return BETTER.test(prompt) && SURFACE.test(prompt) && !NEW.test(prompt);
}

/**
 * A different look, not the same one polished (21 Dec, the owner: "a better and a different one"): new colours, fonts
 * or a new design, "make it look different", "from scratch".
 */
const NEW_LOOK =
  /\b(?:new|different|fresh|another|other)\s+(?:\w+\s+)?(?:look|design|style|theme|colou?rs?|colou?r\s+scheme|palette|fonts?|typography|vibe|aesthetic)\b|\b(?:look|looks|feel|be|something|make\s+(?:it|this|the\s+site|my\s+site))\s+(?:\w+\s+)?different\b|\bdifferent\s+(?:one|ui)\b|\bfrom\s+scratch\b|\bchange\s+(?:the\s+|its\s+|my\s+|our\s+|all\s+(?:the\s+)?)?(?:colou?rs?|colou?r\s+scheme|palette|fonts?|typography|theme|look|style|design)\b|\b(?:completely|totally|entirely|fully)\s+re-?design\w*|\bre-?design\w*\s+(?:\w+\s+){0,3}(?:completely|totally|entirely|from\s+scratch)\b/i;
/** The look stays: "keep my colours", "same fonts", "polish it". */
const KEEP_LOOK =
  /\b(?:keep|keeping|same|preserve|retain|stick\s+(?:to|with))\s+(?:the\s+|its\s+|my\s+|our\s+|their\s+)?(?:(?:own|current|existing|present|site'?s|website'?s)\s+){0,2}(?:design|look|style|theme|colou?rs?|fonts?|brand(?:ing)?|palette|feel|vibe)\b|\bpolish\b/i;
/** Words about the look itself; "smooth scrolling and blur-in animations" alone is about motion. */
const LOOK_WORDS =
  /\b(?:improve|enhance|redesign|re-?style|revamp|refresh|moderni[sz]e|modern|upgrade|beautify|elevate|rework|uplift|better|nicer|prettier|premium|sleek|makeover|face-?lift|outdated|old-fashioned|ugly|aesthetic|stunning|beautiful|attractive|elegant|eye-catching|professional)\b|\blooks?\s+(?:so\s+|too\s+|very\s+|really\s+|kind of\s+|a bit\s+)?(?:old|dated|plain|bland|basic|boring|dull|cheap|amateur\w*|generic|bad|off)\b/i;

/** Asked for a different look for a site that is there: new colours, fonts, design. */
export function asksNewLook(prompt: string): boolean {
  return asksRestyle(prompt) && NEW_LOOK.test(prompt);
}

/** Said to keep the site's own look. */
export function asksKeepLook(prompt: string): boolean {
  return KEEP_LOOK.test(prompt) && !NEW_LOOK.test(prompt);
}

/** A change to the look that does not say whether the look stays or a new one comes: worth one question. */
export function asksLookUnsaid(prompt: string): boolean {
  return asksRestyle(prompt) && LOOK_WORDS.test(prompt) && !NEW_LOOK.test(prompt) && !KEEP_LOOK.test(prompt);
}

const ONLY_UI =
  /\b(?:only|just)\s+(?:change|touch|edit|update|improve|work on)?\s*(?:the\s+)?(?:ui|ui's|ux|design|look|looks|styles?|styling|css|visuals?|front-?end)\b|\b(?:ui|design|styling|css)[- ]only\b|\b(?:don'?t|do not|without|never)\s+(?:break|breaking|touch|touching|chang\w*)\s+(?:anything|the (?:logic|backend|functionality|features?|code)|other)|\bnothing (?:else|breaks?)\b|\bmake sure (?:nothing|it doesn'?t) break/i;

/** The person drew the line: the look changes and nothing else. */
export function asksUiOnly(prompt: string): boolean {
  return ONLY_UI.test(prompt);
}

/** Folders that hold the site's workings, not its look. */
const LOGIC_DIR = /^(?:lib|libs|api|apis|services?|store|stores|redux|state|utils?|helpers|hooks|context|contexts|providers|server|servers|backend|models?|routes|middlewares?|controllers?|config|db|database|prisma|supabase|migrations|scripts|python|functions|workers?|schemas?|types)$/i;
const BACKEND_TOP = /(?:^|[-_.])(?:backend|server|api)$/i;
const LOGIC_FILE =
  /^(?:package(?:-lock)?\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|\.env.*|vite\.config\.\w+|next\.config\.\w+|nuxt\.config\.\w+|svelte\.config\.\w+|astro\.config\.\w+|tsconfig.*\.json|jsconfig\.json|eslint\.config\.\w+|\.eslintrc.*|postcss\.config\.\w+|vercel\.json|netlify\.toml|dockerfile|docker-compose.*|\.gitignore|\.npmrc|middleware\.[jt]s)$/i;
const UI_EXT = /\.(?:css|scss|sass|less|pcss|[cm]?[jt]sx?|vue|svelte|astro|html?|svg|png|jpe?g|webp|avif|gif|ico|woff2?|ttf|otf|mdx?)$/i;

/**
 * Why a file is outside a UI-only change, or undefined when it is part of the look. `file` is from the workspace root
 * with forward slashes; `site` is the site's folder ('' for the workspace).
 */
export function notUiFile(file: string, site: string): string | undefined {
  const parts = file.split('/').filter(Boolean);
  const name = parts[parts.length - 1] ?? '';
  if (site && !file.startsWith(`${site}/`)) return 'outside the site';
  if (!site && parts.length > 1 && BACKEND_TOP.test(parts[0]!)) return 'part of the server';
  if (LOGIC_FILE.test(name)) return 'the project\'s setup';
  const inner = site ? parts.slice(site.split('/').length, -1) : parts.slice(0, -1);
  const logic = inner.find((dir) => LOGIC_DIR.test(dir));
  if (logic) return `in ${logic}/, the site's workings`;
  if (!UI_EXT.test(name)) return 'not part of the look';
  // A route handler or server code beside the pages (Next.js route.ts, a server action file).
  if (/^(?:route|actions?)\.[jt]s$/i.test(name)) return 'server code';
  return undefined;
}

const PACKAGER = /^(?:npm|pnpm|yarn|bun)$/i;
const CHANGES = /^(?:add|remove|rm|uninstall|un|update|up|upgrade)$/i;
const INSTALLS = /^(?:i|install|ci)$/i;
/** Flags whose value is the next word (npm install --prefix client). */
const VALUED = /^(?:--prefix|--registry|--cache|--dir|--cwd|--workspace|-w|-C)$/;

/**
 * Whether a command adds, removes or updates packages. Installing what is already listed is not that, with any flags,
 * redirects or pipes after it: `npm install 2>&1 | tail -20` was refused as a package named "2" (20 Dec), so the site
 * was never run.
 */
function changesPackages(command: string): boolean {
  for (const part of command.split(/&&|\|\||[;|]/)) {
    const words = part.replace(/\d*>&\d+|\d*>>?\s*\S+|<\s*\S+/g, ' ').trim().split(/\s+/).filter(Boolean);
    const at = words.findIndex((word) => PACKAGER.test(word));
    if (at < 0) continue;
    const [verb, ...rest] = words.slice(at + 1);
    if (!verb) continue;
    if (CHANGES.test(verb)) return true;
    if (!INSTALLS.test(verb)) continue;
    for (let i = 0; i < rest.length; i++) {
      if (VALUED.test(rest[i]!)) i++;
      else if (!rest[i]!.startsWith('-')) return true;
    }
  }
  return false;
}

/** Why a command is outside a UI-only change, or undefined. Installing what is already listed (npm install, npm ci) is fine. */
export function notUiCommand(command: string): string | undefined {
  const cmd = command.trim();
  if (changesPackages(cmd)) return "the project's packages stay as they are (for motion, add_motion needs none)";
  if (/\bnpx\s+(?:-y\s+)?(?:@tailwindcss\/upgrade|tailwindcss\s+init|shadcn(?:-ui)?(?:@\S+)?\s+(?:init|add))/i.test(cmd)) return "the project's setup stays as it is";
  if (/\bgit\s+(?:checkout|reset|restore|clean|stash|rebase|revert)\b/i.test(cmd)) return 'its history and files are not reset by hand (every change here can be undone from the panel)';
  if (/(?:^|[;&|]\s*)(?:rm|del|erase|rmdir|rd|Remove-Item|ri)\s/i.test(cmd)) return 'nothing is deleted in a change to the look';
  return undefined;
}

/** Imports that are the look, not the workings: components, icons, styles, pictures, React itself, motion and class helpers. */
const UI_MODULE =
  /(?:^|\/)(?:components?|ui|icons?|styles?|css|assets|images|fx|layouts?)(?:\/|$)|\.(?:css|scss|svg|png|jpe?g|webp|avif)$|^(?:react|react-dom|lucide-react|framer-motion|motion(?:\/react)?|clsx|classnames|tailwind-merge|@radix-ui\/.+|@headlessui\/.+)$/i;

/** A page's code without its import lines, and what it imports from where. */
function split(source: string): { code: string; imports: RegExpMatchArray[] } {
  const imports = [...source.matchAll(/^\s*import\s[^;]*?from\s*['"]([^'"]+)['"];?|^\s*import\s*['"][^'"]+['"];?/gm)];
  return { code: imports.reduce((text, m) => text.replace(m[0], ''), source), imports };
}

/**
 * The names a page works by: the handlers it attaches (onDrop={…}), and, each used outside its imports, its state
 * updates and hooks, requests, storage, navigation, and what it imports from the site's own logic.
 */
function workings(source: string): { props: Set<string>; names: Set<string> } {
  const { code, imports } = split(source);
  const props = new Set<string>();
  const names = new Set<string>();
  for (const m of code.matchAll(/\b(on[A-Z]\w*)\s*=\s*\{/g)) props.add(m[1]!);
  for (const m of code.matchAll(/\b((?:set|use)[A-Z]\w*)\s*\(/g)) names.add(m[1]!);
  for (const m of code.matchAll(/\b(fetch|axios|localStorage|sessionStorage|navigate|addEventListener|FormData|FileReader)\b/g)) names.add(m[1]!);
  for (const m of imports) {
    const from = m[1];
    if (!from || UI_MODULE.test(from)) continue;
    const named = /\{([^}]*)\}/.exec(m[0])?.[1] ?? '';
    for (const piece of named.split(',')) {
      const name = piece.trim().split(/\s+as\s+/).pop()?.trim();
      if (name && /^\w+$/.test(name) && new RegExp(`\\b${name}\\b`).test(code)) names.add(name);
    }
  }
  return { props, names };
}

/**
 * What a change to a page would drop of how it works, by name: a handler no longer attached, or a state update, hook or
 * call no longer used at all. 20 Dec: a "change only the UI" rewrite of a dashboard dropped its drag-and-drop upload
 * (onDrop, onDragOver) and a list update (setBooks), and its sign-in page's request.
 */
export function lostWorkings(before: string, after: string): string[] {
  const had = workings(before);
  const now = workings(after);
  const { code } = split(after);
  return [...[...had.props].filter((name) => !now.props.has(name)), ...[...had.names].filter((name) => !new RegExp(`\\b${name}\\b`).test(code))];
}

/** How often each class is named in a page's class="…" and className={…}. */
function classCounts(source: string): Map<string, number> {
  const counts = new Map<string, number>();
  const add = (text: string) => {
    for (const name of text.replace(/\$\{[^}]*\}/g, ' ').split(/\s+/)) if (/^[A-Za-z_-][\w:./[\]#%-]*$/.test(name)) counts.set(name, (counts.get(name) ?? 0) + 1);
  };
  for (const m of source.matchAll(/\bclass(?:Name)?\s*=\s*(?:"([^"]*)"|'([^']*)'|\{((?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*)\})/g)) {
    if (m[3] === undefined) add(m[1] ?? m[2] ?? '');
    else for (const s of m[3].matchAll(/"([^"\n]*)"|'([^'\n]*)'|`([^`]*)`/g)) add(s[1] ?? s[2] ?? s[3] ?? '');
  }
  return counts;
}

/** A utility that takes a colour: text-clay, bg-ink/40, border-t-clay. */
const COLOUR_UTILITY = /^(text|bg|border(?:-[trblxy])?|from|via|to|ring|fill|stroke|decoration|accent|caret|outline|divide|placeholder)-([a-z][a-z-]*?)(?:\/\d+)?$/;
/** What may follow those prefixes that is not one of the site's colours. */
const NOT_A_COLOUR =
  /^(?:white|black|transparent|current|inherit|xs|sm|base|lg|xl|left|right|center|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip|none|solid|dashed|dotted|double|hidden|cover|contain|auto|fixed|local|scroll|no-repeat|repeat|repeat-x|repeat-y|top|bottom|inset|offset|collapse|separate|thin|medium|thick|reverse|opacity|(?:gradient|linear|radial|conic|clip|origin|blend|repeat)-.*)$/;
/** First words of Tailwind's own utilities: a site's .shadow-soft does not make shadow-lg made up. */
const TAILWIND_FIRST = /^(?:text|bg|border|flex|grid|from|via|to|ring|shadow|font|leading|tracking|rounded|p|m|w|h|gap|space|min|max|items|justify|self|content|order|col|row|top|left|right|bottom|inset|z|opacity|transition|duration|ease|delay|animate|scale|rotate|translate|skew|blur|backdrop|drop|overflow|object|aspect|list|whitespace|break|line|underline|decoration|outline|fill|stroke|divide|cursor|select|pointer|sr|not|snap|scroll|mix|size|basis|grow|shrink)$/;

/**
 * Classes a change to a page made up: put where a class the site styles was, under the same kind of name, and styled by
 * nothing. 21 Dec: a restyle turned "eyebrow glass-chip" into "eyebrow-mono", "btn-light" into "btn-signal" and
 * "text-clay" into "text-signal"; none of the three exists, so twelve elements came out unstyled. `css` is the site's
 * stylesheets as they are now.
 */
export function madeUpClasses(before: string, after: string, css: string): { made: string; instead: string }[] {
  const styles = [...after.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]!);
  const defined = definedClasses([css, ...styles].join('\n'));
  const colours = new Set([...css.matchAll(/--color-([\w-]+?)(?:-\d+)?\s*:/g)].map((m) => m[1]!));
  const had = classCounts(before);
  const has = classCounts(after);
  const gone = [...had].filter(([name, count]) => (has.get(name) ?? 0) < count).map(([name]) => name);
  const out: { made: string; instead: string }[] = [];
  for (const [name] of has) {
    if (had.has(name) || defined.has(name) || /[:[\]]/.test(name)) continue;
    const colour = COLOUR_UTILITY.exec(name);
    if (colour) {
      // One of the site's colours swapped for a colour it does not have.
      if (colours.has(colour[2]!) || NOT_A_COLOUR.test(colour[2]!)) continue;
      const swapped = gone.find((old) => {
        const was = COLOUR_UTILITY.exec(old);
        return was && was[1] === colour[1] && colours.has(was[2]!);
      });
      if (swapped) out.push({ made: name, instead: swapped });
      continue;
    }
    // One of the site's own component classes swapped for a look-alike.
    const family = name.split('-')[0]!;
    if (TAILWIND_FIRST.test(family)) continue;
    const swapped = gone.find((old) => old.split('-')[0] === family && defined.has(old));
    if (swapped) out.push({ made: name, instead: swapped });
  }
  return out;
}

/** Text between a ">" and a "<" that is really code (a comparison in a script), not words on the page. */
const CODE_LIKE = /[;=()[\]]|&&|\|\||\b[a-z]\w*\.[a-z]\w*/;

/** The words a page shows, as plain lower-case words: tags, code, arrows and emoji left out. */
function plainWords(text: string): string {
  return text
    .replace(/&(?:nbsp|amp|mdash|ndash|apos|quot|rsquo|lsquo|ldquo|rdquo);/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .toLowerCase();
}

/**
 * The lines of text a page shows that a new version no longer shows anywhere: a heading, a sentence, a button's words.
 * Short labels (one word) are left out, and so are arrows and emoji that turned into icons. 20 Dec: "only change the
 * UI" came back with the home page's headline rewritten as "Your library, restyled."
 */
export function lostWords(before: string, after: string): string[] {
  // Inline tags and {" "} join the words around them: "Your library, <span>reimagined</span>." is one line.
  const joined = (source: string) => source.replace(/\{\s*["'`]\s*["'`]\s*\}/g, ' ').replace(/<\/?(?:span|strong|em|b|i|u|mark|small|br|sup|sub|wbr)\b[^>]*>/gi, ' ');
  const shown = (source: string) =>
    [...joined(source).matchAll(/>([^<>{}]*\p{L}[^<>{}]*)</gu)].map((m) => m[1]!.replace(/\s+/g, ' ').trim()).filter((line) => line.length >= 12 && line.includes(' ') && !CODE_LIKE.test(line));
  // Text split across tags or {" "} reads as one run: the page's words in order.
  const now = ` ${plainWords(after.replace(/\{\s*["'`]\s*["'`]\s*\}/g, ' ').replace(/<[^>]*>/g, ' '))} `;
  return [...new Set(shown(before))].filter((line) => {
    const words = plainWords(line);
    return words && !now.includes(` ${words} `);
  });
}
