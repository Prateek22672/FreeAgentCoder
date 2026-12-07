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

/** The file a relative import points at, or undefined when there is none. */
async function resolvePath(workspace: Workspace, dir: string, spec: string): Promise<string | undefined> {
  const bare = spec.replace(/[?#].*$/, '');
  const target = workspace.resolve(workspace.join(dir, bare));
  for (const ext of EXTENSIONS) if (await isFile(workspace, target + ext)) return target + ext;
  if (/\.[cm]?jsx?$/.test(bare)) {
    const stem = target.replace(/\.[cm]?jsx?$/, '');
    for (const ext of ['.ts', '.tsx', '.mts', '.cts']) if (await isFile(workspace, stem + ext)) return stem + ext;
  }
  if ((await workspace.stat(target).catch(() => null))?.type === 'dir') {
    for (const index of INDEXES) if (await isFile(workspace, workspace.join(target, index))) return workspace.join(target, index);
  }
  return undefined;
}

const stripComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:\\])\/\/.*$/gm, '$1');
const NAMED_IMPORT = /(?:^|[\n;])\s*import\s+(?:type\s+)?(?:[\w$]+\s*,\s*)?\{([^}]*)\}\s*from\s*['"](\.{1,2}\/[^'"\n]+)['"]/g;
const DECLARED_EXPORT = /(?:^|[\n;])\s*export\s+(?:declare\s+)?(?:default\s+)?(?:async\s+)?(?:abstract\s+)?(?:function\s*\*?|const|let|var|class|type|interface|enum)\s+([\w$]+)/g;
const LIST_EXPORT = /(?:^|[\n;])\s*export\s+(?:type\s+)?\{([^}]*)\}(?:\s*from\s*['"]([^'"\n]+)['"])?/g;
const STAR_EXPORT = /(?:^|[\n;])\s*export\s+\*\s+(?:as\s+([\w$]+)\s+)?from\s*['"]([^'"\n]+)['"]/g;

/** A name as written in braces: "type X", "X as Y" (the second is what the importer sees when `exported`). */
function braceNames(list: string, exported: boolean): string[] {
  return list
    .split(',')
    .map((part) => part.trim().replace(/^type\s+/, ''))
    .filter(Boolean)
    .map((part) => {
      const [name, alias] = part.split(/\s+as\s+/);
      return (exported ? alias ?? name : name)!.trim();
    })
    .filter((name) => /^[\w$]+$/.test(name));
}

/**
 * Every name a source file exports, following `export *` from relative files; undefined when that cannot be known (a
 * star export from a package, a file that cannot be read), so nothing is reported on a guess.
 */
async function exportedNames(workspace: Workspace, file: string, depth = 0, seen = new Set<string>()): Promise<Set<string> | undefined> {
  if (depth > 3 || seen.has(file)) return new Set();
  seen.add(file);
  if (!/\.[cm]?[jt]sx?$/i.test(file)) return undefined;
  const source = await workspace.readFile(file).catch(() => undefined);
  if (source === undefined) return undefined;
  const code = stripComments(source);
  const names = new Set<string>();
  for (const m of code.matchAll(DECLARED_EXPORT)) names.add(m[1]!);
  for (const m of code.matchAll(LIST_EXPORT)) for (const name of braceNames(m[1]!, true)) names.add(name);
  for (const m of code.matchAll(STAR_EXPORT)) {
    if (m[1]) {
      names.add(m[1]);
      continue;
    }
    const spec = m[2]!;
    if (!spec.startsWith('.')) return undefined;
    const target = await resolvePath(workspace, workspace.dirname(file), spec);
    if (!target) return undefined;
    const more = await exportedNames(workspace, target, depth + 1, seen);
    if (!more) return undefined;
    for (const name of more) names.add(name);
  }
  return names;
}

/**
 * Names imported in braces from a project file that does not export them: "import { StatCard } from
 * '../components/desk'" when only ui.tsx had it failed a tuition app's build on 28 Nov (TS2305), and the agent spent
 * three edits and a rewrite of desk.tsx on it. Said right after the write, with the file that does have the name.
 */
export async function missingNames(workspace: Workspace, file: string, source: string): Promise<{ from: string; names: { name: string; foundIn?: string }[] }[]> {
  if (!SOURCE.test(file) || /\.d\.ts$/.test(file)) return [];
  const dir = workspace.dirname(file);
  const out: { from: string; names: { name: string; foundIn?: string }[] }[] = [];
  for (const m of stripComments(source).matchAll(NAMED_IMPORT)) {
    const spec = m[2]!;
    const target = await resolvePath(workspace, dir, spec);
    if (!target || !/\.[cm]?[jt]sx?$/i.test(target)) continue;
    const names = await exportedNames(workspace, target);
    if (!names) continue;
    const wanted = braceNames(m[1]!, false).filter((name) => !names.has(name));
    if (!wanted.length) continue;
    // Where the name is: the other source files beside the target (the kit's ui.tsx and widgets.tsx beside desk.tsx).
    const siblings = (await workspace.listDir(workspace.dirname(target)).catch(() => []))
      .filter((entry) => entry.type === 'file' && /\.[cm]?[jt]sx?$/i.test(entry.name))
      .map((entry) => workspace.join(workspace.dirname(target), entry.name))
      .filter((sibling) => sibling !== target);
    const found: { name: string; foundIn?: string }[] = [];
    for (const name of wanted) {
      let foundIn: string | undefined;
      for (const sibling of siblings) {
        if ((await exportedNames(workspace, sibling))?.has(name)) {
          foundIn = workspace.relative(sibling);
          break;
        }
      }
      found.push({ name, foundIn });
    }
    out.push({ from: spec, names: found });
  }
  return out;
}

/** The note after a write, or undefined when every import is there. */
export async function importsNote(workspace: Workspace, paths: string[]): Promise<string | undefined> {
  const broken = await brokenImports(workspace, paths);
  const notes = broken.map(
    ({ file, missing }) =>
      `Problem in ${file}: it imports ${missing.map((m) => `"${m}"`).join(', ')}, which ${missing.length === 1 ? 'does' : 'do'} not exist yet. Write ${missing.length === 1 ? 'it' : 'them'} (carry on if that is your next step), or take the import out: until then the app shows a "Failed to resolve import" error.`,
  );
  for (const file of paths) {
    const source = await workspace.readFile(file).catch(() => undefined);
    if (source === undefined) continue;
    for (const { from, names } of await missingNames(workspace, file, source).catch(() => [])) {
      const where = names
        .map(({ name, foundIn }) => (foundIn ? `${name} is in ${foundIn}` : `${name} is not exported by any file beside it`))
        .join('; ');
      notes.push(
        `Problem in ${workspace.relative(file)}: "${from}" does not export ${names.map((n) => n.name).join(', ')}, so the build fails here (${where}). Import ${names.length === 1 ? 'it' : 'them'} from the file that has ${names.length === 1 ? 'it' : 'them'}, or write the part; do not copy it into another file.`,
      );
    }
  }
  return notes.length ? notes.join('\n') : undefined;
}
