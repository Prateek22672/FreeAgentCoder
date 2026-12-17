import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { NextAction, ToWebview } from '../shared/protocol';
import { COMPANION_DIR, linkKey } from './desktop';

/**
 * What this window's agent is doing, for Fyx on the desktop: one small file per VS Code window in
 * ~/.freeagentcoder/live, written only once Fyx is linked (link.key exists). Fyx shows it while the person is in
 * another app, so they can follow a task, answer its questions and see it finish without coming back. It holds the
 * task's first line, the project's name and folder, and the start of the agent's last answers (Fyx shows them), and stays
 * on this computer.
 */

export type LiveState = 'idle' | 'working' | 'waiting' | 'done' | 'paused' | 'stopped' | 'failed';

/** A task or question just finished: what the widget shows once nothing is running. */
export interface RecentTask {
    task: string;
    state: LiveState | 'answered';
    /** The start of what the agent said. */
    reply?: string;
    at: number;
    files?: number;
    preview?: string;
}

const RECENT = 3;

/**
 * A next step after the task that just ended, the same ones the panel offers under it (agent/nextActions.ts), so Fyx
 * never works out its own. Only steps Fyx can take from the desktop: a request it sends through the inbox ("queue"), or a
 * local address it opens. Added in 0.7.2 as an optional field: Fyx builds that do not know it read the file as before.
 */
export interface LiveNext {
    id: NextAction['id'];
    label: string;
    /** Why it is offered now, in a few plain words. */
    because: string;
    /** The request to send to this window (inbox "queue"). */
    send?: string;
    /** A local address to open in the browser. */
    open?: string;
}

/** The steps Fyx can take of those offered under the task, best first; a page on disk opens only in VS Code. */
export function liveNext(next: NextAction[] | undefined): LiveNext[] | undefined {
    const list = (next ?? []).flatMap((action): LiveNext[] => {
        const open = action.action === 'preview' ? localAddress(action.preview?.target) : undefined;
        const send = action.action === 'preview' ? undefined : action.prompt;
        return open || send ? [{ id: action.id, label: action.label, because: action.because, ...(send ? { send } : {}), ...(open ? { open } : {}) }] : [];
    });
    return list.length ? list : undefined;
}

export interface LiveStatus {
    v: 1;
    window: string;
    at: number;
    focused: boolean;
    focusedAt: number;
    state: LiveState;
    task?: string;
    project?: string;
    startedAt?: number;
    endedAt?: number;
    /** Minutes, from the person's own tasks of the kind. */
    estimate?: { low: number; high: number };
    steps: number;
    /** The plan's progress: steps done of all, and the one it is on. */
    plan?: { done: number; total: number; now?: string };
    doing?: string;
    approval?: { id: string; label: string; dangerous: boolean };
    files?: number;
    /** A local address the task left running (http://localhost…), to open in the browser. */
    preview?: string;
    /** The start of what the agent has said in this task. */
    reply?: string;
    /** The project's folder, so Fyx can send work to the window that has it open. */
    folder?: string;
    recent?: RecentTask[];
    /** Once a task ends: what to do next, best first (optional, so older Fyx builds still read the file). */
    next?: LiveNext[];
}

const firstLine = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, 140);
/** The start of an answer as plain words: the marks of its formatting do not read on a small card. */
const answerStart = (text: string) => text.replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 300);

/** Only a local address goes to Fyx: it opens it in the browser. */
export function localAddress(target: string | undefined): string | undefined {
    return target && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d{2,5})?(\/[^\s]*)?$/i.test(target) ? target : undefined;
}

export function idleStatus(window: string, focused: boolean, now: number): LiveStatus {
    return { v: 1, window, at: now, focused, focusedAt: focused ? now : 0, state: 'idle', steps: 0 };
}

const ENDED: Record<string, LiveState> = { completed: 'done', aborted: 'stopped', error: 'failed', budget: 'paused', max_steps: 'paused' };

/** The status after one of the agent's messages; the same object when nothing Fyx shows changed. */
export function nextStatus(s: LiveStatus, m: ToWebview, now: number, project?: string): LiveStatus {
    switch (m.type) {
        case 'turnStart':
            // A new task: what was offered after the last one is done with, so it is never shown as still to do.
            return { ...s, at: now, state: 'working', task: firstLine(m.prompt), project, startedAt: m.at || now, endedAt: undefined, estimate: undefined, steps: 0, doing: undefined, approval: undefined, files: undefined, preview: undefined, reply: undefined, plan: undefined, next: undefined };
        case 'text':
            // Arriving word by word: tidied when the task ends, or the spaces between the pieces would go.
            return s.state === 'working' ? { ...s, reply: `${s.reply ?? ''}${m.delta}`.slice(0, 600) } : s;
        case 'resetText':
            return s.reply ? { ...s, reply: undefined } : s;
        case 'assistant':
            return s.state === 'working' && m.content.trim() ? { ...s, reply: answerStart(m.content) } : s;
        case 'toolStart':
            return s.state === 'working' || s.state === 'waiting' ? { ...s, at: now, doing: firstLine(m.label) } : s;
        case 'toolEnd':
            return s.state === 'working' ? { ...s, at: now, steps: s.steps + 1 } : s;
        case 'todos': {
            // The plan's progress for Fyx's island: "Step 2 of 4" and what that step is (the owner, 28 Nov: it should show
            // the task live, not only what tool ran last).
            if (s.state !== 'working' && s.state !== 'waiting') return s;
            const total = m.todos.length;
            const done = m.todos.filter((t) => t.status === 'completed').length;
            const current = m.todos.find((t) => t.status === 'in_progress')?.content;
            return { ...s, at: now, plan: total ? { done, total, ...(current ? { now: firstLine(current) } : {}) } : undefined };
        }
        case 'approval':
            return { ...s, at: now, state: 'waiting', approval: { id: m.approval.id, label: firstLine(m.approval.label), dangerous: m.approval.dangerous } };
        case 'approvalResolved':
            return { ...s, at: now, state: s.state === 'waiting' ? 'working' : s.state, approval: undefined };
        case 'turnEnd': {
            const preview = m.preview?.kind === 'url' ? localAddress(m.preview.target) : undefined;
            const state: LiveState = m.reason === 'completed' && m.idle ? 'paused' : (ENDED[m.reason] ?? 'paused');
            const reply = s.reply ? answerStart(s.reply) : undefined;
            const finished: RecentTask | undefined = s.task ? { task: s.task, state: m.quiet ? 'answered' : state, ...(reply ? { reply } : {}), at: now, ...(m.files.length ? { files: m.files.length } : {}), ...(preview ? { preview } : {}) } : undefined;
            const recent = finished ? [finished, ...(s.recent ?? [])].slice(0, RECENT) : (s.recent ?? []);
            // An answer given at once is no task to follow, but it is remembered with the rest.
            if (m.quiet) {
                return { ...s, at: now, state: 'idle', task: undefined, doing: undefined, approval: undefined, reply: undefined, recent, next: undefined };
            }
            return { ...s, at: now, state, endedAt: now, steps: m.steps, doing: undefined, approval: undefined, files: m.files.length, preview, reply, recent, next: liveNext(m.next) };
        }
        default:
            return s;
    }
}

export class LiveFeed {
    readonly window = randomUUID();
    private status: LiveStatus;
    private expected?: { low: number; high: number };
    private writing?: NodeJS.Timeout;
    private readonly beat: NodeJS.Timeout;
    private awayFrom = 0;
    private awayMs = 0;

    constructor(
        focused: boolean,
        private readonly project: () => string | undefined,
        private readonly folder: () => string | undefined = () => undefined,
        private readonly dir = path.join(COMPANION_DIR, 'live'),
    ) {
        this.status = idleStatus(this.window, focused, Date.now());
        // Written every 20 seconds while a task runs and every minute otherwise, so Fyx knows the window is there.
        let beats = 0;
        this.beat = setInterval(() => {
            beats++;
            if (this.status.state === 'working' || this.status.state === 'waiting' || beats % 3 === 0) {
                this.status = { ...this.status, at: Date.now() };
                void this.flush();
            }
        }, 20_000);
        this.soon();
    }

    get current(): LiveStatus {
        return this.status;
    }

    /** How long the next task should take, from the person's own tasks; shown by Fyx as time left. */
    expect(estimate: { low: number; high: number } | undefined): void {
        this.expected = estimate;
    }

    message(m: ToWebview): void {
        const now = Date.now();
        const next = nextStatus(this.status, m, now, this.project());
        if (m.type === 'turnStart') {
            next.estimate = this.expected;
            this.expected = undefined;
            this.awayMs = 0;
            this.awayFrom = this.status.focused ? 0 : now;
        }
        if (next !== this.status) {
            this.status = next;
            this.soon();
        }
    }

    focus(focused: boolean): void {
        const now = Date.now();
        const running = this.status.state === 'working' || this.status.state === 'waiting';
        if (!focused && this.status.focused && running) {
            this.awayFrom = now;
        } else if (focused && this.awayFrom) {
            this.awayMs += now - this.awayFrom;
            this.awayFrom = 0;
        }
        this.status = { ...this.status, at: now, focused, focusedAt: focused ? now : this.status.focusedAt };
        this.soon();
    }

    /** How long the task that just ran went on while VS Code was not in front. */
    awayDuringTask(): number {
        return this.awayMs + (this.awayFrom ? Date.now() - this.awayFrom : 0);
    }

    private soon(): void {
        clearTimeout(this.writing);
        this.writing = setTimeout(() => void this.flush(), 200);
    }

    private file(): string {
        return path.join(this.dir, `${this.window}.json`);
    }

    private async flush(): Promise<void> {
        try {
            if (!(await linkKey(path.dirname(this.dir)))) {
                return;
            }
            await fs.promises.mkdir(this.dir, { recursive: true });
            const temp = `${this.file()}.tmp`;
            // Where it is, even with no task: "connected to pack2" holds from the moment the window opens. asks: this window
            // can open VS Code's own "Ask Fyx" box (the inbox "ask" command), so Fyx sends typing here instead of taking the focus.
            await fs.promises.writeFile(temp, JSON.stringify({ ...this.status, project: this.status.project ?? this.project(), folder: this.folder(), asks: 1 }));
            await fs.promises.rename(temp, this.file());
        } catch {
            // Fyx is a nicety: the agent never waits on it.
        }
    }

    dispose(): void {
        clearInterval(this.beat);
        clearTimeout(this.writing);
        try {
            fs.unlinkSync(this.file());
        } catch {
            // Never written.
        }
    }
}
