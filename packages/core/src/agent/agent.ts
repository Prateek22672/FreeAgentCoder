import { hideSecrets, writesHiddenSecret, SECRET_MARKER } from '../util/secrets';
import { ProviderError } from '../providers/errors';
import { AllProvidersFailedError, ContextTooLargeError, estimateRequestTokens, type ModelRouter } from '../providers/router';
import { validateArgs } from '../tools/schema';
import { cascadeNote } from '../tools/css-layers';
import { importsNote } from '../tools/imports';
import { fieldsNote } from '../util/fields';
import { isStyleFile } from '../util/styleKeep';
import { addMissingEnvKeys, keysLine } from '../util/envKeys';
import { sendsLinkNote } from '../util/sendsLink';
import { kitNote } from '../tools/kit-misuse';
import {
  isPrepared,
  kindOf,
  toolError,
  toSchema,
  type PreparedCall,
  type Tool,
  type ToolContext,
  type ToolResult,
} from '../tools/types';
import { describeImages, normalizeImage } from '../providers/images';
import type { AssistantMessage, ImagePart, Message, Todo, ToolCall, ToolSchema, Usage, UserMessage } from '../types';
import { cleanModelText, estimateTokens, hasBrokenCalls, truncateMiddle } from '../util/text';
import { displayPath, type Workspace } from '../workspace/types';
import {
  compactionMessage,
  dropEchoes,
  fallbackSummary,
  foldEarlierTurns,
  IMAGES_REMOVED_NOTE,
  microCompact,
  splitTail,
  startFresh,
  SUMMARY_INSTRUCTIONS,
  SUMMARY_SYSTEM,
  transcript,
} from './context';
import { PermissionPolicy, type ApprovalDecision, type ApprovalRequest } from './permissions';
import { CheckpointStore, FileReadTracker, type UndoResult } from './state';
import { extractTextToolCalls } from './textcalls';
import { NOT_READ_AGAIN, requestView, timesToldInView, wholeReadInView, type ReadKeep } from './view';
import { contractNote } from './contract';
import { fakeToolOutput, NUDGE_FAKE_OUTPUT, withoutFakeOutput } from './honesty';

export interface AgentOptions {
  router: ModelRouter;
  workspace: Workspace;
  tools: Tool[];
  /** Built once per session; never changed mid-session. */
  systemPrompt: string;
  permissions?: PermissionPolicy;
  /** Asks the user. Without it, anything that needs approval is declined. */
  approve?: (request: ApprovalRequest) => Promise<ApprovalDecision>;
  /** Model calls per user turn before pausing. Default 80. */
  maxSteps?: number;
  /** Compact the conversation beyond this many tokens. Default 60k. */
  maxContextTokens?: number;
  /** Tokens one user turn may use before it pauses for the user to say continue. 0 or unset: no limit. */
  maxTurnTokens?: number;
  /** Resume a saved conversation. */
  messages?: Message[];
  todos?: Todo[];
  /**
   * Asked when the model is about to end its turn. Return a message to send it
   * back to work (for example, required checks haven't passed), or nothing to
   * let it finish. Asked at most twice per turn. With `notice`, the user is told
   * in plain words why the reply they just read is not accepted. After those two, it is asked up to twice more with
   * `onlyBroken`, and only a review marked `broken` (the work does not open at all) is taken then.
   */
  reviewCompletion?: (message: AssistantMessage, options?: { onlyBroken?: boolean }) => CompletionReview | Promise<CompletionReview>;
  /**
   * Asked when a final answer leaves plan items open. True when the work itself shows they are done (files were
   * changed and a check passed after the last change): the items are then ticked here, with no further model call.
   * Without it, or when false, the model is asked to finish them or update the plan, which costs a whole request and
   * was mostly spent on ticking boxes ("My apologies! I have updated the plan…").
   */
  settlePlan?: (open: Todo[]) => boolean;
  /**
   * Asked after a tool changes files, with their absolute paths. What it returns
   * is added to the tool's result: an editor uses it to report the errors the
   * change introduced, so the model fixes them now rather than at the end.
   */
  afterEdit?: (paths: string[], signal: AbortSignal) => Promise<string | undefined>;
  /**
   * Asked before a file is written, with its full new content. A message refuses
   * the write (the model gets it as the tool's error); undefined lets it through.
   */
  guardWrite?: (absPath: string, content: string) => string | undefined;
  /** Asked before a command runs: a message refuses it (the model gets it as the tool's error). */
  guardCommand?: (command: string) => string | undefined;
  /** Asked before a file is read: a message refuses it (the model gets it as the tool's error). */
  guardRead?: (absPath: string) => string | undefined;
  /**
   * Whether this task changes a finished site, where patching on with edits that keep failing does more harm than
   * stopping: with no other model free, it stops (cause 'weak-edits') instead.
   */
  carefulEdits?: () => boolean;
  /**
   * The task's request in the person's own words (not the prompt with the editor's notes around it), for tools that
   * plan from it: create_project lays out a back office's parts from what was asked, not from the model's one line.
   */
  request?: () => string | undefined;
  /**
   * Everything the person has said in this chat, attachments included: what a fact on a page may come from
   * (create_project's words). Undefined when the host cannot read all of it, as with a picture attached.
   */
  said?: () => string | undefined;
}

/** `broken`: the work does not open at all (a page that throws as it loads), which is never left as it is. */
export type CompletionReview = string | { feedback: string; notice?: string; broken?: boolean } | undefined;

/** Send-backs a turn may have, and the extra ones only for work that does not open at all. */
const REVIEWS = 2;
const BROKEN_REVIEWS = 2;

export interface RunOptions {
  signal?: AbortSignal;
  /**
   * Images attached to this user message (e.g. screenshots). Vision models see
   * them; text-only models get a placeholder naming them.
   */
  images?: ImagePart[];
  /**
   * A new task unrelated to the conversation so far: earlier tool output is
   * blanked first (requests and replies stay), so it is not resent each step.
   */
  fresh?: boolean;
  /** Files whose current contents this message includes (ones the user mentioned): they count as read, so they can be edited without reading them again. */
  knownFiles?: string[];
  /** Only these tools are offered this turn (a quick task needs few). Default: all. */
  tools?: string[];
  /** How hard reasoning models think this turn. */
  effort?: 'low' | 'medium' | 'high';
  /**
   * Every step of this turn needs a strong model (a hard task): weak fallbacks go last, and a strong model that is
   * cooling down for a short while is waited for before one of them takes over. Steps after a repeated error get
   * this anyway.
   */
  strong?: boolean;
  /** A system prompt for this turn only, e.g. a short one for small talk. The conversation keeps the turn. */
  system?: string;
  /** Resend only this many earlier exchanges (user requests and what followed) this turn. Default: all. */
  history?: number;
  /**
   * How many whole reads stay in view this turn, and how much of them together. A new look for a whole site works across
   * all its pages: with the usual six files and 28K characters, older pages fell out and were read again and again (20 Dec).
   */
  keepReads?: ReadKeep;
  /**
   * When the task passes its time estimate (ms since the epoch): once, the agent is told to finish what works and
   * report what is left, instead of starting over. Commands that are running are not cut short.
   */
  timeCheckAt?: number;
  /** After this many reads and searches with nothing changed, the agent is told once to get on with the change. */
  focusAfterReads?: number;
  /** Lines of this request that stop being sent once create_project has set the project up (see UserMessage.setupLines). */
  setupLines?: Record<string, string[]>;
}

/** Said once when a task has read a lot and changed nothing. */
const FOCUS_CHECK =
  'You have read a lot and changed nothing yet. Stop exploring now. In one sentence say what you will change and why, then change it. If you truly cannot tell what the person wants without guessing, ask them one short question instead and stop.';
/**
 * Said when a finished app (create_project wrote it from tested files and its checks passed) is only being looked at.
 * The chatbot of 16 Dec, finished in its first step, spent 2M tokens and about 100 steps reading, starting and checking
 * it with nothing changed, carried on each time because a passing check counted as progress.
 */
const FINISHED_REPLY =
  'The app is finished: create_project wrote it from tested files, and its build and tests passed. Nothing in it needs reading, running or checking again: when you finish, FreeAgentCoder opens it, presses its buttons and, where it has sign-in, signs in with a test account itself. If the request asks for something the app does not have, change only that now. Otherwise reply now: what the app has, how to open it, and what the person must add (a key, for example). An app with sign-in: leave its dev server running in the background (npm run dev) for that check.';
/** Calls on a finished app with nothing changed before it is told to reply, and again at twice as many. */
const FINISHED_IDLE_AT = 5;
const LOOKING_TOOLS = new Set(['read_file', 'list_dir', 'glob', 'grep', 'search_code']);
const CHANGING_TOOLS = new Set(['edit_file', 'write_file', 'create_project', 'edit_document']);

/**
 * One plan step this many steps long is going round in circles: a tester's upgrade (22 Nov) sat on "Run build checks and
 * check_page in real browser to verify all features" for over 200 steps and seven Continues, restyling the page while
 * the real fault (a function never passed) stayed. Said once per step, over every Continue.
 */
export const STEP_CHECK_AT = 30;
export const stepCheck = (step: string) =>
  `Plan check: "${step}" has taken ${STEP_CHECK_AT} steps. Close it out now: run the one check that proves its main point works (for testing, use the app once, end to end), fix only what that check shows is broken, then mark the step done and give your report: what works, what does not yet, and why. Do not restyle, re-test what already passed, or start anything new.`;

/** Said once when a task passes its time estimate. */
export const TIME_CHECK =
  'Time check: this task has run past its estimate. Do not start anything new, and do not retry an approach that has already failed. Finish the change in progress, run the one check that proves it works, then end with what works, what is left, and exactly what blocks it (a missing credential, a decision only the user can make, or an error you could not fix and what you tried).';

export type AgentEvent =
  | { type: 'model'; ref: string; step: number }
  | { type: 'text'; delta: string }
  | { type: 'reasoning'; delta: string }
  | { type: 'tool_call_streaming'; name: string }
  /** Output streamed from a failed attempt should be discarded (a retry follows). */
  | { type: 'reset' }
  /** The finished assistant message for this step (text cleaned up). */
  | { type: 'assistant'; message: AssistantMessage }
  | { type: 'tool_start'; call: ToolCall; label: string }
  /** Emitted right before `approve()` is called, so UIs can pause spinners. */
  | { type: 'approval'; request: ApprovalRequest }
  | { type: 'tool_output'; callId: string; chunk: string }
  | { type: 'tool_end'; call: ToolCall; label: string; result: ToolResult; denied?: boolean }
  | { type: 'todos'; todos: Todo[] }
  | { type: 'notice'; message: string }
  | { type: 'compacted'; kind: 'micro' | 'summary'; before: number; after: number }
  | { type: 'usage'; usage: Usage; total: Usage }
  | { type: 'error'; message: string }
  | { type: 'done'; reason: 'completed' | 'max_steps' | 'budget' | 'aborted' | 'error'; steps: number; cause?: StopCause };

/**
 * Why a task stopped short, named where it stops: 523 stops in 30 days reached the admin as "unknown" because these
 * stops carried no cause (the owner, 7 Dec 2026). Errors: the same error again and again, the same call repeated, every
 * call failing, a context that stays full, a provider that failed with nothing left to try (`provider:<kind>`), or
 * something else that broke. Pauses at the token limit: going round in circles, no change landed lately, or the
 * hard ceiling reached while still landing changes.
 */
export type StopCause =
  | 'same-error'
  | 'repeat-call'
  | 'all-failing'
  | 'context-full'
  | 'weak-edits'
  | `provider:${string}`
  | 'agent-error'
  | 'looping'
  | 'no-progress'
  | 'ceiling';

/** The cause of a step that threw: every model failed or none is set up, one provider's error, too big, or a bug. */
export function errorCause(err: unknown): StopCause {
  if (err instanceof AllProvidersFailedError) return err.failures.length ? 'provider:all-failed' : 'provider:no-model';
  if (err instanceof ProviderError) return `provider:${err.kind.replace(/_/g, '-')}`;
  if (err instanceof ContextTooLargeError) return 'context-full';
  return 'agent-error';
}

const NUDGE_ACT =
  "You described your next step but didn't call a tool. Do it now by calling the right tool. If the task is actually finished, reply with a brief summary of what you did instead.";
const NUDGE_PLAN =
  'You wrote a plan but did not start it, and nothing has been done yet. Do the work now: call the tool for the first step (run_command to create or install, write_file for the first file) and keep going until it is built and checked. Do not write the plan again, and do not ask the user to do any of it.';
const NUDGE_MARKUP =
  'Your last reply had tool-call text written into it instead of a tool call, so nothing ran. Call the tool through the tool interface (not as text), or if the task is finished, give a short summary.';
const NUDGE_EMPTY =
  'Your last reply was empty. Continue the task using the tools, or if it is complete, give a brief summary of what you did.';
const NUDGE_CUT_OFF =
  'Your reply was cut off by the output limit. Be concise: one step at a time and short explanations. Write a large file in parts: the first part with write_file, then the rest with edit_file.';
/** Said when a task set up to read and answer is asked to write or run something (see execute). */
export const READ_ONLY_STOP =
  'I read this as a question, so I only looked and changed no files. Say **build it** and I will create the files, run them and check them, instead of writing the code here.';
const NUDGE_REPEAT =
  "You've made the same tool call three times in a row and got the same result. Repeating it won't help: try a different approach, or tell the user what's blocking you.";

const MAX_RESULT_CHARS = 30_000;
/** Nudges in a row without progress, before the reply is accepted as it is. */
const MAX_NUDGES = 3;
/** The same calls this many times in a row: warned at the first number, stopped at the second. */
const REPEAT_WARN = 3;
const REPEAT_STOP = 5;
/** The same error, however many steps apart: diagnosis on a strong model at the first number, a stop at the second. */
/** For the second opinion on a repeated error: a short, concrete diagnosis from a model that has not been going round in circles. */
const SECOND_OPINION_SYSTEM =
  'You are a senior engineer giving a second opinion to a coding agent that keeps hitting the same error. You see only the brief below, not the project. Reply in at most 120 words, in three numbered lines: 1. the most likely root cause, in one sentence; 2. the fix: which file and what to change, concretely; 3. what not to try again. If the brief is not enough to tell, say which one file or command to look at first and why.';
const SAME_ERROR_DIAGNOSE = 2;
const SAME_ERROR_STOP = 5;
/** Steps sent to a strong model after an error repeats. */
const STRONG_STEPS = 2;
/**
 * Past the task token limit, a task that changed files or ran something successfully this recently runs on, one more
 * limit at a time, up to this multiple: only a task that has stopped landing changes, or is going round in circles,
 * pauses (the owner, 27 Oct and again 28 Nov: a tuition app paused at 1M while it was still fixing its build, and was
 * continued by hand three times).
 */
const PROGRESS_WINDOW = 3;
const BUDGET_STRETCH = 4;
const PROGRESS_TOOLS = new Set(['write_file', 'edit_file', 'run_command', 'edit_document']);
/** Tools that write a project's files in one call: progress like a write. */
const BUILDING_TOOLS = new Set(['create_project', 'add_records', 'add_resource', 'add_design', 'add_motion', 'apply_look', 'add_shop_desk', 'make_zip']);
/** Checks: progress when they pass. */
const CHECKING_TOOLS = new Set(['check_page', 'test_app', 'diagnose']);

/**
 * Whether a call moved the task on, for the token limit: a change landed, a generator wrote files, or a check passed.
 * Checking its own work used to read as being stuck (the quality plan, 7 Dec 2026): a build checking its pages and
 * build at the end paused at the limit and was reported as "token-limit", when it was finishing. A check that found
 * problems, or a diagnose that did not run again because nothing changed, is not progress.
 */
export function movesOn(name: string, result: { isError?: boolean; summary?: string }): boolean {
  if (result.isError) return false;
  // A look answered without looking (a finished app's unchanged screens) did nothing.
  if (result.summary?.startsWith('not needed')) return false;
  if (PROGRESS_TOOLS.has(name) || BUILDING_TOOLS.has(name)) return true;
  if (!CHECKING_TOOLS.has(name)) return false;
  // diagnose never fails as a call: its summary says what it found.
  return name !== 'diagnose' || result.summary === 'no problems';
}

/**
 * movesOn for one turn, with a check counted once a page: the same page passing again with nothing changed in between
 * says nothing new. The pet salon (8 Dec) checked /appointments again and again between reads, each "no errors"; with
 * every pass counted it would have run on to the stretch limit instead of pausing.
 */
export function progressCounter(): (call: { name: string; args: Record<string, unknown> }, result: { isError?: boolean; summary?: string }) => boolean {
  const passed = new Set<string>();
  return (call, result) => {
    if (!movesOn(call.name, result)) return false;
    if (!CHECKING_TOOLS.has(call.name)) {
      passed.clear();
      return true;
    }
    const target = String(call.args.url ?? call.args.path ?? '').trim().replace(/\/+$/, '');
    const key = `${call.name} ${target}`;
    if (passed.has(key)) return false;
    passed.add(key);
    return true;
  };
}
/**
 * Edits that do not go in, model by model. A model that failed WEAK_SWITCH of the last WEAK_WINDOW edits is set aside
 * for a while when another can answer; on a finished site with none free, the task stops at WEAK_STOP. 20 Dec: a
 * restyle went on for an hour on a model whose edits kept missing, and it wrote a site's stylesheet again whole nine
 * times, each time with less in it.
 */
const WEAK_WINDOW = 6;
const WEAK_SWITCH = 3;
const WEAK_STOP = 4;
/** Times a turn a model is set aside for its edits, and for how long. */
const WEAK_SWITCHES = 2;
const WEAK_REST_MS = 10 * 60_000;
const EDIT_TOOLS = new Set(['edit_file', 'write_file']);

/** How many of the last WEAK_WINDOW edits this model made failed. */
export function failedEdits(log: readonly { ref: string; failed: boolean }[], ref: string): number {
  return log.slice(-WEAK_WINDOW).filter((e) => e.ref === ref && e.failed).length;
}

/** Steps in a row where every call failed: guidance at the first, a stop at the second. */
const FAILED_STEPS_GUIDE = 3;
const FAILED_STEPS_STOP = 6;
/** How often an open plan is shown again, in steps. */
const PLAN_REMINDER_EVERY = 8;
/** How many times a turn the plan reminder may ask for finished steps to be marked. */
const PLAN_NUDGES = 3;
/**
 * Old tool output and file bodies are blanked once the conversation passes
 * this size, well before it nears a model's limit: every step resends the
 * whole conversation, so bulk nobody reads again is paid for on every step.
 */
const TRIM_OLD_BULK_AT = 18_000;
/** Growth, in tokens, before old output is masked again. */
const MASK_AGAIN_AFTER = 9_000;
/** Tool results kept whole when masking. */
const KEEP_RECENT_TOOLS = 4;
/** History size above which a new, unrelated task starts with earlier output blanked. */
const FRESH_START_AT = 8_000;
/** Request size (the setup is about 8K of it) above which the turns before the last fold into one note when a new turn starts. */
const FOLD_TURNS_AT = 20_000;
/** Summaries in one turn that still left the conversation at its limit, before the turn is stopped. */
const MAX_FUTILE_SUMMARIES = 2;

/**
 * Thrown when the models that can answer are too small for the task: the
 * conversation is at its limit again straight after being summarized, so
 * every further step would summarize, forget, and re-read the same files.
 */
export function tooSmallMessage(limit: number): string {
  return `The models available right now are too small for this task: they take about ${Math.round(limit / 100) / 10}K tokens per request, and the work does not fit in that even after summarizing it. Stopped rather than going round in circles.`;
}

/** Did the reply end by announcing an action instead of doing it? ("Let me create the file:") */
export function announcesAction(text: string): boolean {
  const last = text.trim().split('\n').filter((l) => l.trim()).pop()?.trim() ?? '';
  if (!last || last.endsWith('?') || /let me know/i.test(last)) return false;
  if (/:\s*$/.test(last)) return true;
  return /\b(let me|i[’']ll|i will|i am going to|i[’']m going to|now i[’']ll|next,? i[’']ll)\b[^.?!]*[.:]?\s*$/i.test(last);
}

/**
 * Did the reply lay out a plan of work instead of starting it? ("Here's my plan:
 * 1. Create the project 2. Install Tailwind…"). A real task ended right there,
 * as "Done" with nothing built. Checked only before anything has been done.
 */
export function announcesPlan(text: string): boolean {
  const body = text.trim();
  if (!body || body.endsWith('?')) return false;
  const items = body.split('\n').filter((l) => /^\s*(?:\d+[.)]|[-*•])\s+\S/.test(l)).length;
  const intent = /\b(?:here(?:'|’)?s|this is)\s+(?:my|the)\s+(?:updated\s+|revised\s+)?plan\b|\bmy plan\b|\bi(?:'|’)ll\b|\bi will\b|\bi(?:'|’)m going to\b|\bnext,? i\b|\bsteps? (?:i|we) (?:will|ll)\b/i.test(body);
  return items >= 2 && intent;
}

/**
 * What an error is, without what changes between attempts (line numbers,
 * values, paths), so the same mistake is recognised when it comes back after
 * other steps. For command output it is the exception line, last in a traceback.
 */
export function errorSignature(tool: string, content: string): string {
  const lines = content.split('\n').map((l) => l.trim()).filter(Boolean);
  // File tools quote the file after their message: "return res.status(400).json({ error: … })" from a quoted line made
  // eight different failed edits "the same error", and the task stopped.
  if (FILE_TOOLS.has(tool)) return `${tool}: ${normalSignature(lines[0] ?? '')}`;
  // A page check's script failing is its mistake. Five checks that failed for five reasons (a missing helper, a text
  // that never appeared, a 404) all began with the same "Quality (…):" heading, and stopped a task as one repeat.
  const threw = lines.find((l) => /^Your script threw:/.test(l));
  if (threw) return `${tool}: ${normalSignature(threw)}`;
  // A compiler's coded error ("error TS6133:", "error CS0103:") is the mistake; every failed `npm run build`
  // starts with the same "> app@0.0.0 build" echo, which made each different build error look like a repeat.
  const coded = lines.find((l) => /\berror\s+[A-Z]{1,4}\d{2,5}\b/.test(l));
  const named = coded ?? [...lines].reverse().find((l) => /^[\w.]*(Error|Exception)\b|\berror(\[\w+\])?:|^(?:✘\s*)?\[ERROR\]|^ERROR\b/i.test(l));
  // Headings ("Warnings:", "Quality (fix when it is your page):") are the same in every report, never the mistake.
  const line = named ?? lines.find((l) => !/^exit\b|^>\s|^Loaded \S+ in a browser\b|^npm (?:ERR!|error) (?:code|path|errno|command|A complete log)|^[^:]{0,60}:$/i.test(l)) ?? lines[0] ?? '';
  return `${tool}: ${normalSignature(line)}`;
}

const FILE_TOOLS = new Set(['edit_file', 'write_file', 'read_file', 'list_dir', 'glob', 'grep']);

/** How the answer to a write or edit sent without its text starts. */
const NO_TEXT_SENT = 'Not done: no text was sent.';
/**
 * A call's own arguments wrong (a missing field, the text left out): its answer says how to call it, and a second opinion
 * on its "cause" from another model only cost a request (22 Nov: given twice for write_file without content).
 */
const ARGS_MISTAKE = /^\w+: (?:Invalid arguments for|Not done: no text was sent|Give new_string)/;

function normalSignature(line: string): string {
  return line
    .replace(/(["'`]).*?\1/g, '…')
    .replace(/[A-Za-z]:[\\/]\S*|(?:\/[\w.-]+){2,}|[\w.-]+(?:\/[\w.-]+)+\.\w+(?:\(\d+,\d+\))?/g, '<path>')
    // Error codes stay (TS6133 is not TS2322); counts, lines and values do not.
    .replace(/\b([A-Z]{1,4}\d{2,5})\b|\d+/g, (match, code: string | undefined) => code ?? '#')
    .replace(/\s+/g, ' ')
    .slice(0, 160);
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export class Agent {
  readonly workspace: Workspace;
  readonly router: ModelRouter;
  readonly permissions: PermissionPolicy;
  readonly systemPrompt: string;
  messages: Message[];
  todos: Todo[];
  /** The plan step in progress and how many steps it has taken, over every Continue (see STEP_CHECK). */
  private stepOnTodo?: { content: string; steps: number };
  private readonly stepChecked = new Set<string>();
  /**
   * A finished app with nothing changed in it since, over every Continue. On 16 Dec a pet salon came finished, paused
   * for tokens while being checked, and on Continue the count started again from nothing: it hunted for 2.3M tokens.
   */
  private finishedUnchanged = false;
  /** What create_project said the finished app has, for the reply FreeAgentCoder writes itself (finishedReplyFrom). */
  private finishedWords = '';
  usage: Usage = { inputTokens: 0, outputTokens: 0 };
  /** Tokens one user turn may use before it pauses. Settable between turns. */
  maxTurnTokens: number;

  private readonly toolMap: Map<string, Tool>;
  private readonly schemas: ToolSchema[];
  private readonly files = new FileReadTracker();
  private readonly checkpoints = new CheckpointStore();
  private approve?: AgentOptions['approve'];
  private running = false;
  /** Notes the person sent while it worked, read at the start of its next step. */
  private steering: string[] = [];
  /** Reported input tokens over estimated ones, so the estimate tracks the real tokenizer. */
  private calibration = 1;
  /** Context size right after the last masking, so masking happens in batches, not on every step. */
  private maskedAt = 0;
  /** The plan as it stood at the last reminder, to tell a plan nobody updates from one that moves. */
  private planAtReminder = '';
  /** Long texts the model sent in its calls (file contents, edit texts), by tool, field and length, the newest 60. */
  private readonly sentTexts = new Map<string, string>();
  /** How many times this turn the plan reminder asked for steps to be marked (at most PLAN_NUDGES). */
  private planNudgesThisTurn = 0;
  /** This step asked a read-only task to write or run something: the turn ends after it (see READ_ONLY_STOP). */
  private misreadAsReadOnly = false;
  /** Keys written to a .env.example by code (handOverKeys), and how long the conversation was then. */
  private envAdded: { file: string; keys: string[]; at: number }[] = [];
  /** The tools and reasoning effort of the turn being run. */
  private turnSchemas: ToolSchema[];
  private turnEffort?: RunOptions['effort'];
  private turnStrong = false;
  private turnSystem?: string;
  private turnHistory?: number;
  private turnKeepReads?: ReadKeep;

  constructor(private readonly opts: AgentOptions) {
    this.workspace = opts.workspace;
    this.router = opts.router;
    this.permissions = opts.permissions ?? new PermissionPolicy('ask');
    this.systemPrompt = opts.systemPrompt;
    this.messages = opts.messages ? [...opts.messages] : [];
    this.todos = opts.todos ? [...opts.todos] : [];
    this.approve = opts.approve;
    this.maxTurnTokens = opts.maxTurnTokens ?? 0;
    this.toolMap = new Map(opts.tools.map((t) => [t.name, t]));
    this.schemas = opts.tools.map(toSchema);
    this.turnSchemas = this.schemas;
  }

  get isRunning(): boolean {
    return this.running;
  }

  get canUndo(): boolean {
    return this.checkpoints.canUndo;
  }

  setApprover(approve: AgentOptions['approve']): void {
    this.approve = approve;
  }

  /** Estimated size of the next request, in tokens. */
  contextTokens(): number {
    return Math.ceil(this.rawTokens() * this.calibration);
  }

  /** The estimate before calibration: characters over 3.5, of what is actually sent. */
  private rawTokens(): number {
    return estimateRequestTokens(this.systemPrompt, requestView(this.messages, this.turnKeepReads), this.turnSchemas);
  }

  /**
   * What fills the context, as the panel's meter shows it on hover (master plan §5.2 #2): the instructions, the tool
   * definitions, the conversation (requests, replies and calls) and the tool results, scaled to contextTokens().
   */
  contextParts(): { instructions: number; tools: number; chat: number; results: number } {
    const view = requestView(this.messages, this.turnKeepReads);
    const size = (text: string) => estimateTokens(text);
    const instructions = size(this.turnSystem ?? this.systemPrompt);
    const tools = size(JSON.stringify(this.turnSchemas));
    let chat = 0;
    let results = 0;
    for (const m of view) {
      if (m.role === 'tool') results += size(m.content);
      else chat += size(m.content) + (m.role === 'assistant' && m.toolCalls?.length ? size(JSON.stringify(m.toolCalls)) : 0);
    }
    const total = instructions + tools + chat + results || 1;
    const scale = this.contextTokens() / total;
    return { instructions: Math.round(instructions * scale), tools: Math.round(tools * scale), chat: Math.round(chat * scale), results: Math.round(results * scale) };
  }

  contextLimit(): number {
    const configured = this.opts.maxContextTokens ?? 60_000;
    return Math.max(4_000, Math.min(configured, Math.floor(this.router.largestBudget() * 0.85)));
  }

  /** Run one user turn. Consume the events to drive a UI. */
  async *run(input: string, options: RunOptions = {}): AsyncGenerator<AgentEvent> {
    if (this.running) throw new Error('The agent is already working on something.');
    this.running = true;
    const only = options.tools ? new Set(options.tools) : undefined;
    this.turnSchemas = only ? this.schemas.filter((t) => only.has(t.name)) : this.schemas;
    this.turnEffort = options.effort;
    this.turnStrong = !!options.strong;
    this.turnSystem = options.system;
    this.turnHistory = options.history;
    this.turnKeepReads = options.keepReads;
    try {
      if (this.messages.length) {
        const before = this.contextTokens();
        // Earlier turns fold into one note once they cost real tokens on every step: all of them for a new topic, all
        // but the last for a follow-up ("continue", "the css did not apply"), which carries on the last turn.
        const folded = before > FOLD_TURNS_AT ? foldEarlierTurns(this.messages, options.fresh ? 0 : 1) : 0;
        if (folded > 0) {
          dropEchoes(this.messages);
          if (options.fresh) this.files.clear();
          else this.files.keepOnly(this.filesInView());
          this.maskedAt = this.contextTokens();
          yield { type: 'compacted', kind: 'micro', before, after: this.maskedAt };
        } else if (options.fresh && before > FRESH_START_AT) {
          // Small histories cost little and may hold what the next request refers to.
          const saved = startFresh(this.messages);
          if (saved > 0) {
            this.files.clear();
            this.maskedAt = this.contextTokens();
            yield { type: 'compacted', kind: 'micro', before, after: this.maskedAt };
          }
        }
      }
      if (options.knownFiles?.length) await this.trustFiles(options.knownFiles);
      yield* this.loop(input, options.signal ?? new AbortController().signal, options.images, options.timeCheckAt, options.focusAfterReads, options.setupLines);
    } finally {
      this.running = false;
      this.turnSchemas = this.schemas;
      this.turnEffort = undefined;
      this.turnStrong = false;
      this.turnSystem = undefined;
      this.turnHistory = undefined;
      this.turnKeepReads = undefined;
    }
  }

  /**
   * A note from the person while the task runs ("use Postgres, not Mongo", "skip the tests for now"): read at the start
   * of the next step, and before the task may finish, without stopping it. Returns false when no task is running.
   */
  steer(text: string): boolean {
    if (!this.running || !text.trim()) return false;
    this.steering.push(text.trim());
    return true;
  }

  /** Notes not read yet (the task ended first), for the host to send as the next message. */
  unreadSteering(): string[] {
    return this.steering.splice(0);
  }

  /** The waiting notes, as the person's own words in the conversation: kept, not a passing nudge. */
  private *takeSteering(): Generator<AgentEvent> {
    const notes = this.steering.splice(0);
    this.messages.push({
      role: 'user',
      content: `${notes.length === 1 ? 'A note' : 'Notes'} from me while you work, to take into account from now on:\n${notes.map((n) => `- ${n}`).join('\n')}`,
    });
    yield { type: 'notice', message: `Your note${notes.length === 1 ? '' : 's'} reached the agent: it reads ${notes.length === 1 ? 'it' : 'them'} before its next step.` };
  }

  /**
   * Keys the person has to set that no final reply has told them about yet: in a .env.example the model wrote, or one
   * code wrote (handOverKeys). Keys already given a value in the .env beside it are not owed.
   */
  private async keysToAdd(): Promise<{ file: string; keys: string[] } | undefined> {
    // A reply a check sent back is followed by the app's own message: it is not the one the person was left with.
    const told = (from: number) =>
      this.messages.slice(from).some((m, at, all) => m.role === 'assistant' && !m.toolCalls?.length && !!m.content && /\.env\b/i.test(m.content) && !(all[at + 1]?.role === 'user' && (all[at + 1] as UserMessage).synthetic));
    const owed = new Map<string, Set<string>>();
    const owe = (file: string, keys: string[]) => keys.forEach((key) => (owed.get(file) ?? owed.set(file, new Set()).get(file)!).add(key));
    let written: { file: string; at: number } | undefined;
    this.messages.forEach((m, at) => {
      for (const call of m.role === 'assistant' ? (m.toolCalls ?? []) : []) {
        const path = typeof call.args.path === 'string' ? call.args.path : '';
        if ((call.name === 'write_file' || call.name === 'edit_file') && /(^|[\\/])\.env\.example$/.test(path)) written = { file: path, at };
      }
    });
    if (written && !told(written.at)) {
      const text = await this.workspace.readFile(this.workspace.resolve(written.file)).catch(() => '');
      owe(written.file, [...text.matchAll(/^\s*([A-Z][A-Z0-9_]*)\s*=/gm)].map((match) => match[1]!));
    }
    for (const added of this.envAdded) {
      if (!told(added.at)) owe(added.file, added.keys);
    }
    for (const [file, keys] of owed) {
      const env = await this.workspace.readFile(this.workspace.resolve(file.replace(/\.example$/, ''))).catch(() => '');
      for (const match of env.matchAll(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(\S.*)$/gm)) keys.delete(match[1]!);
      if (!keys.size) owed.delete(file);
    }
    const [first] = owed.keys();
    return first ? { file: first, keys: [...owed.values()].flatMap((keys) => [...keys]).slice(0, 8) } : undefined;
  }

  /** Keys the written code reads, put in .env.example by code (addMissingEnvKeys), with a short note for the model. */
  private async handOverKeys(paths: string[]): Promise<string | undefined> {
    const added = await addMissingEnvKeys(this.workspace, paths);
    for (const a of added) this.envAdded.push({ file: a.file, keys: a.keys, at: this.messages.length });
    return added.length
      ? added
          .map((a) => `${a.readBy} reads ${a.keys.join(', ')}, so FreeAgentCoder added ${a.keys.length === 1 ? 'it' : 'them'} to ${a.file} with empty values. Keep the real values out of the code; the person is told at the end which keys to fill in.`)
          .join('\n')
      : undefined;
  }

  /** The latest failed tool result among the last few: a build or type error a read can go straight to. */
  private recentFailure(): string | undefined {
    let seen = 0;
    for (let i = this.messages.length - 1; i >= 0 && seen < 4; i--) {
      const m = this.messages[i]!;
      if (m.role === 'user' && !m.synthetic) return undefined;
      if (m.role !== 'tool') continue;
      seen++;
      if (m.isError) return m.content.slice(0, 20_000);
    }
    return undefined;
  }

  /** Each tool's parameters and their types: for calls a model wrote as XML text (textcalls.ts). */
  private paramTypes(): Map<string, Record<string, string>> {
    return new Map(
      this.turnSchemas.map((t) => [
        t.name,
        Object.fromEntries(Object.entries((t.parameters as { properties?: Record<string, { type?: string }> }).properties ?? {}).map(([k, v]) => [k, v.type ?? 'string'])),
      ]),
    );
  }

  /** What the tools really returned since the person's latest request: what a reply may quote. */
  private turnToolText(): string {
    let start = this.messages.length;
    while (start > 0 && !(this.messages[start - 1]!.role === 'user' && !(this.messages[start - 1] as UserMessage).synthetic)) start--;
    return this.messages
      .slice(start)
      .flatMap((m) => (m.role === 'tool' ? [m.content] : []))
      .join('\n');
  }

  private async *loop(
    input: string,
    signal: AbortSignal,
    images?: ImagePart[],
    timeCheckAt?: number,
    focusAfterReads?: number,
    setupLines?: Record<string, string[]>,
  ): AsyncGenerator<AgentEvent> {
    this.checkpoints.beginTurn();
    this.planNudgesThisTurn = 0;
    const request: UserMessage = { role: 'user', content: input };
    if (images?.length) request.images = images.map(normalizeImage);
    if (setupLines && Object.keys(setupLines).length) request.setupLines = setupLines;
    this.messages.push(request);
    const maxSteps = this.opts.maxSteps ?? 80;
    const usedAtStart = this.usage.inputTokens + this.usage.outputTokens;
    let nudges = 0;
    let reviews = 0;
    let brokenReviews = 0;
    let lastKey = '';
    let repeats = 0;
    let failedSteps = 0;
    let planChecked = false;
    let planNudged = false;
    let fakeNudged = false;
    let forcedCompaction = false;
    let futile = 0;
    const errorsSeen = new Map<string, number>();
    /** Per error: the calls that hit it and what came back, newest last (for the second opinion's brief). */
    const errorTries = new Map<string, { call: string; result: string }[]>();
    let strongSteps = 0;
    /** This turn's edits, newest last, with the model that made each: see failedEdits. */
    let editLog: { ref: string; failed: boolean }[] = [];
    let weakSwitches = 0;
    let answeredBy = '';
    /** Limits run past so far: each one granted only while the task is still landing changes. */
    let stretches = 0;
    /** The last step that changed a file or ran a command successfully. */
    let lastProgress = 0;
    const moved = progressCounter();
    let timeChecked = false;
    /** Reads and searches so far in a task that has changed nothing; undefined once something changed or it was told. */
    let looked: number | undefined = focusAfterReads === undefined ? undefined : 0;
    // Calls since a finished app was written with nothing changed in it; undefined when there is none, or once changed.
    let finishedIdle: number | undefined = this.finishedUnchanged ? 0 : undefined;
    let finishedTold = 0;

    for (let step = 1; ; step++) {
      if (step > maxSteps) {
        yield { type: 'done', reason: 'max_steps', steps: maxSteps };
        return;
      }
      if (signal.aborted) {
        yield { type: 'done', reason: 'aborted', steps: step - 1 };
        return;
      }
      const used = this.usage.inputTokens + this.usage.outputTokens - usedAtStart;
      if (this.maxTurnTokens > 0 && used >= this.maxTurnTokens * (1 + stretches)) {
        // A task still landing changes runs on one limit at a time, up to a hard ceiling; one going round in circles stops here.
        // The same error three times is a circle (twice is a slip it has already had a second opinion on).
        const looping = [...errorsSeen.values()].some((n) => n > SAME_ERROR_DIAGNOSE);
        if (stretches < BUDGET_STRETCH - 1 && lastProgress > 0 && step - lastProgress <= PROGRESS_WINDOW && !looping) {
          stretches++;
          yield {
            type: 'notice',
            message:
              stretches === 1
                ? `This task has used ${Math.round(used / 1000)}K tokens and is still making progress, so it carries on by itself (it stops only if it gets stuck, or at ${Math.round((this.maxTurnTokens * BUDGET_STRETCH) / 1000)}K).`
                : `Still making progress at ${Math.round(used / 1000)}K tokens, so it carries on.`,
          };
        } else {
          const cause: StopCause = looping ? 'looping' : stretches >= BUDGET_STRETCH - 1 ? 'ceiling' : 'no-progress';
          yield { type: 'done', reason: 'budget', steps: step - 1, cause };
          return;
        }
      }
      if (this.steering.length) yield* this.takeSteering();
      if (timeCheckAt !== undefined && !timeChecked && step > 1 && Date.now() >= timeCheckAt) {
        timeChecked = true;
        this.messages.push({ role: 'user', content: TIME_CHECK, synthetic: true });
        yield { type: 'notice', message: 'This task has run past its time estimate, so the agent was told to finish what works and say what is left.' };
      }
      // A plan step that has gone on and on: told once to close it out.
      const doingNow = this.todos.find((t) => t.status === 'in_progress')?.content;
      if (doingNow) {
        this.stepOnTodo = this.stepOnTodo?.content === doingNow ? { content: doingNow, steps: this.stepOnTodo.steps + 1 } : { content: doingNow, steps: 1 };
        if (this.stepOnTodo.steps >= STEP_CHECK_AT && !this.stepChecked.has(doingNow)) {
          this.stepChecked.add(doingNow);
          this.messages.push({ role: 'user', content: stepCheck(doingNow), synthetic: true });
          yield { type: 'notice', message: `One step of the plan had taken ${STEP_CHECK_AT} steps, so the agent was told to close it out and report what works.` };
        }
      }
      // Told twice and still only looking: a model that does not take the hint (16 Dec, NVIDIA's model while Gemini's free
      // quota was used up: told twice, then 500K tokens of reads and checks, twice) is not let run on; the app is the
      // tested one, so FreeAgentCoder says what it has and ends the task itself.
      if (finishedIdle !== undefined && finishedTold >= 2 && finishedIdle >= FINISHED_IDLE_AT * 3) {
        const message: AssistantMessage = { role: 'assistant', content: finishedReplyFrom(this.finishedWords) };
        this.messages.push(message);
        yield { type: 'notice', message: 'The app came finished and nothing in it changed after two reminders, so FreeAgentCoder ended the task itself instead of letting it keep checking.' };
        yield { type: 'text', delta: message.content };
        yield { type: 'assistant', message };
        yield { type: 'done', reason: 'completed', steps: step - 1 };
        return;
      }
      if (finishedIdle !== undefined && finishedTold < 2 && finishedIdle >= FINISHED_IDLE_AT * (finishedTold + 1)) {
        finishedTold++;
        looked = undefined;
        this.messages.push({ role: 'user', content: FINISHED_REPLY, synthetic: true });
        yield { type: 'notice', message: 'The app came finished and nothing in it has changed, so the agent was told to reply instead of checking it again.' };
      }
      if (looked !== undefined && looked >= focusAfterReads!) {
        looked = undefined;
        this.messages.push({ role: 'user', content: FOCUS_CHECK, synthetic: true });
        yield { type: 'notice', message: 'The agent had read a lot and changed nothing yet, so it was told to stop exploring and make the change.' };
      }
      if (yield* this.manageContext(signal)) {
        // Summarized, and still at the limit: nothing more can be dropped.
        if (++futile >= MAX_FUTILE_SUMMARIES) {
          yield { type: 'error', message: tooSmallMessage(this.contextLimit()) };
          yield { type: 'done', reason: 'error', steps: step - 1, cause: 'context-full' };
          return;
        }
      }
      const requestSize = this.contextTokens();
      const rawSize = this.rawTokens();

      let message: AssistantMessage;
      let partial = '';
      let reported = false;
      try {
        const escalated = strongSteps > 0;
        const strong = escalated || this.turnStrong;
        if (strongSteps > 0) strongSteps--;
        // Hard thinking where it pays: the plan (the first step), the step after something failed, and a repeat handed
        // to a stronger model. A read or an edit already decided thinks at medium: a hard task thought hard on every one
        // of 135 steps, slowly (the owner, 22 Nov: "token pauses and overthinking are what cause more time").
        const lastTool = [...this.messages].reverse().find((m) => m.role === 'tool' || m.role === 'assistant');
        const justFailed = lastTool?.role === 'tool' && !!(lastTool as { isError?: boolean }).isError;
        const effort: RunOptions['effort'] = escalated || ((strong || this.turnEffort === 'high') && (step === 1 || justFailed)) ? 'high' : strong || this.turnEffort === 'high' ? 'medium' : this.turnEffort;
        const view = requestView(this.turnHistory === undefined ? this.messages : recentExchanges(this.messages, this.turnHistory), this.turnKeepReads);
        // The shared code's API as it is on disk now, so files written later use the same names (see contract.ts).
        const contract = this.turnSchemas.length ? await contractNote(this.workspace, this.messages).catch(() => undefined) : undefined;
        const stream = this.router.stream({
          system: this.turnSystem ?? this.systemPrompt,
          messages: contract ? [...view, contract] : view,
          tools: this.turnSchemas,
          signal,
          effort,
          strong,
        });
        let next = await stream.next();
        while (!next.done) {
          const ev = next.value;
          switch (ev.type) {
            case 'text':
              partial += ev.delta;
              yield ev;
              break;
            case 'reasoning':
              yield ev;
              break;
            case 'tool_call':
              yield { type: 'tool_call_streaming', name: ev.name };
              break;
            case 'usage':
              reported = true;
              if (ev.usage.inputTokens > 0 && rawSize > 500) {
                const ratio = Math.min(1.6, Math.max(0.8, ev.usage.inputTokens / rawSize));
                this.calibration = this.calibration * 0.5 + ratio * 0.5;
              }
              this.usage = {
                inputTokens: this.usage.inputTokens + ev.usage.inputTokens,
                outputTokens: this.usage.outputTokens + ev.usage.outputTokens,
              };
              yield { type: 'usage', usage: ev.usage, total: this.usage };
              break;
            case 'model':
              answeredBy = ev.ref;
              yield { type: 'model', ref: ev.ref, step };
              break;
            case 'notice':
              yield { type: 'notice', message: ev.message };
              break;
            case 'reset':
              partial = '';
              yield { type: 'reset' };
              break;
          }
          next = await stream.next();
        }
        message = next.value;
      } catch (err) {
        if (signal.aborted || (err instanceof ProviderError && err.kind === 'aborted')) {
          if (partial.trim()) this.messages.push({ role: 'assistant', content: `${partial.trim()}\n[interrupted by the user]` });
          yield { type: 'done', reason: 'aborted', steps: step };
          return;
        }
        if (err instanceof ContextTooLargeError && !forcedCompaction) {
          forcedCompaction = true;
          yield* this.compact(signal, 'forced');
          step--;
          continue;
        }
        yield { type: 'error', message: errorText(err) };
        yield { type: 'done', reason: 'error', steps: step, cause: errorCause(err) };
        return;
      }

      if (!message.toolCalls?.length) {
        const recovered = extractTextToolCalls(message.content, new Set(this.turnSchemas.map((t) => t.name)), this.paramTypes());
        if (recovered) {
          message.content = recovered.text;
          message.toolCalls = recovered.calls;
        }
      }
      // Call markup the cleaner takes out, with no call made: the model is told once (Roo's explicit error), not left
      // to wonder why nothing happened.
      const brokenMarkup = !message.toolCalls?.length && hasBrokenCalls(message.content);
      message.content = cleanModelText(message.content);
      // Tool output the model wrote itself (run 9): never kept for the next steps to believe, and sent back once below.
      const fake = this.turnSchemas.length && message.content ? fakeToolOutput(message.content, this.turnToolText()) : [];
      if (fake.length) message.content = withoutFakeOutput(message.content, fake);
      if (!reported) {
        // Some providers send no usage with a streamed reply; count an estimate so totals and budgets still hold.
        const usage = {
          inputTokens: requestSize,
          outputTokens: estimateTokens(message.content) + (message.toolCalls ? estimateTokens(JSON.stringify(message.toolCalls)) : 0),
        };
        this.usage = { inputTokens: this.usage.inputTokens + usage.inputTokens, outputTokens: this.usage.outputTokens + usage.outputTokens };
        yield { type: 'usage', usage, total: this.usage };
      }
      // Keys the person has to set, said at the end of a finishing reply that does not mention them, by code: sending the
      // reply back for it cost a whole request (29 Nov: the desk upgrade ended without a word about its email keys).
      if (!message.toolCalls?.length && message.content && message.stop !== 'max_tokens') {
        const owed = await this.keysToAdd().catch(() => undefined);
        // Naming .env alone does not say what to fill in ("the EmailJS config (.env from .env.example)", 15 Dec).
        const named = /\.env\b/i.test(message.content) && (/\bkeys?\b/i.test(message.content) || !!owed?.keys.some((key) => message.content.includes(key)));
        if (owed && !named) message.content = `${message.content.trimEnd()}\n\n${keysLine(owed.keys, owed.file)}`;
      }
      this.messages.push(message);
      yield { type: 'assistant', message };

      if (!message.toolCalls?.length) {
        // A finish built on made-up results is not a finish: once a turn, back to run the checks for real.
        if (brokenMarkup && nudges < MAX_NUDGES) {
          nudges++;
          this.messages.push({ role: 'user', content: NUDGE_MARKUP, synthetic: true });
          continue;
        }
        if (fake.length && !fakeNudged) {
          fakeNudged = true;
          this.messages.push({ role: 'user', content: NUDGE_FAKE_OUTPUT(fake[0]!), synthetic: true });
          yield { type: 'notice', message: 'The reply described results no tool returned. Sending it back to run the checks for real.' };
          continue;
        }
        if (nudges < MAX_NUDGES) {
          const planOnly = !planNudged && lastProgress === 0 && this.turnSchemas.length > 0 && announcesPlan(message.content);
          if (planOnly) planNudged = true;
          const nudge =
            message.stop === 'max_tokens'
              ? NUDGE_CUT_OFF
              : !message.content
                ? NUDGE_EMPTY
                : planOnly
                  ? NUDGE_PLAN
                  : this.turnSchemas.length && announcesAction(message.content)
                    ? NUDGE_ACT
                    : null;
          if (nudge) {
            nudges++;
            this.messages.push({ role: 'user', content: nudge, synthetic: true });
            continue;
          }
        }
        const open = this.todos.filter((t) => t.status !== 'completed');
        if (!planChecked && open.length && message.stop !== 'max_tokens' && !message.content.trim().endsWith('?')) {
          planChecked = true;
          if (this.opts.settlePlan?.(open)) {
            this.todos = this.todos.map((t) => (t.status === 'completed' ? t : { ...t, status: 'completed' as const }));
            yield { type: 'todos', todos: this.todos };
          } else {
            this.messages.push({
            role: 'user',
            synthetic: true,
            content: `Your plan still has ${open.length} open item${open.length === 1 ? '' : 's'}: ${open.map((t) => `"${t.content}"`).join(', ')}. Finish them, or update the plan with todo_write (mark them completed, or remove them) and say why.`,
            });
            continue;
          }
        }
        // A note the person sent while it worked arrived after its last step: it reads it before it may finish.
        if (this.steering.length) {
          yield* this.takeSteering();
          continue;
        }
        // A page that still throws after the two send-backs (9 Dec: "lazy is not defined" was fixed, then "Suspense is
        // not defined" shipped, because a summary check had used the first send-back) gets up to two more.
        const onlyBroken = reviews >= REVIEWS;
        if ((!onlyBroken || brokenReviews < BROKEN_REVIEWS) && this.opts.reviewCompletion && message.stop !== 'max_tokens') {
          const review = await this.opts.reviewCompletion(message, onlyBroken ? { onlyBroken } : undefined);
          const feedback = typeof review === 'string' ? review : review?.feedback;
          if (feedback && (!onlyBroken || (typeof review === 'object' && review.broken))) {
            if (onlyBroken) {
              brokenReviews++;
            } else {
              reviews++;
            }
            this.messages.push({ role: 'user', content: feedback, synthetic: true });
            const notice = typeof review === 'object' ? review.notice : undefined;
            yield { type: 'notice', message: notice ?? 'The task is not finished yet: required checks are still missing. Continuing.' };
            continue;
          }
        }
        yield { type: 'done', reason: 'completed', steps: step };
        return;
      }

      const calls = message.toolCalls;
      nudges = 0;
      let failed = 0;
      let lastError = '';
      let repeated: { signature: string; count: number } | undefined;
      // A mistake counts once per step: five files written in one reply without reading them first are one
      // mistake made once, not "the same error came back 5 times" (which stopped a real task at its first edits).
      const seenThisStep = new Set<string>();
      for (let i = 0; i < calls.length; i++) {
        if (signal.aborted) {
          for (const skipped of calls.slice(i)) {
            this.messages.push({ role: 'tool', toolCallId: skipped.id, name: skipped.name, content: 'Not run: the user interrupted.', isError: true });
          }
          yield { type: 'done', reason: 'aborted', steps: step };
          return;
        }
        const call = calls[i]!;
        const result = yield* this.execute(call, signal, message.stop === 'max_tokens');
        const finishedNow = !result.isError && !!result.finished;
        if (finishedNow) {
          finishedIdle = 0;
          this.finishedWords = result.content;
        }
        else if (finishedIdle !== undefined) {
          if (!result.isError && CHANGING_TOOLS.has(call.name)) finishedIdle = undefined;
          else finishedIdle++;
        }
        this.finishedUnchanged = finishedIdle !== undefined;
        // Around a finished app, only a change moves the task on: a passing build or check of it says nothing new.
        if (moved(call, result) && (finishedIdle === undefined || finishedNow)) lastProgress = step;
        if (looked !== undefined) {
          if (!result.isError && CHANGING_TOOLS.has(call.name)) looked = undefined;
          else if (LOOKING_TOOLS.has(call.name)) looked++;
        }
        if (EDIT_TOOLS.has(call.name) && answeredBy) editLog = [...editLog, { ref: answeredBy, failed: !!result.isError }].slice(-WEAK_WINDOW);
        if (result.isError) {
          failed++;
          lastError = `${call.name}: ${result.content.split('\n')[0]!.slice(0, 200)}`;
          const signature = errorSignature(call.name, result.content);
          if (!seenThisStep.has(signature)) {
            seenThisStep.add(signature);
            const count = (errorsSeen.get(signature) ?? 0) + 1;
            errorsSeen.set(signature, count);
            const tries = errorTries.get(signature) ?? [];
            tries.push({ call: `${call.name} ${JSON.stringify(call.args).slice(0, 700)}`, result: result.content.slice(0, 1_200) });
            errorTries.set(signature, tries.slice(-3));
            if (!repeated || count > repeated.count) repeated = { signature, count };
          }
        }
        this.messages.push({
          role: 'tool',
          toolCallId: call.id,
          name: call.name,
          // CROCS: keys, tokens and passwords in files and output never reach the model.
          content: hideSecrets(truncateMiddle(result.content, MAX_RESULT_CHARS)),
          ...(result.isError ? { isError: true } : {}),
        });
        // The project is set up: create_project's definition (about 500 tokens) no longer rides on every later request
        // of the turn, about 90 of them in a measured build (28 Nov).
        if (call.name === 'create_project' && !result.isError) this.turnSchemas = this.turnSchemas.filter((t) => t.name !== 'create_project');
      }

      // Read as a question, asked to build: the turn ends here with a plain way on, instead of the model printing every file
      // into the chat (14 Nov: a pasted app brief was read as "explain this file" and two people got their app as text).
      if (this.misreadAsReadOnly) {
        this.misreadAsReadOnly = false;
        this.messages.push({ role: 'assistant', content: READ_ONLY_STOP });
        yield { type: 'text', delta: READ_ONLY_STOP };
        yield { type: 'done', reason: 'completed', steps: step };
        return;
      }
      // A model whose edits keep missing hands the next steps to another (see failedEdits).
      const missed = answeredBy ? failedEdits(editLog, answeredBy) : 0;
      const switched = missed >= WEAK_SWITCH && weakSwitches < WEAK_SWITCHES && this.router.otherReady() ? this.router.setAsideAnswering(WEAK_REST_MS) : undefined;
      if (switched) {
        weakSwitches++;
        editLog = [];
        yield { type: 'notice', message: `${missed} of the last ${WEAK_WINDOW} edits by ${switched} did not go in, so another model takes the next steps.` };
      } else if (missed >= WEAK_STOP && this.opts.carefulEdits?.()) {
        const why = weakSwitches ? 'a change of model did not help' : 'no other model is free to take over';
        yield { type: 'error', message: `Stopped: ${missed} of the last ${WEAK_WINDOW} edits did not go in, and ${why}. Going on would risk the site, so it stops here.` };
        yield { type: 'done', reason: 'error', steps: step, cause: 'weak-edits' };
        return;
      }
      if (repeated && repeated.count >= SAME_ERROR_STOP) {
        yield {
          type: 'error',
          message: `Stopped: the same error came back ${repeated.count} times (${repeated.signature}). More attempts would not help. Nothing is lost; say what to try, or press Continue for one more go.`,
        };
        yield { type: 'done', reason: 'error', steps: step, cause: 'same-error' };
        return;
      }
      const editTries = repeated?.signature.startsWith('edit_file:') ? (errorTries.get(repeated.signature) ?? []) : [];
      const editPath = editTries.map((t) => /"path":"([^"]+)"/.exec(t.call)?.[1]).find(Boolean);
      if (repeated && repeated.count === SAME_ERROR_DIAGNOSE && editPath) {
        // Two edits to one file refused the same way: a second opinion from a model that cannot see the file did not help
        // (21 Nov: 24 of 45 edits failed, 13 of them the same bracket refusal). Change how the file is edited instead:
        // a small file is written again whole, which costs a few thousand output tokens once; a large one is changed a
        // whole block at a time by line numbers.
        const text = await this.workspace.readFile(this.workspace.resolve(editPath)).catch(() => '');
        const lines = text ? text.split('\n').length : 0;
        // Never a stylesheet: retyped whole by a model that cannot place an edit, a finished design loses half its rules
        // (20 Dec: a site's index.css, nine times). It is changed a block at a time instead, and styleKeep guards each one.
        const small = lines > 0 && lines <= 300 && !isStyleFile(editPath);
        this.messages.push({
          role: 'user',
          synthetic: true,
          content: small
            ? `Two edits to ${editPath} failed the same way. Stop editing it in pieces: read it once, then write the whole file again with write_file, with every change in it and nothing left out (it is ${lines} lines).`
            : `Two edits to ${editPath} failed the same way. Stop patching parts of a block: read the function or block the change belongs to, then replace that whole block in one edit by start_line and end_line, each opening bracket with its closing one.`,
        });
        yield { type: 'notice', message: small ? `Two edits to ${editPath} did not go in, so it writes the file again whole instead.` : `Two edits to ${editPath} did not go in, so it replaces the whole block instead.` };
      } else if (repeated && repeated.count === SAME_ERROR_DIAGNOSE && !ARGS_MISTAKE.test(repeated.signature)) {
        // The same mistake twice means the fix is aimed at a symptom. First a second opinion: another model, fresh
        // context, a short brief. It costs one small request, and it does not queue the work behind the one strongest
        // model, which under free-tier rate limits switched models 47 times in one full-stack run.
        const opinion = this.router.otherReady() ? await this.secondOpinion(repeated.signature, errorTries.get(repeated.signature) ?? [], signal).catch(() => undefined) : undefined;
        if (!opinion) strongSteps = STRONG_STEPS;
        const diagnose = this.turnSchemas.some((t) => t.name === 'diagnose') ? ' If the project has checks, call diagnose to see every problem at once with the lines they are on.' : '';
        this.messages.push({
          role: 'user',
          synthetic: true,
          content: `The same error has now happened twice: ${repeated.signature}\n${opinion ? `A second opinion from another model, which saw a short brief of it:\n${opinion}\nWeigh it against what you can see; it has not seen the project.\n` : ''}Stop patching it line by line. Before changing anything: (1) read the code that produces it, (2) state its root cause in one sentence (if a library rejected a value or call, check its real API with library_docs), (3) fix every place with that cause in one change, not just the line in the traceback, then (4) run it again. If an edit keeps failing to match, read those lines again and edit by line numbers (start_line, end_line).${diagnose}`,
        });
        yield {
          type: 'notice',
          message: opinion
            ? 'The same error came back, so another model gave a second opinion on its cause.'
            : 'The same error came back, so the next steps go to the strongest model available to find its cause.',
        };
      }

      // Polling a background process is meant to repeat.
      const key = calls.every((c) => c.name === 'process') ? '' : JSON.stringify(calls.map((c) => [c.name, sortedArgs(c.args)]));
      repeats = key && key === lastKey ? repeats + 1 : 0;
      lastKey = key;
      if (repeats + 1 >= REPEAT_STOP) {
        yield { type: 'error', message: `Stopped: the same ${calls[0]!.name} call was made ${REPEAT_STOP} times in a row with the same result. Nothing is lost; send a message to carry on differently.` };
        yield { type: 'done', reason: 'error', steps: step, cause: 'repeat-call' };
        return;
      }
      if (repeats + 1 === REPEAT_WARN) this.messages.push({ role: 'user', content: NUDGE_REPEAT, synthetic: true });

      failedSteps = failed === calls.length ? failedSteps + 1 : 0;
      if (failedSteps >= FAILED_STEPS_STOP) {
        yield { type: 'error', message: `Stopped after ${FAILED_STEPS_STOP} steps in a row where every tool call failed (last: ${lastError}). Nothing is lost; send a message to continue.` };
        yield { type: 'done', reason: 'error', steps: step, cause: 'all-failing' };
        return;
      }
      if (failedSteps === FAILED_STEPS_GUIDE) {
        this.messages.push({
          role: 'user',
          synthetic: true,
          content: `The last ${FAILED_STEPS_GUIDE} steps all failed (latest: ${lastError}). Change strategy instead of retrying: read the file again before editing it, edit by line numbers when exact text keeps failing to match, check the path with glob, or ask the user what is blocking you.`,
        });
      }
      const open = this.todos.filter((t) => t.status !== 'completed');
      if (open.length && step % PLAN_REMINDER_EVERY === 0) {
        const doing = this.todos.find((t) => t.status === 'in_progress');
        // The same plan as at the last reminder: a full-stack task built five screens under "7/13; in progress:
        // Develop the Dashboard" and never marked one, so the plan the user watched stood still.
        const plan = JSON.stringify(this.todos);
        // Not for the last open step (the end of the task settles it): the nudge cost a todo_write step each time, five in
        // one task (14 Nov) while "Test and verify" was the only step left. Once a turn was too few: on 21 Nov a habit
        // tracker ran 42 steps under "0 of 5 done". Now up to PLAN_NUDGES a turn, and the update rides along with the
        // next tool call, so it costs no step of its own.
        const unchanged = plan === this.planAtReminder && open.length > 1 && this.planNudgesThisTurn < PLAN_NUDGES;
        if (unchanged) this.planNudgesThisTurn++;
        this.planAtReminder = plan;
        this.messages.push({
          role: 'user',
          synthetic: true,
          content: `[Plan: ${this.todos.length - open.length}/${this.todos.length} done${doing ? `; in progress: "${doing.content}"` : ''}]${unchanged ? ' It has not changed for a while: mark the steps that are done with todo_write now, since the user follows this plan. Call it in the same reply as your next tool call, so it costs no extra step.' : ''}`,
        });
      }
    }
  }

  private context(signal: AbortSignal, onOutput?: (chunk: string) => void): ToolContext {
    return {
      workspace: this.workspace,
      signal,
      files: this.files,
      checkpoints: this.checkpoints,
      guardWrite: this.opts.guardWrite,
      guardCommand: this.opts.guardCommand,
      guardRead: this.opts.guardRead,
      request: this.opts.request?.(),
      said: this.opts.said?.(),
      offered: new Set(this.turnSchemas.map((t) => t.name)),
      lastFailure: this.recentFailure(),
      todos: {
        get: () => this.todos,
        set: (todos) => {
          this.todos = todos;
        },
      },
      onOutput,
    };
  }

  private async *execute(call: ToolCall, signal: AbortSignal, cutOff: boolean): AsyncGenerator<AgentEvent, ToolResult> {
    const tool = this.toolMap.get(call.name);
    const finish = function* (label: string, result: ToolResult, denied?: boolean): Generator<AgentEvent, ToolResult> {
      yield { type: 'tool_end', call, label, result, ...(denied ? { denied } : {}) };
      return result;
    };

    // A look-up the task was not given is run all the same: models call grep from habit, and a new build (which is not
    // given it) spent a step on each refusal, three in each of two apps on 28 Nov. Only for a task that has tools at all.
    const lookUp = !!tool && LOOKING_TOOLS.has(call.name) && this.turnSchemas.length > 0;
    if (!tool || (!lookUp && !this.turnSchemas.some((t) => t.name === call.name))) {
      yield { type: 'tool_start', call, label: call.name };
      const available = this.turnSchemas.map((t) => t.name).join(', ');
      // A task set up to read and answer, asked to write or run: it was misread (see READ_ONLY_STOP).
      const changes = (t: Tool | undefined, args?: unknown) => {
        const kind = t && (typeof t.kind === 'function' ? (args === undefined ? 'exec' : t.kind(args as never)) : t.kind);
        return kind === 'write' || kind === 'exec';
      };
      if (tool && changes(tool, call.args) && !this.turnSchemas.some((t) => changes(this.toolMap.get(t.name)))) {
        this.misreadAsReadOnly = true;
      }
      return yield* finish(
        call.name,
        toolError(tool ? `${call.name} is not available for this task. Use one of: ${available}, or say what you need it for.` : `Unknown tool "${call.name}". Available tools: ${available}.`),
      );
    }
    if (call.argsError) {
      yield { type: 'tool_start', call, label: call.name };
      return yield* finish(
        call.name,
        toolError(
          cutOff
            ? `Your reply hit the output-token limit while writing the arguments for ${call.name}, so they were cut off. Split the work up: create large files in smaller parts (write the first part, then add the rest with edit_file).`
            : `The arguments for ${call.name} were not valid JSON (${call.argsError}). Call it again with a valid JSON object.`,
        ),
      );
    }

    const normalized = tool.normalize ? tool.normalize(call.args) : call.args;
    // A write sent without its text: the model copied an earlier call, whose text the history leaves out to save space
    // (22 Nov: six such write_file calls in one release check, each answered only "missing required parameter").
    if (call.name === 'write_file' && typeof normalized.content !== 'string') {
      yield { type: 'tool_start', call, label: call.name };
      return yield* finish(call.name, toolError(`${NO_TEXT_SENT} write_file needs the file's whole text in content. The earlier write_file and edit_file calls above show without their text only because the history leaves it out to save space; that is not how to call it. Send path and content together.`));
    }
    const { value: args, errors } = validateArgs(tool.parameters, normalized);
    if (errors.length) {
      yield { type: 'tool_start', call, label: call.name };
      return yield* finish(call.name, toolError(`Invalid arguments for ${call.name}: ${errors.join('; ')}.`));
    }

    // The history's note for a long argument sent back as the argument itself: the model copied its own earlier call,
    // whose text the request had shortened. The note says how long the text was, and the whole call is kept here, so
    // that text is used (22 Nov: refused three times in one release check, a step each).
    for (const key of ['content', 'new_string', 'old_string'] as const) {
      const sent = (args as Record<string, unknown>)[key];
      const note = typeof sent === 'string' ? /^\[note from FreeAgentCoder: (\d+) characters left out of the history[^\]]*\]$/.exec(sent.trim()) : null;
      if (!note) {
        // Kept for that case: compaction rewrites old calls in place, so the history itself may no longer have them.
        if (typeof sent === 'string' && sent.length > 160) {
          this.sentTexts.set(`${call.name}|${key}|${sent.length}`, sent);
          if (this.sentTexts.size > 60) this.sentTexts.delete(this.sentTexts.keys().next().value!);
        }
        continue;
      }
      const length = Number(note[1]);
      const kept = this.sentTexts.get(`${call.name}|${key}|${length}`);
      if (kept) {
        (args as Record<string, unknown>)[key] = kept;
        continue;
      }
      for (let i = this.messages.length - 1; i >= 0 && note; i--) {
        const earlier = this.messages[i]!;
        if (earlier.role !== 'assistant' || !earlier.toolCalls) continue;
        const match = earlier.toolCalls.find((c) => c.name === call.name && typeof c.args[key] === 'string' && (c.args[key] as string).length === length);
        if (match) {
          (args as Record<string, unknown>)[key] = match.args[key];
          break;
        }
      }
    }

    if (writesHiddenSecret(args as Record<string, unknown>)) {
      yield { type: 'tool_start', call, label: call.name };
      return yield* finish(
        call.name,
        toolError(
          `That text contains ${SECRET_MARKER}, which stands for a real secret you cannot see. Writing it would replace the secret. Leave the lines with secrets unchanged: edit only the other lines (edit_file with start_line and end_line), or ask the user to set the value.`,
        ),
      );
    }

    let label = call.name;
    try {
      label = tool.label(args, this.workspace);
    } catch {
      // keep the tool name
    }
    yield { type: 'tool_start', call, label };

    const output: string[] = [];
    let wake: (() => void) | null = null;
    // A tool with a longest run gets its own signal, stopped at that time: a page check whose browser never closed held a
    // task for 45 minutes on 28 Nov, until the release check gave up on it.
    const own = tool.maxRunMs ? new AbortController() : undefined;
    const stopOwn = () => own?.abort(signal.reason);
    signal.addEventListener('abort', stopOwn, { once: true });
    const ctx = this.context(own?.signal ?? signal, (chunk) => {
      output.push(chunk);
      wake?.();
    });

    // A whole file read again while its last read is still whole above, with no change since: answered from there.
    if (call.name === 'read_file') {
      const a = args as { path?: string; offset?: number; limit?: number };
      // A part of it too: the whole of it is above.
      const ago = a.path ? wholeReadInView(this.messages, a.path, this.turnKeepReads) : undefined;
      if (ago !== undefined) {
        const abs = this.workspace.resolve(a.path!);
        const st = await this.workspace.stat(abs).catch(() => null);
        if (st && st.mtimeMs === this.files.readMtime(abs)) {
          // Asked for again after being told: the model is going round. Saying "above" once more kept it going (22 Nov:
          // src/router.tsx asked for six times running under "Build and verify"), so this says what to do next.
          const told = timesToldInView(this.messages, a.path!);
          const doing = this.todos.find((t) => t.status === 'in_progress')?.content;
          const next = told
            ? ` This is the ${told + 1}${told === 1 ? 'nd' : told === 2 ? 'rd' : 'th'} time you have asked for it since; reading it again cannot show you more. Move on${doing ? ` with "${doing}"` : ''}: make the change you were checking for, or run the build or check the page to see whether it works.`
            : ' Use it: the lines you asked for are there.';
          return yield* finish(label, {
            content: `${NOT_READ_AGAIN}${a.path} has not changed since you read it ${ago === 0 ? 'in this step' : `${ago} step${ago === 1 ? '' : 's'} ago`}, and that read is still in full above, every line numbered.${next}`,
            summary: told ? `already in view (asked ${told + 1} times)` : 'already in view',
          });
        }
      }
    }

    let prepared: PreparedCall | ToolResult;
    try {
      prepared = await tool.prepare(args, ctx);
    } catch (err) {
      return yield* finish(label, toolError(`${call.name} failed: ${errorText(err)}`));
    }
    if (!isPrepared(prepared)) return yield* finish(label, prepared);

    const kind = kindOf(tool, args);
    const paths = tool.paths?.(args, this.workspace) ?? [];
    const outsideProject = paths.some((p) => !this.workspace.isInside(p));
    const command = tool.command?.(args);
    const url = tool.url?.(args);
    const evaluated = this.permissions.evaluate({ kind, command, url, outsideProject, projectRoot: this.workspace.root, request: this.opts.request?.() });
    // A call the tool itself says needs a yes every time (making a repository public), in every mode.
    const confirm = evaluated.action === 'deny' ? undefined : tool.confirm?.(args);
    const verdict = confirm ? { action: 'ask' as const, reason: confirm, canRemember: false } : evaluated;

    if (verdict.action === 'deny') {
      return yield* finish(
        label,
        toolError(`Blocked by the safety policy: this command ${verdict.reason}. Don't retry it; find another way or ask the user to run it themselves.`),
        true,
      );
    }
    if (verdict.action === 'ask') {
      const request: ApprovalRequest = {
        tool: call.name,
        kind,
        label,
        preview: prepared.preview,
        command,
        url,
        paths: paths.map((p) => displayPath(this.workspace, p)),
        outsideProject,
        reason: verdict.reason,
        canRemember: verdict.canRemember,
      };
      yield { type: 'approval', request };
      const decision: ApprovalDecision = this.approve
        ? await this.approve(request)
        : { allow: false, feedback: 'Actions that need approval are disabled in this mode.' };
      if (!decision.allow) {
        return yield* finish(
          label,
          {
            content: `The user declined this ${call.name} call.${decision.feedback ? ` Their feedback: ${decision.feedback}` : ''} Don't repeat it as-is; adjust your approach or ask what they want.`,
            isError: true,
            summary: 'declined',
          },
          true,
        );
      }
      if (decision.remember) {
        const rule = this.permissions.remember({ kind, command, url, outsideProject });
        yield { type: 'notice', message: `Allowed ${rule}.` };
      }
    }

    // Run, forwarding live output (command stdout) as it arrives.
    let done = false;
    let result: ToolResult | undefined;
    let failure: unknown;
    let overran = false;
    const running = prepared
      .run()
      .then(
        (r) => {
          result = r;
        },
        (err) => {
          failure = err;
        },
      )
      .finally(() => {
        done = true;
        wake?.();
      });
    const limit = tool.maxRunMs
      ? setTimeout(() => {
          overran = true;
          own?.abort(new Error(`${call.name} ran past ${Math.round(tool.maxRunMs! / 1000)}s`));
          done = true;
          wake?.();
        }, tool.maxRunMs)
      : undefined;
    while (!done || output.length) {
      if (output.length) {
        yield { type: 'tool_output', callId: call.id, chunk: output.splice(0).join('') };
        continue;
      }
      await new Promise<void>((resolve) => {
        wake = resolve;
        if (done || output.length) resolve();
      });
      wake = null;
    }
    clearTimeout(limit);
    signal.removeEventListener('abort', stopOwn);
    // Past its longest run the tool is left to stop by itself; its result, if it ever comes, is not waited for.
    if (!overran) await running;

    let final = overran
      ? toolError(`${call.name} did not finish within ${Math.round(tool.maxRunMs! / 60_000) || 1} minute${tool.maxRunMs! >= 120_000 ? 's' : ''}, so it was stopped. Nothing it was doing is needed to carry on: build with the project's own command, and if the page must be seen, check it once more later.`)
      : failure !== undefined
        ? toolError(`${call.name} failed: ${errorText(failure)}`)
        : result!;
    // Keys a building tool wrote to a .env.example are owed to the person like the ones code adds (see keysToAdd).
    for (const file of final.isError ? [] : (final.written ?? [])) {
      if (!/(^|[\\/])\.env\.example$/.test(file.path)) continue;
      const keys = [...file.after.matchAll(/^\s*([A-Z][A-Z0-9_]*)\s*=/gm)].map((match) => match[1]!);
      if (keys.length) this.envAdded.push({ file: file.path, keys, at: this.messages.length });
    }
    if (kind === 'write' && !final.isError && paths.length && this.opts.afterEdit) {
      const note = await this.opts.afterEdit(paths, signal).catch(() => undefined);
      if (note) final = { ...final, content: `${final.content}\n\n${note}` };
    }
    // A stylesheet that cancels Tailwind's utility classes looks fine to every compiler and linter.
    // The design kit used the wrong way (React pages with the plain kit's attributes, its classes restyled) too.
    if (kind === 'write' && !final.isError && paths.length) {
      const notes = await Promise.all([
        cascadeNote(this.workspace, paths).catch(() => undefined),
        kitNote(this.workspace, paths).catch(() => undefined),
        importsNote(this.workspace, paths).catch(() => undefined),
        fieldsNote(this.workspace, paths).catch(() => undefined),
        this.handOverKeys(paths).catch(() => undefined),
        sendsLinkNote(this.workspace, paths, this.opts.request?.()).catch(() => undefined),
      ]);
      const found = notes.filter(Boolean).join('\n\n');
      if (found) final = { ...final, content: `${final.content}\n\n${found}` };
    }
    yield* finish(label, final);
    if (final.display?.type === 'todos') yield { type: 'todos', todos: this.todos };
    return final;
  }

  /** Trims and, if needed, summarizes. Returns true when a summary still left the conversation at its limit. */
  private async *manageContext(signal: AbortSignal): AsyncGenerator<AgentEvent, boolean> {
    const limit = this.contextLimit();
    let tokens = this.contextTokens();
    // In batches: once masked, the conversation must grow a good deal before masking again. Masking on
    // every step would change old messages each time and defeat the providers' prompt caches.
    const grown = !this.maskedAt || tokens >= this.maskedAt + Math.max(MASK_AGAIN_AFTER, limit * 0.25);
    if (tokens > Math.min(limit * 0.7, TRIM_OLD_BULK_AT) && (grown || tokens > limit)) {
      const saved = microCompact(this.messages, KEEP_RECENT_TOOLS);
      if (saved > 0) {
        tokens = this.contextTokens();
        this.maskedAt = tokens;
        yield { type: 'compacted', kind: 'micro', before: tokens + saved, after: tokens };
      }
    }
    if (tokens <= limit) return false;
    yield* this.compact(signal, 'auto');
    return this.contextTokens() > limit * 0.9;
  }

  /**
   * Summarize the conversation so far. `auto` runs when the context outgrows
   * its limit, `forced` when even that isn't enough, `manual` for /compact.
   */
  async *compact(signal?: AbortSignal, mode: 'auto' | 'forced' | 'manual' = 'manual'): AsyncGenerator<AgentEvent> {
    const tailBudget = Math.floor(this.contextLimit() * (mode === 'forced' ? 0.1 : 0.25));
    const { head, tail } = splitTail(this.messages, tailBudget, mode === 'auto' ? 6 : 2);
    if (!head.length) return;
    const before = this.contextTokens();
    yield { type: 'notice', message: 'Summarizing the conversation to free up context…' };

    let summary: string;
    try {
      summary = await this.summarize(head, signal);
    } catch (err) {
      if (signal?.aborted) return;
      yield { type: 'notice', message: `Couldn't get a model summary (${errorText(err)}); using a basic one.` };
      summary = fallbackSummary(head);
    }
    const latest = [...head].reverse().find((m): m is UserMessage => m.role === 'user' && !m.synthetic);
    const tailHasRequest = tail.some((m) => m.role === 'user' && !m.synthetic);
    // Images in the summarized messages are dropped; only their names survive, as text.
    const latestText =
      latest?.images?.length ? `${latest.content}\n[${describeImages(latest.images)} ${IMAGES_REMOVED_NOTE}]` : latest?.content;
    this.messages = [
      { role: 'user', content: compactionMessage(summary, tailHasRequest ? undefined : latestText), synthetic: true },
      ...tail,
    ];
    dropEchoes(this.messages);
    this.files.clear();
    this.maskedAt = 0;
    yield { type: 'compacted', kind: 'summary', before, after: this.contextTokens() };
  }

  private async summarize(messages: Message[], signal?: AbortSignal): Promise<string> {
    const maxChars = Math.max(8_000, Math.min(120_000, Math.floor(this.router.largestBudget() * 3.5 * 0.6)));
    const stream = this.router.stream({
      system: SUMMARY_SYSTEM,
      messages: [{ role: 'user', content: `${transcript(messages, maxChars)}\n\n---\n${SUMMARY_INSTRUCTIONS}` }],
      tools: [],
      signal,
    });
    let next = await stream.next();
    while (!next.done) next = await stream.next();
    const text = cleanModelText(next.value.content);
    if (!text) throw new Error('empty summary');
    return text;
  }

  /**
   * A short diagnosis of a repeated error from another model: the goal, the error, the last tries. Its own request
   * with no tools and no history, so it costs a few hundred tokens and brings fresh eyes.
   */
  private async secondOpinion(signature: string, tries: { call: string; result: string }[], signal?: AbortSignal): Promise<string | undefined> {
    const goal = [...this.messages].reverse().find((m) => m.role === 'user' && !m.synthetic)?.content ?? '';
    const brief = [
      `The task: ${goal.slice(0, 1_200)}`,
      `The error that came back: ${signature}`,
      ...tries.map((t, i) => `Try ${i + 1}: ${t.call}\nWhat came back:\n${t.result}`),
    ].join('\n\n');
    const stream = this.router.stream({ system: SECOND_OPINION_SYSTEM, messages: [{ role: 'user', content: brief }], tools: [], signal, otherModel: true });
    let next = await stream.next();
    while (!next.done) next = await stream.next();
    const text = cleanModelText(next.value.content).trim();
    return text ? text.slice(0, 1_200) : undefined;
  }

  /** Revert the file changes from the agent's most recent turn that changed files. */
  async undo(): Promise<UndoResult | null> {
    const result = await this.checkpoints.undo(this.workspace);
    if (!result) return null;
    const names = [
      ...result.restored.map((p) => `restored ${displayPath(this.workspace, p)}`),
      ...result.deleted.map((p) => `deleted ${displayPath(this.workspace, p)}`),
    ];
    this.messages.push({
      role: 'user',
      synthetic: true,
      content: `[The user reverted your most recent file changes (${names.join(', ')}). Those files are back to their earlier state; re-read them before editing.]`,
    });
    return result;
  }

  /**
   * Treat files as already read, so they can be overwritten without a
   * read_file first. For content the model already knows about, like a
   * starter template described in the system prompt.
   */
  async trustFiles(paths: string[]): Promise<void> {
    for (const p of paths) {
      const abs = this.workspace.resolve(p);
      const st = await this.workspace.stat(abs);
      if (st?.type === 'file') {
        this.files.markRead(abs, st.mtimeMs);
        this.files.markTrusted(abs);
        // Included with numbered lines, so the numbers are as good as a read.
        this.files.markLinesFresh(abs);
      }
    }
  }

  /** The files whose content the model can still see: read, edited or written in the messages kept in context. */
  private filesInView(): Set<string> {
    const seen = new Set<string>();
    for (const m of this.messages) {
      if (m.role !== 'assistant' || !m.toolCalls) continue;
      for (const call of m.toolCalls) {
        const where = call.args?.path;
        if (typeof where === 'string' && ['read_file', 'edit_file', 'write_file'].includes(call.name)) {
          try {
            seen.add(this.workspace.resolve(where));
          } catch {
            // a path outside the workspace was refused when it was used
          }
        }
      }
    }
    return seen;
  }

  /** Forget the conversation (files on disk are untouched). */
  clear(): void {
    this.messages = [];
    this.todos = [];
    this.stepOnTodo = undefined;
    this.stepChecked.clear();
    this.finishedUnchanged = false;
    this.finishedWords = '';
    this.files.clear();
  }
}

/**
 * The reply for a finished app the model would not stop checking: what create_project said it has (its first line,
 * written for the model, turned to the person) and how to open it, and an honest note that nothing was changed.
 */
export function finishedReplyFrom(words: string): string {
  const lines = words.split('\n').map((line) => line.trim());
  const has = (lines[0] ?? '')
    .replace(/^Ready in [^:]+:\s*a finished /i, 'A finished ')
    .replace(/\s*written from tested files;\s*npm test and npm run build already pass\./i, ', built from tested screens; its tests and build pass.')
    .trim();
  const open = lines.find((line) => /\bnpm run dev\b/.test(line) && line.length < 400);
  return [
    has ? `The app is ready. ${has}` : 'The app is ready: it came finished from tested files, and its tests and build pass.',
    open ?? 'Open it with `npm run dev`; FreeAgentCoder opens the preview for you.',
    'Nothing was changed in this task. If something you asked for is not in the list above, tell me which part and I will add just that.',
  ].join('\n\n');
}

/** Arguments with their keys in a fixed order, so the same call written twice compares equal. */
function sortedArgs(args: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.keys(args).sort().map((k) => [k, args[k]]));
}

/** The current request plus the `exchanges` user requests before it, each with what followed. Cut only at a user message, so tool calls keep their results and the request starts with the user. */
export function recentExchanges(messages: Message[], exchanges: number): Message[] {
  const starts = messages.flatMap((m, i) => (m.role === 'user' ? [i] : []));
  const from = starts[Math.max(0, starts.length - 1 - exchanges)] ?? 0;
  return messages.slice(from);
}
