import { leftOutLine } from '../util/text';
import { WHOLE_READ } from '../tools/read';
import type { Message, ToolCall, ToolMessage } from '../types';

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
 * - What older steps wrote (the body of a write_file or edit_file call) is taken
 *   out of the call, and its result says so: a model writing a 20,000-character
 *   page sent it again on every step until the conversation was big enough to be
 *   trimmed, about 5,000 tokens a step for each such file. It can read the file
 *   if it needs it again.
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
/**
 * The newest read of a file the task is working on stays whole this many steps, for this many files at once. Cut after
 * two steps, a 526-line file lost its middle and was read again before every edit: 53 reads and 17 edits of one file in
 * one task (15 Nov), each read a step of about 20K tokens. Keeping it in view costs far less than reading it again.
 */
const READ_KEEP_STEPS = 10;
/** Six since writes count too (28 Nov): four were filled by the newest writes, and the reads they pushed out were read again. */
const READ_KEEP_FILES = 6;
/**
 * At most this much of those reads, together. Without it, four 640-line pages rode along whole in every request of a
 * Continue: about 31K tokens a request on 15 Nov, against 15K before them. A file bigger than this is cut as before.
 */
const READ_KEEP_CHARS = 28_000;
/** How many whole reads stay in view, and how much of them together (a task that works across many pages keeps more). */
export interface ReadKeep {
  files: number;
  chars: number;
}
const READ_KEEP: ReadKeep = { files: READ_KEEP_FILES, chars: READ_KEEP_CHARS };
/** An old read shorter than this stays as it is: the line in its place would cost about as much. */
const FOLD_READ_OVER = 600;
/** Steps the agent's own notes stay whole, and the length under which one is left as it is. */
/** How the agent's own notes start in the request: from FreeAgentCoder, not from the person. */
export const SYSTEM_NOTE = '[Note from FreeAgentCoder, not from the person] ';
const NOTE_STEPS = 3;
const NOTE_KEEP_CHARS = 160;

/** Steps after which an app's design reference rides along folded. */
const REFERENCE_FOLD_STEPS = 12;
/** The reference block of an app made with create_project (it names the direction to pass to it). */
const APP_REFERENCE = /<reference source="FreeAgentCoder">(?=[\s\S]*?Pass direction "[\w-]+" to create_project)[\s\S]*?<\/reference>/;
const REFERENCE_FOLDED =
  '<reference source="FreeAgentCoder">[The design reference from the start of this task, folded to save tokens: the project\'s design is in its code, DESIGN.md and AGENTS.md. Keep to those: its tokens and the kit in src/components/ui.tsx.]</reference>';

const READS = new Set(['read_file']);
/** How a read answered from the one above starts (agent.ts): it holds no file. */
export const NOT_READ_AGAIN = 'Not read again: ';
/**
 * A read of the whole file: no range asked, or a short file read_file returned whole although one was (WHOLE_READ).
 * Never a "Not read again" answer: counted as the newest read, it marked the real one above "[Outdated: … the newer
 * content is further down]", so the file was nowhere in view while the answer said it was above, and the model asked for
 * it again and again (22 Nov: src/router.tsx six times running).
 */
function isWholeRead(call: ToolCall | undefined, content: string): boolean {
  if (content.startsWith(NOT_READ_AGAIN)) return false;
  // A finished file's outline or the kit's parts (tools/outline.ts, kitCard.ts) is not its code: counted as a whole read,
  // the next read of it was refused as "in full above, every line numbered", and on 17 Dec a gym build ran `cat` to see it.
  if (/instead of the code:$/.test(content.split('\n', 1)[0] ?? '')) return false;
  return (call?.args.offset === undefined && call?.args.limit === undefined) || content.startsWith(WHOLE_READ);
}
const WRITES = new Set(['write_file', 'edit_file']);
const BULKY_ARGS = ['content', 'new_string', 'old_string'];
/** Below this, the note costs about as much as what it replaces. */
const OLD_BODY_OVER = 160;
/** After a call came without its text: how many recent good edits keep theirs, and up to what size (see requestView). */
const EXAMPLE_EDITS = 3;
const EXAMPLE_MAX_CHARS = 2_000;
const EXAMPLE_WRITE_CHARS = 5_000;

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

/**
 * How many steps ago a file's newest whole read was, when that read is still kept whole in the request (see
 * READ_KEEP_STEPS) and no write or edit of the file came after it; otherwise undefined. A read of such a file again only
 * repeats what is in view: one task read the same route file 16 times (21 Nov).
 */
export function wholeReadInView(messages: Message[], path: string, keep: ReadKeep = READ_KEEP): number | undefined {
  const want = path.trim().replace(/\\/g, '/').replace(/^\.\//, '');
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
  const newest = new Map<string, number>();
  const size = new Map<string, number>();
  let changedAt = -1;
  for (const m of messages) {
    if (m.role !== 'tool' || m.isError) continue;
    const call = calls.get(m.toolCallId);
    const p = pathOf(call);
    if (!p) continue;
    const at = stepOf.get(m.toolCallId) ?? 0;
    if (WRITES.has(m.name)) {
      if (p === want) changedAt = Math.max(changedAt, at);
      // Sized as requestView sizes it, so the same files count as kept. A file whose newest copy is a write is read
      // when asked (changedAt below): the write has no line numbers to edit by.
      if (m.name === 'write_file' && at >= (newest.get(p) ?? 0)) {
        newest.set(p, at);
        const content = call?.args.content;
        size.set(p, typeof content === 'string' ? content.length : 0);
      }
    } else if (READS.has(m.name) && isWholeRead(call, m.content) && at >= (newest.get(p) ?? 0)) {
      newest.set(p, at);
      size.set(p, Math.min(m.content.length, RECENT_READ_CHARS));
    }
  }
  const readAt = newest.get(want);
  if (readAt === undefined || !size.get(want) || changedAt >= readAt) return undefined;
  // The same choice requestView makes: the newest reads, most recent first, while they fit.
  let kept = 0;
  let chars = 0;
  for (const [p, at] of [...newest.entries()].filter(([, at]) => step - at < READ_KEEP_STEPS).sort((a, b) => b[1] - a[1])) {
    if (kept >= keep.files) break;
    const s = size.get(p) ?? 0;
    if (chars + s > keep.chars) continue;
    chars += s;
    kept++;
    if (p === want) return step - at;
  }
  return undefined;
}

/** How many times a read of this file was answered "Not read again" since it was last really read. */
export function timesToldInView(messages: Message[], path: string): number {
  const want = path.trim().replace(/\\/g, '/').replace(/^\.\//, '');
  const calls = new Map<string, ToolCall>();
  let told = 0;
  for (const m of messages) {
    if (m.role === 'assistant') for (const c of m.toolCalls ?? []) calls.set(c.id, c);
    if (m.role !== 'tool' || !READS.has(m.name) || m.isError || pathOf(calls.get(m.toolCallId)) !== want) continue;
    told = m.content.startsWith(NOT_READ_AGAIN) ? told + 1 : 0;
  }
  return told;
}

export function requestView(messages: Message[], keep: ReadKeep = READ_KEEP): Message[] {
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

  // For each file, the step of its newest whole read, and the steps it was changed at. A change no longer makes the read
  // outdated: the edit's own result shows what changed, and the read stays as the rest of the file (see READ_KEEP_STEPS).
  const newest = new Map<string, number>();
  const changes = new Map<string, number[]>();
  /** The length of each file's newest whole read, or of the text of its newest write. */
  const readSize = new Map<string, number>();
  /** The call of each file's newest write, when that write is its newest whole copy. */
  const writeCall = new Map<string, string>();
  for (const m of messages) {
    if (m.role !== 'tool' || m.isError) continue;
    const call = calls.get(m.toolCallId);
    const path = pathOf(call);
    if (!path) continue;
    const at = stepOf.get(m.toolCallId) ?? 0;
    if (WRITES.has(m.name)) {
      changes.set(path, [...(changes.get(path) ?? []), at]);
      // A whole new file stands in for any read before it, and is kept like one: its text taken out after two steps,
      // models read back what they had just written (28 Nov: the pet salon read its own types.ts four times and the
      // bookings page six, a step of 10-15K tokens each).
      if (m.name === 'write_file' && at >= (newest.get(path) ?? 0)) {
        newest.set(path, at);
        const content = call?.args.content;
        readSize.set(path, typeof content === 'string' ? content.length : 0);
        writeCall.set(path, m.toolCallId);
      }
    } else if (READS.has(m.name) && isWholeRead(call, m.content)) {
      // A read of only part of a file does not stand in for an earlier read of more of it.
      if (at >= (newest.get(path) ?? 0)) {
        newest.set(path, at);
        readSize.set(path, Math.min(m.content.length, RECENT_READ_CHARS));
        writeCall.delete(path);
      }
    }
  }
  // The files kept whole: the newest reads, most recent first, while they fit in READ_KEEP_CHARS together.
  const keptWhole = new Set<string>();
  let keptChars = 0;
  for (const [path] of [...newest.entries()].filter(([, at]) => lastStep - at < READ_KEEP_STEPS).sort((a, b) => b[1] - a[1])) {
    if (keptWhole.size >= keep.files) break;
    const size = readSize.get(path) ?? 0;
    if (keptChars + size > keep.chars) continue;
    keptChars += size;
    keptWhole.add(path);
  }
  /** The write calls whose text stays in the request: each the newest whole copy of a file kept whole. */
  const keptWrites = new Set([...writeCall].filter(([path]) => keptWhole.has(path)).map(([, id]) => id));

  // A call sent without its text (a weak model copying the trimmed calls above): from then on the last few good edits keep
  // their text, as examples of a whole call. The tuition release check (22 Nov) ended on five edits in a row with no
  // new_string, every earlier edit above them shown without its text.
  const failed = new Set(messages.filter((m): m is ToolMessage => m.role === 'tool' && !!m.isError).map((m) => m.toolCallId));
  const copiedShape = messages.some((m) => m.role === 'tool' && m.isError && /Not done: no text was sent|Give new_string/.test(m.content));
  const examples = new Set<string>();
  let writeExample = false;
  for (let i = messages.length - 1; copiedShape && i >= 0 && (examples.size < EXAMPLE_EDITS || !writeExample); i--) {
    const m = messages[i]!;
    if (m.role !== 'assistant' || !m.toolCalls) continue;
    for (const call of m.toolCalls) {
      if (failed.has(call.id)) continue;
      const text = call.args.new_string;
      if (call.name === 'edit_file' && typeof text === 'string' && text.length <= EXAMPLE_MAX_CHARS && examples.size < EXAMPLE_EDITS) examples.add(call.id);
      // One whole write too, for a model that copied the trimmed write_file calls (the upgrade release check, 22 Nov,
      // stopped on five write_file calls with no content).
      const content = call.args.content;
      if (call.name === 'write_file' && typeof content === 'string' && content.length <= EXAMPLE_WRITE_CHARS && !writeExample) {
        writeExample = true;
        examples.add(call.id);
      }
    }
  }

  let changed = false;
  let seen = 0;
  /** The line each result carries for its call's text left out (see leftOutLine), by call id. */
  const leftOut = new Map<string, string>();
  for (const call of calls.values()) if (call.leftOut) leftOut.set(call.id, leftOutLine(call.leftOut));
  const setUp = setUpAs(messages, calls);
  const out = messages.map((original) => {
    let m = original;
    // A request's lines for setting up and for other stacks, once create_project has set the project up. The field itself
    // never goes out: the trial's server passes messages on as they are.
    if (m.role === 'user' && m.setupLines) {
      const { setupLines, ...rest } = m;
      const drop = new Set(setUp?.map((key) => setupLines[key]).find(Boolean));
      m = drop.size ? { ...rest, content: m.content.split('\n').filter((line) => !drop.has(line)).join('\n') } : rest;
      changed = true;
    }
    if (m.role === 'assistant' && m.toolCalls?.length) {
      seen++;
      if (lastStep - seen < RECENT_STEPS) return m;
      let trimmed = false;
      const toolCalls = m.toolCalls.map((call) => {
        const big = examples.has(call.id) || keptWrites.has(call.id) ? [] : BULKY_ARGS.filter((key) => typeof call.args[key] === 'string' && (call.args[key] as string).length > OLD_BODY_OVER);
        if (!big.length) return call;
        trimmed = true;
        const args = { ...call.args };
        const sizes: Record<string, number> = { ...call.leftOut };
        for (const key of big) {
          sizes[key] = (call.args[key] as string).length;
          delete args[key];
        }
        leftOut.set(call.id, leftOutLine(sizes));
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
    // An app's design reference, once the project has been at work a while: create_project composed the design in code
    // and wrote it to DESIGN.md and AGENTS.md, so the 3.5-5.6K characters of direction need not ride on every later step
    // (research, 22 Nov: the brief resent each step is FAC's biggest fixed cost after the tools). A website's direction,
    // followed by hand, stays whole.
    if (m.role === 'user' && !m.synthetic && lastStep - seen >= REFERENCE_FOLD_STEPS && APP_REFERENCE.test(m.content)) {
      changed = true;
      return { ...m, content: m.content.replace(APP_REFERENCE, REFERENCE_FOLDED) };
    }
    // A note sent as a user message reads as the person speaking: models answered "You're right, I'll stop exploring"
    // to the person. Labelled, always the same way, so the start of the prompt stays the same for the cache.
    if (m.role === 'user' && m.synthetic && !m.content.startsWith('[')) {
      changed = true;
      return { ...m, content: `${SYSTEM_NOTE}${m.content}` };
    }
    if (m.role !== 'tool') return m;
    const shown = resultView(m);
    const line = leftOut.get(m.toolCallId);
    if (!line || shown.content.includes(line)) return shown;
    changed = true;
    return { ...shown, content: `${line}\n${shown.content}` };
  });
  return pruneEarlierTurns(out) ?? (changed ? out : messages);

  function resultView(m: ToolMessage): ToolMessage {
    const at = stepOf.get(m.toolCallId) ?? lastStep;
    const path = pathOf(calls.get(m.toolCallId));
    if (path && keptWrites.has(m.toolCallId)) {
      const after = (changes.get(path) ?? []).filter((step) => step > at);
      if (!after.length || m.content.startsWith('[')) return m;
      changed = true;
      return { ...m, content: `[${path} as written at step ${at} (the text of that write_file call), before your edits at step${after.length > 1 ? 's' : ''} ${after.join(', ')}: their results show what changed.]\n${m.content}` };
    }
    if (READS.has(m.name) && !m.isError && path && (newest.get(path) ?? 0) > at) {
      changed = true;
      return { ...m, content: `[Outdated: ${path} was read again or changed later; the newer content is further down.]` };
    }
    if (READS.has(m.name) && !m.isError && path && keptWhole.has(path) && newest.get(path) === at) {
      const after = (changes.get(path) ?? []).filter((step) => step > at);
      const note = after.length ? `[${path} as read at step ${at}, before your edits at step${after.length > 1 ? 's' : ''} ${after.join(', ')}: their results show what changed. Read it again only for the exact text of a part you edited.]\n` : '';
      const body = m.content.length > RECENT_READ_CHARS ? cut(m.content, RECENT_READ_CHARS) : m.content;
      if (!note && body === m.content) return m;
      changed = true;
      return { ...m, content: `${note}${body}` };
    }
    // A read the task has moved on from (not kept whole, ten steps old): one line, not 4,000 characters of its start and
    // end for the rest of the turn. The tuition app (28 Nov) read twenty files to look around, and their cut copies rode
    // on every later request, about 23K tokens each.
    if (READS.has(m.name) && !m.isError && path && lastStep - at >= READ_KEEP_STEPS && m.content.length > FOLD_READ_OVER && !m.content.startsWith(NOT_READ_AGAIN)) {
      changed = true;
      const lines = m.content.split('\n').length;
      return { ...m, content: `[${path}: read at step ${at} (about ${lines} lines), folded to save tokens since the task moved on. Read it again if you need its text.]` };
    }
    const recent = lastStep - at < RECENT_STEPS;
    const max = READS.has(m.name) ? (recent ? RECENT_READ_CHARS : OLD_RESULT_CHARS) : recent ? RECENT_RESULT_CHARS : OLD_OUTPUT_CHARS;
    if (m.content.length <= max) return m;
    changed = true;
    return { ...m, content: cut(m.content, max) };
  }
}

/**
 * How create_project set the project up, once a call of it has succeeded: the keys a request's setupLines are looked up
 * by, the most specific first ("react:portfolio", then "react").
 */
function setUpAs(messages: Message[], calls: Map<string, ToolCall>): string[] | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (m.role !== 'tool' || m.name !== 'create_project' || m.isError) continue;
    const kind = calls.get(m.toolCallId)?.args.kind;
    if (typeof kind !== 'string') continue;
    const starter = calls.get(m.toolCallId)?.args.starter;
    return typeof starter === 'string' ? [`${kind}:${starter}`, kind] : [kind];
  }
  return undefined;
}

/** Of the earlier turns' tool output, this much (the newest) stays on a follow-up request; the rest becomes a line. */
export const EARLIER_KEEP_CHARS = 40_000;

/**
 * A follow-up request ("now add X") resent the whole previous turn's tool output on every step: later turns cost
 * 26.4–29.0K a step against 12.9–14.8K on a fresh build (9 Nov audit #4). The newest 40K characters of it stay; older
 * results give way to a line saying what they were (an error keeps its first line). It depends only on what came
 * before the latest request, so it is the same on every step of the turn: the start of the prompt stays cacheable.
 * Idea from Kilo Code's pruning (protect the newest output, clear the rest, keep the mark), our own code.
 */
function pruneEarlierTurns(messages: Message[]): Message[] | undefined {
  let latest = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (m.role === 'user' && !m.synthetic) {
      latest = i;
      break;
    }
  }
  if (latest <= 0) return undefined;
  let left = EARLIER_KEEP_CHARS;
  let out: Message[] | undefined;
  for (let i = latest - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (m.role !== 'tool') continue;
    // The person's earlier request and what its last steps found stay; older output is what grows.
    if (m.content.length <= left) {
      left -= m.content.length;
      continue;
    }
    left = 0;
    if (m.content.length <= 120) continue;
    const first = m.isError ? m.content.split('\n', 1)[0]!.slice(0, 200) : '';
    out ??= [...messages];
    out[i] = { ...m, content: `[Earlier ${m.name} result left out to save tokens (${m.content.length} characters)${first ? `; it began: ${first}` : ''}. Run it again if it is needed.]` };
  }
  return out;
}
