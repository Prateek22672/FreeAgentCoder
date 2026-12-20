import { CONTINUE_PROMPT, WRAP_UP_PROMPT } from '../lab/release/job';
import type { NextAction, PreviewView, TurnEndReason } from '../shared/protocol';
import { codeChanged, TEST_PROMPT } from './testing';

/**
 * What to do next, under a task that just ended (the redesign brief, 17 Dec, "State C"): two or three steps that follow
 * from what the task really did, never from what is popular. A paused task carries on or wraps up; a failed one tries
 * again; a check that failed is fixed first, and nothing that celebrates comes after a failure. Only then what the work
 * makes possible: look at it, check it, commit it, put it online, each only when it is true now.
 *
 * Pure: the session gathers how the task ended and the project as it is now. The same list goes under the task in the
 * panel and to Fyx on the desktop (fyx/live.ts), so both offer the same next step.
 */

export interface TaskEnd {
    reason: TurnEndReason;
    /** Why a task that did not finish stopped (see turnEnd.cause). */
    cause?: string;
    /** It should have built something and did nothing. */
    idle?: boolean;
    /** An answer given at once: no task, nothing next. */
    quiet?: boolean;
    files: { path: string; deleted?: boolean }[];
    preview?: PreviewView;
    /** What was really checked, from tool results (agent/proof.ts). */
    proof?: { label: string; ok: boolean; stale?: boolean; detail?: string }[];
    standing?: { done: number; total: number; doing?: string; left: string[]; problem?: string };
    /** A "Test my project" run. */
    test?: boolean;
    /** The commands the task ran: a publish it already did is not offered again. */
    commands?: string[];
}

/** The project as it is when the task ends. Anything unknown is left out, and what needs it is not offered. */
export interface ProjectNow {
    git?: boolean;
    /** git has something to commit. */
    changes?: boolean;
    /** The one-step "put it online" can publish it. */
    hostable?: boolean;
    /** It has checks to run: tests, a build, lint or a type check. */
    checks?: boolean;
}

const MAX = 3;
/** The project's own checks, as agent/proof.ts names them (a page loading is not one). */
const PROJECT_CHECKS = new Set(['Types', 'Lint', 'Tests', 'Build']);
/** A publish the task ran itself. */
const PUBLISHED = /\b(?:vercel|netlify|wrangler|firebase|surge)\b[^\n|&;]*(?:\bdeploy\b|\bpublish\b|--prod\b)/i;
const COMMITTED = /\bgit\s+commit\b/i;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Why a task that did not finish stopped, in plain words. */
function whyStopped(task: TaskEnd): string {
    if (task.idle) {
        return 'It ended before building anything';
    }
    const cause = task.cause ?? '';
    if (task.reason === 'budget' || task.reason === 'max_steps') {
        if (task.standing?.total) {
            return `${task.standing.done} of ${plural(task.standing.total, 'step')} of the plan done`;
        }
        if (cause === 'looping') {
            return 'It paused: it was going round in circles';
        }
        if (cause === 'no-progress') {
            return 'It paused: it stopped making progress';
        }
        return task.reason === 'budget' ? 'It paused at the token limit' : 'It paused at the step limit';
    }
    if (cause.startsWith('provider:')) {
        return 'The AI provider stopped answering';
    }
    if (cause === 'context-full') {
        return 'The conversation grew too long for the model';
    }
    if (cause === 'same-error') {
        return 'It kept hitting the same error';
    }
    if (cause === 'repeat-call') {
        return 'It kept repeating the same step';
    }
    if (cause === 'all-failing') {
        return 'Every step was failing';
    }
    if (cause === 'weak-edits') {
        return 'Too many of its edits did not go in';
    }
    return 'It stopped on an error';
}

/** "localhost:5173", or the file's name. */
function where(preview: PreviewView): string {
    if (preview.kind === 'url') {
        return preview.target.replace(/^https?:\/\//i, '').replace(/\/$/, '');
    }
    return preview.target.split(/[\\/]/).pop() ?? preview.target;
}

/** The next steps under a task that ended, best first, at most three; none for an instant answer or a stopped task. */
export function nextActions(task: TaskEnd, project?: ProjectNow): NextAction[] {
    if (task.quiet || task.reason === 'aborted') {
        // Stopped on purpose: the person decides what comes next (the footer already says how to carry on).
        return [];
    }
    const out: NextAction[] = [];
    const add = (action: NextAction) => {
        if (out.length < MAX && !out.some((a) => a.id === action.id)) {
            out.push(action);
        }
    };
    const preview = (p: PreviewView) =>
        add({
            id: 'preview',
            label: p.kind === 'url' ? 'Open the preview' : 'Open the page',
            because: p.kind === 'url' ? `Running at ${where(p)}` : `${where(p)} is ready to open`,
            category: 'check',
            action: 'preview',
            preview: p,
        });

    // Not finished: carry on first, whatever else is true.
    if (task.reason === 'budget' || task.reason === 'max_steps') {
        add({ id: 'continue', label: 'Continue', because: whyStopped(task), category: 'build', action: 'continue', prompt: CONTINUE_PROMPT });
        add({ id: 'wrap-up', label: 'Wrap up', because: 'Keeps what works and says what is left', category: 'build', action: 'wrapUp', prompt: WRAP_UP_PROMPT });
        return out;
    }
    if (task.reason === 'error') {
        add({ id: 'retry', label: 'Try again', because: whyStopped(task), category: 'fix', action: 'continue', prompt: CONTINUE_PROMPT });
        if (task.standing?.problem) {
            add({
                id: 'fix',
                label: 'Fix what is still broken',
                because: 'A check was still failing when it stopped',
                category: 'fix',
                prompt: `Fix what is still broken, then carry on: ${task.standing.problem.replace(/\s+/g, ' ').trim().slice(0, 300)}`,
            });
        }
        return out;
    }
    if (task.idle) {
        add({ id: 'continue', label: 'Continue', because: whyStopped(task), category: 'build', action: 'continue', prompt: CONTINUE_PROMPT });
        return out;
    }

    // Finished. A check that failed after the last change comes first, and nothing that celebrates after it.
    const proof = task.proof ?? [];
    const failed = proof.filter((p) => !p.ok && !p.stale);
    if (failed.length) {
        const list = failed.map((p) => `${p.label}${p.detail ? ` (${p.detail})` : ''}`);
        add({
            id: 'fix',
            label: 'Fix what failed',
            because: `${failed.map((p) => p.label).join(' and ')} failed in the last check`,
            category: 'fix',
            prompt: `Fix what failed: ${list.join(', ')}. Then run ${failed.length === 1 ? 'it' : 'them'} again.`,
        });
        if (task.preview) {
            preview(task.preview);
        }
        return out;
    }

    if (task.preview) {
        preview(task.preview);
    }
    const changed = task.files.filter((f) => !f.deleted);
    const commands = task.commands ?? [];
    // Code changed and none of the project's own checks passed after it: offer them, unless this was the test run.
    const checkedNow = proof.some((p) => p.ok && !p.stale && PROJECT_CHECKS.has(p.label));
    if (!task.test && project?.checks && changed.length && codeChanged(changed.map((f) => f.path)) && !checkedNow) {
        const ranBefore = proof.some((p) => p.stale && PROJECT_CHECKS.has(p.label));
        add({
            id: 'test',
            label: 'Run the checks',
            because: ranBefore ? 'The checks ran before the last change' : `${plural(changed.length, 'file')} changed and no check ran after`,
            category: 'check',
            action: 'test',
            prompt: TEST_PROMPT,
        });
    }
    // Only with something to commit now: git says so, and the task did not commit it itself.
    if (task.files.length && project?.git && project.changes === true && !commands.some((c) => COMMITTED.test(c))) {
        add({
            id: 'commit',
            label: 'Commit these changes',
            because: `${plural(task.files.length, 'changed file')} not committed yet`,
            category: 'ship',
            prompt: 'Commit my changes with a clear message',
        });
    }
    // A site the one-step publish handles, with new work in it, not already published by this task.
    if (project?.hostable && changed.length && !commands.some((c) => PUBLISHED.test(c))) {
        add({
            id: 'deploy',
            label: 'Put it online',
            because: 'A site that goes online in one step',
            category: 'ship',
            prompt: 'Deploy this project and give me the live link',
        });
    }
    return out;
}
