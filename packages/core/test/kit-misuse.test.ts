import { describe, expect, it } from 'vitest';
import { kitNote } from '../src/tools/kit-misuse';
import { MemoryWorkspace } from '../src/workspace/memory';

// What a real React portfolio wrote, with the kit in src/kit beside it.
const react = () =>
  new MemoryWorkspace({
    'site/package.json': '{}',
    'site/index.html': '<!doctype html><div id="root"></div>',
    'site/src/kit/motion.tsx': 'export function Reveal() {}',
    'site/src/kit/kit.css': '.k-cta { padding: 1rem; }',
  });

describe('the design kit used the wrong way', () => {
  it('names the plain-HTML attributes, lucide icons and SVG strings in a React page', async () => {
    const ws = react();
    await ws.writeFile(
      '/site/src/pages/Home.tsx',
      `const social = [{ label: 'GitHub', icon: '<svg viewBox="0 0 24 24"><path d="M12 0"/></svg>' }];
export function Home() { return <header data-k-nav><div data-k-nav-panel /><section data-k-reveal><i data-lucide="arrow-right" /></section></header>; }`,
    );
    const note = (await kitNote(ws, ['/site/src/pages/Home.tsx']))!;
    expect(note).toContain('site/src/pages/Home.tsx: data-k-nav, data-k-nav-panel, data-k-reveal belong to the plain-HTML kit');
    expect(note).toContain('<SiteNav> for the nav with its phone menu');
    expect(note).toContain('data-lucide icons need the lucide script');
    expect(note).toContain('an icon kept as an SVG string shows as code');
  });

  it('names a kit class restyled in the site’s own stylesheet, not in the kit’s', async () => {
    const ws = react();
    await ws.writeFile('/site/src/index.css', '@import "tailwindcss";\n@layer components { .k-cta { padding: 16px 28px; } .hero-title { font-size: 8rem; } }');
    expect(await kitNote(ws, ['/site/src/index.css'])).toContain('site/src/index.css: .k-cta is a class of the design kit');
    expect(await kitNote(ws, ['/site/src/kit/kit.css'])).toBeUndefined();
  });

  it('says nothing for the kit used through its components, or a plain site using its attributes', async () => {
    const ws = react();
    await ws.writeFile('/site/src/pages/Home.tsx', `import { Reveal } from '../kit/motion';\nexport function Home() { return <Reveal><h1>Hi</h1></Reveal>; }`);
    expect(await kitNote(ws, ['/site/src/pages/Home.tsx'])).toBeUndefined();
    const plain = new MemoryWorkspace({ 'index.html': '<h1 data-k-lines>Hi</h1><section data-k-reveal></section>', 'css/kit.css': '', 'js/kit.js': '' });
    expect(await kitNote(plain, ['/index.html'])).toBeUndefined();
  });
});
