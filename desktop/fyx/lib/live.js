'use strict';

/**
 * FreeAgentCoder's agent, followed from the desktop: each VS Code window writes what its agent is doing to
 * ~/.freeagentcoder/live/<window>.json (freeagentcoder/src/fyx/live.ts). Fyx shows it while the person is in another
 * app, and only when it is useful: an answer it waits for, a result that came in while they were away, or a long task
 * still going (as a slim pill). Never for a quick task, never the moment they glance away, never over a full-screen
 * window, never for what they closed.
 */

const fs = require('node:fs');
const path = require('node:path');

const ENDED = new Set(['done', 'failed', 'stopped', 'paused']);
/** Away this long before anything shows: a glance at the browser is not leaving. */
const AWAY_MS = 8000;
/** A task under this is over before following it would help. */
const LONG_MS = 45_000;
/** A result that came in while away stays up this long. */
const RESULT_MS = 5 * 60_000;
/**
 * Fyx beside VS Code (the pill a person tries without installing Fyx) follows sooner: it is there to be seen, and a
 * person who switched to the browser to check their app should find it there (the owner, 22 Nov: "I cannot see anything").
 */
const COMPANION_AWAY_MS = 2500;
const COMPANION_LONG_MS = 5000;

/** The windows' statuses still worth reading: a running task heard from in the last 90 seconds, a window at rest in the last three minutes. */
function readLive(dir, now = Date.now()) {
    let names = [];
    try {
        names = fs.readdirSync(dir).filter((n) => n.endsWith('.json'));
    } catch {
        return [];
    }
    const out = [];
    for (const name of names) {
        try {
            const s = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
            if (!s || s.v !== 1 || typeof s.window !== 'string' || !Number.isFinite(s.at)) {
                continue;
            }
            const running = s.state === 'working' || s.state === 'waiting';
            if (now - s.at <= (running ? 90_000 : 3 * 60_000)) {
                out.push(s);
            }
        } catch {
            // Half written or gone: read again in a moment.
        }
    }
    return out;
}

const taskKey = (s) => `${s.window}:${s.startedAt || 0}`;

/**
 * What to show, if anything: { status, view: 'card' | 'pill', key }. mode is the person's choice: 'always', 'needs'
 * (only when it needs them or a result came in) or 'never'.
 */
function pickAgent(lives, { now = Date.now(), mode = 'always', dismissed = new Set(), fullscreen = false, awayMs = AWAY_MS, longMs = LONG_MS } = {}) {
    if (mode === 'never' || fullscreen || !lives.length) {
        return null;
    }
    // In VS Code (any of its windows in front), or only just left it: nothing to add.
    if (lives.some((s) => s.focused)) {
        return null;
    }
    const left = Math.max(...lives.map((s) => s.focusedAt || 0));
    if (now - left < awayMs) {
        return null;
    }
    const open = lives.filter((s) => s.task && !dismissed.has(taskKey(s)));
    const newest = (list, field) => list.sort((a, b) => (b[field] || 0) - (a[field] || 0))[0];
    const waiting = newest(open.filter((s) => s.state === 'waiting' && s.approval), 'at');
    if (waiting) {
        return { status: waiting, view: 'card', key: taskKey(waiting) };
    }
    // Finished, paused or stopped while they were away (what ended before they left, they saw).
    const ended = newest(open.filter((s) => ENDED.has(s.state) && s.endedAt > left && now - s.endedAt < RESULT_MS), 'endedAt');
    if (ended) {
        return { status: ended, view: 'card', key: taskKey(ended) };
    }
    if (mode === 'needs') {
        return null;
    }
    const working = newest(open.filter((s) => s.state === 'working' && (now - (s.startedAt || now) >= longMs || (s.estimate?.low || 0) >= 1)), 'startedAt');
    return working ? { status: working, view: 'pill', key: taskKey(working) } : null;
}

/**
 * What the widget and the floating button show, wherever the person is: the OK it waits on, the task it is on, or what
 * ended in the last ten minutes. Nothing made up: no task, no status.
 */
function currentTask(lives, now = Date.now()) {
    const open = lives.filter((s) => s.task);
    const newest = (list, field) => list.slice().sort((a, b) => (b[field] || 0) - (a[field] || 0))[0];
    const status = newest(open.filter((s) => s.state === 'waiting' && s.approval), 'at')
        || newest(open.filter((s) => s.state === 'working'), 'startedAt')
        || newest(open.filter((s) => ENDED.has(s.state) && now - (s.endedAt || 0) < 10 * 60_000), 'endedAt');
    const front = lastWindow(lives);
    const recent = lives.flatMap((s) => (s.recent || []).map((r) => ({ ...r, project: s.project }))).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 3);
    return { connected: lives.length > 0, status: status || null, key: status ? taskKey(status) : '', project: front?.project, folder: front?.folder, recent };
}

/** The window to send work to: the one the person used last. */
function lastWindow(lives) {
    return lives.slice().sort((a, b) => (b.focusedAt || 0) - (a.focusedAt || 0))[0];
}

module.exports = { readLive, pickAgent, currentTask, lastWindow, taskKey, AWAY_MS, LONG_MS, RESULT_MS, COMPANION_AWAY_MS, COMPANION_LONG_MS };
