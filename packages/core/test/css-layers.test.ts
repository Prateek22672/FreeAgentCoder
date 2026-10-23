import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { cascadeNote, layerNote, unlayeredRules } from '../src/tools/css-layers';
import { MemoryWorkspace } from '../src/workspace/memory';

// The stylesheet a real 0.6.5 run wrote: Tailwind 4, then a reset outside any layer that cancelled every spacing class.
const RUN = readFileSync(path.join(__dirname, 'fixtures', 'tailwind4-unlayered.css'), 'utf8');

describe('CSS that cancels Tailwind 4 utilities', () => {
  it('finds the margin and padding reset outside a layer, at its line', () => {
    const rules = unlayeredRules(RUN);
    expect(rules).toEqual([{ line: 78, selector: '*, *::before, *::after', properties: ['margin', 'padding'], universal: true }]);
    const note = layerNote('src/index.css', RUN)!;
    expect(note).toContain('Problem in src/index.css: in Tailwind CSS 4, CSS outside @layer beats every utility class');
    expect(note).toContain('line 78: `*, *::before, *::after { margin; padding }` makes every margin and padding class (p-6, mb-4, px-3');
    expect(note).toContain('@layer base');
  });

  it('leaves alone what does not fight a utility: the page, the root, classes, ids, resets inside a layer', () => {
    const css = `@import "tailwindcss";
@theme { --color-ink: #111; }
:root { --gap: 2rem; }
html { scroll-behavior: smooth; }
body { margin: 0; color: var(--color-ink); }
* { box-sizing: border-box; }
::selection { background: black; }
.card { padding: 2rem; }
#root { margin: 0 auto; }
@layer base { * { margin: 0; padding: 0; } a { color: inherit; } }
@media (prefers-reduced-motion: reduce) { *, *::before { animation-duration: 0.01ms !important; } }
@keyframes rise { from { margin-top: 10px; } }`;
    expect(unlayeredRules(css)).toEqual([]);
  });

  it('finds element rules that override utilities, inside a media query too', () => {
    const css = `@import 'tailwindcss';
a { color: inherit; text-decoration: none; }
@media (min-width: 640px) {
  h1, h2 { font-size: 3rem; margin-bottom: 1rem; }
}
button:hover { cursor: pointer; }`;
    expect(unlayeredRules(css)).toEqual([
      { line: 2, selector: 'a', properties: ['color', 'text-decoration'], universal: false },
      { line: 4, selector: 'h1, h2', properties: ['font-size', 'margin-bottom'], universal: false },
    ]);
  });

  it('flags what reaches every such element, not what is scoped under the author’s own class', () => {
    const css = '@import "tailwindcss";\nsection h2 { margin-bottom: 2rem; }\n.card > p { margin: 0; }\n.k-line > span { display: block; }\nnav a:not(.cta) { color: white; }';
    expect(unlayeredRules(css).map((r) => r.selector)).toEqual(['section h2', 'nav a:not(.cta)']);
  });

  it('says nothing for Tailwind 3 or no Tailwind, where utilities still win by specificity', () => {
    expect(unlayeredRules('@tailwind base;\n@tailwind utilities;\n* { margin: 0; padding: 0; }')).toEqual([]);
    expect(unlayeredRules('* { margin: 0; padding: 0; }')).toEqual([]);
  });

  it('checks a stylesheet without the import when the project uses Tailwind 4', async () => {
    const ws = new MemoryWorkspace({
      'app/package.json': JSON.stringify({ devDependencies: { tailwindcss: '^4.1.0', '@tailwindcss/vite': '^4.1.0' } }),
      'app/src/App.css': '* { margin: 0; padding: 0; }\n',
      'old/package.json': JSON.stringify({ devDependencies: { tailwindcss: '^3.4.0' } }),
      'old/src/App.css': '* { margin: 0; padding: 0; }\n',
    });
    expect(await cascadeNote(ws, [ws.resolve('app/src/App.css')])).toContain('Problem in app/src/App.css');
    expect(await cascadeNote(ws, [ws.resolve('old/src/App.css'), ws.resolve('app/package.json')])).toBeUndefined();
  });
});
