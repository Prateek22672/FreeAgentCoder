/**
 * What the welcome screen offers. It was the same six buttons for everyone:
 * "Run the website locally" and "Test my project" in an empty folder, and the
 * same four ideas after a hundred tasks. Now a new person in an empty folder
 * sees the things FreeAgentCoder does best, a project gets what fits it (run,
 * check, fix, explain, its own stack's next step), and someone who uses it
 * daily gets the task that paused, then what they do most, first.
 *
 * Each one carries its group (build, fix, check, ship, learn) and, when a fact about this project or this person
 * supports it, why it is offered now (the redesign brief, 17 Dec: true for this project at this moment, never shown
 * because it is popular). The home screen shows the best four; the rest wait under "More ideas", by group.
 *
 * Pure: the editor gathers the project's facts and the person's recent tasks.
 */

export type ProjectStack = 'react' | 'next' | 'vue' | 'svelte' | 'angular' | 'fullstack' | 'node' | 'python' | 'flutter' | 'dotnet' | 'static';

export interface ProjectFacts {
    /** Nothing in the folder but editor files. */
    empty: boolean;
    name: string;
    /** Scripts of the root package.json. */
    scripts: string[];
    stack?: ProjectStack;
    /** Has tests or a test script that runs something. */
    tests: boolean;
    git: boolean;
    /** git has something to commit; undefined when it could not tell. */
    changes?: boolean;
    /** The one-step "put it online" can publish it (a site, not a server app or an extension). */
    hostable?: boolean;
}

/** One task the person ran, as the welcome screen remembers it. */
export interface Habit {
    /** The task's kind: build, fix, design, run, explain, documents, chore, fyx:zip, fyx:run-dev… */
    kind: string;
    prompt: string;
    at: number;
    outcome: 'completed' | 'budget' | 'error' | 'aborted' | 'max_steps';
    workspace: string;
    chatId?: string;
}

/** What kind of help it is: the groups of "More ideas" on the home screen, and of the next steps after a task. */
export type SuggestionCategory = 'build' | 'fix' | 'check' | 'ship' | 'learn';

export interface WelcomeSuggestion {
    id: string;
    /** What the button says. */
    label: string;
    category: SuggestionCategory;
    /**
     * Why it is offered now, from a fact about this project or this person (Has a "dev" script, Uncommitted changes in
     * git). None when there is no such fact: a reason made up to sound clever is worse than none.
     */
    because?: string;
    /** Put into the message box (the person can change it before sending). */
    prompt?: string;
    /** Instead of a prompt: run the project's checks, or reopen a chat. */
    action?: 'test' | 'openChat';
    chatId?: string;
    /** Drawn by the webview (icons.ts): one that says what the task is, never the same spark on every card. */
    icon:
        | 'spark' | 'bolt' | 'shield' | 'history' | 'refresh' | 'user' | 'database' | 'globe' | 'presentation' | 'image'
        | 'gamepad' | 'chat' | 'puzzle' | 'play' | 'bug' | 'layers' | 'palette' | 'eye' | 'flask' | 'archive' | 'commit' | 'cloudUp';
    /** One short line under the label on its card: how it is done, in a few words. */
    line?: string;
    /** A short tag beside it: "Instant · no AI tokens", "designed start". */
    note?: string;
    /** Why it is offered, as its tooltip. */
    why: string;
}

const DAY = 24 * 60 * 60 * 1000;
const WEB = new Set<ProjectStack>(['react', 'next', 'vue', 'svelte', 'angular', 'fullstack', 'static']);
/** The home screen shows the best four; the rest wait under "More ideas", grouped by kind. */
const MAX = 10;
/** What a web project is, for the reason beside its design and page checks. */
const SITE: Partial<Record<ProjectStack, string>> = {
    react: 'A React site',
    next: 'A Next.js site',
    vue: 'A Vue site',
    svelte: 'A Svelte site',
    angular: 'An Angular site',
    fullstack: 'A full-stack app with pages',
    static: 'A plain HTML site',
};
const STACK: Partial<Record<ProjectStack, string>> = { python: 'Python', flutter: 'Flutter', dotnet: '.NET' };
const CHECK_SCRIPTS = ['test', 'build', 'lint', 'typecheck'];

/**
 * The project has checks to run: tests, a build, test, lint or type-check script, or a stack whose own tools check it.
 * The welcome screen's "Test my project" and the "Run the checks" after a task both ask this.
 */
export function checkable(project: ProjectFacts | undefined): boolean {
    return !!project && !project.empty && (project.tests || CHECK_SCRIPTS.some((s) => project.scripts.includes(s)) || !!(project.stack && STACK[project.stack]));
}

/** "5 hours ago", "2 days ago". */
function ago(ms: number): string {
    const hours = Math.round(ms / (60 * 60 * 1000));
    if (hours < 1) {
        return 'less than an hour ago';
    }
    if (hours < 24) {
        return `${hours} hour${hours === 1 ? '' : 's'} ago`;
    }
    const days = Math.round(hours / 24);
    return `${days} day${days === 1 ? '' : 's'} ago`;
}

/** The group of a request the person keeps asking, from the kind of task it was. */
function categoryOf(kind: string): SuggestionCategory {
    const k = kind.replace(/^fyx:/, '');
    if (k === 'fix') {
        return 'fix';
    }
    if (k === 'explain') {
        return 'learn';
    }
    if (/^(?:run|test|check)/.test(k)) {
        return 'check';
    }
    if (/^(?:zip|deploy|git|commit|push|host)/.test(k)) {
        return 'ship';
    }
    return 'build';
}

const short = (text: string, max = 52) => {
    const one = text.replace(/\s+/g, ' ').trim();
    return one.length > max ? `${one.slice(0, max - 1).trimEnd()}…` : one;
};
const normal = (text: string) => text.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** How much each kind of work shows up in the person's last month, 0 to 1 each. */
function interests(habits: Habit[], now: number): Map<string, number> {
    const recent = habits.filter((h) => now - h.at < 30 * DAY);
    const counts = new Map<string, number>();
    const bump = (key: string) => counts.set(key, (counts.get(key) ?? 0) + 1);
    for (const habit of recent) {
        const kind = habit.kind.startsWith('fyx:') ? habit.kind.slice(4).replace(/-.*/, '') : habit.kind;
        bump(kind);
        const p = habit.prompt.toLowerCase();
        if (/\bportfolio|resume|\bcv\b/.test(p)) {bump('portfolio');}
        if (/full[\s-]?stack|mern|backend|database|\bapi\b|sign[\s-]?in|login/.test(p)) {bump('fullstack');}
        if (/landing|business|shop|store|restaurant|website|site\b/.test(p)) {bump('website');}
        if (/\b(?:ppt|slides?|deck|presentation|pdf|docx?|report)\b/.test(p)) {bump('documents');}
        if (/\bgame\b/.test(p)) {bump('game');}
        if (/chat\s?bots?|\bai\s+(?:chat|assistant|tutor)|\bchat\s+app/.test(p)) {bump('chat');}
        if (/\b(?:chrome|browser|edge|firefox)\s+(?:extension|add-?on|plugin)|manifest\s*v?3/.test(p)) {bump('extension');}
        if (/\btests?\b|\btesting\b/.test(p)) {bump('test');}
        if (/\bdeploy|host|vercel|netlify|live link\b/.test(p)) {bump('deploy');}
        if (/\bgit\b|\bcommit\b|\bpush\b/.test(p)) {bump('git');}
        if (/\bzip\b/.test(p)) {bump('zip');}
        if (/\brun\b|\bstart\b|\blocally\b|\bopen\b/.test(p)) {bump('run');}
    }
    const top = Math.max(1, ...counts.values());
    return new Map([...counts].map(([key, n]) => [key, n / top]));
}

/** The welcome screen's suggestions, best first, at most ten (four in view, the rest under "More ideas"). */
export function welcomeSuggestions(input: { project?: ProjectFacts; habits: Habit[]; now: number; fyx: boolean; canTest: boolean; workspace?: string }): WelcomeSuggestion[] {
    const { project, habits, now, fyx } = input;
    const likes = interests(habits, now);
    const like = (key: string) => likes.get(key) ?? 0;
    const scored: (WelcomeSuggestion & { score: number })[] = [];
    const add = (score: number, suggestion: WelcomeSuggestion) => scored.push({ ...suggestion, score });
    const here = habits.filter((h) => !input.workspace || h.workspace === input.workspace);

    // The task that stopped before it was done, in this project, in the last three days.
    const last = [...here].sort((a, b) => b.at - a.at)[0];
    if (last && last.chatId && now - last.at < 3 * DAY && ['budget', 'error', 'max_steps'].includes(last.outcome)) {
        add(1_000, {
            id: 'resume',
            label: `Pick up: ${short(last.prompt)}`,
            category: 'build',
            because: `${last.outcome === 'budget' ? 'Paused' : 'Stopped'} ${ago(now - last.at)}`,
            action: 'openChat',
            chatId: last.chatId,
            icon: 'history',
            note: last.outcome === 'budget' ? 'paused' : 'stopped',
            line: 'Reopen it and press Continue',
            why: 'Your last task in this project stopped before it was done. This reopens it, so you can press Continue.',
        });
    }

    if (!project || project.empty) {
        // Only one reason is true for a starter: it is like what the person made lately.
        const lately = (key: string) => (like(key) > 0 ? { because: 'Like what you made lately' } : {});
        add(50 + 40 * like('portfolio'), {
            id: 'portfolio',
            label: 'Create a portfolio website for me',
            category: 'build',
            ...lately('portfolio'),
            prompt: 'Create a portfolio website for me',
            icon: 'user',
            note: 'designed start',
            line: 'Designed first, then your details',
            why: 'Starts from a finished, designed site in a look chosen for you; then only your details are filled in.',
        });
        add(46 + 40 * like('fullstack'), {
            id: 'fullstack',
            label: 'Build a full-stack app with sign-in and a database',
            category: 'build',
            ...lately('fullstack'),
            prompt: 'Build a full-stack web app with sign-up, sign-in and a database for ',
            icon: 'database',
            note: 'set up in one step',
            line: 'React, an API and a database',
            why: 'React, an Express API and a database, wired and checked to build before any code is written.',
        });
        add(42 + 40 * like('website'), {
            id: 'landing',
            label: 'Make a landing page for my business',
            category: 'build',
            ...lately('website'),
            prompt: 'Make a landing page for my business: ',
            icon: 'globe',
            line: 'A whole page, designed for it',
            why: 'A complete page in a design direction made for what the business is.',
        });
        add(30 + 50 * like('documents'), {
            id: 'deck',
            label: 'Make a presentation on a topic',
            category: 'build',
            ...lately('documents'),
            prompt: 'Make a 10-slide presentation on ',
            icon: 'presentation',
            line: 'A PowerPoint, with speaker notes',
            why: 'A designed deck as a PowerPoint file, with real content and speaker notes.',
        });
        add(26, {
            id: 'screenshot',
            label: 'Turn a screenshot into a working page',
            category: 'build',
            prompt: 'Build this page as a website (screenshot attached)',
            icon: 'image',
            line: 'Attach one, get real code',
            why: 'Attach a screenshot of a page you like, and it is rebuilt as real, responsive code.',
        });
        add(20 + 40 * like('game'), { id: 'game', label: 'Build a small browser game', category: 'build', ...lately('game'), prompt: 'Build a small browser game: ', icon: 'gamepad', line: 'Runs in the browser, play-tested', why: 'A game that runs in the browser, checked by playing it.' });
        // For people who build these: below the six above until their own tasks lift them.
        add(18 + 50 * like('chat'), {
            id: 'chat',
            label: 'Build an AI chat app',
            category: 'build',
            ...lately('chat'),
            prompt: 'Build an AI chat app for ',
            icon: 'chat',
            note: 'set up in one step',
            line: 'The key stays on the server',
            why: 'A server that keeps the API key and streams the answers, a chat page, tests, and a demo mode until there is a key.',
        });
        add(16 + 50 * like('extension'), {
            id: 'extension',
            label: 'Build a Chrome or Edge extension',
            category: 'build',
            ...lately('extension'),
            prompt: 'Build a Chrome extension that ',
            icon: 'puzzle',
            note: 'loads first time',
            line: 'Manifest V3, popup and options',
            why: 'A finished Manifest V3 extension with a popup and options, and a check that catches what stops extensions loading.',
        });
    } else {
        const runScript = ['dev', 'start', 'serve', 'preview'].find((s) => project.scripts.includes(s));
        if (runScript && fyx) {
            add(52 + 30 * like('run'), {
                id: 'run',
                label: `Run ${project.name} locally`,
                category: 'check',
                because: `Has a "${runScript}" script`,
                prompt: 'Run the website locally',
                icon: 'play',
                note: 'Instant · no AI tokens',
                line: 'Starts the dev server here',
                why: 'Starts the dev server on your computer straight away, with no AI model, on the same port each time.',
            });
        }
        if (input.canTest) {
            const script = CHECK_SCRIPTS.find((s) => project.scripts.includes(s));
            add(48 + 30 * Math.max(like('test'), like('fix')), {
                id: 'test',
                label: 'Test my project and explain any failures',
                category: 'check',
                because: project.tests ? 'Tests found in the project' : script ? `Has a "${script}" script` : project.stack && STACK[project.stack] ? `${STACK[project.stack]} checks to run` : undefined,
                action: 'test',
                icon: 'shield',
                line: 'Build, types, lint and tests',
                why: 'Runs the build, type check, lint and tests the project has, and explains each failure with a fix.',
            });
        }
        add(36 + 40 * like('fix'), { id: 'fix', label: 'Find and fix bugs in the current code', category: 'fix', prompt: 'Find and fix bugs in the current code', icon: 'bug', line: 'Reads the errors, fixes, re-checks', why: 'Reads the code and the editor’s errors, fixes the bugs, and runs the checks after.' });
        const explained = here.some((h) => h.kind === 'explain');
        add(explained ? 14 : 34, { id: 'explain', label: 'Explain how this project is structured', category: 'learn', prompt: 'Explain how this project is structured', icon: 'layers', line: 'A map of what each part does', why: 'A map of the project: what each part does and where to start.' });
        if (project.stack && WEB.has(project.stack)) {
            add(30 + 40 * like('design'), {
                id: 'design',
                label: 'Make it look better, on phones too',
                category: 'build',
                because: SITE[project.stack],
                prompt: 'Improve the design of this site and make it work well on phones',
                icon: 'palette',
                line: 'Desktop and phone, checked live',
                why: 'A design pass in a direction made for the site, checked in a browser at desktop and phone widths.',
            });
            add(24, { id: 'check', label: 'Check every page in a browser and fix what is broken', category: 'check', because: SITE[project.stack], prompt: 'Check every page in a browser and fix what is broken', icon: 'eye', line: 'Opens each page, fixes what breaks', why: 'Opens the pages in a hidden browser, reads their errors and layout problems, and fixes them.' });
        }
        if (project.stack === 'fullstack' || project.stack === 'node' || project.stack === 'python' || project.stack === 'dotnet') {
            add(26 + 30 * like('test'), {
                id: 'api-tests',
                label: project.tests ? 'Add tests for what is not covered yet' : 'Add tests for the API and run them',
                category: 'check',
                because: project.tests ? 'Some tests already' : 'No tests yet',
                prompt: project.tests ? 'Add tests for the parts that have none yet, and run them' : 'Add tests for the API and run them',
                icon: 'flask',
                line: 'Written for the code, then run',
                why: 'Tests written for the code as it is, then run, with every failure explained.',
            });
        }
        add(10 + 45 * like('zip'), {
            id: 'zip',
            label: 'Zip this project',
            category: 'ship',
            prompt: 'Zip this project',
            icon: 'archive',
            note: 'Instant · no AI tokens',
            line: 'No node_modules, no .env secrets',
            why: 'An archive that opens to the project folder, without node_modules, .env secrets or older zips.',
        });
        // Only when git says there is something to commit: "Commit my changes" on a clean tree commits nothing, and when
        // git could not tell (it timed out, or the folder only looks like a repository) it is not offered either.
        if (project.git && project.changes === true) {
            add(8 + 45 * like('git'), { id: 'commit', label: 'Commit my changes with a clear message', category: 'ship', because: 'Uncommitted changes in git', prompt: 'Commit my changes with a clear message', icon: 'commit', line: 'Reads the change, writes the message', why: 'Reads what changed and commits it with a message that says so.' });
        }
        // Only what the one-step publish handles itself; a server app or an extension is not one click.
        if (project.hostable) {
            add(6 + 45 * like('deploy'), { id: 'deploy', label: 'Put it online and give me a link', category: 'ship', because: 'A site that goes online in one step', prompt: 'Deploy this project and give me the live link', icon: 'cloudUp', line: 'Builds, hosts, gives you the link', why: 'Builds it and puts it on a host you are signed in to, then gives you the link.' });
        }
    }

    // What this person asks again and again, in their own words.
    const asked = new Map<string, { prompt: string; n: number; kind: string }>();
    for (const habit of habits.filter((h) => now - h.at < 30 * DAY && h.outcome === 'completed' && h.prompt.length <= 60)) {
        const key = normal(habit.prompt);
        // "open it", "run it again", "fix that": clear in the chat they were typed in, meaningless as a suggestion.
        if (key.split(' ').length < 2 || /^continue\b/.test(key) || VAGUE.test(key)) {continue;}
        asked.set(key, { prompt: asked.get(key)?.prompt ?? habit.prompt.trim(), n: (asked.get(key)?.n ?? 0) + 1, kind: asked.get(key)?.kind ?? habit.kind });
    }
    for (const [key, { prompt, n, kind }] of asked) {
        if (n >= 3 && !scored.some((s) => normal(s.prompt ?? s.label) === key)) {
            const label = short(prompt);
            add(58 + n, { id: `again-${key}`, label: label.charAt(0).toUpperCase() + label.slice(1), category: categoryOf(kind), because: `Asked ${n} times this month`, prompt, icon: 'refresh', note: 'you ask this often', line: `Asked ${n} times this month`, why: `You asked this ${n} times this month.` });
        }
    }

    return scored
        .sort((a, b) => b.score - a.score)
        .slice(0, MAX)
        .map(({ score: _score, ...suggestion }) => suggestion);
}

/** A request whose object is only "it" or "that": it needs the chat it was typed in to mean anything. */
const VAGUE = /^(?:please\s+)?(?:\w+\s+){1,2}(?:it|this|that|them|these|those)(?:\s+(?:again|now|please|up|out|here|for\s+me))*$/;

/** The heading over the suggestions. */
export function welcomeHeading(project: ProjectFacts | undefined, habits: Habit[], workspace?: string): string {
    if (!project || project.empty) {
        return habits.length ? 'Start something new' : 'What would you like to make?';
    }
    // "For fullstack-extend, the way you work" read oddly; the order already follows how this person works.
    return `Suggested for ${project.name}`;
}
