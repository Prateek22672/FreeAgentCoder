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
    expect(note?.content).toContain('A summary of your shared files, read from disk just now');
    expect(note?.content).not.toContain('Use exactly');
    expect(note?.content).toContain('src/lib/store.ts\n  interface StoreState {');
    expect(note?.content).toContain('billingHistory');
    expect(note?.content).toContain('src/types.ts\n  export type Category');
    expect(await contractNote(ws, write('c', 'src/pages/Home.tsx'))).toBeUndefined();
  });

  // The desk upgrade (8 Dec): the note said only "export const inventoryStore =", so pages and tests called getById,
  // add(name, price, qty) and billingUtils.newLine, none of which existed; types.ts was read 23 times.
  const DESK = `export interface Item {
  id: string;
  stock: number;
}

const KEYS = {
  INVENTORY: 'billing_desk_inventory',
};

export const inventoryStore = {
  getAll(): Item[] {
    const raw = localStorage.getItem(KEYS.INVENTORY);
    return raw ? JSON.parse(raw) : [];
  },
  getItem(itemId: string): Item | undefined {
    return this.getAll().find((i) => i.id === itemId);
  },
  add(item: Item): void {
    if (item.stock < 0) { throw new Error('{'); }
    this.save([...this.getAll(), item]);
  },
  lowStock(threshold = 5): Item[] {
    return this.getAll().filter((i) => i.stock < threshold);
  },
  createReturn(data: {
    invoiceId: string;
    refundMethod: 'cash' | 'upi';
  }): Item {
    return data as never;
  },
  save: (items: Item[]) => localStorage.setItem(KEYS.INVENTORY, JSON.stringify(items)),
  remove: async (itemId) => undefined,
  label: 'Inventory',
};

export function newLine(item: Item, quantity = 1) {
  return { item, quantity };
}

export const billingUtils = {
  calculateTotals(lines: Item[]): {
    subtotal: number;
    total: number;
  } {
    return { subtotal: 0, total: 0 };
  },
  returnLines(data: {
    invoiceId: string;
    items: Array<{
      lineId: string;
      itemId: string;
      name: string;
      quantity: number;
      refundAmount: number;
    }>;
    refundMethod: 'cash' | 'upi';
    notes?: string;
  }): Item[] {
    return [];
  },
};

export class Ledger {
  private entries: string[] = [];
  constructor(private key: string) {}
  record(entry: string): void {
    this.entries.push(entry);
  }
  private flush() {}
  static open(key: string): Ledger {
    return new Ledger(key);
  }
}
`;

  it("lists a store object's and a class's methods with their parameters, without bodies", () => {
    const surface = apiSurface(DESK);
    expect(surface).toContain(
      "export const inventoryStore = { getAll(): Item[]; getItem(itemId: string): Item | undefined; add(item: Item): void; lowStock(threshold = 5): Item[]; createReturn(data: { invoiceId: string; refundMethod: 'cash' | 'upi'; }): Item; save(items: Item[]); remove(itemId); label: 'Inventory' }",
    );
    expect(surface).toContain('export function newLine(item: Item, quantity = 1)');
    // A return type that is an object, and parameters over twelve lines (the desk's calculateTotals and createReturn).
    expect(surface).toContain(
      "export const billingUtils = { calculateTotals(lines: Item[]): { subtotal: number; total: number; }; returnLines(data: { invoiceId: string; items: Array<{ lineId: string; itemId: string; name: string; quantity: number; refundAmount: number; }>; refundMethod: 'cash' | 'upi'; notes?: string; }): Item[] }",
    );
    expect(surface).toContain('export class Ledger { constructor(private key: string); record(entry: string): void; open(key: string): Ledger }');
    expect(surface.join('\n')).not.toContain('localStorage');
  });

  it('reads shared JavaScript files too', async () => {
    const js = "export const cart = {\n  add(id, qty) {\n    return [id, qty];\n  },\n};\n";
    const ws = new MemoryWorkspace({ '/src/store.js': js });
    const note = await contractNote(ws, write('a', 'src/store.js'));
    expect(note?.content).toContain('src/store.js\n  export const cart = { add(id, qty) }');
    expect(sharedFilesWritten(write('b', 'src/store.test.js'))).toEqual([]);
  });

  // 9 Dec: ACTIVITY_TYPES showed as "{ }", and the agent emptied its own object to "match the shared signature".
  it('lists the keys and short values of an object of data, and never shows one as empty', () => {
    const js = [
      'export const ACTIVITY_TYPES = {',
      "  SALE: 'sale',",
      "  'stock-change': 'stock',",
      '  RETURN: "return",',
      '  limits: { low: 5 },',
      '  GST: 0.03,',
      '  seeded,',
      '  ...defaults,',
      '};',
      'export const EMPTY_LOOKING = {',
      '  ...defaults,',
      '};',
    ].join('\n');
    const surface = apiSurface(js);
    expect(surface).toContain(`export const ACTIVITY_TYPES = { SALE: 'sale'; stock-change: 'stock'; RETURN: "return"; limits; GST: 0.03; seeded }`);
    expect(surface).toContain('export const EMPTY_LOOKING = {…}');
    expect(surface.join('\n')).not.toContain('{ }');
  });
});
