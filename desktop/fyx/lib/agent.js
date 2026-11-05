'use strict';

/**
 * How Fyx acts, the way a careful agent does: be sure it was asked, say what it is about to do, wait for a yes when that
 * reaches outside Fyx, then say what really happened. Never act on what was not said.
 */

// These reach outside Fyx. A to-do, a reminder or a draft to check stays inside it and is easily undone.
const OUTWARD = new Set(['open_app', 'open_folder', 'open_url', 'web_search', 'run_project', 'open_project', 'vscode_task']);

// What speech models are known to make up when they are given silence.
const MADE_UP = /^(?:thanks for watching|please subscribe|subscribe|like and subscribe|you|silence|subtitles? by .*|music)$/;
const FILLERS = new Set(['and', 'the', 'a', 'to', 'in', 'of']);

const wordsOf = (text) => String(text || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);

/**
 * Whether what came back from the speech model is really nothing. Given silence, it often repeats the names it was given
 * as hints: "FreeAgentCoder, VS Code, py, fpack" was once acted on as a request nobody made.
 */
function heardNothing(text, hints = []) {
    const words = wordsOf(text);
    if (!words.length || MADE_UP.test(words.join(' '))) {
        return true;
    }
    const known = [...new Set(hints.flatMap(wordsOf))];
    // It does not say them back exactly: "FeeAgentCoder", "fpack6", "Free Agent Coder".
    const glued = hints.map((h) => wordsOf(h).join(''));
    const isHint = (word) => FILLERS.has(word) || known.some((k) => sameWord(word, k));
    if (words.every(isHint)) {
        return true;
    }
    if (glued.some((h) => h.length >= 5 && sameWord(words.join(''), h))) {
        return true;
    }
    // A list of names with nothing asked: "FreeAgentCoder, VS Code, Python, pack6, agentic". A request has no such commas.
    const commas = (String(text).match(/,/g) || []).length;
    const parts = String(text).split(',').map(wordsOf).filter((p) => p.length);
    const named = parts.filter((p) => isHint(p.join('')) || p.every(isHint) || glued.some((h) => h.length >= 5 && sameWord(p.join(''), h)));
    return commas >= 2 && named.length / Math.max(1, parts.length) >= 0.6;
}

/** The same word, allowing for how speech models misspell a name: the longer it is, the more it may be off by. */
function sameWord(a, b) {
    if (a === b) {
        return true;
    }
    const shortest = Math.min(a.length, b.length);
    const allowed = shortest >= 5 ? 2 : shortest === 4 ? 1 : 0;
    if (!allowed || Math.abs(a.length - b.length) > allowed) {
        return false;
    }
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const next = [i];
        for (let j = 1; j <= b.length; j++) {
            next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        }
        row = next;
    }
    return row[b.length] <= allowed;
}

/** Whether to ask first. Anything said aloud that reaches outside Fyx; typed, only when it opens several things at once. */
function needsYes(plan, { spoken = false } = {}) {
    const outward = (plan?.actions || []).filter((a) => OUTWARD.has(a.type)).length;
    return spoken ? outward > 0 : outward > 1;
}

function hostOf(url) {
    try {
        return new URL(url).host.replace(/^www\./, '');
    } catch {
        return String(url);
    }
}

function wordsFor(a) {
    switch (a.type) {
        case 'open_app':
            return `open ${a.name}`;
        case 'open_folder':
            return a.project ? `open the ${a.project.name} folder` : `open your ${a.place} folder`;
        case 'open_url':
            return `open ${hostOf(a.url)}`;
        case 'web_search':
            return `search the web for “${a.query}”`;
        case 'run_project':
            return `start ${a.project?.name || 'the project'}`;
        case 'open_project':
            return `open ${a.project.name} in VS Code`;
        case 'vscode_task':
            return `ask FreeAgentCoder to ${a.text}`;
        case 'add_todo':
            return `add “${a.text}” to your to-dos`;
        case 'remind':
            return `remind you to ${a.text}`;
        default:
            return '';
    }
}

/** The question, in plain words: "Open pack6 in VS Code?" */
function askLine(actions) {
    const parts = actions.map(wordsFor).filter(Boolean);
    const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0] || 'do that';
    const line = `${list.charAt(0).toUpperCase()}${list.slice(1)}`;
    return line.length > 180 ? `${line.slice(0, 177).replace(/\s+\S*$/, '')}…?` : `${line}?`;
}

/** What really happened, in a word: only what the results say. */
function doneLine(results) {
    const failed = results.filter((r) => !r.ok);
    if (failed.length === results.length && failed.length) {
        return 'That did not work.';
    }
    return failed.length ? 'Some of that worked.' : 'Done.';
}

/** It listens again by itself only when it has just asked something, nothing is waiting on a press, and not over and over. */
function shouldListenAgain({ spoken, reply, results = [], confirm, times = 0 }) {
    return !!spoken && !confirm && !results.length && /\?\s*$/.test(reply || '') && times < 2;
}

module.exports = { heardNothing, needsYes, askLine, doneLine, shouldListenAgain };
