import { kitRewrite, passOnDropped } from './kit-misuse';
import { displayPath, type Workspace } from '../workspace/types';
import { countLines, leftOutProblem, plural } from '../util/text';
import { checkFreshness, markWritten } from './common';
import { bracketsBroken } from '../util/brackets';
import { syntaxBroken, syntaxError } from '../util/syntax';
import { addEsmExtensions, esmNote } from '../util/esmImports';
import { newlyMissing, packageNote } from '../util/packageCheck';
import { fixIconImports, iconNote } from '../util/iconCheck';
import { routerNote, withRouterImports } from '../util/routerImports';
import { propsLine, wiringNote } from '../util/wiring';
import { hidesErrors } from '../util/loosen';
import { KEEPS_RECORDS, plainForRecords, plainRefusal } from '../util/records';
import { emojiProblem } from '../util/emoji';
import { handWrittenMotion, styleProblem } from '../util/styleKeep';
import { keepsJavaScript, sameNameModule } from '../util/projectLanguage';
import { kitIconNote } from '../util/kitIcons';
import { toolError, type Tool } from './types';
import { toolKind } from '../design/toolPage';

/** The person's request says the app is a front end only (the extension's frontEndOnly reads it the same way). */
export const FRONT_END_ONLY = /\b(?:front[\s-]?end[\s-]?only|only\s+(?:a\s+)?front[\s-]?end|client[\s-]?side\s+only)\b/i;
/** Code that starts a server: a server framework imported, or a server made and listening. */
const STARTS_SERVER = /\bfrom\s+['"](?:express|fastify|koa|hono|@hapi\/hapi)['"]|\brequire\(\s*['"](?:express|fastify|koa)['"]\s*\)|\bcreateServer\s*\(|\.listen\s*\(\s*(?:\d|PORT\b|port\b)/;

interface Args {
  path: string;
  content: string;
}

/** A package.json in the file's folder or any folder above it, up to the workspace's root. */
/** Stores already sent back once, by file: the second try is written. */
const storesTold = new Set<string>();

/**
 * Why a new file that keeps records in the browser by hand is sent back once, or undefined: a store module in src/lib,
 * src/store, src/hooks or src/data that uses localStorage, in an app create_project made (its kit is there), when
 * add_records has not been used yet (no src/lib/records.ts) and the request keeps records.
 */
async function handWrittenStore(ws: Workspace, abs: string, content: unknown, existed: unknown, request: string | undefined): Promise<string | undefined> {
  if (existed || typeof content !== 'string' || !/localStorage/.test(content)) return undefined;
  const at = abs.replace(/\\/g, '/');
  const m = /^(.*)\/src\/(?:lib|store|stores|hooks|data|services)\/[^/]+\.[cm]?[jt]sx?$/.exec(at);
  if (!m || storesTold.has(at) || !KEEPS_RECORDS.test(request ?? '')) return undefined;
  const root = m[1]!;
  const kit = (await ws.stat(`${root}/src/components/ui.tsx`).catch(() => null))?.type === 'file';
  const used = (await ws.stat(`${root}/src/lib/records.ts`).catch(() => null))?.type === 'file';
  if (!kit || used) return undefined;
  storesTold.add(at);
  return "Not written: this app keeps records, and add_records writes each kind's data (kept in the browser, with a useRecords hook) and its whole page from tested templates. Call add_records for each kind first (e.g. name \"booking\", fields with their types, page \"Bookings\", currency \"INR\"), then write only what it does not cover.";
}

/** Apps already pointed to add_design once, by workspace: the second try is written. */
const designsTold = new Set<string>();

/** add_design has run here: its stylesheet is the design, and further CSS is the model's own business. */
export const designGiven = (root: string): void => void designsTold.add(root);

/**
 * More than a few rules of CSS written by hand, while add_design is on offer and has not been used: sent back once. With
 * add_shop_desk on offer, a screen written by hand before it too: the desk's screens are ours and tested.
 */
function handWrittenDesign(ws: Workspace, abs: string, content: unknown, offered: ReadonlySet<string> | undefined): string | undefined {
  const desk = !!offered?.has('add_shop_desk');
  if (!(desk || offered?.has('add_design')) || typeof content !== 'string') return undefined;
  const screen = desk && /[\\/]src[\\/].+\.jsx?$/i.test(abs) && content.length >= 1_500;
  if (!screen && (!/\.(?:css|scss)$/i.test(abs) || content.length < 2_500)) return undefined;
  if (content.includes("/* The app's design:") || designsTold.has(ws.root)) return undefined;
  designsTold.add(ws.root);
  if (desk) {
    return "Not written: add_shop_desk builds this app's billing desk in one call from tested files (Billing, Inventory, Invoices, Returns and Activity log, with its design and its rules' tests). Call add_shop_desk first, then change only what the request asks beyond it.";
  }
  return "Not written: this app has no design yet, and add_design gives it a finished one in one call (a designer's fonts and colours, every element styled, a side menu that works on a phone). Call add_design first, then use its classes and write only what it does not cover.";
}

async function inProject(ws: Workspace, abs: string): Promise<boolean> {
  let dir = ws.dirname(abs);
  for (let i = 0; i < 12; i++) {
    if ((await ws.stat(ws.join(dir, 'package.json')))?.type === 'file') return true;
    if (!ws.relative(dir) || !ws.isInside(dir)) return false;
    const up = ws.dirname(dir);
    if (up === dir) return false;
    dir = up;
  }
  return false;
}

/** Files that are never one long line when written by hand. */
const MULTI_LINE = /\.(?:[cm]?[jt]sx?|css|scss|less|html?|vue|svelte|astro|py|go|rs|java|kt|rb|php|cs|md|ya?ml|sh)$/i;

/**
 * How many line breaks came as the two characters "\n" in a file with no real line break: escaped twice, the whole
 * file would be one line. A real task wrote its API client this way three times (about 3,000 characters each) before
 * the fourth try came out in 135 lines.
 */
export function escapedLineBreaks(path: string, content: string): number {
  // A real line break at the very end (or two) does not make it a file of lines.
  if (content.trimEnd().split('\n').length > 2 || content.length < 200 || !MULTI_LINE.test(path)) return 0;
  return content.split('\\n').length - 1;
}

/** The two-character escapes a model leaves in a file it escaped twice, undone in one pass ("\\n" stays a backslash and n). */
function unescapeOnce(text: string): string {
  const map: Record<string, string> = { n: '\n', r: '', t: '\t', '"': '"', "'": "'", '\\': '\\', '`': '`', '/': '/' };
  return text.replace(/\\(["'\\`/nrt])/g, (_m, c: string) => map[c]!);
}

/**
 * A whole file escaped twice, put right when that is certain: its line breaks came as "\n" (or the whole file as one
 * quoted string), and undone it is code that parses where the text as sent did not (or was only a string). Saved as
 * meant, a round trip is saved too: refused, the model sends the whole file again, thousands of tokens each time.
 */
export function repairEscaped(path: string, content: string): string | undefined {
  if (!MULTI_LINE.test(path) || content.length < 200 || content.trimEnd().split('\n').length > 2) return undefined;
  const trimmed = content.trim();
  let fixed: string | undefined;
  if (/^"[\s\S]*"$/.test(trimmed)) {
    try {
      const value: unknown = JSON.parse(trimmed);
      if (typeof value === 'string') fixed = value;
    } catch {
      // not one JSON string
    }
  }
  if (fixed === undefined && escapedLineBreaks(path, content) >= 3) fixed = unescapeOnce(content.trimEnd());
  if (fixed === undefined || fixed.split('\n').length < 4) return undefined;
  if (CODE.test(path) && /\.[cm]?[jt]sx?$/i.test(path) && syntaxError(path, fixed)) return undefined;
  return fixed.endsWith('\n') ? fixed : `${fixed}\n`;
}

/** Code files, where several statements on one line never come from a person. */
const CODE = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|py|go|rs|java|kt|rb|php|cs)$/i;
const STATEMENT = /(?:^|[;{}\s])(?:import|export|const|let|function|interface|type|return|class|def|from)\s/g;
/** Content refused once as one line, per file: sent again unchanged, it is saved (a minified file is allowed). */
const oneLineRefused = new Map<string, string>();
/** Requests whose tool page was begun by hand and pointed to create_project: once each. */
const toolPageRefused = new Set<string>();

/**
 * A code file that came with its line breaks lost: several statements on one line. On 15 Nov a model's whole files came
 * this way: with semicolons they parsed and were saved as one line (types.ts, store.ts), a `//` comment on that line
 * hid everything after it, and without semicolons they were refused as "would not parse ... line 1" fifteen times.
 */
export function lostLineBreaks(path: string, content: string): boolean {
  if (content.includes('\n') || content.length < 200 || !CODE.test(path) || /\.min\.[cm]?js$/i.test(path)) return false;
  return (content.match(STATEMENT)?.length ?? 0) >= 4;
}

/**
 * What a model wraps around a whole file by mistake, taken off: a markdown code fence (it parses as JavaScript, so it was
 * saved and broke the build later) or a first line that is only the file's own path.
 */
export function unwrapContent(path: string, content: string): { content: string; note?: string } {
  if (/\.(?:md|mdx|markdown|txt)$/i.test(path)) return { content };
  const fenced = /^\s*```[\w.+-]*[ \t]*\r?\n([\s\S]*?)\r?\n```\s*$/.exec(content);
  if (fenced) return { content: `${fenced[1]}\n`, note: ' The ``` fence around the content was taken off: send a file\'s content as it is.' };
  // A bare path only: as a `//` comment it is a harmless header many people write.
  const first = /^([^\n]*)\r?\n/.exec(content)?.[1]?.trim();
  const normalized = path.replace(/\\/g, '/');
  if (first && !/\s/.test(first) && first.includes('.') && (normalized.endsWith(`/${first.replace(/^\.?\//, '')}`) || normalized === first)) {
    return { content: content.slice(content.indexOf('\n') + 1), note: ' Its first line was only the file\'s path, so it was left out.' };
  }
  return { content };
}

export const writeFileTool: Tool<Args> = {
  name: 'write_file',
  description:
    'Create a new file, or replace an existing file completely (read it first). For changing part of an existing file use edit_file instead. Parent folders are created automatically.',
  parameters: {
    type: 'object',
    properties: {
      path: { type: 'string', description: 'File path, relative to the project root or absolute' },
      content: { type: 'string', description: 'The complete content of the file' },
    },
    required: ['path', 'content'],
  },
  kind: 'write',
  label: (a, ws) => `Write ${displayPath(ws, ws.resolve(a.path))}`,
  paths: (a, ws) => [ws.resolve(a.path)],
  async prepare(args, ctx) {
    const ws = ctx.workspace;
    const abs = ws.resolve(args.path);
    const shown = displayPath(ws, abs);
    const st = await ws.stat(abs);
    if (st?.type === 'dir') return toolError(`${shown} is a directory, not a file.`);

    let before = '';
    if (st) {
      const stale = await checkFreshness(ctx, abs, st, shown);
      if (stale) return stale;
      before = await ws.readFile(abs);
    }
    const leftOut = leftOutProblem(args.content, 'content');
    if (leftOut) return toolError(leftOut);
    // A store of records written by hand in an app made by create_project, before add_records was used: told once to use
    // it (the pet salon and the tuition app, 28 Nov, were told to call it first and wrote their stores and pages by hand,
    // about 2M tokens each). Never insisted on: the same file sent again is written.
    const handStore = await handWrittenStore(ws, abs, args.content, st, ctx.request);
    if (handStore) return toolError(handStore);
    const handDesign = handWrittenDesign(ws, abs, args.content, ctx.offered);
    if (handDesign) return toolError(handDesign);
    // A server in an app the person asked to be a front end only: on 22 Nov a tuition app got one, and its build started
    // it and never ended. The person's words decide, not the model's plan.
    if (!st && FRONT_END_ONLY.test(ctx.request ?? '') && /\.[cm]?[jt]sx?$/i.test(abs) && STARTS_SERVER.test(args.content)) {
      return toolError(
        `Not written: the person asked for a front end only, and ${shown} starts a server. The data lives in the browser (the app's store module, with localStorage); there is no server or API to add. If something truly needs one, say so in your answer instead of adding it.`,
      );
    }
    // A new file another one of its name would hide (App.tsx beside App.jsx), or a TypeScript file in a JavaScript
    // project: the desk upgrade of 8 Dec did both, and its finished screens were never shown (see projectLanguage.ts).
    if (!st) {
      const language = (await sameNameModule(ws, abs, shown)) ?? (await keepsJavaScript(ws, abs, shown, ctx.request));
      if (language) return toolError(language);
    }
    // An app that keeps records begun by hand as a plain page (a new .html or plain .js file, with no project around it):
    // the tuition release check (rc3, 22 Nov) never called create_project and wrote index.html, styles.css, storage.js
    // and a 686-line app.js. Refused twice (once was ignored: the pet salon, 28 Nov); asked for plain HTML, it is written.
    if (!st && /\.(?:html?|[cm]?js)$/i.test(abs) && !(await inProject(ws, abs))) {
      // The host's own refusal first (plan mode writes nothing at all, so "use create_project" would be the wrong advice).
      const host = ctx.guardWrite?.(abs, args.content);
      if (host) return toolError(host);
      if (plainForRecords(ctx.request)) return toolError(`Not written: ${plainRefusal(ctx.request)}`);
      // A page people use (a calculator, a weather page, a menu at the table), begun by hand: 17 Dec, the EMI page skipped
      // create_project, wrote an 867-line stylesheet and spent 60 steps and 1.5M tokens fixing its own layout, while the
      // café and weather pages took the finished starter and passed in 313K and 118K. Said once; asked again, it is written.
      const tool = /\.html?$/i.test(abs) && ctx.request ? toolKind(ctx.request) : undefined;
      if (tool && !toolPageRefused.has(ctx.request!)) {
        toolPageRefused.add(ctx.request!);
        const what = { calculator: 'a working calculator', weather: 'a working weather page on Open-Meteo', menu: 'a working menu to order from at the table' }[tool];
        return toolError(`Not written: this is a page people use, and create_project with kind "static" sets it up as ${what}, finished from tested parts in a designed look (fields, results, table, states, phone layout). Call create_project first, then change its words, fields and sums with edit_file. Writing it by hand costs far more steps and looks patched together.`);
      }
    }
    const first = unwrapContent(abs, args.content);
    const repaired = repairEscaped(abs, first.content);
    const unwrapped = repaired
      ? { content: repaired, note: ' It came escaped twice (its line breaks written as \\n), so it was saved with real line breaks: send a file\'s content as it is.' }
      : first;
    let content = unwrapped.content;
    // Keep the file's existing line-ending style.
    if (before.includes('\r\n') && !content.includes('\r\n')) content = content.replace(/\n/g, '\r\n');
    const esm = await addEsmExtensions(ws, abs, content);
    const icons = await withRouterImports(ws, abs, await fixIconImports(ws, abs, esm.content));
    content = icons.content;
    if (st && before === content) {
      return { content: `${shown} already has exactly this content; nothing changed.`, summary: 'unchanged' };
    }

    const escaped = escapedLineBreaks(abs, content);
    if (escaped >= 3) {
      return toolError(`Not written: ${shown} came as one line of ${content.length} characters with ${escaped} "\\n" in it, so its line breaks were escaped twice and the file would be a single line. Send the content again with real line breaks.`);
    }
    if (lostLineBreaks(abs, content) && oneLineRefused.get(abs) !== content) {
      oneLineRefused.set(abs, content);
      return toolError(
        `Not written: ${shown} came as one line of ${content.length} characters with several statements on it: its line breaks were lost, so it would be saved as a single line (a // comment on it would hide everything after it). Send the content again with each statement on its own line, as the file should look.`,
      );
    }
    const broken =
      (st ? (kitRewrite(shown, before) ?? passOnDropped(shown, before, content) ?? bracketsBroken(abs, before, content, shown)) : undefined) ??
      syntaxBroken(abs, st ? before : undefined, content, shown) ??
      emojiProblem(abs, st ? before : undefined, content, ctx.request, shown) ??
      (await hidesErrors(ws, abs, shown, st ? before : undefined, content)) ??
      (await styleProblem(ws, abs, shown, st ? before : undefined, content, 'Not written')) ??
      handWrittenMotion(ws, abs, st ? before : undefined, content, ctx.offered) ??
      ctx.guardWrite?.(abs, content);
    if (broken) return toolError(broken);
    const display = { type: 'diff' as const, path: shown, before, after: content, created: !st };
    const packages = packageNote(await newlyMissing(ws, abs, st ? before : undefined, content));
    // What a component takes, on a line of its own that stays in the history after the file's text has left it, and
    // what it and the places that draw it disagree on (a tester's App.jsx gave setOrders where BillingDesk called
    // onCompleteSale, 22 Nov).
    const props = propsLine(abs, content);
    const wiring = `${await wiringNote(ws, abs, content)}${await kitIconNote(ws, abs, content)}`;
    return {
      preview: display,
      run: async () => {
        ctx.checkpoints.record(abs, st ? before : null);
        await ws.writeFile(abs, content);
        await markWritten(ctx, abs);
        ctx.files.markLinesFresh(abs);
        const lines = plural(countLines(content), 'line');
        return {
          content: `${st ? 'Rewrote' : 'Created'} ${shown} (${lines}).${unwrapped.note ?? ''}${esmNote(esm.fixed)}${iconNote(icons)}${routerNote(icons)}${packages}${props}${wiring}`,
          summary: `${st ? 'rewrote' : 'created'}, ${lines}`,
          display,
        };
      },
    };
  },
};
