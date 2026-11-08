import { kitRewrite, passOnDropped } from './kit-misuse';
import { displayPath } from '../workspace/types';
import { countLines, plural } from '../util/text';
import { checkFreshness, markWritten } from './common';
import { bracketsBroken } from '../util/brackets';
import { syntaxBroken } from '../util/syntax';
import { addEsmExtensions, esmNote } from '../util/esmImports';
import { newlyMissing, packageNote } from '../util/packageCheck';
import { fixIconImports, iconNote } from '../util/iconCheck';
import { toolError, type Tool } from './types';

interface Args {
  path: string;
  content: string;
}

/** Files that are never one long line when written by hand. */
const MULTI_LINE = /\.(?:[cm]?[jt]sx?|css|scss|less|html?|vue|svelte|astro|py|go|rs|java|kt|rb|php|cs|md|ya?ml|sh)$/i;

/**
 * How many line breaks came as the two characters "\n" in a file with no real line break: escaped twice, the whole
 * file would be one line. A real task wrote its API client this way three times (about 3,000 characters each) before
 * the fourth try came out in 135 lines.
 */
export function escapedLineBreaks(path: string, content: string): number {
  if (content.includes('\n') || content.length < 200 || !MULTI_LINE.test(path)) return 0;
  return content.split('\\n').length - 1;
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
    let content = args.content;
    // Keep the file's existing line-ending style.
    if (before.includes('\r\n') && !content.includes('\r\n')) content = content.replace(/\n/g, '\r\n');
    const esm = await addEsmExtensions(ws, abs, content);
    const icons = await fixIconImports(ws, abs, esm.content);
    content = icons.content;
    if (st && before === content) {
      return { content: `${shown} already has exactly this content; nothing changed.`, summary: 'unchanged' };
    }

    const escaped = escapedLineBreaks(abs, content);
    if (escaped >= 3) {
      return toolError(`Not written: ${shown} came as one line of ${content.length} characters with ${escaped} "\\n" in it, so its line breaks were escaped twice and the file would be a single line. Send the content again with real line breaks.`);
    }
    const broken =
      (st ? (kitRewrite(shown, before) ?? passOnDropped(shown, before, content) ?? bracketsBroken(abs, before, content, shown)) : undefined) ??
      syntaxBroken(abs, st ? before : undefined, content, shown) ??
      ctx.guardWrite?.(abs, content);
    if (broken) return toolError(broken);
    const display = { type: 'diff' as const, path: shown, before, after: content, created: !st };
    const packages = packageNote(await newlyMissing(ws, abs, st ? before : undefined, content));
    return {
      preview: display,
      run: async () => {
        ctx.checkpoints.record(abs, st ? before : null);
        await ws.writeFile(abs, content);
        await markWritten(ctx, abs);
        ctx.files.markLinesFresh(abs);
        const lines = plural(countLines(content), 'line');
        return {
          content: `${st ? 'Rewrote' : 'Created'} ${shown} (${lines}).${esmNote(esm.fixed)}${iconNote(icons)}${packages}`,
          summary: `${st ? 'rewrote' : 'created'}, ${lines}`,
          display,
        };
      },
    };
  },
};
