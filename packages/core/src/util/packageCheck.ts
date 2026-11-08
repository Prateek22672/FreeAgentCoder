import { builtinModules } from 'node:module';
import type { Workspace } from '../workspace/types';
import { parseLoose } from '../tools/schema';

/**
 * A file that imports a package its package.json does not list fails later, as a build or start error several steps
 * away ("Cannot find module 'zod'"). Said at once, beside the write, it is one install command and no guessing.
 */

const CODE = /\.(?:[cm]?[jt]sx?|vue|svelte|astro)$/i;
const BARE = /(?:\bfrom\s*|\bimport\s*\(\s*|^\s*import\s+|\brequire\s*\(\s*)(['"])([^'"\n]+)\1/gm;
const BUILTIN = new Set(builtinModules.flatMap((m) => [m, m.split('/')[0]!]));

/** The package a bare specifier names ("@scope/name/sub" → "@scope/name", "lodash/fp" → "lodash"), or undefined for paths and aliases. */
export function packageOf(spec: string): string | undefined {
  if (/^(?:\.|\/|[a-z]:|node:|bun:|virtual:|data:|https?:|~|#|\$|@\/)/i.test(spec)) return undefined;
  const parts = spec.split('/');
  const name = spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]!;
  if (!name || BUILTIN.has(name) || (spec.startsWith('@') && parts.length < 2)) return undefined;
  return name;
}

/** The packages a file imports that its nearest package.json does not list, and that package.json's folder. */
export async function missingPackages(ws: Workspace, abs: string, content: string): Promise<{ missing: string[]; folder?: string }> {
  if (!CODE.test(abs)) return { missing: [] };
  const wanted = new Set<string>();
  for (const m of content.matchAll(BARE)) {
    const pkg = packageOf(m[2]!);
    if (pkg) wanted.add(pkg);
  }
  if (!wanted.size) return { missing: [] };
  let dir = ws.dirname(abs);
  for (;;) {
    const file = ws.join(dir, 'package.json');
    const text = (await ws.stat(file))?.type === 'file' ? await ws.readFile(file).catch(() => undefined) : undefined;
    if (text !== undefined) {
      const json = parseLoose(text).value as Record<string, Record<string, string> | string | undefined> | undefined;
      if (!json || typeof json !== 'object') return { missing: [] };
      const listed = new Set<string>([typeof json.name === 'string' ? json.name : '']);
      for (const key of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
        const deps = json[key];
        if (deps && typeof deps === 'object') for (const name of Object.keys(deps)) listed.add(name);
      }
      // A package already in node_modules (a workspace's hoisted one, or one a dependency brings) loads fine.
      const missing: string[] = [];
      for (const pkg of wanted) {
        if (listed.has(pkg) || listed.has(`@types/${pkg}`)) continue;
        if (await installed(ws, dir, pkg)) continue;
        missing.push(pkg);
      }
      return { missing, folder: ws.relative(dir) };
    }
    if (!ws.isInside(dir) || ws.relative(dir) === '') return { missing: [] };
    const up = ws.dirname(dir);
    if (up === dir) return { missing: [] };
    dir = up;
  }
}

/** Whether Node would find the package from this folder: in its node_modules or one above it, as Node looks. */
async function installed(ws: Workspace, from: string, pkg: string): Promise<boolean> {
  let dir = from;
  for (;;) {
    if ((await ws.stat(ws.join(ws.join(dir, 'node_modules'), pkg)))?.type === 'dir') return true;
    if (!ws.isInside(dir) || ws.relative(dir) === '') return false;
    const up = ws.dirname(dir);
    if (up === dir) return false;
    dir = up;
  }
}

/** The packages newly missing after a change: those already imported before it were reported then. */
export async function newlyMissing(ws: Workspace, abs: string, before: string | undefined, after: string): Promise<{ missing: string[]; folder?: string }> {
  const now = await missingPackages(ws, abs, after);
  if (!now.missing.length || !before) return now;
  const was = await missingPackages(ws, abs, before);
  return { ...now, missing: now.missing.filter((p) => !was.missing.includes(p)) };
}

/** One line for the tool's reply; empty when nothing is missing. */
export function packageNote(found: { missing: string[]; folder?: string }): string {
  if (!found.missing.length) return '';
  const where = found.folder ? ` in ${found.folder}/` : '';
  const list = found.missing.slice(0, 8).join(' ');
  return ` It imports ${found.missing.length === 1 ? 'a package' : 'packages'} not in ${found.folder ? `${found.folder}/` : ''}package.json: install with \`npm install ${list}\`${where} before running it.`;
}
