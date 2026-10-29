import type { TodoView } from '../../shared/protocol';

export interface PlanStatus {
    done: number;
    total: number;
    finished: boolean;
    /** "Step 3 of 4", or "Plan done". */
    label: string;
    /** The step being worked on (or the next one), or how many steps were done. */
    detail: string;
}

/** Where a plan stands, in the words of the bar that keeps it in sight. Nothing for an empty plan. */
export function planStatus(todos: TodoView[]): PlanStatus | undefined {
    const total = todos.length;
    if (!total) {
        return undefined;
    }
    const done = todos.filter((t) => t.status === 'completed').length;
    let index = todos.findIndex((t) => t.status === 'in_progress');
    if (index < 0) {
        index = todos.findIndex((t) => t.status === 'pending');
    }
    if (index < 0) {
        return { done, total, finished: true, label: 'Plan done', detail: `${total} of ${total} steps` };
    }
    return { done, total, finished: false, label: `Step ${index + 1} of ${total}`, detail: todos[index]!.content };
}
