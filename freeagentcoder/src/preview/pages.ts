import * as path from 'node:path';
import { toolError, type Tool, type ToolResult } from '@agentic/core';
import { checkPage, describeReport, findBrowser, OBSERVER_SHIM, probeScript, SCRIPT_BUDGET_MS, scriptProvedNothing, type PageReport } from './checkPage';
import { extensionPreview } from './extensionShim';
import { describePressReport, pressEverything, pressProblems, type PressOptions, type PressProgress, type PressReport } from './pressTest';
import { isLocalAddress, startProbeProxy } from './probeProxy';
import { startStaticServer, type StaticServer } from './staticServer';

/**
 * Web pages in the open folder, served and checked on this computer: one
 * server at a time, moved when a page in another project folder is asked for.
 */

/** What a Vite dev server says while it prepares its packages on a first load, not a fault in the app. */
const COLD_START = /can't detect preamble|Outdated Optimize Dep|optimized dependencies changed|new dependencies optimized/i;

/** The folder to serve for a page, and the page's address inside it. */
export function previewLocation(workspace: string, target: string): { root: string; urlPath: string } | undefined {
    const relative = path.relative(workspace, path.resolve(workspace, target));
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative) || !/\.html?$/i.test(relative)) {
        return undefined;
    }
    // The project's own folder (the first one on the way to the page), not the whole workspace.
    const parts = relative.split(path.sep);
    const nested = parts.length > 1;
    return {
        root: nested ? path.join(workspace, parts[0]!) : path.resolve(workspace),
        // A site's home is its folder's address: at /index.html a router has no such route, so every built React app was
        // checked and pressed on its "Page not found" screen, and that passed as clean.
        urlPath: `/${(nested ? parts.slice(1) : parts).map(encodeURIComponent).join('/')}`.replace(/(^|\/)index\.html?$/i, '$1'),
    };
}

/**
 * Where a page is served from for a check. A page of a browser extension is served from the extension's folder, with
 * a stand-in for the extension APIs run first (extensionShim.ts): on 16 Dec a popup checked alone threw on
 * chrome.runtime in every check and the build paused at 513K tokens.
 */
async function locate(workspace: string, target: string): Promise<{ root: string; urlPath: string; early?: string } | undefined> {
    const location = previewLocation(workspace, target);
    return location && ((await extensionPreview(workspace, target).catch(() => undefined)) ?? location);
}

export class PagePreviews {
    private server?: StaticServer;

    /** A local address for a page inside the workspace, or undefined when it is not a page there. */
    async urlFor(workspace: string, target: string): Promise<string | undefined> {
        const location = previewLocation(workspace, target);
        if (!location) {
            return undefined;
        }
        if (this.server?.root !== path.resolve(location.root)) {
            this.server?.close();
            this.server = await startStaticServer(location.root);
        }
        return `${this.server.origin}${location.urlPath}`;
    }

    /**
     * Loads the page in a hidden browser, on a server of its own that adds the
     * probe (the preview a person looks at is never touched). `script` runs in
     * the page after it loads. Undefined when there is no browser to do it
     * with, or it is not a page here.
     */
    async check(workspace: string, target: string, signal?: AbortSignal, script?: string): Promise<PageReport | undefined> {
        const browser = await findBrowser();
        const location = browser ? await locate(workspace, target) : undefined;
        if (!browser || !location) {
            return undefined;
        }
        const missing = new Set<string>();
        const early = location.early ? `${OBSERVER_SHIM}\n;${location.early}` : OBSERVER_SHIM;
        const server = await startStaticServer(location.root, { inject: probeScript(script), early, missing: (address) => missing.add(address) });
        try {
            const report = await checkPage(browser, `${server.origin}${location.urlPath}`, signal, scripted(script));
            // A page that moves itself to an address with no file shows the server's bare "Not found.", which has no
            // script and no error of its own: a shop app that did that was passed as clean (14 Dec).
            return missing.size ? { ...report, errors: [...report.errors, wentNowhere([...missing])] } : report;
        } finally {
            server.close();
        }
    }

    /**
     * Loads a running app's address (a dev server) in a hidden browser, through
     * a proxy that adds the probe, so it gets the layout, phone and quality
     * checks too; undefined when there is no browser.
     */
    async checkUrl(url: string, signal?: AbortSignal, script?: string): Promise<PageReport | undefined> {
        const browser = await findBrowser();
        if (!browser) {
            return undefined;
        }
        if (!isLocalAddress(url)) {
            return checkPage(browser, url, signal);
        }
        const target = new URL(url);
        const proxy = await startProbeProxy(target.origin, probeScript(script, target.origin), OBSERVER_SHIM);
        try {
            const address = `${proxy.origin}${target.pathname}${target.search}`;
            const report = await checkPage(browser, address, signal, scripted(script));
            // A dev server's first load after a start, while Vite prepares its packages and reloads the page: the error
            // is not the app's (22 Nov, a cold start read as "can't detect preamble"). Once more, now that it is ready.
            return report.errors.some((error) => COLD_START.test(error)) && !signal?.aborted ? await checkPage(browser, address, signal, scripted(script)) : report;
        } finally {
            proxy.close();
        }
    }

    /** Presses every button and link of a page in the workspace, on a server of its own; undefined with no browser. */
    async pressTest(workspace: string, target: string, options: PressOptions = {}): Promise<PressReport | undefined> {
        const browser = await findBrowser();
        const location = browser ? await locate(workspace, target) : undefined;
        if (!browser || !location) {
            return undefined;
        }
        const server = await startStaticServer(location.root, { early: location.early });
        try {
            return await pressEverything(browser, `${server.origin}${location.urlPath}`, options);
        } finally {
            server.close();
        }
    }

    /** The same for a running app on this computer. Nowhere else: pressing things on someone's site is not a test. */
    async pressTestUrl(url: string, options: PressOptions = {}): Promise<PressReport | undefined> {
        const browser = await findBrowser();
        return browser && isLocalAddress(url) ? pressEverything(browser, url, options) : undefined;
    }

    dispose(): void {
        this.server?.close();
        this.server = undefined;
    }
}

/** The error for a page that took the browser to addresses that are not there. */
function wentNowhere(addresses: string[]): string {
    return `The page sends the browser to ${addresses.slice(0, 3).join(', ')}, where there is no file, so the visitor sees only "Not found". Setting window.location (or a plain <a href="/…">) loads a new page: move between screens with the app's router (<Navigate>, navigate() or <Link>), or give a real file's address.`;
}

/**
 * How a page is loaded: plain, at a desktop window and a phone's width; with a script, which uses the app like a
 * person (signing up, creating things), once at the desktop size, with time for its waits. Run twice, a sign-up
 * script signed up twice and the second said the email was taken.
 */
function scripted(script?: string): { phone: boolean; budgetMs?: number } {
    return script ? { phone: false, budgetMs: SCRIPT_BUDGET_MS } : { phone: true };
}

/** One page check, for telling a repeat from a new one: the same page and the same script. */
export function pageCheckKey(args: { path?: string; url?: string; script?: string }): string {
    const target = (args.url ?? args.path ?? '').trim().replace(/\/+$/, '');
    return `${target}\n${(args.script ?? '').trim()}`;
}

/** The agent's answer when it loads a page again with nothing done since: what that cannot show, and what can. */
export function repeatedCheckNote(target: string): string {
    return [
        `Not loaded again: ${target} was already checked and nothing has changed since (no file edited, no command run), so it would show the same thing.`,
        'Each check starts in a new browser, signed out. To see what happens after signing in, or after a click, give a script that does it, with `page`:',
        "  await page.fill('Email', 'demo@example.com'); await page.fill('Password', 'Demo-pass-123'); await page.click('Sign in');",
        "  await page.waitFor('Trips'); await page.click('New trip'); await page.fill('Name', 'Goa'); await page.click('Create'); await page.waitFor('Goa'); return page.text();",
        'Or test the API with curl, change the code, or finish if the page is right.',
    ].join('\n');
}

/** Whether a page that loaded cleanly still shows nothing at all. */
export function isBlank(report: PageReport): boolean {
    return !report.errors.length && !report.text && report.elements < 2;
}

/**
 * What is wrong with the page in a few words, or undefined when it works.
 * Content that does not fit counts only when `layout` is set: it is worth one
 * trip back to fix, but can be intended, so it never blocks twice.
 */
export function pageProblem(report: PageReport, layout = false): string | undefined {
    if (isBlank(report)) {
        return 'it loads but shows nothing';
    }
    if (report.errors.length) {
        return `${report.errors.length} error${report.errors.length === 1 ? '' : 's'}: ${report.errors[0]}`;
    }
    const fit = [...report.layout, ...report.phoneLayout.map((item) => `on a phone, ${item.charAt(0).toLowerCase()}${item.slice(1)}`)];
    return layout && fit.length ? `content does not fit: ${fit[0]}` : undefined;
}

/** The message that sends the agent back to fix a page, or undefined when the page works. */
export function pageFeedback(file: string, report: PageReport, layout = false): string | undefined {
    if (!pageProblem(report, layout)) {
        return undefined;
    }
    const broken = isBlank(report) || report.errors.length > 0;
    return [
        `Not done yet: ${broken ? 'the page does not work' : 'part of the page does not fit'}. ${describeReport(file, report)}`,
        isBlank(report) ? 'The page is blank: nothing was drawn.' : '',
        broken
            ? 'Find the cause of each error at the file and line named, fix it, and load the page again with check_page before you finish.'
            : 'Fix the layout at both widths so nothing is cut off, runs off the screen or scrolls sideways (or, if it is meant to, say so), then check again with check_page.',
    ]
        .filter(Boolean)
        .join('\n');
}

/**
 * The index.html of a Vite (or similar) app: its module script is source the dev server compiles. A real task checked
 * a React client's index.html as a file five times, got "blank page" each time, and hunted a bug that was not there
 * until it was stopped for repeating itself.
 */
export const BUILT_BY_DEV_SERVER = /<script\b[^>]*\btype=["']module["'][^>]*\bsrc=["']\/?src\/[^"']+\.(?:t|j)sx?["']/i;

/** A browser check that was answered without loading anything: it is not evidence that the page works. */
export const NOT_NEEDED = 'not needed: tested screens';
const skipped = (content: string): ToolResult => ({ content, summary: NOT_NEEDED });
/**
 * A check refused because nothing changed since the last one: not a look at the page, so not a failed one either. On
 * 21 Dec a new look with every check clean was put back as "still showing errors" after one such refusal.
 */
export const NOT_LOADED_AGAIN = 'Not loaded again: nothing changed since the last check';

/** The agent's own way to load a page and read its errors, mid-task. */
export function checkPageTool(
    previews: PagePreviews,
    /** Says so when this exact check already ran with nothing done since, instead of loading it again. */
    repeated?: (key: string) => boolean,
    /** Why no more scripts run in this task, when too many have failed. */
    scriptsSpent?: (target: string) => string | undefined,
    /**
     * When a script for a running app throws: the scripts made for that app with its own labels (add_resource's), to
     * run instead of another guess. A real run guessed four in a row (getByRole, /signin, the wrong "Notes") with
     * the right one in hand.
     */
    madeScripts?: (script: string) => string | undefined,
    /** Told how each loaded page fits its window, so one left not fitting is sent back before the task ends. */
    fits?: (page: { url?: string; file?: string }, fits: boolean) => void,
    /** Why this app needs no look from the model: a finished one, its screens unchanged. */
    notNeeded?: () => string | undefined,
): Tool<{ path?: string; url?: string; script?: string }> {
    // The last report of each page, and how many checks in a row brought the same notes: what did not change is said
    // in one line, not resent (21 Nov: 54 checks with the same notes and page text).
    const last = new Map<string, { report: PageReport; seen: number }>();
    const answerFor = (key: string, shown: string, report: PageReport | undefined, browserOffered?: boolean, made?: string) => {
        const before = last.get(key);
        if (report) {
            const notes = (r: PageReport) => JSON.stringify([r.warnings, r.layout, r.phoneLayout, r.quality]);
            const seen = before && notes(before.report) === notes(report) ? before.seen + 1 : 1;
            last.set(key, { report, seen });
            return answer(shown, report, browserOffered, made, before?.report, seen);
        }
        return answer(shown, report, browserOffered, made);
    };
    return {
        name: 'check_page',
        description:
            'Load a page in a real browser at desktop and phone width: errors with file and line, files that failed to load, layout cut off or off the screen, quality issues, the visible text. path: a project HTML file; url: a running app on this computer. Each check starts signed out. script: use the app as a person would and return what it shows, with page.fill(label, value), page.click(text), page.waitFor(text), page.text(). Before calling a page done, check it once plain and once with a script doing its main job; pages add_resource made are walked automatically at the end.',
        parameters: {
            type: 'object',
            properties: {
                path: { type: 'string', description: 'An HTML file, relative to the project root, e.g. my-game/index.html' },
                url: { type: 'string', description: 'Or a running app on this computer, e.g. http://localhost:5173/' },
                script: {
                    type: 'string',
                    description:
                        "Optional JavaScript run after load as an async function body, with `page` to use the app by what it shows; return a value to see it, e.g. \"await page.fill('Email', 'demo@example.com'); await page.fill('Password', 'Demo-pass-123'); await page.click('Sign in'); await page.waitFor('Trips'); await page.click('New trip'); await page.fill('Name', 'Goa'); await page.click('Create'); await page.waitFor('Goa'); return page.text();\"",
                },
            },
            required: [],
        },
        kind: 'read',
        // Each load stops itself at 40s; this is for a browser that never lets go (28 Nov: a task held 45 minutes).
        maxRunMs: 180_000,
        label: (args) => `Check ${args.path ?? args.url} in a browser`,
        paths: (args, workspace) => (args.path ? [workspace.resolve(args.path)] : []),
        async prepare(args, ctx) {
            const workspace = ctx.workspace;
            const skip = notNeeded?.();
            if (skip) {
                return skipped(skip);
            }
            let script = args.script?.trim() || undefined;
            // A real task loaded the same two pages 30 times, each showing the sign-in screen, and spent 3M tokens.
            if (repeated?.(pageCheckKey(args))) {
                return { ...toolError(repeatedCheckNote(args.url ?? args.path ?? 'the page')), summary: NOT_LOADED_AGAIN };
            }
            const spent = script ? scriptsSpent?.((args.url ?? args.path ?? '').trim().replace(/\/+$/, '')) : undefined;
            if (spent) {
                // No more scripts: the page is checked plain instead, so the step still shows something. Refused outright,
                // the tuition app sent five more scripts in a row, each a step of about 15K tokens (28 Nov).
                if (repeated?.(pageCheckKey({ ...args, script: undefined }))) {
                    return toolError(spent);
                }
                script = undefined;
            }
            const plainNote = spent ? `${spent.replace(/^Not run:/, 'Your script was not run:')}\n\nThe page as it loads, without a script:\n` : '';
            const noted = (result: ToolResult): ToolResult => (plainNote ? { ...result, content: `${plainNote}${result.content}` } : result);
            if (!args.path) {
                const url = args.url?.trim() ?? '';
                if (!isLocalAddress(url)) {
                    return toolError('Give path (a project HTML file) or url (a running app on this computer, such as http://localhost:5173/).');
                }
                return {
                    run: async () => {
                        const report = await previews.checkUrl(url, ctx.signal, script);
                        if (report && !script) fits?.({ url }, !report.layout.length && !report.phoneLayout.length);
                        const made = script && report?.scriptError !== undefined ? madeScripts?.(script) : undefined;
                        return noted(answerFor(url.replace(/\/+$/, ''), url, report, ctx.offered?.has('browser'), made));
                    },
                };
            }
            const file = workspace.resolve(args.path);
            const shown = workspace.relative(file);
            if (!workspace.isInside(file) || !/\.html?$/i.test(file)) {
                return toolError(`${shown} is not an HTML file in this project.`);
            }
            if ((await workspace.stat(file))?.type !== 'file') {
                return toolError(`${shown} does not exist.`);
            }
            if (BUILT_BY_DEV_SERVER.test(await workspace.readFile(file))) {
                return toolError(
                    `${shown} is the page of an app its dev server builds (it loads its code from /src/), so opened as a file it is always blank, whatever the code says. Start the app's dev server (npm run dev, with background=true) if it is not running, and check its address with url instead, e.g. http://localhost:5173/.`,
                );
            }
            return {
                run: async () => {
                    const report = await previews.check(workspace.root, file, ctx.signal, script);
                    if (report && !script) fits?.({ file }, !report.layout.length && !report.phoneLayout.length);
                    return noted(answerFor(file, shown, report, ctx.offered?.has('browser')));
                },
            };
        },
    };
}

/** The agent's way to press everything in an app and hear what did nothing. */
export function testAppTool(previews: PagePreviews, onProgress: (progress: PressProgress, watching: boolean) => void, notNeeded?: () => string | undefined): Tool<{ path?: string; url?: string; watch?: boolean }> {
    return {
        name: 'test_app',
        description:
            'Press every button and link of an app on this computer in a real browser and report what did nothing, crashed, failed or is covered, at no token cost. Delete, pay, send and log out are never pressed. Use once check_page is clean, before finishing. watch: true opens a window the user can watch; only when they ask.',
        parameters: {
            type: 'object',
            properties: {
                path: { type: 'string', description: 'An HTML file, relative to the project root' },
                url: { type: 'string', description: 'Or a running app on this computer, e.g. http://localhost:5173/' },
                watch: { type: 'boolean', description: 'Open a visible window with a moving pointer' },
            },
            required: [],
        },
        kind: 'read',
        // It stops pressing at 150s by itself; this is for a browser that never lets go.
        maxRunMs: 300_000,
        label: (args) => `Agentic test of ${args.path ?? args.url}`,
        paths: (args, workspace) => (args.path ? [workspace.resolve(args.path)] : []),
        async prepare(args, ctx) {
            const watching = args.watch === true;
            // Watching too: models asked for a window nobody wanted, to get round the answer (16 Dec).
            const skip = notNeeded?.();
            if (skip) {
                return skipped(skip);
            }
            const options: PressOptions = { signal: ctx.signal, watch: watching, onProgress: (progress) => onProgress(progress, watching) };
            if (!args.path) {
                const url = args.url?.trim() ?? '';
                if (!isLocalAddress(url)) {
                    return toolError('Give path (a project HTML file) or url (a running app on this computer, such as http://localhost:5173/). Sites elsewhere are not pressed.');
                }
                return {
                    run: async () => {
                        // A dead address is not an app with problems (14 Dec: a wrong port read as "2 problems" and paused the task).
                        if (!(await answers(url, ctx.signal))) {
                            return toolError(`Nothing answers at ${url}, so nothing was pressed. Start the app and give its own address; a plain HTML site needs no server: give path instead.`);
                        }
                        return testAnswer(await previews.pressTestUrl(url, options));
                    },
                };
            }
            const file = ctx.workspace.resolve(args.path);
            if (!ctx.workspace.isInside(file) || !/\.html?$/i.test(file) || (await ctx.workspace.stat(file))?.type !== 'file') {
                return toolError(`${ctx.workspace.relative(file)} is not an HTML file in this project.`);
            }
            if (BUILT_BY_DEV_SERVER.test(await ctx.workspace.readFile(file))) {
                return toolError(`${ctx.workspace.relative(file)} is built by its dev server. Start the dev server in the background and give its url instead.`);
            }
            return { run: async () => testAnswer(await previews.pressTest(ctx.workspace.root, file, options)) };
        },
    };
}

/** Whether anything is listening at an address: any answer counts, an error page too. */
async function answers(url: string, signal: AbortSignal): Promise<boolean> {
    try {
        const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]) });
        await response.body?.cancel();
        return true;
    } catch {
        return false;
    }
}

function testAnswer(report: PressReport | undefined) {
    if (!report) {
        return toolError('No Chrome, Edge, Brave or Chromium browser was found on this computer, so nothing could be pressed. Say so in your reply.');
    }
    const problems = pressProblems(report).length + report.pageErrors.length;
    return {
        content: describePressReport(report),
        isError: problems > 0,
        summary: problems ? `${problems} problem${problems === 1 ? '' : 's'}` : `${report.results.length} pressed, no problems`,
    };
}

function answer(shown: string, report: PageReport | undefined, browserOffered = false, madeScripts?: string, previous?: PageReport, seen = 1) {
    if (!report) {
        return toolError(
            'No Chrome, Edge, Brave or Chromium browser was found on this computer, so the page cannot be loaded here. Re-read your code for mistakes instead, and say in your reply that it was not run in a browser.',
        );
    }
    const blank = isBlank(report);
    // A script that returned nothing proved nothing: a failed guess, never a green check.
    const empty = report.scriptError === undefined && scriptProvedNothing(report.scriptResult) !== undefined;
    return {
        content: `${describeReport(shown, report, previous, seen)}${blank ? '\nThe page is blank: nothing was drawn.' : ''}${madeScripts ? `\n${madeScripts}` : ''}${(report.scriptError !== undefined || empty) && browserOffered && !madeScripts ? '\nTo go through this one step at a time and see the page after each press, use browser instead of another script.' : ''}`,
        isError: report.errors.length > 0 || blank || report.scriptError !== undefined || empty,
        summary: report.errors.length
            ? `${report.errors.length} error${report.errors.length === 1 ? '' : 's'}`
            : blank
              ? 'blank page'
              : report.scriptError !== undefined
                ? 'script threw'
                : empty
                  ? 'script returned nothing'
                  : report.layout.length || report.phoneLayout.length
                  ? 'loads, layout issues'
                  : 'no errors',
    };
}
