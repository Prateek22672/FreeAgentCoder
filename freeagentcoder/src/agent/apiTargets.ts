import * as fs from 'node:fs/promises';
import * as path from 'node:path';

/**
 * The servers a web app's pages call: the local targets of its dev proxy (Vite's server.proxy, Create React App's
 * "proxy"). A site can open while its API is down ("Run the website locally" said it was running; signing in then said
 * "Failed to fetch", and the page "API not reachable: Request failed (502)"), so a running site is checked behind its
 * pages too. Only local addresses are ever probed.
 */

const VITE_CONFIGS = ['vite.config.ts', 'vite.config.js', 'vite.config.mjs', 'vite.config.mts', 'vite.config.cjs'];
const LOCAL = /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d{2,5})?$/i;
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'out', 'coverage']);

/** The local addresses a dev proxy sends requests to, from the config's text. */
export function proxyTargetsIn(configText: string): string[] {
    // From "proxy:" on, far enough for several entries written as strings or as { target: … } objects.
    const at = configText.search(/\bproxy\s*:/);
    const block = at < 0 ? '' : configText.slice(at, at + 1200);
    const found = [...block.matchAll(/['"`](https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d{2,5})?)\/?['"`]/gi)].map((m) => m[1]!);
    return [...new Set(found.filter((url) => LOCAL.test(url)))];
}

async function read(file: string): Promise<string> {
    return fs.readFile(file, 'utf8').catch(() => '');
}

/** The proxy targets of the project at root and of its first-level folders (client/, web/, frontend/…). */
export async function apiTargets(root: string): Promise<string[]> {
    const dirs = [root];
    const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
        if (e.isDirectory() && !SKIP.has(e.name) && !e.name.startsWith('.')) {
            dirs.push(path.join(root, e.name));
        }
    }
    const targets = new Set<string>();
    for (const dir of dirs) {
        for (const name of VITE_CONFIGS) {
            proxyTargetsIn(await read(path.join(dir, name))).forEach((t) => targets.add(t));
        }
        try {
            const proxy = (JSON.parse((await read(path.join(dir, 'package.json'))) || '{}') as { proxy?: unknown }).proxy;
            if (typeof proxy === 'string' && LOCAL.test(proxy.replace(/\/$/, ''))) {
                targets.add(proxy.replace(/\/$/, ''));
            }
        } catch {
            // Not JSON: nothing to read.
        }
    }
    return [...targets];
}

/** Whether something answers at the address: any HTTP reply counts (a 404 is a server that is up). */
export async function answers(url: string, timeoutMs = 2500): Promise<boolean> {
    try {
        await fetch(url, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
        return true;
    } catch {
        return false;
    }
}

/** The project's API targets that do not answer now. */
export async function silentApis(root: string): Promise<string[]> {
    const targets = await apiTargets(root);
    const results = await Promise.all(targets.map(async (t) => ((await answers(t)) ? undefined : t)));
    return results.filter((t): t is string => !!t);
}
