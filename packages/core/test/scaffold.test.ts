import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FileReadTracker } from '../src/agent/state';
import { LocalWorkspace } from '../src/node/local-workspace';
import { checksFor, createProjectTool, folderProblem, landingPlan, nextSteps, offlineReport, packageName, runSteps, STAGING, stepsFor, writeFiles } from '../src/node/scaffold';
import { detectShell } from '../src/node/shell';

let root: string;

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'fac-scaffold-'));
  await mkdir(path.join(root, 'taken', 'src'), { recursive: true });
  await writeFile(path.join(root, 'taken', 'package.json'), '{}');
  await mkdir(path.join(root, 'editor-only', '.vscode'), { recursive: true });
  await writeFile(path.join(root, 'editor-only', 'README.md'), '# notes');
});

afterAll(() => rm(root, { recursive: true, force: true }));

const tool = createProjectTool(detectShell());
const tracker = new FileReadTracker();
const ctx = () => ({ workspace: new LocalWorkspace(root), signal: new AbortController().signal, files: tracker, checkpoints: { record() {} }, todos: { get: () => [], set() {} } }) as never;
const refusal = async (args: Record<string, unknown>) => {
  const prepared = await tool.prepare!(tool.normalize!(args) as never, ctx());
  return 'content' in prepared ? prepared.content : undefined;
};

describe('create_project', () => {
  it('names packages the way npm accepts', () => {
    expect(packageName('Gym Tracker')).toBe('gym-tracker');
    expect(packageName('  Café & Bar!! ')).toBe('cafe-bar');
    expect(packageName('***')).toBe('my-app');
  });

  it('takes a missing folder or one with only editor files, never one with a project in it', async () => {
    expect(await folderProblem(path.join(root, 'new-one'), 'new-one')).toBeUndefined();
    expect(await folderProblem(path.join(root, 'editor-only'), 'editor-only')).toBeUndefined();
    expect(await folderProblem(path.join(root, 'taken'), 'taken')).toBe('taken already has files (package.json, src). Work in that project, or pick a new folder name.');
  });

  it('refuses before running anything: a used folder, a name npm rejects, a folder outside, an unknown kind', async () => {
    expect(await refusal({ kind: 'react', folder: 'taken' })).toMatch(/^taken already has files/);
    expect(await refusal({ kind: 'react', folder: 'My Site' })).toBe('Use a folder name in lowercase letters, numbers and hyphens (npm requires it), e.g. "my-site".');
    expect(await refusal({ kind: 'react', folder: '../elsewhere' })).toBe('../elsewhere is outside the project folder.');
    expect(await refusal({ kind: 'django', folder: 'x' })).toBe('kind must be one of react, fullstack, next, static.');
    // Ways models name the kinds.
    expect(await refusal({ kind: 'MERN', folder: 'taken' })).toMatch(/^taken already has files/);
  });

  it('never runs a scaffolder that waits for answers, or a "--" a shell could swallow', () => {
    for (const kind of ['react', 'fullstack', 'next'] as const) {
      const { create, install } = stepsFor(kind, '/w/app', '/w', 'app');
      for (const step of [...create, ...install]) expect(step.command).not.toMatch(/\s--\s/);
      expect(create[0]!.command).toMatch(/--no-interactive|--yes$|--yes --skip-install$/);
    }
  });

  it('installs the server only after its package.json is written, so npm never walks up into another project', () => {
    const { create, install } = stepsFor('fullstack', '/w/gym', '/w', 'gym');
    expect(create.map((s) => [s.command.split(' ').slice(0, 3).join(' '), s.cwd])).toEqual([['npx --yes create-vite@latest', '/w/gym']]);
    expect(install.map((s) => s.cwd.replace(/\\/g, '/'))).toEqual(['/w/gym/client', '/w/gym/client', '/w/gym/client', '/w/gym/server', '/w/gym/server', '/w/gym']);
    expect(install.at(-1)!.command).toBe('npm install -D concurrently');
  });

  it('makes a project for the workspace itself in a folder beside the user’s files, to move up after', () => {
    const { create } = stepsFor('react', '/w', '/w', STAGING);
    expect(create[0]).toEqual({ label: 'Create the Vite + React + TypeScript app', command: `npx --yes create-vite@latest ${STAGING} --template react-ts --no-interactive --no-immediate`, cwd: '/w' });
    expect(stepsFor('next', '/w', '/w', STAGING).create[0]!.command).toContain(`create-next-app@latest ${STAGING} `);
  });

  it('starts a business site as a designed page from the section library, different for each kind and each name', async () => {
    // Every site came out as the same starter hero, whatever it was for.
    const prepared = await tool.prepare!(tool.normalize!({ kind: 'static', folder: 'crumb', name: 'Crumb & Co', description: 'A neighbourhood bakery: sourdough, pastries and good coffee.' }) as never, ctx());
    if ('content' in prepared) throw new Error(prepared.content);
    const result = await prepared.run();
    const dir = path.join(root, 'crumb');
    const index = await readFile(path.join(dir, 'index.html'), 'utf8');
    const plan = landingPlan('Crumb & Co', 'A neighbourhood bakery: sourdough, pastries and good coffee.')!;
    expect(plan.kind).toBe('food');
    expect(index).toContain(`The sections of this page, in order: ${plan.sections.join(', ')}.`);
    expect(index).toContain('data-fill=');
    expect(index).toContain('data-photo=');
    expect(await readFile(path.join(dir, 'css', 'sections.css'), 'utf8')).toContain('.hero-split');
    expect(await readFile(path.join(dir, 'css', 'style.css'), 'utf8')).toContain('--display-weight:');
    expect(result.content).toContain('a designed restaurant, café or bakery page from the section library');
    expect(result.content).toContain('never invent one');
    // Other kinds, and other names of the same kind, get other pages.
    const kinds = ['Ledgerly: invoices for small teams, a SaaS platform', 'Northside Studio, a branding agency', 'Brightsmile Dental clinic', 'Fernway Goods, handmade ceramics shop', 'Frontier Summit, a one-day conference'].map((text) => landingPlan(text, text)!);
    expect(kinds.map((k) => k.kind)).toEqual(['saas', 'agency', 'local', 'shop', 'event']);
    expect(new Set([plan, ...kinds].map((k) => k.sections.join())).size).toBe(6);
    const bakeries = ['Crumb & Co', 'Rise Bakery', 'Golden Crust', 'The Flour Room'].map((n) => landingPlan(n, 'a bakery')!.sections.join());
    expect(new Set(bakeries).size).toBeGreaterThan(2);
    // A personal site, or one that says nothing of what it is for, keeps the plain starter.
    expect(landingPlan('Raju Sansey', 'My portfolio')).toBeUndefined();
    expect(landingPlan('Raju Sansey', '')).toBeUndefined();
  });

  it('sets up a plain site with the kit in an instant: nothing to install, nothing to build', async () => {
    const prepared = await tool.prepare!(tool.normalize!({ kind: 'html', folder: 'plain-site', name: 'Raju Sansey' }) as never, ctx());
    if ('content' in prepared) throw new Error(prepared.content);
    const result = await prepared.run();
    expect(result.isError).toBeFalsy();
    expect(result.summary).toBe('set up');
    const dir = path.join(root, 'plain-site');
    const index = await readFile(path.join(dir, 'index.html'), 'utf8');
    expect(index).toContain('<link rel="stylesheet" href="css/kit.css" />');
    expect(index).toContain('<script src="js/kit.js" defer></script>');
    expect(index).toContain('<title>Raju Sansey</title>');
    expect(await readFile(path.join(dir, 'js', 'kit.js'), 'utf8')).toContain('data-k-reveal');
    expect(await readFile(path.join(dir, 'css', 'style.css'), 'utf8')).toContain('--accent: #c2562b;');
    // The model is told how to use the kit, and to write no scripts the kit already has.
    expect(result.content).toContain('write no script for them');
    expect(result.content).toContain('<h1 data-k-lines>');
    expect(stepsFor('static', dir, root, 'plain-site')).toEqual({ create: [], install: [] });
    // The starter is the editor's: the model may write over it without reading each file first.
    expect(tracker.readMtime(path.join(dir, 'index.html'))).toBeDefined();
    expect(tracker.readMtime(path.join(dir, 'css', 'style.css'))).toBeDefined();
  });

  it('reads the starter and direction the way models write them', () => {
    expect(tool.normalize!({ kind: 'react', folder: 'me', starter: 'Portfolio', direction: 'Editorial index, light' })).toMatchObject({ starter: 'portfolio', direction: 'index-light' });
    expect(tool.normalize!({ kind: 'react', folder: 'me', starter: 'blank' })).toMatchObject({ starter: undefined });
    expect(tool.label({ kind: 'react', folder: 'me', starter: 'portfolio' } as never, undefined as never)).toBe('Set up a designed portfolio in me');
  });

  it('writes the designed portfolio over the plain page, in the look of its direction', async () => {
    const dir = path.join(root, 'starter-files');
    await mkdir(dir, { recursive: true });
    await writeFiles('react', dir, 'Ana Okafor', 'Product designer.', 'portfolio', 'console-dark');
    expect(await readFile(path.join(dir, 'index.html'), 'utf8')).toContain('family=Chivo');
    expect(await readFile(path.join(dir, 'src', 'pages', 'Home.tsx'), 'utf8')).toContain("import { EnquiryForm, Frame, Timeline } from '../kit/ui';");
    expect(await readFile(path.join(dir, 'src', 'data', 'site.ts'), 'utf8')).toContain('name: "Ana Okafor"');
    expect(await readFile(path.join(dir, 'src', 'components', 'Layout.tsx'), 'utf8')).toContain('<SiteNav variant="bar"');
  });

  it('proves the setup builds, and tells the model where everything is and what to do next', () => {
    expect(checksFor('fullstack', '/w/gym').map((s) => s.command)).toEqual(['npm run typecheck', 'npm run build']);
    expect(nextSteps('react', 'site')).toContain('there is no tailwind.config.js');
    expect(nextSteps('fullstack', 'gym')).toContain('wait for "API listening" with the process tool');
    expect(nextSteps('next', '.')).toContain('src/app/');
  });

  it('says plainly when the connection dropped mid-setup, with the steps left to run', async () => {
    // A real setup sat at "Install the server packages" for ten minutes after the internet went.
    const log: string[] = [];
    const steps = stepsFor('fullstack', path.join(root, 'habits'), root, 'habits');
    const dropped = { label: 'Install the server packages', command: `node -e "console.error('npm error code EAI_AGAIN'); process.exit(1)"`, cwd: root };
    const stopped = await runSteps(detectShell(), [dropped], { signal: new AbortController().signal }, log);
    expect(stopped).toMatchObject({ label: 'Install the server packages', offline: true });
    expect(log[0]).toMatch(/^✗ Install the server packages .*: the internet connection dropped/);
    const failed = steps.install.find((step) => step.label === 'Install the server packages')!;
    const report = offlineReport(failed, [...steps.create, ...steps.install], root, 'habits');
    expect(report).toContain('stopped at "Install the server packages": the internet connection dropped');
    expect(report.split('\n').slice(-3)).toEqual([
      '- cd habits/server && npm install express cors helmet zod mongoose dotenv',
      '- cd habits/server && npm install -D typescript tsx @types/express @types/cors @types/node mongodb-memory-server-core',
      '- cd habits && npm install -D concurrently',
    ]);
    // A failure of the project's own is still reported as one.
    const broken = await runSteps(detectShell(), [{ label: 'Build', command: 'node -e "process.exit(2)"', cwd: root }], { signal: new AbortController().signal }, []);
    expect(broken?.offline).toBeUndefined();
  }, 30_000);

  it('gives the server and the client one set of answer types, used by sign-in, so a mismatch does not build', async () => {
    // PackLight's { items } and the habit tracker's { habits } were each read as a list, compiled, and crashed after sign-in.
    const dir = path.join(root, 'answers');
    await writeFiles('fullstack', dir, 'answers', 'An app');
    const read = (file: string) => readFile(path.join(dir, file), 'utf8');
    expect(await read('server/src/shared/api.ts')).toContain('export interface ListAnswer<T> {\n  data: T[];\n}');
    expect(await read('client/src/shared/api.ts')).toContain("export type * from '../../../server/src/shared/api';");
    expect(await read('client/src/lib/api.ts')).toContain("api.get = <T>(path: string");
    expect(await read('client/src/lib/api.ts')).toContain("path.startsWith('/api/') ? path.slice(4) : path");
    expect(await read('server/src/routes/auth.ts')).toContain('res.json({ user: user ? publicUser(user) : null } satisfies MeAnswer);');
    expect(await read('client/src/components/AuthProvider.tsx')).toContain("api<MeAnswer>('/auth/me')");
    expect(await read('client/src/pages/Home.tsx')).toContain("api<HealthAnswer>('/health')");
    expect(nextSteps('fullstack', 'answers')).toContain("res.json({ data: habits } satisfies ListAnswer<Habit>)");
  });

  it('keeps a full-stack app’s development data across restarts, with a demo account to sign in with', async () => {
    // A real task's account was gone after each restart tsx watch made, and the agent added a route with a fixed admin password.
    const dir = path.join(root, 'packlight');
    await writeFiles('fullstack', dir, 'packlight', 'A packing list app');
    const db = await readFile(path.join(dir, 'server', 'src', 'db.ts'), 'utf8');
    expect(db).toContain("path.resolve(import.meta.dirname, '../.data/db')");
    expect(db).toContain("storageEngine: 'wiredTiger'");
    expect(await readFile(path.join(dir, 'server', 'src', 'index.ts'), 'utf8')).toContain('if (local) await ensureDemoAccount();');
    expect(await readFile(path.join(dir, 'server', 'src', 'lib', 'demo.ts'), 'utf8')).toContain("email: 'demo@example.com', password: 'Demo-pass-123'");
    expect((await readFile(path.join(dir, '.gitignore'), 'utf8')).split('\n')).toContain('.data');
    expect(nextSteps('fullstack', 'packlight')).toContain('demo@example.com / Demo-pass-123');
  });
});
