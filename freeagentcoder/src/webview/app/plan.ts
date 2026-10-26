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

export class PlanCard {
    readonly el = h('div', { class: 'card plan' });
    private readonly count = h('span', { class: 'plan-count' });
    /** The title row with the count, which the plan bar watches. */
    readonly head = h('div', { class: 'card-head' }, icon('list'), h('span', { class: 'card-title', text: 'Plan' }), this.count);
    private readonly fill = h('div', { class: 'progress-fill' });
    private readonly items = h('ol', { class: 'plan-items' });

    constructor() {
        this.el.append(this.head, h('div', { class: 'progress' }, this.fill), this.items);
    }

    update(todos: TodoView[]): void {
        const done = todos.filter((t) => t.status === 'completed').length;
        this.count.textContent = `${done} of ${todos.length} done`;
        this.fill.style.width = `${todos.length ? (done / todos.length) * 100 : 0}%`;
        this.items.replaceChildren(...planSteps(todos));
    }
}

/**
 * The plan in sight while the chat grows. Once the plan card's title row scrolls out of view, a slim bar over the top
 * of the chat says where the task stands ("Step 3 of 4 · Update PricingCard for yearly prices") with the plan's
 * progress along its edge; a click opens every step in place, and Show in chat goes back to the card. Before, checking
 * the plan meant scrolling up past everything the task had done since.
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
        this.el.append(this.toggle, h('div', { class: 'progress' }, this.fill), this.list);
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
        this.el.hidden = false;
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
