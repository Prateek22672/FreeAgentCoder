import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FileReadTracker } from '../src/agent/state';
import { LocalWorkspace } from '../src/node/local-workspace';
import { checksFor, createProjectTool, folderProblem, meansWorkspace, landingPlan, nextSteps, offlineReport, packageName, runSteps, STAGING, stepsFor, whenUnlocked, writeFiles } from '../src/node/scaffold';
import { detectShell } from '../src/node/shell';
import { landingPhotoNotes, lookFor, photoQuery, placeholderTexts, tokensCss } from '../src/design';
import { useImageSearch } from '../src/node/find-image';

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
  it("sends back a plain page for an app that keeps records, twice (tuition release check, 22 Nov: 3.4M tokens in one app.js; the pet salon ignored a single refusal, 28 Nov)", async () => {
    const tuition = 'Make a small app for a home tuition teacher: a list of students with their class and phone, monthly fees marked paid or due in rupees, a reminder list of who still owes this month. Front end only, save in the browser.';
    const withRequest = (request: string) => ({ ...(ctx() as object), request }) as never;
    const prepare = async (request: string) => {
      const prepared = await tool.prepare!(tool.normalize!({ kind: 'static', folder: 'fees' }) as never, withRequest(request));
      return 'content' in prepared ? prepared.content : 'prepared';
    };
    expect(await prepare(tuition)).toContain("create_project kind 'react'");
    expect(await prepare(tuition)).toContain("create_project with kind 'react'");
    // A third time: the person may truly want plain HTML in words the check does not know.
    expect(await prepare(tuition)).not.toContain("kind 'react'");
    // Asked for in so many words, or a site with nothing to keep: never sent back.
    expect(await prepare(`${tuition} Plain HTML, no framework.`)).not.toContain("kind 'react'");
    expect(await prepare('A one-page site for my bakery with our menu and opening hours.')).not.toContain("kind 'react'");
  });

  it('takes a folder named after the empty workspace to mean the workspace', () => {
    expect(meansWorkspace('portfolio', '/work/portfolio', [])).toBe(true);
    expect(meansWorkspace('./Portfolio/', '/work/portfolio', ['.vscode'])).toBe(true);
    expect(meansWorkspace('portfolio', '/work/portfolio', ['notes.txt'])).toBe(false);
    expect(meansWorkspace('gym-tracker', '/work/portfolio', [])).toBe(false);
  });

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
    expect(await refusal({ kind: 'django', folder: 'x' })).toBe('kind must be one of react, fullstack, next, static, chat, extension.');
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

  it('gives every designed site a signature of its own, and tells the model to change words, not markup', async () => {
    // The same bakery asked for twice came out as one page in two colours; rewritten whole, pages lost their design.
    const prepared = await tool.prepare!(tool.normalize!({ kind: 'static', folder: 'rise', name: 'Rise Bakery', description: 'A bakery: sourdough loaves, pastries and coffee.' }) as never, ctx());
    if ('content' in prepared) throw new Error(prepared.content);
    const result = await prepared.run();
    const dir = path.join(root, 'rise');
    const plan = landingPlan('Rise Bakery', 'A bakery: sourdough loaves, pastries and coffee.')!;
    const index = await readFile(path.join(dir, 'index.html'), 'utf8');
    expect(index).toContain(`<body data-frame="${plan.signature.frame}" data-words="${plan.signature.words}" data-label="${plan.signature.label}" data-texture="${plan.signature.texture}" data-button="${plan.signature.button}">`);
    expect(index).toContain('keep its tags and classes');
    const style = await readFile(path.join(dir, 'css', 'style.css'), 'utf8');
    // Tracking carries its unit, as a model writing letter-spacing expects.
    expect(style).toMatch(/--display-tracking: -0\.\d+em;/);
    expect(await readFile(path.join(dir, 'css', 'sections.css'), 'utf8')).toContain('[data-frame="arch"]');
    expect(result.content).toContain('by changing the words, not the markup');
    expect(result.content).toContain('Its signature, from the attributes on <body>:');
    expect(result.content).toContain('Set no font sizes for headings');
    // Ten bakeries: several reference designs and signatures; a design's accent stays as measured. A direction the person
    // names is theirs, and its accent is still turned round the wheel for some.
    const plans = Array.from({ length: 10 }, (_, i) => landingPlan(`Bakery ${i}`, 'a bakery')!);
    expect(new Set(plans.map((p) => p.theme)).size).toBeGreaterThan(2);
    expect(new Set(plans.map((p) => JSON.stringify(p.signature))).size).toBeGreaterThan(5);
    expect(plans.every((p) => p.signature.hue === 0)).toBe(true);
    const named = Array.from({ length: 10 }, (_, i) => landingPlan(`Bakery ${i}`, 'a bakery', undefined, 'warm-catalog', 'a bakery site in the warm-catalog direction')!);
    expect(named.every((p) => !p.theme && p.direction === 'warm-catalog')).toBe(true);
    expect(named.some((p) => p.signature.hue !== 0)).toBe(true);
    // The same name with another description is another page.
    expect(landingPlan('Crumb & Co', 'a bakery for sourdough')!.signature).not.toEqual(landingPlan('Crumb & Co', 'a café with pastries and coffee')!.signature);
  });

  it('starts a business site in React as the same designed page, one component per section', async () => {
    const dir = path.join(root, 'fernway');
    await mkdir(path.join(dir, 'src'), { recursive: true });
    const description = 'A shop of handmade ceramics and linen.';
    const written = await writeFiles('react', dir, 'Fernway Goods', description);
    const plan = landingPlan('Fernway Goods', description)!;
    const components = plan.sections.map((id) => `src/sections/${id.split('-').map((p) => p[0]!.toUpperCase() + p.slice(1)).join('')}.tsx`);
    expect(written).toEqual(expect.arrayContaining([...components, 'src/styles/sections.css', 'src/kit/attrs.js', 'src/kit/attrs.d.ts']));
    const home = await readFile(path.join(dir, 'src', 'pages', 'Home.tsx'), 'utf8');
    const layout = await readFile(path.join(dir, 'src', 'components', 'Layout.tsx'), 'utf8');
    // The nav and the footer frame every page; the rest is the home page, in the plan's order.
    expect(layout).toContain("import { startKit } from '../kit/attrs';");
    expect(layout).toContain('startKit();');
    const middle = plan.sections.slice(1).filter((id) => !id.startsWith('footer'));
    expect([...home.matchAll(/^ {6}<(\w+) \/>$/gm)].map((m) => m[1])).toEqual(middle.map((id) => id.split('-').map((p) => p[0]!.toUpperCase() + p.slice(1)).join('')));
    const index = await readFile(path.join(dir, 'index.html'), 'utf8');
    expect(index).toContain(`data-frame="${plan.signature.frame}"`);
    expect(index).toContain('/src/main.tsx');
    expect(index).toMatch(/<link rel="stylesheet" href="https:\/\/(?:fonts\.googleapis\.com|api\.fontshare\.com)/);
    const css = await readFile(path.join(dir, 'src', 'index.css'), 'utf8');
    expect(css.startsWith('@import "tailwindcss";\n@import "./styles/sections.css";')).toBe(true);
    expect(css).toContain('--color-accent: var(--accent);');
    expect(css).toContain('--display-weight:');
    const steps = nextSteps('react', 'fernway', plan);
    expect(steps).toContain('one file each in fernway/src/sections/');
    expect(steps).toContain('by changing the words, not the markup');
    expect(steps).toContain('Its signature, from the attributes on <body> in fernway/index.html');
    // A personal site keeps the plain React starter.
    const plain = path.join(root, 'personal');
    await mkdir(path.join(plain, 'src'), { recursive: true });
    expect(await writeFiles('react', plain, 'Raju Sansey', 'My portfolio')).not.toContain('src/styles/sections.css');
  });

  it('gives a place people visit photos and its practical facts, and keeps the product look for software', () => {
    // A family dental clinic came out as a software page: a centred statement with a pill badge on a dot grid.
    const places = ['a family dental clinic', 'a friendly hair salon', 'a neighbourhood bakery', 'a plumbing company'].flatMap((d) => Array.from({ length: 25 }, (_, i) => landingPlan(`Place ${i}`, d)!));
    for (const plan of places) {
      expect(plan.sections.filter((id) => id === 'hero-center' || id === 'hero-mock'), plan.sections.join()).toEqual([]);
      expect(plan.signature.texture).not.toBe('dots');
      expect(plan.sections.includes('info-strip') || plan.sections.includes('hero-card'), plan.sections.join()).toBe(true);
      expect(new Set(plan.sections).size).toBe(plan.sections.length);
    }
    const clinics = places.filter((p) => p.kind === 'local');
    expect(clinics.filter((p) => p.direction === 'soft-care').length).toBeGreaterThan(clinics.length / 4);
    expect(clinics.some((p) => p.sections.includes('team-grid'))).toBe(true);
    const software = Array.from({ length: 25 }, (_, i) => landingPlan(`Tool ${i}`, 'a SaaS dashboard for small teams')!);
    expect(software.some((p) => p.sections.includes('hero-mock'))).toBe(true);
    expect(software.some((p) => p.signature.texture === 'dots')).toBe(true);
  });

  it('starts a designed page with a stock photo in every frame it can, and its credits', async () => {
    // Pages started as panels that said "Photo: the signature dish": the owner saw no photos at all.
    const gif = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
    useImageSearch(async (query) => (/team/.test(query) ? [] : [{ title: `Photo for ${query}`, url: `${gif}#${query}`, width: 2000, height: 1500, license: 'Pexels License', author: 'Ana', source: 'Pexels' }]));
    try {
      const dir = path.join(root, 'photo-bakery');
      await mkdir(dir, { recursive: true });
      const description = 'A neighbourhood bakery: sourdough, pastries and coffee.';
      const written = await writeFiles('static', dir, 'Crumb & Co', description);
      const plan = landingPlan('Crumb & Co', description)!;
      const notes = landingPhotoNotes(plan.kind, lookFor(plan.direction), 'Crumb & Co', description, plan.sections);
      const index = await readFile(path.join(dir, 'index.html'), 'utf8');
      const photos = [...index.matchAll(/<img src="images\/(\d\d-[a-z0-9-]+\.jpg)" alt="Photo for ([^"]*)"/g)];
      // Every frame gets one but the team's (its search found nothing) and one asking what another already got (never
      // the same photo twice): those stay marked for the owner's photos.
      expect(photos.length).toBeGreaterThan(notes.length / 2);
      expect(photos.length + (index.match(/data-photo=/g) ?? []).length).toBe(notes.length);
      expect(photos.every(([, , query]) => query!.startsWith('bakery') && !/team/.test(query!))).toBe(true);
      expect(written).toEqual(expect.arrayContaining(['images/credits.txt', `images/${photos[0]![1]}`]));
      expect(await readFile(path.join(dir, 'images', 'credits.txt'), 'utf8')).toContain(`${photos[0]![1]}: Photo for bakery`);
    } finally {
      useImageSearch(undefined);
    }
    expect(photoQuery('food', 'Crumb & Co. A neighbourhood bakery.', 'a close, warm photo of the signature dish or bake')).toBe('bakery signature dish bake');
  });

  it('knows the starter words that stand for what only the owner can say', () => {
    const words = placeholderTexts();
    expect(words).toEqual(expect.arrayContaining(['The phone number', 'Days and opening times', '—', 'Item name', 'Client one']));
    expect(words).not.toContain('Names, marks, type and colour that hold together everywhere.');
  });

  it('gives a business app with accounts the designed home page, and keeps the app frame for its account pages', async () => {
    const dir = path.join(root, 'salon-app');
    await mkdir(path.join(dir, 'client', 'src'), { recursive: true });
    const description = 'A hair salon with online booking: clients sign in to book.';
    const written = await writeFiles('fullstack', dir, 'Glow Hair Salon', description);
    expect(written).toEqual(expect.arrayContaining(['client/src/components/SiteLayout.tsx', 'client/src/styles/sections.css', 'client/src/pages/Home.tsx', 'client/src/pages/Login.tsx']));
    const router = await readFile(path.join(dir, 'client', 'src', 'router.tsx'), 'utf8');
    expect(router).toContain("{ element: <SiteLayout />, children: [{ path: '/', element: <Home /> }] },");
    expect(router).toContain("{ path: '/login', element: <Login /> },");
    const plan = landingPlan('Glow Hair Salon', description)!;
    const nav = await readFile(path.join(dir, 'client', 'src', 'sections', `${plan.sections[0]!.split('-').map((p) => p[0]!.toUpperCase() + p.slice(1)).join('')}.tsx`), 'utf8');
    expect(nav).toContain('<a href="/login">Sign in</a>');
    expect(nav).toContain('<a className="k-site-cta" href="/signup">');
    // The account pages read the accent's text twin, which a pale accent needs to be read.
    expect(await readFile(path.join(dir, 'client', 'src', 'index.css'), 'utf8')).toContain('--color-accent-text: var(--accent-text);');
    expect(await readFile(path.join(dir, 'client', 'src', 'pages', 'Login.tsx'), 'utf8')).toContain('text-accent-text');
    expect(nextSteps('fullstack', 'salon-app', plan)).toContain('Its home page is a designed local business page from the section library');
    // An app that is not a business keeps its plain home, with the API's status on it.
    const tracker = path.join(root, 'habit-app');
    await mkdir(path.join(tracker, 'client', 'src'), { recursive: true });
    expect(await writeFiles('fullstack', tracker, 'Habit Tracker', 'Track daily habits.')).not.toContain('client/src/components/SiteLayout.tsx');
  });

  it('turns an accent round the colour wheel and keeps greys as they are', () => {
    const look = lookFor('warm-catalog');
    const turned = tokensCss(look, { frame: 'soft', words: 'italic', label: 'mono', texture: 'none', button: 'arrow', hue: 18 });
    const accent = /--accent: (#[0-9A-F]{6});/.exec(turned)![1]!;
    expect(accent).not.toBe(look.accent.toUpperCase());
    expect(tokensCss(look)).toContain(`--accent: ${look.accent};`);
    const grey = tokensCss({ ...look, accent: '#FFFFFF' }, { frame: 'soft', words: 'italic', label: 'mono', texture: 'none', button: 'arrow', hue: 18 });
    expect(grey).toContain('--accent: #FFFFFF;');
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

describe('a file Windows holds for a moment', () => {
    const fail = (code: string) => Object.assign(new Error(code), { code });
    const noWait = async () => undefined;

    it('is tried again until it is let go: the move that stopped a portfolio halfway on EPERM', async () => {
        let tries = 0;
        const out = await whenUnlocked(async () => {
            tries++;
            if (tries < 3) throw fail('EPERM');
            return 'moved';
        }, 20, noWait);
        expect(out).toBe('moved');
        expect(tries).toBe(3);
    });

    it('gives up on a real error at once, with no waiting', async () => {
        let tries = 0;
        await expect(
            whenUnlocked(async () => {
                tries++;
                throw fail('ENOENT');
            }, 20, noWait),
        ).rejects.toThrow('ENOENT');
        expect(tries).toBe(1);
    });

    it('stops after its tries when the file stays held', async () => {
        let tries = 0;
        await expect(
            whenUnlocked(async () => {
                tries++;
                throw fail('EBUSY');
            }, 4, noWait),
        ).rejects.toThrow('EBUSY');
        expect(tries).toBe(4);
    });
});

describe('the look of an app made with create_project', () => {
  it('gives an app its landing page, frame, sign-in pages and dashboard in one of the five styles', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'look-app-'));
    try {
      await writeFiles('fullstack', root, 'Skyline Trips', 'Plan trips with friends.', undefined, 'airy');
      const read = (rel: string) => readFile(path.join(root, 'client', rel), 'utf8');
      // A calm brief gets the family's calm look: Material 3 for the airy family (22 Nov).
      expect(await read('index.html')).toMatch(/<html lang="en" data-look="material" data-tiles="\w+" data-cards="\w+" data-buttons="\w+" data-tables="\w+" data-badges="\w+" data-fields="\w+"(?: data-[a-z]+="\w+")*>/);
      expect(await read('src/styles/look.css')).toContain('[data-look="material"] .look-app-nav a[aria-current="page"]');
      expect(await read('src/styles/look.css')).not.toMatch(/\.look-(?:cta|popular) \{ background: (?:radial|linear)-gradient/);
      expect(await read('src/main.tsx')).toContain("import './index.css';\nimport './styles/look.css';");
      expect(await read('src/styles/look.css')).toContain('.look-hero');
      expect(await read('src/pages/Home.tsx')).toMatch(/from '\.\.\/components\/sections'/);
      expect(await read('src/components/sections.tsx')).toContain('export function HeroGlassKpi');
      expect(await read('src/components/widgets.tsx')).toContain('export function DashboardShell');
      expect(await read('src/pages/Login.tsx')).toContain("import { AuthShell } from '../components/AuthShell';");
      expect(await read('src/pages/Dashboard.tsx')).toContain('<DashboardShell');
      expect(await read('src/data/site.ts')).toContain('"hero": {');
      // The hero draws this app (trips), not one sample every app shared (21 Nov: 1,284 / 312 / 86% on a notes app).
      expect(await read('src/data/site.ts')).toContain('"label": "Trips"');
      expect(await read('src/components/sections.tsx')).not.toMatch(/1,284|Asha R\./);
      expect(await read('src/pages/Home.tsx')).toContain('preview={site.preview}');
      expect(await read('src/index.css')).toContain('--look-deep-base:');
      expect(await read('src/index.css')).toContain('prefers-reduced-motion');
      expect(await read('src/components/ui.tsx')).toContain('export function ConfirmDialog');
      // Its design written down at the project's root, tokens in the front matter.
      const design = await readFile(path.join(root, 'DESIGN.md'), 'utf8');
      expect(design).toMatch(/^---\nversion: alpha\nname: "Skyline Trips"\n/);
      expect(design).toMatch(/\ncolors:\n  paper: "#[0-9a-f]{6}"/i);
      expect(design).toContain('client/src/index.css');
      // The kit's parts with their props, so the agent need not read ui.tsx to learn them (22 Nov: a dozen partial reads).
      const agents = await readFile(path.join(root, 'AGENTS.md'), 'utf8');
      expect(agents).toContain("- Button({ variant: 'primary'|'secondary'|'ghost'|'link'|'danger'");
      expect(agents).toContain('ConfirmDialog({ open, title, text, confirmLabel, onConfirm, onCancel })');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("gives a business site's own pages (dashboard, sign-in) the kit in the site's palette, and keeps its home page", async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'look-site-'));
    try {
      await writeFiles('fullstack', root, 'Glow Hair Salon', 'Book a haircut at a salon in Pune.');
      const read = (rel: string) => readFile(path.join(root, 'client', rel), 'utf8');
      expect(await read('index.html')).toMatch(/<html lang="en" data-look="(?:canvas|glow|editorial)"/);
      expect(await read('src/index.css')).toContain("--color-surface-2: color-mix(in oklab, var(--ink) 8%, var(--bg));");
      expect(await read('src/pages/Dashboard.tsx')).toContain('<DashboardShell');
      expect(await read('src/pages/Home.tsx')).toMatch(/from '\.\.\/sections\//);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
