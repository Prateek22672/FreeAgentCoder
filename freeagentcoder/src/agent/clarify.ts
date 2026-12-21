import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { asksLookUnsaid } from '@agentic/core';

/**
 * Asking first, when a wrong guess costs more than a question. "improve and run it", in a folder holding two projects,
 * read both for 18 steps and 214K tokens, was stopped, then ran 20 more steps and 478K tokens installing and starting
 * both, and improved nothing. One click would have settled it. This is what plain rules can see, free and at once,
 * before any model is called; the request interpreter can still ask when it is unsure (understand.ts).
 *
 * It asks only about what the agent cannot find out by looking: which project, and what "improve" means. A specific
 * request ("fix the login bug") is never asked about: the agent can search for it.
 */

export interface Choice {
    label: string;
    /** Shown on hover: where a project is. */
    detail?: string;
    /** What the choice asks for, in full: it is sent as the next message. */
    prompt: string;
}

export interface Clarifying {
    question: string;
    choices: Choice[];
}

const MARKERS = new Set([
    'package.json',
    'pyproject.toml',
    'requirements.txt',
    'Cargo.toml',
    'go.mod',
    'pom.xml',
    'build.gradle',
    'composer.json',
    'Gemfile',
    'pubspec.yaml',
    'manage.py',
    'index.html',
]);
const SKIP = new Set(['node_modules', 'dist', 'build', 'out', 'public', 'src', 'assets', 'static', 'coverage', 'venv', '__pycache__', 'target', 'vendor']);
/** The parts of one app: client/ and server/ with nothing above them are one project, in the folder that holds them. */
const PARTS = /^(?:client|server|frontend|backend|web|api|app|admin|mobile|ui|shared|common)$/i;
const MAX_PROJECTS = 12;

/**
 * The separate projects under a folder, as paths from it. Empty when the folder is itself one project: then "it" is
 * clear. Best effort and quick: a few folders deep, and never into what a build or install made.
 */
export async function projectsIn(root: string): Promise<string[]> {
    const found: string[] = [];
    const walk = async (dir: string, rel: string, depth: number): Promise<void> => {
        if (depth > 3 || found.length >= MAX_PROJECTS) {
            return;
        }
        const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
        if (entries.some((entry) => entry.isFile() && MARKERS.has(entry.name))) {
            found.push(rel);
            return;
        }
        for (const entry of entries) {
            if (entry.isDirectory() && !SKIP.has(entry.name) && !entry.name.startsWith('.')) {
                await walk(path.join(dir, entry.name), rel ? `${rel}/${entry.name}` : entry.name, depth + 1);
            }
        }
    };
    await walk(root, '', 0);
    if (found.includes('')) {
        return [];
    }
    const whole = new Set(found.map((project) => (PARTS.test(project.split('/').at(-1)!) ? project.split('/').slice(0, -1).join('/') : project)));
    whole.delete('');
    return [...whole];
}

/** Starting something new, where no existing project is meant: "make a landing page". */
const NEW_WORK = /\b(?:build|create|make|generate|scaffold|write|design|set\s*up|start)\s+(?:me\s+|us\s+)?(?:a|an|another|new|some|my)\b/i;
const MEANS_ALL = /\b(?:both|all|every|each|everything|whole\s+folder)\b/i;
const ACTS_ON = /\b(?:improve|enhance|optimi[sz]e|upgrade|polish|fix|debug|run|start|launch|open|test|check|review|audit|refactor|clean|update|change|deploy|redesign|finish)\b/i;
const POINTS_AT = /\b(?:it|this|that|the\s+(?:project|app|site|website|code|server|client|tests?|build|ui|repo|api|frontend|backend))\b/i;
const SPECIFIC_WORDS = 12;

/** The choice already written in a message: "(in new2)". */
const CHOSEN = /\s*\((?:in|both:|all:)[^)]*\)\s*$/i;

const namesOne = (prompt: string, projects: string[]) =>
    projects.some((project) => {
        const lower = prompt.toLowerCase();
        return lower.includes(project.toLowerCase()) || project.split('/').some((part) => part.length > 2 && lower.includes(part.toLowerCase()));
    });

function whichProject(prompt: string, projects: string[]): Clarifying | undefined {
    const words = prompt.trim().split(/\s+/).length;
    if (projects.length < 2 || words > SPECIFIC_WORDS || NEW_WORK.test(prompt) || MEANS_ALL.test(prompt) || namesOne(prompt, projects)) {
        return undefined;
    }
    if (!ACTS_ON.test(prompt) || !(POINTS_AT.test(prompt) || words <= 3)) {
        return undefined;
    }
    const shown = projects.slice(0, 5);
    const clean = prompt.trim().replace(/[.!]+$/, '');
    return {
        question: `This folder has ${projects.length} projects. Which one do you mean?`,
        choices: [
            ...shown.map((project) => ({ label: project.split('/').at(-1)!, detail: project, prompt: `${clean} (in ${project})` })),
            {
                label: projects.length === 2 ? 'Both' : `All ${projects.length}`,
                detail: projects.join(', '),
                prompt: `${clean} (${projects.length === 2 ? 'both' : 'all'}: ${projects.join(', ')})`,
            },
        ],
    };
}

/** "improve it" and the like, with nothing saying what. "improve the login form" says what, and is left alone. */
const VAGUE =
    /^(?:please\s+|pls\s+|can\s+you\s+|could\s+you\s+)?(?:improve|enhance|optimi[sz]e|upgrade|polish|make\s+(?:it|this)\s+(?:better|good|great|nicer))(?:\s+(?:it|this|that|(?:the|this|my)\s+(?:project|app|site|website|code)))?(?:\s*(?:,|and|then|&)\s*(?:then\s+)?(?:run|start|test|check)(?:\s+(?:it|this))?)?[\s.!?]*$/i;

function whatToImprove(prompt: string): Clarifying | undefined {
    if (!VAGUE.test(prompt.replace(CHOSEN, ''))) {
        return undefined;
    }
    const clean = prompt.trim().replace(/[.!?]+$/, '');
    return {
        question: 'What should I improve first?',
        choices: [
            { label: 'Fix what is broken', prompt: `${clean}: find and fix what is broken first` },
            { label: 'Better look', prompt: `${clean}: improve the design and layout` },
            { label: 'Faster', prompt: `${clean}: make it load and run faster` },
            { label: 'Add what is missing', prompt: `${clean}: add the few features it clearly lacks, and list them first` },
            { label: 'You pick', prompt: `${clean}: look at it briefly, tell me the three changes that matter most, then make them` },
        ],
    };
}

/**
 * "Grill me": a few questions before a big build that says little ("make me a habit tracker"), each with the usual
 * answer already picked, so one press starts it (0.6.9 plan, section 7: people make about 70% of the "what" decisions,
 * and a wrong guess on a big build wastes the most). Rules only: free, at once, and never for a request that already
 * says how it should work. Every question can be skipped, and so can all of them.
 */
export interface GrillQuestion {
    id: string;
    question: string;
    choices: string[];
    /** The usual answer, picked already. */
    pick: number;
}

export interface Grill {
    intro: string;
    questions: GrillQuestion[];
}

/** A message that already answered the questions, or skipped them: never asked again. */
export const GRILLED = /\n\nMy answers:|\(you decide\)\s*$/;

const APP = /\b(?:app|application|web\s*app|tool|tracker|dashboard|portal|platform|system|manager|planner|organi[sz]er|shop|store|e-?commerce|crm|clone|saas|full[\s-]?stack|mern|booking|marketplace)\b/i;
/** Not an app with data: a page, a document, a game, a script. */
const NOT_AN_APP = /\b(?:landing\s+page|portfolio|resume|cv|presentation|deck|slides?|document|report|poster|logo|script|function|component|game|chrome\s+extension|cli|bot|calculator)\b/i;
/** The request already says what it needs: accounts, a database, a server, the whole stack, or that it stays in the browser. */
const SAYS_HOW = /\b(?:log\s*in|login|sign[\s-]?(?:in|up)|auth\w*|accounts?|users?|database|db|mongo\w*|postgres\w*|mysql|sqlite|supabase|firebase|backend|back[\s-]end|server|api|full[\s-]?stack|mern|landing|local\s*storage|offline|front[\s-]?end only|no (?:login|sign[\s-]?in|database|backend))\b/i;
/** "Just build it", "no questions": asked to start, it starts. */
const INSISTS = /\b(?:just|only)\s+(?:build|make|create|do|start|code)\b|\bdon'?t\s+ask\b|\bno\s+(?:more\s+)?questions\b|\bdirectly\b|\bright\s+away\b|\bstraight\s+away\b|\bwithout\s+asking\b/i;
const MANY_USERS = /\b(?:shop|store|e-?commerce|booking|crm|blog|chat|forum|marketplace|social|team|clinic|salon|restaurant|school|hotel)\b/i;

const KINDS: { re: RegExp; first: string[] }[] = [
    { re: /\bhabit/i, first: ['Daily check-offs with streaks', 'Reminders at set times', 'Charts of progress over weeks'] },
    { re: /\b(?:shop|store|e-?commerce|marketplace)\b/i, first: ['Products, cart and checkout (no real payment)', 'An admin page to add products', 'Search and filters'] },
    { re: /\b(?:booking|appointment|reservation|salon|clinic)/i, first: ['Pick a free slot and book it', 'A calendar of bookings for the owner', 'Cancel and reschedule'] },
    { re: /\bcrm\b|\b(?:contacts?|leads?|clients?)\b/i, first: ['Contacts with notes and follow-ups', 'A pipeline of deals by stage', 'Search and tags'] },
    { re: /\bblog\b/i, first: ['Posts with comments', 'Writing posts with a rich editor', 'Tags and search'] },
    { re: /\bquiz/i, first: ['Take a quiz and see the score', 'Make your own quizzes', 'A leaderboard'] },
    { re: /\bnotes?\b/i, first: ['Write, edit and search notes', 'Folders or tags', 'Pin and colour notes'] },
    { re: /\b(?:expenses?|budget|spending|finance)\b/i, first: ['Add expenses and see the month’s total', 'A budget per category, with a warning when over', 'Charts by category'] },
    { re: /\b(?:to-?do|task)s?\b/i, first: ['Add, tick off and filter tasks', 'Due dates and reminders', 'Projects or lists'] },
    { re: /\bchat\b|\bmessag/i, first: ['One-to-one messages', 'Group rooms', 'Messages that arrive live'] },
];

/**
 * What to build (the owner, 14 Nov: "people often want only the product, not sign-in and a database"): the product
 * alone is built fastest and for the fewest tokens; the complete app gets the full-stack recipe. The words are what the
 * agent reads: the product's never name sign-in (which would pick the full-stack recipe), the complete one does.
 */
export const SCOPE = [
    'Just the product: the app itself, ready to use, with its data saved in this browser (no accounts, no server)',
    'The complete full-stack app: a landing page, sign-up and sign-in, a database, and every page it needs',
];
const LOOK = ['You pick a look that suits it', 'Clean and light', 'Dark', 'Bold and colourful'];
const MOST_WORDS = 18;
const SHORT_WORDS = 10;

export function grillFor(prompt: string): Grill | undefined {
    const text = prompt.trim();
    if (GRILLED.test(text) || INSISTS.test(text) || !NEW_WORK.test(text) || !APP.test(text) || NOT_AN_APP.test(text)) {
        return undefined;
    }
    const questions: GrillQuestion[] = [];
    // Whatever its length, a request that does not say whether it needs accounts and a database is asked: building
    // sign-in and a server nobody wanted costs the most tokens and time.
    if (!SAYS_HOW.test(text)) {
        questions.push({ id: 'scope', question: 'What should I build?', choices: SCOPE, pick: MANY_USERS.test(text) ? 1 : 0 });
    }
    // Features listed ("with streaks, reminders and charts") or a long brief says enough about the rest.
    const listed = (text.match(/,/g)?.length ?? 0) + (text.match(/\band\b/gi)?.length ?? 0) >= 2 || /\n\s*(?:[-*•]|\d+[.)])\s/.test(text);
    // A request that names its scope has said a good deal already: only a very short one is asked the rest.
    const most = questions.length ? MOST_WORDS : SHORT_WORDS;
    if (text.split(/\s+/).length <= most && !listed) {
        const kind = KINDS.find((k) => k.re.test(text));
        if (kind) {
            questions.push({ id: 'first', question: 'What matters most in the first version?', choices: kind.first, pick: 0 });
        }
        questions.push({ id: 'look', question: 'How should it look?', choices: LOOK, pick: 0 });
    }
    // The scope is worth a question by itself; looks alone are not.
    if (!questions.length || (questions.length === 1 && questions[0]!.id === 'look')) {
        return undefined;
    }
    const intro =
        questions.length === 1
            ? 'One quick choice before I build, so I build what you need and nothing more. The usual answer is picked.'
            : 'A few quick choices before I build, so I don’t guess. The usual answer is picked: change any, or skip them.';
    return { intro, questions };
}

/** The request with the answers, as it is sent: the person sees exactly what the agent reads. */
export function withAnswers(prompt: string, grill: Grill, picked: Record<string, number>): string {
    const lines = grill.questions.map((q) => `- ${q.question} ${q.choices[picked[q.id] ?? q.pick] ?? q.choices[q.pick]}`);
    return `${prompt.trim()}\n\nMy answers:\n${lines.join('\n')}`;
}

/** What each look choice adds to the request: words the restyle reads (asksKeepLook, asksNewLook). */
export const KEEP_LOOK_SAID = "keep my site's own design: its fonts and colours";
export const NEW_LOOK_SAID = 'a new look: new colours and fonts, in a design chosen for my site';

/**
 * A better look for a site that is there, with nothing saying whether its design stays (21 Dec, the owner: "is this able
 * to redesign or change the UI to a better and a different one?"): polished in its own design, or a new one.
 */
function whichLook(prompt: string): Clarifying | undefined {
    if (INSISTS.test(prompt) || !asksLookUnsaid(prompt.replace(CHOSEN, ''))) {
        return undefined;
    }
    const clean = prompt.trim().replace(/[.!?]+$/, '');
    return {
        question: 'Keep your site’s design and polish it, or give it a new look?',
        choices: [
            { label: 'Polish my design', detail: 'Same fonts and colours, made cleaner, with smooth motion', prompt: `${clean} (${KEEP_LOOK_SAID})` },
            { label: 'A new look', detail: 'New colours, fonts and style from a design picked for your site. Buttons, forms and words stay as they are', prompt: `${clean} (${NEW_LOOK_SAID})` },
        ],
    };
}

/**
 * The first thing worth asking about this request, or undefined when it is clear enough to start. `siteHere`: the folder
 * already holds a site, so a better look is a restyle of it (the look question is asked only then).
 */
export function firstQuestion(prompt: string, projects: string[], siteHere = false): Clarifying | undefined {
    return whichProject(prompt, projects) ?? whatToImprove(prompt) ?? (siteHere ? whichLook(prompt) : undefined);
}

/** A message that answers the question just asked: a choice pressed or named, or a short answer in the person's words. */
export interface Answer {
    prompt: string;
    /** A choice, so a further question may follow. An answer in their own words is taken as it is. */
    choice: boolean;
}

const ANSWER_WORDS = 8;

export function answerTo(typed: string, pending: Clarifying & { prompt: string }): Answer | undefined {
    const said = typed.trim().replace(/[.!?]+$/, '').toLowerCase();
    const choice = pending.choices.find((c) => c.prompt.toLowerCase() === said || c.label.toLowerCase() === said || c.detail?.toLowerCase() === said);
    if (choice) {
        return { prompt: choice.prompt, choice: true };
    }
    if (said.split(/\s+/).length > ANSWER_WORDS) {
        return undefined;
    }
    return { prompt: `${pending.prompt.trim().replace(/[.!?]+$/, '')} (${typed.trim()})`, choice: false };
}
