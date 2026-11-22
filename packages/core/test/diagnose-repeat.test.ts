import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CheckpointStore, FileReadTracker } from '../src/agent/state';
import { diagnoseTool } from '../src/node/diagnose';
import { LocalWorkspace } from '../src/node/local-workspace';
import { detectShell } from '../src/node/shell';
import { isPrepared, type ToolContext } from '../src/tools/types';

describe('diagnose with nothing changed since the last one (21 Nov: 10 of 23 repeated)', () => {
  it('says so with the earlier result instead of running again, and runs again once a file changes', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'fac-diag-'));
    writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'app', dependencies: { 'left-pad': '1.3.0' } }));
    mkdirSync(path.join(root, 'src'));
    writeFileSync(path.join(root, 'src', 'main.ts'), 'export const a = 1;\n');
    const ws = new LocalWorkspace(root);
    const ctx = { workspace: ws, signal: new AbortController().signal, files: new FileReadTracker(), checkpoints: new CheckpointStore() } as unknown as ToolContext;
    const tool = diagnoseTool(detectShell());
    const call = async () => {
      const prepared = await tool.prepare({}, ctx);
      return isPrepared(prepared) ? { ran: true, ...(await prepared.run()) } : { ran: false, ...prepared };
    };
    const first = await call();
    expect(first.ran).toBe(true);
    expect(first.content).toContain('Dependencies are not installed');
    const second = await call();
    expect(second.ran).toBe(false);
    expect(second.content).toMatch(/^Not run again: no file it checks has changed since the last diagnose of the project/);
    expect(second.content).toContain('Dependencies are not installed');
    expect(second.summary).toBe(`unchanged: ${first.summary}`);
    // A changed source file: it runs again.
    await new Promise((resolve) => setTimeout(resolve, 20));
    writeFileSync(path.join(root, 'src', 'main.ts'), 'export const a = 2;\n');
    expect((await call()).ran).toBe(true);
  });
});
