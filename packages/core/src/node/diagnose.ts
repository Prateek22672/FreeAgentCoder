import { toolError, type Tool, type ToolContext } from '../tools/types';
import { parseLoose } from '../tools/schema';
import { addEsmExtensions } from '../util/esmImports';
import type { Workspace } from '../workspace/types';
import { bootCheck, isServerPart, startHint, type ApiContract } from './bootCheck';
import { securityScan } from './securityScan';
import { reachCheck } from './reachCheck';
import { routeCheck } from './routeCheck';
import { tailwindCheck } from './tailwindCheck';
import { uiCheck } from './uiCheck';
import { execShell, type ShellInfo } from './shell';
import { wiringIssues } from '../util/wiring';
import { fieldIssues } from '../util/fields';

/**
 * diagnose: every check a project has, in one call, and every problem at once, root causes first, each with the code
 * around it. In four full-stack runs a model fixed one error at a time, re-running the whole check after each and
 * re-reading the files (24 reads of the same server files in one run); the same error came back four times. Here the
 * mechanical ones are fixed on the spot with no model (missing ".js" on Node ES module imports), the rest are grouped
 * (one cause in nine files is one problem), and each comes with the lines it is on, so nothing needs reading again.
 */

interface Part {
  dir: string;
  name: string;
  scripts: Record<string, string>;
  deps: string[];
  tsconfig?: string;
  /** The tsconfig only lists other configs ("files": [], "references": […]), as Vite's does: checked with tsc -b. */
  references?: boolean;
}

export interface Problem {
  part: string;
  stage: 'install' | 'types' | 'build' | 'start' | 'routes' | 'security' | 'design' | 'wiring';
  file?: string;
  line?: number;
  code?: string;
  message: string;
}

const SKIP = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'out', 'coverage', '.freeagentcoder', '.venv', 'venv']);
const SOURCE = /\.(?:[cm]?[jt]sx?)$/i;
const BUNDLED_BUILD = /\b(?:vite|next|webpack|react-scripts|astro|nuxt|svelte-kit|remix|parcel|esbuild|rollup|tsup)\b/;
/** Codes that cause others: a missing module or export, or broken syntax, makes many later errors meaningless. */
const ROOT_CODES = /^TS(?:1\d{3}|2305|2306|2307|2614|2724|2835|7016)$/;
/** What usually fixes a TypeScript error a model meets in a web project. */
const HINTS: Record<string, string> = {
  TS2307: 'The module cannot be found: install the package, or fix the path (and its ".js" in Node ESM code).',
  TS2305: 'The module has no such export: check the exact name it exports (its file, or the package types).',
  TS2614: 'The module has no such export: it may be a default export (import x from …) rather than named.',
  TS2724: 'No export by that name: the message suggests the real one.',
  TS2835: 'Node ESM imports need ".js": diagnose adds it to the files it checks.',
  TS7016: 'The package has no types: install @types/<name> as a dev dependency, or declare the module.',
  TS2304: 'The name is not defined here: import it, or declare it.',
  TS2345: 'The value does not match the parameter: often `string | undefined` where `string` is needed. Check it first (if (!x) return ...) or convert it.',
  TS2322: 'The value does not match the declared type: change the value or the type, not both.',
  TS2339: 'No such property on this type: check the field name in the model or type, or narrow the type first.',
  TS18046: '`unknown` must be narrowed first: in catch (e), use `e instanceof Error ? e.message : String(e)`.',
  TS18048: 'The value may be undefined: check it, or give it a default.',
  TS2532: 'The object may be undefined: check it, or give it a default.',
  TS7006: 'A parameter has no type: give it one.',
  TS2769: 'No overload matches: the arguments do not fit any form of the call; check their types and order.',
};

async function readJson(ws: Workspace, abs: string): Promise<Record<string, unknown> | undefined> {
  const text = await ws.readFile(abs).catch(() => undefined);
  const value = text === undefined ? undefined : parseLoose(text).value;
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

const record = (v: unknown): Record<string, string> =>
  v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === 'string')) : {};

/** The project's parts: the root and each first-level folder with its own package.json (client/, server/, apps/web …). */
async function findParts(ws: Workspace, only?: string): Promise<Part[]> {
  const dirs = [ws.root];
  const below = async (dir: string) =>
    (await ws.listDir(dir).catch(() => [])).filter((e) => e.type === 'dir' && !SKIP.has(e.name) && !e.name.startsWith('.')).map((e) => ws.join(dir, e.name));
  for (const dir of await below(ws.root)) {
    dirs.push(dir);
    // A project made in a folder of the workspace (create_project's "spendwise/"): its client/ and server/ are parts too.
    if (ws.root !== dir && (await ws.stat(ws.join(dir, 'package.json')))?.type === 'file') {
      for (const sub of await below(dir)) if ((await ws.stat(ws.join(sub, 'package.json')))?.type === 'file') dirs.push(sub);
    }
  }
  const parts: Part[] = [];
  for (const dir of dirs) {
    const pkg = await readJson(ws, ws.join(dir, 'package.json'));
    if (!pkg) continue;
    const tsconfig = (await ws.stat(ws.join(dir, 'tsconfig.json')))?.type === 'file' ? ws.join(dir, 'tsconfig.json') : undefined;
    const ts = tsconfig ? await readJson(ws, tsconfig) : undefined;
    const references = Array.isArray(ts?.references) && ts.references.length > 0;
    parts.push({ dir, name: ws.relative(dir) || '.', scripts: record(pkg.scripts), deps: [...Object.keys(record(pkg.dependencies)), ...Object.keys(record(pkg.devDependencies))], tsconfig, references });
  }
  const wanted = only?.replace(/[\\/]+$/, '');
  return wanted ? parts.filter((p) => p.name === wanted || p.name.endsWith(`/${wanted}`) || (wanted === '.' && p.dir === ws.root)) : parts;
}

/** Whether a package can be loaded from this folder (its node_modules or one above, as Node looks). */
async function has(ws: Workspace, from: string, pkg: string): Promise<boolean> {
  let dir = from;
  for (;;) {
    if ((await ws.stat(ws.join(ws.join(dir, 'node_modules'), pkg)))?.type === 'dir') return true;
    if (!ws.isInside(dir) || ws.relative(dir) === '') return false;
    const up = ws.dirname(dir);
    if (up === dir) return false;
    dir = up;
  }
}

/** Source files under a folder, skipping dependencies, build output and the folders of other parts. */
async function sources(ws: Workspace, dir: string, others: ReadonlySet<string>, limit = 400): Promise<string[]> {
  const out: string[] = [];
  const queue = [dir];
  while (queue.length && out.length < limit) {
    const at = queue.shift()!;
    for (const e of await ws.listDir(at).catch(() => [])) {
      const sub = ws.join(at, e.name);
      if (e.type === 'dir' && !SKIP.has(e.name) && !e.name.startsWith('.') && !others.has(sub)) queue.push(sub);
      else if (e.type === 'file' && SOURCE.test(e.name) && !/\.d\.[cm]?ts$/.test(e.name)) out.push(sub);
    }
  }
  return out;
}

/** "file(line,col): error TS1234: message" lines from tsc. */
export function parseTsc(output: string, part: string): Problem[] {
  const out: Problem[] = [];
  for (const m of output.matchAll(/^(.+?)\((\d+),(\d+)\): error (TS\d+): (.+)$/gm)) {
    out.push({ part, stage: 'types', file: m[1]!.trim().replace(/\\/g, '/'), line: Number(m[2]), code: m[4], message: m[5]!.trim() });
  }
  return out;
}

/** A part's type check (tsc), as its build runs it; undefined when it has no tsconfig or TypeScript is not installed. */
async function typeCheckPart(ws: Workspace, shell: ShellInfo, part: Part, ctx: Pick<ToolContext, 'signal' | 'onOutput'>): Promise<Problem[] | undefined> {
  if (!part.tsconfig || !(await has(ws, part.dir, 'typescript'))) return undefined;
  const command = part.references ? 'npx tsc -b --pretty false' : 'npx tsc --noEmit --pretty false -p tsconfig.json';
  const result = await execShell(shell, command, part.dir, 120_000, ctx);
  if (result.timedOut) return [{ part: part.name, stage: 'types', message: 'The type check took over 2 minutes and was stopped.' }];
  if (result.exit === 0) return [];
  const found = parseTsc(result.output, part.name);
  return found.length ? found : [{ part: part.name, stage: 'types', message: result.output.trim().split('\n').slice(-4).join(' ').slice(0, 400) }];
}

/**
 * Every part's type check and nothing else, with each problem's file made relative to the workspace. It is what the
 * editor's own problems cannot tell: VS Code's TypeScript server checks only files open in a tab, so get_problems
 * answered "none" twice right before a build failed on type errors (22 Nov, tuition-fees release check). Undefined
 * when no part can be type-checked.
 */
export async function typeCheck(ws: Workspace, shell: ShellInfo, ctx: Pick<ToolContext, 'signal' | 'onOutput'>): Promise<{ problems: Problem[]; ran: string[] } | undefined> {
  const problems: Problem[] = [];
  const ran: string[] = [];
  for (const part of await findParts(ws)) {
    if (ctx.signal.aborted) break;
    const found = await typeCheckPart(ws, shell, part, ctx);
    if (!found) continue;
    ran.push(part.name === '.' ? 'the type check' : `${part.name}'s type check`);
    problems.push(...found.map((p) => (p.file ? { ...p, file: ws.relative(ws.resolve(ws.join(part.dir, p.file))) } : p)));
  }
  return ran.length ? { problems, ran } : undefined;
}

/** The first error a bundler printed, with the file and line it names. */
export function parseBuild(output: string, part: string): Problem[] {
  const lines = output.split('\n').map((l) => l.trim());
  const at = lines.findIndex((l) => /error|failed to|could not resolve|is not exported|unexpected|cannot find/i.test(l) && !/^npm (?:error|ERR!) (?:A complete log|code|path|command|errno|Lifecycle)/i.test(l));
  if (at < 0) return [{ part, stage: 'build', message: lines.filter(Boolean).slice(-6).join(' ').slice(0, 400) || 'The build failed with no message.' }];
  const near = lines.slice(at, at + 8).join(' ');
  const ref = /((?:\.{0,2}\/)?[\w@./-]+\.(?:[cm]?[jt]sx?|vue|svelte|css|scss))(?:[:( ]+(\d+)(?:[:,](\d+))?\)?)?/.exec(near);
  return [{ part, stage: 'build', file: ref?.[1], line: ref?.[2] ? Number(ref[2]) : undefined, message: lines.slice(at, at + 3).filter(Boolean).join(' ').slice(0, 400) }];
}

/** Lines around a problem, numbered, the problem line marked. */
async function excerpt(ws: Workspace, dir: string, file: string, line: number): Promise<string> {
  const text = await ws.readFile(ws.resolve(ws.join(dir, file))).catch(() => undefined);
  if (text === undefined) return '';
  const all = text.split(/\r?\n/);
  const from = Math.max(1, line - 2);
  const to = Math.min(all.length, line + 2);
  const width = String(to).length;
  return all
    .slice(from - 1, to)
    .map((l, i) => `${from + i === line ? '  >' : '   '} ${String(from + i).padStart(width)} | ${l.slice(0, 160)}`)
    .join('\n');
}

/** The report: what was fixed, then the problems grouped by cause, root causes first. */
async function report(ws: Workspace, parts: Part[], fixed: string[], problems: Problem[], ran: string[], ms: number, notes: string[] = []): Promise<string> {
  const head = `DIAGNOSE ${parts.map((p) => p.name).join(', ')} (${(ms / 1000).toFixed(1)} s): ran ${ran.join('; ') || 'nothing that could run'}.`;
  fixed = [...fixed, ...notes];
  if (!problems.length) return `${head}\n${fixed.length ? `${fixed.join('\n')}\n` : ''}No problems: every check passed.`;
  // One cause in many places is one problem: the same code and message with the names taken out.
  const groups = new Map<string, Problem[]>();
  for (const p of problems) {
    const key = `${p.stage}|${p.code ?? ''}|${p.message.replace(/'[^']*'|"[^"]*"/g, '…')}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  // A component never given what it calls breaks the app when used: before polish, which waits until the app works.
  const rank = (p: Problem) => (p.stage === 'install' ? 0 : p.code && ROOT_CODES.test(p.code) ? 1 : p.stage === 'types' || p.stage === 'wiring' ? 2 : p.stage === 'security' || p.stage === 'design' ? 4 : 3);
  const ordered = [...groups.values()].sort((a, b) => rank(a[0]!) - rank(b[0]!) || b.length - a.length);
  const lines = [head, `${groups.size} problem${groups.size === 1 ? '' : 's'} (${problems.length} error${problems.length === 1 ? '' : 's'}), root causes first.`, ...fixed];
  let shown = 0;
  for (const [i, group] of ordered.entries()) {
    if (i >= 12) {
      lines.push(`… and ${ordered.length - 12} more kinds of problem. Fix these first, then diagnose again.`);
      break;
    }
    const first = group[0]!;
    const part = parts.find((p) => p.name === first.part)!;
    const where = first.file ? `${first.part === '.' ? '' : `${first.part}/`}${first.file}${first.line ? `:${first.line}` : ''}` : first.part;
    lines.push('', `${i + 1}. ${where}  ${first.code ?? first.stage.toUpperCase()}  ${first.message}${group.length > 1 ? `  (×${group.length}: also ${group.slice(1, 4).map((g) => `${g.file}${g.line ? `:${g.line}` : ''}`).join(', ')}${group.length > 4 ? ', …' : ''})` : ''}`);
    if (first.file && first.line && shown < 8) {
      const code = await excerpt(ws, part.dir, first.file, first.line);
      if (code) {
        lines.push(code);
        shown++;
      }
    }
    const hint = first.code ? HINTS[first.code] : first.stage === 'start' ? startHint(first.message) : undefined;
    if (hint) lines.push(`   Fix: ${hint}`);
  }
  return lines.join('\n');
}

export interface DiagnoseOptions {
  /** Start the server once its checks pass (default true). */
  boot?: boolean;
  /** The host's API check, run against the started server. */
  contract?: ApiContract;
}

export async function diagnose(
  ws: Workspace,
  shell: ShellInfo,
  ctx: Pick<ToolContext, 'signal' | 'onOutput' | 'checkpoints'>,
  only?: string,
  options: DiagnoseOptions = {},
): Promise<string> {
  const started = Date.now();
  const all = await findParts(ws);
  const parts = only ? await findParts(ws, only) : all;
  if (!parts.length) return only ? `No part named "${only}" with a package.json.` : 'No package.json in the project root or its first-level folders: nothing for diagnose to check here.';
  const problems: Problem[] = [];
  const fixed: string[] = [];
  const ran: string[] = [];
  for (const part of parts) {
    if (ctx.signal.aborted) break;
    // Not installed: every later check would only say so in a hundred ways.
    if (part.deps.length && !(await has(ws, part.dir, part.deps[0]!))) {
      problems.push({ part: part.name, stage: 'install', message: `Dependencies are not installed: run \`npm install\`${part.name === '.' ? '' : ` in ${part.name}/`}.` });
      continue;
    }
    // Fixed with no model: imports Node ES modules need with ".js".
    const changed: string[] = [];
    const others = new Set(parts.filter((p) => p !== part).map((p) => p.dir));
    const files = await sources(ws, part.dir, others);
    for (const file of files) {
      const text = await ws.readFile(file).catch(() => undefined);
      if (text === undefined) continue;
      const esm = await addEsmExtensions(ws, file, text);
      if (esm.fixed.length) {
        ctx.checkpoints.record(file, text);
        await ws.writeFile(file, esm.content);
        changed.push(ws.relative(file));
      }
    }
    if (changed.length) fixed.push(`FIXED ${part.name}: added ".js" to Node ES module imports in ${changed.slice(0, 6).join(', ')}${changed.length > 6 ? ` and ${changed.length - 6} more` : ''} (TS2835). Read a file again before editing it.`);
    // Mistakes that are wrong wherever they are: a key in the code, a record reached by its id alone.
    problems.push(...(await securityScan(ws, part, files)));
    // Colour classes Tailwind drops without a word: the page builds and quietly loses its colours.
    problems.push(...(await tailwindCheck(ws, part, files)));
    // The UI baseline the code shows: h-screen, unnamed icon buttons, unlabelled inputs, blocked paste, layout animation.
    problems.push(...(await uiCheck(ws, part, files)));
    // A page no link, menu or redirect points to: built, checked, and out of everyone's reach.
    problems.push(...(await reachCheck(ws, part, files)));
    // A fixed path below a parameter path on the same router: Express never reaches it.
    problems.push(...(await routeCheck(ws, part, files)));
    // A component and the place that draws it disagreeing on its props: no build or JavaScript check sees it.
    const base = ws.relative(part.dir);
    const inPart = (file: string) => (base && file.startsWith(`${base}/`) ? file.slice(base.length + 1) : file);
    for (const issue of await wiringIssues(ws, part.dir, files)) {
      problems.push({ part: part.name, stage: 'wiring', file: inPart(issue.parent), line: issue.line, message: `NOT WIRED: ${issue.message}` });
    }
    // A record's field saved under one name and read under another (paymentMode and paymentMethod).
    for (const issue of await fieldIssues(ws, part.dir, files)) {
      problems.push({ part: part.name, stage: 'wiring', file: inPart(issue.file), line: issue.line, message: `NOT WIRED: ${issue.message}` });
    }
    const types = await typeCheckPart(ws, shell, part, ctx);
    if (types) {
      ran.push(`${part.name}: type check`);
      problems.push(...types);
    }
    const build = part.scripts.build;
    if (build && BUNDLED_BUILD.test(build) && !problems.some((p) => p.part === part.name && p.stage === 'types')) {
      const result = await execShell(shell, 'npm run build', part.dir, 180_000, ctx);
      ran.push(`${part.name}: build`);
      if (result.timedOut) problems.push({ part: part.name, stage: 'build', message: 'The build took over 3 minutes and was stopped.' });
      else if (result.exit !== 0) {
        // Many builds type-check first ("tsc -b && vite build"): their errors are TypeScript's, with codes and lines.
        const types = parseTsc(result.output, part.name).map((p) => ({ ...p, stage: 'build' as const }));
        problems.push(...(types.length ? types : parseBuild(result.output, part.name)));
      }
    }
  }
  // Types and builds cannot see what only a start shows (a seed that makes records the model refuses): start it once.
  const notes: string[] = [];
  const server = options.boot === false ? undefined : (only ? parts : all).find(isServerPart);
  if (server && !ctx.signal.aborted) {
    // A security finding never stops the start: only what stops the server from building does.
    if (problems.some((p) => p.stage !== 'security' && p.stage !== 'design' && p.stage !== 'routes' && p.stage !== 'wiring')) notes.push(`START not tried yet: once the problems below are fixed, diagnose starts ${server.name}/ and checks it answers.`);
    else {
      const outcome = await bootCheck(ws, shell, server, ctx, options.contract);
      ran.push(`${server.name}: start`);
      notes.push(...outcome.lines);
      problems.push(...outcome.problems);
    }
  }
  return report(ws, parts, fixed, problems, ran, Date.now() - started, notes);
}

/**
 * What a diagnose would look at, in one string: every source file of the parts with its size and time, and each part's
 * package.json. The same string means nothing it checks has changed.
 */
async function projectPrint(ws: Workspace, only?: string): Promise<string> {
  const all = await findParts(ws);
  const parts = only ? await findParts(ws, only) : all;
  const rows: string[] = [];
  for (const part of parts) {
    const others = new Set(all.filter((p) => p.dir !== part.dir).map((p) => p.dir));
    for (const file of [...(await sources(ws, part.dir, others, 4000)), ws.join(part.dir, 'package.json'), ws.join(part.dir, 'package-lock.json')]) {
      const st = await ws.stat(file);
      if (st) rows.push(`${file}:${st.size}:${st.mtimeMs}`);
    }
  }
  return rows.sort().join('\n');
}

export function diagnoseTool(shell: ShellInfo, options: Omit<DiagnoseOptions, 'boot'> = {}): Tool<{ part?: string }> {
  // The last result for each part asked, with what the project looked like after it. On 21 Nov 10 of a task's 23
  // diagnoses ran with nothing changed since the one before, 13 of them only to say "no problems" again.
  const last = new Map<string, { print: string; content: string; summary: string }>();
  return {
    name: 'diagnose',
    description:
      "Run every check the project has (each part's type check, and its build when a bundler builds it) and get every problem at once: root causes first, the same error in many files as one problem, each with the lines it is on and how such errors are usually fixed. Known mechanical problems (Node ES module imports without \".js\") are fixed on the spot. Once those pass it starts the server once on a port of its own (a fresh development database for the full-stack starter), checks it answers GET /api/health, signs a test user up, reads each /api list and signs out, and reports a crash with the line that threw. Use it after writing a feature, and whenever a build or type check fails, instead of running checks one by one; fix the first problems, then diagnose again.",
    parameters: {
      type: 'object',
      properties: { part: { type: 'string', description: 'Only this part, e.g. "server" or "client" (default: all parts)' } },
    },
    kind: 'exec',
    label: (a) => `Diagnose ${a.part ?? 'the project'}`,
    async prepare(args, ctx) {
      if (args.part && !/^[\w.@-]+(?:[\\/][\w.@-]+)?[\\/]?$/.test(args.part)) return toolError('part is a folder with its own package.json, such as "server", "client" or "spendwise/server".');
      const key = (args.part ?? '').replace(/[\\/]+$/, '');
      const before = last.get(key);
      if (before && before.print === (await projectPrint(ctx.workspace, args.part).catch(() => ''))) {
        const gist = before.content.length > 700 ? `${before.content.slice(0, 700)}…` : before.content;
        return {
          content: `Not run again: no file it checks has changed since the last diagnose of ${args.part ?? 'the project'}, so it would find the same (${before.summary}). Change the code first. Its result then:\n${gist}`,
          summary: `unchanged: ${before.summary}`,
        };
      }
      return {
        run: async () => {
          const content = await diagnose(ctx.workspace, shell, ctx, args.part, options);
          const count = /^(\d+) problem/m.exec(content)?.[1];
          const summary = count ? `${count} problem${count === '1' ? '' : 's'}` : 'no problems';
          // Taken after the run: diagnose fixes some imports itself.
          last.set(key, { print: await projectPrint(ctx.workspace, args.part).catch(() => ''), content, summary });
          return { content, summary };
        },
      };
    },
  };
}
