import { describe, expect, it } from 'vitest';
import { pickKit } from '../src/node/kits';
import { sampleItems, shopKit, shopKitWords, wantsShopKit } from '../src/node/shop-desk';
import { SHOP_DESK_FILES } from '../src/node/shopDeskFiles';

const BRIEF =
  'A demo for a client on React, no backend. A 1 gram jewelry shop: inventory we can add to and search, click items into a cart, discount in percentage or rupees, cost price plus margin, a PDF invoice with taxes and a fake GST number, sent on WhatsApp. Mobile first, with a dashboard.';

const kit = () => shopKit({ name: 'Gold Demo', packageName: 'gold-demo', description: 'A jewellery shop desk', request: BRIEF, favicon: '<svg/>' });

describe('a new shop app comes out finished (16 Dec: the jewellery demo took 25 minutes by hand)', () => {
  it('is for a request with stock and billing, not for a shop page, a bills tracker or TypeScript', () => {
    expect(wantsShopKit(BRIEF)).toBe(true);
    expect(wantsShopKit('Billing and stock for my hardware shop')).toBe(true);
    expect(wantsShopKit('A website for a jewellery shop with our collections')).toBe(false);
    expect(wantsShopKit('A tracker for my monthly bills and subscriptions')).toBe(false);
    expect(wantsShopKit('Inventory and billing for a shop, in TypeScript')).toBe(false);
  });

  it('is also for a shop that keeps stock and sells from it without saying "billing", never for shares (17 Dec: a medical shop, 4.6M tokens by hand)', () => {
    const PHARMACY =
      'Build a stock desk for my medical shop with sign-in. Medicines have a batch number, an expiry date, the MRP and strips in stock (10 tablets to a strip). A sale screen sells whole strips or loose tablets and takes them from the batch that expires first. Show a list of batches that expire in the next 60 days, and never let an expired batch be sold.';
    expect(pickKit(PHARMACY)).toBe('shop');
    expect(pickKit('An inventory app for my stationery shop that records each sale')).toBe('shop');
    expect(pickKit('Track the stock in our warehouse, what came in and where it is')).toBeUndefined();
    expect(pickKit('A stock portfolio tracker that tells me when to sell my shares')).toBeUndefined();
    expect(pickKit('Show stock prices and alert me to buy or sell')).toBeUndefined();
    // Another kit that fits comes first: a gym that also sells supplements from stock is still its members desk.
    expect(pickKit('A members desk for my gym with renewals and check-ins; we also sell supplements from stock')).toBe('members');
  });

  it('writes a whole JavaScript app: every desk file, its settings and items, a design and how to host it', () => {
    const { files, settings } = kit();
    for (const file of [...Object.keys(SHOP_DESK_FILES), 'package.json', 'index.html', 'vite.config.js', 'src/main.jsx', 'src/App.jsx', 'src/design.css', 'src/desk/config.js', 'README.md', '.gitignore']) {
      expect(files[file], file).toBeTruthy();
    }
    expect(Object.keys(files).some((file) => /\.tsx?$/.test(file))).toBe(false);
    expect(JSON.parse(files['package.json']!).scripts).toMatchObject({ build: 'vite build', test: 'node --test src/desk/billing.test.js' });
    expect(settings).toMatchObject({ currency: 'INR', tax: { name: 'GST', rate: 3 }, pricing: true, whatsapp: true, screens: ['dashboard', 'billing', 'inventory', 'invoices', 'returns', 'activity'] });
    expect(settings.details.taxId).not.toBe('');
    expect(files['src/desk/config.js']).toContain('1 gram gold coin');
  });

  it('gives a real shop no made-up address or GST number, and another trade its own items and rate', () => {
    const real = shopKit({ name: 'Kirana', packageName: 'kirana', description: 'A grocery shop', request: 'Inventory and billing with GST for my grocery shop', favicon: '' });
    expect(real.settings.details).toEqual({ address: '', phone: '', taxId: '' });
    expect(real.settings.tax.rate).toBe(5);
    expect(real.settings.pricing).toBe(false);
    expect(real.files['src/desk/config.js']).toContain('Basmati rice');
    expect(sampleItems('a bookshop', { currency: 'USD', pricing: false })[0]).toMatchObject({ name: 'Notebook', price: 1 });
  });

  it('tells the model the app is built, shows it the settings, and asks for no rewrite', () => {
    const words = shopKitWords(kit(), '.');
    expect(words).toContain('STARTING_ITEMS');
    expect(words).toMatch(/Do not rewrite these screens/);
  });
});
