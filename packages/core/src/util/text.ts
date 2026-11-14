/** Rough token estimate. Code tokenizes denser than prose, hence 3.5 not 4. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3.5);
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
