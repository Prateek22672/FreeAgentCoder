import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { FileReadTracker } from '../src/agent/state';
import { FX_KIT } from '../src/design/kitFiles';
import { LocalWorkspace } from '../src/node/local-workspace';
import { addMotionTool } from '../src/node/motion-tool';
import { designBrief, mix, parseColour, readSiteDesign } from '../src/util/siteDesign';
import { handWrittenMotion } from '../src/util/styleKeep';

const folders: string[] = [];
afterAll(() => Promise.all(folders.map((dir) => rm(dir, { recursive: true, force: true }))));

async function project(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'fac-motion-'));
  folders.push(root);
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), content);
  }
  return root;
}

// A finished site of someone's own (made up): React, Vite, Tailwind 4, its own classes, lights behind the page.
const SITE = {
  'package.json': JSON.stringify({
    name: 'lumen',
    dependencies: { react: '^19.0.0', 'react-dom': '^19.0.0', '@fontsource/eb-garamond': '^5.0.0' },
    devDependencies: { vite: '^8.0.0', '@tailwindcss/vite': '^4.3.5', tailwindcss: '^4.3.5' },
  }),
  'index.html': '<!doctype html>\n<html lang="en">\n  <head>\n    <title>Lumen</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.jsx"></script>\n  </body>\n</html>\n',
  'src/main.jsx': "import React from 'react';\nimport { createRoot } from 'react-dom/client';\nimport App from './App.jsx';\nimport './index.css';\n\ncreateRoot(document.getElementById('root')).render(<App />);\n",
  'src/App.jsx': 'export default function App() {\n  return <main><h1 className="headline">Hi</h1><a className="pill pill-dark">Go</a><a className="pill">More</a><div className="orb" /></main>;\n}\n',
  'src/pages/About.jsx': 'export default () => <section className="pill headline"><p className="lede">x</p></section>;\n',
  'src/index.css': `@import "tailwindcss";
@theme {
  --font-sans: "Mona Sans", system-ui, sans-serif;
  --color-sand: #faf6ef;
  --color-rust: #c2410c;
  --color-night: #111318;
}
:root { background: #faf6ef; color: #111318; }
@layer components {
  .headline { font-size: 4rem; }
  .pill { border-radius: 999px; }
  .pill-dark { background: #111318; }
  .lede { font-size: 1.25rem; }
  .unused-thing { color: red; }
}
.orb { animation: orbDrift 20s infinite; filter: blur(60px); }
@keyframes orbDrift { to { transform: translateX(10px); } }
`,
};

const context = (root: string) => {
  const recorded: string[] = [];
  const ctx = {
    workspace: new LocalWorkspace(root),
    signal: new AbortController().signal,
    files: new FileReadTracker(),
    checkpoints: { record: (file: string) => void recorded.push(file) },
    todos: { get: () => [], set() {} },
    request: 'improve the UI, only change the UI',
    offered: new Set(['add_motion']),
  } as never;
  return { ctx, recorded };
};

const run = async (root: string, args: Record<string, unknown> = {}) => {
  const { ctx, recorded } = context(root);
  const prepared = await addMotionTool.prepare!(args as never, ctx);
  return { result: 'content' in prepared ? prepared : await prepared.run(), recorded };
};

const text = (root: string, file: string) => readFile(path.join(root, file), 'utf8');

describe('the design a site already has', () => {
  it('is read by code: stack, sheets, fonts, colours, its own classes most used first, what moves', async () => {
    const root = await project(SITE);
    const design = (await readSiteDesign(new LocalWorkspace(root)))!;
    expect(design.kind).toBe('react');
    expect(design.link).toEqual({ how: 'import', entry: 'src/main.jsx', page: 'index.html' });
    expect(design.stylesheets).toEqual(['src/index.css']);
    expect(design.tailwind).toBe(4);
    expect(design.fonts).toEqual(['Mona Sans', 'EB Garamond']);
    expect(design.accent).toBe('#c2410c');
    expect(design.dark).toBe(false);
    expect(design.classes.slice(0, 2).sort()).toEqual(['headline', 'pill']);
    expect(design.classes).toContain('pill-dark');
    expect(design.classes).not.toContain('unused-thing');
    expect(design.motion[0]).toBe('keyframes orbDrift');
    expect(design.orbs).toBe(true);

    const brief = designBrief(design);
    expect(brief).toContain('Tailwind 4');
    expect(brief).toContain('.headline');
    expect(brief).toContain('add_motion');
    expect(brief).toContain('never remove a class its pages use');
    // A few lines, not an essay: it rides in the first request only.
    expect(brief.length).toBeLessThan(1400);
  });

  it('finds the front end beside its server, and says nothing for a server alone', async () => {
    const both = await project({
      'api/package.json': JSON.stringify({ dependencies: { express: '^5.0.0' } }),
      'api/server.js': 'require("express")().listen(3000);\n',
      'web/package.json': SITE['package.json'],
      'web/index.html': SITE['index.html'],
      'web/src/main.jsx': SITE['src/main.jsx'],
      'web/src/index.css': SITE['src/index.css'],
    });
    const design = (await readSiteDesign(new LocalWorkspace(both)))!;
    expect(design.folder).toBe('web');
    expect(design.link).toEqual({ how: 'import', entry: 'web/src/main.jsx', page: 'web/index.html' });
    const server = await project({ 'package.json': JSON.stringify({ dependencies: { express: '^5.0.0' } }) });
    expect(await readSiteDesign(new LocalWorkspace(server))).toBeUndefined();
  });

  it('reads colours the ways sites write them', () => {
    expect(parseColour('#abc')?.hex).toBe('#aabbcc');
    expect(parseColour('rgb(194, 65, 12)')?.hex).toBe('#c2410c');
    expect(parseColour('hsl(0 100% 50%)')?.hex).toBe('#ff0000');
    expect(parseColour('oklch(0.7 0.1 30)')).toBeUndefined();
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
  });
});

describe('add_motion', () => {
  it('links the kit into the site, colours it from the site, and switches the page-wide effects on', async () => {
    const root = await project(SITE);
    const { result, recorded } = await run(root, { page: ['reveal', 'smooth', 'orbs'] });
    expect(result.isError).toBeFalsy();
    const css = await text(root, 'src/fx/fx.css');
    expect(css.startsWith(FX_KIT['fx.css']!)).toBe(true);
    expect(css).toContain('--fx-accent: #c2410c;');
    expect(await text(root, 'src/fx/fx.js')).toMatch(/^\/\* eslint-disable \*\/\n\/\/ @ts-nocheck\n/);
    const main = await text(root, 'src/main.jsx');
    expect(main).toContain("import './index.css';\nimport './fx/fx.css';\nimport './fx/fx.js';\n");
    // The site draws its own lights: the kit's orbs stay off, and it says so.
    expect(await text(root, 'index.html')).toContain('<html lang="en" data-fx-auto data-fx-smooth>');
    expect(result.content).toContain('already draws its own lights');
    expect(result.content).toContain('data-fx="tilt glow"');
    // Its own stylesheet is never touched; every file written can be undone.
    expect(await text(root, 'src/index.css')).toBe(SITE['src/index.css']);
    expect(recorded.map((f) => path.relative(root, f).replace(/\\/g, '/')).sort()).toEqual(['index.html', 'src/fx/fx.css', 'src/fx/fx.js', 'src/main.jsx']);
    // The kit's sheet is not the site's design: read again, the site has the same stylesheets and accent.
    const after = (await readSiteDesign(new LocalWorkspace(root)))!;
    expect(after.stylesheets).toEqual(['src/index.css']);
    expect(after.accent).toBe('#c2410c');

    // Called again, it brings nothing in twice.
    await run(root, { page: ['progress'] });
    const again = await text(root, 'src/main.jsx');
    expect(again.match(/fx\/fx\.js/g)).toHaveLength(1);
    expect(await text(root, 'index.html')).toContain('<html lang="en" data-fx-auto data-fx-smooth data-fx-progress>');
  });

  it('links a plain site from each of its pages', async () => {
    const page = (title: string) => `<!doctype html>\n<html>\n<head>\n  <title>${title}</title>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body><main><h1>${title}</h1></main></body>\n</html>\n`;
    const root = await project({ 'index.html': page('Home'), 'about.html': page('About'), 'style.css': 'body { background: #0b0b10; color: #f4f4f5; }\n.btn { background: #7c3aed; }\n' });
    const { result } = await run(root);
    expect(result.isError).toBeFalsy();
    for (const file of ['index.html', 'about.html']) {
      const html = await text(root, file);
      expect(html).toContain('<link rel="stylesheet" href="fx/fx.css">\n  <script src="fx/fx.js" defer></script>\n</head>');
      expect(html).toContain('<html data-fx-auto data-fx-smooth>');
    }
    // No palette tokens: the colour its buttons use leads, and a dark page gets dark glass and quieter orbs.
    const css = await text(root, 'fx/fx.css');
    expect(css).toContain('--fx-accent: #7c3aed;');
    expect(css).toContain('--fx-glass: rgba(255, 255, 255, 0.06);');
    expect(css).toContain('--fx-orb-opacity: 0.32;');
  });

  it('colours a black-and-white site in its own black, not the kit\'s rust', async () => {
    const page = '<!doctype html>\n<html>\n<head>\n  <title>Mono</title>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body><main><h1>Mono</h1></main></body>\n</html>\n';
    const root = await project({ 'index.html': page, 'style.css': ':root { --color-ink: #0c0c0c; --color-paper: #ffffff; }\nbody { background: #ffffff; color: #0c0c0c; }\n.btn { background: #0c0c0c; color: #ffffff; }\n' });
    const { result } = await run(root);
    expect(result.isError).toBeFalsy();
    const css = await text(root, 'fx/fx.css');
    // The kit's own default stays at the top; the site's colours, written after it, win.
    expect(css).toContain('--fx-accent: #0c0c0c;');
    expect(css.lastIndexOf('--fx-accent: #0c0c0c;')).toBeGreaterThan(css.indexOf('--fx-accent: #b4553d;'));
  });

  it('switches a Next.js site on from its root layout, through a small client component', async () => {
    const root = await project({
      'package.json': JSON.stringify({ dependencies: { next: '^16.0.0', react: '^19.0.0' } }),
      'app/globals.css': ':root { --primary: #2563eb; }\n',
      'app/layout.tsx': "import './globals.css';\n\nexport default function RootLayout({ children }: { children: React.ReactNode }) {\n  return (\n    <html lang=\"en\">\n      <body className=\"antialiased\">\n        {children}\n      </body>\n    </html>\n  );\n}\n",
    });
    const { result } = await run(root, { page: ['reveal'] });
    expect(result.isError).toBeFalsy();
    const layout = await text(root, 'app/layout.tsx');
    expect(layout).toContain("import './globals.css';\nimport './fx/fx.css';\nimport Fx from './fx/Fx';");
    expect(layout).toContain('<html lang="en" data-fx-auto="">');
    expect(layout).toContain('<body className="antialiased">\n        <Fx />');
    expect(await text(root, 'app/fx/Fx.tsx')).toContain("'use client';\nimport './fx.js';");
    expect(await text(root, 'app/fx/fx.css')).toContain('--fx-accent: #2563eb;');
  });

  it("writes its lines in the script's own quotes and semicolons", async () => {
    const root = await project({ ...SITE, 'src/main.jsx': 'import React from "react"\nimport "./index.css"\n\nexport {}\n' });
    await run(root);
    expect(await text(root, 'src/main.jsx')).toContain('import "./index.css"\nimport "./fx/fx.css"\nimport "./fx/fx.js"\n');
  });

  it('says plainly when there is no site to add it to', async () => {
    const root = await project({ 'package.json': JSON.stringify({ dependencies: { express: '^5.0.0' } }) });
    const { result } = await run(root);
    expect(result.isError).toBe(true);
    expect(result.content).toMatch(/^Not added: add_motion is for a web site/);
  });
});

describe('animation written by hand while add_motion is on offer', () => {
  it('is sent back once, and never after add_motion has run', async () => {
    const root = await project(SITE);
    const ws = new LocalWorkspace(root);
    const sheet = path.join(root, 'src/index.css');
    const before = SITE['src/index.css'];
    const after = `${before}\n@keyframes rise { from { opacity: 0; } }\n.rise { animation: rise 1s; }\n`;
    expect(handWrittenMotion(ws, sheet, before, after, new Set())).toBeUndefined();
    expect(handWrittenMotion(ws, sheet, before, after, new Set(['add_motion']))).toMatch(/^Not written: add_motion gives this site its motion/);
    expect(handWrittenMotion(ws, sheet, before, after, new Set(['add_motion']))).toBeUndefined();

    const other = await project(SITE);
    await run(other);
    const script = path.join(other, 'src/useReveal.js');
    expect(handWrittenMotion(new LocalWorkspace(other), script, undefined, 'new IntersectionObserver(() => {});', new Set(['add_motion']))).toBeUndefined();
    // An edit that keeps a watcher already there is no new animation.
    const third = await project(SITE);
    const kept = 'const io = new IntersectionObserver(() => {});\nexport default io;\n';
    expect(handWrittenMotion(new LocalWorkspace(third), path.join(third, 'src/Reveal.jsx'), kept, `${kept}// tidied\n`, new Set(['add_motion']))).toBeUndefined();
  });
});
