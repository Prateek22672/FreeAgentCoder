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
const SHARED = /(?:^|\/)(?:types?|models?|schemas?|store|state|api|constants)(?:\.[cm]?tsx?$|\/)|(?:^|\/)(?:lib|hooks|services|stores?|types)\/[^/]+\.[cm]?tsx?$/i;
const SKIP = /(?:^|\/)(?:node_modules|dist|build)\/|\.(?:test|spec)\.[cm]?tsx?$|\.d\.ts$/i;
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
      const head = constant[3]!.replace(/\s*(?:=>\s*)?\{?\s*$/, '');
      out.push(`${constant[1]}${constant[2] ? constant[2].trimEnd() : ''} = ${head.length > 80 ? `${head.slice(0, 80)}…` : head}`.trim());
      continue;
    }
    if (/^export\s+(?:\{|\*|default\s+\w+\s*;?$|class\s+\w+|abstract\s+class)/.test(line)) out.push(line.replace(/\s*\{\s*$/, '').slice(0, 300));
  }
  return out;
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
    content: `${SYSTEM_NOTE}The shared code as it is on disk now. Use exactly these names, fields and signatures in every file that imports them; change one here first if a page needs another:\n${blocks.join('\n')}`,
  };
}
