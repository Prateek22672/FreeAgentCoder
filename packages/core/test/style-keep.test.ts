import { describe, expect, it } from 'vitest';
import { MemoryWorkspace } from '../src/workspace/memory';
import { channelColours, definedClasses, handWrittenUtilities, styleProblem, usedWords } from '../src/util/styleKeep';

// A finished site like the one a weak model spoiled on 20 Dec: its own classes, used across its pages.
const SHEET = `@import "tailwindcss";
@theme {
  --color-ink: #14161b;
  --color-clay: #b4553d;
}
@layer components {
  .eyebrow { display: inline-flex; }
  .field { width: 100%; height: 3.4rem; }
  .btn { display: inline-flex; }
  .btn-ink:hover:not(:disabled) { background: #000; }
  .old-unused { color: red; }
}
.reveal { opacity: 0; }
.reveal.in { opacity: 1; }
@keyframes popIn { from { opacity: 0; } to { opacity: 1; } }
.pop-in { animation: popIn 0.28s both; }
`;

function site(sheet = SHEET) {
  return new MemoryWorkspace({
    'package.json': '{ "devDependencies": { "@tailwindcss/vite": "^4.3.5", "tailwindcss": "^4.3.5" } }',
    'src/index.css': sheet,
    'src/pages/Home.jsx': `export default () => <section><span className="eyebrow glass-chip">PDF</span><button className={\`btn btn-\${kind}\`}>Go</button><div className="pop-in">x</div></section>;`,
    'src/pages/Login.jsx': `const Login = () => <form><input className="field" /><p>Don't have an account? It's free.</p><input className="field mt-2" /></form>;`,
    'src/components/Reveal.jsx': 'export default ({ className = "" }) => <div className={`reveal ${className}`} />;',
  });
}
const path = (ws: MemoryWorkspace) => ws.resolve('src/index.css');

describe('reading a stylesheet and markup', () => {
  it('finds the classes a stylesheet defines, Tailwind escapes undone', () => {
    const names = [...definedClasses('.a:hover, .b > .c { x: 1 } .md\\:flex { } @utility tab-4 { } @keyframes k { 12.5% { } } .x{background:url(a.png)}').keys()];
    expect(names).toEqual(['a', 'b', 'c', 'md:flex', 'tab-4', 'x']);
  });

  it('finds the words markup uses, and prefixes built at run time', () => {
    const { words, prefixes } = usedWords('<p className="btn btn-lg">Don\'t</p> <a className={`card ${x}`} /> cn("one", ok && "two")  `btn-${kind}`');
    for (const w of ['btn', 'btn-lg', 'card', 'one', 'two']) expect(words.has(w)).toBe(true);
    expect(prefixes.has('btn-')).toBe(true);
  });
});

describe('styleProblem: a stylesheet change that would spoil the site', () => {
  it('refuses deleting classes the pages still use, and names where', async () => {
    const ws = site();
    const after = SHEET.replace(/\s*\.eyebrow[^\n]*/, '').replace(/\s*\.field[^\n]*/, '').replace(/\s*\.pop-in[^\n]*/, '');
    const problem = await styleProblem(ws, path(ws), 'src/index.css', SHEET, after);
    expect(problem).toMatch(/^Not changed: this would delete 3 styles the pages still use/);
    expect(problem).toContain('.field (in src/pages/Login.jsx)');
    expect(problem).toContain('.eyebrow (in src/pages/Home.jsx)');
    expect(problem).toContain('.pop-in');
  });

  it('lets a class go once no markup uses it, and keeps classes built at run time', async () => {
    const ws = site();
    expect(await styleProblem(ws, path(ws), 'src/index.css', SHEET, SHEET.replace(/\s*\.old-unused[^\n]*/, ''))).toBeUndefined();
    const problem = await styleProblem(ws, path(ws), 'src/index.css', SHEET, SHEET.replace(/\s*\.btn-ink[^\n]*/, ''));
    expect(problem).toContain('.btn-ink');
  });

  it('lets a class move to another stylesheet', async () => {
    const ws = site();
    await ws.writeFile(ws.resolve('src/theme.css'), '.field { height: 3rem; }');
    expect(await styleProblem(ws, path(ws), 'src/index.css', SHEET, SHEET.replace(/\s*\.field[^\n]*/, ''))).toBeUndefined();
  });

  it('refuses Tailwind 3 colour channels in a Tailwind 4 @theme, with the colour to write', async () => {
    const ws = site();
    const after = SHEET.replace('--color-ink: #14161b;', '--color-ink: 31 31 31;');
    expect(channelColours(SHEET, after)).toEqual(['--color-ink: 31 31 31']);
    const problem = await styleProblem(ws, path(ws), 'src/index.css', SHEET, after);
    expect(problem).toContain('Tailwind 4');
    expect(problem).toContain('`--color-ink: #1f1f1f;`');
  });

  it('leaves channels alone outside @theme, and in projects without Tailwind 4', async () => {
    expect(channelColours('', ':root { --color-ink: 31 31 31; }')).toEqual([]);
    const ws = new MemoryWorkspace({ 'package.json': '{}', 'a.css': '' });
    expect(await styleProblem(ws, ws.resolve('a.css'), 'a.css', '', '@theme { --color-ink: 31 31 31; }')).toBeUndefined();
  });

  it("refuses hand-written copies of Tailwind's own classes, not the site's own utilities", async () => {
    expect(handWrittenUtilities('', '.md\\:grid-cols-2 { } .mt-12 { } .text-gradient { } .shadow-soft { } .w-\\[12px\\] { }')).toEqual(['md:grid-cols-2', 'mt-12', 'w-[12px]']);
    const ws = site();
    const problem = await styleProblem(ws, path(ws), 'src/index.css', SHEET, `${SHEET}\n.md\\:max-w-6xl { max-width: 56rem; }`);
    expect(problem).toMatch(/\.md:max-w-6xl is one of Tailwind's own classes/);
  });

  it('passes a careful restyle: values changed, rules added, nothing used removed', async () => {
    const ws = site();
    const after = SHEET.replace('height: 3.4rem', 'height: 3.6rem; border-radius: 1rem').replace('--color-clay: #b4553d;', '--color-clay: #a24832;') + '\n.glow { filter: blur(40px); }';
    expect(await styleProblem(ws, path(ws), 'src/index.css', SHEET, after)).toBeUndefined();
  });

  it('ignores files that are not stylesheets', async () => {
    const ws = site();
    expect(await styleProblem(ws, ws.resolve('src/pages/Home.jsx'), 'Home.jsx', 'a', 'b')).toBeUndefined();
  });
});
