'use strict';

/**
 * What the card says when the laptop opens: a greeting, what was finished since yesterday, a task left paused, the
 * projects with work not yet committed, and the person's own to-dos. Built from FreeAgentCoder's snapshot
 * (~/.freeagentcoder/today.json, written by the extension), the to-do list and git, all on this computer.
 */

const DAY = 24 * 60 * 60 * 1000;
/** Outcomes that mean a task stopped before it was done, and is worth picking up. */
const UNFINISHED = new Set(['budget', 'max_steps', 'error']);

function greeting(now) {
    const hour = new Date(now).getHours();
    return hour < 5 ? 'Working late' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

/** "Maya™" from git becomes "Maya"; nothing usable gives no name. */
function firstName(name) {
    const first = String(name || '').replace(/[^\p{L}\p{N}\s'-]/gu, '').trim().split(/\s+/)[0];
    return first || '';
}

function startOfDay(now) {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
}

function when(at, now) {
    const time = new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (at >= startOfDay(now)) {
        return `today ${time}`;
    }
    if (at >= startOfDay(now) - DAY) {
        return `yesterday ${time}`;
    }
    return new Date(at).toLocaleDateString([], { weekday: 'long' });
}

function plural(n, one, many) {
    return `${n} ${n === 1 ? one : many}`;
}

/** A list of names as people say it: "A", "A and B", "A, B and C". */
function names(list) {
    return list.length <= 1 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

/**
 * To-dos finished on each of the last seven days, today last, counted from each one's own doneAt. Nothing is made up: a day
 * with none finished is 0, and with no finished to-do in the week at all the total is 0 (the tile then says so, or hides).
 * streak is the run of days with something finished, counted back from today (or from yesterday while today has none yet).
 */
function weekDone(todos, now) {
    const list = Array.isArray(todos) ? todos : [];
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const days = [];
    for (let back = 6; back >= 0; back--) {
        const from = new Date(start);
        from.setDate(from.getDate() - back);
        const to = new Date(from);
        to.setDate(to.getDate() + 1);
        const done = list.filter((t) => t && t.done && Number.isFinite(t.doneAt) && t.doneAt >= from.getTime() && t.doneAt < to.getTime()).length;
        days.push({ at: from.getTime(), day: from.toLocaleDateString('en-US', { weekday: 'short' }), done, today: back === 0 });
    }
    const total = days.reduce((sum, d) => sum + d.done, 0);
    let streak = 0;
    for (let i = days[6].done ? 6 : 5; i >= 0 && days[i].done; i--) {
        streak++;
    }
    return { days, total, best: Math.max(0, ...days.map((d) => d.done)), streak };
}

/**
 * @param {{ snapshot?: any, todos?: any[], git?: { folder: string, branch?: string, changes: number }[], user?: string, call?: string, now: number }} input
 *   call: what the person asked to be called (Boss, Sir, their name...), used in the greeting.
 */
function buildToday({ snapshot, todos = [], git = [], user, call, now }) {
    const tasks = Array.isArray(snapshot?.tasks) ? snapshot.tasks.filter((t) => t && typeof t.prompt === 'string' && typeof t.at === 'number') : [];
    const since = startOfDay(now) - DAY;
    // Chores Fyx did (a zip, a git status) are not "work"; the tasks are.
    const real = tasks.filter((t) => !String(t.kind || '').startsWith('fyx:'));
    const finished = real.filter((t) => t.outcome === 'completed' && t.at >= since);
    const paused = real.find((t) => UNFINISHED.has(t.outcome) && now - t.at < 3 * DAY && !real.some((later) => later.at > t.at && later.folder === t.folder && later.outcome === 'completed'));
    const projects = Array.isArray(snapshot?.projects) ? snapshot.projects.slice(0, 3) : [];

    const touched = [...new Set(finished.map((t) => t.project))];
    const summary = finished.length
        ? `You finished ${plural(finished.length, 'task', 'tasks')} since yesterday in ${names(touched.slice(0, 3))}${touched.length > 3 ? ' and more' : ''}.`
        : paused
          ? 'One task is waiting for you to pick it up.'
          : 'A fresh start. What are we making today?';

    const open = todos.filter((t) => !t.done);
    const doneToday = todos.filter((t) => t.done && (t.doneAt || 0) >= startOfDay(now));
    // What to do now: the one the person chose, else the first that is not already with FreeAgentCoder.
    const focus = open.find((t) => t.pinned) || open.find((t) => t.agent !== 'working') || null;
    const name = (typeof call === 'string' && call.trim()) || firstName(user);
    return {
        greeting: name ? `${greeting(now)}, ${name}` : greeting(now),
        date: new Date(now).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }),
        summary,
        pickUp: paused ? { prompt: paused.prompt, project: paused.project, folder: paused.folder, when: when(paused.at, now) } : null,
        finished: finished.slice(0, 3).map((t) => ({ prompt: t.prompt, project: t.project, when: when(t.at, now) })),
        projects: projects.map((p) => {
            const g = git.find((x) => x.folder === p.folder);
            return {
                name: p.name,
                folder: p.folder,
                branch: g?.branch || '',
                changes: g?.changes || 0,
                note: g ? (g.changes ? `${plural(g.changes, 'change', 'changes')} not committed` : 'all committed') : '',
            };
        }),
        todos: [...open, ...doneToday],
        focus,
        // dueToday: what is really for today (12 Dec audit, finding 20: the morning hello counted next week's to-dos as today's).
        counts: { open: open.length, doneToday: doneToday.length, dueToday: open.filter((t) => Number(t.dueAt) > 0 && Number(t.dueAt) < startOfDay(now) + DAY).length },
        week: weekDone(todos, now),
    };
}

/**
 * To-dos handed to FreeAgentCoder with "Do it": settled from the extension's own record of finished work
 * (today.json), so the card ticks one off by itself the moment the agent finishes it, or says it stopped.
 * Returns the to-dos and the ones that changed.
 */
function settleAgentTodos(todos, tasks) {
    const key = (s) => String(s || '').trim().toLowerCase().slice(0, 200);
    const changed = [];
    const next = todos.map((t) => {
        if (t.agent !== 'working' || !t.sentAt) {
            return t;
        }
        const run = (Array.isArray(tasks) ? tasks : [])
            .filter((k) => k && typeof k.at === 'number' && k.at >= t.sentAt - 5000 && key(k.prompt) === key(t.prompt || t.text))
            .sort((a, b) => b.at - a.at)[0];
        if (!run) {
            return t;
        }
        const settled = run.outcome === 'completed' ? { ...t, agent: 'done', done: true, doneAt: run.at } : { ...t, agent: 'stopped', stoppedAt: run.at };
        changed.push(settled);
        return settled;
    });
    return { todos: next, changed };
}

module.exports = { buildToday, firstName, names, settleAgentTodos, weekDone };
