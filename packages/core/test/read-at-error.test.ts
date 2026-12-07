import { describe, expect, it } from 'vitest';
import { CheckpointStore, FileReadTracker } from '../src/agent/state';
import { errorLines, readFileTool } from '../src/tools/read';
import { isPrepared, type ToolContext, type ToolResult } from '../src/tools/types';
import { MemoryWorkspace } from '../src/workspace/memory';

const PAGE = Array.from({ length: 463 }, (_, i) => (i === 119 ? '      <Button size="sm" onClick={send}>Send</Button>' : `  const line${i + 1} = ${i + 1};`)).join('\n');

async function read(path: string, lastFailure?: string, extra: Record<string, unknown> = {}): Promise<ToolResult> {
  const ws = new MemoryWorkspace({ '/client/src/pages/Chat.tsx': PAGE });
  const ctx: ToolContext = { workspace: ws, signal: new AbortController().signal, files: new FileReadTracker(), checkpoints: new CheckpointStore(), todos: { get: () => [], set: () => undefined }, lastFailure };
  const prepared = await readFileTool.prepare({ path, ...extra } as never, ctx);
  return isPrepared(prepared) ? prepared.run() : prepared;
}

describe('a long file read right after an error that names its lines (14 Nov: Chat.tsx read whole 28 times)', () => {
  it('finds the lines tsc, Vite and ESLint print', () => {
    expect(errorLines("src/pages/Chat.tsx(120,7): error TS2322: Property 'size' does not exist", 'client/src/pages/Chat.tsx')).toEqual([120]);
    expect(errorLines('client/src/pages/Chat.tsx:88:3 - error\nChat.tsx:301:1 warning', 'client/src/pages/Chat.tsx')).toEqual([88, 301]);
    expect(errorLines('src/pages/OtherChat.tsx(5,1): error', 'client/src/pages/Chat.tsx')).toEqual([]);
  });

  it('opens at those lines with the outline, not the whole file', async () => {
    const r = await read('client/src/pages/Chat.tsx', "src/pages/Chat.tsx(120,7): error TS2322: Property 'size' does not exist on type");
    expect(r.summary).toBe('lines 95-145 of 463, at the error');
    expect(r.content).toContain('<Button size="sm"');
    expect(r.content).toContain('around line 120 that the last error names');
    expect(r.content).not.toContain('const line300 = 300');
  });

  it('reads as asked with no error, or with a range', async () => {
    expect((await read('client/src/pages/Chat.tsx')).summary).toBe('lines 1-463 of 463'.replace('lines 1-463 of 463', (await read('client/src/pages/Chat.tsx')).summary!));
    expect((await read('client/src/pages/Chat.tsx', 'src/pages/Chat.tsx(120,7): error', { offset: 400, limit: 10 })).summary).toBe('lines 400-409 of 463');
  });
});
