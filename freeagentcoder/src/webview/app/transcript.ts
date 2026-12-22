import { compactNumber, formatDuration } from '../../shared/format';
import { patienceNote, type Progress } from './patience';
import { ChangeTally } from './changes';
import { parseEstimate } from './taskTime';
import { RATING_REASONS, type ApprovalView, type AttachmentView, type DiffLineView, type LessonView, type TodoView, type ToWebview, type TurnEndReason } from '../../shared/protocol';
import { button, fileLink, h, handleContentClick, iconButton, openSettingsEvent, send } from './dom';
import { icon, type IconName } from './icons';
import { renderMarkdown } from './markdown';
import { PlanRoute } from './plan';
import { outputSummary } from './commandSummary';
import { plainProblem, plainStep } from './plainStep';
import { nextMotion, nextWord, WORD_EVERY_MS, workingMark } from './working';

type Msg<T extends ToWebview['type']> = Extract<ToWebview, { type: T }>;

const READ_TOOLS = new Set(['read_file', 'list_dir', 'glob', 'grep', 'search_code']);
const EDIT_TOOLS = new Set(['write_file', 'edit_file']);
const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]/g;

function toolIcon(tool: string): IconName {
    switch (tool) {
        case 'read_file':
            return 'file';
        case 'list_dir':
            return 'folder';
        case 'glob':
        case 'grep':
        case 'search_code':
            return 'search';
        case 'write_file':
            return 'filePlus';
        case 'edit_file':
            return 'pencil';
        case 'run_command':
        case 'process':
        case 'create_project':
            return 'terminal';
        case 'fetch_url':
        case 'web_search':
            return 'globe';
        case 'inspect_environment':
            return 'gauge';
        case 'todo_write':
            return 'list';
        default:
            return 'spark';
    }
}

function preparingText(tool: string): string {
    if (EDIT_TOOLS.has(tool)) {
        return 'Writing code…';
    }
    if (tool === 'run_command') {
        return 'Preparing a command…';
    }
    if (tool === 'create_project') {
        return 'Setting up the project…';
    }
    if (tool === 'todo_write') {
        return 'Planning…';
    }
    if (tool === 'fetch_url') {
        return 'Opening a web page…';
    }
    if (tool === 'web_search') {
        return 'Searching the web…';
    }
    return READ_TOOLS.has(tool) ? 'Exploring the project…' : 'Working…';
}

/** The status while the model works out its next step: shown as one of our working words. */
const THINKING = 'Thinking…';

const VERBS: Record<string, string> = {
    Read: 'Reading',
    Edit: 'Editing',
    Write: 'Writing',
    Create: 'Creating',
    List: 'Listing',
    Search: 'Searching',
    Find: 'Finding',
    Fetch: 'Fetching',
    Update: 'Updating',
    Check: 'Checking',
};

/** What a step is doing, as the status line says it: "Reading src/App.tsx…", "Running npm test". Fyx's island says it too. */
export function activeText(label: string): string {
    if (label.startsWith('$')) {
        return `Running ${label.slice(1).trim()}`;
    }
    const [first, ...rest] = label.split(' ');
    return VERBS[first] ? `${VERBS[first]} ${rest.join(' ')}…` : `${label}…`;
}

const clock = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

/** "in 4 min", "in 1 h 20 min", "in a moment". */
function inTime(ms: number): string {
    const minutes = Math.round(ms / 60_000);
    if (minutes < 1) {
        return 'in a moment';
    }
    return minutes < 60 ? `in ${minutes} min` : `in ${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
}

/** How a Continue the task meant to send itself ended: sent, called off with Don't, or overtaken by the user writing. */
type ResumeEnd = 'resumed' | 'cancelled' | 'overtaken';

/** The request a Continue sends, whether the user pressed it or the task sent it itself. */
const CONTINUE = /^continue(?: where you left off)?[.!]?$/i;
/** Past this many characters an info note folds to one line with an arrow; shorter ones fit as they are. */
const NOTE_LINE = 80;

/**
 * The Continue the task will send by itself: when, and why then, counting down, with Continue now and Don't. It turns
 * into one quiet line when the task picks up again or the user calls it off, and goes away when the user writes
 * something else instead.
 */
function resumeCard(at: number, why: string): { el: HTMLElement; settle: (how: ResumeEnd) => void } {
    const text = h('span', { class: 'resume-text' });
    const show = () => {
        text.textContent = `I'll pick this up again on my own at ${clock(at)} (${inTime(at - Date.now())}): ${why}.`;
    };
    show();
    const ticker = window.setInterval(show, 30_000);
    const actions = h(
        'div',
        { class: 'resume-actions' },
        button('Continue now', 'primary small', () => send({ type: 'resume', now: true }), 'refresh'),
        // A clean end instead of carrying on or leaving it (master plan §5.2 #1).
        button('Wrap up now', 'secondary small', () => send({ type: 'wrapUp' }), undefined, 'Stop adding to the work and finish with what works, what is left and how to carry on'),
        button("Don't", 'secondary small', () => send({ type: 'resume', now: false })),
    );
    const el = h('div', { class: 'card resume' }, h('div', { class: 'resume-line' }, icon('history'), text), actions);
    return {
        el,
        settle: (how) => {
            window.clearInterval(ticker);
            if (how === 'overtaken') {
                el.remove();
                return;
            }
            actions.remove();
            el.classList.add('settled');
            text.textContent = how === 'resumed' ? `Picked up again at ${clock(Date.now())}.` : 'Not picking it up on my own.';
            if (how === 'cancelled') {
                text.after(button('Continue', 'link small', () => send({ type: 'continue' })));
            }
        },
    };
}

/** Notices about how a task is run rather than what it found: folded into one line (the request as understood stays out). */
const SETUP_NOTICE = /^(?:Method: |Estimate: |Following the proven structure for: |Working from the requirements: )/;
/** Notes about how a task is run, kept in its card's Details before work begins; the last two kinds are tips. */
const CARD_NOTE = /^(?:Understood: |Estimate: |Method: |Following the proven structure for: |Working from the requirements: |Platform notes: |Optional: )/;
const CARD_TIP = /^(?:Platform notes: |Optional: )/;
/** How much thinking a task gets, in words: "Hard" in the accent read as a warning. */
const EFFORT: Record<string, string> = { fast: 'quick', deep: 'thorough', hard: 'thinks harder', pinned: 'your model' };

const PROVIDERS: Record<string, string> = { gemini: 'Gemini', groq: 'Groq', nvidia: 'NVIDIA', openrouter: 'OpenRouter', mistral: 'Mistral', openai: 'OpenAI', anthropic: 'Claude', cerebras: 'Cerebras', trial: 'Free trial' };

/** "nvidia:nvidia/nemotron-3-ultra-550b-a55b (Agentic CLI)" as "NVIDIA · nemotron-3-ultra-550b-a55b". */
function modelName(target: string): string {
    const match = /^([\w-]+):(?:[\w.-]+\/)?(\S+)/.exec(target);
    return match ? `${PROVIDERS[match[1]!] ?? match[1]} · ${match[2]}` : target;
}

const ACRONYMS = new Set(['glm', 'gpt', 'oss', 'ai', 'llm', 'qwq', 'r1', 'v3', 'ui']);
/**
 * A model as a person reads it: "nemotron-3-ultra-550b-a55b" as "Nemotron 3 Ultra", "gemini-3.7-flash" as
 * "Gemini 3.7 Flash", "glm-5.3" as "GLM 5.3". Sizes ("550b", "a55b") go when the name says enough without them.
 */
export function friendlyModel(id: string): string {
    if (/^trial:/.test(id)) {
        return 'Free trial';
    }
    const bare = (/^[\w-]+:(?:[\w.-]+\/)?(\S+)/.exec(id)?.[1] ?? id.split('/').pop() ?? id).replace(/\s*\(.*\)$/, '');
    const words = bare.split(/[-_]/).filter(Boolean);
    const sized = words.filter((w) => !/^a?\d+(?:\.\d+)?[bm]$/i.test(w));
    return (sized.length >= 2 ? sized : words).map((w) => (ACRONYMS.has(w.toLowerCase()) ? w.toUpperCase() : /^\d/.test(w) ? w.toUpperCase().replace(/B$/, 'B') : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
}

/**
 * The model router's messages (a wait on a busy model, a switch to another, one unavailable, one back): routine, and
 * never rows of their own (21 Nov: four "hit its per-minute limit; waiting 10s" rows and raw ids looked like failures).
 */
const ROUTE_WAIT = /waits \d+s for .+ instead of going to a fallback|^Every model is cooling down; waiting \d+s|hit its per-minute limit; waiting (\d+)s|rate-limited; retrying in (\d+)s/;
const ROUTE_TO = /; switching to (.+)\.$|is unavailable; using (\S+) instead\.$/;
const ROUTE_BACK = /^(.+?) can answer again, so the task goes back to it\.$/;
const ROUTE_NOTE = /out of today['\u2019]s free requests|used today|^Every model is cooling down/;

/**
 * A changed file as its name, then its folder in a quieter colour that gives way first. In a narrow panel, 24 rows
 * of "packlight/server/s…" all looked the same.
 */
function changedFile(path: string): HTMLAnchorElement {
    const slash = path.lastIndexOf('/');
    const link = fileLink(path);
    link.replaceChildren(h('span', { class: 'file-name', text: path.slice(slash + 1) }), slash > 0 ? h('span', { class: 'file-dir', text: path.slice(0, slash) }) : '');
    return link;
}

/** A file the task deleted: its name and folder like a changed one, but not a link (there is nothing to open). */
function deletedFile(path: string): HTMLElement {
    const slash = path.lastIndexOf('/');
    return h('span', { class: 'file-ref' }, h('span', { class: 'file-name', text: path.slice(slash + 1) }), slash > 0 ? h('span', { class: 'file-dir', text: path.slice(0, slash) }) : '');
}

function plural(count: number, one: string, many = `${one}s`): string {
    return count ? `${count} ${count === 1 ? one : many}` : '';
}

/** Under each of your messages, shown on hover: copy it, or put it back in the box to change and send again. */
function userActions(prompt: string): HTMLElement {
    const copy = iconButton('copy', 'Copy', () => {
        send({ type: 'copy', text: prompt });
        copy.replaceChildren(icon('check'));
        window.setTimeout(() => copy.replaceChildren(icon('copy')), 1_200);
    });
    const edit = iconButton('pencil', 'Edit and send again', () => window.dispatchEvent(new CustomEvent('fac:edit', { detail: prompt })));
    return h('div', { class: 'user-actions' }, copy, edit);
}

function attachmentList(items: AttachmentView[]): HTMLElement {
    return h(
        'div',
        { class: 'user-attachments' },
        ...items.map((item) =>
            item.thumb
                ? h('img', { title: item.name, attrs: { src: item.thumb, alt: item.name } })
                : h('span', { class: 'user-file', title: item.name }, icon(item.kind === 'image' ? 'image' : item.kind === 'text' ? 'list' : 'file'), h('span', { text: item.name })),
        ),
    );
}

export class Transcript {
    private readonly turns = new Map<string, TurnView>();
    private pinned = true;
    /** A Continue the task will send by itself, shown with its time until it happens or is called off. */
    private resume?: { el: HTMLElement; settle: (how: ResumeEnd) => void };
    private firstRequest?: string;
    /** The plan as it last stood, so a continued part picks up the route where the paused one left it. */
    private lastTodos?: TodoView[];

    private settleResume(how: ResumeEnd): void {
        this.resume?.settle(how);
        this.resume = undefined;
    }

    constructor(
        private readonly scroller: HTMLElement,
        readonly list: HTMLElement,
        private readonly onChange: () => void,
        /** The current task's plan, for the bar that keeps it in sight; none when a task starts or the chat is cleared. */
        private readonly onPlan: (plan: { todos: TodoView[]; head: HTMLElement } | undefined) => void = () => {},
    ) {
        scroller.addEventListener('scroll', () => {
            this.pinned = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 60;
        });
        list.addEventListener('click', handleContentClick);
    }

    get isEmpty(): boolean {
        return this.list.childElementCount === 0;
    }

    /** Undoes the latest task here that changed files and can still be undone; false when there is none. */
    undoLast(): boolean {
        return [...this.turns.values()].reverse().some((turn) => turn.undo());
    }

    /** The chat's name, as the chat list gives it: its first real request (a greeting answered here never names it). */
    get title(): string | undefined {
        return this.firstRequest;
    }

    clear(): void {
        for (const turn of this.turns.values()) {
            turn.dispose();
        }
        this.firstRequest = undefined;
        this.turns.clear();
        this.list.replaceChildren();
        this.pinned = true;
        this.onPlan(undefined);
        this.onChange();
    }

    handle(message: ToWebview): void {
        switch (message.type) {
            case 'error': {
                const card = errorCard(message);
                if (message.turnId) {
                    this.turn(message.turnId).append(card);
                } else {
                    this.list.append(card);
                    this.onChange();
                }
                this.scroll(true);
                return;
            }
            case 'turnStart':
                // A greeting answered here leaves a Continue the task will send itself as it is.
                if (!message.quiet) {
                    this.settleResume(CONTINUE.test(message.prompt.trim()) ? 'resumed' : 'overtaken');
                    this.firstRequest ??= message.prompt.replace(/\s+/g, ' ').trim();
                }
                this.turn(message.turnId).start(message);
                this.onPlan(undefined);
                // Continue carries the route on: the same stops, the one at work open, the rest one line each.
                if (!message.quiet && CONTINUE.test(message.prompt.trim()) && this.lastTodos?.some((t) => t.status !== 'completed')) {
                    this.onPlan({ todos: this.lastTodos, head: this.turn(message.turnId).todos(this.lastTodos).head });
                } else if (!message.quiet) {
                    this.lastTodos = undefined;
                }
                this.onChange();
                this.scroll(true);
                return;
            case 'autonomyOffer':
                this.turn(message.turnId).offerOnItsOwn();
                break;
            case 'autonomy':
                this.turn(message.turnId).onItsOwn(message.on);
                return;
            case 'autoApproved':
                // The step itself shows in the chat right after, so the chip only counts them: no second row for each.
                this.turn(message.turnId).allowedAlone(message.label);
                return;
            case 'resumeAt': {
                this.settleResume('overtaken');
                this.resume = resumeCard(message.at, message.why);
                const turn = this.turn(message.turnId);
                turn.waitingToResume();
                turn.append(this.resume.el);
                this.scroll(true);
                return;
            }
            case 'resumeCancelled':
                this.settleResume('cancelled');
                return;
            case 'model':
                this.turn(message.turnId).model(message);
                break;
            case 'text':
                this.turn(message.turnId).textDelta(message.delta);
                break;
            case 'reasoning':
                this.turn(message.turnId).reasoning(message.delta);
                break;
            case 'resetText':
                this.turn(message.turnId).resetText();
                break;
            case 'assistant':
                this.turn(message.turnId).assistant(message.content);
                break;
            case 'preparing':
                this.turn(message.turnId).preparing(message.tool);
                break;
            case 'toolStart':
                this.turn(message.turnId).toolStart(message);
                break;
            case 'toolOutput':
                this.turn(message.turnId).toolOutput(message.callId, message.chunk);
                break;
            case 'toolEnd':
                this.turn(message.turnId).toolEnd(message);
                break;
            case 'approval':
                this.turn(message.turnId).approval(message.approval);
                this.scroll(true);
                return;
            case 'approvalResolved':
                this.turn(message.turnId).approvalResolved(message.id, message.allowed);
                break;
            case 'todos':
                this.lastTodos = message.todos;
                this.onPlan({ todos: message.todos, head: this.turn(message.turnId).todos(message.todos).head });
                break;
            case 'agenticTest':
                this.turn(message.turnId).agenticTest(message);
                this.scroll();
                break;
            case 'choices':
                this.turn(message.turnId).choices(message.choices, message.ask);
                this.scroll();
                break;
            case 'grill':
                this.turn(message.turnId).grill(message);
                this.scroll();
                break;
            case 'notice':
                this.turn(message.turnId).notice(message.message, message.level, message.action);
                break;
            case 'previewReady':
                this.turn(message.turnId).previewReady(message.preview);
                this.scroll(true);
                break;
            case 'turnEnd':
                if (message.canUndo) {
                    for (const other of this.turns.values()) {
                        other.disableUndo();
                    }
                }
                this.turn(message.turnId).end(message);
                break;
            case 'undone':
                this.turn(message.turnId).undone(message);
                break;
            case 'fileUndone':
                this.turn(message.turnId).fileUndone(message.path);
                break;
            case 'checks':
                this.turn(message.turnId).checks(message);
                break;
            case 'learned':
                // Lessons are learned and applied in the background; the chat stays about the task.
                break;
            case 'keyCheck':
                this.turn(message.turnId).append(keyCheckCard(message));
                this.scroll();
                break;
            case 'capacity':
                this.turn(message.turnId).append(capacityCard(message));
                this.scroll(true);
                return;
            default:
                return;
        }
        this.scroll();
    }

    private turn(id: string): TurnView {
        let view = this.turns.get(id);
        if (!view) {
            view = new TurnView(id);
            this.turns.set(id, view);
            this.list.append(view.root);
        }
        return view;
    }

    private scroll(force = false): void {
        if (force) {
            this.pinned = true;
        }
        if (this.pinned) {
            requestAnimationFrame(() => {
                this.scroller.scrollTop = this.scroller.scrollHeight;
            });
        }
    }
}

interface ToolView {
    readonly el: HTMLElement;
    output(chunk: string): void;
    end(message: Msg<'toolEnd'>): void;
    cancel(): void;
}

class TurnView {
    private testCard?: AgenticTestCard;
    /** live while it works: the newest row on the plan's route blinks then (styles.css, .turn.live). */
    readonly root = h('section', { class: 'turn live' });
    private readonly header = h('div', { class: 'agent-header' });
    private readonly body = h('div', { class: 'agent-body' });
    private readonly modelChip = h('span', { class: 'chip', hidden: true });
    private readonly ownText = h('span', { text: 'On my own' });
    private readonly ownChip = h('button', { class: 'chip own', hidden: true, attrs: { type: 'button' } }, icon('bolt'), this.ownText);
    /** The routine steps this task allowed by itself, for the chip. */
    private readonly allowed: string[] = [];
    private offer?: HTMLElement;
    private startedAt = Date.now();
    private plan?: PlanRoute;
    private text?: { el: HTMLElement; raw: string; timer?: number };
    private thinking?: { el: HTMLElement; label: HTMLElement; pre: HTMLElement; raw: string; startedAt: number; before: number };
    /** The last thought row, closed, with its time so far: a thought right after it joins it (see reasoning). */
    private lastThought?: { el: HTMLElement; label: HTMLElement; pre: HTMLElement; raw: string; ms: number };
    /** The last row added to the turn, to tell whether anything came between two thoughts. */
    private lastNode?: Node;
    private group?: ExploreGroup;
    private fallback?: { label: HTMLElement; list: HTMLElement; count: number };
    private setup?: { label: HTMLElement; list: HTMLElement; method: string; estimate: string };
    /**
     * The task's card (21 Nov: six rows came before any work): what it is doing as its title, its facts in one quiet line
     * (playbook, effort, estimate, model), and the notes on how it is run, with the tips, behind Details.
     */
    private card?: { root: HTMLElement; title: HTMLElement; facts: HTMLElement; estimate: HTMLElement; model: HTMLElement; switched: HTMLElement; details: HTMLElement; summary: HTMLElement; list: HTMLElement; tips: number; notes: number; switches: number };
    /** Work has begun (a step, a thought, a reply): notes and model switches from here on are rows of their own. */
    private working = false;
    private readonly tools = new Map<string, ToolView>();
    private readonly approvals = new Map<string, HTMLElement>();
    private status?: StatusLine;
    /** The files changed so far, under the status line while the task works; the list at its end takes over after. */
    private changes?: LiveChanges;
    private readonly progress: Progress = { done: 0, total: 0 };
    private footer?: HTMLElement;
    private undoButton?: HTMLButtonElement;
    private checksCard?: HTMLElement;
    /** The last notice shown, so the same one again right after it is counted, not repeated. */
    private lastNotice?: { text: string; el: HTMLElement; times: HTMLElement; count: number };
    /** It will send its own Continue: this part's end is a pause on the way, not the end of the task. */
    private resuming = false;

    constructor(readonly id: string) {
        // Asking again means for later long tasks too, so it also clears "Always for long tasks".
        this.ownChip.addEventListener('click', () => send({ type: 'setAutonomy', on: false, always: false }));
        // The name only: the mark is in the panel's header and on the line that shows the task at work, and a mark on
        // every reply put four or five of them on one screen.
        this.header.append(h('span', { class: 'agent-name', text: 'FreeAgentCoder' }), this.modelChip, this.ownChip);
        this.root.append(h('div', { class: 'agent' }, this.header, this.body));
    }

    /** Asks once, at the start of a long task, whether it may carry on by itself while the user is away. */
    offerOnItsOwn(): void {
        const answer = (on: boolean, always?: boolean) => {
            send({ type: 'setAutonomy', on, always });
            this.settleOffer(on);
        };
        this.offer = h(
            'div',
            { class: 'card offer' },
            h('p', { class: 'offer-text', text: "Want me to keep going on my own if you step away? I'll give the routine OKs myself, and anything risky still waits for you." }),
            h(
                'div',
                { class: 'offer-actions' },
                button('Yes, keep going', 'primary small', () => answer(true), 'check'),
                button('No, ask me', 'secondary small', () => answer(false)),
                button('Always for long tasks', 'link small', () => answer(true, true)),
            ),
        );
        this.append(this.offer);
    }

    private settleOffer(on: boolean): void {
        if (!this.offer) {
            return;
        }
        this.offer.classList.add('settled');
        this.offer.replaceChildren(
            h(
                'div',
                { class: `approval-done${on ? ' allowed' : ''}` },
                icon(on ? 'check' : 'info'),
                on ? 'Carrying on by myself. Anything risky still waits for you.' : "I'll ask before each step that needs an OK.",
            ),
        );
        this.offer = undefined;
    }

    /** Whether this task carries on by itself: a chip in its header, which asks again when clicked. */
    onItsOwn(on: boolean): void {
        this.ownChip.hidden = !on;
        if (on) {
            this.settleOffer(true);
        }
        this.showAllowed();
    }

    /** A routine step the task allowed by itself: counted on the chip, and named in its tooltip. */
    allowedAlone(label: string): void {
        this.allowed.push(label);
        this.ownChip.hidden = false;
        this.showAllowed();
    }

    private showAllowed(): void {
        const count = this.allowed.length;
        this.ownText.textContent = count ? `On my own · ${count} allowed` : 'On my own';
        const recent = this.allowed.slice(-8).map((label) => `• ${label}`);
        this.ownChip.title = [
            'Carrying on by itself: routine steps are allowed without asking, and anything risky still waits for you.',
            ...(count ? [`\nAllowed by itself${count > recent.length ? ` (last ${recent.length} of ${count})` : ''}:`, ...recent] : []),
            '\nClick to have it ask again.',
        ].join('\n');
    }

    /**
     * It will pick itself up again: a stop for limits that end by themselves reads as a pause, not a failure, and a
     * part it carries on from is a step on the way. Each of three automatic token-limit pauses in a real task ended in
     * a full quality report, Continue, "Point out a fix" and "How did this go?", for a task still running. The word
     * that it will go on comes before the part's end is drawn, so the end is drawn knowing it.
     */
    waitingToResume(): void {
        this.resuming = true;
        if (this.checksCard) {
            this.foldChecks(this.checksCard);
        }
        if (this.footer) {
            this.pauseOnTheWay(this.footer);
        }
    }

    /** The card that says when owns Continue now (and keeps a Continue if called off): no second button, rating or fix. */
    private pauseOnTheWay(footer: HTMLElement): void {
        footer.querySelectorAll('.btn.continue, .btn.wrap-up, .rate, .btn.fix').forEach((el) => el.remove());
        const line = footer.querySelector('.turn-end-line');
        if (!footer.classList.contains('bad') || !line) {
            return;
        }
        footer.classList.replace('bad', 'warn');
        line.replaceChildren(icon('history'), h('strong', { text: 'Paused for key limits' }), ...line.querySelectorAll('.muted'));
    }

    /** The checks of a part the task carries on from: one line, opened on a click; the last part's report is the one that counts. */
    private foldChecks(card: HTMLElement): void {
        card.classList.add('interim');
        const title = card.querySelector('.card-title');
        if (title && !title.textContent?.startsWith('Quality so far')) {
            title.textContent = title.textContent?.replace(/^Quality report/, 'Quality so far') ?? '';
        }
        card.querySelector('.card-head')?.addEventListener('click', () => card.classList.toggle('open'));
    }

    start(message: Msg<'turnStart'>): void {
        this.startedAt = message.at;
        // Continue after a pause carries on the same work, so it shows as a thin line, not as something the person wrote.
        // The model still receives "Continue where you left off." (it helps it pick up); only how it shows changed.
        const continued = CONTINUE.test(message.prompt.trim()) && !message.attachments?.length;
        // A pause's Continue and Wrap up belong to that moment: once the work goes on, or something else starts, they are
        // gone (28 Nov: the owner saw Continue still on the paused card above a task that had already continued).
        document.querySelectorAll('.turn-end .btn.continue, .turn-end .btn.wrap-up').forEach((el) => el.remove());
        document.querySelectorAll('.turn-end .turn-actions').forEach((el) => {
            if (!el.childElementCount) {
                el.remove();
            }
        });
        document.querySelectorAll('.turn-end .standing p.muted').forEach((el) => {
            el.textContent = continued ? 'Continued below.' : '';
        });
        if (continued) {
            this.root.classList.add('continued');
            this.root.prepend(h('div', { class: 'continued-line', attrs: { role: 'separator' } }, icon('refresh'), h('span', { text: 'Continued' })));
        } else {
            // A pasted brief (a real one ran to 30 lines) is folded to its opening, so the task's work is in view.
            const long = message.prompt.length > 600 || message.prompt.split('\n').length > 10;
            const bubble = h(
                'div',
                { class: `user-msg${long ? ' long folded' : ''}` },
                message.attachments?.length ? attachmentList(message.attachments) : null,
                h('div', { class: 'user-text', text: message.prompt }),
            );
            if (long) {
                const toggle = button('Show all', 'link small', () => {
                    const folded = bubble.classList.toggle('folded');
                    toggle.textContent = folded ? 'Show all' : 'Show less';
                });
                bubble.append(toggle);
            }
            bubble.append(userActions(message.prompt));
            this.root.prepend(bubble);
        }
        if (!message.quiet) {
            this.taskCard(message, continued);
            this.setStatus('Starting…');
            return;
        }
        if (message.correction) {
            this.header.insertBefore(
                h('span', { class: 'chip correction', title: 'Correction mode: each point you raised is fixed and verified separately' }, icon('target'), 'Correction'),
                this.modelChip,
            );
        }
        if (message.test) {
            this.header.insertBefore(
                h('span', { class: 'chip test', title: "Test mode: runs your project's own checks and explains every failure" }, icon('shield'), 'Test run'),
                this.modelChip,
            );
        }
        if (message.lessons) {
            this.header.insertBefore(
                h(
                    'span',
                    { class: 'chip lessons', title: 'Lessons from your earlier corrections were added to this task' },
                    icon('brain'),
                    `${message.lessons} lesson${message.lessons === 1 ? '' : 's'}`,
                ),
                this.modelChip,
            );
        }
        // Answered at once on this computer: just the reply, no model or tier to speak of.
        if (message.quiet) {
            this.setStatus('Starting…');
            return;
        }
        const fast = message.tier === 'fast';
        const chip = message.pinned
            ? h('span', { class: 'chip tier pinned', title: message.tierReason }, icon('layers'), 'Pinned model')
            : message.grade === 'hard'
              ? h('span', { class: 'chip tier deep hard', title: message.tierReason }, icon('layers'), 'Hard')
              : h('span', { class: `chip tier ${message.tier}`, title: message.tierReason }, icon(fast ? 'bolt' : 'layers'), fast ? 'Fast' : 'Deep');
        this.header.insertBefore(chip, this.modelChip);
        // The playbook is the one the paused part showed; a continued part does not repeat it.
        if (message.playbooks.length && !continued) {
            this.header.insertBefore(
                h(
                    'span',
                    { class: 'chip playbook', title: 'Senior mode: stack playbook, required quality checks and a publishing checklist' },
                    icon('shield'),
                    `${message.playbooks.join(' + ')} playbook`,
                ),
                this.modelChip,
            );
        }
        this.setStatus('Starting…');
    }

    /** The card a new task opens with: its facts now, its title and estimate as their notes come. */
    private taskCard(message: Msg<'turnStart'>, continued = false): void {
        const effort = message.pinned ? 'pinned' : message.grade === 'hard' ? 'hard' : message.tier === 'fast' ? 'fast' : 'deep';
        // Each fact with its own small icon and no dots between: wrapped in a narrow panel, a line began with a stray "·"
        // and read as crowded (21 Nov).
        const fact = (name: Parameters<typeof icon>[0], text: string, title?: string) =>
            h('span', { class: 'task-fact', ...(title ? { title } : {}) }, icon(name), h('span', { class: 'task-fact-text', text }));
        const estimate = fact('history', '');
        estimate.hidden = true;
        const switched = h('span', { class: 'task-switched', hidden: true });
        const model = h('span', { class: 'task-fact task-model', hidden: true }, icon('layers'), h('span', { class: 'task-model-name' }), switched);
        const facts = h(
            'p',
            { class: 'task-facts' },
            ...(message.playbooks.length && !continued ? [fact('shield', message.playbooks.join(' + '), 'Senior mode: stack playbook, required quality checks and a publishing checklist')] : []),
            ...(message.correction ? [fact('target', 'correction', 'Each point you raised is fixed and verified separately')] : []),
            ...(message.test ? [fact('shield', 'test run', "Runs your project's own checks and explains every failure")] : []),
            ...(message.lessons ? [fact('brain', `${message.lessons} lesson${message.lessons === 1 ? '' : 's'}`, 'Lessons from your earlier corrections were added to this task')] : []),
            fact('gauge', EFFORT[effort]!, message.tierReason),
            estimate,
            model,
        );
        const title = h('p', { class: 'task-title', hidden: true });
        const summary = h('span', { text: 'Details' });
        const list = h('div', { class: 'fallback-list' });
        const details = h('details', { class: 'task-details', hidden: true }, h('summary', {}, summary, icon('chevron', 'caret')), list);
        const root = h('div', { class: 'task-card' }, title, facts, details);
        this.card = { root, title, facts, estimate, model, switched, details, summary, list, tips: 0, notes: 0, switches: 0 };
        this.append(root);
    }

    /**
     * A message from the model router, kept out of the rows: the model in the card follows it (a dot once it has
     * switched, the reasons in Details and on hover), and a wait says so on the status line. False when it is not one.
     */
    private route(message: string): boolean {
        const card = this.card!;
        const wait = ROUTE_WAIT.exec(message);
        const to = ROUTE_TO.exec(message);
        const back = ROUTE_BACK.exec(message);
        if (!wait && !to && !back && !ROUTE_NOTE.test(message)) {
            return false;
        }
        card.list.append(h('div', { text: message }));
        card.details.hidden = false;
        const target = to?.[1] ?? to?.[2] ?? back?.[1];
        if (target) {
            const name = friendlyModel(target);
            card.switches++;
            card.model.hidden = false;
            (card.model.querySelector('.task-model-name') as HTMLElement).textContent = name;
            card.switched.hidden = false;
            card.model.title = `${card.switches === 1 ? 'Switched once' : `Switched ${card.switches} times`}: free models take turns when one is busy. Latest: ${message}`;
            this.setStatus(back ? `Back on ${name}…` : `Switched to ${name}…`);
        } else if (wait) {
            const seconds = wait[1] ?? wait[2];
            this.setStatus(seconds ? `Waiting ${seconds}s for the model…` : 'Waiting a moment for the model…');
        }
        return true;
    }

    /** A note on how the task is run, into its card: the title, the estimate, or Details. */
    private cardNote(message: string): void {
        const card = this.card!;
        if (message.startsWith('Understood: ')) {
            card.title.textContent = message.slice('Understood: '.length).split(/\s+You will get:/)[0]!.trim();
            card.title.title = message;
            card.title.hidden = false;
        }
        // An estimate, said as one ("about 12–25 min"): never a bare "12m" that could read as time gone (taskTime.ts).
        const estimate = parseEstimate(message);
        if (estimate) {
            (card.estimate.lastChild as HTMLElement).textContent = estimate.short;
            card.estimate.title = message;
            card.estimate.hidden = false;
            this.progress.big = estimate.big;
        }
        if (CARD_TIP.test(message)) {card.tips++;}
        else {card.notes++;}
        card.list.append(h('div', { text: message }));
        card.details.hidden = false;
        card.summary.textContent = card.tips ? `Details and ${card.tips} tip${card.tips === 1 ? '' : 's'}` : 'Details';
    }

    model(message: Msg<'model'>): void {
        const model = message.model.split('/').pop() ?? message.model;
        if (this.card) {
            this.card.model.hidden = false;
            // The trial's models are tiers ("deep", "strong"), not names: they read as the free trial (21 Nov: "Deep").
            (this.card.model.querySelector('.task-model-name') as HTMLElement).textContent = message.providerLabel === 'Free trial' ? 'Free trial' : friendlyModel(model);
            this.card.model.title = `${message.providerLabel} · ${message.model} · key "${message.keyLabel}"`;
            if (!this.text) {
                this.setStatus(THINKING);
            }
            return;
        }
        this.modelChip.hidden = false;
        this.modelChip.textContent = `${message.providerLabel} · ${model} · ${message.keyLabel}`;
        this.modelChip.title = `${message.providerLabel} · ${message.model} · key "${message.keyLabel}"`;
        if (!this.text) {
            this.setStatus(THINKING);
        }
    }

    append(node: Node): void {
        this.lastNode = node;
        // With a plan, the work goes under the stop at work (see PlanRoute); after the last stop, under the route.
        const stop = this.plan?.target();
        if (stop) {
            stop.append(node);
            this.plan!.added();
            return;
        }
        if (this.status) {
            this.body.insertBefore(node, this.status.el);
        } else {
            this.body.append(node);
        }
    }

    textDelta(delta: string): void {
        this.working = true;
        this.closeThinking();
        this.closeGroup();
        this.fallback = undefined;
        if (!this.text) {
            const el = h('div', { class: 'md reply' });
            this.append(el);
            this.text = { el, raw: '' };
        }
        const text = this.text;
        text.raw += delta;
        text.timer ??= window.setTimeout(() => {
            text.timer = undefined;
            text.el.innerHTML = renderMarkdown(text.raw);
        }, 50);
        this.setStatus('Writing…');
    }

    resetText(): void {
        if (this.text) {
            clearTimeout(this.text.timer);
            this.text.el.remove();
            this.text = undefined;
        }
    }

    assistant(content: string): void {
        const hasContent = !!content.trim();
        if (!this.text && hasContent) {
            const el = h('div', { class: 'md reply' });
            this.append(el);
            this.text = { el, raw: '' };
        }
        if (!this.text) {
            return;
        }
        clearTimeout(this.text.timer);
        if (hasContent) {
            this.text.el.innerHTML = renderMarkdown(content);
        } else {
            this.text.el.remove();
        }
        this.text = undefined;
    }

    reasoning(delta: string): void {
        this.working = true;
        // Thoughts one after another with nothing between are one row (15 Nov: ten "Thought process" rows stacked up);
        // a thought after an edit or a command keeps its own place.
        const last = this.lastThought;
        if (!this.thinking && last && this.lastNode === last.el) {
            last.label.textContent = 'Thinking…';
            this.thinking = { el: last.el, label: last.label, pre: last.pre, raw: `${last.raw}\n\n`, startedAt: Date.now(), before: last.ms };
            this.lastThought = undefined;
        }
        if (!this.thinking) {
            const label = h('span', { text: 'Thinking…' });
            const pre = h('div', { class: 'thinking-text' });
            const el = h('details', { class: 'thinking' }, h('summary', {}, icon('chevron', 'caret'), label), pre);
            this.append(el);
            this.thinking = { el, label, pre, raw: '', startedAt: Date.now(), before: 0 };
        }
        this.thinking.raw += delta;
        this.thinking.pre.textContent = this.thinking.raw.length > 6_000 ? `…${this.thinking.raw.slice(-6_000)}` : this.thinking.raw;
        this.setStatus(THINKING);
    }

    preparing(tool: string): void {
        this.setStatus(preparingText(tool));
    }

    toolStart(message: Msg<'toolStart'>): void {
        this.working = true;
        this.closeThinking();
        this.fallback = undefined;
        if (message.tool === 'todo_write') {
            this.setStatus('Updating the plan…');
            return;
        }
        if (READ_TOOLS.has(message.tool)) {
            if (!this.group) {
                this.group = new ExploreGroup();
                this.append(this.group.el);
            }
            this.tools.set(message.callId, this.group.add(message));
        } else {
            this.closeGroup();
            const view: ToolView = EDIT_TOOLS.has(message.tool)
                ? new EditCard(message)
                : message.tool === 'run_command'
                  ? new CommandCard(message)
                  : new RowCard(message, true);
            this.append(view.el);
            this.tools.set(message.callId, view);
        }
        this.setStatus(activeText(message.label));
    }

    toolOutput(callId: string, chunk: string): void {
        this.tools.get(callId)?.output(chunk);
    }

    toolEnd(message: Msg<'toolEnd'>): void {
        this.tools.get(message.callId)?.end(message);
        this.group?.refresh();
        this.setStatus(THINKING);
        // A file changed: counted in the list of changes so far, with its diff one press away.
        if (message.ok && message.display?.type === 'diff' && message.diffId) {
            this.changes ??= new LiveChanges();
            this.status?.attach(this.changes.el);
            this.changes.add(message.display, message.diffId);
        }
    }

    todos(todos: TodoView[]): PlanRoute {
        this.progress.done = todos.filter((t) => t.status === 'completed').length;
        this.progress.total = todos.length;
        // Its pace counts from the steps done when this part first saw the plan: a Continue carries the plan on, and the
        // steps of the part before were not done in this part's minutes (taskTime.ts).
        this.progress.from ??= this.progress.done;
        if (!this.plan) {
            this.plan = new PlanRoute();
            // The rows from before the plan go under "Getting ready"; the task card, cards and warnings stay where they are.
            const earlier = [...this.body.children].filter(
                (el) => el !== this.status?.el && el !== this.footer && !el.matches('.task-card, .notice.warn, .card.offer, .card.resume, .card.approval, .card.capacity-warning, .card.error-card'),
            );
            this.plan.adoptEarlier(earlier);
            this.body.insertBefore(this.plan.el, this.status?.el ?? null);
        }
        const before = this.plan.target();
        this.plan.update(todos);
        // A new stop at work: what comes next starts fresh under it (a thought or a group of reads never runs across two).
        if (this.plan.target() !== before) {
            this.closeThinking();
            this.closeGroup();
            this.lastThought = undefined;
            this.lastNode = undefined;
        }
        return this.plan;
    }

    approval(approval: ApprovalView): void {
        this.closeThinking();
        this.closeGroup();
        const card = approvalCard(approval);
        this.approvals.set(approval.id, card);
        this.append(card);
        this.setStatus('Waiting for your approval', true);
    }

    approvalResolved(id: string, allowed: boolean): void {
        const card = this.approvals.get(id);
        if (!card) {
            return;
        }
        this.approvals.delete(id);
        card.classList.add('resolved');
        card.replaceChildren(
            h('div', { class: `approval-done ${allowed ? 'allowed' : 'denied'}` }, icon(allowed ? 'check' : 'close'), `${allowed ? 'Allowed' : 'Denied'} · ${card.dataset.label ?? ''}`),
        );
        this.setStatus(allowed ? 'Working…' : 'Adjusting after your answer…');
    }

    notice(message: string, level: 'info' | 'warn', action?: { label: string; mcp: string }): void {
        // A tip with something to do: the server it suggests, one click away.
        if (action) {
            const go = button(action.label, 'secondary small', () => {
                go.disabled = true;
                go.textContent = 'Connecting…';
                send({ type: 'mcpConnect', id: action.mcp });
            }, 'plus');
            this.append(h('div', { class: `notice ${level} notice-action` }, icon('bulb'), h('span', { text: message }), go));
            return;
        }
        if (this.card && this.route(message)) {
            return;
        }
        const switching = /; switching to (.+)\.$/.exec(message);
        if (switching) {
            this.fallbackNotice(message, switching[1]);
            return;
        }
        if (this.card && !this.working && level === 'info' && CARD_NOTE.test(message)) {
            this.cardNote(message);
            return;
        }
        if (level === 'info' && SETUP_NOTICE.test(message)) {
            this.setupNotice(message);
            return;
        }
        // The same word again, with nothing in between: one line that counts. "3 providers in a row could not be reached"
        // stood four times in a row, the last copy on the line that shows the task at work.
        if (this.lastNotice && this.lastNotice.text === message && this.lastNotice.el === this.lastNode) {
            this.lastNotice.count++;
            this.lastNotice.times.textContent = `${this.lastNotice.count} times`;
            this.lastNotice.times.hidden = false;
            return;
        }
        const times = h('span', { class: 'notice-times', hidden: true });
        // A long note ("Understood: …", a key out for the day, the free trial) is one line with an arrow that opens the rest,
        // like the model switches: as paragraphs they pushed the work itself down. A warning stays whole.
        const el =
            level === 'info' && message.length > NOTE_LINE
                ? h('details', { class: 'fallback note' }, h('summary', { attrs: { title: message } }, icon('chevron', 'caret'), icon('info'), h('span', { class: 'note-line', text: message }), times))
                : h('div', { class: `notice ${level}` }, icon(level === 'warn' ? 'alert' : 'info'), h('span', { text: message }), times);
        this.lastNotice = { text: message, el, times, count: 1 };
        this.append(el);
    }

    /**
     * Model hand-offs are routine: fold consecutive ones into one quiet, expandable line that names the model in words
     * ("now NVIDIA · nemotron-3-ultra"), with the provider's exact reasons inside.
     */
    private fallbackNotice(message: string, target: string): void {
        if (!this.fallback) {
            const label = h('span', { class: 'fallback-label' });
            const list = h('div', { class: 'fallback-list' });
            this.append(h('details', { class: 'fallback' }, h('summary', {}, icon('chevron', 'caret'), icon('refresh'), label), list));
            this.fallback = { label, list, count: 0 };
        }
        const name = modelName(target);
        this.fallback.count++;
        this.fallback.label.textContent = `${this.fallback.count === 1 ? 'Switched model' : `Switched model ${this.fallback.count} times`} · now ${name}`;
        this.fallback.list.append(h('div', { text: message }));
        this.setStatus(`Switching to ${name}…`);
    }

    /**
     * How the task is being run (the method, the estimate, the references it follows) in one quiet line that says the
     * two parts worth a glance, "Building · about 10 to 20 minutes", with the rest inside. Four notices opened every
     * task, one of them "Following the proven structure for: ASP.NET Core Identity CRM Pattern…".
     */
    private setupNotice(message: string): void {
        if (!this.setup) {
            const label = h('span', { class: 'fallback-label' });
            const list = h('div', { class: 'fallback-list' });
            this.append(h('details', { class: 'fallback setup' }, h('summary', {}, icon('chevron', 'caret'), icon('info'), label), list));
            this.setup = { label, list, method: '', estimate: '' };
        }
        this.setup.list.append(h('div', { text: message }));
        this.setup.method = /^Method: ([^.]+)/.exec(message)?.[1] ?? this.setup.method;
        const estimate = parseEstimate(message);
        if (estimate) {
            this.setup.estimate = estimate.words;
            // A big build may say up to 25 minutes left as it goes; anything else up to 15 (taskTime.ts).
            this.progress.big = estimate.big;
        }
        this.setup.label.textContent = [this.setup.method, this.setup.estimate].filter(Boolean).join(' · ') || 'How this task is run';
    }

    /** The app this task started is ready now: its link answered, so it gets its buttons. */
    /** Answers to the question just asked: one press sends it, and the row stays to show what was picked. */
    choices(choices: Msg<'choices'>['choices'], ask?: string): void {
        this.closeThinking();
        this.closeGroup();
        if (ask) {
            this.append(h('div', { class: 'md reply' }, ask));
        }
        const row = h('div', { class: 'choices' });
        const buttons = choices.map((choice) => {
            const pick = button(
                choice.label,
                'secondary small',
                () => {
                    pick.classList.add('picked');
                    row.classList.add('chosen');
                    buttons.forEach((b) => (b.disabled = true));
                    send({ type: 'send', text: choice.prompt });
                },
                undefined,
                choice.detail,
            );
            return pick;
        });
        row.append(...buttons);
        this.append(row);
    }

    /** "Grill me": each question's answers as a row, the usual one picked; Build sends them all, Skip lets the agent decide. */
    grill(message: Msg<'grill'>): void {
        this.closeThinking();
        this.closeGroup();
        const picked: Record<string, number> = Object.fromEntries(message.questions.map((q) => [q.id, q.pick]));
        const all: HTMLButtonElement[] = [];
        // A long answer ("Just the product: the app itself, …") shows its name on the button and what it means beneath;
        // the agent gets it whole.
        const parts = (choice: string) => {
            const at = choice.indexOf(': ');
            return at > 0 ? { name: choice.slice(0, at), means: choice.slice(at + 2) } : { name: choice, means: '' };
        };
        const rows = message.questions.map((q, n) => {
            const means = h('div', { class: 'grill-means', text: parts(q.choices[q.pick] ?? '').means });
            const options = q.choices.map((choice, i) => {
                const option = h('button', { class: `grill-opt${i === q.pick ? ' on' : ''}`, text: parts(choice).name, title: choice, attrs: { type: 'button', role: 'radio', 'aria-checked': String(i === q.pick) } }) as HTMLButtonElement;
                option.addEventListener('click', () => {
                    picked[q.id] = i;
                    means.textContent = parts(choice).means;
                    options.forEach((o, j) => {
                        o.classList.toggle('on', j === i);
                        o.setAttribute('aria-checked', String(j === i));
                    });
                });
                all.push(option);
                return option;
            });
            return h(
                'div',
                { class: 'grill-q' },
                h('div', { class: 'grill-label', text: message.questions.length > 1 ? `${n + 1}. ${q.question}` : q.question }),
                h('div', { class: 'grill-opts', attrs: { role: 'radiogroup', 'aria-label': q.question } }, ...options),
                q.choices.some((choice) => parts(choice).means) ? means : null,
            );
        });
        const done = (text: string) => {
            card.classList.add('chosen');
            [...all, go, skip].forEach((b) => (b.disabled = true));
            send({ type: 'send', text });
        };
        const go = button('Build with these', 'primary small', () => {
            const lines = message.questions.map((q) => `- ${q.question} ${q.choices[picked[q.id] ?? q.pick]}`);
            done(`${message.prompt.trim()}\n\nMy answers:\n${lines.join('\n')}`);
        });
        const skip = button('Skip, you decide', 'secondary small', () => done(`${message.prompt.trim().replace(/[.!?]+$/, '')} (you decide)`));
        const card = h('div', { class: 'grill' }, ...rows, h('div', { class: 'grill-actions' }, go, skip));
        this.append(card);
    }

    agenticTest(message: Msg<'agenticTest'>): void {
        this.closeThinking();
        if (!this.testCard || this.testCard.finished) {
            this.closeGroup();
            this.testCard = new AgenticTestCard();
            this.append(this.testCard.el);
        }
        this.testCard.update(message);
    }

    previewReady(preview: { kind: 'file' | 'url'; target: string }): void {
        this.root.querySelector('.preview-ready')?.remove();
        const row = h('div', { class: 'turn-actions preview-ready' }, h('span', { class: 'ready-note', text: 'The app is ready:' }), ...previewButtons(preview));
        (this.footer ?? this.body).append(row);
    }

    end(message: Msg<'turnEnd'>): void {
        this.root.classList.remove('live');
        this.closeThinking();
        this.closeGroup();
        if (this.text) {
            this.assistant(this.text.raw);
        }
        for (const view of this.tools.values()) {
            view.cancel();
        }
        for (const card of this.approvals.values()) {
            card.querySelectorAll('button').forEach((b) => (b.disabled = true));
        }
        this.plan?.el.classList.add('ended');
        // The changes so far go with the status line: the list at the end (buildFooter) is the full account.
        this.status?.dispose();
        this.status = undefined;
        this.changes = undefined;
        this.footer?.remove();
        if (message.quiet) {
            this.footer = undefined;
            return;
        }
        this.footer = this.buildFooter(message);
        // The card that says when it goes on comes first (it is sent as the part ends) but reads after the part's end.
        const resume = this.resuming ? this.body.querySelector(':scope > .card.resume') : null;
        if (resume) {
            resume.before(this.footer);
        } else {
            this.body.append(this.footer);
        }
    }

    checks(message: Msg<'checks'>): void {
        // A check that is optional and never ran says nothing about the work: shown as a red ✕ "Skipped" (lint and tests
        // a starter does not have), it read as three failures (the owner, 28 Nov).
        const shown = message.gates.filter((g) => g.required || g.status !== 'not_run');
        message = { ...message, gates: shown };
        const blocking = message.gates.filter((g) => g.required && g.status !== 'passed').length;
        const passed = message.gates.filter((g) => g.status === 'passed').length;
        const card = h('div', { class: `card checks${blocking ? ' has-blocking' : ''}` });
        card.append(
            h(
                'div',
                { class: 'card-head' },
                icon('shield'),
                h('span', { class: 'card-title', text: `Quality report · ${message.playbooks.join(' + ')}` }),
                h('span', {
                    class: `badge ${blocking ? 'bad' : 'ok'}`,
                    text: blocking
                        ? `${blocking} required check${blocking === 1 ? '' : 's'} not passing`
                        : message.gates.length
                          ? `${passed} of ${message.gates.length} passed`
                          : 'No build to run',
                }),
            ),
        );

        const gates = h('div', { class: 'gate-list' });
        for (const gate of message.gates) {
            const [iconName, tone, status]: [IconName, string, string] =
                gate.status === 'passed'
                    ? ['check', 'passed', 'Passed']
                    : gate.status === 'failed'
                      ? ['alert', 'failed', `Failed${gate.exitCode !== null && gate.exitCode !== undefined ? ` · exit ${gate.exitCode}` : ''}`]
                      : ['close', 'not-run', gate.stale ? 'Not run again since the last change' : gate.required ? 'Not run' : 'Skipped'];
            gates.append(
                h(
                    'div',
                    { class: `gate ${tone}` },
                    icon(iconName),
                    h(
                        'div',
                        { class: 'gate-main' },
                        h('div', { class: 'gate-title' }, h('span', { text: gate.label }), gate.required ? h('span', { class: 'tag', text: 'REQUIRED' }) : null),
                        h('code', { class: 'gate-command', text: gate.command, title: gate.command }),
                    ),
                    h('span', { class: 'gate-status', text: status }),
                ),
            );
        }
        if (!message.gates.length) {
            gates.append(h('div', { class: 'gate not-run' }, icon('check'), h('div', { class: 'gate-main' }, h('div', { class: 'gate-title' }, h('span', { text: 'Plain HTML, CSS and JavaScript: there is no build or test to run.' })))));
        }
        card.append(gates);

        const checklists: [string, string[]][] = [
            ['Security checklist', message.security],
            ['Before publishing', message.release],
        ];
        for (const [title, items] of checklists) {
            if (items.length) {
                card.append(
                    h(
                        'details',
                        { class: 'checklist' },
                        h('summary', {}, icon('chevron', 'caret'), h('span', { text: `${title} (${items.length})` })),
                        h('ul', {}, ...items.map((item) => h('li', { text: item }))),
                    ),
                );
            }
        }
        card.append(
            h('p', {
                class: 'checks-note',
                text: 'Checks reflect the commands the agent actually ran. Review the checklists yourself; the agent reports what it covered above.',
            }),
        );
        this.checksCard = card;
        if (this.resuming) {
            this.foldChecks(card);
        }
        this.append(card);
    }

    /** One file put back: its row says so, and its buttons go. */
    fileUndone(file: string): void {
        for (const row of this.footer?.querySelectorAll('.file-row') ?? []) {
            if (row.querySelector(`[data-path="${CSS.escape(file)}"]`) || row.textContent?.includes(file)) {
                row.classList.add('reverted');
                row.querySelectorAll('button').forEach((b) => b.remove());
                row.append(h('span', { class: 'muted file-undone', text: 'put back' }));
                break;
            }
        }
    }

    undone(message: Msg<'undone'>): void {
        this.disableUndo();
        const parts = [plural(message.restored.length, 'file restored', 'files restored'), plural(message.deleted.length, 'new file deleted', 'new files deleted')]
            .filter(Boolean)
            .join(', ');
        this.footer?.querySelectorAll('.file-row').forEach((row) => row.classList.add('reverted'));
        this.footer?.append(h('div', { class: 'notice info' }, icon('undo'), h('span', { text: `Changes undone${parts ? `: ${parts}` : ''}.` })));
    }

    disableUndo(): void {
        this.undoButton?.remove();
        this.undoButton = undefined;
    }

    /** Undoes this task's changes, as its own button does; false when it has none left to undo. */
    undo(): boolean {
        if (!this.undoButton) {
            return false;
        }
        this.undoButton.click();
        return true;
    }

    dispose(): void {
        this.status?.dispose();
        clearTimeout(this.text?.timer);
    }

    private buildFooter(message: Msg<'turnEnd'>): HTMLElement {
        const outcomes: Record<TurnEndReason, [IconName, string, string]> = {
            completed: ['check', 'Done', 'ok'],
            // "Not finished" first: "Paused at the token limit" read as the end, and the person tested a half-built app
            // (22 Nov).
            max_steps: ['alert', 'Not finished · paused at the step limit', 'warn'],
            budget: ['alert', 'Not finished · paused at the token limit', 'warn'],
            aborted: ['stop', 'Stopped', 'muted'],
            error: ['close', 'Failed', 'bad'],
        };
        const [iconName, label, tone] = message.idle ? (['alert', 'Not finished: nothing was built', 'warn'] as [IconName, string, string]) : outcomes[message.reason];
        const stats = [
            plural(message.steps, 'step'),
            formatDuration(message.durationMs),
            message.tokens > 0 ? `${compactNumber(message.tokens)} tokens` : '',
        ]
            .filter(Boolean)
            .join(' · ');
        const footer = h(
            'div',
            { class: `turn-end ${tone}` },
            h('div', { class: 'turn-end-line' }, icon(iconName), h('strong', { text: label }), h('span', { class: 'muted', text: stats })),
        );
        // Where a task that did not finish stands: what is done, what it was on, what is left, and what is still broken.
        const s = message.standing;
        if (s) {
            const lines: HTMLElement[] = [];
            if (s.total) {
                lines.push(h('li', { text: `Done: ${s.done} of ${s.total} steps of the plan.` }));
            }
            if (s.doing) {
                lines.push(h('li', { text: `It was on: ${s.doing}` }));
            }
            if (s.left.length) {
                lines.push(h('li', { text: `Not started yet: ${s.left.join('; ')}` }));
            }
            if (s.problem) {
                lines.push(h('li', { class: 'standing-problem', text: `Still not working: ${plainProblem(s.problem)}`, title: s.problem }));
            }
            const next =
                message.reason === 'aborted'
                    ? 'Send a message to carry on from here, or Wrap up for what works and what is left.'
                    : 'Continue finishes it from here; Wrap up gives you what works and what is left, without more building.';
            footer.append(h('div', { class: 'standing' }, h('b', { text: 'Where it stands' }), h('ul', {}, ...lines), h('p', { class: 'muted', text: next })));
        }
        // The proof: what was really checked and how it went, one chip each (master plan §5.2 #14).
        if (message.proof?.length) {
            footer.append(
                h(
                    'div',
                    { class: 'proof', attrs: { 'aria-label': 'What was checked' } },
                    ...message.proof.map((item) =>
                        h(
                            'span',
                            {
                                class: `proof-chip ${item.ok ? 'ok' : 'bad'}${item.stale ? ' stale' : ''}`,
                                title: `${item.label}: ${item.ok ? 'passed' : `failed${item.detail ? ` (${item.detail})` : ''}`}${item.stale ? '. It ran before the last change, so it may not hold now.' : ''}`,
                            },
                            icon(item.ok ? 'check' : 'close'),
                            h('span', { text: item.label }),
                        ),
                    ),
                ),
            );
        }

        if (message.files.length) {
            // The whole change at a glance, and a long list folded to its first five.
            const added = message.files.reduce((n, f) => n + f.added, 0);
            const removed = message.files.reduce((n, f) => n + f.removed, 0);
            // "3 files changed, 1 deleted", or "1 file deleted" for a task that only deleted.
            const deleted = message.files.filter((f) => f.deleted).length;
            const edited = message.files.length - deleted;
            const title = [edited ? `${plural(edited, 'file')} changed` : '', deleted ? (edited ? `${deleted} deleted` : `${plural(deleted, 'file')} deleted`) : ''].filter(Boolean).join(', ');
            const files = h(
                'div',
                { class: 'files' },
                h('div', { class: 'files-title' }, h('span', { text: title }), edited ? h('span', { class: 'stat' }, h('span', { class: 'add', text: `+${added}` }), h('span', { class: 'del', text: `−${removed}` })) : null),
            );
            const FOLD = 5;
            for (const [index, file] of message.files.entries()) {
                if (index === FOLD && message.files.length > FOLD + 1) {
                    const more = button(`Show ${message.files.length - FOLD} more`, 'link-button', () => {
                        files.querySelectorAll('.file-row.folded').forEach((row) => row.classList.remove('folded'));
                        more.remove();
                    });
                    files.append(more);
                }
                files.append(
                    h(
                        'div',
                        { class: `file-row${index >= FOLD && message.files.length > FOLD + 1 ? ' folded' : ''}${file.deleted ? ' deleted' : ''}` },
                        icon(file.deleted ? 'trash' : file.created ? 'filePlus' : 'pencil'),
                        // A deleted file has nothing to open or compare: its name, and that Undo brings it back.
                        file.deleted ? deletedFile(file.path) : changedFile(file.path),
                        file.deleted
                            ? h('span', { class: 'stat', title: 'Kept in the trash: Undo changes brings it back', text: 'deleted' })
                            : h('span', { class: 'stat' }, h('span', { class: 'add', text: `+${file.added}` }), h('span', { class: 'del', text: `−${file.removed}` })),
                        file.deleted ? null : button('Diff', 'ghost small', () => send({ type: 'openDiff', diffId: file.diffId, title: file.path }), undefined, 'Open in the diff editor'),
                        // One file back, the rest kept (master plan §5.2 #4).
                        file.deleted
                            ? null
                            : button('', 'ghost small icon-only file-undo', () => send({ type: 'undoFile', turnId: this.id, path: file.path, diffId: file.diffId, created: file.created }), 'undo', file.created ? `Remove ${file.path}, which this task made (it goes to the trash)` : `Put ${file.path} back as it was before this task`),
                    ),
                );
            }
            files.addEventListener('click', handleContentClick);
            footer.append(files);
        }

        const actions = h('div', { class: 'turn-actions' });
        const preview = message.preview;
        if (preview) {
            actions.append(...previewButtons(preview));
        }
        if (message.canUndo) {
            this.undoButton = button('Undo changes', 'secondary small', () => send({ type: 'undo', turnId: this.id }), 'undo', 'Restore the files changed in this task');
            actions.append(this.undoButton);
        }
        if (message.reason === 'max_steps' || message.reason === 'budget') {
            actions.append(
                button('Continue', 'primary small continue', () => send({ type: 'continue' })),
                button('Wrap up', 'secondary small wrap-up', () => send({ type: 'wrapUp' }), undefined, 'Stop adding to the work and finish with what works, what is left and how to carry on'),
            );
        }
        // A pause is a break in the same work, not its end: Continue (and Undo) only. "Point out a fix" and "How did this go?"
        // wait for the task to finish.
        const paused = message.reason === 'max_steps' || message.reason === 'budget';
        if (message.reason === 'completed') {
            actions.append(
                button('Point out a fix', 'ghost small fix', () => window.dispatchEvent(new CustomEvent('fac:correct')), 'target', 'Tell FreeAgentCoder exactly what is wrong. Attach a screenshot if it helps.'),
            );
        }
        if (actions.childElementCount) {
            footer.append(actions);
        }
        // What to do next, from what the task really did (agent/nextActions.ts): only what the row above does not offer
        // already (its preview, Continue, Wrap up), one press each, and hidden once anything else starts (styles.css).
        const next = nextSteps(message.next ?? [], { preview: !!preview, paused });
        if (next) {
            footer.append(next);
        }
        if (message.rate && !paused) {
            footer.append(this.ratingBar());
        }
        if (this.resuming) {
            this.pauseOnTheWay(footer);
        }
        return footer;
    }

    /** A thumbs up or down, with reasons for a down: what tasks went wrong, across every user. */
    private ratingBar(): HTMLElement {
        const bar = h('div', { class: 'rate' }, h('span', { class: 'muted', text: 'How did this go?' }));
        const thanks = () => bar.replaceChildren(h('span', { class: 'muted', text: 'Thanks. This helps every user.' }));
        const reasons = () => {
            const picked = new Set<string>();
            const chips = RATING_REASONS.map((reason) => {
                const chip = h('button', { class: 'chip rate-reason', attrs: { type: 'button', 'aria-pressed': 'false' }, text: reason.label });
                chip.addEventListener('click', () => {
                    if (picked.has(reason.id)) {
                        picked.delete(reason.id);
                    } else {
                        picked.add(reason.id);
                    }
                    chip.classList.toggle('on', picked.has(reason.id));
                    chip.setAttribute('aria-pressed', String(picked.has(reason.id)));
                });
                return chip;
            });
            bar.replaceChildren(
                h('span', { class: 'muted', text: 'What went wrong?' }),
                ...chips,
                button('Send', 'primary small', () => {
                    send({ type: 'rate', turnId: this.id, good: false, reasons: [...picked] });
                    thanks();
                }),
            );
        };
        bar.append(
            button('👍', 'ghost small', () => {
                send({ type: 'rate', turnId: this.id, good: true, reasons: [] });
                thanks();
            }, undefined, 'It went well'),
            button('👎', 'ghost small', reasons, undefined, 'Something was wrong'),
        );
        return bar;
    }

    private setStatus(text: string, attention = false): void {
        if (!this.status) {
            this.status = new StatusLine(this.startedAt, () => this.progress);
            this.body.append(this.status.el);
            if (this.changes) {
                this.status.attach(this.changes.el);
            }
        }
        this.status.set(text, attention);
    }

    private closeThinking(): void {
        if (this.thinking) {
            const thinking = this.thinking;
            const ms = thinking.before + Date.now() - thinking.startedAt;
            thinking.label.textContent = ms >= 1_000 ? `Thought for ${formatDuration(ms)}` : 'Thought process';
            this.lastThought = { el: thinking.el, label: thinking.label, pre: thinking.pre, raw: thinking.raw, ms };
            this.thinking = undefined;
        }
    }

    private closeGroup(): void {
        this.group?.close();
        this.group = undefined;
    }
}

/**
 * The line under a working task: what it is doing now and the time so far, and after a while a friendly word with the
 * time left when the plan can back one (patience.ts). How far the plan has got is the plan's to say, in the chat or on
 * its bar, once: this line does not count steps (the redesign brief, 17 Dec: progress showed in five places at once).
 * Under it, the files changed so far (LiveChanges).
 */
class StatusLine {
    readonly el = h('div', { class: 'status-wrap' });
    private readonly line = h('div', { class: 'status-line' });
    private readonly label = h('span', { class: 'status-text' });
    /** Always the time gone, and said so: "4m 12s so far" (a bare "4m" read as time gone or time left). */
    private readonly time = h('span', { class: 'status-time', title: 'Time since this task started' });
    /** A friendly word on a long task: what's happening and roughly how long is left. */
    private readonly note = h('div', { class: 'status-note', attrs: { 'aria-live': 'polite' } });
    private readonly timer: number;
    /** While the model works it out: the word shown, changed every few seconds, and the mark's movement with it. */
    private word?: string;
    private readonly mark = workingMark();
    private wordTimer?: number;

    constructor(
        private readonly startedAt: number,
        private readonly progress: () => Progress = () => ({ done: 0, total: 0 }),
    ) {
        this.line.append(this.mark, this.label, this.time);
        this.el.append(this.line, this.note);
        this.timer = window.setInterval(() => this.tick(), 1_000);
        this.tick();
    }

    set(text: string, attention: boolean): void {
        const musing = text === THINKING && !attention;
        this.line.classList.toggle('attention', attention);
        this.line.classList.toggle('musing', musing);
        if (!musing) {
            this.stopWords();
            this.label.textContent = text;
            return;
        }
        // Still the same wait (several steps say so): its word stays.
        if (this.wordTimer === undefined) {
            this.showWord();
            this.wordTimer = window.setInterval(() => this.showWord(), WORD_EVERY_MS);
        }
    }

    dispose(): void {
        clearInterval(this.timer);
        this.stopWords();
        this.el.remove();
    }

    /** Something that belongs with the task at work, under its line (the changes so far). */
    attach(el: HTMLElement): void {
        if (el.parentElement !== this.el) {
            this.el.append(el);
        }
    }

    private showWord(): void {
        this.word = nextWord(this.word);
        // A new word, a new movement: the first wait keeps the mark's own fitting-together.
        if (this.wordTimer !== undefined) {
            this.mark.dataset.motion = nextMotion(this.mark.dataset.motion);
        }
        this.label.textContent = `${this.word}…`;
    }

    private stopWords(): void {
        if (this.wordTimer !== undefined) {
            clearInterval(this.wordTimer);
            this.wordTimer = undefined;
        }
    }

    private tick(): void {
        const elapsed = Date.now() - this.startedAt;
        this.time.textContent = `${formatDuration(elapsed)} so far`;
        const note = this.line.classList.contains('attention') ? undefined : patienceNote(elapsed, this.progress());
        if ((note ?? '') !== this.note.textContent) {
            this.note.textContent = note ?? '';
        }
        this.note.hidden = !note;
    }
}

/**
 * The files changed so far, while the task works (the redesign brief, 17 Dec: the changes came only at the end): one
 * folded line, "3 files changed so far +120 −14", that opens to a row a file with Diff, which shows that file's whole
 * change in this task so far. In the chat's flow under the status line, never over it; Undo stays with the list at the
 * end, which also has what this one cannot see (files a setup wrote, deletions).
 */
class LiveChanges {
    readonly el = h('details', { class: 'live-changes' });
    private readonly title = h('span', { class: 'live-changes-title' });
    private readonly added = h('span', { class: 'add' });
    private readonly removed = h('span', { class: 'del' });
    private readonly files = h('div', { class: 'files live-files' });
    private readonly tally = new ChangeTally();
    private readonly rows = new Map<string, { el: HTMLElement; stat: HTMLElement }>();

    constructor() {
        this.el.append(
            h('summary', { attrs: { title: 'What this task has changed so far. Undo is with the list when it ends.' } }, icon('chevron', 'caret'), icon('pencil'), this.title, h('span', { class: 'stat' }, this.added, this.removed)),
            this.files,
        );
        this.files.addEventListener('click', handleContentClick);
    }

    add(edit: { path: string; created: boolean; added: number; removed: number }, diffId: string): void {
        const change = this.tally.add(edit, diffId);
        let row = this.rows.get(change.path);
        if (!row) {
            const stat = h('span', { class: 'stat' });
            // The row's own record: its diff id follows the latest edit (one diff a file a task, session.ts).
            const diff = button('Diff', 'ghost small', () => send({ type: 'openDiff', diffId: change.diffId, title: change.path }), undefined, 'Open the change so far in the diff editor');
            row = { el: h('div', { class: 'file-row' }, icon(change.created ? 'filePlus' : 'pencil'), changedFile(change.path), stat, diff), stat };
            this.rows.set(change.path, row);
            this.files.append(row.el);
        }
        row.stat.replaceChildren(h('span', { class: 'add', text: `+${change.added}` }), h('span', { class: 'del', text: `−${change.removed}` }));
        row.el.title = `${change.path}: ${plural(change.edits, 'edit')} so far`;
        this.title.textContent = this.tally.title;
        this.added.textContent = `+${this.tally.added}`;
        this.removed.textContent = `−${this.tally.removed}`;
    }
}

class ExploreGroup {
    readonly el = h('details', { class: 'group', attrs: { open: '' } });
    private readonly title = h('span', { class: 'group-title' });
    private readonly count = h('span', { class: 'group-count' });
    private readonly rows = h('div', { class: 'group-rows' });
    private readonly items: RowCard[] = [];
    private active = true;

    constructor() {
        this.el.append(h('summary', {}, icon('chevron', 'caret'), icon('search'), this.title, this.count), this.rows);
        this.refresh();
    }

    add(message: Msg<'toolStart'>): RowCard {
        const row = new RowCard(message, false);
        this.items.push(row);
        this.rows.append(row.el);
        this.refresh();
        return row;
    }

    close(): void {
        this.active = false;
        this.el.open = false;
        this.refresh();
    }

    refresh(): void {
        const files = this.items.filter((i) => i.tool === 'read_file').length;
        const folders = this.items.filter((i) => i.tool === 'list_dir').length;
        const searches = this.items.length - files - folders;
        this.title.textContent = this.active ? 'Exploring' : 'Explored';
        this.count.textContent = [plural(files, 'file'), plural(searches, 'search', 'searches'), plural(folders, 'folder')].filter(Boolean).join(', ');
        this.el.classList.toggle('has-errors', this.items.some((i) => i.failed));
    }
}

/**
 * A step that did not work, as the agent goes on to put it right: one plain line of what happened and what comes next
 * (plainStep), with the words the agent got behind Details. In red, in full, they read as the project failing.
 */
function retryNote(tool: string, error: string): HTMLElement {
    const raw = h('pre', { class: 'error-text retry-raw', text: error, hidden: true });
    const more = button('Details', 'link small retry-more', () => {
        raw.hidden = !raw.hidden;
        more.querySelector('.btn-label')!.textContent = raw.hidden ? 'Details' : 'Hide details';
    });
    return h('div', { class: 'retry-note' }, h('div', { class: 'retry-line' }, h('span', { text: plainStep(tool, error) }), more), raw);
}

/** The agentic test as it runs: real counts, so the total can rise when a new page or an open menu adds more to press. */
class AgenticTestCard {
    readonly el: HTMLElement;
    finished = false;
    private readonly state = h('span', { class: 'row-state' }, h('span', { class: 'spinner small' }));
    private readonly title = h('b', { text: 'Agentic test in progress' });
    private readonly count = h('span', { class: 'atest-count' });
    private readonly fill = h('i');
    private readonly now = h('div', { class: 'atest-now' });
    private readonly problems = h('ul', { class: 'atest-problems', hidden: true });

    constructor() {
        this.el = h('div', { class: 'atest' }, h('div', { class: 'atest-head' }, this.state, this.title, this.count), h('div', { class: 'atest-bar' }, this.fill), this.now, this.problems);
    }

    update(m: Msg<'agenticTest'>): void {
        const running = m.state === 'running';
        const pct = m.total ? Math.round((m.done / m.total) * 100) : 0;
        this.finished = !running;
        this.el.classList.toggle('done', !running);
        this.el.classList.toggle('bad', !running && m.problems.length > 0);
        this.fill.style.width = `${running ? pct : m.state === 'done' ? 100 : pct}%`;
        const many = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
        this.count.textContent = running ? (m.total ? `examining ${m.done} of ${m.total} · ${pct}%` : 'finding what to press') : `${m.done} pressed · ${many(m.pages, 'page')}`;
        this.title.textContent = running ? 'Agentic test in progress' : m.state === 'stopped' ? 'Agentic test stopped' : m.problems.length ? `Agentic test found ${many(m.problems.length, 'problem')}` : 'Agentic test passed';
        if (!running) {
            this.state.replaceChildren(icon(m.problems.length ? 'alert' : 'check'));
        }
        this.now.textContent = running ? (m.now ? `Now: ${m.now}${m.page ? ` on ${m.page}` : ''}${m.watching ? ' · watch it in the browser window' : ''}` : m.page ? `On ${m.page}` : '') : '';
        this.now.hidden = !running;
        this.problems.hidden = !m.problems.length;
        this.problems.replaceChildren(...m.problems.slice(-6).map((p) => h('li', {}, h('b', { text: p.where }), h('span', { text: ` ${p.what}` }))));
    }
}

class RowCard implements ToolView {
    readonly el: HTMLElement;
    readonly tool: string;
    failed = false;
    private done = false;
    private readonly state = h('span', { class: 'row-state' }, h('span', { class: 'spinner small' }));
    private readonly summary = h('span', { class: 'row-summary' });
    private readonly detail = h('div', { class: 'row-detail', hidden: true });
    /*
     * What a long step says while it runs (4 Dec: a 50 GB zip sat 10 minutes on a spinner, its progress lines thrown
     * away here): the newest line, and a bar when the line carries a percentage.
     */
    private readonly liveText = h('span', { class: 'row-live-text' });
    private readonly liveFill = h('span');
    private readonly liveBar = h('span', { class: 'row-live-bar', hidden: true, attrs: { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100' } }, this.liveFill);
    private readonly live = h('div', { class: 'row-live', hidden: true, attrs: { 'aria-live': 'polite' } }, this.liveText, this.liveBar);

    constructor(message: Msg<'toolStart'>, standalone: boolean) {
        this.tool = message.tool;
        this.el = h(
            'div',
            { class: `tool-row${standalone ? ' standalone' : ''}` },
            h('div', { class: 'row-main' }, icon(toolIcon(message.tool)), h('span', { class: 'row-label', text: message.label, title: message.label }), this.summary, this.state),
            this.live,
            this.detail,
        );
    }

    output(chunk: string): void {
        if (this.done) {
            return;
        }
        const line = chunk.split('\n').map((l) => l.trim()).filter(Boolean).at(-1);
        if (!line) {
            return;
        }
        this.live.hidden = false;
        this.liveText.textContent = line;
        const pct = /\((\d{1,3})%\)/.exec(line)?.[1];
        if (pct !== undefined) {
            const value = Math.min(100, Number(pct));
            this.liveBar.hidden = false;
            this.liveBar.setAttribute('aria-valuenow', String(value));
            this.liveFill.style.width = `${value}%`;
        }
    }

    end(message: Msg<'toolEnd'>): void {
        this.done = true;
        this.live.hidden = true;
        this.failed = !message.ok && !message.denied;
        const tone = message.denied ? 'denied' : message.ok ? 'ok' : 'failed retry';
        this.el.classList.add(...tone.split(' '));
        this.state.replaceChildren(icon(message.denied ? 'close' : message.ok ? 'check' : 'refresh'));
        this.summary.textContent = message.denied ? 'Declined' : message.ok ? (message.summary ?? '') : '';
        if (this.failed && message.error) {
            this.detail.hidden = false;
            this.detail.replaceChildren(retryNote(this.tool, message.error));
        }
    }

    cancel(): void {
        if (!this.done) {
            this.done = true;
            this.live.hidden = true;
            this.el.classList.add('denied');
            this.state.replaceChildren(icon('close'));
            this.summary.textContent = 'Stopped';
        }
    }
}

class EditCard implements ToolView {
    readonly el = h('div', { class: 'card edit' });
    private readonly kindIcon: HTMLElement;
    private readonly title = h('span', { class: 'card-title' });
    private readonly stats = h('span', { class: 'stat' });
    private readonly state = h('span', { class: 'row-state' }, h('span', { class: 'spinner small' }));
    private readonly body = h('div', { class: 'card-body', hidden: true });
    private done = false;

    constructor(message: Msg<'toolStart'>) {
        this.kindIcon = icon(toolIcon(message.tool));
        this.title.textContent = message.label;
        this.el.append(h('div', { class: 'card-head' }, this.kindIcon, this.title, this.stats, this.state), this.body);
        this.el.addEventListener('click', handleContentClick);
    }

    output(): void {}

    end(message: Msg<'toolEnd'>): void {
        this.done = true;
        if (message.denied) {
            this.el.classList.add('denied');
            this.state.replaceChildren(icon('close'));
            this.stats.textContent = 'Declined';
            return;
        }
        if (!message.ok) {
            this.el.classList.add('failed', 'retry');
            this.state.replaceChildren(icon('refresh'));
            this.body.hidden = false;
            this.body.append(retryNote(message.tool, message.error ?? 'The change could not be made.'));
            return;
        }
        this.el.classList.add('ok');
        this.state.replaceChildren(icon('check'));
        const display = message.display;
        if (display?.type !== 'diff') {
            return;
        }
        this.kindIcon.replaceWith(icon(display.created ? 'filePlus' : 'pencil'));
        this.title.replaceChildren(h('span', { class: 'card-verb', text: display.created ? 'Created' : 'Edited' }), fileLink(display.path));
        this.stats.replaceChildren(h('span', { class: 'add', text: `+${display.added}` }), h('span', { class: 'del', text: `−${display.removed}` }));
        // One line that opens on click (0.6.9): every diff drawn open made a 500-step task 22,000 elements and two
        // seconds to paint, and read as a wall of code. The diff is drawn the first time it is opened.
        const diffId = message.diffId;
        const head = this.el.querySelector('.card-head') as HTMLElement;
        const caret = icon('chevron', 'caret');
        head.prepend(caret);
        head.setAttribute('role', 'button');
        head.setAttribute('tabindex', '0');
        head.setAttribute('aria-expanded', 'false');
        head.title = 'Show the change';
        this.el.classList.add('folded');
        let drawn = false;
        const toggle = () => {
            if (!drawn) {
                drawn = true;
                this.body.append(collapsible(renderDiff(display.lines, display.truncated), display.lines.length, 14));
                if (diffId) {
                    this.body.append(h('div', { class: 'card-actions' }, button('Open diff', 'ghost small', () => send({ type: 'openDiff', diffId, title: display.path }), 'external')));
                }
            }
            const open = this.body.hidden;
            this.body.hidden = !open;
            this.el.classList.toggle('folded', !open);
            head.setAttribute('aria-expanded', String(open));
            head.title = open ? 'Hide the change' : 'Show the change';
        };
        head.addEventListener('click', (event) => {
            // The file name opens the file; selecting text is not a click to open.
            if ((event.target as HTMLElement).closest('a, .file-link') || window.getSelection()?.toString()) {
                return;
            }
            toggle();
        });
        head.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                toggle();
            }
        });
    }

    cancel(): void {
        if (!this.done) {
            this.done = true;
            this.el.classList.add('denied');
            this.state.replaceChildren(icon('close'));
        }
    }
}

/**
 * A command, folded to what it is and what came of it: the command and its exit on one line, and below it, muted,
 * the line of output that matters ({"habits":[]}, "✓ built in 2.30s", the error). The arrow opens the whole output.
 * A real chat's cards were mostly curl's progress meter. Copying the chat still takes every output (main.ts: copying).
 */
class CommandCard implements ToolView {
    readonly el = h('div', { class: 'card command folded' });
    private readonly badge = h('span', { class: 'badge info' }, h('span', { class: 'spinner small' }), h('span', { text: 'Running' }));
    private readonly command: HTMLElement;
    private readonly caret = icon('chevron', 'caret');
    private readonly head: HTMLElement;
    private readonly summary = h('div', { class: 'command-summary', hidden: true });
    private readonly screen = h('pre', { class: 'terminal' });
    private readonly wrap = h('div', { class: 'terminal-wrap', hidden: true }, this.screen);
    private raw = '';
    private exitCode?: number | null;
    private frame = 0;
    private done = false;
    private open = false;

    constructor(message: Msg<'toolStart'>) {
        const text = message.label.replace(/^\$\s*/, '');
        this.command = h('code', { class: 'command-text', text, title: text });
        this.head = h('div', { class: 'card-head', attrs: { role: 'button', tabindex: '0', 'aria-expanded': 'false', title: 'Show the output' } }, this.caret, icon('terminal'), h('span', { class: 'prompt', text: '$' }), this.command, this.badge);
        const toggle = () => {
            if (!this.raw.trim()) {
                return;
            }
            this.open = !this.open;
            this.el.classList.toggle('folded', !this.open);
            this.head.setAttribute('aria-expanded', String(this.open));
            this.head.title = this.open ? 'Hide the output' : 'Show the output';
            this.paint();
        };
        this.head.addEventListener('click', (event) => {
            // Selecting the command to copy it is not a click to open.
            if (!window.getSelection()?.toString()) {
                toggle();
            }
            event.stopPropagation();
        });
        this.head.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                toggle();
            }
        });
        this.el.append(this.head, this.summary, this.wrap);
    }

    output(chunk: string): void {
        this.raw = (this.raw + chunk.replace(ANSI, '')).slice(-20_000);
        this.paint();
    }

    end(message: Msg<'toolEnd'>): void {
        this.done = true;
        const display = message.display?.type === 'command' ? message.display : undefined;
        if (display) {
            this.command.textContent = display.command;
            this.command.title = display.command;
            this.raw = display.output.replace(ANSI, '');
            this.exitCode = display.exitCode;
        } else if (!message.ok && message.error) {
            this.raw = message.error;
            this.exitCode = 1;
        }
        this.paint();

        let text: string;
        let tone: string;
        if (message.denied) {
            [text, tone] = ['Declined', 'muted'];
        } else if (display?.background) {
            [text, tone] = ['Running in background', 'info'];
        } else if (display?.timedOut) {
            [text, tone] = ['Timed out', 'bad'];
        } else if (display && display.exitCode !== null) {
            // A command that stopped with a problem is something the agent reads and works on, not the task failing.
            [text, tone] = [`exit ${display.exitCode}`, display.exitCode === 0 ? 'ok' : 'warn'];
        } else {
            [text, tone] = message.ok ? ['Done', 'ok'] : ['Failed', 'bad'];
        }
        this.setBadge(text, tone);
    }

    cancel(): void {
        if (!this.done) {
            this.done = true;
            this.setBadge('Stopped', 'muted');
        }
    }

    private setBadge(text: string, tone: string): void {
        this.badge.className = `badge ${tone}`;
        this.badge.replaceChildren(icon(tone === 'ok' ? 'check' : tone === 'bad' ? 'alert' : tone === 'warn' ? 'refresh' : tone === 'muted' ? 'close' : 'info'), h('span', { text }));
    }

    private paint(): void {
        if (this.frame) {
            return;
        }
        this.frame = requestAnimationFrame(() => {
            this.frame = 0;
            const any = !!this.raw.trim();
            this.el.classList.toggle('has-output', any);
            this.wrap.hidden = !any || !this.open;
            this.screen.textContent = this.raw;
            this.screen.scrollTop = this.screen.scrollHeight;
            // While it runs, its latest line; once done, what came of it.
            const line = outputSummary(this.raw, this.done ? this.exitCode : undefined);
            this.summary.textContent = line;
            this.summary.title = line;
            this.summary.hidden = !line || this.open;
        });
    }
}

function renderDiff(lines: DiffLineView[], truncated: boolean): HTMLElement {
    const el = h('div', { class: 'diff' });
    for (const line of lines) {
        if (line.kind === 'gap') {
            el.append(h('div', { class: 'diff-line gap', text: '⋯' }));
            continue;
        }
        el.append(
            h(
                'div',
                { class: `diff-line ${line.kind}` },
                h('span', { class: 'ln', text: line.line ? String(line.line) : '' }),
                h('span', { class: 'sign', text: line.kind === 'add' ? '+' : line.kind === 'del' ? '−' : ' ' }),
                h('span', { class: 'code', text: line.text || ' ' }),
            ),
        );
    }
    if (truncated) {
        el.append(h('div', { class: 'diff-line gap', text: 'Diff shortened. Open the full diff to see every change.' }));
    }
    return el;
}

function collapsible(content: HTMLElement, lineCount: number, visible: number): HTMLElement {
    const wrap = h('div', { class: 'collapsible' }, content);
    if (lineCount <= visible) {
        return wrap;
    }
    wrap.classList.add('collapsed');
    const toggle = button(`Show all ${lineCount} lines`, 'link small', () => {
        const collapsed = wrap.classList.toggle('collapsed');
        const label = toggle.querySelector('.btn-label');
        if (label) {
            label.textContent = collapsed ? `Show all ${lineCount} lines` : 'Show less';
        }
    });
    wrap.append(toggle);
    return wrap;
}

function approvalCard(approval: ApprovalView): HTMLElement {
    const card = h('div', { class: `card approval${approval.dangerous ? ' danger' : ''}` });
    card.dataset.label = approval.command ?? approval.url ?? approval.label;

    const feedback = h('input', { class: 'input', attrs: { type: 'text', placeholder: 'What should it do instead? (optional)' } });
    const decide = (allow: boolean, remember = false) => {
        card.querySelectorAll('button').forEach((b) => (b.disabled = true));
        send({ type: 'approve', id: approval.id, allow, remember, feedback: allow ? undefined : feedback.value });
    };
    feedback.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            decide(false);
        }
    });
    const feedbackRow = h('div', { class: 'feedback-row', hidden: true }, feedback, button('Deny', 'secondary small', () => decide(false)));

    const body = h('div', { class: 'card-body' });
    if (approval.command) {
        body.append(h('pre', { class: 'command-box', text: `$ ${approval.command}` }));
    } else if (approval.url) {
        body.append(h('div', { class: 'approval-line' }, icon('globe'), h('span', { text: approval.url })));
    } else {
        body.append(h('div', { class: 'approval-line', text: approval.label }));
    }
    if (approval.atStake) {
        body.append(h('div', { class: 'notice warn' }, icon('alert'), h('span', { text: approval.atStake })));
    }
    if (approval.preview?.type === 'diff') {
        body.append(collapsible(renderDiff(approval.preview.lines, approval.preview.truncated), approval.preview.lines.length, 12));
    }
    if (approval.outsideProject) {
        body.append(h('div', { class: 'notice warn' }, icon('alert'), h('span', { text: `Outside this project: ${approval.paths.join(', ')}` })));
    }
    const rememberLabel = approval.kind === 'write' ? 'Allow all edits' : approval.kind === 'network' ? 'Always allow this site' : 'Always allow';
    body.append(
        h(
            'div',
            { class: 'approval-actions' },
            button(approval.kind === 'exec' ? 'Run' : 'Allow', 'primary small', () => decide(true), 'check'),
            approval.canRemember ? button(rememberLabel, 'secondary small', () => decide(true, true), undefined, 'For the rest of this session') : null,
            button('Deny', 'secondary small', () => decide(false)),
            button('Deny with a note', 'link small', () => {
                feedbackRow.hidden = false;
                feedback.focus();
            }),
        ),
        feedbackRow,
    );

    card.append(
        h(
            'div',
            { class: 'card-head' },
            icon(approval.dangerous ? 'alert' : 'shield'),
            h('span', { class: 'card-title', text: approval.dangerous ? 'Review carefully' : 'Approval needed' }),
            h('span', { class: `badge ${approval.dangerous ? 'bad' : 'warn'}`, text: approval.reason }),
        ),
        body,
    );
    return card;
}

function errorCard(message: Msg<'error'>): HTMLElement {
    // Chats saved before errors had a separate title carry the raw text in `message`.
    const [title, ...rest] = message.message.split('\n');
    const details = (message.details ?? rest.join('\n')).trim();
    const body = h('div', { class: 'card-body' });
    if (message.hint) {
        body.append(h('p', { class: 'error-hint', text: message.hint }));
    }
    if (message.action === 'openKeys') {
        body.append(button('Add or check API keys', 'primary small', () => openSettingsEvent('keys'), 'key'));
    } else if (message.action === 'openFolder') {
        body.append(button('Open Folder', 'primary small', () => send({ type: 'openFolder' }), 'folder'));
    }
    if (details && details !== title) {
        body.append(h('details', { class: 'error-details' }, h('summary', {}, icon('chevron', 'caret'), 'Technical details'), h('pre', { class: 'error-text', text: details })));
    }
    // Not a key or a folder the person can fix in a click: tell us. A filled-in GitHub issue opens; nothing is sent from here.
    if (!message.action) {
        body.append(
            h(
                'div',
                { class: 'error-report' },
                button('Report this problem', 'secondary small', () => send({ type: 'reportProblem', title: title ?? '', details: details || undefined }), 'external', 'Opens a GitHub issue with this error filled in, for you to read and send'),
            ),
        );
    }
    // Key and limit problems are fixable in a click, so they read as a warning, not a crash.
    const tone = message.action === 'openKeys' ? ' limits' : '';
    return h('div', { class: `card error-card${tone}` }, h('div', { class: 'card-head' }, icon('alert'), h('span', { class: 'card-title', text: title })), body);
}

/**
 * Before a new build whose keys look short: what it needs against what the strongest models have left today, as one
 * bar, a line for each key, and two choices (the owner, 16 Dec: "visual pictorial or simply in an understandable way",
 * with "It's OK" or "Add keys"). The build waits until Start anyway.
 */
function keyCheckCard(message: Msg<'keyCheck'>): HTMLElement {
    const scale = Math.max(message.need, message.strongLeft, 1);
    const have = h('i', { class: 'keycheck-have' });
    have.style.width = `${Math.min(100, (message.strongLeft / scale) * 100)}%`;
    const need = h('b', { class: 'keycheck-need' });
    need.style.left = `${Math.min(100, (message.need / scale) * 100)}%`;
    const bar = h('div', { class: 'keycheck-bar', attrs: { role: 'img', 'aria-label': `About ${message.strongLeft} requests left today on your strongest models; this build needs about ${message.need}` } }, have, need);
    const at = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const words = (s: Msg<'keyCheck'>['sources'][number]) =>
        s.left === undefined
            ? 'no daily limit: carries on, slower'
            : [`${s.left} left today`, s.spentModels ? `${s.spentModels} of ${s.models} models used up until ${at(s.backAt ?? Date.now())}` : ''].filter(Boolean).join(' · ');
    const go = button('Start anyway', 'primary small', () => {
        go.disabled = true;
        send({ type: 'keyCheckGo' });
    }, 'play');
    return h(
        'div',
        { class: `card keycheck capacity-warning ${message.level}` },
        h('div', { class: 'card-head' }, icon('gauge'), h('span', { class: 'card-title', text: message.title })),
        h(
            'div',
            { class: 'card-body' },
            bar,
            h('div', { class: 'keycheck-legend' }, h('span', { text: `${message.strongLeft} left today` }), h('span', { text: `this build needs about ${message.need}` })),
            h('ul', { class: 'keycheck-list' }, ...message.sources.map((s) => h('li', {}, h('span', { class: 'keycheck-name', text: s.name }), h('span', { class: 'keycheck-left', text: words(s) })))),
            h('p', { text: message.detail }),
            // The owner, 17 Dec: "more keys, unstoppable".
            h('p', { class: 'keycheck-tagline', text: 'More keys, unstoppable builds.' }),
            h('div', { class: 'turn-actions' }, go, button('Add a free key', 'secondary small', () => openSettingsEvent('keys'), 'plus')),
        ),
    );
}

function capacityCard(message: Msg<'capacity'>): HTMLElement {
    return h(
        'div',
        { class: `card capacity-warning ${message.level}` },
        h('div', { class: 'card-head' }, icon('gauge'), h('span', { class: 'card-title', text: message.title })),
        h(
            'div',
            { class: 'card-body' },
            h('p', { text: message.detail }),
            h(
                'div',
                { class: 'turn-actions' },
                button('Add a key', 'primary small', () => openSettingsEvent('keys'), 'plus'),
                button('See limits', 'ghost small', () => openSettingsEvent('overview'), 'gauge'),
            ),
        ),
    );
}

/** Preview beside the code, and Open in browser, for a link FreeAgentCoder has opened itself. */
function previewButtons(preview: { kind: 'file' | 'url'; target: string }): HTMLElement[] {
    const host = preview.kind === 'url' ? preview.target.replace(/^https?:\/\//, '').replace(/\/$/, '') : '';
    const buttons = [
        button(
            preview.kind === 'url' ? `Preview ${host}` : 'Open preview',
            'primary small',
            () => send({ type: 'openPreview', kind: preview.kind, target: preview.target }),
            'external',
            `Show ${preview.target} beside your code (checked: it opens)`,
        ),
    ];
    if (preview.kind === 'url') {
        buttons.push(button('Open in browser', 'secondary small', () => send({ type: 'openExternal', url: preview.target }), undefined, preview.target));
    }
    return buttons;
}

type NextStep = NonNullable<Msg<'turnEnd'>['next']>[number];
const NEXT_ICONS: Record<NextStep['id'], IconName> = {
    continue: 'play',
    retry: 'refresh',
    'wrap-up': 'check',
    fix: 'bug',
    preview: 'eye',
    test: 'shield',
    commit: 'commit',
    deploy: 'cloudUp',
};

/**
 * The next steps under a task that ended (the redesign brief's State C): each with why it is offered, from what the task
 * did. One press does it, the row then shows what was picked and takes no second press, so nothing runs twice.
 */
function nextSteps(steps: NextStep[], shown: { preview: boolean; paused: boolean }): HTMLElement | null {
    const left = steps.filter((step) => !(step.action === 'preview' && shown.preview) && !(shown.paused && (step.action === 'continue' || step.action === 'wrapUp')));
    if (!left.length) {
        return null;
    }
    const row = h('div', { class: 'next-steps', attrs: { role: 'group', 'aria-label': 'What next' } }, h('span', { class: 'next-head', text: 'What next' }));
    const buttons = left.map((step) => {
        const el = h(
            'button',
            { class: 'next-step', attrs: { type: 'button' }, title: `${step.label}: ${step.because}` },
            icon(NEXT_ICONS[step.id] ?? 'spark'),
            h('span', { class: 'next-label', text: step.label }),
            h('span', { class: 'next-because', text: step.because }),
        );
        el.addEventListener('click', () => {
            // Looking at the preview can be done again; anything that starts work is pressed once.
            if (step.action === 'preview' && step.preview) {
                send({ type: 'openPreview', kind: step.preview.kind, target: step.preview.target });
                return;
            }
            el.classList.add('picked');
            row.classList.add('chosen');
            buttons.forEach((b) => (b.disabled = true));
            if (step.action === 'continue') {
                send({ type: 'continue' });
            } else if (step.action === 'wrapUp') {
                send({ type: 'wrapUp' });
            } else if (step.action === 'test') {
                send({ type: 'testProject' });
            } else if (step.prompt) {
                send({ type: 'send', text: step.prompt });
            }
        });
        return el;
    });
    row.append(...buttons);
    return row;
}
