import { describe, expect, it } from 'vitest';
import { FileReadTracker } from '../src/agent/state';
import { APP_KIT_TSX } from '../src/design/appKit';
import { writeFileTool } from '../src/tools/write';
import { MemoryWorkspace } from '../src/workspace/memory';

const PET = "Make a booking app for a small pet grooming salon: today's appointments, add, edit or cancel a booking. Front end only, save in the browser.";
const STORE = "export function load() {\n  return JSON.parse(localStorage.getItem('bookings') ?? '[]');\n}\n";

async function write(ws: MemoryWorkspace, path: string, content: string, request = PET): Promise<string> {
  const ctx = { workspace: ws, signal: new AbortController().signal, files: new FileReadTracker(), checkpoints: { record() {} }, todos: { get: () => [], set() {} }, request } as never;
  const prepared = await writeFileTool.prepare!({ path, content }, ctx);
  return 'content' in prepared ? prepared.content : 'written';
}

describe('a store of records written by hand before add_records (the pet salon and the tuition app, 28 Nov)', () => {
  it('is sent back once with what to use instead, and written on the second try', async () => {
    const ws = new MemoryWorkspace({ 'package.json': '{}', 'src/components/ui.tsx': APP_KIT_TSX });
    const first = await write(ws, 'src/lib/bookings.ts', STORE);
    expect(first).toContain('Call add_records for each kind first');
    expect(await write(ws, 'src/lib/bookings.ts', STORE)).toBe('written');
  });

  it('is left alone once add_records has been used, outside a kit app, without localStorage, or when nothing is kept', async () => {
    const used = new MemoryWorkspace({ 'package.json': '{}', 'src/components/ui.tsx': APP_KIT_TSX, 'src/lib/records.ts': 'export {};' });
    expect(await write(used, 'src/lib/totals.ts', STORE)).toBe('written');
    const plain = new MemoryWorkspace({ 'package.json': '{}' });
    expect(await write(plain, 'src/lib/bookings2.ts', STORE)).toBe('written');
    const kit = new MemoryWorkspace({ 'package.json': '{}', 'src/components/ui.tsx': APP_KIT_TSX });
    expect(await write(kit, 'src/lib/format.ts', 'export const rupees = (n: number) => n.toFixed(0);\n')).toBe('written');
    expect(await write(kit, 'src/lib/theme.ts', STORE, 'A one-page site for my bakery with our menu and opening hours.')).toBe('written');
  });
});
