import type { Workspace } from '../workspace/types';
import type { Problem } from './diagnose';

/**
 * The UI baseline that can be checked in the code, after ui-skills (github.com/ibelick/ui-skills, MIT): the mistakes a
 * model makes on every screen and nobody sees until a phone or a screen reader meets the page. One problem per file,
 * naming each mistake once with every line it is on, so a file's fix is one edit. Only what is certain from the source:
 * a rule that needs the rendered page (contrast, hierarchy) is not here.
 *
 * Every line, not the first: on 22 Nov a tester's jewellery desk showed "6 problems" to diagnose, each naming only its
 * first unlabelled input or icon button. The agent fixed that one, diagnosed again, met the next, and spent about 40
 * steps and 1M tokens a line at a time.
 */

interface Rule {
  id: string;
  /** Where each mistake starts, first to last. */
  test: (text: string) => number[];
  say: string;
}

/** The index of every match of `re` in `text`. */
const every = (re: RegExp) => (text: string) => [...text.matchAll(re)].map((m) => m.index);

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
function iconOnlyButton(text: string): number[] {
  const found: number[] = [];
  for (const tag of tags(text, 'button')) {
    if (tag.selfClosing || /\baria-label(?:ledby)?\s*=|\btitle\s*=/.test(tag.attrs)) continue;
    const close = text.indexOf('</button>', tag.end);
    if (close < 0) continue;
    const inside = text.slice(tag.end, close).trim();
    if (/^(?:<svg\b[\s\S]*<\/svg>|<svg\b[^>]*\/>|<[A-Z]\w*(?:\s[^<>]*)?\/>)$/.test(inside)) found.push(tag.at);
  }
  return found;
}

/**
 * A div or span with onClick and no role: not a button to the keyboard or a screen reader. A full-screen backdrop that
 * closes a dialog (fixed or absolute inset-0, or aria-hidden) is left alone; Escape and a close button do that job.
 */
function clickableBox(text: string): number[] {
  return [...tags(text, 'div'), ...tags(text, 'span')]
    .sort((a, b) => a.at - b.at)
    .filter((tag) => /\bonClick\s*=/.test(tag.attrs) && !/\brole\s*=|\baria-hidden\s*=|\binset-0\b/.test(tag.attrs))
    .map((tag) => tag.at);
}

/** outline-none in a class list that gives focus nothing else to show (no focus-visible:, focus: ring or border). */
function outlineGone(text: string): number[] {
  const found: number[] = [];
  for (const m of text.matchAll(/\bclass(?:Name)?\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*["'`]([^"'`]*)["'`]\s*\})/g)) {
    const list = m[1] ?? m[2] ?? m[3] ?? '';
    if (!/(?:^|\s)(?:focus:|focus-visible:)?outline-none(?:\s|$)/.test(list)) continue;
    if (/\bfocus-visible:|\bfocus:(?:ring|border|outline-(?!none)|shadow|bg|underline)|\bfocus-within:/.test(list)) continue;
    // Inside a <label> or wrapper that shows focus-within: the field's own outline is not needed.
    const before = text.slice(Math.max(0, m.index - 600), m.index);
    if (/focus-within:/.test(before.slice(before.lastIndexOf('<label') >= 0 ? before.lastIndexOf('<label') : before.length))) continue;
    found.push(m.index);
  }
  return found;
}

/** An <input> or <textarea> with no label of its own: no aria-label, no id a <label htmlFor> names, not inside a <label>. */
function unlabelledInput(text: string): number[] {
  const found: number[] = [];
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
    found.push(m.index);
  }
  return found;
}

const RULES: Rule[] = [
  {
    id: 'h-screen',
    test: every(/(?<![\w-])(?:min-|max-)?h-screen(?![\w-])/g),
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
    test: every(/onPaste\s*=\s*\{[^}]*preventDefault|addEventListener\(\s*["']paste["'][^)]*preventDefault/g),
    say: 'paste is blocked: people paste passwords, codes and addresses. Remove the paste block.',
  },
  {
    id: 'layout-animation',
    test: every(/(?<![\w-])transition-(?:\[(?:width|height|top|left|right|bottom|margin|padding)[^\]]*\]|(?:width|height|spacing|size|inset))(?![\w-])|transition\s*:\s*["'`]?\s*(?:width|height|top|left|margin|padding)\b/g),
    say: 'an animation of size or position (width, height, top, left, margin, padding): it reflows the page on every frame and stutters. Animate transform or opacity instead.',
  },
  {
    id: 'transition-all',
    test: every(/(?<![\w-:])transition-all(?![\w-])|transition\s*:\s*all\b|transition:\s*["'`]all\b/g),
    say: 'transition-all (transition: all): it animates every property that changes, layout included. Name them: transition-colors, transition-opacity, transition-transform.',
  },
  {
    id: 'no-zoom',
    test: every(/user-scalable\s*=\s*(?:no|0)|maximum-scale\s*=\s*1(?:\.0)?(?![\d.])/g),
    say: 'zoom is switched off (user-scalable=no or maximum-scale=1): people who need larger text cannot pinch to zoom. Keep only width=device-width, initial-scale=1.',
  },
  {
    id: 'div-button',
    test: clickableBox,
    say: 'a div or span with onClick: the keyboard cannot reach it and a screen reader does not call it a button. Use <button type="button"> for an action, a Link for navigation.',
  },
  {
    id: 'outline-none',
    test: outlineGone,
    say: 'outline-none with no focus style in its place: a keyboard user loses where they are. Add focus-visible:outline-2 focus-visible:outline-accent (or a ring) beside it.',
  },
  {
    id: 'z-index',
    test: every(/(?<![\w-])-?z-\[\d+\]|zIndex\s*:\s*(?:\d{3,}|[1-9]\d{2,})/g),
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
    const lineOf = (at: number) => text.slice(0, at).split('\n').length;
    const found: { at: number; lines: number[]; say: string }[] = [];
    for (const rule of RULES) {
      const at = rule.test(text);
      if (at.length) found.push({ at: at[0]!, lines: [...new Set(at.map(lineOf))], say: rule.say });
    }
    if (!found.length) continue;
    found.sort((a, b) => a.at - b.at);
    const rel = ws.relative(file);
    const where = (lines: number[]) => (lines.length === 1 ? ` (line ${lines[0]})` : ` (lines ${lines.slice(0, 15).join(', ')}${lines.length > 15 ? ` and ${lines.length - 15} more` : ''})`);
    const many = found.reduce((n, f) => n + f.lines.length, 0) > 1;
    problems.push({
      part: part.name,
      stage: 'design',
      file: base && rel.startsWith(`${base}/`) ? rel.slice(base.length + 1) : rel,
      line: lineOf(found[0]!.at),
      message: `UI: ${found.map((f) => `${f.say}${where(f.lines)}`).join(' Also: ')}${many ? ' Fix every line named here in one edit_file call with edits, then diagnose once.' : ''}`,
    });
  }
  return problems;
}

/** For tests: the rule ids that fire on a piece of source. */
export function uiMistakes(text: string): string[] {
  return RULES.filter((rule) => rule.test(text).length).map((rule) => rule.id);
}

/** For tests: the lines each rule fires on. */
export function uiMistakeLines(text: string): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const rule of RULES) {
    const at = rule.test(text);
    if (at.length) out[rule.id] = at.map((i) => text.slice(0, i).split('\n').length);
  }
  return out;
}
