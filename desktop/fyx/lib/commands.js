'use strict';

/**
 * What a line typed or spoken into Fyx means. Its own small jobs (a to-do, opening a project, a web search) are done
 * here at once; everything else is work for FreeAgentCoder in VS Code, where Fyx and the agent take it from there.
 */

// "Add dark mode" is work for the agent; a to-do says so: "add a to-do…", "add to my list…", "note: …". Not a bare "note":
// "note that my college is JNTU Hyderabad" is a detail about them, for the remember-detail skill (12 Dec audit, finding 10).
const TODO = /^(?:add\s+(?:a\s+)?to-?do|add\s+to\s+my\s+(?:list|to-?dos?)|to-?do|remember\s+to|note\s*:|note\s+down|make\s+a\s+note(?:\s+(?:to|of))?)\s*[:,-]?\s+(.+)$/i;
const TODO_AFTER = /^(?:add|put)\s+(.+?)\s+(?:to|on|in)\s+(?:my\s+|the\s+)?(?:list|to-?do(?:s|\s+list)?|todo\s+list|tasks?|task\s+list)$/i;
/** "my college is JNTU Hyderabad": a fact about them, not something to do. */
const A_FACT = /^(?:that\s+)?(?:my|our|mera|meri|mere)\s+\S.*?\s(?:is|are|was|hai)\s/i;
// A reminder is asked for: "remind me to call Rahul at 4:30", "set a reminder for 5 pm", "yaad dilana kal subah".
const REMIND = /^(?:(?:please|pls|can\s+you|could\s+you|kindly|hey\s+fyx|fyx)\s*,?\s+)*(?:remind\s+me|set\s+(?:a\s+|an\s+|me\s+a\s+)?reminder|reminder|mujhe\s+yaad\s+dila\w*|yaad\s+dila\w*)\b[\s,:-]*(.*)$/i;
// Said the Hindi way round, the asking comes last: "kal subah 9 baje mummy ko call karna yaad dila dena".
const REMIND_LAST = /^(.+?)[\s,]+(?:mujhe\s+)?(?:yaad\s+(?:dila\w*|karwa\w*)(?:\s+(?:dena|do|de|dijiye|dena))?|remind\s+kar(?:na|o|\s+do|\s+dena|\s+de))(?:\s+(?:please|pls|na|zara))*$/i;
const OPEN = /^(?:open|show|go to)\s+(?:the\s+)?(.+?)(?:\s+project)?$/i;
const RUN = /^(?:run|start|launch)\s+(?:the\s+)?(.+?)(?:\s+project)?$/i;
const SEARCH = /^(?:search(?:\s+for)?|google|look\s+up|find\s+on\s+the\s+web)\s+(.+)$/i;

/** Spoken text arrives with a capital and a full stop: "Add buy milk." */
function clean(text) {
    return String(text || '').trim().replace(/[.!?]+$/, '').trim();
}

// Words said around a project's name that do not change which one it is ("open my packlight repo").
const AROUND = new Set(['my', 'the', 'our', 'project', 'projects', 'repo', 'repository', 'folder', 'code', 'codebase', 'app', 'site', 'website', 'workspace', 'in', 'vs', 'vscode']);

/**
 * The project named, by its whole name only (audit 7, 12 Dec 2026: a name found inside the words, or the words inside a
 * name, made "open whatsapp" open a project called "app" and "open chatgpt" one called "chat").
 */
function findProject(name, projects = []) {
    const words = String(name || '').toLowerCase().split(/[\s_-]+/).filter(Boolean);
    const wanted = words.join('');
    if (!wanted) {
        return undefined;
    }
    const key = (p) => String(p.name || '').toLowerCase().replace(/[\s_-]+/g, '');
    const exact = projects.find((p) => key(p) === wanted);
    if (exact) {
        return exact;
    }
    const core = words.filter((w) => !AROUND.has(w)).join('');
    return core && core !== wanted ? projects.find((p) => key(p) === core) : undefined;
}

/**
 * @param {string} text
 * @param {{ name: string, folder: string }[]} projects
 * @returns {{ type: 'remind', text: string } | { type: 'todo', text: string } | { type: 'open', project: object } | { type: 'search', query: string } | { type: 'vscode', text: string, folder?: string } | { type: 'empty' }}
 * A reminder's text still has its time in it ("to call Rahul at 4:30"): lib/todoWhen.js remindFrom reads it.
 */
function interpret(text, projects = []) {
    const line = clean(text);
    if (!line) {
        return { type: 'empty' };
    }
    const remind = REMIND.exec(line) || REMIND_LAST.exec(line);
    if (remind) {
        return { type: 'remind', text: remind[1].trim() };
    }
    const todo = TODO.exec(line);
    if (todo && !A_FACT.test(todo[1])) {
        return { type: 'todo', text: todo[1].trim() };
    }
    // "add buy milk to my list", "put call the bank on my to-do list" (12 Dec showcase).
    const todoAfter = TODO_AFTER.exec(line);
    if (todoAfter) {
        return { type: 'todo', text: todoAfter[1].trim() };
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
