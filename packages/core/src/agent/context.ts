import { describeImages, imageTokens, withoutImages } from '../providers/images';
import type { Message } from '../types';
import { estimateTokens, truncateMiddle } from '../util/text';

/**
 * Context management. Two stages, cheapest first:
 *  1. micro-compaction: blank out bulky OLD tool outputs and file contents
 *     inside old tool calls (the model can always re-read). No model call.
 *  2. summary compaction: have a model summarize the session and continue
 *     from that summary plus the last few messages.
 * Both edit history, so provider echo data (Claude thinking blocks, Gemini
 * signatures) is dropped at the same time — replaying it against an edited
 * history is invalid.
 * Image attachments on earlier user requests are removed by both stages; a
 * note with their names stays in the text so the model knows they existed.
 */

const BULKY_ARGS = ['content', 'new_string', 'old_string'];
/**
 * Sizes above which old output and old file bodies give way to a note. The note is about 90 characters, so smaller
 * pieces stay. At 400, a full-stack task kept about 16,000 characters of small edits and files on every step.
 */
const OLD_OUTPUT_OVER = 240;
const OLD_BODY_OVER = 160;
/**
 * Every plan but the newest is history: the newest and the "[Plan: …]" reminders say where it stands. A full-stack
 * task resent seven plans of about 1,100 characters each on every step.
 */
const OLD_PLAN = '[an earlier version of the plan, replaced by a later todo_write]';

export const IMAGES_REMOVED_NOTE = 'attached earlier — removed to save context';

/**
 * Blanks old tool output and old file bodies in tool-call arguments. Provider
 * echo data (Gemini signatures, Claude thinking) is dropped only from the
 * assistant messages whose arguments changed, so the recent ones still replay.
 */
export function microCompact(messages: Message[], keepRecentTools = 6): number {
  let saved = 0;
  let toolSeen = 0;
  let assistantSeen = 0;
  let plansSeen = 0;
  let requestSeen = false;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (m.role === 'user') {
      // Keep the images of the latest request; older ones go.
      if (m.images?.length && requestSeen) {
        const stripped = withoutImages(m, IMAGES_REMOVED_NOTE);
        saved += imageTokens(m) - (estimateTokens(stripped.content) - estimateTokens(m.content));
        messages[i] = stripped;
      }
      if (!m.synthetic) requestSeen = true;
    } else if (m.role === 'tool') {
      toolSeen++;
      if (toolSeen > keepRecentTools && m.content.length > OLD_OUTPUT_OVER && !m.content.startsWith('[Earlier ')) {
        // An error is kept as one line: it stops the same mistake being made again.
        // What a component takes stays: a parent written later is wired by it (22 Nov, App.jsx written last gave its
        // screens props they never read, their text long gone from the history).
        const props = m.isError ? undefined : /^Props of [^\n]{1,220}$/m.exec(m.content)?.[0];
        const note = m.isError
          ? `[Earlier ${m.name} error: ${m.content.split('\n')[0]!.slice(0, 160)}]`
          : `[Earlier ${m.name} output removed to save context. Run the tool again if you need it.]${props ? ` ${props}` : ''}`;
        saved += estimateTokens(m.content) - estimateTokens(note);
        m.content = note;
      }
    } else if (m.role === 'assistant' && m.toolCalls?.length) {
      assistantSeen++;
      const recent = assistantSeen <= 2;
      // Newest first, so a plan is history only once a newer one exists, even within one message.
      for (let c = m.toolCalls.length - 1; c >= 0; c--) {
        const call = m.toolCalls[c]!;
        if (call.name !== 'todo_write' || plansSeen++ === 0 || recent || typeof call.args.todos === 'string') continue;
        const before = JSON.stringify(call.args.todos ?? null);
        if (before.length > 200) {
          saved += estimateTokens(before) - estimateTokens(OLD_PLAN);
          call.args.todos = OLD_PLAN;
          delete m.echo;
        }
      }
      if (recent) continue;
      for (const call of m.toolCalls) {
        for (const key of BULKY_ARGS) {
          const value = call.args[key];
          if (typeof value === 'string' && value.length > OLD_BODY_OVER) {
            // Taken out of the call, not replaced by a note a model could copy; the result says so (leftOutLine).
            saved += estimateTokens(value) - 25;
            call.leftOut = { ...call.leftOut, [key]: value.length };
            delete call.args[key];
            delete m.echo;
          }
        }
      }
    }
  }
  return saved;
}

/**
 * The start of a new, unrelated task: everything bulky from earlier tasks is
 * blanked (the requests, replies and the list of files changed stay), so a
 * small fix after a big build does not resend the build. Returns tokens saved.
 */
export function startFresh(messages: Message[]): number {
  return microCompact(messages, 0);
}

/** What the user typed in a request, without the blocks the editor added around it. */
function requestText(content: string): string {
  const plain = content.replace(/<([\w-]+)\b[^>]*source="FreeAgentCoder"[^>]*>[\s\S]*?<\/\1>/g, ' ');
  const asked = /(?:^|\n)## Request\n([\s\S]*?)(?:\n## |$)/.exec(plain)?.[1] ?? plain;
  return asked.replace(/\s+/g, ' ').trim();
}

function messageTokens(m: Message): number {
  return estimateTokens(m.content) + imageTokens(m) + (m.role === 'assistant' && m.toolCalls ? estimateTokens(JSON.stringify(m.toolCalls)) : 0);
}

const FOLDED = '[Earlier in this chat, folded to save tokens.';
const COMPACTED = '[Earlier conversation was compacted';

/** Earlier turns as one note: what was asked, which files changed, the commands that ran, and how the last reply ended. */
export function turnsDigest(messages: Message[]): string {
  const requests: string[] = [];
  const files = new Set<string>();
  const commands: string[] = [];
  let summary = '';
  for (const m of messages) {
    if (m.role === 'user' && !m.synthetic) requests.push(`- ${truncateMiddle(requestText(m.content), 300)}`);
    // A note folded before, or a summary: what it held carries over, so the first request is never lost.
    if (m.role === 'user' && m.synthetic && m.content.startsWith(FOLDED)) {
      requests.push(...(/\nRequests:\n((?:- .*(?:\n|$))*)/.exec(m.content)?.[1] ?? '').split('\n').filter(Boolean));
      for (const file of /\nFiles written: (.*)/.exec(m.content)?.[1]?.split(', ') ?? []) files.add(file);
      commands.push(...(/\nCommands run, latest last: (.*)/.exec(m.content)?.[1]?.split(' ; ') ?? []));
      summary ||= /\nSummary from before: ([\s\S]*?)(?:\nThe last reply ended: |$)/.exec(m.content)?.[1] ?? '';
    }
    if (m.role === 'user' && m.synthetic && m.content.startsWith(COMPACTED)) summary = truncateMiddle(m.content.slice(m.content.indexOf('\n') + 1), 1_500, 0.6);
    if (m.role !== 'assistant') continue;
    for (const call of m.toolCalls ?? []) {
      if (['write_file', 'edit_file', 'create_project'].includes(call.name) && typeof (call.args.path ?? call.args.folder) === 'string') {
        files.add(String(call.args.path ?? call.args.folder).replace(/\\/g, '/'));
      }
      if (call.name === 'run_command' && typeof call.args.command === 'string') {
        const command = call.args.command.replace(/\s+/g, ' ').slice(0, 160);
        if (!commands.includes(command)) commands.push(command);
      }
    }
  }
  const lastReply = [...messages].reverse().find((m) => m.role === 'assistant' && m.content.trim())?.content ?? '';
  return [
    `${FOLDED} The files on disk are current: read a file again before relying on what it said.]`,
    requests.length ? `Requests:\n${requests.slice(-12).join('\n')}` : '',
    files.size ? `Files written: ${[...files].slice(-40).join(', ')}` : '',
    commands.length ? `Commands run, latest last: ${[...new Set(commands)].slice(-8).join(' ; ')}` : '',
    summary ? `Summary from before: ${summary}` : '',
    lastReply ? `The last reply ended: ${truncateMiddle(lastReply.replace(/\n+/g, ' '), 700, 0.2)}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Folds every turn before the last `keepTurns` into one note, at the start of
 * a new turn. Every step resends the conversation, and masking leaves each
 * old call and result behind as a stub: a nine-turn chat about one portfolio
 * resent all nine, 36K to 47K tokens a step and 5.9M tokens in all. The turn
 * a "continue" carries on is kept whole. Returns the tokens saved.
 */
export function foldEarlierTurns(messages: Message[], keepTurns: number): number {
  const starts = messages.flatMap((m, i) => (m.role === 'user' && !m.synthetic ? [i] : []));
  const cut = keepTurns <= 0 ? messages.length : starts.length > keepTurns ? starts[starts.length - keepTurns]! : 0;
  if (cut < 4) return 0;
  const head = messages.slice(0, cut);
  const before = head.reduce((sum, m) => sum + messageTokens(m), 0);
  const note = turnsDigest(head);
  const after = estimateTokens(note);
  if (after >= before * 0.8) return 0;
  messages.splice(0, cut, { role: 'user', content: note, synthetic: true });
  return before - after;
}

export function dropEchoes(messages: Message[]): void {
  for (const m of messages) if (m.role === 'assistant') delete m.echo;
}

/**
 * Split off the tail to keep verbatim. The tail never starts with a tool
 * result (its tool call would be missing) and stays under `maxTokens`.
 */
export function splitTail(messages: Message[], maxTokens: number, maxMessages = 6): { head: Message[]; tail: Message[] } {
  let start = messages.length;
  let tokens = 0;
  while (start > 0 && messages.length - start < maxMessages) {
    const m = messages[start - 1]!;
    const cost =
      estimateTokens(m.content) + imageTokens(m) + (m.role === 'assistant' && m.toolCalls ? estimateTokens(JSON.stringify(m.toolCalls)) : 0);
    if (tokens + cost > maxTokens) break;
    tokens += cost;
    start--;
  }
  while (start < messages.length && messages[start]!.role === 'tool') start++;
  return { head: messages.slice(0, start), tail: messages.slice(start) };
}

/** The session as plain text, for the summarizer (works with every provider, no tool schemas needed). */
export function transcript(messages: Message[], maxChars: number): string {
  const lines: string[] = [];
  for (const m of messages) {
    if (m.role === 'user') {
      // Only the names of attachments: images never go into the summary request.
      lines.push(`${m.synthetic ? 'NOTE' : 'USER'}: ${m.content}${m.images?.length ? ` [${describeImages(m.images)} attached]` : ''}`);
    } else if (m.role === 'assistant') {
      if (m.content) lines.push(`ASSISTANT: ${m.content}`);
      for (const call of m.toolCalls ?? []) {
        lines.push(`  -> ${call.name} ${truncateMiddle(JSON.stringify(call.args), 300, 0.7)}`);
      }
    } else {
      lines.push(`  <- ${m.name}${m.isError ? ' (error)' : ''}: ${truncateMiddle(m.content, 700, 0.5)}`);
    }
  }
  return truncateMiddle(lines.join('\n'), maxChars, 0.3);
}

export const SUMMARY_SYSTEM =
  'You condense coding-agent sessions into a handoff summary so the work can continue without the transcript. Be accurate and specific; never invent details.';

export const SUMMARY_INSTRUCTIONS = `Summarize the session above for the agent that will continue it. Cover:
1. The user's goals and every explicit requirement, preference or constraint.
2. Key decisions made and why.
3. Files created or changed (paths) and what changed in each.
4. Current state: what works, what is broken, errors seen, and the exact commands used to build, run or test.
5. What remains to be done, in order.
Be specific (paths, names, commands, versions). Plain text, under 500 words.`;

/** Mechanical fallback when no model is available to summarize. */
export function fallbackSummary(messages: Message[]): string {
  const requests = messages
    .filter((m) => m.role === 'user' && !m.synthetic)
    .map((m) => `- ${truncateMiddle(m.content, 300)}${m.role === 'user' && m.images?.length ? ` [${describeImages(m.images)} attached]` : ''}`);
  const touched = new Set<string>();
  for (const m of messages) {
    if (m.role !== 'assistant') continue;
    for (const c of m.toolCalls ?? []) {
      if (['write_file', 'edit_file'].includes(c.name) && typeof c.args.path === 'string') touched.add(c.args.path);
    }
  }
  const lastReply = [...messages].reverse().find((m) => m.role === 'assistant' && m.content)?.content ?? '';
  return [
    'User requests so far:',
    ...requests,
    touched.size ? `Files changed: ${[...touched].join(', ')}` : 'No files changed yet.',
    lastReply ? `Last assistant message: ${truncateMiddle(lastReply, 600)}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function compactionMessage(summary: string, latestRequest: string | undefined): string {
  return [
    '[Earlier conversation was compacted to save context. Summary of the session so far:]',
    summary.trim(),
    latestRequest ? `\n[The user's most recent request, verbatim:]\n${latestRequest}` : '',
    '\nContinue from where you left off. File contents you read earlier are no longer in context: re-read files before editing them.',
  ]
    .filter(Boolean)
    .join('\n');
}
