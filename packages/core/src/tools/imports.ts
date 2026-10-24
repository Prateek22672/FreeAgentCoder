import type { Workspace } from '../workspace/types';

/**
 * Relative imports of files that do not exist. A full-stack app's App.tsx
 * imported ./pages/Settings, a page the model never wrote: the user opened
 * the app and saw Vite's "Failed to resolve import" screen, after the task
 * had said it was running. Read after every write and before a task ends.
 */

const IMPORT =
  /(?:^|[\n;])\s*(?:import|export)\s+(?:type\s+)?[^'"`;]*?\bfrom\s*['"](\.{1,2}\/[^'"\n]+)['"]|\bimport\(\s*['"](\.{1,2}\/[^'"\n]+)['"]\s*\)|(?:^|[\n;])\s*import\s+['"](\.{1,2}\/[^'"\n]+)['"]/g;
const EXTENSIONS = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.css', '.scss', '.vue', '.svelte'];
const INDEXES = ['index.ts', 'index.tsx', 'index.js', 'index.jsx'];
const SOURCE = /\.(?:[cm]?[jt]sx?|vue|svelte)$/i;

async function isFile(workspace: Workspace, file: string): Promise<boolean> {
  return (await workspace.stat(file).catch(() => null))?.type === 'file';
}

async function resolves(workspace: Workspace, dir: string, spec: string): Promise<boolean> {
  const bare = spec.replace(/[?#].*$/, '');
  const target = workspace.resolve(workspace.join(dir, bare));
  for (const ext of EXTENSIONS) if (await isFile(workspace, target + ext)) return true;
  // TypeScript's ESM style: './x.js' written for the source './x.ts'.
  if (/\.[cm]?jsx?$/.test(bare)) {
    const stem = target.replace(/\.[cm]?jsx?$/, '');
    for (const ext of ['.ts', '.tsx', '.mts', '.cts']) if (await isFile(workspace, stem + ext)) return true;
  }
  if ((await workspace.stat(target).catch(() => null))?.type === 'dir') {
    for (const index of INDEXES) if (await isFile(workspace, workspace.join(target, index))) return true;
  }
  return false;
}

/** The relative imports in `source` (the text of `file`) that point at nothing. */
export async function missingImports(workspace: Workspace, file: string, source: string): Promise<string[]> {
  if (!SOURCE.test(file) || /\.d\.ts$/.test(file)) return [];
  const dir = workspace.dirname(file);
  const missing: string[] = [];
  const code = source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:\\])\/\/.*$/gm, '$1');
  for (const m of code.matchAll(IMPORT)) {
    const spec = m[1] ?? m[2] ?? m[3];
    if (spec && !missing.includes(spec) && !(await resolves(workspace, dir, spec))) missing.push(spec);
  }
  return missing;
}

/** Every file among `paths` that imports something missing, with what it imports. */
export async function brokenImports(workspace: Workspace, paths: string[]): Promise<{ file: string; missing: string[] }[]> {
  const out: { file: string; missing: string[] }[] = [];
  for (const file of paths) {
    const source = await workspace.readFile(file).catch(() => undefined);
    if (source === undefined) continue;
    const missing = await missingImports(workspace, file, source);
    if (missing.length) out.push({ file: workspace.relative(file), missing });
  }
  return out;
}

/** The note after a write, or undefined when every import is there. */
export async function importsNote(workspace: Workspace, paths: string[]): Promise<string | undefined> {
  const broken = await brokenImports(workspace, paths);
  if (!broken.length) return undefined;
  return broken
    .map(
      ({ file, missing }) =>
        `Problem in ${file}: it imports ${missing.map((m) => `"${m}"`).join(', ')}, which ${missing.length === 1 ? 'does' : 'do'} not exist yet. Write ${missing.length === 1 ? 'it' : 'them'} (carry on if that is your next step), or take the import out: until then the app shows a "Failed to resolve import" error.`,
    )
    .join('\n');
}
