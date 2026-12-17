import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { classifyTask, isFollowUp } from './catalog';
import { completionReview, filesNear, gateResults, onlyChecks, projectNames } from './gates';
import { buildBrief, choosePlaybooks, evaluateGates, playbookById, reviewMessage, runChecks } from './playbooks';

let root: string;

beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'fac-gates-'));
    // A plain web game, and beside it an app with a real build.
    await mkdir(path.join(root, 'snake-and-ladder', 'js'), { recursive: true });
    await writeFile(path.join(root, 'snake-and-ladder', 'index.html'), '<!doctype html>');
    await writeFile(path.join(root, 'snake-and-ladder', 'js', 'game.js'), 'let turn = 0;');
    await mkdir(path.join(root, 'shop', 'src'), { recursive: true });
    await writeFile(path.join(root, 'shop', 'package.json'), '{"scripts":{"build":"vite build"}}');
    await writeFile(path.join(root, 'shop', 'src', 'App.tsx'), 'export default function App() { return null; }');
});

afterAll(async () => {
    await rm(root, { recursive: true, force: true });
});

const game = ['snake-and-ladder/index.html', 'snake-and-ladder/js/game.js'];
const reply = 'The game is ready.';

describe('gates for the project as it is', () => {
    const general = choosePlaybooks('make a snake and ladder game', 'deep', new Set());
    const web = choosePlaybooks('build a website for my shop', 'deep', new Set());

    it('reads the folders of the changed files, up to the root and no further', async () => {
        const names = await filesNear(root, ['shop/src/App.tsx']);
        expect(names.has('package.json')).toBe(true);
        expect(names.has('App.tsx')).toBe(true);
        expect(names.has('index.html')).toBe(false);
        expect([...(await filesNear(root, ['../outside/file.js']))].sort()).toEqual(['shop', 'snake-and-ladder']);
    });

    it('lets a plain HTML game finish with no build or tests run', async () => {
        expect(general.map((p) => p.id)).toEqual(['general']);
        // The old rule: refused until a build or test command that does not exist had passed.
        expect(evaluateGates(general, [], false).some((g) => g.required)).toBe(true);
        expect(await completionReview(general, [], false, root, game, reply)).toBeUndefined();
        expect((await gateResults(general, [], false, root, game)).every((g) => !g.required)).toBe(true);
    });

    it('lets a static site finish without npm run build', async () => {
        expect(web.map((p) => p.id)).toEqual(['web']);
        expect(await completionReview(web, [], false, root, game, reply)).toBeUndefined();
    });

    it('still holds a project with a build to it', async () => {
        const app = ['shop/src/App.tsx'];
        expect(await completionReview(web, [], false, root, app, reply)).toContain('Production build: not run');
        expect(await completionReview(general, [], false, root, app, reply)).toContain('Build or tests: not run');
        const failed = [{ command: 'npm run build', exitCode: 1, background: false }];
        expect(await completionReview(web, failed, false, root, app, reply)).toContain('failed (exit 1)');
        const passed = [{ command: 'npm run build', exitCode: 0, background: false }];
        expect(await completionReview(web, passed, false, root, app, reply)).toBeUndefined();
    });

    it('sends a build back once when its reply names keys but wrote no .env.example', async () => {
        const dir = await mkdtemp(path.join(tmpdir(), 'fac-env-'));
        await writeFile(path.join(dir, 'index.html'), '<!doctype html>');
        const namesKeys = 'The app is ready. Email is not set up yet: add your EmailJS service ID and public key to .env (VITE_EMAILJS_SERVICE_ID, VITE_EMAILJS_PUBLIC_KEY).';
        // Plain HTML, so no build gate holds it; only the missing .env.example does.
        expect(await completionReview(general, [], false, dir, ['index.html'], namesKeys)).toContain('.env.example');
        // A reply that mentions no outside service is let through.
        expect(await completionReview(general, [], false, dir, ['index.html'], 'The app is ready.')).toBeUndefined();
        // Once the file is there, it finishes.
        await writeFile(path.join(dir, '.env.example'), 'VITE_EMAILJS_SERVICE_ID=');
        expect(await completionReview(general, [], false, dir, ['index.html'], namesKeys)).toBeUndefined();
        await rm(dir, { recursive: true, force: true });
    });

    it('tells the agent to keep a small build small', () => {
        const brief = buildBrief(general, false, 'make a snake and ladder game');
        expect(brief).toContain('plain HTML, CSS and JavaScript');
        expect(brief).toContain('do not add a build system or a test runner just to pass one');
        expect(brief).not.toContain('Preflight: call inspect_environment');
        // A stack with real toolchains still checks they are installed.
        expect(buildBrief(choosePlaybooks('build a flutter app', 'deep', new Set()), false, 'x')).toContain('Preflight: call inspect_environment with');
    });
});

describe('Continue', () => {
    it('is a follow-up, so the task keeps its tier and checks', () => {
        expect(isFollowUp('Continue where you left off.')).toBe(true);
        expect(classifyTask('Continue where you left off.', 'deep').tier).toBe('deep');
    });
});

describe('the chat playbook', () => {
    it('is chosen for a chatbot, whatever stack the words name', () => {
        // The real request that spent 48 steps on a retired model and a missing key.
        const student = 'Create a simple GenAI project called AI Student Chatbot. Build a basic chatbot using an LLM API. Use Python + Flask/FastAPI for the backend.';
        expect(choosePlaybooks(student, 'deep', new Set()).map((p) => p.id)).toEqual(['chat']);
        expect(choosePlaybooks('build an ai chat app for my bakery customers in react', 'deep', new Set()).map((p) => p.id)).toEqual(['chat']);
        expect(choosePlaybooks('build a website for my shop', 'deep', new Set()).map((p) => p.id)).not.toContain('chat');
    });
});

describe('the extension playbook', () => {
    it('is chosen for a browser extension, even one that works on websites, and checks it without a build', () => {
        const ids = (prompt: string) => choosePlaybooks(prompt, 'deep', new Set()).map((p) => p.id);
        expect(ids('build a chrome extension that summarises any website I open')).toEqual(['extension']);
        expect(ids('make an Edge add-on with an AI chat assistant in the popup')).toEqual(['extension']);
        expect(ids('create a manifest v3 extension that blocks distracting sites')).toEqual(['extension']);
        expect(ids('write a browser plugin that saves my open tabs')).toEqual(['extension']);
        expect(ids('build a VS Code extension that formats SQL')).not.toContain('extension');
        expect(ids('build a website for my shop')).not.toContain('extension');
        const brief = buildBrief(choosePlaybooks('build a chrome extension that counts words', 'deep', new Set()), false, 'x');
        expect(brief).toContain('create_project kind extension');
        expect(brief).toContain('npm run check');
        expect(brief).not.toContain('npm run build');
    });
});

describe('the documents playbook', () => {
    it('is chosen for a request to make slides or a PDF', () => {
        const nepal = 'i need a small ppt for presenting this so min 10 slides, 12 slides total on Nepal floods 2026, keep images and flow charts and causes, a pdf';
        expect(choosePlaybooks(nepal, 'deep', new Set()).map((p) => p.id)).toEqual(['documents']);
        expect(choosePlaybooks('generate a pdf report of our sales data', 'deep', new Set()).map((p) => p.id)).toEqual(['documents']);
    });

    it('is not chosen for an app that happens to export PDFs', () => {
        expect(choosePlaybooks('build a web app that exports invoices as pdf', 'deep', new Set()).map((p) => p.id)).not.toContain('documents');
    });

    it('carries the colour and path rules that broke real builds', () => {
        const request = 'generate a pdf report of our sales data';
        const brief = buildBrief(choosePlaybooks(request, 'deep', new Set()), false, request);
        expect(brief).toContain('RGBColor.from_string');
        expect(brief).toContain('os.path.dirname(os.path.abspath(__file__))');
    });

    it('gives an analysis deck the analyst\'s process and design, not the Gamma one or the Word rules', () => {
        const request = "House purchase onetime investment 1 Cr vs investment in mutual fund in vizag,  show mf advantage then individual house property and add house registration charges and after 5 years to compate tax also. explain the mf advantage to investor and return 12% in mf and house property return as per vizag date should take. Need pdf. So I need perfect points to show and to present to the investor. So I'll ask it to make a presentation in a PDF format.";
        const brief = buildBrief(choosePlaybooks(request, 'deep', new Set()), false, request);
        expect(brief).toContain('web_search');
        expect(brief).toContain('.freeagentcoder/scripts/model_');
        expect(brief).toContain('theme "analysis"');
        expect(brief).toContain('If make_deck says Not built');
        expect(brief).not.toContain('Gamma');
        expect(brief).not.toContain('find_image with concrete');
        expect(brief).not.toContain('python-docx');
        const pitch = buildBrief(choosePlaybooks('create a presentation on climate change', 'deep', new Set()), false, 'create a presentation on climate change');
        expect(pitch).toContain('Gamma');
        expect(pitch).not.toContain('model_<name>.py');
    });

    it('sends only the part of its guide the request is for', () => {
        const brief = (request: string) => buildBrief(choosePlaybooks(request, 'deep', new Set()), false, request);
        const deck = brief('create a presentation on climate change');
        expect(deck).toContain('make_deck');
        expect(deck).not.toContain('python-docx');
        expect(deck).not.toContain('openpyxl');
        const report = brief('generate a pdf report of our sales data');
        expect(report).toContain('reportlab');
        expect(report).not.toContain('Gamma');
        // "An Excel report" is a workbook.
        const workbook = brief('make an excel report of my monthly expenses with a chart');
        expect(workbook).toContain('ws.freeze_panes');
        expect(workbook).toContain('check_document on the .xlsx');
        expect(workbook).not.toContain('reportlab');
        expect(workbook).not.toContain('Gamma');
        // Nothing named: all of it.
        const all = buildBrief([playbookById('documents')!], false, 'the usual');
        expect(all).toContain('Gamma');
        expect(all).toContain('openpyxl');
    });
});

describe('the automation playbook', () => {
    const ids = (request: string, files: string[] = []) => choosePlaybooks(request, 'deep', new Set(files)).map((p) => p.id);

    it('is chosen for a chore script, with the documents guide when it makes a workbook or a report', () => {
        expect(ids('write a python script that renames my photos by the date they were taken')).toEqual(['automation']);
        expect(ids('i want to rename all my files in Downloads by type')).toEqual(['automation']);
        expect(ids('automate turning sales.csv into an excel workbook every monday')).toEqual(['automation', 'documents']);
        expect(ids('build a scraper tool that collects job posts')).toEqual(['automation']);
    });

    it('is not chosen for an app that automates something, or for another language', () => {
        expect(ids('build a react web app that automates invoice reminders')).not.toContain('automation');
        expect(ids('write a node script that renames my photos')).not.toContain('automation');
        expect(ids('automate the release notes', ['package.json'])).not.toContain('automation');
    });

    it('makes it safe by default and tried on a sample first', () => {
        const request = 'write a python script that renames my photos by the date they were taken';
        const brief = buildBrief(choosePlaybooks(request, 'deep', new Set()), false, request);
        expect(brief).toContain('--dry-run');
        expect(brief).toContain('.freeagentcoder/sample/');
        expect(brief).toContain('Ran on a sample (required)');
    });
});

describe('the .NET playbook', () => {
    it('is chosen for an ASP.NET build and requires dotnet build', () => {
        const chosen = choosePlaybooks('build a CRM web app in ASP.NET Core MVC with Identity', 'deep', new Set());
        expect(chosen.map((p) => p.id)).toEqual(['dotnet']);
        expect(chosen[0]!.toolchains).toEqual(['dotnet']);
    });
});

describe('checks after the last change (a real chat edited Dart files after its last analysis)', () => {
    const flutter = choosePlaybooks('fix my flutter app', 'deep', new Set(['pubspec.yaml'])).filter((p) => p.id === 'flutter');

    it('does not count a check that ran before the last edit', () => {
        const runs = [{ command: 'flutter analyze', exitCode: 0, background: false, seq: 2 }];
        const [analyze] = evaluateGates(flutter, runs, false, undefined, 5).filter((g) => g.label.includes('analysis'));
        expect(analyze).toMatchObject({ status: 'not_run', stale: true, required: true });
        expect(reviewMessage([analyze!], 'Done!')).toContain('not run since your last change');
        expect(evaluateGates(flutter, [...runs, { command: 'flutter analyze', exitCode: 0, background: false, seq: 6 }], false, undefined, 5).find((g) => g.label.includes('analysis'))?.status).toBe('passed');
    });

    it('gives a fix in a client-and-server app the full-stack guide, even one folder down', async () => {
        const open = await mkdtemp(path.join(tmpdir(), 'fac-zip-chore-'));
        try {
            for (const dir of ['packlight/client/src', 'packlight/server/src', 'node_modules/x']) {
                await mkdir(path.join(open, dir), { recursive: true });
            }
            await writeFile(path.join(open, 'packlight.zip'), '');
            const names = await projectNames(open);
            expect(names.has('packlight/client')).toBe(true);
            const prompt = 'In PackLight, trips I create never show up on the dashboard. Fix it.';
            expect(choosePlaybooks(prompt, 'deep', names).map((p) => p.id)).toEqual(['fullstack', 'web']);
            expect(choosePlaybooks(prompt, 'deep', new Set(['packlight', 'packlight.zip'])).map((p) => p.id)).toEqual(['web']);
            expect(buildBrief(choosePlaybooks(prompt, 'deep', names), false, prompt)).toContain('"items.reduce is not a function"');
        } finally {
            await rm(open, { recursive: true, force: true });
        }
    });

    it('gives an app people sign in to the full-stack guide, named or not', () => {
        const ids = (prompt: string) => choosePlaybooks(prompt, 'deep', new Set()).map((p) => p.id);
        // The user's habit tracker got the general guide, and crashed after every sign-in.
        expect(ids('Make a habit tracker: sign in, add habits, tick them off each day, and show a 7-day streak.')).toEqual(['fullstack']);
        expect(ids('Build a recipe app where users can sign up and save recipes')).toEqual(['fullstack']);
        expect(ids('Build a React dashboard with login')).toEqual(['fullstack', 'web']);
        // Another platform keeps its own guide.
        expect(ids('Build a Flutter mobile app with login')).toEqual(['flutter']);
        expect(ids('Build a habit tracker')).toEqual(['general']);
    });

    it('counts a build run in a subfolder through the package manager (the PackLight report said "Not run")', () => {
        const web = [playbookById('web')!];
        const status = (command: string, exitCode = 0) => evaluateGates(web, [{ command, exitCode, background: false, seq: 9 }], false).find((g) => g.label === 'Production build')?.status;
        expect(status('npm --prefix packlight/client run build')).toBe('passed');
        expect(status('pnpm -C "my app" build', 2)).toBe('failed');
        expect(status('yarn --cwd=client build')).toBe('passed');
        expect(status('npm --prefix packlight/client run dev')).toBe('not_run');
    });

    it('a run task keeps only the compile check, errors only, and only once code changed', () => {
        const run = [playbookById('run')!, ...runChecks(flutter)];
        const gates = run.flatMap((p) => p.gates);
        expect(gates.map((g) => g.command)).toEqual(['flutter analyze --no-fatal-infos --no-fatal-warnings']);
        expect(evaluateGates(run, [], false, undefined, 0).some((g) => g.required)).toBe(false);
        expect(evaluateGates(run, [], false, undefined, 3).filter((g) => g.required).length).toBe(1);
    });
});

describe('the full-stack playbook', () => {
    const ids = (prompt: string) => choosePlaybooks(prompt, 'deep', new Set()).map((p) => p.id);

    it('is chosen for MERN and other full-stack requests, with the web guide for the client', () => {
        expect(ids('build a MERN stack app for a gym with member sign-up')).toEqual(['fullstack']);
        expect(ids('create a full stack todo app')).toEqual(['fullstack']);
        expect(ids('create a react app with an express backend for booking tables')).toEqual(['fullstack', 'web']);
        expect(ids('build a vue frontend and a node.js api for a library')).toEqual(['fullstack', 'web']);
    });

    it('is not chosen for a frontend or an API on its own', () => {
        expect(ids('build a react dashboard for my sales numbers')).toEqual(['web']);
        expect(ids('build a REST API with express for my shop')).toEqual(['node-api']);
    });

    it('tells the agent how the client, the API and the database fit and run with nothing to install', () => {
        const brief = buildBrief(choosePlaybooks('build a MERN app', 'deep', new Set()), false, 'x');
        expect(brief).toContain('proxies /api to http://localhost:4000');
        expect(brief).toContain('mongodb-memory-server');
        expect(brief).toContain('httpOnly');
        expect(brief).toContain('Preflight: call inspect_environment with ["node","npm"]');
    });

    it('takes from the web playbook only what the client needs, without its site starters, other frameworks or repeated gates', () => {
        const chosen = choosePlaybooks('build a full-stack web app with a react dashboard', 'deep', new Set());
        expect(chosen.map((p) => p.id)).toEqual(['fullstack', 'web']);
        const brief = buildBrief(chosen, false, 'x');
        expect(brief).toContain('## Web app playbook');
        expect(brief).toContain('createBrowserRouter');
        expect(brief).toContain('Tailwind CSS 4');
        expect(brief).not.toContain('A portfolio, CV or personal site');
        expect(brief).not.toContain('create-next-app');
        expect(brief.match(/### Quality gates/g)).toHaveLength(1);
        // On its own, the web playbook keeps all of it.
        expect(buildBrief(choosePlaybooks('build a react dashboard for my sales numbers', 'deep', new Set()), false, 'x')).toContain('A portfolio, CV or personal site');
    });
});

describe('the web app playbook', () => {
    it('gives scaffold commands that never wait for answers, and the React and Next.js structure', () => {
        const brief = buildBrief(choosePlaybooks('build a react app for recipes', 'deep', new Set()), false, 'x');
        expect(brief).toContain('--template react-ts --no-interactive --no-immediate');
        expect(brief).toContain('createBrowserRouter');
        expect(brief).toContain('create-next-app@latest <folder> --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm --yes');
    });
});

describe('a task that changed nothing (16 Dec: "now add margins" to a kit that had them was sent back for checks)', () => {
    it('counts builds, tests, servers and looks as changing nothing', () => {
        for (const command of [
            'cd client && npm test',
            'cd server && npm run build',
            'npm run dev',
            'npx tsc --noEmit',
            'curl -s http://localhost:5173/ | head -20',
            'curl -s -X POST http://localhost:4000/api/auth/login -H "Content-Type: application/json" -d \'{"email":"a@b.c"}\' -c cookies.txt',
            'git status',
        ]) {
            expect(onlyChecks(command), command).toBe(true);
        }
    });

    it('counts installs, scaffolds, scripts and writes as changes', () => {
        for (const command of [
            'npm install zod',
            'cd client && npm i',
            'npm create vite@latest app -- --template react',
            'npx prisma migrate dev',
            'node scripts/seed.js',
            'echo hi > notes.txt',
            'find . -name "*.log" -delete',
            'git checkout main',
        ]) {
            expect(onlyChecks(command), command).toBe(false);
        }
    });
});
