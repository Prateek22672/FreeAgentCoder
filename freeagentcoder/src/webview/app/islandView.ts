import type { TurnEndReason } from '../../shared/protocol';
import { agoShort, agoWords, duration, leftShort, leftWords, reliableLeft, soFar } from './taskTime';

/**
 * What Fyx's island in the panel says and offers at each moment of a task (the redesign brief, 17 Dec, Phase 4): no task
 * yet, working, needs your OK, done, paused, stopped and not finished. At rest it is a pill with one short status; open,
 * the task, its step, what it is doing now, the time so far and two things to do at most. Its numbers are the chat's:
 * the plan's steps (never a share made up from the clock) and a time left only where the status line says one too
 * (taskTime.ts). Kept apart from the page so every state is tested (islandView.test.ts); fyxIsland.ts draws it.
 */

export interface IslandFyx {
    installed: boolean;
    running: boolean;
    /** Fyx beside VS Code is on now. */
    beside: boolean;
    /** A public download exists. */
    out: boolean;
}

/**
 * A task that ended without finishing says so (the audit, 16 Dec: a failed or paused task showed "Done"): paused waits
 * for Continue, stopped was the person's own Stop, failed ended on an error or built nothing.
 */
export type Ended = 'paused' | 'stopped' | 'failed';

export type Live =
    | { kind: 'idle' }
    /** `from`: plan steps already done when this part began (a Continue carries the plan on). */
    | { kind: 'working'; done: number; total: number; from?: number; now?: string }
    | { kind: 'waiting' }
    | { kind: 'done' }
    | { kind: 'ended'; why: Ended };

/** How a task ended, as the island says it: nothing for a finished task, otherwise paused, stopped or failed. */
export function endedHow(reason: TurnEndReason, idle?: boolean): Ended | undefined {
    if (reason === 'completed') {
        // It should have built something and did nothing: not "Done" (the chat says "Not finished: nothing was built").
        return idle ? 'failed' : undefined;
    }
    return reason === 'max_steps' || reason === 'budget' ? 'paused' : reason === 'aborted' ? 'stopped' : 'failed';
}

/** A plan's state as the island counts it, with the step being worked on. */
export function liveOf(todos: { status: string; content?: string }[], from?: number): Live {
    const total = todos.length;
    const done = todos.filter((t) => t.status === 'completed').length;
    const now = todos.find((t) => t.status === 'in_progress')?.content;
    return { kind: 'working', done, total, ...(from !== undefined ? { from } : {}), ...(now ? { now } : {}) };
}

export interface IslandState {
    live: Live;
    /** The task's words, short. */
    task: string;
    startedAt: number;
    /** When the last task ended, or 0. */
    endedAt: number;
    /** How the last task ended when it did not finish, for "Stopped 3m ago" in place of "Done 3m ago". */
    lastEnd?: Ended;
    /** Its estimate went past 15 minutes. */
    big: boolean;
    /** What it is doing right now ("Editing src/App.tsx…"). */
    doing?: string;
    /** A pause that picks itself up again at this time. */
    resumeAt?: number;
    /** Continue was pressed here and the task has not started again yet. */
    starting: boolean;
    /** Saying hello as the panel opens. */
    hello: boolean;
    fyx: IslandFyx;
    /** Try Fyx, for someone without it. */
    trial?: IslandTrial;
    now: number;
}

/**
 * Try Fyx, for someone without it (0.7.1, the owner: "an interactive Fyx you can try, and install if you like it"): one
 * small job done at once with no AI (tries.ts), then one word about Fyx on the desktop, asked once.
 */
export interface IslandTrial {
    /** The jobs this folder can try. */
    tries: { label: string; prompt: string }[];
    /** offer: not tried yet. running: a try is under way. invite: it finished. thanks: asked to hear when Fyx is out. */
    stage: 'offer' | 'running' | 'invite' | 'thanks' | 'over';
    /** How long the try took, start to end. */
    took?: number;
    /** They asked to hear when Fyx is out, and it is now: the hello says so, once. */
    toldOut?: boolean;
}

export type IslandActionId = 'continue' | 'resume' | 'showWork' | 'showApproval' | 'showEnd' | 'getFyx' | 'card' | 'try' | 'notify' | 'notNow';

export interface IslandAction {
    id: IslandActionId;
    label: string;
    primary?: boolean;
    disabled?: boolean;
    title?: string;
    /** A try's request, sent as if typed. */
    prompt?: string;
}

export interface IslandView {
    kind: Live['kind'];
    why?: Ended;
    /** Nothing to count yet: the border and the bar run round instead of standing at a share. */
    spin: boolean;
    /** How far, from the plan's steps only: 0 to 100. */
    pct: number;
    /** The pill at rest: one short status, never a bare number. */
    label: string;
    title: string;
    line: string;
    /** Open, with a plan: what it is doing right now, under the step. */
    doing: string;
    /** Open, at work: the time so far, and the time left when there is one worth saying. */
    meta: string;
    progress: boolean;
    actions: IslandAction[];
    /** The pill offers Try Fyx: it says so in Fyx's blue, with a dot. */
    tryOffer: boolean;
}

/** A try's time, as it is: "0.4 s", "12 s", then minutes. */
const tookWords = (ms: number) => (ms < 10_000 ? `${(Math.max(ms, 100) / 1000).toFixed(1)} s` : ms < 60_000 ? `${Math.round(ms / 1000)} s` : duration(ms));

const clock = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
const endWord = (why?: Ended) => (why === 'paused' ? 'Paused' : why === 'stopped' ? 'Stopped' : why === 'failed' ? 'Not finished' : 'Done');

export function islandView(s: IslandState): IslandView {
    const { live, now } = s;
    const busy = live.kind === 'working' || live.kind === 'waiting';
    const took = s.startedAt ? Math.max(0, (busy ? now : s.endedAt || now) - s.startedAt) : 0;
    const plan = live.kind === 'working' && live.total > 0 ? live : undefined;
    const at = plan ? Math.min(plan.done + 1, plan.total) : 0;
    const wrapping = !!plan && plan.done >= plan.total;
    const left = plan && !wrapping ? reliableLeft(took, { done: plan.done, total: plan.total, from: plan.from, big: s.big }) : undefined;
    const why = live.kind === 'ended' ? live.why : undefined;
    const since = s.endedAt ? Math.max(0, now - s.endedAt) : 0;
    const task = s.task || 'Your task';
    const starting = (id: IslandActionId): IslandAction => ({ id, label: 'Starting…', primary: true, disabled: true });
    const getFyx = (): IslandAction[] => [
        // One action without Fyx (30 Nov 2026, the owner: "a Get Fyx button, white with black text, and words that make
        // you want it"): getting it. Trying it beside VS Code is in the Fyx card, one press away.
        ...(!s.fyx.installed && s.fyx.out ? [{ id: 'getFyx' as const, label: 'Get Fyx for your desktop', primary: true }] : []),
        { id: 'card', label: s.fyx.installed ? 'Open Fyx card' : 'What is Fyx?' },
    ];

    let label: string;
    let title = task;
    let line: string;
    let doing = '';
    let meta = '';
    let actions: IslandAction[];
    switch (live.kind) {
        case 'working':
            label = plan ? (wrapping ? 'Wrapping up' : left !== undefined ? `${at}/${plan.total} · ${leftShort(left)}` : `Step ${at} of ${plan.total}`) : 'Working';
            line = plan ? (wrapping ? 'Every step is done: wrapping up.' : `Step ${at} of ${plan.total}${plan.now ? `: ${plan.now}` : ''}`) : s.doing || 'Getting started…';
            doing = plan ? (s.doing ?? '') : '';
            meta = [soFar(took), left !== undefined ? leftWords(left) : ''].filter(Boolean).join(' · ');
            actions = [{ id: 'showWork', label: 'Show in chat' }];
            break;
        case 'waiting':
            label = 'Needs your OK';
            title = 'Your OK is needed';
            line = `${s.task ? `${s.task}: ` : ''}answer it in the chat to carry on.`;
            actions = [{ id: 'showApproval', label: 'Show me', primary: true }];
            break;
        case 'done':
            label = 'Done';
            line = `Done in ${duration(took)}. See it in the chat.`;
            actions = [{ id: 'showEnd', label: 'Show in chat' }];
            break;
        case 'ended':
            label = endWord(why);
            if (why === 'paused') {
                line = s.resumeAt
                    ? `Paused after ${duration(took)}. It picks up again by itself at ${clock(s.resumeAt)}.`
                    : `Paused after ${duration(took)}. Continue picks it up where it stopped.`;
                actions = [
                    s.starting ? starting(s.resumeAt ? 'resume' : 'continue') : s.resumeAt ? { id: 'resume', label: 'Continue now', primary: true } : { id: 'continue', label: 'Continue', primary: true },
                    { id: 'showEnd', label: 'Show in chat' },
                ];
            } else if (why === 'stopped') {
                line = 'Stopped, as you asked. Nothing more runs.';
                actions = [{ id: 'showEnd', label: 'Show in chat' }];
            } else {
                line = 'It did not finish. The chat says why; Try again carries on from there.';
                actions = [s.starting ? starting('continue') : { id: 'continue', label: 'Try again', primary: true, title: 'Carry on from where it stopped' }, { id: 'showEnd', label: 'See why' }];
            }
            break;
        default:
            // Nothing running: when the last task ended and how, or who Fyx is.
            label = s.endedAt ? (s.lastEnd === 'failed' ? 'Not finished' : `${endWord(s.lastEnd)} ${agoShort(since)}`) : 'No task yet';
            if (!s.endedAt) {
                title = 'Fyx';
            }
            line = s.endedAt
                ? s.lastEnd === 'paused'
                    ? `Paused ${agoWords(since)}. Continue it in the chat.`
                    : s.lastEnd === 'failed'
                      ? `Did not finish, ${agoWords(since)}. The chat says why.`
                      : `${s.lastEnd === 'stopped' ? 'Stopped' : 'Finished'} ${agoWords(since)}. Start the next one any time.`
                : s.fyx.installed
                  ? 'Your teammate on this desktop: ask anything, or start a task.'
                  : s.fyx.out
                    ? 'Get Fyx for your desktop with ease: your task, timers and music in one island. Free.'
                    : 'Start a task in the chat: I follow its steps here.';
            actions = getFyx();
    }
    // Try Fyx: offered on a fresh page to someone without Fyx, until one is tried; after it, one word about Fyx.
    const trial = !s.fyx.installed ? s.trial : undefined;
    const tryOffer = !!trial && trial.stage === 'offer' && trial.tries.length > 0 && live.kind === 'idle' && !s.endedAt;
    const tries = (): IslandAction[] => (trial?.tries ?? []).map((t) => ({ id: 'try', label: t.label, prompt: t.prompt }));
    const tryLine = 'I do small jobs right here, at once: no AI, no tokens. Try one.';
    if (trial && (live.kind === 'done' || live.kind === 'idle')) {
        if (trial.stage === 'invite') {
            title = `Done in ${tookWords(trial.took ?? 0)}, with no AI`;
            line = `The answer is in the chat. On your desktop, Fyx does jobs like this in every app. ${s.fyx.out ? 'Free, one click to install.' : 'Free, coming soon.'}`;
            actions = [s.fyx.out ? { id: 'getFyx', label: 'Get Fyx for your desktop', primary: true } : { id: 'notify', label: 'Tell me when it’s out', primary: true }, { id: 'notNow', label: 'Not now' }];
        } else if (trial.stage === 'thanks') {
            title = 'Got it';
            line = 'I’ll say so right here the day Fyx is out.';
            actions = [{ id: 'card', label: 'What is Fyx?' }];
        }
    }
    if (tryOffer) {
        label = 'Try Fyx';
        title = 'Hi, I’m Fyx';
        line = tryLine;
        actions = tries();
    }
    if (s.hello) {
        title = 'Hi, I’m Fyx';
        line =
            s.fyx.installed && s.fyx.running
                ? 'I’m on your desktop too. Start a task and step away: I’ll keep you posted.'
                : s.trial?.toldOut && s.fyx.out && !s.fyx.installed
                  ? 'Fyx is out, as you asked to hear. Get it for your desktop: free, one click.'
                  : tryOffer
                    ? tryLine
                    : 'Not an ordinary assistant. I follow your tasks, on your screen, never in your stream.';
        doing = '';
        actions = tryOffer && !(s.trial?.toldOut && s.fyx.out) ? tries() : getFyx();
    }
    return {
        kind: live.kind,
        ...(why ? { why } : {}),
        spin: live.kind === 'working' && !plan,
        pct: live.kind === 'done' ? 100 : plan ? Math.max(6, Math.round((plan.done / plan.total) * 100)) : 0,
        label,
        title,
        line,
        doing,
        meta,
        progress: live.kind === 'working' && !s.hello,
        actions,
        tryOffer,
    };
}
