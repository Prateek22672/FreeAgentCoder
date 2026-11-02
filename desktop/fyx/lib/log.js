'use strict';

/**
 * A short log kept only on this computer (~/.freeagentcoder/fyx-log.txt, the last 300 lines), so that when something
 * goes wrong there is something to look at. It holds which button was pressed and what went wrong; never what was typed
 * or said, never a to-do or a task.
 */

const fs = require('node:fs');

const KEEP = 300;
let file = '';
let lines = [];

function start(path) {
    file = path;
    try {
        lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).slice(-KEEP);
    } catch {
        lines = [];
    }
}

let writing;
function note(what) {
    lines.push(`${new Date().toISOString()} ${String(what).replace(/\s+/g, ' ').slice(0, 200)}`);
    lines = lines.slice(-KEEP);
    clearTimeout(writing);
    writing = setTimeout(() => {
        try {
            fs.writeFileSync(file, `${lines.join('\n')}\n`);
        } catch {
            // The log never stops Fyx.
        }
    }, 500);
}

/** Whether the app's own thread has stalled: a timer that comes late says so. */
function watchForStalls(limit = 1500) {
    let last = Date.now();
    setInterval(() => {
        const late = Date.now() - last - 500;
        if (late > limit) {
            note(`stalled for ${late} ms`);
        }
        last = Date.now();
    }, 500);
}

module.exports = { start, note, watchForStalls };
