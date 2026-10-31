'use strict';

/**
 * What a line typed or spoken into Fyx means. Its own small jobs (a to-do, opening a project, a web search) are done
 * here at once; everything else is work for FreeAgentCoder in VS Code, where Fyx and the agent take it from there.
 */

// "Add dark mode" is work for the agent; a to-do says so: "add a to-do…", "add to my list…", "remind me to…".
const TODO = /^(?:add\s+(?:a\s+)?to-?do|add\s+to\s+my\s+(?:list|to-?dos?)|to-?do|remind\s+me\s+to|remember\s+to|note)\s*[:,-]?\s+(.+)$/i;
const OPEN = /^(?:open|show|go to)\s+(?:the\s+)?(.+?)(?:\s+project)?$/i;
const RUN = /^(?:run|start|launch)\s+(?:the\s+)?(.+?)(?:\s+project)?$/i;
const SEARCH = /^(?:search(?:\s+for)?|google|look\s+up|find\s+on\s+the\s+web)\s+(.+)$/i;

/** Spoken text arrives with a capital and a full stop: "Add buy milk." */
function clean(text) {
    return String(text || '').trim().replace(/[.!?]+$/, '').trim();
}

function findProject(name, projects) {
    const wanted = name.toLowerCase().replace(/[\s_-]+/g, '');
    if (!wanted) {
        return undefined;
    }
    const key = (p) => p.name.toLowerCase().replace(/[\s_-]+/g, '');
    return projects.find((p) => key(p) === wanted) || projects.find((p) => key(p).includes(wanted) || wanted.includes(key(p)));
}

/**
 * @param {string} text
 * @param {{ name: string, folder: string }[]} projects
 * @returns {{ type: 'todo', text: string } | { type: 'open', project: object } | { type: 'search', query: string } | { type: 'vscode', text: string, folder?: string } | { type: 'empty' }}
 */
function interpret(text, projects = []) {
    const line = clean(text);
    if (!line) {
        return { type: 'empty' };
    }
    const todo = TODO.exec(line);
    if (todo) {
        return { type: 'todo', text: todo[1].trim() };
    }
    const search = SEARCH.exec(line);
    if (search) {
        return { type: 'search', query: search[1].trim() };
    }
    const open = OPEN.exec(line);
    const openProject = open && findProject(open[1], projects);
    if (openProject) {
        return { type: 'open', project: openProject };
    }
    const run = RUN.exec(line);
    const runProject = run && findProject(run[1], projects);
    if (runProject) {
        return { type: 'vscode', text: 'Run it', folder: runProject.folder };
    }
    return { type: 'vscode', text: line };
}

module.exports = { interpret, findProject };
