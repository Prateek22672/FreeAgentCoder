import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { FileReadTracker } from '../src/agent/state';
import { hueFamily } from '../src/design/director';
import { LocalWorkspace } from '../src/node/local-workspace';
import { applyLookTool } from '../src/node/look-tool';
import { newLookChoice, recolour, remapColour, swapFonts } from '../src/util/newLook';
import { asksKeepLook, asksLookUnsaid, asksNewLook, asksRestyle } from '../src/util/restyle';
import { parseColour, readSiteDesign } from '../src/util/siteDesign';

const folders: string[] = [];
afterAll(() => Promise.all(folders.map((dir) => rm(dir, { recursive: true, force: true }))));

async function project(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'fac-newlook-'));
  folders.push(root);
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), content);
  }
  return root;
}

// A finished site of someone's own (made up): React, Vite, Tailwind 4, a sand page, night text and a rust accent.
const SITE = {
  'package.json': JSON.stringify({
    name: 'lumen',
    description: 'Lumen, a quiet reading app',
    dependencies: { react: '^19.0.0', 'react-dom': '^19.0.0' },
    devDependencies: { vite: '^8.0.0', '@tailwindcss/vite': '^4.3.5', tailwindcss: '^4.3.5' },
  }),
  'index.html': '<!doctype html>\n<html lang="en">\n  <head>\n    <meta name="theme-color" content="#faf6ef" />\n    <title>Lumen</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.jsx"></script>\n  </body>\n</html>\n',
  'src/main.jsx': "import { createRoot } from 'react-dom/client';\nimport App from './App.jsx';\nimport './index.css';\n\ncreateRoot(document.getElementById('root')).render(<App />);\n",
  'src/App.jsx': `import { useState } from 'react';
export default function App() {
  const [open, setOpen] = useState(false);
  return (
    <main className="pill">
      <h1 className="headline font-['Mona Sans'] text-[#c2410c]">Read quietly</h1>
      <button onClick={() => setOpen(!open)} style={{ background: '#c2410c', color: '#16a34a' }}>Open</button>
    </main>
  );
}
`,
  'src/index.css': `@import "tailwindcss";
@font-face { font-family: "Mona Sans"; src: url("/mona.woff2"); }
@theme {
  --font-sans: "Mona Sans", system-ui, sans-serif;
  --color-sand: #faf6ef;
  --color-rust: #c2410c;
  --color-night: #111318;
}
:root { background: #faf6ef; color: #111318; }
.headline { font-size: 4rem; }
.pill { border-radius: 999px; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1); background: rgba(194, 65, 12, 0.08); }
`,
};

const run = async (root: string, args: Record<string, unknown>) => {
  const recorded: string[] = [];
  const ctx = {
    workspace: new LocalWorkspace(root),
    signal: new AbortController().signal,
    files: new FileReadTracker(),
    checkpoints: { record: (file: string) => void recorded.push(file) },
    todos: { get: () => [], set() {} },
    request: 'give my site a new look',
    offered: new Set(['apply_look']),
  } as never;
  const prepared = await applyLookTool.prepare!(args as never, ctx);
  return { result: 'content' in prepared ? prepared : await prepared.run(), recorded };
};

const text = (root: string, file: string) => readFile(path.join(root, file), 'utf8');
const gap = (a: string, b: string) => {
  const [x, y] = [parseColour(a)!.rgb, parseColour(b)!.rgb];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};

describe('asking for a new look', () => {
  it('hears a new look, a kept look, and a look not said', () => {
    const NEW = 'Give this website a completely new look: different colours and fonts, aesthetic and creative. Only change the UI, and make sure nothing breaks.';
    expect(asksRestyle(NEW)).toBe(true);
    expect(asksNewLook(NEW)).toBe(true);
    expect(asksNewLook('change the colours and fonts of my website, make it look modern')).toBe(true);
    expect(asksNewLook('improve the UI of my site')).toBe(false);
    expect(asksLookUnsaid('improve the UI of my site')).toBe(true);
    expect(asksLookUnsaid('my landing page looks outdated, give it a makeover')).toBe(true);
    // Motion alone is not about the look; a choice already made is not asked again.
    expect(asksLookUnsaid('add smooth scrolling and blur-in animations to my site')).toBe(false);
    expect(asksLookUnsaid("improve the UI of my site (keep my site's own design: its fonts and colours)")).toBe(false);
    expect(asksKeepLook('make my website better but keep my colours')).toBe(true);
    expect(asksKeepLook('polish my portfolio')).toBe(true);
    expect(asksKeepLook('give it a new look')).toBe(false);
  });
});

describe('moving colours to a new look', () => {
  const from = { page: '#faf6ef', ink: '#111318', accent: '#c2410c' };
  const to = { page: '#ffffff', ink: '#000000', accent: '#0064f0' };

  it('moves each colour to the same place between the new page, text and accent', () => {
    expect(remapColour('#c2410c', from, to)).toBe('#0064f0');
    expect(remapColour('#faf6ef', from, to)).toBe('#ffffff');
    expect(remapColour('#111318', from, to)).toBe('#000000');
    // Halfway between the page and the accent stays halfway.
    expect(gap(remapColour('#de9c7e', from, to)!, '#80b2f8')).toBeLessThan(4);
  });

  it("leaves a colour that is not part of the look (a chart's green)", () => {
    expect(remapColour('#16a34a', from, to)).toBeUndefined();
  });

  it('rewrites hex and rgb as they were written, and leaves shadows and short hex alone', () => {
    const map = new Map([['#c2410c', '#0064f0'], ['#ffffff', '#000000']]);
    const css = '.a { color: #C2410C; background: rgba(194, 65, 12, 0.2); box-shadow: 0 1px 2px rgba(0,0,0,.1); border-color: #fff; }';
    const out = recolour(css, (hex) => map.get(hex));
    expect(out.text).toContain('color: #0064f0');
    expect(out.text).toContain('rgba(0, 100, 240, 0.2)');
    expect(out.text).toContain('rgba(0,0,0,.1)');
    expect(out.text).toContain('#fff;');
    expect(out.count).toBe(2);
    expect(recolour(css, (hex) => map.get(hex), true).text).toContain('border-color: #000000');
  });

  it("swaps the site's font where a font is set, never inside its own @font-face", () => {
    const css = '@font-face { font-family: "Mona Sans"; src: url(x.woff2); }\n@theme { --font-sans: "Mona Sans", system-ui, sans-serif; }\nbody { font-family: \'Mona Sans\', sans-serif; }\n.code { font-family: monospace; }';
    const out = swapFonts(css, 'Mona Sans', 'Manrope');
    expect(out.count).toBe(2);
    expect(out.text).toContain('@font-face { font-family: "Mona Sans"');
    expect(out.text).toContain('--font-sans: "Manrope", system-ui');
    expect(out.text).toContain('body { font-family: "Manrope", sans-serif');
    expect(out.text).toContain('font-family: monospace');
  });
});

describe('the design a new look comes from', () => {
  it('is unlike the site now: another accent colour and font, in its own light or dark', () => {
    const light = newLookChoice({ accent: '#c2410c', fonts: ['Mona Sans'], dark: false }, 'Lumen, a quiet reading app', 'lumen')!;
    expect(light.ref.mode).toBe('light');
    expect(light.ref.kind).toBe('landing');
    expect(hueFamily(light.ref.palette.accent)).not.toBe(hueFamily('#c2410c'));
    expect([light.ref.fonts.heading, light.ref.fonts.body]).not.toContain('Mona Sans');
    const dark = newLookChoice({ accent: '#7a2ee8', fonts: ['Inter'], dark: true }, 'a music streaming app', 'beats')!;
    expect(dark.ref.mode).toBe('dark');
    expect([dark.ref.fonts.heading, dark.ref.fonts.body]).not.toContain('Inter');
  });

  it('has a colour of its own for a site that has one, and is black and white only when asked', () => {
    const site = { accent: '#b4553d', fonts: ['Switzer'], dark: false };
    for (const seed of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) {
      const picked = newLookChoice(site, 'a reading app: give it different colours and fonts, aesthetic and creative', `colour-${seed}`)!;
      expect(hueFamily(picked.ref.palette.accent), picked.ref.id).not.toBe('neutral');
    }
    const asked = [...'abcdefgh'].map((seed) => newLookChoice(site, 'a portfolio, make it black and white and minimal', `mono-${seed}`)!.ref.palette.accent);
    expect(asked.some((accent) => hueFamily(accent) === 'neutral')).toBe(true);
  });

  it('is the one named, when the brief names one', () => {
    expect(newLookChoice({ accent: '#c2410c', fonts: ['Mona Sans'], dark: false }, '', 'x', 'finance-mono-electric-blue')!.ref.id).toBe('finance-mono-electric-blue');
  });
});

describe('apply_look', () => {
  it("moves a site's colours and fonts to the new design in one step, and keeps how it works", async () => {
    const root = await project(SITE);
    const { result, recorded } = await run(root, { design: 'finance-mono-electric-blue' });
    expect(result.isError).toBeFalsy();
    expect(result.content).toContain('New look applied');
    expect(result.content).toContain('accent #c2410c → #0a76f6');
    expect(recorded.length).toBe(3);

    const css = await text(root, 'src/index.css');
    expect(css).toContain('--color-rust: #0a76f6');
    expect(css).toContain('--color-sand: #ffffff');
    expect(css).toContain('--font-sans: "Manrope", system-ui');
    expect(css).toContain('@font-face { font-family: "Mona Sans"');
    expect(css).toContain('rgba(0, 0, 0, 0.1)');
    expect(css).toContain('rgba(10, 118, 246, 0.08)');
    expect(css).toContain('.headline { font-size: 4rem; }');
    expect(css).toContain('/* New look:');

    const app = await text(root, 'src/App.jsx');
    expect(app).toContain("font-['Manrope'] text-[#0a76f6]");
    expect(app).toContain("background: '#0a76f6'");
    expect(app).toContain("color: '#16a34a'");
    expect(app).toContain('onClick={() => setOpen(!open)}');
    expect(app).toContain('Read quietly');

    const page = await text(root, 'index.html');
    expect(page).toContain('Manrope');
    expect(page).toContain('content="#ffffff"');

    const site = (await readSiteDesign(new LocalWorkspace(root)))!;
    expect(site.accent).toBe('#0a76f6');
    expect(site.fonts[0]).toBe('Manrope');
  });

  it('is refused a second time, so no colour moves twice', async () => {
    const root = await project(SITE);
    await run(root, { design: 'finance-mono-electric-blue' });
    const before = await text(root, 'src/index.css');
    const { result } = await run(root, { design: 'support-warmwhite-cobalt-script' });
    expect(result.isError).toBe(true);
    expect(result.content).toContain('already has its new look');
    expect(await text(root, 'src/index.css')).toBe(before);
  });

  it('is refused for a site with no accent colour of its own', async () => {
    const root = await project({ ...SITE, 'src/index.css': '@import "tailwindcss";\nbody { color: #111; }\n' });
    const { result } = await run(root, {});
    expect(result.isError).toBe(true);
  });
});
