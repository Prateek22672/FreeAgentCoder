import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DIRECTIONS, KIT_JSX, KIT_TSX, kitApi, LOOKS, pickDirection, pickRecipe, portfolioStarter, readAsk, recipeById, RECIPES, TSX_KIT } from '../src/design';
import { unlayeredRules } from '../src/tools/css-layers';

const core = path.resolve(__dirname, '..');
const recipeIds = (recipe: { directions: string[] }) => recipe.directions;

describe('the design library', () => {
  it('has every direction a recipe names, and specs short enough to resend on every step', () => {
    const ids = new Set(DIRECTIONS.map((d) => d.id));
    for (const recipe of RECIPES) for (const id of recipe.directions) expect(ids.has(id), `${recipe.id} names ${id}`).toBe(true);
    for (const d of DIRECTIONS) {
      expect(d.spec.length, d.id).toBeLessThanOrEqual(2_800);
      expect(d.spec, d.id).toMatch(/^Fonts: [\s\S]*\nPalette: [\s\S]*\nAvoid: /);
    }
  });

  it('reads what a plain request asks for', () => {
    expect(readAsk('create  a portfolio website for me my name is prateek koratala')).toMatchObject({ goal: 'website', kind: 'portfolio' });
    expect(readAsk('build a habit tracker app')).toMatchObject({ goal: 'app' });
    expect(readAsk('a minimal dark site for my coffee shop')).toMatchObject({ kind: 'shop', style: 'minimal', theme: 'dark' });
    expect(readAsk('make an elegant website for our hotel')).toMatchObject({ style: 'editorial' });
  });

  it('gives a portfolio a portfolio look, and different people different ones', () => {
    const portfolio = pickRecipe(readAsk('create a portfolio website for me'));
    expect(portfolio.id).toBe('portfolio');
    const looks = new Set(
      ['Prateek Koratala', 'Ana Silva', 'Wei Chen', 'Sam Okafor', 'Lena Novak', 'Ravi Kumar', 'Maya Cohen', 'Tom Berg'].map((name) => {
        const text = `create a portfolio website for me, my name is ${name}`;
        return pickDirection(readAsk(text), undefined, text).id;
      }),
    );
    // Before, everyone who asked for "a portfolio" got the same site.
    expect(looks.size).toBeGreaterThanOrEqual(4);
    for (const id of looks) expect(portfolio.directions).toContain(id);
    // The same request keeps its look.
    const text = 'create a portfolio website for me, my name is Ana Silva';
    expect(pickDirection(readAsk(text), undefined, text).id).toBe(pickDirection(readAsk(text), undefined, text).id);
  });

  it('chooses among the directions made for who it is for, or what it is about', () => {
    const pick = (text: string) => pickDirection(readAsk(text), undefined, text).id;
    expect(pick('portfolio website for an architect')).toBe('swiss-split');
    expect(['console-dark', 'playable-paper']).toContain(pick('create a portfolio for me, I am a software engineer'));
    expect(pick('a minimal portfolio for a UX designer')).toBe('index-light');
    expect(pick('a bold portfolio for a graphic designer')).toBe('kinetic-poster');
    expect(pick('website for my restaurant')).toBe('quiet-luxury');
    expect(pick('website for our marketing agency')).toBe('studio-dark');
    expect(pick('a site for our coffee shop')).toBe('warm-catalog');
  });

  it('never reads a short tag inside a longer word, such as "ai" in a name', () => {
    // "Aisha" once matched the AI-product tag and broke the choice.
    const text = 'create a portfolio website for me my name is Aisha Khan';
    expect(recipeIds(pickRecipe(readAsk(text)))).toContain(pickDirection(readAsk(text), undefined, text).id);
    expect(pickDirection(readAsk('a page about our team and the space we work in')).id).not.toBe('quiet-luxury');
  });

  it('follows the words that say how it should feel', () => {
    expect(pickDirection(readAsk('a luxury website for our villa rentals')).id).toBe('quiet-luxury');
    expect(pickDirection(readAsk('a landing page for our developer API platform, dark')).theme).toBe('dark');
    expect(pickDirection(readAsk('build a habit tracker app')).id).toBe('mono-app');
  });

  it('describes the kit with the import paths of the project it is in', () => {
    expect(kitApi(TSX_KIT)).toContain('from src/kit/motion (a relative path');
    expect(kitApi(TSX_KIT)).toContain('imported once in src/main.tsx');
    expect(Object.keys(KIT_TSX).sort()).toEqual(['src/kit/attrs.d.ts', 'src/kit/attrs.js', 'src/kit/kit.css', 'src/kit/motion.tsx', 'src/kit/scroll.tsx', 'src/kit/ui.tsx']);
    expect(Object.keys(KIT_JSX).sort()).toEqual(['src/kit/attrs.js', 'src/kit/kit.css', 'src/kit/motion.jsx', 'src/kit/scroll.jsx', 'src/kit/ui.jsx']);
    // The plain-page script as a module, for React pages built from the section library.
    expect(KIT_TSX['src/kit/attrs.js']).toContain('export function startKit()');
    expect(KIT_TSX['src/kit/attrs.js']).not.toMatch(/^\(\(\) => \{/m);
    // In JavaScript projects the kit's files reach one another with the extension.
    expect(KIT_JSX['src/kit/ui.jsx']).toContain('from "./motion.jsx"');
    expect(KIT_JSX['src/kit/motion.jsx']).not.toMatch(/: (?:number|string|ReactNode)\b|import type/);
  });

  it('is generated from its sources (run node scripts/gen-kit.mjs after changing design-kit/)', () => {
    const run = spawnSync(process.execPath, ['scripts/gen-kit.mjs', '--check'], { cwd: core, encoding: 'utf8' });
    expect(run.stdout + run.stderr).toContain('up to date');
  });

  it('compiles in a strict React + TypeScript project, as Vite makes them', () => {
    const dir = path.join(core, '.kit-check');
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(path.join(dir, 'src', 'kit'), { recursive: true });
    try {
      for (const [file, content] of Object.entries(KIT_TSX)) writeFileSync(path.join(dir, file), content);
      writeFileSync(
        path.join(dir, 'src', 'page.tsx'),
        `import { CountUp, ease, Lines, Marquee, Parallax, Pinned, PointerTilt, Reveal, ScrollHighlight, span, Stagger, WordCycle } from './kit/motion';
import { HorizontalScroll, StackSection, StackSections } from './kit/scroll';
import { Choices, EnquiryForm, Faq, Field, Frame, PillNav, SiteNav, StatStrip, Timeline } from './kit/ui';

export function Page() {
  return (
    <main>
      <SiteNav variant="bar" brand="Studio" links={[{ href: '#work', label: 'Work' }]} cta={{ href: '#contact', label: 'Contact' }} menuFooter={<small>Hi</small>} />
      <PillNav brand="Studio" links={[{ href: '#work', label: 'Work' }]} cta={{ href: '#contact', label: 'Contact' }} />
      <PointerTilt max={1.6} shift={20}><Frame alt="Courtyard" ratio="3 / 4" radius={4} drift={50} scrim="bottom" fallback="dusk" caption="Courtyard" outside={<div>card</div>} /></PointerTilt>
      <Frame src="/a.jpg" alt="A" tone="saturate(.82)" />
      <Parallax distance={80} className="ghost">01</Parallax>
      <StackSections tilt={25}>
        <StackSection id="top" nav="light" style={{ background: '#eee' }}>one</StackSection>
        <StackSection id="about" nav="dark" className="dark">two</StackSection>
      </StackSections>
      <HorizontalScroll header={<h2>Work</h2>} counter itemWidth="320px" gap={24}>{[1, 2, 3].map((n) => <article key={n}>{n}</article>)}</HorizontalScroll>
      <Timeline steps={[{ meta: '2024', title: 'Started', text: 'First step', highlight: true }]} align="alternate" />
      <EnquiryForm variant="box" fields={[{ name: 'name', label: 'Name', required: true }, { name: 'email', label: 'Email', type: 'email', required: true }]} choices={{ name: 'topic', label: 'About', options: ['A', 'B'] }} onSubmit={(data) => console.log(data)} />
      <Field name="solo" label="Solo" />
      <Choices name="pick" label="Pick" options={['x', 'y']} multiple />
      <Lines as="h1" lines={['Built to', <em key="e">outlast</em>]} className="hero" />
      <Reveal as="p" delay={120} id="intro">Hello <WordCycle words={['homes', 'studios']} /></Reveal>
      <Stagger className="grid"><div>a</div><div>b</div></Stagger>
      <Marquee items={['Design', 'Build']} duration={28} />
      <StatStrip stats={[{ value: <CountUp to={12} format={(n) => Math.round(n) + '+'} />, label: 'Projects' }]} />
      <Pinned height="200vh">{(p) => <div style={{ opacity: ease(span(p, 0.2, 0.6)) }} />}</Pinned>
      <ScrollHighlight text="Words light up as they are read" accent={['light']} />
      <Faq items={[{ q: 'Why?', a: 'Because.' }]} />
    </main>
  );
}
`,
      );
      // The compiler options of today's create-vite react-ts template.
      writeFileSync(
        path.join(dir, 'tsconfig.json'),
        JSON.stringify({
          compilerOptions: {
            target: 'ES2022',
            lib: ['ES2022', 'DOM', 'DOM.Iterable'],
            module: 'ESNext',
            moduleResolution: 'bundler',
            jsx: 'react-jsx',
            strict: true,
            noEmit: true,
            skipLibCheck: true,
            verbatimModuleSyntax: true,
            moduleDetection: 'force',
            noUnusedLocals: true,
            noUnusedParameters: true,
            erasableSyntaxOnly: true,
            noFallthroughCasesInSwitch: true,
            noUncheckedSideEffectImports: true,
            types: [],
          },
          include: ['src'],
        }),
      );
      const tsc = path.resolve(core, '..', '..', 'node_modules', 'typescript', 'bin', 'tsc');
      const run = spawnSync(process.execPath, [tsc, '-p', dir], { encoding: 'utf8' });
      expect(run.stdout + run.stderr).toBe('');
      expect(run.status).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);

  it('has a designed portfolio starter for every portfolio direction, and it compiles in a strict project', () => {
    const portfolio = recipeById('portfolio')!;
    expect(portfolio.directions.filter((id) => !LOOKS[id])).toEqual([]);
    const dir = path.join(core, '.starter-check');
    rmSync(dir, { recursive: true, force: true });
    try {
      for (const id of portfolio.directions) {
        const project = path.join(dir, id);
        mkdirSync(path.join(project, 'src', 'kit'), { recursive: true });
        for (const [file, content] of Object.entries(KIT_TSX)) writeFileSync(path.join(project, file), content);
        const files = portfolioStarter(id, 'Ana Marie Okafor', 'Product designer in Lagos.');
        for (const [file, content] of Object.entries(files)) {
          mkdirSync(path.dirname(path.join(project, file)), { recursive: true });
          writeFileSync(path.join(project, file), content);
        }
        // Each look's fonts and palette, and only the kit's components on the page.
        expect(files['index.html']).toContain(LOOKS[id]!.fonts);
        expect(files['src/index.css']).toContain(`--color-accent: ${LOOKS[id]!.accent};`);
        expect(unlayeredRules(files['src/index.css']!)).toEqual([]);
        expect(files['src/pages/Home.tsx']).not.toMatch(/data-k-|data-lucide|<svg/);
        writeFileSync(path.join(project, 'src', 'router.d.ts'), "declare module 'react-router' { export function Outlet(): import('react').ReactElement; }\n");
        writeFileSync(
          path.join(project, 'tsconfig.json'),
          JSON.stringify({
            compilerOptions: { target: 'ES2022', lib: ['ES2022', 'DOM', 'DOM.Iterable'], module: 'ESNext', moduleResolution: 'bundler', jsx: 'react-jsx', strict: true, noEmit: true, skipLibCheck: true, verbatimModuleSyntax: true, moduleDetection: 'force', noUnusedLocals: true, noUnusedParameters: true, erasableSyntaxOnly: true, types: [] },
            include: ['src'],
          }),
        );
        const tsc = path.resolve(core, '..', '..', 'node_modules', 'typescript', 'bin', 'tsc');
        const run = spawnSync(process.execPath, [tsc, '-p', project], { encoding: 'utf8' });
        expect(run.stdout + run.stderr, id).toBe('');
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 240_000);
});

describe('the library markup as JSX', () => {
  it('gives number props numbers: rows="4" on a textarea failed a build', async () => {
    const { htmlToJsx } = await import('../src/design/jsx');
    expect(htmlToJsx('<textarea name="m" rows="4"></textarea>').jsx).toContain('rows={4}');
    expect(htmlToJsx('<input maxlength="80" />').jsx).toContain('maxLength={80}');
  });
});
