import { promises as fs } from 'node:fs';
import * as path from 'node:path';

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

/** The first thing worth asking about this request, or undefined when it is clear enough to start. */
export function firstQuestion(prompt: string, projects: string[]): Clarifying | undefined {
    return whichProject(prompt, projects) ?? whatToImprove(prompt);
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
