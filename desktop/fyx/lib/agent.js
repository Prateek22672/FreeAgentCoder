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
    const known = new Set(hints.flatMap(wordsOf));
    return words.every((word) => known.has(word) || FILLERS.has(word));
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
