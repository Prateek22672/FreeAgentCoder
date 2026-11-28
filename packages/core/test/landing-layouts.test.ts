import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lookHomeTsx, lookSiteTs, landingKey, pickLanding, type HeroKind, type LandingLayout } from '../src/design/appLook';
import { APP_KIT_TSX } from '../src/design/appKit';
import { APP_SECTIONS_TSX } from '../src/design/appSections';
import { APP_WIDGETS_TSX } from '../src/design/appWidgets';
import { missingNames } from '../src/tools/imports';
import { syntaxError } from '../src/util/syntax';
import { MemoryWorkspace } from '../src/workspace/memory';

const HEROES: HeroKind[] = ['glass-kpi', 'product-glow', 'floating', 'split', 'editorial', 'minimal'];
const LAYOUTS: LandingLayout[] = [];
for (const features of ['bento', 'rows', 'grid'] as const) for (const steps of ['row', 'timeline'] as const) for (const cta of ['panel', 'band'] as const) LAYOUTS.push({ features, steps, cta, facts: features === 'rows' ? ['Works on your phone and computer', 'Kept on this device'] : undefined });

function kit(): Record<string, string> {
  return {
    'src/components/ui.tsx': APP_KIT_TSX,
    'src/components/widgets.tsx': APP_WIDGETS_TSX,
    'src/components/sections.tsx': APP_SECTIONS_TSX,
    'src/data/site.ts': lookSiteTs('Paws', 'A pet grooming salon', false, true),
  };
}

describe('landing pages laid out in more than one way (the owner, 28 Nov: hero, bento, three steps, panel every time)', () => {
  it('writes every layout with every hero as code that parses and imports only what the kit has', async () => {
    const ws = new MemoryWorkspace(kit());
    for (const layout of LAYOUTS) {
      for (const hero of HEROES) {
        const page = lookHomeTsx(false, hero, layout);
        const where = `${hero} ${landingKey(layout)}`;
        expect(syntaxError('src/pages/Home.tsx', page), where).toBeUndefined();
        expect(await missingNames(ws, '/src/pages/Home.tsx', page), where).toEqual([]);
      }
    }
  });

  it('varies by project, keeps away from the last two, and gives a business people visit no product bento', () => {
    const keys = ['Paws', 'Ledgerly', 'Pulse', 'Taskbloom', 'Learnly', 'Vault', 'Atelier', 'Bloom'].map((seed) => landingKey(pickLanding(false, false, true, seed)));
    expect(new Set(keys).size).toBeGreaterThanOrEqual(5);
    const first = landingKey(pickLanding(false, false, true, 'Paws'));
    expect(landingKey(pickLanding(false, false, true, 'Paws', [first]))).not.toBe(first);
    for (const seed of ['Paws', 'Glow', 'Smile Dental', 'Spice Route']) expect(pickLanding(true, false, true, seed).features).not.toBe('bento');
    // Only true facts, and the account one only with accounts.
    expect(pickLanding(false, true, false, 'x').facts ?? ['Your own account, from anywhere']).toContain('Your own account, from anywhere');
  });

  const base = process.env.FAC_TYPECHECK_BASE;
  it.skipIf(!base || !existsSync(path.join(base ?? '', 'node_modules')))('compiles strictly in a real project, every layout', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'fac-landing-tsc-'));
    try {
      for (const [file, text] of Object.entries(kit())) {
        mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
        writeFileSync(path.join(dir, file), text);
      }
      mkdirSync(path.join(dir, 'src', 'pages'), { recursive: true });
      LAYOUTS.forEach((layout, i) => writeFileSync(path.join(dir, 'src', 'pages', `Home${i}.tsx`), lookHomeTsx(false, HEROES[i % HEROES.length]!, layout)));
      symlinkSync(path.join(base!, 'node_modules'), path.join(dir, 'node_modules'), 'junction');
      writeFileSync(
        path.join(dir, 'tsconfig.json'),
        JSON.stringify({ compilerOptions: { target: 'es2023', lib: ['ES2023', 'DOM'], module: 'esnext', moduleResolution: 'bundler', jsx: 'react-jsx', strict: true, noUnusedLocals: true, noEmit: true, skipLibCheck: true, isolatedModules: true, types: ['vite/client'] }, include: ['src'] }),
      );
      let output = '';
      try {
        execSync(`"${path.join(base!, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc')}" -p tsconfig.json`, { cwd: dir, stdio: 'pipe', encoding: 'utf8' });
      } catch (error) {
        output = String((error as { stdout?: string }).stdout ?? error);
      }
      expect(output).toBe('');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 180_000);
});
