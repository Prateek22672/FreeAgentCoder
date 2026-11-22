import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadProjectInstructions, projectRules } from '../src/node/project';

const dir = mkdtempSync(path.join(tmpdir(), 'fac-rules-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function project(name: string, files: Record<string, string>): string {
  const root = path.join(dir, name);
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  }
  return root;
}

describe('the dot-agents folder (the owner, 22 Nov)', () => {
  it('reads .agents rules and the memory a stopped task left, first among the other agents\' rules', async () => {
    const root = project('dot-agents', {
      'AGENTS.md': '# Shop\nnpm run build checks it.',
      '.agents/rules.md': 'Never add a package without asking.',
      '.agents/memory/where-it-stands.md': '# Where the last task stands\n- It was on: Wire the returns screen',
      '.clinerules': 'Use tabs.',
    });
    const loaded = await loadProjectInstructions(root);
    expect(loaded!.content).toContain('### .agents/rules.md\nNever add a package without asking.');
    expect(loaded!.content).toContain('### .agents/memory/where-it-stands.md\n# Where the last task stands');
    expect(loaded!.content.indexOf('.agents/rules.md')).toBeLessThan(loaded!.content.indexOf('.clinerules'));
  });
});

describe("rules people bring from other agents' files", () => {
  it('reads Cline, Roo, Kilo and Cursor rules in order, once each, after AGENTS.md', async () => {
    const root = project('mixed', {
      'AGENTS.md': '# Notes\nUse pnpm.',
      '.clinerules/01-style.md': 'Use tabs.',
      '.clinerules/workflows/release.md': 'Run the release.',
      '.roo/rules/testing.md': 'Write a test for each fix.',
      '.roorules': 'Ignored: .roo/rules is there.',
      '.kilocode/rules/copy.md': 'Use tabs.',
      '.cursor/rules/api.mdc': '---\nglobs: server/**/*.ts\nalwaysApply: false\n---\nValidate every request body.',
    });
    const loaded = await loadProjectInstructions(root);
    expect(loaded!.file).toBe('AGENTS.md + 3 rules files (.clinerules/01-style.md, .roo/rules/testing.md, .cursor/rules/api.mdc)');
    const text = loaded!.content;
    expect(text.indexOf('Use pnpm.')).toBeLessThan(text.indexOf('Use tabs.'));
    expect(text.match(/Use tabs\./g)).toHaveLength(1);
    expect(text).not.toContain('Run the release.');
    expect(text).not.toContain('Ignored');
    expect(text).toContain('### .cursor/rules/api.mdc (when working on server/**/*.ts)\nValidate every request body.');
  });

  it('works with rules alone, and keeps to one cap', async () => {
    const root = project('rules-only', { '.windsurfrules': 'Prefer small functions.', '.clinerules': 'x'.repeat(5_000) });
    const loaded = await loadProjectInstructions(root);
    expect(loaded!.file).toContain('2 rules files');
    const capped = await projectRules(root, 3_000);
    expect(capped!.content).toContain('over the 3,000-character cap');
    expect(capped!.content.length).toBeLessThan(3_300);
  });

  it('is nothing for a project with no rules', async () => {
    expect(await projectRules(project('plain', { 'README.md': '# Hi' }))).toBeNull();
  });
});
