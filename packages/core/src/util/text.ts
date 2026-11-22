/** Rough token estimate. Code tokenizes denser than prose, hence 3.5 not 4. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3.5);
}

/**
 * What stands in the history for a big argument of an old call (a file's content, an edit's text): a note that says it
 * is one. On 15 Nov a model copied the old form, "[8830 characters omitted]", as the content of its next write_file,
 * three times in one task, and each refusal cost a round trip.
 */
export function omittedNote(chars: number): string {
  return `[note from FreeAgentCoder: ${chars} characters left out of the history to save space; already applied. Never send this note as content]`;
}

/**
 * What an old call's result says when its big arguments are left out of the history: they are taken out of the call
 * itself, not replaced by a note. A note in their place was copied as the text of new edits, five times in one release
 * check, which then stopped (22 Nov: "[note from FreeAgentCoder: 837 characters left out…]" as new_string). A model
 * that copies a call with no text gets "give new_string" and sends it; there is no note left to copy.
 */
export function leftOutLine(leftOut: Record<string, number>): string {
  const parts = Object.entries(leftOut).map(([key, chars]) => `${key} (${chars} characters)`);
  return `[The ${parts.join(' and ')} of this call ${parts.length > 1 ? 'are' : 'is'} left out of the history to save space. Read the file for its current text.]`;
}

/** The notes that stand for text left out (omittedNote, truncateMiddle's, and the older form), anywhere in a text. */
export const LEFT_OUT = /\[(?:\d+ characters omitted|\d+ characters left out to save tokens[^\]]*|note from FreeAgentCoder: \d+ characters left out of the history[^\]]*)\]/;

/**
 * Says why a file's content or an edit's text that carries one of those notes is refused: it is the note, or a copy of
 * text that was shortened (the part between is missing), never the real thing. Undefined when there is none.
 */
export function leftOutProblem(text: string | undefined, what: string): string | undefined {
  if (!text) return undefined;
  const found = LEFT_OUT.exec(text);
  if (!found) return undefined;
  return text.trim() === found[0]
    ? `Not done: the ${what} you sent is FreeAgentCoder's note "${found[0].slice(0, 60)}…", which stands in the history for text left out to save space. It is not the text itself. Send the whole ${what}.`
    : `Not done: the ${what} you sent has "${found[0].slice(0, 60)}…" in it: that marks where text was shortened when it was shown, so the part it stands for is missing. Read the file (or the lines) again and send the ${what} whole.`;
}

/** Keep the start and (larger) end of a long text; errors and summaries live at the end. */
export function truncateMiddle(text: string, maxChars: number, headRatio = 0.25): string {
  if (text.length <= maxChars) return text;
  const head = Math.floor(maxChars * headRatio);
  const tail = maxChars - head;
  const omitted = text.length - head - tail;
  return `${text.slice(0, head)}\n\n… [${omitted} characters omitted] …\n\n${text.slice(text.length - tail)}`;
}

// Same pattern as the `ansi-regex` package (CSI + OSC sequences).
const ANSI = new RegExp(
  [
    '[\\u001B\\u009B][[\\]()#;?]*(?:(?:(?:(?:;[-a-zA-Z\\d\\/#&.:=?%@~_]+)*|[a-zA-Z\\d]+(?:;[-a-zA-Z\\d\\/#&.:=?%@~_]*)*)?\\u0007)',
    '(?:(?:\\d{1,4}(?:;\\d{0,4})*)?[\\dA-PR-TZcf-nq-uy=><~]))',
  ].join('|'),
  'g',
);

export function stripAnsi(text: string): string {
  return text.replace(ANSI, '');
}

/**
 * Terminal progress bars redraw a line with `\r`. Keep only what the last
 * redraw left visible, so `npm install` output doesn't cost thousands of tokens.
 */
export function collapseCarriageReturns(text: string): string {
  if (!text.includes('\r')) return text;
  return text
    .split('\n')
    .map((line) => {
      const trimmed = line.endsWith('\r') ? line.slice(0, -1) : line;
      const idx = trimmed.lastIndexOf('\r');
      return idx === -1 ? trimmed : trimmed.slice(idx + 1);
    })
    .join('\n');
}

/**
 * Open-weight models served through chat APIs occasionally leak their chat
 * template's control tokens (gpt-oss "harmony" markers, `<|im_end|>`, ...).
 */
/**
 * A line of a reply that is broken tool-call markup, not words for the person: "@@ apply theCALL_TOOL name=…", a
 * lone "_ARG", "<tool_call>", "<function=…". Seen from free models in the release-check runs (9 Nov audit).
 */
const BROKEN_CALL_LINE =
  /@@\s*[A-Za-z ]{0,40}CALL|\b[A-Za-z]*CALL_TOOL\b|\bTOOL_CALL\b|(?:^|\s)_ARGS?\b|<\/?tool_call>|<function=|<\/function>|^\s*\{"name":\s*"[a-z_]+",\s*"(?:arguments|args|parameters)"/;

/** Drops broken call markup line by line, outside fenced code (where it may be the person's own code). */
function dropBrokenCalls(text: string): string {
  let fenced = false;
  return text
    .split('\n')
    .filter((line) => {
      if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
      // `TOOL_CALL` in backticks is a name the reply talks about.
      return fenced || !BROKEN_CALL_LINE.test(line.replace(/`[^`]*`/g, ''));
    })
    .join('\n');
}

/** Whether a reply held broken call markup that cleaning takes out: the model is told, not left wondering. */
export function hasBrokenCalls(text: string): boolean {
  return !!text && dropBrokenCalls(text) !== text;
}

export function cleanModelText(text: string): string {
  if (!text) return text;
  return dropBrokenCalls(text)
    .replace(/<\|[a-z_]+\|>/gi, '')
    // Call markers a free model printed instead of calling ("@@CALL", Mistral's "[TOOL_CALLS]"); a diff's "@@ -1,3" stays.
    .replace(/@@[A-Z][A-Z_]{1,24}\b ?/g, '')
    .replace(/\[\/?TOOL_(?:CALLS|RESULTS?)\] ?/g, '')
    .replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '')
    // gpt-oss cites as 【path:49‑53】 (or with †); the editor links plain path:line.
    .replace(/【([^【】\n]{1,200}?)】/g, (_, inner: string) => {
      const ref = inner.split('†')[0]!.trim().replace(/[‐-―]/g, '-');
      return /^[\w./\\-]+(?::\d+(?:-\d+)?)?$/.test(ref) && /[./:]/.test(ref) ? ` \`${ref}\`` : '';
    })
    .trim();
}

export function countLines(text: string): number {
  if (!text) return 0;
  return text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
}

export function plural(n: number, word: string, pluralWord = `${word}s`): string {
  return `${n} ${n === 1 ? word : pluralWord}`;
}
