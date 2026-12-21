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
/** A question about this computer: it looks (commands and files) and changes nothing; no edits, no process control. */
export const MACHINE_TOOLS = ['run_command', 'read_file', 'list_dir'];
/** Understanding a project: it reads, searches and checks docs; it changes nothing. */
export const READ_TOOLS = ['read_file', 'list_dir', 'glob', 'grep', 'search_code', 'explore', 'library_docs'];
/** A new project has nothing to search or diagnose yet. */
const NOT_FOR_NEW = new Set(['search_code', 'grep', 'explore', 'get_problems']);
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
    'explore',
    'run_command',
    'process',
    'diagnose',
    'check_api',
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
/**
 * A deck that answers a question with numbers (a house or a fund, returns, tax, costs): it looks up the real rates
 * and figures, works every number out in a script, then builds. Without these an analysis deck guessed a 6.5%
 * registration rate (Andhra Pradesh charges 7.5%) and a "₹27-35 L" gap it never computed.
 */
export const ANALYSIS_DECK_TOOLS = ['read_file', 'write_file', 'list_dir', 'glob', 'todo_write', 'inspect_environment', 'run_command', 'web_search', 'fetch_url', 'make_deck'];
/** Searching the web goes with research: a report or analysis with figures to check. */
const RESEARCH_TOOLS = ['web_search'];

/**
 * A question answered with numbers: money, returns, tax, costs, a comparison of options, data. Such a document is
 * researched and computed before it is laid out.
 */
const ANALYSIS =
    /\b(?:vs\.?|versus|compar(?:e|ed|ing|ison)|returns?|invest(?:ing|ment|ments)?|mutual funds?|sips?|stocks?|shares|bonds?|fixed deposits?|fds?|loans?|emis?|mortgage|interest|tax(?:es|ed)?|gst|stamp duty|registration charges|rent(?:al)?|cagr|roi|break[ -]?even|profit|revenue|margins?|budget|costs?|prices?|salary|pension|inflation|forecast|market size|statistics|survey|data ?set|analy[sz](?:e|is|ing))\b|[₹$€£]\s?\d|\b\d+(?:\.\d+)?\s?(?:%|percent|lakhs?|crores?|cr|million|billion)\b/i;

/** A request for a presentation and no other kind of document (a report or spreadsheet needs a build script). A PDF copy of the deck is still just a deck. */
export function onlyADeck(text: string): boolean {
    return /\b(?:pptx?|power\s*point|presentation|slides?|slide\s*deck|deck)\b/i.test(text) && !/\b(?:docx|word\s+(?:doc|document|file)|report|spreadsheet|xlsx|excel|script|python)\b/i.test(text);
}

/** Whether a document request is an analysis: at least two signs of figures to find and work out. */
export function wantsAnalysis(text: string): boolean {
    return (text.match(new RegExp(ANALYSIS.source, 'gi')) ?? []).length >= 2;
}

/** The person said to use a browser, or to do something on a page that only a browser can do. Reading a page takes fetch_url. */
const DRIVES_A_BROWSER =
    /\b(?:in|with|use|using|open(?:s|ing)?(?: it)?(?: up)?)\s+(?:a |an |the |my |your )?(?:browser|chrome|edge|new tab)\b|\b(?:click|press|tap|fill|sign ?up|sign ?in|log ?in|check ?out|go through|walk through)\b[^.\n]*\b(?:site|website|page|app|browser|tab|button|form|link|localhost)\b|\b(?:click|press|tap|fill|sign ?up|sign ?in|log ?in|check ?out|go through|walk through)\b[^.\n]*https?:\/\/|\b(?:new|other|another) tabs?\b/i;
/** A task about something on a web page. */
const ABOUT_A_PAGE = /\b(?:web ?sites?|web ?pages?|web ?apps?|landing pages?|sites?|pages?|localhost|front ?-?end|portfolio|dashboard|sign ?up|log ?in|check ?out)\b|https?:\/\//i;

/**
 * Where data is kept, not a browser to drive: "save in the browser", "stored in the browser", "keep it in my browser". Read
 * as "use a browser", these took the build's page check away and gave it the browser: the tuition app (29 Nov) spent 64
 * steps clicking through its own pages and paused five times.
 */
const KEPT_IN_A_BROWSER = /\b(?:save[sd]?|saving|store[sd]?|storing|kept|keep|keeps|keeping|persist(?:s|ed|ing)?|cache[sd]?|caching|remember(?:s|ed)?|local ?storage)\b[^.\n]{0,30}?\bin (?:the |a |my |your )?(?:browser|local ?storage)\b/gi;

export function drivesABrowser(text: string): boolean {
    return DRIVES_A_BROWSER.test(text.replace(KEPT_IN_A_BROWSER, ' '));
}

/** Its definition goes out on every step, so only a task that may need it has it. */
export function wantsBrowser(text: string): boolean {
    return drivesABrowser(text) || ABOUT_A_PAGE.test(text);
}

/**
 * Asks to make a zip or archive. make_zip joins the tools only then (every definition rides in every request); without
 * it the 4 Dec run zipped a 59 GB folder with shell commands, which broke on 2 GB files and the time limit.
 */
export function wantsZip(text: string): boolean {
    return /\bzip(?:s|ped|ping)?\b|\.zip\b|\b(?:compress|archive)\b/i.test(text) && !/^\s*(?:unzip|extract)\b/i.test(text);
}

/** About GitHub, a repository or a push: the github tool (create, push, public or private) is offered. */
export function wantsGitHub(text: string): boolean {
    return /\bgithub\b|\brepo(?:s|sitory|sitories)?\b|\bpush(?:ed|ing)?\b/i.test(text);
}

export interface TaskShape {
    tier: Tier;
    /** Asks to make a zip: make_zip is offered (see wantsZip). */
    archives?: boolean;
    /** About GitHub or a push: the github tool is offered (see wantsGitHub). */
    github?: boolean;
    /** A question about the world, not about this project: answered from knowledge, in one step. */
    general?: boolean;
    /** A question about this computer (ports, what runs, what is installed): looked up, nothing changed. */
    machine?: boolean;
    explain?: boolean;
    /** Making something new rather than changing what is there. */
    newBuild?: boolean;
    test?: boolean;
    /** Making a deck, document, report or PDF. */
    documents?: boolean;
    /** Making a presentation and nothing else. */
    deck?: boolean;
    /** A document that answers a question with numbers: research, a model in code, then the build. */
    analysis?: boolean;
    /** Changing a document that is there: commands and the check, and nothing that makes a new one. */
    editing?: boolean;
    /** Making something people look at: a site, an app screen. */
    visual?: boolean;
    /** About a page: the browser is there if it helps. */
    browser?: boolean;
    /**
     * Told to use a browser. A script in check_page is cheaper for a sequence it knows, and models take it out of habit
     * even when asked for a browser, twice in two real runs, so here it is not on offer. A changed page is still checked
     * before the task can end, by the session itself.
     */
    drives?: boolean;
    /** A full-stack app (client, server, database): each kind of record comes from add_resource's tested templates. */
    fullstack?: boolean;
    /**
     * A new web build with no server of its own (no full-stack, API or chat playbook): it has no API to check, and
     * create_project checks Node itself. Every tool's definition rides in every request (research, 22 Nov).
     */
    frontEnd?: boolean;
    /** The request gives a web address: a page to read is a fetch away. */
    links?: boolean;
    /** Changing the screens of a web app whose styling is bare: add_design is offered (see bareWebApp). */
    design?: boolean;
    /**
     * Making a bare React app (JavaScript) a shop's billing desk: add_shop_desk is offered in place of add_design, as it
     * brings the design with the screens (15 Dec: written by hand, the desk took 20 minutes and 1.75M tokens and broke).
     */
    shopDesk?: boolean;
    /**
     * Making a site that is there, with a design of its own, look or move better: add_motion is offered (20 Dec: asked for a
     * smoother, better-looking site, a run rewrote its stylesheet for its animations and lost seven of its classes).
     */
    motion?: boolean;
    /** A new look for that site (21 Dec): apply_look moves its colours and fonts to another design by code. */
    newLook?: boolean;
}

/**
 * A new app build reads no web pages: no fetch_url call in the builds of twelve release checks (22 Nov to 8 Dec), while
 * its definition (about 200 tokens) rode on every one of 50-70 requests. A request that gives an address keeps it.
 */
const NOT_FOR_APP_BUILDS = new Set(['fetch_url']);

/**
 * Tools a new front-end-only build never needs. library_docs too: it builds with the kit create_project writes, whose
 * parts are listed when read (28 Nov: about 200 tokens a request, 90 requests a build, and not called once).
 */
const NOT_FOR_FRONT_END = new Set(['check_api', 'inspect_environment', 'library_docs']);

/** The tool names for a task; undefined means all of them. */
export function toolsFor(task: TaskShape): string[] | undefined {
    const tools = shapedTools(task);
    if (!tools?.includes('run_command')) {
        return tools;
    }
    const extra = [...(task.archives ? ['make_zip'] : []), ...(task.github ? ['github'] : []), ...(task.design && tools.includes('write_file') ? [task.shopDesk ? 'add_shop_desk' : 'add_design'] : []), ...(task.motion && tools.includes('write_file') ? ['add_motion'] : []), ...(task.newLook && tools.includes('write_file') ? ['apply_look'] : [])].filter((name) => !tools.includes(name));
    return extra.length ? [...tools, ...extra] : tools;
}

function shapedTools(task: TaskShape): string[] | undefined {
    if (task.test) {
        return undefined;
    }
    if (task.general) {
        return [];
    }
    if (task.machine) {
        return MACHINE_TOOLS;
    }
    // A new build is checked with check_page and test_app (and by the session before it ends), so the browser's
    // definition (about 480 tokens) rides along only when the person asked for a browser (28 Nov: called in one build of
    // six, the one that stopped on its browser checks).
    const browser = task.drives || (task.browser && !task.newBuild) ? ['browser'] : [];
    if (task.explain) {
        return [...READ_TOOLS, ...browser];
    }
    if (task.editing) {
        return [...ALL_TOOLS, 'check_document', 'edit_document'];
    }
    if (task.deck) {
        return task.analysis ? ANALYSIS_DECK_TOOLS : DECK_TOOLS;
    }
    const extra = task.documents ? [...DOCUMENT_TOOLS, ...(task.analysis ? RESEARCH_TOOLS : [])] : task.visual ? VISUAL_TOOLS : [];
    if (task.tier === 'fast') {
        return [...QUICK_TOOLS, ...extra, ...browser];
    }
    const appBuild = (task.frontEnd || task.fullstack) && !task.documents && !task.links;
    const tools = task.newBuild
        ? [...ALL_TOOLS.filter((t) => !NOT_FOR_NEW.has(t) && !(task.frontEnd && NOT_FOR_FRONT_END.has(t)) && !(appBuild && NOT_FOR_APP_BUILDS.has(t))), ...NEW_BUILD_TOOLS]
        : ALL_TOOLS;
    // Records from tested templates: add_resource for a full-stack app, add_records for one that keeps its data in the
    // browser (28 Nov: the tuition app's model wrote its store and pages by hand, about 900 lines and millions of tokens).
    const app = task.fullstack ? ['add_resource'] : ['add_records'];
    return [...(task.drives ? tools.filter((t) => t !== 'check_page') : tools), ...app, ...extra, ...browser];
}
