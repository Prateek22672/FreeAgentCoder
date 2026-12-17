import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { deployArgs, deployProblem, detectSite, hostsFor, lastPublished, preparePublish, publish, readDeploy, signedInFrom, siteName, verifySite, type Run } from '../src/node/hosting';

let root: string;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(tmpdir(), 'fac-hosting-'));
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

async function put(files: Record<string, string>, base = root): Promise<void> {
  for (const [file, content] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(base, file)), { recursive: true });
    await fs.writeFile(path.join(base, file), content);
  }
}
const read = (file: string) => fs.readFile(path.join(root, file), 'utf8');
const there = (file: string) => fs.stat(path.join(root, file)).then(() => true, () => false);

const VITE = {
  'package.json': JSON.stringify({ name: 'Tea Shop', scripts: { build: 'vite build' }, dependencies: { 'react-router': '7', react: '19' }, devDependencies: { vite: '8' } }),
  'index.html': '<div id="root"></div>',
  'node_modules/.keep': '',
  'dist/index.html': '<div id="root"></div>',
  'dist/assets/app.js': 'console.log(1)',
  '.env': 'DATABASE_URL=mongodb://x',
  'src/main.tsx': '',
};

/** A run that answers each command from the first matching pattern, and keeps what was asked. */
function fake(answers: [RegExp, { code?: number; output?: string }][], seen: string[] = []): Run {
  return async (command) => {
    seen.push(command);
    const found = answers.find(([pattern]) => pattern.test(command))?.[1];
    return { code: found?.code ?? 0, output: found?.output ?? '' };
  };
}

describe('detectSite', () => {
  it('knows a Vite app, a plain page, a server and an extension', async () => {
    await put(VITE);
    expect(await detectSite(root)).toMatchObject({ kind: 'build', name: 'tea-shop', output: 'dist', spa: true });
    await fs.rm(path.join(root, 'package.json'));
    expect(await detectSite(root)).toMatchObject({ kind: 'static', output: '' });
    await put({ 'server/package.json': '{}' });
    expect((await detectSite(root))?.kind).toBe('server');
    await put({ 'manifest.json': JSON.stringify({ manifest_version: 3, name: 'Read Later' }) });
    expect(await detectSite(root)).toMatchObject({ kind: 'extension', name: 'read-later' });
  });

  it('finds the one app a folder below, and nothing where there is no page', async () => {
    await put({ 'notes.txt': 'hello', 'package.json': JSON.stringify({ name: 'lib', scripts: { build: 'tsc' } }) });
    expect(await detectSite(root)).toBeUndefined();
    await put({ 'shop/index.html': '<h1>Shop</h1>' });
    expect(await detectSite(root)).toMatchObject({ kind: 'static', name: 'shop', dir: path.join(root, 'shop') });
  });

  it('reads an output folder set in vite.config', async () => {
    await put({ ...VITE, 'vite.config.ts': "export default { build: { outDir: './public_html' } };" });
    expect((await detectSite(root))?.output).toBe('public_html');
  });
});

describe('preparePublish', () => {
  const steps = { today: '2026-12-16', suffix: 'ab12' };

  it('publishes only the built files, without an account as a temporary site', async () => {
    await put(VITE);
    const seen: string[] = [];
    const run = fake([[/whoami/, { code: 0, output: 'You are not authenticated. Please run `wrangler login`.' }]], seen);
    const made = await preparePublish((await detectSite(root))!, 'cloudflare', { ...steps, run });
    expect(made).toMatchObject({ ok: true, plan: { temporary: true, files: 2 } });
    if (!made.ok) return;
    expect(made.plan.command).toContain('deploy --temporary');
    expect(seen.join('\n')).toContain('npm run build');
    const stage = '.freeagentcoder/publish/cloudflare/tea-shop';
    expect(JSON.parse(await read(`${stage}/wrangler.jsonc`))).toMatchObject({ name: 'tea-shop', assets: { directory: './public', not_found_handling: 'single-page-application' } });
    expect(await there(`${stage}/public/assets/app.js`)).toBe(true);
    expect(await there(`${stage}/public/.env`)).toBe(false);
    expect(await there(`${stage}/public/src/main.tsx`)).toBe(false);
  });

  it('leaves keys, packages and notes out of a folder published as it is', async () => {
    await put({ 'index.html': '<h1>Hi</h1>', 'style.css': '', '.env': 'KEY=1', 'README.md': '', 'AGENTS.md': '', 'package.json': '{}', 'node_modules/a.js': '', 'server.key': 'x' });
    const made = await preparePublish((await detectSite(root))!, 'netlify', { ...steps, run: fake([[/status/, { code: 1, output: 'Not logged in.' }]]) });
    expect(made).toMatchObject({ ok: true, plan: { temporary: true, files: 2 } });
    if (made.ok) expect(made.plan.command).toContain('deploy --no-build --dir public --allow-anonymous');
  });

  it('refuses a secret key, and a secret setting built into the page', async () => {
    await put({ 'index.html': `<script>const k = "sk-${'a'.repeat(30)}"</script>` });
    let made = await preparePublish((await detectSite(root))!, 'vercel', { ...steps, run: fake([]) });
    expect(made).toMatchObject({ ok: false, fixable: true });
    await put({ 'index.html': '<h1>Hi</h1>', '.env': 'VITE_STRIPE_SECRET=abc' });
    made = await preparePublish((await detectSite(root))!, 'vercel', { ...steps, run: fake([]) });
    expect(made.ok === false && made.detail).toContain('VITE_STRIPE_SECRET');
    await put({ 'index.html': '<h1>Hi</h1>', '.env': '', 'db.js': 'const url = "mongodb+srv://admin:hunter22@cluster0.mongodb.net/shop"' });
    made = await preparePublish((await detectSite(root))!, 'vercel', { ...steps, run: fake([]) });
    expect(made.ok === false && made.detail).toContain('database password');
  });

  it('stops at a build that fails, and at a host that cannot run the app', async () => {
    await put(VITE);
    const made = await preparePublish((await detectSite(root))!, 'cloudflare', { ...steps, run: fake([[/run build/, { code: 1, output: 'error TS2322' }]]) });
    expect(made).toMatchObject({ ok: false, detail: 'error TS2322' });
    const next = { kind: 'next' as const, dir: root, name: 'n', output: '', spa: false };
    expect(hostsFor(next)).toEqual(['vercel', 'netlify']);
    expect((await preparePublish(next, 'cloudflare', { ...steps, run: fake([]) })).ok).toBe(false);
  });
});

describe('publish', () => {
  it('returns the live address and the claim link, checks it, and keeps the link out of the project', async () => {
    await put(VITE);
    const output = [
      'Temporary account ready:',
      '  Claim within:   60 minutes',
      '  Claim URL:      https://dash.cloudflare.com/claim-preview?claimToken=abc123',
      'Deployed tea-shop triggers',
      '  https://tea-shop.quiet-sun.workers.dev',
    ].join('\n');
    const site = (await detectSite(root))!;
    const made = await preparePublish(site, 'cloudflare', { today: '2026-12-16', suffix: 'ab12', run: fake([[/whoami/, { output: 'You are not authenticated.' }]]) });
    if (!made.ok) throw new Error(made.problem);
    const asked: string[] = [];
    const result = await publish(made.plan, {
      run: fake([[/deploy/, { output }]]),
      status: async (url) => {
        asked.push(url);
        return 200;
      },
      waits: [0],
    });
    expect(result).toMatchObject({ ok: true, url: 'https://tea-shop.quiet-sun.workers.dev', claim: 'https://dash.cloudflare.com/claim-preview?claimToken=abc123', claimWithin: '60 minutes', checked: { home: 200, inner: 200 } });
    expect(asked).toEqual(['https://tea-shop.quiet-sun.workers.dev', 'https://tea-shop.quiet-sun.workers.dev/check-a-page']);
    const doc = await read('HOSTING.md');
    expect(doc).toContain('https://tea-shop.quiet-sun.workers.dev');
    expect(doc + (await read('.freeagentcoder/hosting.json'))).not.toContain('abc123');
    expect(await lastPublished(root)).toMatchObject({ host: 'cloudflare', temporary: true });
  });

  it('leaves a HOSTING.md of the person’s own, and says what went wrong', async () => {
    await put({ 'index.html': '<h1>Hi</h1>', 'HOSTING.md': 'my notes' });
    const plan = { site: (await detectSite(root))!, host: 'netlify' as const, temporary: true, cwd: root, command: 'deploy', files: 1 };
    await publish(plan, { run: fake([[/deploy/, { output: 'Website URL: https://a-b.netlify.app' }]]), status: async () => 200, waits: [0] });
    expect(await read('HOSTING.md')).toBe('my notes');
    const failed = await publish(plan, { run: fake([[/deploy/, { code: 1, output: 'Error: getaddrinfo ENOTFOUND api.netlify.com' }]]) });
    expect(failed.ok === false && failed.problem).toContain('could not be reached');
  });
});

describe('reading a host', () => {
  it('picks the site’s own address over one deploy’s', () => {
    expect(readDeploy('netlify', 'Deploy URL: https://65ab--tea.netlify.app\nWebsite URL: https://tea.netlify.app').url).toBe('https://tea.netlify.app');
    expect(readDeploy('vercel', '{"url":"https://tea-x1.vercel.app","claimUrl":"https://vercel.com/claim-deployment?code=9"}')).toMatchObject({
      url: 'https://tea-x1.vercel.app',
      claim: 'https://vercel.com/claim-deployment?code=9',
    });
  });

  it('knows whether an account is signed in', () => {
    expect(signedInFrom(0, 'You are logged in with an OAuth Token.')).toBe(true);
    expect(signedInFrom(0, 'You are not authenticated.')).toBe(false);
    expect(signedInFrom(1, 'Error: No existing credentials found.')).toBe(false);
  });

  it('builds the command for each case', () => {
    const base = { signedIn: true, linked: false, name: 'tea', next: false, suffix: 'ab12' };
    expect(deployArgs('netlify', base)).toBe('deploy --no-build --dir public --prod --site-name tea-ab12');
    expect(deployArgs('netlify', { ...base, linked: true })).toBe('deploy --no-build --dir public --prod');
    expect(deployArgs('vercel', { ...base, signedIn: false })).toBe('deploy --temporary --yes');
    expect(deployArgs('cloudflare', base)).toBe('deploy');
  });

  it('turns common failures into what to do', () => {
    expect(deployProblem('cloudflare', 'You need to register a workers.dev subdomain before publishing')).toContain('dash.cloudflare.com');
    // 17 Dec, a real publish: an old sign-in had run out, the check said "not logged in", the temporary publish was refused.
    const refused = "X [ERROR] You're already authenticated with Cloudflare, so `--temporary` can't be used. Temporary preview accounts are only for unauthenticated use.";
    expect(deployProblem('cloudflare', refused)).toBe('Your Cloudflare sign-in on this computer has run out, so it cannot publish yet. Run “npx --yes wrangler@4 login” in a terminal to sign in again, then say “host it” again. Or pick Netlify or Vercel.');
    expect(deployProblem('vercel', "'npx' is not recognized as an internal command")).toContain('nodejs.org');
    expect(siteName('@me/My Cool_App!!')).toBe('me-my-cool-app');
  });

  it('waits for a new address to answer', async () => {
    const answers = [0, 404, 200];
    expect(await verifySite('https://x.workers.dev', false, async () => answers.shift()!, [0, 1, 1])).toEqual({ home: 200 });
  });
});
