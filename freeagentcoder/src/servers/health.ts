import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { apiTargets } from '../agent/apiTargets';

/**
 * Two things a server row says beside "running" (0.6.9 plan, 3B):
 * - a site whose pages call an API through its dev proxy says whether that API is up. A site opened while its API was
 *   down, and signing in said "Failed to fetch".
 * - a server that does not reload changed files by itself (plain `node server.js`) says it needs a restart, and which
 *   files changed since it started. A watcher (Vite, Next, nodemon, tsx watch, node --watch…) is never nagged.
 */

/** Commands that reload changed files by themselves. */
const WATCHES =
    /\b(?:vite|next\s+dev|nodemon|tsx\s+watch|node\s+(?:[^|&;]*\s)?--watch|ts-node-dev|webpack(?:-dev-server|\s+serve)|react-scripts\s+start|nuxt|astro\s+dev|svelte-kit|ng\s+serve|vue-cli-service\s+serve|parcel|expo|flutter|remix\s+dev|bun\s+(?:--watch|--hot)|deno\s+[^|&;]*--watch|uvicorn[^|&;]*--reload|flask[^|&;]*--(?:debug|reload)|manage\.py\s+runserver|air\b|cargo\s+watch|dotnet\s+watch|gunicorn[^|&;]*--reload)/i;

/** Commands that run code once and keep it: a change needs a restart. */
const RUNS_ONCE = /^\s*(?:node|python3?|py|ruby|php|go\s+run|java|dotnet\s+run|bun|deno\s+run)\b/i;

/** Whether the command reloads changed files by itself; undefined when it cannot be told (then nothing is said). */
export async function reloadsByItself(command: string, cwd: string): Promise<boolean | undefined> {
    const run = /^\s*(?:npm\s+(?:run\s+)?|pnpm\s+(?:run\s+)?|yarn\s+(?:run\s+)?|bun\s+run\s+)([\w:-]+)/i.exec(command);
    let line = command;
    if (run) {
        const scripts = JSON.parse((await fs.readFile(path.join(cwd, 'package.json'), 'utf8').catch(() => '')) || '{}') as { scripts?: Record<string, string> };
        const script = scripts.scripts?.[run[1]!];
        if (!script) {
            return undefined;
        }
        line = script;
    }
    if (WATCHES.test(line)) {
        return true;
    }
    // "concurrently …", a chain of commands, or a script calling another script: too many parts to tell.
    if (/concurrently|&&|\|\||npm\s+run|pnpm\s+run|yarn\s+run/i.test(line)) {
        return undefined;
    }
    return RUNS_ONCE.test(line) ? false : undefined;
}

const SKIP = /[\\/](?:node_modules|\.git|dist|build|\.next|\.freeagentcoder|coverage)[\\/]/;

/** Files under the server's folder changed after it started, newest first (at most 3), from the changes seen. */
export async function changedSinceStart(cwd: string, startedAt: number, changed: Iterable<string>): Promise<string[]> {
    const inside = [...changed].filter((file) => {
        const rel = path.relative(cwd, file);
        return rel && !rel.startsWith('..') && !path.isAbsolute(rel) && !SKIP.test(`${path.sep}${rel}`) && /\.(?:[cm]?[jt]sx?|json|py|rb|php|go|java|cs|env)$/i.test(file);
    });
    const stats = await Promise.all(inside.map(async (file) => ({ file, mtime: (await fs.stat(file).catch(() => undefined))?.mtimeMs ?? 0 })));
    return stats
        .filter((s) => s.mtime > startedAt + 1_000)
        .sort((a, b) => b.mtime - a.mtime)
        .slice(0, 3)
        .map((s) => path.relative(cwd, s.file).replace(/\\/g, '/'));
}

/** The port of the API a site's dev proxy sends its requests to, if it has one. */
export async function proxiedApiPort(cwd: string): Promise<number | undefined> {
    const target = (await apiTargets(cwd).catch(() => []))[0];
    const port = target ? Number(/:(\d{2,5})$/.exec(target)?.[1]) : NaN;
    return Number.isFinite(port) ? port : undefined;
}
