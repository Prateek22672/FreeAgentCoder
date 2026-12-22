import { existsSync, promises as fs, readdirSync, readFileSync, statSync } from 'node:fs';
import { documentCheckTool, pageTexts, type VisualReview } from '../attachments/docCheck';
import { checkApi, checkApiTool } from './apiContract';
import { githubTool } from './githubTool';
import { PLAN_FILE } from './planMode';
import { makeDeckTool } from '../attachments/deck';
import * as path from 'node:path';
import * as vscode from 'vscode';
import {
    brokenImports,
    dangerousReason,
    displayPath,
    errorSignature,
    lineDiff,
    lostWords,
    lostWorkings,
    madeUpClasses,
    isStyleFile,
    notUiCommand,
    notUiFile,
    type AgentEvent,
    type ApprovalDecision,
    type ApprovalRequest,
    type AssistantMessage,
    type ImagePart,
    type Message,
    type ModelRouter,
    type SearchHit,
    type Todo,
    exploreTool,
    pageReloads,
    ROUTE_INSTEAD,
    unmetAsks,
    unmetAsksFeedback,
} from '@agentic/core';
import { canLoseWork, whatIsAtStake } from './atStake';
import { createLocalAgent, detectShell, loadConfig, madeScriptIn, pageIdNote, ShadowCheckpoints, webFetchTool, webSearchTool, type AgenticConfig, type Checkpoint, type LocalAgent } from '@agentic/core/node';
import { compactNumber, errorMessage } from '../shared/format';
import type { ApprovalView, AttachmentView, ChangedFile, PermissionMode, PreviewView, Tier, ToolDisplayView, ToWebview, TurnEndReason } from '../shared/protocol';
import type { DiffDocuments } from './diffDocuments';
import { editorProblemsAfterEdit, getProblemsTool } from './editorProblems';
import { editorInstructions } from './instructions';
import { completionReview, gateResults, onlyChecks } from './gates';
import { DOCUMENT_EDIT_ID, type GateResult, type Playbook } from './playbooks';
import type { ProjectCheck } from './projectChecks';
import { BrowserDriver, browserTool } from '../preview/browserDriver';
import { checkPageTool, NOT_LOADED_AGAIN, NOT_NEEDED, pageCheckKey, pageFeedback, pageProblem, testAppTool, type PagePreviews } from '../preview/pages';
import { describePressReport, pressProblems, type PressProgress } from '../preview/pressTest';
import { factFeedback, inventedFacts, isPersonalSite, siteSources, usersWords } from './facts';
import { projectSnapshot } from './projectSnapshot';
import { explainError, isContextTooLarge, recoveryFor } from './recovery';
import { codeChanged, verificationReview, type SequencedRun } from './testing';
import { addressesIn, appAddress, appErrors, httpProbe, runProof, stillStarting, type Verdict } from './runProof';
import { isBlank } from '../preview/pages';
import { readInBrowser } from '../preview/checkPage';
import { removeCookieJars } from './cookieJars';
import { summaryFeedback, summaryMismatches } from './summaryFacts';
import { CONTINUE_PROMPT, WRAP_UP_PROMPT } from '../lab/release/job';
import { proofOf } from './proof';
import { editDocumentTool } from '../attachments/docEditTool';
import type { McpHub } from '../mcp/hub';
import { mcpTool } from '../mcp/tool';
import { skillTool, type Skill } from './skills';
import { checkAccount, googleButtonScript, googleSignInState, googleVerdict, hasSignIn, signedInProblem, signInScript, signUp, type Account, loginIn, signInStage } from './signInCheck';
import { silentApis } from './apiTargets';
import { CHECKING_TOOLS, MEMORY_NOTE, memoryNote, problemLine, standingOf, withStanding } from './standing';
import { nextActions, type ProjectNow } from './nextActions';

type ToolEndEvent = Extract<AgentEvent, { type: 'tool_end' }>;
type RawDisplay = NonNullable<ToolEndEvent['result']['display']>;

const MAX_STEPS = 150;
/**
 * Browser scripts that may fail in one task before no more run. A real task wrote eleven by guess after its checks had
 * passed, each failing on a label it imagined, then went looking for a database that was never there, and ran out.
 */
const MAX_FAILED_SCRIPTS = 4;
const SCRIPTS_SPENT =
    'Not run: four browser scripts have failed in this task, and scripts written by guess cost the most and prove the least. Prove the logic over the API instead (check_api, and diagnose, which starts the server and signs a test user up), use the exact check_page script add_resource gave for its pages, or check_page without a script to see the page load. If it all works, finish, and say which screens were not walked in a browser.';
/**
 * The same for an app with no server. Told to "prove the logic over the API", a front-end-only tuition app was given a
 * server of its own, and its build started it and never ended (22 Nov, sixth release check).
 */
const SCRIPTS_SPENT_FRONT_END =
    'Not run: four browser scripts have failed in this task, and scripts written by guess cost the most and prove the least. This app is front end only: there is no API or server to check, and none should be added. Use test_app, which presses every button and link and says what did nothing, or check_page without a script to see a page load; for the logic, read the code that does it. If it all works, finish, and say which screens were not walked in a browser.';

/** Whether the project has a server of its own: a server/ part, or a server framework among the root's dependencies. */
function hasServer(cwd: string): boolean {
    if (existsSync(path.join(cwd, 'server', 'package.json'))) {
        return true;
    }
    try {
        const pkg = JSON.parse(readFileSync(path.join(cwd, 'package.json'), 'utf8')) as { dependencies?: Record<string, string> };
        return Object.keys(pkg.dependencies ?? {}).some((name) => /^(?:express|fastify|koa|hono|@nestjs\/core|next|@hapi\/hapi)$/.test(name));
    } catch {
        return false;
    }
}
/** Scripts against a finished app's screens while they are as the tool wrote them (16 Dec: five on one page). */
/**
 * Two scripts failing in a row with no file changed between them are guessing at the page, not finding a fault. A café
 * menu had passed check_page and test_app, then ran four scripts that each guessed a field ("Table number",
 * "#order-table-input") that only showed after "Set table #" was pressed (17 Dec).
 */
const SCRIPTS_GUESSING =
    'Not run: two browser scripts in a row have failed with no file changed between them, so the script is guessing at the page, not finding a fault in it. Use the browser tool with steps named the way the page shows them (it says what is there after each step), or read the code for what a step needs first. If the checks have passed, finish.';
const SCRIPTS_NOT_NEEDED =
    'Not run: these screens are tested and unchanged, and FreeAgentCoder opens the built app and presses its buttons itself before the task ends. No browser script is needed: run npm run build if you have not, and reply.';
/**
 * A look of any kind at a finished app made in this task, its screens unchanged. Kit runs on 16 Dec spent seven to nine
 * steps checking pages nobody had touched, which the end of the task opens and presses anyway.
 */
const LOOK_NOT_NEEDED =
    'Not needed: this app is finished and tested, and nothing in its screens has changed. FreeAgentCoder opens it, presses its buttons and, where it has sign-in, signs in with a test account itself before the task ends. Nothing to run or check: reply.';
/**
 * Checks of one page with a script in one part of a task. On 21 Nov a model used check_page as a debugger: 90 checks,
 * most with a throwaway script asking why a button showed nothing, when the answer was in its own code.
 */
const MAX_SCRIPTS_PER_PAGE = 5;
const scriptsPerPageSpent = (target: string) =>
    `Not run: ${target} has been checked with a script ${MAX_SCRIPTS_PER_PAGE} times in this part of the task. A script shows what the page does, not why: read the code that renders the part that is wrong (the file and the function), fix it there, then check the page once without a script.`;
/**
 * Pages a change to a site's look reads before it changes one (see guardRead), and the reads that stay in view meanwhile.
 * At three, a weaker model asked again and again for the fourth page instead of changing one, and stopped (20 Dec, run 2).
 */
const PAGES_AT_ONCE = 8;
const KEEP_PAGES = { files: 12, chars: 64_000 };
const DIFF_LINES = 400;
const OUTPUT_CHARS = 8_000;
const RESUME_PROMPT = 'Continue the task from where you stopped. (The editor resumed it automatically after a temporary problem reaching the AI providers.)';
/** A local address in what a dev server printed. */
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;
const COMPACTED_PROMPT =
    'Continue the task from where you stopped. (The editor summarized the earlier conversation because it had grown too large for the models; re-read any file you need rather than relying on memory of its contents.)';
export interface TurnPlan {
    tier: Tier;
    /** How hard the task is (agent/difficulty.ts): a hard one thinks more on every step. */
    grade?: 'quick' | 'standard' | 'hard';
    tierReason: string;
    /** The user pinned a specific model, so no tier was chosen. */
    pinned: boolean;
    notes: string[];
    /**
     * Carrying on by itself: 'ask' offers it (a long task), 'on' starts with it (the user said yes for this task, or
     * for every long task).
     */
    onItsOwn?: 'ask' | 'on';
    /** What the agent receives: the request, plus the task brief, lessons and relevant files when they apply. */
    agentPrompt: string;
    playbooks: Playbook[];
    /** The request asks for a publish-ready result, so release gates are required. */
    release: boolean;
    /** The user is correcting earlier work. */
    correction: boolean;
    attachments: AttachmentView[];
    /** How many saved lessons were added to the prompt. */
    lessons: number;
    /** Reads attachments inside the turn (so progress shows and Stop works), returning the final prompt and images. */
    prepare?: (turnId: string, signal: AbortSignal) => Promise<{ agentPrompt: string; images: ImagePart[] }>;
    /** A warning that today's limits may not cover this task. */
    capacity?: { level: 'tight' | 'short'; title: string; detail: string };
    /** A "Test my project" run. */
    test?: boolean;
    /** The project's own checks; a complex task that changes code must pass one before it may finish. */
    checks?: ProjectCheck[];
    /** A new request unrelated to the conversation so far: earlier tool output is not resent. */
    fresh?: boolean;
    /** Files whose contents the prompt already includes (ones the user mentioned), so they count as read. */
    knownFiles?: string[];
    /** The tools this kind of task uses (see toolsFor); undefined means all. */
    tools?: string[];
    /** When the task passes its time estimate: the agent is told once to finish what works and report what is left. */
    timeCheckAt?: number;
    /** After this many reads and searches with nothing changed, the agent is told once to make the change. */
    focusAfterReads?: number;
    /** The brief's lines that stop being sent once create_project has set the project up (see setupLines in playbooks). */
    setupLines?: Record<string, string[]>;
    /** The user asked for something to be built, changed, fixed or run (not explained or answered): finishing with nothing done is refused. */
    expectsWork?: boolean;
    /** Plan mode: it reads and writes the plan to .freeagentcoder/plan.md, and changes nothing else. */
    planOnly?: boolean;
    /**
     * Making a site that is there look better, keeping its design (its folder from the workspace root, '' for the workspace).
     * uiOnly: the person said only the look may change, so its setup, packages and workings are not written or run.
     */
    keepDesign?: { folder: string; uiOnly: boolean };
    /** The user asked for sign-in details: the ones given are tried in the app's own form before they are handed over. */
    verifyLogin?: boolean;
    /** Small talk or a general question: this system prompt and only the last few exchanges. */
    chat?: { system: string; history: number };
    /** Open the running app's preview when the task ends ("open the link"). */
    openPreview?: boolean;
    /** The request builds something new, even if it also asks to run it. */
    expectsBuild?: boolean;
    /** Ask for a thumbs up or down at the end (the user shares what the agent learns). */
    rate?: boolean;
}

export interface SessionLogEntry {
    kind: 'agent';
    source: string;
    message: string;
    recovered: boolean;
    action?: string;
}

interface TouchedFile {
    created: boolean;
    before: string;
    after: string;
    diffId: string;
    /** Moved to the trash by a plain delete: Undo brings it back. */
    deleted?: boolean;
}

interface ActiveTurn {
    id: string;
    /** See TurnPlan.expectsWork. */
    expectsWork: boolean;
    /** See TurnPlan.verifyLogin; tried once. */
    verifyLogin?: boolean;
    /** Answers checked so far: a placeholder answer and then the real one are both tried. */
    loginTries?: number;
    /** The API behind the running site was found silent and the agent told, once. */
    apiRaised?: boolean;
    /** The user asked for a script or for Python itself, so writing one is what they want. */
    askedForScript: boolean;
    /** Plan mode: writes go to the plan file only. */
    planOnly?: boolean;
    /** See TurnPlan.keepDesign; Continue carries it on. */
    keepDesign?: { folder: string; uiOnly: boolean };
    /** Sent back because the file the user asked for (a PDF, a deck) was never made: at most twice. */
    deliverableRaised?: number;
    /** The person's asks were checked against the code before it finished (asks.ts): once a task. */
    asksChecked?: boolean;
    /** Pages fetched in this task, and the last thing searched for (what a page is read for when the model does not say). */
    fetches?: number;
    lastSearch?: string;
    /** Ask for a rating at the end. */
    rate?: boolean;
    /** A "Test my project" run: its next steps do not offer the checks again. */
    test?: boolean;
    startedAt: number;
    tokensAtStart: number;
    files: Map<string, TouchedFile>;
    runs: SequencedRun[];
    playbooks: Playbook[];
    release: boolean;
    stopRequested: boolean;
    deep: boolean;
    /** The user let the task carry on by itself: routine approvals are given without asking. */
    onItsOwn?: boolean;
    checks: ProjectCheck[];
    /** Order of edits and command runs, so a check can be matched to the edit before it. */
    seq: number;
    lastEditSeq: number;
    /** `lastEditSeq` as it was when a page was last loaded in a browser, so the same files are not checked twice. */
    pageCheckSeq?: number;
    /** Whether that check found the page working (no errors, not blank). */
    pageCheckClean?: boolean;
    /** What that check found broken (errors, or blank), so the end of the task can still say it when nothing changed since. */
    pageBroken?: { file: string; problem: string };
    /** Each page check the agent made (page and script), at the `seq` it ran at and whether it came back clean. */
    pageChecks: Map<string, { seq: number; ok: boolean; times: number }>;
    /** Browser scripts that failed in this task: guessed ones cost the most and prove the least. */
    failedScripts?: number;
    /** Scripts failed one after another, and the file-edit count they all failed at (see SCRIPTS_GUESSING). */
    failedInARow?: { edits: number; count: number };
    /** Checks with a script per page in this part (see MAX_SCRIPTS_PER_PAGE). */
    scriptedRuns?: Map<string, number>;
    /** Whether a failed guessed script was shown the ones add_resource made (once a task). */
    madeScriptsShown?: boolean;
    /** Content that does not fit has been sent back once already. */
    layoutRaised?: boolean;
    /** A finished app written from tested files in this task, with no screen or style changed since. */
    finishedApp?: boolean;
    /** Pages check_page found not fitting their window and has not seen fit since. */
    unfit?: Map<string, { url?: string; file?: string }>;
    /** A screen change that reloads the whole app has been sent back once already. */
    reloadRaised?: boolean;
    /** `lastEditSeq` as it was when everything was last pressed, so the same files are not pressed twice. */
    pressSeq?: number;
    /** Buttons that do nothing have been sent back once already. */
    pressRaised?: boolean;
    /** What the last agentic test of a running app found wrong, until a later press finds it fixed. */
    appTest?: { url?: string; path?: string; seq: number; text: string; raised?: boolean };
    /** What the user said and attached, without what the editor added: what a personal site's facts must come from. */
    said: string;
    /** Made-up details on a personal site have been sent back once already. */
    factsRaised?: boolean;
    /** The app was used signed in, as a person would, once this task. */
    signInChecked?: boolean;
    /** A walk of a page add_resource made failed and was sent back (once a task). */
    walksRaised?: boolean;
    /** Imports of missing files have been sent back once already. */
    importsRaised?: boolean;
    /** A summary that claimed what the task did not do has been sent back once already. */
    summaryRaised?: boolean;
    /** Open the running app's preview when the task ends. */
    openPreview?: boolean;
    /** What the editor itself verified about a running app (not what the model said), for the report. */
    evidence?: RunEvidence;
    /** Ends an automatic-retry wait early (when the user stops the task). */
    wake?: () => void;
}

interface RunEvidence {
    url: string;
    opens: true | string;
    drawn: 'yes' | 'errors' | 'unconfirmed' | 'unchecked';
    detail?: string;
    seq: number;
}

/** The report lines for a run task: what was opened and seen by the editor, never the model's word. */
function evidenceGates(evidence: RunEvidence | undefined): GateResult[] {
    const starting = evidence?.opens === 'still starting';
    const opened: GateResult = {
        label: evidence ? `Link opens: ${evidence.url}${starting ? ' (still starting)' : ''}` : 'Link opens',
        command: 'Opened by FreeAgentCoder',
        required: true,
        status: !evidence || starting ? 'not_run' : evidence.opens === true ? 'passed' : 'failed',
    };
    if (!evidence || evidence.opens !== true) {
        return [opened];
    }
    const drawn: GateResult = {
        label:
            evidence.drawn === 'yes'
                ? 'Page drawn in a hidden browser, no errors'
                : evidence.drawn === 'errors'
                  ? `Page drawn: ${evidence.detail ?? 'the browser reported errors'}`
                  : evidence.drawn === 'unchecked'
                    ? 'Page drawn: not checked in a browser; open the link to look'
                    : 'Page drawn: not confirmed (a debug server can wait for a debugger); open the link to look',
        command: 'Checked by FreeAgentCoder',
        required: false,
        status: evidence.drawn === 'yes' ? 'passed' : evidence.drawn === 'errors' ? 'failed' : 'not_run',
    };
    return [opened, drawn];
}

export interface SessionOptions {
    /** Record the whole project when each task starts and ends, restorable (off unless the host turns it on). */
    checkpoints?: boolean;
    router: ModelRouter;
    diffs: DiffDocuments;
    post(message: ToWebview): void;
    mode(): PermissionMode;
    log(entry: SessionLogEntry): void;
    features(): { autoRecovery: boolean };
    /** Tokens one task may use before it pauses for the user to continue. 0: no limit. */
    taskTokenLimit(): number;
    /** Serves and checks web pages in the open folder. */
    previews: PagePreviews;
    /** Whether a web page is loaded in a hidden browser before the agent may call it done. */
    checkPages(): boolean;
    /** Whether the person sees the agent's browser working, which they do unless it is a test run. */
    browserVisible?(): boolean;
    /** Has a vision model look at a rendered document, for check_document. */
    reviewDocument?: VisualReview;
    /** The MCP servers the person connected, offered through use_mcp. */
    mcp?: McpHub;
    /** The person's skills, read through use_skill. */
    skills?: () => Skill[];
    /** A fast model's router for the explore helper (see core's explore.ts), or undefined when none is ready. */
    explorer?: () => Promise<ModelRouter | undefined>;
    /**
     * The project as it is when a task ends (git changes, one-step hostable, has checks), for the next steps offered
     * under it; undefined, or a fact left out, and what needs it is not offered.
     */
    projectNow?: (root: string) => Promise<ProjectNow | undefined>;
}

/** One conversation with the engine: runs turns and translates its events for the webview. */
export class AgentSession implements vscode.Disposable {
    /** Its own browser, opened when the agent first needs one and closed after a few idle minutes. */
    private readonly browser = new BrowserDriver();
    /** Files changed so far, over every turn: a page loaded before the last of them is running old code. */
    private filesEdited = 0;
    /** A finished app's screens as add_shop_desk or create_project wrote them, until a screen or style is changed. */
    private testedDesk?: Map<string, string>;
    /**
     * A whole app made from tested files in this chat, none of its screens or styles changed since: kept over Continue
     * and later turns, not only the turn that made it. On 16 Dec a pet salon was told not to re-check its finished app,
     * paused at a token limit, and on Continue ran the button test itself and hunted a fault in the kit for 1.5M tokens.
     */
    private finishedKit = false;
    /** Watches an app left starting at the end of a task, to show its Preview when it is ready. */
    private readyWatch?: ReturnType<typeof setInterval>;
    /** The test account the signed-in check made in this app, used again in later tasks. */
    private checkLogin?: Account;
    /** Normalised errors seen in the current task, for fleet learning: signature → tool and how often. */
    private errorsThisTurn = new Map<string, { tool: string; count: number }>();
    /** The last check of the task that failed and has not passed since (a build, a page check, diagnose): for "where it stands". */
    private problemThisTurn?: { tool: string; text: string };
    /** Why the current task stopped short, as the agent named it (StopCause), or "session-error". */
    private stopCause?: string;
    /** Pages read since the last change, in a change to a site's look (see guardRead). */
    private readonly pagesRead = new Set<string>();
    /** Reads held back by guardRead since the last change: one, and the rest go through. */
    private readsHeld = 0;
    private local?: LocalAgent;
    /** The id of the task that ran last. */
    private endedTurnId?: string;
    private localRoot?: string;
    /** Snapshots of the whole project at the start and end of each task, restorable (see ShadowCheckpoints). */
    private shadow?: ShadowCheckpoints;
    /** The checks of the task's earlier parts (before a Continue or Wrap up), which its gates and summary count. */
    private taskRuns: SequencedRun[] = [];
    /** The tools that have run in this task, so "✓ check_page" in a summary is not read as a command that never ran. */
    private taskTools = new Set<string>();
    /** Where the last part left its count of steps and its last edit, so a continued task carries on from there. */
    private carried = { seq: 0, lastEditSeq: 0 };
    /** The task's TurnPlan.keepDesign, for its Continue and Wrap up parts (their own plan reads "Continue", not the ask). */
    private taskKeepDesign?: { folder: string; uiOnly: boolean };
    /** The checkpoint taken before a keepDesign task's first part: where the site goes back to if the task leaves it broken. */
    private taskStart?: { sha: string; label: string };
    /** The task's request in the person's own words, kept through Continue (AgentOptions.request). */
    private taskRequest: string | undefined;
    /** When the task began (its first part): a page older than this was there before it (see guardWrite). */
    private taskBegan = 0;
    /** Pages this task was already told it would drop workings from, outside a change to the look: the second try goes in. */
    private readonly workingsWarned = new Set<string>();
    /** How long the agent's history was at each checkpoint of this window: "restore files and chat" sets it back. */
    private readonly chatAt = new Map<string, number>();
    private creating?: Promise<LocalAgent>;
    private abort?: AbortController;
    private turn?: ActiveTurn;
    private runPromise?: Promise<void>;
    private pendingRestore?: { messages: Message[]; todos: Todo[] };
    private readonly approvals = new Map<string, (decision: ApprovalDecision) => void>();
    private approvalCount = 0;
    private turnCount = 0;
    private undoableTurn?: string;
    /** What the user said in the earlier turns of this chat (see userWords). */
    private chatWords: string[] = [];
    /** A picture was attached in this chat: what it says cannot be read here, so no fact is taken off a page. */
    private sawPictures = false;
    /**
     * The check_page scripts add_resource made in this chat, one a page: a later task in the same chat (adding a budget
     * to the expenses app) guessed three scripts with the expenses page's own one made a task earlier.
     */
    private chatScripts: { url: string; script: string }[] = [];
    lastTier?: Tier;
    /** Carried into follow-ups like "continue", so the same checks still apply. */
    lastPlaybooks: Playbook[] = [];
    lastRelease = false;

    constructor(private readonly options: SessionOptions) {}

    get running(): boolean {
        return this.turn !== undefined;
    }

    get turnId(): string | undefined {
        return this.turn?.id;
    }

    /** The newest task's id, running or ended: buttons offered after it (plan mode's "Build this") go under it. */
    get lastTurnId(): string | undefined {
        return this.turn?.id ?? this.endedTurnId;
    }

    /** Whether the running task carries on by itself, giving routine approvals without asking. */
    get onItsOwn(): boolean {
        return !!this.turn?.onItsOwn;
    }

    /**
     * Lets the running task carry on by itself, or stops it doing so. It then allows the routine steps it would have
     * asked about; anything risky (a dangerous command, a file outside the project) still waits for the user.
     */
    setOnItsOwn(on: boolean): void {
        if (!this.turn) {
            return;
        }
        this.turn.onItsOwn = on;
        this.options.post({ type: 'autonomy', turnId: this.turn.id, on });
    }

    /** Whether this chat already has earlier work the user could be correcting. */
    get hasHistory(): boolean {
        return (this.local?.agent.messages.length ?? 0) > 0 || !!this.pendingRestore?.messages.length;
    }

    /** Files in the local code index, once it has been built. */
    get indexedFiles(): number | undefined {
        return this.local?.codeIndex.fileCount || undefined;
    }

    /**
     * Everything the user has said and attached in this chat, without what the editor added. Kept here, not read
     * back from the conversation: earlier turns are folded into one note to save tokens.
     */
    private userWords(turn: ActiveTurn): string {
        return [...this.chatWords, turn.said].join('\n');
    }

    /** Where this window's dev server for the project is answering now, if one is. */
    servingAddress(): string | undefined {
        return this.runningApps().find((app) => app.address && !app.errors.length && !app.starting)?.address;
    }

    /** The agent's latest non-empty reply. */
    lastReply(): string {
        const messages = this.local?.agent.messages ?? [];
        for (let i = messages.length - 1; i >= 0; i--) {
            const message = messages[i];
            if (message.role === 'assistant' && message.content.trim()) {
                return message.content;
            }
        }
        return '';
    }

    usageInfo(): { sessionTokens: number; contextTokens: number; contextLimit: number; contextParts?: { instructions: number; tools: number; chat: number; results: number } } {
        const agent = this.local?.agent;
        if (!agent) {
            return { sessionTokens: 0, contextTokens: 0, contextLimit: 0 };
        }
        return {
            sessionTokens: agent.usage.inputTokens + agent.usage.outputTokens,
            contextTokens: agent.contextTokens(),
            contextLimit: agent.contextLimit(),
            contextParts: agent.contextParts(),
        };
    }

    /** The conversation as the agent sees it, for saving to history. While a task runs, only its finished steps. */
    snapshot(): { messages: Message[]; todos: Todo[] } {
        const agent = this.local?.agent;
        if (agent) {
            return { messages: settledMessages([...agent.messages]), todos: [...agent.todos] };
        }
        return { messages: [...(this.pendingRestore?.messages ?? [])], todos: [...(this.pendingRestore?.todos ?? [])] };
    }

    /** Continue a saved conversation: the agent gets its earlier messages and plan back. */
    async restore(messages: Message[], todos: Todo[]): Promise<void> {
        await this.newChat();
        this.chatWords = messages.flatMap((m) => (m.role === 'user' && !m.synthetic ? [usersWords(m.content)] : []));
        if (this.local) {
            this.local.agent.messages = [...messages];
            this.local.agent.todos = [...todos];
        } else {
            this.pendingRestore = { messages, todos };
        }
    }

    /** Files most related to a request, from the project's local search index. */
    async relevantFiles(cwd: string, query: string, limit: number): Promise<SearchHit[]> {
        const local = await this.ensureAgent(cwd);
        await local.codeIndex.ensureFresh();
        return local.codeIndex.search(query, limit);
    }

    run(cwd: string, prompt: string, plan: TurnPlan): Promise<void> {
        this.errorsThisTurn = new Map();
        this.problemThisTurn = undefined;
        this.runPromise = this.execute(cwd, prompt, plan);
        return this.runPromise;
    }

    /** The errors the last task hit, with how often each came back. */
    turnErrors(): { signature: string; tool: string; count: number; repeats: number }[] {
        return [...this.errorsThisTurn].map(([signature, e]) => ({ signature, tool: e.tool, count: e.count, repeats: Math.max(0, e.count - 1) }));
    }

    /** A note for the running task, read at its next step without stopping it; false when no task is running. */
    steer(text: string): boolean {
        return !!this.turn && !this.turn.stopRequested && !!this.local?.agent.steer(text);
    }

    /** Notes the task ended before reading, for the next message. */
    unreadNotes(): string[] {
        return this.local?.agent.unreadSteering() ?? [];
    }

    stop(): void {
        if (!this.turn) {
            return;
        }
        this.turn.stopRequested = true;
        this.turn.wake?.();
        this.abort?.abort();
        for (const resolve of [...this.approvals.values()]) {
            resolve({ allow: false, feedback: 'The user stopped the task.' });
        }
    }

    resolveApproval(id: string, decision: ApprovalDecision): void {
        this.approvals.get(id)?.(decision);
    }

    setMode(mode: PermissionMode): void {
        if (this.local) {
            this.local.agent.permissions.mode = mode;
        }
    }

    async newChat(): Promise<void> {
        this.stop();
        await this.runPromise?.catch(() => undefined);
        this.local?.agent.clear();
        this.pendingRestore = undefined;
        this.undoableTurn = undefined;
        this.chatWords = [];
        this.sawPictures = false;
        this.chatScripts = [];
        this.testedDesk = undefined;
        this.finishedKit = false;
        this.lastTier = undefined;
        this.lastPlaybooks = [];
        this.lastRelease = false;
        this.options.diffs.clear();
    }

    async undo(turnId: string): Promise<void> {
        const local = this.local;
        if (this.running || !local || turnId !== this.undoableTurn) {
            this.options.post({ type: 'toast', level: 'error', message: 'Only the latest changes can be undone, after the task has finished.' });
            return;
        }
        this.undoableTurn = undefined;
        const result = await local.agent.undo();
        if (!result) {
            this.options.post({ type: 'toast', level: 'info', message: 'There is nothing to undo.' });
            return;
        }
        this.options.post({
            type: 'undone',
            turnId,
            restored: result.restored.map((p) => displayPath(local.workspace, p)),
            deleted: result.deleted.map((p) => displayPath(local.workspace, p)),
        });
    }

    /**
     * One file put back as it was before the task, the rest kept (master plan §5.2 #4: undo per file, not only all
     * together). Only while the file is still as the task left it: a change made since is never overwritten.
     */
    async undoFile(turnId: string, file: string, diffId: string, created: boolean): Promise<void> {
        const root = this.localRoot;
        const snapshot = this.options.diffs.get(diffId);
        if (this.running || !root || !snapshot) {
            this.options.post({ type: 'toast', level: 'error', message: this.running ? 'Wait for the task to finish, then undo the file.' : 'That change is too old to undo here. Open its diff to copy what you need.' });
            return;
        }
        const target = path.resolve(root, file);
        const now = await fs.readFile(target, 'utf8').catch(() => undefined);
        const same = (a: string | undefined, b: string) => a !== undefined && a.replace(/\r\n/g, '\n') === b.replace(/\r\n/g, '\n');
        if (!same(now, snapshot.after)) {
            this.options.post({ type: 'toast', level: 'error', message: `${file} has changed since the task, so it was not put back. Open its diff to see what the task did.` });
            return;
        }
        try {
            if (created) {
                await vscode.workspace.fs.delete(vscode.Uri.file(target), { useTrash: true });
            } else {
                await fs.writeFile(target, snapshot.before, 'utf8');
            }
        } catch (error) {
            this.options.post({ type: 'toast', level: 'error', message: `Could not put ${file} back: ${String((error as Error).message ?? error)}` });
            return;
        }
        this.options.post({ type: 'fileUndone', turnId, path: file });
    }

    resetWorkspace(): void {
        if (this.running) {
            return;
        }
        this.local?.processes.killAll();
        this.local = undefined;
        this.localRoot = undefined;
    }

    dispose(): void {
        this.stop();
        clearInterval(this.readyWatch);
        this.local?.processes.killAll();
        void this.browser.close();
    }

    private async execute(cwd: string, prompt: string, plan: TurnPlan): Promise<void> {
        // Continue and Wrap up carry on the same task: its earlier parts' checks still count (a Wrap up's summary was sent
        // back for a check_api that had run in the part before it).
        const carriesOn = prompt === CONTINUE_PROMPT || prompt === WRAP_UP_PROMPT;
        if (!carriesOn) {
            this.taskRuns = [];
            this.taskTools.clear();
            this.carried = { seq: 0, lastEditSeq: 0 };
            this.taskKeepDesign = plan.keepDesign;
            this.taskStart = undefined;
            this.taskBegan = Date.now();
            this.workingsWarned.clear();
            // The task's request in the person's words, for tools that plan from it (Continue keeps the one it carries on).
            this.taskRequest = prompt;
        }
        const turnId = `turn-${Date.now().toString(36)}-${++this.turnCount}`;
        this.endedTurnId = turnId;
        const turn: ActiveTurn = {
            id: turnId,
            askedForScript: /\b(?:python|script|\.py\b|python-pptx|code\s+(?:to|that)\s+(?:makes?|generates?|builds?))\b/i.test(prompt),
            planOnly: plan.planOnly,
            keepDesign: this.taskKeepDesign,
            said: prompt,
            openPreview: plan.openPreview,
            startedAt: Date.now(),
            tokensAtStart: 0,
            files: new Map(),
            runs: [],
            playbooks: plan.playbooks,
            expectsWork: !!plan.expectsWork,
            verifyLogin: !!plan.verifyLogin,
            release: plan.release,
            rate: plan.rate,
            test: plan.test,
            stopRequested: false,
            deep: plan.tier === 'deep',
            checks: plan.checks ?? [],
            // A continued task counts on: a check passed in its earlier part still stands unless a file changed since.
            seq: this.carried.seq,
            lastEditSeq: this.carried.lastEditSeq,
            pageChecks: new Map(),
        };
        this.turn = turn;
        this.lastTier = plan.tier;
        this.lastPlaybooks = plan.playbooks;
        this.lastRelease = plan.release;
        this.options.post({
            type: 'turnStart',
            turnId: turn.id,
            prompt,
            tier: plan.tier,
            grade: plan.grade,
            tierReason: plan.tierReason,
            pinned: plan.pinned,
            playbooks: plan.playbooks.map((p) => p.name),
            at: turn.startedAt,
            attachments: plan.attachments.length ? plan.attachments : undefined,
            correction: plan.correction || undefined,
            lessons: plan.lessons || undefined,
            test: plan.test || undefined,
        });
        if (plan.capacity) {
            this.options.post({ type: 'capacity', turnId: turn.id, ...plan.capacity });
        }
        for (const note of plan.notes) {
            this.options.post({ type: 'notice', turnId: turn.id, message: note, level: 'info' });
        }
        if (plan.onItsOwn === 'on') {
            this.setOnItsOwn(true);
        } else if (plan.onItsOwn === 'ask') {
            this.options.post({ type: 'autonomyOffer', turnId: turn.id });
        }

        let reason: TurnEndReason = 'error';
        let steps = 0;
        this.stopCause = undefined;
        this.pagesRead.clear();
        this.readsHeld = 0;
        try {
            const local = await this.ensureAgent(cwd, turn.id);
            if (turn.stopRequested) {
                reason = 'aborted';
                return;
            }
            const agent = local.agent;
            agent.permissions.mode = this.options.mode();
            // Running a project is a short job: if it has not worked by then, the user should hear why instead of waiting.
            // Start counts carry over "Continue": only a new request starts them again.
            if (plan.fresh) {
                local.processes.newTask();
            }
            const limit = this.options.taskTokenLimit();
            // Running alone is a short job; "create the whole project and run it" is a build, and its budget is a build's
            // (a full-stack app paused every 300K tokens five times while it was being written).
            const onlyRun = plan.playbooks.some((p) => p.id === 'run') && !plan.playbooks.some((p) => p.id !== 'run') && !plan.expectsBuild;
            agent.maxTurnTokens = limit > 0 && onlyRun ? Math.min(limit, 150_000) : limit;
            turn.tokensAtStart = agent.usage.inputTokens + agent.usage.outputTokens;
            this.abort = new AbortController();

            let input = plan.agentPrompt;
            let images: ImagePart[] | undefined;
            if (plan.prepare) {
                const prepared = await plan.prepare(turn.id, this.abort.signal);
                if (turn.stopRequested) {
                    reason = 'aborted';
                    return;
                }
                input = prepared.agentPrompt;
                images = prepared.images;
                this.sawPictures ||= !!images?.length;
            }
            // Attachments are read into the request: a CV the user gave is where a portfolio's facts come from.
            turn.said = `${prompt}\n${usersWords(input)}`;

            let compacted = false;
            for (let attempt = 0, first = true; ; first = false) {
                const outcome = await this.runAgent(agent, input, turn.id, first ? images : undefined, {
                    fresh: first && plan.fresh,
                    knownFiles: first ? plan.knownFiles : undefined,
                    tools: plan.tools,
                    // Quick tasks need little thinking, hard ones as much as the model gives, the rest a medium amount: left to
                    // the provider's default, Nemotron Ultra thought for 2m 38s on one step of a small tuition app (28 Nov).
                    effort: plan.tier === 'fast' ? 'low' : plan.grade === 'hard' ? 'high' : 'medium',
                    // A hard task stays on strong models: it waits a little for one that is cooling down rather than
                    // going on with a weak fallback, which in the release check ignored the page check twice.
                    strong: plan.grade === 'hard',
                    system: plan.chat?.system,
                    history: plan.chat?.history,
                    timeCheckAt: plan.timeCheckAt,
                    focusAfterReads: plan.focusAfterReads,
                    setupLines: plan.setupLines,
                    // A new look works across all the site's pages: they stay in view instead of being read again and again.
                    ...(this.taskKeepDesign ? { keepReads: KEEP_PAGES } : {}),
                });
                steps += outcome.steps;
                reason = outcome.reason;
                if (reason === 'budget') {
                    this.options.post({
                        type: 'notice',
                        turnId: turn.id,
                        level: 'warn',
                        message: `Paused after ${compactNumber(agent.usage.inputTokens + agent.usage.outputTokens - turn.tokensAtStart)} tokens. Nothing is lost.`,
                    });
                }
                if (reason !== 'error' || outcome.error === undefined) {
                    break;
                }
                const recoveryOn = this.options.features().autoRecovery;
                // Too big for every model: summarize the earlier conversation once and carry on.
                if (recoveryOn && !compacted && !turn.stopRequested && isContextTooLarge(outcome.error) && this.abort) {
                    compacted = true;
                    this.options.post({
                        type: 'notice',
                        turnId: turn.id,
                        level: 'info',
                        message: "The conversation grew larger than your models accept. Summarizing the earlier part and continuing…",
                    });
                    try {
                        for await (const event of agent.compact(this.abort.signal, 'forced')) {
                            this.forward(turn.id, event);
                        }
                        this.options.log({ kind: 'agent', source: 'Task', message: outcome.error, recovered: true, action: 'Summarized the conversation and resumed' });
                        input = COMPACTED_PROMPT;
                        continue;
                    } catch (error) {
                        this.options.log({ kind: 'agent', source: 'Task', message: errorMessage(error), recovered: false, action: 'Summarizing the conversation failed' });
                    }
                }
                const recovery = turn.stopRequested || !recoveryOn ? undefined : recoveryFor(outcome.error, attempt++);
                if (!recovery) {
                    this.postError(turn.id, outcome.error);
                    const retries = attempt - 1;
                    this.options.log({
                        kind: 'agent',
                        source: 'Task',
                        message: outcome.error,
                        recovered: false,
                        action: retries > 0
                            ? `Stopped after ${retries} automatic ${retries === 1 ? 'retry' : 'retries'}`
                            : recoveryOn
                              ? 'Stopped the task and explained what to do'
                              : 'Stopped the task (automatic recovery is off)',
                    });
                    break;
                }
                this.options.log({ kind: 'agent', source: 'Task', message: outcome.error, recovered: true, action: recovery.action });
                this.options.post({
                    type: 'notice',
                    turnId: turn.id,
                    level: 'warn',
                    message: `${recovery.explanation} Retrying automatically in ${Math.round(recovery.delayMs / 1000)}s. Press Stop to cancel.`,
                });
                await this.pause(turn, recovery.delayMs);
                if (turn.stopRequested) {
                    reason = 'aborted';
                    break;
                }
                input = RESUME_PROMPT;
            }
        } catch (error) {
            if (turn.stopRequested) {
                reason = 'aborted';
            } else {
                // Broke outside the agent's own steps (setting up the agent, preparing the request): named, never "unknown".
                this.stopCause ??= 'session-error';
                this.postError(turn.id, errorMessage(error));
                this.options.log({ kind: 'agent', source: 'Task', message: errorMessage(error), recovered: false, action: 'Stopped the task and showed the error' });
            }
        } finally {
            await this.finish(turn, reason, steps);
        }
    }

    private async runAgent(
        agent: LocalAgent['agent'],
        input: string,
        turnId: string,
        images?: ImagePart[],
        turnOptions: { fresh?: boolean; knownFiles?: string[]; tools?: string[]; effort?: 'low' | 'medium' | 'high'; strong?: boolean; system?: string; history?: number; timeCheckAt?: number; focusAfterReads?: number; setupLines?: Record<string, string[]>; keepReads?: { files: number; chars: number } } = {},
    ): Promise<{ reason: TurnEndReason; steps: number; error?: string }> {
        let reason: TurnEndReason = 'error';
        let steps = 0;
        let error: string | undefined;
        // The project before the task touches it, and after: any of these can be restored, whatever changed it.
        // The request's own first line: `said` also carries the text of attached files.
        const task = (this.turn?.said ?? input).split('\n')[0]!.replace(/\s+/g, ' ').trim().slice(0, 90);
        const before = await this.shadow?.snapshot(`Before: ${task}`).catch(() => undefined);
        if (before) {
            this.chatAt.set(before, agent.messages.length);
            if (this.taskKeepDesign && !this.taskStart) {
                this.taskStart = { sha: before, label: `Before: ${task}` };
            }
        }
        try {
            return await this.runAgentSteps(agent, input, turnId, images, turnOptions, reason, steps, error);
        } finally {
            void this.shadow
                ?.snapshot(`After: ${task}`)
                .then((after) => after && this.chatAt.set(after, agent.messages.length))
                .catch(() => undefined);
        }
    }

    /**
     * In a change to the look of a site (keepDesign), when the last look at the page still found errors, or the task
     * stopped because its edits kept failing to go in: the site is put back as it was before the task, the changed version
     * kept as a checkpoint, and the person told plainly. Whether it did; never for other tasks, where half the work done
     * is still work.
     */
    private async putBackIfBroken(turn: ActiveTurn, reason: TurnEndReason): Promise<boolean> {
        const start = this.taskStart;
        const editsFailed = reason === 'error' && this.stopCause === 'weak-edits';
        if (!this.taskKeepDesign || !start || !this.shadow || (!editsFailed && turn.pageCheckClean !== false)) {
            return false;
        }
        // At a pause or a stop, only a look taken after the last change counts: one from before it may be about a page since fixed.
        // A finished task's page was looked at again by its review.
        if (reason !== 'completed' && !editsFailed && !(Math.max(-1, ...[...turn.pageChecks.values()].map((c) => c.seq)) >= turn.lastEditSeq)) {
            return false;
        }
        const result = await this.shadow.restore(start.sha, start.label);
        if (!result.restored) {
            return false;
        }
        this.taskStart = undefined;
        this.local?.agent.messages.push({
            role: 'user',
            synthetic: true,
            content: `[FreeAgentCoder put the site back as it was before this task ("${start.label}"): ${editsFailed ? 'too many edits did not go in' : 'the page still showed errors after the changes'}. Every file is as it was then; read files again before any new change.]`,
        });
        this.options.post({
            type: 'notice',
            turnId: turn.id,
            level: 'warn',
            message: `${editsFailed ? 'Too many of the changes did not go in cleanly' : 'The page still showed errors after these changes'}, so your site is back exactly as it was before this task. Nothing of yours is lost: the changed version is saved too, under Checkpoints, if you want to look at it.`,
        });
        return true;
    }

    /** The project's checkpoints, newest first (empty when checkpoints cannot work here). */
    async checkpoints(root?: string): Promise<Checkpoint[]> {
        // After a restart nothing has run yet, and this is exactly when a person comes to get something back.
        if (!this.shadow && root && this.options.checkpoints) {
            this.shadow = new ShadowCheckpoints(root);
        }
        return (await this.shadow?.list().catch(() => [])) ?? [];
    }

    /** What restoring a checkpoint would change ("M server/app.ts"), and whether the chat can go back with it. */
    async checkpointPreview(sha: string): Promise<{ changes: string[]; chat: boolean }> {
        return { changes: (await this.shadow?.changes(sha).catch(() => [])) ?? [], chat: this.chatAt.has(sha) };
    }

    /**
     * Puts the whole project back as it was at a checkpoint; the present is recorded first, so it can be undone. With
     * `withChat`, what the agent remembers goes back to that point too (Cline's "files and chat"), so it never builds on
     * a conversation that no longer matches the files.
     */
    async restoreCheckpoint(sha: string, label: string, withChat = false): Promise<{ ok: boolean; message: string }> {
        const local = this.local;
        if (this.running || !this.shadow) {
            return { ok: false, message: this.running ? 'Wait for the task to finish, or stop it, then restore.' : 'There are no checkpoints for this project yet.' };
        }
        const result = await this.shadow.restore(sha, label);
        if (!result.restored) {
            return { ok: false, message: 'The checkpoint could not be restored. Nothing was changed.' };
        }
        const at = withChat ? this.chatAt.get(sha) : undefined;
        if (local && at !== undefined && at <= local.agent.messages.length) {
            local.agent.messages = local.agent.messages.slice(0, at);
            local.agent.todos = [];
            local.agent.messages.push({ role: 'user', synthetic: true, content: `[The user restored the project and this conversation to "${label}". What came after it is undone.]` });
        } else {
            local?.agent.messages.push({
                role: 'user',
                synthetic: true,
                content: `[The user restored the whole project to the checkpoint "${label}". Files may differ from what you saw earlier; read them again before editing.]`,
            });
        }
        const removed = result.removed.length ? ` ${result.removed.length} file${result.removed.length === 1 ? '' : 's'} added since were removed.` : '';
        const chat = at !== undefined ? ' The agent remembers the chat only up to that point too.' : '';
        return { ok: true, message: `Restored to "${label}".${removed}${chat} The state before the restore is kept as a checkpoint, so this can be undone.` };
    }

    private async runAgentSteps(
        agent: LocalAgent['agent'],
        input: string,
        turnId: string,
        images: ImagePart[] | undefined,
        turnOptions: { fresh?: boolean; knownFiles?: string[]; tools?: string[]; effort?: 'low' | 'medium' | 'high'; strong?: boolean; system?: string; history?: number; timeCheckAt?: number; focusAfterReads?: number; setupLines?: Record<string, string[]>; keepReads?: { files: number; chars: number } },
        reason: TurnEndReason,
        steps: number,
        error: string | undefined,
    ): Promise<{ reason: TurnEndReason; steps: number; error?: string }> {
        for await (const event of agent.run(input, { signal: this.abort?.signal, images, ...turnOptions })) {
            if (event.type === 'done') {
                reason = event.reason;
                steps = event.steps;
                this.stopCause = event.cause;
            } else if (event.type === 'error') {
                error = event.message;
            } else {
                if (event.type === 'tool_end' && event.result.isError && !event.denied) {
                    const signature = errorSignature(event.call.name, event.result.content);
                    const seen = this.errorsThisTurn.get(signature);
                    this.errorsThisTurn.set(signature, { tool: event.call.name, count: (seen?.count ?? 0) + 1 });
                }
                // The checks that say whether the work works: the last one that failed, until the same check passes.
                if (event.type === 'tool_end' && !event.denied && CHECKING_TOOLS.has(event.call.name)) {
                    if (event.result.isError) {
                        this.problemThisTurn = { tool: event.call.name, text: problemLine(event.result.content) };
                    } else if (this.problemThisTurn?.tool === event.call.name) {
                        this.problemThisTurn = undefined;
                    }
                }
                this.forward(turnId, event);
            }
        }
        return { reason, steps, error };
    }

    private pause(turn: ActiveTurn, ms: number): Promise<void> {
        return new Promise((resolve) => {
            const timer = setTimeout(done, ms);
            function done(): void {
                clearTimeout(timer);
                turn.wake = undefined;
                resolve();
            }
            turn.wake = done;
        });
    }

    private async finish(turn: ActiveTurn, reason: TurnEndReason, steps: number): Promise<void> {
        for (const resolve of [...this.approvals.values()]) {
            resolve({ allow: false, feedback: 'The task ended before this was approved.' });
        }
        const files: ChangedFile[] = [];
        for (const [path, file] of turn.files) {
            if (file.deleted) {
                files.push({ path, created: false, deleted: true, added: 0, removed: 0, diffId: file.diffId });
                continue;
            }
            const diff = lineDiff(file.before, file.after, 0);
            const added = diff.filter((l) => l.kind === 'add').length;
            const removed = diff.filter((l) => l.kind === 'del').length;
            if (added || removed || file.created) {
                files.push({ path, created: file.created, added, removed, diffId: file.diffId });
            }
        }

        // Everything that needs the disk is read before the turn is marked over, so a new task cannot start in between.
        // The project as it is now (git, one-step publish, checks), for the next steps under the task: read alongside the rest.
        const projectNow = reason !== 'aborted' && this.localRoot && this.options.projectNow ? this.options.projectNow(this.localRoot).catch(() => undefined) : undefined;
        const gates =
            turn.playbooks.length && (turn.runs.length || turn.files.size) && this.localRoot
                ? await gateResults(turn.playbooks, [...this.taskRuns, ...turn.runs], turn.release, this.localRoot, turn.files.keys(), turn.lastEditSeq).catch(() => undefined)
                : undefined;
        // The report on a running app, only when the task started one (installing a tool alone has no link to show).
        if (gates && turn.playbooks.some((p) => p.id === 'run') && (turn.runs.some((r) => r.background) || this.runningApps().length > 0)) {
            const app = this.runningApps().find((a) => a.address);
            const starting = !!app?.starting && !app.errors.length;
            if (starting) {
                turn.evidence = { url: app!.address!, opens: 'still starting', drawn: 'unchecked', seq: turn.lastEditSeq };
            } else if (app?.address && (!turn.evidence || turn.evidence.url !== app.address || turn.evidence.opens !== true)) {
                const opens = await httpProbe(app.address);
                turn.evidence = { url: app.address, opens, drawn: app.errors.length ? 'errors' : 'unchecked', detail: app.errors[0], seq: turn.lastEditSeq };
            }
            gates.push(...evidenceGates(turn.evidence));
            if (starting && reason !== 'aborted' && reason !== 'error') {
                this.options.post({
                    type: 'notice',
                    turnId: turn.id,
                    level: 'info',
                    message: 'The app is still starting (a first Flutter web build takes one to two minutes). A Preview button appears here as soon as it answers.',
                });
                this.watchUntilReady(turn.id);
            } else if (reason !== 'aborted' && reason !== 'error') {
                const e = turn.evidence;
                const truth = !e
                    ? 'The app is not running: no server was started that answers. The reply above is not verified.'
                    : e.opens !== true
                      ? `The app is not reachable: FreeAgentCoder opened ${e.url} and ${e.opens}. The reply above is not verified.`
                      : e.drawn === 'errors'
                        ? `The app opens at ${e.url} but shows an error: ${e.detail ?? 'see the output above'}.`
                        : undefined;
                if (truth) {
                    this.options.post({ type: 'notice', turnId: turn.id, level: 'warn', message: truth });
                }
            }
        }
        if (turn.appTest && reason !== 'aborted' && reason !== 'error') {
            const left = turn.appTest.text.split('\n').filter((line) => line.startsWith('- ')).map((line) => line.slice(2));
            this.options.post({
                type: 'notice',
                turnId: turn.id,
                level: 'warn',
                message: `The agentic test still finds ${left.length === 1 ? 'a problem' : `${left.length} problems`}: ${left.slice(0, 3).join('; ')}${left.length > 3 ? '; and more' : ''}. Send "fix the buttons" to carry on.`,
            });
        }
        const preview = reason === 'aborted' || reason === 'error' ? undefined : await this.previewFor(turn).catch(() => undefined);
        // A built app too (9 Dec: the desk upgrade's build threw "Suspense is not defined" and nobody was told).
        if (reason === 'completed' && (preview?.kind === 'file' || codeChanged(turn.files.keys()))) {
            // The agent may finish only so many times; if it changed the page after its last check, say how it stands.
            await this.pageReview(turn, '', true).catch(() => undefined);
        }
        const missing = await this.missingFiles(turn).catch(() => []);
        if (missing.length) {
            this.options.post({
                type: 'notice',
                turnId: turn.id,
                level: 'warn',
                message: `${missing.length} of the ${turn.files.size} files this task wrote ${missing.length === 1 ? 'is' : 'are'} no longer on disk (${missing.slice(0, 3).join(', ')}${missing.length > 3 ? '…' : ''}). They were written, then removed: by a command the task ran, a sync tool such as OneDrive, or Undo. Check the commands above, or ask for them to be written again.`,
            });
        }
        const inProject = this.localRoot ? await removeCookieJars(this.localRoot, turn.startedAt).catch(() => []) : [];
        // And the ones the commands saved anywhere else (run 9: /tmp/e2e-cookies.txt), by the names they gave.
        const named = this.local?.processes.removeCookieJars() ?? [];
        const jars = [...new Set([...inProject, ...named.filter((file) => !inProject.some((p) => file.replace(/\\/g, '/').endsWith(p)))])];
        if (jars.length) {
            this.options.post({
                type: 'notice',
                turnId: turn.id,
                level: 'info',
                message: `Removed ${jars.join(', ')}: the sign-in cookies curl saved during the checks above. They hold a live session, so they are not left behind.`,
            });
        }
        const project = await projectNow;
        this.taskRuns.push(...turn.runs);
        this.carried = { seq: turn.seq, lastEditSeq: turn.lastEditSeq };
        this.chatWords.push(turn.said);
        this.turn = undefined;
        this.abort = undefined;

        // Plain web files have no build or tests: their gates would all read "Skipped" ("0 of 4 passed" on a finished game).
        // The check they do have is the browser.
        if (gates?.length && gates.every((gate) => !gate.required && gate.status === 'not_run')) {
            gates.splice(0, gates.length);
            if (turn.pageCheckSeq !== undefined) {
                const fresh = turn.pageCheckSeq === turn.lastEditSeq;
                gates.push({
                    label: 'Loaded in a browser, desktop and phone width',
                    command: 'check_page',
                    required: false,
                    status: !fresh ? 'not_run' : turn.pageCheckClean ? 'passed' : 'failed',
                });
            }
        }
        // A paused task is not done, so it has no quality report yet: "1 required check not passing" and a build "Not run"
        // on a task that was still fixing its build read as a failure (the owner, 28 Nov). Where it stands says what is left.
        const paused = reason === 'budget' || reason === 'max_steps';
        if (gates && !paused) {
            this.options.post({
                type: 'checks',
                turnId: turn.id,
                playbooks: turn.playbooks.map((p) => p.name),
                gates,
                security: [...new Set(turn.playbooks.flatMap((p) => p.security))],
                release: turn.release ? [...new Set(turn.playbooks.flatMap((p) => p.release))] : [],
            });
        }

        const agent = this.local?.agent;
        const tokens = agent ? agent.usage.inputTokens + agent.usage.outputTokens - turn.tokensAtStart : 0;
        const standing = reason !== 'completed' ? standingOf(agent?.todos ?? [], this.problemThisTurn?.text) : undefined;
        await this.noteForNextSession(standing, reason, turn.said ?? '').catch(() => undefined);
        // A change to the look that leaves the page showing errors, after its reviews: the site goes back as it was, by
        // itself (20 Dec: a restyle patched forward for an hour and handed back a worse site). The attempt is kept.
        const restored = (reason === 'completed' || reason === 'budget' || reason === 'error') && files.length > 0 ? await this.putBackIfBroken(turn, reason).catch(() => false) : false;
        if (restored) {
            files.length = 0;
        }
        const canUndo = files.length > 0 && !!agent?.canUndo;
        if (canUndo) {
            this.undoableTurn = turn.id;
        }
        const cause = reason !== 'completed' && reason !== 'aborted' && this.stopCause ? this.stopCause : undefined;
        // A task that should have built something and did nothing at all: the end card says so instead of "Done".
        const idle = reason === 'completed' && expectsWork(turn) && !this.workDone(turn);
        // What was really checked: from tool results, never from the reply (master plan §5.2 #14).
        const proof = proofOf(this.taskRuns, turn.lastEditSeq, {
            page: turn.pageChecks.size ? { ok: !!turn.pageCheckClean, seq: turn.pageCheckClean ? (turn.pageCheckSeq ?? turn.lastEditSeq) : turn.lastEditSeq } : undefined,
            pressed: turn.pressSeq !== undefined ? { ok: !turn.appTest, seq: turn.pressSeq, problems: turn.appTest ? 'problems found' : undefined } : undefined,
        });
        // Two or three next steps from what the task really did and the project as it is now (the redesign brief's State C).
        const next = nextActions({ reason, cause, idle, files, preview, proof, standing, test: turn.test, commands: turn.runs.map((r) => r.command) }, project);
        this.options.post({
            type: 'turnEnd',
            turnId: turn.id,
            reason,
            ...(cause ? { cause } : {}),
            steps,
            durationMs: Date.now() - turn.startedAt,
            tokens,
            files,
            canUndo,
            preview,
            // Did it do the work, or only talk about it? Changed files, a check that passed, or a server it started.
            worked: files.length > 0 || !!gates?.some((g) => g.status === 'passed') || turn.runs.some((r) => r.background),
            ...(idle ? { idle: true } : {}),
            ...(restored ? { restored: true } : {}),
            proof,
            ...(turn.rate && reason !== 'aborted' ? { rate: true } : {}),
            // A task that did not finish says where it stands: the plan and the last check that failed.
            ...withStanding(standing),
            ...(next.length ? { next } : {}),
        });
        this.options.post({ type: 'usage', ...this.usageInfo() });
    }

    /**
     * The dot-agents memory note (MEMORY_NOTE): written when a task stops before it is finished, removed when one
     * finishes. Only in a project that keeps agent notes (a .agents folder or an AGENTS.md), never anywhere else.
     */
    private async noteForNextSession(standing: ReturnType<typeof standingOf>, reason: TurnEndReason, task: string): Promise<void> {
        const root = this.localRoot;
        if (!root || !(existsSync(path.join(root, '.agents')) || existsSync(path.join(root, 'AGENTS.md')))) {
            return;
        }
        const file = path.join(root, ...MEMORY_NOTE.split('/'));
        if (!standing) {
            if (reason === 'completed') {
                await fs.rm(file, { force: true });
            }
            return;
        }
        await fs.mkdir(path.dirname(file), { recursive: true });
        await fs.writeFile(file, memoryNote(standing, task.split('\n')[0] ?? task, reason, new Date()));
    }

    /** Files the task wrote that are gone by the time it ends. */
    private async missingFiles(turn: ActiveTurn): Promise<string[]> {
        const root = this.localRoot;
        if (!root) {
            return [];
        }
        const checks = await Promise.all(
            [...turn.files.entries()].map(async ([file, touched]) => {
                const gone = await fs.stat(path.resolve(root, file)).then(
                    () => false,
                    () => true,
                );
                // A file the task deleted on purpose ends empty.
                return gone && touched.after !== '' ? file : undefined;
            }),
        );
        return checks.filter((file): file is string => file !== undefined);
    }

    /**
     * What to show when the task ends: the address of a server it left running,
     * or a web page it wrote that opens straight from the disk.
     */
    private async previewFor(turn: ActiveTurn): Promise<PreviewView | undefined> {
        const root = this.localRoot;
        if (!root || !this.local) {
            return undefined;
        }
        // Only a link the editor has opened itself, as the server printed it for the app.
        for (const app of this.runningApps()) {
            if (app.address && !app.errors.length && (await httpProbe(app.address)) === true) {
                return { kind: 'url', target: app.address, auto: turn.openPreview || turn.runs.some((run) => run.background) };
            }
        }
        const page = await this.pageFor(turn);
        return page ? { kind: 'file', target: page.file, auto: page.created } : undefined;
    }

    /**
     * The plain web page this task worked on: an HTML file it wrote, or the
     * index.html beside the scripts and styles it changed. A page next to a
     * package.json belongs to a dev server and shows nothing on its own.
     */
    private async pageFor(turn: ActiveTurn): Promise<{ file: string; created: boolean } | undefined> {
        const root = this.localRoot;
        if (!root) {
            return undefined;
        }
        const has = (file: string) =>
            fs.stat(path.join(root, file)).then(
                (stat) => stat.isFile(),
                () => false,
            );
        const inside = [...turn.files.entries()].filter(([file]) => !path.isAbsolute(file));
        const pages = inside.filter(([file]) => /\.html?$/i.test(file)).sort(([a, fa], [b, fb]) => rank(a, fa.created) - rank(b, fb.created));
        for (const [file, touched] of pages) {
            if (!(await has(path.posix.join(path.posix.dirname(file), 'package.json')))) {
                return { file, created: touched.created };
            }
        }
        for (const [file] of inside.filter(([name]) => /\.(?:js|mjs|css)$/i.test(name))) {
            // Walk up from the script or stylesheet to the page that loads it.
            for (let dir = path.posix.dirname(file); ; dir = path.posix.dirname(dir)) {
                if (await has(path.posix.join(dir, 'package.json'))) {
                    break;
                }
                if (await has(path.posix.join(dir, 'index.html'))) {
                    return { file: path.posix.join(dir, 'index.html'), created: false };
                }
                if (dir === '.' || dir === '/') {
                    break;
                }
            }
        }
        return undefined;
    }

    /**
     * The app this task worked on, when it has a package.json: the address its running dev server serves, or else its
     * built dist/index.html when the build is newer than every file the task changed (an older build is not its work).
     */
    private async builtApp(turn: ActiveTurn): Promise<{ file: string; created: boolean; url?: string } | undefined> {
        const root = this.localRoot;
        if (!root || !codeChanged(turn.files.keys())) {
            return undefined;
        }
        const served = this.runningApps().find((app) => app.address && !app.starting && !app.errors.length)?.address;
        const url = served ? addressesIn(served)[0] : undefined;
        if (url) {
            return { file: url, created: false, url };
        }
        const built = await fs.stat(path.join(root, 'dist', 'index.html')).catch(() => undefined);
        if (!built?.isFile()) {
            return undefined;
        }
        for (const file of turn.files.keys()) {
            const changed = await fs.stat(path.resolve(root, file)).catch(() => undefined);
            if (changed && changed.mtimeMs > built.mtimeMs) {
                return undefined;
            }
        }
        return { file: 'dist/index.html', created: false };
    }

    /**
     * Loads the page this task worked on in a hidden browser. With errors, the
     * agent is sent back to fix them (or, at the very end, the user is told);
     * a page that loads cleanly costs nothing more.
     */
    private async pageReview(turn: ActiveTurn, reply: string, final = false, onlyBroken = false): Promise<string | undefined> {
        const root = this.localRoot;
        // Sent back broken, and finished without changing anything since: the person is told, not left to find out.
        if (final && turn.pageCheckSeq === turn.lastEditSeq && turn.pageBroken) {
            const { file, problem } = turn.pageBroken;
            this.options.post({ type: 'notice', turnId: turn.id, level: 'warn', message: `${file} still does not work in a browser (${problem}). Send "fix the errors in the page" to carry on.` });
            return undefined;
        }
        if (!root || !this.options.checkPages() || !turn.files.size || turn.pageCheckSeq === turn.lastEditSeq || reply.trim().endsWith('?')) {
            return undefined;
        }
        // An app with a package.json is looked at too: at the address its dev server serves, or its build when that is
        // newer than every file the task changed. Before, only plain pages were: on 8 Dec the desk upgrade's screens
        // used 41 elements' worth of classes no stylesheet styled, and it finished half unstyled with no one saying so.
        const page: { file: string; created: boolean; url?: string } | undefined = (await this.pageFor(turn)) ?? (await this.builtApp(turn));
        if (!page) {
            return undefined;
        }
        const report = page.url
            ? await this.options.previews.checkUrl(page.url, this.abort?.signal).catch(() => undefined)
            : await this.options.previews.check(root, page.file, this.abort?.signal);
        if (!report || this.abort?.signal.aborted) {
            return undefined;
        }
        turn.pageCheckSeq = turn.lastEditSeq;
        // Only errors or a blank page count when nothing else may be sent back (pageProblem without layout).
        const layout = !turn.layoutRaised && !final && !onlyBroken;
        const problem = pageProblem(report, layout || final);
        turn.pageCheckClean = !pageProblem(report);
        const broken = pageProblem(report);
        turn.pageBroken = broken ? { file: page.file, problem: broken } : undefined;
        if (problem && layout && !report.errors.length && (report.layout.length || report.phoneLayout.length)) {
            turn.layoutRaised = true;
        }
        if (!problem) {
            this.options.post({ type: 'notice', turnId: turn.id, level: 'info', message: `Checked ${page.file} in a browser: it loads with no errors.` });
            // A served app's buttons are pressed by the agentic test of the running app (appTestReview).
            return page.url || onlyBroken ? undefined : this.pressReview(turn, root, page.file, final);
        }
        this.options.post({
            type: 'notice',
            turnId: turn.id,
            level: 'warn',
            message: !final
                ? `Loaded ${page.file} in a browser: ${problem}. Sending it back to be fixed.`
                : pageProblem(report)
                  ? `${page.file} still does not work in a browser (${problem}). Send "fix the errors in the page" to carry on.`
                  : `${page.file} loads, but ${problem} Send "fix the layout" if that is not intended.`,
        });
        return pageFeedback(page.file, report, layout);
    }

    /** check_page's word on whether a page fits: what did not is kept until a later check finds it does. */
    private noteFit(page: { url?: string; file?: string }, fits: boolean): void {
        const turn = this.turn;
        const key = (page.url ?? page.file ?? '').replace(/\/+$/, '');
        if (!turn || !key) {
            return;
        }
        if (fits) {
            turn.unfit?.delete(key);
        } else {
            (turn.unfit ??= new Map()).set(key, page);
        }
    }

    /** The pages left not fitting, loaded again (no tokens): the message that sends the agent back, if any still do not. */
    private async unfitReview(turn: ActiveTurn): Promise<string | undefined> {
        const root = this.localRoot;
        if (!root || !this.options.checkPages()) {
            return undefined;
        }
        const still: string[] = [];
        let first: string | undefined;
        for (const [key, page] of [...(turn.unfit ?? [])].slice(0, 3)) {
            const report = page.url
                ? await this.options.previews.checkUrl(page.url, this.abort?.signal).catch(() => undefined)
                : await this.options.previews.check(root, page.file!, this.abort?.signal);
            // A server that has stopped shows an error page, which says nothing about the layout.
            if (!report || report.errors.length || !(report.layout.length || report.phoneLayout.length)) {
                continue;
            }
            first ??= pageFeedback(key, report, true);
            still.push(key);
        }
        if (!first) {
            return undefined;
        }
        turn.layoutRaised = true;
        return still.length > 1 ? `${first}\nThese do not fit either: ${still.slice(1).join(', ')}.` : first;
    }

    /** The page loads: now every button and link on it is pressed. It costs no tokens unless something does nothing. */
    private async pressReview(turn: ActiveTurn, root: string, file: string, final: boolean): Promise<string | undefined> {
        if (turn.pressSeq === turn.lastEditSeq) {
            return undefined;
        }
        turn.pressSeq = turn.lastEditSeq;
        const report = await this.options.previews
            .pressTest?.(root, file, { signal: this.abort?.signal, onProgress: (progress) => this.postTest(turn.id, progress, false) })
            .catch(() => undefined);
        if (!report || report.cut === 'stopped' || this.abort?.signal.aborted) {
            return undefined;
        }
        if (!pressProblems(report).length && !report.pageErrors.length) {
            return undefined;
        }
        const raised = turn.pressRaised;
        turn.pressRaised = true;
        if (final || raised) {
            this.options.post({ type: 'notice', turnId: turn.id, level: 'warn', message: `Some buttons in ${file} still do not work. Send "fix the buttons" to carry on.` });
            return undefined;
        }
        return [`Not done yet: every button and link in ${file} was pressed, and some do not work.`, describePressReport(report), 'Find the cause of each in the code, fix it, and run test_app again before you finish.'].join('\n');
    }

    /**
     * The agentic test of a running app: the agent's own test_app or, when it changed code and never ran one, this one, at
     * no token cost. A real portfolio's test found a link going nowhere, and the reply still said "Done!" with no word of
     * it. What it finds goes back once; what is still there when the task ends is told to the person.
     */
    private async appTestReview(turn: ActiveTurn): Promise<string | undefined> {
        const root = this.localRoot;
        const found = turn.appTest;
        if (!this.options.checkPages() || this.abort?.signal.aborted) {
            return undefined;
        }
        if (!found || found.seq !== turn.lastEditSeq) {
            const running = this.runningApps().find((app) => app.address && !app.starting && !app.errors.length);
            const url = found ? found.url : running?.address;
            const file = found?.path;
            // Nothing to press, or nothing new since the last press.
            if ((!url && !file) || (!found && (turn.pressSeq === turn.lastEditSeq || !turn.files.size || !codeChanged(turn.files.keys())))) {
                return undefined;
            }
            turn.pressSeq = turn.lastEditSeq;
            // Signed in as the test account the sign-in check used, so the pages behind sign-in (and the ones this task
            // made) are pressed too: run 11's app had every press on its public pages.
            const signIn = this.checkLogin && url ? { script: signInScript(this.checkLogin), pages: this.chatScripts.map((made) => new URL(made.url).pathname) } : undefined;
            const options = { signal: this.abort?.signal, onProgress: (progress: PressProgress) => this.postTest(turn.id, progress, false), signIn };
            const report = file && root ? await this.options.previews.pressTest?.(root, file, options) : url ? await this.options.previews.pressTestUrl?.(url, options) : undefined;
            if (!report || report.cut === 'stopped' || this.abort?.signal.aborted) {
                return undefined;
            }
            if (!pressProblems(report).length && !report.pageErrors.length) {
                turn.appTest = undefined;
                return undefined;
            }
            if (this.finishedKit) {
                // Every screen is FreeAgentCoder's own, tested and unchanged: a fault there is the kit's to fix, not the
                // task's. Sent to the model, a React key warning in a kit's board cost a pet salon 2.3M tokens (16 Dec).
                const text = describePressReport(report);
                this.options.log({ kind: 'agent', source: 'Kit check', message: text, recovered: true, action: 'Told the person; the agent was not sent to change the tested screens' });
                this.options.post({ type: 'notice', turnId: turn.id, level: 'info', message: `The button check found a fault in FreeAgentCoder's own ready-made screens, not in anything this task changed: ${text.split('\n')[1]?.replace(/^- /, '') ?? 'see the log'}. It is logged for FreeAgentCoder to fix.` });
                turn.appTest = undefined;
                return undefined;
            }
            turn.appTest = { url, path: file, seq: turn.lastEditSeq, text: describePressReport(report), raised: found?.raised };
        }
        const now = turn.appTest!;
        if (now.raised) {
            return undefined;
        }
        now.raised = true;
        return [
            'Not done yet: every button and link was pressed in a real browser, and some do not work.',
            now.text,
            'Fix the cause of each in the code, in a few steps at most. If one works when you look at it, or can only be settled by the owner (a link only they know), do not hunt further: say so by name in your reply and finish. Never say it is all done while one of these is really left.',
        ].join('\n');
    }

    private postTest(turnId: string, progress: PressProgress, watching: boolean): void {
        this.options.post({ type: 'agenticTest', turnId, watching, ...progress });
    }

    private forward(turnId: string, event: AgentEvent): void {
        const post = this.options.post;
        switch (event.type) {
            case 'text':
                post({ type: 'text', turnId, delta: event.delta });
                break;
            case 'reasoning':
                post({ type: 'reasoning', turnId, delta: event.delta });
                break;
            case 'reset':
                post({ type: 'resetText', turnId });
                break;
            case 'assistant':
                post({ type: 'assistant', turnId, content: event.message.content });
                break;
            case 'tool_call_streaming':
                post({ type: 'preparing', turnId, tool: event.name });
                break;
            case 'tool_start':
                post({ type: 'toolStart', turnId, callId: event.call.id, tool: event.call.name, label: event.label });
                break;
            case 'tool_output':
                post({ type: 'toolOutput', turnId, callId: event.callId, chunk: event.chunk });
                break;
            case 'tool_end':
                this.toolEnd(turnId, event);
                break;
            case 'todos':
                post({ type: 'todos', turnId, todos: event.todos.map((t) => ({ content: t.content, status: t.status })) });
                break;
            case 'notice':
                post({
                    type: 'notice',
                    turnId,
                    message: event.message,
                    level: /failed|rate-limited|switching|waiting|unavailable|couldn't/i.test(event.message) ? 'warn' : 'info',
                });
                break;
            case 'compacted':
                if (event.kind === 'summary') {
                    post({
                        type: 'notice',
                        turnId,
                        level: 'info',
                        message: `Summarized earlier messages to free up context (${compactNumber(event.before)} → ${compactNumber(event.after)} tokens).`,
                    });
                }
                break;
            case 'usage':
                post({ type: 'usage', ...this.usageInfo() });
                break;
            default:
                break;
        }
    }

    private toolEnd(turnId: string, event: ToolEndEvent): void {
        const raw = event.result.display;
        const ok = !event.result.isError;
        // Answered without loading anything: not a check, so the review at the end still opens the app. A repeat refused
        // with nothing changed is not a check either: what the last one found still stands.
        const looked = event.result.summary !== NOT_NEEDED && event.result.summary !== NOT_LOADED_AGAIN;
        if (ok && looked) {
            this.taskTools.add(event.call.name);
        }
        const display = raw ? this.displayView(raw) : undefined;
        let diffId: string | undefined;
        if (ok && raw?.type === 'diff') {
            diffId = this.recordFile(raw.path, raw.before, raw.after, raw.created);
        }
        // Files a tool wrote without showing a diff (add_resource, create_project) are changes of this task too.
        for (const file of event.result.written ?? []) {
            this.recordFile(file.path, file.before ?? '', file.after, file.before === null);
        }
        const turn = this.turn;
        if (event.call.name === 'test_app' && turn && looked) {
            if (ok) {
                turn.pressSeq = turn.lastEditSeq;
                turn.appTest = undefined;
            } else if (/\bproblems?$/.test(event.result.summary ?? '')) {
                const { url, path: file } = event.call.args as { url?: string; path?: string };
                turn.pressSeq = turn.lastEditSeq;
                turn.appTest = { url, path: file, seq: turn.lastEditSeq, text: event.result.content, raised: turn.appTest?.raised };
            }
        }
        if (event.call.name === 'check_page' && turn && looked) {
            // Only a clean load counts as checked: after a failed one, the review at the end loads the page again. A load
            // with a script is not measured at a phone's width (pages.ts scripted), so it leaves that review in place: on
            // 17 Dec an EMI page checked twice with scripts said "no errors" and ended 586px wide on a phone.
            if (ok) {
                if (!(event.call.args as { script?: string }).script) {
                    turn.pageCheckSeq = turn.lastEditSeq;
                }
                turn.pageBroken = undefined;
            }
            turn.pageCheckClean = ok;
            const key = pageCheckKey(event.call.args as { path?: string; url?: string; script?: string });
            const seen = turn.pageChecks.get(key);
            turn.pageChecks.set(key, { seq: turn.seq, ok, times: seen?.seq === turn.seq ? seen.times + 1 : 1 });
            const checked = event.call.args as { path?: string; url?: string; script?: string };
            if (checked.script?.trim()) {
                const target = (checked.url ?? checked.path ?? '').trim().replace(/\/+$/, '');
                turn.scriptedRuns ??= new Map();
                turn.scriptedRuns.set(target, (turn.scriptedRuns.get(target) ?? 0) + 1);
                if (!ok) {
                    turn.failedScripts = (turn.failedScripts ?? 0) + 1;
                    const row = turn.failedInARow;
                    turn.failedInARow = row?.edits === this.filesEdited ? { edits: row.edits, count: row.count + 1 } : { edits: this.filesEdited, count: 1 };
                } else {
                    turn.failedInARow = undefined;
                }
            }
        }
        if (ok && (event.call.name === 'add_shop_desk' || event.call.name === 'create_project')) {
            const screens = (event.result.written ?? []).filter((f) => /desk[\\/].*\.jsx?$/.test(f.path) && !/config\.js$|\.test\./.test(f.path));
            this.testedDesk = screens.length ? new Map(screens.map((f) => [f.path, f.after])) : undefined;
            // A whole new app, not screens added to someone's own: nothing else in it is left to look at.
            if (turn) {
                turn.finishedApp = !!event.result.finished;
            }
            this.finishedKit = !!event.result.finished && !!this.testedDesk;
        }
        if (ok && event.call.name === 'add_resource' && turn) {
            const made = madeScriptIn(event.result.content ?? '');
            if (made) {
                this.chatScripts = [...this.chatScripts.filter((m) => m.url !== made.url), made];
            }
        }
        if (ok && event.call.name === 'edit_document' && turn) {
            // A file changed by page: work done, though no file tool wrote it.
            turn.runs.push({ command: 'edit_document', exitCode: 0, background: false, seq: ++turn.seq });
        }
        if (ok && event.call.name === 'create_project' && turn) {
            // The project was made and its build passed: that is work done, like a command that ran.
            turn.runs.push({ command: 'create_project', exitCode: 0, background: false, seq: ++turn.seq });
            for (const command of event.result.ran ?? []) {
                turn.runs.push({ command, exitCode: 0, background: false, seq: ++turn.seq });
            }
        }
        if (event.call.name === 'check_api' && turn) {
            // The API used as the app uses it: evidence that sign-in and each resource really work, or that they do not.
            turn.runs.push({ command: 'check_api', exitCode: ok && !/ failed$/.test(event.result.summary ?? '') ? 0 : 1, background: false, seq: ++turn.seq });
        }
        if (event.call.name === 'diagnose' && turn) {
            // diagnose ran the type check and the build itself: they count as run, passed only when it found nothing.
            const passed = /No problems: every check passed/.test(event.result.content);
            if (/: type check\b/.test(event.result.content)) {
                turn.runs.push({ command: 'npx tsc --noEmit', exitCode: passed ? 0 : 1, background: false, seq: ++turn.seq });
            }
            if (/: build\b/.test(event.result.content)) {
                turn.runs.push({ command: 'npm run build', exitCode: passed ? 0 : 1, background: false, seq: ++turn.seq });
            }
            if (/^DIAGNOSE [^\n]*: start\b/.test(event.result.content)) {
                // It started the server and used it: the evidence the full-stack "server starts" gate asks for.
                turn.runs.push({ command: 'diagnose: server start', exitCode: passed ? 0 : 1, background: false, seq: ++turn.seq });
            }
        }
        if (ok && event.call.name === 'make_deck' && turn) {
            // A deck built from its outline is the build: it counts like running a build script.
            turn.runs.push({ command: 'make_deck', exitCode: 0, background: false, seq: ++turn.seq });
        }
        // Files a delete moved to the trash are changes of this task: listed, and brought back by Undo.
        for (const path of (ok && event.result.deleted) || []) {
            if (turn) {
                turn.files.set(path, { created: false, before: '', after: '', diffId: `${turn.id}-${turn.files.size + 1}`, deleted: true });
                turn.lastEditSeq = ++turn.seq;
            }
        }
        if (raw?.type === 'command' && event.call.name === 'run_command' && turn) {
            turn.runs.push({ command: raw.command, exitCode: raw.exitCode, background: !!raw.background, seq: ++turn.seq });
        }
        this.options.post({
            type: 'toolEnd',
            turnId,
            callId: event.call.id,
            tool: event.call.name,
            label: event.label,
            ok,
            denied: !!event.denied,
            summary: event.result.summary,
            display,
            diffId,
            error: ok ? undefined : event.result.content.slice(0, 600),
        });
    }

    private displayView(raw: RawDisplay): ToolDisplayView | undefined {
        switch (raw.type) {
            case 'diff': {
                const all = lineDiff(raw.before, raw.after, 2);
                const lines = all.slice(0, DIFF_LINES);
                return {
                    type: 'diff',
                    path: raw.path,
                    created: raw.created,
                    lines,
                    added: all.filter((l) => l.kind === 'add').length,
                    removed: all.filter((l) => l.kind === 'del').length,
                    truncated: all.length > lines.length,
                };
            }
            case 'command':
                return {
                    type: 'command',
                    command: raw.command,
                    output: raw.output.slice(-OUTPUT_CHARS),
                    exitCode: raw.exitCode,
                    timedOut: raw.timedOut,
                    background: raw.background,
                };
            case 'text':
                return { type: 'text', text: raw.text.slice(0, OUTPUT_CHARS) };
            default:
                return undefined;
        }
    }

    /** Why a check_page script on `target` is not run, or undefined to run it. */
    private scriptRefusal(target: string, cwd: string): string | undefined {
        const row = this.turn?.failedInARow;
        if (this.testedDesk?.size) {
            return SCRIPTS_NOT_NEEDED;
        }
        if (row && row.edits === this.filesEdited && row.count >= 2) {
            return SCRIPTS_GUESSING;
        }
        if ((this.turn?.failedScripts ?? 0) >= MAX_FAILED_SCRIPTS) {
            return hasServer(cwd) ? SCRIPTS_SPENT : SCRIPTS_SPENT_FRONT_END;
        }
        if ((this.turn?.scriptedRuns?.get(target) ?? 0) >= MAX_SCRIPTS_PER_PAGE) {
            return scriptsPerPageSpent(target);
        }
        return undefined;
    }

    private lookNotNeeded(): string | undefined {
        return this.turn?.finishedApp || this.finishedKit ? LOOK_NOT_NEEDED : undefined;
    }

    private recordFile(path: string, before: string, after: string, created: boolean): string | undefined {
        const turn = this.turn;
        if (!turn) {
            return undefined;
        }
        const previous = turn.files.get(path);
        const file: TouchedFile = previous ? { ...previous, after } : { created, before, after, diffId: `${turn.id}-${turn.files.size + 1}` };
        turn.files.set(path, file);
        turn.lastEditSeq = ++turn.seq;
        // Any screen or style changed or added (config.js holds settings): the app is no longer only the tested one, and
        // the model may look at it again.
        if (/\.(?:[jt]sx?|css|html)$/.test(path) && !/config\.js$/.test(path) && this.testedDesk?.get(path) !== after) {
            this.testedDesk = undefined;
            this.finishedKit = false;
            turn.finishedApp = false;
        }
        this.filesEdited++;
        this.options.diffs.set(file.diffId, file.before, file.after);
        return file.diffId;
    }

    /**
     * Before the agent ends a turn: a playbook's required gates must have
     * passed, and any other complex task that changed code must have passed
     * one of the project's own checks since its last edit.
     */
    /**
     * The plan's last items are done when the work shows it: files changed, and every command run after the last
     * change passed (a test, a build, a check), so the agent ticks them itself rather than spending a request on it.
     */
    private readonly settlePlan = (): boolean => {
        const turn = this.turn;
        if (!turn || !turn.files.size) {
            return false;
        }
        const after = turn.runs.filter((r) => !r.background && (r.seq ?? 0) > turn.lastEditSeq && r.command !== 'create_project' && r.command !== 'make_deck');
        return after.length > 0 && after.every((r) => r.exitCode === 0);
    };

    private readonly reviewCompletion = async (message: AssistantMessage, options?: { onlyBroken?: boolean }): Promise<string | (Verdict & { broken?: boolean }) | undefined> => {
        const turn = this.turn;
        if (!turn) {
            return undefined;
        }
        // The two send-backs are used: only an app that still does not open goes back again.
        if (options?.onlyBroken) {
            const feedback = await this.pageReview(turn, message.content, false, true).catch(() => undefined);
            return feedback ? { feedback, notice: 'It still does not open, so FreeAgentCoder sent it back to fix that before finishing.', broken: true } : undefined;
        }
        // Asked to build, change or run something, and nothing was done: not finished, whatever the reply says.
        if (expectsWork(turn) && !this.workDone(turn) && !message.content.trim().endsWith('?')) {
            return {
                feedback:
                    'Nothing has been done yet: no file was written and no command ran in this task. The user asked you to do it, not to be told how. Start now with the tools (run_command to create or install, write_file for each file) and keep going until it is built and checked. Do not write the plan again and do not ask the user to do any step.',
                notice: 'Nothing was built yet, so FreeAgentCoder sent the task back to do the work.',
            };
        }
        // Asked for a PDF, a deck, a Word file or a workbook: the script that makes it, or a description of it, is not the answer.
        if (turn.playbooks.some((p) => p.id === 'documents') && !turn.askedForScript && (turn.deliverableRaised ?? 0) < 2 && this.localRoot) {
            const missing = await missingDeliverables(this.localRoot, wantedFiles(turn.said), turn.startedAt).catch(() => []);
            if (missing.length) {
                turn.deliverableRaised = (turn.deliverableRaised ?? 0) + 1;
                const names = missing.map((w) => w.name).join(' and ');
                const endings = [...new Set(missing.flatMap((w) => w.endings))].join(' or ');
                return {
                    feedback: `Not done yet: the user asked for ${names}, and no ${endings} file was made in this task. A script, a draft or a description is not what they asked for. Make the file itself now (make_deck for a presentation, which also writes its PDF; otherwise run the build script so it writes the file into the project folder), check it, then finish by saying where it is.`,
                    notice: `${names.charAt(0).toUpperCase()}${names.slice(1)} was asked for and not made yet, so FreeAgentCoder sent the task back to make it.`,
                };
            }
        }
        // The product manager's look: each feature the person named is in the code written for it. Once a task.
        if (!turn.asksChecked && turn.files.size && this.localRoot && !message.content.trim().endsWith('?')) {
            turn.asksChecked = true;
            const root = this.localRoot;
            const texts = await Promise.all(
                [...turn.files]
                    .filter(([, file]) => !file.deleted)
                    .slice(0, 300)
                    .map(async ([file, touched]) => touched.after || (await fs.readFile(path.resolve(root, file), 'utf8').catch(() => ''))),
            );
            const missing = unmetAsks(turn.said, texts.join('\n'));
            if (missing.length) {
                return unmetAsksFeedback(missing);
            }
        }
        // Sign-in details are tried in the app's own form before they are handed over.
        if (turn.verifyLogin && (turn.loginTries ?? 0) < 2 && this.local) {
            turn.loginTries = (turn.loginTries ?? 0) + 1;
            const verdict = await this.tryGivenLogin(turn, message.content).catch(() => undefined);
            if (verdict) {
                return verdict;
            }
        }
        // A run task ends with a live address, not a link nothing serves or instructions for the user.
        if (turn.playbooks.some((p) => p.id === 'run') && this.local) {
            const apps = this.runningApps();
            if (apps.length && apps.every((app) => app.starting)) {
                return {
                    feedback:
                        'The app is still starting: its output has not said where it is served yet (a first Flutter web build takes one to two minutes). Wait for it: check the process tool every 20 to 30 seconds until it prints the address, then finish in one or two lines without writing the address.',
                    notice: 'Still starting: FreeAgentCoder is waiting for the app to say it is ready.',
                };
            }
            const serving = apps.flatMap((app) => (app.address ? [app.address] : []));
            const verdict = await runProof(message.content, serving);
            if (verdict) {
                return verdict;
            }
            const seen = await this.lookAtRunningApp(turn, addressesIn(message.content)[0] ?? serving[0], apps.flatMap((app) => app.errors));
            if (seen) {
                return seen;
            }
        }
        let feedback: string | undefined;
        if (turn.playbooks.length) {
            // A task that wrote nothing and ran only builds, tests and looks left the project as the last check saw it.
            const changedNothing = !turn.files.size && turn.runs.every((run) => onlyChecks(run.command));
            feedback =
                (!changedNothing || turn.playbooks.some((p) => p.id === 'test')) && this.localRoot
                    ? await completionReview(turn.playbooks, [...this.taskRuns, ...turn.runs], turn.release, this.localRoot, turn.files.keys(), message.content, turn.lastEditSeq)
                    : undefined;
        } else if (turn.deep && turn.checks.length && turn.files.size && codeChanged(turn.files.keys())) {
            feedback = verificationReview(turn.checks, [...this.taskRuns, ...turn.runs], turn.lastEditSeq, message.content);
        }
        // Imports of files that were never written: the app would open on Vite's "Failed to resolve import" screen.
        if (!feedback && !turn.importsRaised && turn.files.size && this.local) {
            const workspace = this.local.workspace;
            const broken = await brokenImports(workspace, [...turn.files.keys()].map((file) => workspace.resolve(file))).catch(() => []);
            if (broken.length) {
                turn.importsRaised = true;
                const list = broken.flatMap(({ file, missing }) => missing.map((spec) => `${file} imports "${spec}"`));
                return {
                    feedback: `Not done yet: these imports point at files that do not exist, so the app cannot load:\n${list.map((line) => `- ${line}`).join('\n')}\nWrite each missing file (or take out an import that is not needed), run the build, then finish.`,
                    notice: `${list[0]}${list.length > 1 ? ` and ${list.length - 1} more` : ''}, which do${list.length > 1 ? '' : 'es'} not exist, so FreeAgentCoder sent it back to write ${list.length > 1 ? 'them' : 'it'}.`,
                };
            }
        }
        // A real person's site carries only what they gave: details that appear nowhere else go back once. The whole chat
        // and the whole site count: a portfolio carried on with "continue" had its made-up projects written in a turn
        // that was stopped, and the later turns, which only fixed styles, were never about a portfolio.
        const said = this.userWords(turn);
        if (!feedback && !turn.factsRaised && turn.files.size && this.localRoot && isPersonalSite(said)) {
            const site = new Map(await siteSources(this.localRoot));
            for (const [file, touched] of turn.files) {
                if (!path.isAbsolute(file)) {
                    site.set(file.replace(/\\/g, '/'), touched.after);
                }
            }
            const facts = inventedFacts([...site], said);
            const back = factFeedback(facts);
            if (back) {
                turn.factsRaised = true;
                return {
                    feedback: back,
                    notice: `The site had details nobody gave (${facts.slice(0, 3).join(', ')}${facts.length > 3 ? '…' : ''}), so FreeAgentCoder sent it back to put placeholders in their place.`,
                };
            }
        }
        // A screen change that reloads the app works on the dev server and is "Not found" in the built one.
        if (!feedback && !turn.reloadRaised) {
            const wrong = [...turn.files].flatMap(([file, touched]) => {
                const why = pageReloads(file, touched.after);
                return why ? [`${file.replace(/\\/g, '/')}: ${why}.`] : [];
            });
            if (wrong.length) {
                turn.reloadRaised = true;
                return { feedback: `Not done yet. ${wrong.slice(0, 3).join(' ')} ${ROUTE_INSTEAD}`, notice: 'A screen change would break the built app, so FreeAgentCoder sent it back to fix that.' };
            }
        }
        // A page its own check found not fitting, and left that way: loaded again, and sent back once if it still is.
        if (!feedback && !turn.layoutRaised && turn.unfit?.size) {
            const back = await this.unfitReview(turn).catch(() => undefined);
            if (back) {
                return { feedback: back, notice: 'A page still did not fit its window, so FreeAgentCoder sent it back to fix that once.' };
            }
        }
        // An app with sign-in is used as a person would: a test account signs up and signs in through its own form.
        if (!feedback && !turn.signInChecked && turn.files.size && codeChanged(turn.files.keys())) {
            const signedIn = await this.signedInReview(turn).catch(() => undefined);
            if (signedIn) {
                return signedIn;
            }
        }
        if (!feedback) {
            const tested = await this.appTestReview(turn).catch(() => undefined);
            if (tested) {
                return { feedback: tested, notice: 'The agentic test found something that may not work, so the agent is having a short look.' };
            }
        }
        // The summary states only what happened: no file that is not there, no ✓ for a check that never ran (9 Nov audit).
        if (!feedback && !turn.summaryRaised && this.localRoot) {
            const root = this.localRoot;
            const wrong = await summaryMismatches(message.content, [...this.taskRuns, ...turn.runs], (file) =>
                fs.stat(path.resolve(root, file)).then(
                    () => true,
                    () => false,
                ),
                this.taskTools,
                turn.pageChecks.size > 0 && turn.pageCheckClean === false,
            ).catch(() => []);
            if (wrong.length) {
                turn.summaryRaised = true;
                return { feedback: summaryFeedback(wrong), notice: 'The summary claimed something this task did not do, so FreeAgentCoder sent it back to check or correct it.' };
            }
        }
        // Whatever the checks say, a web page must also load: a hidden browser opens it and reports its errors.
        return feedback ?? this.pageReview(turn, message.content).catch(() => undefined);
    };

    /**
     * The sign-in details a reply gives, tried as the person would use them: is the app running, does its API answer,
     * and does the app's own form let them in. What fails goes back to the agent to fix before it answers.
     */
    private async tryGivenLogin(turn: ActiveTurn, reply: string): Promise<Verdict | undefined> {
        const given = loginIn(reply);
        if (!given) {
            return undefined;
        }
        if (given.password.startsWith('[secret')) {
            return {
                feedback:
                    'Not done yet: the password you gave is a placeholder. CROCS hides secrets in files from you, so the real one was never read. Find it another way (the server prints it when it creates the account) or sign up a fresh test account through the app\'s sign-up API with curl, check that signing in works, and give those details.',
                notice: 'The password was hidden from the agent, so FreeAgentCoder sent it back to get a real one and check it.',
            };
        }
        const served = this.servingAddress();
        const named = addressesIn(reply)[0];
        const address = served ?? (named && (await httpProbe(named)) === true ? named : undefined);
        if (!address) {
            return {
                feedback: `Not done yet: the app is not running, so these details cannot be used. Start it (the site and its API) in the background, wait until it answers, sign in with ${given.email} to check (curl the sign-in route, or check_page), and only then give the details.`,
                notice: 'The app is not running, so FreeAgentCoder sent it back to start it and check the sign-in.',
            };
        }
        const silent = this.localRoot ? await silentApis(this.localRoot) : [];
        if (silent.length) {
            return {
                feedback: `Not done yet: the site answers at ${address}, but the API it sends its requests to (${silent.join(', ')}) does not, so signing in fails with "Failed to fetch". Read the server's output (the process tool), find why it is not running and fix it, wait until ${silent[0]} answers, then sign in with ${given.email} to check before giving the details.`,
                notice: `The site is up but its API (${silent[0]}) is not answering, so sign-in would fail. FreeAgentCoder sent it back to fix that first.`,
            };
        }
        const report = await this.options.previews.checkUrl(address, this.abort?.signal, signInScript(given)).catch(() => undefined);
        if (!report) {
            return undefined;
        }
        const problem = signedInProblem(report);
        if (problem) {
            return {
                feedback: `Not done yet: FreeAgentCoder signed in at ${address} with ${given.email} and the password you gave, through the app's own form, and ${problem}. A person using these details hits the same wall. Find why (is the account really there? does the API answer?), fix it, check again, then give the details.`,
                notice: `Tried those details in the app and ${problem.slice(0, 140)}. Still working on it.`,
            };
        }
        if (signInStage(report) === 'signed-in') {
            this.options.post({ type: 'notice', turnId: turn.id, level: 'info', message: `Checked: FreeAgentCoder signed in as ${given.email} through the app's own form at ${address}, and the page after it loads with no errors.` });
        }
        return undefined;
    }

    /**
     * Signs a test account up through the running app's API and in through its
     * own form in a hidden browser, and sends the task back with what the
     * signed-in page shows when it is broken: the error, or nothing at all.
     */
    private async signedInReview(turn: ActiveTurn): Promise<Verdict | undefined> {
        const address = this.servingAddress();
        if (!address || !this.localRoot || !(await hasSignIn(this.localRoot))) {
            return undefined;
        }
        turn.signInChecked = true;
        const outputs = (this.local?.processes.list() ?? []).filter((proc) => !proc.exited).map((proc) => proc.output.replace(ANSI, ''));
        const bases = [...new Set([address, ...outputs.flatMap((output) => addressesIn(output))].map((url) => new URL(url).origin))];
        const tryOnce = async (fresh: boolean): Promise<{ account: Account; problem?: string; path?: string } | Verdict | undefined> => {
            let account = fresh ? undefined : this.checkLogin;
            if (!account) {
                const made = checkAccount();
                const result = await signUp(bases, made, this.abort?.signal);
                if (!result) {
                    return undefined;
                }
                if (!result.ok) {
                    return {
                        feedback: `Not done yet: FreeAgentCoder tried the app as a new user would, and signing up through its API failed: ${result.detail}. A person signing up hits the same wall. Find why (read the sign-up route, its validation and the database setup), fix it, and sign up once yourself with curl -X POST to show it works.`,
                        notice: `Signing up a test account failed (${result.detail.slice(0, 120)}), so FreeAgentCoder sent it back.`,
                    };
                }
                account = this.checkLogin = made;
            }
            const report = await this.options.previews.checkUrl(address, this.abort?.signal, signInScript(account)).catch(() => undefined);
            return report ? { account, problem: signedInProblem(report) } : undefined;
        };
        let outcome = await tryOnce(false);
        // The test account from an earlier task can be gone (a database reset): one new one.
        if (outcome && 'account' in outcome && outcome.problem?.startsWith('signing in through the form') && this.checkLogin && outcome.account === this.checkLogin) {
            this.checkLogin = undefined;
            outcome = await tryOnce(true);
        }
        if (!outcome || !('account' in outcome)) {
            return outcome;
        }
        const { account, problem } = outcome;
        if (!problem) {
            // Implemented, configured and verified are three different things: say which each sign-in is.
            const google = await googleSignInState(this.localRoot).catch(() => undefined);
            let googleLine =
                google === 'implemented'
                    ? ' Google sign-in: implemented, not configured yet (it needs GOOGLE_CLIENT_ID in server/.env, from a Web OAuth client in Google Cloud Console, with this address under Authorized JavaScript origins).'
                    : '';
            let googleOk = true;
            if (google === 'configured') {
                // Proven as far as it can be without a real Google account: Google's button loads, and Google accepts the address.
                const report = await this.options.previews.checkUrl(address, this.abort?.signal, googleButtonScript()).catch(() => undefined);
                const verdict = report ? googleVerdict(report, new URL(address).origin) : { ok: false, line: 'Google sign-in: implemented and configured; the browser check could not run, so only a real Google account can verify it.' };
                googleLine = ` ${verdict.line}`;
                googleOk = verdict.ok;
            }
            this.options.post({
                type: 'notice',
                turnId: turn.id,
                level: googleOk ? 'info' : 'warn',
                message: `Email sign-in: verified. FreeAgentCoder signed up a test account (${account.email}) and signed in through the app's own form; the signed-in page loads with no errors.${googleLine}`,
            });
            return this.walkMadePages(turn, address, account);
        }
        return {
            feedback: [
                `Not done yet: FreeAgentCoder used the app as a person would. It signed up ${account.email} (password ${account.password}) through the API and signed in through the form at ${address}; ${problem}.`,
                'That is what the user sees. Find the cause from the error (read the file and line it names, and what the API really returns for that page), fix it, then check it yourself the same way: check_page with this url and this script, and finish when it reports no errors.',
                `url: ${address}`,
                `script: ${signInScript(account)}`,
            ].join('\n'),
            notice: `Signed in as a test account and found a problem: ${problem.slice(0, 160)}. Still working on it.`,
        };
    }

    /**
     * The pages add_resource made, walked as a person uses them (signed in, a record added, changed and seen changed)
     * at no token cost, as the test account so the demo account's records stay as they were. A model ignored the walk
     * it was handed and spent 17 steps reading files to write its own; now no model writes one for these pages.
     */
    private async walkMadePages(turn: ActiveTurn, address: string, account: Account): Promise<Verdict | undefined> {
        if (turn.walksRaised || !this.chatScripts.length) {
            return undefined;
        }
        const origin = new URL(address).origin;
        const walked: string[] = [];
        for (const made of this.chatScripts) {
            const page = new URL(made.url).pathname;
            const script = made.script.replace("'demo@example.com'", JSON.stringify(account.email)).replace("'Demo-pass-123'", JSON.stringify(account.password));
            const report = await this.options.previews.checkUrl(origin + page, this.abort?.signal, script).catch(() => undefined);
            if (!report) {
                return undefined;
            }
            const problem = report.scriptError ?? report.errors[0];
            if (problem !== undefined) {
                turn.walksRaised = true;
                return {
                    feedback: [
                        `Not done yet: FreeAgentCoder walked ${page} in a browser as a person would (signed in as ${account.email}, added a record through the form, changed it) and it failed: ${problem}.`,
                        'Find the cause in that page or its route (read them first), fix it, then walk it yourself the same way: check_page with this url and this script, and finish when it reports no errors.',
                        `url: ${origin + page}`,
                        `script: ${script}`,
                    ].join('\n'),
                    notice: `Walked ${page} in a browser and it failed: ${String(problem).slice(0, 160)}. Still working on it.`,
                };
            }
            walked.push(page);
        }
        this.options.post({
            type: 'notice',
            turnId: turn.id,
            level: 'info',
            message: `Walked ${walked.join(', ')} in a browser as a person would: signed in, added a record through the form, changed it and saw it changed, with no errors.`,
        });
        return undefined;
    }

    /**
     * Opens the app's address and loads it in a hidden browser, once per change,
     * keeping what was found for the report. Errors the browser reports send the
     * agent back; a page that cannot be confirmed (a Flutter debug server waits
     * for a debugger) is reported as not confirmed, never as working.
     */
    private async lookAtRunningApp(turn: ActiveTurn, address: string | undefined, errors: string[] = []): Promise<Verdict | undefined> {
        const url = address ? addressesIn(address)[0] : undefined;
        if (url && errors.length) {
            // What the app printed is what the user sees: a red error screen is not a working app.
            turn.evidence = { url, opens: true, drawn: 'errors', detail: errors[0], seq: turn.lastEditSeq };
            return {
                feedback: [
                    `The app is served at ${url}, but it shows an error instead of the app. Its output says:`,
                    ...errors.slice(0, 3).map((e) => `- ${e}`),
                    'That is what the user sees. Find the cause in the source (read the files involved first), fix only that, and let the server reload or restart it once. Do not call it working while this error is printed.',
                ].join('\n'),
                notice: `The app opens but shows an error: ${errors[0]!.slice(0, 160)}. Still working on it.`,
            };
        }
        if (!url || (turn.evidence?.url === url && turn.evidence.seq === turn.lastEditSeq)) {
            return undefined;
        }
        const opens = await httpProbe(url);
        const evidence: RunEvidence = { url, opens, drawn: 'unchecked', seq: turn.lastEditSeq };
        turn.evidence = evidence;
        if (opens !== true) {
            return undefined;
        }
        // The pages open while the server they call is down: sign-in and data fail ("Failed to fetch", a 502).
        if (!turn.apiRaised && this.localRoot) {
            const silent = await silentApis(this.localRoot).catch(() => []);
            if (silent.length) {
                turn.apiRaised = true;
                return {
                    feedback: `The site opens at ${url}, but the API its pages call (${silent.join(', ')}) does not answer, so signing in and loading data fail. Read the server's output with the process tool, find why it is not running (a crash, a missing setting, a database still starting) and fix it, then check that ${silent[0]} answers before calling it running.`,
                    notice: `The site opens but its API (${silent[0]}) is not answering. Still working on it.`,
                };
            }
        }
        const report = await this.options.previews.checkUrl(url, this.abort?.signal).catch(() => undefined);
        if (!report) {
            return undefined;
        }
        evidence.drawn = report.errors.length ? 'errors' : isBlank(report) ? 'unconfirmed' : 'yes';
        evidence.detail = report.errors[0];
        return report.errors.length
            ? {
                  feedback: `The page at ${url} opens, but the browser reports ${report.errors.length} error${report.errors.length === 1 ? '' : 's'}:\n${report.errors
                      .slice(0, 3)
                      .map((e) => `- ${e}`)
                      .join('\n')}\nFind the cause in the source, fix it, and check again before calling it done.`,
                  notice: `The page opens but the browser reports an error: ${report.errors[0]!.slice(0, 160)}. Still working on it.`,
              }
            : undefined;
    }

    /**
     * In a documents task, a python-pptx script is refused unless the user asked
     * for one: make_deck lays decks out with tested designs, and a hand-written
     * script was what turned a real deck back into a plain template (eight of them
     * were left in the user's folder).
     */
    private guardWrite(abs: string, content: string): string | undefined {
        const turn = this.turn;
        if (turn?.planOnly && path.resolve(abs).toLowerCase() !== path.resolve(this.localRoot ?? '', PLAN_FILE).toLowerCase()) {
            return `Not written: this is plan mode, which changes nothing in the project. Write the plan to ${PLAN_FILE} only; the building comes after the person says "Build this".`;
        }
        // "Only change the UI, make sure nothing breaks": the look changes, and the site's setup and workings stay as they are.
        const keep = turn?.keepDesign;
        if (keep?.uiOnly && this.localRoot) {
            const file = path.relative(this.localRoot, abs).split(path.sep).join('/');
            const why = file && !file.startsWith('..') && !file.startsWith('.freeagentcoder/') ? notUiFile(file, keep.folder) : undefined;
            if (why) {
                return `Not written: the person asked to change only the look, so ${file} (${why}) stays as it is. Make the change in the pages, components and stylesheets.`;
            }
        }
        const kept = this.keptPage(abs, content);
        if (kept) {
            return kept;
        }
        if (!turn || turn.askedForScript || !turn.playbooks.some((p) => p.id === 'documents')) {
            return undefined;
        }
        if (/\.py$/i.test(abs) && /^\s*(?:from\s+pptx\b|import\s+pptx\b)/m.test(content)) {
            return 'Not written: presentations are built with make_deck, never with a python-pptx script. Call make_deck with the outline; if it listed problems, fix those fields and call it again (it also accepts gallery, cards and steps written as items or points).';
        }
        return undefined;
    }

    /**
     * In a change to a site's look, one page at a time: after PAGES_AT_ONCE pages read with nothing changed, the next page
     * waits until one of them is changed. 20 Dec: a restyle read the same ten pages over and over for 20 steps and 520K
     * tokens, each new model starting again, before it changed one. Stylesheets and the site's other files stay open.
     * Said once, and every read goes through until a page is changed: the third run held each new page back twice, nine
     * refusals in 20 steps that changed one page.
     */
    private guardRead(abs: string): string | undefined {
        if (!this.turn?.keepDesign || !/\.(?:[jt]sx|vue|svelte|astro|html?)$/i.test(abs)) {
            return undefined;
        }
        const key = path.resolve(abs).toLowerCase();
        if (this.pagesRead.has(key) || this.pagesRead.size < PAGES_AT_ONCE || this.readsHeld > 0) {
            this.pagesRead.add(key);
            return undefined;
        }
        this.readsHeld++;
        const read = [...this.pagesRead].map((p) => path.basename(p)).join(', ');
        return `Not read yet: change the look one page at a time. You have read ${read} and changed none of them; change one now, and read ${path.basename(abs)} after that.`;
    }

    /** Every stylesheet of the site as it is now, for the classes it styles. */
    private siteCss(folder: string): string {
        const sheets: string[] = [];
        const walk = (dir: string, depth: number): void => {
            if (depth > 6 || sheets.length >= 40) {
                return;
            }
            for (const entry of readdirSync(dir, { withFileTypes: true })) {
                if (entry.isDirectory()) {
                    if (!/^(?:node_modules|dist|build|out|coverage|\..*)$/.test(entry.name)) {
                        walk(path.join(dir, entry.name), depth + 1);
                    }
                } else if (isStyleFile(entry.name)) {
                    sheets.push(readFileSync(path.join(dir, entry.name), 'utf8'));
                }
            }
        };
        try {
            walk(path.join(this.localRoot ?? '', folder), 0);
        } catch {
            // A folder that cannot be read: what was read so far.
        }
        return sheets.join('\n');
    }

    /**
     * A page that was there before the task keeps how it works: its handlers, state, hooks, requests and calls. In a change
     * to the look always, unless the person asked to remove something; in other tasks once a page, unless the request is
     * about removing, replacing or rewriting, so a page is not rewritten without them by accident (20 Dec: a dashboard
     * rewritten for its look lost its search, sort, upload and drag and drop, and a sign-in page its request). With "only
     * the look", its words stay too (the home page's headline came back rewritten).
     */
    private keptPage(abs: string, content: string): string | undefined {
        if (!/\.(?:[jt]sx|vue|svelte|astro|html?)$/i.test(abs)) {
            return undefined;
        }
        const keep = this.turn?.keepDesign;
        const request = this.taskRequest ?? '';
        let before: string | undefined;
        try {
            before = keep || statSync(abs).mtimeMs < this.taskBegan - 1_000 ? readFileSync(abs, 'utf8') : undefined;
        } catch {
            before = undefined;
        }
        if (before === undefined) {
            return undefined;
        }
        const file = path.basename(abs);
        const removing = keep ? /\b(?:remove|delete|drop|get rid of|take out)\b/i : /\b(?:remove|delete|drop|get rid of|take out|strip|replace|rewrite|refactor|rebuild|redo|migrate|convert|switch|simplify|clean ?up|upgrade|split|turn\b.{1,40}\binto)\b/i;
        const lost = removing.test(request) ? [] : lostWorkings(before, content);
        const key = `${path.resolve(abs).toLowerCase()}|${lost.join(',')}`;
        if (lost.length && (keep || !this.workingsWarned.has(key))) {
            this.workingsWarned.add(key);
            return `Not written: it would drop ${lost.slice(0, 8).join(', ')} from ${file}, which is how the page works. Keep every handler, state update, hook and call as it is, change the markup and classes around them, and send it again.`;
        }
        const made = keep ? madeUpClasses(before, content, this.siteCss(keep.folder)) : [];
        if (made.length) {
            const named = made.slice(0, 6).map((m) => `${m.made} (the page had ${m.instead})`).join(', ');
            return `Not written: no stylesheet has ${named}, so those parts of ${file} would show unstyled. Keep the class the page already had (its look comes from the stylesheet, and the new colours and fonts are already in it), or add the new rule to the stylesheet first.`;
        }
        const words = keep?.uiOnly && !/\b(?:copy|wording|words|text|headlines?|content|rewrite|rephrase)\b/i.test(request) ? lostWords(before, content) : [];
        if (words.length) {
            return `Not written: the person asked to change only the look, so the words on ${file} stay as they are, and this would change ${words.length === 1 ? 'a line' : `${words.length} lines`}: ${words.slice(0, 3).map((w) => `"${w.slice(0, 80)}"`).join(', ')}. Style the text as you like, keep it word for word, and send it again.`;
        }
        return undefined;
    }

    /** A command outside a change to the look, when the person said only the look may change. */
    private guardCommand(command: string): string | undefined {
        const why = this.turn?.keepDesign?.uiOnly ? notUiCommand(command) : undefined;
        return why ? `Not run: the person asked to change only the look, so ${why}.` : undefined;
    }

    /**
     * Every process this session's tasks have running in the background (servers, watchers), with the program each was
     * started with, for the guard's list of what to stop if VS Code goes without closing (guard/orphans.ts).
     */
    children(): { pid: number; program: string; startedAt: number }[] {
        return (this.local?.processes.list() ?? []).flatMap((proc) => (!proc.exited && proc.child.pid !== undefined ? [{ pid: proc.child.pid, program: proc.child.spawnfile, startedAt: proc.startedAt }] : []));
    }

    /**
     * The servers this session started, for the panel's states: the latest start of each app (a failed start the agent
     * then fixed is not shown as failed), with what it printed so far.
     */
    serverStarts(): { pid?: number; command: string; cwd: string; startedAt: number; port?: number; exited: boolean; exitCode: number | null; starting: boolean; address?: string; errors: string[] }[] {
        const procs = this.local?.processes.list() ?? [];
        const latest = new Map<string, (typeof procs)[number]>();
        for (const proc of procs) {
            const key = `${proc.cwd}|${proc.command}`;
            const seen = latest.get(key);
            if (!seen || seen.startedAt <= proc.startedAt) {
                latest.set(key, proc);
            }
        }
        return [...latest.values()].map((proc) => {
            const output = proc.output.replace(ANSI, '');
            return {
                pid: proc.child.pid,
                command: proc.command,
                cwd: proc.cwd,
                startedAt: proc.startedAt,
                port: proc.port,
                exited: proc.exited,
                exitCode: proc.exitCode,
                starting: stillStarting(output, proc.command),
                address: appAddress(output, proc.command),
                errors: appErrors(output),
            };
        });
    }

    /** The apps this session left running: the address each printed for the app (never its debug service) and the errors it printed. */
    private runningApps(): { address?: string; errors: string[]; starting: boolean }[] {
        return (this.local?.processes.list() ?? [])
            .filter((proc) => !proc.exited)
            .map((proc) => {
                const output = proc.output.replace(ANSI, '');
                return { address: appAddress(output, proc.command), errors: appErrors(output), starting: stillStarting(output, proc.command) };
            });
    }

    /**
     * After a task ends with its app still starting: watch it for a few minutes,
     * and once it says where it is served and the link answers, put the Preview
     * button on that task. Stops if the app stops or prints an error.
     */
    private watchUntilReady(turnId: string): void {
        clearInterval(this.readyWatch);
        const until = Date.now() + 6 * 60_000;
        let checking = false;
        this.readyWatch = setInterval(() => {
            if (checking) {
                return;
            }
            checking = true;
            void (async () => {
                const apps = this.runningApps();
                const app = apps.find((a) => a.address);
                if (!apps.length || Date.now() > until) {
                    clearInterval(this.readyWatch);
                    if (!apps.length) {
                        this.options.post({ type: 'notice', turnId, level: 'warn', message: 'The app stopped before it was ready. Ask again to see what went wrong.' });
                    }
                } else if (app?.errors.length) {
                    clearInterval(this.readyWatch);
                    this.options.post({ type: 'notice', turnId, level: 'warn', message: `The app started but shows an error: ${app.errors[0]!.slice(0, 200)}` });
                } else if (app?.address && !app.starting && (await httpProbe(app.address)) === true) {
                    clearInterval(this.readyWatch);
                    this.options.post({ type: 'previewReady', turnId, preview: { kind: 'url', target: app.address, auto: false } });
                }
            })().finally(() => {
                checking = false;
            });
        }, 3_000);
    }

    /**
     * The task did what it was asked: something was done, or, for running the project, the app is being served now.
     * "link?" while Fyx's dev server ran was sent back twice as "Nothing was built" and ended "Not finished".
     */
    private workDone(turn: ActiveTurn): boolean {
        return didWork(turn) || (turn.playbooks.some((p) => p.id === 'run') && !!this.servingAddress());
    }

    /**
     * Whether a page check would only repeat one already made: the same page and script, with no file edited and no
     * command run since, after a clean load (a failed one may be tried twice more: the app may still be starting).
     */
    private repeatedCheck(key: string): boolean {
        const turn = this.turn;
        const seen = turn?.pageChecks.get(key);
        return !!turn && !!seen && seen.seq === turn.seq && (seen.ok || seen.times >= 3);
    }

    /** Once in a task, after a guessed script throws: the scripts add_resource made, to run as they are. */
    private madeScripts(script: string): string | undefined {
        const turn = this.turn;
        const made = this.chatScripts;
        if (!turn || turn.madeScriptsShown || !made.length || made.some((m) => m.script === script.trim())) {
            return undefined;
        }
        turn.madeScriptsShown = true;
        return [
            `add_resource made ${made.length === 1 ? 'a script' : 'scripts'} for this app with its pages' own labels and buttons. Run ${made.length === 1 ? 'it' : 'them'} as written instead of another guess:`,
            ...made.map((m) => `check_page with url ${m.url} and script: ${m.script}`),
        ].join('\n');
    }

    private readonly approve = (request: ApprovalRequest): Promise<ApprovalDecision> => {
        const turnId = this.turn?.id;
        if (!turnId) {
            return Promise.resolve({ allow: false, feedback: 'There is no active task.' });
        }
        const id = `approval-${++this.approvalCount}`;
        const approval: ApprovalView = {
            id,
            tool: request.tool,
            kind: request.kind,
            label: request.label,
            reason: request.reason,
            command: request.command,
            url: request.url,
            paths: request.paths,
            outsideProject: request.outsideProject,
            canRemember: request.canRemember,
            dangerous: !!(request.command && dangerousReason(request.command)),
            preview: request.preview ? this.displayView(request.preview) : undefined,
        };
        // Carrying on alone: a routine step is allowed at once, and shown, so the user sees everything it did.
        if (this.turn?.onItsOwn && !approval.dangerous && !approval.outsideProject) {
            this.options.post({ type: 'autoApproved', turnId, label: request.label });
            return Promise.resolve({ allow: true });
        }
        const ask = () =>
            new Promise<ApprovalDecision>((resolve) => {
                this.approvals.set(id, (decision) => {
                    this.approvals.delete(id);
                    this.options.post({ type: 'approvalResolved', turnId, id, allowed: decision.allow });
                    resolve(decision);
                });
                this.options.post({ type: 'approval', turnId, approval });
            });
        const command = request.command;
        if (!command || !this.localRoot || !canLoseWork(command)) {
            return ask();
        }
        // It can lose work: a copy first, then the question says what is at stake and whether it can be got back.
        return this.atStake(command, this.localRoot).then((stake) => {
            approval.atStake = stake || undefined;
            return this.turn?.id === turnId ? ask() : { allow: false, feedback: 'The task was stopped.' };
        });
    };

    private async atStake(command: string, root: string): Promise<string> {
        const shadow = this.shadow;
        const sha = await shadow?.save(`Before: ${command.replace(/\s+/g, ' ').slice(0, 80)}`).catch(() => undefined);
        return whatIsAtStake(command, root, shadow && sha ? { holds: (folder) => shadow.files(sha, folder) } : undefined).catch(() => '');
    }

    private ensureAgent(cwd: string, turnId?: string): Promise<LocalAgent> {
        if (this.local && this.localRoot === cwd) {
            return Promise.resolve(this.local);
        }
        this.creating ??= (async () => {
            let config: AgenticConfig = {};
            try {
                config = await loadConfig();
            } catch (error) {
                if (turnId) {
                    this.options.post({ type: 'notice', turnId, level: 'warn', message: `Ignoring the Agentic CLI config: ${errorMessage(error)}` });
                }
            }
            this.local?.processes.killAll();
            const restore = this.pendingRestore;
            this.pendingRestore = undefined;
            const local = await createLocalAgent({
                cwd,
                config,
                router: this.options.router,
                mode: this.options.mode(),
                approve: this.approve,
                reviewCompletion: this.reviewCompletion,
                settlePlan: this.settlePlan,
                messages: restore?.messages,
                todos: restore?.todos,
                agentName: 'FreeAgentCoder',
                extraInstructions: await (async () => {
                    const snapshot = await projectSnapshot(cwd);
                    return [editorInstructions({ python: /\bPython\b|Jupyter/.test(snapshot) }), snapshot].filter(Boolean).join('\n\n');
                })(),
                maxSteps: MAX_STEPS,
                // diagnose starts the server and uses its API as the app does: sign up, read each list, sign out.
                apiContract: (base, lists, signal) => checkApi(base, [], signal, Date.now(), lists),
                extraTools: [
                    checkPageTool(
                        this.options.previews,
                        (key) => this.repeatedCheck(key),
                        (target) => this.scriptRefusal(target, cwd),
                        (script) => this.madeScripts(script),
                        (page, fits) => this.noteFit(page, fits),
                        () => this.lookNotNeeded(),
                    ),
                    testAppTool(
                        this.options.previews,
                        (progress, watching) => {
                            if (this.turn) {
                                this.postTest(this.turn.id, progress, watching);
                            }
                        },
                        () => this.lookNotNeeded(),
                    ),
                    browserTool(this.browser, () => this.options.browserVisible?.() ?? true, this.options.previews, () => this.filesEdited),
                    getProblemsTool(detectShell(config.shell)),
                    checkApiTool,
                    githubTool(),
                    documentCheckTool(this.options.reviewDocument, () => !!this.turn?.playbooks.some((p) => p.id === DOCUMENT_EDIT_ID)),
                    editDocumentTool,
                    // A PDF on the web (an official rate table, a report) is read like a page.
                    webFetchTool(readInBrowser, async (bytes) => (await pageTexts(bytes)).map((text, i) => `[page ${i + 1}] ${text}`).join('\n'), {
                        // A documents task reads pages for figures: the passages about what it searched for, and eight pages at most.
                        focus: () => (this.turn?.playbooks.some((p) => p.id === 'documents') ? this.turn.lastSearch : undefined),
                        stop: () => {
                            const turn = this.turn;
                            if (!turn || !turn.playbooks.some((p) => p.id === 'documents')) {
                                return undefined;
                            }
                            turn.fetches = (turn.fetches ?? 0) + 1;
                            return turn.fetches > 8 ? 'Not fetched: eight pages are already read in this task, which is enough. Work out the figures with what you have, and list anything uncertain as an assumption with its range.' : undefined;
                        },
                    }),
                    {
                        ...webSearchTool,
                        prepare: async (args, ctx) => {
                            if (this.turn) {
                                this.turn.lastSearch = args.query;
                            }
                            return webSearchTool.prepare(args, ctx);
                        },
                    },
                    makeDeckTool(this.options.reviewDocument),
                    ...(this.options.mcp ? [mcpTool(this.options.mcp)] : []),
                    skillTool(() => this.options.skills?.() ?? []),
                    ...(this.options.explorer ? [exploreTool(this.options.explorer)] : []),
                ],
                guardWrite: (abs, content) => {
                    const refused = this.guardWrite(abs, content);
                    if (!refused) {
                        this.pagesRead.clear();
                        this.readsHeld = 0;
                    }
                    return refused;
                },
                guardCommand: (command) => this.guardCommand(command),
                guardRead: (abs) => this.guardRead(abs),
                carefulEdits: () => !!this.taskKeepDesign,
                request: () => this.taskRequest,
                said: () => (this.sawPictures || !this.turn ? undefined : this.userWords(this.turn)),
                afterEdit: withPageIds(editorProblemsAfterEdit(cwd, () => vscode.workspace.getConfiguration('freeagentcoder').get<boolean>('editorErrorsAfterEdit', true))),
            });
            this.local = local;
            this.localRoot = cwd;
            this.shadow = this.options.checkpoints ? new ShadowCheckpoints(cwd) : undefined;
            return local;
        })().finally(() => {
            this.creating = undefined;
        });
        return this.creating;
    }

    private postError(turnId: string, message: string): void {
        const explained = explainError(message);
        this.options.post({ type: 'error', turnId, message: explained.title, hint: explained.hint, action: explained.action, details: message });
    }
}

/** Which page to show first: a new index.html nearest the top of the project. */
function rank(file: string, created: boolean): number {
    return (created ? 0 : 100) + (/(^|\/)index\.html?$/i.test(file) ? 0 : 10) + file.split('/').length;
}

/** A kind of file a documents request asks for, and the endings that deliver it: a deck is delivered by its .pptx or its PDF copy. */
export interface WantedFile {
    name: string;
    endings: string[];
}

/** What a documents request asks to be handed: "need pdf" a PDF, "a presentation" a deck, "in Excel" a workbook. */
export function wantedFiles(request: string): WantedFile[] {
    const wanted: WantedFile[] = [];
    if (/\bpdf\b/i.test(request)) {wanted.push({ name: 'a PDF', endings: ['.pdf'] });}
    if (/\b(?:pptx?|power\s*point|slides?|slide\s*deck|deck|presentation)\b/i.test(request)) {wanted.push({ name: 'a presentation', endings: ['.pptx', '.pdf'] });}
    if (/\b(?:docx|word\s+(?:doc|document|file))\b/i.test(request)) {wanted.push({ name: 'a Word document', endings: ['.docx'] });}
    if (/\b(?:xlsx|excel|spreadsheets?|workbooks?)\b/i.test(request)) {wanted.push({ name: 'an Excel workbook', endings: ['.xlsx'] });}
    return wanted;
}

/**
 * The asked-for files not made since `since`: none of their endings written in the project (FreeAgentCoder's own
 * folder, dependencies and git left out). A task that ended on its build script, or on a description of the PDF,
 * handed the person a .py file instead of what they asked for.
 */
export async function missingDeliverables(root: string, wanted: WantedFile[], since: number): Promise<WantedFile[]> {
    if (!wanted.length) {
        return [];
    }
    const made = new Set<string>();
    const walk = async (dir: string, depth: number): Promise<void> => {
        for (const entry of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                if (depth < 4 && !['node_modules', '.git', '.freeagentcoder', '.venv', 'venv', '__pycache__'].includes(entry.name)) {await walk(full, depth + 1);}
                continue;
            }
            const ending = path.extname(entry.name).toLowerCase();
            if (made.has(ending) || !wanted.some((w) => w.endings.includes(ending))) {continue;}
            const stat = await fs.stat(full).catch(() => undefined);
            if (stat && stat.mtimeMs >= since - 2_000) {made.add(ending);}
        }
    };
    await walk(root, 0);
    return wanted.filter((w) => !w.endings.some((ending) => made.has(ending)));
}

/**
 * The messages up to the last finished step. A chat saved while a task runs must not end on a step whose tools have not
 * answered yet: no provider accepts a tool call without its result, so "Continue" after VS Code closed would fail.
 */
export function settledMessages(messages: Message[]): Message[] {
    for (let i = messages.length - 1; i >= 0; i--) {
        const message = messages[i]!;
        if (message.role !== 'assistant' || !message.toolCalls?.length) {
            continue;
        }
        const answered = new Set(messages.slice(i + 1).flatMap((m) => (m.role === 'tool' ? [m.toolCallId] : [])));
        return message.toolCalls.every((call) => answered.has(call.id)) ? messages : messages.slice(0, i);
    }
    return messages;
}

/** A task that should build, change or run something, not explain or answer: the controller decides from the kind of request. */
export function expectsWork(turn: { expectsWork: boolean; playbooks: { id: string }[] }): boolean {
    return turn.expectsWork && !turn.playbooks.some((p) => p.id === 'test');
}

/** Something was done: a file written or a command that succeeded (scaffolds and installs write files the tools do not see). */
export function didWork(turn: { files: Map<string, unknown>; runs: { exitCode: number | null; background: boolean }[] }): boolean {
    return turn.files.size > 0 || turn.runs.some((r) => r.exitCode === 0 || r.background);
}

/**
 * The editor's problems after a write, and for a plain page (an .html file and its scripts, no package.json) the ids its
 * scripts look up that the page does not have, all at once (21 Nov: eight found one at a time over 100 steps).
 */
function withPageIds(editor: (paths: string[], signal: AbortSignal) => Promise<string | undefined>): (paths: string[], signal: AbortSignal) => Promise<string | undefined> {
    return async (paths, signal) => {
        const [problems, ids] = await Promise.all([editor(paths, signal).catch(() => undefined), pageIdNote(paths).catch(() => undefined)]);
        return [problems, ids].filter(Boolean).join('\n\n') || undefined;
    };
}
