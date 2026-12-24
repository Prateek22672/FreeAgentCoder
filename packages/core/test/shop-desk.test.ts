import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { FileReadTracker } from '../src/agent/state';
import { LocalWorkspace } from '../src/node/local-workspace';
import { addShopDeskTool, deskSettings, wantsShopDesk } from '../src/node/shop-desk';
import { SHOP_DESK_FILES } from '../src/node/shopDeskFiles';
import { writeFileTool } from '../src/tools/write';

/** The release check's shop request (scenarios.ts, desk-upgrade). */
const SHOP =
  "Upgrade this existing shop app into a proper billing desk. Keep the look simple: royal blue and white, no emojis. Split it into Billing, Inventory, Invoices, Returns and Activity log screens with simple navigation. Billing: edit the price and quantity of each line, a percentage or fixed discount, 3% GST, automatic totals, the amount received and the change, then save the invoice and take the items out of stock. Invoices: a list of saved invoices with a WhatsApp share button and a button that emails the invoice to the customer's email address. Returns: find the original invoice, return some of its items (never more than were sold), put them back in stock and record the refund as cash or UPI. Log every sale, stock change and return in the activity log. Front end only, saved in the browser. Build it and test billing, stock and returns.";

const folders: string[] = [];
afterAll(() => Promise.all(folders.map((dir) => rm(dir, { recursive: true, force: true }))));

async function project(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'fac-desk-'));
  folders.push(root);
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), content);
  }
  return root;
}

/** The shape of the Bangle Box app the release check upgrades (deskSeed.ts). */
const SHOP_APP = {
  'package.json': '{ "name": "bangle-box", "private": true, "scripts": { "dev": "vite", "build": "vite build" }, "dependencies": { "react": "^18.3.1", "react-dom": "^18.3.1" } }',
  'index.html': '<!doctype html><html><head><title>Bangle Box</title></head><body><div id="root"></div><script type="module" src="/src/main.jsx"></script></body></html>',
  'src/main.jsx': "import React from 'react';\nimport { createRoot } from 'react-dom/client';\nimport App from './App';\nimport './styles.css';\n\ncreateRoot(document.getElementById('root')).render(<App />);\n",
  'src/data.js': "export const ITEMS = [\n  { id: 1, name: 'Gold-plated bangle pair', price: 1450, stock: 12 },\n  { id: 2, name: 'Stud earrings', price: 450, stock: 36 },\n];\n",
  'src/App.jsx': "import { useState } from 'react';\nimport { ITEMS } from './data';\n\nconst load = (key, fallback) => JSON.parse(localStorage.getItem(key) || 'null') ?? fallback;\n\nexport default function App() {\n  const [items] = useState(() => load('bb_items', ITEMS));\n  const [sales] = useState(() => load('bb_sales', []));\n  return <main><h1>Bangle Box</h1><p>{items.length} items, {sales.length} sales, Rs {items[0].price}</p></main>;\n}\n",
  'src/styles.css': 'body { margin: 0; font-family: system-ui; }\nmain { padding: 16px; }\n',
};

const context = (root: string, request: string, offered: string[] = []) => {
  const recorded: [string, string | null][] = [];
  const ctx = {
    workspace: new LocalWorkspace(root),
    signal: new AbortController().signal,
    files: new FileReadTracker(),
    checkpoints: { record: (file: string, was: string | null) => void recorded.push([file, was]) },
    todos: { get: () => [], set() {} },
    request,
    offered: new Set(offered),
  } as never;
  return { ctx, recorded };
};

const run = async (root: string, request = SHOP, args = {}) => {
  const { ctx, recorded } = context(root, request);
  const prepared = await addShopDeskTool.prepare!(args, ctx);
  return { result: 'content' in prepared ? prepared : await prepared.run(), recorded };
};

const text = (root: string, file: string) => readFile(path.join(root, file), 'utf8');

describe('a request for a billing desk', () => {
  it('is a shop billing desk only with the shop words beside billing', () => {
    expect(wantsShopDesk(SHOP)).toBe(true);
    expect(wantsShopDesk('Make this a billing counter for my kirana shop: stock, cash or UPI, and a receipt.')).toBe(true);
    expect(wantsShopDesk('Add Stripe billing with monthly plans to my SaaS dashboard.')).toBe(false);
    expect(wantsShopDesk('Give the inventory screen a search box.')).toBe(false);
  });

  it('gives the desk the settings the request names, and sensible ones it does not', () => {
    const s = deskSettings(SHOP, {}, { name: 'Bangle Box', code: '' });
    expect(s.currency).toBe('INR');
    expect(s.tax).toEqual({ name: 'GST', rate: 3 });
    expect(s.payments).toEqual(['Cash', 'UPI', 'Card']);
    expect(s.refunds).toEqual(['Cash', 'UPI']);
    expect(s.whatsapp && s.email && s.discount).toBe(true);
    expect(s.storageKey).toBe('bangle-box-desk');

    const uk = deskSettings('A till for my cafe: 20% VAT, cash and card, receipts by email.', {}, { name: 'Cafe', code: '' });
    expect(uk.tax).toEqual({ name: 'VAT', rate: 20 });
    expect(uk.payments).toEqual(['Cash', 'Card']);
    expect(uk.whatsapp).toBe(false);

    const given = deskSettings(SHOP, { currency: 'usd', tax_percent: 0, payments: ['Card'] }, { name: 'X', code: '' });
    expect([given.currency, given.tax.rate, given.payments]).toEqual(['USD', 0, ['Card']]);
  });
});

describe('add_shop_desk', () => {
  it('puts the tested desk into the shop app, its design, settings and items included', async () => {
    const root = await project(SHOP_APP);
    const { result, recorded } = await run(root);
    expect('isError' in result && result.isError).toBeFalsy();
    const content = String(result.content);
    expect(content).toContain('Added the shop desk to Bangle Box');
    expect(content).toContain('GST 3%');
    expect(content).toContain('Tell the person this in your reply');

    for (const file of Object.keys(SHOP_DESK_FILES)) expect(await text(root, file)).toBe(SHOP_DESK_FILES[file]);
    expect(await text(root, 'src/App.jsx')).toContain('<DeskApp />');
    const config = await text(root, 'src/desk/config.js');
    expect(config).toContain("import { ITEMS } from '../data.js';");
    expect(config).toContain('oldItemsKey: "bb_items"');
    expect(config).toContain('export const STARTING_ITEMS = ITEMS;');
    expect(await text(root, 'src/desk/package.json')).toContain('"module"');
    expect(JSON.parse(await text(root, 'package.json')).scripts.test).toBe('node --test src/desk/billing.test.js');
    expect(await text(root, '.env.example')).toMatch(/VITE_EMAILJS_SERVICE_ID=\nVITE_EMAILJS_TEMPLATE_ID=\nVITE_EMAILJS_PUBLIC_KEY=/);
    // The bare stylesheet becomes the design, in the colour asked for.
    expect(await text(root, 'src/styles.css')).toContain("/* The app's design:");
    // Every file it changed can be undone.
    expect(recorded.some(([file, was]) => file.endsWith('App.jsx') && was?.includes('bb_items'))).toBe(true);
  });

  it('takes the workspace given as a full path, and asks for tests and a build, no browser checks (15 Dec runs)', async () => {
    const root = await project(SHOP_APP);
    const { result } = await run(root, SHOP, { folder: root });
    const content = String(result.content);
    expect(content).toContain('Added the shop desk');
    expect(await text(root, 'src/styles.css')).toContain("/* The app's design:");
    expect(content).toContain('then npm test and npm run build, once each');
    expect(content).toContain('need no browser check from you');
    expect(String((await run(root, SHOP, { folder: path.dirname(root) })).result.content)).toMatch(/no package\.json|not use React|outside/);
  });

  it('is added once, and only to a React app in JavaScript', async () => {
    const root = await project(SHOP_APP);
    await run(root);
    expect(String((await run(root)).result.content)).toMatch(/^Not added again/);

    const { 'src/main.jsx': entry, ...rest } = SHOP_APP;
    const typed = await project({ ...rest, 'src/main.tsx': entry });
    expect(String((await run(typed)).result.content)).toMatch(/TypeScript/);

    const plain = await project({ ...SHOP_APP, 'package.json': '{ "name": "plain" }' });
    expect(String((await run(plain)).result.content)).toMatch(/does not use React/);
  });

  it('turns back a screen written by hand while it is on offer, once', async () => {
    const root = await project(SHOP_APP);
    const { ctx } = context(root, SHOP, ['write_file', 'add_shop_desk']);
    const screen = `export default function Billing() {\n${'  // a long screen\n'.repeat(120)}  return null;\n}\n`;
    const write = async () => {
      const prepared = await writeFileTool.prepare!({ path: 'src/pages/Billing.jsx', content: screen }, ctx);
      return 'content' in prepared ? prepared : await prepared.run();
    };
    expect(String((await write()).content)).toContain('Call add_shop_desk first');
    expect(String((await write()).content)).not.toContain('add_shop_desk');
  });
});
