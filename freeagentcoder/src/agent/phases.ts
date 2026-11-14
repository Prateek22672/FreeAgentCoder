import { execFile } from 'node:child_process';
import { existsSync, promises as fs } from 'node:fs';
import * as path from 'node:path';

/**
 * The step-by-step full-stack builder, an opt-in (freeagentcoder.stepByStepBuilder): a new full-stack app built as
 * contract, backend, API check, frontend, then connect and prove, one writer at a time, each step in a fresh context
 * with only what it needs, and a gate a tool decides (never the model) before the next (docs/research/
 * fullstack-phases-2026-11.md). It becomes the default only if it beats one go on tokens, time and checks passed.
 */

export type PhaseId = 'contract' | 'backend' | 'doctor' | 'frontend' | 'connect';

export interface Phase {
    id: PhaseId;
    /** As the chat shows it: "Step 2 of 5: the backend". */
    title: string;
    instruction: string;
    /** What the gate checks, in a few words, for the notice. */
    check: string;
}

export const PHASES: Phase[] = [
    {
        id: 'contract',
        title: 'the contract',
        check: 'the contract is written and the server types compile',
        instruction: [
            'Set up the project with create_project kind fullstack if the folder has none yet.',
            'Then write the contract, and nothing else:',
            '- server/src/shared/api.ts: every record, request body, query parameter and answer as TypeScript types;',
            '- CONTRACT.md at the project root: a "## Routes" list (one line each, like "GET /api/tasks: the signed-in user’s tasks"), a "## Pages" list, and an "## Acceptance" list where each item starts as "- [ ]".',
            'Do not build routes or pages yet.',
        ].join('\n'),
    },
    {
        id: 'backend',
        title: 'the backend',
        check: 'the server types compile',
        instruction: [
            'Build server/ to CONTRACT.md and server/src/shared/api.ts. Never change the contract files.',
            'Make each record’s routes with add_resource where it fits. Change nothing in client/.',
            'Finish when the server type-checks and starts.',
        ].join('\n'),
    },
    {
        id: 'doctor',
        title: 'the API check',
        check: 'check_api passed',
        instruction: [
            'Start the server and check every route in CONTRACT.md with check_api: two users, each sees only their own records, bad input is refused.',
            'Fix server/ until it all passes. Change nothing in client/ or in the contract.',
        ].join('\n'),
    },
    {
        id: 'frontend',
        title: 'the frontend',
        check: 'the client builds',
        instruction: [
            'Build client/ to the contract: its types from server/src/shared/api.ts and the pages in CONTRACT.md. Do not read or change server code.',
            'Send exactly the fields the contract names. Finish when the client builds.',
        ].join('\n'),
    },
    {
        id: 'connect',
        title: 'connect and prove',
        check: 'the app works end to end',
        instruction: [
            'Run the server and the client together and prove each item in CONTRACT.md’s Acceptance list in the browser, ticking it "- [x]" once it works.',
            'A failure in a route is fixed in server/, a failure on a screen in client/; the contract does not change.',
        ].join('\n'),
    },
];

export const STEP_BY_STEP_SETTING = 'stepByStepBuilder';

/** The words of a step's turn in the chat. */
export function phaseLabel(index: number): string {
    return `Step ${index + 1} of ${PHASES.length}: ${PHASES[index]!.title}`;
}

/** What the agent gets for a step: the request with its brief, this step only, and the failure when it is a retry. */
export function phaseAgentPrompt(base: string, index: number, failure?: string): string {
    const phase = PHASES[index]!;
    const retry = failure ? `\n\nThis step was tried once and its check failed:\n${failure}\nFix what that says, and only that.` : '';
    return `${base}\n\n## ${phaseLabel(index)}\nThis app is built step by step, one step at a time, each in a fresh context. Do only this step: the next ones follow by themselves.\n${phase.instruction}${retry}`;
}

/** The app's folder: this one when it holds client/ and server/, else the first folder under it that does. */
export async function appDir(cwd: string): Promise<string | undefined> {
    const both = (dir: string) => existsSync(path.join(dir, 'client')) && existsSync(path.join(dir, 'server'));
    if (both(cwd)) {
        return cwd;
    }
    const entries = await fs.readdir(cwd, { withFileTypes: true }).catch(() => []);
    const inside = entries.filter((e) => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules').map((e) => path.join(cwd, e.name));
    return inside.find(both);
}

export interface GateResult {
    ok: boolean;
    detail: string;
}

export type Exec = (command: string, args: string[], cwd: string) => Promise<{ ok: boolean; output: string }>;

/** A command run for a gate: its exit decides, and the end of its output says why. */
export const exec: Exec = (command, args, cwd) =>
    new Promise((resolve) => {
        execFile(command, args, { cwd, timeout: 240_000, shell: process.platform === 'win32', maxBuffer: 4 * 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
            resolve({ ok: !error, output: `${stdout}\n${stderr}`.trim() });
        });
    });

const tail = (text: string) => text.split(/\r?\n/).filter((line) => line.trim()).slice(-25).join('\n').slice(-2000);

/** The gate after a step, decided by tools: a compile, a build, or the step's own check_api result. */
export async function phaseGate(id: PhaseId, cwd: string, facts: { apiOk?: boolean }, run: Exec = exec): Promise<GateResult> {
    if (id === 'connect') {
        // The task's own proof and summary checks judge the last step.
        return { ok: true, detail: '' };
    }
    if (id === 'doctor') {
        return facts.apiOk ? { ok: true, detail: 'check_api passed' } : { ok: false, detail: facts.apiOk === false ? 'The last check_api of this step failed.' : 'check_api was not run in this step.' };
    }
    const dir = await appDir(cwd);
    if (!dir) {
        return { ok: false, detail: 'No folder with client/ and server/ was found: create_project kind fullstack makes it.' };
    }
    if (id === 'contract') {
        const contract = await fs.readFile(path.join(dir, 'CONTRACT.md'), 'utf8').catch(() => '');
        if (!/\b(?:GET|POST|PUT|PATCH|DELETE)\s+\/api\//.test(contract)) {
            return { ok: false, detail: contract ? 'CONTRACT.md lists no routes ("GET /api/…").' : 'CONTRACT.md is missing.' };
        }
        if (!existsSync(path.join(dir, 'server', 'src', 'shared', 'api.ts'))) {
            return { ok: false, detail: 'server/src/shared/api.ts is missing.' };
        }
    }
    if (id === 'contract' || id === 'backend') {
        const out = await run('npx', ['tsc', '--noEmit'], path.join(dir, 'server'));
        return out.ok ? { ok: true, detail: 'the server types compile' } : { ok: false, detail: `The server's types do not compile:\n${tail(out.output)}` };
    }
    const out = await run('npm', ['run', 'build'], path.join(dir, 'client'));
    return out.ok ? { ok: true, detail: 'the client builds' } : { ok: false, detail: `The client does not build:\n${tail(out.output)}` };
}
