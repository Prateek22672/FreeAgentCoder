/**
 * Putting a site online, with no model: the steps are fixed, so they are code. Only the built files are published (a
 * copy under .freeagentcoder/publish), never the source or its .env. All three hosts publish without an account: the
 * site stays up for a short while unless the person opens the claim link. That link hands the site to whoever opens it,
 * so it is shown to the person and never written into the project.
 */
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import * as http from 'node:http';
import * as https from 'node:https';
import * as path from 'node:path';
import { PUBLIC_SECRET_SETTING, SECRET_KEY } from './securityScan';

export type Host = 'cloudflare' | 'netlify' | 'vercel';
export type SiteKind = 'static' | 'build' | 'next' | 'server' | 'extension';

export interface Site {
  kind: SiteKind;
  /** The app's folder. */
  dir: string;
  /** A name a host accepts: lower case, digits and dashes. */
  name: string;
  /** The folder the build writes, relative to dir; '' when there is no build. */
  output: string;
  /** One index.html draws every page, so every address has to answer with it. */
  spa: boolean;
}

export const HOSTS: Record<Host, { label: string; about: string; tool: string; terms: string }> = {
  cloudflare: { label: 'Cloudflare', about: 'Free, with no limit on visits to the pages. Recommended.', tool: 'wrangler@4', terms: 'https://www.cloudflare.com/terms/' },
  netlify: { label: 'Netlify', about: 'Free, business use allowed; the site pauses if the monthly credits run out.', tool: 'netlify-cli@latest', terms: 'https://www.netlify.com/legal/terms-of-use/' },
  vercel: { label: 'Vercel', about: 'Best for Next.js. The free plan is for personal, non-commercial sites only.', tool: 'vercel@latest', terms: 'https://vercel.com/legal/terms' },
};

export type Run = (command: string, cwd: string, timeoutMs: number, signal?: AbortSignal) => Promise<{ code: number; output: string }>;

const NOT_SITE_FOLDERS = new Set(['node_modules', 'dist', 'build', 'out', 'public', 'src', 'assets', 'static', 'coverage']);
const STAGE = path.join('.freeagentcoder', 'publish');
const DOCS = /^(?:readme|agents|design|hosting|plan|claude)\.md$/i;
/** Never copied from a folder published as it is: settings, keys, packages and other work files. */
const NEVER = /^(?:node_modules|package(?:-lock)?\.json|.*\.(?:zip|pem|key|log|p12|pfx))$/i;
const TEXT = /\.(?:[cm]?js|html?|css|json|txt|map|xml|svg|webmanifest)$/i;
const MARK = '<!-- written by FreeAgentCoder -->';
/** A database address with its password in it. */
const DB_LOGIN = /\b(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|redis):\/\/[^\s:"'`/@]+:[^\s@"'`/<>${}]+@/;

const exists = (p: string) => fs.stat(p).then(() => true, () => false);

async function readJson(file: string): Promise<any> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return undefined;
  }
}

export function siteName(text: string): string {
  const name = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 45).replace(/-+$/, '');
  return name || 'my-site';
}

async function outputOf(dir: string, deps: Record<string, unknown>): Promise<string> {
  for (const file of ['vite.config.ts', 'vite.config.js', 'vite.config.mjs']) {
    const text = await fs.readFile(path.join(dir, file), 'utf8').catch(() => '');
    const set = /\boutDir\s*:\s*['"`]([^'"`]+)['"`]/.exec(text)?.[1];
    if (set) return set.replace(/^\.\//, '');
  }
  return deps['react-scripts'] ? 'build' : 'dist';
}

async function siteAt(dir: string, folderName: string): Promise<Site | undefined> {
  const manifest = await readJson(path.join(dir, 'manifest.json'));
  if (manifest?.manifest_version) {
    return { kind: 'extension', dir, name: siteName(String(manifest.name ?? folderName)), output: '', spa: false };
  }
  const pkg = await readJson(path.join(dir, 'package.json'));
  const name = siteName(String(pkg?.name ?? folderName));
  const deps: Record<string, unknown> = { ...pkg?.dependencies, ...pkg?.devDependencies };
  if (deps.express || deps.fastify || deps.koa || deps['@nestjs/core'] || (await exists(path.join(dir, 'server', 'package.json')))) {
    return { kind: 'server', dir, name, output: '', spa: false };
  }
  if (deps.next) return { kind: 'next', dir, name, output: '', spa: false };
  const page = (await exists(path.join(dir, 'index.html'))) || (await exists(path.join(dir, 'public', 'index.html')));
  if (pkg?.scripts?.build && (page || deps.astro)) {
    const spa = Object.keys(deps).some((d) => /(?:^|[-/])router(?:-dom)?$/.test(d));
    return { kind: 'build', dir, name, output: await outputOf(dir, deps), spa };
  }
  if (await exists(path.join(dir, 'index.html'))) return { kind: 'static', dir, name, output: '', spa: false };
  return undefined;
}

/** The site in the folder, or the one site a folder below it. */
export async function detectSite(root: string): Promise<Site | undefined> {
  const here = await siteAt(root, path.basename(root));
  if (here) return here;
  const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
  const folders = entries.filter((e) => e.isDirectory() && !e.name.startsWith('.') && !NOT_SITE_FOLDERS.has(e.name)).slice(0, 30);
  const found = (await Promise.all(folders.map((e) => siteAt(path.join(root, e.name), e.name)))).filter((s): s is Site => !!s);
  return found.length === 1 ? found[0] : undefined;
}

/** Cloudflare runs a Next.js app only with an adapter, so it is offered for Next.js only as a static export. */
export function hostsFor(site: Site): Host[] {
  return site.kind === 'next' ? ['vercel', 'netlify'] : ['cloudflare', 'netlify', 'vercel'];
}

export const runCommand: Run = (command, cwd, timeoutMs, signal) =>
  new Promise((resolve) => {
    const env: NodeJS.ProcessEnv = { ...process.env, WRANGLER_SEND_METRICS: 'false' };
    // The hosts refuse a publish without an account when they think they are in a build server.
    delete env.CI;
    const child = spawn(command, { cwd, shell: true, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
    let output = '';
    const add = (chunk: Buffer) => {
      output = (output + chunk.toString('utf8')).slice(-200_000);
    };
    child.stdout?.on('data', add);
    child.stderr?.on('data', add);
    const stop = () => {
      if (!child.pid) return;
      if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true });
      else {
        try {
          process.kill(-child.pid, 'SIGTERM');
        } catch {
          child.kill();
        }
      }
    };
    const timer = setTimeout(stop, timeoutMs);
    signal?.addEventListener('abort', stop, { once: true });
    const done = (code: number) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      resolve({ code, output: output.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '') });
    };
    child.on('error', (error) => {
      output += String(error);
      done(1);
    });
    child.on('close', (code) => done(code ?? 1));
  });

const npx = (host: Host, args: string) => `npx --yes ${HOSTS[host].tool} ${args}`;
const WHOAMI: Record<Host, string> = { cloudflare: 'whoami', netlify: 'status', vercel: 'whoami' };

export function signedInFrom(code: number, output: string): boolean {
  return code === 0 && !/not authenticated|not logged ?in|no existing credentials|please log ?in/i.test(output);
}

export function deployArgs(host: Host, opts: { signedIn: boolean; linked: boolean; name: string; next: boolean; suffix: string }): string {
  if (host === 'cloudflare') return opts.signedIn ? 'deploy' : 'deploy --temporary';
  if (host === 'vercel') return opts.signedIn ? 'deploy --prod --yes' : 'deploy --temporary --yes';
  const what = opts.next ? '--build' : '--no-build --dir public';
  if (!opts.signedIn) return `deploy ${what} --allow-anonymous`;
  return `deploy ${what} --prod${opts.linked ? '' : ` --site-name ${opts.name}-${opts.suffix}`}`;
}

const URL_CHARS = String.raw`[^\s"'<>\\)\]]`;

export function readDeploy(host: Host, output: string): { url?: string; claim?: string; claimWithin?: string } {
  const all = (re: string) => [...output.matchAll(new RegExp(re, 'g'))].map((m) => m[0].replace(/[.,;:]+$/, ''));
  const claim = all(`https://${URL_CHARS}*claim${URL_CHARS}*`)[0];
  const domain = { cloudflare: String.raw`workers\.dev`, netlify: String.raw`netlify\.app`, vercel: String.raw`vercel\.app` }[host];
  const urls = all(String.raw`https://[\w.-]+\.${domain}(?![\w.-])`);
  // Netlify also prints the one deploy's own address (id--name), Vercel the build's: the site's short one is the one to give.
  const url =
    host === 'netlify'
      ? urls.filter((u) => !u.includes('--')).pop() ?? urls.pop()
      : host === 'vercel'
        ? /(?:Aliased|Production)\s*:?\s*(https:\/\/[\w.-]+\.vercel\.app)/.exec(output)?.[1] ?? urls.pop()
        : urls.pop();
  const claimWithin = /(?:claim (?:it )?within|expires? in)\s*:?\s*(\d+\s*(?:minutes?|mins?|hours?|days?))/i.exec(output)?.[1];
  return { url, claim, claimWithin };
}

/**
 * A sign-in on this computer that has run out: the tool's account check says "not logged in", yet a temporary publish
 * is refused because a sign-in is stored (17 Dec, wrangler 4.152: "You're already authenticated with Cloudflare, so
 * `--temporary` can't be used").
 */
const SIGN_IN_EXPIRED = /token has expired|could not be refreshed|already authenticated with Cloudflare, so `?--temporary/i;

export function signInExpired(host: Host): string {
  const others = (Object.keys(HOSTS) as Host[]).filter((h) => h !== host).map((h) => HOSTS[h].label).join(' or ');
  return `Your ${HOSTS[host].label} sign-in on this computer has run out, so it cannot publish yet. Run “${npx(host, 'login')}” in a terminal to sign in again, then say “host it” again. Or pick ${others}.`;
}

/** What went wrong, in words the person can act on. */
export function deployProblem(host: Host, output: string): string {
  const label = HOSTS[host].label;
  if (SIGN_IN_EXPIRED.test(output)) return signInExpired(host);
  if (/'npx' is not recognized|npx: (?:command )?not found/i.test(output)) return 'Node.js is not installed. Install it from nodejs.org, restart VS Code, then say “host it” again.';
  if (/register a workers\.dev subdomain|need a workers\.dev subdomain|workers\.dev subdomain before/i.test(output)) {
    return 'Cloudflare needs you to pick your free address once: open dash.cloudflare.com, then Workers & Pages. Then say “host it” again.';
  }
  if (/ENOTFOUND|ETIMEDOUT|ECONNRESET|EAI_AGAIN|network (?:error|request failed)/i.test(output)) return `${label} could not be reached. Check the internet connection and try again.`;
  if (/rate.?limit|too many (?:requests|deploys|sites)/i.test(output)) return `${label} is refusing more publishes for now (its limit). Wait a while, or pick another host.`;
  if (/already (?:taken|in use|exists)|name is not available/i.test(output)) return `That name is taken on ${label}. Say “host it” again and a new one is picked.`;
  if (/not authenticated|not logged ?in|no existing credentials|unauthori[sz]ed/i.test(output)) return `${label} asked for a sign-in. Run “${npx(host, 'login')}” in a terminal, then say “host it” again.`;
  const last = output.split(/\r?\n/).map((l) => l.trim()).filter((l) => /error|fail/i.test(l)).slice(-3).join('\n');
  return `${label} did not publish it.${last ? `\n${last}` : ''}`;
}

/** The files of a folder, as relative paths; a folder published as it is leaves work files out. */
async function filesIn(dir: string, asIs: boolean, under = '', out: string[] = []): Promise<string[]> {
  for (const entry of await fs.readdir(path.join(dir, under), { withFileTypes: true })) {
    const rel = under ? `${under}/${entry.name}` : entry.name;
    if (entry.name.startsWith('.') && entry.name !== '.well-known') continue;
    if (asIs && (NEVER.test(entry.name) || (!under && DOCS.test(entry.name)))) continue;
    if (entry.isDirectory()) await filesIn(dir, asIs, rel, out);
    else if (entry.isFile()) out.push(rel);
    if (out.length > 5_000) throw new Error('More than 5,000 files would be published. Point me at the folder that holds just the site.');
  }
  return out;
}

/** Copies what is to be published into its own folder, with what the host needs to serve it. Returns that folder. */
export async function stage(site: Site, host: Host, source: string, today: string): Promise<{ cwd: string; files: string[]; web: string }> {
  const root = path.join(site.dir, STAGE);
  await fs.mkdir(root, { recursive: true });
  await fs.writeFile(path.join(root, '.gitignore'), '*\n');
  // Named after the site, as Vercel names a new project after its folder.
  const cwd = path.join(root, host, site.name);
  const web = host === 'vercel' ? cwd : path.join(cwd, 'public');
  const files = await filesIn(source, source === site.dir);
  await fs.mkdir(cwd, { recursive: true });
  // Only the last copy goes; the host's own link to the project (.vercel, .netlify, .wrangler) stays. Windows can hold a
  // just-written folder for a moment (EBUSY in the 17 Dec dry run, with no host tool left running), so it is tried again.
  for (const entry of await fs.readdir(cwd)) {
    if (!entry.startsWith('.')) await fs.rm(path.join(cwd, entry), { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
  for (const file of files) {
    await fs.mkdir(path.dirname(path.join(web, file)), { recursive: true });
    await fs.copyFile(path.join(source, file), path.join(web, file));
  }
  if (host === 'cloudflare') {
    const config = { name: site.name, compatibility_date: today, assets: { directory: './public', not_found_handling: site.spa ? 'single-page-application' : '404-page' } };
    await fs.writeFile(path.join(cwd, 'wrangler.jsonc'), `${JSON.stringify(config, null, 2)}\n`);
  } else if (site.spa && host === 'netlify' && !files.includes('_redirects')) {
    await fs.writeFile(path.join(web, '_redirects'), '/* /index.html 200\n');
  } else if (site.spa && host === 'vercel' && !files.includes('vercel.json')) {
    await fs.writeFile(path.join(cwd, 'vercel.json'), `${JSON.stringify({ rewrites: [{ source: '/(.*)', destination: '/index.html' }] }, null, 2)}\n`);
  }
  return { cwd, files, web };
}

/** Keys and secret settings that publishing would hand to every visitor. */
export async function findSecrets(site: Site, web: string | undefined, files: string[]): Promise<string[]> {
  const found: string[] = [];
  for (const file of web ? files : []) {
    if (!TEXT.test(file)) continue;
    const text = await fs.readFile(path.join(web!, file), 'utf8').catch(() => '');
    if (SECRET_KEY.test(text)) found.push(`A secret key is in ${file}`);
    else if (DB_LOGIN.test(text)) found.push(`A database password is in ${file}`);
  }
  const setting = new RegExp(String.raw`^[ \t]*(${PUBLIC_SECRET_SETTING})[ \t]*=[ \t]*\S`, 'm');
  for (const name of ['.env', '.env.local', '.env.production']) {
    const m = setting.exec(await fs.readFile(path.join(site.dir, name), 'utf8').catch(() => ''));
    if (m) found.push(`${name}: ${m[1]} is built into the page every visitor downloads`);
  }
  return found;
}

export interface Plan {
  site: Site;
  host: Host;
  /** No account on this computer: published for a short while, to be claimed. */
  temporary: boolean;
  cwd: string;
  command: string;
  files: number;
}

export type Prepared = { ok: true; plan: Plan } | { ok: false; problem: string; detail?: string; fixable?: boolean };

export interface Steps {
  run?: Run;
  signal?: AbortSignal;
  /** Each step as it starts, in plain words. */
  onStep?: (text: string) => void;
}

const tail = (output: string) => output.trim().split(/\r?\n/).slice(-25).join('\n');

/** Everything before publishing: build, copy, look for secrets, see whether there is an account. Publishes nothing. */
export async function preparePublish(site: Site, host: Host, steps: Steps & { today: string; suffix: string }): Promise<Prepared> {
  const run = steps.run ?? runCommand;
  const say = steps.onStep ?? (() => {});
  if (site.kind === 'server' || site.kind === 'extension') return { ok: false, problem: 'This is not a site that can be published in one step.' };
  if (!hostsFor(site).includes(host)) return { ok: false, problem: `${HOSTS[host].label} cannot run this Next.js app as it is. Pick ${hostsFor(site).map((h) => HOSTS[h].label).join(' or ')}.` };
  let source = site.dir;
  if (site.kind !== 'static') {
    if (!(await exists(path.join(site.dir, 'node_modules')))) {
      say('Installing the project’s packages…');
      const installed = await run('npm install --no-audit --no-fund', site.dir, 600_000, steps.signal);
      if (installed.code !== 0) return { ok: false, problem: 'The packages did not install.', detail: tail(installed.output), fixable: true };
    }
    say('Building the site…');
    const built = await run('npm run build', site.dir, 420_000, steps.signal);
    if (built.code !== 0) return { ok: false, problem: 'The build failed, so nothing was published.', detail: tail(built.output), fixable: true };
  }
  if (site.kind === 'build') {
    const folders = [...new Set([site.output, 'dist', 'build', 'out'])];
    const made = await Promise.all(folders.map(async (dir) => ((await exists(path.join(site.dir, dir, 'index.html'))) ? dir : undefined)));
    const folder = made.find(Boolean);
    if (!folder) return { ok: false, problem: `The build made no index.html in ${site.output}/, so there is no page to publish.`, fixable: true };
    source = path.join(site.dir, folder);
  }
  let cwd = site.dir;
  let web: string | undefined;
  let files: string[] = [];
  if (site.kind === 'next') {
    // A Next.js app is built by the host's own tool from the project; its settings files stay behind.
    const ignore = path.join(site.dir, '.vercelignore');
    if (host === 'vercel' && !(await exists(ignore))) await fs.writeFile(ignore, '.env*\n');
  } else {
    ({ cwd, files, web } = await stage(site, host, source, steps.today));
  }
  const secrets = await findSecrets(site, web, files);
  if (secrets.length) return { ok: false, problem: 'Nothing was published: a secret would be visible to everyone.', detail: secrets.join('\n'), fixable: true };
  say(`Checking for a ${HOSTS[host].label} account (the first time, its tool is downloaded; that can take a few minutes)…`);
  const who = await run(npx(host, WHOAMI[host]), cwd, 420_000, steps.signal);
  if (/'npx' is not recognized|npx: (?:command )?not found/i.test(who.output)) return { ok: false, problem: deployProblem(host, who.output) };
  if (SIGN_IN_EXPIRED.test(who.output)) return { ok: false, problem: signInExpired(host) };
  const signedIn = signedInFrom(who.code, who.output);
  const linked = await exists(path.join(cwd, host === 'netlify' ? '.netlify/state.json' : '.vercel/project.json'));
  const command = npx(host, deployArgs(host, { signedIn, linked, name: site.name, next: site.kind === 'next', suffix: steps.suffix }));
  return { ok: true, plan: { site, host, temporary: !signedIn, cwd, command, files: files.length } };
}

/** The status a browser would get for an address. */
export function fetchStatus(address: string, redirects = 3): Promise<number> {
  return new Promise((resolve) => {
    const get = address.startsWith('http:') ? http.get : https.get;
    // Cloudflare serves index.html to an unknown address only for a page visit, as the header says.
    const request = get(address, { headers: { accept: 'text/html', 'sec-fetch-mode': 'navigate' }, timeout: 10_000 }, (response) => {
      const status = response.statusCode ?? 0;
      response.resume();
      const next = response.headers.location;
      if (next && status >= 300 && status < 400 && redirects > 0) resolve(fetchStatus(new URL(next, address).href, redirects - 1));
      else resolve(status);
    });
    request.on('timeout', () => request.destroy());
    request.on('error', () => resolve(0));
  });
}

/** Whether the address answers, and an inner one too for a site that draws its own pages. A new address takes a moment. */
export async function verifySite(url: string, spa: boolean, status: (url: string) => Promise<number> = fetchStatus, waits = [0, 2_000, 4_000, 8_000, 16_000]): Promise<{ home: number; inner?: number }> {
  let home = 0;
  for (const wait of waits) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    home = await status(url);
    if (home >= 200 && home < 400) break;
  }
  return { home, ...(spa && home === 200 ? { inner: await status(`${url.replace(/\/$/, '')}/check-a-page`) } : {}) };
}

export type Published = { ok: true; url: string; claim?: string; claimWithin?: string; checked: { home: number; inner?: number } } | { ok: false; problem: string; detail?: string };

/** Publishes a prepared plan. Only call this once the person has said yes. */
export async function publish(plan: Plan, steps: Steps & { status?: (url: string) => Promise<number>; waits?: number[] } = {}): Promise<Published> {
  const run = steps.run ?? runCommand;
  const say = steps.onStep ?? (() => {});
  say(`Publishing to ${HOSTS[plan.host].label}…`);
  const result = await run(plan.command, plan.cwd, 600_000, steps.signal);
  const read = readDeploy(plan.host, result.output);
  if (result.code !== 0 || !read.url) return { ok: false, problem: deployProblem(plan.host, result.output), detail: tail(result.output) };
  say('Opening the live address to check it…');
  const checked = await verifySite(read.url, plan.site.spa, steps.status, steps.waits);
  await record(plan, read.url);
  return { ok: true, url: read.url, claim: read.claim, claimWithin: read.claimWithin, checked };
}

async function record(plan: Plan, url: string): Promise<void> {
  const { site, host, temporary } = plan;
  await fs.mkdir(path.join(site.dir, '.freeagentcoder'), { recursive: true });
  await fs.writeFile(path.join(site.dir, '.freeagentcoder', 'hosting.json'), `${JSON.stringify({ host, url, temporary }, null, 2)}\n`);
  const file = path.join(site.dir, 'HOSTING.md');
  const old = await fs.readFile(file, 'utf8').catch(() => undefined);
  // A HOSTING.md of the person's own is left as it is.
  if (old !== undefined && !old.includes(MARK)) return;
  const login = npx(host, 'login');
  const lines = [
    MARK,
    '# Online',
    '',
    `${HOSTS[host].label}: ${url}`,
    '',
    '- To publish changes: tell FreeAgentCoder "publish my changes".',
    ...(temporary
      ? ['- It was published without an account, so it is removed after a short while unless claimed with the link shown in the chat.', `- To keep publishing to one account, sign in once: \`${login}\``]
      : []),
    '- Only the built files are published (a copy under `.freeagentcoder/publish`), never the source or `.env`.',
    '',
  ];
  await fs.writeFile(file, lines.join('\n'));
}

/** Where this project was last published. */
export async function lastPublished(dir: string): Promise<{ host: Host; url: string; temporary: boolean } | undefined> {
  const saved = await readJson(path.join(dir, '.freeagentcoder', 'hosting.json'));
  return saved && saved.host in HOSTS ? saved : undefined;
}
