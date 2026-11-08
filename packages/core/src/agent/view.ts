import type { Message, ToolCall } from '../types';

/**
 * What is sent to the model, as opposed to what is kept. The conversation
 * keeps every tool result in full (for the transcript, undo and compaction);
 * each request carries a lighter copy:
 *
 * - Tool results are cut to a size that is useful to read: 8,000 characters
 *   for the latest two steps, 4,000 for older ones, keeping the start and
 *   the end (where errors and summaries are), with a note on how to see more.
 * - A file read is replaced by a short note once the file has been read again
 *   or changed: the newer content is in the conversation, and the old copy
 *   would be paid for on every remaining step.
 * - What older steps wrote (the body of a write_file or edit_file call) gives way
 *   to a note: a model writing a 20,000-character page sent it again on every
 *   step until the conversation was big enough to be trimmed, about 5,000 tokens
 *   a step for each such file. It can read the file if it needs it again.
 * - Older output that is not a file (commands, searches, listings) is cut harder
 *   than older files: what a build printed five steps ago is rarely read again.
 *
 * Every step resends the whole conversation, so this is where most tokens on
 * small tasks are saved. Learned from Cline's message builder.
 */

export const RECENT_RESULT_CHARS = 8_000;
/**
 * A fresh read_file result is never cut: read_file already sizes its own pages (20K characters, 40K for a range, plus an
 * outline and a footer). Cutting it to RECENT_RESULT_CHARS hid the middle of a 10K-character index.html, and the model
 * then wrote six edits against lines it had never seen ("not the old_string you gave"), a step and its tokens each.
 */
export const RECENT_READ_CHARS = 48_000;
export const OLD_RESULT_CHARS = 4_000;
export const OLD_OUTPUT_CHARS = 2_000;
/** Steps whose results count as recent. */
const RECENT_STEPS = 2;
/** Steps the agent's own notes stay whole, and the length under which one is left as it is. */
const NOTE_STEPS = 3;
const NOTE_KEEP_CHARS = 160;

const READS = new Set(['read_file']);
const WRITES = new Set(['write_file', 'edit_file']);
const BULKY_ARGS = ['content', 'new_string', 'old_string'];
/** Below this, the note costs about as much as what it replaces. */
const OLD_BODY_OVER = 160;

function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = Math.floor(max * 0.3);
  const tail = max - head;
  const omitted = text.length - head - tail;
  return `${text.slice(0, head)}\n\n… [${omitted} characters left out to save tokens; read a narrower range with offset and limit, or narrow the search] …\n\n${text.slice(text.length - tail)}`;
}

function pathOf(call: ToolCall | undefined): string | undefined {
  const path = call?.args.path;
  return typeof path === 'string' ? path.trim().replace(/\\/g, '/').replace(/^\.\//, '') : undefined;
}

export function requestView(messages: Message[]): Message[] {
  // Which call produced each result, and the order of steps.
  const calls = new Map<string, ToolCall>();
  const stepOf = new Map<string, number>();
  let step = 0;
  for (const m of messages) {
    if (m.role === 'assistant' && m.toolCalls?.length) {
      step++;
      for (const c of m.toolCalls) {
        calls.set(c.id, c);
        stepOf.set(c.id, step);
      }
    }
  }
  const lastStep = step;

  // For each file, the step of its newest read or change.
  const newest = new Map<string, number>();
  for (const m of messages) {
    if (m.role !== 'tool' || m.isError) continue;
    const call = calls.get(m.toolCallId);
    const path = pathOf(call);
    // A read of only part of a file does not stand in for an earlier read of more of it.
    const whole = WRITES.has(m.name) || (READS.has(m.name) && call?.args.offset === undefined && call?.args.limit === undefined);
    if (path && whole) newest.set(path, Math.max(newest.get(path) ?? 0, stepOf.get(m.toolCallId) ?? 0));
  }

  let changed = false;
  let seen = 0;
  const out = messages.map((m) => {
    if (m.role === 'assistant' && m.toolCalls?.length) {
      seen++;
      if (lastStep - seen < RECENT_STEPS) return m;
      let trimmed = false;
      const toolCalls = m.toolCalls.map((call) => {
        const big = BULKY_ARGS.filter((key) => typeof call.args[key] === 'string' && (call.args[key] as string).length > OLD_BODY_OVER);
        if (!big.length) return call;
        trimmed = true;
        const args = { ...call.args };
        for (const key of big) args[key] = `[${(call.args[key] as string).length} characters omitted]`;
        return { ...call, args };
      });
      if (!trimmed) return m;
      changed = true;
      // A provider's signature belongs to the call as it was: replaying it against an edited one is invalid.
      const { echo: _signature, ...rest } = m;
      return { ...rest, toolCalls };
    }
    // The agent's own notes (a nudge, a gate's "not done yet", a second opinion) did their work within a few steps:
    // after that they ride along as one line, not resent whole with every request. Folded history stays whole.
    if (m.role === 'user' && m.synthetic && lastStep - seen >= NOTE_STEPS && m.content.length > NOTE_KEEP_CHARS && !m.content.startsWith('[Earlier')) {
      changed = true;
      const first = m.content.split('\n', 1)[0]!;
      return { ...m, content: `[An earlier note to the agent: ${first.length > 120 ? `${first.slice(0, 119)}…` : first}]` };
    }
    if (m.role !== 'tool') return m;
    const at = stepOf.get(m.toolCallId) ?? lastStep;
    const path = pathOf(calls.get(m.toolCallId));
    if (READS.has(m.name) && !m.isError && path && (newest.get(path) ?? 0) > at) {
      changed = true;
      return { ...m, content: `[Outdated: ${path} was read again or changed later; the newer content is further down.]` };
    }
    const recent = lastStep - at < RECENT_STEPS;
    const max = READS.has(m.name) ? (recent ? RECENT_READ_CHARS : OLD_RESULT_CHARS) : recent ? RECENT_RESULT_CHARS : OLD_OUTPUT_CHARS;
    if (m.content.length <= max) return m;
    changed = true;
    return { ...m, content: cut(m.content, max) };
  });
  return changed ? out : messages;
}
