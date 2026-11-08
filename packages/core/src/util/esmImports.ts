import type { Workspace } from '../workspace/types';
import { parseLoose } from '../tools/schema';

/**
 * Relative imports in code that Node runs as ES modules need their extension: `import { db } from './db.js'`, even
 * when the file is db.ts. Models leave it out; in four full-stack runs the server build failed 13 times with TS2835
 * ("Relative import paths need explicit file extensions") although the guide says so. This adds it before the file is
 * saved, with no model involved.
 *
 * It applies only where Node's own rules hold: TypeScript whose tsconfig uses module or moduleResolution Node16 or
 * NodeNext, and .mjs files, or .js files in a "type": "module" package that has no bundler config. Code a bundler
 * builds (Vite, Next.js, webpack) resolves imports without extensions and is never touched.
 */

const TS_SOURCE = /\.(?:m|c)?tsx?$/i;
const JS_SOURCE = /\.(?:m?js|jsx)$/i;
const NODE_RULES = /^node(?:16|18|next)$/i;
const BUNDLER_CONFIG = /^(?:vite|vitest|next|webpack|rollup|astro|nuxt|svelte)\.config\.[cm]?[jt]s$/i;
const SPECIFIER = /(\bfrom\s*|\bimport\s*\(\s*|^\s*import\s+|\bexport\s*\*\s*from\s*)(['"])(\.{1,2}\/[^'"\n]*)\2/gm;

async function readJson(ws: Workspace, abs: string): Promise<Record<string, unknown> | undefined> {
  const text = await ws.readFile(abs).catch(() => undefined);
  if (text === undefined) return undefined;
  // tsconfig.json may hold comments.
  const value = parseLoose(text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:"'\\])\/\/[^\n]*/g, '$1')).value;
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

/** The nearest file of this name, from the file's folder up to the workspace root. */
async function nearest(ws: Workspace, from: string, name: string): Promise<string | undefined> {
  let dir = ws.dirname(from);
  for (;;) {
    const candidate = ws.join(dir, name);
    if ((await ws.stat(candidate))?.type === 'file') return candidate;
    if (!ws.isInside(dir) || ws.relative(dir) === '') return undefined;
    const up = ws.dirname(dir);
    if (up === dir) return undefined;
    dir = up;
  }
}

/** Whether a tsconfig (following one "extends" to a local file) makes TypeScript use Node's module rules. */
async function tsNodeRules(ws: Workspace, tsconfig: string, hops = 0): Promise<boolean> {
  const json = await readJson(ws, tsconfig);
  const options = (json?.compilerOptions ?? {}) as Record<string, unknown>;
  const setting = options.moduleResolution ?? options.module;
  if (typeof setting === 'string') return NODE_RULES.test(setting);
  const parent = typeof json?.extends === 'string' && json.extends.startsWith('.') ? json.extends : undefined;
  if (!parent || hops > 1) return false;
  const next = ws.resolve(ws.join(ws.dirname(tsconfig), parent.endsWith('.json') ? parent : `${parent}.json`));
  return tsNodeRules(ws, next, hops + 1);
}

/** Whether relative imports in this file must carry their extension. */
async function needsExtensions(ws: Workspace, abs: string): Promise<boolean> {
  if (TS_SOURCE.test(abs)) {
    const tsconfig = await nearest(ws, abs, 'tsconfig.json');
    return !!tsconfig && (await tsNodeRules(ws, tsconfig));
  }
  if (/\.mjs$/i.test(abs)) return true;
  if (!JS_SOURCE.test(abs) || /\.jsx$/i.test(abs)) return false;
  const pkg = await nearest(ws, abs, 'package.json');
  if (!pkg || (await readJson(ws, pkg))?.type !== 'module') return false;
  const entries = await ws.listDir(ws.dirname(pkg)).catch(() => []);
  return !entries.some((e) => BUNDLER_CONFIG.test(e.name));
}

/** What a specifier without an extension should become, or undefined to leave it. */
async function withExtension(ws: Workspace, abs: string, spec: string): Promise<string | undefined> {
  const last = spec.split('/').pop() ?? '';
  if (spec.endsWith('/') || last === '.' || last === '..') return undefined;
  const base = ws.resolve(ws.join(ws.dirname(abs), spec));
  if ((await ws.stat(base))?.type === 'file') return undefined;
  for (const [ext, as] of [['.ts', '.js'], ['.tsx', '.js'], ['.js', '.js'], ['.mts', '.mjs'], ['.mjs', '.mjs']] as const) {
    if ((await ws.stat(`${base}${ext}`))?.type === 'file') return `${spec}${as}`;
  }
  if ((await ws.stat(base))?.type === 'dir') {
    for (const index of ['index.ts', 'index.tsx', 'index.js']) {
      if ((await ws.stat(ws.join(base, index)))?.type === 'file') return `${spec}/index.js`;
    }
  }
  // Not written yet (the model often writes the importer first): a name with no dot is a module to come.
  return last.includes('.') ? undefined : `${spec}.js`;
}

/** The content with the missing extensions added, and the specifiers it changed. */
export async function addEsmExtensions(ws: Workspace, abs: string, content: string): Promise<{ content: string; fixed: string[] }> {
  if (!SPECIFIER.test(content)) return { content, fixed: [] };
  SPECIFIER.lastIndex = 0;
  if (!(await needsExtensions(ws, abs))) return { content, fixed: [] };
  const found = [...content.matchAll(SPECIFIER)];
  const fixed: string[] = [];
  const replacements = new Map<string, string>();
  for (const m of found) {
    const spec = m[3]!;
    if (replacements.has(spec)) continue;
    const next = await withExtension(ws, abs, spec);
    if (next && next !== spec) {
      replacements.set(spec, next);
      fixed.push(spec);
    }
  }
  if (!replacements.size) return { content, fixed: [] };
  const out = content.replace(SPECIFIER, (whole, lead: string, quote: string, spec: string) =>
    replacements.has(spec) ? `${lead}${quote}${replacements.get(spec)}${quote}` : whole,
  );
  return { content: out, fixed };
}

/** One line for the tool's reply, so the model knows its imports were changed; empty when none were. */
export function esmNote(fixed: string[]): string {
  if (!fixed.length) return '';
  const list = fixed.slice(0, 6).map((f) => `"${f}"`).join(', ');
  return ` Added ".js" to ${fixed.length} relative import${fixed.length === 1 ? '' : 's'} (${list}${fixed.length > 6 ? ', ...' : ''}): Node runs this code as an ES module, which needs it. Keep writing them that way.`;
}
