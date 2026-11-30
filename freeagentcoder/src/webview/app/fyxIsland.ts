import { FYX_BETA } from '../../fyx/beta';
import { button, h } from './dom';
import { icon } from './icons';

/**
 * Fyx's island at the top of the panel, for everyone, nothing to install (the owner, 28 Nov, asked again and again:
 * "the moment we open the agent, Fyx should greet as a dynamic island"). When the panel opens it grows from a dot into
 * a capsule that says hello, then settles into a small pill that stays. The pill says something worth a glance (the
 * owner, 28 Nov: "Ready is not good, and hovered there is no valuable info"): at work the step and the time left with the
 * progress round its border, then Done, then when the last task finished. Pointed at, the task, its step, a progress bar
 * and the time; only its × puts it away, until VS Code starts again. Fyx is the blue sphere, as on the desktop.
 */

export interface IslandFyx {
    installed: boolean;
    running: boolean;
    /** Fyx beside VS Code is on now. */
    beside: boolean;
    /** A public download exists. */
    out: boolean;
}

type Live = { kind: 'idle' } | { kind: 'working'; done: number; total: number; now?: string } | { kind: 'waiting' } | { kind: 'done' };

const GREET_MS = 6_500;
const NEWS_MS = 4_000;
/** While a task works, how often the time on the pill moves. */
const TICK_MS = 5_000;

const shortTask = (prompt: string) => {
    const line = prompt.split('\n').find((part) => part.trim())?.trim() ?? '';
    return line.length > 70 ? `${line.slice(0, 69)}…` : line;
};
const minutes = (ms: number) => Math.max(0, Math.round(ms / 60_000));
const clock = (ms: number) => {
    const s = Math.max(0, Math.round(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export class FyxIsland {
    readonly el: HTMLElement;
    private readonly orb = h('span', { class: 'isle-orb', attrs: { 'aria-hidden': 'true' } }, h('span', { class: 'isle-sphere' }));
    private readonly label = h('span', { class: 'isle-label' });
    private readonly title = h('b', { class: 'isle-title' });
    private readonly line = h('span', { class: 'isle-line' });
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
    /** The estimate's upper end, in minutes, when the task has one. */
    private high = 0;
    /** Get Fyx at work: its download's progress, then the installer running, or a failure. */
    private install: { stage: 'downloading' | 'installing' | 'failed'; got?: number; total?: number } | undefined;
    private installDone: ReturnType<typeof setTimeout> | undefined;
    private closeTimer: ReturnType<typeof setTimeout> | undefined;
    private tick: ReturnType<typeof setInterval> | undefined;
    /** Told when the island comes on screen or goes: the header's Fyx button stands in for it only while it is away. */
    onShown: (shown: boolean) => void = () => undefined;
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
            h('div', { class: 'isle-row' }, this.orb, h('span', { class: 'isle-text' }, this.title, this.label, this.line), closeButton),
            this.progress,
            this.actions,
        );
        capsule.addEventListener('click', () => (this.el.classList.contains('open') ? this.settle() : this.open(true)));
        capsule.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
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

    /** A task began: its words, for the island's title, and its clock. */
    setTask(prompt: string): void {
        this.task = shortTask(prompt);
        this.startedAt = Date.now();
        this.endedAt = 0;
        this.high = 0;
        this.draw();
    }

    /** The task's estimate, from its "Estimate: about 9 to 13 minutes" line. */
    setEstimate(highMinutes: number): void {
        this.high = highMinutes;
        this.draw();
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

    /** A task's progress: the pill says it, and opens a moment when something changes that matters. */
    setLive(next: Live): void {
        const before = this.live.kind;
        this.live = next;
        if (next.kind === 'done' && before !== 'done') {
            this.endedAt = Date.now();
        }
        // While it works, the time on the pill moves by itself.
        clearInterval(this.tick);
        if (next.kind === 'working' || next.kind === 'waiting') {
            this.tick = setInterval(() => this.draw(), TICK_MS);
        }
        this.draw();
        if (this.closed || this.el.hidden) {
            return;
        }
        if (next.kind !== before && (next.kind === 'waiting' || next.kind === 'done' || (next.kind === 'working' && before !== 'working'))) {
            this.open(false, NEWS_MS);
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
        this.pinned = false;
        this.el.classList.remove('open', 'hello');
        this.draw();
    }

    private draw(): void {
        const hello = this.el?.classList.contains('hello');
        const live = this.live;
        const now = Date.now();
        const took = this.startedAt ? now - this.startedAt : 0;
        const left = this.high ? Math.round((this.high * 60_000 - took) / 60_000) : undefined;
        const step = live.kind === 'working' && live.total ? { at: Math.min(live.done + 1, live.total), of: live.total } : undefined;
        const pct = live.kind === 'working' ? (step ? Math.max(6, Math.round((live.done / step.of) * 100)) : this.high ? Math.min(96, Math.round((took / (this.high * 60_000)) * 100)) : 0) : live.kind === 'done' ? 100 : 0;
        this.el?.setAttribute('data-live', live.kind);
        this.el?.classList.toggle('spin', live.kind === 'working' && !pct);
        // The border: as far as the plan has got (a short arc running round when there is nothing to count yet).
        this.arc.setAttribute('stroke-dasharray', live.kind === 'working' && !pct ? '18 82' : `${pct} 100`);

        // The pill at rest: the step and the time left, Needs you, Done, or when the last task finished.
        const leftShort = left === undefined ? '' : left >= 1 ? `${left}m` : 'soon';
        this.label.textContent =
            live.kind === 'working'
                ? [step ? `${step.at}/${step.of}` : 'Working', leftShort].filter(Boolean).join(' · ')
                : live.kind === 'waiting'
                  ? 'Needs you'
                  : live.kind === 'done'
                    ? 'Done'
                    : this.endedAt
                      ? `Done ${minutes(now - this.endedAt) || '<1'}m ago`
                      : 'Start a task';

        // Opened: the task itself, what it is doing now, and how far along.
        const doing = live.kind === 'working' ? [step ? `Step ${step.at} of ${step.of}` : 'Working', live.now].filter(Boolean).join(' · ') : '';
        this.title.textContent = hello ? 'Hi, I’m Fyx' : live.kind === 'waiting' ? 'Your OK is needed' : live.kind !== 'idle' || this.endedAt ? this.task || 'Your task' : 'Fyx';
        this.line.textContent = hello
            ? this.fyx.installed && this.fyx.running
                ? 'I’m on your desktop too. Start a task and step away: I’ll keep you posted.'
                : 'Not an ordinary assistant. I follow your tasks, on your screen, never in your stream.'
            : live.kind === 'working'
              ? doing
              : live.kind === 'waiting'
                ? `${this.task ? `${this.task}: ` : ''}answer it in the chat to carry on.`
                : live.kind === 'done'
                  ? `Done${took ? ` in ${minutes((this.endedAt || now) - this.startedAt) || '<1'} min` : ''}. See it in the chat.`
                  : this.endedAt
                    ? `Finished ${minutes(now - this.endedAt) || '<1'} min ago. Start the next one any time.`
                    : this.fyx.installed
                      ? 'Your teammate on this desktop: ask anything, or start a task.'
                      : this.fyx.out
                        ? 'Get Fyx for your desktop with ease: your task, timers and music in one island. Free.'
                        : 'Start a task: I show its steps and the time left here.';
        // The bar and the time, at work and when done.
        const showBar = !hello && (live.kind === 'working' || live.kind === 'done');
        this.progress.hidden = !showBar;
        this.fill.style.width = `${pct || 8}%`;
        this.meta.textContent = [step ? `${step.at} of ${step.of}` : '', took ? clock(live.kind === 'done' && this.endedAt ? this.endedAt - this.startedAt : took) : '', live.kind === 'working' && left !== undefined ? (left >= 1 ? `about ${left} min left` : 'finishing') : ''].filter(Boolean).join(' · ');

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
            this.actions.replaceChildren();
            this.actions.hidden = true;
            return;
        }
        // Things to do only when nothing is going on: at work, the island is the task's, not an advert.
        const items: HTMLElement[] = [];
        if (hello || live.kind === 'idle') {
            // One action without Fyx (30 Nov 2026, the owner: "a Get Fyx button, white with black text, and words that
            // make you want it"): getting it. Trying it beside VS Code is in the Fyx card, one press away.
            if (!this.fyx.installed && this.fyx.out) {
                items.push(button('Get Fyx for your desktop', 'primary small isle-cta', () => this.getFyx()));
            }
            items.push(button(this.fyx.installed ? 'Open Fyx card' : 'What is Fyx?', 'secondary small', () => this.openCard()));
        }
        this.actions?.replaceChildren(...items);
        this.actions.hidden = !items.length;
    }
}

/** A plan's state as the island counts it, with the step being worked on. */
export function liveOf(todos: { status: string; content?: string }[]): Live {
    const total = todos.length;
    const done = todos.filter((t) => t.status === 'completed').length;
    const now = todos.find((t) => t.status === 'in_progress')?.content;
    return { kind: 'working', done, total, ...(now ? { now } : {}) };
}
