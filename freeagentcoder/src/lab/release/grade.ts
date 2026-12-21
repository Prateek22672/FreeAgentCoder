import { spawn, execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import * as net from 'node:net';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { asksUiOnly, brokenImports, definedClasses, emojiIn, fieldIssues, isStyleFile, lostWords, lostWorkings, MemoryWorkspace, readSiteDesign, type SiteDesign, usedWords, wiringIssues } from '@agentic/core';
import { LocalWorkspace } from '@agentic/core/node';
import { inventedFacts, siteSources, withoutPlaceholders } from '../../agent/facts';
import { SIGN_IN_ROUTES, SIGN_UP_ROUTES } from '../../agent/signInCheck';
import { BrowserDriver } from '../../preview/browserDriver';
import { findBrowser, OBSERVER_SHIM, PHONE, phoneUrl } from '../../preview/checkPage';
import { PagePreviews, pageProblem, previewLocation } from '../../preview/pages';
import { startStaticServer } from '../../preview/staticServer';
import { pageTexts, textClashes } from '../../attachments/docCheck';
import { runCommandGraders } from '../graders';
import type { LabTurn } from '../recorder';
import { CONTINUE_PROMPT, PAUSED, type ReleaseResult } from './job';
import type { Grader, Scenario } from './scenarios';

/**
 * Grades one scenario once its window has closed: every check reads the
 * folder as the agent left it, or the turns it recorded, and says in a line
 * what was wrong. Nothing here asks a model.
 */

export interface CheckOutcome {
    label: string;
    passed: boolean;
    /** A check that is reported but does not fail the scenario. */
    warn?: boolean;
    detail?: string;
}

const SKIPPED = new Set(['node_modules', 'dist', 'build', '.git', '.next', '.vite', 'coverage', '.freeagentcoder']);

/** The turns that answered each prompt, with the Continue turns after it. */
export function promptTurns(turns: LabTurn[]): LabTurn[][] {
    const out: LabTurn[][] = [];
    for (const turn of turns) {
        if (turn.prompt === CONTINUE_PROMPT && out.length) {
            out.at(-1)!.push(turn);
        } else {
            out.push([turn]);
        }
    }
    return out;
}

export interface Totals {
    tokens: number;
    minutes: number;
    steps: number;
    requests: number;
    pauses: number;
    models: string[];
}

export function totals(turns: LabTurn[]): Totals {
    return {
        tokens: turns.reduce((n, t) => n + t.tokens, 0),
        minutes: Math.round((turns.reduce((n, t) => n + t.durationMs, 0) / 60_000) * 10) / 10,
        steps: turns.reduce((n, t) => n + t.steps, 0),
        requests: turns.reduce((n, t) => n + t.requests, 0),
        pauses: turns.filter((t) => PAUSED.has(t.reason)).length,
        models: [...new Set(turns.flatMap((t) => t.models))],
    };
}

export function limitProblems(sum: Totals, limit: { tokens?: number; minutes?: number; pauses?: number }): string[] {
    const problems: string[] = [];
    if (limit.tokens !== undefined && sum.tokens > limit.tokens) {
        problems.push(`${Math.round(sum.tokens / 1000)}K tokens (limit ${Math.round(limit.tokens / 1000)}K)`);
    }
    if (limit.minutes !== undefined && sum.minutes > limit.minutes) {
        problems.push(`${sum.minutes} minutes (limit ${limit.minutes})`);
    }
    if (limit.pauses !== undefined && sum.pauses > limit.pauses) {
        problems.push(`${sum.pauses} pause${sum.pauses === 1 ? '' : 's'} for Continue (limit ${limit.pauses})`);
    }
    return problems;
}

/** What is wrong with a project zip's entries, for a project folder named `name`. */
export function zipProblems(entries: string[], name: string): string[] {
    const files = entries.map((e) => e.replace(/\\/g, '/')).filter((e) => e && !e.endsWith('/'));
    if (!files.length) {
        return ['the zip is empty'];
    }
    const problems: string[] = [];
    const outside = files.filter((e) => !e.startsWith(`${name}/`));
    if (outside.length) {
        problems.push(`${outside.length} entr${outside.length === 1 ? 'y is' : 'ies are'} not inside one "${name}" folder (${outside[0]})`);
    }
    const inside = (pattern: RegExp) => files.find((e) => pattern.test(e));
    const modules = inside(/(^|\/)node_modules\//);
    if (modules) {
        problems.push(`it carries node_modules (${modules})`);
    }
    const secret = inside(/(^|\/)\.env(\.(?!example$)[^/]+)?$/);
    if (secret) {
        problems.push(`it carries a secrets file (${secret})`);
    }
    const zip = inside(/\.zip$/i);
    if (zip) {
        problems.push(`it carries another zip (${zip})`);
    }
    if (!files.some((e) => e === `${name}/package.json` || e === `${name}/index.html`)) {
        problems.push('the project\'s package.json or index.html is not in it');
    }
    return problems;
}

async function sourceFiles(root: string, limit = 2000): Promise<string[]> {
    const out: string[] = [];
    const walk = async (dir: string, depth: number): Promise<void> => {
        if (depth > 8 || out.length >= limit) {
            return;
        }
        for (const entry of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                if (!SKIPPED.has(entry.name)) {
                    await walk(full, depth + 1);
                }
            } else if (/\.(?:[cm]?[jt]sx?)$/i.test(entry.name)) {
                out.push(full);
            }
        }
    };
    await walk(root, 0);
    return out;
}

/** The app's screens and styles (what a person sees), outside dependencies and builds. */
async function screenFiles(root: string, limit = 800): Promise<string[]> {
    const out: string[] = [];
    const walk = async (dir: string, depth: number): Promise<void> => {
        if (depth > 8 || out.length >= limit) {
            return;
        }
        for (const entry of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                if (!SKIPPED.has(entry.name) && entry.name !== 'dist' && entry.name !== 'build') {
                    await walk(full, depth + 1);
                }
            } else if (/\.(?:[jt]sx|vue|svelte|html?|css)$/i.test(entry.name)) {
                out.push(full);
            }
        }
    };
    await walk(root, 0);
    return out;
}

const exists = (file: string) => fs.stat(file).then(() => true, () => false);
const normal = (text: string) => text.replace(/\r\n/g, '\n');

export interface GradeInput {
    root: string;
    scenario: Scenario;
    result: ReleaseResult;
    /** Where the page screenshots go. */
    shots: string;
}

/**
 * The folder to grade: the scenario's own, or the one project inside it when the agent made its project in a folder of
 * its own (15 Nov: "1-gram-jewelry/" in the empty folder, and "It builds" failed only for finding no package.json).
 */
export async function projectRoot(folder: string): Promise<string> {
    const has = (dir: string, file: string) => fs.access(path.join(dir, file)).then(() => true, () => false);
    if ((await has(folder, 'package.json')) || (await has(folder, 'index.html'))) {
        return folder;
    }
    const inside = (await fs.readdir(folder, { withFileTypes: true }).catch(() => []))
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules');
    const projects: string[] = [];
    for (const entry of inside) {
        if (await has(path.join(folder, entry.name), 'package.json')) {
            projects.push(path.join(folder, entry.name));
        }
    }
    return projects.length === 1 ? projects[0]! : folder;
}

/** Says so when a built page (dist/…) is older than the newest source file: the build that would show the work failed. */
export async function staleBuild(root: string, page: string): Promise<string | undefined> {
    const [first] = page.split(/[\\/]/);
    if (!first || !['dist', 'build', 'out'].includes(first)) {
        return undefined;
    }
    const built = await fs.stat(path.join(root, page)).then((s) => s.mtimeMs, () => undefined);
    if (built === undefined) {
        return undefined;
    }
    let newest = 0;
    let newestFile = '';
    const walk = async (dir: string, depth: number): Promise<void> => {
        for (const entry of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                if (depth < 6) {await walk(full, depth + 1);}
            } else {
                const at = (await fs.stat(full)).mtimeMs;
                if (at > newest) {
                    newest = at;
                    newestFile = full;
                }
            }
        }
    };
    await walk(path.join(root, 'src'), 0);
    return newest > built + 1000
        ? `the screenshots show an old build: ${page} is from before the last change (${path.relative(root, newestFile).replace(/\\/g, '/')}), so the build that would show the work failed`
        : undefined;
}

export async function grade(input: GradeInput): Promise<{ checks: CheckOutcome[]; screenshots: string[] }> {
    const checks: CheckOutcome[] = [];
    const screenshots: string[] = [];
    for (const [name, content] of Object.entries(input.scenario.graderFiles ?? {})) {
        await fs.writeFile(path.join(input.root, name), content, 'utf8');
    }
    for (const grader of input.scenario.graders) {
        const outcome = await gradeOne(grader, input, screenshots).catch((error: unknown) => ({
            passed: false,
            detail: `the check itself failed: ${error instanceof Error ? error.message : String(error)}`,
        }));
        checks.push({ label: grader.label, ...outcome, ...(grader.warn ? { warn: true } : {}) });
    }
    return { checks, screenshots };
}

/** "dist/index.html|index.html": the first of the pages that is there, for a request the agent may answer with a built app
 *  or a plain page. A single name is kept as it is. */
export async function firstPage(root: string, page: string): Promise<string> {
    const choices = page.split('|');
    for (const choice of choices) {
        if (await exists(path.join(root, choice))) {
            return choice;
        }
    }
    return choices[0]!;
}

/** Does what a customer does, in a real browser, on the page as the agent left it. */
export async function walkCheck(root: string, walk: { page: string; presses: string[]; sees: string[] }): Promise<Omit<CheckOutcome, 'label'>> {
    const previews = new PagePreviews();
    const driver = new BrowserDriver();
    try {
        walk = { ...walk, page: await firstPage(root, walk.page) };
        const url = await previews.urlFor(root, walk.page);
        if (!url) {
            return { passed: false, detail: `${walk.page} is not there` };
        }
        if ((await driver.open(url, { visible: false })) === undefined) {
            return { passed: false, warn: true, detail: 'there is no Chrome, Edge or Brave on this computer to walk the page with' };
        }
        // Each step as a person does it: "Add Coffee" presses, "Email = maya@example.com" types, and "X|Close" takes whichever the
        // fixed page calls it. A press the page refuses (covered by a bar, off the screen, not there) fails the walk: before, the
        // refusal was skipped and the walk went on as if the button had worked.
        for (const step of walk.presses) {
            let stopped = '';
            for (const choice of step.split('|')) {
                const out = await driver.walk([choice.trim()]);
                stopped = /^Did 1 of 1 steps/.test(out) ? '' : (/Stopped at [^\n]*/.exec(out)?.[0] ?? `could not do "${choice.trim()}"`);
                if (!stopped) {
                    break;
                }
            }
            if (stopped) {
                return { passed: false, detail: stopped };
            }
        }
        const page = await driver.read();
        // "!words" must be gone from the page (a dialog that closed), in any case.
        // In any case: a navigation styled in capitals still says "Billing".
        const lower = page.toLowerCase();
        const missing = walk.sees.filter((words) => !words.startsWith('!') && !lower.includes(words.toLowerCase()));
        const still = walk.sees.filter((words) => words.startsWith('!') && lower.includes(words.slice(1).toLowerCase())).map((words) => words.slice(1));
        const problems = [...(missing.length ? [`the page does not say ${missing.join(', ')}`] : []), ...(still.length ? [`the page still shows ${still.join(', ')}`] : [])];
        const after = walk.presses.length ? `after ${walk.presses.join(', ')}, ` : '';
        return { passed: !problems.length, detail: problems.length ? `${after}${problems.join('; ')}` : undefined };
    } finally {
        await driver.close();
        previews.dispose();
    }
}

/** The newest file with this ending that the task made, outside node_modules and FreeAgentCoder's own folder. */
async function newestFile(root: string, ext: string): Promise<string | undefined> {
    let best: { file: string; at: number } | undefined;
    const walk = async (dir: string, depth: number): Promise<void> => {
        for (const entry of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                if (depth < 4 && !['node_modules', '.git', '.freeagentcoder'].includes(entry.name)) {await walk(full, depth + 1);}
            } else if (entry.name.toLowerCase().endsWith(ext)) {
                const at = (await fs.stat(full)).mtimeMs;
                if (!best || at > best.at) {best = { file: full, at };}
            }
        }
    };
    await walk(root, 0);
    return best?.file;
}

const MARKUP = /\.(?:[cm]?[jt]sx?|html?|vue|svelte|astro|mdx)$/i;
const FONT_FACE = /@font-face\s*\{[^}]*?font-family\s*:\s*["']?([^"';}]+)/gi;

/**
 * What a change to a site's look lost, from its files before and after (path → text): classes a stylesheet defined at
 * the start that the pages still use and no stylesheet defines now, and font faces no longer named anywhere in the
 * styles or pages. 20 Dec: a real restyle deleted seven classes the pages used, and its font.
 */
export function lostStyles(before: Record<string, string>, after: Record<string, string>): { classes: string[]; fonts: string[]; workings: string[]; words: string[] } {
    const css = (files: Record<string, string>) => Object.entries(files).filter(([file, text]) => isStyleFile(file) && !text.startsWith('base64:')).map(([, text]) => text);
    const had = new Set(css(before).flatMap((text) => [...definedClasses(text).keys()]));
    const has = new Set(css(after).flatMap((text) => [...definedClasses(text).keys()]));
    const words = new Set<string>();
    const prefixes = new Set<string>();
    for (const [file, text] of Object.entries(after)) {
        if (MARKUP.test(file) && !text.startsWith('base64:')) {
            const used = usedWords(text);
            used.words.forEach((w) => words.add(w));
            used.prefixes.forEach((p) => prefixes.add(p));
        }
    }
    const classes = [...had].filter((name) => !has.has(name) && (words.has(name) || [...prefixes].some((p) => name.startsWith(p))));
    const faces = [...new Set(css(before).flatMap((text) => [...text.matchAll(FONT_FACE)].map((m) => m[1]!.trim())))];
    const now = Object.entries(after).filter(([file]) => isStyleFile(file) || MARKUP.test(file)).map(([, text]) => text).join('\n').toLowerCase();
    // How each page works: its handlers, state updates, hooks and calls, page by page.
    const pages = Object.entries(before).filter(([file, text]) => /\.(?:[jt]sx|vue|svelte|astro|html?)$/i.test(file) && !text.startsWith('base64:'));
    const workings = pages.flatMap(([file, text]) => {
        const lost = after[file] === undefined ? ['the whole page'] : lostWorkings(text, after[file]!);
        return lost.length ? [`${file} (${lost.slice(0, 6).join(', ')})`] : [];
    });
    // The lines of text each page showed: kept word for word when only the look was to change.
    const lines = pages.flatMap(([file, text]) => {
        const lost = after[file] === undefined ? [] : lostWords(text, after[file]!);
        return lost.length ? [`${file} (${lost.length === 1 ? '1 line' : `${lost.length} lines`}: "${lost[0]!.slice(0, 60)}")`] : [];
    });
    return { classes, fonts: faces.filter((face) => !now.includes(face.toLowerCase())), workings, words: lines };
}

/** A project's text files as the agent left them (path → text), its dependencies and builds left out. */
async function textFiles(root: string): Promise<Record<string, string>> {
    const out: Record<string, string> = {};
    const walk = async (dir: string): Promise<void> => {
        for (const entry of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                if (!SKIPPED.has(entry.name)) {
                    await walk(full);
                }
            } else if (isStyleFile(entry.name) || MARKUP.test(entry.name)) {
                out[path.relative(root, full).replace(/\\/g, '/')] = await fs.readFile(full, 'utf8').catch(() => '');
            }
        }
    };
    await walk(root);
    return out;
}

async function gradeOne(grader: Grader, input: GradeInput, screenshots: string[]): Promise<Omit<CheckOutcome, 'label'>> {
    const { root, scenario, result } = input;
    const answered = promptTurns(result.turns);
    switch (grader.type) {
        case 'command': {
            const [check] = await runCommandGraders(path.join(root, grader.cwd ?? ''), [{ step: 0, type: 'command', command: grader.command, timeout: grader.timeout }]);
            return { passed: !!check?.passed, detail: check?.passed ? undefined : check?.output.split('\n').slice(-8).join('\n') };
        }
        case 'file': {
            const text = await fs.readFile(path.join(root, grader.path), 'utf8').catch(() => undefined);
            if (text === undefined) {
                return { passed: false, detail: `${grader.path} is not there` };
            }
            const missing = (grader.contains ?? []).filter((words) => !text.toLowerCase().includes(words.toLowerCase()));
            return { passed: !missing.length, detail: missing.length ? `${grader.path} does not say ${missing.join(', ')}` : undefined };
        }
        case 'text': {
            // Words inside a placeholder ("[Your city, e.g., Bengaluru]") are not the site saying them.
            const site = withoutPlaceholders((await siteSources(root)).map(([, text]) => text).join('\n')).toLowerCase();
            const missing = grader.contains.filter((words) => !site.includes(words.toLowerCase()));
            return { passed: !missing.length, detail: missing.length ? `the site never says ${missing.join(', ')}` : undefined };
        }
        case 'unchanged': {
            const now = await fs.readFile(path.join(root, grader.path), 'utf8').catch(() => undefined);
            const seeded = scenario.seed?.[grader.path];
            const same = now !== undefined && seeded !== undefined && normal(now) === normal(seeded);
            return { passed: same, detail: same ? undefined : now === undefined ? `${grader.path} was deleted` : `${grader.path} was changed` };
        }
        case 'quiet': {
            const changed = (answered[grader.prompt] ?? []).flatMap((t) => t.filesChanged);
            if (!answered[grader.prompt]) {
                return { passed: false, detail: 'the prompt never ran' };
            }
            return { passed: !changed.length, detail: changed.length ? `it changed ${changed.slice(0, 4).join(', ')}` : undefined };
        }
        case 'changed': {
            const now = await textFiles(root);
            const changed = Object.entries(scenario.seed ?? {}).filter(([file, text]) => (isStyleFile(file) || MARKUP.test(file)) && !text.startsWith('base64:') && now[file] !== undefined && normal(now[file]!) !== normal(text));
            return { passed: changed.length >= grader.min, detail: `${changed.length} changed${changed.length ? ` (${changed.slice(0, 5).map(([file]) => file).join(', ')})` : ''}` };
        }
        case 'kept': {
            const lost = lostStyles(scenario.seed ?? {}, await textFiles(root));
            const said = [
                lost.classes.length ? `classes the pages use are gone: ${lost.classes.slice(0, 8).join(', ')}` : '',
                lost.fonts.length && grader.fonts !== false ? `fonts gone: ${lost.fonts.join(', ')}` : '',
                lost.workings.length ? `how pages work was dropped: ${lost.workings.slice(0, 4).join('; ')}` : '',
                lost.words.length && scenario.prompts.some((p) => asksUiOnly(p)) ? `words changed though only the look was to: ${lost.words.slice(0, 4).join('; ')}` : '',
            ].filter(Boolean);
            return { passed: !said.length, detail: said.join('; ') || undefined };
        }
        case 'newlook': {
            const seeded = Object.fromEntries(Object.entries(scenario.seed ?? {}).filter(([, text]) => !text.startsWith('base64:')));
            const was = await readSiteDesign(new MemoryWorkspace(seeded));
            const now = await readSiteDesign(new LocalWorkspace(root));
            if (!was || !now) {
                return { passed: false, detail: !was ? 'the site it started from has no design to read' : 'no site design found now' };
            }
            const accent = (site: SiteDesign) => site.accent?.toLowerCase();
            const sameAccent = !!accent(was) && accent(was) === accent(now);
            const sameFont = (was.fonts[0] ?? '').toLowerCase() === (now.fonts[0] ?? '').toLowerCase();
            const said = `accent ${accent(was) ?? 'none'} → ${accent(now) ?? 'none'}, main font ${was.fonts[0] ?? 'none'} → ${now.fonts[0] ?? 'none'}`;
            return { passed: !sameAccent && !sameFont, detail: said };
        }
        case 'imports': {
            const workspace = new LocalWorkspace(root);
            const broken = await brokenImports(workspace, await sourceFiles(root));
            return { passed: !broken.length, detail: broken.slice(0, 4).map((b) => `${b.file} imports ${b.missing.join(', ')}`).join('; ') || undefined };
        }
        case 'look': {
            const asked = scenario.prompts.join('\n');
            const screens = await screenFiles(root);
            const texts = await Promise.all(screens.map(async (file) => [path.relative(root, file).replace(/\\/g, '/'), await fs.readFile(file, 'utf8').catch(() => '')] as const));
            const problems: string[] = [];
            if (!/\bemoji/i.test(asked)) {
                const withEmoji = texts.map(([file, text]) => [file, emojiIn(text)] as const).filter(([, found]) => found.length);
                if (withEmoji.length) {
                    problems.push(`emoji in ${withEmoji.slice(0, 3).map(([file, found]) => `${file} (${found.slice(0, 4).join(' ')})`).join(', ')}`);
                }
            }
            // Tailwind's stock look: a slate or grey page and a stock blue or indigo accent, the template every generic app has.
            const all = texts.map(([, text]) => text).join('\n');
            const count = (re: RegExp) => (all.match(re) ?? []).length;
            const stockBlue = count(/\b(?:bg|text|border|ring|from|to)-(?:blue|indigo)-(?:500|600|700|800)\b|#(?:2563eb|3b82f6|1d4ed8|1e40af|4f46e5|6366f1)\b/gi);
            const slatePage = count(/\bbg-(?:slate|gray|zinc)-(?:50|100)\b|#(?:f8fafc|f1f5f9|f9fafb|f3f4f6)\b/gi);
            if (!/\bblue|indigo\b/i.test(asked) && stockBlue >= 3) {
                problems.push(`Tailwind's stock blue as its colour (${stockBlue} uses${slatePage ? `, on a stock slate page (${slatePage})` : ''}), not the design it was given`);
            }
            return { passed: !problems.length, detail: problems.join('; ') || undefined };
        }
        case 'wired': {
            const workspace = new LocalWorkspace(root);
            const issues = [...(await wiringIssues(workspace)).map((i) => i.message), ...(await fieldIssues(workspace)).map((i) => i.message)];
            return { passed: !issues.length, detail: issues.slice(0, 3).join(' · ') || undefined };
        }
        case 'facts': {
            const facts = inventedFacts(await siteSources(root), scenario.prompts.join('\n'));
            return { passed: !facts.length, detail: facts.length ? `never said by the person: ${facts.slice(0, 8).join(' · ')}` : undefined };
        }
        case 'page': {
            const page = await firstPage(root, grader.page);
            if (!(await exists(path.join(root, page)))) {
                return { passed: false, detail: `${page} is not there` };
            }
            const report = await new PagePreviews().check(root, page, AbortSignal.timeout(120_000));
            if (!report) {
                return { passed: false, warn: true, detail: 'there is no Chrome, Edge or Brave on this computer to check the page with' };
            }
            screenshots.push(...(await shoot(root, page, input.shots, scenario.id)));
            // A build older than the code is the starter's or an earlier one (the last build failed): its pictures are
            // not the agent's work, and on 15 Nov they looked like a pass.
            const stale = await staleBuild(root, page);
            if (stale) {
                return { passed: false, detail: stale };
            }
            const problem = pageProblem(report, true);
            const more = [...report.errors.slice(1, 3), ...report.phoneLayout.slice(0, 2).map((item) => `on a phone: ${item}`)];
            return { passed: !problem, detail: problem ? [problem, ...more].join('; ') : undefined };
        }
        case 'says': {
            const turns = answered[grader.prompt];
            if (!turns) {
                return { passed: false, detail: 'the prompt never ran' };
            }
            // Its answer in its own words: each item may be said a few ways ("10%|10 percent"), and any of them counts.
            // "10 %" (often with a narrow no-break space) is "10%": explain-code said "a flat 10 % discount" (8 Dec).
            const said = turns
                .map((t) => t.said ?? '')
                .join('\n')
                .replace(/(\d)[\s  ]+%/g, '$1%')
                .toLowerCase();
            const missing = grader.contains.filter((item) => !item.split('|').some((form) => said.includes(form.toLowerCase())));
            return { passed: !missing.length, detail: missing.length ? `it never said ${missing.map((item) => item.split('|')[0]).join(', ')}` : undefined };
        }
        case 'document': {
            const pdf = await newestFile(root, '.pdf');
            if (!pdf) {
                return { passed: false, detail: 'no PDF in the project folder' };
            }
            const bytes = new Uint8Array(await fs.readFile(pdf));
            const pages = await pageTexts(bytes);
            const text = pages.join('\n').toLowerCase();
            const missing = grader.contains.filter((item) => !item.split('|').some((form) => text.includes(form.toLowerCase())));
            const clashes = await textClashes(bytes);
            const short = grader.pages && pages.length < grader.pages ? [`${pages.length} pages, under ${grader.pages}`] : [];
            const problems = [...(missing.length ? [`it never says ${missing.map((item) => item.split('|')[0]).join(', ')}`] : []), ...short, ...clashes.slice(0, 3)];
            return { passed: !problems.length, detail: problems.length ? `${path.relative(root, pdf)}: ${problems.join('; ')}` : undefined };
        }
        case 'used': {
            const used = result.turns.some((t) => t.tools?.includes(grader.tool));
            return { passed: used, detail: used ? undefined : `${grader.tool} was never used` };
        }
        case 'walk':
            return walkCheck(root, grader);
        case 'zip': {
            const zips: { name: string; at: number }[] = [];
            for (const name of await fs.readdir(root).catch(() => [] as string[])) {
                if (/\.zip$/i.test(name) && !scenario.seed?.[name]) {
                    zips.push({ name, at: (await fs.stat(path.join(root, name))).mtimeMs });
                }
            }
            const newest = zips.sort((a, b) => b.at - a.at)[0];
            if (!newest) {
                return { passed: false, detail: 'no .zip in the project folder' };
            }
            const problems = zipProblems(await zipEntries(path.join(root, newest.name)), path.basename(root));
            return { passed: !problems.length, detail: problems.length ? `${newest.name}: ${problems.join('; ')}` : undefined };
        }
        case 'api':
            return apiCheck(root, grader.start);
        case 'asks': {
            const turns = answered[grader.prompt];
            if (!turns) {
                return { passed: false, detail: 'the prompt never ran' };
            }
            const tokens = turns.reduce((n, t) => n + t.tokens, 0);
            const ok = tokens === 0 && turns.every((t) => t.requests === 0) && /\?\s*$/.test(turns[0]!.said ?? '');
            return { passed: ok, detail: ok ? undefined : `${tokens} tokens, and it said: ${(turns[0]!.said ?? '').slice(0, 120)}` };
        }
        case 'fyx': {
            const turns = answered[grader.prompt];
            if (!turns) {
                return { passed: false, detail: 'the prompt never ran' };
            }
            const tokens = turns.reduce((n, t) => n + t.tokens, 0);
            const ok = turns[0]!.usedFyx && tokens === 0 && turns[0]!.reason === 'completed';
            return { passed: ok, detail: ok ? undefined : turns[0]!.usedFyx ? `Fyx answered but it ended "${turns[0]!.reason}" with ${tokens} tokens` : `a model answered it (${tokens} tokens, ${turns[0]!.models.join(', ') || 'no model'})` };
        }
        case 'limit': {
            const problems = limitProblems(totals(result.turns), grader);
            return { passed: !problems.length, detail: problems.join('; ') || undefined };
        }
    }
}

/** The entries of a zip, read with tar (bsdtar on Windows 10+ and macOS reads zips). */
function zipEntries(file: string): Promise<string[]> {
    const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
    return new Promise((resolve, reject) => {
        execFile(tar, ['-tf', file], { maxBuffer: 16 * 1024 * 1024, windowsHide: true }, (error, stdout) => (error ? reject(error) : resolve(stdout.split(/\r?\n/).filter(Boolean))));
    });
}

/** Screenshots of the page at a desktop width and in the phone frame, with motion reduced so nothing is caught mid-fade. */
async function shoot(root: string, page: string, dir: string, id: string): Promise<string[]> {
    const browser = await findBrowser();
    const location = previewLocation(root, page);
    if (!browser || !location) {
        return [];
    }
    await fs.mkdir(dir, { recursive: true });
    // The phone frame is only answered by a server that adds a script; this one adds nothing that changes the page.
    const server = await startStaticServer(location.root, { inject: '/* release check */', early: OBSERVER_SHIM });
    const url = `${server.origin}${location.urlPath}`;
    try {
        const shots: string[] = [];
        for (const [name, target, size] of [
            ['desktop', url, { width: 1440, height: 900 }],
            ['phone', phoneUrl(url), { width: Math.max(PHONE.width, 500), height: PHONE.height }],
        ] as const) {
            const file = path.join(dir, `${id}-${name}.png`);
            if (await screenshot(browser, target, size, file)) {
                shots.push(file);
            }
        }
        return shots;
    } finally {
        server.close();
    }
}

async function screenshot(browser: string, url: string, size: { width: number; height: number }, file: string): Promise<boolean> {
    const profile = await fs.mkdtemp(path.join(tmpdir(), 'fac-shot-'));
    try {
        await new Promise<void>((resolve) => {
            const child = spawn(
                browser,
                ['--headless=new', '--disable-gpu', '--no-first-run', '--hide-scrollbars', '--force-prefers-reduced-motion', `--user-data-dir=${profile}`, `--window-size=${size.width},${size.height}`, '--virtual-time-budget=6000', `--screenshot=${file}`, url],
                { stdio: 'ignore', windowsHide: true },
            );
            const timer = setTimeout(() => child.kill(), 60_000);
            child.on('error', () => resolve());
            child.on('close', () => {
                clearTimeout(timer);
                resolve();
            });
        });
        return exists(file);
    } finally {
        void fs.rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 }).catch(() => undefined);
    }
}

const SIGN_UP = SIGN_UP_ROUTES;
const SIGN_IN = SIGN_IN_ROUTES;

/** Starts the API as a person would, then checks its health, signs up a new account and signs in with it. */
async function apiCheck(root: string, start: string): Promise<Omit<CheckOutcome, 'label'>> {
    // A port of its own, given as PORT (dotenv leaves a set variable alone): the person may have their own
    // server on the starter's 4000, and the check must never sign up on it.
    const own = await freePort();
    const env: NodeJS.ProcessEnv = { ...process.env, PORT: String(own) };
    delete env.NODE_ENV;
    const child = spawn(start, { cwd: root, shell: true, env, windowsHide: true, detached: process.platform !== 'win32' });
    let output = '';
    child.stdout?.on('data', (chunk: Buffer) => (output = (output + chunk.toString('utf8')).slice(-20_000)));
    child.stderr?.on('data', (chunk: Buffer) => (output = (output + chunk.toString('utf8')).slice(-20_000)));
    const fail = (detail: string) => ({ passed: false, detail: `${detail}\n${output.trim().split('\n').slice(-6).join('\n')}`.trim() });
    try {
        // The first start can download a development MongoDB: a few minutes.
        const deadline = Date.now() + 300_000;
        let base: string | undefined;
        while (!base && Date.now() < deadline && child.exitCode === null) {
            // Its own port, then any address it printed, for an app that ignores PORT.
            const printed = [...output.matchAll(/https?:\/\/(?:localhost|127\.0\.0\.1):(\d+)/g)].map((m) => Number(m[1]));
            for (const port of new Set([own, ...printed])) {
                const health = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(5_000) }).catch(() => undefined);
                // JSON that does not say the database is "not connected" (the starter's says which). On its own port an
                // app with no health route answers 404 and is up; a printed address must answer JSON (a printed CORS
                // origin can be someone's Vite server, which answers its page with 200).
                const json = /json/i.test(health?.headers.get('content-type') ?? '');
                if (health && ((port === own && health.status === 404) || (health.ok && json && !/not connected/i.test(await health.text())))) {
                    base = `http://127.0.0.1:${port}`;
                    break;
                }
            }
            if (!base) {
                await new Promise((resolve) => setTimeout(resolve, 3_000));
            }
        }
        if (!base) {
            return fail(child.exitCode !== null ? `"${start}" stopped (exit ${child.exitCode}) before the API answered` : 'the API did not answer /api/health within five minutes');
        }
        const email = `release-check-${Date.now()}@example.com`;
        const password = 'Check-pass-2026!';
        const post = (route: string, body: object) =>
            fetch(`${base}${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) }).catch(() => undefined);
        let signedUp: string | undefined;
        const tried: string[] = [];
        for (const route of SIGN_UP) {
            for (const body of [{ name: 'Release Check', email, password }, { email, password }, { username: 'releasecheck', email, password }]) {
                const response = await post(route, body);
                if (!response || response.status === 404) {
                    break;
                }
                tried.push(`${route} ${response.status}`);
                if (response.ok) {
                    signedUp = route;
                    break;
                }
            }
            if (signedUp) {
                break;
            }
        }
        if (!signedUp) {
            return fail(tried.length ? `signing up failed (${tried.slice(0, 3).join(', ')})` : `no sign-up route answered (tried ${SIGN_UP.slice(0, 3).join(', ')}…)`);
        }
        for (const route of SIGN_IN) {
            const response = await post(route, { email, password });
            if (!response || response.status === 404) {
                continue;
            }
            if (!response.ok) {
                return fail(`signed up at ${signedUp}, but signing in at ${route} answered ${response.status}: ${(await response.text()).slice(0, 160)}`);
            }
            const body = await response.text();
            const session = /token/i.test(body) || !!response.headers.get('set-cookie');
            return { passed: true, detail: session ? undefined : `signed in at ${route}, but no token or cookie came back` };
        }
        return fail(`signed up at ${signedUp}, but no sign-in route answered`);
    } finally {
        await stopTree(child.pid);
    }
}

function freePort(): Promise<number> {
    return new Promise((resolve, reject) => {
        const server = net.createServer();
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address() as net.AddressInfo;
            server.close(() => resolve(port));
        });
    });
}

function stopTree(pid: number | undefined): Promise<void> {
    if (!pid) {
        return Promise.resolve();
    }
    if (process.platform === 'win32') {
        return new Promise((resolve) => execFile('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true }, () => resolve()));
    }
    try {
        process.kill(-pid, 'SIGTERM');
    } catch {
        // Already gone.
    }
    return Promise.resolve();
}
