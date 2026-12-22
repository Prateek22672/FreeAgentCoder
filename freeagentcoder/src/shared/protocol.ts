import type { SuggestionCategory, WelcomeSuggestion } from '../welcome/suggest';
export type PermissionMode = 'ask' | 'auto-edit' | 'auto';
export type Tier = 'fast' | 'deep';
export type KeyStatus = 'active' | 'cooldown' | 'invalid' | 'disabled' | 'unverified';
export type KeySource = 'extension' | 'env' | 'config';
export type SettingsSection = 'overview' | 'keys' | 'mcp' | 'plans' | 'usage' | 'health' | 'learning' | 'history' | 'model' | 'permissions' | 'logs' | 'agent' | 'quality' | 'desktop';

/** A connected MCP server, as Settings shows it: checked when the section opens. */
export interface McpServerView {
    name: string;
    /** Where it is configured: "FreeAgentCoder settings", ".mcp.json". */
    source: string;
    transport: 'stdio' | 'http' | 'sse';
    ok: boolean;
    tools?: number;
    error?: string;
    /** In FreeAgentCoder's own setting, so it can be removed here (a project file's server is the project's). */
    removable: boolean;
}

/** A server FreeAgentCoder offers to connect. */
export interface McpCatalogView {
    id: string;
    name: string;
    what: string;
    /** What connecting it asks for: a token, a browser sign-in, or nothing. */
    needs?: string;
    connected: boolean;
    /** What gets better once it is connected. */
    better: string;
    /** What happens the first time it starts ("Opens the browser to sign in…"). */
    note?: string;
    /** A token asked for in the panel, with where to get one. */
    secret?: { prompt: string; where: string; link?: string };
    /** A value asked for in the panel (optional to give). */
    value?: { prompt: string; placeholder: string };
    /** Why it suits the open project ("it uses Supabase"), when it does. */
    suits?: string;
}
export type HistoryMode = 'ask' | 'on' | 'off';
export type LogKind = 'provider' | 'agent' | 'extension';
/** `budget`: paused after using the tokens one task may use, for the user to say continue. */
export type TurnEndReason = 'completed' | 'max_steps' | 'budget' | 'aborted' | 'error';

/** Something to look at when a task ends: a page it wrote, or a server it left running. */
export interface PreviewView {
    kind: 'file' | 'url';
    /** A path inside the project, or a local address. */
    target: string;
    /** Opened without being asked: the task made it new. */
    auto: boolean;
}

/**
 * A next step offered under a task that ended (agent/nextActions.ts), from what the task did and how the project is now;
 * the same list goes to Fyx on the desktop (fyx/live.ts).
 */
export interface NextAction {
    id: 'continue' | 'retry' | 'wrap-up' | 'fix' | 'preview' | 'test' | 'commit' | 'deploy';
    label: string;
    /** Why it is offered now, in a few plain words ("3 changed files not committed yet"). */
    because: string;
    category: SuggestionCategory;
    /** What it asks the agent, sent as a message; Fyx sends this too. */
    prompt?: string;
    /** One of the panel's own buttons does it instead: Continue, Wrap up, the project's checks, or the preview. */
    action?: 'continue' | 'wrapUp' | 'test' | 'preview';
    preview?: PreviewView;
}
export type FeatureId = 'seniorMode' | 'autoRecovery' | 'codeSearch' | 'readAttachments' | 'localOcr' | 'learning';
/** The VS Code settings the panel shows and may change (settings/config.ts holds the list and checks every change). */
export type ConfigKey = 'fyx' | 'fyxWithVSCode' | 'notifyWhenAway' | 'autoResume' | 'openPreview' | 'checkPages' | 'taskTokenLimit' | 'freeTrial';
/** One of them as the panel shows it: a switch for a yes/no, a choice for a number. */
export interface ConfigView {
    key: ConfigKey;
    /** The Settings page it is on. */
    section: SettingsSection;
    label: string;
    description: string;
    value: boolean | number;
    /** Its value when nobody changed it. */
    fallback: boolean | number;
}
export type AttachmentKind = 'image' | 'document' | 'text';
export type LessonScope = 'project' | 'global';

export const AUTO_MODEL = 'auto';

export interface UsageCounts {
    requests: number;
    errors: number;
    inputTokens: number;
    outputTokens: number;
}

export interface QuotaWindow {
    /** "requests", "tokens", "input tokens", … as the provider names it. */
    dimension: string;
    /** "minute", "day", "month" when the provider says which window. */
    period?: string;
    limit: number;
    remaining: number;
    resetAt?: number;
}

export interface QuotaSnapshot {
    capturedAt: number;
    windows: QuotaWindow[];
}

export interface KeyView {
    id: string;
    provider: string;
    providerLabel: string;
    label: string;
    last4: string;
    source: KeySource;
    sourceDetail?: string;
    createdAt?: number;
    verifiedAt?: number;
    enabled: boolean;
    status: KeyStatus;
    statusDetail?: string;
    cooldownUntil?: number;
    lastUsedAt?: number;
    lastError?: string;
    lastErrorAt?: number;
    today: UsageCounts;
    month: UsageCounts;
    window: UsageCounts;
    quota?: QuotaSnapshot;
}

export interface ProviderView {
    id: string;
    label: string;
    free: boolean;
    /** How the key list labels it: a free tier, optional (free only with conditions, like Mistral's phone check), or paid. */
    tag: 'free' | 'optional' | 'paid';
    models: string[];
    defaultModel: string;
    /** The provider's own page, shown as plain text so the destination is never hidden. */
    signupUrl: string;
    /** Where the button goes: a redirect on the site, so reaching this step can be counted. */
    getKeyUrl: string;
    note: string;
}

export interface RouteView {
    title: string;
    description: string;
    steps: string[];
}

export interface UsageDay {
    day: string;
    tokens: number;
    requests: number;
}

export interface UsageView {
    window: UsageCounts;
    today: UsageCounts;
    month: UsageCounts;
    days: UsageDay[];
}

/** A card at the top of the panel: a newer version is out, or this one was just installed. */
export interface UpdateView {
    /** A newer version is out, this one was just installed, or (once it has helped) a rating would help others find it. */
    kind: 'available' | 'installed' | 'rate';
    /** The version the card is about: the one that is out, or the one just installed. */
    version: string;
    /** The version running now. */
    current: string;
    text: string;
}

/** A dev server running on this computer, for the panel's list of running servers. */
export interface ServerView {
    port: number;
    url: string;
    pid: number;
    /** The project folder it serves, e.g. "new2 · client". */
    project: string;
    /** What runs it: Vite, Next.js, Node (tsx). */
    tool: string;
    /** Started by FreeAgentCoder. */
    ours: boolean;
    /**
     * Where it is in its life, for the servers FreeAgentCoder starts: still starting (no address yet), stopping (Stop
     * pressed, its port not yet free), or failed (it stopped with an error). Absent: running.
     */
    state?: 'starting' | 'stopping' | 'failed';
    /** Why it failed, or what it runs while starting, in a line. */
    detail?: string;
    /** A site whose pages call an API through its dev proxy: that API's port, and whether something answers there. */
    reaches?: { port: number; ok: boolean };
    /** It does not reload changed files by itself, and these changed since it started: it needs a restart. */
    restart?: string[];
}

export interface SettingsView {
    /** The welcome screen's suggestions, for this folder and this person. */
    welcome?: {
        heading: string;
        items: WelcomeSuggestion[];
        /** The open project in one line: its name, git branch and what it is built with. */
        project?: { name: string; branch?: string; tech: string[] };
        /** The latest saved chats, this project's first, to reopen in one click. */
        recent?: ChatSummary[];
    };
    mode: PermissionMode;
    model: string;
    /** Fyx, the built-in chore engine, is on. */
    fyx: boolean;
    /** The "Coming soon" note about Fyx on the home screen: its first five days, where Fyx will run, until dismissed. */
    fyxTeaser?: boolean;
    /** The first-run checklist: three things to try, ticked off as done; absent once done, hidden, or not new. */
    firstRun?: { id: 'ask' | 'build' | 'test'; title: string; why: string; done: boolean; prompt?: string }[];
    /** Still new here (welcome/firstRun.ts), folder or not: the home screen offers the 1-minute tour. */
    newHere?: boolean;
    /** Has finished at least one task: the gentle "add a free key for no daily cap" offer waits until after that (0.7.0). */
    builtOnce?: boolean;
    providers: ProviderView[];
    keys: KeyView[];
    usage: UsageView;
    routes: RouteView[];
    warnings: string[];
    usableKeys: number;
    /** The free trial is on and not spent, so a brand-new person can build before adding any key of their own (0.7.0). */
    trialReady: boolean;
    capacity: ProviderCapacity[];
    suggestions: Suggestion[];
    overview: OverviewView;
    health: HealthView;
    /** Which build is running: the version and when it was built. */
    about: { version: string; built: string; vscode: string };
    /** The VS Code settings shown in the panel, with their values now. */
    config?: ConfigView[];
    /** Long tasks carry on by themselves without asking (the "every long task" answer to the offer at a task's start). */
    keepGoing?: boolean;
}

export type HealthStatus = 'healthy' | 'untested' | 'cooldown' | 'exhausted' | 'failing' | 'invalid' | 'disabled';

/** One key serving one model, as the model router sees it. */
export interface HealthEntry {
    keyId: string;
    keyLabel: string;
    provider: string;
    providerLabel: string;
    model: string;
    status: HealthStatus;
    statusDetail?: string;
    /** Since VS Code started. */
    calls: number;
    failures: number;
    avgLatencyMs?: number;
    lastOkAt?: number;
    lastError?: string;
    lastErrorAt?: number;
}

/** A job FreeAgentCoder routes to a dedicated chain of models. */
export interface RoleHealth {
    id: 'quick' | 'complex' | 'vision' | 'documents' | 'learning';
    label: string;
    description: string;
    status: 'ok' | 'degraded' | 'down' | 'unconfigured';
    entries: HealthEntry[];
}

export interface HealthView {
    roles: RoleHealth[];
    recoveredToday: number;
    unresolvedToday: number;
    checkedAt: number;
}

export interface SavingsView {
    usdToday: number;
    usd30d: number;
    tokens30d: number;
    /** How the estimate was worked out, shown next to it. */
    basis: string;
}

export interface CapacityWindow {
    name: string;
    dimension: string;
    period?: string;
    used: number;
    limit: number;
    /** How many of the provider's usable keys reported this limit. */
    reportingKeys: number;
    resetAt?: number;
}

export interface ProviderCapacity {
    provider: string;
    label: string;
    keys: number;
    usableKeys: number;
    today: UsageCounts;
    rateLimitsToday: number;
    windows: CapacityWindow[];
}

export interface Suggestion {
    id: string;
    level: 'tip' | 'warn';
    title: string;
    detail: string;
    action?: 'addKey';
    provider?: string;
}

export interface PromptsLeft {
    /** Undefined when none of the active keys has a known daily request limit. */
    value?: number;
    /** Model requests left today on keys with a known daily limit. */
    requestsLeft?: number;
    /** Some active keys don't report a daily limit, so the real number is higher. */
    atLeast: boolean;
    requestsPerPrompt: number;
    /** Plain-language explanation of how the number was worked out. */
    basis: string;
}

export interface ProjectStatus {
    name: string;
    stack: string[];
    indexedFiles?: number;
    instructionsFile?: string;
    git: boolean;
}

export interface EfficiencyStats {
    tasks: number;
    completed: number;
    avgTokens: number;
    avgRequests: number;
    avgDurationMs: number;
    recoveries: number;
}

export interface FeatureView {
    id: FeatureId;
    label: string;
    description: string;
    on: boolean;
}

export interface LessonView {
    id: string;
    text: string;
    scope: LessonScope;
    source: 'correction' | 'user';
    createdAt: number;
    /** Folder name, for project lessons. */
    project?: string;
}

/**
 * The paid tier as the project's site describes it. Fetched only when the
 * Plans page is opened, so the free tier never calls the site by itself.
 */
export interface PlansView {
    enabled: boolean;
    priceLabel: string;
    weeklyTokens: number;
    checkoutUrl: string;
    note: string;
}

export interface OverviewView {
    project?: ProjectStatus;
    promptsLeft: PromptsLeft;
    efficiency: EfficiencyStats;
    savings: SavingsView;
    features: FeatureView[];
    lessons: LessonView[];
    learning: LearningView;
}

/** A command Fyx learned from the agent, and now runs itself with no model. */
export interface ShortcutView {
    prompt: string;
    command: string;
    uses: number;
    learnedAt: number;
}

export interface LearningWeek {
    /** "This week", "Last week", "3 weeks ago"… */
    label: string;
    tasks: number;
    completed: number;
    corrections: number;
    avgTokens: number;
    fyxTasks: number;
}

/** What FreeAgentCoder has learned on this computer, and whether it is paying off. */
export interface LearningView {
    /** Whether this install shares what it learns: blocked when VS Code's own telemetry is off. */
    sharing: 'on' | 'off' | 'unasked' | 'blocked';
    shortcuts: ShortcutView[];
    fyxTasks30d: number;
    tokensSaved30d: number;
    /** Newest first. */
    weeks: LearningWeek[];
}

export interface ChatSummary {
    id: string;
    title: string;
    workspace?: string;
    createdAt: number;
    updatedAt: number;
    turns: number;
    /** Named by the person (Rename): kept as it is, not taken from the first request again on the next save. */
    renamed?: boolean;
}

export interface LogEntry {
    id: string;
    at: number;
    kind: LogKind;
    source: string;
    message: string;
    recovered: boolean;
    action?: string;
    count: number;
}

export interface LogStats {
    today: number;
    handled: number;
    unresolved: number;
    topSources: { source: string; count: number }[];
}

/** A file, screenshot or long pasted text sent with a message. */
export interface AttachmentInput {
    name: string;
    kind: AttachmentKind;
    mimeType: string;
    size: number;
    /** Base64 for images and documents; the text itself for pasted text. */
    data: string;
    /** Small preview for images, kept in the chat transcript. */
    thumb?: string;
}

export interface AttachmentView {
    name: string;
    kind: AttachmentKind;
    size: number;
    thumb?: string;
}

export interface TodoView {
    content: string;
    status: 'pending' | 'in_progress' | 'completed';
}

export interface DiffLineView {
    kind: 'add' | 'del' | 'ctx' | 'gap';
    text: string;
    line?: number;
}

export type ToolDisplayView =
    | { type: 'diff'; path: string; created: boolean; lines: DiffLineView[]; added: number; removed: number; truncated: boolean }
    | { type: 'command'; command: string; output: string; exitCode: number | null; timedOut?: boolean; background?: boolean }
    | { type: 'text'; text: string };

export interface ApprovalView {
    id: string;
    tool: string;
    kind: string;
    label: string;
    reason: string;
    /** For a command that can lose work: what it takes with it, and whether it can be got back. */
    atStake?: string;
    command?: string;
    url?: string;
    paths: string[];
    outsideProject: boolean;
    canRemember: boolean;
    dangerous: boolean;
    preview?: ToolDisplayView;
}

export interface ChangedFile {
    path: string;
    created: boolean;
    /** Deleted by the task (kept in the trash): Undo brings it back. */
    deleted?: boolean;
    added: number;
    removed: number;
    diffId: string;
}

export interface GateView {
    label: string;
    command: string;
    required: boolean;
    status: 'passed' | 'failed' | 'not_run';
    exitCode?: number | null;
    /** It ran, but before the last change: "Not run again since the last change", not "Not run". */
    stale?: boolean;
}

export type ToWebview =
    | { type: 'state'; settings: SettingsView; running: boolean; hasWorkspace: boolean }
    | { type: 'settings'; settings: SettingsView }
    | {
          type: 'turnStart';
          turnId: string;
          prompt: string;
          tier: Tier;
          /** How hard the task is: a hard one shows as Hard and runs the strongest models with deeper thinking. */
          grade?: 'quick' | 'standard' | 'hard';
          tierReason: string;
          pinned: boolean;
          playbooks: string[];
          at: number;
          attachments?: AttachmentView[];
          correction?: boolean;
          lessons?: number;
          /** A "Test my project" run. */
          test?: boolean;
          /** Answered at once on this computer (a greeting, thanks): no model, and not part of the work or a chat's title. */
          quiet?: boolean;
      }
    /** Posted before work starts when today's remaining limits may not cover the task. */
    | { type: 'capacity'; turnId: string; level: 'tight' | 'short'; title: string; detail: string }
    | { type: 'model'; turnId: string; providerLabel: string; model: string; keyLabel: string }
    | { type: 'text'; turnId: string; delta: string }
    | { type: 'reasoning'; turnId: string; delta: string }
    | { type: 'resetText'; turnId: string }
    /** The open chat's name as the person gave it (Rename), or none: the header then names it by its first request. */
    | { type: 'chatTitle'; title?: string }
    | { type: 'assistant'; turnId: string; content: string }
    /** An app the task started finished starting after the task ended, and its link was opened and answered. */
    | { type: 'previewReady'; turnId: string; preview: PreviewView }
    | { type: 'preparing'; turnId: string; tool: string }
    | { type: 'toolStart'; turnId: string; callId: string; tool: string; label: string }
    | { type: 'toolOutput'; turnId: string; callId: string; chunk: string }
    | {
          type: 'toolEnd';
          turnId: string;
          callId: string;
          tool: string;
          label: string;
          ok: boolean;
          denied: boolean;
          summary?: string;
          display?: ToolDisplayView;
          diffId?: string;
          error?: string;
      }
    | { type: 'approval'; turnId: string; approval: ApprovalView }
    | { type: 'approvalResolved'; turnId: string; id: string; allowed: boolean }
    /** A long task asks whether it may carry on by itself, approving routine steps, while the user is away. */
    | { type: 'autonomyOffer'; turnId: string }
    /** Whether the task carries on by itself. */
    | { type: 'autonomy'; turnId: string; on: boolean }
    /** A routine step the task allowed by itself while carrying on alone. */
    | { type: 'autoApproved'; turnId: string; label: string }
    /** The task will continue by itself at this time: its keys' limits reset, or it paused while carrying on alone. */
    | { type: 'resumeAt'; turnId: string; at: number; why: string }
    | { type: 'resumeCancelled'; turnId: string }
    | { type: 'todos'; turnId: string; todos: TodoView[] }
    /** Answers to the question just asked, as buttons: each one sends its prompt. */
    | { type: 'choices'; turnId: string; ask?: string; choices: { label: string; detail?: string; prompt: string }[] }
    /**
     * Before a new build whose keys look short (usage/buildCheck.ts): what it needs against what each key has left
     * today, held until the person chooses Start anyway or adds keys.
     */
    | {
          type: 'keyCheck';
          turnId: string;
          level: 'tight' | 'short';
          title: string;
          detail: string;
          need: number;
          strongLeft: number;
          sources: { name: string; left?: number; models: number; spentModels: number; backAt?: number }[];
      }
    /** "Grill me": a few questions before a big build that says little, the usual answers picked; one press sends them. */
    | { type: 'grill'; turnId: string; prompt: string; intro: string; questions: { id: string; question: string; choices: string[]; pick: number }[] }
    /** The agentic test: every button and link pressed in a real browser, counted as it goes. */
    | { type: 'agenticTest'; turnId: string; state: 'running' | 'done' | 'stopped'; done: number; total: number; now?: string; page?: string; pages: number; problems: { where: string; what: string }[]; watching?: boolean }
    | { type: 'notice'; turnId: string; message: string; level: 'info' | 'warn'; action?: { label: string; mcp: string } }
    /** Fyx on the desktop, for the header's button and its card. */
    | {
          type: 'fyx';
          out: boolean;
          installed: boolean;
          running: boolean;
          os?: 'win' | 'mac' | 'linux';
          fresh: boolean;
          keys: { bar: string; show: string };
          companion?: { available: boolean; on: boolean; running: boolean };
          /** Try Fyx on this computer: tried once already, waiting to hear when Fyx is out, or "out": they asked, and it is. */
          trial?: 'tried' | 'waiting' | 'out';
      }
    /** Get Fyx at work: the installer's download (bytes so far of all), then the installer running, or a failure. */
    | { type: 'fyxInstall'; stage: 'downloading' | 'installing' | 'failed'; got?: number; total?: number }
    | {
          type: 'error';
          turnId?: string;
          /** A plain-language title. */
          message: string;
          hint?: string;
          /** The raw error, shown folded away. */
          details?: string;
          action?: 'openKeys' | 'openFolder';
      }
    | {
          type: 'turnEnd';
          turnId: string;
          reason: TurnEndReason;
          /**
           * Why a task that did not finish stopped: "same-error", "repeat-call", "all-failing", "weak-edits", "context-full",
           * "provider:<kind>", "agent-error", "session-error"; for a pause, "looping", "no-progress" or "ceiling".
           */
          cause?: string;
          steps: number;
          durationMs: number;
          tokens: number;
          files: ChangedFile[];
          canUndo: boolean;
          preview?: PreviewView;
          /** Ask for a thumbs up or down: only when the user shares what the agent learns. */
          rate?: boolean;
          /** It changed files, passed a check or started a server, rather than only answering. */
          worked?: boolean;
          /** It should have built something and did nothing: shown as not finished, never as "Done". */
          idle?: boolean;
          /**
           * A change to the look of a site ended with the page showing errors, so the site was put back as it was before
           * the task (the changed version kept as a checkpoint). Never continued by itself.
           */
          restored?: boolean;
          /** An answer given at once on this computer: no "Done" line under it. */
          quiet?: boolean;
          /** What was really checked and how it went (types, build, server, API, page…), from tool results only. */
          proof?: { label: string; ok: boolean; stale?: boolean; detail?: string }[];
          /**
           * Where a task that did not finish stands, from its plan and its last failed check, never from a model: a
           * tester's upgrade (22 Nov) ended nine times on "Paused after 1M tokens" with no word of what was done.
           */
          standing?: { done: number; total: number; doing?: string; left: string[]; problem?: string };
          /** Two or three next steps that follow from what the task did and how the project is now (agent/nextActions.ts). */
          next?: NextAction[];
      }
    | { type: 'undone'; turnId: string; restored: string[]; deleted: string[] }
    | { type: 'fileUndone'; turnId: string; path: string }
    | { type: 'checks'; turnId: string; playbooks: string[]; gates: GateView[]; security: string[]; release: string[] }
    | { type: 'learned'; turnId: string; lessons: LessonView[] }
    | { type: 'history'; mode: HistoryMode; chats: ChatSummary[]; currentId: string }
    | { type: 'historyConsent' }
    /** The welcome card: share what the agent learns, or close it. */
    /** news: after an update, the release's headline then a few points; empty on a fresh install. */
    | { type: 'welcome'; update: boolean; version: string; news: string[]; sharing: LearningView['sharing']; bonus: { offered: number; claimed: boolean; left: number } }
    | { type: 'bonus'; ok: boolean; tokens: number; reason?: string }
    | { type: 'bonusOffer'; tokens: number }
    | { type: 'crocs' }
    | { type: 'servers'; servers: ServerView[] }
    /** The messages waiting for the running task to finish. */
    | { type: 'queue'; items: string[] }
    | { type: 'mcp'; loading: boolean; servers: McpServerView[]; catalog: McpCatalogView[] }
    /** How a connect from the panel went, said beside the server. */
    | { type: 'mcpResult'; id: string; ok: boolean; message: string }
    | { type: 'update'; notice: UpdateView | null }
    | { type: 'logs'; entries: LogEntry[]; stats: LogStats }
    | {
          type: 'usage';
          sessionTokens: number;
          contextTokens: number;
          contextLimit: number;
          /** What fills the context, for the meter's breakdown on hover. */
          contextParts?: { instructions: number; tools: number; chat: number; results: number };
      }
    | { type: 'reset' }
    | { type: 'toast'; message: string; level: 'info' | 'error' }
    | { type: 'keyResult'; requestId: string; ok: boolean; message: string }
    | { type: 'clipboard'; text: string }
    | { type: 'keyTest'; id: string; ok: boolean; message: string }
    | { type: 'showSettings'; section?: SettingsSection }
    | { type: 'plans'; plans?: PlansView; error?: string }
    /** Focus the chat input; `prefill` writes text into it (never sends it), `note` explains where it came from. */
    | { type: 'focusInput'; prefill?: string; note?: string }
    /** Files for the @-mention list, answering findFiles with the same id. */
    | { type: 'fileMatches'; id: number; files: string[] };

export type FromWebview =
    | { type: 'ready' }
    | { type: 'openPlans' }
    | { type: 'send'; text: string; attachments?: AttachmentInput[]; correction?: boolean }
    /** The build held by a key check: start it as the keys are now (and do not ask again for these keys). */
    | { type: 'keyCheckGo' }
    | { type: 'findFiles'; id: number; query: string }
    | { type: 'testProject' }
    | { type: 'stop' }
    /** A message typed while a task runs: kept, and sent when the task finishes. */
    | { type: 'queue'; text: string }
    | { type: 'unqueue'; index: number }
    /** A queued message sent into the running task now, as a note it reads at its next step. */
    | { type: 'steer'; index: number }
    | { type: 'continue' }
    | { type: 'exportChat' }
    | { type: 'newChat' }
    | { type: 'updateAction'; action: 'update' | 'notes' | 'dismiss' | 'rate' }
    | { type: 'openMcp' }
    /** `inPanel`: what it needs (`secret`, `value`) was asked in the panel, so nothing pops up. */
    | { type: 'mcpConnect'; id?: string; inPanel?: boolean; secret?: string; value?: string }
    | { type: 'mcpRemove'; name: string }
    /** "Get Fyx for Windows" in the Fyx card. */
    | { type: 'getFyx' }
    /** The Fyx card opened, or the panel came back into view: is Fyx here, and running, now? */
    | { type: 'fyxState' }
    | { type: 'fyxOpened' }
    | { type: 'fyxNewDismissed' }
    /** Try Fyx: one of its small jobs was tried, or "tell me when it's out" was pressed. */
    | { type: 'fyxTry'; step: 'tried' | 'waiting' }
    /** A server added by hand: a command, an address (with an optional token) or a README's JSON. */
    | { type: 'mcpAdd'; name: string; input: string; token?: string }
    | { type: 'openServer'; url: string }
    | { type: 'stopServer'; pid: number }
    | { type: 'refreshServers' }
    | { type: 'approve'; id: string; allow: boolean; remember?: boolean; feedback?: string }
    /** Carry on by itself (or not) for this task; `always` makes it the answer for every long task. */
    | { type: 'setAutonomy'; on: boolean; always?: boolean }
    | { type: 'resume'; now: boolean }
    | { type: 'setMode'; mode: PermissionMode }
    | { type: 'setModel'; model: string }
    | { type: 'setFyx'; enabled: boolean }
    | { type: 'addKey'; requestId: string; provider: string; label: string; secret: string }
    | { type: 'renameKey'; id: string; label: string }
    | { type: 'toggleKey'; id: string; enabled: boolean }
    | { type: 'removeKey'; id: string }
    | { type: 'testKey'; id: string }
    | { type: 'openFile'; path: string; line?: number }
    | { type: 'openDiff'; diffId: string; title: string }
    | { type: 'openExternal'; url: string }
    /** Report a problem: a filled-in GitHub issue opens in the browser, sent only if the person sends it. */
    | { type: 'reportProblem'; title?: string; details?: string }
    | { type: 'openPreview'; kind: 'file' | 'url'; target: string }
    | { type: 'copy'; text: string }
    /** Reads the clipboard for the "Paste" button in the add-key form; only ever on an explicit click. */
    | { type: 'pasteClipboard' }
    | { type: 'undo'; turnId: string }
    /** A paused task finished cleanly: what works, what is left, how to carry on. */
    | { type: 'wrapUp' }
    /** Put one file back as it was before the task (a new one goes to the trash), keeping the task's other changes. */
    | { type: 'undoFile'; turnId: string; path: string; diffId: string; created: boolean }
    | { type: 'openFolder' }
    | { type: 'openChat'; id: string }
    | { type: 'deleteChat'; id: string }
    | { type: 'renameChat'; id: string }
    | { type: 'clearHistory' }
    | { type: 'setHistoryMode'; mode: 'on' | 'off' }
    | { type: 'clearLogs' }
    | { type: 'copyDiagnostics' }
    | { type: 'logError'; message: string }
    | { type: 'setFeature'; id: FeatureId; on: boolean }
    /** A VS Code setting changed in the panel: written only when the key is on settings/config.ts's list and the value fits. */
    | { type: 'setConfig'; key: ConfigKey; value: boolean | number }
    /** Long tasks carry on by themselves from now on, or ask again (the running task is left as it is). */
    | { type: 'setKeepGoing'; on: boolean }
    | { type: 'addLesson'; text: string; scope: LessonScope }
    | { type: 'deleteLesson'; id: string }
    | { type: 'forgetShortcut'; prompt: string }
    | { type: 'welcomeChoice'; share: boolean }
    | { type: 'openChangelog' }
    | { type: 'dismissFyxTeaser' }
    | { type: 'dismissFirstRun' }
    /** "Take the 1-minute tour": VS Code's Getting started walkthrough (welcome/tour.ts). */
    | { type: 'openTour' }
    /** Fyx beside VS Code, with nothing installed: turned on (fetched and started), or off. */
    | { type: 'tryCompanion' }
    | { type: 'companionOff' }
    /** The teaser was shown on a visit to the home screen: today is noted, so it goes after five days. */
    | { type: 'fyxTeaserShown' }
    | { type: 'claimBonus' }
    | { type: 'setSharing'; on: boolean }
    | { type: 'showShared' }
    | { type: 'rate'; turnId: string; good: boolean; reasons: string[] };

/** Why a task was rated down, as chips under the thumbs. */
export const RATING_REASONS: { id: string; label: string }[] = [
    { id: 'did-not-run', label: "Didn't run" },
    { id: 'ignored-request', label: 'Ignored my request' },
    { id: 'wrong-answer', label: 'Wrong answer' },
    { id: 'looks-bad', label: 'Looks bad' },
    { id: 'too-slow', label: 'Too slow' },
    { id: 'too-many-tokens', label: 'Too many tokens' },
];
