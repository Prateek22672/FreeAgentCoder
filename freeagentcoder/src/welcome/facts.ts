import { execFile } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import * as path from 'node:path';
import { detectSite } from '@agentic/core/node';
import type { ProjectNow } from '../agent/nextActions';
import { checkable, type Habit, type ProjectFacts, type ProjectStack } from './suggest';

/** Files a folder can hold and still be empty for a new project. */
const EDITOR_FILES = new Set(['.freeagentcoder', '.vscode', '.idea', '.git', '.gitignore', '.gitattributes', 'readme.md', 'license', 'license.md', '.ds_store', 'thumbs.db']);
/** npm's placeholder test script, which runs nothing. */
const NO_TEST = /no test specified/i;

interface Manifest {
    scripts?: Record<string, string>;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
}

async function manifest(file: string): Promise<Manifest | undefined> {
    try {
        return JSON.parse(await readFile(file, 'utf8')) as Manifest;
    } catch {
        return undefined;
    }
}

function stackOf(pkg: Manifest | undefined): ProjectStack | undefined {
    const deps = { ...pkg?.dependencies, ...pkg?.devDependencies };
    if (deps.next) {return 'next';}
    if (deps['@angular/core']) {return 'angular';}
    if (deps.svelte || deps['@sveltejs/kit']) {return 'svelte';}
    if (deps.vue) {return 'vue';}
    if (deps.react) {return deps.express ? 'fullstack' : 'react';}
    if (deps.express || deps.fastify || deps.koa || deps['@nestjs/core']) {return 'node';}
    return undefined;
}

/** Sites the one-step "put it online" publishes itself. A server app or a browser extension goes another way. */
const ONE_STEP = new Set(['next', 'build', 'static']);

/** Whether git has something to commit. Undefined when it cannot tell: no git, or it took too long. */
export function uncommitted(root: string, timeoutMs = 1500): Promise<boolean | undefined> {
    return new Promise((resolve) => {
        execFile('git', ['status', '--porcelain'], { cwd: root, timeout: timeoutMs, windowsHide: true, maxBuffer: 64 * 1024 }, (error, stdout) => {
            // So many changes that the list overflowed: there is something to commit.
            if (error) {resolve((error as NodeJS.ErrnoException).code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? true : undefined);}
            else {resolve(stdout.trim().length > 0);}
        });
    });
}

/** What the welcome screen needs to know about the open folder. Quick: the root and one level of package files. */
export async function projectFacts(root: string): Promise<ProjectFacts> {
    const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
    const names = entries.map((e) => e.name);
    const lower = new Set(names.map((n) => n.toLowerCase()));
    const pkg = await manifest(path.join(root, 'package.json'));
    const scripts = Object.keys(pkg?.scripts ?? {});
    let stack = stackOf(pkg);
    const client = lower.has('client') || lower.has('frontend') ? await manifest(path.join(root, lower.has('client') ? 'client' : 'frontend', 'package.json')) : undefined;
    const server = lower.has('server') || lower.has('backend') || lower.has('api') ? await manifest(path.join(root, lower.has('server') ? 'server' : lower.has('backend') ? 'backend' : 'api', 'package.json')) : undefined;
    if (client && server) {
        stack = 'fullstack';
    }
    stack ??= lower.has('pubspec.yaml')
        ? 'flutter'
        : lower.has('requirements.txt') || lower.has('pyproject.toml') || lower.has('manage.py')
          ? 'python'
          : names.some((n) => /\.(?:csproj|sln)$/i.test(n))
            ? 'dotnet'
            : lower.has('index.html')
              ? 'static'
              : undefined;
    const git = lower.has('.git');
    const [changes, site] = await Promise.all([git ? uncommitted(root) : Promise.resolve(undefined), detectSite(root).catch(() => undefined)]);
    const testScript = pkg?.scripts?.test;
    const tests =
        (!!testScript && !NO_TEST.test(testScript)) ||
        ['test', 'tests', '__tests__', 'spec'].some((dir) => lower.has(dir)) ||
        (!!client?.scripts?.test && !NO_TEST.test(client.scripts.test)) ||
        (!!server?.scripts?.test && !NO_TEST.test(server.scripts.test));
    return {
        empty: names.every((n) => EDITOR_FILES.has(n.toLowerCase())),
        name: path.basename(root),
        scripts,
        stack,
        tests,
        git,
        changes,
        hostable: !!site && ONE_STEP.has(site.kind),
    };
}

/**
 * The project as it is when a task ends, for the next steps offered under it (agent/nextActions.ts): whether git has
 * something to commit now, whether the one-step publish can put it online, and whether it has checks to run. The same
 * facts as the home screen's, so the two never disagree.
 */
export async function factsNow(root: string): Promise<ProjectNow> {
    const facts = await projectFacts(root);
    return { git: facts.git, changes: facts.changes, hostable: facts.hostable, checks: checkable(facts) };
}

/** What a project is built with, in the order the header shows it: framework, language, server, data, services. */
const TECH: [string, string][] = [
    ['next', 'Next.js'],
    ['react', 'React'],
    ['vue', 'Vue'],
    ['svelte', 'Svelte'],
    ['@angular/core', 'Angular'],
    ['astro', 'Astro'],
    ['react-native', 'React Native'],
    ['expo', 'Expo'],
    ['typescript', 'TypeScript'],
    ['tailwindcss', 'Tailwind'],
    ['express', 'Express'],
    ['fastify', 'Fastify'],
    ['@nestjs/core', 'NestJS'],
    ['hono', 'Hono'],
    ['mongoose', 'MongoDB'],
    ['mongodb', 'MongoDB'],
    ['@prisma/client', 'Prisma'],
    ['prisma', 'Prisma'],
    ['drizzle-orm', 'Drizzle'],
    ['@supabase/supabase-js', 'Supabase'],
    ['firebase', 'Firebase'],
    ['stripe', 'Stripe'],
];
const PYTHON: [RegExp, string][] = [
    [/\bdjango\b/i, 'Django'],
    [/\bfastapi\b/i, 'FastAPI'],
    [/\bflask\b/i, 'Flask'],
];

/** The home screen's one line about the open project: its name, git branch, and what it is built with. */
export async function projectLine(root: string): Promise<{ name: string; branch?: string; tech: string[] }> {
    const lower = new Set((await readdir(root).catch(() => [] as string[])).map((n) => n.toLowerCase()));
    const manifests = await Promise.all(['', 'client', 'frontend', 'server', 'backend', 'api'].filter((dir) => !dir || lower.has(dir)).map((dir) => manifest(path.join(root, dir, 'package.json'))));
    const deps = new Set(manifests.flatMap((m) => Object.keys({ ...m?.dependencies, ...m?.devDependencies })));
    const tech = [...new Set(TECH.filter(([dep]) => deps.has(dep)).map(([, label]) => label))];
    if (lower.has('pubspec.yaml')) {
        tech.unshift('Flutter');
    }
    if (lower.has('requirements.txt') || lower.has('pyproject.toml')) {
        const text = `${await readFile(path.join(root, 'requirements.txt'), 'utf8').catch(() => '')}\n${await readFile(path.join(root, 'pyproject.toml'), 'utf8').catch(() => '')}`;
        tech.push(...PYTHON.filter(([pattern]) => pattern.test(text.replace(/["']/g, ''))).map(([, label]) => label), 'Python');
    }
    const head = await readFile(path.join(root, '.git', 'HEAD'), 'utf8').catch(() => '');
    const branch = /^ref:\s*refs\/heads\/(.+)$/m.exec(head)?.[1]?.trim() ?? (/^[0-9a-f]{7,40}\s*$/.test(head) ? head.trim().slice(0, 7) : undefined);
    return { name: path.basename(root), branch, tech: [...new Set(tech)] };
}

const HABITS = 'freeagentcoder.habits';
const KEEP = 80;

/** The person's recent tasks, newest last, kept on this computer only. */
export class Habits {
    constructor(private readonly state: { get<T>(key: string, fallback: T): T; update(key: string, value: unknown): Thenable<void> }) {}

    list(): Habit[] {
        return this.state.get<Habit[]>(HABITS, []).filter((h) => h && typeof h.kind === 'string' && typeof h.at === 'number');
    }

    add(habit: Habit): void {
        if (!habit.prompt.trim()) {
            return;
        }
        void this.state.update(HABITS, [...this.list(), habit].slice(-KEEP));
    }

    clear(): void {
        void this.state.update(HABITS, []);
    }
}
