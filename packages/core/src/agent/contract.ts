import type { Message } from '../types';
import type { Workspace } from '../workspace/types';
import { SYSTEM_NOTE } from './view';

/**
 * The API of the shared code the agent has written, from disk, in every request (21 Nov). A run wrote src/types.ts and
 * src/lib/store.ts first, then ten pages and components over twenty steps; the history keeps an old write's content
 * for two steps only, so the pages were written from memory of that API and drifted from it (PricingRule.type,
 * billingHistory, purity: 62 type errors, four pauses, 3.08M tokens). A compact list of the shared files' types and
 * exports, as they are now, costs a few hundred tokens a request and keeps every page on the same names.
 */

/** Files other files import their data shapes and functions from. */
const SHARED = /(?:^|\/)(?:types?|models?|schemas?|store|state|api|constants)(?:\.[cm]?[jt]sx?$|\/)|(?:^|\/)(?:lib|hooks|services|stores?|types)\/[^/]+\.[cm]?[jt]sx?$/i;
const SKIP = /(?:^|\/)(?:node_modules|dist|build)\/|\.(?:test|spec)\.[cm]?[jt]sx?$|\.d\.ts$/i;
const WRITES = new Set(['write_file', 'edit_file']);
const MAX_FILES = 6;
const MAX_CHARS = 5_000;

/** The shared files this conversation wrote or edited, newest first. */
export function sharedFilesWritten(messages: Message[]): string[] {
  const failed = new Set(messages.filter((m) => m.role === 'tool' && m.isError).map((m) => (m as { toolCallId: string }).toolCallId));
  const seen: string[] = [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (m.role !== 'assistant' || !m.toolCalls?.length) continue;
    for (const call of m.toolCalls) {
      if (!WRITES.has(call.name) || failed.has(call.id)) continue;
      const path = typeof call.args.path === 'string' ? call.args.path.trim().replace(/\\/g, '/').replace(/^\.\//, '') : '';
      if (path && SHARED.test(path) && !SKIP.test(path) && !seen.includes(path)) seen.push(path);
    }
  }
  return seen.slice(0, MAX_FILES);
}

/**
 * The surface of a TypeScript file: every interface and type (exported or not: a store's state type is often not), and
 * every export's signature, one line each, without bodies or comments.
 */
export function apiSurface(text: string): string[] {
  const lines = text.replace(/\/\*[\s\S]*?\*\//g, '').split(/\r?\n/).map((l) => l.replace(/(^|\s)\/\/.*$/, '').trimEnd());
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (!line) continue;
    const shape = /^(?:export\s+)?(?:declare\s+)?(?:interface|type|enum)\s+\w+/.test(line);
    if (shape) {
      // The whole declaration, its members on one line.
      let depth = 0;
      const parts: string[] = [];
      let j = i;
      for (; j < lines.length; j++) {
        const part = lines[j]!.trim();
        if (part) parts.push(part);
        // An arrow's ">" closes nothing.
        const counted = part.replace(/=>/g, '');
        depth += (counted.match(/[{(<[]/g) ?? []).length - (counted.match(/[})>\]]/g) ?? []).length;
        if (depth <= 0 && (/[;}]$/.test(part) || (j > i && !/[|&,=]$/.test(part) && !/^[|&]/.test(lines[j + 1]?.trim() ?? '')))) break;
      }
      i = j;
      out.push(parts.join(' ').replace(/\s+/g, ' ').replace(/;\s*}/g, ' }').slice(0, 1_800));
      continue;
    }
    if (!/^export\b/.test(line)) continue;
    const fn = /^(export\s+(?:default\s+)?(?:async\s+)?function\*?\s*\w*\s*(?:<[^>]*>)?\s*\([^)]*\)\s*(?::\s*[^{=]+)?)/.exec(line);
    if (fn) {
      out.push(fn[1]!.trim());
      continue;
    }
    const constant = /^(export\s+(?:const|let|var)\s+\w+)\s*(:\s*[^=]+)?=\s*(.*)$/.exec(line);
    if (constant) {
      const declared = `${constant[1]}${constant[2] ? constant[2].trimEnd() : ''}`;
      // An object of functions (a store: inventoryStore = { getAll() {...}, add(item) {...} }): its methods, so a page
      // calls getItem(id) and not the getById(id) it half remembers (the desk upgrade, 8 Dec: 23 reads of types.ts).
      if (/^(?:\{|Object\.freeze\(\s*\{)\s*$/.test(constant[3]!.trim())) {
        const { list, end } = members(lines, i);
        i = end;
        out.push(clip(`${declared} = ${body(list)}`));
        continue;
      }
      const head = constant[3]!.replace(/\s*(?:=>\s*)?\{?\s*$/, '');
      out.push(`${declared} = ${head.length > 200 ? `${head.slice(0, 200)}…` : head}`.trim());
      continue;
    }
    const cls = /^(export\s+(?:default\s+)?(?:abstract\s+)?class\s+\w+[^{]*)\{\s*$/.exec(line);
    if (cls) {
      const { list, end } = members(lines, i);
      i = end;
      out.push(clip(`${cls[1]!.trim()} ${body(list)}`));
      continue;
    }
    if (/^export\s+(?:\{|\*|default\s+\w+\s*;?$|class\s+\w+|abstract\s+class)/.test(line)) out.push(line.replace(/\s*\{\s*$/, '').slice(0, 300));
  }
  return out;
}

const clip = (text: string): string => (text.length > 1_200 ? `${text.slice(0, 1_200)}… }` : text);
const NOT_A_MEMBER = /^(?:if|for|while|switch|return|catch|function|new|await|typeof)$/;
/** A value worth showing beside its key: a short string, a number, true, false or null. */
const SHORT_VALUE = /^(?:'[^'\n]{0,40}'|"[^"\n]{0,40}"|-?\d[\d_.]*|true|false|null)$/;
/** An object's members joined; never "{ }", which reads as an empty object. */
const body = (list: string[]): string => (list.length ? `{ ${list.join('; ')} }` : '{…}');
/** A method whose body opens at the end of its signature: the return type may itself be an object ({ total: number }). */
const METHOD_OPENS_BODY = /^(?:(?:public|static|readonly|async|get|set)\s+)*\*?\s*(\w+)\s*(?:<[^>]*>)?\s*\(([^)]*)\)\s*(?::\s*(.+?))?\s*\{\s*$/;
/** A method with its body on the same line: the return type stops at the body's "{". */
const METHOD_ON_ONE_LINE = /^(?:(?:public|static|readonly|async|get|set)\s+)*\*?\s*(\w+)\s*(?:<[^>]*>)?\s*\(([^)]*)\)\s*(?::\s*([^{]+?))?\s*\{/;

/** Brackets opened minus closed on a line, outside strings; an arrow's ">" is not counted, and no "<" either. */
function depthChange(line: string): number {
  const bare = line.replace(/(['"`])(?:\\.|(?!\1)[^\\])*\1/g, '""');
  return (bare.match(/[{([]/g) ?? []).length - (bare.match(/[})\]]/g) ?? []).length;
}

/**
 * The functions an object literal or class holds, one level deep, from the line that opens it: "getItem(itemId: string):
 * Item | undefined", "add(item: Item): void". Properties that are not functions are left out; so are bodies.
 */
function members(lines: string[], start: number): { list: string[]; end: number } {
  const list: string[] = [];
  let depth = depthChange(lines[start]!);
  let j = start + 1;
  for (; j < lines.length && depth > 0; j++) {
    const line = lines[j]!.trim();
    if (depth === 1 && line) {
      // A signature split over lines (its parameters one a line) is read up to the bracket that closes it.
      // A return type that is an object ("): {") is read to its end too, so it is not taken for the body.
      let head = line;
      const open = (text: string) => /^[^(]*\(/.test(text) && (depthChange(text.replace(/\{\s*$/, '')) > 0 || /\)\s*:\s*\{\s*$/.test(text));
      for (let k = j + 1; k < Math.min(lines.length, j + 16) && open(head); k++) {
        head += ` ${lines[k]!.trim()}`;
      }
      const m =
        METHOD_OPENS_BODY.exec(head) ??
        METHOD_ON_ONE_LINE.exec(head) ??
        /^(\w+)\s*:\s*(?:async\s+)?(?:<[^>]*>\s*)?\(([^)]*)\)\s*(?::\s*([^=]+?))?\s*=>/.exec(head) ??
        /^(\w+)\s*:\s*(?:async\s+)?(\w+)\s*=>/.exec(head) ??
        /^(\w+)\s*:\s*(?:async\s+)?function\s*\w*\s*\(([^)]*)\)/.exec(head);
      if (/^(?:private|protected)\s/.test(line)) {
        // Not part of what other files may use.
      } else if (m && !NOT_A_MEMBER.test(m[1]!)) {
        const params = m[2]!.replace(/\s+/g, ' ').replace(/,\s*$/, '').trim();
        const returns = m[3]?.replace(/\s+/g, ' ').trim();
        list.push(`${m[1]}(${params})${returns ? `: ${returns}` : ''}`);
      } else if (!m) {
        // A value, not a function: its key, and the value itself when it is short (SALE: 'sale'). Listing only the
        // functions showed ACTIVITY_TYPES as "{ }", and the agent emptied its own object to match (9 Dec).
        const prop = /^(?:(\w+)|(['"])([^'"]+)\2)\s*:\s*(.*?)\s*,?$/.exec(line) ?? /^(\w+)\s*,?$/.exec(line);
        if (prop) {
          const key = prop[1] ?? prop[3]!;
          const value = prop[4] ?? '';
          list.push(SHORT_VALUE.test(value) ? `${key}: ${value}` : key);
        }
      }
    }
    depth += depthChange(line);
  }
  return { list, end: j - 1 };
}

/** The note sent with each request: the shared files' surfaces, as they are on disk now; undefined when there are none. */
export async function contractNote(workspace: Workspace, messages: Message[]): Promise<Message | undefined> {
  const files = sharedFilesWritten(messages);
  if (!files.length) return undefined;
  const blocks: string[] = [];
  let total = 0;
  for (const file of files) {
    const text = await workspace.readFile(workspace.resolve(file)).catch(() => undefined);
    if (text === undefined) continue;
    const surface = apiSurface(text);
    if (!surface.length) continue;
    const block = `${file}\n${surface.map((s) => `  ${s}`).join('\n')}`;
    if (total + block.length > MAX_CHARS) {
      blocks.push(`${file}\n  (more: read it for the rest)`);
      continue;
    }
    total += block.length;
    blocks.push(block);
  }
  if (!blocks.length) return undefined;
  return {
    role: 'user',
    synthetic: true,
    // Said as a summary of the agent's own files, not a spec: "use exactly these" read as one, and a run (9 Dec) kept
    // re-reading its files to check that they "match the shared signatures exactly", 38 times.
    content: `${SYSTEM_NOTE}A summary of your shared files, read from disk just now; it always matches them, so there is nothing to re-read or check. Files that import them use these names, fields and signatures; if a page needs another, add it to the shared file first:\n${blocks.join('\n')}`,
  };
}
