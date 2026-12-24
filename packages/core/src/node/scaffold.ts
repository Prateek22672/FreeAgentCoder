import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { APP_KIT_TSX, KIT_API, APP_MENU_TS, APP_SECTIONS_TSX, APP_WIDGETS_TSX, AUTH_SHELL_TSX, deskLayoutTsx, pickNav, type DeskNav, deskAppTs, deskHomeTsx, deskKitTsx, deskNotes, deskPageTsx, deskRouterTsx, deskSections, deskSiteTs, deskTagline, type DeskSection, heroFor, landingAppTokens, LOOK_CSS, LOOK_DASHBOARD_TSX, LOOK_LOGIN_TSX, LOOK_SIGNUP_TSX, lookHomeTsx, lookLayoutTsx, lookSiteTs, appFamily, briefColour, composeScheme, customerFacing, designMd, fontFamily, matchProduct, withProduct, fontLinkTags, pickAppFamily, referenceScheme, schemeCss, schemeNotes, themeFor, landingThemeFor, landingTouches, themeById, themeLook, rememberDesign, type AppFamily, type AppFamilyId, type AppScheme } from '../design';
import { cleanWords, groundWords, type SiteWords } from '../design/siteWords';
import { componentName, DIRECTIONS, KIND_NAMES, KIT_STATIC, KIT_TSX, kitApi, landingDirection, landingHtml, landingKind, landingReact, LOOKS, lookFor, planLanding, portfolioStarter, PORTFOLIO_NEXT, sectionCatalog, SECTIONS_CSS, signatureFor, staticKitApi, tokensCss, TSX_KIT, describeSignature, landingPhotoNotes, photoQuery, toolDirection, toolKind, toolNextSteps, toolPageFiles, TOOL_CSS, TOOL_JS, usedAtTheTable, usedNotRead, type Look, type Picture, type Signature } from '../design';
import { AUTH_CLIENT_FILES, AUTH_LAYOUT_TSX, AUTH_MAIN_TSX, AUTH_NEXT, AUTH_ROUTER_TSX, AUTH_SERVER_FILES, AUTH_SITE_ROUTER_TSX } from './auth-starter';
import { toolError, type Tool, type ToolContext, type ToolResult, type WrittenFile } from '../tools/types';
import { designGiven } from '../tools/write';
import { chatKitWords, wantsChatAccounts, writeChatAccounts } from './chat-kit';
import { DESK_SERVER_FILES } from './kit-app';
import { buildKit, pickKit, type AppKit } from './kits';
import { truncateMiddle } from '../util/text';
import { OWN_WORK, plainForRecords, plainRefusal } from '../util/records';
import { dashboardTsx, landingKey, partsAttrs, partsKey, pickDashboard, pickLanding, pickPartSet, recipeHomeTsx, recipeOf, recipeShape, type DashboardId, type DashboardPick } from '../design';
import { dnaAttrs, dnaOf, dnaParts } from '../design/designDna';
import { homedir } from 'node:os';

/** The last create_project's first-screen pick, for the words it sends back (the same call, right after the files). */
let lastDashboard: DashboardPick | undefined;
/** The reference design whose own layout the last desk's first screen follows (recipeHome.ts), when it wears one. */
let lastRecipe: { design: string; shape: string } | undefined;
/** The frame the last desk was given (pickNav), for the reply. */
let lastNav: DeskNav | undefined;

/** Layouts given lately on this computer, newest first: the next project keeps away from the last few. */
const DASHBOARD_HISTORY = () => process.env.FAC_DESIGN_HISTORY || path.join(homedir(), '.freeagentcoder', 'design-history.json');
/** Tests never read or write the person's own history, unless they name a file of their own. */
const historyOff = () => !!process.env.VITEST && !process.env.FAC_DESIGN_HISTORY;

async function recentDashboards(): Promise<DashboardId[]> {
  if (historyOff()) return [];
  try {
    const list = JSON.parse(await fs.readFile(DASHBOARD_HISTORY(), 'utf8')) as { dashboard?: DashboardId }[];
    return Array.isArray(list) ? list.map((row) => row.dashboard).filter((id): id is DashboardId => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/** Landing page layouts given lately (landingKey), newest first. */
async function recentLandings(): Promise<string[]> {
  if (historyOff()) return [];
  try {
    const list = JSON.parse(await fs.readFile(DASHBOARD_HISTORY(), 'utf8')) as { landing?: string }[];
    return Array.isArray(list) ? list.map((row) => row.landing).filter((key): key is string => typeof key === 'string') : [];
  } catch {
    return [];
  }
}

/** Part sets (partsKey) or desk frames given lately, newest first. */
async function recentOf(key: 'parts' | 'nav'): Promise<string[]> {
  if (historyOff()) return [];
  try {
    const list = JSON.parse(await fs.readFile(DASHBOARD_HISTORY(), 'utf8')) as Record<string, unknown>[];
    return Array.isArray(list) ? list.map((row) => row[key]).filter((value): value is string => typeof value === 'string') : [];
  } catch {
    return [];
  }
}

async function rememberDashboard(dashboard: DashboardId | undefined, project: string, landing?: string, parts?: string, nav?: string): Promise<void> {
  if (historyOff()) return;
  try {
    const file = DASHBOARD_HISTORY();
    const list = await fs.readFile(file, 'utf8').then((text) => JSON.parse(text) as unknown[]).catch(() => [] as unknown[]);
    const next = [{ ...(dashboard ? { dashboard } : {}), ...(landing ? { landing } : {}), ...(parts ? { parts } : {}), ...(nav ? { nav } : {}), project, at: Date.now() }, ...(Array.isArray(list) ? list : [])].slice(0, 12);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // Remembering is a nicety: a project is made all the same.
  }
}
import { chatCommands, chatFiles, chatNextSteps, type ChatStack } from './chatStarter';
import { extensionFiles, extensionNextSteps } from './extensionStarter';
import { creditLine, stockPhotos } from './find-image';
import { execShell, type ShellInfo } from './shell';

/**
 * Known-good starting points for the projects people ask for most, set up by
 * the editor instead of by the model: the official scaffolder (so versions are
 * current), then the same configuration every time (Tailwind CSS 4, routing,
 * an API wired to the client), checked with a real build before the model
 * writes a line. Setting these up by hand took a model five to ten steps and
 * was where builds most often broke (Tailwind 3 commands, prompts nobody can
 * answer, a client and a server that could not talk). React projects also get
 * the design kit (src/kit): the motion and interface pieces distilled from
 * finished sites, so a model composes a polished page instead of inventing
 * every reveal and nav from scratch.
 */

export type ProjectKind = 'react' | 'fullstack' | 'next' | 'static' | 'chat' | 'extension';

interface Args {
  kind: ProjectKind;
  folder: string;
  name?: string;
  description?: string;
  /** A finished site to start from instead of an empty page (react only). */
  starter?: 'portfolio';
  /** The design direction's id, for the starter's look. */
  direction?: string;
  /** chat only: the server's language. */
  stack?: ChatStack;
  /** A business site's own words (siteWords.ts): the page comes out finished, with nothing left to write. */
  words?: SiteWords;
}

const KINDS: ProjectKind[] = ['react', 'fullstack', 'next', 'static', 'chat', 'extension'];
/** The shell a step list is written for when none is given (the previews of a command). */
const DEFAULT_SHELL: ShellInfo = { kind: process.platform === 'win32' ? 'powershell' : 'bash', path: '', label: '' };
/**
 * "portfolio" asked for inside an empty folder named portfolio means that folder: it made portfolio/portfolio, with the
 * project one level below where the person is looking.
 */
/**
 * Last in a portfolio's setup report, because after two steps a long result keeps only its start and end: these rules
 * were in the middle, and a run then rewrote Home.tsx into type errors and gave Asha a made-up career at FinTech Studio.
 */
const PORTFOLIO_KEEP =
  "Keep to this: the person's details go into src/data/site.ts only, and src/pages/Home.tsx and src/components/Layout.tsx stay as they are. Use only what the person said: leave the experience list empty and invent no jobs, years, companies, clients or numbers. Then npm run build, fix what it reports, and check_page.";

export function meansWorkspace(asked: string, root: string, entries: string[]): boolean {
  const name = asked.trim().replace(/^\.[\\/]/, '').replace(/[\\/]+$/, '');
  return name.toLowerCase() === path.basename(root).toLowerCase() && !entries.some((entry) => !entry.startsWith('.'));
}

/** Files that may already be in a folder that is "empty" for a new project. */
const IGNORABLE = /^(?:\.git|\.gitignore|\.vscode|\.idea|\.DS_Store|Thumbs\.db|\.freeagentcoder|README\.md|LICENSE)$/i;
/**
 * Vite's tsconfig.app.json with its lint switches off: an unused import or parameter, or a type imported without
 * `type`, no longer fails the build (isolatedModules keeps what the bundler needs). Comments and the rest stay as they are.
 */
export function relaxAppTsconfig(text: string): string {
  return text
    .replace(/"noUnusedLocals"\s*:\s*true/, '"noUnusedLocals": false')
    .replace(/"noUnusedParameters"\s*:\s*true/, '"noUnusedParameters": false')
    .replace(/"verbatimModuleSyntax"\s*:\s*true(\s*,?)/, (_m, comma: string) =>
      /"isolatedModules"/.test(text) ? `"verbatimModuleSyntax": false${comma}` : `"verbatimModuleSyntax": false,\n    "isolatedModules": true${comma.includes(',') ? ',' : ''}`,
    );
}

/** A workspace with nothing in it but what may already be in a new project's folder (.git, README.md, editor settings). */
export function emptyWorkspace(entries: string[]): boolean {
  return entries.every((entry) => IGNORABLE.test(entry));
}
const INSTALL_MS = 600_000;

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

// ------------------------------------------------------------------- client

const VITE_CONFIG = (proxy: boolean) => `import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],${
    proxy
      ? `
  server: {
    // The API runs on its own port; the browser only talks to this one, so there is no CORS in development.
    proxy: { '/api': 'http://localhost:4000' },
  },`
      : ''
  }
});
`;

const INDEX_HTML = (name: string, description: string, head = '') => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(name)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />${head ? `\n    ${head}` : ''}
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`;

const FAVICON = (name: string, fill = '#111114', ink = '#fafaf7') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${fill}"/><text x="32" y="43" font-family="system-ui, sans-serif" font-size="32" font-weight="700" fill="${ink}" text-anchor="middle">${escapeHtml(initial(name))}</text></svg>
`;

const INDEX_CSS = `@import "tailwindcss";

/* This project's design tokens: change them to the palette and fonts of its design. */
@theme {
  --font-sans: "Inter", ui-sans-serif, system-ui, sans-serif;
  --color-ink: #111114;
  --color-paper: #fafaf7;
  --color-accent: #c2562b;
  /* The accent for words: a darker twin when the accent is pale. */
  --color-accent-text: var(--color-accent);
}

/* The tokens the kit (src/kit) reads: set them from the design direction's palette. */
:root {
  --bg: var(--color-paper);
  --ink: var(--color-ink);
  --accent: var(--color-accent);
  --on-accent: #ffffff;
  --line: rgb(17 17 20 / 0.12);
  --muted: rgb(17 17 20 / 0.6);
}

html {
  scroll-behavior: smooth;
}

body {
  background: var(--color-paper);
  color: var(--color-ink);
  font-family: var(--font-sans);
  -webkit-font-smoothing: antialiased;
}

/*
 * Your own styles go in a layer: element rules (h1, a, button) in @layer base { },
 * your classes (.card) in @layer components { }. Outside a layer, CSS beats every
 * Tailwind class in the markup. Tailwind already resets margins and padding.
 */
`;

const MAIN_TSX = `import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import './index.css';
import './kit/kit.css';
import { router } from './router';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
`;

const ROUTER_TSX = `import { createBrowserRouter } from 'react-router';
import { Layout } from './components/Layout';
import { Home } from './pages/Home';
import { NotFound } from './pages/NotFound';

/** Every page of the app: add a route here and its component in src/pages/. */
export const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <Home /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);
`;

const LAYOUT_TSX = `import { Link, NavLink, Outlet } from 'react-router';
import { site } from '../data/site';

const YEAR = new Date().getFullYear();

/** The frame every page shares: a header with the navigation, the page, the footer. */
export function Layout() {
  return (
    <div className="flex min-h-svh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-ink focus:px-4 focus:py-2 focus:text-paper">
        Skip to content
      </a>
      <header className="border-b border-ink/10">
        <nav aria-label="Main" className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
          <Link to="/" className="font-semibold">
            {site.name}
          </Link>
          <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {site.nav.map((item) => (
              <li key={item.to}>
                <NavLink to={item.to} end className={({ isActive }) => (isActive ? 'text-accent-text' : 'text-ink/70 hover:text-ink')}>
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      <footer className="border-t border-ink/10 px-5 py-8 text-center text-sm text-ink/60">
        © {YEAR} {site.name}
      </footer>
    </div>
  );
}
`;

const SITE_TS = (name: string, description: string) => `/** The site's name, description and navigation, in one place. */
export const site = {
  name: ${JSON.stringify(name)},
  description: ${JSON.stringify(description)},
  nav: [{ to: '/', label: 'Home' }],
};
`;

const HOME_TSX = (withApi: boolean) =>
  withApi
    ? `import { useEffect, useState } from 'react';
import { site } from '../data/site';
import { api } from '../lib/api';
import type { HealthAnswer } from '../shared/api';

/** The first page. It also shows whether the API and its database answer, the proof that the two halves are wired. */
export function Home() {
  const [status, setStatus] = useState('Checking the API…');
  useEffect(() => {
    api<HealthAnswer>('/health')
      .then((health) => setStatus(\`API: \${health.ok ? 'running' : 'not ready'}, database \${health.database}\`))
      .catch((error: Error) => setStatus(\`API not reachable: \${error.message}\`));
  }, []);
  return (
    <section className="mx-auto max-w-6xl px-5 py-24">
      <h1 className="text-5xl font-bold tracking-tight">{site.name}</h1>
      <p className="mt-4 max-w-xl text-lg text-ink/70">{site.description}</p>
      <p className="mt-8 text-sm text-ink/60" role="status">
        {status}
      </p>
    </section>
  );
}
`
    : `import { site } from '../data/site';

export function Home() {
  return (
    <section className="mx-auto max-w-6xl px-5 py-24">
      <h1 className="text-5xl font-bold tracking-tight">{site.name}</h1>
      <p className="mt-4 max-w-xl text-lg text-ink/70">{site.description}</p>
    </section>
  );
}
`;

const NOT_FOUND_TSX = `import { Link } from 'react-router';

export function NotFound() {
  return (
    <section className="mx-auto max-w-6xl px-5 py-24">
      <h1 className="text-4xl font-bold tracking-tight">Page not found</h1>
      <p className="mt-4 text-ink/70">The page you were looking for does not exist.</p>
      <Link to="/" className="mt-8 inline-block font-medium text-accent-text hover:underline">
        Back to the home page
      </Link>
    </section>
  );
}
`;

/** The server's answer types, for the client: one place both sides read, so they cannot drift apart. */
const ANSWERS_TS = `/**
 * What every API route answers: the server's own types (server/src/shared/api.ts), passed on, so a call that reads one
 * wrong does not build. Add new types there, never here: a copy here drifts from what the server really sends.
 */
export type * from '../../../server/src/shared/api';
`;

const API_TS = `const BASE = import.meta.env.VITE_API_URL ?? '';

/**
 * Calls the API (through the dev server's proxy in development): JSON in and
 * out, and an Error carrying the server's own message when it fails.
 */
export async function api<T>(path: string, options: { method?: string; json?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  // "/api/recipes" is the same address as "/recipes": written with its /api, it went to /api/api/recipes and a 404.
  const route = path.startsWith('/api/') ? path.slice(4) : path;
  const response = await fetch(\`\${BASE}/api\${route}\`, {
    method: options.method ?? (options.json === undefined ? 'GET' : 'POST'),
    headers: options.json === undefined ? undefined : { 'content-type': 'application/json' },
    body: options.json === undefined ? undefined : JSON.stringify(options.json),
    credentials: 'include',
    signal: options.signal,
  });
  // Read as text first: a rate limit or a proxy error answers in plain text, which response.json() turns into
  // "Unexpected token 'T', "Too many r"... is not valid JSON" on the user's screen.
  const text = response.status === 204 ? '' : await response.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (!response.ok) {
    const own = (data as { error?: string } | undefined)?.error ?? (text && text.length < 200 && !/^\\s*</.test(text) ? text.trim() : undefined);
    throw new Error(own ?? (response.status === 429 ? 'Too many tries. Wait a minute, then try again.' : \`Request failed (\${response.status})\`));
  }
  return data as T;
}

type Options = { signal?: AbortSignal };

/** The same calls by their method, as other libraries name them: api.get<ListAnswer<Task>>('/tasks'), api.post('/tasks', body). */
api.get = <T>(path: string, options: Options = {}) => api<T>(path, { ...options, method: 'GET' });
api.post = <T>(path: string, json?: unknown, options: Options = {}) => api<T>(path, { ...options, method: 'POST', json });
api.put = <T>(path: string, json?: unknown, options: Options = {}) => api<T>(path, { ...options, method: 'PUT', json });
api.patch = <T>(path: string, json?: unknown, options: Options = {}) => api<T>(path, { ...options, method: 'PATCH', json });
api.delete = <T = void>(path: string, options: Options = {}) => api<T>(path, { ...options, method: 'DELETE' });
`;

// ------------------------------------------------------------------- plain page

const STATIC_HTML = (name: string, description: string) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(name)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="icon" type="image/svg+xml" href="favicon.svg" />
    <!-- The design direction's fonts: one Google Fonts <link> here, after a preconnect. -->
    <link rel="stylesheet" href="css/kit.css" />
    <link rel="stylesheet" href="css/style.css" />
    <script src="js/kit.js" defer></script>
  </head>
  <body>
    <header class="k-site-nav k-site-nav-bar">
      <a class="k-site-brand" href="#top">${escapeHtml(name)}</a>
      <nav class="k-site-links" aria-label="Main">
        <a href="#about">About</a>
        <a href="#contact">Contact</a>
      </nav>
    </header>
    <main id="top">
      <section class="hero" data-nav="light">
        <h1 data-k-lines><span>${escapeHtml(name)}</span></h1>
        <p data-k-reveal="120">${escapeHtml(description)}</p>
      </section>
      <section id="about"></section>
      <section id="contact"></section>
    </main>
  </body>
</html>
`;

const STATIC_CSS = `/* This site's design: the tokens the kit reads, from the design direction's palette, then each section. */
:root {
  --bg: #fafaf7;
  --ink: #111114;
  --accent: #c2562b;
  --on-accent: #ffffff;
  --line: rgb(17 17 20 / 0.12);
  --muted: rgb(17 17 20 / 0.6);
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

html {
  scroll-behavior: smooth;
}

body {
  margin: 0;
  background: var(--bg);
  color: var(--ink);
  font-family: system-ui, sans-serif;
  overflow-x: clip;
  -webkit-font-smoothing: antialiased;
}

img {
  max-width: 100%;
  display: block;
}
`;

// ------------------------------------------------------------------- server

const SERVER_PACKAGE = (name: string) =>
  json({
    name: `${name}-server`,
    private: true,
    type: 'module',
    scripts: {
      dev: 'tsx watch src/index.ts',
      build: 'tsc',
      start: 'node dist/index.js',
      typecheck: 'tsc --noEmit',
    },
  });

const SERVER_TSCONFIG = json({
  compilerOptions: {
    target: 'ES2022',
    module: 'NodeNext',
    moduleResolution: 'NodeNext',
    outDir: 'dist',
    rootDir: 'src',
    strict: true,
    esModuleInterop: true,
    skipLibCheck: true,
    forceConsistentCasingInFileNames: true,
  },
  include: ['src'],
});

const SERVER_FILES: Record<string, string> = {
  'src/config.ts': `import 'dotenv/config';
import { z } from 'zod';

/** Every setting the server reads, checked once at start: a missing or wrong one stops it with a clear message. */
const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z
    .string()
    .trim()
    .optional()
    .transform((value) => value || undefined),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error(\`Invalid environment: \${parsed.error.issues.map((issue) => \`\${issue.path.join('.')}: \${issue.message}\`).join('; ')}\`);
  process.exit(1);
}

export const config = parsed.data;
`,
  'src/db.ts': `import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { config } from './config.js';

/**
 * Connects to MONGODB_URI. In development with none set, starts a MongoDB of
 * its own (downloaded once for the computer on the first start) so the app runs with
 * nothing installed. It keeps its data in server/.data/db, so accounts and
 * records outlive the restart tsx watch makes after every edit; delete that
 * folder to start empty. Set MONGODB_URI (MongoDB Atlas or a local MongoDB)
 * for data that is shared or deployed. Says whether the database is that local one.
 * Connects once: a second call gets the same connection, never a second MongoDB on
 * the same folder (it could never take the lock, and the server stopped).
 */
let connecting: Promise<{ local: boolean }> | undefined;

export function connectDatabase(): Promise<{ local: boolean }> {
  const started =
    connecting ??
    connect().catch((error: unknown) => {
      connecting = undefined;
      throw error;
    });
  connecting = started;
  return started;
}

async function connect(): Promise<{ local: boolean }> {
  let uri = config.MONGODB_URI;
  if (!uri) {
    if (config.NODE_ENV === 'production') {
      throw new Error('MONGODB_URI is not set.');
    }
    console.log('No MONGODB_URI set: starting a development MongoDB (the first start downloads it once for this computer, a few minutes)…');
    const { MongoMemoryServer } = await import('mongodb-memory-server-core');
    if (process.env.DEV_DB === 'memory') {
      // A check of the app (diagnose) beside the server in use: a database of its own, emptied each time.
      const checkPath = path.resolve(import.meta.dirname, '../.data/check');
      let emptied = true;
      try {
        rmSync(checkPath, { recursive: true, force: true });
        mkdirSync(checkPath, { recursive: true });
      } catch {
        emptied = false; // the last check's MongoDB still holds it: a temporary one instead
      }
      const memory = await MongoMemoryServer.create(emptied ? { instance: { dbPath: checkPath, storageEngine: 'wiredTiger' } } : {});
      uri = memory.getUri('app');
    } else {
      const dbPath = path.resolve(import.meta.dirname, '../.data/db');
      mkdirSync(dbPath, { recursive: true });
      // A MongoDB still running on this folder writes its process id in mongod.lock. Starting a second one there fails,
      // and that failure can stop this whole server from inside the library (two log lines read as one), so wait for
      // the last one to finish stopping first; one that stays is another copy of this server, still running.
      for (let waited = 0; holderOf(dbPath); waited++) {
        if (waited >= 30) throw new Error('Another copy of this server is running and using its development database. Stop it (or use that one), then start again.');
        if (waited === 0) console.log('The last server is still stopping its development database: waiting for it…');
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      // Right after a restart the last server's MongoDB can hold the folder for a while: wait for it.
      for (let attempt = 1; ; attempt++) {
        try {
          const memory = await MongoMemoryServer.create({ instance: { dbPath, storageEngine: 'wiredTiger' } });
          own = memory;
          uri = memory.getUri('app');
          break;
        } catch (error) {
          if (attempt >= 30 || !/lock|in use/i.test(String((error as Error)?.message ?? error))) throw error;
          if (attempt === 1) console.log('The last server still holds the development database: waiting for it…');
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }
      }
    }
  }
  await mongoose.connect(uri);
  console.log(\`Database connected (\${mongoose.connection.name}).\`);
  return { local: !config.MONGODB_URI };
}

/** The process id of a MongoDB still running on this folder, if any (from its mongod.lock). */
function holderOf(dbPath: string): number | undefined {
  try {
    const pid = Number(readFileSync(path.join(dbPath, 'mongod.lock'), 'utf8').trim());
    if (!pid) return undefined;
    process.kill(pid, 0);
    return pid;
  } catch {
    return undefined;
  }
}

/** The development MongoDB this server started, if any: stopped with the server, so a restart can take its folder. */
let own: { stop(): Promise<unknown> } | undefined;

export async function stopDatabase(): Promise<void> {
  await mongoose.disconnect().catch(() => undefined);
  await own?.stop().catch(() => undefined);
  own = undefined;
}
`,
  'src/seed.ts': `/**
 * Adds a few realistic records when the database is empty, so every screen has
 * something to show the first time, e.g.
 *   if ((await Task.estimatedDocumentCount()) === 0) await Task.insertMany([...]);
 * It runs inside the server, after it has connected (src/index.ts calls it): it
 * never connects or disconnects, and never creates users (the demo account exists).
 */
export async function seedIfEmpty(): Promise<void> {}
`,
  'src/middleware/errors.ts': `import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { config } from '../config.js';

/** An error with the status to answer with: throw new HttpError(404, 'Task not found'). */
export class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const notFound: RequestHandler = (req, _res, next) => {
  next(new HttpError(404, \`No route for \${req.method} \${req.originalUrl}\`));
};

/** The one place errors become answers: { error } with the right status, and never a stack trace in production. */
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    // The first problem as the message a form can show ("Use at least 8 characters"), and all of them for the code.
    res.status(400).json({ error: err.issues[0]?.message ?? 'Invalid request', issues: err.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })) });
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (err?.name === 'CastError') {
    res.status(400).json({ error: 'Invalid id' });
    return;
  }
  if (err?.code === 11000) {
    res.status(409).json({ error: 'That already exists' });
    return;
  }
  console.error(err);
  res.status(500).json({ error: config.NODE_ENV === 'production' ? 'Something went wrong' : String(err?.message ?? err) });
};
`,
  'src/middleware/validate.ts': `import type { Request, RequestHandler } from 'express';
import { Types } from 'mongoose';
import { z, type ZodType } from 'zod';
import { HttpError } from './errors.js';

/** Checks the request body against a schema and replaces it with the parsed value; a bad body becomes a 400. */
export const validateBody =
  (schema: ZodType): RequestHandler =>
  (req, _res, next) => {
    req.body = schema.parse(req.body);
    next();
  };

/**
 * Fields as forms send them: use these in every resource's schema. A date input sends "2026-06-15" and a number
 * input sends text, which z.string().datetime() and z.number() refuse, so every save fails.
 */
export const fields = {
  /** "2026-06-15" or a full ISO date-time, stored as a Date. */
  date: z
    .string()
    .refine((value) => !Number.isNaN(Date.parse(value)), 'Pick a date')
    .transform((value) => new Date(value)),
  /** 12 or "12". */
  number: z.coerce.number(),
  /** Text someone typed: trimmed, and not empty. */
  text: z.string().trim().min(1, 'This field is required'),
  /** A month as a month input sends it: "2026-11". */
  month: z.string().regex(/^\\d{4}-(0[1-9]|1[0-2])$/, 'Pick a month'),
};

/**
 * The query string (?month=2026-11) checked against a schema: const { month } = queryOf(req, z.object({ month:
 * fields.month.optional() })). Express 5 made req.query read-only, so a middleware that assigns it throws at every
 * request; a bad query becomes a 400 here, like a bad body.
 */
export function queryOf<T extends ZodType>(req: Request, schema: T): z.infer<T> {
  return schema.parse(req.query);
}

/**
 * A path parameter as one string: Express 5 types each one string | string[] (a wildcard matches a list), so
 * "const { id } = req.params" does not compile where one string is needed. Use idParam(req) for a record's id.
 */
export function param(req: Request, name: string): string {
  const value = req.params[name];
  const one = Array.isArray(value) ? value[0] : value;
  if (!one) throw new HttpError(400, \`Missing \${name} in the address.\`);
  return one;
}

/** The record id in the path (/notes/:id), checked: a malformed id answers 400 instead of failing in the database. */
export function idParam(req: Request, name = 'id'): string {
  const id = param(req, name);
  if (!Types.ObjectId.isValid(id)) throw new HttpError(400, 'That is not a valid id.');
  return id;
}
`,
  'src/shared/api.ts': `/**
 * What every route answers, one type each, shared by the server and the client: a route ends with
 * res.json({ ... } satisfies SomeAnswer), and the client calls api<SomeAnswer>(...) (client/src/shared/api.ts
 * passes these on). Then an answer and its caller that disagree fail npm run build, instead of a page crashing after
 * sign-in with "habits.map is not a function". Put each record's type here too, and an answer type for each route.
 */

/** A user as the client sees them: never the password hash. */
export interface PublicUser {
  id: string;
  name: string;
  email: string;
}

/** POST /api/auth/signup, /login and /google. */
export interface UserAnswer {
  user: PublicUser;
}

/** GET /api/auth/me: null when signed out. */
export interface MeAnswer {
  user: PublicUser | null;
}

/** GET /api/auth/providers: the Google client ID when Google sign-in is on. */
export interface ProvidersAnswer {
  google: string | null;
}

/** GET /api/health. */
export interface HealthAnswer {
  ok: boolean;
  database: 'connected' | 'not connected';
}

/** A list of records, e.g. GET /api/tasks answers ListAnswer<Task>: res.json({ data: tasks } satisfies ListAnswer<Task>). */
export interface ListAnswer<T> {
  data: T[];
}

/** One record, e.g. POST /api/tasks answers ItemAnswer<Task>. */
export interface ItemAnswer<T> {
  data: T;
}
`,
  'src/routes/health.ts': `import { Router } from 'express';
import mongoose from 'mongoose';
import type { HealthAnswer } from '../shared/api.js';

export const health = Router();

health.get('/', (_req, res) => {
  res.json({ ok: true, database: mongoose.connection.readyState === 1 ? 'connected' : 'not connected' } satisfies HealthAnswer);
});
`,
  'src/app.ts': `import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import path from 'node:path';
import { config } from './config.js';
import { errorHandler, notFound } from './middleware/errors.js';
import { auth } from './routes/auth.js';
import { health } from './routes/health.js';

/** The HTTP app: security headers, JSON bodies, the /api routes, then the client in production, and the one error handler. */
export function createApp() {
  const app = express();
  app.use(helmet());
  app.use(cors({ origin: config.CLIENT_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '1mb' }));

  app.use('/api/health', health);
  app.use('/api/auth', auth);
  // Each resource gets its router in src/routes/, mounted here: app.use('/api/tasks', tasks).
  app.use('/api', notFound);

  if (config.NODE_ENV === 'production') {
    // One server for everything once deployed: the built client, with every other address falling back to it.
    const client = path.resolve(import.meta.dirname, '../../client/dist');
    app.use(express.static(client));
    app.get(/^(?!\\/api).*/, (_req, res) => res.sendFile(path.join(client, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
`,
  'src/index.ts': `import { createApp } from './app.js';
import { config } from './config.js';
import { connectDatabase, stopDatabase } from './db.js';
import { ensureDemoAccount } from './lib/demo.js';
import { seedIfEmpty } from './seed.js';
import type { Server } from 'node:http';

const { local } = await connectDatabase();
if (local) await ensureDemoAccount();
// Sample records are a nicety: when making them fails, the app runs on without them, and says why.
await seedIfEmpty().catch((error: unknown) => console.error('Seed failed (the app runs on without its sample records):', error));

// A restart can come before the last server has let go of the port: wait for it instead of stopping, which left the
// page saying "The server is not answering" while the watcher waited for an edit.
let server: Server | undefined;
function listen(attempt = 1): void {
  // Express 5 calls a listen callback on an error too, which printed "API listening" for a port it never got: so
  // only the server's own "listening" event says it is up.
  const started = createApp().listen(config.PORT);
  started.once('listening', () => {
    server = started;
    console.log(\`API listening on http://localhost:\${config.PORT}\`);
  });
  started.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EADDRINUSE' && attempt < 30) {
      if (attempt === 1) console.log(\`Port \${config.PORT} is still in use (the last server stopping?): waiting for it…\`);
      setTimeout(() => listen(attempt + 1), 1000);
      return;
    }
    console.error(error.code === 'EADDRINUSE' ? \`Port \${config.PORT} is in use by another program. Stop it, or set PORT in server/.env.\` : error);
    void stopDatabase().finally(() => process.exit(1));
  });
}
listen();

// Stop cleanly and quickly: Ctrl+C, a restart by tsx watch, or the host shutting down. The development database stops
// too, so the next start can take its folder at once.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server?.closeAllConnections();
    server?.close();
    void stopDatabase().finally(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
`,
  '.env.example': `PORT=4000
# Empty in development: a MongoDB of its own is started. Set it to a MongoDB Atlas or local address to keep data.
MONGODB_URI=
CLIENT_ORIGIN=http://localhost:5173
# Signs the sign-in cookie. Required in production: 32 or more random characters.
SESSION_SECRET=
# Turns on "Sign in with Google": a Web OAuth client ID from Google Cloud Console.
GOOGLE_CLIENT_ID=
`,
  ...AUTH_SERVER_FILES,
};

const ROOT_PACKAGE = (name: string) =>
  json({
    name,
    private: true,
    scripts: {
      dev: 'concurrently -n server,client -c blue,green "npm run dev --prefix server" "npm run dev --prefix client"',
      build: 'npm run build --prefix server && npm run build --prefix client',
      start: 'npm start --prefix server',
    },
  });

/** The server's packages, installed at their latest as the full-stack starter's are, and the script that runs both. */
const serverInstalls = (dir: string): Step[] => [
  { label: 'Install the server packages', command: 'npm install express cors helmet zod mongoose dotenv', cwd: path.join(dir, 'server') },
  { label: 'Install the server tools', command: 'npm install -D typescript tsx @types/express @types/cors @types/node mongodb-memory-server-core', cwd: path.join(dir, 'server') },
  { label: 'Add the script that runs both', command: 'npm install -D concurrently', cwd: dir },
];

/**
 * A kit's desk with accounts (kit-app.ts, accounts): the full-stack starter's server, sign-in and database as they are,
 * with the desk's route (GET and PUT /api/desk) mounted before the starter's 1 MB body limit, since a year of a shop's
 * bills is more than that.
 */
export function deskServerFiles(name: string): Record<string, string> {
  const app = SERVER_FILES['src/app.ts']!;
  const changes: [string, string][] = [
    ["import { auth } from './routes/auth.js';", "import { auth } from './routes/auth.js';\nimport { desk } from './routes/desk.js';"],
    ["  app.use(express.json({ limit: '1mb' }));", "  // The desk's parts are sent whole, so its route reads larger bodies than the rest.\n  app.use('/api/desk', express.json({ limit: '16mb' }), desk);\n  app.use(express.json({ limit: '1mb' }));"],
  ];
  for (const [from] of changes) if (!app.includes(from)) throw new Error(`The desk does not fit the starter: server/src/app.ts has no "${from}".`);
  return {
    'package.json': ROOT_PACKAGE(packageName(name)),
    'server/package.json': SERVER_PACKAGE(packageName(name)),
    'server/tsconfig.json': SERVER_TSCONFIG,
    ...Object.fromEntries(Object.entries(SERVER_FILES).map(([file, text]) => [`server/${file}`, text])),
    'server/src/app.ts': changes.reduce((text, [from, to]) => text.replace(from, () => to), app),
    ...DESK_SERVER_FILES,
  };
}

/** Sign-in asked for: a kit then comes with accounts and a server. Bare "accounts" is left out (a shop's accounts are its books). */
export function wantsSignIn(request: string): boolean {
  return /\b(?:sign[- ]?(?:in|up)|log[- ]?in|log ?on|logins?|user accounts?|staff accounts?|(?:an|their|own) account|each user|per user|every user|multi-?user)\b/i.test(request) && !/\bfront[- ]?end only\b|\bno (?:backend|server)\b/i.test(request);
}

/**
 * The project's own notes for any later chat (loaded with the project, as AGENTS.md is by most coding agents): where
 * each kind of change goes and the rules the starter's code keeps. "Add a budget to the app you built" in a new chat
 * started from nothing, rereading files to learn what create_project had said once. add_resource keeps its Records list.
 */
export const FULLSTACK_AGENTS = (name: string, design?: string) => `# ${name}: how this project is built

Full-stack: client/ (Vite, React, TypeScript, Tailwind) and server/ (Express 5, TypeScript, zod, MongoDB with Mongoose), with sign-in ready. \`npm run dev\` here runs both: the API on 4000, the page on 5173 (it sends /api to the API).

## Where to look
- A page: client/src/pages/, listed in client/src/router.tsx (signed-in pages inside <RequireAuth>).
- The signed-in app's frame: AppShell (client/src/components/widgets.tsx), a side panel listing client/src/data/app.ts; add_resource adds each records page there, and the dashboard shows each as a tile. The landing page, sign-in and sign-up keep the site's header and footer.
- Calling the API: client/src/lib/api.ts, \`api<T>('/notes')\`; no page calls fetch itself.
- Answer types, shared by both sides: server/src/shared/api.ts.
- Routes: server/src/routes/<plural>.ts, mounted in server/src/app.ts; models in server/src/models/.
- Sign-in: server/src/routes/auth.ts, server/src/middleware/auth.ts (requireAuth sets res.locals.userId), client/src/lib/auth.ts (useAuth).
- Settings: server/src/config.ts and server/.env (.env.example lists each).

## Rules
- A new kind of record starts with add_resource, also when adding a feature later (a budget a month: a month field and onePer "month"); then change its files, keeping their patterns, and write by hand only what it does not do (a total on another page).
- Every query on a user's records filters by owner: res.locals.userId. Ids come from idParam(req).
- A query string (?month=2026-11) comes from queryOf(req, schema) in server/src/middleware/validate.ts; req.query is read-only in Express 5. A fixed path (/summary) goes above /:id in its router, or /:id takes it as an id.
- Answers: { data } for records, { user } for sign-in, typed with \`satisfies\` against shared/api.ts.
- Relative imports in server/src end in ".js" (Node ES modules).
- Form values go through fields.date and fields.number (server/src/middleware/validate.ts).
- Sample records: server/src/seed.ts (seedIfEmpty), with the model's field names exactly; never users or passwords.
- The development database needs nothing installed; its demo account is demo@example.com / Demo-pass-123. There is no MongoDB on this computer to connect to (no localhost:27017, no mongosh, no mongod service): the server starts its own when it starts. Look at the data through the API or the app.

## Checking
diagnose checks client and server together, then starts the server on a fresh database, signs a test user up, reads each list and signs out. check_api proves each record's create, list, change and delete, and that a second user cannot reach them.
${design ? `\n${design}\n` : ''}
## Records
<!-- add_resource adds each kind of record here -->
`;

const ROOT_GITIGNORE = `node_modules
dist
.env
.env.local
*.log
.data
`;

// ------------------------------------------------------------------- helpers

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

function initial(name: string): string {
  return (/[\p{L}\p{N}]/u.exec(name)?.[0] ?? 'A').toUpperCase();
}

/** A folder name npm accepts: lowercase words joined by hyphens. */
export function packageName(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'my-app'
  );
}

/** Why a folder cannot take a new project, or undefined when it can (missing, or empty apart from editor files). */
export async function folderProblem(dir: string, shown: string): Promise<string | undefined> {
  let entries: string[];
  try {
    entries = await fs.readdir(dir);
  } catch {
    return undefined;
  }
  const taken = entries.filter((entry) => !IGNORABLE.test(entry));
  return taken.length ? `${shown} already has files (${taken.slice(0, 5).join(', ')}${taken.length > 5 ? ', …' : ''}). Work in that project, or pick a new folder name.` : undefined;
}

interface Step {
  label: string;
  command: string;
  cwd: string;
  /** A failure here is reported but does not stop the setup. */
  optional?: boolean;
}

/** The scaffolder's folder when the project is the workspace itself: made beside the user's files, then moved up. */
export const STAGING = 'fac-new-project';

/**
 * The commands for a kind, in two phases: `create` makes the app (in `made`,
 * a new folder under `cwd`), and `install` runs once the editor's own files
 * are in place in `dir`, so npm never finds a missing package.json and walks
 * up into another project.
 */
export function stepsFor(kind: ProjectKind, dir: string, cwd: string, made: string, chat?: { stack: ChatStack; shell: ShellInfo }): { create: Step[]; install: Step[] } {
  // npx with the scaffolder's own flags: no "--" for the shell to swallow, and no question that waits for an answer.
  const vite = (folder: string, at: string): Step => ({
    label: 'Create the Vite + React + TypeScript app',
    command: `npx --yes create-vite@latest ${folder} --template react-ts --no-interactive --no-immediate`,
    cwd: at,
  });
  const clientInstalls = (client: string): Step[] => [
    { label: 'Install its packages', command: 'npm install', cwd: client },
    // lucide-react (ISC): every icon a page needs, so none reaches for an emoji (the owner, 28 Nov: "icons, not emojis").
    { label: 'Add React Router and the icon set', command: 'npm install react-router lucide-react', cwd: client },
    { label: 'Add Tailwind CSS 4', command: 'npm install -D tailwindcss @tailwindcss/vite', cwd: client },
  ];
  switch (kind) {
    case 'static':
    case 'extension':
      return { create: [], install: [] };
    case 'chat':
      return { create: [], install: chatCommands(chat?.stack ?? 'node', chat?.shell ?? DEFAULT_SHELL).setup.map((step) => ({ ...step, cwd: dir })) };
    case 'react':
      return { create: [vite(made, cwd)], install: clientInstalls(dir) };
    case 'fullstack':
      return { create: [vite('client', dir)], install: [...clientInstalls(path.join(dir, 'client')), ...serverInstalls(dir)] };
    case 'next':
      return {
        create: [
          {
            label: 'Create the Next.js app',
            command: `npx --yes create-next-app@latest ${made} --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm --yes --skip-install`,
            cwd,
          },
        ],
        install: [{ label: 'Install its packages', command: 'npm install', cwd: dir }],
      };
  }
}

/** Moves what the scaffolder made in the staging folder up into the workspace, and names the package after it. */
const LOCKED = new Set(['EPERM', 'EBUSY', 'EACCES']);

/**
 * Windows holds the files a new project just wrote for a moment (antivirus, the search indexer, an editor's file
 * watcher), and a rename or delete then fails with EPERM, EBUSY or EACCES. Tried again for up to about nine seconds, as
 * npm's own file moves are. A portfolio set up in the open folder stopped halfway on the first EPERM, and the model then
 * tried to finish the move itself with rm -rf.
 */
export async function whenUnlocked<T>(act: () => Promise<T>, attempts = 20, pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await act();
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      if (attempt >= attempts || !code || !LOCKED.has(code)) throw error;
      await pause(Math.min(100 * attempt, 500));
    }
  }
}

async function unstage(dir: string, name: string): Promise<void> {
  const staging = path.join(dir, STAGING);
  for (const entry of await fs.readdir(staging)) {
    const target = path.join(dir, entry);
    if (entry === '.gitignore' && (await exists(target))) {
      await mergeLines(target, await fs.readFile(path.join(staging, entry), 'utf8'));
      continue;
    }
    if (await exists(target)) continue;
    const from = path.join(staging, entry);
    await whenUnlocked(() => fs.rename(from, target)).catch(async (error: unknown) => {
      // Still held after the retries: copied instead, so the project is whole either way.
      if (!LOCKED.has((error as NodeJS.ErrnoException | undefined)?.code ?? '')) throw error;
      await fs.cp(from, target, { recursive: true });
    });
  }
  await whenUnlocked(() => fs.rm(staging, { recursive: true, force: true })).catch(() => undefined);
  const manifest = path.join(dir, 'package.json');
  if (await exists(manifest)) {
    const pkg = JSON.parse(await fs.readFile(manifest, 'utf8')) as Record<string, unknown>;
    await fs.writeFile(manifest, json({ ...pkg, name: packageName(name) }), 'utf8');
  }
}

async function exists(file: string): Promise<boolean> {
  return fs.access(file).then(
    () => true,
    () => false,
  );
}

/** Adds the lines a file does not have yet, keeping everything the user wrote. */
async function mergeLines(file: string, wanted: string): Promise<void> {
  const current = (await exists(file)) ? await fs.readFile(file, 'utf8') : '';
  const have = new Set(current.split(/\r?\n/).map((line) => line.trim()));
  const missing = wanted.split(/\r?\n/).filter((line) => line.trim() && !have.has(line.trim()));
  if (!missing.length) return;
  await fs.writeFile(file, `${current}${current && !current.endsWith('\n') ? '\n' : ''}${missing.join('\n')}\n`, 'utf8');
}

/** The checks that prove the setup builds, run before the model writes anything. */
export function checksFor(kind: ProjectKind, dir: string, chat?: { stack: ChatStack; shell: ShellInfo }): Step[] {
  switch (kind) {
    case 'static':
      // Nothing to build: check_page loads the page once it is written.
      return [];
    case 'chat':
      return [{ label: 'Tests', command: chatCommands(chat?.stack ?? 'node', chat?.shell ?? DEFAULT_SHELL).test, cwd: dir }];
    case 'extension':
      return [{ label: 'Extension check', command: 'npm run check', cwd: dir }];
    case 'react':
      return [{ label: 'Production build', command: 'npm run build', cwd: dir }];
    case 'fullstack':
      return [
        { label: 'Server type check', command: 'npm run typecheck', cwd: path.join(dir, 'server') },
        { label: 'Client production build', command: 'npm run build', cwd: path.join(dir, 'client') },
      ];
    case 'next':
      return [{ label: 'Production build', command: 'npm run build', cwd: dir }];
  }
}

/** Writes the editor's own files over the scaffolder's, and removes the template leftovers. */
/**
 * The designed page a plain site starts as: its kind from the request, a direction that suits it, and sections chosen
 * by its name and description from the library, with a signature of its own. Every site came out as the same starter
 * hero before, whatever it was for; then the same bakery asked for twice came out as one page in two colours, so the
 * description is part of the choice too. A personal site has none: the portfolio starter is for that.
 */
/**
 * A business's own back office (its stock, bills, orders, a dashboard), not its page for customers: an app, not a
 * business site. "1 Gram Jewelry Shop" with inventory, billing and a cart started as a jewellery shop's marketing page
 * (hero, offers, FAQ), and the agent built the whole desk by hand beside it (15 Nov).
 */
const BACK_OFFICE: RegExp[] = [
  /\binventory\b/i,
  /\bstock\b/i,
  /\bbill(?:s|ing)?\b/i,
  /\binvoices?\b/i,
  /\b(?:point[\s-]of[\s-]sale|pos|cashier|counter)\b/i,
  /\bcart\b/i,
  /\borders\b/i,
  /\b(?:dashboard|admin)\b/i,
  /\b(?:reorder|restock|sku)\b/i,
  /\bledger\b/i,
];
const FOR_CUSTOMERS = /\b(?:landing\s+page|marketing\s+(?:site|page)|home\s*page|portfolio|for\s+(?:my|our)\s+customers|show(?:case)?\s+(?:my|our)\s+(?:menu|services|work))\b/i;
/** A software company's own site: "invoices for small teams, a SaaS platform" is a product to sell, with a page for it. */
const SOFTWARE_PRODUCT = /\b(?:saas|platform|for\s+(?:small\s+)?(?:teams|businesses|startups)|startups?)\b/i;

/** Two signs of running the business (its stock, bills, orders), and nothing of a page for customers or a product to sell. */
export function backOffice(text: string): boolean {
  return BACK_OFFICE.filter((sign) => sign.test(text)).length >= 2 && !FOR_CUSTOMERS.test(text) && !SOFTWARE_PRODUCT.test(text);
}

/**
 * The parts of a front-end business tool's desk frame (a back office, or a brief the desk family was picked for), or
 * undefined for any other app, which keeps the app starter's own home page. The parts come from the person's own words
 * when the task has them: on 15 Nov the model's one-line description left out "pricing", so the desk had no Pricing page.
 */
export function deskFor(name: string, description: string, family: string, request?: string): DeskSection[] | undefined {
  const text = `${name}. ${description}`;
  const asked = request && request.trim().length > text.length ? request : undefined;
  // A tool for the business's own work (a tutor's students and fees, a clinic's appointments) opens on that work too, not
  // on a hero page (22 Nov brief shots: both opened as landing pages with "Get started").
  const ownWork = OWN_WORK.test(`${text} ${request ?? ''}`);
  if (family !== 'desk' && !backOffice(text) && !(asked && backOffice(asked)) && !ownWork) return undefined;
  // A business whose customers see its pages, moved out of the desk family by appDesign (a pet salon with a landing
  // page): its words name bookings and services, but it is not a back office.
  if (family !== 'desk' && customersSee(`${text}\n${request ?? ''}`)) return undefined;
  if (usedAtTheTable(`${text}\n${request ?? ''}`)) return undefined;
  return deskSections(asked ? `${text}\n${asked}` : text);
}

export function landingPlan(name: string, description: string, starter?: string, direction?: string, request?: string, given?: SiteWords): LandingPlan | undefined {
  const text = `${name}. ${description}`;
  // A page people use (a QR menu ordered from at the table, a calculator) is the page itself, read from the request
  // too: the model's one-line description ("Filter Kaapi House, a cafe in Chennai") says only what the business is, and
  // the headline it passes is no business's own words.
  if (backOffice(text) || OWN_WORK.test(`${text} ${request ?? ''}`) || usedNotRead(`${text} ${request ?? ''}`)) return undefined;
  // With a business's own words it is a business site, whatever its one-line description says.
  const kind = starter === 'portfolio' ? undefined : (landingKind(text) ?? (given ? 'local' : undefined));
  if (!kind) return undefined;
  const seed = `${name}|${description}`;
  const chosen = landingDirection(kind, seed, direction, LOOKS);
  // The page wears one of the reference designs (14 Dec, the owner: "and the landings as well"), unless the person gave
  // their own colour or asked for a direction by name. The model passing one it chose itself does not count.
  const words = `${text} ${request ?? ''}`;
  const theme = briefColour(`${description} ${request ?? ''}`) || namesDirection(request) ? undefined : landingThemeFor(kind, words, seed);
  if (!theme) return { kind, direction: chosen, sections: planLanding(kind, seed, [], given), signature: signatureFor(seed, lookFor(chosen), kind), words: given };
  const { heroes, touches, build } = landingTouches(theme.id);
  const look = themeLook(theme, lookFor(chosen));
  // Its own touches, and its accent as measured: no turn round the colour wheel.
  return { kind, direction: chosen, theme: theme.id, sections: planLanding(kind, seed, heroes, given, build), signature: { ...signatureFor(seed, look, kind), ...touches, hue: 0 }, words: given };
}

/** Whether the person's own words ask for one of the design directions by its id or name. */
function namesDirection(request: string | undefined): boolean {
  const text = request?.toLowerCase();
  return !!text && DIRECTIONS.some((d) => text.includes(d.id) || text.includes(d.name.toLowerCase()));
}

/** The look a planned page is built in: its reference design's, or else its direction's. */
export function landingLook(plan: LandingPlan): Look {
  const base = lookFor(plan.direction);
  const theme = themeById(plan.theme);
  return theme ? themeLook(theme, base) : base;
}

/** What a page's look is called in the next steps. */
function lookWords(plan: LandingPlan): string {
  const theme = themeById(plan.theme);
  return theme ? `the reference design "${theme.name}"` : `the ${plan.direction} direction`;
}

/** What makes a reference design itself, so the words and sections added to the page do not fight it. */
function lookKeeps(plan: LandingPlan): string[] {
  const theme = themeById(plan.theme);
  return theme ? [`The design to keep: ${theme.signature} Solid colours from the tokens only. Avoid: ${theme.avoid.slice(0, 4).join('; ')}.`] : [];
}

/**
 * The page's starting photos: a stock photo for each of its frames, found with the editor's image search for what
 * the frame's note asks at this kind of business, and saved in the project (images/ on a plain site, public/images/
 * in React) with where each is from. Without the search or a connection there are none, and the frames stay marked
 * for the owner's photos. Pages started as panels that said "Photo: the signature dish": the owner saw no photos.
 */
async function startingPhotos(dir: string, landing: LandingPlan, look: Look, name: string, description: string, react: boolean): Promise<{ pictures: (Picture | undefined)[]; files: string[] }> {
  const notes = landingPhotoNotes(landing.kind, look, name, description, landing.sections, landing.words);
  const folder = react ? 'public/images' : 'images';
  const request = `${name}. ${description}`;
  const wanted = notes.map((note, i) => ({
    query: photoQuery(landing.kind, request, note),
    target: path.join(dir, folder, `${String(i + 1).padStart(2, '0')}-${packageName(note).slice(0, 40) || 'photo'}.jpg`),
  }));
  // At most 25 seconds: what has arrived by then is used, and the other frames stay marked for the owner's photos.
  const saved = await stockPhotos(wanted, AbortSignal.timeout(25_000));
  if (!saved.size) return { pictures: [], files: [] };
  const pictures = wanted.map(({ target }, i) => {
    const found = saved.get(target);
    return found ? { src: `${react ? '/images/' : 'images/'}${path.basename(target)}`, alt: found.title || notes[i]! } : undefined;
  });
  const kept = wanted.filter(({ target }) => saved.has(target));
  await fs.writeFile(
    path.join(dir, folder, 'credits.txt'),
    [
      "Where each starting photo is from. They are free to use; swap them for the business's own photos when there are some.",
      '',
      ...kept.map(({ target }) => `${path.basename(target)}: ${creditLine(saved.get(target)!)}`),
      '',
    ].join('\n'),
    'utf8',
  );
  return { pictures, files: [...kept.map(({ target }) => `${folder}/${path.basename(target)}`), `${folder}/credits.txt`] };
}

export interface LandingPlan {
  kind: string;
  direction: string;
  /** The reference design the page wears (referenceThemes.ts), over the direction's look. */
  theme?: string;
  sections: string[];
  signature: Signature;
  words?: SiteWords;
  /** What was taken off the words because the person never gave it (siteWords.ts, groundWords). */
  left?: string[];
}

/** The notes a person keeps beside the project ("details.txt"): facts for the page may come from them too. */
async function ownNotes(root: string): Promise<string> {
  const names = (await fs.readdir(root).catch(() => [] as string[])).filter((n) => /\.(?:txt|md|csv|json)$/i.test(n) && !/^(?:package|tsconfig|AGENTS|DESIGN|components)\b/i.test(n)).slice(0, 12);
  const texts = await Promise.all(names.map(async (n) => ((await fs.stat(path.join(root, n)).catch(() => undefined))?.size ?? Infinity) < 100_000 ? fs.readFile(path.join(root, n), 'utf8').catch(() => '') : ''));
  return texts.join('\n');
}

/** A finished page without a photo for its gallery would show empty panels: without the search, it has none. */
function withoutEmptyGallery(landing: LandingPlan, photos: { files: string[] }): LandingPlan {
  if (!landing.words || photos.files.length) return landing;
  return { ...landing, sections: landing.sections.filter((id) => !id.startsWith('gallery-')) };
}

export async function writeFiles(kind: ProjectKind, dir: string, name: string, description: string, starter?: Args['starter'], direction?: string, stack: ChatStack = 'node', request?: string, words?: SiteWords, plain = false): Promise<string[]> {
  const written: string[] = [];
  const put = async (relative: string, content: string) => {
    const file = path.join(dir, relative);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, content, 'utf8');
    written.push(relative.replace(/\\/g, '/'));
  };
  if (kind === 'next') return written;
  if (kind === 'chat') {
    for (const [relative, content] of Object.entries(chatFiles(stack, name, description, packageName(name)))) await put(relative, content);
    return written;
  }
  if (kind === 'extension') {
    for (const [relative, content] of Object.entries(extensionFiles(name, description, packageName(name)))) await put(relative, content);
    return written;
  }
  if (kind === 'static') {
    // A page people use (a calculator, a weather page, a menu at the table) comes finished as a tool, not as a
    // placeholder hero to write 1,100 lines over (toolPage.ts).
    const tool = toolKind(`${name}. ${description} ${request ?? ''}`);
    if (tool) {
      const files = toolPageFiles(tool, toolDirection(name, direction), name, description, request ?? '', (look) => tokensCss(look));
      for (const [relative, content] of Object.entries(files)) await put(relative, content);
      await put('favicon.svg', FAVICON(name));
      return written;
    }
    let landing = landingPlan(name, description, starter, direction, request, words);
    if (landing) {
      // The design this project wears is kept, so the next one differs and this one keeps it (director.ts).
      if (landing.theme) rememberDesign('landing', `${name}|${description}`, landing.theme);
      const look = landingLook(landing);
      const photos = await startingPhotos(dir, landing, look, name, description, false);
      written.push(...photos.files);
      landing = withoutEmptyGallery(landing, photos);
      await put('index.html', landingHtml(landing.kind, look, name, description, landing.sections, landing.signature, photos.pictures, landing.words));
      await put('css/sections.css', SECTIONS_CSS);
      await put('css/style.css', tokensCss(look, landing.signature));
    } else {
      await put('index.html', STATIC_HTML(name, description));
      await put('css/style.css', STATIC_CSS);
    }
    await put('favicon.svg', FAVICON(name));
    for (const [relative, content] of Object.entries(KIT_STATIC)) await put(relative, content);
    return written;
  }
  const fullstack = kind === 'fullstack';
  const client = fullstack ? 'client/' : '';
  for (const leftover of ['src/App.tsx', 'src/App.css', 'src/assets/react.svg', 'public/vite.svg']) {
    await fs.rm(path.join(dir, client, leftover), { force: true });
  }
  await fs.rm(path.join(dir, client, 'src/assets'), { recursive: true, force: true });
  // Vite's lint switches fail the whole build over an unused import or a type imported without `type`: on 15 Nov a run
  // spent its builds on "'Send' is declared but its value is never read". They are lint, not errors; the linter keeps them.
  const appConfig = path.join(dir, client, 'tsconfig.app.json');
  const config = await fs.readFile(appConfig, 'utf8').catch(() => undefined);
  if (config !== undefined) {
    const relaxed = relaxAppTsconfig(config);
    if (relaxed !== config) await put(`${client}tsconfig.app.json`, relaxed);
  }
  await put(`${client}vite.config.ts`, VITE_CONFIG(fullstack));
  await put(`${client}index.html`, INDEX_HTML(name, description));
  await put(`${client}public/favicon.svg`, FAVICON(name));
  await put(`${client}src/index.css`, INDEX_CSS);
  // A full-stack app comes with sign-in: its entry, routes and header know who is signed in.
  await put(`${client}src/main.tsx`, fullstack ? AUTH_MAIN_TSX : MAIN_TSX);
  await put(`${client}src/router.tsx`, fullstack ? AUTH_ROUTER_TSX : ROUTER_TSX);
  await put(`${client}src/components/Layout.tsx`, fullstack ? AUTH_LAYOUT_TSX : LAYOUT_TSX);
  await put(`${client}src/data/site.ts`, SITE_TS(name, description));
  await put(`${client}src/pages/Home.tsx`, HOME_TSX(fullstack));
  await put(`${client}src/pages/NotFound.tsx`, NOT_FOUND_TSX);
  for (const [relative, content] of Object.entries(KIT_TSX)) await put(`${client}${relative}`, content);
  if (starter === 'portfolio' && kind === 'react') {
    // The designed portfolio over the plain page: the same files, so the router, main and kit stay as they are.
    for (const [relative, content] of Object.entries(portfolioStarter(direction, name, description))) {
      await put(relative, content);
    }
  }
  // A business site in React starts as the same designed page as a plain one, in components; with accounts (full
  // stack) that is its home page, in a frame of its own, and the account pages keep the app's.
  let landing = !plain && (kind === 'react' || fullstack) ? landingPlan(name, description, starter, direction, request, words) : undefined;
  if (landing) {
    if (landing.theme) rememberDesign('landing', `${name}|${description}`, landing.theme);
    const look = landingLook(landing);
    const photos = await startingPhotos(path.join(dir, client), landing, look, name, description, true);
    written.push(...photos.files.map((file) => `${client}${file}`));
    landing = withoutEmptyGallery(landing, photos);
    for (const [relative, content] of Object.entries(landingReact(landing.kind, look, name, description, landing.sections, landing.signature, photos.pictures, { accounts: fullstack, words: landing.words }))) {
      await put(`${client}${relative}`, content);
    }
    await put(`${client}src/styles/sections.css`, SECTIONS_CSS);
    if (fullstack) await put('client/src/router.tsx', AUTH_SITE_ROUTER_TSX);
  }
  // An app (not a business's site): its own look, composed in code from the family its brief points to.
  const design = landing ? undefined : appDesign(name, description, starter, direction, request, plain);
  if (design) {
    if (design.scheme.reference) rememberDesign('dash', `${name}|${description}`, design.scheme.reference);
    await put(`${client}src/index.css`, schemeCss(design.scheme, design.family));
    // The look of its own pages (look.css on <html data-look>), the kit, and the landing page made from its sections.
    // The family's set of parts on <html> too (look.css): every tile, card, button, badge and field in the app the same,
    // and its own: picked for this project among the family's, away from the last two sets given.
    // A reference design brings its own shape (menu, tiles, cards, buttons); only an app wearing none gets its family's.
    const dna = dnaOf(design.scheme.reference);
    const parts = dna ? dnaParts(dna) : pickPartSet(design.family.id, name, await recentOf('parts'));
    await put(`${client}index.html`, INDEX_HTML(name, description, designFonts(design.scheme)).replace('<html lang="en">', `<html lang="en" data-look="${design.scheme.look}" ${partsAttrs(parts)}${dna ? ` ${dnaAttrs(dna)}` : ''}>`));
    await put(`${client}public/favicon.svg`, FAVICON(name, design.scheme.colors.accent, design.scheme.colors.onAccent));
    await put(`${client}src/components/ui.tsx`, APP_KIT_TSX);
    await put(`${client}src/components/widgets.tsx`, APP_WIDGETS_TSX);
    const desk = fullstack ? undefined : deskFor(name, description, design.family.id, request);
    // A desk's menu is the side panel unless the person asked for another (pickNav). Set on the scheme too, so DESIGN.md
    // and AGENTS.md describe the frame it really has.
    lastNav = desk ? pickNav(`${description}\n${request ?? ''}`) : undefined;
    if (lastNav) design.scheme.nav = lastNav === 'rail' ? 'sidebar' : lastNav;
    // The first screen's layout, picked for what the app keeps and away from the person's last few (dashboards.ts).
    const brief = `${name}. ${description}\n${request ?? ''}`;
    const dash = desk ? pickDashboard(brief, design.family.id, await recentDashboards(), name) : undefined;
    lastDashboard = dash;
    // A desk wearing a reference design opens on that design's own layout, in the kit's parts of the kinds its picture
    // shows (recipeHome.ts); one wearing none keeps the layout picked for what it keeps.
    const recipe = desk ? recipeOf(design.scheme.reference) : undefined;
    lastRecipe = recipe ? { design: design.scheme.reference!, shape: recipeShape(recipe) } : undefined;
    // Its design written down where other tools look for it (DESIGN.md, as ui-skills and Google's design.md read it).
    await put(
      'DESIGN.md',
      designMd(design.scheme, design.family, name, description, client) +
        (lastRecipe
          ? `\n## The first screen\n\nLaid out as the ${lastRecipe.design} design's own picture is: ${lastRecipe.shape}. Keep the arrangement and its parts; give them the app's real figures (each kind's list in src/lib/, read with useRecords; the names to fill are in Dashboard.tsx's Starter note).\n`
          : dash
            ? `\n## The first screen\n\n${dash.why} Its arrangement: ${dash.layout.shape}. Keep the arrangement; give it the app's real figures (each kind's list in src/lib/, read with useRecords).\n`
            : ''),
    );
    await put(`${client}src/styles/look.css`, LOOK_CSS);
    await put(`${client}src/main.tsx`, withLookCss(fullstack ? AUTH_MAIN_TSX : MAIN_TSX));
    if (desk) {
      // A business tool opens on its work: the desk frame and a page per part, never a hero page (see deskFrame.ts).
      await put('src/data/app.ts', deskAppTs(desk));
      await put('src/data/site.ts', deskSiteTs(name, description, deskTagline(`${name}. ${description}`)));
      await put('src/components/desk.tsx', deskKitTsx());
      // The frame follows the family's own navigation (sidebar, top or pill), never one fixed bar for every family.
      await put('src/components/Layout.tsx', deskLayoutTsx(lastNav));
      await put('src/router.tsx', deskRouterTsx(desk));
      // The first screen is the file its menu entry names (Dashboard.tsx), and the starter's marketing Home goes.
      const first = recipe ? recipeHomeTsx(recipe, desk, design.scheme.reference!) : dashboardTsx(dash!.layout.id, desk, brief);
      await put(`src/pages/${desk[0]!.page}.tsx`, first.replace('export function Home()', `export function ${desk[0]!.page}()`));
      await fs.rm(path.join(dir, 'src/pages/Home.tsx'), { force: true });
      written.splice(written.indexOf('src/pages/Home.tsx'), written.includes('src/pages/Home.tsx') ? 1 : 0);
      await rememberDashboard(dash!.layout.id, name, undefined, partsKey(parts), lastNav);
      for (const section of desk.slice(1)) await put(`src/pages/${section.page}.tsx`, deskPageTsx(section));
      await put('AGENTS.md', `# ${name}: how this project is built\n\nVite, React, TypeScript, Tailwind CSS 4 (its theme under @theme in src/index.css; no tailwind.config.js) and React Router: routes in src/router.tsx, pages in src/pages/, the frame in src/components/Layout.tsx.\n\n${schemeNotes(design.scheme, design.family, '', `${name}. ${description}`)}\n\n${deskNotes(desk)}\n- The first screen (src/pages/Dashboard.tsx) is ${lastRecipe ? `laid out as the ${lastRecipe.design} design is: ${lastRecipe.shape}. Keep its arrangement and parts` : `the ${dash!.layout.name} layout: ${dash!.layout.shape}. Keep its arrangement`}.\n`);
    } else {
      await put(`${client}src/components/sections.tsx`, APP_SECTIONS_TSX);
      // A place people visit opens on a picture: a stock photo of its kind when the search has one, else the drawing.
      const facing = !!design.scheme.product?.customerFacing;
      const hero = heroFor(design.scheme.look, `${name}. ${description}`, facing, design.scheme.product?.pattern);
      let photo: { src: string; alt: string } | undefined;
      if (hero === 'editorial' && facing) {
        const target = path.join(dir, client, 'public/images/hero.jpg');
        const saved = await stockPhotos([{ query: photoQuery(landingKind(`${name}. ${description}`) ?? 'local', `${name}. ${description}`, 'the inside of the place with people'), target }], AbortSignal.timeout(20_000));
        const found = saved.get(target);
        if (found) {
          photo = { src: '/images/hero.jpg', alt: found.title || name };
          await put(`${client}public/images/credits.txt`, `Where the starting photo is from. It is free to use; swap it for the business's own photo.\n\nhero.jpg: ${creditLine(found)}\n`);
          written.push(`${client}public/images/hero.jpg`);
        }
      }
      await put(`${client}src/data/site.ts`, lookSiteTs(name, description, fullstack, facing, photo));
      await put(`${client}src/components/Layout.tsx`, lookLayoutTsx(fullstack));
      // Its sections laid out for the product, away from the last two landing pages given (the owner, 28 Nov).
      const landing = pickLanding(!!design.scheme.product?.customerFacing, fullstack, !fullstack, name, await recentLandings());
      await put(`${client}src/pages/Home.tsx`, lookHomeTsx(fullstack, hero, landing));
      await rememberDashboard(undefined, name, landingKey(landing), partsKey(parts));
      if (!fullstack) await put('AGENTS.md', `# ${name}: how this project is built\n\nVite, React, TypeScript, Tailwind CSS 4 (its theme under @theme in src/index.css; no tailwind.config.js) and React Router: routes in src/router.tsx, pages in src/pages/, the frame in src/components/Layout.tsx.\n\n${schemeNotes(design.scheme, design.family, '', `${name}. ${description}`)}\n`);
    }
  }
  if (fullstack) {
    await put('client/src/lib/api.ts', API_TS);
    await put('client/src/shared/api.ts', ANSWERS_TS);
    for (const [relative, content] of Object.entries(AUTH_CLIENT_FILES)) await put(`client/${relative}`, content);
    await put('package.json', ROOT_PACKAGE(packageName(name)));
    await put('AGENTS.md', FULLSTACK_AGENTS(name, design ? schemeNotes(design.scheme, design.family, 'client/', `${name}. ${description}`) : undefined));
    await mergeLines(path.join(dir, '.gitignore'), ROOT_GITIGNORE);
    written.push('.gitignore');
    await put('server/package.json', SERVER_PACKAGE(packageName(name)));
    await put('server/tsconfig.json', SERVER_TSCONFIG);
    for (const [relative, content] of Object.entries(SERVER_FILES)) await put(`server/${relative}`, content);
    // Sign-in and sign-up in the look: a split screen, the form beside the app's own band (a business's site too).
    await put('client/src/components/AuthShell.tsx', AUTH_SHELL_TSX);
    await put('client/src/pages/Login.tsx', LOOK_LOGIN_TSX);
    await put('client/src/pages/Signup.tsx', LOOK_SIGNUP_TSX);
    // Signed in, the pages listed here open in the app's own frame (AppShell), each in its side panel.
    await put('client/src/data/app.ts', APP_MENU_TS);
    if (design) await put('client/src/pages/Dashboard.tsx', LOOK_DASHBOARD_TSX);
    else {
      await put('client/src/styles/look.css', LOOK_CSS);
      await put('client/src/main.tsx', withLookCss(AUTH_MAIN_TSX));
    }
    if (landing) {
      // A designed site as the home page: the app's own pages (dashboard, records, sign-in) get the kit and the look
      // too, in the site's palette, instead of the plain frame they had.
      const look = landingLook(landing);
      await put('client/src/components/ui.tsx', APP_KIT_TSX);
      await put('client/src/components/widgets.tsx', APP_WIDGETS_TSX);
      await put('client/src/components/sections.tsx', APP_SECTIONS_TSX);
      await put('client/src/components/Layout.tsx', lookLayoutTsx(true));
      await put('client/src/pages/Dashboard.tsx', LOOK_DASHBOARD_TSX);
      const css = path.join(dir, 'client/src/index.css');
      await put('client/src/index.css', `${await fs.readFile(css, 'utf8')}${landingAppTokens(look.theme)}`);
      const html = path.join(dir, 'client/index.html');
      const serif = landing.theme ? /serif/i.test(look.display) : ['quiet-luxury', 'editorial-light', 'warm-catalog'].includes(landing.direction);
      const style = look.theme === 'dark' ? 'glow' : serif ? 'editorial' : 'canvas';
      await put('client/index.html', (await fs.readFile(html, 'utf8')).replace(/<html lang="en"(?![^>]*data-look)/, `<html lang="en" data-look="${style}"`));
    }
  }
  return written;
}

/** The entry with the look's stylesheet after the theme's. */
function withLookCss(main: string): string {
  return main.includes("import './styles/look.css';") ? main : main.replace("import './index.css';", "import './index.css';\nimport './styles/look.css';");
}

/** A site direction's nearest app family, when the task named one: a dark direction stays dark, an editorial one editorial. */
const FAMILY_OF_DIRECTION: Record<string, AppFamilyId> = {
  'glass-dark': 'night',
  'console-dark': 'night',
  'studio-dark': 'night',
  cinema: 'night',
  'quiet-luxury': 'editorial-luxe',
  'editorial-light': 'editorial-luxe',
  'warm-catalog': 'warm-playful',
  'playable-paper': 'warm-playful',
  'bright-portfolio': 'warm-playful',
  'kinetic-poster': 'warm-playful',
  'soft-care': 'corporate',
  'swiss-split': 'corporate',
  'mono-app': 'soft-saas',
  'index-light': 'soft-saas',
};

/**
 * An app's design: the family (named, from a site direction the task named, or from the brief's words) and the scheme
 * composed for this project. None for a portfolio or a business's site, which have designed starters of their own.
 */
export function appDesign(name: string, description: string, starter?: string, direction?: string, request?: string, plain = false): { family: AppFamily; scheme: AppScheme } | undefined {
  // plain: an app with no landing page whatever the words (a chatbot read as a business got a marketing site).
  if (starter === 'portfolio' || (!plain && landingPlan(name, description, starter, direction, request))) return undefined;
  const asked = direction ? (appFamily(direction) ?? (FAMILY_OF_DIRECTION[direction] ? appFamily(FAMILY_OF_DIRECTION[direction]) : undefined)) : undefined;
  let family = asked ?? pickAppFamily(`${name}. ${description}`, `${name}|${description}`);
  const brand = briefColour(description);
  const words = `${name}. ${description}. ${request ?? ''}`;
  const matched = brand ? undefined : matchProduct(words);
  // A business customers visit or book that asks for pages its customers see (a pet salon "with a simple landing
  // page"): not the back-office desk, whose sidebar and figures made it look like a SaaS dashboard (22 Nov), but the
  // family its kind of product suits. A back office alone (stock, billing, invoices) keeps the desk.
  if (family.id === 'desk' && !asked && matched && customerFacing(matched.product) && customersSee(words)) {
    family = appFamily(familyForStyle(matched.product.style)) ?? family;
  } else if (family.id === 'desk' && !asked && usedAtTheTable(words)) {
    // A café's QR menu read "orders" and got the back office's sidebar and figures (17 Dec): its customers hold it.
    family = appFamily(matched && customerFacing(matched.product) ? familyForStyle(matched.product.style) : 'warm-playful') ?? family;
  }
  const scheme = composeScheme(family, `${name}|${description}`, brand);
  // The colours, fonts and notes of what it is a product of (a pet salon, a tuition class, a restaurant), from the
  // design knowledge, so different kinds of app stop sharing one look (22 Nov). Not for a back office, whose desk
  // look is the owner's reference, nor when the brief gives its own colour.
  const product = family.id === 'desk' ? undefined : matched;
  const composed = product ? withProduct(scheme, product, `${name}|${description}`) : scheme;
  // The owner's reference design it wears (30 Nov: "build the whole product in the same theme"): its measured colours,
  // fonts, corners and spacing, unless the brief gives its own colour.
  const theme = brand ? undefined : themeFor(family.id, words, `${name}|${description}`);
  return { family, scheme: theme ? referenceScheme(theme, composed) : composed };
}

/** Pages its customers see: a landing page, a website, booking or ordering by the customers themselves. */
const CUSTOMERS_SEE = /\b(?:landing|home ?page|web ?site|public|customers? (?:can )?(?:book|see|browse|order)|clients? (?:can )?book|online booking)\b/i;
/** The same, without the words people also use for any app. */
const CUSTOMERS_NAMED = /\b(?:landing|home ?page|public (?:web ?)?(?:site|page)|customers? (?:can )?(?:book|see|browse|order)|clients? (?:can )?book|online booking)\b/i;

// For a back office "website" only means the app: an inventory and billing "single page website" was built with a
// website's header and footer instead of the desk (16 Dec).
function customersSee(words: string): boolean {
  return (backOffice(words) ? CUSTOMERS_NAMED : CUSTOMERS_SEE).test(words);
}

/** The app family whose feel a product's recommended style has (UI/UX Pro Max's style names). */
function familyForStyle(style: string): AppFamilyId {
  const s = style.toLowerCase();
  if (/dark|cinema|oled|cyber/.test(s)) return 'night';
  if (/luxur|editorial|elegan|serif|premium/.test(s)) return 'editorial-luxe';
  if (/clay|vibrant|playful|block|memphis|fun|cartoon/.test(s)) return 'warm-playful';
  if (/trust|accessib|corporate|ethical|government|swiss/.test(s)) return 'corporate';
  if (/soft|neumorph|glass|wellness/.test(s)) return 'soft-saas';
  return 'airy';
}

/** The desk frame's parts for a react app that gets one (see deskFor). */
/**
 * The files a desk build changes, with the reply that made them. A tuition run of 16 Dec opened nine of them one step
 * at a time, each step carrying the whole conversation (about 15K tokens), though the reply had said what was in them.
 */
export async function handOver(dir: string, desk: DeskSection[]): Promise<string> {
  const page = desk[1]?.page;
  const wanted = ['src/router.tsx', 'src/data/app.ts', 'src/components/desk.tsx', `src/pages/${desk[0]!.page}.tsx`, ...(page ? [`src/pages/${page}.tsx`] : [])];
  const others = desk.slice(2).map((s) => `${s.page}.tsx`);
  return asOnDisk(dir, wanted, `${others.length ? `${others.join(', ')}: the same starter as ${page}.tsx, each with its own title. ` : ''}src/components/Layout.tsx is the finished frame and src/data/site.ts holds the name: neither needs opening.`);
}

/** The extension starter's own files: the same day's reading-list build opened all ten, one a step. */
export async function handOverExtension(dir: string, written: string[]): Promise<string> {
  const wanted = written.filter((file) => /\.(?:json|js|html|css)$/i.test(file) && !/^scripts[\\/]|package-lock\.json$/i.test(file));
  return asOnDisk(dir, wanted, 'scripts/check.mjs is what `npm run check` runs (Manifest V3, every named file present, no inline or remote code): it needs no opening.');
}

async function asOnDisk(dir: string, wanted: string[], after: string): Promise<string> {
  const blocks: string[] = [];
  let size = 0;
  for (const file of wanted) {
    const text = await fs.readFile(path.join(dir, file), 'utf8').catch(() => undefined);
    if (text === undefined || text.length >= 9_000 || size + text.length > 20_000) continue;
    size += text.length;
    blocks.push(`--- ${file.replace(/\\/g, '/')} ---\n${text.trimEnd()}`);
  }
  if (!blocks.length) return '';
  return ['The files you will change, as they are on disk now. They count as read: edit or rewrite them without opening them.', ...blocks, after].join('\n\n');
}

function deskOf(name: string, description: string, starter?: string, direction?: string, request?: string): DeskSection[] | undefined {
  // With the request, as the files were written: without it the result could name another family than the files have.
  const design = appDesign(name, description, starter, direction, request);
  return design ? deskFor(name, description, design.family.id, request) : undefined;
}

/** The <link>s for a scheme's fonts, after a preconnect. */
function designFonts(scheme: AppScheme): string {
  const uses = [
    { name: scheme.fonts.display, weights: [scheme.displayWeight] },
    { name: scheme.fonts.body, weights: [400, 500, 600] },
    { name: scheme.fonts.mono, weights: [400] },
    // The italic serif some headlines end in: only the looks that use it.
    ...(scheme.look === 'glass' || scheme.look === 'editorial' ? [{ name: scheme.fonts.serif, weights: [400], italics: [400] }] : []),
  ];
  const google = uses.some((u) => fontFamily(u.name)?.source === 'google');
  return `${google ? '<link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />' : ''}${fontLinkTags(uses)}`;
}

/** Where an app's design is, once composed, for the model: build with it, never restyle it by hand. */
function designSet(design: { family: AppFamily; scheme: AppScheme }, prefix: string): string {
  const { family, scheme } = design;
  return `Its design is set, in code: ${family.name}, for ${family.fits}, with this project's own palette, fonts (${scheme.fonts.display} for headings, ${scheme.fonts.body} for text, linked in ${prefix}index.html) and corners, all as tokens in ${prefix}src/index.css, written up in AGENTS.md. Build every screen with those tokens as Tailwind classes (bg-surface rounded-card shadow-card for cards, text-muted for quieter text, bg-accent text-on-accent for the one main action, text-accent-text for links, bg-accent-soft behind chips, chart-1 to chart-5 for chart series), never a raw colour or font, and do not restyle src/index.css. Compose screens from the building blocks in ${prefix}src/components/ui.tsx instead of writing those again.
${KIT_API}
 What makes it this family: ${family.signature.join('; ')}. Never: ${family.avoid.join(', ')}.`;
}

/** How the design direction becomes this project's look: the same three places in every React project. */
const DESIGN_STEP =
  "Make it look like the design direction in the task, not like this starter: its fonts in one Google Fonts <link> in index.html, its palette as the colours under @theme in src/index.css and as the kit tokens on :root there (--bg, --ink, --accent, --on-accent, --line, --muted), and its motion and surfaces through the kit below. Replace the starter's Layout and pages completely.";

/**
 * The kit's parts are in the reply, so its files need no reading; the starter files that do are read together. The pet
 * salon (28 Nov) read seven starter and kit files one step at a time right after this reply, about 10K tokens each.
 */
const KIT_LISTED =
  "The parts of src/components/ui.tsx and widgets.tsx are listed below with their props: there is no need to read those two files (sections.tsx's parts are the ones src/pages/Home.tsx uses). Read a starter file only to change it, and the ones you need together, in one reply.";

/** What the model is told once the project is set up: where things are and how to carry on. */
/**
 * How a designed page becomes the business's own. Rewritten whole, real pages lost their design: a bakery's hero came
 * back as div.hero-copy with its headline as a poster-sized .display (eleven lines, "Sourdo|ugh"), a clinic's figures
 * as .num and .lbl, which no stylesheet has ("15+Years Serving Families").
 */
const LANDING_WORDS = [
  "Make it this business's own by changing the words, not the markup: keep every section's tags and class names as they are (the section stylesheet styles exactly those; a class it does not have shows unstyled), and change the text inside them to the user's (their name, what they offer, how they speak). The hero headline is 3 to 8 words with one of them in <em>, and keeps its class; .display is for one short line.",
  'Every element marked data-fill holds a fact only the owner knows (a price, hours, an address, a quote, a figure, a client\'s name): put in what the user gave, or remove the element; never invent one, and never leave a placeholder showing. Most photo frames already hold a stock photo found for their note (credits in images/credits.txt; swap in the owner’s own when they send some); a frame still marked data-photo wants one: find it with find_image for its note and put <img src="…" alt="…"> inside that div.ph, in place of its panel and note (the div gives the photo its shape and size). check_page reports any starter word or empty frame left.',
  'Set no font sizes for headings: each section sizes its own, and the kit makes a long headline smaller so its words never break.',
].join(' ');

const withLeft = (plan: LandingPlan | undefined, left: string[] | undefined): LandingPlan | undefined => (plan && left?.length ? { ...plan, left } : plan);

export function nextSteps(kind: ProjectKind, folder: string, landing?: LandingPlan, chat?: { stack: ChatStack; shell: ShellInfo }, design?: { family: AppFamily; scheme: AppScheme }, desk?: DeskSection[]): string {
  const cd = folder === '.' ? '' : `${folder}/`;
  // A page written from the person's own words is done: one look in the browser, then the reply.
  if (landing?.words && (kind === 'static' || kind === 'react')) {
    const react = kind === 'react';
    return [
      `Ready in ${folder}: the ${KIND_NAMES[landing.kind] ?? 'business'} page is finished with the words you gave (${lookWords(landing)}). ${react ? `Its sections are components in ${cd}src/sections/, in order in src/pages/Home.tsx` : `All of it is in ${cd}index.html, colours and fonts in css/style.css`}.`,
      `There is nothing to write, restyle or rearrange. ${react ? `Run npm run build in ${folder}, start npm run dev with background=true, check_page its address once, plain` : `Check it once: check_page on ${cd}index.html, plain, with no script and no server (it opens the file itself)`}, fix only what that reports, and reply.`,
      ...(landing.left?.length ? [`Taken off because the person never gave them: ${landing.left.join(', ')}. Do not put them back anywhere.`] : []),
      'In the reply, ask for the real prices, phone, address and hours that are not on the page, and say the wording is a draft and the photos are stock ones to swap for their own.',
    ].join('\n');
  }
  switch (kind) {
    case 'chat':
      return chatNextSteps(chat?.stack ?? 'node', folder, chat?.shell ?? DEFAULT_SHELL);
    case 'extension':
      return extensionNextSteps(folder);
    case 'static':
      if (landing) {
        return [
          `Ready in ${folder}: a designed ${KIND_NAMES[landing.kind] ?? 'business'} page from the section library, nothing to install and no build: ${cd}index.html holds ${landing.sections.length} sections in order (${landing.sections.join(', ')}), styled by css/sections.css from the tokens in css/style.css (${lookWords(landing)}; its fonts are linked in index.html). css/kit.css and js/kit.js run the motion, the nav, the phone menu and the form.`,
          LANDING_WORDS,
          `Its signature, from the attributes on <body>: ${describeSignature(landing.signature)}. Keep those attributes; a section you add gets the signature by using the same pieces (div.ph frames, p.eyebrow labels, one <em> word in a heading, a.btn.btn-primary with <i>→</i>).`,
          ...lookKeeps(landing),
          `Keep the sections that fit the request, drop those that do not, and add one the brief needs by writing it in the same style. Restyle through the tokens in css/style.css (colours, fonts, radius), never by editing css/sections.css; put new rules below the tokens. Other section designs in the library: ${sectionCatalog()}.`,
          `Then check it with check_page on ${cd}index.html once, plain, with no script: a landing page has no app controls to drive, and the kit's nav, phone menu and form are already tested. Look at what it says about the layout at both widths, fix only what it reports, and finish.`,
          '',
          staticKitApi(),
          '',
          // Last, because after two steps a long result keeps only its start and end: these rules were in the middle and
          // went, and a bakery page then searched for photos it already had and re-checked the page in a loop.
          'Keep to this: change the words, the photos and the tokens in css/style.css, never css/sections.css. The frames already hold stock photos, so find_image only for a frame still marked data-photo. One plain check_page, then finish.',
        ].join('\n');
      }
      return [
        `Ready in ${folder}: a plain HTML, CSS and JavaScript site with the design kit, nothing to install and no build: ${cd}index.html (a starter nav and hero to replace), css/style.css (the site's tokens and styles), css/kit.css and js/kit.js (the kit).`,
        'Write the real sections into index.html in one write_file, and their styles into css/style.css in another. The kit already handles reveals, headline lines, the nav, the phone menu, image frames, the timeline and the form: write no script for them.',
        `Then check it with check_page on ${cd}index.html, once plain and once with a script that uses the main controls.`,
        '',
        "Make it look like the design direction in the task, not like this starter: its fonts in one Google Fonts <link> in index.html (a comment marks the place), its palette as the tokens on :root in css/style.css (--bg, --ink, --accent, --on-accent, --line, --muted), and its motion and surfaces through the kit below.",
        staticKitApi(),
      ].join('\n');
    case 'react':
      if (landing) {
        const components = landing.sections.map(componentName);
        return [
          `Ready in ${folder}: Vite + React + TypeScript, Tailwind CSS 4 and React Router, with a designed ${KIND_NAMES[landing.kind] ?? 'business'} site from the section library. Its ${components.length} sections are components, one file each in ${cd}src/sections/ (${components.join(', ')}): the nav and footer in src/components/Layout.tsx, the rest in order in src/pages/Home.tsx. They are styled by src/styles/sections.css from the tokens in src/index.css (${lookWords(landing)}; its fonts are linked in index.html), and the Layout calls startKit() from src/kit/attrs.js on every route, which runs the motion, the nav's phone menu, the form and headlines that fit from the data-k-* attributes.`,
          LANDING_WORDS,
          `Its signature, from the attributes on <body> in ${cd}index.html: ${describeSignature(landing.signature)}. Keep those attributes; a section you add gets the signature by using the same pieces (div.ph frames, p.eyebrow labels, one <em> word in a heading, a.btn.btn-primary with <i>→</i>).`,
          ...lookKeeps(landing),
          `Keep the sections that fit the request, drop those that do not (the file and its line in Home.tsx), and add one the brief needs as a new file in src/sections/, written in the same style. Restyle through the tokens in src/index.css (colours, fonts, radius), never by editing src/styles/sections.css. Other section designs in the library: ${sectionCatalog()}. Another page: its component in src/pages/ and a route in src/router.tsx.`,
          `Then: npm run build in ${folder}, start npm run dev with background=true, and check the running app with check_page and its address, once plain and once with a script that uses the main controls.`,
        ].join('\n');
      }
      if (desk && design) {
        return [
          `Ready in ${folder}: Vite + React + TypeScript, Tailwind CSS 4 (its theme under @theme in ${cd}src/index.css; no tailwind.config.js) and React Router, set up as a business tool: it opens on its work, in a frame laid out like the owner's reference desk.`,
          `The frame: ${cd}src/components/Layout.tsx (the name and the parts in ${['sidebar', 'rail'].includes(lastNav ?? design.family.nav) ? 'a light side panel that opens and closes' : 'a light bar across the top'}, a tab bar along the bottom on a phone; keep it), src/components/desk.tsx (PageHead, Panel, Action, and every kit part passed through: StatCard, Badge, Dialog, Icon...), src/data/app.ts (the parts: ${desk.map((s) => s.label).join(', ')}) and src/router.tsx (a route for each).`,
          `Each part has a starter page in src/pages/ (${desk.map((s) => `${s.page}.tsx`).join(', ')}): fill each one and keep its PageHead. ${lastRecipe ? `The first screen (Dashboard.tsx) is laid out as the ${lastRecipe.design} design is: ${lastRecipe.shape}. Keep its arrangement and parts, and give them the app's real figures (its Starter note names each one).` : `The first screen (Dashboard.tsx) is the ${lastDashboard?.layout.name ?? 'Ledger'} layout, chosen for this app (DESIGN.md says why): ${lastDashboard?.layout.shape ?? 'four figure tiles, then a wide panel beside a narrow one'}. Keep its arrangement and give it the app's real figures.`}`,
          // From tested templates, not by hand: the tuition app's model wrote a store and four pages, about 900 lines, and
          // spent 2 to 4 million tokens on its own type errors (28 Nov).
          `Records: for each kind the app keeps (${desk.slice(1).map((s) => s.label.toLowerCase()).join(', ')}…), call add_records FIRST with its fields and the page it fills (e.g. name "student", page "Students", currency "INR" for rupees): it writes the data (src/lib/<plural>.ts, kept in the browser) and the whole page (list, search, phone cards, add and edit form, delete after a confirm). Then change only what the app needs beyond that (a Mark paid button, the first screen's real figures with useRecords). No server, no sign-in; keep each page under about 250 lines.`,
          `Then: npx tsc -b in ${folder} while working (in this project tsc --noEmit checks nothing), npm run build once at the end, start npm run dev with background=true, and check the running app with check_page and its address.`,
          KIT_LISTED,
          '',
          designSet(design, ''),
          kitApi(TSX_KIT),
          '',
          'Keep to this: no landing page, hero or footer; every page in this frame, built from desk.tsx and the kit; never a second palette, frame or design system beside them.',
        ].join('\n');
      }
      return [
        `Ready in ${folder}: Vite + React + TypeScript, Tailwind CSS 4 (configured: theme colours and fonts go under @theme in ${cd}src/index.css; there is no tailwind.config.js), and React Router.`,
        `Structure: ${cd}src/router.tsx (every route), src/components/Layout.tsx (header, navigation, footer), src/pages/ (one component per page; Home and NotFound are starters to replace), src/data/site.ts (name, description, navigation), and add src/hooks/ and src/lib/ as needed.`,
        'Now write the real pages and components for the request, replacing the starter content. Add a page: its component in src/pages/, a route in src/router.tsx, a link in src/data/site.ts.',
        // The landing path keeps records too (a salon's bookings and services): from tested templates, not by hand (the
        // pet salon, 28 Nov, wrote its bookings store and page itself and spent 2M tokens).
        "Records (bookings, services, customers… anything to add, change or list): call add_records FIRST for each kind, with its fields and the page it fills (e.g. name \"booking\", page \"Bookings\", currency \"INR\"): it writes the data, kept in the browser, and the whole page (bookings by day and time, people with initials, services as cards with the price, or a table), with add, edit and delete after a confirm. Then add its route and a link, and change only what the app needs beyond that.",
        `Then: npm run build in ${folder}, start npm run dev with background=true, and check the running app with check_page and its address.`,
        ...(design ? [KIT_LISTED] : []),
        '',
        design ? designSet(design, '') : DESIGN_STEP,
        kitApi(TSX_KIT),
      ].join('\n');
    case 'fullstack':
      return [
        `Ready in ${folder}: client/ (Vite + React + TypeScript, Tailwind CSS 4, React Router; /api is proxied to the server) and server/ (Express + TypeScript + zod + Mongoose). The root "npm run dev" starts both.`,
        `Server: ${cd}server/src/app.ts mounts routers (add each kind of record with add_resource, which writes src/models/<name>.ts, src/routes/<plural>.ts behind sign-in, the shared types and the client page; by hand, the same files), src/middleware/errors.ts has HttpError and the one error handler, src/middleware/validate.ts has idParam(req) for a record's :id in the path (Express 5 types path parameters string | string[], so never destructure req.params), and a record goes out through a plain function like publicUser in src/models/user.ts (id: String(doc._id)), never a toJSON transform (Mongoose's types refuse ret.id = … and delete ret._id), validateBody(schema) and fields (fields.date takes what a date input sends, fields.number what a number input sends: build every schema from them), src/seed.ts has seedIfEmpty for realistic first records, src/config.ts checks the environment. With no MONGODB_URI it starts a development MongoDB itself: the first start downloads it once for the computer (about 800 MB on Windows, a few minutes), so start the server in the background and wait for "API listening" with the process tool; never restart it while it says Downloading. That database keeps its data in server/.data across restarts and has a demo account, demo@example.com / Demo-pass-123: sign in with it in check_page scripts, and give it to the user when they ask how to try the app. Never add a route that creates users or a password written in the code.`,
        `server/ is Node ESM (module NodeNext): every relative import in server/src ends in .js, as the starter's do (import { Note } from '../models/note.js'); without it the server build fails with TS2835 and node cannot start it. src/seed.ts adds the app's own records only, inside the running server after it connects (src/index.ts calls seedIfEmpty): it never connects or disconnects, and never creates users (the demo account is already made; a User stores passwordHash, never password). Its records use the model's field names exactly: notes seeded with userId where the model has owner stopped a real server at its first start. diagnose starts the server on a fresh database and reports a seed that fails.`,
        `Client: ${cd}client/src/lib/api.ts calls the API with paths after /api (api.get('/tasks'), api.post('/tasks', body), api.patch, api.delete), pages in client/src/pages/ with routes in client/src/router.tsx; ${landing ? 'GET /api/health says whether the API and database answer.' : 'Home shows whether the API and database answer.'}`,
        ...(landing
          ? [
              `Its home page is a designed ${KIND_NAMES[landing.kind] ?? 'business'} page from the section library: ${landing.sections.length} sections, one component each in ${cd}client/src/sections/, in order in client/src/pages/Home.tsx, with the site's nav (Sign in added) and footer in client/src/components/SiteLayout.tsx; the account pages (/login, /signup, /dashboard) keep client/src/components/Layout.tsx. Styled by client/src/styles/sections.css from the tokens in client/src/index.css (${lookWords(landing)}).`,
              LANDING_WORDS,
              `Its signature, from the attributes on <body> in ${cd}client/index.html: ${describeSignature(landing.signature)}. The app's own screens use the same tokens through Tailwind (bg-accent with text-on-accent for buttons, text-accent-text for words in the accent, text-ink, font-heading).`,
            ]
          : []),
        "Each caller reads exactly what its route sends, and the build checks it: every record and every answer has a type in server/src/shared/api.ts (the client imports them from client/src/shared/api.ts, which passes them on: add types on the server, never copy them into the client). A route ends res.json({ data: habits } satisfies ListAnswer<Habit>) and its caller reads (await api<ListAnswer<Habit>>('/habits')).data; never api<Habit[]> for an answer that is { data }, which compiled and then crashed a page after sign-in with \"habits.map is not a function\".",
        AUTH_NEXT,
        `Then: npm run typecheck in server/, npm run build in client/, start the root npm run dev with background=true, fetch_url http://localhost:4000/api/health, create the main record through the API with curl -X POST (fetch_url only sends GET), its body exactly as the form sends it (dates as a date input gives them), and read it back. Last, check_page the client with a script that signs up or in and does the app's main action through the screens, finishing only when the new item shows.`,
        '',
        design ? designSet(design, 'client/') : DESIGN_STEP.replace(/src\//g, 'client/src/').replace('index.html', 'client/index.html'),
        kitApi(TSX_KIT).replace(/src\/kit/g, 'client/src/kit').replace(/src\/(main|index)/g, 'client/src/$1'),
      ].join('\n');
    case 'next':
      return [
        `Ready in ${folder}: Next.js (App Router, TypeScript, Tailwind CSS, ESLint, src/ directory, import alias @/*).`,
        `Pages are folders with page.tsx under ${cd}src/app/, the shared frame is src/app/layout.tsx (set metadata there and per page), API routes are src/app/api/<name>/route.ts. Server Components by default; "use client" only on interactive parts.`,
        `Then: npm run build in ${folder}, start npm run dev with background=true, and check it with check_page and its address.`,
      ].join('\n');
  }
}

/** A failure that is the connection's, not the project's: npm's own codes when the registry cannot be reached. */
const NETWORK = /\b(?:EAI_AGAIN|ENOTFOUND|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENETUNREACH|EHOSTUNREACH)\b|\bnetwork (?:request|connectivity)\b/i;

/**
 * Whether npm goes to its public registry by itself: no proxy and no other registry set (in the environment or an
 * .npmrc), so asking registry.npmjs.org whether it answers says whether an install can go on.
 */
async function directRegistry(cwd: string): Promise<boolean> {
  const env = process.env;
  if (env.HTTPS_PROXY || env.HTTP_PROXY || env.https_proxy || env.http_proxy || env.npm_config_proxy || env.npm_config_https_proxy || env.npm_config_registry) return false;
  for (const rc of [path.join(cwd, '.npmrc'), path.join(path.dirname(cwd), '.npmrc'), path.join(env.USERPROFILE ?? env.HOME ?? '', '.npmrc')]) {
    const text = await fs.readFile(rc, 'utf8').catch(() => '');
    if (/^\s*(?:registry|proxy|https-proxy|@[\w-]+:registry)\s*=/im.test(text)) return false;
  }
  return true;
}

async function registryAnswers(): Promise<boolean> {
  try {
    await fetch('https://registry.npmjs.org/', { method: 'HEAD', signal: AbortSignal.timeout(5_000) });
    return true;
  } catch {
    return false;
  }
}

/**
 * Stops an install when the registry has not answered for about a minute. npm waits up to five minutes on each
 * request with no connection, so a real setup sat at "Install the server packages" for ten minutes, saying nothing,
 * after the internet dropped. Asked only once the step has run a minute; a slow install that still reaches the
 * registry goes on.
 */
function watchRegistry(stop: AbortController, offline: () => void): () => void {
  let misses = 0;
  let timer: NodeJS.Timeout;
  const probe = async () => {
    misses = (await registryAnswers()) ? 0 : misses + 1;
    if (misses >= 4) {
      offline();
      stop.abort();
      return;
    }
    timer = setTimeout(probe, 15_000);
  };
  timer = setTimeout(probe, 60_000);
  return () => clearTimeout(timer);
}

/** A step that did not finish; `offline` when the connection dropped, not the step. */
type Stopped = Step & { offline?: boolean };

export async function runSteps(shell: ShellInfo, steps: Step[], ctx: Pick<ToolContext, 'signal' | 'onOutput'>, log: string[]): Promise<Stopped | undefined> {
  for (const step of steps) {
    ctx.onOutput?.(`\n▸ ${step.label}: ${step.command}\n`);
    const watch = /^\s*(?:npm\s+(?:install|i|ci|add)\b|npx\s)/.test(step.command) && (await directRegistry(step.cwd)) ? new AbortController() : undefined;
    let dropped = false;
    const unwatch = watch ? watchRegistry(watch, () => (dropped = true)) : undefined;
    const signal = watch ? AbortSignal.any([ctx.signal, watch.signal]) : ctx.signal;
    const run = await execShell(shell, step.command, step.cwd, INSTALL_MS, { signal, onOutput: ctx.onOutput });
    unwatch?.();
    const ok = run.startError === undefined && run.exit === 0;
    const offline = dropped || (!ok && !run.interrupted && NETWORK.test(run.output));
    const why = offline ? 'the internet connection dropped' : run.startError ?? (run.timedOut ? 'timed out' : run.interrupted ? 'stopped' : `exit ${run.exit}`);
    log.push(`${ok ? '✓' : '✗'} ${step.label} (${step.command})${ok ? '' : `: ${why}\n${truncateMiddle(run.output, 3_000, 0.3)}`}`);
    if (offline) return { ...step, offline: true };
    if (run.interrupted) return step;
    if (!ok && !step.optional) return step;
  }
  return undefined;
}

/** What to tell the agent when the connection dropped mid-setup: nothing is wrong, and the steps left, to run when it is back. */
export function offlineReport(failed: Step, steps: Step[], root: string, folder: string): string {
  const from = Math.max(0, steps.findIndex((step) => step.command === failed.command && step.cwd === failed.cwd));
  const rest = steps.slice(from).map((step) => {
    const where = path.relative(root, step.cwd).replace(/\\/g, '/');
    return `- ${where ? `cd ${where} && ` : ''}${step.command}`;
  });
  return [
    `The setup of ${folder} stopped at "${failed.label}": the internet connection dropped (npm could not reach its registry), so it stopped instead of waiting. Nothing is wrong with the project, and what is set up so far stays.`,
    'Tell the user the connection dropped and that the setup goes on when it is back. Then run what is left, in order, with run_command (do not run create_project again, and do not set it up by hand):',
    ...rest,
  ].join('\n');
}

export function createProjectTool(shell: ShellInfo): Tool<Args> {
  return {
    name: 'create_project',
    description:
      'Set up a new project in one step instead of by hand: static (HTML, CSS, JS and the design kit; instant), react (Vite, React, TypeScript, Tailwind 4, React Router, the kit; shop billing with stock, monthly fees and appointment bookings come out as finished apps), fullstack (that client plus an Express, zod and MongoDB API with sign-in), next (Next.js, Tailwind), chat (an AI chatbot app with a server-side key, streaming and tests), extension (a Chrome / Edge browser extension in Manifest V3: popup, options, service worker, a script run on the page clicked, and a check; no build). A business site starts as a finished page for what it is. npm kinds take one to four minutes.',
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: KINDS, description: 'static, react, fullstack, next, chat or extension' },
        folder: { type: 'string', description: 'New folder, e.g. "gym-tracker"; "." for the workspace itself (an empty workspace is always used itself)' },
        name: { type: 'string', description: 'The name people see, e.g. "Gym Tracker"' },
        description: { type: 'string', description: 'What it is and for whom, one sentence ("A neighbourhood bakery with sourdough and coffee"); it picks the page a business site starts as' },
        starter: {
          type: 'string',
          enum: ['portfolio'],
          description: 'react only: a finished personal portfolio; then you fill only src/data/site.ts',
        },
        direction: { type: 'string', description: `The design direction id: ${Object.keys(LOOKS).join(', ')}` },
        words: {
          type: 'object',
          description: "static or react business site: its words, and the page comes out finished, with no editing after. Give only facts the user gave (never a made-up price, phone or address); what is left out is left off the page.",
          properties: {
            headline: { type: 'string', description: '3-8 words, one in *stars*' },
            eyebrow: { type: 'string' },
            intro: { type: 'string', description: 'One or two sentences' },
            offers: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, text: { type: 'string' }, price: { type: 'string' } }, required: ['name'] } },
            highlights: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, text: { type: 'string' } }, required: ['title'] } },
            about: { type: 'string' },
            address: { type: 'string' },
            hours: { type: 'string' },
            phone: { type: 'string' },
            email: { type: 'string' },
            cta: { type: 'string', description: 'Main button' },
          },
        },
        stack: { type: 'string', enum: ['python', 'node'], description: 'chat only: python (FastAPI) if they ask for Python, else node' },
      },
      required: ['kind', 'folder'],
    },
    kind: 'exec',
    normalize(args) {
      const kind = String(args.kind ?? '').toLowerCase().replace(/[^a-z]/g, '');
      const aliases: Record<string, ProjectKind> = { vite: 'react', reactvite: 'react', mern: 'fullstack', fullstackapp: 'fullstack', nextjs: 'next', html: 'static', plain: 'static', plainhtml: 'static', statichtml: 'static', website: 'static', chatbot: 'chat', chatapp: 'chat', aichat: 'chat', aichatbot: 'chat', bot: 'chat', chromeextension: 'extension', browserextension: 'extension', webextension: 'extension', edgeextension: 'extension', addon: 'extension' };
      const starter = /portfolio|resume|cv|personal/i.test(String(args.starter ?? '')) ? 'portfolio' : undefined;
      const wanted = String(args.direction ?? '').toLowerCase().trim();
      // The id, or the name the brief gives it ("Editorial index, light").
      const direction = DIRECTIONS.find((d) => d.id === wanted || d.name.toLowerCase() === wanted)?.id ?? (wanted || undefined);
      const stack: ChatStack = /py|flask|fastapi|django/i.test(String(args.stack ?? '')) ? 'python' : 'node';
      const words = cleanWords(args.words);
      return { ...args, kind: aliases[kind] ?? kind, starter, direction, stack, words };
    },
    label: (args) =>
      args.starter === 'portfolio' && args.kind === 'react'
        ? `Set up a designed portfolio in ${args.folder}`
        : args.kind === 'chat'
          ? `Set up an AI chat app (${args.stack === 'python' ? 'Python' : 'Node'}) in ${args.folder}`
          : args.kind === 'extension'
            ? `Set up a browser extension in ${args.folder}`
          : `Set up a ${args.kind === 'fullstack' ? 'full-stack' : args.kind === 'next' ? 'Next.js' : args.kind === 'static' ? 'plain HTML' : 'React'} project in ${args.folder}`,
    paths: (args, workspace) => [workspace.resolve(args.folder)],
    command: (args) => {
      if (!KINDS.includes(args.kind)) return 'create_project';
      const { create, install } = stepsFor(args.kind, args.folder, '.', args.folder, { stack: args.stack ?? 'node', shell });
      return [...create, ...install].map((step) => step.command).join(' && ') || `create_project ${args.kind}`;
    },
    async prepare(args, ctx) {
      if (!KINDS.includes(args.kind)) return toolError(`kind must be one of ${KINDS.join(', ')}.`);
      // An app that keeps records, set up as a plain page: it gets none of the kit, the app frame or their checks. The
      // tuition release check (22 Nov) did, and spent 3.4M tokens hand-writing students and fees in one app.js. Said
      // once; a person who asked for plain HTML gets it when the call comes again.
      // A menu ordered from at the table keeps an order, but in the browser for one visit, and is sent on: a page, not
      // records (17 Dec: the café's "add items to an order" was refused as plain HTML and became a React app).
      const tool = args.kind === 'static' ? toolKind(`${args.name ?? ''}. ${args.description ?? ''} ${ctx.request ?? ''}`) : undefined;
      if (args.kind === 'static' && !tool && plainForRecords(ctx.request)) return toolError(`Not set up: ${plainRefusal(ctx.request)}`);
      // A chatbot whose users sign in: the chat starter has no users or database, so it is the full-stack one with the
      // chat written on it (chat-kit.ts).
      const accounts = ['chat', 'fullstack', 'react'].includes(args.kind) && wantsChatAccounts(ctx.request ?? '');
      if (accounts) args = { ...args, kind: 'fullstack', starter: undefined };
      const workspace = ctx.workspace;
      const entries = await fs.readdir(workspace.root).catch(() => ['?']);
      // An empty folder opened for the work is where the project goes, whatever name the model gives it: on 15 Nov the
      // owner's brief ("I cloned the repo and have VS Code open") got 1-gram-jewelry/ inside it, so the repo root that
      // Vercel deploys had no app, and every check run at the root found no package.json.
      const redirected = meansWorkspace(args.folder, workspace.root, entries) || emptyWorkspace(entries);
      const dir = workspace.resolve(redirected ? '.' : args.folder.trim() || '.');
      if (!workspace.isInside(dir) && dir !== workspace.root) return toolError(`${args.folder} is outside the project folder.`);
      const inRoot = path.resolve(dir) === path.resolve(workspace.root);
      const folder = inRoot ? '.' : path.relative(workspace.root, dir).replace(/\\/g, '/');
      if (!inRoot && !/^[a-z0-9][a-z0-9._-]*$/.test(path.basename(dir))) {
        return toolError(`Use a folder name in lowercase letters, numbers and hyphens (npm requires it), e.g. "${packageName(path.basename(dir))}".`);
      }
      const problem = await folderProblem(dir, folder === '.' ? 'The workspace' : folder);
      if (problem) return toolError(problem);
      const name = args.name?.trim() || path.basename(dir).replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      const description = args.description?.trim() || `${name}.`;
      // The same test writeFiles makes, so what is said matches what was written.
      const pageTool = args.kind === 'static' ? toolKind(`${name}. ${description} ${ctx.request ?? ''}`) : undefined;
      // A request that keeps repeating (a shop's billing, monthly fees, bookings) gets the finished app from tested
      // files, not a bare template to fill.
      const wanted = (args.kind === 'react' || args.kind === 'fullstack') && !args.starter && !accounts ? pickKit(ctx.request ?? '') : undefined;
      // Asked for with sign-in (or set up as full-stack), the kit comes with accounts: its screens in client/ on the
      // full-stack starter's server, each account's desk saved there (16 Dec: the jewellery shop "with sign-in" took the
      // bare full-stack starter and was still writing screens after 45 minutes).
      const deskAccounts = !!wanted && (args.kind === 'fullstack' || wantsSignIn(ctx.request ?? ''));
      // The scaffolders refuse a folder with any file in it, so in the workspace itself they work in a new folder, moved up after.
      const staged = !wanted && inRoot && args.kind !== 'fullstack' && args.kind !== 'static' && args.kind !== 'chat' && args.kind !== 'extension';
      const chat = { stack: args.stack ?? 'node', shell };
      const steps: { create: Step[]; install: Step[] } = wanted
        ? { create: [], install: deskAccounts ? [{ label: 'Install the app\'s packages', command: 'npm install', cwd: path.join(dir, 'client') }, ...serverInstalls(dir)] : [{ label: 'Install', command: 'npm install', cwd: dir }] }
        : stepsFor(args.kind, dir, staged ? dir : path.dirname(dir), staged ? STAGING : path.basename(dir), chat);
      return {
        preview: { type: 'command', command: [...steps.create, ...steps.install].map((step) => step.command).join('\n'), output: '', exitCode: null },
        run: async (): Promise<ToolResult> => {
          const log: string[] = [];
          const written: string[] = [];
          await fs.mkdir(wanted || args.kind === 'fullstack' || args.kind === 'static' || args.kind === 'chat' || args.kind === 'extension' ? dir : path.dirname(dir), { recursive: true });
          // Only the facts the person gave go on the page, whatever the model filled in.
          const grounded = args.words && ctx.said !== undefined ? groundWords(args.words, `${ctx.said}\n${await ownNotes(workspace.root)}`, description) : undefined;
          const words = grounded?.words ?? args.words;
          let failed = await runSteps(shell, steps.create, ctx, log);
          let kit: AppKit | undefined;
          if (!failed) {
            if (staged) await unstage(dir, name);
            if (wanted) {
              kit = buildKit(wanted, { name, packageName: packageName(name), description, request: ctx.request ?? '', favicon: FAVICON(name), accounts: deskAccounts });
              for (const [relative, content] of Object.entries(deskAccounts ? { ...kit.files, ...deskServerFiles(name) } : kit.files)) {
                await fs.mkdir(path.dirname(path.join(dir, relative)), { recursive: true });
                await fs.writeFile(path.join(dir, relative), content, 'utf8');
                written.push(relative);
              }
              rememberDesign('upgrade', name, kit.themeId);
              designGiven(workspace.root);
            } else {
              await writeFiles(args.kind, dir, name, description, args.starter, args.direction, chat.stack, ctx.request, words, accounts).then((files) => written.push(...files));
              if (accounts) {
                const all = new Set([...written, ...(await writeChatAccounts(dir, name, description, ctx.request ?? ''))]);
                written.splice(0, written.length, ...all);
                for (const file of written.filter((f) => /^client\/src\/pages\/(?:Home|Dashboard)\.tsx$/.test(f))) written.splice(written.indexOf(file), 1);
              }
            }
            failed = await runSteps(shell, steps.install, ctx, log);
          }
          if (failed?.offline) {
            return {
              content: `${offlineReport(failed, [...steps.create, ...steps.install], workspace.root, folder)}\n\nSteps:\n${log.join('\n')}`,
              isError: true,
              summary: 'stopped: the connection dropped',
              display: { type: 'command', command: failed.command, output: log.join('\n').slice(-4000), exitCode: 1 },
            };
          }
          if (failed) {
            return {
              content: `The setup stopped at "${failed.label}".\n${log.join('\n')}\nFix what the output says (or set the project up by hand with run_command), then carry on.`,
              isError: true,
              summary: `stopped at: ${failed.label}`,
              display: { type: 'command', command: failed.command, output: log.join('\n').slice(-4000), exitCode: 1 },
            };
          }
          const checks = wanted
            ? deskAccounts
              ? [{ label: 'Tests', command: 'npm test', cwd: path.join(dir, 'client') }, ...checksFor('fullstack', dir)]
              : [{ label: 'Tests', command: 'npm test', cwd: dir }, ...checksFor('react', dir)]
            : accounts
              ? [...checksFor('fullstack', dir), { label: 'Tests', command: 'npm test', cwd: path.join(dir, 'server') }]
              : checksFor(args.kind, dir, chat);
          const broken = await runSteps(shell, checks, ctx, log);
          // The starter is the editor's, written a moment ago and meant to be replaced: the model may write over it
          // without reading each file first. A real task sent five such writes in its first reply and was refused all five.
          for (const file of written) {
            const abs = workspace.resolve(path.join(dir, file));
            const st = await workspace.stat(abs).catch(() => null);
            if (st) ctx.files.markRead(abs, st.mtimeMs);
            // The kit's screens and rules are tested; config.js holds the settings and is there to be changed.
            const content = kit?.files[file];
            if (content && /^(?:client\/)?src\/desk\/.*\.jsx?$/.test(file) && !/config\.js$|\.test\./.test(file)) ctx.files.markTested?.(abs, content);
            // The tool kit is read for its parts, not changed.
            if (pageTool && (file === 'css/tool.css' || file === 'js/tool.js')) ctx.files.markTested?.(abs, file.endsWith('.css') ? TOOL_CSS : TOOL_JS);
          }
          const report = [
            // Said first, because the call and its label still read "in portfolio": the model then cd'd into a folder that is not there.
            // A call for "." asked for this folder, so there is nothing to explain (16 Dec: it read "there is no ./").
            ...(redirected && !/^\.?[\\/]*$/.test(args.folder.trim())
              ? [
                  (() => {
                    // The name the model asked for, which it then tried to cd into (15 Nov: "cd 1-dash-gram && npm install" failed).
                    const asked = args.folder.trim().replace(/^\.[\\/]/, '').replace(/[\\/]+$/, '') || path.basename(workspace.root);
                    return `Set up in the workspace itself (the empty folder ${path.basename(workspace.root)} that is open), not in a new ${asked}/ folder: there is no ${asked}/. Every path and command starts here, with no cd.`;
                  })(),
                ]
              : !inRoot && args.starter === 'portfolio' && args.kind === 'react'
                ? [`Set up in ${folder}/: the paths below are inside it, so run commands there (cd ${folder}).`]
                : []),
            broken
              ? `The project is set up in ${folder}, but "${broken.label}" fails; fix it first.`
              : args.starter === 'portfolio' && args.kind === 'react'
                ? `${PORTFOLIO_NEXT}\n\n${kitApi(TSX_KIT)}\n\n${PORTFOLIO_KEEP}`
                : kit
                  ? kit.words(folder)
                  : accounts
                    ? chatKitWords(folder)
                    : pageTool
                      ? toolNextSteps(pageTool, folder, toolDirection(name, args.direction))
                      : nextSteps(
                      args.kind,
                      folder,
                      args.kind === 'static' || args.kind === 'react' || args.kind === 'fullstack' ? withLeft(landingPlan(name, description, args.starter, args.direction, ctx.request, words), grounded?.left) : undefined,
                      chat,
                      args.kind === 'react' || args.kind === 'fullstack' ? appDesign(name, description, args.starter, args.direction, ctx.request) : undefined,
                      args.kind === 'react' ? deskOf(name, description, args.starter, args.direction, ctx.request) : undefined,
                  ),
            '',
            'Steps:',
            ...log,
            written.length ? `Files written by the editor: ${written.join(', ')}` : '',
          ]
            .filter((line) => line !== '')
            .join('\n');
          const desk = !broken && !kit && args.kind === 'react' ? deskOf(name, description, args.starter, args.direction, ctx.request) : undefined;
          const shown = desk ? await handOver(dir, desk) : !broken && args.kind === 'extension' ? await handOverExtension(dir, written) : '';
          // The files it wrote, listed with the task's changes (the 9 Nov audit found the end card empty after a setup).
          const files: WrittenFile[] = [];
          for (const relative of written.slice(0, 200)) {
            const after = await fs.readFile(path.join(dir, relative), 'utf8').catch(() => undefined);
            if (after !== undefined && after.length <= 200_000 && !after.includes('\u0000')) files.push({ path: folder === '.' ? relative : `${folder}/${relative}`, before: null, after });
          }
          return {
            content: shown ? `${report}\n\n${shown}` : report,
            isError: !!broken,
            summary: broken ? `set up, ${broken.label} fails` : args.kind === 'static' ? 'set up' : args.kind === 'chat' ? 'set up, tests pass' : args.kind === 'extension' ? 'set up, checks out' : 'set up, builds',
            display: { type: 'command', command: `create_project ${args.kind} ${folder}`, output: log.join('\n').slice(-4000), exitCode: broken ? 1 : 0 },
            written: files,
            // Said once here, so neither the gates nor the model run them again (16 Dec: the chatbot was sent back three
            // times for checks this call had already passed).
            ...(broken ? {} : { ran: checks.map((check) => check.command), finished: !!kit || accounts }),
          };
        },
      };
    },
  };
}
