import type { Workspace } from '../workspace/types';

/**
 * Keys the code reads that .env.example does not list, said right after the write: the desk upgrade's email button read
 * VITE_EMAILJS keys, and the run ended (twice, 28 Nov) without .env.example or a word to the person about what to add,
 * because that was left for the end. Said once per set of keys.
 */

const CODE = /\.(?:[cm]?[jt]sx?|vue|svelte)$/i;
const VITE = /import\.meta\.env\.([A-Z][A-Z0-9_]{2,})/g;
const NODE = /process\.env\.([A-Z][A-Z0-9_]{2,})/g;
/** Set by the tools themselves, never by the person. */
const BUILT_IN = new Set(['NODE_ENV', 'MODE', 'DEV', 'PROD', 'SSR', 'BASE_URL', 'PORT', 'CI', 'HOME', 'PATH', 'TZ']);

const said = new Set<string>();

async function projectDir(ws: Workspace, file: string): Promise<string> {
  for (let dir = ws.dirname(file); ws.isInside(dir); ) {
    if ((await ws.stat(ws.join(dir, 'package.json')).catch(() => null))?.type === 'file') return dir;
    const up = ws.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return ws.root;
}

/** The keys a source reads (VITE_ ones and process.env ones), the tools' own left out. */
export function keysRead(source: string): string[] {
  const keys = new Set<string>();
  for (const m of source.matchAll(VITE)) keys.add(m[1]!);
  for (const m of source.matchAll(NODE)) keys.add(m[1]!);
  return [...keys].filter((key) => !BUILT_IN.has(key));
}

export async function envNote(ws: Workspace, paths: string[]): Promise<string | undefined> {
  const notes: string[] = [];
  for (const file of paths.filter((p) => CODE.test(p))) {
    const keys = keysRead(await ws.readFile(file).catch(() => ''));
    if (!keys.length) continue;
    const dir = await projectDir(ws, file);
    const example = (await ws.readFile(ws.join(dir, '.env.example')).catch(() => '')) ?? '';
    const listed = new Set([...example.matchAll(/^\s*([A-Z][A-Z0-9_]*)\s*=/gm)].map((m) => m[1]!));
    const missing = keys.filter((key) => !listed.has(key));
    if (!missing.length) continue;
    const id = `${dir}|${[...missing].sort().join(',')}`;
    if (said.has(id)) continue;
    said.add(id);
    const where = ws.relative(ws.join(dir, '.env.example')) || '.env.example';
    notes.push(
      `Problem: ${ws.relative(file)} reads ${missing.join(', ')}, which ${missing.length === 1 ? 'is' : 'are'} not in ${where}. Add ${where} now (each key with an empty value and a comment on where the person gets it), keep the real values out of the code, and say in your reply exactly which keys the person has to add and where.`,
    );
  }
  return notes.length ? notes.join('\n') : undefined;
}
