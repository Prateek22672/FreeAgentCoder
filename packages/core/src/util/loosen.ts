import type { Workspace } from '../workspace/types';

/**
 * A change that hides an error instead of fixing it: the type check loosened, a catch-all declaration, a file told not
 * to be checked, or the kit's own types weakened. In the sixth pet salon release check (22 Nov) a weak model met type
 * errors, loosened tsconfig.app.json five times (a "*" path, verbatimModuleSyntax off), wrote a global.d.ts, edited the
 * kit, ran eleven failed builds, and the build still failed. Each is refused once with the way to the real fix; sent
 * again unchanged it goes through, for a person who truly asked for it.
 */

const refused = new Set<string>();
const count = (text: string | undefined, re: RegExp) => (text ? [...text.matchAll(re)].length : 0);

/** tsconfig settings that switch checking off, or send every import anywhere. */
const LOOSER: [RegExp, string][] = [
  [/"strict"\s*:\s*false/g, 'turns strict off'],
  [/"noImplicitAny"\s*:\s*false/g, 'turns noImplicitAny off'],
  [/"strictNullChecks"\s*:\s*false/g, 'turns strictNullChecks off'],
  [/"verbatimModuleSyntax"\s*:\s*false/g, 'turns verbatimModuleSyntax off'],
  [/"noImplicitReturns"\s*:\s*false/g, 'turns noImplicitReturns off'],
  [/"\*"\s*:\s*\[/g, 'adds a "*" path that sends every import anywhere'],
  [/"exclude"\s*:\s*\[[^\]]*["']\.?\/?src\b/g, 'leaves src out of the check'],
];

/** The kit the starter wrote: typed so the app's mistakes show at its call sites. */
const KIT = /[\\/]src[\\/]components[\\/](?:ui|widgets|sections)\.tsx$/;
const WEAKENED = /@ts-ignore|@ts-expect-error|:\s*any\b|\bas any\b/g;

/** Module names a declaration file may give a type to: assets and styles, which have none of their own. */
const ASSET = /^\*\.(?:svg|png|jpe?g|gif|webp|avif|ico|css|scss|sass|less|module\.css|json|md|mdx|txt|woff2?|ttf|mp3|mp4|webm|wasm)(?:\?\w+)?$/i;

async function hasPackage(ws: Workspace, abs: string, name: string): Promise<boolean> {
  const pkg = name.startsWith('@') ? name.split('/').slice(0, 2).join('/') : name.split('/')[0]!;
  for (let dir = ws.dirname(abs), i = 0; i < 8; i++) {
    if (await ws.stat(ws.join(ws.join(ws.join(dir, 'node_modules'), pkg), 'package.json'))) return true;
    const up = ws.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return false;
}

/** What the change does to hide an error, or undefined when it does nothing of the kind. */
async function hiding(ws: Workspace, abs: string, before: string | undefined, after: string): Promise<string | undefined> {
  const name = abs.replace(/\\/g, '/').split('/').pop()!;
  if (/^tsconfig[\w.-]*\.json$/i.test(name)) {
    const found = LOOSER.filter(([re]) => count(after, re) > count(before, re)).map(([, say]) => say);
    return found.length ? found.join(' and ') : undefined;
  }
  if (count(after, /\/\/\s*@ts-nocheck/g) > count(before, /\/\/\s*@ts-nocheck/g)) return 'tells TypeScript not to check the file (@ts-nocheck)';
  if (/\.d\.ts$/i.test(name)) {
    const old = new Set([...(before ?? '').matchAll(/declare\s+module\s+['"]([^'"]+)['"]/g)].map((m) => m[1]));
    for (const m of after.matchAll(/declare\s+module\s+['"]([^'"]+)['"]/g)) {
      const mod = m[1]!;
      if (old.has(mod) || ASSET.test(mod)) continue;
      if (mod === '*' || mod.endsWith('/*')) return `declares a catch-all module "${mod}", so every import type-checks as anything`;
      if (mod.startsWith('.') || mod.startsWith('@/')) return `declares the app's own module "${mod}" by hand instead of importing what it exports`;
      if (await hasPackage(ws, abs, mod)) return `declares "${mod}", a package that has its own types, so they are hidden`;
    }
    return undefined;
  }
  if (KIT.test(abs) && count(after, WEAKENED) > count(before, WEAKENED)) return "weakens the kit's types (any, @ts-ignore), so a wrong call no longer shows where it is";
  return undefined;
}

/** Refused once per change: the way to the real fix. */
export async function hidesErrors(ws: Workspace, abs: string, shown: string, before: string | undefined, after: string): Promise<string | undefined> {
  if (!/\.(?:json|[cm]?[jt]sx?)$/i.test(abs)) return undefined;
  const what = await hiding(ws, abs, before, after);
  if (!what) return undefined;
  const key = `${abs}\n${after}`;
  if (refused.has(key)) return undefined;
  refused.add(key);
  return `Not changed: this ${what}. That hides the error instead of fixing it, and the build or the app breaks later. Fix the code the error points to: diagnose lists every error with its file, line and the code around it. If the person asked for exactly this, send the same change again.`;
}
