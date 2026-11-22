/**
 * Whether an edit breaks a file's brackets. In a real chat a model "fixed" a
 * Dart compile error by adding and removing closing braces one edit at a time,
 * each edit leaving the file worse; a file whose (), [] and {} all match before
 * an edit should still match after it. Strings, comments and ${} interpolation
 * are skipped. The scan is not a parser: it is only trusted when the file was
 * balanced before the edit, so a construct it misreads never blocks anything.
 */

const CODE_FILE = /\.(?:dart|ts|tsx|mts|cts|js|jsx|mjs|cjs|java|kt|kts|cs|c|h|cc|cpp|hpp|swift|go|rs|php|scala|css|scss|less|json|jsonc|vue|svelte)$/i;

const OPEN: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
const CLOSE: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

type Frame = { kind: 'bracket'; ch: string; line: number } | { kind: 'interp'; quote: string; triple: boolean };

/** undefined when every bracket matches, else what is wrong and where. */
export function bracketProblem(text: string): string | undefined {
  return scan(text);
}

/** A matched pair of brackets: where it opens and closes (index and line). */
interface Pair {
  ch: string;
  open: number;
  openLine: number;
  close: number;
  closeLine: number;
}

/**
 * The innermost complete {…} block around a stretch of a balanced file (from index `start` to `end`), as lines: the block
 * an edit that broke the brackets should replace whole. A model that replaced half a function was refused 13 times in one
 * task (21 Nov) with only "the '{' opened on line 484 is never closed"; told the block, it can replace it in one edit.
 */
export function blockAround(text: string, start: number, end = start): { first: number; last: number } | undefined {
  const pairs: Pair[] = [];
  if (scan(text, (pair) => pairs.push(pair))) return undefined;
  const around = pairs.filter((p) => p.ch === '{' && p.open <= start && p.close >= Math.max(start, end - 1) && p.closeLine - p.openLine >= 2);
  if (!around.length) return undefined;
  const inner = around.reduce((a, b) => (b.close - b.open < a.close - a.open ? b : a));
  return { first: inner.openLine, last: inner.closeLine };
}

function scan(text: string, onPair?: (pair: Pair) => void): string | undefined {
  const stack: (Frame & { at?: number })[] = [];
  let line = 1;
  let i = 0;
  const n = text.length;
  // In a string: its quote, whether it is triple-quoted, raw (no escapes), and where it started.
  let str: { quote: string; triple: boolean; raw: boolean; line: number } | undefined;

  while (i < n) {
    const c = text[i]!;
    if (c === '\n') line++;
    if (str) {
      if (c === '\\' && !str.raw) {
        if (text[i + 1] === '\n') line++;
        i += 2;
        continue;
      }
      if (!str.raw && c === '$' && text[i + 1] === '{' && str.quote !== '') {
        stack.push({ kind: 'interp', quote: str.quote, triple: str.triple });
        str = undefined;
        i += 2;
        continue;
      }
      if (str.triple ? text.startsWith(str.quote.repeat(3), i) : c === str.quote) {
        i += str.triple ? 3 : 1;
        str = undefined;
        continue;
      }
      // A plain ' or " string cannot run past the end of its line: treat it as closed there.
      if (c === '\n' && !str.triple && str.quote !== '`') str = undefined;
      i++;
      continue;
    }
    if (c === '/' && text[i + 1] === '/') {
      const end = text.indexOf('\n', i);
      i = end < 0 ? n : end;
      continue;
    }
    if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      const stop = end < 0 ? n : end + 2;
      for (let k = i; k < stop; k++) if (text[k] === '\n') line++;
      i = stop;
      continue;
    }
    // A JavaScript regex literal (/[({]/): a slash where a value starts, not after one (a / b divides).
    if (c === '/' && /(?:^|[(,=:[!&|?{};]|\breturn)\s*$/.test(text.slice(Math.max(0, i - 12), i))) {
      let k = i + 1;
      let inClass = false;
      for (; k < n && text[k] !== '\n'; k++) {
        if (text[k] === '\\') k++;
        else if (text[k] === '[') inClass = true;
        else if (text[k] === ']') inClass = false;
        else if (text[k] === '/' && !inClass) break;
      }
      if (text[k] === '/') {
        i = k + 1;
        continue;
      }
    }
    if (c === '"' || c === "'" || c === '`') {
      const triple = c !== '`' && text.startsWith(c.repeat(3), i);
      const raw = text[i - 1] === 'r' && !/[\w$]/.test(text[i - 2] ?? '');
      str = { quote: c, triple, raw, line };
      i += triple ? 3 : 1;
      continue;
    }
    if (OPEN[c]) {
      stack.push({ kind: 'bracket', ch: c, line, at: i });
    } else if (CLOSE[c]) {
      const top = stack[stack.length - 1];
      if (c === '}' && top?.kind === 'interp') {
        stack.pop();
        str = { quote: top.quote, triple: top.triple, raw: false, line };
      } else if (top?.kind === 'bracket' && top.ch === CLOSE[c]) {
        stack.pop();
        onPair?.({ ch: top.ch, open: top.at ?? 0, openLine: top.line, close: i, closeLine: line });
      } else if (top?.kind === 'bracket') {
        return `line ${line}: '${c}' closes the '${top.ch}' opened on line ${top.line}`;
      } else {
        return `line ${line}: '${c}' has nothing to close`;
      }
    }
    i++;
  }
  if (str?.triple || str?.quote === '`') return `a string opened on line ${str.line} is never closed`;
  const open = stack.reverse().find((f): f is Extract<Frame, { kind: 'bracket' }> => f.kind === 'bracket');
  return open ? `the '${open.ch}' opened on line ${open.line} is never closed` : undefined;
}

/**
 * A message refusing a change that would break the brackets of a code file
 * that is balanced now, or undefined when the change is fine (or the file is
 * not code, or was already unbalanced).
 */
export function bracketsBroken(file: string, before: string, after: string, shown = file): string | undefined {
  if (!CODE_FILE.test(file) || before.length > 2_000_000 || bracketProblem(before)) return undefined;
  const problem = bracketProblem(after);
  if (!problem) return undefined;
  // Where the change is: the text both share before and after it.
  let head = 0;
  while (head < before.length && head < after.length && before[head] === after[head]) head++;
  let tail = 0;
  while (tail < before.length - head && tail < after.length - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  const block = blockAround(before, head, before.length - tail);
  const lines = before.split('\n');
  const whole = block
    ? block.last - block.first <= 60
      ? ` The change sits in this block, lines ${block.first}-${block.last} as the file is now:\n${lines
          .slice(block.first - 1, block.last)
          .map((text, i) => `${String(block.first + i).padStart(5)}  ${text}`)
          .join('\n')}\nReplace it in one edit: start_line ${block.first}, end_line ${block.last}, and new_string the whole new block, each opening bracket with its closing one.`
      : ` The change sits in the block on lines ${block.first}-${block.last} ("${lines[block.first - 1]!.trim().slice(0, 80)}"). Read those lines, then replace complete blocks inside it, or the whole block by start_line ${block.first} and end_line ${block.last}.`
    : ' Read the whole function or widget around the change, then make one edit that replaces complete blocks, each opening bracket with its closing one.';
  return (
    `Not changed: this would break ${shown} (${problem}), and its brackets all match now.${whole} ` +
    'Do not add or remove single braces to quiet an error: find the block the error is really in.'
  );
}
