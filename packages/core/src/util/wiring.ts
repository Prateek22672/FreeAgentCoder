import type { Workspace } from '../workspace/types';

/**
 * Components and the places that draw them, checked against each other: what a component takes (its props) and what
 * each `<Component …>` gives it. On 22 Nov a tester's jewellery desk was written screen by screen and App.jsx last. By
 * then the screens' text had left the history, so App gave setOrders where BillingDesk called onCompleteSale, setItems
 * where InventoryView called onAddItem, and activity where ActivityLogsView read logs. The build passed (JSX never
 * checks props in JavaScript), every sale threw, and nine Continues went to restyling the page. Nothing else catches
 * it in a .jsx project, so it is said the moment either side is written, and by diagnose.
 */

const CODE = /\.[cm]?[jt]sx?$/i;
const SKIP_DIR = new Set(['node_modules', 'dist', 'build', 'out', '.git', '.next', '.vite', 'coverage', '.turbo', '.svelte-kit', '.freeagentcoder']);
const EXTENSIONS = ['.tsx', '.jsx', '.ts', '.js', '.mjs'];
const KEYWORDS = new Set(['return', 'typeof', 'case', 'in', 'of', 'void', 'yield', 'await', 'else', 'do', 'throw', 'new', 'delete']);

interface Prop {
  name: string;
  /** How the body reaches it: its local name, or props.name when the component takes one object. */
  local: string;
  hasDefault: boolean;
}

export interface ComponentShape {
  name: string;
  props: Prop[];
  /** Takes the rest (...rest) or passes its props on whole: any name may be meant for it. */
  open: boolean;
  /** Takes nothing at all. */
  none: boolean;
  /** Props it calls, or hands to an element as its handler, with no check that they came: kind and line of first use. */
  actions: Map<string, { kind: 'call' | 'handler'; line: number }>;
  defaultExport: boolean;
}

const lineAt = (src: string, at: number) => src.slice(0, at).split('\n').length;
const escape = (s: string) => s.replace(/[$.]/g, (c) => `\\${c}`);

/** Index just past the bracket that closes the one at `open`, skipping strings, template literals and comments; -1 if none. */
export function closeOf(src: string, open: number): number {
  const closer: Record<string, string> = { '{': '}', '(': ')', '[': ']' };
  const stack: string[] = [];
  for (let i = open; i < src.length; i++) {
    const c = src[i]!;
    if (c === '/' && src[i + 1] === '/') {
      const end = src.indexOf('\n', i);
      if (end < 0) return -1;
      i = end;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      if (end < 0) return -1;
      i = end + 1;
      continue;
    }
    if (c === '`') {
      for (i++; i < src.length && src[i] !== '`'; i++) {
        if (src[i] === '\\') i++;
        else if (src[i] === '$' && src[i + 1] === '{') {
          const end = closeOf(src, i + 1);
          if (end < 0) return -1;
          i = end - 1;
        }
      }
      continue;
    }
    if (c === '"' || c === "'") {
      // A quote in JSX text ("Don't") is not a string: a string starts where an expression can.
      const before = src.slice(Math.max(0, i - 12), i).trimEnd();
      const word = /([A-Za-z_$][\w$]*)$/.exec(before)?.[1];
      if (before && /[\w$)\]]$/.test(before) && !(word && KEYWORDS.has(word))) continue;
      for (i++; i < src.length && src[i] !== c && src[i] !== '\n'; i++) if (src[i] === '\\') i++;
      continue;
    }
    if (closer[c]) stack.push(closer[c]!);
    else if (c === '}' || c === ')' || c === ']') {
      if (stack.pop() !== c) return -1;
      if (!stack.length) return i + 1;
    }
  }
  return -1;
}

/** The entries of a destructuring pattern's inside, split at its own commas. */
function entries(pattern: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i]!;
    if (c === '{' || c === '(' || c === '[') {
      const end = closeOf(pattern, i);
      if (end > 0) i = end - 1;
      else depth++;
    } else if (c === '"' || c === "'" || c === '`') {
      const end = pattern.indexOf(c, i + 1);
      if (end > 0) i = end;
    } else if (c === ',' && depth === 0) {
      out.push(pattern.slice(start, i));
      start = i + 1;
    }
  }
  out.push(pattern.slice(start));
  return out.map((e) => e.trim()).filter(Boolean);
}

/** Props from a destructuring pattern ({ a, b = 1, c: d, ...rest }). */
function fromPattern(pattern: string): { props: Prop[]; open: boolean } {
  const props: Prop[] = [];
  let open = false;
  for (const entry of entries(pattern)) {
    if (entry.startsWith('...')) {
      open = true;
      continue;
    }
    const m = /^([A-Za-z_$][\w$]*)\s*(?::\s*([A-Za-z_$][\w$]*))?\s*(=)?/.exec(entry);
    if (!m) continue;
    props.push({ name: m[1]!, local: m[2] ?? m[1]!, hasDefault: !!m[3] });
  }
  return { props, open };
}

/** Where a function's body ends, from just after its parameter list. */
function bodyEnd(src: string, after: number): number {
  let i = after;
  while (i < src.length && /\s/.test(src[i]!)) i++;
  // A TypeScript return type (): JSX.Element {.
  if (src[i] === ':') {
    const brace = src.indexOf('{', i);
    const arrow = src.indexOf('=>', i);
    i = arrow >= 0 && (brace < 0 || arrow < brace) ? arrow : brace;
    if (i < 0) return src.length;
  }
  if (src.startsWith('=>', i)) {
    i += 2;
    while (i < src.length && /\s/.test(src[i]!)) i++;
  }
  if (src[i] === '{' || src[i] === '(') {
    const end = closeOf(src, i);
    return end > 0 ? end : src.length;
  }
  const line = src.indexOf('\n', i);
  return line < 0 ? src.length : line;
}

const DEF = new RegExp(
  [
    // function Name(  ·  export default function Name(  ·  memo(function Name(
    String.raw`(?:^|[\s;(,])(export\s+default\s+|export\s+)?(?:async\s+)?function\s+([A-Z][\w$]*)\s*(?:<[^>()]*>)?\s*\(`,
    // const Name = (  ·  const Name: FC<P> = (  ·  const Name = memo((  ·  const Name = forwardRef((
    String.raw`(?:^|[\s;])(export\s+)?(?:const|let)\s+([A-Z][\w$]*)\s*(?::[^=;\n]+)?=\s*(?:(?:React\.)?(?:memo|forwardRef)\s*\(\s*)?(?:async\s*)?(?:<[^>()]*>\s*)?\(`,
  ].join('|'),
  'gm',
);

/** The components a file defines, with what each takes and what it calls. */
export function componentsIn(src: string): ComponentShape[] {
  const out: ComponentShape[] = [];
  const defaultName =
    /export\s+default\s+(?:async\s+)?function\s+([A-Z][\w$]*)/.exec(src)?.[1] ??
    /export\s+default\s+(?:React\.)?(?:memo|forwardRef)?\(?\s*([A-Z][\w$]*)\s*\)?\s*;?\s*$/m.exec(src)?.[1];
  for (const m of src.matchAll(DEF)) {
    const name = m[2] ?? m[4];
    if (!name || out.some((c) => c.name === name)) continue;
    const paren = m.index + m[0].length - 1;
    const close = closeOf(src, paren);
    if (close < 0) continue;
    const params = src.slice(paren + 1, close - 1).trim();
    const end = bodyEnd(src, close);
    const body = src.slice(close, end);
    let props: Prop[] = [];
    let open = false;
    let none = false;
    if (!params) none = true;
    else if (params.startsWith('{')) {
      const patternEnd = closeOf(params, 0);
      ({ props, open } = fromPattern(params.slice(1, patternEnd > 0 ? patternEnd - 1 : params.length)));
    } else {
      const object = /^([A-Za-z_$][\w$]*)/.exec(params)?.[1];
      if (!object) continue;
      // props.name, and const { a, b } = props in the body.
      const seen = new Map<string, Prop>();
      for (const use of body.matchAll(new RegExp(`(?<![\\w$.])${escape(object)}\\.([A-Za-z_$][\\w$]*)`, 'g'))) {
        if (!seen.has(use[1]!)) seen.set(use[1]!, { name: use[1]!, local: `${object}.${use[1]}`, hasDefault: false });
      }
      for (const d of body.matchAll(new RegExp(`(?:const|let)\\s*\\{([^}]*)\\}\\s*=\\s*${escape(object)}\\b`, 'g'))) {
        const found = fromPattern(d[1]!);
        open ||= found.open;
        for (const p of found.props) seen.set(p.name, p);
      }
      // Handed on whole ({...props}, or props given to another function): any name may be for something else.
      if (new RegExp(`\\{\\s*\\.\\.\\.${escape(object)}\\s*\\}|\\(\\s*${escape(object)}\\s*[,)]`).test(body)) open = true;
      props = [...seen.values()];
    }
    const actions = new Map<string, { kind: 'call' | 'handler'; line: number }>();
    for (const prop of props) {
      if (prop.hasDefault) continue;
      const local = escape(prop.local);
      const guarded = new RegExp(
        `(?<![\\w$.])${local}\\s*(?:&&|\\|\\||\\?\\?|\\?(?!\\.)|\\?\\.)|typeof\\s+${local}\\b|!\\s*${local}(?![\\w$])|if\\s*\\(\\s*${local}\\s*\\)|${local}\\s*(?:===?|!==?)\\s*(?:undefined|null)`,
      );
      if (guarded.test(body)) continue;
      const call = new RegExp(`(?<![\\w$.])${local}\\s*\\(`).exec(body);
      const handler = new RegExp(`\\bon[A-Z]\\w*\\s*=\\s*\\{\\s*${local}\\s*\\}`).exec(body);
      const first = [call && { kind: 'call' as const, at: call.index }, handler && { kind: 'handler' as const, at: handler.index }]
        .filter((x): x is { kind: 'call' | 'handler'; at: number } => !!x)
        .sort((a, b) => a.at - b.at)[0];
      if (first) actions.set(prop.name, { kind: first.kind, line: lineAt(src, close + first.at) });
    }
    out.push({ name, props, open, none, actions, defaultExport: name === defaultName || /^export\s+default/.test(m[1] ?? '') });
  }
  return out;
}

export interface Usage {
  given: Set<string>;
  /** {...something} among its attributes: what it gives cannot be known. */
  spread: boolean;
  line: number;
}

/** Each `<Name …>` in a file, with the props it gives. */
export function usagesOf(src: string, local: string): Usage[] {
  const out: Usage[] = [];
  for (const m of src.matchAll(new RegExp(`<${escape(local)}(?=[\\s/>])`, 'g'))) {
    const given = new Set<string>();
    let spread = false;
    let i = m.index + m[0].length;
    for (let guard = 0; guard < 200 && i < src.length; guard++) {
      while (i < src.length && /\s/.test(src[i]!)) i++;
      if (src.startsWith('/>', i)) break;
      if (src[i] === '>') {
        given.add('children');
        break;
      }
      if (src[i] === '{') {
        if (/^\{\s*\.\.\./.test(src.slice(i, i + 8))) spread = true;
        const end = closeOf(src, i);
        if (end < 0) break;
        i = end;
        continue;
      }
      const name = /^[A-Za-z_$][\w$:.-]*/.exec(src.slice(i, i + 80))?.[0];
      if (!name) break;
      given.add(name);
      i += name.length;
      while (i < src.length && /\s/.test(src[i]!)) i++;
      if (src[i] !== '=') continue;
      i++;
      while (i < src.length && /\s/.test(src[i]!)) i++;
      if (src[i] === '{') {
        const end = closeOf(src, i);
        if (end < 0) break;
        i = end;
      } else if (src[i] === '"' || src[i] === "'") {
        const end = src.indexOf(src[i]!, i + 1);
        if (end < 0) break;
        i = end + 1;
      }
    }
    out.push({ given, spread, line: lineAt(src, m.index) });
  }
  return out;
}

/** The local components a file imports: local name, the specifier, and which export (default, or a name). */
function localImports(src: string): { local: string; spec: string; exported: string }[] {
  const out: { local: string; spec: string; exported: string }[] = [];
  for (const m of src.matchAll(/import\s+(?!type\b)(?:([A-Z][\w$]*)\s*,?\s*)?(?:\{([^}]*)\})?\s*from\s*['"]((?:\.{1,2}|@|~)\/[^'"]+)['"]/g)) {
    if (m[1]) out.push({ local: m[1], spec: m[3]!, exported: 'default' });
    for (const part of (m[2] ?? '').split(',')) {
      const named = /^\s*(?:type\s+)?([A-Z][\w$]*)(?:\s+as\s+([A-Z][\w$]*))?\s*$/.exec(part);
      if (named && !/^\s*type\s/.test(part)) out.push({ local: named[2] ?? named[1]!, spec: m[3]!, exported: named[1]! });
    }
  }
  return out;
}

type Reader = (abs: string) => Promise<string | undefined>;

async function resolveSpec(ws: Workspace, from: string, spec: string, read: Reader): Promise<string | undefined> {
  let base: string;
  if (spec.startsWith('.')) base = ws.resolve(`${ws.relative(ws.dirname(from)) || '.'}/${spec}`);
  else base = ws.resolve(`${(await srcRoot(ws, from)) ?? 'src'}/${spec.slice(2)}`);
  const candidates = CODE.test(base) ? [base] : [...EXTENSIONS.map((e) => base + e), ...EXTENSIONS.map((e) => ws.join(base, `index${e}`))];
  for (const file of candidates) if ((await read(file)) !== undefined) return file;
  return undefined;
}

/** For "@/x": the src folder beside the nearest package.json, as a root-relative path. */
async function srcRoot(ws: Workspace, from: string): Promise<string | undefined> {
  let dir = ws.dirname(from);
  for (let i = 0; i < 8; i++) {
    if (await ws.stat(ws.join(dir, 'package.json'))) return `${ws.relative(dir) || '.'}/src`;
    const up = ws.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return undefined;
}

export interface WiringIssue {
  parent: string;
  line: number;
  component: string;
  componentFile: string;
  message: string;
}

const list = (names: string[]) => names.slice(0, 8).join(', ') + (names.length > 8 ? ` and ${names.length - 8} more` : '');

/** What does not match between one `<Component>` and the component itself, said once; undefined when they agree. */
export function mismatch(shape: ComponentShape, use: Usage, parent: string, componentFile: string): string | undefined {
  if (use.spread || shape.open || shape.none) return undefined;
  const takes = new Set(shape.props.map((p) => p.name));
  const missing = [...shape.actions.entries()].filter(([name]) => !use.given.has(name));
  // What any element may be given (a class, a key) says nothing about two sides disagreeing.
  const unread = [...use.given].filter((n) => !takes.has(n) && !/^(?:key|ref|children|className|style|id|aria-.*|data-.*)$/.test(n));
  const unfed = shape.props.filter((p) => !use.given.has(p.name) && !shape.actions.has(p.name)).map((p) => p.name);
  if (!missing.length && !(unread.length && unfed.length)) return undefined;
  const short = componentFile.split('/').pop()!;
  const parts: string[] = [];
  if (missing.length) {
    const calls = missing.filter(([, a]) => a.kind === 'call');
    const handlers = missing.filter(([, a]) => a.kind === 'handler');
    if (calls.length) parts.push(`is never given ${list(calls.map(([n]) => n))}, which ${componentFile} calls (line ${calls[0]![1].line}): that action throws "${calls[0]![0]} is not a function"`);
    if (handlers.length) parts.push(`is never given ${list(handlers.map(([n]) => n))}, which ${componentFile} puts on a button or field (line ${handlers[0]![1].line}): it does nothing when used`);
  }
  if (unread.length) parts.push(`is given ${list(unread)}, which ${short} never reads`);
  if (unfed.length && unread.length) parts.push(`${short} reads ${list(unfed)}, never given${shape.props.some((p) => unfed.includes(p.name) && p.hasDefault) ? ' (so it stays at its default)' : ''}`);
  return `<${shape.name}> in ${parent} (line ${use.line}) ${parts.join('; ')}. Make the two agree: give it what it uses, or change ${short} to use what it is given.`;
}

/** The issues in one file that draws components: each local component it imports (or defines) and draws, checked. */
export async function parentIssues(ws: Workspace, file: string, read: Reader, cache = new Map<string, ComponentShape[]>()): Promise<WiringIssue[]> {
  const src = await read(file);
  if (src === undefined || !/<[A-Z]/.test(src)) return [];
  const shapes = async (abs: string) => {
    if (!cache.has(abs)) cache.set(abs, componentsIn((await read(abs)) ?? ''));
    return cache.get(abs)!;
  };
  const parent = ws.relative(file);
  const issues: WiringIssue[] = [];
  const check = (shape: ComponentShape, local: string, componentFile: string) => {
    for (const use of usagesOf(src, local)) {
      const message = mismatch(shape, use, parent, componentFile);
      if (message && !issues.some((i) => i.message === message)) issues.push({ parent, line: use.line, component: shape.name, componentFile, message });
    }
  };
  for (const own of await shapes(file)) check(own, own.name, parent);
  for (const imp of localImports(src)) {
    const target = await resolveSpec(ws, file, imp.spec, read);
    if (!target || target === file) continue;
    const found = await shapes(target);
    const shape = imp.exported === 'default' ? (found.find((c) => c.defaultExport) ?? (found.length === 1 ? found[0] : undefined)) : found.find((c) => c.name === imp.exported);
    if (shape) check(shape, imp.local, ws.relative(target));
  }
  return issues;
}

/** The project's code files, nearest first, without dependencies or build output. */
export async function codeFiles(ws: Workspace, dir = ws.root, limit = 400): Promise<string[]> {
  const out: string[] = [];
  const queue = [dir];
  while (queue.length && out.length < limit) {
    const current = queue.shift()!;
    const items = await ws.listDir(current).catch(() => []);
    for (const item of items) {
      if (item.type === 'dir') {
        if (!SKIP_DIR.has(item.name) && !item.name.startsWith('.') && !item.symlink) queue.push(ws.join(current, item.name));
      } else if (CODE.test(item.name) && !/\.(?:test|spec|d)\.[cm]?[jt]sx?$/.test(item.name)) out.push(ws.join(current, item.name));
      if (out.length >= limit) break;
    }
  }
  return out;
}

/** Every mismatch in the project (or in the files given): for diagnose and the problems check. */
export async function wiringIssues(ws: Workspace, dir = ws.root, files?: string[]): Promise<WiringIssue[]> {
  const read: Reader = (abs) => ws.readFile(abs).catch(() => undefined);
  const cache = new Map<string, ComponentShape[]>();
  const issues: WiringIssue[] = [];
  for (const file of files?.filter((f) => CODE.test(f)) ?? (await codeFiles(ws, dir))) issues.push(...(await parentIssues(ws, file, read, cache)));
  return issues;
}

/**
 * What to tell the model right after it writes `abs` with `content`: the mismatches the file has as a parent (what it
 * draws), and as a component (every file that draws it). Each list is short; nothing is said when all agree.
 */
export async function wiringNote(ws: Workspace, abs: string, content: string): Promise<string> {
  if (!CODE.test(abs) || !/<[A-Z]|function\s+[A-Z]|const\s+[A-Z][\w$]*\s*(?::[^=]+)?=\s*\(/.test(content)) return '';
  const read: Reader = async (file) => (file === abs ? content : ws.readFile(file).catch(() => undefined));
  const cache = new Map<string, ComponentShape[]>();
  const issues = await parentIssues(ws, abs, read, cache);
  const own = componentsIn(content);
  if (own.length) {
    // Who draws it: files that import this one by its name.
    const stem = abs.replace(/\\/g, '/').split('/').pop()!.replace(CODE, '');
    const named = new RegExp(`from\\s*['"][^'"]*/${escape(stem)}(?:\\.[cm]?[jt]sx?)?['"]`);
    const root = (await srcRoot(ws, abs)) ?? '.';
    for (const file of await codeFiles(ws, ws.resolve(root.replace(/\/src$/, '') || '.'))) {
      if (file === abs) continue;
      const text = await read(file);
      if (!text || !named.test(text)) continue;
      for (const issue of await parentIssues(ws, file, read, cache)) {
        if (issue.componentFile === ws.relative(abs) && !issues.some((i) => i.message === issue.message)) issues.push(issue);
      }
    }
  }
  if (!issues.length) return '';
  const shown = issues.slice(0, 5).map((i) => `- ${i.message}`);
  return `\nNot wired: these components and the places that draw them disagree, so the build passes but the app breaks when used.\n${shown.join('\n')}${issues.length > 5 ? `\n- … and ${issues.length - 5} more (diagnose lists them all).` : ''}`;
}

/** One line naming what a component file takes, kept in the history after the file's text has left it. */
export function propsLine(path: string, content: string): string {
  if (!/\.[jt]sx$/i.test(path)) return '';
  const main = componentsIn(content).find((c) => c.defaultExport) ?? componentsIn(content)[0];
  if (!main || main.none || !main.props.length) return '';
  const names = main.props.map((p) => (main.actions.has(p.name) ? `${p.name}()` : p.name));
  const line = `Props of ${main.name}: ${names.join(', ')}${main.open ? ', ...rest' : ''}.`;
  return `\n${line.length > 220 ? `${line.slice(0, 217)}…` : line}`;
}
