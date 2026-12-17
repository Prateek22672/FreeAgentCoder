import { FYX_BETA } from '../../fyx/beta';
import { button, h } from './dom';
import { icon } from './icons';
import { type Ended, type IslandActionId, type IslandFyx, type IslandTrial, islandView, type Live } from './islandView';

export { type Ended, type IslandFyx, liveOf } from './islandView';

/**
 * Fyx's island at the top of the panel, for everyone, nothing to install (the owner, 28 Nov, asked again and again:
 * "the moment we open the agent, Fyx should greet as a dynamic island"). When the panel opens it grows from a dot into
 * a capsule that says hello, then settles into a small pill that stays. The pill says something worth a glance (the
 * owner, 28 Nov: "Ready is not good, and hovered there is no valuable info"): at work the step, with the plan's progress
 * round its border, then Needs your OK, Done or how it stopped, then when the last task ended. Pointed at or pressed,
 * the task, its step, what it is doing now and the time so far, and one or two things to do (Continue, Try again, Show
 * in chat); only its × puts it away, until VS Code starts again. Fyx is the blue sphere, as on the desktop.
 *
 * It mirrors the task, it does not compete with it (the redesign brief, 17 Dec): the plan in the chat is where progress
 * is read, and the island says the same numbers (islandView.ts). It never opens by itself for a task's news ("Do not
 * automatically expand or repeatedly interrupt users"): its pill changes and glows once, and the chat has the rest.
 */

const GREET_MS = 6_500;
/** While a task works, how often the time on the pill moves. */
const TICK_MS = 5_000;
/** The pill's glow when something worth a look happens (it needs an OK, or the task ended). */
const NUDGE_MS = 1_600;

const shortTask = (prompt: string) => {
    const line = prompt.split('\n').find((part) => part.trim())?.trim() ?? '';
    return line.length > 70 ? `${line.slice(0, 69)}…` : line;
};

export class FyxIsland {
    readonly el: HTMLElement;
    private readonly orb = h('span', { class: 'isle-orb', attrs: { 'aria-hidden': 'true' } }, h('span', { class: 'isle-sphere' }));
    private readonly label = h('span', { class: 'isle-label' });
    private readonly title = h('b', { class: 'isle-title' });
    private readonly line = h('span', { class: 'isle-line' });
    /** Open, with a plan: what it is doing right now, under the step. */
    private readonly doingLine = h('span', { class: 'isle-doing', hidden: true });
    private readonly fill = h('i');
    private readonly meta = h('span', { class: 'isle-meta' });
    private readonly progress = h('div', { class: 'isle-progress' }, h('div', { class: 'isle-bar' }, this.fill), this.meta);
    private readonly ring = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    private readonly arc = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    private readonly actions = h('div', { class: 'isle-actions' });
    private fyx: IslandFyx = { installed: false, running: false, beside: false, out: false };
    private live: Live = { kind: 'idle' };
    private task = '';
    private startedAt = 0;
    private endedAt = 0;
    /** How the last task ended when it did not finish, for "Paused 3m ago" in place of "Done 3m ago". */
    private lastEnd: Ended | undefined;
    /** Its estimate went past 15 minutes: a time left may be said up to 25 (taskTime.ts). */
    private big = false;
    /** What the task is doing right now, from its latest step. */
    private doing: string | undefined;
    /** A pause that picks itself up again at this time. */
    private resumeAt: number | undefined;
    /** Continue was pressed here: its button waits, greyed, for the task to start again. */
    private starting = false;
    /** The actions drawn last, so the 5-second tick does not rebuild buttons under the pointer. */
    private actionsKey = '';
    /** Get Fyx at work: its download's progress, then the installer running, or a failure. */
    private install: { stage: 'downloading' | 'installing' | 'failed'; got?: number; total?: number } | undefined;
    private installDone: ReturnType<typeof setTimeout> | undefined;
    private closeTimer: ReturnType<typeof setTimeout> | undefined;
    private nudgeTimer: ReturnType<typeof setTimeout> | undefined;
    private tick: ReturnType<typeof setInterval> | undefined;
    /** Told when the island comes on screen or goes: the header's Fyx button stands in for it only while it is away. */
    onShown: (shown: boolean) => void = () => undefined;
    /** One of its task buttons was pressed: Continue, Continue now, or Show in chat (fyxCard.ts does it). */
    onAction: (id: Exclude<IslandActionId, 'getFyx' | 'card' | 'try' | 'notify' | 'notNow'>) => void = () => undefined;
    /** Try Fyx: one of its small jobs was pressed, to be sent as if typed (fyxCard.ts). */
    onTry: (prompt: string) => void = () => undefined;
    /** Try Fyx's one question was answered: tell me when Fyx is out. */
    onNotify: () => void = () => undefined;
    /** Try Fyx: the jobs this folder can try, and how far the try has got. */
    private tries: IslandTrial['tries'] = [];
    private trialStage: IslandTrial['stage'] = 'offer';
    private trialTook: number | undefined;
    /** They asked to hear when Fyx is out, and it is: said once, in this sitting's hello. */
    private toldOut = false;
    /** A try was pressed and its task has not started yet: its words, to know it when it does. */
    private pressed: string | undefined;
    private greeted = false;
    private pinned = false;
    private closed = false;

    constructor(private readonly openCard: () => void, private readonly tryBeside: () => void, private readonly getFyx: () => void) {
        const closeButton = h('button', { class: 'isle-x', attrs: { type: 'button', 'aria-label': 'Put Fyx away until VS Code starts again', title: 'Put away until VS Code starts again' } }, icon('close'));
        closeButton.addEventListener('click', (event) => {
            event.stopPropagation();
            this.closed = true;
            this.onShown(false);
            this.el.classList.add('gone');
            setTimeout(() => (this.el.hidden = true), 320);
        });
        // The progress round the pill's border: a rounded rectangle drawn as far as the plan has got.
        this.ring.setAttribute('class', 'isle-ring');
        this.ring.setAttribute('viewBox', '0 0 148 30');
        this.ring.setAttribute('aria-hidden', 'true');
        this.ring.setAttribute('preserveAspectRatio', 'none');
        const track = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        for (const rect of [track, this.arc]) {
            rect.setAttribute('x', '1');
            rect.setAttribute('y', '1');
            rect.setAttribute('width', '146');
            rect.setAttribute('height', '28');
            rect.setAttribute('rx', '14');
            rect.setAttribute('pathLength', '100');
        }
        track.setAttribute('class', 'trk');
        this.arc.setAttribute('class', 'arc');
        this.ring.append(track, this.arc);
        const capsule = h(
            'div',
            { class: 'isle-capsule', attrs: { role: 'button', tabindex: '0', 'aria-label': 'Fyx' } },
            this.ring as unknown as HTMLElement,
            h('div', { class: 'isle-row' }, this.orb, h('span', { class: 'isle-text' }, this.title, this.label, this.line, this.doingLine), closeButton),
            this.progress,
            this.actions,
        );
        capsule.addEventListener('click', (event) => {
            // A try keeps the island open (its press pins it): the click does not close it on its way up.
            if (event.target instanceof Element && event.target.closest('.isle-try')) {
                return;
            }
            if (this.el.classList.contains('open')) {
                this.settle();
            } else {
                this.open(true);
            }
        });
        capsule.addEventListener('keydown', (event) => {
            // Enter on one of its buttons (Continue, Show in chat) presses that button, not the capsule round it.
            if ((event.key === 'Enter' || event.key === ' ') && event.target === capsule) {
                event.preventDefault();
                capsule.click();
            } else if (event.key === 'Escape') {
                this.settle();
            }
        });
        this.el = h('div', { class: 'fyx-island', hidden: true, attrs: { role: 'status', 'aria-live': 'polite' } }, capsule);
        this.el.addEventListener('mouseenter', () => this.open(false));
        this.el.addEventListener('mouseleave', () => {
            if (!this.pinned) {
                this.settleSoon(600);
            }
        });
        this.draw();
    }

    /** What Fyx is on this computer: the words and the one thing to try follow it. */
    setFyx(next: IslandFyx): void {
        this.fyx = next;
        this.draw();
    }

    /** Try Fyx's jobs for this folder (none where Fyx's chores are off or no folder is open). */
    setTries(tries: IslandTrial['tries']): void {
        this.tries = tries;
        this.draw();
    }

    /**
     * Where Try Fyx stands on this computer: tried before (no offer again), waiting to hear when Fyx is out, or "out":
     * they asked, and it is now.
     */
    setTrial(step: 'tried' | 'waiting' | 'out' | undefined): void {
        if (step === 'out') {
            this.toldOut = true;
        }
        if (step && this.trialStage === 'offer' && this.pressed === undefined) {
            this.trialStage = 'over';
        }
        this.draw();
    }

    /**
     * A task began: its words, for the island's title, and its clock from when it really began (a chat shown again
     * replays its tasks). A continued part keeps the words of the task it carries on.
     */
    setTask(prompt: string, at = Date.now(), continued = false): void {
        // The try that was pressed has started; any other task ends the try (its invite is not for that one).
        if (this.pressed !== undefined) {
            this.trialStage = prompt.trim().toLowerCase() === this.pressed.trim().toLowerCase() ? 'running' : 'over';
            this.pressed = undefined;
        } else if (this.trialStage !== 'offer') {
            this.trialStage = 'over';
        }
        if (!continued || !this.task) {
            this.task = shortTask(prompt);
            this.big = false;
        }
        this.startedAt = at;
        this.endedAt = 0;
        this.lastEnd = undefined;
        this.doing = undefined;
        this.resumeAt = undefined;
        this.starting = false;
        this.draw();
    }

    /** The task's estimate went past 15 minutes (taskTime.ts parseEstimate): a time left may be said up to 25. */
    setEstimate(big: boolean): void {
        this.big = big;
        this.draw();
    }

    /** What the task is doing right now ("Editing src/App.tsx…"), for the open island. */
    setDoing(text: string | undefined): void {
        this.doing = text;
        if (this.el.classList.contains('open')) {
            this.draw();
        }
    }

    /** A pause that picks itself up again at this time, or none (called off). */
    setResumeAt(at: number | undefined): void {
        this.resumeAt = at;
        this.draw();
    }

    /**
     * The task ended, `endedAt` from its own clock. A pause or a failure stays in sight until something new starts; Done
     * and a Stop go quiet after a moment. An end from long ago (a chat shown again) is only "when the last task ended".
     */
    finish(why: Ended | undefined, endedAt: number): void {
        const fresh = Date.now() - endedAt < 60_000;
        // A try that finished: Fyx says what it is, once. One that did not finish asks nothing.
        if (this.trialStage === 'running') {
            this.trialStage = why || !fresh ? 'over' : 'invite';
            this.trialTook = Math.max(0, endedAt - this.startedAt);
        }
        this.doing = undefined;
        this.starting = false;
        if (!fresh) {
            this.endedAt = endedAt;
            this.lastEnd = why;
            this.setLive({ kind: 'idle' });
            return;
        }
        this.setLive(why ? { kind: 'ended', why } : { kind: 'done' });
        this.endedAt = endedAt;
        this.lastEnd = why;
        this.draw();
    }

    /** A new chat, or another one opened: nothing of the last task's stays on the island. */
    reset(): void {
        if (this.trialStage === 'running' || this.trialStage === 'invite' || this.trialStage === 'thanks') {
            this.trialStage = 'over';
        }
        this.task = '';
        this.startedAt = 0;
        this.endedAt = 0;
        this.lastEnd = undefined;
        this.big = false;
        this.doing = undefined;
        this.resumeAt = undefined;
        this.starting = false;
        this.setLive({ kind: 'idle' });
    }

    /**
     * Get Fyx at work, on the island where it is seen (the owner, 29 Nov: the download ran unseen in the status bar): it
     * opens with the download's progress, then says the installer is running, and settles once Fyx is on its way.
     */
    setInstall(step: { stage: 'downloading' | 'installing' | 'failed'; got?: number; total?: number }): void {
        this.install = step;
        clearTimeout(this.installDone);
        this.closed = false;
        this.el.hidden = false;
        this.onShown(true);
        this.el.classList.remove('gone');
        this.el.classList.add('in');
        this.open(true);
        if (step.stage !== 'downloading') {
            this.installDone = setTimeout(() => {
                this.install = undefined;
                this.settle();
            }, step.stage === 'installing' ? 15_000 : 8_000);
        }
    }

    /** The panel is ready: it comes in and says hello, once a sitting. */
    greet(): void {
        if (!FYX_BETA || this.closed || this.greeted) {
            return;
        }
        this.greeted = true;
        this.el.hidden = false;
        this.onShown(true);
        // Grows from a dot (the class adds a frame later, so the transition runs).
        requestAnimationFrame(() => {
            this.el.classList.add('in');
            this.open(false, GREET_MS, true);
        });
    }

    /**
     * A task's progress: the pill says it. It never opens by itself for it (the redesign brief, 17 Dec: "Do not
     * automatically expand or repeatedly interrupt users"); when the task needs an OK or ends, the pill glows once.
     */
    setLive(next: Live): void {
        const before = this.live.kind;
        this.live = next;
        if ((next.kind === 'done' || next.kind === 'ended') && before !== next.kind) {
            this.endedAt = Date.now();
            this.lastEnd = next.kind === 'ended' ? next.why : undefined;
        }
        if (next.kind === 'working') {
            this.starting = false;
        }
        // While it works, the time on the pill moves by itself.
        clearInterval(this.tick);
        if (next.kind === 'working' || next.kind === 'waiting') {
            this.tick = setInterval(() => this.draw(), TICK_MS);
        }
        this.draw();
        if (next.kind !== before && (next.kind === 'waiting' || next.kind === 'done' || next.kind === 'ended') && !this.closed && !this.el.hidden) {
            clearTimeout(this.nudgeTimer);
            this.el.classList.remove('nudge');
            // A frame later, so the glow runs again when two pieces of news come close together.
            requestAnimationFrame(() => this.el.classList.add('nudge'));
            this.nudgeTimer = setTimeout(() => this.el.classList.remove('nudge'), NUDGE_MS);
        }
    }

    private open(pin: boolean, forMs?: number, hello = false): void {
        clearTimeout(this.closeTimer);
        this.pinned = pin;
        this.el.classList.toggle('hello', hello);
        this.el.classList.add('open');
        this.draw();
        if (forMs) {
            this.settleSoon(forMs);
        }
    }

    private settleSoon(ms: number): void {
        clearTimeout(this.closeTimer);
        this.closeTimer = setTimeout(() => this.settle(), ms);
    }

    private settle(): void {
        clearTimeout(this.closeTimer);
        if (this.trialStage === 'thanks') {
            this.trialStage = 'over';
        }
        this.pinned = false;
        this.el.classList.remove('open', 'hello');
        this.draw();
    }

    private draw(): void {
        const view = islandView({
            live: this.live,
            task: this.task,
            startedAt: this.startedAt,
            endedAt: this.endedAt,
            lastEnd: this.lastEnd,
            big: this.big,
            doing: this.doing,
            resumeAt: this.resumeAt,
            starting: this.starting,
            hello: !!this.el?.classList.contains('hello'),
            fyx: this.fyx,
            trial: { tries: this.tries, stage: this.trialStage, ...(this.trialTook !== undefined ? { took: this.trialTook } : {}), toldOut: this.toldOut },
            now: Date.now(),
        });
        this.el?.toggleAttribute('data-try', view.tryOffer);
        this.el?.setAttribute('data-live', view.kind);
        if (view.why) {
            this.el?.setAttribute('data-why', view.why);
        } else {
            this.el?.removeAttribute('data-why');
        }
        // Only a plan's steps fill the border and the bar: with no plan they run round, never a share made up from the
        // clock (the audit, 16 Dec: the time against the estimate read as real progress).
        this.el?.classList.toggle('spin', view.spin);
        this.arc.setAttribute('stroke-dasharray', view.spin ? '18 82' : `${view.pct} 100`);
        // The pill at rest: one short status. Opened: the task, its step, what it is doing now, the time so far.
        this.label.textContent = view.label;
        this.title.textContent = view.title;
        this.line.textContent = view.line;
        this.doingLine.textContent = view.doing;
        this.doingLine.hidden = !view.doing;
        this.progress.hidden = !view.progress;
        // With no plan the bar's piece runs to and fro (styles.css), it does not sit at a share it does not know.
        this.fill.style.width = view.spin ? '' : `${view.pct}%`;
        this.meta.textContent = view.meta;

        // Get Fyx at work: its progress in place of everything else.
        const install = this.install;
        if (install) {
            const mb = (bytes = 0) => Math.round(bytes / 1_048_576);
            const share = install.stage === 'downloading' && install.total ? Math.round(((install.got ?? 0) / install.total) * 100) : install.stage === 'installing' ? 100 : 0;
            this.el.setAttribute('data-live', install.stage === 'failed' ? 'waiting' : 'working');
            this.label.textContent = install.stage === 'downloading' ? `Getting Fyx ${share}%` : install.stage === 'installing' ? 'Installing' : 'Not got';
            this.title.textContent = install.stage === 'downloading' ? 'Getting Fyx for your desktop' : install.stage === 'installing' ? 'Installing Fyx' : 'Fyx could not be downloaded';
            this.line.textContent =
                install.stage === 'downloading'
                    ? 'One click: it installs and opens by itself when this is done.'
                    : install.stage === 'installing'
                      ? 'The installer is running. Fyx opens by itself when it is ready.'
                      : 'Its download opens in your browser instead.';
            this.progress.hidden = install.stage === 'failed';
            this.fill.style.width = `${Math.max(4, share)}%`;
            this.meta.textContent = install.stage === 'downloading' ? (install.total ? `${mb(install.got)} of ${mb(install.total)} MB` : `${mb(install.got)} MB`) : install.stage === 'installing' ? 'Downloaded' : '';
            this.arc.setAttribute('stroke-dasharray', `${share} 100`);
            this.doingLine.hidden = true;
            this.actions.replaceChildren();
            this.actions.hidden = true;
            this.actionsKey = '';
            return;
        }
        // Idle, the Fyx card or Get Fyx; at work, the task's own (Continue, Try again, Show in chat): the island is the
        // task's then, not an advert. Built again only when they change, not under the pointer every five seconds.
        const key = JSON.stringify(view.actions);
        if (key === this.actionsKey) {
            return;
        }
        this.actionsKey = key;
        const items = view.actions.map((action) => {
            const variant =
                action.id === 'getFyx' || action.id === 'notify' ? 'primary small isle-cta' : action.id === 'try' ? 'secondary small isle-try' : action.primary ? 'primary small' : 'secondary small';
            const press = () => {
                if (action.id === 'try') {
                    // Kept open while it runs: they asked, so the answer and what comes after stay in sight.
                    if (action.prompt) {
                        this.pressed = action.prompt;
                        this.open(true);
                        this.onTry(action.prompt);
                    }
                } else if (action.id === 'notify') {
                    this.trialStage = 'thanks';
                    this.onNotify();
                    this.draw();
                } else if (action.id === 'notNow') {
                    this.trialStage = 'over';
                    this.settle();
                } else if (action.id === 'getFyx') {
                    this.trialStage = this.trialStage === 'invite' ? 'over' : this.trialStage;
                    this.getFyx();
                } else if (action.id === 'card') {
                    this.openCard();
                } else {
                    if (action.id === 'continue' || action.id === 'resume') {
                        // Pressed once: it waits, greyed, for the task to start again (no second Continue on the way).
                        this.starting = true;
                    }
                    this.onAction(action.id);
                }
            };
            const el = button(action.label, variant, press, undefined, action.title);
            el.disabled = !!action.disabled;
            return el;
        });
        this.actions.replaceChildren(...items);
        this.actions.hidden = !items.length;
        // The tries stand one under another, like a short menu.
        this.actions.classList.toggle('tries', view.actions.some((a) => a.id === 'try'));
    }
}
