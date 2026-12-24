import { upgradeDesign, UPGRADE_CLASSES } from '../design/upgradeStyles';
import { toolError, type Tool, type WrittenFile } from '../tools/types';
import { designGiven } from '../tools/write';
import { displayPath, type Workspace } from '../workspace/types';

/**
 * add_design: an app that already exists and has no design of its own gets one in a single step (14 Dec 2026). Asked to
 * upgrade a shop app, the agent wrote 1,281 lines of CSS by hand for 4M tokens and hid its own menu on a laptop.
 */

/** A web app whose styling is bare. Paths are from the workspace root, with forward slashes. */
export interface BareApp {
  /** '' for the workspace itself. */
  folder: string;
  name: string;
  /** Plain HTML, or a React (or Preact) app with an entry file. */
  kind: 'html' | 'react';
  /** The page or entry file the stylesheet is linked from. */
  entry: string;
  /** The stylesheet to write: the one already linked, else a new one. */
  stylesheet: string;
  /** The stylesheet is new: the entry needs a line for it. */
  link: boolean;
}

/** More CSS than this is a design of the person's own, to keep and extend. */
const BARE_BYTES = 5_000;
const HAS_A_DESIGN = /^(?:tailwindcss|@tailwindcss\/.+|@mui\/.+|antd|@chakra-ui\/.+|@mantine\/.+|bootstrap|react-bootstrap|styled-components|@emotion\/.+|@radix-ui\/themes|@shadcn\/.+|daisyui|primereact|next)$/;
const SKIPPED = new Set(['node_modules', 'dist', 'build', 'out', '.git', '.vite', 'coverage', '.freeagentcoder']);
const ENTRIES = ['src/main.jsx', 'src/main.tsx', 'src/main.js', 'src/main.ts', 'src/index.jsx', 'src/index.tsx', 'src/index.js'];

const read = (ws: Workspace, file: string): Promise<string | undefined> => ws.readFile(ws.resolve(file)).catch(() => undefined);
const list = (ws: Workspace, dir: string) => ws.listDir(ws.resolve(dir || '.')).catch(() => []);
const join = (...parts: string[]) => parts.filter(Boolean).join('/');

/** `target` as a file in `from`'s folder names it: "./styles.css", "../a.css". Undefined for a package or a web address. */
function resolveFrom(from: string, target: string): string | undefined {
  if (/^[a-z]+:|^\/\//i.test(target)) return undefined;
  const parts = target.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const part of target.split(/[?#]/)[0]!.split('/')) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  return parts.join('/');
}

/** The bytes of every stylesheet under a folder, stopping once there is plainly a design. */
async function cssBytes(ws: Workspace, dir: string, depth = 0): Promise<number> {
  let total = 0;
  for (const entry of await list(ws, dir)) {
    const file = join(dir, entry.name);
    if (entry.type === 'dir') {
      if (depth < 4 && !entry.symlink && !SKIPPED.has(entry.name)) total += await cssBytes(ws, file, depth + 1);
    } else if (/\.(?:css|scss|sass|less)$/i.test(entry.name)) {
      total += (await ws.stat(ws.resolve(file)))?.size ?? 0;
    }
    if (total > BARE_BYTES) break;
  }
  return total;
}

async function appIn(ws: Workspace, folder: string): Promise<BareApp | undefined> {
  const manifest = await read(ws, join(folder, 'package.json'));
  const html = await read(ws, join(folder, 'index.html'));
  let pkg: { name?: string; dependencies?: Record<string, string>; devDependencies?: Record<string, string> } = {};
  try {
    pkg = manifest ? JSON.parse(manifest) : {};
  } catch {
    return undefined;
  }
  const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
  if (deps.some((name) => HAS_A_DESIGN.test(name))) return undefined;
  const react = deps.includes('react') || deps.includes('preact');
  if (!react && (manifest || !html)) return undefined;
  const styles = (await cssBytes(ws, folder)) + [...(html ?? '').matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].reduce((n, m) => n + m[1]!.length, 0);
  if (styles > BARE_BYTES) return undefined;
  const name = pkg.name || /<title>([^<]*)<\/title>/i.exec(html ?? '')?.[1] || folder || 'app';

  if (react) {
    let entry: string | undefined;
    for (const candidate of ENTRIES) {
      if ((await read(ws, join(folder, candidate))) !== undefined) {
        entry = join(folder, candidate);
        break;
      }
    }
    if (!entry) return undefined;
    // The stylesheet the entry imports, else the one the App it draws imports.
    for (const file of [entry, join(folder, 'src/App.jsx'), join(folder, 'src/App.tsx')]) {
      const target = /^\s*import\s+['"](\.[^'"]+\.css)['"]/m.exec((await read(ws, file)) ?? '')?.[1];
      const stylesheet = target && resolveFrom(file, target);
      if (stylesheet && (await read(ws, stylesheet)) !== undefined) return { folder, name, kind: 'react', entry, stylesheet, link: false };
    }
    return { folder, name, kind: 'react', entry, stylesheet: join(folder, 'src/design.css'), link: true };
  }

  const entry = join(folder, 'index.html');
  for (const tag of (html ?? '').matchAll(/<link\b[^>]*>/gi)) {
    if (!/rel\s*=\s*["']?stylesheet/i.test(tag[0])) continue;
    const href = /href\s*=\s*["']([^"']+)["']/i.exec(tag[0])?.[1];
    const stylesheet = href && resolveFrom(entry, href);
    if (stylesheet && (await read(ws, stylesheet)) !== undefined) return { folder, name, kind: 'html', entry, stylesheet, link: false };
  }
  return { folder, name, kind: 'html', entry, stylesheet: join(folder, 'design.css'), link: true };
}

/** The web app with bare styling in the workspace (or one folder down), when there is exactly one to dress. */
export async function bareWebApp(ws: Workspace, folder?: string): Promise<BareApp | undefined> {
  if (folder !== undefined) {
    const asked = ws.relative(ws.resolve(folder || '.'));
    return appIn(ws, asked);
  }
  // The workspace itself is the app when it has a page or a manifest of its own.
  if ((await read(ws, 'package.json')) !== undefined || (await read(ws, 'index.html')) !== undefined) return appIn(ws, '');
  const found: BareApp[] = [];
  for (const entry of await list(ws, '')) {
    if (entry.type !== 'dir' || entry.symlink || SKIPPED.has(entry.name) || entry.name.startsWith('.')) continue;
    const app = await appIn(ws, entry.name);
    if (app) found.push(app);
    if (found.length > 1) return undefined;
  }
  return found[0];
}

/** The entry with the line that brings the new stylesheet in. */
function linked(app: BareApp, text: string): string {
  if (app.kind === 'html') {
    const tag = '<link rel="stylesheet" href="design.css">';
    return /<\/head>/i.test(text) ? text.replace(/<\/head>/i, `  ${tag}\n</head>`) : `${tag}\n${text}`;
  }
  const line = "import './design.css';";
  const imports = [...text.matchAll(/^import\s[^\n]*$/gm)];
  const last = imports[imports.length - 1];
  if (!last) return `${line}\n${text}`;
  const at = last.index + last[0].length;
  return `${text.slice(0, at)}\n${line}${text.slice(at)}`;
}

export const addDesignTool: Tool<{ folder?: string }> = {
  name: 'add_design',
  description:
    "Give an app that already exists, and whose styling is bare, a finished design in one step: writes its stylesheet (a designer's fonts and colours, or the colour asked for; every element styled; a side menu that becomes a tab bar on a phone) and lists the classes to use. Call it once, before building screens.",
  parameters: {
    type: 'object',
    properties: { folder: { type: 'string', description: "The app's folder, when it is not the workspace itself" } },
  },
  kind: 'write',
  label: () => 'Give the app a design',
  async prepare(args, ctx) {
    const ws = ctx.workspace;
    const app = await bareWebApp(ws, args.folder || undefined);
    if (!app) return toolError('Not added: add_design is for a web app (React or plain HTML) with bare styling. This one has a design of its own, or is not such an app: keep its styles and extend them.');
    return {
      run: async () => {
        const design = upgradeDesign(ctx.request ?? '', app.name);
        const written: WrittenFile[] = [];
        const put = async (file: string, content: string) => {
          const abs = ws.resolve(file);
          const was = await ws.readFile(abs).catch(() => null);
          ctx.checkpoints.record(abs, was);
          await ws.writeFile(abs, content);
          written.push({ path: displayPath(ws, abs), before: was, after: content });
        };
        await put(app.stylesheet, design.css);
        designGiven(ws.root);
        if (app.link) await put(app.entry, linked(app, (await read(ws, app.entry)) ?? ''));
        const guide = app.kind === 'html' ? UPGRADE_CLASSES.replace(/className=/g, 'class=').replace('one NavLink or button', 'one link or button') : UPGRADE_CLASSES;
        return {
          content: `Design added: "${design.theme}"${design.colour ? ` in ${design.colour}` : ''}. ${app.stylesheet} is now the app's stylesheet${app.link ? `, linked from ${app.entry}` : ' (its few old rules are replaced; the change can be undone)'}. Do not rewrite it or add another.\n\n${guide}`,
          summary: `design added: ${design.theme}${design.colour ? `, ${design.colour}` : ''}`,
          written,
        };
      },
    };
  },
};
