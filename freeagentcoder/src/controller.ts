import { asksAboutThisComputer, asksForSomethingNew, CHAT_SYSTEM, isAQuestion, isGeneralQuestion, isSmallTalk, machineNote, QUESTION_SYSTEM } from './agent/intent';
import { asksToUndo } from './agent/asksToUndo';
import { needsFolder, NO_FOLDER_SYSTEM } from './agent/noFolder';
import { quickReply, unclearReply, type QuickContext } from './agent/quickReply';
import { HostingChat, type HostingHost } from './agent/hostingChat';
import { exchangesFrom, madeUp, parseUnderstanding, settleUnderstanding, shouldAsk, specialistFor, tierFor, understandingBlock, understandPrompt, UNDERSTAND_SYSTEM, wantsFileSearch, wantsReferences, type Understanding, asksForLogin } from './agent/understand';
import { answers, apiTargets } from './agent/apiTargets';
import { drivesABrowser, onlyADeck, toolsFor, wantsAnalysis, wantsBrowser, wantsGitHub, wantsZip } from './agent/toolsets';
import { isAboutFreeAgentCoder, productNotes, selfReport, selfSystem } from './agent/selfHelp';
import { chorePattern, isShareableRule, type Outcome } from './learning/fleet';
import { FleetSender } from './learning/fleetSender';
import { isSpec, matchLibrary, referenceBlock, wantsDesign, wearsReferenceDesign } from './agent/references';
import type { RemoteReference } from './agent/remoteConfig';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { BUILD_PLAN, PLAN_FILE, PLAN_TOOLS, planPrompt, planRequest } from './agent/planMode';
import { runCommandGraders, type CommandGrader } from './lab/graders';
import { LabRecorder } from './lab/recorder';
import { CONTINUE_PROMPT, PAUSED, takeJob, WRAP_UP_PROMPT, type ReleaseResult } from './lab/release/job';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { asksLookUnsaid, asksNewLook, asksRestyle, asksUiOnly, lookSaid, newLookBrief, newLookChoice, siteAnchors, whyLook, bestMatches, designBrief, hideSecrets, ModelRouter, PRESETS, readAsk, readSiteDesign, setDesignMemory, setThemesOff, tokenize, type DesignMemory, type SearchHit } from '@agentic/core';
import { bareWebApp, configPath, detectShell, expectedPort, isGitRepo, keyFiles, loadConfig, loadProjectInstructions, LocalWorkspace, readPage, repoMap, useImageSearch, wantsShopDesk, type AgenticConfig } from '@agentic/core/node';
import { pagesBlock, WEB_SYSTEM, webRequest } from './agent/webRequest';
import { readInBrowser } from './preview/checkPage';
import { ServersFeature } from './servers/feature';
import { reportUrl } from './feedback';
import { siteImageSearch } from './attachments/stockImages';
import { answerTo, firstQuestion, grillFor, projectsIn, type Answer, type Choice, type Clarifying, type Grill } from './agent/clarify';
import { documentsNamed, documentUnderstanding, editsADocument, keepOriginals, opensADocument, pickDocument, workingDocuments, workingFilesBlock } from './agent/documentEdit';
import { asksForTheLink, asksWhatIsRunning, planFyx, wantsChatExport, type FyxContext, type FyxPlan } from './fyx/plan';
import { chatText, chatTurns } from './history/chatText';
import { estimate, estimateKind, estimateNote, rememberTask, type PastTask } from './agent/estimate';
import { notifySystem } from './notify/attention';
import { platformBlock } from './agent/platforms';
import { McpService } from './mcp/service';
import { suitsProject } from './mcp/suits';
import { mcpTip } from './mcp/tips';
import { findSkills, skillsBlock, type Skill } from './agent/skills';
import { FYX_MODEL, FyxProvider } from './fyx/provider';
import { writeToday, type SharedKey } from './fyx/desktop';
import { companionOff, companionOnTask, companionState, ensureCompanion, tryCompanion } from './fyx/companion';
import { FYX_BETA } from './fyx/beta';
import { watchTasks } from './guard/guard';
import { logGuardError } from './guard/guardLog';
import { inSafeMode } from './guard/safeMode';
import { afterTaskDone, fyxCardOpened, fyxIsNew, fyxNewDismissed, fyxState, fyxTrial, fyxTrialStep, getFyx, offerAt, startFyxWithVSCode, type PillOffer } from './fyx/offer';
import { LiveFeed } from './fyx/live';
import { factsNow, Habits, projectFacts, projectLine } from './welcome/facts';
import { checkable, welcomeHeading, welcomeSuggestions } from './welcome/suggest';
import { afterTask, FIRST_RUN_KEY, firstRunView, isNewHere, type FirstRunState } from './welcome/firstRun';
import { TOUR_COMMAND } from './welcome/tour';
import { LearnedCommands, sharedChore } from './fyx/learned';
import { classifyTask, FYX_CHOICE, isFollowUp, isValidModelChoice, KEY_PROVIDERS, parseModelChoice, planRoute, providerLabel, providerViews } from './agent/catalog';
import { ChainBuilder, isAuthFailure, verifyKey, type CallResult, type RoutableKey, shareTrialInstall, startTrialTask } from './agent/chain';
import { gradeTask, type Grade } from './agent/difficulty';
import { correctionBrief, isCorrection, learnPrompt, LEARN_SYSTEM, parseLessons, rememberCommand } from './agent/correction';
import { DIFF_SCHEME, DiffDocuments } from './agent/diffDocuments';
import { mentionBlock, mentionedPaths, rankFiles } from './agent/mentions';
import { buildBrief, choosePlaybooks, DOCUMENT_EDIT, playbookById, releaseIntent, runChecks, documentIsTheThing, setupLines } from './agent/playbooks';
import { detectChecks, structureMap, type ProjectCheck } from './agent/projectChecks';
import { detectStack } from './agent/projectSnapshot';
import { structureBlock, TEST_PROMPT, testBrief, testPlaybook } from './agent/testing';
import { AgentSession, type SessionLogEntry, type TurnPlan } from './agent/session';
import { phaseAgentPrompt, phaseGate, phaseLabel, PHASES, STEP_BY_STEP_SETTING } from './agent/phases';
import { projectNames } from './agent/gates';
import { afterTokenLimit, isLimitFailure } from './agent/recovery';
import { PDF_READER_MODEL, PDF_READER_MODELS, planVisionRoute } from './agent/visionRoute';
import { attachmentViews, prepareAttachments, type AttachmentReaders } from './attachments/prepare';
import { readImagesLocally } from './attachments/ocr';
import { SITE_URL, TRIAL_PROVIDER, trialAddress } from './shared/site';
import { localDay, showFyxTeaser, teaserSeenOn } from './fyxTeaser';
import { availableCard, DISMISSED, EXTENSION_ID, installedCard, PENDING, RATE, rateCard, REVIEW_URL, showWhatsNew, startedWith, tellIfOutdated, welcomeNews, type RateState } from './updates';
import { failureCause } from './telemetry/payload';
import { Telemetry } from './telemetry/telemetry';
import { enabledSpecialists, RemoteConfig } from './agent/remoteConfig';
import { chooseSpecialist, specialistById, specialistSection } from './agent/specialists';
import { complete, describeImages, digestDocument, DOCUMENT_REVIEW_PROMPT, readPdfWithGemini } from './attachments/reader';
import { HistoryStore, newChatId } from './history/historyStore';
import { closeUnfinished } from './history/unfinished';
import { KeyStore } from './keys/keyStore';
import { parseQuotaHeaders } from './keys/quota';
import { ErrorLog, redact } from './logs/errorLog';
import { lessonsBlock, MemoryStore, type Lesson } from './memory/memoryStore';
import { featureViews, isFeatureId, loadFeatures, saveFeatures, type Features } from './settings/features';
import { checkConfigChange, configViews } from './settings/config';
import { compactNumber, errorMessage, formatDuration } from './shared/format';
import { AUTO_MODEL, type AttachmentInput, type ServerView, type UpdateView, type FromWebview, type HealthEntry, type HealthStatus, type HealthView, type HistoryMode, type KeySource, type KeyStatus, type KeyView, type LearningView, type LessonView, type OverviewView, type PermissionMode, type ProjectStatus, type PromptsLeft, type RoleHealth, type RouteView, type SettingsView, type Tier, type ToWebview, type PlansView } from './shared/protocol';
import { adviseKeys, estimatePromptsLeft, providerCapacity } from './usage/advisor';
import { capacityMessage, capacityRisk, estimateSavings, isDailyLimit, requestsNeeded, type TaskShape } from './usage/forecast';
import { dailyResetAt } from './usage/resets';
import { BUILD_REQUESTS, checkBuildKeys, GEMINI_FREE_PER_MODEL, keySetOf, type BuildCheck, type Supply } from './usage/buildCheck';
import { PagePreviews } from './preview/pages';
import { UsageStore } from './usage/usageStore';
import { besideChat } from './webview/columns';
import { BUILT_AT } from './build';

/** When each MCP server was suggested in the chat (once each, never two in a day). */
/** A request about an interface, whatever the playbook: the built-in UI skills are offered for it. */
const UI_WORDS = /\b(?:ui|ux|design|redesign|page|screen|landing|website|site|button|form|layout|css|style|styling|theme|dashboard|component|frontend|front-end|react|html|hero|navbar|modal|animation|responsive|mobile view|looks?)\b/i;

const MCP_TIPS = 'freeagentcoder.mcpTips';
const MODE_KEY = 'freeagentcoder.mode';
const ALLOW_REST = 'Allow all for this task';
/** "Always": every long task carries on by itself without asking first. */
const KEEP_GOING = 'freeagentcoder.keepGoing';
/** Continues a task may send itself after its keys' limits reset, before it waits for the user. */
const MAX_LIMIT_RESUMES = 6;
/** How long after a key's reset the task picks up again (the reset is often a few seconds late). */
const AFTER_RESET_MS = 15_000;
/** A thumbs up counts as enough good tasks for the rating card at once (updates.ts: rateCard asks after three). */
const RATE_AFTER_THUMBS = 3;
/** How soon a task that paused at its token limit while making progress goes on: long enough to press Don't. */
const CONTINUE_SOON_MS = 5_000;
/** The person's finished tasks: kind and how long each took, for the estimate a new task starts with. On this computer only. */
const TASK_TIMES = 'freeagentcoder.taskTimes';
const MODEL_KEY = 'freeagentcoder.model';
const HISTORY_KEY = 'freeagentcoder.historyMode';
const DISABLED_EXTERNAL_KEY = 'freeagentcoder.disabledExternalKeys';
const TRANSCRIPT_LIMIT = 20_000;
const ATTACHMENT_KINDS = new Set(['image', 'document', 'text']);
const TRANSCRIPT_TYPES = new Set<ToWebview['type']>([
    'turnStart',
    'model',
    'text',
    'reasoning',
    'resetText',
    'assistant',
    'preparing',
    'toolStart',
    'toolOutput',
    'toolEnd',
    'approval',
    'approvalResolved',
    'todos',
    'agenticTest',
    'choices',
    'grill',
    'notice',
    'error',
    'turnEnd',
    'undone',
    'checks',
    'learned',
]);

interface ExternalKey extends RoutableKey {
    source: Exclude<KeySource, 'extension'>;
    sourceDetail: string;
}

interface KeyInfo {
    id: string;
    provider: string;
    label: string;
    last4: string;
    source: KeySource;
    sourceDetail?: string;
    createdAt?: number;
    verifiedAt?: number;
    enabled: boolean;
    invalidReason?: string;
}

export interface ViewSink {
    post(message: ToWebview): void;
}

/** The parts of a package.json Fyx reads: its scripts and the names of its packages. */
interface PackageNames {
    scripts?: Record<string, string>;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
}

function dependencyNames(pkg: PackageNames): string[] {
    return [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})];
}

function titleOf(prompt: string): string {
    const text = prompt.replace(/\s+/g, ' ').trim();
    return text.length > 80 ? `${text.slice(0, 79)}…` : text;
}

function lessonView(lesson: Lesson): LessonView {
    return { id: lesson.id, text: lesson.text, scope: lesson.scope, source: lesson.source, createdAt: lesson.createdAt, project: lesson.project };
}

/** Attachments come from the webview: keep only well-formed ones. */
function sanitizeAttachments(value: unknown): AttachmentInput[] {
    if (!Array.isArray(value)) {
        return [];
    }
    return value.filter(
        (a): a is AttachmentInput =>
            !!a && typeof a === 'object' && ATTACHMENT_KINDS.has((a as AttachmentInput).kind) && typeof (a as AttachmentInput).data === 'string' && typeof (a as AttachmentInput).name === 'string',
    );
}

function roleStatus(entries: HealthEntry[]): RoleHealth['status'] {
    if (!entries.length) {
        return 'unconfigured';
    }
    const working = entries.filter((e) => e.status === 'healthy' || e.status === 'untested').length;
    if (!working) {
        return 'down';
    }
    return working === entries.length ? 'ok' : 'degraded';
}

/** Gemini names its daily limit in rate-limit errors ("…PerDay… limit: 250"), though it sends no quota headers. */
function dailyLimitFrom(message: string): number | undefined {
    if (!/per ?day|perday|daily/i.test(message)) {
        return undefined;
    }
    const match = /\blimit:\s*(\d{1,7})\b/i.exec(message);
    return match ? Number(match[1]) : undefined;
}

type TaskCounts = { corrected: boolean; changedCode: boolean; verified: boolean; requests: number; tokens: number };

/** A task told in parts (each pause at the token limit, then its Continue) as one. */
function joinParts(before: TaskCounts | undefined, part: TaskCounts): TaskCounts {
    if (!before) {
        return part;
    }
    return {
        corrected: before.corrected || part.corrected,
        changedCode: before.changedCode || part.changedCode,
        verified: part.changedCode ? part.verified : before.verified,
        requests: before.requests + part.requests,
        tokens: before.tokens + part.tokens,
    };
}

/** The extension-side brain: keys, usage, routing, attachments, memory, history, logs, and the chat session. */
const UNDO_REPLY =
    'I have opened your saved checkpoints at the top of the window. Pick one that starts with "Before:" to get the files as they were before that task. You see what will change before anything does, and no AI is used. If you meant one particular change, tell me which one. You can open this list any time with "FreeAgentCoder: Restore a checkpoint".';

export class Controller implements vscode.Disposable {
    private readonly keys: KeyStore;
    private readonly usage: UsageStore;
    private readonly previews = new PagePreviews();
    private readonly history: HistoryStore;
    private readonly errorLog: ErrorLog;
    private readonly memory: MemoryStore;
    private readonly diffs = new DiffDocuments();
    private readonly router = new ModelRouter([]);
    private readonly chain: ChainBuilder;
    private readonly session: AgentSession;
    /** The servers running on this computer, as the panel lists them (src/servers/feature.ts). */
    private readonly servers: ServersFeature;
    private readonly disposables: vscode.Disposable[] = [];
    /** What the agent is doing, for Fyx on the desktop while the person is in another app. */
    private readonly liveFeed: LiveFeed;
    /** The task now running was sent with a pasted screenshot (a moment to mention Fyx's Ctrl+Alt+S). */
    private turnHadImage = false;
    private sink?: ViewSink;
    private transcript: ToWebview[] = [];
    /** What the current task is for, so a document review knows its audience and purpose. */
    private lastPrompt?: string;
    private mode: PermissionMode;
    private model: string;
    private historyMode: HistoryMode;
    private features: Features;
    private chatId = newChatId();
    /** The question this chat just asked before starting: the next message answers it. */
    private pendingAsk?: Clarifying & { prompt: string; chat: string };
    /** The agentic test ran in this turn: the first-run checklist's third step. */
    private turnTested = false;
    /** The file this chat was last exported to: exporting again brings it up to date. */
    private exportedChat?: { chat: string; file: string };
    private chatCreatedAt = Date.now();
    private turnRequests = 0;
    /** Set while a test-lab task runs. */
    private lab?: LabRecorder;
    private readonly mcp: McpService;
    /** The person's skills, read again for each request so a new one is used at once. */
    private skills: Skill[] = [];
    /** Stays in the status bar while a task waits for the person's OK, whatever tab or window they are in. */
    private readonly waiting = vscode.window.createStatusBarItem('freeagentcoder.waiting', vscode.StatusBarAlignment.Left, 1000);
    /** The dev servers last shown in the panel, as JSON, so an unchanged list is not sent again. */
    /** The processes Stop was pressed on: Stopping while their port still answers, never shown as failed after. */
    /** The open chat's name as the person gave it (Rename); undefined while its first request names it. */
    private chatName?: string;
    /** The task now under way, from its request to done, over every Continue: how long such tasks take. */
    private taskClock?: { kind: string; ms: number; budgetMs?: number };
    /** While a release check runs in this window: the questions the agent stopped to ask, each answered no. */
    /** A release check in progress; `pool`: it runs on the shared free-trial pool only. */
    private release?: { approvals: string[]; pool?: boolean };
    /** The user let the current task carry on by itself; it stays so over its Continues. */
    private carryOn = false;
    /** Messages typed while a task runs, sent when it finishes (or one of them now, as a note: steer). */
    private queued: string[] = [];
    /** The person pressed Stop during this task: what they queued waits for them. */
    private stoppedByUser = false;
    /**
     * What the current task asked for, in the person's words: a Continue is shaped by it, not by "Continue where you left
     * off". An analysis deck that paused got the general tools back on Continue, and hand-edited its outline until time ran out.
     */
    private taskWords = '';
    /** Continues the task started by itself since the user last wrote: after limits reset, and after a pause. */
    private selfResumes = { limits: 0, budget: 0 };
    /** The parts so far of a task that paused at its token limit, reported once it ends. */
    private pausedPart?: { specialist?: string; shape: TaskCounts; kind?: string };
    /** The tools of the task now going on, for its Continues (see toolsFor). */
    private taskTools?: { tools: string[] | undefined };
    /**
     * Why the last pause at the token limit did not carry on by itself, for the report when the person leaves it:
     * 68% of reported stops were "token-limit" (10 Nov), and the admin could not say which kind of pause people left.
     */
    private pauseKind: 'no-progress' | 'max-parts' | 'auto-off' | 'countdown' = 'auto-off';
    /** A Continue the task will send by itself, at a time shown in the chat. */
    private resume?: { turnId: string; at: number; timer: ReturnType<typeof setTimeout> };
    /** Set while the task sends its own Continue, so that is not taken for the user writing. */
    private resuming = false;
    /** The last error a task ended with, to tell limits (which end by themselves) from the rest. */
    private lastError?: { turnId: string; details: string };
    /** Short messages answered here, for their turns' ids. */
    private quickTurns = 0;
    /** A new build held by the key check (buildKeyCheck) until Start anyway. */
    private heldBuild?: { text: string; attachments: AttachmentInput[]; correction: boolean };
    private hostingChat?: HostingChat;
    /** Set while Fyx is doing a task, so it is counted as Fyx's and not as a model's. */
    private fyxTurn?: { kind: string; saved: number; prompt: string; learned: boolean };
    /** The request and the commands the agent ran this turn, so Fyx can learn one-command chores. */
    private turnWatch: { prompt: string; runs: { command: string; ok: boolean }[]; edits: number; okAfterEdit?: boolean; correction?: boolean; api?: boolean } = { prompt: '', runs: [], edits: 0 };
    /** Each message the person sends starts a new chain: a step-by-step build stops when they ask for something else. */
    private chainId = 0;
    /** How the last task ended, for the step-by-step builder. */
    private lastEndReason?: string;
    /** When a running task's chat was last saved (saveWhileRunning). */
    private lastRunningSave = 0;
    private learnedCommands?: LearnedCommands;
    private fleet: FleetSender;
    /** The guard's watch on the tasks: a stall said once, and what they left running (guard/guard.ts). */
    private tasksGuard?: ReturnType<typeof watchTasks>;
    /** The kind of the running task and the model that answered last, for its outcome. */
    /** "strong" for a hard task: the grade its outcome is filed under, so the admin learns which models do best on them. */
    private turnShape: { kind: string; tier: Tier | 'strong' } = { kind: 'other', tier: 'fast' };
    /** The last task's grade, kept through its follow-ups and corrections, and how many corrections came in a row. */
    private lastGrade?: Grade;
    private correctionsInRow = 0;
    private turnModel: { provider: string; model: string } = { provider: '', model: '' };
    /** Each finished task's kind and model, so a rating given later is filed against the right one. */
    private rated = new Map<string, { kind: string; provider: string; model: string }>();
    /** The last task's outcome waits for the next request: if that is a correction, the outcome counts as corrected. */
    private pendingOutcome?: Outcome;
    private consentShown = false;
    private learning?: { prompt: string; evidence: string };
    private projectCache?: { root: string; at: number; stack: string[]; instructionsFile?: string; git: boolean };
    private settingsTimer?: ReturnType<typeof setTimeout>;
    private logsTimer?: ReturnType<typeof setTimeout>;
    private weakModelWarnedTurn?: string;
    /** The last settings sent to the chat panel, for sizing tasks against today's limits. */
    private lastSettings?: SettingsView;
    /** Keys already reported as out of daily quota in the current task. */
    private readonly dailyWarned = new Set<string>();
    private checksCache?: { root: string; at: number; checks: ProjectCheck[] };
    private readonly telemetry: Telemetry;
    private readonly remoteConfig: RemoteConfig;
    /** The method chosen for the task in progress, for counting outcomes by kind of work. */
    private lastSpecialist?: string;
    /** Why the last request failed in the current task, as a short cause. */
    private lastFailure?: string;

    private writeTodayForFyx(): Promise<unknown> {
        const working = this.keys.list().filter((k) => k.enabled && !k.invalidReason);
        const count = (provider: string) => working.filter((k) => k.provider === provider).length;
        return writeToday(this.habits.list(), Date.now(), undefined, { keys: { total: working.length, groq: count('groq'), gemini: count('gemini') }, exe: process.execPath }).catch(() => undefined);
    }

    private postFyx(): void {
        const state = fyxState();
        const trial = fyxTrial(this.context, state.out);
        this.sink?.post({ type: 'fyx', ...state, fresh: fyxIsNew(this.context), companion: companionState(this.context), ...(trial ? { trial } : {}) });
    }

    /** Fyx beside VS Code for an offer: whether it can be tried and has not been, and how to start it. */
    private pillOffer(): PillOffer {
        const pill = companionState(this.context);
        return {
            untried: pill.available && !pill.on,
            start: async () => {
                const started = await tryCompanion(this.context);
                this.postFyx();
                return started;
            },
        };
    }

    constructor(private readonly context: vscode.ExtensionContext) {
        this.keys = new KeyStore(context);
        this.usage = new UsageStore(context);
        this.history = new HistoryStore(context.globalStorageUri);
        this.errorLog = new ErrorLog(context);
        this.memory = new MemoryStore(context.globalState);
        this.features = loadFeatures(context.globalState);
        this.remoteConfig = new RemoteConfig(context);
        showWhatsNew(context);
        // The design themes the owner turned off in the admin: never worn by an app built here.
        setThemesOff(this.remoteConfig.designsOff);
        // The designs this person was last given, so the next project differs from them and each keeps its own.
        setDesignMemory(context.globalState.get<DesignMemory>('fac.designMemory') ?? { recent: [], picks: {} }, (memory) => void context.globalState.update('fac.designMemory', memory));
        this.remoteConfig.refresh(
            (latest) => {
                tellIfOutdated(context, latest);
                this.postUpdate();
            },
            (off) => setThemesOff(off),
        );
        this.telemetry = new Telemetry(context, () => {
            const keys = this.keys.list();
            return { count: keys.length, providers: keys.map((key) => key.provider) };
        });
        this.fleet = new FleetSender(context, this.telemetry);
        this.liveFeed = new LiveFeed(vscode.window.state.focused, () => vscode.workspace.workspaceFolders?.[0]?.name, () => vscode.workspace.workspaceFolders?.[0]?.uri.fsPath);
        this.disposables.push(this.liveFeed, vscode.window.onDidChangeWindowState((state) => this.liveFeed.focus(state.focused)));
        // Fyx installed, started or quit: the button and its card say so at once, and a new Fyx gets today's work
        // without anyone reloading anything.
        let fyxSeen = JSON.stringify([fyxState(), companionState(context)]);
        // Fyx beside VS Code: with VS Code for whoever kept it on (the owner, 22 Nov: "active through VS Code
        // automatically"); for someone who has not chosen yet, with the first task (companionOnTask), which asks once.
        // Not in a safe start (guard/safeMode.ts): after three failed starts the extras wait for a normal one.
        if (FYX_BETA && !inSafeMode()) {
            ensureCompanion(context);
            // The installed Fyx, with VS Code: started if it is not running, a moment after the window settles, never in a
            // release check's own windows (their folders sit under "FreeAgentCoder release check") and not when turned off.
            const withFyx = setTimeout(() => {
                const folder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '';
                if (!this.release && !/FreeAgentCoder release check/i.test(folder) && vscode.workspace.getConfiguration('freeagentcoder').get<boolean>('fyxWithVSCode', true)) {
                    startFyxWithVSCode();
                }
            }, 4_000);
            this.disposables.push({ dispose: () => clearTimeout(withFyx) });
        }
        const followFyx = setInterval(() => {
            const now = fyxState();
            const seen = JSON.stringify([now, companionState(context)]);
            if (seen !== fyxSeen) {
                fyxSeen = seen;
                this.postFyx();
                void this.writeTodayForFyx();
            }
        }, 5_000);
        this.disposables.push({ dispose: () => clearInterval(followFyx) });
        // Pictures for decks and documents: the site's stock-photo search first, then the free archives.
        useImageSearch(siteImageSearch(() => this.trialId()));

        const savedMode = context.globalState.get<string>(MODE_KEY);
        this.mode = savedMode === 'ask' || savedMode === 'auto-edit' || savedMode === 'auto' ? savedMode : 'auto-edit';
        const savedModel = context.globalState.get<string>(MODEL_KEY);
        this.model = isValidModelChoice(savedModel) ? savedModel : AUTO_MODEL;
        const savedHistory = context.globalState.get<string>(HISTORY_KEY);
        this.historyMode = savedHistory === 'on' || savedHistory === 'off' ? savedHistory : 'ask';
        // Models found busy at their provider stay skipped after a reload, instead of being waited on again.
        this.router.restoreBusy(context.globalState.get<Record<string, number>>(BUSY_MODELS));

        this.chain = new ChainBuilder({
            onAttempt: (key, model) => this.onAttempt(key, model),
            onResult: (key, result) => this.onCallResult(key, result),
            onHeaders: (key, headers) => this.usage.recordQuota(key.id, parseQuotaHeaders(headers)),
            trialUrl: () => trialAddress(this.remoteConfig.trialUrl),
        });
        this.mcp = new McpService(context);
        this.servers = new ServersFeature({
            post: (message) => this.sink?.post(message),
            starts: () => this.session.serverStarts(),
            toast: (message, level) => this.toast(message, level),
            openPreview: (url) => this.openPreview('url', url),
        });
        this.session = new AgentSession({
            checkpoints: true,
            mcp: this.mcp.hub,
            skills: () => this.skills,
            // The explore helper answers broad questions about the code on a fast model, apart from the task's context.
            explorer: async () => {
                const keys = await this.routableKeys();
                const route = planRoute(keys, AUTO_MODEL, 'fast', (id) => this.usage.today(id).requests, { fast: ['groq', 'nvidia'] }, this.usage.slowProviders());
                const entries = this.chain.build(route.steps);
                return entries.length ? new ModelRouter(entries) : undefined;
            },
            router: this.router,
            diffs: this.diffs,
            post: (message) => this.post(message),
            mode: () => this.mode,
            log: (entry) => this.logTask(entry),
            features: () => this.features,
            taskTokenLimit: () => Math.max(0, vscode.workspace.getConfiguration('freeagentcoder').get<number>('taskTokenLimit', 500_000)),
            previews: this.previews,
            browserVisible: () => !this.release,
            checkPages: () => vscode.workspace.getConfiguration('freeagentcoder').get<boolean>('checkPages', true),
            reviewDocument: (pdf, name, signal) => this.reviewDocument(pdf, name, signal),
            // The next steps under a task need the project as it is now; a release check's runs are left as they were.
            projectNow: (root) => (this.release ? Promise.resolve(undefined) : factsNow(root)),
        });

        this.disposables.push(
            this.waiting,
            this.mcp,
            this.keys,
            this.usage,
            this.errorLog,
            this.memory,
            this.session,
            // A file the person saves may need a server restart too (the server rows say so).
            vscode.workspace.onDidSaveTextDocument((document) => this.servers.noteChange(document.uri.fsPath)),
            vscode.workspace.registerTextDocumentContentProvider(DIFF_SCHEME, this.diffs),
            this.keys.onDidChange(() => this.scheduleSettings()),
            this.usage.onDidChange(() => this.scheduleSettings()),
            this.memory.onDidChange(() => this.scheduleSettings()),
            // A setting changed in VS Code's own settings page shows in the panel too.
            vscode.workspace.onDidChangeConfiguration((event) => {
                if (event.affectsConfiguration('freeagentcoder')) {
                    this.scheduleSettings();
                }
            }),
            this.errorLog.onDidChange(() => this.scheduleLogs()),
            vscode.workspace.onDidChangeWorkspaceFolders(() => {
                this.session.resetWorkspace();
                this.projectCache = undefined;
                this.scheduleSettings(true);
            }),
        );
        // After the session, so it is disposed after it: the session stops what its tasks started, then the guard stops
        // anything still running and crosses this window off as closed cleanly.
        this.tasksGuard = watchTasks({ busy: () => this.busy, stop: () => this.session.stop(), unattended: () => !!this.release, children: () => this.session.children() });
        this.disposables.push(this.tasksGuard);
    }

    async init(): Promise<void> {
        await this.keys.migrateLegacy(KEY_PROVIDERS);
        await this.keys.renameAutomatic();
        void this.writeTodayForFyx();
    }

    /** The Groq and Gemini keys that work, for Fyx on the desktop (voice and understanding there), with their secrets. */
    async keysForFyx(): Promise<SharedKey[]> {
        const shared: SharedKey[] = [];
        for (const key of this.keys.list().filter((k) => k.enabled && !k.invalidReason && (k.provider === 'groq' || k.provider === 'gemini'))) {
            const secret = await this.keys.secret(key.id);
            if (secret) {
                shared.push({ provider: key.provider, label: key.label, last4: key.last4, secret });
            }
        }
        return shared;
    }

    /** The person's recent requests, newest first and each once, for the Fyx bar. */
    recentPrompts(limit = 5): string[] {
        const seen = new Set<string>();
        return [...this.habits.list()]
            .sort((a, b) => b.at - a.at)
            .map((h) => h.prompt.trim())
            .filter((p) => p && !seen.has(p.toLowerCase()) && seen.add(p.toLowerCase()))
            .slice(0, limit);
    }

    attach(sink: ViewSink): void {
        this.sink = sink;
    }

    /**
     * Puts the whole project back as it was when a task started or ended. Undo reverses only the last task's own
     * edits; this also reverses what commands changed, and works after a restart.
     */
    async restoreCheckpoint(): Promise<void> {
        const list = await this.session.checkpoints(vscode.workspace.workspaceFolders?.[0]?.uri.fsPath);
        if (!list.length) {
            void vscode.window.showInformationMessage('No checkpoints yet: FreeAgentCoder records the project when each task starts and when it ends.');
            return;
        }
        const pick = await vscode.window.showQuickPick(
            list.map((c) => ({ label: c.label, description: new Date(c.at).toLocaleString(), sha: c.sha })),
            { placeHolder: 'Restore the whole project to how it was…', matchOnDescription: true },
        );
        if (!pick) {
            return;
        }
        // What it would change, before it does (Compare), and the chat as a second choice when it can go back too.
        const preview = await this.session.checkpointPreview(pick.sha);
        const listed = preview.changes.length
            ? `\n\nWhat changes:\n${preview.changes.map((line) => line.replace(/^M /, 'changed back: ').replace(/^A /, 'removed (added since): ').replace(/^D /, 'brought back: ')).join('\n')}`
            : '\n\nNo file differs from it now.';
        const filesOnly = 'Restore files';
        const filesAndChat = 'Restore files and chat';
        const choice = await vscode.window.showWarningMessage(
            `Restore the project to "${pick.label}"?`,
            {
                modal: true,
                detail: `Files changed since then are put back, and files added since are removed (files your .gitignore lists, and node_modules, are left alone). The project as it is now is kept as a checkpoint, so you can come back to it.${preview.chat ? ' "Files and chat" also sets what the agent remembers back to then.' : ''}${listed}`,
            },
            ...(preview.chat ? [filesOnly, filesAndChat] : [filesOnly]),
        );
        if (choice !== filesOnly && choice !== filesAndChat) {
            return;
        }
        const result = await this.session.restoreCheckpoint(pick.sha, pick.label, choice === filesAndChat);
        void (result.ok ? vscode.window.showInformationMessage(result.message) : vscode.window.showErrorMessage(result.message));
    }

    async handle(message: FromWebview): Promise<void> {
        try {
            await this.dispatch(message);
        } catch (error) {
            // In the guard's log by where in our code it came from, so the admin sees it (guard/guardLog.ts).
            logGuardError(error);
            this.errorLog.add({ kind: 'extension', source: `Action: ${message.type}`, message: errorMessage(error), recovered: false, action: 'Shown to you' });
            this.post({ type: 'toast', level: 'error', message: errorMessage(error) });
        }
    }

    /**
     * The paid tier as the site describes it. Asked for only when the Plans
     * page is opened — the free tier never calls the site on its own — and
     * every field is checked before it reaches the panel.
     */
    private async sendPlans(): Promise<void> {
        try {
            const response = await fetch(`${SITE_URL}/api/plans`, { signal: AbortSignal.timeout(8_000) });
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }
            const raw = (await response.json()) as Partial<PlansView>;
            const checkoutUrl = String(raw.checkoutUrl ?? '');
            this.post({
                type: 'plans',
                plans: {
                    enabled: raw.enabled === true,
                    priceLabel: String(raw.priceLabel ?? '').slice(0, 40),
                    weeklyTokens: Math.max(0, Math.round(Number(raw.weeklyTokens) || 0)),
                    checkoutUrl: /^https:\/\/\S+$/.test(checkoutUrl) ? checkoutUrl : '',
                    note: String(raw.note ?? '').slice(0, 200),
                },
            });
        } catch {
            this.post({ type: 'plans', error: 'Could not reach the site to check plans. Your free tier is not affected.' });
        }
    }

    /** The command: what anonymous counts are, and whether to send them. */
    chooseTelemetry(): Promise<void> {
        return this.telemetry.choose();
    }

    dispose(): void {
        this.servers.dispose();
        clearTimeout(this.settingsTimer);
        clearTimeout(this.logsTimer);
        this.previews.dispose();
        this.telemetry.dispose();
        for (const disposable of this.disposables) {
            disposable.dispose();
        }
    }

    private async dispatch(message: FromWebview): Promise<void> {
        switch (message.type) {
            case 'ready': {
                void this.maybeWelcome();
                this.watchServers();
                this.postUpdate();
                // The first use of a day is counted that day, for those who share (the counts only, as after a task).
                this.telemetry.opened();
                // Snapshot synchronously so live events can't be replayed twice.
                const replay = [...this.transcript];
                for (const event of replay) {
                    this.sink?.post(event);
                }
                if (this.chatName) {
                    this.sink?.post({ type: 'chatTitle', title: this.chatName });
                }
                this.sink?.post({
                    type: 'state',
                    settings: await this.buildSettings(),
                    running: this.session.running,
                    hasWorkspace: !!vscode.workspace.workspaceFolders?.length,
                });
                this.sink?.post({ type: 'usage', ...this.session.usageInfo() });
                this.postFyx();
                await this.postHistory();
                this.postLogs();
                return;
            }
            case 'getFyx':
                // Its progress on the island, as it comes (the owner, 29 Nov: install with a progress to see).
                await getFyx(this.context, (step) => this.sink?.post({ type: 'fyxInstall', ...step }));
                this.postFyx();
                return;
            case 'tryCompanion':
                await tryCompanion(this.context);
                this.postFyx();
                return;
            case 'companionOff':
                await companionOff(this.context);
                this.postFyx();
                return;
            case 'fyxState':
                this.postFyx();
                return;
            case 'fyxOpened':
                await fyxCardOpened(this.context);
                this.postFyx();
                return;
            case 'fyxNewDismissed':
                await fyxNewDismissed(this.context);
                this.postFyx();
                return;
            case 'fyxTry':
                await fyxTrialStep(this.context, message.step === 'waiting' ? 'waiting' : 'tried');
                return;
            case 'send':
                return this.send(String(message.text ?? ''), sanitizeAttachments(message.attachments), message.correction === true);
            case 'keyCheckGo': {
                const held = this.heldBuild;
                this.heldBuild = undefined;
                if (!held) {
                    this.toast('Send your request again to start it.', 'info');
                    return;
                }
                // "It's OK" holds for these keys: added or removed keys are checked again.
                await this.context.globalState.update(KEY_CHECK_OK, keySetOf(this.activeKeyIds()));
                return this.send(held.text, held.attachments, held.correction, { keysChecked: true });
            }
            case 'continue':
                return this.send(CONTINUE_PROMPT, [], false);
            case 'wrapUp':
                return this.send(WRAP_UP_PROMPT, [], false);
            case 'exportChat':
                return this.exportWholeChat();
            case 'testProject':
                return this.send(TEST_PROMPT, [], false, { test: true });
            case 'findFiles':
                return this.findFiles(message.id, String(message.query ?? ''));
            case 'openPlans':
                return this.sendPlans();
            case 'stop':
                this.stoppedByUser = true;
                this.hostingChat?.stop();
                this.session.stop();
                return;
            case 'queue': {
                const text = String(message.text ?? '').trim();
                if (!text) {return;}
                if (!this.session.running) {return this.send(text, [], false);}
                this.queued.push(text);
                this.postQueue();
                return;
            }
            case 'unqueue':
                this.queued.splice(message.index, 1);
                this.postQueue();
                return;
            case 'steer': {
                const [text] = this.queued.splice(message.index, 1);
                if (text && this.session.steer(text)) {
                    this.toast('Sent as a note: the agent reads it before its next step.', 'info');
                } else if (text) {
                    // The task ended meanwhile: it goes as the next message instead.
                    this.queued.splice(message.index, 0, text);
                }
                this.postQueue();
                return;
            }
            case 'setAutonomy':
                this.carryOn = message.on;
                this.session.setOnItsOwn(message.on);
                if (message.always !== undefined) {
                    await this.context.globalState.update(KEEP_GOING, message.always ? 'always' : undefined);
                }
                return;
            case 'resume':
                if (message.now && this.resume && !this.session.running) {
                    this.fireResume();
                } else {
                    this.cancelResume(true);
                }
                return;
            case 'newChat':
                if (this.session.running) {
                    this.session.stop();
                }
                this.cancelResume(false);
                this.carryOn = false;
                await this.saveChat();
                await this.session.newChat();
                this.transcript = [];
                this.learning = undefined;
                this.chatId = newChatId();
                this.chatCreatedAt = Date.now();
                this.post({ type: 'reset' });
                this.setChatName(undefined);
                this.post({ type: 'usage', ...this.session.usageInfo() });
                await this.postHistory();
                return;
            case 'approve':
                this.session.resolveApproval(
                    message.id,
                    message.allow ? { allow: true, remember: !!message.remember } : { allow: false, feedback: message.feedback?.trim() || undefined },
                );
                return;
            case 'setMode':
                if (message.mode !== 'ask' && message.mode !== 'auto-edit' && message.mode !== 'auto') {
                    return;
                }
                this.mode = message.mode;
                this.session.setMode(message.mode);
                await this.context.globalState.update(MODE_KEY, message.mode);
                this.scheduleSettings(true);
                return;
            case 'setFyx':
                await vscode.workspace.getConfiguration('freeagentcoder').update('fyx', message.enabled, vscode.ConfigurationTarget.Global);
                this.toast(message.enabled ? 'Fyx is on: everyday chores run on your machine with no tokens.' : 'Fyx is off: every request goes to the AI model.', 'info');
                this.scheduleSettings(true);
                return;
            case 'setModel':
                if (!isValidModelChoice(message.model)) {
                    return;
                }
                this.model = message.model;
                await this.context.globalState.update(MODEL_KEY, message.model);
                this.scheduleSettings(true);
                return;
            case 'setFeature':
                if (!isFeatureId(message.id)) {
                    return;
                }
                this.features = { ...this.features, [message.id]: message.on === true };
                await saveFeatures(this.context.globalState, this.features);
                this.scheduleSettings(true);
                return;
            case 'setConfig': {
                // Only the settings on settings/config.ts's list, each with a value of its kind; anything else is ignored.
                const change = checkConfigChange(message.key, message.value);
                if (!change) {
                    return;
                }
                try {
                    await vscode.workspace.getConfiguration('freeagentcoder').update(change.key, change.value, vscode.ConfigurationTarget.Global);
                } catch (error) {
                    this.toast(`That setting could not be saved: ${errorMessage(error)}`, 'error');
                }
                this.scheduleSettings(true);
                return;
            }
            case 'setKeepGoing':
                // From now on; the task running now keeps the answer it was given.
                await this.context.globalState.update(KEEP_GOING, message.on === true ? 'always' : undefined);
                this.scheduleSettings(true);
                return;
            case 'addLesson': {
                const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
                const saved = this.memory.add({ text: redact(String(message.text ?? '')), scope: message.scope === 'global' ? 'global' : 'project', source: 'user', root });
                if (!saved) {
                    this.toast('Write the lesson in a few words or more.', 'error');
                } else {
                    this.toast(saved.added ? 'Saved to memory.' : 'Updated a similar lesson you already had.', 'info');
                }
                return;
            }
            case 'openChangelog':
                await vscode.commands.executeCommand('markdown.showPreview', vscode.Uri.joinPath(this.context.extensionUri, 'CHANGELOG.md'));
                return;
            case 'dismissFyxTeaser':
                await this.context.globalState.update(FYX_TEASER_DISMISSED, true);
                this.scheduleSettings(true);
                return;
            case 'dismissFirstRun': {
                const state = this.context.globalState.get<FirstRunState>(FIRST_RUN_KEY);
                await this.context.globalState.update(FIRST_RUN_KEY, { done: [], tasks: 0, ...state, hidden: true });
                this.scheduleSettings(true);
                return;
            }
            case 'openTour':
                await vscode.commands.executeCommand(TOUR_COMMAND);
                return;
            case 'fyxTeaserShown':
                // Today noted once, not re-sent: the panel keeps it for this visit, and the next visit reads the days.
                await this.context.globalState.update(FYX_TEASER_DAYS_SEEN, teaserSeenOn(this.context.globalState.get<string[]>(FYX_TEASER_DAYS_SEEN) ?? [], localDay()));
                return;
            case 'welcomeChoice': {
                await this.context.globalState.update(WELCOME_SEEN, WELCOME_VERSION);
                // The popup just showed this release's news: the card saying the same again goes.
                const current = String(this.context.extension.packageJSON.version ?? '');
                if (this.context.globalState.get<{ version: string }>(PENDING)?.version === current) {
                    await this.context.globalState.update(DISMISSED, `installed:${current}`);
                    this.postUpdate();
                }
                if (this.telemetry.state !== 'blocked') {
                    await this.telemetry.decide(message.share === true);
                }
                if (message.share !== true) {
                    await this.fleet.discard();
                }
                this.scheduleSettings(true);
                return;
            }
            case 'claimBonus': {
                const result = await this.claimBonus();
                this.post({ type: 'bonus', ...result });
                return;
            }
            case 'setSharing':
                await this.telemetry.decide(message.on === true);
                if (message.on !== true) {
                    // Off means nothing more leaves: what was waiting to be sent is deleted too.
                    await this.fleet.discard();
                }
                this.toast(message.on ? 'Thanks: what FreeAgentCoder learns now helps every user, and theirs helps you.' : 'Sharing is off. Nothing more is sent, and anything waiting to be sent was deleted. Your bonus tokens are kept.', 'info');
                this.scheduleSettings(true);
                return;
            case 'showShared': {
                const document = await vscode.workspace.openTextDocument({
                    language: 'json',
                    content: JSON.stringify({ learning: this.fleet.preview(), counts: this.telemetry.report() }, null, 2),
                });
                await vscode.window.showTextDocument(document, { preview: true });
                return;
            }
            case 'rate': {
                const task = this.rated.get(String(message.turnId));
                // A thumbs up is the moment to ask for a rating others can see.
                if (message.good === true) {
                    this.noteGoodTask(RATE_AFTER_THUMBS);
                }
                if (task && typeof message.good === 'boolean') {
                    const reasons = (Array.isArray(message.reasons) ? message.reasons : []).filter((r): r is string => typeof r === 'string').slice(0, 6);
                    this.fleet.add('feedback', [{ ...task, good: message.good, reasons }]);
                    void this.fleet.flush();
                }
                return;
            }
            case 'forgetShortcut':
                if (await this.learned().forgetKey(String(message.prompt))) {
                    this.toast('Forgotten. FreeAgentCoder will ask the AI model next time.', 'info');
                    this.scheduleSettings();
                }
                return;
            case 'deleteLesson':
                if (this.memory.remove(String(message.id))) {
                    this.toast('Lesson deleted. It will no longer be used.', 'info');
                }
                return;
            case 'addKey':
                return this.addKey(message);
            case 'renameKey':
                if (!this.keys.get(message.id)) {
                    this.toast('Keys from environment variables or the Agentic CLI config keep their source name.', 'error');
                    return;
                }
                await this.keys.update(message.id, { label: message.label });
                return;
            case 'toggleKey':
                return this.toggleKey(message.id, message.enabled);
            case 'removeKey':
                return this.removeKey(message.id);
            case 'testKey':
                return this.testKey(message.id);
            case 'openFile':
                return this.openFile(message.path, message.line);
            case 'openDiff':
                if (!(await this.diffs.open(message.diffId, message.title))) {
                    this.toast('That diff is no longer available.', 'error');
                }
                return;
            case 'reportProblem':
                await vscode.env.openExternal(
                    vscode.Uri.parse(
                        reportUrl({
                            version: String(this.context.extension.packageJSON.version ?? ''),
                            vscode: vscode.version,
                            platform: `${process.platform} ${process.arch}`,
                            title: message.title,
                            details: message.details,
                        }),
                    ),
                );
                return;
            case 'openExternal':
                if (/^https?:\/\//i.test(message.url)) {
                    await vscode.env.openExternal(vscode.Uri.parse(message.url));
                    // Their own app, opened in the browser to check it: where Fyx's Ctrl+Alt+S would help.
                    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(message.url)) {
                        if (FYX_BETA) {
                            void offerAt(this.context, 'browser', 0, this.pillOffer());
                        }
                    }
                }
                return;
            case 'openPreview':
                return this.openPreview(message.kind, String(message.target ?? ''));
            case 'copy':
                await vscode.env.clipboard.writeText(message.text);
                return;
            case 'openMcp':
                await this.postMcp();
                return;
            case 'mcpConnect': {
                const result = await this.mcp.connect(message.id, message.inPanel ? { secret: message.secret, value: message.value } : undefined);
                if (message.inPanel && message.id && result) {
                    this.sink?.post({ type: 'mcpResult', id: message.id, ok: result.ok, message: result.message });
                }
                await this.postMcp();
                return;
            }
            case 'mcpAdd': {
                const result = await this.mcp.addCustom(String(message.name ?? ''), String(message.input ?? ''), message.token ? String(message.token) : undefined);
                this.sink?.post({ type: 'mcpResult', id: 'custom', ok: result.ok, message: result.message });
                await this.postMcp();
                return;
            }
            case 'mcpRemove':
                if (await this.mcp.remove(String(message.name ?? ''))) {
                    this.toast(`Removed the MCP server ${message.name}.`, 'info');
                }
                await this.postMcp();
                return;
            case 'updateAction': {
                const card = this.updateCard();
                if (!card) {
                    return;
                }
                if (card.kind === 'rate') {
                    const state = this.rateState();
                    await this.context.globalState.update(RATE, {
                        ...state,
                        asks: state.asks + 1,
                        ...(message.action === 'rate' ? { done: true } : { putOffAt: state.good }),
                    } satisfies RateState);
                    if (message.action === 'rate') {
                        await vscode.env.openExternal(vscode.Uri.parse(REVIEW_URL));
                    }
                    this.postUpdate();
                    return;
                }
                if (message.action === 'update') {
                    // The extension's page, where Update is one click (VS Code also updates by itself unless that is off).
                    await vscode.commands.executeCommand('workbench.extensions.action.showExtensionsWithIds', [EXTENSION_ID]);
                } else if (message.action === 'notes') {
                    if (card.kind === 'installed') {
                        await vscode.commands.executeCommand('markdown.showPreview', vscode.Uri.joinPath(this.context.extensionUri, 'CHANGELOG.md'));
                    } else {
                        await vscode.env.openExternal(vscode.Uri.parse(`https://marketplace.visualstudio.com/items/${EXTENSION_ID}/changelog`));
                    }
                } else {
                    await this.context.globalState.update(DISMISSED, `${card.kind}:${card.version}`);
                    this.postUpdate();
                }
                return;
            }
            case 'openServer':
            case 'stopServer':
            case 'refreshServers':
                await this.servers.handle(message);
                return;
            case 'pasteClipboard': {
                // Only ever in response to the Paste button in the add-key form.
                const text = await vscode.env.clipboard.readText();
                this.sink?.post({ type: 'clipboard', text: text.trim().slice(0, 400) });
                return;
            }
            case 'undo':
                return this.session.undo(message.turnId);
            case 'undoFile':
                return this.session.undoFile(message.turnId, message.path, message.diffId, message.created);
            case 'openFolder':
                await vscode.commands.executeCommand('vscode.openFolder');
                return;
            case 'openChat':
                return this.openChat(message.id);
            case 'renameChat': {
                const chat = (await this.history.list()).find((c) => c.id === message.id);
                if (!chat) {
                    return;
                }
                const title = await vscode.window.showInputBox({
                    title: 'Rename chat',
                    value: chat.title,
                    valueSelection: [0, chat.title.length],
                    validateInput: (value) => (value.trim() ? undefined : 'Give it a name.'),
                });
                if (!title?.trim()) {
                    return;
                }
                await this.history.rename(message.id, title);
                if (message.id === this.chatId) {
                    this.setChatName(title.replace(/\s+/g, ' ').trim().slice(0, 80));
                }
                await this.postHistory();
                return;
            }
            case 'deleteChat': {
                // A trash icon one click away from a chat it cannot bring back: asked first, as Delete all history is.
                const choice = await vscode.window.showWarningMessage('Delete this chat?', { modal: true, detail: 'It is removed from this computer and cannot be brought back.' }, 'Delete');
                if (choice !== 'Delete') {
                    return;
                }
                await this.history.delete(message.id);
                if (message.id === this.chatId) {
                    this.chatId = newChatId();
                    this.chatCreatedAt = Date.now();
                    this.setChatName(undefined);
                }
                await this.postHistory();
                return;
            }
            case 'clearHistory':
                return this.clearHistory();
            case 'setHistoryMode':
                return this.setHistoryMode(message.mode);
            case 'clearLogs':
                this.errorLog.clear();
                this.toast('Log cleared.', 'info');
                return;
            case 'copyDiagnostics':
                return this.copyDiagnostics();
            case 'logError':
                this.errorLog.add({ kind: 'extension', source: 'Chat panel', message: String(message.message).slice(0, 400), recovered: false, action: 'Reported by the chat panel' });
                return;
        }
    }

    private async send(sentText: string, sentAttachments: AttachmentInput[], explicitCorrection: boolean, options: { test?: boolean; keysChecked?: boolean } = {}): Promise<void> {
        const test = options.test === true;
        const chain = ++this.chainId;
        // A paste with nothing typed beside it is the request itself (14 Nov: two people pasted a brief for an app; it
        // went in as "Take a look at the attached file", was read as a request to explain it, and with no tools to
        // write files the model printed the whole app into the chat).
        const pastedOnly = !sentText.trim() && sentAttachments.length > 0 && sentAttachments.every((a) => a.kind === 'text') && sentAttachments.reduce((n, a) => n + a.data.length, 0) <= PASTE_AS_REQUEST;
        const text = pastedOnly ? sentAttachments.map((a) => a.data.trim()).join('\n\n') : sentText;
        const attachments = pastedOnly ? [] : sentAttachments;
        // Pasted text beside a short note ("build this"): what it describes counts when the kind of work is chosen.
        const pastedBrief = text.trim().split(/\s+/).length <= 12 ? attachments.filter((a) => a.kind === 'text').map((a) => a.data.slice(0, 4_000)).join('\n') : '';
        // What the user typed, as the chat shows it; `prompt` is what it asks for (a "yes" to an offer is the offer).
        const typed = text.trim() || (attachments.length ? `Take a look at the attached file${attachments.length === 1 ? '' : 's'}.` : '');
        let prompt = typed;
        if (!prompt) {
            return;
        }
        this.turnHadImage = attachments.some((a) => a.kind === 'image');
        if (this.session.running) {
            // Typed while it works: sent when this task finishes. Its files are not kept with it.
            this.queued.push(typed);
            this.postQueue();
            if (attachments.length) {this.toast('Your message waits for this task to finish; attach its files again then.', 'info');}
            return;
        }
        if (this.hostingChat?.running) {
            this.toast('Still publishing. One moment.', 'info');
            return;
        }
        this.stoppedByUser = false;
        const folder = vscode.workspace.workspaceFolders?.[0];
        if (!folder) {
            // Talking needs no folder; only work on files does.
            if (!attachments.length && !needsFolder(typed) && (await this.answerWithoutFolder(typed))) {
                return;
            }
            this.post({
                type: 'error',
                message: 'Open a folder to start.',
                hint: 'FreeAgentCoder works inside a project folder so it can read, create and run files there.',
                action: 'openFolder',
            });
            return;
        }
        const cwd = folder.uri.fsPath;

        const remember = attachments.length ? undefined : rememberCommand(prompt);
        if (remember) {
            const saved = this.memory.add({ text: redact(remember.text), scope: remember.scope, source: 'user', root: cwd });
            this.toast(
                saved ? `Saved to memory for ${saved.lesson.scope === 'global' ? 'all projects' : 'this project'}: "${saved.lesson.text}"` : 'That is too short to save as a lesson.',
                saved ? 'info' : 'error',
            );
            return;
        }

        // "Host it" and its buttons are answered from code: no model, and nothing online without a yes.
        let toAgent: string | undefined;
        if (!test && !explicitCorrection && !attachments.length && !this.release) {
            const hosted = await this.hosting.handle(typed, cwd);
            if (hosted === true) {
                this.pendingAsk = undefined;
                return;
            }
            toAgent = hosted ? hosted.prompt : undefined;
        }

        // A greeting or thanks is answered here at once (a model took 18 to 25 seconds to say hello back); a yes or no to
        // what the agent just asked becomes the request it stands for.
        let answered: Answer | undefined;
        if (!test && !explicitCorrection && !attachments.length) {
            // Only in the chat that asked; a pressed or named choice is an answer, and "hi" or "thanks" still is not.
            const answer = this.pendingAsk?.chat === this.chatId ? answerTo(typed, this.pendingAsk) : undefined;
            this.pendingAsk = undefined;
            // "Undo, back to the original": the checkpoints put the files back exactly; a model would guess with commands.
            if (!answer?.choice && asksToUndo(typed) && (await this.session.checkpoints(cwd)).length) {
                await this.replyAtOnce(typed, UNDO_REPLY);
                void this.restoreCheckpoint();
                return;
            }
            const quick = answer?.choice ? undefined : quickReply(typed, this.quickContext(cwd));
            if (quick && 'reply' in quick) {
                await this.replyAtOnce(typed, quick.reply);
                return;
            }
            answered = quick ? undefined : answer;
            prompt = answered?.prompt ?? quick?.request ?? typed;
        }
        prompt = toAgent ?? prompt;
        // "plan first: …": what is planned is the rest of the message; the plan is written, nothing else changes.
        const planned = test ? undefined : planRequest(typed);
        if (planned) {
            prompt = planned;
        }
        // "open it" after working on a document: opened now, with no model and no shell. It cost 77K tokens and a minute and a
        // half, was then learned as a shortcut to one file, and ended on "the app is not running".
        if (!test && !explicitCorrection && !attachments.length && !this.release && opensADocument(prompt)) {
            const named = await documentsNamed(prompt, cwd);
            const inChat = named.length ? named : await workingDocuments(this.transcript, cwd, { lastTurnOnly: true });
            const document = pickDocument(prompt, inChat.length ? inChat : await workingDocuments(this.transcript, cwd));
            if (document) {
                const opened = await vscode.env.openExternal(vscode.Uri.file(document));
                await this.replyAtOnce(typed, opened ? `Opened ${path.basename(document)}.` : `I could not open ${document}. Your computer may have no app set for this kind of file.`);
                return;
            }
        }
        // The user asking for something takes over from a Continue the task meant to send itself (the chat drops its
        // card); a greeting does not.
        const countingDown = !!this.resume;
        if (!this.resuming) {
            this.cancelResume(false);
            this.selfResumes = { limits: 0, budget: 0 };
        }
        // A task left paused at its token limit and not carried on stopped there, reported with the kind of pause.
        if (this.pausedPart && !this.resuming && typed !== CONTINUE_PROMPT && typed !== WRAP_UP_PROMPT) {
            this.telemetry.taskFinished('failed', `token-limit:${countingDown ? 'countdown' : this.pauseKind}`, this.pausedPart.specialist, this.pausedPart.shape, this.pausedPart.kind);
            this.pausedPart = undefined;
        }

        this.turnWatch = { prompt, runs: [], edits: 0 };
        // Only while the person shares counts: the counts' random id goes with trial requests, so they count once.
        shareTrialInstall(this.telemetry.state === 'on' ? this.telemetry.installId() : undefined);
        // A task carried on after its token limit (the automatic resume, or Continue) is the same task: the free trial
        // keeps it on the model it was on and lets it finish past the allowance, which a new id lost.
        if (!this.resuming && typed !== CONTINUE_PROMPT && typed !== WRAP_UP_PROMPT) {
            startTrialTask(crypto.randomUUID());
            this.router.newTask();
            // Fyx beside VS Code comes up by itself with a new task, or comes back if it was closed (a build with the
            // beta; never in a release check). Turned off, it stays off.
            if (FYX_BETA && !this.release && !inSafeMode()) {
                void companionOnTask(this.context).then(() => this.postFyx());
            }
        }
        const fyxPicked = this.model === FYX_CHOICE;
        let fyxHandover = false;
        if (!test && !explicitCorrection && (fyxPicked || this.fyxEnabled())) {
            const plan = attachments.length ? undefined : await this.fyxPlan(cwd, prompt);
            if (plan) {
                await this.runFyx(cwd, prompt, plan, typed);
                return;
            }
            // Fyx was picked, but this needs an AI model: say so at the top, and carry on with Auto.
            fyxHandover = fyxPicked;
        }

        const keys = await this.routableKeys();
        if (!keys.length) {
            this.post({
                type: 'error',
                message: 'Add an API key to get started.',
                hint: 'Free keys from Gemini or Groq take about a minute to create, with no card. Open Settings → API Keys.',
                action: 'openKeys',
            });
            return;
        }

        // Which project, and what "improve" means: asked here, free and at once, before anything is spent on a guess.
        const startingOut = !test && !explicitCorrection && !attachments.length && !this.resuming && typed !== CONTINUE_PROMPT && !this.session.hasHistory;
        const folderProjects = await projectsIn(cwd).catch(() => [] as string[]);
        if (startingOut && (!answered || answered.choice)) {
            // The look question only where a site already is: a brief for a new one that says "creative UI" is not a restyle.
            const siteHere = asksLookUnsaid(prompt) && !asksForSomethingNew(prompt) && !!(await readSiteDesign(new LocalWorkspace(cwd)).catch(() => undefined));
            const question = firstQuestion(prompt, folderProjects, siteHere);
            if (question) {
                this.pendingAsk = { ...question, prompt, chat: this.chatId };
                await this.replyAtOnce(typed, question.question, question.choices);
                return;
            }
        }
        // A big build that says little: a few questions, the usual answers picked, before anything is spent on a guess.
        const grill = startingOut && !answered && !planned ? grillFor(prompt) : undefined;
        if (grill) {
            await this.replyAtOnce(typed, grill.intro, undefined, { prompt, grill });
            return;
        }

        // Understand the request before deciding anything: misreading it is worse than a useless task.
        const namedDocuments = test ? [] : await documentsNamed(prompt, cwd);
        const chatDocuments = test ? [] : [...new Set([...namedDocuments, ...(await workingDocuments(this.transcript, cwd))])];
        const understood = test ? undefined : await this.understand(prompt, attachments, keys, cwd, folderProjects, chatDocuments);
        if (understood && !answered && !this.resuming && shouldAsk(understood) && understood.options.length >= 2) {
            const clean = prompt.trim().replace(/[.!?]+$/, '');
            const choices = understood.options.map((label) => ({ label, prompt: `${clean} (${label})` }));
            this.pendingAsk = { question: understood.question, choices, prompt, chat: this.chatId };
            await this.replyAtOnce(typed, understood.question, choices);
            return;
        }
        // A short first message read as something it never mentions ("ji" became "Open the folder" and ran `code .`): ask.
        if (understood && !this.session.hasHistory && madeUp(prompt, understood)) {
            await this.replyAtOnce(typed, unclearReply(typed, path.basename(cwd)));
            return;
        }
        this.lastPrompt = understood?.request ?? prompt;
        const correction = !test && (explicitCorrection || (understood ? understood.kind === 'correction' : isCorrection(prompt, this.session.hasHistory, attachments.length > 0)));
        this.turnWatch.correction = correction;
        if (this.pendingOutcome) {
            // A complaint about the previous answer counts against it, even when it is not a correction of code.
            this.fleet.add('outcomes', [{ ...this.pendingOutcome, corrected: correction || !!understood?.complaint }]);
            this.pendingOutcome = undefined;
        }
        this.turnModel = { provider: '', model: '' };
        // A question about the world, not this project: answered from knowledge, with no tools and no project context.
        const asking = !!understood && shouldAsk(understood);
        // About a web page or site ("Read this page: …", then "who founded it?"): the page is read first and answered from.
        // "Open it in the browser and press Sign up" takes a real browser, even though it names a page.
        const drives = !test && !correction && !asking && drivesABrowser(`${prompt}\n${understood?.request ?? ''}`);
        const webPages = test || correction || asking || drives || planned ? [] : webRequest(prompt, understood);
        // About FreeAgentCoder itself or this user's setup: answered from their live numbers, not from general knowledge.
        const product = !webPages.length && !test && !correction && !attachments.length && !asking && (understood ? understood.kind === 'product' : isAboutFreeAgentCoder(prompt));
        // A question about this computer (ports, what runs, what is installed) is looked up, never answered from knowledge:
        // with no tools the model said it was "an AI in an isolated environment" (see asksAboutThisComputer).
        const machine =
            !planned && !test && !correction && !webPages.length && !drives && !asking && asksAboutThisComputer(prompt) && isAQuestion(prompt) && (!understood || ['question', 'explain', 'product'].includes(understood.kind));
        const general =
            !planned &&
            !machine &&
            !webPages.length &&
            !drives &&
            (product || (!test && !correction && !attachments.length && (asking || (understood ? understood.kind === 'question' : isSmallTalk(prompt) || isGeneralQuestion(prompt)))));
        // Changing a file that is there is not building one: its own guide, its own tools, and the original kept.
        const documentEdit = !test && !planned && !general && !webPages.length && understood?.kind !== 'explain' && editsADocument(prompt, namedDocuments, chatDocuments);
        const selected = parseModelChoice(this.model);
        // The kind of work sets the method. Follow-ups and corrections keep the method they already have.
        const enabled = enabledSpecialists(this.remoteConfig.current);
        const fromUnderstanding = understood ? specialistFor(understood.kind) : undefined;
        const specialist =
            !general && !webPages.length && !test && !correction && !isFollowUp(prompt) && this.features.seniorMode
                ? understood
                    ? fromUnderstanding && enabled.has(fromUnderstanding)
                        ? specialistById(fromUnderstanding)
                        : undefined
                    : chooseSpecialist(prompt, enabled)
                : undefined;
        const base = selected
            ? { tier: 'deep' as Tier, reason: `Selected model: ${providerLabel(selected.provider)} · ${selected.model}` }
            : test
              ? { tier: 'deep' as Tier, reason: "Test run: your project's own checks" }
              : correction
              ? { tier: 'deep' as Tier, reason: 'Correcting earlier work: handled point by point' }
              : attachments.length
                ? { tier: 'deep' as Tier, reason: 'Request with attachments' }
                : general
                  ? { tier: 'fast' as Tier, reason: asking ? 'One question before starting' : 'General question: answered directly' }
                  : documentEdit
                    ? { tier: 'deep' as Tier, reason: 'Changing your document' }
                  : understood
                    ? { tier: tierFor(understood.kind), reason: `Understood as ${understood.kind}` }
                    : classifyTask(prompt, this.session.lastTier);
        // A short request can still be the kind of work that needs a plan and checks.
        const { tier, reason } =
            specialist && specialist.minTier === 'deep' && base.tier === 'fast' && !selected
                ? { tier: 'deep' as Tier, reason: `${specialist.name}: planned and checked` }
                : base;
        // Beyond quick or deep: a hard task (sign-in, payments, a migration, several demanding parts, a specification)
        // starts on the strongest models with deeper thinking, instead of reaching them only after an error repeats.
        const graded = gradeTask({
            tier,
            kind: understood?.kind,
            prompt,
            request: understood?.request,
            attachments: attachments.map((a) => a.name),
            correction,
            correctionsBefore: this.correctionsInRow,
            followUp: isFollowUp(prompt),
            previous: this.lastGrade,
            test,
        });
        this.lastGrade = graded.grade;
        this.correctionsInRow = correction ? this.correctionsInRow + 1 : 0;
        const hard = graded.grade === 'hard';
        const learnedOrder = this.remoteConfig.fleet.order;
        const load = (id: string) => this.usage.today(id).requests;
        // On Auto, the admin can point a kind of work at a model; it is tried first, and the rest still follow.
        const preferred = !selected && specialist ? this.remoteConfig.current[specialist.id]?.model : undefined;
        const preferredProvider = preferred ? parseModelChoice(preferred)?.provider : undefined;
        const route = planRoute(
            keys,
            preferred && keys.some((k) => k.provider === preferredProvider) ? preferred : this.model,
            tier,
            load,
            // A hard task goes in the order the outcomes of hard tasks support, when there is one.
            hard ? { ...learnedOrder, deep: learnedOrder.strong ?? learnedOrder.deep } : learnedOrder,
            this.usage.slowProviders(),
        );
        if (selected && route.steps[0]?.provider !== selected.provider) {
            this.post({
                type: 'error',
                message: `No active key for ${providerLabel(selected.provider)}.`,
                hint: 'Add a key for it in Settings → API Keys, or switch the model to Auto.',
                action: 'openKeys',
            });
        // The free trial picks its models on the server: a hard task asks it for its strongest order.
            return;
        }
        const entries = this.chain.build(hard ? route.steps.map((s) => (s.provider === TRIAL_PROVIDER ? { ...s, model: 'strong' } : s)) : route.steps);
        if (!entries.length) {
            this.post({
                type: 'error',
                message: 'None of your keys can be used right now.',
                hint: 'Check key status in Settings → API Keys.',
                action: 'openKeys',
            });
            return;
        }
        this.router.replaceChain(entries);
        this.setAsideSpent();

        const followUp = isFollowUp(prompt);
        const carryChecks = followUp || correction;
        if (!followUp && !correction) {
            this.taskWords = `${prompt}\n${understood?.request ?? ''}`;
        }
        const shapeWords = followUp && this.taskWords ? this.taskWords : `${prompt}\n${understood?.request ?? ''}`;
        const senior = this.features.seniorMode;
        // The project's own checks: required after complex code changes, and the whole point of a test run.
        const checks = tier === 'deep' ? await this.projectChecks(cwd) : [];
        const firstDeep = tier === 'deep' && !followUp && !this.session.hasHistory;
        const structure = test || firstDeep ? await structureMap(cwd).catch(() => '') : '';
        const playbooks = test
            ? checks.length
                ? [testPlaybook(checks)]
                : []
            : !senior
              ? []
              : documentEdit
                ? [DOCUMENT_EDIT]
              : carryChecks
                ? this.session.lastPlaybooks
                : understood?.kind === 'documents' && documentIsTheThing(`${prompt}\n${pastedBrief}\n${understood.request}`)
                  ? [playbookById('documents')!]
                  : understood?.kind === 'run' || understood?.kind === 'setup'
                    ? [
                          playbookById('run')!,
                          ...runChecks(choosePlaybooks(`${prompt}\n${understood.request}`, tier, await projectNames(cwd))),
                      ]
                    : choosePlaybooks(`${prompt}${pastedBrief ? `\n${pastedBrief}` : ''}${understood ? `\n${understood.request}` : ''}`, tier, await projectNames(cwd));
        const release = !test && senior && (carryChecks ? this.session.lastRelease : releaseIntent(prompt));
        const notes = route.note ? [route.note] : [];
        if (fyxHandover) {
            notes.unshift('This one needs an AI model, so it went to Auto. Fyx stays selected for zips, git, installs and runs.');
        }
        // Changing a document, what is known comes from the message itself: a model's rewrite stated a wrong page as fact.
        if (documentEdit) {
            notes.unshift(documentUnderstanding(prompt, chatDocuments));
        } else if (understood && !asking) {
            notes.unshift(`Understood: ${understood.request}${understood.deliverable ? ` You will get: ${understood.deliverable}` : ''}`);
        }
        if (keys[0]?.provider === TRIAL_PROVIDER) {
            notes.push("Running on FreeAgentCoder's free trial: a daily allowance on our keys, sent through FreeAgentCoder's server. Add your own free Gemini or Groq key in Settings → API Keys for faster, private requests with no daily cap of ours.");
        }
        // Sign-in details the app already has: found, started if need be, and tried before they are given.
        const loginAsk = !test && !correction && understood?.kind === 'chore' && asksForLogin(prompt);
        let agentPrompt = test
            ? testBrief(checks, structure)
            : correction
              ? correctionBrief(prompt)
              : playbooks.length && !followUp
                ? buildBrief(playbooks, release, prompt)
                : prompt;
        // The brief's setup advice, left out of the request once create_project has set the project up.
        const briefSetup = !test && !correction && playbooks.length && !followUp ? setupLines(playbooks, prompt) : undefined;
        if (understood && !asking && !general && !documentEdit) {
            agentPrompt = `${understandingBlock(understood)}\n\n${agentPrompt}`;
        }
        if (drives && !documentEdit) {
            agentPrompt += '\n\nThe person asked for a real browser: go through it with the browser tool: open it with steps, saying everything to press and type in that one call, and look at what comes back.';
        }
        if (loginAsk) {
            agentPrompt += [
                '',
                '',
                '## Sign-in details',
                'The person wants to sign in to their app now. Give details that work, in a few lines:',
                "1. Find the account the app already has (a seed or demo account in the server code, or what the server prints when it creates one). Secrets in files may be hidden from you as [secret hidden by CROCS]: then read the server's output, or sign up a test account through the app's own sign-up API with curl.",
                '2. Make sure the app is running, the site and the API its pages call (its dev proxy target), and start what is not, in the background.',
                '3. Sign in with the details once yourself (curl the sign-in route) and give them only when that works. If it fails, say why and fix it first.',
                'Do not change the app beyond starting it or adding the test account.',
            ].join('\n');
            notes.push('Sign-in details: looked up, then tried in the app before they are given.');
        }
        if (specialist) {
            const section = specialistSection(specialist, this.remoteConfig.current[specialist.id]?.extra);
            agentPrompt = agentPrompt.includes('</task-brief>')
                ? agentPrompt.replace('</task-brief>', `\n${section}\n</task-brief>`)
                : `<task-brief source="FreeAgentCoder">\nThe editor added this brief to set the method for this kind of task. Follow it; the user did not type it.\n\n${section}\n</task-brief>\n\n## Request\n${prompt}`;
            notes.push(`Method: ${specialist.name}`);
        }
        this.lastSpecialist = specialist?.id ?? (isFollowUp(prompt) ? this.lastSpecialist : undefined);
        this.turnShape = {
            kind: general ? 'question' : (specialist?.id ?? understood?.kind ?? (asksForSomethingNew(prompt) ? 'build' : tier === 'fast' ? 'quick' : 'change')),
            tier: hard ? 'strong' : tier,
        };
        // How long it will take, from this person's own tasks of the kind once there are three, so they can plan around it.
        let long = false;
        if (!isFollowUp(prompt) && !general && !test) {
            const kind = estimateKind(this.turnShape.kind, prompt);
            const past = this.context.globalState.get<PastTask[]>(TASK_TIMES, []);
            const expected = estimate(kind, past, Date.now());
            this.liveFeed.expect(expected ? { low: expected.low, high: expected.high } : undefined);
            // The agent is told to wrap up when the task runs past what such tasks really take, not the capped figure it shows.
            this.taskClock = { kind, ms: 0, budgetMs: expected ? (expected.real ?? expected.high) * 60_000 : undefined };
            const note = estimateNote(kind, past, Date.now(), this.notifyWhenAway());
            if (note) {
                notes.push(note);
            }
            long = !!expected && expected.high >= 5;
        }
        // Carrying on by itself: offered at the start of a long task, kept over its Continues, and given at once to
        // someone who chose it for every long task. In Auto mode routine steps need no OK anyway.
        let onItsOwn: 'ask' | 'on' | undefined;
        if (isFollowUp(prompt) && this.carryOn) {
            onItsOwn = 'on';
        } else if (!isFollowUp(prompt)) {
            this.carryOn = false;
            if (long && !test && this.mode !== 'auto') {
                this.carryOn = this.context.globalState.get<string>(KEEP_GOING) === 'always';
                onItsOwn = this.carryOn ? 'on' : 'ask';
            }
        }
        if (!test && firstDeep && structure) {
            agentPrompt += `\n\n${structureBlock(structure)}`;
            // Changing an existing project: the files that matter most and what they define, so the right ones are opened first.
            if (!asksForSomethingNew(prompt)) {
                const map = await repoMap(cwd).catch(() => '');
                if (map) {
                    agentPrompt += `\n\n## Code map\nThe most-used code files first, with their main definitions. Open the ones this task touches instead of exploring:\n\`\`\`\n${map}\n\`\`\``;
                }
            }
        }
        if (test) {
            notes.push(
                checks.length
                    ? `Running ${checks.length} check${checks.length === 1 ? '' : 's'} found in this project: ${checks.map((c) => c.label.toLowerCase()).join(', ')}.`
                    : 'No build or test commands were detected automatically, so FreeAgentCoder will look for how this project is checked.',
            );
        }

        const lessons = followUp || general ? [] : this.memory.forPrompt(cwd, prompt);
        if (lessons.length) {
            agentPrompt += `\n\n${lessonsBlock(lessons)}`;
        }
        // Rules every user's corrections taught, approved by the admin: only the few that fit this request.
        const shared = followUp || general || !this.features.learning ? [] : sharedLessonsFor(`${prompt} ${this.projectStack()}`, this.remoteConfig.fleet.lessons);
        if (shared.length) {
            agentPrompt += `\n\n## Lessons from other users\nRules learned when other users corrected this kind of work. Follow them unless this request says otherwise.\n${shared.map((l) => `- ${l.text}`).join('\n')}`;
        }

        // Quick tasks get the likely files too: naming them up front saves exploring for them, step by resent step.
        if (documentEdit) {
            const kept = await keepOriginals(cwd, this.chatId, chatDocuments.slice(0, 4)).catch(() => new Map<string, string>());
            const earlier = this.transcript.flatMap((m) => (m.type === 'turnStart' ? [m.prompt] : [])).join('\n');
            agentPrompt += `\n\n${workingFilesBlock(chatDocuments, kept, prompt, earlier)}`;
            if (kept.size) {
                notes.push(`Your ${kept.size === 1 ? 'file is' : 'files are'} safe: a copy of how ${kept.size === 1 ? 'it was' : 'they were'} is kept in .freeagentcoder/originals.`);
            }
        }
        if (!documentEdit && this.features.codeSearch && !general && !webPages.length && !followUp && !test && this.session.indexedFiles !== 0 && (!understood || wantsFileSearch(understood.kind))) {
            const hits = (await this.relevantFiles(cwd, prompt)).slice(0, tier === 'fast' ? 4 : 8);
            if (hits.length) {
                agentPrompt += `\n\n## Likely relevant files\nFound by a local search of this project for the words in the request. Read one only if it is clearly part of what the request is about.\n${hits
                    .map((hit) => `- ${hit.path}:${hit.start}-${hit.end} (${hit.matched.join(', ')})`)
                    .join('\n')}`;
                notes.push(
                    `Attached ${hits.length} likely relevant file${hits.length === 1 ? '' : 's'} from a local code search: ${hits
                        .slice(0, 3)
                        .map((hit) => hit.path)
                        .join(', ')}${hits.length > 3 ? '…' : ''}`,
                );
            }
        }

        // Explaining a project: its own overview goes along with the request, so the answer can come in one step.
        const explaining = specialist?.id === 'explain';
        const overview = explaining && !test ? await this.projectOverview(cwd) : undefined;
        if (overview?.text) {
            agentPrompt += `\n\n## The project's own overview (start of the file; read more only if needed)${hideSecrets(overview.text)}`;
            notes.push(`Read ${overview.path} first, to explain from the project's own description`);
        }
        // And its main code files, so the answer comes from the code in one step instead of several steps of exploring.
        const mainFiles = explaining && !test ? await this.mainFilesBlock(cwd) : undefined;
        if (mainFiles?.text) {
            agentPrompt += `

## The project's main code files (already read for you: answer from these, and open others only if the question needs them)${hideSecrets(mainFiles.text)}`;
        }

        // Files the user @-mentioned go along with the request, so the agent need not spend a step reading them.
        const mentioned = test ? { text: '', included: [] as string[], names: [] as string[] } : await this.mentionedFiles(cwd, prompt);
        if (mentioned.text) {
            agentPrompt += hideSecrets(mentioned.text);
            notes.push(`Included the file${mentioned.names.length === 1 ? '' : 's'} you mentioned: ${mentioned.names.join(', ')}`);
        }

        // The page goes with the request, so even a small model answers from it in one step; others are a fetch away.
        if (webPages.length) {
            const signal = AbortSignal.timeout(45_000);
            const pages = await Promise.all(
                webPages.map(async (url) => {
                    const page = await readPage(url, { signal, render: readInBrowser, maxChars: 12_000 });
                    return page.ok ? { url: page.url, text: hideSecrets(page.text), rendered: page.rendered } : { url, text: '', error: page.error };
                }),
            );
            agentPrompt += `\n\n${pagesBlock(pages)}`;
            for (const page of pages) {
                const site = page.url.replace(/^https?:\/\//, '').replace(/\/$/, '');
                notes.push(page.error ? `Could not read ${site}: ${page.error}` : `Read ${site}${page.rendered ? ' in a browser (its scripts draw the page)' : ''}`);
            }
        }

        this.learning = correction && this.features.learning ? { prompt, evidence: '' } : undefined;

        // An app that is there and has no design of its own gets one in a call (add_design), when the work is on its
        // screens: upgrading a shop app, the agent wrote 1,281 lines of CSS by hand and hid its own menu (14 Dec).
        const onScreens = !test && !general && !machine && !explaining && !documentEdit && !planned && !webPages.length && (UI_WORDS.test(prompt) || wantsDesign(prompt) || /\b(?:screens|upgrade|tabs|navigation)\b/i.test(prompt));
        const bare = onScreens ? await bareWebApp(new LocalWorkspace(cwd)).catch(() => undefined) : undefined;
        // A shop's billing desk comes whole from tested screens (add_shop_desk), design included (15 Dec: written by hand,
        // the bangle shop's desk took 20 minutes and 1.75M tokens and opened on "Not found").
        const shopDesk = bare?.kind === 'react' && wantsShopDesk(prompt);
        if (shopDesk) {
            agentPrompt += `\n\n<reference source="FreeAgentCoder">\nThis is a shop app with bare styling, to become a billing desk. Call add_shop_desk once, first${bare.folder ? `, with folder "${bare.folder}"` : ''}: it adds Billing, Inventory, Invoices, Returns and the Activity log from tested files, with a finished design and its rules' tests, and reads the currency, tax, payment and refund ways from this request. Then change only what the request asks that it does not do.\n</reference>`;
            notes.push('A billing desk is built from ready, tested screens');
        } else if (bare) {
            agentPrompt += `\n\n<reference source="FreeAgentCoder">\nThis app's styling is bare. Before building or changing its screens, call add_design once${bare.folder ? ` with folder "${bare.folder}"` : ''}: it gives the app a finished design in the colour asked for and lists its classes. Use those classes and add only the few styles they do not cover.\n</reference>`;
            notes.push('This app has no design of its own yet: it gets one before the screens are built');
        }

        // A site that is there, with a design of its own, asked to look or move better: its design is read by code and
        // handed over, add_motion is offered, and "only the UI" is held to (20 Dec: asked to improve a finished site's UI,
        // a run rewrote its stylesheet, lost seven classes its pages used, and took 7.7M tokens to leave it worse).
        const restyleAsk = !bare && !test && !general && !machine && !explaining && !documentEdit && !planned && !webPages.length && asksRestyle(prompt) && !asksForSomethingNew(prompt) && understood?.kind !== 'build';
        const site = restyleAsk ? await readSiteDesign(new LocalWorkspace(cwd)).catch(() => undefined) : undefined;
        const keepDesign = site && (site.classes.length || site.stylesheets.length) ? { folder: site.folder, uiOnly: asksUiOnly(prompt) } : undefined;
        // Asked for a different look (21 Dec, the owner: "a better and a different one"): another design from the library,
        // its colours and fonts moved over by apply_look, then the pages restyled toward it.
        const newLook = site && keepDesign && asksNewLook(prompt) && siteAnchors(site) ? newLookChoice(site, `${site.about ?? ''} ${prompt}`, `${path.basename(cwd)}/${site.folder}`) : undefined;
        if (site && keepDesign && newLook) {
            const why = whyLook(`${site.about ?? ''} ${prompt}`, newLook.ref.id);
            agentPrompt += `\n\n${newLookBrief(site, newLook.ref, why)}`;
            notes.push(`A new look for this site: ${lookSaid(newLook.ref)} (${why}). Its buttons, forms and words stay as they are`);
        } else if (site && keepDesign) {
            agentPrompt += `\n\n${designBrief(site)}`;
            const read = [site.fonts[0], site.accent, site.classes.length ? `${site.classes.length} of its own classes` : undefined].filter(Boolean).join(', ');
            notes.push(`Read this site's own design first${read ? ` (${read})` : ''}, so the changes build on it`);
        }
        if (site && keepDesign) {
            if (keepDesign.uiOnly) {
                notes.push('Only the look changes: the setup, packages and workings stay as they are');
            }
        }

        // Complex work gets the know-how that fits it: the spec method for a requirements document, and the blueprints for its kind of project.
        // Anything new with a screen gets a design reference too, however small, so it is designed rather than plain.
        const withReferences =
            // An app given add_design takes its look from that, not from a second brief.
            !bare && !keepDesign && !followUp && !test && !correction && (understood ? wantsReferences(understood.kind) : tier === 'deep' || (asksForSomethingNew(prompt) && wantsDesign(prompt)));
        if (withReferences && !attachments.length) {
            // An app made with create_project, full stack or front end only: its look is composed in code (21 Nov: a
            // front-end booking app got a website direction to copy by hand, and no starter).
            const reference = referenceBlock(prompt, '', this.remoteConfig.references, { app: playbooks.some((p) => p.id === 'fullstack') || readAsk(prompt).goal === 'app' });
            if (reference) {
                agentPrompt += `\n\n${reference}`;
                notes.push(referenceNote(prompt, '', this.remoteConfig.references));
            }
        }

        // GitHub, Vercel, Supabase and the rest: their login check, commands and known mistakes, when the task uses one.
        if (!general && !test) {
            const servers = this.mcp.promptNote();
            if (servers) {
                agentPrompt += `\n\n${servers}`;
            }
            // The built-in UI rules (skills/ in the extension) come after the person's own, which win on a name, and only
            // on work with an interface: their lines ride in every request, so a script or an API task does not pay for them.
            const uiWork = playbooks.some((p) => p.id === 'web' || p.id === 'fullstack' || p.id === 'chat') || UI_WORDS.test(prompt);
            this.skills = await findSkills(cwd, undefined, uiWork ? path.join(this.context.extensionPath, 'skills') : undefined).catch(() => []);
            const skills = skillsBlock(this.skills);
            if (skills) {
                agentPrompt += `\n\n${skills}`;
                const own = this.skills.filter((s) => s.scope !== 'built-in');
                if (own.length) {
                    notes.push(`Skills you wrote: ${own.map((s) => s.name).join(', ')}`);
                }
            }
            // One level down too: a project made in its own folder is deployed from there.
            const platforms = platformBlock(understood ? `${prompt}\n${understood.request}` : prompt, await projectNames(cwd));
            if (platforms) {
                agentPrompt += `\n\n${platforms.block}`;
                notes.push(`Platform notes: ${platforms.names.join(', ')}`);
                const hint = this.mcp.hintFor(platforms.names);
                if (hint) {
                    notes.push(hint);
                }
            }
        }

        let prepare: TurnPlan['prepare'];
        if (attachments.length) {
            const base = agentPrompt;
            const readers: AttachmentReaders = this.features.readAttachments ? this.attachmentReaders(keys, prompt) : {};
            if (this.features.localOcr) {
                readers.localImages = this.localImageReader();
            }
            const hasImages = attachments.some((a) => a.kind === 'image');
            if (hasImages && !readers.localImages && !readers.images) {
                notes.push(
                    this.features.readAttachments
                        ? 'None of your active keys has a model that reads images, and reading them on this computer is off, so text-only models will only see the file names. Add a free Gemini key, or turn on "Read images on this computer" in Settings → Quality.'
                        : 'Reading attachments is off, so screenshots go only to models that can see images. Turn it on in Settings → Quality.',
                );
            } else if (hasImages && !readers.images) {
                notes.push(
                    "No key of yours reads images, so their text is read on this computer instead. That costs no quota, but says nothing about layout, colours or what an arrow points at — add a free Gemini key for that.",
                );
            }
            const learning = this.learning;
            prepare = async (turnId, signal) => {
                const progress = (message: string) => this.post({ type: 'notice', turnId, level: 'info', message });
                const prepared = await prepareAttachments(attachments, { cwd, signal, readers, progress });
                for (const note of prepared.notes) {
                    this.post({ type: 'notice', turnId, level: 'warn', message: note });
                }
                if (learning) {
                    learning.evidence = prepared.evidence;
                }
                if (prepared.imageSource) {
                    this.telemetry.imageRead(prepared.imageSource === 'local' ? 'locally' : 'model');
                }
                const library = this.remoteConfig.references;
                const reference = withReferences ? referenceBlock(prompt, prepared.block, library, { app: playbooks.some((p) => p.id === 'fullstack') }) : '';
                if (reference) {
                    this.post({ type: 'notice', turnId, level: 'info', message: referenceNote(prompt, prepared.block, library) });
                }
                const withDocument = prepared.block ? `${base}\n\n${hideSecrets(prepared.block)}` : base;
                return { agentPrompt: reference ? `${withDocument}\n\n${reference}` : withDocument, images: prepared.images };
            };
        }

        if (machine) {
            agentPrompt += `\n\n${machineNote(await this.servers.list().catch(() => []))}`;
            notes.push('A question about this computer: FreeAgentCoder looks with read-only commands and changes nothing');
        }
        // Either reading is enough: the model's ("build" = make something new) catches a brief the keywords misread.
        const newBuild = asksForSomethingNew(prompt) || understood?.kind === 'build';
        // A new build on keys that look short is held, with what it needs against what each key has left, until the
        // person chooses (the owner, 16 Dec: know before, not 10 minutes in). Asked once for a set of keys.
        // A measured run has no one to press a button, so it is never held.
        if (newBuild && !test && !planned && !correction && !followUp && !options.keysChecked && !this.release) {
            const check = this.buildKeyCheck();
            if (check && check.level !== 'ok' && this.context.globalState.get<string>(KEY_CHECK_OK) !== check.keySet) {
                this.heldBuild = { text: sentText, attachments: sentAttachments, correction: explicitCorrection };
                await this.keyCheckTurn(typed, check);
                return;
            }
        }
        // The step-by-step builder (an opt-in): a new full-stack app as contract, backend, API check, frontend, connect.
        const stepByStep =
            !test &&
            !planned &&
            !correction &&
            !attachments.length &&
            !general &&
            newBuild &&
            !this.session.hasHistory &&
            playbooks.some((p) => p.id === 'fullstack') &&
            vscode.workspace.getConfiguration('freeagentcoder').get<boolean>(STEP_BY_STEP_SETTING, false);
        if (stepByStep) {
            notes.push(`Step by step (opt-in): ${PHASES.map((p) => p.title).join(', ')}, each fresh, with a check by a tool between steps`);
        }
        const turnPlan: TurnPlan = {
            tier,
            grade: graded.grade,
            tierReason: hard ? graded.reason : reason,
            pinned: !!selected,
            notes,
            onItsOwn,
            // Plan mode: the plan's shape in the request, no build gates, and only the plan file may be written.
            agentPrompt: planned ? planPrompt(agentPrompt) : agentPrompt,
            playbooks: planned ? [] : playbooks,
            planOnly: planned ? true : undefined,
            keepDesign,
            release,
            correction,
            attachments: attachmentViews(attachments),
            lessons: lessons.length,
            prepare,
            capacity: this.forecast({ tier, playbooks: playbooks.length, attachments: attachments.length, correction, test }),
            test,
            checks,
            // Earlier tool output is dropped only for a new topic: "you run it" continues the last task.
            fresh: documentEdit ? false : understood ? understood.newTopic && !correction : !followUp && !correction,
            knownFiles: [...mentioned.included, ...(overview?.included ?? []), ...(mainFiles?.included ?? [])],
            // Past the estimate's upper end (over every Continue so far), the agent is told once to wrap up.
            timeCheckAt: this.taskClock?.budgetMs ? Date.now() + Math.max(60_000, this.taskClock.budgetMs - this.taskClock.ms) : undefined,
            // Work that should change something is told once to stop exploring. Explaining, answering and running are reading.
            focusAfterReads: !general && !test && understood && !['explain', 'question', 'product', 'run', 'chore'].includes(understood.kind) ? FOCUS_AFTER_READS : undefined,
            setupLines: planned ? undefined : briefSetup,
            // A web question needs only the web: the site's other pages, a fetch away. Continue and Wrap up keep the tools
            // of the task they carry on: read as a new request, "Continue where you left off" got every tool back,
            // the browser too, and a build spent nine steps in it (28 Nov).
            tools: this.toolsFor(typed, planned ? PLAN_TOOLS : webPages.length ? ['fetch_url'] : this.withMcp(toolsFor({
                tier,
                general,
                machine,
                explain: explaining,
                newBuild,
                test,
                editing: documentEdit,
                documents: playbooks.some((p) => p.id === 'documents'),
                deck: playbooks.some((p) => p.id === 'documents') && onlyADeck(shapeWords),
                analysis: playbooks.some((p) => p.id === 'documents') && wantsAnalysis(shapeWords),
                visual: newBuild && wantsDesign(prompt),
                // The shop desk comes with its own one-call check; offered the browser, a model pressed through the desk in
                // 30 steps (15 Dec). Asked outright to use a browser (drives), it still has one.
                browser: !shopDesk && wantsBrowser(`${prompt}\n${understood?.request ?? ''}`),
                drives,
                fullstack: playbooks.some((p) => p.id === 'fullstack'),
                frontEnd: newBuild && playbooks.some((p) => p.id === 'web') && !playbooks.some((p) => p.id === 'fullstack' || p.id === 'node-api' || p.id === 'chat'),
                links: /\bhttps?:\/\/|\bwww\.[a-z0-9-]+\./i.test(prompt),
                design: !!bare,
                shopDesk,
                motion: !!keepDesign,
                newLook: !!newLook,
                archives: wantsZip(`${prompt}\n${understood?.request ?? ''}`),
                github: wantsGitHub(`${prompt}\n${understood?.request ?? ''}`),
            }))),
            // A greeting or a general question: a tiny prompt and only the last couple of exchanges, not the coding agent's whole setup.
            chat: webPages.length
                ? { system: WEB_SYSTEM, history: 4 }
                : general
                ? { system: product ? await this.selfHelpSystem(prompt) : asking ? askSystem(understood!.question) : isSmallTalk(prompt) ? CHAT_SYSTEM : QUESTION_SYSTEM, history: 2 }
                : undefined,
            rate: this.fleet.sharing && !test && !general,
            expectsBuild: newBuild,
            verifyLogin: loginAsk,
            // Something to build, change, fix, design, make or run: finishing with nothing done is refused (a real task said "Done" with nothing built).
            expectsWork:
                !test &&
                !planned &&
                !general &&
                !explaining &&
                (understood
                    ? // "links?" while the app runs: the address is the whole answer (it was sent back twice for running nothing).
                      ['run', 'setup', 'build', 'change', 'fix', 'design', 'refactor', 'data', 'documents', 'correction'].includes(understood.kind) &&
                      !(understood.kind === 'run' && this.session.servingAddress())
                    : asksForSomethingNew(prompt) || correction),
        };
        await this.session.run(cwd, typed, stepByStep ? { ...turnPlan, agentPrompt: phaseAgentPrompt(turnPlan.agentPrompt, 0) } : turnPlan);
        if (stepByStep) {
            await this.runSteps(cwd, turnPlan, chain);
        }
        if (planned && existsSync(path.join(cwd, PLAN_FILE)) && this.session.lastTurnId) {
            // The plan is there to read (and change) in the project; one press builds it.
            this.post({ type: 'choices', turnId: this.session.lastTurnId, choices: [{ label: 'Build this', detail: `Builds what ${PLAN_FILE} says, as it is now`, prompt: BUILD_PLAN }] });
        }
        // A finished change to a site: ask, once a project, whether to put it online.
        if (!test && !planned && !this.release && this.lastEndReason === 'completed' && this.turnWatch.edits > 0 && this.session.lastTurnId) {
            await this.hosting.offer(cwd, this.session.lastTurnId).catch(() => undefined);
        }
        this.sendQueued();
    }

    /**
     * The step-by-step builder's later steps: after each, a gate a tool decides (a compile, a build, the step's own
     * check_api); passed, the next step starts fresh with only the request and its own instruction; failed, the step is
     * tried once more, fresh, with only the failure, and then the build stops and says why. Anything the person sends
     * meanwhile, Stop, or a pause at the token limit ends the chain.
     */
    private async runSteps(cwd: string, plan: TurnPlan, chain: number): Promise<void> {
        const base = plan.agentPrompt;
        for (let index = 0; index < PHASES.length; index++) {
            let failure: string | undefined;
            for (let attempt = 0; attempt < 2; attempt++) {
                if (index > 0 || attempt > 0) {
                    if (chain !== this.chainId) {
                        return;
                    }
                    const label = attempt ? `${phaseLabel(index)}, once more` : phaseLabel(index);
                    this.turnWatch = { prompt: label, runs: [], edits: 0 };
                    await this.session.run(cwd, label, { ...plan, agentPrompt: phaseAgentPrompt(base, index, failure), fresh: true, prepare: undefined, knownFiles: [], timeCheckAt: undefined, capacity: undefined });
                }
                const turnId = this.session.lastTurnId;
                if (chain !== this.chainId || this.lastEndReason !== 'completed') {
                    if (turnId && this.lastEndReason === 'budget' && index < PHASES.length - 1) {
                        this.post({ type: 'notice', turnId, level: 'info', message: `The step-by-step build paused in ${phaseLabel(index).toLowerCase()}. Continue finishes this step; the steps after it (${PHASES.slice(index + 1).map((p) => p.title).join(', ')}) are then yours to ask for.` });
                    }
                    return;
                }
                const gate = await phaseGate(PHASES[index]!.id, cwd, { apiOk: this.turnWatch.api });
                if (chain !== this.chainId) {
                    return;
                }
                if (gate.ok) {
                    if (turnId && gate.detail) {
                        this.post({ type: 'notice', turnId, level: 'info', message: `${phaseLabel(index)} checked: ${gate.detail}.${index < PHASES.length - 1 ? ` Next: ${PHASES[index + 1]!.title}.` : ''}` });
                    }
                    break;
                }
                failure = gate.detail;
                if (turnId) {
                    this.post({
                        type: 'notice',
                        turnId,
                        level: 'warn',
                        message: attempt
                            ? `${phaseLabel(index)} failed its check twice, so the build stopped here: ${gate.detail.split('\n')[0]} Say "fix it and carry on" to go on in one go.`
                            : `${phaseLabel(index)} failed its check: ${gate.detail.split('\n')[0]} Trying it once more, fresh, with only that.`,
                    });
                }
                if (attempt) {
                    return;
                }
            }
        }
    }

    /**
     * What the user wants, read by a fast open model (gpt-oss or Qwen on Groq, Nemotron on NVIDIA first) from the
     * message and the last few exchanges. Skipped for small talk and for a first message that is a plain
     * question; on any failure the old keyword rules decide, so it can only help.
     */
    private async understand(prompt: string, attachments: AttachmentInput[], keys: RoutableKey[], cwd: string, projects: string[], files: string[]): Promise<Understanding | undefined> {
        if (isSmallTalk(prompt) || isFollowUp(prompt) || (!this.session.hasHistory && !attachments.length && isGeneralQuestion(prompt))) {
            return undefined;
        }
        const route = planRoute(keys, AUTO_MODEL, 'fast', (id) => this.usage.today(id).requests, { fast: ['groq', 'nvidia'] }, this.usage.slowProviders());
        const entries = this.chain.build(route.steps);
        if (!entries.length) {
            return undefined;
        }
        const pasted = attachments
            .filter((a) => a.kind === 'text' || a.kind === 'document')
            .map((a) => ({ name: a.name, preview: a.kind === 'text' ? a.data.slice(0, 1_500) : undefined }));
        try {
            const reply = await complete(
                new ModelRouter(entries),
                UNDERSTAND_SYSTEM,
                understandPrompt({ message: prompt, history: exchangesFrom(this.transcript as never), attachments: pasted, folder: cwd, projects, files }),
                AbortSignal.timeout(10_000),
            );
            const parsed = parseUnderstanding(reply.text);
            return parsed ? settleUnderstanding(prompt, parsed) : undefined;
        } catch {
            return undefined;
        }
    }

    /** A greeting at once, a question by a model with no tools; false when no model can be asked. */
    private async answerWithoutFolder(typed: string): Promise<boolean> {
        const quick = quickReply(typed, { ...this.quickContext(''), paused: undefined, lastReply: undefined });
        if (quick && 'reply' in quick) {
            await this.replyAtOnce(typed, quick.reply);
            return true;
        }
        const route = planRoute(await this.routableKeys(), this.model, 'fast', (id) => this.usage.today(id).requests, undefined, this.usage.slowProviders());
        const entries = this.chain.build(route.steps);
        if (!entries.length) {
            return false;
        }
        const before = exchangesFrom(this.transcript as never).slice(-3);
        const turnId = `turn-${Date.now().toString(36)}-talk${++this.quickTurns}`;
        const at = Date.now();
        this.post({ type: 'turnStart', turnId, prompt: typed, tier: 'fast', tierReason: 'A question, answered with no project folder', pinned: false, playbooks: [], at, quiet: true });
        let content: string;
        try {
            const asked = [...before.map((e) => `Me: ${e.user}\nYou: ${e.agent}`), `Me: ${typed}`].join('\n\n');
            content = (await complete(new ModelRouter(entries), NO_FOLDER_SYSTEM, asked, AbortSignal.timeout(60_000))).text.trim() || 'I got no answer. Please ask again.';
        } catch (error) {
            content = `I could not get an answer just now: ${error instanceof Error ? error.message.slice(0, 200) : String(error)}`;
        }
        this.post({ type: 'assistant', turnId, content });
        this.post({ type: 'turnEnd', turnId, reason: 'completed', steps: 0, durationMs: Date.now() - at, tokens: 0, files: [], canUndo: false, quiet: true });
        await this.saveChat();
        return true;
    }

    /** What a short message is answered from: the project, the agent's last question, and a task left paused. */
    private quickContext(cwd: string): QuickContext {
        const starts = this.transcript.filter((m): m is Extract<ToWebview, { type: 'turnStart' }> => m.type === 'turnStart');
        const work = starts.filter((m) => !m.quiet);
        const lastWork = work.at(-1);
        const end = lastWork && this.transcript.find((m): m is Extract<ToWebview, { type: 'turnEnd' }> => m.type === 'turnEnd' && m.turnId === lastWork.turnId);
        const paused = !!end && (end.reason === 'budget' || end.reason === 'max_steps' || end.reason === 'error');
        // A greeting answered since then has moved the conversation on: the agent's question is no longer pending.
        const reply = starts.at(-1) === lastWork ? exchangesFrom(this.transcript as never).at(-1)?.agent : undefined;
        return {
            project: path.basename(cwd),
            lastReply: reply || undefined,
            // The task's own request, not the Continue that resumed it.
            paused: paused ? [...work].reverse().find((m) => !isFollowUp(m.prompt))?.prompt : undefined,
            resumeAt: this.resume ? new Date(this.resume.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : undefined,
            hasHistory: starts.length > 0,
        };
    }

    /**
     * A short message answered here at once: no model, no tokens, and not part of what the agent remembers, the
     * chat's title or its saving on its own (a chat of only "hi" is not kept).
     */
    /** Hosting's own turns and buttons (agent/hostingChat.ts). */
    private get hosting(): HostingChat {
        const NEVER = 'freeagentcoder.noHosting';
        const off = () => this.context.workspaceState.get<string[]>(NEVER, []);
        const host: HostingHost = {
            turn: async (prompt, work) => {
                const turnId = `turn-${Date.now().toString(36)}-host${++this.quickTurns}`;
                const at = Date.now();
                this.post({ type: 'turnStart', turnId, prompt, tier: 'fast', tierReason: 'Done on this computer, with no AI model', pinned: false, playbooks: [], at, quiet: true });
                try {
                    await work({ say: (content) => this.post({ type: 'assistant', turnId, content }), choices: (choices) => this.post({ type: 'choices', turnId, choices }) });
                } finally {
                    this.post({ type: 'turnEnd', turnId, reason: 'completed', steps: 0, durationMs: Date.now() - at, tokens: 0, files: [], canUndo: false, quiet: true });
                    await this.saveChat();
                }
            },
            offer: (turnId, ask, choices) => this.post({ type: 'choices', turnId, ask, choices }),
            optedOut: (dir) => off().includes(dir),
            optOut: (dir) => void this.context.workspaceState.update(NEVER, [...new Set([...off(), dir])]),
        };
        return (this.hostingChat ??= new HostingChat(host));
    }

    private async replyAtOnce(prompt: string, reply: string, choices?: Choice[], asked?: { prompt: string; grill: Grill }): Promise<void> {
        const turnId = `turn-${Date.now().toString(36)}-quick${++this.quickTurns}`;
        const at = Date.now();
        this.post({ type: 'turnStart', turnId, prompt, tier: 'fast', tierReason: 'Answered at once on this computer, with no AI model', pinned: false, playbooks: [], at, quiet: true });
        this.post({ type: 'assistant', turnId, content: reply });
        if (choices?.length) {
            this.post({ type: 'choices', turnId, choices });
        }
        if (asked) {
            this.post({ type: 'grill', turnId, prompt: asked.prompt, intro: asked.grill.intro, questions: asked.grill.questions });
        }
        this.post({ type: 'turnEnd', turnId, reason: 'completed', steps: 0, durationMs: Date.now() - at, tokens: 0, files: [], canUndo: false, quiet: true });
        await this.saveChat();
    }

    /** Whether a task is running, so a command can wait in the input instead of interrupting it. */
    /** This window, as Fyx on the desktop names it in its commands. */
    get liveWindow(): string {
        return this.liveFeed.window;
    }

    /**
     * A signed command from Fyx on the desktop (see fyx/inbox.ts): the answer to the OK this task is waiting on, the
     * rest of its routine steps allowed (never a risky one), or Stop. False when it no longer applies.
     */
    fromDesktop(command: { action: 'allow' | 'allow-rest' | 'deny' | 'stop'; id: string }): boolean {
        if (command.action === 'stop') {
            if (!this.busy) {
                return false;
            }
            this.session.stop();
            return true;
        }
        const waiting = this.liveFeed.current.approval;
        if (!waiting || waiting.id !== command.id || (command.action === 'allow-rest' && waiting.dangerous)) {
            return false;
        }
        if (command.action === 'allow-rest') {
            this.carryOn = true;
            this.session.setOnItsOwn(true);
        }
        this.session.resolveApproval(command.id, command.action === 'deny' ? { allow: false, feedback: 'The user said no.' } : { allow: true });
        return true;
    }

    get busy(): boolean {
        return this.session.running;
    }

    /**
     * The test lab: fetches the admin's test tasks, writes the chosen task's
     * files into the open folder, sends its prompts one after another, and
     * posts the numbers and the conversation back to the admin page.
     */
    /** Opens the panel and the CROCS Security popup. */
    async showCrocs(): Promise<void> {
        await vscode.commands.executeCommand('freeagentcoder.open');
        this.post({ type: 'crocs' });
    }

    async runLabTask(): Promise<void> {
        const token = vscode.workspace.getConfiguration('freeagentcoder').get<string>('labToken', '').trim();
        if (!token) {
            void vscode.window.showInformationMessage('Set freeagentcoder.labToken first: copy it from the Test lab page in the admin panel.');
            return;
        }
        const folder = vscode.workspace.workspaceFolders?.[0];
        if (!folder) {
            void vscode.window.showWarningMessage('Open an empty folder first: the test task writes its files there.');
            return;
        }
        if (this.session.running) {
            void vscode.window.showWarningMessage('Wait for the current task to finish first.');
            return;
        }
        type Task = { id: string; title: string; category: string; prompts: string[]; files: Record<string, string>; graders?: CommandGrader[] };
        let tasks: Task[];
        try {
            const response = await fetch(`${SITE_URL}/api/lab/tasks`, { headers: { 'x-lab-token': token }, signal: AbortSignal.timeout(15_000) });
            const body = (await response.json()) as { tasks?: Task[]; error?: string };
            if (!response.ok || !body.tasks) {
                throw new Error(body.error ?? `HTTP ${response.status}`);
            }
            tasks = body.tasks;
        } catch (error) {
            void vscode.window.showErrorMessage(`Could not load the test tasks: ${errorMessage(error)}`);
            return;
        }
        const pick = await vscode.window.showQuickPick(
            tasks.map((t) => ({ label: t.title, description: `${t.prompts.length} prompt${t.prompts.length === 1 ? '' : 's'} · ${Object.keys(t.files).length} files`, task: t })),
            { placeHolder: 'Pick a test task to run in this folder' },
        );
        if (!pick) {
            return;
        }
        const task = pick.task;
        const root = folder.uri.fsPath;
        const existing = (await readdir(root).catch(() => [] as string[])).filter((n) => !n.startsWith('.'));
        if (existing.length) {
            const go = await vscode.window.showWarningMessage(
                `This folder is not empty (${existing.length} items). A test is fairest in an empty folder. Run it here anyway?`,
                { modal: true },
                'Run here',
            );
            if (go !== 'Run here') {
                return;
            }
        }
        for (const [file, content] of Object.entries(task.files)) {
            const target = path.join(root, file);
            if (!target.startsWith(root)) {
                continue;
            }
            await mkdir(path.dirname(target), { recursive: true });
            await writeFile(target, content, 'utf8');
        }
        await vscode.commands.executeCommand('freeagentcoder.open');
        const recorder = new LabRecorder();
        this.lab = recorder;
        try {
            for (const [i, prompt] of task.prompts.entries()) {
                recorder.begin(prompt, i);
                await this.send(prompt, [], false);
                recorder.finish();
            }
        } finally {
            this.lab = undefined;
        }
        // Checks that grade the result without a person, run in the test folder.
        const checks = task.graders?.some((g) => g.type === 'command')
            ? await vscode.window.withProgress(
                  { location: vscode.ProgressLocation.Notification, title: `Checking "${task.title}"…` },
                  () => runCommandGraders(root, task.graders),
              )
            : [];
        try {
            const response = await fetch(`${SITE_URL}/api/lab/results`, {
                method: 'POST',
                headers: { 'x-lab-token': token, 'content-type': 'application/json' },
                body: JSON.stringify({
                    taskId: task.id,
                    title: task.title,
                    category: task.category,
                    extension: String(this.context.extension.packageJSON.version ?? ''),
                    turns: recorder.turns,
                    transcript: redact(recorder.transcript),
                    checks: checks.map((c) => ({ ...c, output: redact(c.output) })),
                }),
                signal: AbortSignal.timeout(20_000),
            });
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }
            const passed = checks.filter((c) => c.passed).length;
            void vscode.window.showInformationMessage(
                `Test "${task.title}" finished and was sent to the Test lab${checks.length ? ` (${passed} of ${checks.length} automatic checks passed)` : ''}.`,
            );
        } catch (error) {
            void vscode.window.showErrorMessage(`The test ran but could not be sent: ${errorMessage(error)}`);
        }
    }

    /**
     * When the release check (lab/release/cli.ts) opened this window for one
     * of its scenarios: sends the scenario's prompts in auto mode, presses
     * Continue at a pause as a person would, stops at the time limit, writes
     * what happened for the check to grade, and closes the window.
     */
    async runReleaseCheck(): Promise<void> {
        const folder = vscode.workspace.workspaceFolders?.[0];
        const job = folder ? await takeJob(folder.uri.fsPath) : undefined;
        if (!job) {
            return;
        }
        const result: ReleaseResult = {
            runId: job.runId,
            scenario: job.scenario,
            version: String(this.context.extension.packageJSON.version ?? ''),
            turns: [],
            transcript: '',
            approvals: [],
            timedOut: false,
        };
        const mode = this.mode;
        const recorder = new LabRecorder();
        this.lab = recorder;
        this.release = { approvals: result.approvals, pool: job.keys === 'pool' };
        this.mode = 'auto';
        this.session.setMode('auto');
        const timer = setTimeout(() => {
            result.timedOut = true;
            this.session.stop();
        }, job.minutes * 60_000);
        // A window that opens by itself is unsettling: it says what it is, in the corner and in a message.
        const badge = vscode.window.createStatusBarItem('freeagentcoder.releaseCheck', vscode.StatusBarAlignment.Left, 1000);
        badge.text = '$(beaker) FreeAgentCoder release check';
        badge.tooltip = `Opened by the release check (npm run release-check) for "${job.title}". It closes by itself when the scenario is done.`;
        badge.show();
        void vscode.window.showInformationMessage(`FreeAgentCoder release check: this window was opened to test "${job.title}" and closes by itself when it is done. Nothing here is your project.`);
        try {
            await vscode.commands.executeCommand('freeagentcoder.open');
            let index = 0;
            const ask = async (prompt: string) => {
                recorder.begin(prompt, index++);
                await this.send(prompt, [], false);
                recorder.finish();
            };
            for (const prompt of job.prompts) {
                await ask(prompt);
                for (let n = 0; n < job.continues && !result.timedOut && PAUSED.has(recorder.turns.at(-1)?.reason ?? ''); n++) {
                    await ask(CONTINUE_PROMPT);
                }
                if (result.timedOut) {
                    break;
                }
            }
        } catch (error) {
            result.error = errorMessage(error);
        } finally {
            clearTimeout(timer);
            badge.dispose();
            this.lab = undefined;
            this.release = undefined;
            this.mode = mode;
            this.session.setMode(mode);
        }
        result.turns = recorder.turns;
        result.transcript = redact(recorder.transcript);
        // A server it started would hold its port in the next scenario's window.
        this.session.resetWorkspace();
        await mkdir(path.dirname(job.resultFile), { recursive: true });
        await writeFile(job.resultFile, JSON.stringify(result, null, 2), 'utf8');
        await vscode.commands.executeCommand('workbench.action.closeWindow');
    }

    /** Settings, MCP servers: the list at once, then each server checked (starting it if need be). */
    private async postMcp(): Promise<void> {
        const catalog = this.mcp.catalog(await suitsProject(vscode.workspace.workspaceFolders?.[0]?.uri.fsPath));
        const listed = await this.mcp.servers();
        this.sink?.post({
            type: 'mcp',
            loading: listed.length > 0,
            servers: listed.map((s) => ({ name: s.name, source: s.source, transport: s.transport, ok: false, removable: s.source === 'FreeAgentCoder settings' })),
            catalog,
        });
        if (listed.length) {
            this.sink?.post({ type: 'mcp', loading: false, servers: await this.mcp.views(), catalog });
        }
    }

    /** The card at the top of the panel: a newer version first, else the one just installed, else a rating ask. */
    private updateCard(): UpdateView | undefined {
        const current = String(this.context.extension.packageJSON.version ?? '');
        const dismissed = this.context.globalState.get<string>(DISMISSED);
        return (
            availableCard(this.remoteConfig.latest, current, dismissed) ??
            installedCard(this.context.globalState.get<{ version: string; at: number }>(PENDING), current, dismissed, Date.now()) ??
            rateCard(this.context.globalState.get<RateState>(RATE), current)
        );
    }

    private rateState(): RateState {
        return this.context.globalState.get<RateState>(RATE) ?? { good: 0, asks: 0 };
    }

    /** A task that went well (or a thumbs up, which counts as enough at once), for the rating card. */
    private noteGoodTask(atLeast = 0): void {
        const state = this.rateState();
        if (state.done) {
            return;
        }
        void this.context.globalState.update(RATE, { ...state, good: Math.max(state.good + 1, atLeast) } satisfies RateState).then(() => this.postUpdate());
    }

    private postUpdate(): void {
        this.sink?.post({ type: 'update', notice: this.updateCard() ?? null });
    }

    /** Keeps the panel's list of running servers current: now, every 10 seconds, and after each task. */
    private watchServers(): void {
        this.servers.watch();
    }

    /** The tools for this turn: a Continue or Wrap up keeps those of the task it carries on; any other request sets them. */
    private toolsFor(typed: string, shaped: string[] | undefined): string[] | undefined {
        if ((typed === CONTINUE_PROMPT || typed === WRAP_UP_PROMPT) && this.taskTools) {
            return this.taskTools.tools;
        }
        this.taskTools = { tools: shaped };
        return shaped;
    }

    /** use_mcp joins a task's tools only when a server is connected: no definition sent for nothing. */
    private withMcp(tools: string[] | undefined): string[] | undefined {
        if (!tools?.length) {
            return tools;
        }
        return [...tools, ...(this.mcp.known.some((server) => !server.problem) ? ['use_mcp'] : []), ...(this.skills.length ? ['use_skill'] : [])];
    }

    /**
     * After a task ends: when every key was out (limits that end by themselves), it picks up again by itself 15 seconds
     * after the first key is free, with the time shown in the chat; and a task the user let carry on by itself that
     * paused at its token limit while making progress goes on once more. A person who stepped away came back to a
     * task that had stopped an hour earlier for limits that had long since reset.
     */
    private pickUpLater(message: ToWebview): void {
        // What a task wrote may need a server restart (the server rows say so).
        if (message.type === 'turnEnd' && message.files.length) {
            const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
            for (const file of message.files) {
                if (!file.deleted) {
                    this.servers.noteChange(path.resolve(root ?? '', file.path));
                }
            }
            void this.servers.refresh();
        }
        if (message.type === 'error' && message.turnId) {
            this.lastError = { turnId: message.turnId, details: message.details ?? message.message };
            return;
        }
        if (message.type !== 'turnEnd') {
            return;
        }
        if (!vscode.workspace.getConfiguration('freeagentcoder').get<boolean>('autoResume', true)) {
            this.pauseKind = 'auto-off';
            return;
        }
        const turnId = message.turnId;
        if (message.reason === 'error' && this.lastError?.turnId === turnId && isLimitFailure(this.lastError.details) && this.selfResumes.limits < MAX_LIMIT_RESUMES) {
            void this.nextKeyReady().then((ready) => {
                if (ready && !this.session.running && !this.resume) {
                    this.selfResumes.limits++;
                    this.scheduleResume(turnId, ready.at + AFTER_RESET_MS, ready.why);
                }
            });
        } else if (message.reason === 'budget' && !message.restored) {
            // Asked once, it finishes by itself while it makes progress; a part that went round in circles stops and says so.
            const next = afterTokenLimit({ worked: message.worked, files: message.files.length }, this.selfResumes.budget);
            if (next.resume) {
                this.selfResumes.budget++;
                this.scheduleResume(turnId, Date.now() + CONTINUE_SOON_MS, next.why);
            } else {
                this.pauseKind = message.worked || message.files.length ? 'max-parts' : 'no-progress';
                this.post({ type: 'notice', turnId, level: 'info', message: next.note });
            }
        }
    }

    /** When a key should answer again: the earliest end of a daily limit or a cooldown, and whose. */
    private async nextKeyReady(now = Date.now()): Promise<{ at: number; why: string } | undefined> {
        const keys = (await this.routableKeys()).filter((key) => key.provider !== TRIAL_PROVIDER);
        const waits = keys.map((key) => ({ key, until: Math.max(this.usage.exhaustedUntil(key.id) ?? 0, this.usage.cooldownUntil(key.id) ?? 0) }));
        if (!waits.length) {
            return undefined;
        }
        const first = waits.reduce((a, b) => (b.until < a.until ? b : a));
        if (first.until <= now) {
            // None is held back: they were busy, not spent. Try again in a couple of minutes.
            return { at: now + 2 * 60_000, why: 'your keys were busy; they should be free again by then' };
        }
        return { at: Math.min(first.until, now + 24 * 3_600_000), why: `${providerLabel(first.key.provider)} · ${first.key.label} is free again` };
    }

    private scheduleResume(turnId: string, at: number, why: string): void {
        this.cancelResume(false);
        const chat = this.chatId;
        const timer = setTimeout(() => {
            if (this.resume?.timer === timer && this.chatId === chat) {
                this.fireResume();
            }
        }, Math.max(1_000, at - Date.now()));
        this.resume = { turnId, at, timer };
        this.post({ type: 'resumeAt', turnId, at, why });
    }

    /** The task sends its own Continue, as the user's button would. */
    private fireResume(): void {
        if (!this.resume || this.session.running) {
            return;
        }
        clearTimeout(this.resume.timer);
        this.resume = undefined;
        this.resuming = true;
        void this.send(CONTINUE_PROMPT, [], false).finally(() => {
            this.resuming = false;
        });
    }

    private cancelResume(tell: boolean): void {
        if (!this.resume) {
            return;
        }
        clearTimeout(this.resume.timer);
        if (tell) {
            this.post({ type: 'resumeCancelled', turnId: this.resume.turnId });
        }
        this.resume = undefined;
    }

    private notifyWhenAway(): boolean {
        return vscode.workspace.getConfiguration('freeagentcoder').get<boolean>('notifyWhenAway', true);
    }

    /**
     * When VS Code is not the window in front: a question the task is waiting on,
     * and a long task that finished, paused or stopped, said by the system. A task
     * waited five minutes for an OK nobody saw while the person worked elsewhere.
     */
    private callWhenAway(message: ToWebview): void {
        if (vscode.window.state.focused || !this.notifyWhenAway()) {
            return;
        }
        if (message.type === 'approval') {
            const { id, label, dangerous } = message.approval;
            notifySystem('FreeAgentCoder is waiting for your OK', label);
            // From another window, one answer can cover the rest of the task's routine steps too (never a risky one).
            const choices = dangerous ? ['Allow', 'Deny'] : ['Allow', ALLOW_REST, 'Deny'];
            void vscode.window.showWarningMessage(`FreeAgentCoder is waiting for your OK: ${label}`, ...choices).then((choice) => {
                if (choice === ALLOW_REST) {
                    this.carryOn = true;
                    this.session.setOnItsOwn(true);
                }
                if (choice) {
                    this.session.resolveApproval(id, choice === 'Deny' ? { allow: false, feedback: 'The user said no.' } : { allow: true });
                }
            });
            return;
        }
        if (message.type === 'turnEnd' && message.durationMs >= 60_000) {
            const what = this.turnWatch.prompt.replace(/\s+/g, ' ').slice(0, 80);
            const said: Partial<Record<string, string>> = {
                completed: 'Done',
                budget: 'Paused: press Continue to carry on',
                max_steps: 'Paused: press Continue to carry on',
                error: 'Stopped with an error',
            };
            const title = said[message.reason];
            if (title) {
                // News, not a question: shown without a sound (the owner, 28 Nov: sounds "all of a sudden").
                notifySystem(`FreeAgentCoder: ${title}`, what, process.platform, 'silent');
            }
        }
    }

    private fyxEnabled(): boolean {
        return vscode.workspace.getConfiguration('freeagentcoder').get<boolean>('fyx', true);
    }

    private habitsStore?: Habits;
    private get habits(): Habits {
        return (this.habitsStore ??= new Habits(this.context.globalState));
    }

    private learned(): LearnedCommands {
        return (this.learnedCommands ??= new LearnedCommands(this.context.globalState));
    }

    /** What Fyx needs to know about the project: its folders, package manager, scripts and shell. */
    private async fyxContext(cwd: string): Promise<FyxContext> {
        const entries = await readdir(cwd, { withFileTypes: true }).catch(() => []);
        const names = new Set(entries.map((e) => e.name));
        let scripts: string[] = [];
        let dependencies: string[] | undefined;
        try {
            const pkg = JSON.parse(await readFile(path.join(cwd, 'package.json'), 'utf8')) as PackageNames;
            scripts = Object.keys(pkg.scripts ?? {});
            dependencies = dependencyNames(pkg);
        } catch {
            // No package.json: no scripts.
        }
        const packageManager = names.has('pnpm-lock.yaml')
            ? 'pnpm'
            : names.has('yarn.lock')
              ? 'yarn'
              : names.has('bun.lockb') || names.has('bun.lock')
                ? 'bun'
                : names.has('package.json')
                  ? 'npm'
                  : undefined;
        const config = await loadConfig().catch(() => ({}) as AgenticConfig);
        // A repository whose app lives one folder down, like homes/ or frontend/ and backend/.
        const subprojects: NonNullable<FyxContext['subprojects']> = [];
        for (const entry of entries.filter((e) => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules').slice(0, 30)) {
            try {
                const dir = path.join(cwd, entry.name);
                const pkg = JSON.parse(await readFile(path.join(dir, 'package.json'), 'utf8')) as PackageNames;
                const inside = new Set(await readdir(dir).catch(() => [] as string[]));
                subprojects.push({
                    dir: entry.name,
                    packageManager: inside.has('pnpm-lock.yaml') ? 'pnpm' : inside.has('yarn.lock') ? 'yarn' : inside.has('bun.lockb') || inside.has('bun.lock') ? 'bun' : 'npm',
                    scripts: Object.keys(pkg.scripts ?? {}),
                    dependencies: dependencyNames(pkg),
                    installed: inside.has('node_modules'),
                });
            } catch {
                // No package.json in this folder.
            }
        }
        return {
            subprojects,
            dependencies,
            serving: this.session.servingAddress(),
            name: path.basename(cwd),
            devPort: scripts.includes('dev') ? expectedPort('npm run dev', cwd) : scripts.includes('start') ? expectedPort('npm run start', cwd) : undefined,
            platform: process.platform,
            shell: detectShell(config.shell).kind,
            dirs: entries.filter((e) => e.isDirectory()).map((e) => e.name),
            files: entries.filter((e) => e.isFile()).map((e) => e.name),
            packageManager,
            scripts,
            git: names.has('.git'),
        };
    }

    private async fyxPlan(cwd: string, prompt: string): Promise<FyxPlan | undefined> {
        // A site's look is never a chore, not even one learned or shared that ends the same way ("… run it locally").
        if (asksRestyle(prompt)) {
            return undefined;
        }
        try {
            const context = await this.fyxContext(cwd);
            const format = wantsChatExport(prompt);
            if (format && chatTurns(this.transcript)) {
                context.chatExport = { file: await this.exportChat(cwd, format), turns: chatTurns(this.transcript) };
            }
            // "link?" too: when this chat did not start the app (or its address came late), the computer knows it.
            if (asksWhatIsRunning(prompt) || asksForTheLink(prompt)) {
                context.running = await this.servers.list();
                void this.servers.refresh(true);
            }
            return planFyx(prompt, context) ?? this.learned().plan(prompt) ?? sharedChore(prompt, this.remoteConfig.fleet.fyx);
        } catch (error) {
            this.errorLog.add({ kind: 'extension', source: 'Fyx', message: errorMessage(error), recovered: true, action: 'Handed the request to the AI agent' });
            return undefined;
        }
    }

    /** The first chat-history name free in `dir`. */
    private async freeChatFile(dir: string, format: 'txt' | 'md'): Promise<string> {
        const names = new Set(await readdir(dir).catch(() => [] as string[]));
        let file = `chat-history.${format}`;
        for (let n = 2; names.has(file); n++) {
            file = `chat-history-${n}.${format}`;
        }
        return file;
    }

    /** This chat as text, written to the first free chat-history name in `dir`: the file name. */
    private async exportChat(dir: string, format: 'txt' | 'md'): Promise<string> {
        const file = await this.freeChatFile(dir, format);
        await writeFile(path.join(dir, file), redact(chatText(this.transcript, this.chatTitle())), 'utf8');
        return file;
    }

    /**
     * The whole chat, top to bottom, saved in the project so it goes along when the project is zipped: every request,
     * reply and step, the models that ran, command output, checks, plan, tokens and time. For sharing a run with a tester
     * or anyone else, without selecting and copying. Exporting again brings the same file up to date.
     */
    private async exportWholeChat(): Promise<void> {
        if (!chatTurns(this.transcript)) {
            this.toast('Nothing to export yet: this chat has no messages.', 'info');
            return;
        }
        const dir = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        const version = String((this.context.extension.packageJSON as { version?: string }).version ?? 'unknown');
        const about = `FreeAgentCoder ${version} · VS Code ${vscode.version} · ${process.platform}${dir ? ` · ${path.basename(dir)}` : ''}`;
        const text = redact(chatText(this.transcript, this.chatTitle(), { about }));
        let target: string;
        if (dir) {
            const file = this.exportedChat?.chat === this.chatId ? this.exportedChat.file : await this.freeChatFile(dir, 'md');
            this.exportedChat = { chat: this.chatId, file };
            target = path.join(dir, file);
        } else {
            const picked = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.file('chat-history.md'), filters: { Markdown: ['md'] } });
            if (!picked) {
                return;
            }
            target = picked.fsPath;
        }
        await writeFile(target, text, 'utf8');
        const open = await vscode.window.showInformationMessage(`Saved the whole chat as ${path.basename(target)}${dir ? ' in this project. It goes along when you zip the project.' : '.'}`, 'Open');
        if (open) {
            await vscode.window.showTextDocument(vscode.Uri.file(target));
        }
    }

    /** The open chat's own name (Rename), told to the panel's header; undefined: named by its first request. */
    private setChatName(name: string | undefined): void {
        this.chatName = name;
        this.sink?.post({ type: 'chatTitle', title: name });
    }

    private chatTitle(): string {
        if (this.chatName) {
            return this.chatName;
        }
        const first = this.transcript.find((m) => m.type === 'turnStart' && !m.quiet);
        return first?.type === 'turnStart' ? first.prompt.replace(/\s+/g, ' ').slice(0, 80) : 'FreeAgentCoder chat';
    }

    /** Roughly what a model spends on a task: this user's own average, or a typical small task until there is one. */
    private typicalTaskTokens(): { tokens: number; basis: string } {
        const stats = this.usage.taskStats(30);
        if (stats.tasks >= 3 && stats.tokens > 0) {
            return { tokens: Math.round(stats.tokens / stats.tasks), basis: 'your average task' };
        }
        return { tokens: 6_000, basis: 'a typical small task' };
    }

    /** Runs a chore through the agent loop with Fyx as the "model": the same cards, permissions and Stop, and no tokens. */
    private async runFyx(cwd: string, prompt: string, plan: FyxPlan, shown = prompt): Promise<void> {
        const typical = this.typicalTaskTokens();
        const savedNote = `**Fyx** did this on your machine without an AI model: 0 tokens, about ${compactNumber(typical.tokens)} saved compared with ${typical.basis}.`;
        this.router.replaceChain([{ provider: new FyxProvider(plan, savedNote), model: FYX_MODEL, contextWindow: 1_000_000, label: 'Fyx' }]);
        this.fyxTurn = { kind: plan.kind, saved: typical.tokens, prompt, learned: plan.kind === 'learned' };
        this.introduceFyx();
        await this.session.run(cwd, shown, {
            tier: 'fast',
            tierReason: 'Fyx: an everyday task, done on your machine with no AI model',
            pinned: false,
            notes: [`Fyx: ${plan.intro}`],
            agentPrompt: prompt,
            playbooks: [],
            release: false,
            correction: false,
            attachments: [],
            lessons: 0,
            openPreview: plan.open,
        });
    }

    /** Once, the first time Fyx does a task: what it is, and how to turn it off. */
    private introduceFyx(): void {
        const shown = 'freeagentcoder.fyx.introduced';
        if (this.context.globalState.get<boolean>(shown)) {
            return;
        }
        void this.context.globalState.update(shown, true);
        void vscode.window
            .showInformationMessage(
                'Meet Fyx. Everyday tasks like zipping a folder, git, installing packages and running scripts now run on your machine without an AI model, so they finish in seconds and use no tokens. It still asks before running anything.',
                'Got it',
                'Turn Fyx off',
            )
            .then((choice) => {
                if (choice === 'Turn Fyx off') {
                    void vscode.workspace.getConfiguration('freeagentcoder').update('fyx', false, vscode.ConfigurationTarget.Global);
                }
            });
    }

    /** Watches what the agent runs, so a request it settled with one command can be done by Fyx next time. */
    private watchTurn(message: ToWebview): void {
        if (message.type !== 'toolEnd') {
            return;
        }
        if (message.tool === 'run_command' && message.display?.type === 'command' && !message.display.background) {
            this.turnWatch.runs.push({ command: message.display.command, ok: message.ok });
            // A command that passed after the latest edit: the change was checked.
            if (this.turnWatch.edits > 0) {
                this.turnWatch.okAfterEdit = message.ok;
            }
        } else if (message.tool === 'check_api') {
            // The step-by-step builder's API step passes on its last check_api.
            this.turnWatch.api = message.ok;
        } else if (message.ok && !LOOK_ONLY_TOOLS.has(message.tool)) {
            // make_deck, find_image, write_file, edit_file…: the task did work beyond its commands, so it is no chore.
            this.turnWatch.edits++;
            this.turnWatch.okAfterEdit = false;
        }
    }

    private async projectChecks(root: string): Promise<ProjectCheck[]> {
        const cached = this.checksCache;
        if (cached && cached.root === root && Date.now() - cached.at < 60_000) {
            return cached.checks;
        }
        try {
            const checks = await detectChecks(root);
            this.checksCache = { root, at: Date.now(), checks };
            return checks;
        } catch (error) {
            this.errorLog.add({ kind: 'extension', source: 'Project checks', message: errorMessage(error), recovered: true, action: 'Continued without detected checks' });
            return [];
        }
    }

    /**
     * Every model in the chain whose key has spent its day on it is set aside until that day comes back (kept in the
     * usage store, so this holds after a restart): a task starts on a model that can answer, not by trying each spent one.
     */
    private setAsideSpent(): void {
        const spent = this.usage.spentNow();
        for (const entry of this.router.chain) {
            const owner = this.chain.ownerOf(entry);
            const until = owner && (spent[`${owner.keyId}|${entry.model}`] ?? spent[`${owner.keyId}|${owner.model}`]);
            if (until) {
                this.router.setAside(entry, until);
            }
        }
    }

    /** The keys that can be used now, for the key check's "asked once for these keys". */
    private activeKeyIds(): string[] {
        return (this.lastSettings?.keys ?? []).filter((k) => k.enabled && k.status !== 'invalid').map((k) => k.id);
    }

    /**
     * Whether this task's models have room for a new build (usage/buildCheck.ts): each Gemini model counted on its own
     * day's free requests, spent ones at none until they come back, and providers with no daily limit as able to carry on.
     */
    private buildKeyCheck(): (BuildCheck & { keySet: string }) | undefined {
        const views = this.lastSettings?.keys ?? [];
        const now = Date.now();
        const spent = this.usage.spentNow(now);
        const learned = this.usage.learnedDailyLimits();
        const supply: Supply[] = [];
        for (const entry of this.router.chain) {
            const owner = this.chain.ownerOf(entry);
            if (!owner) {
                continue;
            }
            const backAt = spent[`${owner.keyId}|${entry.model}`] ?? spent[`${owner.keyId}|${owner.model}`];
            const left = owner.provider === 'gemini' ? Math.max(0, (learned[owner.keyId] ?? GEMINI_FREE_PER_MODEL) - this.usage.modelUsedToday(owner.keyId, entry.model, now)) : undefined;
            supply.push({
                key: views.find((k) => k.id === owner.keyId)?.label ?? entry.label ?? owner.provider,
                provider: owner.provider,
                model: entry.model,
                left,
                backAt,
                fallback: entry.fallback || owner.provider === 'groq',
            });
        }
        if (!supply.length) {
            return undefined;
        }
        const active = this.activeKeyIds();
        return { ...checkBuildKeys({ need: BUILD_REQUESTS, supply, keys: active.length || new Set(supply.map((s) => s.key)).size, now }), keySet: keySetOf(active) };
    }

    /** The held build's check, in the chat: the request, then what it needs against what is left, with the two choices. */
    private async keyCheckTurn(prompt: string, check: BuildCheck): Promise<void> {
        if (check.level === 'ok') {
            return;
        }
        const turnId = `turn-${Date.now().toString(36)}-keys${++this.quickTurns}`;
        const at = Date.now();
        this.post({ type: 'turnStart', turnId, prompt, tier: 'fast', tierReason: 'Checked on this computer before starting, with no AI model', pinned: false, playbooks: [], at, quiet: true });
        this.post({ type: 'keyCheck', turnId, level: check.level, title: check.title, detail: check.detail, need: check.need, strongLeft: check.strongLeft, sources: check.sources });
        this.post({ type: 'turnEnd', turnId, reason: 'completed', steps: 0, durationMs: Date.now() - at, tokens: 0, files: [], canUndo: false, quiet: true });
        await this.saveChat();
    }

    /** A warning, before work starts, when today's remaining limits may not cover a task of this size. */
    private forecast(shape: TaskShape): TurnPlan['capacity'] {
        const left = this.lastSettings?.overview.promptsLeft;
        if (!left) {
            return undefined;
        }
        const { expected } = requestsNeeded(this.usage.taskStats(7), shape);
        const risk = capacityRisk(left, expected);
        // Quick questions are cheap: only speak up when they clearly won't fit.
        if (!risk || risk === 'ok' || (shape.tier === 'fast' && risk === 'tight')) {
            return undefined;
        }
        return { level: risk, ...capacityMessage(risk, left, expected) };
    }

    /** The reader models for a task's attachments, built from the keys that can serve each job. */
    /** Reads the text in images on this computer: no key, no request, no quota. */
    private localImageReader(): AttachmentReaders['localImages'] {
        const dir = path.join(this.context.globalStorageUri.fsPath, 'ocr');
        return async (images, signal, progress) => {
            try {
                return await readImagesLocally(
                    images.map((image, index) => ({ name: image.name ?? `image ${index + 1}`, bytes: Buffer.from(image.data, 'base64') })),
                    { dir, progress, signal },
                );
            } catch (error) {
                if (signal.aborted) {
                    throw error;
                }
                this.errorLog.add({
                    kind: 'extension',
                    source: 'Text reader',
                    message: errorMessage(error),
                    recovered: true,
                    action: 'Asked a vision model to read the image instead',
                });
                return [];
            }
        };
    }

    /** check_document's look at the rendered pages: Gemini reads the PDF, with the user's keys, least used first. */
    private async reviewDocument(pdf: Uint8Array, name: string, signal: AbortSignal): Promise<string | undefined> {
        const gemini = (await this.routableKeys()).filter((k) => k.provider === 'gemini');
        if (!gemini.length) {
            return undefined;
        }
        const result = await this.readPdfWithAnyGemini(gemini, { bytes: pdf, name, request: this.lastPrompt ?? '', prompt: DOCUMENT_REVIEW_PROMPT, maxOutputTokens: 2_000, signal });
        return result.text;
    }

    /**
     * A PDF read by Gemini with whatever free quota is left: each key, least
     * used first, and on each key every PDF-capable model, since the free tier
     * counts each model separately.
     */
    private async readPdfWithAnyGemini(
        keys: RoutableKey[],
        opts: { bytes: Uint8Array; name: string; request: string; prompt?: string; maxOutputTokens?: number; signal: AbortSignal },
    ): Promise<Awaited<ReturnType<typeof readPdfWithGemini>>> {
        const load = (id: string) => this.usage.today(id).requests;
        let lastError: unknown;
        let quotaOnly = true;
        for (const key of [...keys].sort((a, b) => load(a.id) - load(b.id))) {
            for (const model of PDF_READER_MODELS) {
                try {
                    const result = await readPdfWithGemini({ apiKey: key.secret, model, ...opts });
                    this.usage.record(key.id, { ok: true, inputTokens: result.inputTokens, outputTokens: result.outputTokens });
                    return result;
                } catch (error) {
                    if (opts.signal.aborted) {
                        throw error;
                    }
                    lastError = error;
                    if (/quota|RESOURCE_EXHAUSTED|rate.?limit|\b429\b/i.test(errorMessage(error))) {
                        continue; // this model's free allowance is used up on this key: the next model has its own
                    }
                    quotaOnly = false;
                    this.usage.record(key.id, { ok: false, inputTokens: 0, outputTokens: 0 });
                    this.errorLog.add({ kind: 'provider', source: `Gemini · ${key.label}`, message: errorMessage(error), recovered: true, action: 'Tried the next Gemini key for the PDF' });
                    break;
                }
            }
        }
        throw quotaOnly
            ? new Error(`the free Gemini allowance for reading pages is used up for today on every key and model (about 20 a day each); it resets within 24 hours, or add another Gemini key`)
            : lastError;
    }

    private attachmentReaders(keys: RoutableKey[], request: string): AttachmentReaders {
        const load = (id: string) => this.usage.today(id).requests;
        const readers: AttachmentReaders = {};

        const vision = this.chain.build(planVisionRoute(keys, load));
        if (vision.length) {
            const router = new ModelRouter(vision);
            readers.images = (images, signal) => describeImages(router, images, request, signal);
        }

        const gemini = keys.filter((k) => k.provider === 'gemini').sort((a, b) => load(a.id) - load(b.id));
        if (gemini.length) {
            readers.scannedPdf = (bytes, name, signal) => this.readPdfWithAnyGemini(gemini, { bytes, name, request, signal });
        }

        const deep = this.chain.build(planRoute(keys, AUTO_MODEL, 'deep', load).steps);
        if (deep.length) {
            const router = new ModelRouter(deep);
            readers.digest = (name, text, signal) => digestDocument(router, name, text, request, signal);
        }
        return readers;
    }

    /** After a completed correction, a fast model turns it into lessons for future tasks. */
    private async learn(turnId: string, candidate: { prompt: string; evidence: string }): Promise<void> {
        const folder = vscode.workspace.workspaceFolders?.[0];
        const report = this.session.lastReply();
        if (!folder || !report) {
            return;
        }
        try {
            const keys = await this.routableKeys();
            const entries = this.chain.build(planRoute(keys, AUTO_MODEL, 'fast', (id) => this.usage.today(id).requests).steps);
            if (!entries.length) {
                return;
            }
            const root = folder.uri.fsPath;
            const existing = this.memory.list(root).map((l) => l.text);
            const reply = await complete(
                new ModelRouter(entries),
                LEARN_SYSTEM,
                learnPrompt({ correction: candidate.prompt, evidence: candidate.evidence, report, existing }),
                AbortSignal.timeout(60_000),
            );
            const learned = parseLessons(reply.text).flatMap((lesson) => {
                const saved = this.memory.add({ text: redact(lesson.text), scope: lesson.scope, source: 'correction', root });
                return saved?.added ? [lessonView(saved.lesson)] : [];
            });
            if (learned.length) {
                this.telemetry.learned('lesson', learned.length);
                this.fleet.add(
                    'lessons',
                    learned.filter((l) => l.scope === 'global' && isShareableRule(l.text)).map((l) => ({ text: l.text, stack: this.projectStack() })),
                );
            }
            if (learned.length && this.transcript.some((m) => m.type === 'turnStart' && m.turnId === turnId)) {
                this.post({ type: 'learned', turnId, lessons: learned });
                if (this.historyMode === 'on') {
                    await this.saveChat();
                }
            }
        } catch (error) {
            this.errorLog.add({ kind: 'agent', source: 'Learning', message: errorMessage(error), recovered: true, action: 'Skipped saving a lesson from this correction' });
        }
    }

    /** The project's own description: its README, or the overview in docs/, first part only. */
    private async projectOverview(cwd: string): Promise<{ path: string; text: string; included: string[] } | undefined> {
        const names = await readdir(cwd).catch(() => [] as string[]);
        const docs = await readdir(path.join(cwd, 'docs')).catch(() => [] as string[]);
        const candidates = [
            ...names.filter((n) => /^readme(\.md|\.txt)?$/i.test(n)),
            ...docs.filter((n) => /overview|architecture|how-it-works|design|guide|readme/i.test(n) && /\.md$/i.test(n)).map((n) => `docs/${n}`),
        ];
        for (const relative of candidates) {
            const content = await readFile(path.join(cwd, relative), 'utf8').catch(() => undefined);
            // A README that is only a title or a badge says nothing worth sending.
            if (content && content.trim().length > 400 && !content.includes(String.fromCharCode(0))) {
                const block = mentionBlock([{ path: relative, content: content.slice(0, OVERVIEW_CHARS) }]);
                return { path: relative, text: block.text, included: content.length <= OVERVIEW_CHARS ? block.included : [] };
            }
        }
        return undefined;
    }

    /** The project's most-used code files, cut to a budget: what an explanation should come from. */
    private async mainFilesBlock(cwd: string): Promise<{ text: string; included: string[] } | undefined> {
        const files = await keyFiles(cwd, 4).catch(() => []);
        let left = MAIN_FILES_CHARS;
        const chosen: { path: string; content: string }[] = [];
        for (const file of files) {
            if (left < 800) {
                break;
            }
            const content = file.content.slice(0, Math.min(left, MAIN_FILE_CHARS));
            chosen.push({ path: file.path, content });
            left -= content.length;
        }
        if (!chosen.length) {
            return undefined;
        }
        const block = mentionBlock(chosen);
        // Only files sent whole count as read; a cut one must be opened before it is edited.
        return { text: block.text, included: block.included.filter((p) => files.find((f) => f.path === p)?.content.length === chosen.find((c) => c.path === p)?.content.length) };
    }

    private async mentionedFiles(cwd: string, prompt: string): Promise<{ text: string; included: string[]; names: string[] }> {
        const files: { path: string; content: string }[] = [];
        for (const mention of mentionedPaths(prompt)) {
            const abs = path.resolve(cwd, mention);
            if (path.relative(cwd, abs).startsWith('..')) {
                continue;
            }
            const content = await readFile(abs, 'utf8').catch(() => undefined);
            // Binary files and folders are left to the agent.
            if (content !== undefined && !content.includes(String.fromCharCode(0))) {
                files.push({ path: path.relative(cwd, abs).split(path.sep).join('/'), content });
            }
        }
        const block = mentionBlock(files);
        return { ...block, names: files.map((f) => f.path) };
    }

    /** Project files for the @-mention list: found once, then kept for half a minute while the user types. */
    private fileList?: { at: number; files: Promise<string[]> };
    private async findFiles(id: number, query: string): Promise<void> {
        if (!this.fileList || Date.now() - this.fileList.at > 30_000) {
            const files = vscode.workspace
                .findFiles('**/*', '{**/node_modules/**,**/.git/**,**/dist/**,**/out/**,**/.next/**,**/build/**,**/.venv/**,**/__pycache__/**}', 5_000)
                .then((uris) => uris.map((uri) => vscode.workspace.asRelativePath(uri, false)));
            this.fileList = { at: Date.now(), files: Promise.resolve(files) };
        }
        const files = await this.fileList.files.catch(() => [] as string[]);
        this.post({ type: 'fileMatches', id, files: rankFiles(files, query) });
    }

    private async relevantFiles(cwd: string, prompt: string): Promise<SearchHit[]> {
        const terms = new Set(tokenize(prompt)).size;
        // Making something new: files that share its words (an old build script, a guide) are coincidence, and reading them costs steps.
        if (!terms || asksForSomethingNew(prompt)) {
            return [];
        }
        try {
            const hits = await this.session.relevantFiles(cwd, prompt, 8);
            return hits.filter((hit) => hit.matched.length >= Math.min(2, terms)).slice(0, 6);
        } catch (error) {
            this.errorLog.add({ kind: 'extension', source: 'Code search', message: errorMessage(error), recovered: true, action: 'Continued without attaching files' });
            return [];
        }
    }

    private onAttempt(key: RoutableKey, model: string): void {
        const turnId = this.session.turnId;
        if (!turnId) {
            return;
        }
        this.post({ type: 'model', turnId, providerLabel: providerLabel(key.provider), model, keyLabel: key.label });
        if (model === 'openrouter/free' && this.session.lastTier === 'deep') {
            this.usage.recordWeakFallback();
            if (this.weakModelWarnedTurn !== turnId) {
                this.weakModelWarnedTurn = turnId;
                this.post({
                    type: 'notice',
                    turnId,
                    level: 'warn',
                    message:
                        "This complex task is now running on OpenRouter's free router, which picks whatever free model is available and is much weaker at large builds. See why your other keys are failing in Settings → API Keys.",
                });
            }
        }
    }

    private onCallResult(key: RoutableKey, result: CallResult): void {
        if (result.ok && this.session.turnId) {
            this.turnModel = { provider: key.provider, model: result.model };
        }
        // A provider error the next call got past is not why a task stops: kept, it named later stops after a hiccup
        // the task had already recovered from.
        if (result.ok) {
            this.lastFailure = undefined;
        }
        if (this.session.turnId) {
            this.turnRequests++;
        }
        this.usage.record(key.id, {
            ok: result.ok,
            inputTokens: result.usage?.inputTokens ?? 0,
            outputTokens: result.usage?.outputTokens ?? 0,
        });
        const error = result.error;
        const detail = error ? `${error.kind.replace(/_/g, ' ')}: ${error.message.replace(/^\w+:\s*/, '').slice(0, 200)}` : undefined;
        this.usage.recordCall(key.id, result.model, { ok: result.ok, latencyMs: result.latencyMs, error: detail });
        if (result.ok) {
            this.usage.recordSpeed(key.provider, { ms: result.latencyMs, inputTokens: result.usage?.inputTokens ?? 0 });
            this.usage.countModelCall(key.id, key.provider, result.model);
        }
        if (!error || !detail) {
            return;
        }
        const auth = isAuthFailure(error);
        const daily = error.kind === 'rate_limit' && (error.scope === 'day' || isDailyLimit(error.message));
        this.lastFailure = `${key.provider}:${daily ? 'daily-limit' : error.kind.replace(/_/g, '-')}`;
        if (daily) {
            // Kept until the quota really comes back, across restarts, so no task starts by trying it again.
            this.usage.markSpent(key.id, result.model, dailyResetAt(key.provider, Date.now(), error.retryAfterMs));
            this.setAsideSpent();
        }
        this.usage.setLastError(key.id, detail);
        this.errorLog.add({
            kind: 'provider',
            source: `${providerLabel(key.provider)} · ${key.label}`,
            message: detail,
            recovered: !auth,
            action: auth
                ? 'Marked the key invalid and stopped using it'
                : daily
                  ? 'Set the key aside until its daily limit resets; the next key took over'
                  : 'Handed the request to the next key or model',
        });
        if (error.kind === 'rate_limit') {
            this.usage.recordRateLimit(key.id);
            const limit = dailyLimitFrom(error.message);
            if (limit) {
                this.usage.learnDailyLimit(key.id, limit);
            }
            if (daily) {
                // Without a retry time, look again in a few hours rather than hammering a spent key.
                this.usage.markExhausted(key.id, Date.now() + (error.retryAfterMs ?? 4 * 3_600_000));
                this.warnDailyLimit(key, result.model);
            } else {
                this.usage.setCooldown(key.id, Date.now() + (error.retryAfterMs ?? 60_000));
            }
        } else if (auth) {
            const reason = error.message.replace(/^\w+:\s*/, '').slice(0, 160);
            if (this.keys.get(key.id)) {
                void this.keys.update(key.id, { invalidReason: reason });
            } else {
                this.usage.setInvalid(key.id, reason);
            }
        }
    }

    /**
     * Says so once per task when a key runs out of daily quota, calmly and as it is: the other keys carry on, then the
     * free trial as a backup, and the key comes back by itself when its limit resets. It used to say the task pauses,
     * while the trial was right there behind the keys.
     */
    private warnDailyLimit(key: RoutableKey, model?: string): void {
        const turnId = this.session.turnId;
        const said = `${key.id}|${model ?? ''}`;
        if (!turnId || this.dailyWarned.has(said)) {
            return;
        }
        this.dailyWarned.add(said);
        const backup = vscode.workspace.getConfiguration('freeagentcoder').get<boolean>('freeTrial', true) && !this.usage.invalidReason(TRIAL_PROVIDER);
        // Free limits are per model (Gemini: 20 requests a day each), so the model is named: "Gemini · Agentic CLI is out
        // of today's free requests" read as the whole key being spent while its other models still answered (28 Nov).
        const what = model ? `${providerLabel(key.provider)} · ${model.replace(/^.*\//, '')} (${key.label})` : `${providerLabel(key.provider)} · ${key.label}`;
        this.post({
            type: 'notice',
            turnId,
            level: 'info',
            message: `${what} has used today's free requests, so the next model carries on${backup ? ', then the free trial if every one runs out' : ''}. It comes back by itself when its limit resets.`,
        });
    }

    private logTask(entry: SessionLogEntry): void {
        this.errorLog.add(entry);
        if (entry.recovered) {
            this.usage.recordRecovery();
        }
    }

    /** At the end of a task: the MCP server that would have helped with it, suggested once, in the chat, with Connect. */
    private async mcpTipAfter(end: Extract<ToWebview, { type: 'turnEnd' }>, text: string, root: string): Promise<void> {
        const shown = this.context.globalState.get<Record<string, number>>(MCP_TIPS, {});
        const connected = new Set((await this.mcp.servers().catch(() => [])).map((server) => server.name));
        const tip = mcpTip({ text, web: !!end.preview || !!end.worked, suits: await suitsProject(root), connected, shown, now: Date.now() });
        if (!tip) {
            return;
        }
        await this.context.globalState.update(MCP_TIPS, { ...shown, [tip.id]: Date.now() });
        this.post({ type: 'notice', turnId: end.turnId, level: 'info', message: tip.text, action: { label: 'Connect', mcp: tip.id } });
    }

    /**
     * After the dev server was started with no model: once the site answers, the server its pages call must answer
     * too. It is given a minute and a half (a first run can download a database); still silent, the person is told
     * plainly what will fail and how to get it fixed, before they meet "Failed to fetch".
     */
    private async checkApiBehind(turnId: string, root: string): Promise<void> {
        const targets = await apiTargets(root).catch(() => [] as string[]);
        if (!targets.length) {
            return;
        }
        const until = Date.now() + 90_000;
        let silent = targets;
        while (Date.now() < until) {
            await new Promise((resolve) => setTimeout(resolve, 5_000));
            silent = (await Promise.all(targets.map(async (t) => ((await answers(t)) ? undefined : t)))).filter((t): t is string => !!t);
            if (!silent.length) {
                return;
            }
        }
        this.post({
            type: 'notice',
            turnId,
            level: 'warn',
            message: `The site is up, but the API its pages call (${silent.join(', ')}) is not answering, so signing in and loading data will fail. Its server may have stopped with an error. Say "fix the API" and FreeAgentCoder will read its output, fix it and check it answers.`,
        });
    }

    private async afterTurn(end: Extract<ToWebview, { type: 'turnEnd' }>): Promise<void> {
        void this.context.globalState.update(BUSY_MODELS, this.router.busyModels());
        const fyx = this.fyxTurn;
        this.fyxTurn = undefined;
        const watched = this.turnWatch;
        if (this.taskClock && !fyx && !this.release) {
            this.taskClock.ms += end.durationMs;
            if (end.reason === 'completed') {
                void this.context.globalState.update(TASK_TIMES, rememberTask(this.context.globalState.get<PastTask[]>(TASK_TIMES, []), { kind: this.taskClock.kind, ms: this.taskClock.ms, at: Date.now() }));
                this.taskClock = undefined;
            }
        }
        // What the person does, for the welcome screen's suggestions: kept on this computer, never sent anywhere.
        const prompt = fyx?.prompt ?? watched.prompt;
        const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        if (prompt && root && !this.release && !/^continue\b/i.test(prompt.trim())) {
            this.habits.add({
                kind: fyx ? `fyx:${fyx.kind}` : this.turnShape.kind,
                prompt: prompt.slice(0, 200),
                at: Date.now(),
                outcome: end.reason === 'completed' || end.reason === 'budget' || end.reason === 'aborted' || end.reason === 'max_steps' ? end.reason : 'error',
                workspace: root,
                chatId: this.chatId,
            });
            this.scheduleSettings();
            void this.writeTodayForFyx();
        }
        if (fyx) {
            if (end.reason === 'completed') {
                this.usage.recordFyx(fyx.saved);
                this.telemetry.fyxDone(fyx.saved, !!fyx.learned);
                if (fyx.learned) {
                    void this.learned().used(fyx.prompt);
                }
            }
            this.turnRequests = 0;
            this.telemetry.taskFinished(end.reason === 'completed' ? 'done' : end.reason === 'aborted' ? 'stopped' : 'failed', `fyx:${fyx.kind}`, 'fyx', undefined, 'fyx');
            // Started with no model: still looked at behind its pages, so a site whose API is down is not called running.
            if (end.reason === 'completed' && /^run-(?:dev|start)$/.test(fyx.kind) && root) {
                void this.checkApiBehind(end.turnId, root);
            }
            return;
        }
        if (root && prompt && !this.release && !end.quiet && end.reason === 'completed') {
            void this.mcpTipAfter(end, `${prompt}\n${this.lastPrompt ?? ''}`, root).catch(() => undefined);
        }
        // The agent settled a short request with one command and nothing else: Fyx can do it next time.
        if (end.reason === 'completed' && watched.edits === 0 && watched.runs.length === 1 && watched.runs[0]!.ok && this.fyxEnabled() && this.features.learning) {
            const command = watched.runs[0]!.command;
            void this.learned()
                .learn(watched.prompt, command)
                .then((added) => {
                    if (!added) {
                        return;
                    }
                    this.telemetry.learned('shortcut');
                    const pattern = chorePattern(watched.prompt, command);
                    if (pattern) {
                        this.fleet.add('fyx', [pattern]);
                    }
                });
        }
        // What the task taught: its outcome (held until the next request shows whether it was corrected) and the errors it hit.
        const stack = this.projectStack();
        this.rated.set(end.turnId, { kind: this.turnShape.kind, ...this.turnModel });
        if (this.rated.size > 50) {
            this.rated.delete(this.rated.keys().next().value!);
        }
        if (this.pendingOutcome) {
            this.fleet.add('outcomes', [this.pendingOutcome]);
        }
        const errors = this.session.turnErrors();
        this.pendingOutcome = {
            kind: this.turnShape.kind,
            tier: this.turnShape.tier,
            ...this.turnModel,
            completed: end.reason === 'completed',
            corrected: false,
            steps: end.steps,
            tokens: end.tokens,
            durationMs: end.durationMs,
            paused: end.reason === 'budget',
            repeatedErrors: errors.reduce((n, e) => n + e.repeats, 0),
            // For an explanation or a question, the answer is the work.
            worked: end.worked === true || this.turnShape.kind === 'question' || this.turnShape.kind === 'explain',
        };
        this.fleet.add('errors', errors.map((e) => ({ ...e, stack })));
        void this.fleet.flush();
        const turnRequests = this.turnRequests;
        this.usage.recordTask({
            tokens: end.tokens,
            requests: turnRequests,
            completed: end.reason === 'completed',
            durationMs: end.durationMs,
            tier: this.session.lastTier ?? 'fast',
            corrected: !!watched.correction,
        });
        this.turnRequests = 0;
        this.dailyWarned.clear();
        const shape = {
            // A correction means the previous answer was not right: counted against accuracy.
            corrected: !!watched.correction,
            changedCode: watched.edits > 0,
            verified: !!watched.okAfterEdit,
            requests: turnRequests,
            tokens: end.tokens,
        };
        const whole = joinParts(this.pausedPart?.shape, shape);
        if (end.reason === 'budget') {
            // Paused at its token limit: counted with the part that carries it on. Each pause was a failed task, so one
            // finished in three parts counted as two failures and one success, and token-limit led the reasons to stop.
            this.pausedPart = { specialist: this.lastSpecialist, shape: whole, kind: this.pausedPart?.kind ?? this.turnShape.kind };
        } else {
            this.pausedPart = undefined;
            // A finished task that changed files is one that helped: counted for the rating card.
            if (end.reason === 'completed' && whole.changedCode && !whole.corrected) {
                this.noteGoodTask();
            }
            this.telemetry.taskFinished(
                end.reason === 'completed' ? 'done' : end.reason === 'aborted' ? 'stopped' : 'failed',
                failureCause(end.reason, end.cause, this.lastFailure),
                this.lastSpecialist,
                whole,
                this.turnShape.kind,
            );
            if (end.reason === 'completed' && !this.release) {
                if (FYX_BETA) {
                    void afterTaskDone(this.context, this.liveFeed.awayDuringTask(), this.turnHadImage, this.pillOffer());
                }
            }
            if (!this.release) {
                // The first-run checklist: a question answered, a change made, or a test run, ticked off.
                const tested = watched.prompt === TEST_PROMPT || this.turnTested;
                const next = afterTask(this.context.globalState.get<FirstRunState>(FIRST_RUN_KEY), { completed: end.reason === 'completed', changedCode: whole.changedCode, tested });
                void this.context.globalState.update(FIRST_RUN_KEY, next);
            }
            this.turnTested = false;
        }
        this.lastFailure = undefined;
        void vscode.commands.executeCommand('setContext', 'freeagentcoder.hasRunTask', true);
        const candidate = this.learning;
        this.learning = undefined;
        if (this.release) {
            // A release check's chats are its report, not the person's history.
        } else if (this.historyMode === 'on') {
            await this.saveChat();
        } else if (this.historyMode === 'ask' && !this.consentShown) {
            this.consentShown = true;
            this.sink?.post({ type: 'historyConsent' });
        }
        if (candidate && end.reason === 'completed' && this.features.learning) {
            await this.learn(end.turnId, candidate);
        }
    }

    /**
     * Saved while a task runs, at most once a minute, up to its last finished step. A chat used to be saved only when its
     * task ended, so closing VS Code in the middle of a build left nothing to continue from (17 Dec).
     */
    private saveWhileRunning(): void {
        if (this.historyMode !== 'on' || Date.now() - this.lastRunningSave < 60_000) {
            return;
        }
        this.lastRunningSave = Date.now();
        void this.saveChat();
    }

    private async saveChat(): Promise<void> {
        // Kept, and named, from its first real request: a chat of only "hi" is not, and "hi" never names one.
        const first = this.transcript.find((m) => m.type === 'turnStart' && !m.quiet);
        if (this.historyMode !== 'on' || !first || first.type !== 'turnStart') {
            return;
        }
        const { messages, todos } = this.session.snapshot();
        try {
            await this.history.save({
                id: this.chatId,
                // A name the person gave stays; otherwise the first real request names it.
                title: this.chatName ?? titleOf(first.prompt),
                ...(this.chatName ? { renamed: true } : {}),
                workspace: vscode.workspace.workspaceFolders?.[0]?.name,
                createdAt: this.chatCreatedAt,
                updatedAt: Date.now(),
                turns: this.transcript.filter((m) => m.type === 'turnStart' && !m.quiet).length,
                messages,
                todos,
                // The next steps under a task are true when it ends, not when the chat is opened again days later.
                transcript: this.transcript.map((m) => (m.type === 'turnEnd' && m.next ? { ...m, next: undefined } : m)),
            });
            await this.postHistory();
        } catch (error) {
            this.errorLog.add({ kind: 'extension', source: 'Chat history', message: errorMessage(error), recovered: false, action: 'This chat was not saved' });
        }
    }

    private async openChat(id: string): Promise<void> {
        if (this.session.running) {
            this.toast('Stop the current task before opening another chat.', 'error');
            return;
        }
        if (id === this.chatId) {
            this.sink?.post({ type: 'focusInput' });
            return;
        }
        // Another chat: what this one was going to do by itself stops here.
        this.cancelResume(false);
        this.carryOn = false;
        const record = await this.history.load(id);
        if (!record) {
            this.toast("That chat couldn't be found. It may have been deleted.", 'error');
            await this.postHistory();
            return;
        }
        await this.saveChat();
        await this.session.restore(record.messages ?? [], record.todos ?? []);
        // "Continue" in a reopened chat goes on at the last task's tier: it was quick, with no way to stop its own servers.
        const lastStart = [...(record.transcript ?? [])].reverse().find((m) => m.type === 'turnStart');
        if (lastStart?.type === 'turnStart' && lastStart.tier) {
            this.session.lastTier = lastStart.tier;
        }
        this.chatId = record.id;
        this.chatCreatedAt = record.createdAt;
        this.chatName = record.renamed ? record.title : undefined;
        this.transcript = closeUnfinished(record.transcript ?? []);
        this.learning = undefined;
        this.sink?.post({ type: 'reset' });
        for (const event of this.transcript) {
            this.sink?.post(event);
        }
        this.sink?.post({ type: 'chatTitle', title: this.chatName });
        this.sink?.post({ type: 'usage', ...this.session.usageInfo() });
        this.sink?.post({ type: 'focusInput' });
        await this.postHistory();
        const here = vscode.workspace.workspaceFolders?.[0]?.name;
        if (record.workspace && here && record.workspace !== here) {
            this.toast(`This chat was in the "${record.workspace}" folder. Files it mentions may not exist here.`, 'info');
        }
    }

    private async clearHistory(): Promise<void> {
        const choice = await vscode.window.showWarningMessage(
            'Delete all saved chats?',
            { modal: true, detail: 'Every saved conversation is removed from this computer. The chat that is open now stays open.' },
            'Delete All',
        );
        if (choice !== 'Delete All') {
            return;
        }
        await this.history.clear();
        this.chatId = newChatId();
        this.chatCreatedAt = Date.now();
        this.chatName = undefined;
        await this.postHistory();
        this.toast('All saved chats were deleted.', 'info');
    }

    private async setHistoryMode(mode: 'on' | 'off'): Promise<void> {
        if (mode !== 'on' && mode !== 'off') {
            return;
        }
        this.historyMode = mode;
        this.consentShown = true;
        await this.context.globalState.update(HISTORY_KEY, mode);
        if (mode === 'on') {
            await this.saveChat();
        }
        await this.postHistory();
        this.toast(mode === 'on' ? 'Chats will be saved on this computer.' : "Chats won't be saved. Chats you already saved stay until you delete them.", 'info');
    }

    private async postHistory(): Promise<void> {
        this.sink?.post({ type: 'history', mode: this.historyMode, chats: await this.history.list(), currentId: this.chatId });
    }

    private postLogs(): void {
        this.sink?.post({ type: 'logs', entries: this.errorLog.list().slice(0, 150), stats: this.errorLog.stats() });
    }

    private scheduleLogs(): void {
        if (this.logsTimer) {
            return;
        }
        this.logsTimer = setTimeout(() => {
            this.logsTimer = undefined;
            this.postLogs();
        }, 1_000);
    }

    private async copyDiagnostics(): Promise<void> {
        const usable = await this.routableKeys();
        const providers = [...new Set(usable.map((k) => providerLabel(k.provider)))];
        const version = String((this.context.extension.packageJSON as { version?: string }).version ?? 'unknown');
        const off = Object.entries(this.features)
            .filter(([, on]) => !on)
            .map(([id]) => id);
        const report = this.errorLog.report([
            `FreeAgentCoder diagnostics, ${new Date().toISOString()}`,
            `Extension ${version} · VS Code ${vscode.version} · ${process.platform}`,
            `Active keys: ${usable.length} (${providers.join(', ') || 'none'}). Key values are never included.`,
            `Model: ${this.model} · Permission mode: ${this.mode} · History: ${this.historyMode}`,
            `Features turned off: ${off.join(', ') || 'none'}`,
        ]);
        await vscode.env.clipboard.writeText(report);
        this.toast('Diagnostics copied. They contain no API keys.', 'info');
    }

    private async addKey(message: Extract<FromWebview, { type: 'addKey' }>): Promise<void> {
        const reply = (ok: boolean, text: string) => this.post({ type: 'keyResult', requestId: message.requestId, ok, message: text });
        const secret = message.secret.trim();
        if (message.provider === 'cerebras') {
            return reply(false, 'Cerebras keys need a paid account now, so FreeAgentCoder no longer uses them. Add a free Gemini, Groq or OpenRouter key instead.');
        }
        if (!KEY_PROVIDERS.includes(message.provider)) {
            return reply(false, 'Choose a provider.');
        }
        if (!secret) {
            return reply(false, 'Paste your API key.');
        }
        if (/\s/.test(secret)) {
            return reply(false, 'The key contains spaces or line breaks. Copy it again without extra characters.');
        }
        if (secret.length < 16) {
            return reply(false, 'That key looks too short. Make sure you copied all of it.');
        }
        const check = await verifyKey(message.provider, secret);
        if (check.state === 'invalid') {
            return reply(false, check.message);
        }
        try {
            const key = await this.keys.add(message.provider, message.label, secret, check.state === 'valid' ? Date.now() : undefined);
            reply(true, `Saved "${key.label}" on this device. ${check.message}`);
        } catch (error) {
            reply(false, errorMessage(error));
        }
    }

    private async toggleKey(id: string, enabled: boolean): Promise<void> {
        if (this.keys.get(id)) {
            await this.keys.update(id, { enabled });
            return;
        }
        const disabled = this.disabledExternal();
        if (enabled) {
            disabled.delete(id);
        } else {
            disabled.add(id);
        }
        await this.context.globalState.update(DISABLED_EXTERNAL_KEY, [...disabled]);
        this.scheduleSettings(true);
    }

    private async removeKey(id: string): Promise<void> {
        const key = this.keys.get(id);
        if (!key) {
            this.toast('This key comes from an environment variable or the Agentic CLI config. Disable it here, or remove it at its source.', 'error');
            return;
        }
        const choice = await vscode.window.showWarningMessage(
            `Remove the ${providerLabel(key.provider)} key "${key.label}" (••••${key.last4})?`,
            { modal: true, detail: 'The key is deleted from VS Code Secret Storage on this device, along with its usage history.' },
            'Remove Key',
        );
        if (choice !== 'Remove Key') {
            return;
        }
        await this.keys.remove(id);
        this.usage.forget(id);
        this.chain.forget(id);
        this.toast(`Removed "${key.label}".`, 'info');
    }

    private async testKey(id: string): Promise<void> {
        const stored = this.keys.get(id);
        const external = stored ? undefined : (await this.externalKeys()).find((k) => k.id === id);
        const provider = stored?.provider ?? external?.provider;
        const secret = stored ? await this.keys.secret(id) : external?.secret;
        if (!provider || !secret) {
            this.post({ type: 'keyTest', id, ok: false, message: 'This key could not be found. Remove it and add it again.' });
            return;
        }
        const check = await verifyKey(provider, secret);
        this.chain.forget(id);
        if (stored) {
            if (check.state === 'invalid') {
                await this.keys.update(id, { invalidReason: check.message });
            } else if (check.state === 'valid') {
                await this.keys.update(id, { invalidReason: undefined, verifiedAt: Date.now() });
            }
        } else if (check.state !== 'unknown') {
            this.usage.setInvalid(id, check.state === 'invalid' ? check.message : undefined);
        }
        this.post({ type: 'keyTest', id, ok: check.state !== 'invalid', message: check.message });
    }

    private async openFile(filePath: string, line?: number): Promise<void> {
        const folder = vscode.workspace.workspaceFolders?.[0];
        const normalized = filePath.replace(/\\/g, '/');
        const uri = path.isAbsolute(filePath) || !folder ? vscode.Uri.file(filePath) : vscode.Uri.joinPath(folder.uri, normalized);
        try {
            const position = line && line > 0 ? new vscode.Position(line - 1, 0) : undefined;
            await vscode.window.showTextDocument(uri, { preview: true, viewColumn: besideChat(), selection: position ? new vscode.Range(position, position) : undefined });
        } catch {
            this.toast(`Couldn't open ${filePath}.`, 'error');
        }
    }

    /**
     * Shows what a task made, beside the code: a dev server it left running,
     * or a page it wrote, served from this computer so that scripts and
     * modules load as they would on a real site. Only a page inside the open
     * folder or an address on this computer is ever opened.
     */
    private async openPreview(kind: 'file' | 'url', target: string, quiet = false): Promise<void> {
        try {
            let url: string | undefined = target;
            if (kind === 'file') {
                const folder = vscode.workspace.workspaceFolders?.[0];
                url = folder ? await this.previews.urlFor(folder.uri.fsPath, target) : undefined;
            } else if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(target)) {
                return;
            }
            if (!url) {
                return;
            }
            const address = url;
            // Beside the chat, and when it opens by itself at the end of a task, without taking the keyboard from it.
            await vscode.commands
                .executeCommand('simpleBrowser.show', address, { viewColumn: besideChat() ?? vscode.ViewColumn.Beside, preserveFocus: quiet })
                .then(undefined, () => vscode.env.openExternal(vscode.Uri.parse(address)));
        } catch {
            this.toast(`Couldn't open a preview of ${target}.`, 'error');
        }
    }

    private async routableKeys(): Promise<RoutableKey[]> {
        // A release check on the shared pool (--pool): only the free trial, so this computer's own keys stay out of it.
        if (this.release?.pool) {
            return [{ id: TRIAL_PROVIDER, provider: TRIAL_PROVIDER, label: 'FreeAgentCoder free trial', secret: `fact_${this.trialId()}` }];
        }
        const result: RoutableKey[] = [];
        for (const key of this.keys.list()) {
            if (!key.enabled || key.invalidReason) {
                continue;
            }
            const secret = await this.keys.secret(key.id);
            if (secret) {
                result.push({ id: key.id, provider: key.provider, label: key.label, secret });
            }
        }
        const disabled = this.disabledExternal();
        for (const key of await this.externalKeys()) {
            if (disabled.has(key.id) || this.usage.invalidReason(key.id)) {
                continue;
            }
            if (!result.some((k) => k.provider === key.provider && k.secret === key.secret)) {
                result.push(key);
            }
        }
        // No key of their own yet: the free trial, so the first task works straight away.
        // With keys of their own, the trial stays last in line: it carries a task on when every one of their keys is spent,
        // so a task never stops halfway (the bonus, if claimed, is used there too).
        const trialOn = vscode.workspace.getConfiguration('freeagentcoder').get<boolean>('freeTrial', true) && !this.usage.invalidReason(TRIAL_PROVIDER);
        if (trialOn) {
            const label = !result.length ? 'FreeAgentCoder free trial' : this.context.globalState.get<boolean>(BONUS_CLAIMED) ? 'FreeAgentCoder bonus' : 'FreeAgentCoder free trial (backup)';
            result.push({ id: TRIAL_PROVIDER, provider: TRIAL_PROVIDER, label, secret: `fact_${this.trialId()}` });
        }
        return result;
    }

    /**
     * The welcome card: on a fresh install, and once after a release that has
     * one, so everyone sees what changed, the sharing choice and the bonus.
     */
    private async maybeWelcome(): Promise<void> {
        const seen = this.context.globalState.get<string>(WELCOME_SEEN);
        if (seen === WELCOME_VERSION) {
            // The popup was answered; a bonus not yet claimed stays one click away on the welcome screen.
            if (!this.context.globalState.get<boolean>(BONUS_CLAIMED)) {
                const bonus = await this.bonusStatus();
                if (bonus.offered > 0 && bonus.left === 0) {
                    this.sink?.post({ type: 'bonusOffer', tokens: bonus.offered });
                }
            }
            return;
        }
        const bonus = await this.bonusStatus();
        // The version the person has, not the sharing choice's (it said "What's new in 0.6.1" in 0.6.7).
        const version = String(this.context.extension.packageJSON.version ?? '');
        // The trial id is made as soon as the panel opens, so on its own it called every new person an old one (22 Dec).
        const update = !startedWith(this.context.globalState, version) && (seen !== undefined || this.context.globalState.get<string>('freeagentcoder.trialId') !== undefined || !this.telemetry.needsWelcome());
        this.sink?.post({ type: 'welcome', update, version, news: update ? welcomeNews(version) : [], sharing: this.telemetry.state, bonus });
    }

    private async bonusStatus(): Promise<{ offered: number; claimed: boolean; left: number }> {
        const claimed = this.context.globalState.get<boolean>(BONUS_CLAIMED) === true;
        try {
            const response = await fetch(`${SITE_URL}/api/trial/claim`, { headers: { authorization: `Bearer fact_${this.trialId()}` }, signal: AbortSignal.timeout(6_000) });
            const body = (await response.json()) as { tokens?: number; offered?: number };
            return { offered: Number(body.offered) || 0, claimed, left: Number(body.tokens) || 0 };
        } catch {
            return { offered: 0, claimed, left: 0 };
        }
    }

    private async claimBonus(): Promise<{ ok: boolean; tokens: number; reason?: string }> {
        try {
            const response = await fetch(`${SITE_URL}/api/trial/claim`, { method: 'POST', headers: { authorization: `Bearer fact_${this.trialId()}` }, signal: AbortSignal.timeout(10_000) });
            const body = (await response.json()) as { ok?: boolean; tokens?: number; reason?: string };
            if (body.ok) {
                await this.context.globalState.update(BONUS_CLAIMED, true);
                this.scheduleSettings(true);
            }
            return { ok: body.ok === true, tokens: Number(body.tokens) || 0, reason: body.reason };
        } catch (error) {
            return { ok: false, tokens: 0, reason: `Could not reach FreeAgentCoder: ${errorMessage(error)}. Try again in a moment.` };
        }
    }

    /**
     * The prompt for a question about FreeAgentCoder or the user's own setup: their keys, usage, limits, warnings,
     * suggestions and recent problems as Settings shows them (never a key), and the README sections that fit.
     */
    private async selfHelpSystem(prompt: string): Promise<string> {
        const settings = await this.buildSettings();
        const trialOn = vscode.workspace.getConfiguration('freeagentcoder').get<boolean>('freeTrial', true);
        const report = selfReport({ settings, logs: this.errorLog.list(), trial: { on: trialOn, bonusClaimed: this.context.globalState.get<boolean>(BONUS_CLAIMED) === true }, now: Date.now() });
        this.readme ??= await readFile(path.join(this.context.extensionPath, 'README.md'), 'utf8').catch(() => '');
        return selfSystem(report, productNotes(this.readme, prompt));
    }

    /** The README, read once, for answers about how FreeAgentCoder works. */
    private readme?: string;

    /** A random id for the free trial alone, so its daily allowance can be counted. Not linked to anything else. */
    private trialId(): string {
        let id = this.context.globalState.get<string>('freeagentcoder.trialId');
        if (!id) {
            id = crypto.randomUUID();
            void this.context.globalState.update('freeagentcoder.trialId', id);
        }
        return id;
    }

    /** Keys the Agentic CLI would use: environment variables and ~/.agentic/config.json. */
    private async externalKeys(): Promise<ExternalKey[]> {
        let config: AgenticConfig = {};
        try {
            config = await loadConfig();
        } catch {
            // A broken CLI config is reported when the agent starts.
        }
        const found: ExternalKey[] = [];
        const add = (key: ExternalKey) => {
            if (!found.some((k) => k.provider === key.provider && k.secret === key.secret)) {
                found.push(key);
            }
        };
        for (const provider of KEY_PROVIDERS) {
            for (const name of PRESETS[provider]?.keyEnv ?? []) {
                const secret = process.env[name]?.trim();
                if (secret) {
                    add({ id: `env:${name}`, provider, label: name, secret, source: 'env', sourceDetail: `Environment variable ${name}` });
                }
            }
            const secret = config.keys?.[provider]?.trim();
            if (secret) {
                add({ id: `config:${provider}`, provider, label: 'Agentic CLI', secret, source: 'config', sourceDetail: configPath() });
            }
        }
        return found;
    }

    private disabledExternal(): Set<string> {
        return new Set(this.context.globalState.get<string[]>(DISABLED_EXTERNAL_KEY, []));
    }

    private async buildSettings(): Promise<SettingsView> {
        const now = Date.now();
        const stored = this.keys.list();
        const storedSecrets = new Set<string>();
        for (const key of stored) {
            const secret = await this.keys.secret(key.id);
            if (secret) {
                storedSecrets.add(`${key.provider}|${secret}`);
            }
        }

        const views: KeyView[] = stored.map((key) => this.keyView({ ...key, source: 'extension' }, now));
        const disabled = this.disabledExternal();
        for (const key of await this.externalKeys()) {
            if (storedSecrets.has(`${key.provider}|${key.secret}`)) {
                continue;
            }
            views.push(
                this.keyView(
                    {
                        id: key.id,
                        provider: key.provider,
                        label: key.label,
                        last4: key.secret.slice(-4),
                        source: key.source,
                        sourceDetail: key.sourceDetail,
                        enabled: !disabled.has(key.id),
                        invalidReason: this.usage.invalidReason(key.id),
                    },
                    now,
                ),
            );
        }

        const usable = views.filter((k) => k.enabled && k.status !== 'invalid');
        // Ticks off the "Add a free API key" step of the Get Started walkthrough.
        void vscode.commands.executeCommand('setContext', 'freeagentcoder.hasKeys', usable.length > 0);
        const capacity = providerCapacity(views, this.usage.rateLimitsToday(), now);
        const recent = this.usage.taskStats(7);
        const promptsLeft = estimatePromptsLeft({ keys: views, learnedLimits: this.usage.learnedDailyLimits(), recent, now });
        const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        const project = root ? await projectFacts(root).catch(() => undefined) : undefined;
        const habits = this.habits.list();
        // "Test my project" runs on the free trial too: it went missing for everyone without a key of their own, though it
        // works for them (the redesign brief, 17 Dec). It needs checks to run and a model to explain what fails.
        const trialOn = vscode.workspace.getConfiguration('freeagentcoder').get<boolean>('freeTrial', true) && !this.usage.invalidReason(TRIAL_PROVIDER);
        const canTest = checkable(project) && (usable.length > 0 || trialOn);
        const line = root && project && !project.empty ? await projectLine(root).catch(() => undefined) : undefined;
        const items = welcomeSuggestions({ project, habits, now, fyx: this.fyxEnabled(), canTest, workspace: root });
        // The last few chats, this project's first; the one offered as "Pick up" is not listed twice.
        const pickUp = items.find((item) => item.action === 'openChat')?.chatId;
        const here = root ? path.basename(root) : undefined;
        const chats = (await this.history.list().catch(() => [])).filter((chat) => chat.id !== this.chatId && chat.id !== pickUp && chat.turns > 0);
        const settings: SettingsView = {
            welcome: {
                heading: welcomeHeading(project, habits, root),
                items,
                project: line,
                recent: [...chats.filter((chat) => chat.workspace === here), ...chats.filter((chat) => chat.workspace !== here)].slice(0, 3),
            },
            mode: this.mode,
            model: this.model,
            fyx: this.fyxEnabled(),
            firstRun: root ? firstRunView(this.context.globalState.get<FirstRunState>(FIRST_RUN_KEY), { emptyFolder: !project || project.empty, canTest }) : undefined,
            newHere: isNewHere(this.context.globalState.get<FirstRunState>(FIRST_RUN_KEY)),
            builtOnce: (this.context.globalState.get<FirstRunState>(FIRST_RUN_KEY)?.tasks ?? 0) >= 1,
            fyxTeaser: showFyxTeaser({
                dismissed: this.context.globalState.get<boolean>(FYX_TEASER_DISMISSED) === true,
                days: this.context.globalState.get<string[]>(FYX_TEASER_DAYS_SEEN) ?? [],
                today: localDay(),
                platform: process.platform,
                remote: vscode.env.remoteName,
                web: vscode.env.uiKind === vscode.UIKind.Web,
            }),
            providers: providerViews(String(this.context.extension.packageJSON.version ?? '0.0.0')),
            keys: views,
            usage: { window: this.usage.window(), today: this.usage.today(), month: this.usage.month(), days: this.usage.days(7) },
            routes: this.routes(usable),
            warnings: this.warnings(views, now),
            usableKeys: usable.length,
            trialReady: vscode.workspace.getConfiguration('freeagentcoder').get<boolean>('freeTrial', true) && !this.usage.invalidReason(TRIAL_PROVIDER),
            capacity,
            suggestions: adviseKeys({ keys: views, capacity, weakFallbacksToday: this.usage.weakFallbacksToday(), recent, promptsLeft, now }),
            overview: await this.overview(promptsLeft, views),
            health: this.healthView(usable, now),
            about: { version: String(this.context.extension.packageJSON.version ?? ''), built: BUILT_AT, vscode: vscode.version },
            config: configViews((key) => vscode.workspace.getConfiguration('freeagentcoder').get(key)),
            keepGoing: this.context.globalState.get<string>(KEEP_GOING) === 'always',
        };
        this.lastSettings = settings;
        return settings;
    }

    /** Every job FreeAgentCoder routes to its own models, and how each key and model serving it is doing. */
    private healthView(usable: KeyView[], now: number): HealthView {
        const load = (id: string) => this.usage.today(id).requests;
        const byId = new Map(usable.map((k) => [k.id, k]));
        const chain = (steps: { model: string; keys: { id: string }[] }[]) =>
            steps.flatMap((step) => step.keys.flatMap((ref) => {
                const key = byId.get(ref.id);
                return key ? [this.healthEntry(key, step.model, now)] : [];
            }));
        const role = (id: RoleHealth['id'], label: string, description: string, entries: HealthEntry[]): RoleHealth => ({
            id,
            label,
            description,
            entries,
            status: roleStatus(entries),
        });
        const quick = chain(planRoute(usable, this.model, 'fast', load).steps);
        const stats = this.errorLog.stats();
        return {
            roles: [
                role('quick', 'Quick tasks', 'Questions, explanations and small edits. Fastest models first.', quick),
                role('complex', 'Complex tasks', 'Builds, debugging, corrections, tests and multi-file work. Strongest models first.', chain(planRoute(usable, this.model, 'deep', load).steps)),
                role(
                    'vision',
                    'Screenshot reader',
                    'Reads pasted screenshots and images before a task starts.',
                    this.features.readAttachments ? chain(planVisionRoute(usable, load)) : [],
                ),
                role(
                    'documents',
                    'Scanned PDF reader',
                    'Reads PDFs with no text layer. Other documents are read on this computer; very long ones are summarized by the complex-task models.',
                    this.features.readAttachments ? usable.filter((k) => k.provider === 'gemini').map((k) => this.healthEntry(k, PDF_READER_MODEL, now)) : [],
                ),
                role('learning', 'Lesson writer', 'Turns your corrections into lessons for later tasks, using the quick-task models.', this.features.learning ? quick : []),
            ],
            recoveredToday: stats.handled,
            unresolvedToday: stats.unresolved,
            checkedAt: now,
        };
    }

    private healthEntry(key: KeyView, model: string, now: number): HealthEntry {
        const calls = this.usage.callHealth(key.id, model);
        const exhausted = this.usage.exhaustedUntil(key.id);
        let status: HealthStatus = 'healthy';
        let statusDetail: string | undefined;
        if (!key.enabled) {
            status = 'disabled';
        } else if (key.status === 'invalid') {
            status = 'invalid';
            statusDetail = key.statusDetail;
        } else if (exhausted) {
            status = 'exhausted';
            statusDetail = `Daily limit used · checked again in ${formatDuration(exhausted - now)}`;
        } else if (key.cooldownUntil && key.cooldownUntil > now) {
            status = 'cooldown';
            statusDetail = `Rate-limited · ready in ${formatDuration(key.cooldownUntil - now)}`;
        } else if (calls && calls.consecutiveFailures >= 3) {
            status = 'failing';
            statusDetail = `${calls.consecutiveFailures} failed requests in a row`;
        } else if (!calls) {
            status = 'untested';
        }
        const successes = calls ? calls.calls - calls.failures : 0;
        return {
            keyId: key.id,
            keyLabel: key.label,
            provider: key.provider,
            providerLabel: key.providerLabel,
            model,
            status,
            statusDetail,
            calls: calls?.calls ?? 0,
            failures: calls?.failures ?? 0,
            avgLatencyMs: calls && successes > 0 ? Math.round(calls.latencyTotalMs / successes) : undefined,
            lastOkAt: calls?.lastOkAt,
            lastError: calls?.lastError,
            lastErrorAt: calls?.lastErrorAt,
        };
    }

    private async overview(promptsLeft: PromptsLeft, views: KeyView[]): Promise<OverviewView> {
        const folder = vscode.workspace.workspaceFolders?.[0];
        const stats = this.usage.taskStats(7);
        const average = (total: number) => (stats.tasks ? Math.round(total / stats.tasks) : 0);
        return {
            project: folder ? await this.projectStatus(folder) : undefined,
            promptsLeft,
            efficiency: {
                tasks: stats.tasks,
                completed: stats.completed,
                avgTokens: average(stats.tokens),
                avgRequests: average(stats.requests),
                avgDurationMs: average(stats.durationMs),
                recoveries: stats.recoveries,
            },
            savings: estimateSavings(views),
            features: featureViews(this.features),
            lessons: this.memory.list(folder?.uri.fsPath).map(lessonView),
            learning: this.learningView(),
        };
    }

    /** The project's main stack, lowercased, as the project status found it ("python", "react"…). */
    private projectStack(): string {
        return (this.projectCache?.stack[0] ?? '').toLowerCase().replace(/[^a-z0-9.+#-]/g, '').slice(0, 30);
    }

    private learningView(): LearningView {
        const fyx = this.usage.fyxStats(30);
        const label = (weeksAgo: number) => (weeksAgo === 0 ? 'This week' : weeksAgo === 1 ? 'Last week' : `${weeksAgo} weeks ago`);
        return {
            sharing: this.telemetry.state,
            shortcuts: this.learned()
                .list()
                .slice(0, 50)
                .map(({ prompt, command, uses, learnedAt }) => ({ prompt, command, uses, learnedAt })),
            fyxTasks30d: fyx.tasks,
            tokensSaved30d: fyx.tokensSaved,
            weeks: this.usage.weeklyTrend(4).map((w, i) => ({
                label: label(i),
                tasks: w.tasks,
                completed: w.completed,
                corrections: w.corrections,
                avgTokens: w.tasks ? Math.round(w.tokens / w.tasks) : 0,
                fyxTasks: w.fyxTasks,
            })),
        };
    }

    private async projectStatus(folder: vscode.WorkspaceFolder): Promise<ProjectStatus> {
        const root = folder.uri.fsPath;
        let cached = this.projectCache;
        if (!cached || cached.root !== root || Date.now() - cached.at > 60_000) {
            const [stack, instructions] = await Promise.all([detectStack(root), loadProjectInstructions(root).catch(() => undefined)]);
            cached = { root, at: Date.now(), stack, instructionsFile: instructions?.file ? path.basename(instructions.file) : undefined, git: isGitRepo(root) };
            this.projectCache = cached;
        }
        return { name: folder.name, stack: cached.stack, instructionsFile: cached.instructionsFile, git: cached.git, indexedFiles: this.session.indexedFiles };
    }

    private keyView(key: KeyInfo, now: number): KeyView {
        const cooldownUntil = this.usage.cooldownUntil(key.id);
        const lastUsedAt = this.usage.lastUsed(key.id);
        const status: KeyStatus = !key.enabled
            ? 'disabled'
            : key.invalidReason
              ? 'invalid'
              : cooldownUntil
                ? 'cooldown'
                : !key.verifiedAt && !lastUsedAt
                  ? 'unverified'
                  : 'active';
        return {
            id: key.id,
            provider: key.provider,
            providerLabel: providerLabel(key.provider),
            label: key.label,
            last4: key.last4,
            source: key.source,
            sourceDetail: key.sourceDetail,
            createdAt: key.createdAt,
            verifiedAt: key.verifiedAt,
            enabled: key.enabled,
            status,
            statusDetail:
                status === 'invalid' ? key.invalidReason : status === 'cooldown' && cooldownUntil ? `Ready in ${formatDuration(cooldownUntil - now)}` : undefined,
            cooldownUntil,
            lastUsedAt,
            today: this.usage.today(key.id),
            month: this.usage.month(key.id),
            window: this.usage.window(key.id),
            quota: this.usage.quota(key.id),
            lastError: this.usage.lastError(key.id)?.message,
            lastErrorAt: this.usage.lastError(key.id)?.at,
        };
    }

    private routes(usable: KeyView[]): RouteView[] {
        const load = (id: string) => this.usage.today(id).requests;
        const describe = (tier: Tier) =>
            planRoute(usable, this.model, tier, load).steps.map((s) => `${providerLabel(s.provider)} · ${s.model} — ${s.keys.map((k) => k.label).join(', ')}`);
        if (parseModelChoice(this.model)) {
            return [
                {
                    title: 'Selected model',
                    description: 'Every request starts here. Your other free keys take over if it fails or hits a limit.',
                    steps: describe('deep'),
                },
            ];
        }
        return [
            { title: 'Quick tasks', description: 'Questions, explanations and small edits', steps: describe('fast') },
            { title: 'Complex tasks', description: 'Building, debugging, corrections and multi-file changes', steps: describe('deep') },
        ];
    }

    private warnings(views: KeyView[], now: number): string[] {
        const warnings: string[] = [];
        const usable = views.filter((k) => k.enabled && k.status !== 'invalid');
        if (!views.length) {
            warnings.push('No API keys yet. Add one to start using FreeAgentCoder.');
        } else if (!usable.length) {
            warnings.push('None of your keys are active. Enable or replace a key to continue.');
        }
        for (const key of views) {
            if (!key.enabled) {
                continue;
            }
            const name = `${key.providerLabel} · ${key.label}`;
            if (key.status === 'invalid') {
                warnings.push(`${name} was rejected by the provider. Replace it or test it again.`);
            }
            if (!key.quota || now - key.quota.capturedAt > 86_400_000) {
                continue;
            }
            for (const w of key.quota.windows) {
                if (w.remaining / w.limit > 0.1 || (w.resetAt && w.resetAt <= now)) {
                    continue;
                }
                warnings.push(
                    `${name}: ${compactNumber(w.remaining)} of ${compactNumber(w.limit)} ${w.dimension}${w.period ? ` per ${w.period}` : ''} left${
                        w.resetAt ? `, resets in ${formatDuration(w.resetAt - now)}` : ''
                    }.`,
                );
            }
        }
        const selected = parseModelChoice(this.model);
        if (selected && views.length && !usable.some((k) => k.provider === selected.provider)) {
            warnings.push(`Your selected model uses ${providerLabel(selected.provider)}, but there is no active key for it.`);
        }
        return warnings;
    }

    private post(message: ToWebview): void {
        if (message.type === 'agenticTest') {
            this.turnTested = true;
        }
        this.tasksGuard?.saw(message);
        // Release-check windows report to Fyx too: the owner watches them on the island (28 Nov, "Ready" while a test
        // ran). Their notifications below stay off.
        this.liveFeed.message(message);
        this.lab?.capture(message, { requests: this.turnRequests, fyx: !!this.fyxTurn });
        if (!this.release && (message.type === 'approval' || message.type === 'turnEnd')) {
            this.callWhenAway(message);
        }
        if (!this.release && (message.type === 'error' || message.type === 'turnEnd')) {
            this.pickUpLater(message);
        }
        if (message.type === 'approval' && !this.release) {
            this.waiting.text = '$(bell-dot) FreeAgentCoder is waiting for your OK';
            this.waiting.tooltip = `${message.approval.label}\n${message.approval.reason ?? ''}\nClick to answer it in the chat.`;
            this.waiting.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
            this.waiting.command = 'freeagentcoder.open';
            this.waiting.show();
        } else if (message.type === 'approvalResolved' || message.type === 'turnEnd') {
            this.waiting.hide();
        }
        if (message.type === 'turnEnd' && !message.quiet) {
            // A task may have started a server or stopped one.
            setTimeout(() => void this.servers.refresh(), 1_500);
        }
        if (this.release && message.type === 'approval') {
            // No one is watching a release check: a question in auto mode is answered no, and counted.
            this.release.approvals.push(message.approval.label);
            queueMicrotask(() => this.session.resolveApproval(message.approval.id, { allow: false, feedback: 'This is an unattended test run: nothing outside the project folder and nothing destructive. Do the task without it.' }));
        }
        this.watchTurn(message);
        if (TRANSCRIPT_TYPES.has(message.type)) {
            this.remember(message);
        }
        if (message.type === 'toolEnd' && !this.release) {
            this.saveWhileRunning();
        }
        this.sink?.post(message);
        // A reply given here is no task: no habits, outcomes, timings or learning from it.
        if (message.type === 'turnEnd' && !message.quiet) {
            this.lastEndReason = message.reason;
            if (message.preview?.auto && vscode.workspace.getConfiguration('freeagentcoder').get<boolean>('openPreview', true)) {
                void this.openPreview(message.preview.kind, message.preview.target, true);
            }
            void this.afterTurn(message);
        }
    }

    private remember(message: ToWebview): void {
        const index = this.transcript.length - 1;
        const last = this.transcript[index];
        if (message.type === 'text' && last?.type === 'text' && last.turnId === message.turnId) {
            this.transcript[index] = { ...last, delta: last.delta + message.delta };
            return;
        }
        if (message.type === 'reasoning' && last?.type === 'reasoning' && last.turnId === message.turnId) {
            this.transcript[index] = { ...last, delta: last.delta + message.delta };
            return;
        }
        if (message.type === 'agenticTest' && last?.type === 'agenticTest' && last.turnId === message.turnId && last.state === 'running') {
            this.transcript[index] = message;
            return;
        }
        if (message.type === 'toolOutput' && last?.type === 'toolOutput' && last.callId === message.callId) {
            this.transcript[index] = { ...last, chunk: (last.chunk + message.chunk).slice(-20_000) };
            return;
        }
        this.transcript.push(message);
        if (this.transcript.length > TRANSCRIPT_LIMIT) {
            this.transcript.splice(0, this.transcript.length - TRANSCRIPT_LIMIT + 2_000);
        }
    }

    private toast(message: string, level: 'info' | 'error'): void {
        this.post({ type: 'toast', message, level });
    }

    private postQueue(): void {
        this.post({ type: 'queue', items: [...this.queued] });
    }

    /**
     * What was typed while a task ran, with notes it ended before reading: the next message once it finishes. After a
     * Stop they stay queued for the person to send or drop: stopping means "wait", not "go on with the next thing".
     */
    private sendQueued(): void {
        const next = [...this.session.unreadNotes(), ...this.queued];
        this.queued = this.stoppedByUser ? next : [];
        this.postQueue();
        if (next.length && !this.stoppedByUser) {
            void this.send(next.join('\n\n'), [], false);
        }
    }

    private scheduleSettings(immediate = false): void {
        clearTimeout(this.settingsTimer);
        this.settingsTimer = setTimeout(
            () => {
                void this.buildSettings().then((settings) => this.sink?.post({ type: 'settings', settings }));
            },
            immediate ? 0 : 400,
        );
    }
}

/** What the user is told the task was given. */
function referenceNote(prompt: string, documentText: string, library: RemoteReference[]): string {
    const matched = matchLibrary(`${prompt}\n${documentText}`, library);
    // A business page that wears a reference design follows no direction from the library.
    const wears = wearsReferenceDesign(prompt, documentText);
    const names = [...matched.blueprints, ...(wears ? [] : matched.designs)].map((b) => b.name.replace(/ \(.*\)$/, ''));
    if (wears && !names.length) {
        return 'Building the page in one of the reference designs.';
    }
    const spec = isSpec(prompt, documentText) ? 'Working from the requirements: a checklist first, and every acceptance step checked at the end' : '';
    return `${[spec, names.length ? `Following the proven structure for: ${names.join(', ')}` : ''].filter(Boolean).join('. ')}.`;
}

/** The part of a project overview sent with an "explain" request: about 1,500 tokens. */
const OVERVIEW_CHARS = 6_000;
/** The release whose welcome card is shown once; bump it when a release has news worth a card. */
const WELCOME_VERSION = '0.6.1';
const WELCOME_SEEN = 'freeagentcoder.welcomeSeen';
/** The home screen's "Coming next: Fyx (Beta)" banner was waved away. */
const FYX_TEASER_DISMISSED = 'freeagentcoder.fyxTeaserDismissed';
/** A paste up to this long, with nothing typed beside it, is sent as the request itself. */
const PASTE_AS_REQUEST = 12_000;
/** The days the teaser was shown on (it goes after five). */
const FYX_TEASER_DAYS_SEEN = 'freeagentcoder.fyxTeaserDays';
const BONUS_CLAIMED = 'freeagentcoder.bonusClaimed';
const BUSY_MODELS = 'freeagentcoder.busyModels';
/** The key set a person said "Start anyway" for: the key check does not ask again until keys are added or removed. */
const KEY_CHECK_OK = 'freeagentcoder.keyCheckOk';
/** The main code files sent with an explain request: about 3K tokens in all, 1K at most per file. */
const MAIN_FILES_CHARS = 12_000;
const MAIN_FILE_CHARS = 4_000;

/** The shared lessons that fit a request: its stack, or several of its words. At most three, to stay cheap. */
function sharedLessonsFor(text: string, lessons: { text: string; stack: string }[]): { text: string; stack: string }[] {
    return bestMatches(lessons, text, (l) => ({ tags: l.stack ? [l.stack, l.stack] : [], name: l.text }), 3);
}

/** When the request cannot be acted on without one answer: ask it, briefly and warmly, and nothing else. */
function askSystem(question: string): string {
    return `You are FreeAgentCoder, a friendly AI coding agent in VS Code. Before starting this task you need one answer from the user. Ask exactly this, in one or two warm sentences in their language, and say what you will do once they answer: "${question.replace(/"/g, "'")}". Do not start the task.`;
}

/** How many reads and searches, with nothing changed, before the agent is told to get on with the change. A real "improve" read 24 files and 2 searches, 214K tokens, and changed nothing. */
const FOCUS_AFTER_READS = 12;

/** Tools that only read or check: a task that used just these and one command can be a Fyx chore. */
const LOOK_ONLY_TOOLS = new Set([
    'read_file',
    'list_dir',
    'glob',
    'grep',
    'search_code',
    'library_docs',
    'inspect_environment',
    'fetch_url',
    'web_search',
    'check_page',
    'test_app',
    'browser',
    'check_document',
    'get_problems',
    'process',
    'todo_write',
]);

