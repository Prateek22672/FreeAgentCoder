import { designLine, lookFor, type KitLook } from '../design/kitLook';
import { upgradeDesign } from '../design/upgradeStyles';
import { toolError, type Tool, type WrittenFile } from '../tools/types';
import { designGiven } from '../tools/write';
import { displayPath, type Workspace } from '../workspace/types';
import { bareWebApp } from './design-tool';
import { appFiles, kitPlace, type KitInput } from './kit-app';
import { SHOP_DESK_FILES } from './shopDeskFiles';

/**
 * add_shop_desk: a shop's whole billing desk in one step, from tested files (15 Dec 2026). Asked to upgrade a shop app
 * into a billing desk, a free model wrote five screens by hand in about 5 minutes and then spent 15 more and 1.75M
 * tokens fixing and testing them; it still ended on "Not found" with a broken layout. Here the screens, their rules
 * and the rules' tests are ours: the model only sets what differs and builds.
 */

export interface ShopDeskArgs {
  folder?: string;
  currency?: string;
  tax_percent?: number;
  tax_name?: string;
  payments?: string[];
  refunds?: string[];
  whatsapp?: boolean;
  email?: boolean;
}

/** The desk's settings, written to src/desk/config.js. */
export interface DeskSettings {
  name: string;
  currency: string;
  locale: string;
  countryCode: string;
  tax: { name: string; rate: number };
  payments: string[];
  refunds: string[];
  discount: boolean;
  whatsapp: boolean;
  email: boolean;
  lowStock: number;
  screens: string[];
  storageKey: string;
  oldItemsKey: string;
  /** Items have a cost price, and sell at it plus a profit margin. */
  pricing: boolean;
  margin: { type: 'percent' | 'markup' | 'fixed'; value: number };
  /** Printed on invoices under the shop's name. */
  details: { address: string; phone: string; taxId: string };
  /** The first screen's shape, from the design the app wears (kitLooks.ts); the board's plain look without it. */
  look?: KitLook;
  /** Details every item has beyond name, price and stock (weight, purity, code…), in its form and the inventory table. */
  itemFields: ItemField[];
}

export interface ItemField {
  key: string;
  label: string;
  unit?: string;
  number?: boolean;
  date?: boolean;
}

/**
 * The item details a request names beyond name, price and stock ("products with a name, a category, weight in grams…").
 * The jewellery shop of 16 Dec asked for weight; without a field for it the model rewrote the inventory screen.
 */
export function itemFieldsOf(request: string): ItemField[] {
  const fields: ItemField[] = [];
  if (/\bweights?\b|\bgrams?\b|\bkgs?\b|\bkilo/i.test(request)) fields.push({ key: 'weight', label: 'Weight', unit: /\bgrams?\b/i.test(request) || !/\bkgs?\b|\bkilo/i.test(request) ? 'g' : 'kg', number: true });
  if (/\bpurity\b|\bkarats?\b|\bcarats?\b|\b(?:14|18|22|24) ?k\b/i.test(request)) fields.push({ key: 'purity', label: 'Purity' });
  if (/\bsku\b|\bbar ?codes?\b|\b(?:item|product) codes?\b/i.test(request)) fields.push({ key: 'code', label: 'Code' });
  if (/\bhsn\b/i.test(request)) fields.push({ key: 'hsn', label: 'HSN code' });
  if (/\bbrands?\b/i.test(request)) fields.push({ key: 'brand', label: 'Brand' });
  if (/\bsizes?\b/i.test(request)) fields.push({ key: 'size', label: 'Size' });
  if (/\bbatch(?:es)?\b|\blot (?:numbers?|no\b)/i.test(request)) fields.push({ key: 'batch', label: 'Batch' });
  if (/\bexpiry\b|\bexpir(?:es|ing)\b|\bbest before\b/i.test(request)) fields.push({ key: 'expiry', label: 'Expiry', date: true });
  return fields;
}

const CURRENCIES: Record<string, { locale: string; country: string }> = {
  INR: { locale: 'en-IN', country: '91' },
  USD: { locale: 'en-US', country: '1' },
  GBP: { locale: 'en-GB', country: '44' },
  EUR: { locale: 'en-IE', country: '' },
  AED: { locale: 'en-AE', country: '971' },
  SGD: { locale: 'en-SG', country: '65' },
  AUD: { locale: 'en-AU', country: '61' },
  CAD: { locale: 'en-CA', country: '1' },
};

/** The currency the request or the app's own code shows, else rupees when it speaks of GST or UPI, else dollars. */
export function currencyOf(text: string): string {
  if (/₹|\brs\.?\s*\{?\s*\d|\bRs\b|\brupees?\b|\binr\b|\bgst\b|\bupi\b|\bpaise\b/i.test(text)) return 'INR';
  if (/£|\bgbp\b|\bpounds?\b/i.test(text)) return 'GBP';
  if (/€|\beur\b|\beuros?\b/i.test(text)) return 'EUR';
  if (/\baed\b|\bdirhams?\b/i.test(text)) return 'AED';
  if (/\bsgd\b/i.test(text)) return 'SGD';
  if (/\baud\b/i.test(text)) return 'AUD';
  if (/\bcad\b/i.test(text)) return 'CAD';
  return 'USD';
}

const METHODS: [RegExp, string][] = [
  [/\bcash\b/i, 'Cash'],
  [/\bupi\b/i, 'UPI'],
  [/\b(?:cards?|credit|debit)\b/i, 'Card'],
  [/\bbank transfer|\bneft\b|\bimps\b/i, 'Bank transfer'],
  [/\bcheques?\b|\bchecks?\b(?= payment)/i, 'Cheque'],
  [/\bstore credit\b/i, 'Store credit'],
];
const methodsIn = (text: string) => METHODS.filter(([re]) => re.test(text)).map(([, name]) => name);

/** The settings a request implies: its tax and rate, how people pay and are refunded, and what invoices are sent by. */
export function deskSettings(request: string, args: ShopDeskArgs, app: { name: string; code: string; oldItemsKey?: string; usualTax?: number }): DeskSettings {
  const currency = (args.currency?.trim().toUpperCase() || currencyOf(`${request}\n${app.code}`)).slice(0, 3);
  const place = CURRENCIES[currency] ?? { locale: 'en-US', country: '' };
  const taxSaid = /(\d+(?:\.\d+)?)\s*%\s*(GST|VAT|sales tax|tax)\b/i.exec(request) ?? /\b(GST|VAT|sales tax|tax)\s*(?:of|at|@|:)?\s*(\d+(?:\.\d+)?)\s*%/i.exec(request);
  const rateSaid = taxSaid ? Number(/\d/.test(taxSaid[1]!) ? taxSaid[1] : taxSaid[2]) : undefined;
  const nameSaid = taxSaid ? (/\d/.test(taxSaid[1]!) ? taxSaid[2]! : taxSaid[1]!) : /\bGST\b/.test(request) ? 'GST' : /\bVAT\b/.test(request) ? 'VAT' : undefined;
  const taxName = (args.tax_name?.trim() || nameSaid || (currency === 'INR' ? 'GST' : 'Tax')).replace(/^(gst|vat)$/i, (m) => m.toUpperCase()).replace(/^(sales tax|tax)$/i, (m) => m[0]!.toUpperCase() + m.slice(1).toLowerCase());
  const given = args.tax_percent === undefined || args.tax_percent === null ? NaN : Number(args.tax_percent);
  // A new shop asked for taxes without a rate gets its trade's usual one; an app that exists keeps to what was said.
  const spoken = /\b(?:gst|vat|tax(?:es)?)\b/i.test(request) && !/\b(?:no|without) (?:gst|vat|tax)/i.test(request);
  const rate = Number.isFinite(given) ? Math.max(0, given) : (rateSaid ?? (spoken ? (app.usualTax ?? 0) : 0));
  // Payment words outside the refund sentence are how people pay; the refund sentence's are how money goes back.
  const sentences = request.split(/(?<=[.!?])\s+|\n/);
  const refundWords = sentences.filter((s) => /\brefund/i.test(s)).join(' ');
  const payWords = sentences.filter((s) => !/\brefund/i.test(s)).join(' ');
  const saidPay = methodsIn(payWords);
  const fallback = currency === 'INR' ? ['Cash', 'UPI', 'Card'] : ['Cash', 'Card'];
  const payments = clean(args.payments) ?? (saidPay.length >= 2 ? (saidPay.includes('Cash') ? saidPay : ['Cash', ...saidPay]) : fallback);
  const refunds = clean(args.refunds) ?? (methodsIn(refundWords).length ? methodsIn(refundWords) : payments.filter((p) => p !== 'Card').length ? payments.filter((p) => p !== 'Card') : payments);
  return {
    name: app.name,
    currency,
    locale: place.locale,
    countryCode: place.country,
    tax: { name: taxName, rate },
    payments,
    refunds,
    discount: !/\bno discounts?\b/i.test(request),
    whatsapp: args.whatsapp ?? /\bwhats\s?app\b/i.test(request),
    email: args.email ?? /\be-?mails?\b/i.test(request),
    lowStock: 5,
    itemFields: itemFieldsOf(request),
    screens: [...(/\bdashboard\b/i.test(request) ? ['dashboard'] : []), 'billing', 'inventory', 'invoices', 'returns', 'activity'],
    storageKey: `${slug(app.name) || 'shop'}-desk`,
    oldItemsKey: app.oldItemsKey ?? '',
    pricing: /\bcost price\b|\bprofit\b|\bmargins?\b/i.test(request),
    margin: { type: 'percent', value: Number(/(\d+(?:\.\d+)?)\s*(?:%|percent(?:age)?)\s*(?:profit |)margin/i.exec(request)?.[1] ?? 10) },
    // A demo is shown with shop details filled in; for a real shop they are the person's to give.
    details: /\b(?:demo|dummy|fake|sample)\b/i.test(request)
      ? { address: '12 Market Road, Your City', phone: currency === 'INR' ? '+91 98765 43210' : '', taxId: currency === 'INR' && rate > 0 ? '29ABCDE1234F1Z5' : '' }
      : { address: '', phone: '', taxId: '' },
  };
}

function clean(list: string[] | undefined): string[] | undefined {
  const out = (list ?? []).map((s) => String(s).trim()).filter(Boolean);
  return out.length ? [...new Set(out)] : undefined;
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const titled = (s: string) => s.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase()).trim();

/** src/desk/config.js: the settings, and the items the desk starts with. */
export function configJs(settings: DeskSettings, seed?: { name: string; from: string }, items?: object[]): string {
  const lines = [
    '/** The shop desk\'s settings. Change them here: every screen reads them. */',
    ...(seed ? [`import { ${seed.name} } from '${seed.from}';`, ''] : ['']),
    `export const DESK = ${JSON.stringify(settings, null, 2).replace(/"([a-zA-Z]+)":/g, '$1:')};`,
    '',
    `/** The items the desk starts with, the first time it opens (after that, the Inventory screen keeps them). */`,
    `export const STARTING_ITEMS = ${seed ? seed.name : items ? `[\n${items.map((item) => `  ${JSON.stringify(item)},`).join('\n')}\n]` : '[]'};`,
    '',
    // A new desk's items are examples, so it also opens with a week of example bills (marked, removed in one click);
    // a desk made over a shop's own items never gets made-up sales.
    `/** Example bills for the first screen: only when the items above are examples too. */`,
    `export const SAMPLE_BILLS = ${!seed && !!items?.length};`,
    '',
  ];
  return lines.join('\n');
}

const read = (ws: Workspace, file: string) => ws.readFile(ws.resolve(file)).catch(() => undefined);
const join = (...parts: string[]) => parts.filter(Boolean).join('/');
const ENTRIES = ['src/main.jsx', 'src/main.js', 'src/index.jsx', 'src/index.js', 'src/main.tsx', 'src/main.ts', 'src/index.tsx'];

/** The React app (JavaScript) in the workspace or the folder named: its entry, the App it draws, and its package. */
async function reactApp(ws: Workspace, folder: string) {
  const manifest = await read(ws, join(folder, 'package.json'));
  if (!manifest) return { problem: `There is no package.json in ${folder || 'the workspace'}.` };
  let pkg: { name?: string; type?: string; scripts?: Record<string, string>; dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
  try {
    pkg = JSON.parse(manifest);
  } catch {
    return { problem: `${join(folder, 'package.json')} is not valid JSON.` };
  }
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  if (!deps.react) return { problem: 'add_shop_desk is for a React app, and this one does not use React.' };
  let entry: string | undefined;
  for (const candidate of ENTRIES) {
    if ((await read(ws, join(folder, candidate))) !== undefined) {
      entry = candidate;
      break;
    }
  }
  if (!entry) return { problem: 'No src/main.jsx or src/index.jsx was found to start the desk from.' };
  if (/\.tsx?$/.test(entry)) return { problem: 'This app is TypeScript, and the shop desk is written in JavaScript: in a TypeScript app made by create_project, use add_records for each kind of record instead.' };
  const entryText = (await read(ws, join(folder, entry)))!;
  const target = /import\s+App\s+from\s+['"](\.\/[^'"]+)['"]/.exec(entryText)?.[1];
  if (!target) return { problem: `${join(folder, entry)} does not draw an App component (import App from './App'), so there is nowhere to put the desk.` };
  const base = target.replace(/^\.\//, 'src/');
  let appFile: string | undefined;
  for (const candidate of /\.[jt]sx?$/.test(base) ? [base] : [`${base}.jsx`, `${base}.js`]) {
    if ((await read(ws, join(folder, candidate))) !== undefined) appFile = candidate;
  }
  return { pkg, entry, appFile: appFile ?? `${base}.jsx` };
}

/** An exported list of things for sale already in the app's code (name and price), to start the inventory from. */
async function seedItems(ws: Workspace, folder: string, skip: string): Promise<{ name: string; from: string } | undefined> {
  const dirs = ['src', 'src/data', 'src/lib'];
  for (const dir of dirs) {
    const entries = await ws.listDir(ws.resolve(join(folder, dir))).catch(() => []);
    for (const e of entries) {
      if (e.type !== 'file' || !/\.(?:js|jsx|mjs)$/.test(e.name) || join(dir, e.name) === skip) continue;
      const text = (await read(ws, join(folder, dir, e.name))) ?? '';
      for (const m of text.matchAll(/export\s+const\s+([A-Za-z_$][\w$]*)\s*=\s*\[/g)) {
        const body = text.slice(m.index!, m.index! + 3000);
        if (/\bname\s*:/.test(body) && /\bprice\s*:/.test(body)) {
          const from = `${dir === 'src' ? '..' : `../${dir.slice(4)}`}/${e.name}`;
          return { name: m[1]!, from };
        }
      }
    }
  }
  return undefined;
}

/** The app's name: its page title, its heading, or its package name. */
function appName(html: string, code: string, pkgName: string | undefined): string {
  const title = /<title>([^<]*)<\/title>/i.exec(html)?.[1]?.trim();
  if (title && !/^(?:vite|react|vite \+ react|app|document)$/i.test(title) && !/vite \+/i.test(title)) return title;
  const heading = /<h1[^>]*>\s*([^<{]+?)\s*<\/h1>/i.exec(code)?.[1];
  if (heading) return heading;
  return titled(pkgName || 'Shop');
}

const ENV_KEYS = ['VITE_EMAILJS_SERVICE_ID', 'VITE_EMAILJS_TEMPLATE_ID', 'VITE_EMAILJS_PUBLIC_KEY'];

/**
 * A request to make an app a shop's billing desk: billing, invoices or a till, with at least two of stock, returns, tax,
 * discounts, payment ways or receipts beside it. Subscription billing in a software product says none of those.
 */
export function wantsShopDesk(request: string): boolean {
  if (!/\b(?:billing|invoices?|invoicing|point of sale|pos|till|cash counter|checkout counter)\b/i.test(request)) return false;
  const signs = [/\binventory\b|\bstock\b/i, /\breturns?\b|\brefunds?\b/i, /\bgst\b|\bvat\b|\bsales tax\b|\d\s*%\s*tax\b/i, /\bdiscounts?\b/i, /\bupi\b|\bcash\b/i, /\breceipts?\b|\bchange due\b|\breceived\b/i];
  return signs.filter((re) => re.test(request)).length >= 2;
}

/**
 * A new app for a shop that keeps stock and makes bills (or has a cart): create_project writes the whole desk into it.
 * The jewellery demo of 16 Dec was written by hand, over 25 minutes and two pauses, most of them on its own type errors.
 */
export function wantsShopKit(request: string): boolean {
  if (/\btypescript\b/i.test(request)) return false;
  return (/\b(?:billing|bills?|invoices?|cart|checkout|point of sale|pos)\b/i.test(request) && /\b(?:inventory|stocks?)\b/i.test(request)) || wantsShopDesk(request);
}

/**
 * A shop that keeps stock and sells from it, said without "billing": the same desk, asked for only when no other kit
 * fits (pickKit). A medical shop's "stock desk… a sale screen" of 17 Dec matched no kit and was written by hand on a
 * fallback model: 4.6M tokens and four pauses. Shares and trading are another kind of stock.
 */
export function sellsFromStock(request: string): boolean {
  if (/\btypescript\b/i.test(request)) return false;
  return (
    /\b(?:inventory|stocks?)\b/i.test(request) &&
    /\b(?:sells?|selling|sold|sales?)\b/i.test(request) &&
    !/\b(?:shares?|portfolios?|trad(?:e|es|ing|ers?)|stock (?:market|exchange|prices?|tickers?)|invest\w*|brokers?|crypto\w*|nifty|sensex|equit(?:y|ies)|dividends?|watchlists?)\b/i.test(request)
  );
}

/** What a new shop's inventory starts with, by its trade: name, category, what it cost (in rupees) and how many. */
const SAMPLES: [RegExp, [string, string, number, number, number?][]][] = [
  // A jewellery item's fifth figure is its weight in grams, shown when the request keeps weights.
  [/jewel|\bgold\b|\bsilver\b|ornament/i, [['1 gram gold coin', 'Coins', 6800, 12, 1], ['5 gram gold coin', 'Coins', 33500, 6, 5], ['Bangle pair', 'Bangles', 1300, 14, 24], ['Stud earrings', 'Earrings', 420, 25, 2.5], ['Rope chain', 'Chains', 2100, 9, 8], ['Lotus pendant', 'Pendants', 850, 4, 3.2], ['Solitaire ring', 'Rings', 1100, 18, 4]]],
  [/grocer|kirana|supermarket|vegetable|dairy/i, [['Basmati rice 5 kg', 'Grains', 520, 30], ['Toor dal 1 kg', 'Pulses', 140, 45], ['Sunflower oil 1 L', 'Oils', 125, 40], ['Sugar 1 kg', 'Staples', 42, 60], ['Tea 500 g', 'Drinks', 210, 22], ['Wheat flour 10 kg', 'Grains', 390, 4], ['Milk 1 L', 'Dairy', 58, 50]]],
  [/cloth|garment|apparel|boutique|fashion|saree|textile/i, [['Cotton shirt', 'Shirts', 450, 30], ['Denim jeans', 'Trousers', 700, 22], ['Kurta', 'Ethnic', 520, 18], ['Silk saree', 'Ethnic', 2400, 7], ['Round-neck T-shirt', 'Shirts', 220, 45], ['Winter jacket', 'Outerwear', 1350, 4], ['Socks pack', 'Accessories', 120, 60]]],
  [/electronic|mobile|gadget|computer|laptop/i, [['USB-C cable', 'Cables', 110, 60], ['20 W charger', 'Power', 420, 25], ['Wireless earbuds', 'Audio', 1200, 14], ['Power bank 10000 mAh', 'Power', 850, 9], ['Phone case', 'Accessories', 130, 40], ['Screen guard', 'Accessories', 60, 4], ['Wired keyboard', 'Computer', 480, 11]]],
  [/pharma|medic|chemist|drug ?store/i, [['Paracetamol strip', 'Tablets', 18, 120], ['Cough syrup', 'Syrups', 85, 30], ['Bandage roll', 'First aid', 25, 50], ['ORS sachets', 'First aid', 90, 40], ['Digital thermometer', 'Devices', 160, 12], ['Hand sanitiser', 'Care', 65, 4], ['Vitamin C tablets', 'Tablets', 130, 35]]],
  [/hardware|paint|plumb|electrical|tools?\b/i, [['Claw hammer', 'Tools', 240, 14], ['Screws box', 'Fasteners', 90, 60], ['Wall paint 1 L', 'Paint', 310, 22], ['Switch', 'Electrical', 45, 80], ['LED bulb 9 W', 'Electrical', 75, 55], ['Brass tap', 'Plumbing', 380, 4], ['Wire 10 m', 'Electrical', 260, 18]]],
  [/./, [['Notebook', 'Stationery', 45, 80], ['Pen pack', 'Stationery', 60, 50], ['Water bottle', 'Home', 220, 30], ['Tote bag', 'Bags', 180, 25], ['Coffee mug', 'Home', 140, 4], ['Umbrella', 'Travel', 320, 12], ['Torch', 'Home', 150, 16]]],
];

/** The first of the trades the words name; rupee figures become round small ones in another currency. */
export function sampleItems(words: string, settings: Pick<DeskSettings, 'currency' | 'pricing'> & { itemFields?: ItemField[] }): { name: string; category: string; cost?: number; price?: number; stock: number; weight?: number }[] {
  const list = SAMPLES.find(([trade]) => trade.test(words))![1];
  const money = (rupees: number) => (settings.currency === 'INR' ? rupees : Math.max(1, Math.round((rupees / 80) * 2) / 2));
  const weighed = settings.itemFields?.some((field) => field.key === 'weight');
  return list.map(([name, category, cost, stock, grams]) => ({
    ...(settings.pricing ? { name, category, cost: money(cost), stock } : { name, category, price: money(Math.round(cost * 1.2)), stock }),
    ...(weighed && grams !== undefined ? { weight: grams } : {}),
  }));
}

export interface ShopKit {
  files: Record<string, string>;
  settings: DeskSettings;
  theme: string;
  colour?: string;
  themeId: string;
  /** Why the design was chosen, and the board's layout for it (kitLook.ts). */
  why: string;
  look?: KitLook;
  /** Sign-in, and the desk kept on the server under each account (kit-app.ts). */
  accounts?: boolean;
}

/** A whole new shop app: a Vite + React project in JavaScript with the desk as its screens. */
export function shopKit(input: KitInput): ShopKit {
  const words = `${input.description}\n${input.request}`;
  const currency = currencyOf(words);
  const usualTax = /jewel|\bgold\b|\bsilver\b|ornament/i.test(words) ? 3 : /grocer|kirana|supermarket/i.test(words) ? 5 : ({ INR: 18, GBP: 20, EUR: 20, AED: 5 } as Record<string, number>)[currency] ?? 10;
  const settings = deskSettings(input.request || input.description, {}, { name: input.name, code: words, usualTax });
  settings.screens = ['dashboard', 'billing', 'inventory', 'invoices', 'returns', 'activity'];
  // Invoices go out on WhatsApp wherever the shop's customers are on it.
  settings.whatsapp ||= settings.currency === 'INR';
  const design = upgradeDesign(words, input.name, input.design);
  const look = lookFor(design.themeId, design.css);
  if (look) settings.look = look;
  // What the sign-in screen of a desk with accounts says beside the form.
  const shown = input.accounts ? { ...settings, about: 'Bills, stock and the day\'s sales, in one place', icon: 'store' } : settings;
  const files = appFiles(input, {
    css: design.css,
    desk: SHOP_DESK_FILES,
    config: configJs(shown as DeskSettings, undefined, sampleItems(words, settings)),
    test: 'src/desk/billing.test.js',
    checks: 'the billing, stock, pricing and return rules',
    has: shopHas(settings, input.accounts ? 'client/' : ''),
  });
  return { files, settings, theme: design.theme, colour: design.colour, themeId: design.themeId, why: design.why, look, accounts: !!input.accounts };
}

/** What a shop kit already does, screen by screen, for its AGENTS.md (kit-app.ts notes). */
export function shopHas(settings: DeskSettings, cd: string): string[] {
  const fields = (settings.itemFields ?? []).map((f) => (f.unit ? `${f.label.toLowerCase()} (${f.unit})` : f.label.toLowerCase()));
  const tax = settings.tax.rate ? `${settings.tax.name} at ${settings.tax.rate}% after the discount` : `tax (its rate in ${cd}src/desk/config.js)`;
  return [
    `Dashboard: ${settings.pricing ? "today's sales, today's gross profit and the week's (after returns), stock value at cost and pieces in stock" : "today's and the week's sales, units in stock"}, the items at or below their reorder level, sales by day.`,
    `Billing: find items by name or category, pick them into the bill, edit each line's price and quantity, a discount in % or an amount, ${tax}, amount received and change; saving the invoice takes the items out of stock (never more than there is); PDF${settings.whatsapp ? ', and the receipt on WhatsApp' : ''}.`,
    `Inventory: add, edit, add new stock, search, a category filter, each item's own reorder level${fields.length ? `, ${fields.join(', ')}` : ''}.`,
    settings.pricing
      ? `Pricing: each item has a cost price and sells at cost plus a margin (a percentage, a markup or a fixed amount). The margin is the item's own when it has one, else its category's, else the shop's default; set them in Inventory (each item's "Profit margin", and "Profit margins" for the categories and the shop). The rule is repriced() and priceFrom() in ${cd}src/desk/billing.js, tested; Billing sells at these prices.`
      : `Pricing from a cost price and margins (the item's own, else its category's, else the shop's) is built in and off: pricing: true in ${cd}src/desk/config.js turns it on, with its screens and tests.`,
    'Invoices: view, print, PDF, share. Returns: part of an invoice, never more than was sold, restocked and refunded. Activity: every sale, stock change and return.',
  ];
}

/** What the model is told after create_project wrote a shop kit. */
export function shopKitWords(kit: ShopKit, folder: string): string {
  const { settings } = kit;
  const { cd, saved, run } = kitPlace(folder, kit.accounts);
  // What the screens already show, named in the request's own terms, so a model does not build them again.
  const dashboard = settings.pricing
    ? "today's sales, today's gross profit and the week's, stock value at cost and pieces in stock, items at or below their reorder level, sales by day"
    : "today's and the week's sales, units in stock, items at or below their reorder level, sales by day";
  const fields = (settings.itemFields ?? []).map((f) => (f.unit ? `${f.label.toLowerCase()} (${f.unit})` : f.label.toLowerCase()));
  return [
    `Ready in ${folder === '.' ? 'the workspace' : folder}: a finished ${kit.accounts ? 'full-stack ' : ''}shop app (Vite + React, JavaScript${kit.accounts ? ', with an Express and MongoDB server' : ''}) written from tested files; npm test and npm run build already pass. It has a side menu (a tab bar on a phone) with: Dashboard (${dashboard}); Billing (find items by name or category and pick them into the bill, edit price and quantity, discount in % or an amount, ${settings.tax.rate ? `${settings.tax.name} ${settings.tax.rate}%` : 'tax as set in config'}, save the invoice and take the items out of stock, then PDF${settings.whatsapp ? ' and the receipt to the phone number typed, on WhatsApp' : ''}); Inventory (add, edit, add new stock, search, category filter, each item's own reorder level${fields.length ? `, ${fields.join(', ')}` : ''}${settings.pricing ? ', cost price and profit margin per item, category or shop (an item\'s own wins, then its category\'s, then the shop\'s)' : ''}); Invoices (view, print, PDF, share); Returns; Activity log. ${saved}`,
    `Screens: ${cd}src/desk/pages/ (one file each); its look in ${cd}src/design.css. ${designLine(kit.theme, kit.why, kit.look)} Its settings and sample items, ${cd}src/desk/config.js:`,
    '```js',
    kit.files[`${kit.accounts ? 'client/' : ''}src/desk/config.js`]!.trimEnd(),
    '```',
    ...(run ? [run] : []),
    `This is the app the request describes. Change only what it asks that is not above (usually config.js: the sample items, the tax rate, the shop's details; a rate or detail the person did not give is a usual or sample one, so say so in your reply), then npm run build once. Do not rewrite these screens, add a stylesheet or another design, or read the files to check them.${kit.accounts ? '' : ' Before the task ends FreeAgentCoder opens the built app itself, on a desktop and a phone, and presses its buttons: no check_page or browser of your own unless you change a screen.'}`,
  ].join('\n');
}

export const addShopDeskTool: Tool<ShopDeskArgs> = {
  name: 'add_shop_desk',
  description:
    "A shop's billing desk in one step, from tested files, into an existing React app in JavaScript: Billing (pick items, edit each line's price and quantity, a percentage or fixed discount, tax, totals, amount received and change, save the invoice and take the items out of stock), Inventory (add, edit, add new stock, cost price and margins when the request has them), Invoices (view, print, PDF, WhatsApp share, email to the customer), Returns (find the invoice, return part of it, never more than was sold, restock, refund) and an Activity log of every sale, stock change and return. Saved in the browser, with the app's design and a menu that becomes a tab bar on a phone, and npm test for its rules. Settings left out are read from the request. Call it once, first, then change only what the request asks beyond it.",
  parameters: {
    type: 'object',
    properties: {
      folder: { type: 'string', description: "The app's folder, when it is not the workspace itself" },
      currency: { type: 'string', description: 'A three-letter code, e.g. "INR"' },
      tax_percent: { type: 'number', description: 'e.g. 3 for 3% GST; 0 for none' },
      tax_name: { type: 'string', description: 'e.g. "GST" or "VAT"' },
      payments: { type: 'array', items: { type: 'string' }, description: 'How customers pay, e.g. ["Cash", "UPI", "Card"]' },
      refunds: { type: 'array', items: { type: 'string' }, description: 'How refunds are given, e.g. ["Cash", "UPI"]' },
      whatsapp: { type: 'boolean', description: 'A WhatsApp share button on invoices' },
      email: { type: 'boolean', description: 'An Email button that sends the invoice to the customer' },
    },
  },
  kind: 'write',
  label: () => 'Add the shop desk',
  async prepare(args, ctx) {
    const ws = ctx.workspace;
    // The folder as a path inside the workspace: a model gave the workspace's own full path (15 Dec), which as text
    // made every path wrong and the design was written onto the folder itself (EISDIR).
    const asked = args.folder?.trim() ?? '';
    let folder = asked ? ws.relative(ws.resolve(asked)).replace(/\\/g, '/').replace(/^\.\/?|\/$/g, '') : '';
    if (folder === '..' || folder.startsWith('../')) return toolError(`Not added: ${asked} is outside the workspace.`);
    if (!folder && (await read(ws, 'package.json')) === undefined) {
      const bare = await bareWebApp(ws).catch(() => undefined);
      if (bare?.folder) folder = bare.folder;
    }
    const app = await reactApp(ws, folder);
    if ('problem' in app) return toolError(`Not added: ${app.problem}`);
    if ((await read(ws, join(folder, 'src/desk/DeskApp.jsx'))) !== undefined) {
      return toolError(`Not added again: the desk is already in ${join(folder, 'src/desk')}. Change its files for what the request needs beyond it.`);
    }
    return {
      run: async () => {
        const written: WrittenFile[] = [];
        const put = async (file: string, content: string) => {
          const abs = ws.resolve(join(folder, file));
          const was = await ws.readFile(abs).catch(() => null);
          if (was === content) return;
          ctx.checkpoints.record(abs, was);
          await ws.writeFile(abs, content);
          written.push({ path: displayPath(ws, abs), before: was, after: content });
          // The screens and their rules are tested; config.js holds the settings and is there to be changed.
          if (/[\\/]?desk[\\/].*\.(?:jsx?|tsx?)$/.test(file) && !/config\.[jt]s$|\.test\./.test(file)) ctx.files.markTested?.(abs, content);
        };
        const oldApp = (await read(ws, join(folder, app.appFile))) ?? '';
        const html = (await read(ws, join(folder, 'index.html'))) ?? '';
        const data = await seedItems(ws, folder, app.appFile);
        const dataText = data ? ((await read(ws, join(folder, 'src', data.from.replace(/^\.\.\//, '')))) ?? '') : '';
        const oldItemsKey = [...oldApp.matchAll(/(?:getItem|load\w*)\(\s*['"]([^'"]+)['"]/g)].map((m) => m[1]!).find((key) => /item|product|stock|inventor/i.test(key));
        const name = appName(html, oldApp, app.pkg.name);
        const settings = deskSettings(ctx.request ?? '', args, { name, code: `${oldApp}\n${dataText}`, oldItemsKey });

        // The look: the app's own stylesheet becomes the design when it is bare, as add_design would make it.
        const bare = await bareWebApp(ws, folder).catch(() => undefined);
        const design = upgradeDesign(ctx.request ?? '', name);
        let designAt: string;
        if (bare && bare.kind === 'react') {
          designAt = bare.stylesheet;
          await put(bare.stylesheet.slice(folder ? folder.length + 1 : 0), design.css);
          if (bare.link) {
            const entryText = (await read(ws, join(folder, app.entry))) ?? '';
            await put(app.entry, `import './design.css';\n${entryText}`);
          }
        } else {
          designAt = join(folder, 'src/desk/design.css');
          await put('src/desk/design.css', design.css);
        }
        designGiven(ws.root);

        for (const [file, content] of Object.entries(SHOP_DESK_FILES)) {
          const text = file === 'src/desk/DeskApp.jsx' && !(bare && bare.kind === 'react') ? content.replace("import './desk.css';", "import './design.css';\nimport './desk.css';") : content;
          await put(file, text);
        }
        await put('src/desk/config.js', configJs(settings, data));
        if (app.pkg.type !== 'module') await put('src/desk/package.json', '{ "type": "module" }\n');
        await put(app.appFile, `import DeskApp from './desk/DeskApp.jsx';\n\n/** The shop desk (src/desk/): ${settings.screens.length} screens, its settings in src/desk/config.js. */\nexport default function App() {\n  return <DeskApp />;\n}\n`);

        const scripts = { ...app.pkg.scripts };
        const testCommand = 'node --test src/desk/billing.test.js';
        const testScript = !scripts.test || /no test specified/.test(scripts.test) ? 'test' : 'test:desk';
        if (scripts[testScript] !== testCommand) {
          scripts[testScript] = testCommand;
          const manifest = (await read(ws, join(folder, 'package.json')))!;
          await put('package.json', `${JSON.stringify({ ...JSON.parse(manifest), scripts }, null, 2)}\n`);
        }
        if (settings.email) {
          const env = (await read(ws, join(folder, '.env.example'))) ?? '';
          const missing = ENV_KEYS.filter((key) => !new RegExp(`^\\s*${key}\\s*=`, 'm').test(env));
          if (missing.length) {
            const head = env ? `${env.trimEnd()}\n\n` : '';
            await put('.env.example', `${head}# EmailJS (emailjs.com), to email invoices from the desk. Without them, Email opens the mail app.\n${missing.map((key) => `${key}=`).join('\n')}\n`);
          }
        }

        const where = join(folder, 'src/desk');
        const setting = [
          `currency ${settings.currency}`,
          settings.tax.rate ? `${settings.tax.name} ${settings.tax.rate}%` : 'no tax',
          `payments ${settings.payments.join(', ')}`,
          `refunds ${settings.refunds.join(', ')}`,
          settings.whatsapp ? 'WhatsApp share on' : 'no WhatsApp share',
          settings.email ? 'email on' : 'no email',
        ].join('; ');
        const content = [
          `Added the shop desk to ${name}, and it is finished: Billing, Inventory, Invoices, Returns and Activity log, in ${where}/ (pages/ has one file a screen; store.js keeps the data in the browser; billing.js has the rules). ${join(folder, app.appFile)} now draws it.`,
          `Design: "${design.theme}"${design.colour ? ` in ${design.colour}` : ''} (${designAt}).`,
          `Settings in ${where}/config.js: ${setting}. ${data ? `Items start from ${data.name} in ${join(folder, 'src', data.from.replace(/^\.\.\//, ''))}` : 'The inventory starts empty'}${oldItemsKey ? `, or the stock the old app kept (${oldItemsKey})` : ''}.`,
          `Already true, and tested by npm${testScript === 'test' ? ' test' : ' run test:desk'} (9 tests): line totals with edited prices and quantities; selling price from cost and margin; a PDF invoice without cost or profit; a percentage or fixed discount; tax after discount; change; no sale beyond stock; a sale takes stock out; invoices numbered in turn; a return never more than was sold less what came back already, restocks, and its refunds add up to the invoice total; every sale, stock change and return is logged.`,
          settings.email ? `Email: through EmailJS once ${ENV_KEYS.join(', ')} are set in .env (listed in .env.example); until then the Email button opens the mail app. Tell the person this in your reply.` : '',
          `What is left: npm install if there is no node_modules folder, then npm${testScript === 'test' ? ' test' : ' run test:desk'} and npm run build, once each. Those tests are the test of billing, stock and returns.`,
          `These screens need no browser check from you: before the task ends FreeAgentCoder opens the built app itself, on a desktop and a phone, and presses its buttons. So no check_page, browser or test_app unless you change a screen yourself, and no reading these files over. Change only what the request asks that these screens do not do, in the screen it belongs to; do not rewrite these files or add another stylesheet. In your reply say what the tests cover, not a click-through you did not make.`,
        ]
          .filter(Boolean)
          .join('\n\n');
        return { content, summary: `shop desk added: ${settings.screens.length} screens`, written };
      },
    };
  },
};
