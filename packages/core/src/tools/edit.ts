import { leftOutProblem } from '../util/text';
import { displayPath } from '../workspace/types';
import { checkFreshness, markWritten, numberedLines, suggestSimilar } from './common';
import { bracketsBroken } from '../util/brackets';
import { passOnDropped } from './kit-misuse';
import { syntaxBroken } from '../util/syntax';
import { addEsmExtensions, esmNote } from '../util/esmImports';
import { newlyMissing, packageNote } from '../util/packageCheck';
import { fixIconImports, iconNote } from '../util/iconCheck';
import { routerNote, withRouterImports } from '../util/routerImports';
import { wiringNote } from '../util/wiring';
import { kitIconNote } from '../util/kitIcons';
import { hidesErrors } from '../util/loosen';
import { emojiProblem } from '../util/emoji';
import { handWrittenMotion, styleProblem } from '../util/styleKeep';
import { toolError, type PreparedCall, type Tool, type ToolContext, type ToolResult } from './types';

interface Block {
  old_string?: string;
  new_string?: string;
  start_line?: number;
}

interface Args {
  path: string;
  old_string?: string;
  new_string?: string;
  replace_all?: boolean;
  start_line?: number;
  end_line?: number;
  /** Several changes in one call, each found on its own (Cline's out-of-order blocks, Roo's per-block result). */
  edits?: Block[];
  /** Internal: a line the old_string is near (a start_line that no longer fits). */
  near?: number;
}

export const editFileTool: Tool<Args> = {
  name: 'edit_file',
  description:
    'Change a file you have read: replace exact text (old_string, matching once unless replace_all), or replace lines start_line to end_line as read_file numbers them (often easier). Several changes to one file go in one call as edits. No line-number prefixes in new_string.',
  parameters: {
    type: 'object',
    properties: {
      path: { type: 'string', description: 'File path, relative to the project root or absolute' },
      old_string: { type: 'string', description: 'Exact existing text to replace. Not needed with start_line' },
      new_string: { type: 'string', description: 'Replacement text (the new lines, with start_line). Empty deletes them' },
      replace_all: { type: 'boolean', description: 'Replace every occurrence instead of exactly one. Default false' },
      start_line: { type: 'integer', description: 'First line to replace, 1-based, as read_file numbers it' },
      end_line: { type: 'integer', description: 'Last line to replace, inclusive. Defaults to start_line' },
      edits: {
        type: 'array',
        description: 'Several changes to this file in one call, instead of old_string/new_string: each is found on its own in the file as it is now, in any order',
        items: {
          type: 'object',
          properties: {
            old_string: { type: 'string', description: 'Exact existing text to replace' },
            new_string: { type: 'string', description: 'Its replacement' },
            start_line: { type: 'integer', description: 'About where it is (a hint)' },
          },
          required: ['old_string', 'new_string'],
        },
      },
    },
    required: ['path'],
  },
  kind: 'write',
  label: (a, ws) => `Edit ${displayPath(ws, ws.resolve(a.path))}`,
  paths: (a, ws) => [ws.resolve(a.path)],
  prepare: prepareEdit,
};

async function prepareEdit(args: Args, ctx: ToolContext): Promise<PreparedCall | ToolResult> {
  const ws = ctx.workspace;
  const abs = ws.resolve(args.path);
  const shown = displayPath(ws, abs);
  const st = await ws.stat(abs);
  // A note that stands in the history for text left out is never the text (see omittedNote).
  const leftOut =
    leftOutProblem(args.new_string, 'new_string') ??
    leftOutProblem(args.old_string, 'old_string') ??
    (args.edits ?? []).map((b) => leftOutProblem(b.new_string, 'new_string') ?? leftOutProblem(b.old_string, 'old_string')).find(Boolean);
  if (leftOut) return toolError(leftOut);

  if (!st) {
    if (!args.old_string && args.start_line === undefined && !args.edits?.length && args.new_string !== undefined) return createFile(ctx, abs, shown, args.new_string);
    return toolError(`File not found: ${shown}.${await suggestSimilar(ws, abs)} Use write_file to create a new file.`);
  }
  if (st.type === 'dir') return toolError(`${shown} is a directory, not a file.`);
  const stale = await checkFreshness(ctx, abs, st, shown);
  if (stale) return stale;
  if (args.edits?.length) return prepareMultiEdit(args.edits, ctx, abs, shown);
  if (args.new_string === undefined) {
    return toolError(
      'Give new_string (the replacement), or edits for several changes at once. The earlier edit_file and write_file calls above show without their text only because the history leaves it out to save space; that is not how to call it.',
    );
  }
  if (args.start_line !== undefined) return prepareLineEdit(args, ctx, abs, shown);
  if (args.old_string === undefined) return toolError('Give old_string (the exact text to replace) or start_line and end_line (the lines to replace).');
  if (args.old_string === '') {
    return toolError('old_string is empty. Copy the exact text you want to replace, or use write_file to replace the whole file.');
  }
  // Said so a model moves on: one that was only told "nothing would change" sent the same edit until the task was stopped.
  if (args.old_string === args.new_string) {
    return toolError(
      'old_string and new_string are the same, so this edit changes nothing: the file already reads that way. If that is the change you wanted, it is done; go on to the next step. Otherwise read the file and edit the part that is actually different.',
    );
  }

  const raw = await ws.readFile(abs);
  const crlf = raw.includes('\r\n');
  const text = crlf ? raw.replace(/\r\n/g, '\n') : raw;
  const found = locate(text, lf(args.old_string), lf(args.new_string), { replaceAll: args.replace_all, near: args.near });
  if ('error' in found) {
    return toolError(
      found.error === 'missing'
        ? notFound(text, found.oldS, shown)
        : `old_string appears ${found.count} times in ${shown} (lines ${found.lines!.join(', ')}). Include more surrounding lines so it matches exactly once, give start_line near the one you mean, or set replace_all to true.`,
    );
  }
  const { oldS, newS, count } = found;
  const normalized = found.how;

  const first = found.index;
  const updated = args.replace_all
    ? text.split(oldS).join(newS)
    : text.slice(0, first) + newS + text.slice(first + oldS.length);
  const esm = await addEsmExtensions(ws, abs, crlf ? updated.replace(/\n/g, '\r\n') : updated);
  const icons = await withRouterImports(ws, abs, await fixIconImports(ws, abs, esm.content));
  const after = icons.content;
  const broken =
    passOnDropped(shown, raw, after) ?? bracketsBroken(abs, raw, after, shown) ?? syntaxBroken(abs, raw, after, shown) ?? emojiProblem(abs, raw, after, ctx.request, shown)?.replace(/^Not written/, 'Not changed') ?? (await hidesErrors(ws, abs, shown, raw, after)) ?? (await styleProblem(ws, abs, shown, raw, after)) ?? handWrittenMotion(ws, abs, raw, after, ctx.offered)?.replace(/^Not written/, 'Not changed') ?? ctx.guardWrite?.(abs, after);
  if (broken) return toolError(broken);
  const display = { type: 'diff' as const, path: shown, before: raw, after, created: false };
  const replaced = args.replace_all ? count : 1;
  const packages = packageNote(await newlyMissing(ws, abs, raw, after));
  const wiring = `${await wiringNote(ws, abs, after)}${await kitIconNote(ws, abs, after)}`;

  return {
    preview: display,
    run: async () => {
      ctx.checkpoints.record(abs, raw);
      await ws.writeFile(abs, after);
      await markWritten(ctx, abs);
      if (lineCount(oldS) !== lineCount(newS)) {
        const at = lineAt(text, first);
        if (ctx.files.markLinesShifted && !args.replace_all) ctx.files.markLinesShifted(abs, at, at + lineCount(oldS) - 1, lineCount(newS) - lineCount(oldS));
        else ctx.files.markLinesMoved(abs, at);
      }
      return {
        content: `Edited ${shown}${replaced > 1 ? ` (${replaced} replacements)` : ''}${normalized}.${esmNote(esm.fixed)}${iconNote(icons)}${routerNote(icons)}${packages} The changed region now reads:\n${regionAround(updated, first, newS.length)}${wiring}`,
        summary: replaced > 1 ? `${replaced} replacements` : 'edited',
        display,
      };
    },
  };
}

/**
 * Several blocks in one call. Each is found on its own in the file as it is now, so their order does not matter;
 * blocks that overlap are refused; the ones that fit are applied and the result names any that did not (Roo).
 */
async function prepareMultiEdit(blocks: Block[], ctx: ToolContext, abs: string, shown: string): Promise<PreparedCall | ToolResult> {
  const ws = ctx.workspace;
  const raw = await ws.readFile(abs);
  const crlf = raw.includes('\r\n');
  const text = crlf ? raw.replace(/\r\n/g, '\n') : raw;
  const spans: { start: number; end: number; newS: string; how: string; n: number }[] = [];
  const failed: string[] = [];
  blocks.forEach((block, i) => {
    const oldS = lf(block.old_string ?? '');
    const newS = lf(block.new_string ?? '');
    if (!oldS) return void failed.push(`Block ${i + 1}: old_string is empty.`);
    if (oldS === newS) return void failed.push(`Block ${i + 1}: old_string and new_string are the same, so it changes nothing.`);
    const found = locate(text, oldS, newS, { near: block.start_line });
    if ('error' in found) {
      failed.push(
        `Block ${i + 1}: ${found.error === 'missing' ? notFound(text, found.oldS, shown) : `it appears ${found.count} times (lines ${found.lines!.join(', ')}); include more surrounding lines, or give start_line.`}`,
      );
      return;
    }
    spans.push({ start: found.index, end: found.index + found.oldS.length, newS: found.newS, how: found.how, n: i + 1 });
  });
  spans.sort((a, b) => a.start - b.start);
  for (let i = 1; i < spans.length; i++) {
    if (spans[i]!.start < spans[i - 1]!.end) {
      failed.push(`Block ${spans[i]!.n}: it overlaps block ${spans[i - 1]!.n}; give the two as one block.`);
      spans.splice(i--, 1);
    }
  }
  if (!spans.length) return toolError([`No change was made to ${shown}.`, ...failed].join('\n'));
  let updated = text;
  for (const span of [...spans].reverse()) updated = updated.slice(0, span.start) + span.newS + updated.slice(span.end);
  const esm = await addEsmExtensions(ws, abs, crlf ? updated.replace(/\n/g, '\r\n') : updated);
  const icons = await withRouterImports(ws, abs, await fixIconImports(ws, abs, esm.content));
  const after = icons.content;
  const broken =
    passOnDropped(shown, raw, after) ?? bracketsBroken(abs, raw, after, shown) ?? syntaxBroken(abs, raw, after, shown) ?? emojiProblem(abs, raw, after, ctx.request, shown)?.replace(/^Not written/, 'Not changed') ?? (await hidesErrors(ws, abs, shown, raw, after)) ?? (await styleProblem(ws, abs, shown, raw, after)) ?? handWrittenMotion(ws, abs, raw, after, ctx.offered)?.replace(/^Not written/, 'Not changed') ?? ctx.guardWrite?.(abs, after);
  if (broken) return toolError(broken);
  const display = { type: 'diff' as const, path: shown, before: raw, after, created: false };
  const packages = packageNote(await newlyMissing(ws, abs, raw, after));
  const wiring = `${await wiringNote(ws, abs, after)}${await kitIconNote(ws, abs, after)}`;
  // Where each change now is, for the lines shown back.
  let shift = 0;
  const regions = spans.map((span) => {
    const at = span.start + shift;
    shift += span.newS.length - (span.end - span.start);
    return { at, length: span.newS.length, moved: lineCount(text.slice(span.start, span.end)) !== lineCount(span.newS), line: lineAt(text, span.start) };
  });
  const hows = spans.filter((span) => span.how).map((span) => `block ${span.n}${span.how}`);
  return {
    preview: display,
    run: async () => {
      ctx.checkpoints.record(abs, raw);
      await ws.writeFile(abs, after);
      await markWritten(ctx, abs);
      const firstMoved = regions.find((r) => r.moved);
      if (firstMoved) ctx.files.markLinesMoved(abs, firstMoved.line);
      const shownRegions = regions.slice(0, 3).map((r) => regionAround(updated, r.at, r.length));
      return {
        content: [
          `Edited ${shown}: ${spans.length} of ${blocks.length} block${blocks.length === 1 ? '' : 's'} applied${hows.length ? ` (${hows.join('; ')})` : ''}.${esmNote(esm.fixed)}${iconNote(icons)}${routerNote(icons)}${packages}`,
          ...(failed.length ? ['Not applied:', ...failed] : []),
          'The changed regions now read:',
          shownRegions.join('\n…\n') + wiring,
        ].join('\n'),
        summary: failed.length ? `${spans.length} of ${blocks.length} blocks` : `${spans.length} block${spans.length === 1 ? '' : 's'}`,
        display,
      };
    },
  };
}

async function createFile(ctx: ToolContext, abs: string, shown: string, content: string): Promise<PreparedCall> {
  const display = { type: 'diff' as const, path: shown, before: '', after: content, created: true };
  return {
    preview: display,
    run: async () => {
      ctx.checkpoints.record(abs, null);
      await ctx.workspace.writeFile(abs, content);
      await markWritten(ctx, abs);
      return { content: `Created ${shown}.`, summary: 'created', display };
    },
  };
}

function lineCount(s: string): number {
  return s.split('\n').length;
}

/**
 * Replaces whole lines by number, the way read_file shows them. Exact text is
 * hard for small models to reproduce; numbers are not. Numbers are trusted
 * only while they still point where they did: an edit that adds or removes
 * lines moves every number from there down, so those need a fresh read.
 */
async function prepareLineEdit(args: Args, ctx: ToolContext, abs: string, shown: string): Promise<PreparedCall | ToolResult> {
  const ws = ctx.workspace;
  const raw = await ws.readFile(abs);
  const crlf = raw.includes('\r\n');
  const text = crlf ? raw.replace(/\r\n/g, '\n') : raw;
  const lines = text.split('\n');
  const trailingNewline = lines.length > 1 && lines[lines.length - 1] === '';
  if (trailingNewline) lines.pop();

  let start = Math.floor(Number(args.start_line));
  let end = Math.floor(Number(args.end_line ?? args.start_line));
  if (!Number.isFinite(start) || start < 1 || !Number.isFinite(end) || end < start) {
    return toolError('start_line must be 1 or more, and end_line at least start_line.');
  }
  // With old_string, the lines are only a hint: when they no longer hold it (an earlier edit moved them, or the
  // numbers were off), the old_string is looked for within 40 lines of start_line instead of the edit being refused.
  if (args.old_string) {
    const moved = ctx.files.linesMovedFrom(abs);
    const norm = (t: string) => t.split('\n').map((l) => l.trim()).join('\n').trim();
    const fits = end <= lines.length && moved !== undefined && end < moved && norm(lf(args.old_string)) === norm(lines.slice(start - 1, end).join('\n'));
    if (!fits) return prepareEdit({ ...args, start_line: undefined, end_line: undefined, near: start }, ctx);
  }
  if (end > lines.length) return toolError(`${shown} has ${lines.length} lines; end_line ${end} is past the end.`);
  const movedFrom = ctx.files.linesMovedFrom(abs);
  // Numbers from the last read, moved by edits since whose shift is known exactly: taken where they are now.
  let shifted = '';
  if (movedFrom !== undefined && end >= movedFrom) {
    const a = ctx.files.mapLine?.(abs, start);
    const b = ctx.files.mapLine?.(abs, end);
    if (a !== undefined && b !== undefined && b <= lines.length && (a !== start || b !== end)) {
      shifted = ` (lines ${start}-${end} as you read them: earlier edits in this file moved them to ${a}-${b})`;
      start = a;
      end = b;
    } else if (a === start && b === end) {
      shifted = ' ';
    }
  }
  if (!shifted && (movedFrom === undefined || end >= movedFrom)) {
    const from = Math.max(1, Math.min(start, movedFrom ?? start) - 2);
    return toolError(
      `Line numbers in ${shown} from line ${movedFrom ?? 1} on may have moved since you read it (an earlier edit added or removed lines). Its current lines ${from}-${Math.min(lines.length, end + 3)} are:\n${numberedLines(lines, from - 1, end + 3)}\nRetry with these numbers.`,
    );
  }
  const newS = lf(args.new_string ?? '');
  const replacement = stripLineNumbers(newS) ?? newS;
  if (args.old_string) {
    const norm = (s: string) => s.split('\n').map((l) => l.trim()).join('\n').trim();
    if (norm(lf(args.old_string)) !== norm(lines.slice(start - 1, end).join('\n'))) {
      return toolError(
        `Lines ${start}-${end} of ${shown} are not the old_string you gave. They are:\n${numberedLines(lines, start - 1, end)}\nRetry with the right numbers, or leave out old_string.`,
      );
    }
  }
  const inserted = replacement === '' ? [] : replacement.split('\n');
  const updatedLines = [...lines.slice(0, start - 1), ...inserted, ...lines.slice(end)];
  const updated = updatedLines.join('\n') + (trailingNewline ? '\n' : '');
  const esm = await addEsmExtensions(ws, abs, crlf ? updated.replace(/\n/g, '\r\n') : updated);
  const icons = await withRouterImports(ws, abs, await fixIconImports(ws, abs, esm.content));
  const after = icons.content;
  if (after === raw) return toolError('That would not change anything.');
  const broken =
    passOnDropped(shown, raw, after) ?? bracketsBroken(abs, raw, after, shown) ?? syntaxBroken(abs, raw, after, shown) ?? emojiProblem(abs, raw, after, ctx.request, shown)?.replace(/^Not written/, 'Not changed') ?? (await hidesErrors(ws, abs, shown, raw, after)) ?? (await styleProblem(ws, abs, shown, raw, after)) ?? handWrittenMotion(ws, abs, raw, after, ctx.offered)?.replace(/^Not written/, 'Not changed') ?? ctx.guardWrite?.(abs, after);
  if (broken) return toolError(broken);
  const display = { type: 'diff' as const, path: shown, before: raw, after, created: false };
  const replacedCount = end - start + 1;
  const packages = packageNote(await newlyMissing(ws, abs, raw, after));
  const wiring = `${await wiringNote(ws, abs, after)}${await kitIconNote(ws, abs, after)}`;
  return {
    preview: display,
    run: async () => {
      ctx.checkpoints.record(abs, raw);
      await ws.writeFile(abs, after);
      await markWritten(ctx, abs);
      if (inserted.length !== replacedCount) {
        if (ctx.files.markLinesShifted) ctx.files.markLinesShifted(abs, start, end, inserted.length - replacedCount);
        else ctx.files.markLinesMoved(abs, start);
      }
      const shownEnd = start + Math.max(inserted.length, 1) - 1;
      return {
        content: `Edited ${shown}: lines ${start}-${end} replaced with ${inserted.length} line${inserted.length === 1 ? '' : 's'}${shifted.trim() ? shifted : ''}.${esmNote(esm.fixed)}${iconNote(icons)}${routerNote(icons)}${packages} They now read:\n${numberedLines(updatedLines, Math.max(0, start - 3), shownEnd + 2)}${wiring}`,
        summary: `lines ${start}-${end}`,
        display,
      };
    },
  };
}

function lf(s: string): string {
  return s.replace(/\r\n/g, '\n');
}

export function occurrences(haystack: string, needle: string): number {
  if (!needle) return 0;
  let count = 0;
  let idx = haystack.indexOf(needle);
  while (idx !== -1) {
    count++;
    idx = haystack.indexOf(needle, idx + needle.length);
  }
  return count;
}

function lineAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

function occurrenceLines(text: string, needle: string): number[] {
  const lines: number[] = [];
  let idx = text.indexOf(needle);
  while (idx !== -1) {
    lines.push(lineAt(text, idx));
    idx = text.indexOf(needle, idx + needle.length);
  }
  return lines;
}

/** Strip "12\t" / "12→" prefixes if (and only if) every non-empty line has one. */
export function stripLineNumbers(s: string): string | null {
  const lines = s.split('\n');
  const prefix = /^\s*\d+(?:\t|→)/;
  const nonEmpty = lines.filter((l) => l.trim() !== '');
  if (!nonEmpty.length || !nonEmpty.every((l) => prefix.test(l))) return null;
  return lines.map((l) => l.replace(prefix, '')).join('\n');
}

/** Curly quotes, long dashes and non-breaking spaces, as their plain forms. */
function plainPunctuation(s: string): string {
  return s
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[“”„‟]/g, '"')
    .replace(/[–—−]/g, '-')
    .replace(/[   ]/g, ' ');
}

/**
 * The one place in `text` that `oldS` means, when it differs only by trailing
 * spaces, punctuation style, or the same indentation shift on every line.
 * Returns the file's exact text to replace and the replacement adjusted to
 * match, or nothing when no single place fits. Never a fuzzy match: a wrong
 * place is worse than a retry.
 */
export function looseMatch(text: string, oldS: string, newS: string): { oldS: string; newS: string; how: string } | undefined {
  const fileLines = text.split('\n');
  const want = oldS.split('\n');
  while (want.length > 1 && !want[want.length - 1]!.trim()) want.pop();
  if (!want.some((l) => l.trim())) return undefined;
  const indentOf = (l: string) => /^[ \t]*/.exec(l)![0];

  const tryRule = (how: string, same: (fileLine: string, wanted: string) => boolean, shift: boolean) => {
    const hits: { at: number; delta?: { from: string; to: string } }[] = [];
    for (let i = 0; i + want.length <= fileLines.length && hits.length < 2; i++) {
      let delta: { from: string; to: string } | undefined;
      let ok = true;
      for (let j = 0; j < want.length && ok; j++) {
        const f = fileLines[i + j]!;
        const w = want[j]!;
        if (!f.trim() && !w.trim()) continue;
        if (shift) {
          // Every non-blank line must be off by the same indentation.
          const fi = indentOf(f);
          const wi = indentOf(w);
          const d = fi.endsWith(wi) ? { from: '', to: fi.slice(0, fi.length - wi.length) } : wi.endsWith(fi) ? { from: wi.slice(0, wi.length - fi.length), to: '' } : undefined;
          if (!d || (delta && (delta.from !== d.from || delta.to !== d.to))) ok = false;
          else delta = d;
          if (ok && !same(f.slice(fi.length), w.slice(wi.length))) ok = false;
        } else if (!same(f, w)) ok = false;
      }
      if (ok && (!shift || (delta && (delta.from || delta.to)))) hits.push({ at: i, delta });
    }
    if (hits.length !== 1) return undefined;
    const { at, delta } = hits[0]!;
    const exact = fileLines.slice(at, at + want.length).join('\n');
    let replacement = newS;
    if (delta) {
      replacement = newS
        .split('\n')
        .map((l) => (!l.trim() ? l : delta.from && l.startsWith(delta.from) ? l.slice(delta.from.length) : delta.to + l))
        .join('\n');
    }
    return { oldS: exact, newS: replacement, how };
  };

  const trimEnd = (a: string, b: string) => a.trimEnd() === b.trimEnd();
  const plain = (a: string, b: string) => plainPunctuation(a).trimEnd() === plainPunctuation(b).trimEnd();
  return (
    tryRule('trailing spaces', trimEnd, false) ??
    tryRule('quote and dash style', plain, false) ??
    tryRule('indentation', plain, true) ??
    reindented(fileLines, want, newS, 'spacing', (lines) => evenSpacing(lines, want)) ??
    reindented(fileLines, want, newS, 'the middle lines', (lines) => anchored(lines, want))
  );
}

/**
 * Lines the same apart from spacing inside them, all shifted by the same indentation: a double space or a tab where
 * the file has one space. Uneven indentation is never matched: in Python it is the structure.
 */
function evenSpacing(lines: string[], want: string[]): boolean {
  let shift: string | undefined;
  for (let j = 0; j < want.length; j++) {
    const f = lines[j]!;
    const w = want[j]!;
    if (!f.trim() && !w.trim()) continue;
    if (collapsed(f) !== collapsed(w)) return false;
    const fi = /^[ 	]*/.exec(f)![0];
    const wi = /^[ 	]*/.exec(w)![0];
    const d = fi.endsWith(wi) ? `+${fi.slice(0, fi.length - wi.length)}` : wi.endsWith(fi) ? `-${wi.slice(0, wi.length - fi.length)}` : undefined;
    if (d === undefined || (shift !== undefined && shift !== d)) return false;
    shift = d;
  }
  return shift !== undefined;
}

/** A line with every run of whitespace as one space, and plain punctuation (Roo's normalising, an idea only). */
const collapsed = (l: string) => plainPunctuation(l).replace(/\s+/g, ' ').trim();

/**
 * Matching ideas adapted from cline/cline v3.89.2 `diff.ts` (block anchor) and RooCodeInc/Roo-Code
 * `multi-search-replace.ts` (whitespace normalising, re-indenting), both Apache-2.0; changed: our own implementation,
 * and still "exactly one place or nothing". See THIRD_PARTY_NOTICES.md.
 *
 * Three or more lines whose first and last lines match once trimmed, and whose middle lines are nearly the same
 * (similarity 0.65 or more after collapsing whitespace): a model that got one word of the middle wrong.
 */
function anchored(lines: string[], want: string[]): boolean {
  const body = want.filter((l) => l.trim());
  if (body.length < 3) return false;
  if (lines[0]!.trim() !== want[0]!.trim() || lines[lines.length - 1]!.trim() !== want[want.length - 1]!.trim()) return false;
  const a = lines.slice(1, -1).map(collapsed).join('\n');
  const b = want.slice(1, -1).map(collapsed).join('\n');
  return similarity(a, b) >= 0.65;
}

/** 1 − edit distance ÷ the longer length. Long texts are compared as equal-or-not, to keep it quick. */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  const longest = Math.max(a.length, b.length);
  if (!longest) return 1;
  if (longest > 2_000) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return 1 - prev[b.length]! / longest;
}

/**
 * The one place whose lines pass `same` (the old text's line count), with the replacement indented as the file is
 * there: the first non-blank line's indentation in the file, against the one the model wrote.
 */
function reindented(fileLines: string[], want: string[], newS: string, how: string, same: (lines: string[]) => boolean): { oldS: string; newS: string; how: string } | undefined {
  if (want.length < 1) return undefined;
  let hit = -1;
  for (let i = 0; i + want.length <= fileLines.length; i++) {
    if (!same(fileLines.slice(i, i + want.length))) continue;
    if (hit !== -1) return undefined;
    hit = i;
  }
  if (hit === -1) return undefined;
  const lines = fileLines.slice(hit, hit + want.length);
  const first = want.findIndex((l) => l.trim());
  const fileIndent = /^[ \t]*/.exec(lines[first]!)![0];
  const wantIndent = /^[ \t]*/.exec(want[first]!)![0];
  const replacement =
    fileIndent === wantIndent
      ? newS
      : newS
          .split('\n')
          .map((l) => (!l.trim() ? l : l.startsWith(wantIndent) ? fileIndent + l.slice(wantIndent.length) : l))
          .join('\n');
  return { oldS: lines.join('\n'), newS: replacement, how };
}

/** How far around a start_line hint an old_string is looked for (Roo's ±40 lines). */
const NEAR_LINES = 40;

/**
 * Where `oldS` is in `text`, exactly once: exact, then with read_file's line numbers taken off, then the loose rules
 * above, and with a line hint, the one occurrence within 40 lines of it. A wrong place is worse than a retry, so it is
 * one place or an error that says why.
 */
export function locate(
  text: string,
  oldS: string,
  newS: string,
  options: { replaceAll?: boolean; near?: number } = {},
): { index: number; oldS: string; newS: string; count: number; how: string } | { error: 'missing' | 'many'; oldS: string; lines?: number[]; count?: number } {
  let count = occurrences(text, oldS);
  // A frequent slip: pasting read_file output, line numbers and all.
  if (count === 0) {
    const stripped = stripLineNumbers(oldS);
    if (stripped !== null && occurrences(text, stripped) > 0) {
      oldS = stripped;
      newS = stripLineNumbers(newS) ?? newS;
      count = occurrences(text, oldS);
    }
  }
  if (count > 1 && options.near !== undefined && !options.replaceAll) {
    const near = occurrencePositions(text, oldS).filter((at) => Math.abs(lineAt(text, at) - options.near!) <= NEAR_LINES);
    if (near.length === 1) return { index: near[0]!, oldS, newS, count: 1, how: ` (the one near line ${options.near})` };
  }
  if (count === 0 && !options.replaceAll) {
    // Weak models get trailing spaces, curly quotes, spacing and indentation slightly wrong: one place that fits once
    // those are evened out is used, rather than costing a round trip.
    const found = looseMatch(text, oldS, newS) ?? (options.near !== undefined ? nearLoose(text, oldS, newS, options.near) : undefined);
    if (found) {
      const index = text.indexOf(found.oldS);
      return { index, oldS: found.oldS, newS: found.newS, count: 1, how: ` (matched after evening out ${found.how} at line ${lineAt(text, index)})` };
    }
  }
  if (count === 0) return { error: 'missing', oldS };
  if (count > 1 && !options.replaceAll) return { error: 'many', oldS, count, lines: occurrenceLines(text, oldS).slice(0, 12) };
  return { index: text.indexOf(oldS), oldS, newS, count, how: '' };
}

/** The loose rules within 40 lines of a hint, when the whole file has more than one place that fits. */
function nearLoose(text: string, oldS: string, newS: string, near: number): { oldS: string; newS: string; how: string } | undefined {
  const lines = text.split('\n');
  const from = Math.max(0, near - 1 - NEAR_LINES);
  const window = lines.slice(from, near + NEAR_LINES).join('\n');
  const found = looseMatch(window, oldS, newS);
  // Exactly one place in the whole file must be that text, or the index found later would be the wrong one.
  return found && occurrences(text, found.oldS) === 1 ? { ...found, how: `${found.how} near line ${near}` } : undefined;
}

function occurrencePositions(text: string, needle: string): number[] {
  const at: number[] = [];
  for (let idx = text.indexOf(needle); idx !== -1; idx = text.indexOf(needle, idx + needle.length)) at.push(idx);
  return at;
}

function notFound(text: string, oldS: string, shown: string): string {
  const fileLines = text.split('\n');
  const want = oldS.split('\n');
  while (want.length && !want[0]!.trim()) want.shift();
  while (want.length && !want[want.length - 1]!.trim()) want.pop();
  const norm = (l: string) => l.trim().replace(/\s+/g, ' ');
  const target = want.map(norm);

  if (target.length) {
    for (let i = 0; i + target.length <= fileLines.length; i++) {
      let same = true;
      for (let j = 0; j < target.length; j++) {
        if (norm(fileLines[i + j]!) !== target[j]) {
          same = false;
          break;
        }
      }
      if (same) {
        return `old_string was not found in ${shown} exactly, but lines ${i + 1}-${i + target.length} match apart from whitespace/indentation. The file has:\n${numberedLines(fileLines, i, i + target.length)}\nCopy that text exactly (without the line-number prefixes), or replace lines ${i + 1}-${i + target.length} by number with start_line and end_line.`;
      }
    }
    const firstWanted = target.find((t) => t.length > 0);
    if (firstWanted) {
      const at = fileLines.findIndex((l) => norm(l) === firstWanted);
      if (at !== -1) {
        return `old_string was not found in ${shown}. Its first line matches line ${at + 1}, but the lines after it differ. The file has:\n${numberedLines(fileLines, at, at + target.length + 2)}\nCopy the exact current text, or replace the lines by number with start_line and end_line.`;
      }
    }
  }
  return `old_string was not found in ${shown}. Read the file again and copy the exact text to replace (without the line-number prefixes).`;
}

/** A few numbered lines around the replacement so the model can check its work. */
function regionAround(text: string, index: number, length: number): string {
  const lines = text.split('\n');
  const startLine = lineAt(text, index) - 1;
  const endLine = lineAt(text, index + Math.max(0, length - 1)) - 1;
  return numberedLines(lines, Math.max(0, startLine - 3), endLine + 4, 30);
}
