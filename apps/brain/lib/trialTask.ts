import 'server-only';
import { hashOf, today } from './extTrial';
import { store } from './kv';

/**
 * Which key and model answered a free-trial task's last step, so its next
 * step goes to the same one: the same model reads the same growing history
 * (its provider's cache of it too), and a task that had to move to another
 * provider stays there instead of flipping back. Kept per tier, since a fast
 * step and a deep step run different models.
 *
 * Also counted for the admin page: tasks, the ones that changed provider, and
 * the attempts that failed before a key answered.
 */

export interface TaskStay {
    /** The provider, or a custom provider by its address: what "the same model" means across keys. */
    group: string;
    keyId: string;
    model: string;
}

const TTL = 3 * 60 * 60;
const DAY_TTL = 40 * 24 * 60 * 60;
const stayKey = (install: string, task: string, tier: string) => `pb:exttrial:stay:${hashOf(install).slice(0, 16)}:${hashOf(task).slice(0, 16)}:${tier}`;

export async function readStay(install: string, task: string | undefined, tier: 'fast' | 'deep' | 'strong'): Promise<TaskStay | undefined> {
    if (!task) return undefined;
    try {
        const [raw] = await store.getMany([stayKey(install, task, tier)]);
        return raw ? (JSON.parse(raw) as TaskStay) : undefined;
    } catch {
        return undefined;
    }
}

/** Remembers the key that answered, and counts a new task or a change of provider. */
export async function noteStay(install: string, task: string | undefined, tier: 'fast' | 'deep' | 'strong', before: TaskStay | undefined, now: TaskStay): Promise<void> {
    if (!task) return;
    const day = `pb:exttrial:day:${today()}`;
    const who = `${hashOf(install).slice(0, 16)}:${hashOf(task).slice(0, 16)}`;
    try {
        const moved = !!before && before.group !== now.group;
        await Promise.all([
            before?.keyId === now.keyId && before.model === now.model ? undefined : store.put(stayKey(install, task, tier), JSON.stringify(now), TTL),
            store.firstIn(`pb:exttrial:taskseen:${who}`, TTL).then((first) => (first ? store.addCounts(day, { tasks: 1 }, DAY_TTL) : undefined)),
            moved ? store.addCounts(day, { switches: 1 }, DAY_TTL) : undefined,
            moved ? store.firstIn(`pb:exttrial:taskmoved:${who}`, TTL).then((first) => (first ? store.addCounts(day, { switchedTasks: 1 }, DAY_TTL) : undefined)) : undefined,
        ]);
    } catch {
        // Counting must never break an answer.
    }
}

/** A key that failed before it answered: the next key took the step, and the wait was the cost. */
export function noteAttemptFailed(): void {
    void store.addCounts(`pb:exttrial:day:${today()}`, { attemptsFailed: 1 }, DAY_TTL).catch(() => undefined);
}
