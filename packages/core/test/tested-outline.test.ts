import { describe, expect, it } from 'vitest';
import { FileReadTracker } from '../src/agent/state';
import { wholeReadInView } from '../src/agent/view';
import type { Message } from '../src/types';
import { SHOP_DESK_FILES } from '../src/node/shopDeskFiles';
import { outlineOf } from '../src/tools/outline';
import { readFileTool } from '../src/tools/read';
import { MemoryWorkspace } from '../src/workspace/memory';

describe('a finished, tested file is read as its outline', () => {
  const billing = SHOP_DESK_FILES['src/desk/pages/Billing.jsx']!;

  it('names what is in the screen, with line numbers, in a fraction of its size', () => {
    const outline = outlineOf(billing).join('\n');
    expect(outline).toMatch(/- line \d+: Billing/);
    expect(outline).toMatch(/- {3}line \d+: \w+/);
    expect(outline.length).toBeLessThan(billing.length / 4);
  });

  it('gives the code for the lines asked for, and the whole file once it has been changed', async () => {
    const ws = new MemoryWorkspace();
    await ws.writeFile('/src/desk/pages/Billing.jsx', billing);
    const files = new FileReadTracker();
    const abs = ws.resolve('src/desk/pages/Billing.jsx');
    files.markTested(abs, billing);
    const read = async (args: { path: string; offset?: number; limit?: number }) => {
      const ctx = { workspace: ws, files, signal: new AbortController().signal } as never;
      const prepared = (await readFileTool.prepare(args, ctx)) as { run(): Promise<{ content: string }> };
      return ('run' in prepared ? await prepared.run() : (prepared as { content: string })).content;
    };
    const path = 'src/desk/pages/Billing.jsx';
    expect(await read({ path })).toContain('finished and tested');
    expect(await read({ path, offset: 1, limit: 20 })).toContain('import');
    await ws.writeFile(abs, `${billing}\n// changed\n`);
    expect(await read({ path })).toContain('// changed');
  });

  it('gives the code when the whole file is asked for again after its outline (17 Dec: refused twice, then cat)', async () => {
    const ws = new MemoryWorkspace();
    await ws.writeFile('/src/desk/pages/Billing.jsx', billing);
    const files = new FileReadTracker();
    files.markTested(ws.resolve('src/desk/pages/Billing.jsx'), billing);
    const read = async (path: string) => {
      const ctx = { workspace: ws, files, signal: new AbortController().signal } as never;
      const prepared = (await readFileTool.prepare({ path }, ctx)) as { run(): Promise<{ content: string }> };
      return (await prepared.run()).content;
    };
    expect(await read('src/desk/pages/Billing.jsx')).toContain('instead of the code:');
    const second = await read('src/desk/pages/Billing.jsx');
    expect(second).not.toContain('instead of the code:');
    expect(second).toContain('import');
  });

  it('is not taken for the code being in view', () => {
    const outline = `src/desk/pages/Billing.jsx is finished and tested, unchanged since FreeAgentCoder wrote it (300 lines), so here is what is in it instead of the code:\n- line 1: Billing`;
    const history: Message[] = [
      { role: 'assistant', content: '', toolCalls: [{ id: 'r', name: 'read_file', args: { path: 'src/desk/pages/Billing.jsx' } }] },
      { role: 'tool', toolCallId: 'r', name: 'read_file', content: outline },
    ];
    expect(wholeReadInView(history, 'src/desk/pages/Billing.jsx')).toBeUndefined();
    const code: Message[] = [
      { role: 'assistant', content: '', toolCalls: [{ id: 'r', name: 'read_file', args: { path: 'src/a.ts' } }] },
      { role: 'tool', toolCallId: 'r', name: 'read_file', content: '1\texport const a = 1;' },
    ];
    expect(wholeReadInView(code, 'src/a.ts')).toBe(0);
  });
});
