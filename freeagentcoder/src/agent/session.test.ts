import { existsSync, unlinkSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { ModelRouter, type PermissionMode } from '@agentic/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { call, calls, say, ScriptedProvider, type Step } from '../../../packages/core/test/helpers';
import { findBrowser } from '../preview/checkPage';
import { NOT_NEEDED, PagePreviews } from '../preview/pages';
import type { ToWebview } from '../shared/protocol';
import { choosePlaybooks, playbookById } from './playbooks';
import { AgentSession, type TurnPlan } from './session';

/**
 * A whole task through the session, as the editor runs it: a scripted model,
 * real files in a scratch folder, and (where this computer has one) a real
 * browser for the page check.
 */

let root: string;
let previews: PagePreviews;

beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'fac-session-'));
    previews = new PagePreviews();
});

afterEach(async () => {
    previews.dispose();
    await rm(root, { recursive: true, force: true });
});

function start(
    script: Step[],
    options: {
        tokenLimit?: number;
        request?: string;
        mode?: PermissionMode;
        onItsOwn?: TurnPlan['onItsOwn'];
        onPost?: (message: ToWebview, session: AgentSession) => void;
        playbooks?: TurnPlan['playbooks'];
        expectsWork?: boolean;
        planOnly?: boolean;
    } = {},
) {
    const posted: ToWebview[] = [];
    const provider = new ScriptedProvider(script);
    const session: AgentSession = new AgentSession({
        router: new ModelRouter([{ provider, model: 'fake', contextWindow: 200_000 }]),
        diffs: { set: () => undefined, clear: () => undefined } as never,
        post: (message) => {
            posted.push(message);
            options.onPost?.(message, session);
        },
        mode: () => options.mode ?? 'auto',
        log: () => undefined,
        features: () => ({ autoRecovery: false }),
        taskTokenLimit: () => options.tokenLimit ?? 0,
        previews,
        checkPages: () => true,
    });
    const request = options.request ?? 'make a snake and ladder game';
    const plan: TurnPlan = {
        tier: 'deep',
        tierReason: 'test',
        pinned: false,
        notes: [],
        agentPrompt: request,
        playbooks: options.playbooks ?? choosePlaybooks(request, 'deep', new Set()),
        release: false,
        correction: false,
        attachments: [],
        lessons: 0,
        onItsOwn: options.onItsOwn,
        expectsWork: options.expectsWork,
        planOnly: options.planOnly,
    };
    const notices = () => posted.filter((m): m is Extract<ToWebview, { type: 'notice' }> => m.type === 'notice').map((m) => m.message);
    const end = () => posted.find((m): m is Extract<ToWebview, { type: 'turnEnd' }> => m.type === 'turnEnd');
    return { session, provider, posted, notices, end, run: () => session.run(root, request, plan) };
}

const PAGE = '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>Snake and Ladder</title><main id="app">Loading</main><script type="module" src="js/game.js"></script>';
const BROKEN = 'const squares = undefined;\nObject.entries(squares);';
const FIXED = "document.getElementById('app').textContent = 'Board ready';";
/** A build whose screens use classes no stylesheet styles, as the desk upgrade's did (8 Dec). */
const UNSTYLED_BUILD = `const fs = require('fs');
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/styles.css', 'body { font-family: sans-serif; margin: 0 } .nav { display: flex; gap: 8px } .brand { font-weight: 700 } .btn { padding: 8px 12px } .card { border: 1px solid #ddd } .page-title { font-size: 24px }');
fs.writeFileSync('dist/index.html', '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Desk</title><link rel="stylesheet" href="styles.css"></head><body><nav class="nav"><a href="#">Billing</a><a href="#">Inventory</a></nav><main class="billing-page"><section class="panel items-panel"><h2 class="panel-header">Items</h2><ul class="items-list"><li>Gold bangle</li><li>Ring</li></ul></section><section class="panel bill-panel"><h2 class="panel-header">Bill</h2><p>No items yet.</p></section></main></body></html>');
`;

/** A build that ships src/App.jsx as the page's script: each version of it throws, or works, in the built page. */
const SCRIPT_BUILD = `const fs = require('fs');
fs.mkdirSync('dist', { recursive: true });
fs.copyFileSync('src/App.jsx', 'dist/app.js');
fs.writeFileSync('dist/index.html', '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Desk</title></head><body><main id="app">Loading</main><script src="app.js"></script></body></html>');
`;
const buildWith = (script: string) =>
    calls([
        ['write_file', { path: 'src/App.jsx', content: script }],
        ['run_command', { command: 'npm run build' }],
    ]);

describe('a real person\'s site', () => {
    it('sends made-up details back once, then finishes with only what the person gave', async () => {
        const MADE_UP = '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Raju Sansey</title></head><body><h1>Raju Sansey</h1><h3>TechCorp Solutions</h3><p>2022 — 2024</p><p>Delivered 15+ client projects.</p></body></html>';
        const HONEST = '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Raju Sansey</title></head><body><h1>Raju Sansey</h1><p>[Your role]</p><p>[Add a project here]</p></body></html>';
        const task = start(
            [
                call('write_file', { path: 'raju/index.html', content: MADE_UP }),
                say('The portfolio is ready.'),
                call('write_file', { path: 'raju/index.html', content: HONEST }),
                say('Done: the made-up details are placeholders now.'),
            ],
            { request: 'create a portfolio website for me my name is raju sansey' },
        );
        await task.run();
        const sentBack = task.provider.requests[2]!.messages.at(-1)!.content;
        expect(sentBack).toContain("this is a real person's site");
        expect(sentBack).toContain('"TechCorp Solutions"');
        expect(sentBack).toContain('"2022 — 2024"');
        expect(sentBack).toContain('"15+ client projects"');
        expect(task.notices().some((n) => n.startsWith('The site had details nobody gave (') && n.includes('TechCorp Solutions'))).toBe(true);
        expect(await readFile(path.join(root, 'raju', 'index.html'), 'utf8')).toBe(HONEST);
        // Once only: the second build is not checked again, and the task ends.
        expect(task.provider.remaining).toBe(0);
        expect(task.end()).toMatchObject({ reason: 'completed' });
    }, 120_000);
});

describe('a link asked for while the app runs', () => {
    it('is done once the app is served, not sent back as "nothing was built"', async () => {
        const port = 41_000 + Math.floor(Math.random() * 2_000);
        const server = `node -e "require('http').createServer((q, s) => s.end('ok')).listen(${port}, () => console.log('  Local:   http://localhost:${port}/'))"`;
        // As in the real chat: one task starts the app (Fyx did), the next only asks for its link.
        const task = start([call('run_command', { command: server, background: true }), say('Started.'), say(`It is running at http://localhost:${port}/`)], { request: 'run the app' });
        await task.run();
        await task.session.run(root, 'link?', {
            tier: 'deep',
            tierReason: 'test',
            pinned: false,
            notes: [],
            agentPrompt: 'link?',
            playbooks: [playbookById('run')!],
            release: false,
            correction: false,
            attachments: [],
            lessons: 0,
            expectsWork: true,
        });
        const last = task.posted.filter((m): m is Extract<ToWebview, { type: 'turnEnd' }> => m.type === 'turnEnd').at(-1)!;
        expect(last.reason).toBe('completed');
        expect(last.idle).toBeUndefined();
        expect(task.notices().some((n) => n.includes('Nothing was built'))).toBe(false);
        expect(task.provider.remaining).toBe(0);
        task.session.dispose();
    }, 60_000);
});

describe('deleting what the user asked to delete', () => {
    it('needs no OK, lists the file as deleted, and Undo brings it back exactly', async () => {
        const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0xde, 0xad, 0xbe, 0xef]);
        await writeFile(path.join(root, 'packlight.zip'), zip);
        const task = start([call('run_command', { command: 'rm -f packlight.zip' }), say('Done! packlight.zip is deleted.')], { mode: 'auto', request: 'delete that zip folder' });
        await task.run();

        expect(task.posted.some((m) => m.type === 'approval')).toBe(false);
        const end = task.end()!;
        expect(end.files).toMatchObject([{ path: 'packlight.zip', deleted: true }]);
        expect(end.canUndo).toBe(true);
        await expect(readFile(path.join(root, 'packlight.zip'))).rejects.toThrow();

        await task.session.undo(end.turnId);
        expect((await readFile(path.join(root, 'packlight.zip'))).equals(zip)).toBe(true);
        const undone = task.posted.find((m): m is Extract<ToWebview, { type: 'undone' }> => m.type === 'undone');
        expect(undone?.restored).toEqual(['packlight.zip']);
    });
});

describe('carrying on by itself', () => {
    const of = <T extends ToWebview['type']>(posted: ToWebview[], type: T) => posted.filter((m): m is Extract<ToWebview, { type: T }> => m.type === type);

    it('gives the routine OKs itself and still asks before anything risky', async () => {
        const task = start(
            [
                calls([
                    ['write_file', { path: 'notes.md', content: '# Notes\n' }],
                    ['run_command', { command: 'git push --force origin main' }],
                ]),
                say('Notes written; I left the push to you.'),
            ],
            {
                mode: 'ask',
                onItsOwn: 'on',
                request: 'write some notes',
                onPost: (message, session) => {
                    if (message.type === 'approval') {
                        session.resolveApproval(message.approval.id, { allow: false, feedback: 'not now' });
                    }
                },
            },
        );
        await task.run();

        expect(of(task.posted, 'autonomy')).toMatchObject([{ on: true }]);
        expect(of(task.posted, 'autoApproved').map((m) => m.label).join(' ')).toContain('notes.md');
        // The push still waited for the user, who said no.
        const asked = of(task.posted, 'approval');
        expect(asked).toHaveLength(1);
        expect(asked[0]!.approval).toMatchObject({ dangerous: true, command: 'git push --force origin main' });
        expect(await readFile(path.join(root, 'notes.md'), 'utf8')).toBe('# Notes\n');
    });

    it('says what a delete would take before asking, even when carrying on alone (22 Dec)', async () => {
        await mkdir(path.join(root, 'backend'));
        await writeFile(path.join(root, 'backend', 'server.js'), 'x');
        const task = start([call('run_command', { command: 'echo tidy && rm -rf backend' }), say('Left it where it is.')], {
            mode: 'ask',
            onItsOwn: 'on',
            request: 'tidy up the folders',
            onPost: (message, session) => {
                if (message.type === 'approval') {
                    session.resolveApproval(message.approval.id, { allow: false, feedback: 'keep it' });
                }
            },
        });
        await task.run();

        const asked = of(task.posted, 'approval');
        expect(asked).toHaveLength(1);
        expect(asked[0]!.approval.atStake).toContain('This deletes the folder "backend" (1 file). Git has no copy of any of them.');
        expect(asked[0]!.approval.atStake).toContain('cannot be undone');
        expect(existsSync(path.join(root, 'backend', 'server.js'))).toBe(true);
    }, 30_000);

    it('only offers when the user has not said, and asks as usual until they agree', async () => {
        const task = start([call('write_file', { path: 'a.md', content: 'a' }), call('write_file', { path: 'b.md', content: 'b' }), say('Both written.')], {
            mode: 'ask',
            onItsOwn: 'ask',
            request: 'write two notes',
            onPost: (message, session) => {
                if (message.type === 'approval') {
                    // The first OK comes from the user, who then says yes to carrying on alone.
                    session.resolveApproval(message.approval.id, { allow: true });
                    session.setOnItsOwn(true);
                }
            },
        });
        await task.run();

        expect(of(task.posted, 'autonomyOffer')).toHaveLength(1);
        expect(of(task.posted, 'approval')).toHaveLength(1);
        expect(of(task.posted, 'autoApproved')).toHaveLength(1);
        expect(task.session.onItsOwn).toBe(false);
    });
});

describe('a task through the session', async () => {
    const browser = await findBrowser();

    it.skipIf(!browser)(
        "looks at an app's fresh build at the end too, and sends unstyled screens back once (the desk upgrade, 8 Dec)",
        async () => {
            await writeFile(path.join(root, 'package.json'), JSON.stringify({ name: 'desk', private: true, scripts: { build: 'node build.js' } }));
            await writeFile(path.join(root, 'build.js'), UNSTYLED_BUILD);
            const task = start(
                [
                    call('write_file', { path: 'src/App.jsx', content: 'export default function App() {\n  return <main className="billing-page">Billing</main>;\n}\n' }),
                    call('run_command', { command: 'npm run build' }),
                    say('The desk is ready.'),
                    say('The screens are styled now.'),
                ],
                { request: 'upgrade the shop app into a billing desk', playbooks: [] },
            );
            await task.run();

            const sentBack = task.provider.requests[3]!.messages.at(-1)!;
            expect(sentBack.content).toContain('No stylesheet has a rule for the classes');
            expect(task.notices().some((n) => n.includes('Loaded dist/index.html in a browser'))).toBe(true);
            // Once only: the reply after it changed nothing, and the task ends.
            expect(task.provider.requests).toHaveLength(4);
        },
        90_000,
    );

    it.skipIf(!browser)(
        'keeps sending a built app back while it still throws, past the usual two (the desk upgrade, 9 Dec)',
        async () => {
            await writeFile(path.join(root, 'package.json'), JSON.stringify({ name: 'desk', private: true, scripts: { build: 'node build.js' } }));
            await writeFile(path.join(root, 'build.js'), SCRIPT_BUILD);
            const task = start(
                [
                    buildWith('lazy(() => 1);\n'),
                    say('The desk is ready.'),
                    buildWith('Suspense;\n'),
                    say('Fixed lazy.'),
                    buildWith('useState();\n'),
                    say('Fixed Suspense.'),
                    buildWith("document.getElementById('app').textContent = 'Billing';\n"),
                    say('All fixed: the desk opens.'),
                ],
                { request: 'upgrade the shop app into a billing desk', playbooks: [] },
            );
            await task.run();

            const back = (i: number) => String(task.provider.requests[i]!.messages.at(-1)!.content);
            expect(back(2)).toContain('lazy is not defined');
            expect(back(4)).toContain('Suspense is not defined');
            // The third send-back: past the usual two, because the app still did not open.
            expect(back(6)).toContain('useState is not defined');
            expect(task.notices().filter((n) => n.startsWith('It still does not open'))).toHaveLength(1);
            expect(task.provider.requests).toHaveLength(8);
            expect(task.notices().some((n) => n.includes('still does not work in a browser'))).toBe(false);
        },
        120_000,
    );

    it.skipIf(!browser)(
        'says at the end that a built app still does not open when the agent finished without fixing it',
        async () => {
            await writeFile(path.join(root, 'package.json'), JSON.stringify({ name: 'desk', private: true, scripts: { build: 'node build.js' } }));
            await writeFile(path.join(root, 'build.js'), SCRIPT_BUILD);
            const task = start([buildWith('Suspense;\n'), say('The desk is ready.'), say('I could not find the cause.')], {
                request: 'upgrade the shop app into a billing desk',
                playbooks: [],
            });
            await task.run();

            expect(task.provider.requests).toHaveLength(3);
            const last = task.notices().at(-1) ?? '';
            expect(task.notices().some((n) => n.includes('dist/index.html still does not work in a browser') && n.includes('Suspense is not defined'))).toBe(true);
            expect(last).not.toBe('');
        },
        90_000,
    );

    it.skipIf(!browser)(
        'sends a page that crashes back to be fixed, then finishes with a preview',
        async () => {
            const task = start([
                calls([
                    ['write_file', { path: 'snake-and-ladder/index.html', content: PAGE }],
                    ['write_file', { path: 'snake-and-ladder/js/game.js', content: BROKEN }],
                ]),
                say('The game is ready.'),
                call('write_file', { path: 'snake-and-ladder/js/game.js', content: FIXED }),
                say('Fixed: the board now draws.'),
            ]);
            await task.run();

            // Sent back with the browser's own words, file and line included.
            const sentBack = task.provider.requests[2]!.messages.at(-1)!;
            expect(sentBack.content).toContain('Not done yet: the page does not work.');
            expect(sentBack.content).toMatch(/Uncaught TypeError: .*\(js\/game\.js:2\)/);
            expect(task.notices().some((n) => n.includes('Sending it back to be fixed'))).toBe(true);
            expect(task.notices().some((n) => n.includes('snake-and-ladder/index.html in a browser: it loads with no errors'))).toBe(true);

            // Never held to a build that a plain page does not have.
            expect(task.provider.requests.flatMap((r) => r.messages).some((m) => m.content.includes('quality gates have not passed'))).toBe(false);
            const checks = task.posted.find((m): m is Extract<ToWebview, { type: 'checks' }> => m.type === 'checks');
            expect(checks?.gates.every((gate) => !gate.required)).toBe(true);

            expect(task.end()).toMatchObject({ reason: 'completed', preview: { kind: 'file', target: 'snake-and-ladder/index.html', auto: true } });
            expect(task.end()!.files.map((f) => f.path).sort()).toEqual(['snake-and-ladder/index.html', 'snake-and-ladder/js/game.js']);
            expect(await readFile(path.join(root, 'snake-and-ladder', 'js', 'game.js'), 'utf8')).toBe(FIXED);
            expect(task.provider.remaining).toBe(0);
            expect(task.session.running).toBe(false);
        },
        120_000,
    );

    it.skipIf(!browser)(
        'does not load the same page again with nothing done since, and says how to go further',
        async () => {
            const page = (heading: string) => `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>Trips</title><h1>${heading}</h1>`;
            await writeFile(path.join(root, 'page.html'), page('Trips'));
            const task = start(
                [
                    call('check_page', { path: 'page.html' }),
                    // The loop from a real task: the same page again, with only reading in between.
                    call('read_file', { path: 'page.html' }),
                    call('check_page', { path: 'page.html/' }),
                    call('write_file', { path: 'page.html', content: page('Your trips') }),
                    call('check_page', { path: 'page.html' }),
                    say('The page shows your trips.'),
                ],
                { request: 'make the page say your trips' },
            );
            await task.run();
            const checks = task.posted.filter((m): m is Extract<ToWebview, { type: 'toolEnd' }> => m.type === 'toolEnd' && m.tool === 'check_page');
            expect(checks.map((c) => c.ok)).toEqual([true, false, true]);
            const refused = task.provider.requests[3]!.messages.at(-1)!.content;
            expect(refused).toContain('Not loaded again: page.html/ was already checked and nothing has changed since');
            expect(refused).toContain("await page.fill('Email'");
        },
        120_000,
    );

    it.skipIf(!browser)(
        'counts a refused repeat as no look at all: the clean check before it stands',
        async () => {
            // 21 Dec: a new look with every check clean was put back as "still showing errors" after one such refusal.
            const page = '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>Trips</title><h1>Your trips</h1>';
            const task = start(
                [
                    call('write_file', { path: 'page.html', content: page }),
                    call('check_page', { path: 'page.html' }),
                    call('check_page', { path: 'page.html' }),
                    say('The page shows your trips.'),
                ],
                { request: 'make a page that says your trips' },
            );
            await task.run();
            const checks = task.posted.filter((m): m is Extract<ToWebview, { type: 'toolEnd' }> => m.type === 'toolEnd' && m.tool === 'check_page');
            expect(checks.map((c) => c.ok)).toEqual([true, false]);
            // What the end card says was checked: the page loads, from the clean check.
            expect(task.end()!.proof).toContainEqual({ label: 'Page loads', ok: true });
            expect(task.end()).toMatchObject({ reason: 'completed' });
            expect(task.provider.remaining).toBe(0);
        },
        120_000,
    );

    it.skipIf(!browser)(
        'tells the user when the page is still broken after the agent’s last word',
        async () => {
            // Sent back four times (the usual two, and two more because it still crashes), and it never fixes the crash.
            const task = start([
                calls([
                    ['write_file', { path: 'game/index.html', content: PAGE }],
                    ['write_file', { path: 'game/js/game.js', content: BROKEN }],
                ]),
                say('Done.'),
                call('write_file', { path: 'game/js/game.js', content: `${BROKEN}\n// tried` }),
                say('Done now.'),
                call('write_file', { path: 'game/js/game.js', content: `${BROKEN}\n// tried again` }),
                say('Really done.'),
                call('write_file', { path: 'game/js/game.js', content: `${BROKEN}\n// third try` }),
                say('Done for sure.'),
                call('write_file', { path: 'game/js/game.js', content: `${BROKEN}\n// last try` }),
                say('That is all I can do.'),
            ]);
            await task.run();
            expect(task.provider.requests).toHaveLength(10);
            expect(task.end()).toMatchObject({ reason: 'completed' });
            expect(task.notices().at(-1)).toContain('game/index.html still does not work in a browser');
        },
        180_000,
    );

    it('says so when files it wrote are gone by the end', async () => {
        const task = start([
            calls([
                ['write_file', { path: 'notes/keep.md', content: 'kept' }],
                ['write_file', { path: 'notes/lost.md', content: 'lost' }],
            ]),
            () => {
                // Something outside the agent removes a file it wrote.
                unlinkSync(path.join(root, 'notes', 'lost.md'));
                return { role: 'assistant', content: 'Done.' };
            },
        ]);
        await task.run();
        expect(task.notices().some((n) => n.startsWith('1 of the 2 files this task wrote is no longer on disk (notes/lost.md)'))).toBe(true);
    });

    it('pauses at the token limit and says how to carry on', async () => {
        const task = start([call('list_dir', {}), say('never reached')], { tokenLimit: 1 });
        await task.run();
        expect(task.end()).toMatchObject({ reason: 'budget', steps: 1 });
        expect(task.notices().some((n) => n.startsWith('Paused after '))).toBe(true);
        expect(task.provider.remaining).toBe(1);
    });
});

describe('what only the built app or the whole screen shows (15 Dec: the shop upgrade)', async () => {
    const browser = await findBrowser();

    it('sends a screen change that reloads the app back once', async () => {
        const app = "import { Outlet } from 'react-router';\nfunction Navigate({ to }) { window.location.href = to; return null; }\nexport default function App() { return <Outlet />; }\n";
        const task = start(
            [call('write_file', { path: 'src/App.jsx', content: app }), say('The desk is ready.'), say('Changed.')],
            { request: 'upgrade the shop app into a billing desk', playbooks: [] },
        );
        await task.run();

        expect(String(task.provider.requests[2]!.messages.at(-1)!.content)).toContain('it sets window.location to change screen');
        expect(task.provider.requests).toHaveLength(3);
    });

    it.skipIf(!browser)(
        'sends back once a page its own check found not fitting and left that way',
        async () => {
            const wide = '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Till</title></head><body><h1>Till</h1><div style="width:2600px;background:#eee">A very wide row</div></body></html>';
            const task = start(
                [
                    call('write_file', { path: 'index.html', content: wide }),
                    call('check_page', { path: 'index.html' }),
                    say('The till is ready.'),
                    say('It is meant to scroll sideways.'),
                ],
                { request: 'make a one page till', playbooks: [] },
            );
            await task.run();

            expect(task.notices().filter((n) => n.startsWith('A page still did not fit'))).toHaveLength(1);
            expect(task.provider.requests).toHaveLength(4);
        },
        90_000,
    );
});

describe('a note sent while it works', () => {
    it('reaches the running task at its next step, and nothing is left over', async () => {
        let session: AgentSession | undefined;
        const listing = call('list_dir', {});
        const task = start(
            [
                (req) => {
                    expect(session!.steer('Make the board 8 by 8, not 10 by 10')).toBe(true);
                    return listing(req);
                },
                say('Here is the plan for an 8 by 8 board.'),
            ],
            { request: 'what would a snake and ladder game need?', playbooks: [] },
        );
        session = task.session;
        await task.run();
        expect(task.provider.requests[1]!.messages.at(-1)).toMatchObject({ role: 'user', content: expect.stringContaining('- Make the board 8 by 8, not 10 by 10') });
        expect(task.notices().some((n) => /Your note reached the agent/.test(n))).toBe(true);
        expect(session.unreadNotes()).toEqual([]);
        // With no task running, a note is refused: the extension sends it as the next message instead.
        expect(session.steer('anything')).toBe(false);
    }, 120_000);
});

describe('plan mode', () => {
    it('writes the plan and nothing else', async () => {
        const task = start(
            [
                call('write_file', { path: 'habits/index.html', content: '<!doctype html><title>Habits</title>' }),
                call('write_file', { path: '.freeagentcoder/plan.md', content: '# Habit tracker\n\n1. What it does: track daily habits.\n' }),
                say('The plan is in .freeagentcoder/plan.md.'),
            ],
            { request: 'a habit tracker with streaks', playbooks: [], planOnly: true },
        );
        await task.run();
        const refused = task.provider.requests[1]!.messages.at(-1)!.content;
        expect(refused).toMatch(/^Not written: this is plan mode, which changes nothing in the project\. Write the plan to \.freeagentcoder\/plan\.md only/);
        expect(existsSync(path.join(root, 'habits', 'index.html'))).toBe(false);
        expect(await readFile(path.join(root, '.freeagentcoder', 'plan.md'), 'utf8')).toContain('# Habit tracker');
        expect(task.session.lastTurnId).toBe(task.end()!.turnId);
    }, 120_000);
});

/** The kit's tool results, fed to the session as the agent would: no project is built for this. */
describe('a finished app from create_project (16 Dec: nine page checks on screens nobody had touched)', () => {
    const file = (at: string) => ({ path: at, before: null, after: `// ${at}\n` });
    const end = (session: unknown, name: string, written: ReturnType<typeof file>[] = [], summary = 'done', extra: { ran?: string[]; finished?: boolean } = {}) =>
        (session as { toolEnd(turnId: string, event: unknown): void }).toolEnd('t', { type: 'tool_end', call: { id: name, name, args: { url: 'http://localhost:5173/' } }, result: { content: '', summary, written, ...extra } });
    const DONE = { ran: ['npm test', 'npm run build'], finished: true };
    const begun = () => {
        const { session } = start([], { request: 'a fees app' });
        const inside = session as unknown as { turn: Record<string, unknown>; lookNotNeeded(): string | undefined };
        inside.turn = { id: 't', files: new Map(), seq: 0, lastEditSeq: 0, runs: [], pageChecks: new Map() };
        return { session, inside };
    };
    const KIT = ['src/desk/DeskApp.jsx', 'src/desk/pages/Fees.jsx', 'src/desk/config.js', 'src/App.jsx'].map(file);

    it('needs no look from the model until a screen changes, and a skipped look is not counted as one', () => {
        const { session, inside } = begun();
        end(session, 'create_project', KIT, 'set up, builds', DONE);
        expect(inside.lookNotNeeded()).toContain('finished and tested');
        // What setup ran counts as run, so no gate asks for it again.
        expect((inside.turn.runs as { command: string }[]).map((r) => r.command)).toEqual(['create_project', 'npm test', 'npm run build']);
        end(session, 'check_page', [], NOT_NEEDED);
        expect(inside.turn.pageCheckSeq).toBeUndefined();
        // Settings are not screens.
        end(session, 'edit_file', [{ path: 'src/desk/config.js', before: null, after: 'export default {};\n' }]);
        expect(inside.lookNotNeeded()).toBeDefined();
        end(session, 'write_file', [file('src/desk/pages/Reports.jsx')]);
        expect(inside.lookNotNeeded()).toBeUndefined();
        session.dispose();
    });

    it('leaves the phone check at the end in place after a look with a script (17 Dec: an EMI page 586px wide on a phone)', () => {
        const { session, inside } = begun();
        inside.turn.lastEditSeq = 3;
        const look = (args: Record<string, string>) =>
            (session as unknown as { toolEnd(turnId: string, event: unknown): void }).toolEnd('t', { type: 'tool_end', call: { id: 'c', name: 'check_page', args }, result: { content: '', summary: 'no errors' } });
        look({ path: 'index.html', script: "return document.querySelector('#emi').textContent" });
        expect(inside.turn.pageCheckSeq).toBeUndefined();
        look({ path: 'index.html' });
        expect(inside.turn.pageCheckSeq).toBe(3);
        session.dispose();
    });

    it('refuses a script after two failed in a row with nothing changed, until a file changes (17 Dec: a café guessed a hidden field four times)', () => {
        const { session, inside } = begun();
        const refusal = () => (session as unknown as { scriptRefusal(target: string, cwd: string): string | undefined }).scriptRefusal('dist/index.html', root);
        const script = (failed: boolean) =>
            (session as unknown as { toolEnd(turnId: string, event: unknown): void }).toolEnd('t', {
                type: 'tool_end',
                call: { id: 'c', name: 'check_page', args: { path: 'dist/index.html', script: "fill('Table number', '4')" } },
                result: { content: '', summary: failed ? 'script threw' : 'no errors', isError: failed },
            });
        script(true);
        expect(refusal()).toBeUndefined();
        script(true);
        expect(refusal()).toMatch(/^Not run: two browser scripts in a row have failed with no file changed between them/);
        end(session, 'edit_file', [{ path: 'src/pages/Menu.tsx', before: null, after: '// changed\n' }]);
        expect(refusal()).toBeUndefined();
        script(true);
        expect(refusal()).toBeUndefined();
        // A script that runs clean ends the row.
        script(false);
        expect(inside.turn.failedInARow).toBeUndefined();
        session.dispose();
    });

    it('needs no look at a finished chatbot either, which has no desk screens', () => {
        const { session, inside } = begun();
        end(session, 'create_project', ['client/src/pages/Chat.tsx', 'server/src/routes/chat.ts'].map(file), 'set up, builds', DONE);
        expect(inside.lookNotNeeded()).toBeDefined();
        end(session, 'edit_file', [{ path: 'client/src/pages/Chat.tsx', before: null, after: '// changed\n' }]);
        expect(inside.lookNotNeeded()).toBeUndefined();
        session.dispose();
    });

    it('still needs no look on Continue, a later turn, until a screen changes (16 Dec: a pet salon hunted a kit fault for 1.5M tokens)', () => {
        const { session, inside } = begun();
        end(session, 'create_project', KIT, 'set up, builds', DONE);
        // The task paused and Continue started a new turn: nothing in it made the app.
        inside.turn = { id: 't2', files: new Map(), seq: 0, lastEditSeq: 0, runs: [], pageChecks: new Map() };
        expect(inside.lookNotNeeded()).toContain('finished and tested');
        end(session, 'edit_file', [{ path: 'src/desk/pages/Fees.jsx', before: null, after: '// changed\n' }]);
        expect(inside.lookNotNeeded()).toBeUndefined();
        session.dispose();
    });

    it('leaves every other project to be looked at', () => {
        const { session, inside } = begun();
        end(session, 'create_project', [file('src/pages/Home.tsx')]);
        expect(inside.lookNotNeeded()).toBeUndefined();
        session.dispose();
    });
});
