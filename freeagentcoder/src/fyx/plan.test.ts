import { describe, expect, it } from 'vitest';
import { asksWhatIsRunning, planFyx, wantsChatExport, type FyxContext } from './plan';
import { FyxProvider } from './provider';
import { FYX_TRIES, triesFor } from './tries';
import { quickReply } from '../agent/quickReply';
import { isReadOnlyCommand } from '@agentic/core';
import { LocalWorkspace, makeZipTool } from '@agentic/core/node';

const win: FyxContext = {
    platform: 'win32',
    shell: 'bash',
    dirs: ['homes', 'src', 'node_modules'],
    files: ['package.json', 'site.zip'],
    packageManager: 'npm',
    scripts: ['dev', 'build', 'test', 'lint'],
    git: true,
};
const linux: FyxContext = { ...win, platform: 'linux' };

const commands = (prompt: string, ctx = win) => planFyx(prompt, ctx)?.steps.map((s) => s.command);

describe('planFyx: messages that are not chores', () => {
    it('leaves a message that hands over a path or asks for a link to the model (a real chat made a 1.6 GB zip)', () => {
        expect(planFyx('run the wallpaper app and give me the localhost link. flutter zip is here: C:\\Users\\Lenovo\\Desktop\\flutter_windows.zip', win)).toBeUndefined();
        expect(planFyx('the flutter zip is here, please run it', win)).toBeUndefined();
        expect(planFyx('give me the link to the site', win)).toBeUndefined();
    });
});

describe('planFyx: deleting', () => {
    const here: FyxContext = { ...win, dirs: ['packlight', 'dist', 'node_modules', '.git'], files: ['package.json', 'packlight.zip', '.env'] };

    it('deletes what the user names, undoably, and never zips on "delete" (a real chat made a new zip)', () => {
        // The user's own words, typos and all.
        expect(commands('delete the curret the packlight zip', here)).toEqual(['rm -rf "packlight.zip"']);
        expect(commands('delete that zip folder', here)).toEqual(['rm -rf "packlight.zip"']);
        expect(commands('delete packlight.zip', here)).toEqual(['rm -rf "packlight.zip"']);
        expect(commands('remove the dist folder', here)).toEqual(['rm -rf "dist"']);
        expect(planFyx('delete the zip', here)?.done).toBe('Deleted packlight.zip. Undo changes brings it back.');
    });

    it('leaves the model what it cannot be sure of, and never takes git or secrets', () => {
        const two: FyxContext = { ...here, files: ['a.zip', 'b.zip'] };
        expect(planFyx('delete the zip', two)).toBeUndefined();
        expect(planFyx('delete the login page', here)).toBeUndefined();
        expect(planFyx('delete .git', here)).toBeUndefined();
        expect(planFyx('delete .env', here)).toBeUndefined();
        expect(planFyx('remove unused imports', here)).toBeUndefined();
    });

    it('removes a package only when the project has it, or the request says package', () => {
        const deps: FyxContext = { ...win, dependencies: ['lodash', 'react', '@types/node'] };
        expect(commands('remove lodash', deps)).toEqual(['npm uninstall lodash']);
        expect(commands('remove @types/node', deps)).toEqual(['npm uninstall @types/node']);
        expect(commands('uninstall moment', deps)).toEqual(['npm uninstall moment']);
        expect(commands('remove the package moment', deps)).toEqual(['npm uninstall moment']);
        // Code cleanup, for the model: it once ran `npm uninstall unused imports` and called it done.
        expect(planFyx('remove unused imports', deps)).toBeUndefined();
        expect(planFyx('remove the unused code', deps)).toBeUndefined();
    });
});

describe('planFyx: zipping', () => {
    const step = (prompt: string, ctx = win) => planFyx(prompt, ctx)?.steps[0];

    it('zips the folder the request names with make_zip, under the name it asks for (it leaves out heavy folders and secrets itself)', () => {
        const plan = planFyx('hey make the whole homes folder into zip file named home-zip in this current folder', win);
        expect(plan?.kind).toBe('zip');
        expect(plan?.steps[0]).toMatchObject({ tool: 'make_zip', args: { folder: 'homes', output: 'home-zip.zip' } });
        expect(plan?.steps[0]!.args).not.toHaveProperty('keep_all');
        expect(plan?.done).toMatch(/Left out node_modules/);
        expect(plan?.done).toContain('Left out .env files (they hold secrets).');
    });

    it('keeps the rebuildable folders when asked to, and the secrets only when named; zips already there stay in (4 Dec)', () => {
        const all = step('zip homes including node_modules')!.args!;
        expect(all.keep_all).toBe(true);
        expect(all.exclude).toContain('.env');
        expect(all.exclude).not.toContain('node_modules');
        expect(all.exclude).not.toContain('*.zip');
        expect(step('zip homes including node_modules and .env')!.args!.exclude).not.toContain('.env');
    });

    it('is the same on every system, with no time limit', () => {
        expect(step('compress the homes folder', linux)).toMatchObject({ tool: 'make_zip', args: { folder: 'homes', output: 'homes.zip' } });
        expect(step('compress the homes folder', linux)!.timeout).toBeUndefined();
    });

    it('zips the whole project into one folder named after it, by its name too ("new2 zip")', () => {
        const ctx = { ...win, name: 'new2' };
        for (const prompt of ['zip this project', 'creat a zip for this project', 'new2 zip', 'make a zip']) {
            const plan = planFyx(prompt, ctx);
            expect(plan?.steps[0], prompt).toMatchObject({ tool: 'make_zip', args: { folder: '.', output: 'new2.zip' } });
            expect(plan?.done, prompt).toContain('Zipped the project into new2.zip, in this folder, and checked that it opens; it opens to the folder new2.');
        }
        expect(step('zip this project')!.args).toMatchObject({ folder: '.', output: 'project.zip' });
    });

    it('knows the project by its name however it is spaced (15 Nov: "the new test-2" went to a model for minutes)', () => {
        const ctx = { ...win, name: 'new-test-2' };
        for (const prompt of ['make a zip file for the new test-2', 'make a zip file for the new-test-2', 'zip new_test_2']) {
            expect(step(prompt, ctx), prompt).toMatchObject({ tool: 'make_zip', args: { folder: '.', output: 'new-test-2.zip' } });
        }
        // Another name is still not this project.
        expect(planFyx('make a zip file for the new test-3', ctx)).toBeUndefined();
    });

    it('does not guess a folder that is not there', () => {
        expect(planFyx('zip the photos folder', win)).toBeUndefined();
        expect(planFyx('i mean zip the new3 fodler', { ...win, name: 'new2' })).toBeUndefined();
    });

    it('extracts an archive into a folder of its name', () => {
        expect(commands('unzip site.zip')).toEqual([`node -e "require('fs').mkdirSync('site',{recursive:true})"`, 'C:/Windows/System32/tar.exe -x -f "site.zip" -C "site"']);
    });

    it.skipIf(process.platform !== 'win32')('makes a zip Windows opens to the project folder, without secrets, keeping zips that were there', async () => {
        const { mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs');
        const { spawnSync } = await import('node:child_process');
        const { tmpdir } = await import('node:os');
        const path = await import('node:path');
        const parent = mkdtempSync(path.join(tmpdir(), 'fac-zip-'));
        const project = path.join(parent, 'new2');
        mkdirSync(path.join(project, 'server', 'src'), { recursive: true });
        mkdirSync(path.join(project, 'node_modules', 'x'), { recursive: true });
        mkdirSync(path.join(project, '.freeagentcoder', 'attachments'), { recursive: true });
        writeFileSync(path.join(project, 'package.json'), '{}');
        writeFileSync(path.join(project, 'server', 'src', 'app.ts'), 'export {};');
        writeFileSync(path.join(project, 'server', '.env'), 'JWT_SECRET=s3cret');
        writeFileSync(path.join(project, 'server', '.env.example'), 'JWT_SECRET=');
        writeFileSync(path.join(project, 'data.zip'), 'data');
        writeFileSync(path.join(project, 'node_modules', 'x', 'index.js'), '');
        writeFileSync(path.join(project, '.freeagentcoder', 'attachments', 'shot.png'), '');
        const planned = planFyx('new2 zip', { ...win, name: 'new2' })!.steps[0]!;
        const tool = makeZipTool();
        const ctx = { workspace: new LocalWorkspace(project), signal: new AbortController().signal } as never;
        const prepared = await tool.prepare(planned.args as never, ctx);
        const result = 'run' in prepared ? await prepared.run() : prepared;
        expect(result.isError, result.content).toBeFalsy();
        const listed = spawnSync('C:/Windows/System32/tar.exe', ['-tf', 'new2.zip'], { cwd: project, encoding: 'utf8' }).stdout.split(/\r?\n/).filter(Boolean);
        expect(listed.every((entry) => entry.startsWith('new2/'))).toBe(true);
        expect(listed).toEqual(expect.arrayContaining(['new2/package.json', 'new2/server/src/app.ts', 'new2/server/.env.example', 'new2/data.zip']));
        expect(listed.join(' ')).not.toMatch(/node_modules|\.freeagentcoder|server\/\.env(?!\.)|new2\.zip/);
    }, 60_000);
});

describe('planFyx: git', () => {
    it('commits with the message given, and pushes when asked', () => {
        expect(commands('commit everything with message "update the navbar" and push')).toEqual(['git add -A', 'git commit -m "update the navbar"', 'git push']);
    });

    it('leaves writing a commit message to the model', () => {
        expect(planFyx('commit my changes', win)).toBeUndefined();
    });

    it('never force-pushes', () => {
        expect(planFyx('force push to main', win)).toBeUndefined();
    });

    it('leaves a new repository, a named folder or public/private to the agent (4 Dec: it pushed the wrong repository)', () => {
        const here: FyxContext = { ...win, dirs: [...win.dirs, 'aws-ml'] };
        for (const prompt of ['create a new repo named aws and push the aws-ml folder', 'push aws-ml to github', 'push this folder to a new repository', 'make the repo private and push', 'push to https://github.com/me/aws']) {
            expect(planFyx(prompt, here), prompt).toBeUndefined();
        }
        expect(commands('push', here)).toEqual(['git push']);
    });

    it('pulls, shows status, makes and switches branches', () => {
        expect(commands('git pull')).toEqual(['git pull']);
        expect(commands('what changed?')).toEqual(['git status --short --branch']);
        expect(commands('create a new branch called feature/login')).toEqual(['git switch -c "feature/login"']);
        expect(commands('switch to branch main')).toEqual(['git switch "main"']);
    });

    it('clones and forks GitHub repositories', () => {
        expect(commands('clone https://github.com/expressjs/express')).toEqual(['git clone "https://github.com/expressjs/express"']);
        expect(commands('fork https://github.com/expressjs/express')).toEqual(['gh repo fork "https://github.com/expressjs/express" --clone']);
    });
});

describe('planFyx: packages and scripts', () => {
    it('installs dependencies and adds packages with the project package manager', () => {
        expect(commands('install the dependencies')).toEqual(['npm install']);
        expect(commands('add axios and zod')).toEqual(['npm install axios zod']);
        expect(commands('install vitest as a dev dependency')).toEqual(['npm install vitest --save-dev']);
        expect(commands('add axios', { ...win, packageManager: 'pnpm' })).toEqual(['pnpm add axios']);
    });

    it('runs scripts the project has, dev servers in the background', () => {
        const dev = planFyx('start the dev server', win);
        expect(dev?.steps[0]).toEqual({ command: 'npm run dev', background: true, timeout: undefined });
        expect(commands('run the tests')).toEqual(['npm test']);
        expect(planFyx('run the deploy', win)).toBeUndefined();
    });
});

describe('planFyx: files', () => {
    it('creates folders and files, and moves only what exists', () => {
        expect(commands('create a folder named assets')).toEqual([`node -e "require('fs').mkdirSync('assets',{recursive:true})"`]);
        expect(commands('rename homes to home')).toEqual([`node -e "require('fs').renameSync('homes','home')"`]);
        expect(planFyx('rename ghost to spirit', win)).toBeUndefined();
    });
});

describe('planFyx: leaves real work to the model', () => {
    it.each([
        'fix the bug in the login page',
        'why does the build fail?',
        'add a dark mode toggle to the navbar component',
        'explain how git push works',
        'zip the homes folder and then deploy it to vercel with a custom domain and analytics please and thank you very much indeed',
        'refactor the install script',
        'add a login feature',
        'add support for dark mode',
        'install a test for the login form',
    ])('%s', (prompt) => {
        expect(planFyx(prompt, win)).toBeUndefined();
    });
});

describe('FyxProvider', () => {
    const plan = planFyx('commit everything with message "x" and push', win)!;

    async function next(messages: unknown[]) {
        const events = [];
        for await (const event of new FyxProvider(plan).stream({ model: 'fyx-1', system: '', tools: [], messages } as never)) {events.push(event);}
        return events.at(-1) as { message: { content: string; toolCalls?: { args: { command: string } }[] } };
    }

    it('plays one step at a time, then reports, using no tokens', async () => {
        const user = { role: 'user', content: 'commit' };
        expect((await next([user])).message.toolCalls?.[0]!.args.command).toBe('git add -A');
        const ok = { role: 'tool', toolCallId: 'a', name: 'run_command', content: 'Exit code: 0\n' };
        expect((await next([user, { role: 'assistant', content: '' }, ok])).message.toolCalls?.[0]!.args.command).toBe('git commit -m "x"');
        const end = await next([user, { role: 'assistant', content: '' }, ok, { role: 'assistant', content: '' }, ok, { role: 'assistant', content: '' }, ok]);
        expect(end.message.toolCalls).toBeUndefined();
        expect(end.message.content).toMatch(/no tokens/);
    });

    it('stops at a failed step and offers the agent', async () => {
        const end = await next([{ role: 'user', content: 'x' }, { role: 'assistant', content: '' }, { role: 'tool', toolCallId: 'a', name: 'run_command', content: 'Exit code: 128\nfatal: not a git repository' }]);
        expect(end.message.content).toMatch(/step 1 failed[\s\S]*not a git repository[\s\S]*continue/);
    });
});

describe('planFyx: a project in a subfolder', () => {
    const repo: FyxContext = {
        ...win,
        dirs: ['homes', 'api'],
        files: [],
        packageManager: undefined,
        scripts: [],
        subprojects: [
            { dir: 'homes', packageManager: 'npm', scripts: ['dev', 'build'] },
            { dir: 'api', packageManager: 'pnpm', scripts: ['start'] },
        ],
    };

    it('runs the website locally from the folder it lives in', () => {
        expect(planFyx('can you run the website in localy in the local host in homes', repo)?.steps[0]).toEqual({ command: 'npm --prefix "homes" run dev', background: true, timeout: undefined });
        expect(planFyx('start the api server', repo)?.steps[0]!.command).toBe('pnpm --dir "api" run start');
    });

    it('uses the only subproject when the request names none', () => {
        const one: FyxContext = { ...repo, subprojects: [repo.subprojects![0]!] };
        expect(planFyx('can you run the website locally', one)?.steps[0]!.command).toBe('npm --prefix "homes" run dev');
        expect(planFyx('install dependencies', one)?.steps[0]!.command).toBe('npm --prefix "homes" install');
    });

    it('asks the model when it cannot tell which project', () => {
        expect(planFyx('run the website locally', repo)).toBeUndefined();
    });

    it('installs a project that was never installed before starting it (14 Nov: Vite failed with no node_modules)', () => {
        const fresh: FyxContext = { ...repo, subprojects: [{ dir: '1-dash-gram', packageManager: 'npm', scripts: ['dev', 'build'], dependencies: ['react', 'vite'], installed: false }] };
        const plan = planFyx('run it', fresh);
        expect(plan?.steps.map((s) => s.command)).toEqual(['npm --prefix "1-dash-gram" install', 'npm --prefix "1-dash-gram" run dev']);
        expect(plan?.intro).toBe('Installing its packages, then starting dev in 1-dash-gram in the background.');
        // Installed already: started at once.
        const ready: FyxContext = { ...fresh, subprojects: [{ ...fresh.subprojects![0]!, installed: true }] };
        expect(planFyx('run it', ready)?.steps).toHaveLength(1);
    });
});

describe('Fyx says a start failed when it did', () => {
    it('never calls a background start that already failed a success', async () => {
        const { succeeded } = await import('./provider');
        const failedVite = 'Started background process p1: npm --prefix "1-dash-gram" run dev\nIt already exited with code 1.\nOutput so far:\nfailed to load config from c:\\new-test\\1-dash-gram\\vite.config.ts';
        expect(succeeded(failedVite)).toBe(false);
        const stillRunningButBroken = 'Started background process p1: npm run dev\nIt is still running. Use the process tool to read more output or stop it.\nOutput so far:\nfailed to load config from vite.config.ts\nerror when starting dev server';
        expect(succeeded(stillRunningButBroken)).toBe(false);
        expect(succeeded('Started background process p1: npm run dev\nIt is still running.\nIt is serving at http://localhost:5173/\nOutput so far:\n  VITE ready in 300 ms')).toBe(true);
        expect(succeeded('Started background process p1: npm run dev\nIt is still running. Use the process tool to read more output or stop it.\nOutput so far:\n> dev\n> vite')).toBe(true);
        expect(succeeded('Exit code: 0\nok')).toBe(true);
        expect(succeeded('Exit code: 1\nnope')).toBe(false);
    });
});

describe('planFyx: running and opening the app, the way people ask', () => {
    it('runs the dev server for "can you run again", "run it", "restart the server"', () => {
        // A real chat: "can you run again" went to the model and cost 156K tokens.
        for (const prompt of ['can you run again', 'run it', 'restart the server', 'run i will see the website locally']) {
            expect(planFyx(prompt, win)?.kind, prompt).toBe('run-dev');
        }
    });

    it('opens the running app for "open lick", "open the link", "show me the site", with no command and no model', () => {
        const serving = { ...win, serving: 'http://localhost:5173/' };
        for (const prompt of ['open lick', 'open the link', 'show me the site', 'where is the link?', 'can you open it in the browser']) {
            const plan = planFyx(prompt, serving);
            expect(plan, prompt).toMatchObject({ kind: 'open', steps: [], open: true });
        }
        // Nothing running yet: start it, then open it.
        expect(planFyx('open the link', win)).toMatchObject({ kind: 'run-dev', open: true });
        // A longer request about the link still goes to the model.
        expect(planFyx('give me the link to the site', serving)).toBeUndefined();
    });

    it('frees the ports the user names, or the project’s dev port, on the user’s word only', () => {
        expect(planFyx('stop the server on port 5173', { ...win, devPort: 5173 })?.steps[0]!.command).toContain('const ports=[5173]');
        expect(planFyx('close the previous ports', { ...win, devPort: 5173 })?.steps[0]!.command).toContain('const ports=[5173,5174,5175,5176,5177,5178]');
        expect(planFyx('close port 5174 and 5175', win)?.steps[0]!.command).toContain('const ports=[5174,5175]');
        expect(planFyx('stop the old server', win)).toBeUndefined();
    });
});

describe('planFyx: questions are not chores', () => {
    it('leaves a question about the work to the model, even when it mentions running it', () => {
        // A real chat: this started the dev server instead of answering.
        expect(planFyx('still how much time to complete the project and run it locally', win)).toBeUndefined();
        expect(planFyx('is it running locally?', win)).toBeUndefined();
        expect(planFyx('done?', win)).toBeUndefined();
        expect(planFyx('run the website locally', win)?.kind).toBe('run-dev');
    });

    it('leaves a change to the look to the model, even when it ends with running it', () => {
        // The release check, 21 Dec: this only started the dev server, with no model and nothing changed.
        expect(planFyx('Give this website a completely new look: different colours and fonts, aesthetic and creative. Only change the UI, and make sure nothing breaks. Run it locally.', win)).toBeUndefined();
        expect(planFyx('change the fonts and run it', win)).toBeUndefined();
        expect(planFyx('make the UI creative and run it locally', win)).toBeUndefined();
        expect(planFyx('install the packages and run it locally', win)?.kind).toBeDefined();
    });
});

describe('planFyx: one-word questions about the running app', () => {
    it('answers "links?" with the address, with no model (it cost 33K tokens and was sent back twice)', () => {
        const serving = { ...win, serving: 'http://localhost:5173/' };
        for (const prompt of ['links?', 'link', 'the link?', 'url?', 'link pls', 'where is it running?', 'which port?']) {
            expect(planFyx(prompt, serving), prompt).toMatchObject({ kind: 'open', steps: [], open: true });
        }
        expect(planFyx('links?', win)).toMatchObject({ kind: 'run-dev', open: true });
        // A message about links in the app is work for the model.
        expect(planFyx('the links in the footer are broken', serving)).toBeUndefined();
    });

    it('finds the app among the servers running on the computer when this chat does not know its address', () => {
        // The real case: Fyx started PackLight from zip-chore, and "link?" went to a model for two minutes.
        const zipChore: FyxContext = {
            ...win,
            name: 'zip-chore',
            scripts: [],
            subprojects: [{ dir: 'packlight', packageManager: 'npm', scripts: ['dev'] }],
            running: [
                { url: 'http://localhost:4000', project: 'packlight · server', tool: 'Node (tsx)' },
                { url: 'http://localhost:5173/', project: 'packlight · client', tool: 'Vite' },
                { url: 'http://localhost:3000/', project: 'other-app', tool: 'Next.js' },
            ],
        };
        expect(planFyx('link?', zipChore)).toMatchObject({ kind: 'open', done: 'It is running at http://localhost:5173/; the preview is open.' });
    });
});

describe('planFyx: this chat as a file', () => {
    const ready = { ...win, chatExport: { file: 'chat-history.txt', turns: 10 } };

    it('saves the whole chat the editor already wrote, for the ways people ask', () => {
        for (const prompt of ['give this hole chat history into a .txt', 'export the chat', 'save this conversation as a text file', 'can you put the whole chat into a txt file', 'download the chat transcript']) {
            expect(planFyx(prompt, ready), prompt).toMatchObject({ kind: 'chat-export', steps: [] });
        }
        expect(planFyx('give this hole chat history into a .txt', ready)?.done).toContain('chat-history.txt in this folder: 10 requests, with every reply and step');
    });

    it('knows the format asked for, and leaves other requests about chat alone', () => {
        expect(wantsChatExport('give this hole chat history into a .txt')).toBe('txt');
        expect(wantsChatExport('export the conversation as markdown')).toBe('md');
        expect(wantsChatExport('save the chat')).toBeUndefined();
        expect(wantsChatExport('build a chat app and save messages to a file')).toBeUndefined();
        expect(wantsChatExport('add a chat page to the site')).toBeUndefined();
        // Nothing written yet (an empty chat): no plan.
        expect(planFyx('export the chat', win)).toBeUndefined();
    });
});

describe('planFyx: what is running', () => {
    const running = { ...win, running: [{ url: 'http://localhost:5173/', project: 'new2 · client', tool: 'Vite' }, { url: 'http://localhost:4000/', project: 'new2 · server', tool: 'Node (tsx)' }] };

    it('lists the running servers with their links, with no model', () => {
        for (const prompt of ["what's running?", 'show running ports', 'which servers are running', 'running links', 'what is running on my computer', 'list the running servers and their links', 'current ports?']) {
            expect(planFyx(prompt, running), prompt).toMatchObject({ kind: 'running', steps: [] });
        }
        expect(planFyx("what's running?", running)?.done).toContain('| http://localhost:5173/ | new2 · client | Vite |');
        expect(planFyx("what's running?", { ...win, running: [] })?.done).toBe('No dev server is running on this computer.');
        expect(asksWhatIsRunning('which ports are open')).toBe(true);
        expect(asksWhatIsRunning('make the running man animation smoother')).toBe(false);
    });

    it('answers the question as people ask it, from this computer and not a model', () => {
        const asked = ['any ports are opened now?', 'any ports are live?', 'are there any ports open', 'any open ports?', 'is my server running?', 'is the app running', "what's running on localhost?", 'which ports are in use?', 'are any servers running right now?'];
        for (const prompt of asked) {
            expect(asksWhatIsRunning(prompt), prompt).toBe(true);
            expect(planFyx(prompt, running), prompt).toMatchObject({ kind: 'running', steps: [] });
        }
        for (const prompt of ['open port 3000 in the firewall', 'is the server running slow because of the database?', 'are any servers running out of memory', 'make the app run on port 8080']) {
            expect(asksWhatIsRunning(prompt), prompt).toBe(false);
        }
    });
});

describe('Try Fyx: every try is a chore Fyx does at once, with no AI and no OK to give', () => {
    for (const t of FYX_TRIES) {
        it(t.prompt, () => {
            // Nothing answers it before Fyx does (a greeting or a yes would).
            expect(quickReply(t.prompt, { project: 'shop', hasHistory: false })).toBeUndefined();
            const plan = planFyx(t.prompt, { ...win, running: [] });
            expect(plan).toBeDefined();
            expect(plan?.steps.every((step) => isReadOnlyCommand(step.command))).toBe(true);
        });
    }

    it('the git ones only in a repository', () => {
        expect(triesFor(false).map((t) => t.prompt)).toEqual(["What's running on this computer?"]);
        expect(triesFor(true)).toHaveLength(3);
        for (const t of FYX_TRIES.filter((x) => x.git)) {
            expect(planFyx(t.prompt, { ...win, git: false, running: [] })).toBeUndefined();
        }
    });
});
