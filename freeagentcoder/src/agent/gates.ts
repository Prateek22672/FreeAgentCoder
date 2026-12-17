import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { evaluateGates, reviewMessage, type CommandRun, type GateResult, type Playbook } from './playbooks';

/**
 * Quality gates against the project as it really is. A gate such as "the
 * production build passes" only means something where there is a build: a
 * game written as plain HTML, CSS and JavaScript has none, and holding the
 * agent to it sends it off to invent a build system. So before a gate is
 * required, the files beside what the task changed are checked for the
 * manifest that would make it real.
 */

/** The names of the files beside the changed ones, in their folders and every folder up to the project root. */
export async function filesNear(root: string, touched: Iterable<string>): Promise<Set<string>> {
    const base = path.resolve(root);
    const folders = new Set<string>([base]);
    for (const file of touched) {
        let dir = path.dirname(path.resolve(base, file));
        // Stop at the root; a file outside the project adds nothing.
        while (!folders.has(dir) && !path.relative(base, dir).startsWith('..') && !path.isAbsolute(path.relative(base, dir))) {
            folders.add(dir);
            dir = path.dirname(dir);
        }
    }
    const names = new Set<string>();
    await Promise.all(
        [...folders].map(async (dir) => {
            for (const name of await fs.readdir(dir).catch(() => [] as string[])) {
                names.add(name);
            }
        }),
    );
    return names;
}

/**
 * The names at the project root, and one folder down as "folder/name", for telling what the project is: PackLight's
 * client/ and server/ sat inside the folder that was open, and a fix in it got the guide for a website.
 */
export async function projectNames(root: string): Promise<Set<string>> {
    const names = new Set<string>();
    const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
    const folders = entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules').slice(0, 40);
    for (const entry of entries) {
        names.add(entry.name);
    }
    await Promise.all(
        folders.map(async (folder) => {
            for (const name of await fs.readdir(path.join(root, folder.name)).catch(() => [] as string[])) {
                names.add(`${folder.name}/${name}`);
            }
        }),
    );
    return names;
}

/** How each gate stands for this task, with gates that cannot apply here not required. */
export async function gateResults(
    playbooks: Playbook[],
    runs: CommandRun[],
    release: boolean,
    root: string,
    touched: Iterable<string>,
    lastEditSeq = 0,
): Promise<GateResult[]> {
    return evaluateGates(playbooks, runs, release, await filesNear(root, touched), lastEditSeq);
}

/** The reply tells the person to put a key in a .env, which only means something with a .env.example to copy. */
const SAYS_ADD_KEYS = /\.env\b/i;
const NAMES_A_SERVICE = /\b(emailjs|service[\s_]?id|public key|template[\s_]?id|api[\s_]?keys?|smtp|sendgrid|mailgun|resend|razorpay|stripe|twilio|client[\s_]?secret|client[\s_]?id|supabase|firebase|mongodb|access[\s_]?key|VITE_[A-Z]|process\.env)\b/i;

/**
 * The person is told to add a key, but there is no .env.example to show them which (30 Nov 2026: the shop upgrade's reply
 * named the EmailJS keys yet wrote no .env.example, so the person had nothing to copy). Looked for at the root and one
 * folder down (a server/.env.example), since that is where it belongs.
 */
async function missingEnvExample(root: string, finalReply: string): Promise<string | undefined> {
    if (!SAYS_ADD_KEYS.test(finalReply) || !NAMES_A_SERVICE.test(finalReply)) {
        return undefined;
    }
    const names = await projectNames(root).catch(() => new Set<string>());
    if ([...names].some((name) => name === '.env.example' || name.endsWith('/.env.example'))) {
        return undefined;
    }
    return 'Your reply tells the person to add a key to a .env, but there is no .env.example for them to copy. Write a .env.example that lists each variable with a comment saying where to get it (VITE_ names in a Vite app, in .gitignore), then finish.';
}

/** One command in a run line ("cd client && npm test" is two). */
const CHECK_PART =
    /^(?:cd\s+\S.*|(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:test|build|dev|start|lint|preview|typecheck|check|tsc)\b.*|npx\s+(?:tsc\s+--noEmit|vitest|jest|eslint|playwright\s+test)\b.*|(?:curl|wget|ls|dir|cat|head|tail|grep|rg|find|which|where|pwd|echo|type|stat|wc|tree|node\s+(?:-v|--version)|npm\s+(?:-v|--version|ls|list|view)|git\s+(?:status|diff|log|show))\b.*)$/i;

/**
 * Commands that only build, test, serve or look: they change no source. A task whose commands were all of these and
 * that wrote no file left the project as the last finished task did, so the checks that one passed are not asked for
 * again (16 Dec: "now add pricing margins" to a shop kit that already had them changed nothing, and was sent back for
 * "required checks" it then tried to run as a shell command called diagnose; about 900K tokens more).
 */
export function onlyChecks(command: string): boolean {
    const parts = command.split(/\s*(?:&&|\|\||;|\|)\s*/).map((part) => part.trim()).filter(Boolean);
    return parts.length > 0 && parts.every((part) => CHECK_PART.test(part) && !/(?:^|\s)>{1,2}\s*\S|\s-(?:delete|exec)\b/.test(part));
}

/** A message sending the agent back to work, or undefined when it may finish. */
export async function completionReview(
    playbooks: Playbook[],
    runs: CommandRun[],
    release: boolean,
    root: string,
    touched: Iterable<string>,
    finalReply: string,
    lastEditSeq = 0,
): Promise<string | undefined> {
    return reviewMessage(await gateResults(playbooks, runs, release, root, touched, lastEditSeq), finalReply) ?? (await missingEnvExample(root, finalReply));
}
