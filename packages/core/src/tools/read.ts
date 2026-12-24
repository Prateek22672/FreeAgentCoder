import { displayPath } from '../workspace/types';
import { looksBinary } from '../workspace/walk';
import { CURL_JAR_HEADER } from '../util/cookies';
import { suggestSimilar } from './common';
import { isKitFile, kitCard } from './kitCard';
import { testedCard } from './outline';
import { toolError, type Tool, type ToolContext, type ToolResult } from './types';

const MAX_LINES = 2000;
/** Lines read when no range is asked for: enough for most files; a longer one comes with its outline. */
const DEFAULT_LINES = 500;
/** Pieces of each file read so far, per session (its read tracker): see the note on reading in pieces. */
const piecesRead = new WeakMap<object, Map<string, number>>();
const MAX_LINE_CHARS = 2000;
const MAX_CHARS = 40_000;
/** Characters returned when no range is asked for. */
const DEFAULT_CHARS = 20_000;
const MAX_OUTLINE = 40;
const MAX_BYTES = 10 * 1024 * 1024;
/** A file longer than this, read right after an error naming its lines, opens at those lines. */
const FOCUS_OVER = 200;
/**
 * A file this short is read whole even when a range is asked for: the whole read stays in view while it is worked on
 * (agent/view.ts), and later reads of it are answered from there. On 22 Nov a 290-line form was read 23 times in
 * windows of 20 to 80 lines, each read a whole step (about 20K tokens) however small.
 */
const WHOLE_UNDER_LINES = 320;
const WHOLE_UNDER_CHARS = 16_000;
/** How a whole read of a short file starts when a range was asked for: agent/view.ts knows it by this. */
export const WHOLE_READ = '(whole file, ';
const FOCUS_AROUND = 25;
const FOCUS_MAX = 250;

/**
 * The lines of a file an error output names, as tsc (`src/pages/Chat.tsx(120,5)`), Vite, ESLint and Node print them
 * (`client/src/pages/Chat.tsx:120:5`). Matched by the file's last folder and name, since a tool run in a subfolder
 * prints paths from there.
 */
export function errorLines(output: string | undefined, file: string): number[] {
  if (!output) return [];
  const parts = file.replace(/\\/g, '/').split('/');
  const tail = parts.slice(-2).join('/');
  const name = parts.at(-1)!;
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const where = parts.length > 1 ? `(?:${escape(tail)}|(?<![\\w/\\\\.-])${escape(name)})` : escape(name);
  const lines = new Set<number>();
  for (const m of output.matchAll(new RegExp(`${where}(?:\\((\\d+),\\d+\\)|:(\\d+)(?::\\d+)?)`, 'g'))) {
    const n = Number(m[1] ?? m[2]);
    if (n > 0) lines.add(n);
  }
  return [...lines].sort((a, b) => a - b);
}

interface Args {
  path: string;
  offset?: number;
  limit?: number;
}

export const readFileTool: Tool<Args> = {
  name: 'read_file',
  description:
    'Read a text file. Each output line starts with its line number and a tab ("12\\t…"); that prefix is not part of the file. Long files come back in pages — pass offset (1-based line) and limit to read further. Read a file before editing it.',
  parameters: {
    type: 'object',
    properties: {
      path: { type: 'string', description: 'File path, relative to the project root or absolute' },
      offset: { type: 'integer', description: 'First line to return (1-based). Default 1' },
      limit: { type: 'integer', description: `Maximum lines to return. Default ${DEFAULT_LINES}, at most ${MAX_LINES}` },
    },
    required: ['path'],
  },
  kind: 'read',
  label: (a, ws) => `Read ${displayPath(ws, ws.resolve(a.path))}`,
  paths: (a, ws) => [ws.resolve(a.path)],
  async prepare(args, ctx) {
    const refused = ctx.guardRead?.(ctx.workspace.resolve(args.path));
    if (refused) return toolError(refused);
    return { run: () => readFile(args, ctx) };
  },
};

async function readFile(args: Args, ctx: ToolContext): Promise<ToolResult> {
  const ws = ctx.workspace;
  const abs = ws.resolve(args.path);
  const shown = displayPath(ws, abs);
  const st = await ws.stat(abs);
  if (!st) return toolError(`File not found: ${shown}.${await suggestSimilar(ws, abs)}`);
  if (st.type === 'dir') return toolError(`${shown} is a directory. Use list_dir to see what's inside.`);
  if (st.size > MAX_BYTES) {
    return toolError(`${shown} is ${(st.size / 1e6).toFixed(1)} MB, too large to read. Use grep to find the part you need.`);
  }

  const text = await ws.readFile(abs);
  if (looksBinary(text)) {
    return { content: `${shown} is a binary file (${st.size} bytes); it can't be shown as text.`, summary: 'binary file' };
  }
  // A cookie jar holds a signed-in session: it never goes into the chat (run 9 sent one to the model).
  if (CURL_JAR_HEADER.test(text.slice(0, 64))) {
    return toolError(`${shown} is a cookie jar holding a signed-in session, so its contents never go into the chat. To check that sign-in worked, use what a request with it returns instead (for example /api/me with curl -b ${shown}).`);
  }
  ctx.files.markRead(abs, st.mtimeMs);
  if (!text) return { content: `${shown} is empty.`, summary: 'empty file' };
  // The kit, unchanged: its parts and props, not its 450 lines (kitCard.ts). A short range by line number is read as asked.
  if ((args.limit === undefined || args.limit > 80) && isKitFile(abs, text)) {
    return { content: kitCard(shown, text), summary: "the kit's parts and props" };
  }
  // A tested screen, unchanged: what is in it and where, not its code. Once: asked for whole again after its outline,
  // the code is what is needed (17 Dec: the outline twice more, then `cat`).
  if (args.offset === undefined && args.limit === undefined && ctx.files.isTested?.(abs, text) && (ctx.files.outlineOnce?.(abs) ?? true)) {
    return { content: testedCard(shown, text), summary: 'tested file: its outline' };
  }

  const notebook = /\.ipynb$/i.test(abs) ? renderNotebook(text) : null;
  const lines = (notebook ?? text).split(/\r?\n/);
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  const total = lines.length;
  if (!notebook) ctx.files.markLinesFresh(abs);
  const small = !notebook && total <= WHOLE_UNDER_LINES && text.length <= WHOLE_UNDER_CHARS;
  if (small && (args.offset !== undefined || args.limit !== undefined)) {
    const width = String(total).length;
    const body = lines.map((line, i) => `${String(i + 1).padStart(width)}\t${line.length > MAX_LINE_CHARS ? `${line.slice(0, MAX_LINE_CHARS)} … [line truncated]` : line}`).join('\n');
    return {
      content: `${WHOLE_READ}${total} lines: a file this short is read whole, and this read stays in view while you work on it)\n${body}`,
      summary: `${total} lines, whole`,
    };
  }
  // A long file read whole right after a build or type error that names its lines: those lines and some around them,
  // with the outline. Chat.tsx (463 lines) was read whole 28 times in one task, nearly always to see one error's line.
  const named = args.offset === undefined && args.limit === undefined && !notebook && total > FOCUS_OVER && !small ? errorLines(ctx.lastFailure, shown) : [];
  const focus = named.length ? { from: Math.max(1, Math.min(...named) - FOCUS_AROUND), to: Math.min(total, Math.max(...named) + FOCUS_AROUND) } : undefined;
  if (focus && focus.to - focus.from + 1 > FOCUS_MAX) focus.to = focus.from + FOCUS_MAX - 1;
  const start = focus?.from ?? Math.max(1, Math.floor(args.offset ?? 1));
  if (start > total) return toolError(`offset ${start} is past the end of ${shown} (${total} lines).`);
  const ranged = args.offset !== undefined || args.limit !== undefined || !!focus;
  const limit = focus ? focus.to - focus.from + 1 : Math.min(MAX_LINES, Math.max(1, Math.floor(args.limit ?? DEFAULT_LINES)));
  const maxChars = ranged ? MAX_CHARS : DEFAULT_CHARS;
  const last = Math.min(total, start + limit - 1);
  const width = String(last).length;

  let out = '';
  let end = start - 1;
  for (let i = start - 1; i < last; i++) {
    let line = lines[i]!;
    if (line.length > MAX_LINE_CHARS) line = `${line.slice(0, MAX_LINE_CHARS)} … [line truncated]`;
    const next = `${String(i + 1).padStart(width)}\t${line}\n`;
    if (out.length + next.length > maxChars && end >= start) break;
    out += next;
    end = i + 1;
  }
  const partial = end < total || start > 1;
  if (focus) {
    const outline = fileOutline(lines);
    out = `${outline ? `Outline of ${shown} (${total} lines):\n${outline}\n\n` : ''}${out}\n… showing lines ${start}-${end} of ${total}, around line${named.length === 1 ? '' : 's'} ${named.slice(0, 6).join(', ')} that the last error names. Read other parts with offset and limit.`;
    return { content: out.trimEnd(), summary: `lines ${start}-${end} of ${total}, at the error` };
  }
  // A long file read in pieces again and again: the upgrade release check (22 Nov) read a 30 KB stylesheet 15 times and
  // one page 11 times, hunting for a class. From the fourth piece of a file, and every fourth after, it is told to search.
  if (partial) {
    const pieces = (piecesRead.get(ctx.files) ?? new Map<string, number>()).set(abs, ((piecesRead.get(ctx.files)?.get(abs)) ?? 0) + 1);
    piecesRead.set(ctx.files, pieces);
    const n = pieces.get(abs)!;
    if (n >= 4 && n % 4 === 0) {
      out = `[${shown} read in pieces ${n} times now. To find a rule, a class or a function, search for it (grep with its name and path ${shown}) and read only the lines it names, or read the file once whole.]\n${out}`;
    }
  }
  if (end < total) {
    out += `\n… showing lines ${start}-${end} of ${total}. Continue with offset=${end + 1}.`;
    // An outline of the whole file, so the right part can be read next instead of paging through.
    const outline = start === 1 && !notebook ? fileOutline(lines) : '';
    if (outline) out = `Outline of ${shown} (${total} lines):\n${outline}\n\n${out}`;
  }
  return {
    content: out.trimEnd(),
    summary: `${notebook ? 'notebook, ' : ''}${partial || start > 1 ? `lines ${start}-${end} of ${total}` : `${total} lines`}`,
  };
}

interface NotebookJson {
  cells?: { cell_type?: string; source?: string | string[]; outputs?: unknown[] }[];
  metadata?: { language_info?: { name?: string }; kernelspec?: { language?: string } };
}

/**
 * Notebooks are JSON, and their outputs (often base64 images) dwarf the code.
 * Show only the cells, in order, so a model can read them within its budget.
 */
export function renderNotebook(json: string): string | null {
  let notebook: NotebookJson;
  try {
    notebook = JSON.parse(json) as NotebookJson;
  } catch {
    return null;
  }
  if (!Array.isArray(notebook.cells)) return null;
  const language = notebook.metadata?.language_info?.name ?? notebook.metadata?.kernelspec?.language ?? 'python';
  const parts = [
    `# Jupyter notebook (${language}), ${notebook.cells.length} cells; outputs hidden. This view is not the file's raw JSON: to change cells, run a short script (Python json or nbformat) rather than edit_file.`,
  ];
  notebook.cells.forEach((cell, index) => {
    const source = Array.isArray(cell.source) ? cell.source.join('') : (cell.source ?? '');
    const outputs = cell.outputs?.length ? ` (${cell.outputs.length} output${cell.outputs.length === 1 ? '' : 's'} hidden)` : '';
    parts.push(`# %% [${cell.cell_type ?? 'code'}] cell ${index + 1}${outputs}\n${source.trimEnd()}`);
  });
  return parts.join('\n\n');
}

/** Top-level definitions with their line numbers: functions, classes, types, exports, Python defs, CSS rules. */
export function fileOutline(lines: string[]): string {
  const defs: string[] = [];
  const pattern =
    /^(?:export\s+(?:default\s+)?)?(?:async\s+)?(?:function\*?|class|interface|type|enum|const|let|def|struct|impl|fn|func|pub\s+fn|module|namespace)\s+[\w$]+|^\s{0,4}(?:async\s+)?def\s+\w+|^\s{0,2}(?:public|private|protected|static|async)\s+[\w$<>[\], ]+\(|^[.#@a-zA-Z][^{};]*\{\s*$/;
  for (let i = 0; i < lines.length && defs.length < MAX_OUTLINE; i++) {
    const line = lines[i]!;
    if (line.length < 200 && pattern.test(line)) defs.push(`${i + 1}: ${line.trim().replace(/\s*\{\s*$/, '').slice(0, 100)}`);
  }
  return defs.join('\n');
}
