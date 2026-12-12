'use strict';

/**
 * The two notebooks Fyx keeps for the person, both on this computer and both fully visible to them:
 *   for-you   - things Fyx jotted down so the person does not have to: a deadline from a mail, a reply it drafted, a coding
 *               task the agent finished;
 *   about-you - what Fyx has learned about the person's habits, only from real usage counts and never guessed.
 * The person can read, change and remove every note. Nothing here calls a model or the network.
 *
 * Two parts, both pure:
 *   createNotes(file, io)  the store, with injected file functions like dismissed.js, so it is tested without a disk;
 *   deriveForYou / deriveAboutYou  turn what Fyx already knows (mails, jobs, agent runs, usage counts) into candidate notes.
 *     The caller hands them to notes.sync(kind, candidates); the store decides what is new.
 *
 * A note the person removes leaves only its key behind (a "tombstone"), so the same thing is never written down again.
 */
const { normalizeUsage, usageReady, TILES } = require('./tileOrder');

const KINDS = Object.freeze(['for-you', 'about-you']);
const SOURCES = Object.freeze(['you', 'mail', 'agent', 'habit', 'fyx']);

const TEXT_MAX = 200;
const KEY_MAX = 120;
const KEY_PATTERN = /^[A-Za-z0-9:_.\-]+$/;
const ID_PATTERN = /^[A-Za-z0-9_\-]{1,40}$/;
// Sixty a kind is plenty to read; more would turn a helper into a pile.
const PER_KIND_MAX = 60;
// An old tombstone is for a thing that is long gone from its source, so the oldest can fall off.
const GONE_MAX = 500;

const HOUR = 60 * 60 * 1000;
const FOR_YOU_MAX = 12;
const ABOUT_YOU_MAX = 5;
const TITLE_MAX = 80;
const FROM_MAX = 60;

const validKey = (key) => typeof key === 'string' && key.length > 0 && key.length <= KEY_MAX && KEY_PATTERN.test(key);

/** Spaces tidied: no line breaks or odd control characters, one space between words, nothing at the ends. */
const tidy = (text) => (typeof text === 'string'
    // eslint-disable-next-line no-control-regex
    ? text.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
    : '');

/**
 * Too long text is cut where a word ends, never in the middle of one, and nothing (no dots) is added: a note that ends in a
 * half word looks broken, and "..." would pretend there is more to read. Only one word longer than the limit is cut inside it,
 * because there is no other place to cut.
 */
function cutAtWord(text, max) {
    if (text.length <= max) {
        return text;
    }
    // One character more than fits, to see whether the cut already falls between two words.
    const head = text.slice(0, max + 1);
    if (head[max] === ' ') {
        return head.slice(0, max).trimEnd();
    }
    const space = head.lastIndexOf(' ');
    return space > 0 ? head.slice(0, space).trimEnd() : text.slice(0, max);
}

const cleanText = (text) => cutAtWord(tidy(text), TEXT_MAX);

const finiteOr = (n, fallback) => (Number.isFinite(n) ? n : fallback);

/** A note as read from disk, or null when it is not one. A bad key costs the note only its key, not its words. */
function readNote(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return null;
    }
    const text = cleanText(raw.text);
    if (!KINDS.includes(raw.kind) || !SOURCES.includes(raw.source) || typeof raw.id !== 'string' || !ID_PATTERN.test(raw.id) || !text) {
        return null;
    }
    const note = { id: raw.id, kind: raw.kind, text, source: raw.source, key: validKey(raw.key) ? raw.key : '', at: Number.isFinite(raw.at) && raw.at > 0 ? raw.at : 0 };
    if (raw.edited === true) {
        note.edited = true;
    }
    return note;
}

/** The oldest note of a kind goes: first the ones Fyx wrote, and only then the person's own. Returns what was dropped. */
function evictOne(notes, kind) {
    const byAge = notes.filter((n) => n.kind === kind).sort((a, b) => a.at - b.at);
    const victim = byAge.find((n) => n.source !== 'you') || byAge[0];
    notes.splice(notes.indexOf(victim), 1);
    return victim;
}

/** Whatever was on disk, read as { notes, gone }: broken notes are dropped, good ones kept, and the caps hold from the start. */
function normalise(raw) {
    const body = raw && typeof raw === 'object' ? raw : {};
    const notes = [];
    const ids = new Set();
    const keys = new Set();
    for (const entry of Array.isArray(body.notes) ? body.notes : []) {
        const note = readNote(entry);
        if (!note || ids.has(note.id) || (note.key && keys.has(note.key))) {
            continue;
        }
        ids.add(note.id);
        if (note.key) {
            keys.add(note.key);
        }
        notes.push(note);
    }
    for (const kind of KINDS) {
        while (notes.filter((n) => n.kind === kind).length > PER_KIND_MAX) {
            evictOne(notes, kind);
        }
    }
    const gone = [];
    for (const key of Array.isArray(body.gone) ? body.gone : []) {
        if (validKey(key) && !gone.includes(key)) {
            gone.push(key);
        }
    }
    return { notes, gone: gone.slice(-GONE_MAX) };
}

/**
 * @param {string} file where the notes are kept
 * @param {{ read?: (file: string) => any, write?: (file: string, value: any) => void, now?: () => number }} io
 */
function createNotes(file, io = {}) {
    const read = io.read || (() => undefined);
    const write = io.write || (() => {});
    const now = io.now || Date.now;
    let state = null;
    let counter = 0;

    const load = () => {
        if (!state) {
            let raw;
            try {
                raw = read(file);
            } catch {
                // A file that cannot be read is the same as no notes yet; the person's helper must still start.
                raw = undefined;
            }
            state = normalise(raw);
        }
        return state;
    };
    // The caller gets copies only, and so does the file function, so nothing outside can change what is held here.
    const save = () => {
        const s = load();
        try {
            write(file, { v: 1, notes: s.notes.map((n) => ({ ...n })), gone: s.gone.slice() });
        } catch {
            // A full disk must not crash the app that jots the notes; they stay in memory and the next change tries again.
        }
    };
    const newId = (s, at) => {
        let id;
        do {
            // The time in base 36 plus a counter, so two notes added in the same millisecond still differ.
            id = `n${Math.max(0, Math.floor(at)).toString(36)}-${(counter += 1).toString(36)}`;
        } while (s.notes.some((n) => n.id === id));
        return id;
    };

    /** Adds one note in memory (no write) and returns it, or null when a rule refuses it. */
    const put = (input) => {
        const { kind, text, source = 'fyx', key } = input || {};
        if (!KINDS.includes(kind) || !SOURCES.includes(source)) {
            return null;
        }
        const clean = cleanText(text);
        if (!clean) {
            return null;
        }
        // A key that is given but wrong refuses the note: a cut or fixed key could match another note's key.
        if (key != null && !validKey(key)) {
            return null;
        }
        const s = load();
        if (key != null && (s.gone.includes(key) || s.notes.some((n) => n.key === key))) {
            return null;
        }
        const at = finiteOr(Number(now()), 0);
        const note = { id: newId(s, at), kind, text: clean, source, key: key == null ? '' : key, at };
        s.notes.push(note);
        if (s.notes.filter((n) => n.kind === kind).length > PER_KIND_MAX && evictOne(s.notes, kind) === note) {
            // The kind is full of the person's own notes, so this one from Fyx is the one that has to go: nothing changed.
            return null;
        }
        return { ...note };
    };

    return {
        /** Newest first; a kind narrows it. Copies, so changing one never changes the store. */
        list(kind) {
            return load().notes
                .map((note, index) => ({ note, index }))
                .filter(({ note }) => kind == null || note.kind === kind)
                .sort((a, b) => b.note.at - a.note.at || b.index - a.index)
                .map(({ note }) => ({ ...note }));
        },
        /** The note, or null when it is refused (wrong kind, source, key, empty text, a key already used or removed). */
        add(input) {
            const note = put(input);
            if (note) {
                save();
            }
            return note;
        },
        /** True when the note was there. Its key stays behind as a tombstone so the same thing is never brought back. */
        remove(id) {
            const s = load();
            const at = s.notes.findIndex((n) => n.id === id);
            if (at < 0) {
                return false;
            }
            const [removed] = s.notes.splice(at, 1);
            if (removed.key && !s.gone.includes(removed.key)) {
                s.gone.push(removed.key);
                s.gone = s.gone.slice(-GONE_MAX);
            }
            save();
            return true;
        },
        /** The person's own words for a note: the same text rules, and it is marked as edited. Null when nothing could change. */
        edit(id, text) {
            const clean = cleanText(text);
            const note = clean ? load().notes.find((n) => n.id === id) : null;
            if (!note) {
                return null;
            }
            // The same words again are not an edit, so the note does not get marked for nothing.
            if (note.text !== clean) {
                note.text = clean;
                note.edited = true;
                save();
            }
            return { ...note };
        },
        /** Writes down every candidate of that kind that is new; returns how many were. One write for the whole batch. */
        sync(kind, candidates) {
            if (!KINDS.includes(kind) || !Array.isArray(candidates)) {
                return 0;
            }
            let added = 0;
            // Candidates come newest first; added from the last, the newest ends up on top of the list as well.
            for (const c of candidates.slice().reverse()) {
                if (!c || typeof c !== 'object' || (c.kind !== undefined && c.kind !== kind)) {
                    continue;
                }
                if (put({ kind, text: c.text, source: c.source, key: c.key })) {
                    added += 1;
                }
            }
            if (added) {
                save();
            }
            return added;
        },
        /** Clears every note and every tombstone (the person's "forget everything"). */
        reset() {
            state = { notes: [], gone: [] };
            save();
        },
    };
}

// ---- What to jot down for the person: from mails, jobs and agent runs that already exist ----

/**
 * When a mail's moment is, as a real date: "Mon 7 Dec, 10:30 AM". A note is kept, so "tomorrow" written today would be untrue
 * tomorrow (6 Dec 2026). Day first, then the month, as the owner writes dates; the names come from the locale.
 */
function whenText(at) {
    const d = new Date(at);
    const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return `${d.toLocaleDateString([], { weekday: 'short' })} ${d.getDate()} ${d.toLocaleDateString([], { month: 'short' })}, ${time}`;
}

const short = (text, max) => cutAtWord(tidy(text), max);

/**
 * Notes worth writing down from what Fyx already holds. Newest first, at most twelve.
 *   mails        - { uid, subject, from, label, at, timed, point }: a mail with a time of its own, until an hour after it;
 *   jobs         - { id, kind: 'reply' | 'prep' | 'todo', title, at }: what Fyx did for the person;
 *   agentRecent  - { task, state, at, files }: a coding task that has finished or been answered.
 * An item without the words or the id it needs is left out, never filled in with a guess.
 * @returns {{ kind: 'for-you', text: string, source: string, key: string, at: number }[]}
 */
function deriveForYou(input) {
    const { mails, jobs, agentRecent, now: asked } = input || {};
    const now = finiteOr(asked, Date.now());
    const out = [];
    const seen = new Set();
    const push = (text, source, key, at) => {
        // Two items for the same thing (a mail listed twice) are one note.
        if (text && validKey(key) && !seen.has(key)) {
            seen.add(key);
            out.push({ kind: 'for-you', text, source, key, at });
        }
    };

    for (const m of Array.isArray(mails) ? mails : []) {
        const at = Number(m && m.at);
        if (!m || m.timed !== true || !Number.isFinite(at) || at <= now - HOUR || m.uid == null || m.uid === '') {
            continue;
        }
        const subject = short(m.subject, TITLE_MAX);
        const from = short(m.from, FROM_MAX);
        if (subject) {
            push(`${subject} — ${whenText(at)}${from ? ` (${from})` : ''}`, 'mail', `mail:${m.uid}`, at);
        }
    }

    const JOB_TEXT = {
        reply: (t) => `Drafted a reply to "${t}" for you to check`,
        prep: (t) => `Got ready for ${t}: the details are at hand`,
        todo: (t) => `Added "${t}" to your list`,
        // lib/jobs.js calls a date it put on the list a "date" job.
        date: (t) => `Added "${t}" to your list`,
    };
    for (const j of Array.isArray(jobs) ? jobs : []) {
        const title = short(j && j.title, TITLE_MAX);
        if (!j || !title || !Object.prototype.hasOwnProperty.call(JOB_TEXT, j.kind) || j.id == null || j.id === '') {
            continue;
        }
        const at = Number(j.at);
        push(JOB_TEXT[j.kind](title), 'fyx', `job:${j.id}`, Number.isFinite(at) && at > 0 ? at : now);
    }

    for (const a of Array.isArray(agentRecent) ? agentRecent : []) {
        const task = short(a && a.task, TITLE_MAX);
        const at = Number(a && a.at);
        if (!a || !task || (a.state !== 'done' && a.state !== 'answered') || !Number.isFinite(at) || at <= 0) {
            continue;
        }
        const files = Math.floor(Number(a.files));
        push(`Your coding agent finished "${task}"${files > 0 ? ` (${files} file${files === 1 ? '' : 's'} changed)` : ''}`, 'agent', `agent:${at}`, at);
    }

    return out
        .map((candidate, index) => ({ candidate, index }))
        .sort((a, b) => b.candidate.at - a.candidate.at || a.index - b.index)
        .slice(0, FOR_YOU_MAX)
        .map(({ candidate }) => candidate);
}

// ---- What Fyx has noticed about the person: only from counts of real presses ----

/** How each tile reads inside a sentence. */
const TILE_NAME = { agent: 'your coding agent', today: "today's list", focus: 'the focus timer', brief: 'your brief', mail: 'your mail', week: 'your week' };

/** Morning is 5 to 11, afternoon 12 to 17, the evening runs through the night to 4. */
const partOfHour = (h) => (h >= 5 && h <= 11 ? 'morning' : h >= 12 && h <= 17 ? 'afternoon' : 'evening');

/**
 * Habits, said once there is enough to say them: about a week of counts and a dozen presses (the same bar as the widget's own
 * adapting, so the two never disagree). Below it this is empty, because a pattern from three presses would be a guess.
 * At most five, the strongest first: the tile used most, then the time of day each tile is used at, then the focus timer.
 * @param {{ usage?: any, now?: number }} input usage is the record tileOrder keeps: { v: 1, since, counts, hours }
 * @returns {{ kind: 'about-you', text: string, source: 'habit', key: string, at: number }[]}
 */
function deriveAboutYou(input) {
    const { usage, now: asked } = input || {};
    const now = finiteOr(asked, Date.now());
    const u = normalizeUsage(usage, now);
    if (!usageReady(u, now)) {
        return [];
    }
    const out = [];
    const say = (text, key) => out.push({ kind: 'about-you', text, source: 'habit', key, at: now });
    const count = (tile) => u.counts[tile] || 0;
    // Whole numbers all the way, so a share of exactly 35 or 60 percent is never lost to rounding.
    const total = TILES.reduce((sum, tile) => sum + count(tile), 0);

    const top = TILES.reduce((best, tile) => (count(tile) > count(best) ? tile : best), TILES[0]);
    if (count(top) * 100 >= total * 35) {
        say(`You check ${TILE_NAME[top]} most often.`, `pref:top:${top}`);
    }

    for (const tile of TILES) {
        const row = u.hours[tile];
        if (count(tile) < 6 || !row) {
            continue;
        }
        const parts = { morning: 0, afternoon: 0, evening: 0 };
        row.forEach((presses, hour) => {
            parts[partOfHour(hour)] += presses;
        });
        const part = Object.keys(parts).find((p) => parts[p] * 100 >= count(tile) * 60);
        if (part) {
            say(`You usually look at ${TILE_NAME[tile]} in the ${part}.`, `pref:when:${tile}:${part}`);
        }
    }

    if (count('focus') >= 5) {
        say('You use the focus timer regularly.', 'pref:focus');
    }
    return out.slice(0, ABOUT_YOU_MAX);
}

module.exports = { createNotes, deriveForYou, deriveAboutYou, KINDS, SOURCES };
