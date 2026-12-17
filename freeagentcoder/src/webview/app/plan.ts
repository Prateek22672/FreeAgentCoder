import type { TodoView } from '../../shared/protocol';
import { button, h } from './dom';
import { icon } from './icons';
import { planStatus } from './planStatus';

/** The plan as a live workflow: numbered steps joined by a line, the current one pulsing, and Done at the end. */
function planSteps(todos: TodoView[]): HTMLElement[] {
    const finished = todos.length > 0 && todos.every((t) => t.status === 'completed');
    return [
        ...todos.map((todo, i) =>
            h(
                'li',
                { class: `todo ${todo.status}`, attrs: { 'aria-label': `Step ${i + 1}, ${todo.status.replace('_', ' ')}: ${todo.content}` } },
                h('span', { class: 'step-node' }, todo.status === 'completed' ? icon('check') : h('span', { text: String(i + 1) })),
                h('span', { class: 'todo-text', text: todo.content }),
            ),
        ),
        h('li', { class: `todo step-end${finished ? ' completed' : ''}` }, h('span', { class: 'step-node' }, icon('check')), h('span', { class: 'todo-text', text: finished ? 'Done' : 'Done when every step is checked' })),
    ];
}

interface Stop {
    content: string;
    status: TodoView['status'];
    el: HTMLElement;
    head: HTMLButtonElement;
    name: HTMLElement;
    meta: HTMLElement;
    steps: HTMLElement;
    /** Rows the task added under this stop, and when the first and the last came. */
    count: number;
    first?: number;
    last?: number;
    /** Opened or closed by the person: kept over later updates. */
    chosen?: boolean;
}

function span(ms: number): string {
    if (ms < 45_000) {return 'under a minute';}
    const minutes = Math.round(ms / 60_000);
    return `${minutes} min`;
}

/**
 * The plan as a route the work runs along (the owner, 21 Nov): a stop for each step of the plan on one line, done
 * ones green and folded to "5 steps · 2 min", the one at work open with its rows under it, the ones to come grey. Rows
 * go under the stop at work when they are added and never move after; work from before the plan sits under "Getting
 * ready". Before, the plan was a card at the top and the work one long list under it, to be matched up by eye.
 */
export class PlanRoute {
    readonly el = h('div', { class: 'route', attrs: { role: 'region', 'aria-label': 'Plan' } });
    private readonly count = h('span', { class: 'plan-count' });
    /** The title row with the count, which the plan bar watches. */
    readonly head = h('div', { class: 'route-head' }, icon('list'), h('span', { class: 'card-title', text: 'Plan' }), this.count);
    private readonly fill = h('div', { class: 'progress-fill' });
    private readonly list = h('ol', { class: 'route-stops' });
    private stops: Stop[] = [];
    private ready?: Stop;

    constructor() {
        this.el.append(this.head, h('div', { class: 'progress' }, this.fill), this.list);
    }

    private stop(content: string, status: TodoView['status']): Stop {
        const name = h('span', { class: 'stop-name', text: content });
        const meta = h('span', { class: 'stop-meta' });
        const head = h('button', { class: 'stop-head', attrs: { type: 'button', 'aria-expanded': 'false' } }, name, meta) as HTMLButtonElement;
        const steps = h('div', { class: 'stop-steps' });
        const el = h('li', { class: 'stop' }, h('span', { class: 'stop-dot', attrs: { 'aria-hidden': 'true' } }), head, steps);
        const stop: Stop = { content, status, el, head, name, meta, steps, count: 0 };
        head.addEventListener('click', () => {
            if (!stop.count) {
                return;
            }
            // Folded now, so opened by the press (and the other way round).
            stop.chosen = Boolean(steps.hidden);
            this.draw(stop);
        });
        return stop;
    }

    /** A stop as it stands: its dot, its line of facts, and its rows open (at work, or opened) or folded. */
    private draw(stop: Stop): void {
        stop.el.className = `stop ${stop.status}${stop.count ? ' has-steps' : ''}`;
        stop.name.textContent = stop.content;
        const took = stop.first !== undefined && stop.last !== undefined ? span(stop.last - stop.first) : '';
        stop.meta.textContent =
            stop.status === 'in_progress'
                ? stop.count ? `now · ${stop.count} step${stop.count === 1 ? '' : 's'} so far` : 'now'
                : stop.count ? `${stop.count} step${stop.count === 1 ? '' : 's'}${took ? ` · ${took}` : ''}` : '';
        const open = stop.chosen ?? (stop.status === 'in_progress' || (stop.status === 'pending' && stop.count > 0));
        stop.steps.hidden = !open || !stop.count;
        stop.head.setAttribute('aria-expanded', String(open && stop.count > 0));
        stop.el.setAttribute('aria-label', `${stop.content}, ${stop.status.replace('_', ' ')}${stop.meta.textContent ? `, ${stop.meta.textContent}` : ''}`);
    }

    /** Rows from before the plan existed (reading the project, setting up): under "Getting ready", folded. */
    adoptEarlier(nodes: Node[]): void {
        if (!nodes.length) {return;}
        this.ready = this.stop('Getting ready', 'completed');
        for (const node of nodes) {this.ready.steps.append(node);}
        this.ready.count = nodes.length;
        this.draw(this.ready);
        this.list.prepend(this.ready.el);
    }

    /**
     * The plan again (a step done, the next begun, or the plan rewritten): stops are matched by their words, a renamed
     * one keeps its place while it has no rows, and a stop that ran but left the plan stays, done, before the rest.
     */
    update(todos: TodoView[]): void {
        const old = this.stops;
        const used = new Set<Stop>();
        const next = todos.map((todo, i) => {
            let stop = old.find((s) => !used.has(s) && s.content === todo.content);
            if (!stop && old[i] && !used.has(old[i]!) && old[i]!.count === 0) {stop = old[i];}
            stop ??= this.stop(todo.content, todo.status);
            used.add(stop);
            stop.content = todo.content;
            stop.status = todo.status;
            return stop;
        });
        const ran = old.filter((s) => !used.has(s) && s.count > 0);
        for (const stop of ran) {stop.status = 'completed';}
        this.stops = [...ran, ...next];
        this.list.replaceChildren(...(this.ready ? [this.ready.el] : []), ...this.stops.map((s) => s.el));
        for (const stop of this.stops) {this.draw(stop);}
        const done = todos.filter((t) => t.status === 'completed').length;
        // The same words as the plan bar and Fyx's island ("Step 3 of 4", "Plan done"), and the only share the task
        // shows: steps done of all, never the clock (the redesign brief, 17 Dec).
        this.count.textContent = planStatus(todos)?.label ?? '';
        this.fill.style.width = `${todos.length ? (done / todos.length) * 100 : 0}%`;
        this.el.classList.toggle('finished', todos.length > 0 && done === todos.length);
    }

    /** Where a new row goes: the stop at work, or the first one not done; none once every stop is done. */
    target(): HTMLElement | undefined {
        const stop = this.stops.find((s) => s.status === 'in_progress') ?? this.stops.find((s) => s.status !== 'completed');
        return stop?.steps;
    }

    /** A row went under the stop at work: its count and time move on. */
    added(): void {
        const stop = this.stops.find((s) => s.status === 'in_progress') ?? this.stops.find((s) => s.status !== 'completed');
        if (!stop) {return;}
        const now = Date.now();
        stop.count++;
        stop.first ??= now;
        stop.last = now;
        this.draw(stop);
    }
}

/**
 * The plan in sight while the chat grows. Once the plan card's title row scrolls out of view, a slim bar at the bottom
 * of the chat says where the task stands ("Step 3 of 4 · Update PricingCard for yearly prices") with the plan's
 * progress along its edge; a click opens every step in place, and Show in chat goes back to the card. Before, checking
 * the plan meant scrolling up past everything the task had done since. It stands in for the card's title row, never
 * beside it: one place says how far the task has got (the redesign brief, 17 Dec).
 */
export class PlanBar {
    readonly el = h('div', { class: 'plan-bar', hidden: true, attrs: { role: 'region', 'aria-label': 'Plan' } });
    private readonly toggle = h('button', { class: 'plan-bar-head', attrs: { type: 'button', 'aria-expanded': 'false' } });
    private readonly fill = h('div', { class: 'progress-fill' });
    private readonly steps = h('ol', { class: 'plan-items' });
    private readonly list = h('div', { class: 'plan-bar-list', hidden: true }, this.steps, h('div', { class: 'plan-bar-foot' }, button('Show in chat', 'link small', () => this.goToCard())));
    private readonly observer: IntersectionObserver;
    private todos: TodoView[] = [];
    private card?: HTMLElement;
    private cardInView = true;

    constructor(private readonly scroller: HTMLElement) {
        // In view means the whole title row shows: a row half under the top edge no longer says where the plan stands.
        this.observer = new IntersectionObserver(
            (entries) => {
                for (const entry of entries) {
                    if (entry.target === this.card) {
                        this.cardInView = entry.intersectionRatio > 0.99;
                    }
                }
                this.render();
            },
            { root: scroller, threshold: [0, 1] },
        );
        // At the bottom of the chat, over the status line (22 Nov: at the top it covered the newest rows' neighbours and
        // the running-servers panel): the steps open upward, above the bar.
        this.el.append(this.list, h('div', { class: 'progress' }, this.fill), this.toggle);
        this.toggle.addEventListener('click', () => this.setOpen(!this.el.classList.contains('open')));
        this.el.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && !this.list.hidden) {
                this.setOpen(false);
                this.toggle.focus();
            }
        });
    }

    /** The current task's plan and the card's title row, or none (a new task, a new chat). */
    show(plan: { todos: TodoView[]; head: HTMLElement } | undefined): void {
        if (plan?.head !== this.card) {
            if (this.card) {
                this.observer.unobserve(this.card);
            }
            this.card = plan?.head;
            this.cardInView = true;
            this.setOpen(false);
            if (this.card) {
                this.observer.observe(this.card);
            }
        }
        this.todos = plan?.todos ?? [];
        this.render();
    }

    private render(): void {
        const status = planStatus(this.todos);
        if (!status || !this.card || this.cardInView) {
            this.el.hidden = true;
            this.setOpen(false);
            return;
        }
        if (this.el.hidden) {
            // The bar takes room at the bottom: someone following the newest rows stays with them.
            const following = this.scroller.scrollHeight - this.scroller.scrollTop - this.scroller.clientHeight < 80;
            this.el.hidden = false;
            if (following) {
                requestAnimationFrame(() => (this.scroller.scrollTop = this.scroller.scrollHeight));
            }
        }
        this.el.classList.toggle('finished', status.finished);
        this.toggle.replaceChildren(icon(status.finished ? 'check' : 'list'), h('span', { class: 'plan-bar-label', text: status.label }), h('span', { class: 'plan-bar-detail', text: status.detail }), icon('chevronDown', 'caret'));
        this.toggle.setAttribute('aria-label', `Plan: ${status.label}, ${status.detail}`);
        this.fill.style.width = `${(status.done / status.total) * 100}%`;
        if (!this.list.hidden) {
            this.steps.replaceChildren(...planSteps(this.todos));
        }
    }

    private setOpen(open: boolean): void {
        this.list.hidden = !open;
        this.el.classList.toggle('open', open);
        this.toggle.setAttribute('aria-expanded', String(open));
        this.toggle.title = open ? 'Hide the steps' : 'Show every step of the plan';
        if (open) {
            this.steps.replaceChildren(...planSteps(this.todos));
        }
    }

    /**
     * Back to the card, its title row just below the top edge, and the bar out of the way straight away. A jump, not a
     * smooth scroll: halfway up, the row would show in part and bring the bar back for a moment.
     */
    private goToCard(): void {
        const card = this.card?.parentElement;
        if (!card) {
            return;
        }
        this.scroller.scrollTop += card.getBoundingClientRect().top - this.scroller.getBoundingClientRect().top - 8;
        this.cardInView = true;
        this.render();
    }
}
