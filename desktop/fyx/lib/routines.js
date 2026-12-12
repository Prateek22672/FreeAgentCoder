'use strict';

/*
 * Routines and shortcuts (12 Dec 2026, the owner: Fyx "should learn and create shortcuts ... find routine tasks or works and
 * suggest shortcut enable or not", and be "powerful and not powerful to destroy anyone or misuse").
 *
 * What it learns from: only what the person asked Fyx to do and Fyx did (by its own rules, or steps the AI planned that are
 * all of the safe kinds below), kept as what was done ("the Spotify app"), not the words. Not their screen, not their mail,
 * not what they type elsewhere. All of it stays in one file on this computer.
 *
 * What it finds: things done together. When the same two to five requests come within 20 minutes of each other on three
 * different days, at about the same time, Fyx offers to make them one shortcut, once. "No" rests that idea for 30 days and
 * "Never" for good. A shortcut runs only when the person says its name or presses it, or presses Run on the one-tap card
 * Fyx shows near its usual time.
 *
 * The boundary, in code: a shortcut can only open apps, sites, folders and projects, start a timer, and play or pause music.
 * It can never send, delete, buy, submit, sign in, type, or run commands, because those request kinds are never recorded.
 */

/** What may become part of a shortcut: things that open or play, and are undone by closing them. */
const SAFE = new Set(['open_app', 'open_url', 'open_folder', 'open_project', 'timer', 'media', 'volume']);

const DAY = 24 * 3600 * 1000;
const KEEP_DAYS = 28;
const TOGETHER_MS = 20 * 60 * 1000;
const MIN_DAYS = 3;
const MAX_SEEN = 600;
const NO_REST = 30 * DAY;
const OFFER_EARLY_MS = 45 * 60 * 1000;
const OFFER_LATE_MS = 75 * 60 * 1000;

const norm = (line) => String(line || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const dayKey = (at) => new Date(at).toDateString();
const minuteOfDay = (at) => new Date(at).getHours() * 60 + new Date(at).getMinutes();

/** Whether a carried-out plan may be learned from: Fyx's own rules, safe kinds only, nothing that failed. */
function learnable(plan, results = []) {
    const actions = Array.isArray(plan?.actions) ? plan.actions : [];
    return actions.length > 0 && actions.every((a) => a && SAFE.has(a.type)) && !results.some((r) => r && r.ok === false);
}

/** What a request is called on a card: "Open Spotify" from "open spotify please". */
function labelOf(line) {
    const t = String(line || '').trim().replace(/\s*(please|pls|now|for me)[.!?]*$/i, '').replace(/[.!?]+$/, '');
    return t ? t[0].toUpperCase() + t.slice(1) : '';
}

/** A name for a shortcut, from when it is used and what is in it. */
function nameFor(minute, lines) {
    const all = lines.join(' ').toLowerCase();
    if (/\b(code|vs ?code|project|localhost|github|terminal)\b/.test(all)) {
        return 'Start work';
    }
    if (/\b(class|lecture|classroom|lms|moodle|notes)\b/.test(all)) {
        return 'Study time';
    }
    if (minute < 12 * 60) {
        return 'Start my day';
    }
    return minute < 17 * 60 ? 'Afternoon setup' : 'Evening setup';
}

/**
 * What was done, as one key, so the same habit said in other words is the same thing (audit 14, 12 Dec: "open spotify",
 * "launch Spotify app" and "start spotify please" on five mornings were five different requests). Empty when the action
 * names nothing (then the words are the key, as before). Timers keep their length; music only "play"; volume only a level.
 */
function actionKey(a) {
    if (!a || !SAFE.has(a.type)) {
        return '';
    }
    switch (a.type) {
        case 'open_app':
            return a.name ? `app:${norm(a.name).replace(/ (app|application)$/, '')}` : '';
        case 'open_url': {
            try {
                const u = new URL(a.url);
                return `url:${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/$/, '')}${u.search}`.toLowerCase();
            } catch {
                return '';
            }
        }
        case 'open_folder':
            return a.place ? `folder:${norm(a.place)}` : a.project?.path ? `folder:${String(a.project.path).toLowerCase()}` : '';
        case 'open_project':
            return a.project?.path ? `project:${String(a.project.path).toLowerCase()}` : a.project?.name ? `project:${norm(a.project.name)}` : '';
        case 'timer':
            return a.do === 'start' && a.seconds > 0 ? `timer:${Math.round(a.seconds)}` : '';
        case 'media':
            return a.do === 'play' ? 'media:play' : '';
        case 'volume':
            return Number.isFinite(a.level) ? `volume:${a.level}` : '';
        default:
            return '';
    }
}

/** The words for one action on a card: "Open Spotify", "Open youtube.com", "25-minute timer". */
function actionLabel(a) {
    switch (a.type) {
        case 'open_app':
            return `Open ${String(a.name).replace(/\b\w/g, (c) => c.toUpperCase())}`;
        case 'open_url': {
            try {
                const u = new URL(a.url);
                return `Open ${u.hostname.replace(/^www\./, '')}${u.pathname.length > 1 ? u.pathname.replace(/\/$/, '') : ''}`;
            } catch {
                return 'Open the page';
            }
        }
        case 'open_folder':
            return a.place ? `Open ${a.place}` : `Open ${a.project?.name || 'the folder'}`;
        case 'open_project':
            return `Open ${a.project?.name || 'the project'}`;
        case 'timer':
            return `${Math.round(a.seconds / 60)}-minute timer`;
        case 'media':
            return 'Play music';
        case 'volume':
            return `Volume ${a.level}%`;
        default:
            return '';
    }
}

/** "9 AM", "around 6:30 PM". */
function clockOf(minute) {
    const h = Math.floor(minute / 60) % 24;
    const m = minute % 60;
    const half = Math.round(m / 15) * 15;
    const hh = half === 60 ? h + 1 : h;
    const mm = half === 60 ? 0 : half;
    const twelve = hh % 12 === 0 ? 12 : hh % 12;
    return `${twelve}${mm ? `:${String(mm).padStart(2, '0')}` : ''} ${hh % 24 < 12 ? 'AM' : 'PM'}`;
}

/** Each day's runs of requests made within TOGETHER_MS of the one before. */
function sessionsOf(seen) {
    const out = [];
    let cur = null;
    for (const s of [...seen].sort((a, b) => a.at - b.at)) {
        if (!cur || s.at - cur.last > TOGETHER_MS || dayKey(s.at) !== cur.day) {
            cur = { day: dayKey(s.at), start: s.at, last: s.at, keys: new Map() };
            out.push(cur);
        }
        cur.last = s.at;
        if (!cur.keys.has(s.k)) {
            cur.keys.set(s.k, s);
        }
    }
    return out;
}

/**
 * The routine most worth offering: the largest set of two to five requests done together on at least MIN_DAYS different
 * days, then the one seen on most days. Its usual time is the middle of the times it started.
 * @returns {{ key: string, lines: string[], days: number, minute: number, weekdays: boolean } | null}
 */
function findRoutine(seen, skip = () => false) {
    const sessions = sessionsOf(seen).filter((s) => s.keys.size >= 2);
    const candidates = new Map();
    const add = (keys) => {
        const set = [...new Set(keys)].sort();
        if (set.length >= 2 && set.length <= 5) {
            candidates.set(set.join('|'), set);
        }
    };
    sessions.forEach((s, i) => {
        add([...s.keys.keys()]);
        // What two days had in common, so a routine is found even when one day had an extra request in it.
        sessions.slice(i + 1).forEach((o) => add([...s.keys.keys()].filter((k) => o.keys.has(k))));
    });
    let best = null;
    for (const [key, set] of candidates) {
        if (skip(key)) {
            continue;
        }
        const hits = sessions.filter((s) => set.every((k) => s.keys.has(k)));
        const days = new Set(hits.map((s) => s.day));
        if (days.size < MIN_DAYS) {
            continue;
        }
        const better = !best || set.length > best.lines.length || (set.length === best.lines.length && days.size > best.days);
        if (better) {
            const starts = hits.map((s) => minuteOfDay(s.start)).sort((a, b) => a - b);
            const minute = starts[Math.floor(starts.length / 2)];
            const seenOf = set.map((k) => hits.find((s) => s.keys.has(k)).keys.get(k));
            const lines = seenOf.map((s) => s.line);
            // What was done, run again as it is by a shortcut (null: the words are planned again, as before).
            const acts = seenOf.map((s) => (s.act && SAFE.has(s.act.type) ? s.act : null));
            const weekdays = hits.every((s) => ![0, 6].includes(new Date(s.start).getDay()));
            best = { key, lines, acts, days: days.size, minute, weekdays };
        }
    }
    return best;
}

/**
 * @param {{ load: () => any, save: (data: object) => void, now?: () => number, id?: () => string }} io
 */
function createRoutines({ load, save, now = Date.now, id = () => Math.random().toString(36).slice(2, 10) }) {
    const read = () => {
        const d = load() || {};
        return {
            seen: Array.isArray(d.seen) ? d.seen : [],
            shortcuts: Array.isArray(d.shortcuts) ? d.shortcuts : [],
            no: d.no && typeof d.no === 'object' ? d.no : {},
            ran: d.ran && typeof d.ran === 'object' ? d.ran : {},
        };
    };
    const write = (d) => save(d);
    const taken = (d) => new Set(d.shortcuts.map((s) => s.key));

    return {
        /** A request Fyx carried out. Kept only when it is learnable (see SAFE). */
        note(line, plan, results) {
            if (!learnable(plan, results)) {
                return false;
            }
            const words = norm(line);
            // One entry per thing done, keyed by what was done; an action that names nothing is keyed by the words.
            const entries = [];
            for (const a of plan.actions) {
                const k = actionKey(a);
                if (k) {
                    entries.push({ k, line: actionLabel(a) || String(line).trim().slice(0, 120), act: a });
                } else if (words && words.length <= 80 && !entries.some((e) => e.k === words)) {
                    entries.push({ k: words, line: String(line).trim().slice(0, 120) });
                }
            }
            if (!entries.length) {
                return false;
            }
            const d = read();
            const t = now();
            d.seen = [...d.seen.filter((s) => t - s.at < KEEP_DAYS * DAY), ...entries.map((e) => ({ ...e, at: t }))].slice(-MAX_SEEN);
            write(d);
            return true;
        },

        /** The one routine to offer now, or null. Never one already a shortcut, nor one said no to. */
        suggestion() {
            const d = read();
            const t = now();
            const mine = taken(d);
            const r = findRoutine(d.seen, (key) => mine.has(key) || (d.no[key] && (d.no[key] === 'never' || d.no[key] > t)));
            if (!r) {
                return null;
            }
            return {
                id: `routine:${r.key}`,
                key: r.key,
                name: nameFor(r.minute, r.lines),
                lines: r.lines,
                labels: r.lines.map(labelOf),
                minute: r.minute,
                when: `${r.weekdays ? 'weekdays' : 'most days'} around ${clockOf(r.minute)}`,
                days: r.days,
            };
        },

        /** Yes makes the shortcut; "no" rests the idea for 30 days; "never" for good. */
        answer(key, what, name) {
            const d = read();
            const r = findRoutine(d.seen, (k) => k !== key);
            if (what === 'yes' && r) {
                const clean = String(name || '').replace(/[^\w '&-]/g, '').trim().slice(0, 30) || nameFor(r.minute, r.lines);
                const sc = { id: id(), key, name: clean, lines: r.lines, acts: r.acts, minute: r.minute, weekdays: r.weekdays, at: now() };
                d.shortcuts = [...d.shortcuts.filter((s) => s.key !== key), sc].slice(-20);
                write(d);
                return sc;
            }
            d.no[key] = what === 'never' ? 'never' : now() + NO_REST;
            write(d);
            return null;
        },

        shortcuts() {
            return read().shortcuts;
        },

        remove(shortcutId) {
            const d = read();
            const before = d.shortcuts.length;
            d.shortcuts = d.shortcuts.filter((s) => s.id !== shortcutId);
            write(d);
            return d.shortcuts.length < before;
        },

        /** A shortcut said by name: "start work", "run start work", "start my day please". */
        match(line) {
            const said = norm(line).replace(/^(run|do|start|open) (my |the )?(shortcut )?/, '').replace(/ (please|now|shortcut)$/, '');
            const whole = norm(line);
            return read().shortcuts.find((s) => [said, whole].includes(norm(s.name))) || null;
        },

        /** The shortcut whose time it is now (from 45 min before to 75 min after its usual time), not yet run or waved off today. */
        due() {
            const d = read();
            const t = now();
            const today = dayKey(t);
            const m = minuteOfDay(t);
            const weekend = [0, 6].includes(new Date(t).getDay());
            return d.shortcuts.find((s) => (!s.weekdays || !weekend) && d.ran[s.id] !== today && m >= s.minute - OFFER_EARLY_MS / 60000 && m <= s.minute + OFFER_LATE_MS / 60000) || null;
        },

        /** Run or "Not today": either way its card is done for the day. */
        doneToday(shortcutId) {
            const d = read();
            d.ran[shortcutId] = dayKey(now());
            write(d);
        },

        /** Everything it learned from, gone (the person's "forget my routines"). Shortcuts they made stay. */
        forget() {
            const d = read();
            write({ ...d, seen: [], no: {} });
        },

        /** For the person: how many requests it holds and since when. */
        summary() {
            const d = read();
            return { requests: d.seen.length, since: d.seen.length ? d.seen[0].at : 0, shortcuts: d.shortcuts.length };
        },
    };
}

module.exports = { createRoutines, findRoutine, learnable, labelOf, nameFor, clockOf, actionKey, actionLabel, SAFE };
