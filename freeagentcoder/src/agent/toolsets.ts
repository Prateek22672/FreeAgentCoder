import type { Tier } from '../shared/protocol';

/**
 * The tools a task is given. Every tool's definition is resent on every step
 * (about 150-350 tokens each), so a task gets only the ones its kind of work
 * uses: none for a general question, reading tools to explain, everything but
 * project search for a new build, and all of them to change existing code.
 */

/**
 * A quick task: reading, searching, editing and commands. With run_command comes process: a quick task that started a
 * server in the background had no way to stop it, and killed every Node.js program on the computer instead.
 */
export const QUICK_TOOLS = ['read_file', 'edit_file', 'write_file', 'list_dir', 'glob', 'grep', 'search_code', 'run_command', 'process'];
/** Understanding a project: it reads, searches and checks docs; it changes nothing. */
export const READ_TOOLS = ['read_file', 'list_dir', 'glob', 'grep', 'search_code', 'library_docs'];
/** A new project has nothing to search or diagnose yet. */
const NOT_FOR_NEW = new Set(['search_code', 'grep', 'get_problems']);
/** Only a new project is set up from a known-good starting point. */
const NEW_BUILD_TOOLS = ['create_project'];
export const ALL_TOOLS = [
    'read_file',
    'write_file',
    'edit_file',
    'list_dir',
    'glob',
    'grep',
    'todo_write',
    'search_code',
    'run_command',
    'process',
    'fetch_url',
    'library_docs',
    'inspect_environment',
    'check_page',
    'test_app',
    'get_problems',
];
/** Only for work with a visual result: a found photo, and a check of the finished deck or document. */
const VISUAL_TOOLS = ['find_image'];
const DOCUMENT_TOOLS = ['find_image', 'make_deck', 'check_document'];
/**
 * A presentation: make_deck lays it out, checks it and exports the PDF, so
 * nothing else is needed. A real deck task spent 23 steps (197K tokens) on a
 * Python check, mkdir, docs lookups and hand-written scripts besides it.
 */
export const DECK_TOOLS = ['read_file', 'list_dir', 'glob', 'todo_write', 'find_image', 'make_deck'];

export interface TaskShape {
    tier: Tier;
    /** A question about the world, not about this project: answered from knowledge, in one step. */
    general?: boolean;
    explain?: boolean;
    /** Making something new rather than changing what is there. */
    newBuild?: boolean;
    test?: boolean;
    /** Making a deck, document, report or PDF. */
    documents?: boolean;
    /** Making a presentation and nothing else. */
    deck?: boolean;
    /** Changing a document that is there: commands and the check, and nothing that makes a new one. */
    editing?: boolean;
    /** Making something people look at: a site, an app screen. */
    visual?: boolean;
}

/** The tool names for a task; undefined means all of them. */
export function toolsFor(task: TaskShape): string[] | undefined {
    if (task.test) {
        return undefined;
    }
    if (task.general) {
        return [];
    }
    if (task.explain) {
        return READ_TOOLS;
    }
    if (task.editing) {
        return [...ALL_TOOLS, 'check_document', 'edit_document'];
    }
    if (task.deck) {
        return DECK_TOOLS;
    }
    const extra = task.documents ? DOCUMENT_TOOLS : task.visual ? VISUAL_TOOLS : [];
    if (task.tier === 'fast') {
        return [...QUICK_TOOLS, ...extra];
    }
    return [...(task.newBuild ? [...ALL_TOOLS.filter((t) => !NOT_FOR_NEW.has(t)), ...NEW_BUILD_TOOLS] : ALL_TOOLS), ...extra];
}
