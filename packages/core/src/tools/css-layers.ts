import type { Workspace } from '../workspace/types';

/**
 * CSS that silently cancels Tailwind. In Tailwind CSS 4 the framework's styles
 * sit in cascade layers, and a rule outside every layer beats them all,
 * whatever its specificity. A real portfolio started its index.css with
 * `@import "tailwindcss"` and then `*, *::before, *::after { margin: 0;
 * padding: 0 }`: every p-6, mb-16 and px-3 in the markup did nothing, the
 * cards lost their padding and the headings sat on the grid, and the agent
 * spent a million tokens looking for the cause in its button component. Read
 * after every write of a stylesheet in a Tailwind 4 project, so the model
 * hears about it while the file is fresh.
 */

export interface UnlayeredRule {
  /** 1-based line of the selector. */
  line: number;
  selector: string;
  /** The properties that override utilities. */
  properties: string[];
  /** A universal selector (`*`, `*::before`) that clears margins or padding: every spacing class is gone. */
  universal: boolean;
}

const TAILWIND_IMPORT = /@import\s+(?:url\(\s*)?["']tailwindcss(?:\/[\w-]+)?["']/;
/** Groups whose rules are as unlayered as the group itself. */
const GROUPS = new Set(['media', 'supports', 'container', 'document', 'scope', 'starting-style']);
/** What a utility class sets on an element, and an element rule outside a layer would undo. */
const OVERRIDES =
  /^(?:margin|padding|font-size|font-weight|line-height|color|background|border|display|text-decoration|letter-spacing|text-align|text-transform|width|height|max-width|min-height|gap|list-style|border-radius|box-shadow)(?:-|$)/;
const SPACING = /^(?:margin|padding)(?:-|$)/;
/** Elements whose own styles are expected: the page and the root, which rarely carry utility classes. */
const PAGE = /^(?:html|body)$/;

/** The source with comments blanked, keeping line breaks so line numbers stay right. */
function withoutComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
}

function closing(css: string, open: number): number {
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return i;
  }
  return css.length;
}

/**
 * The element a global selector part styles: `*`, or a tag name (`a`, `section h2`). Undefined when a class, id
 * or attribute appears anywhere in it: `.card > p` is scoped to the author's own markup, `p` is every paragraph.
 */
function subject(part: string): string | undefined {
  const bare = part.replace(/::?[\w-]+(?:\([^)]*\))?/g, '');
  if (/[.#[]/.test(bare)) return undefined;
  return bare.trim().split(/\s*[>+~]\s*|\s+/).pop() || '*';
}

function properties(body: string): string[] {
  const names = new Set<string>();
  // Only the rule's own declarations: nested blocks are left out.
  const own = body.replace(/\{[^{}]*\}/g, ' ');
  for (const m of own.matchAll(/(?:^|[;{\s])([a-z-]+)\s*:/g)) names.add(m[1]!);
  return [...names];
}

/**
 * Rules outside every @layer that override utility classes: on `*`, the
 * margin and padding reset; on an element (a, button, h1, p, img…), any box
 * or text property a utility also sets. Empty unless the stylesheet imports
 * Tailwind CSS 4 or `tailwind4` says the project uses it.
 */
export function unlayeredRules(source: string, tailwind4 = false): UnlayeredRule[] {
  if (!tailwind4 && !TAILWIND_IMPORT.test(source)) return [];
  const css = withoutComments(source);
  const found: UnlayeredRule[] = [];
  const lineAt = (index: number) => css.slice(0, index).split('\n').length;
  const scan = (from: number, to: number, layered: boolean) => {
    let i = from;
    while (i < to) {
      const brace = css.indexOf('{', i);
      const semi = css.indexOf(';', i);
      const close = css.indexOf('}', i);
      if (brace === -1 || brace >= to || (close !== -1 && close < brace)) return;
      if (semi !== -1 && semi < brace) {
        // A statement such as @import or @source.
        i = semi + 1;
        continue;
      }
      const prelude = css.slice(i, brace).trim();
      const end = closing(css, brace);
      const at = /^@([\w-]+)/.exec(prelude)?.[1]?.toLowerCase();
      if (at === 'layer') scan(brace + 1, end, true);
      else if (at && GROUPS.has(at)) scan(brace + 1, end, layered);
      else if (!at && !layered) {
        const props = properties(css.slice(brace + 1, end));
        const targets = prelude.split(',').map(subject).filter((s): s is string => !!s && !PAGE.test(s));
        const universal = targets.includes('*');
        const hits = props.filter((p) => (universal ? SPACING.test(p) : OVERRIDES.test(p)));
        const elements = targets.filter((t) => t !== '*');
        if (hits.length && (universal || elements.length)) {
          const offset = i + (css.slice(i, brace).length - css.slice(i, brace).trimStart().length);
          found.push({ line: lineAt(offset), selector: prelude.replace(/\s+/g, ' '), properties: hits, universal });
        }
      }
      i = end + 1;
    }
  };
  scan(0, css.length, false);
  return found;
}

/** What to tell the model about one stylesheet, or undefined when nothing in it cancels the utilities. */
export function layerNote(file: string, source: string, tailwind4 = false): string | undefined {
  const rules = unlayeredRules(source, tailwind4);
  if (!rules.length) return undefined;
  const lines = rules.slice(0, 5).map((rule) =>
    rule.universal
      ? `- line ${rule.line}: \`${rule.selector} { ${rule.properties.join('; ')} }\` makes every margin and padding class (p-6, mb-4, px-3, space-y-4…) do nothing. Tailwind's own reset already clears margins and padding: delete these declarations.`
      : `- line ${rule.line}: \`${rule.selector} { ${rule.properties.join('; ')} }\` overrides the classes that set ${rule.properties.length === 1 ? 'that property' : 'those properties'} on those elements.`,
  );
  return [
    `Problem in ${file}: in Tailwind CSS 4, CSS outside @layer beats every utility class whatever its specificity, so these rules cancel the classes in the markup:`,
    ...lines,
    ...(rules.length > 5 ? [`- and ${rules.length - 5} more like them.`] : []),
    'Fix it now, in one edit: put element styles inside `@layer base { … }` and your own classes (.btn, .card…) inside `@layer components { … }`. The utilities in the markup then win, as they should.',
  ].join('\n');
}

/** Whether the project holding `dir` uses Tailwind CSS 4: its package.json, up to four folders up, lists it. */
async function usesTailwind4(workspace: Workspace, dir: string): Promise<boolean> {
  let current = dir;
  for (let i = 0; i < 5 && workspace.isInside(current); i++) {
    const text = await workspace.readFile(workspace.join(current, 'package.json')).catch(() => undefined);
    if (text !== undefined) {
      if (/"@tailwindcss\/(?:vite|postcss|cli)"/.test(text)) return true;
      const version = /"tailwindcss"\s*:\s*"[\^~>=\s]*(\d+)/.exec(text)?.[1];
      return version !== undefined && Number(version) >= 4;
    }
    const parent = workspace.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return false;
}

/** Notes for the stylesheets just written: rules that cancel Tailwind's utilities. */
export async function cascadeNote(workspace: Workspace, paths: string[]): Promise<string | undefined> {
  const notes: string[] = [];
  for (const file of paths) {
    if (!/\.(?:css|pcss|postcss)$/i.test(file)) continue;
    const source = await workspace.readFile(file).catch(() => undefined);
    if (!source) continue;
    const tailwind4 = TAILWIND_IMPORT.test(source) || (await usesTailwind4(workspace, workspace.dirname(file)));
    const note = layerNote(workspace.relative(file), source, tailwind4);
    if (note) notes.push(note);
  }
  return notes.length ? notes.join('\n\n') : undefined;
}
