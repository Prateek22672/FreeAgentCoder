/**
 * Replies that pretend a tool answered. Release check run 9 printed four blocks of "tool output" the model made up (a
 * 90-line file that is really 33 lines, "script returned: Expense created"), then said "Done! The browser check
 * passed". Only real tool results count, so a reply that imitates one is sent back once, and the made-up lines are
 * not kept in the history the next steps read.
 */

/** Lines in our tools' own words, which only a tool writes. */
const TOOL_WORDS = [
  /^\s*Exit code: -?\d+\s*$/,
  /^\s*Your script (?:returned|threw):/i,
  /^\s*(?:the )?script returned:/i,
  /^\s*Loaded \S+ in a browser:/,
  /^\s*Started background process p\d+:/,
  /^\s*<\/?(?:tool_result|tool_response|function_results?)>/i,
  /^\s*\[?(?:Tool (?:result|output)|Function result|Observation)\]?\s*:/i,
];

/** A line as read_file shows it: its number, a tab, the text. */
const NUMBERED = /^\s*\d+\t/;

/** Whether a line the reply wrote appears in what the tools really returned this turn (then it is a quote). */
function quoted(line: string, real: string): boolean {
  const text = line.trim();
  return text.length > 0 && real.includes(text);
}

/**
 * The made-up tool output in a reply, if any: lines in our tools' words, or a run of three or more numbered file lines,
 * that no tool returned this turn. `real` is the turn's tool results, joined.
 */
export function fakeToolOutput(reply: string, real: string): string[] {
  const lines = reply.split('\n');
  const fake: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (TOOL_WORDS.some((pattern) => pattern.test(line)) && !quoted(line, real)) {
      fake.push(line);
      continue;
    }
    if (NUMBERED.test(line)) {
      let end = i;
      while (end + 1 < lines.length && NUMBERED.test(lines[end + 1]!)) end++;
      const run = lines.slice(i, end + 1);
      if (run.length >= 3 && run.filter((l) => !quoted(l, real)).length > run.length / 2) fake.push(...run);
      i = end;
    }
  }
  return fake;
}

/** The reply without the made-up lines (and a code fence left empty by them). */
export function withoutFakeOutput(reply: string, fake: string[]): string {
  if (!fake.length) return reply;
  const drop = new Set(fake);
  return reply
    .split('\n')
    .filter((line) => !drop.has(line))
    .join('\n')
    .replace(/```[a-z]*\n\s*```\n?/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const NUDGE_FAKE_OUTPUT = (example: string) =>
  `Your last reply contains text written as if a tool had answered ("${example.trim().slice(0, 80)}"), but no tool returned it in this task. Only real tool results count. Run the check or read the file for real now, then finish with a short summary of what actually happened. Never write tool output yourself.`;
