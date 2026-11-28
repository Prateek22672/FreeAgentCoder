import { FYX_BETA } from '../../fyx/beta';
import { button, h } from './dom';
import { icon } from './icons';

/**
 * Fyx's island at the top of the panel, for everyone, nothing to install (the owner, 28 Nov, asked again and again:
 * "the moment we open the agent, Fyx should greet as a dynamic island"). When the panel opens it grows from a dot into
 * a capsule that says hello, then settles into a small pill that stays: ready, the step a task is on, that it needs you,
 * or that it is done. Pointed at or pressed, it opens up with what Fyx is and what to try; only its × puts it away, until
 * VS Code starts again.
 */

export interface IslandFyx {
    installed: boolean;
    running: boolean;
    /** Fyx beside VS Code is on now. */
    beside: boolean;
    /** A public download exists. */
    out: boolean;
}

type Live = { kind: 'idle' } | { kind: 'working'; done: number; total: number } | { kind: 'waiting' } | { kind: 'done' };

const GREET_MS = 6_500;
const NEWS_MS = 4_000;

export class FyxIsland {
    readonly el: HTMLElement;
    private readonly orb = h('span', { class: 'isle-orb', attrs: { 'aria-hidden': 'true' } }, icon('fyx'));
    private readonly label = h('span', { class: 'isle-label' });
    private readonly title = h('b', { class: 'isle-title' });
    private readonly line = h('span', { class: 'isle-line' });
    private readonly actions = h('div', { class: 'isle-actions' });
    private fyx: IslandFyx = { installed: false, running: false, beside: false, out: false };
    private live: Live = { kind: 'idle' };
    private closeTimer: ReturnType<typeof setTimeout> | undefined;
    private greeted = false;
    private pinned = false;
    private closed = false;

    constructor(private readonly openCard: () => void, private readonly tryBeside: () => void, private readonly getFyx: () => void) {
        const closeButton = h('button', { class: 'isle-x', attrs: { type: 'button', 'aria-label': 'Put Fyx away until VS Code starts again', title: 'Put away until VS Code starts again' } }, icon('close'));
        closeButton.addEventListener('click', (event) => {
            event.stopPropagation();
            this.closed = true;
            this.el.classList.add('gone');
            setTimeout(() => (this.el.hidden = true), 320);
        });
        const capsule = h(
            'div',
            { class: 'isle-capsule', attrs: { role: 'button', tabindex: '0', 'aria-label': 'Fyx' } },
            h('div', { class: 'isle-row' }, this.orb, h('span', { class: 'isle-text' }, this.title, this.label, this.line), closeButton),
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
            if (!this.pinned) {this.settleSoon(600);}
        });
        this.draw();
    }

    /** What Fyx is on this computer: the words and the one thing to try follow it. */
    setFyx(next: IslandFyx): void {
        this.fyx = next;
        this.draw();
    }

    /** The panel is ready: it comes in and says hello, once a sitting. */
    greet(): void {
        if (!FYX_BETA || this.closed || this.greeted) {return;}
        this.greeted = true;
        this.el.hidden = false;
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
        this.draw();
        if (this.closed || this.el.hidden) {return;}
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
        if (forMs) {this.settleSoon(forMs);}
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
        this.el?.setAttribute('data-live', live.kind);
        // The pill at rest: one short word or two.
        this.label.textContent =
            live.kind === 'working' ? (live.total ? `Step ${Math.min(live.done + 1, live.total)} of ${live.total}` : 'Working') : live.kind === 'waiting' ? 'Needs you' : live.kind === 'done' ? 'Done' : 'Fyx';
        // Opened: who it is and one line, in a friend's words.
        this.title.textContent = hello ? 'Hi, I’m Fyx' : live.kind === 'working' ? 'On it' : live.kind === 'waiting' ? 'Your OK is needed' : live.kind === 'done' ? 'All done' : 'Fyx';
        this.line.textContent = hello
            ? this.fyx.installed && this.fyx.running
                ? 'I’m on your desktop too. Start a task and step away: I’ll keep you posted.'
                : 'Not an ordinary assistant. I follow your tasks, on your screen, never in your stream.'
            : live.kind === 'working'
              ? `${live.total ? `Step ${Math.min(live.done + 1, live.total)} of ${live.total}. ` : ''}${this.fyx.running || this.fyx.beside ? 'I’ll follow it over any app.' : 'Step away: I can follow it over any app.'}`
              : live.kind === 'waiting'
                ? 'The task is waiting for your answer in the chat.'
                : live.kind === 'done'
                  ? 'The task has finished. See it in the chat.'
                  : this.fyx.installed
                    ? 'Your teammate on this desktop: ask anything, or start a task.'
                    : 'Your agent, out of VS Code and on your whole desktop.';
        // One or two things to do, never a row of buttons.
        const items: HTMLElement[] = [];
        if (!this.fyx.installed && !this.fyx.beside && this.fyx.out) {
            items.push(button('Try it beside VS Code', 'primary small', () => this.tryBeside()));
        } else if (!this.fyx.installed && this.fyx.out) {
            items.push(button('Get Fyx for desktop', 'primary small', () => this.getFyx()));
        }
        items.push(button(this.fyx.installed ? 'Open Fyx card' : 'What is Fyx?', 'secondary small', () => this.openCard()));
        this.actions?.replaceChildren(...items);
    }
}

/** A plan's state as the island counts it. */
export function liveOf(todos: { status: string }[]): Live {
    const total = todos.length;
    const done = todos.filter((t) => t.status === 'completed').length;
    return { kind: 'working', done, total };
}
