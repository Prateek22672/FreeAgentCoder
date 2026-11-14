import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isPrepared, type FileTracker, type Tool, type ToolContext, type ToolResult } from '@agentic/core';
import { addResourceTool, bootCheck, createProjectTool, detectShell, diagnose, LocalWorkspace, type ResourceArgs } from '@agentic/core/node';
import { checkApi, type ResourceSpec } from './apiContract';

/**
 * The full-stack path end to end, for real, with no model: the starter made and installed, two resources from
 * add_resource, then diagnose (type checks, the client build, the server started on a fresh database, sign-up, each
 * list, sign-out) and check_api (each resource created, read, changed, kept from a second user, deleted). Opt-in, as
 * it installs packages (a few minutes): LIVE_FULLSTACK=1 npx vitest run src/agent/fullstackLive.test.ts
 */
const LIVE = !!process.env.LIVE_FULLSTACK;

const EXPENSE: ResourceArgs = {
    name: 'expense',
    fields: [
        { name: 'title', type: 'text', required: true },
        { name: 'amount', type: 'number', required: true },
        { name: 'spent on', type: 'date' },
        { name: 'category', type: 'choice', options: ['food', 'travel', 'home'] },
        { name: 'note', type: 'longtext' },
        { name: 'paid', type: 'boolean' },
    ],
};
// One a user for each month, as the extend scenario asks for: saving a month that has one changes it.
const BUDGET: ResourceArgs = { name: 'budget', fields: [{ name: 'month', type: 'month', required: true }, { name: 'limit', type: 'number', required: true }], onePer: 'month' };
// A link (0.6.9): a task belongs to one of the user's own projects.
const PROJECT: ResourceArgs = { name: 'project', fields: [{ name: 'name', type: 'text', required: true }, { name: 'due', type: 'date' }] };
const TASK: ResourceArgs = {
    name: 'task',
    fields: [
        { name: 'title', type: 'text', required: true },
        { name: 'project', type: 'ref', to: 'project', required: true },
        { name: 'done', type: 'boolean' },
    ],
};

/** Signed up as a new user, a budget saved for a month twice: one budget, changed, and the list filtered by month. */
async function oneAMonth(base: string, signal?: AbortSignal): Promise<string[]> {
    const lines: string[] = [];
    const signup = await fetch(`${base}/api/auth/signup`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Month Check', email: `month-${Date.now()}@example.com`, password: 'Month-check-123' }),
        signal,
    });
    const cookie = (signup.headers.get('set-cookie') ?? '').split(';')[0]!;
    const call = (path: string, body?: unknown) =>
        fetch(`${base}/api${path}`, { method: body ? 'POST' : 'GET', headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal });
    lines.push(`signup ${signup.status}`);
    lines.push(`first save ${(await call('/budgets', { month: '2026-12', limit: 300 })).status}`);
    lines.push(`same month ${(await call('/budgets', { month: '2026-12', limit: 450 })).status}`);
    const listed = (await (await call('/budgets?month=2026-12')).json()) as { data: { limit: number }[] };
    lines.push(`listed ${listed.data.length} with limit ${listed.data[0]?.limit}`);
    return lines;
}

function tracker(): FileTracker {
    const read = new Map<string, number>();
    return {
        markRead: (file, mtime) => void read.set(file, mtime),
        readMtime: (file) => read.get(file),
        markLinesFresh: () => undefined,
        markLinesMoved: () => undefined,
        linesMovedFrom: (file) => (read.has(file) ? Infinity : undefined),
    };
}

async function run<A>(tool: Tool<A>, args: A, ctx: ToolContext): Promise<ToolResult> {
    const prepared = await tool.prepare(args, ctx);
    return isPrepared(prepared) ? prepared.run() : prepared;
}

/** diagnose on a project that is there, its report saved beside it: LIVE_DIAGNOSE_DIR=<folder> npx vitest run src/agent/fullstackLive.test.ts */
describe.skipIf(!process.env.LIVE_DIAGNOSE_DIR)('diagnose on a project that is there', () => {
    it('writes its report to diagnose-report.txt', async () => {
        const root = process.env.LIVE_DIAGNOSE_DIR!;
        const ws = new LocalWorkspace(root);
        const ctx = { signal: new AbortController().signal, checkpoints: { record: () => undefined } };
        const report = await diagnose(ws, detectShell(), ctx, undefined, { contract: (base, lists, signal) => checkApi(base, [], signal, Date.now(), lists) });
        await writeFile(path.join(root, 'diagnose-report.txt'), report);
        expect(report).toMatch(/^DIAGNOSE /);
    }, 15 * 60_000);
});

describe.skipIf(!LIVE)('a fresh full-stack starter with two add_resource records, built, started and used for real', () => {
    it('passes diagnose with the server started, and check_api for each resource', async () => {
        const root = process.env.LIVE_FULLSTACK_DIR ?? (await mkdtemp(path.join(tmpdir(), 'fullstack-live-')));
        const ws = new LocalWorkspace(root);
        const shell = detectShell();
        const ctx: ToolContext = {
            workspace: ws,
            signal: new AbortController().signal,
            files: tracker(),
            checkpoints: { record: () => undefined },
            todos: { get: () => [], set: () => undefined },
        };
        const started = Date.now();
        const made = await run(createProjectTool(shell), { kind: 'fullstack', folder: 'spendwise', name: 'SpendWise', description: 'Track what I spend each month.' } as never, ctx);
        console.log(`create_project (${((Date.now() - started) / 1000).toFixed(0)} s): ${made.summary}`);
        expect(made.isError).toBeFalsy();

        const specs: Record<string, ResourceSpec> = {};
        for (const resource of [EXPENSE, BUDGET, PROJECT, TASK]) {
            const added = await run(addResourceTool, resource, ctx);
            console.log(added.content);
            expect(added.content).toMatch(/^Added/);
            const spec = JSON.parse(/resources (\[.+\])\./.exec(added.content)![1]!)[0] as ResourceSpec;
            specs[spec.path] = spec;
        }

        const report = await diagnose(ws, shell, ctx, undefined, { contract: (base, lists, signal) => checkApi(base, [], signal, Date.now(), lists) });
        console.log(report);
        expect(report).toMatch(/No problems: every check passed/);
        expect(report).toMatch(/START spendwise\/server: .* GET \/api\/health → 200/);
        expect(report).toMatch(/✓ signed in, GET \/api\/expenses → 200/);
        expect(report).toMatch(/✓ signed in, GET \/api\/budgets → 200/);
        expect(report).toMatch(/✓ signed in, GET \/api\/tasks → 200/);

        // Every resource used the way the app uses it, on a server started the same way.
        const server = { dir: path.join(root, 'spendwise', 'server'), name: 'spendwise/server', scripts: { dev: 'tsx watch src/index.ts' }, deps: ['express'] };
        let month: string[] = [];
        const used = await bootCheck(ws, shell, server, ctx, async (base, _lists, signal) => {
            const report = await checkApi(base, Object.values(specs), signal);
            month = await oneAMonth(base, signal);
            return report;
        });
        console.log(month.join('\n'));
        expect(month).toEqual(['signup 201', 'first save 201', 'same month 200', 'listed 1 with limit 450']);
        console.log(used.lines.join('\n'));
        expect(used.problems).toEqual([]);
        expect(used.lines.join('\n')).toMatch(/✓ B cannot delete it: DELETE \/api\/budgets\//);
        // The link: a project made for the task, the task made, and B refused a task linked to A's project.
        expect(used.lines.join('\n')).toMatch(/✓ A makes one to link to: POST \/api\/projects → 201/);
        expect(used.lines.join('\n')).toMatch(/✓ A creates: POST \/api\/tasks → 201/);
        expect(used.lines.join('\n')).toMatch(/✓ B cannot link to A's record: POST \/api\/tasks → 400/);
    }, 20 * 60_000);
});
