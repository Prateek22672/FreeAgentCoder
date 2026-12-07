import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LocalWorkspace } from '../src/node/local-workspace';
import { addResource } from '../src/node/resource';
import { writeFiles } from '../src/node/scaffold';
import { tailwindCheck, themeColours } from '../src/node/tailwindCheck';

let root: string;
beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'tw-'));
});
afterAll(() => rm(root, { recursive: true, force: true }));

async function filesIn(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const at = path.join(dir, e.name);
    if (e.isDirectory() && e.name !== 'node_modules') out.push(...(await filesIn(at)));
    else if (e.isFile()) out.push(at);
  }
  return out;
}

async function check(dir: string): Promise<string[]> {
  const found = await tailwindCheck(new LocalWorkspace(root), { dir, name: path.basename(dir) }, await filesIn(dir));
  return found.map((p) => `${p.file}:${p.line} ${p.message.split(' name')[0]}`);
}

async function project(name: string, files: Record<string, string>): Promise<string> {
  const dir = path.join(root, name);
  for (const [rel, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(dir, rel)), { recursive: true });
    await writeFile(path.join(dir, rel), text);
  }
  return dir;
}

const THEME = '@import "tailwindcss";\n@theme {\n  --color-ink: #111;\n  --color-paper: #fff;\n  --color-accent: #c2562b;\n  --color-accent-text: var(--color-accent);\n  @keyframes rise { from { opacity: 0 } to { opacity: 1 } }\n  --color-brand-500: #f60;\n}\n@utility text-muted { color: rgb(0 0 0 / .6); }\n';

describe('Tailwind colours the project never defines', () => {
  it('reads the colours of every @theme block, past the braces of @keyframes inside one', () => {
    const { colours, utilities } = themeColours(THEME);
    expect([...colours]).toEqual(['ink', 'paper', 'accent', 'accent-text', 'brand-500']);
    expect([...utilities]).toEqual(['text-muted']);
  });

  it('finds the classes Tailwind would drop, and leaves defined, default, arbitrary and non-colour ones alone', async () => {
    const dir = await project('one', {
      'src/index.css': THEME,
      'src/pages/Notes.tsx': [
        'export function Notes() {',
        '  return (',
        '    <section className="mx-auto max-w-4xl px-5 py-12 text-ink">',
        '      <form className="rounded-2xl border border-line bg-bg p-6 shadow-sm">',
        '        <span className="text-muted text-sm">optional</span>',
        '        <button className="bg-accent text-on-accent ring-2 ring-offset-2 ring-offset-paper focus:border-accent">Add</button>',
        '        <p className="text-ink/60 border-ink/10 bg-red-50 text-red-800 bg-[#fafafa] text-[13px] bg-(--brand) text-balance border-t border-dashed bg-transparent text-accent-text bg-brand-500 text-shadow-sm">ok</p>',
        // A class built at run time is never judged.
        '        <i className={`bg-${tone}`} />',
        '      </form>',
        '    </section>',
        '  );',
        '}',
      ].join('\n'),
    });
    expect(await check(dir)).toEqual(['src/pages/Notes.tsx:4 border-line, bg-bg, text-on-accent']);
  });

  it("in an app whose design was composed, finds colours and fonts written past its tokens; elsewhere it leaves them", async () => {
    const page = [
      'export function Promo() {',
      '  return (',
      '    <div className="bg-surface rounded-card">',
      '      <h2 className="text-[#ff0066] font-[\'Comic_Sans_MS\']">Sale</h2>',
      "      <p style={{ color: '#333333', padding: 8 }}>Today only</p>",
      '      <span className="bg-[var(--color-accent)] text-[13px]">ok</span>',
      '    </div>',
      '  );',
      '}',
    ].join('\n');
    const composed = await project('composed', { 'src/index.css': `@import "tailwindcss";\n/* This app's design: Soft SaaS. */\n@theme { --color-surface: #fff; --radius-card: 16px; }`, 'src/Promo.tsx': page });
    expect(await check(composed)).toEqual(["src/Promo.tsx:4 text-[#ff0066], font-['Comic_Sans_MS'], color: '#333333: a colour or font outside this app's design. Use its tokens (bg-accent, text-muted, bg-surface, font-display…; see the Design part of AGENTS.md), so the whole app stays one design; a colour it lacks goes under @theme in src/index.css."]);
    const plain = await project('plain', { 'src/index.css': '@import "tailwindcss";\n@theme { --color-surface: #fff; --radius-card: 16px; }', 'src/Promo.tsx': page });
    expect(await check(plain)).toEqual([]);
  });

  it('finds a gradient in an app whose design was composed', async () => {
    const tile = ['export function Tile() {', '  return <div className="bg-gradient-to-br from-accent to-surface rounded-card">Sales</div>;', '}'].join('\n');
    const composed = await project('gradient', { 'src/index.css': `@import "tailwindcss";\n/* This app's design: Shop desk. */\n@theme { --color-surface: #fff; --color-accent: #183e2b; }`, 'src/Tile.tsx': tile });
    const found = await check(composed);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('src/Tile.tsx:2 bg-gradient-to-br: a gradient');
  });

  it('stays out of a project with a tailwind.config, whose colours it cannot see', async () => {
    const dir = await project('configured', { 'tailwind.config.js': 'export default {}', 'src/index.css': '@import "tailwindcss";', 'src/A.tsx': '<div className="bg-brand" />' });
    expect(await check(dir)).toEqual([]);
  });

  it("passes every starter's own pages", async () => {
    const made: Record<string, string> = {};
    for (const [folder, kind, name, description] of [
      ['fullstack', 'fullstack', 'SpendWise', 'Track what I spend.'],
      ['salon', 'react', 'Glow Hair Salon', 'A hair salon in Pune with cuts, colour and bridal styling.'],
      ['habits', 'react', 'Habit Tracker', 'Track daily habits.'],
      ['booking', 'fullstack', 'Glow Hair Salon', 'Book a haircut at a salon in Pune.'],
      ['desk', 'react', '1 Gram Jewelry Shop', 'A jewellery shop desk with inventory, billing with GST invoices and pricing margins.'],
    ] as const) {
      const dir = path.join(root, folder);
      await writeFiles(kind, dir, name, description);
      made[folder] = dir;
    }
    await writeFiles('react', path.join(root, 'me'), 'Asha Rao', 'My portfolio as a product designer.', 'portfolio');
    made.me = path.join(root, 'me');
    // The page add_resource writes uses only the colours the starter defines.
    const added = await addResource(
      new LocalWorkspace(root),
      { name: 'expense', project: 'fullstack', fields: [{ name: 'title', type: 'text', required: true }, { name: 'paid', type: 'boolean' }, { name: 'kind', type: 'choice', options: ['a', 'b'] }] },
      { checkpoints: { record: () => undefined } },
    );
    expect(added).toMatch(/^Added expenses/);
    for (const [folder, dir] of Object.entries(made)) {
      const client = folder === 'fullstack' || folder === 'booking' ? path.join(dir, 'client') : dir;
      expect({ folder, problems: await check(client) }).toEqual({ folder, problems: [] });
    }
  }, 120_000);
});
