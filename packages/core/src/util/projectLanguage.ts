import type { Workspace } from '../workspace/types';

/**
 * Two guards for a new code file in an existing project, both from the desk upgrade of 8 Dec 2026. The shop app was
 * JavaScript (src/main.jsx, src/App.jsx, no tsconfig). The agent wrote src/App.tsx and eleven other .ts/.tsx files
 * beside them, installed TypeScript to check them, and spent 7.9M tokens on type errors, a tsconfig and test files
 * written against an API it misremembered. main.jsx imports './App', which Vite resolves to App.jsx before App.tsx,
 * so the finished desk was never shown: the person would have opened the old page.
 */

const SCRIPT = /^(.+?)\.([cm]?[jt]sx?)$/i;
const SCRIPT_EXTENSIONS = ['js', 'jsx', 'ts', 'tsx', 'mjs', 'cjs', 'mts', 'cts'];
/** The person asked for TypeScript in their own words. */
const ASKS_FOR_TYPESCRIPT = /\btype\s*script\b|\btsx?\b/i;

/**
 * Why a new App.tsx beside an App.jsx (any two script files with one name in one folder) is not written: an import of
 * './App' loads only one of them, so the other is never used.
 */
export async function sameNameModule(ws: Workspace, abs: string, shown: string): Promise<string | undefined> {
  const dir = ws.dirname(abs);
  const name = abs.slice(dir.length).replace(/^[\\/]+/, '');
  const m = SCRIPT.exec(name);
  if (!m || /\.d$/i.test(m[1]!)) return undefined;
  const [, stem, ext] = m;
  for (const other of SCRIPT_EXTENSIONS) {
    if (other === ext!.toLowerCase()) continue;
    const sibling = ws.join(dir, `${stem}.${other}`);
    if ((await ws.stat(sibling).catch(() => null))?.type !== 'file') continue;
    const there = ws.relative(sibling) || `${stem}.${other}`;
    return (
      `Not written: ${there} is already there, and an import of './${stem}' loads only one of the two, so ${shown} would never be used ` +
      `(the app would go on showing the old one). Change ${there} in place instead: read it, then edit or rewrite it. ` +
      `Only if the person asked to move it to .${ext}, delete ${there} first and point every import at the new file.`
    );
  }
  return undefined;
}

/** The folder of the nearest package.json at or above the file, inside the workspace. */
async function projectRoot(ws: Workspace, abs: string): Promise<string | undefined> {
  let dir = ws.dirname(abs);
  for (let i = 0; i < 12; i++) {
    if ((await ws.stat(ws.join(dir, 'package.json')).catch(() => null))?.type === 'file') return dir;
    if (!ws.relative(dir) || !ws.isInside(dir)) return undefined;
    const up = ws.dirname(dir);
    if (up === dir) return undefined;
    dir = up;
  }
  return undefined;
}

/** JavaScript components already in a project's src folder: main.jsx, App.jsx and the like. */
async function javaScriptSources(ws: Workspace, root: string): Promise<string[]> {
  const src = ws.join(root, 'src');
  const entries = await ws.listDir(src).catch(() => []);
  return entries.filter((e) => e.type === 'file' && /\.jsx$/i.test(e.name)).map((e) => e.name);
}

/**
 * Why a new .ts or .tsx file in a JavaScript project is not written, or undefined: the project has .jsx files in src,
 * no tsconfig.json and no typescript in package.json, and the person did not ask for TypeScript. Turning a project into
 * TypeScript is a change of its own, and half done it costs a build of type errors.
 */
export async function keepsJavaScript(ws: Workspace, abs: string, shown: string, request: string | undefined): Promise<string | undefined> {
  if (!/\.[cm]?tsx?$/i.test(abs) || /\.d\.[cm]?ts$/i.test(abs) || ASKS_FOR_TYPESCRIPT.test(request ?? '')) return undefined;
  const root = await projectRoot(ws, abs);
  if (!root) return undefined;
  if ((await ws.stat(ws.join(root, 'tsconfig.json')).catch(() => null))?.type === 'file') return undefined;
  const pkg = await ws.readFile(ws.join(root, 'package.json')).catch(() => '');
  if (/"typescript"\s*:/.test(pkg)) return undefined;
  const sources = await javaScriptSources(ws, root);
  if (!sources.length) return undefined;
  const js = shown.replace(/\.([cm]?)ts(x?)$/i, (_m, mod: string, x: string) => `.${mod}js${x}`);
  return (
    `Not written: this project is JavaScript (${sources.slice(0, 3).map((s) => `src/${s}`).join(', ')}; no tsconfig.json or TypeScript), ` +
    `and the person did not ask to change that. Write ${js} instead, in the same style as its other files, with no type annotations.`
  );
}
