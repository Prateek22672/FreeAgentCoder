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
    return reviewMessage(await gateResults(playbooks, runs, release, root, touched, lastEditSeq), finalReply);
}
