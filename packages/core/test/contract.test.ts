import { describe, expect, it } from 'vitest';
import { apiSurface, contractNote, sharedFilesWritten } from '../src/agent/contract';
import { MemoryWorkspace } from '../src/workspace/memory';
import type { Message } from '../src/types';

/**
 * 21 Nov: types.ts and store.ts were written first, then ten pages over twenty steps from memory of their API, which
 * drifted (62 type errors). Every request now carries the shared files' API as it is on disk.
 */

const STORE = `import { create } from 'zustand';
import type { JewelryItem, PricingRule } from '../types';

// The shop's state.
interface StoreState {
  inventory: JewelryItem[];
  addInventoryItem: (item: Omit<JewelryItem, 'id'>) => void;
  /** Rules for margins. */
  pricingRules: PricingRule[];
  billingHistory: { id: string; total: number }[];
  checkout: (customer: { name: string; phone: string }) => string;
}

export const useStore = create<StoreState>()((set, get) => ({
  inventory: [],
  addInventoryItem: (item) => set((s) => ({ inventory: [...s.inventory, { ...item, id: crypto.randomUUID() }] })),
  pricingRules: [],
  billingHistory: [],
  checkout: () => 'INV-1',
}));

export function sellingPrice(item: JewelryItem, rules: PricingRule[]): number {
  return item.costPrice;
}
`;

const TYPES = `export type Category =
  | 'coins'
  | 'rings';

export interface PricingRule {
  id: string;
  appliesTo: 'all' | 'category';
  marginValue: number;
}
`;

function write(id: string, path: string, isError = false): Message[] {
  return [
    { role: 'assistant', content: '', toolCalls: [{ id, name: 'write_file', args: { path, content: 'x' } }] },
    { role: 'tool', toolCallId: id, name: 'write_file', content: isError ? 'Not written.' : `Created ${path}.`, ...(isError ? { isError: true } : {}) },
  ] as Message[];
}

describe("the shared code's API in every request", () => {
  it('lists the shared files the task wrote, newest first, and leaves out pages and failed writes', () => {
    const messages = [...write('a', 'src/types.ts'), ...write('b', './src/lib/store.ts'), ...write('c', 'src/pages/Home.tsx'), ...write('d', 'src/hooks/useCart.ts', true)];
    expect(sharedFilesWritten(messages)).toEqual(['src/lib/store.ts', 'src/types.ts']);
  });

  it('reads every member of a type, arrows and generics included, and each export as one line', () => {
    const surface = apiSurface(STORE);
    expect(surface[0]).toBe(
      "interface StoreState { inventory: JewelryItem[]; addInventoryItem: (item: Omit<JewelryItem, 'id'>) => void; pricingRules: PricingRule[]; billingHistory: { id: string; total: number }[]; checkout: (customer: { name: string; phone: string }) => string }",
    );
    expect(surface).toContain('export const useStore = create<StoreState>()((set, get) => (');
    expect(surface).toContain('export function sellingPrice(item: JewelryItem, rules: PricingRule[]): number');
    expect(apiSurface(TYPES)).toEqual(["export type Category = | 'coins' | 'rings';", "export interface PricingRule { id: string; appliesTo: 'all' | 'category'; marginValue: number }"]);
  });

  it('sends the files as they are on disk now, and nothing when no shared file was written', async () => {
    const ws = new MemoryWorkspace({ '/src/types.ts': TYPES, '/src/lib/store.ts': STORE });
    const note = await contractNote(ws, [...write('a', 'src/types.ts'), ...write('b', 'src/lib/store.ts')]);
    expect(note?.role).toBe('user');
    expect(note?.content).toContain('The shared code as it is on disk now');
    expect(note?.content).toContain('src/lib/store.ts\n  interface StoreState {');
    expect(note?.content).toContain('billingHistory');
    expect(note?.content).toContain('src/types.ts\n  export type Category');
    expect(await contractNote(ws, write('c', 'src/pages/Home.tsx'))).toBeUndefined();
  });
});
