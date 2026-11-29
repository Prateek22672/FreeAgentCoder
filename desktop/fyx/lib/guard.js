'use strict';

/**
 * Fyx's silent guard (0.8.60, the owner, 30 Nov: "a guard who monitors all these issues in Fyx, separately, with rules
 * and solutions"). Each rule in main.js watches one kind of trouble and puts it right by itself, quietly:
 *
 *   crash      a window's page stopped: it is reloaded, but not over and over (three in ten minutes rests it five)
 *   error      an error in Fyx's own code: where it came from is kept, so it can be fixed
 *   loop       the island asked to redraw far too often: redraws are bunched for ten seconds
 *   lag        Fyx's main loop fell behind: the pointer is followed less often for two minutes
 *   memory     a page grew too large: it is reloaded when nobody is using it
 *   offscreen  the island sat outside every screen (a monitor unplugged): it goes back to the top middle
 *   stuck      the island stayed open with the pointer far away: it closes
 *   timer      a timer was put right (restored after a restart, or ended while nobody could see it)
 *   restart    a helper (the music reader) stopped and was started again
 *
 * Every time one fires it is written to ~/.freeagentcoder/fyx-guard.json (the last 200), which FreeAgentCoder sends,
 * counted and anonymous, to the testers' admin page for installs that agreed to share. Only the kind and the place in
 * Fyx's code: never anything the person typed, said or opened. No sounds, ever.
 */

const fs = require('fs');
const path = require('path');

const KEEP = 200;
const KINDS = new Set(['crash', 'error', 'loop', 'stuck', 'restart', 'memory', 'lag', 'offscreen', 'orphan', 'safe-mode', 'timer']);

/** "C:\\Users\\x\\fyx\\main.js:4123" → "main.js:4123"; anything that is not a short place in the code becomes "other". */
function placeOf(where) {
    const text = String(where || '').replace(/\\/g, '/');
    // A file of Fyx's and a line: only the file's name, with lib/ or ui/ when it is in one.
    const code = /(?:(?:lib|ui)\/)?[\w.-]+\.js:\d+$/.exec(text)?.[0];
    if (code) {
        return code;
    }
    // A rule's own name, with what happened: "island-drag", "island:crashed".
    return /^[\w-]{1,40}(?::[\w-]{1,30})?$/.test(text) ? text : 'other';
}

function createGuard({ file, version, now = () => Date.now(), write = (f, text) => fs.writeFileSync(f, text) } = {}) {
    let events = [];
    try {
        const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
        events = Array.isArray(saved.events) ? saved.events.filter((e) => e && KINDS.has(e.kind)).slice(-KEEP) : [];
    } catch {
        events = [];
    }
    let timer = null;
    const hits = new Map();

    function flush() {
        clearTimeout(timer);
        timer = null;
        try {
            fs.mkdirSync(path.dirname(file), { recursive: true });
            const temp = `${file}.${process.pid}.tmp`;
            write(temp, JSON.stringify({ product: 'fyx', version, events }));
            fs.renameSync(temp, file);
        } catch {
            // The log is for finding faults later; failing to write it must never become one.
        }
    }

    return {
        /** A rule fired: kept, and written a moment later (several at once are one write). */
        note(kind, where) {
            if (!KINDS.has(kind)) {
                return;
            }
            events.push({ kind, where: placeOf(where), at: now() });
            if (events.length > KEEP) {
                events = events.slice(-KEEP);
            }
            if (!timer) {
                timer = setTimeout(flush, 2000);
                timer.unref?.();
            }
        },
        /** True when `key` has happened more than `max` times within `windowMs`, counting this time. */
        burst(key, max, windowMs) {
            const t = now();
            const list = (hits.get(key) || []).filter((at) => t - at < windowMs);
            list.push(t);
            hits.set(key, list);
            return list.length > max;
        },
        flush,
        events: () => events.slice(),
    };
}

module.exports = { createGuard, placeOf, KINDS };
