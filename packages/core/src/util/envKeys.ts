import type { Workspace } from '../workspace/types';

/**
 * Keys the code reads (VITE_ and process.env ones), for the .env.example a person copies to .env: the desk upgrade's email
 * button read VITE_EMAILJS keys, and the run ended (twice, 28 Nov) without .env.example or a word about what to add.
 */

const CODE = /\.(?:[cm]?[jt]sx?|vue|svelte)$/i;
const VITE = /import\.meta\.env\.([A-Z][A-Z0-9_]{2,})/g;
const NODE = /process\.env\.([A-Z][A-Z0-9_]{2,})/g;
/** Set by the tools themselves, never by the person. */
const BUILT_IN = new Set(['NODE_ENV', 'MODE', 'DEV', 'PROD', 'SSR', 'BASE_URL', 'PORT', 'CI', 'HOME', 'PATH', 'TZ']);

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

/**
 * Keys the written code reads that its project's .env.example does not list, added there by code (the quality plan,
 * 7 Dec 2026): told to add them, the model still left .env.example out in 8 of 11 desk upgrades. Each key gets an empty
 * value under a line naming the file that reads it; the real values stay out of the code.
 */
export async function addMissingEnvKeys(ws: Workspace, paths: string[]): Promise<{ file: string; keys: string[]; readBy: string }[]> {
  const added: { file: string; keys: string[]; readBy: string }[] = [];
  for (const file of paths.filter((p) => CODE.test(p) && !/(^|[\\/])(node_modules|dist|build)[\\/]/.test(p))) {
    const keys = keysRead(await ws.readFile(file).catch(() => ''));
    if (!keys.length) continue;
    const dir = await projectDir(ws, file);
    const examplePath = ws.join(dir, '.env.example');
    const example = (await ws.readFile(examplePath).catch(() => '')) ?? '';
    const listed = new Set([...example.matchAll(/^\s*#?\s*([A-Z][A-Z0-9_]*)\s*=/gm)].map((m) => m[1]!));
    const missing = keys.filter((key) => !listed.has(key));
    if (!missing.length) continue;
    const readBy = ws.relative(file);
    const block = `# Read by ${readBy}. Copy this file to .env and fill these in.\n${missing.map((key) => `${key}=`).join('\n')}\n`;
    await ws.writeFile(examplePath, example.trim() ? `${example.replace(/\s*$/, '')}\n\n${block}` : block);
    added.push({ file: ws.relative(examplePath) || '.env.example', keys: missing, readBy });
  }
  return added;
}

/** The final-reply line for keys the person must set, written by code so it never costs a request. */
export function keysLine(keys: string[], file = '.env.example'): string {
  const named = keys.map((key) => `\`${key}\``).join(', ');
  return `**What you need to do:** copy \`${file}\` to \`.env\` and fill in ${named}. Until ${keys.length === 1 ? 'it is' : 'they are'} set, the part${keys.length === 1 ? '' : 's'} that use${keys.length === 1 ? 's it' : ' them'} will not work; nothing else needs ${keys.length === 1 ? 'it' : 'them'}.`;
}
