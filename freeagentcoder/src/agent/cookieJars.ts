import { promises as fs } from 'node:fs';
import * as path from 'node:path';

/**
 * curl's cookie jars from an agent's checks ("curl -c cookies.txt"). A
 * debugging task left cookies.txt, cookies2.txt, cookies3.txt and cookies4.txt
 * in the project and server/: each held a live sign-in token, and the project's
 * zip carried them. Only files curl wrote (they start with its header) during
 * the task are taken, from the project folder and the folders in it.
 */

const CURL_HEADER = /^# (?:Netscape )?HTTP Cookie File/;
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', '.next', '.freeagentcoder']);

/** Removes the cookie jars written since `since` (ms); the paths removed, relative to `root`. */
export async function removeCookieJars(root: string, since: number): Promise<string[]> {
    const folders = ['.', ...(await fs.readdir(root, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory() && !SKIP.has(e.name) && !e.name.startsWith('.')).map((e) => e.name)];
    const removed: string[] = [];
    for (const folder of folders) {
        for (const name of await fs.readdir(path.join(root, folder)).catch(() => [] as string[])) {
            if (!/\.txt$|^cookie/i.test(name)) {
                continue;
            }
            const file = path.join(root, folder, name);
            const stat = await fs.stat(file).catch(() => undefined);
            if (!stat?.isFile() || stat.mtimeMs < since || stat.size > 256 * 1024) {
                continue;
            }
            const head = (await fs.readFile(file, 'utf8').catch(() => '')).slice(0, 64);
            if (CURL_HEADER.test(head)) {
                await fs.rm(file, { force: true });
                removed.push(folder === '.' ? name : `${folder}/${name}`);
            }
        }
    }
    return removed;
}
