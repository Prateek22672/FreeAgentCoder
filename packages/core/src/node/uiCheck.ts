import type { Workspace } from '../workspace/types';
import type { Problem } from './diagnose';

/**
 * The UI baseline that can be checked in the code, after ui-skills (github.com/ibelick/ui-skills, MIT): the mistakes a
 * model makes on every screen and nobody sees until a phone or a screen reader meets the page. One problem per file,
 * naming each mistake once with its first line, so a fix is one edit. Only what is certain from the source: a rule that
 * needs the rendered page (contrast, hierarchy) is not here.
 */

interface Rule {
  id: string;
  test: (text: string) => number | undefined;
  say: string;
}

/** The index of the first match of `re` in `text`, or undefined. */
const first = (re: RegExp) => (text: string) => {
  re.lastIndex = 0;
  const m = re.exec(text);
  return m ? m.index : undefined;
};

/**
 * The tags named `name` with their attributes and where each tag ends: a JSX attribute may hold an arrow function or a
 * comparison (onClick={() => a > b}), so the tag ends at the first ">" outside braces and quotes.
 */
function tags(text: string, name: string): { at: number; attrs: string; end: number; selfClosing: boolean }[] {
  const out: { at: number; attrs: string; end: number; selfClosing: boolean }[] = [];
  const open = new RegExp(`<${name}(?![\\w-])`, 'g');
  for (const m of text.matchAll(open)) {
    let depth = 0;
    let quote = '';
    let i = m.index + m[0].length;
    for (; i < text.length; i++) {
      const c = text[i]!;
      if (quote) {
        if (c === quote) quote = '';
      } else if (c === '"' || c === "'" || c === '`') quote = c;
      else if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (c === '>' && depth <= 0) break;
    }
    const attrs = text.slice(m.index + m[0].length, i);
    out.push({ at: m.index, attrs, end: i + 1, selfClosing: attrs.trimEnd().endsWith('/') });
  }
  return out;
}

/** A <button> whose only content is an icon (an <svg> or an icon component), with no aria-label, aria-labelledby or title. */
function iconOnlyButton(text: string): number | undefined {
  for (const tag of tags(text, 'button')) {
    if (tag.selfClosing || /\baria-label(?:ledby)?\s*=|\btitle\s*=/.test(tag.attrs)) continue;
    const close = text.indexOf('</button>', tag.end);
    if (close < 0) continue;
    const inside = text.slice(tag.end, close).trim();
    if (/^(?:<svg\b[\s\S]*<\/svg>|<svg\b[^>]*\/>|<[A-Z]\w*(?:\s[^<>]*)?\/>)$/.test(inside)) return tag.at;
  }
  return undefined;
}

/** An <input> or <textarea> with no label of its own: no aria-label, no id a <label htmlFor> names, not inside a <label>. */
function unlabelledInput(text: string): number | undefined {
  const named = new Set([...text.matchAll(/htmlFor\s*=\s*\{?\s*["'`]([\w-]+)/g)].map((m) => m[1]));
  for (const m of [...tags(text, 'input'), ...tags(text, 'textarea')].sort((a, b) => a.at - b.at).map((t) => ({ index: t.at, attrs: t.attrs }))) {
    const attrs = m.attrs;
    if (/\btype\s*=\s*["'](?:hidden|submit|button|checkbox|radio|reset|image|file)["']/.test(attrs)) continue;
    if (/\{\s*\.\.\./.test(attrs) || /\baria-label(?:ledby)?\s*=/.test(attrs)) continue;
    const id = /\bid\s*=\s*["']([\w-]+)["']/.exec(attrs)?.[1];
    if (id && named.has(id)) continue;
    // Inside a <label> … </label>: the nearest opening label before it is not yet closed.
    const before = text.slice(0, m.index);
    if (before.lastIndexOf('<label') > before.lastIndexOf('</label>')) continue;
    return m.index;
  }
  return undefined;
}

const RULES: Rule[] = [
  {
    id: 'h-screen',
    test: first(/(?<![\w-])(?:min-|max-)?h-screen(?![\w-])/g),
    say: 'h-screen: on a phone the address bar covers its bottom. Use min-h-dvh (or h-dvh).',
  },
  {
    id: 'icon-button',
    test: iconOnlyButton,
    say: 'a button with only an icon and no name: a screen reader says just "button". Give it aria-label="…" (or use Button with icon="…", which names it).',
  },
  {
    id: 'input-label',
    test: unlabelledInput,
    say: 'an input with no label: a placeholder is not one. Use Input label="…", a <label> around it, or aria-label.',
  },
  {
    id: 'paste',
    test: first(/onPaste\s*=\s*\{[^}]*preventDefault|addEventListener\(\s*["']paste["'][^)]*preventDefault/g),
    say: 'paste is blocked: people paste passwords, codes and addresses. Remove the paste block.',
  },
  {
    id: 'layout-animation',
    test: first(/(?<![\w-])transition-(?:\[(?:width|height|top|left|right|bottom|margin|padding)[^\]]*\]|(?:width|height|spacing|size|inset))(?![\w-])|transition\s*:\s*["'`]?\s*(?:width|height|top|left|margin|padding)\b/g),
    say: 'an animation of size or position (width, height, top, left, margin, padding): it reflows the page on every frame and stutters. Animate transform or opacity instead.',
  },
  {
    id: 'z-index',
    test: first(/(?<![\w-])-?z-\[\d+\]|zIndex\s*:\s*(?:\d{3,}|[1-9]\d{2,})/g),
    say: 'an arbitrary z-index (z-[999], zIndex 9999): layers fight each other. Use the scale z-10, z-20, z-30, z-40, z-50.',
  },
];

/** Files the person's pages are made of: not the kit we wrote (src/components/ui.tsx and widgets.tsx are checked by us). */
const PAGE = /\.(?:[jt]sx|html|vue|svelte|astro)$/;
const OURS = /(?:^|[\\/])(?:node_modules|dist|build|\.next)[\\/]|[\\/]components[\\/](?:ui|widgets|sections|kit)\.tsx$/;

export async function uiCheck(ws: Workspace, part: { dir: string; name: string }, files: string[]): Promise<Problem[]> {
  const problems: Problem[] = [];
  const base = ws.relative(part.dir);
  for (const file of files.filter((f) => PAGE.test(f) && !OURS.test(f))) {
    const text = await ws.readFile(file).catch(() => undefined);
    if (text === undefined) continue;
    const found: { at: number; say: string }[] = [];
    for (const rule of RULES) {
      const at = rule.test(text);
      if (at !== undefined) found.push({ at, say: rule.say });
    }
    if (!found.length) continue;
    found.sort((a, b) => a.at - b.at);
    const rel = ws.relative(file);
    problems.push({
      part: part.name,
      stage: 'design',
      file: base && rel.startsWith(`${base}/`) ? rel.slice(base.length + 1) : rel,
      line: text.slice(0, found[0]!.at).split('\n').length,
      message: `UI: ${found.map((f) => f.say).join(' Also: ')}`,
    });
  }
  return problems;
}

/** For tests: the rule ids that fire on a piece of source. */
export function uiMistakes(text: string): string[] {
  return RULES.filter((rule) => rule.test(text) !== undefined).map((rule) => rule.id);
}
