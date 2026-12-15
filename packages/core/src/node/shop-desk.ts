import { upgradeDesign } from '../design/upgradeStyles';
import { toolError, type Tool, type WrittenFile } from '../tools/types';
import { designGiven } from '../tools/write';
import { displayPath, type Workspace } from '../workspace/types';
import { bareWebApp } from './design-tool';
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
export function deskSettings(request: string, args: ShopDeskArgs, app: { name: string; code: string; oldItemsKey?: string }): DeskSettings {
  const currency = (args.currency?.trim().toUpperCase() || currencyOf(`${request}\n${app.code}`)).slice(0, 3);
  const place = CURRENCIES[currency] ?? { locale: 'en-US', country: '' };
  const taxSaid = /(\d+(?:\.\d+)?)\s*%\s*(GST|VAT|sales tax|tax)\b/i.exec(request) ?? /\b(GST|VAT|sales tax|tax)\s*(?:of|at|@|:)?\s*(\d+(?:\.\d+)?)\s*%/i.exec(request);
  const rateSaid = taxSaid ? Number(/\d/.test(taxSaid[1]!) ? taxSaid[1] : taxSaid[2]) : undefined;
  const nameSaid = taxSaid ? (/\d/.test(taxSaid[1]!) ? taxSaid[2]! : taxSaid[1]!) : /\bGST\b/.test(request) ? 'GST' : /\bVAT\b/.test(request) ? 'VAT' : undefined;
  const taxName = (args.tax_name?.trim() || nameSaid || (currency === 'INR' ? 'GST' : 'Tax')).replace(/^(gst|vat)$/i, (m) => m.toUpperCase()).replace(/^(sales tax|tax)$/i, (m) => m[0]!.toUpperCase() + m.slice(1).toLowerCase());
  const given = args.tax_percent === undefined || args.tax_percent === null ? NaN : Number(args.tax_percent);
  const rate = Number.isFinite(given) ? Math.max(0, given) : (rateSaid ?? 0);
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
    screens: ['billing', 'inventory', 'invoices', 'returns', 'activity'],
    storageKey: `${slug(app.name) || 'shop'}-desk`,
    oldItemsKey: app.oldItemsKey ?? '',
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
export function configJs(settings: DeskSettings, seed?: { name: string; from: string }): string {
  const lines = [
    '/** The shop desk\'s settings. Change them here: every screen reads them. */',
    ...(seed ? [`import { ${seed.name} } from '${seed.from}';`, ''] : ['']),
    `export const DESK = ${JSON.stringify(settings, null, 2).replace(/"([a-zA-Z]+)":/g, '$1:')};`,
    '',
    `/** The items the desk starts with, the first time it opens (after that, the Inventory screen keeps them). */`,
    `export const STARTING_ITEMS = ${seed ? seed.name : '[]'};`,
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

export const addShopDeskTool: Tool<ShopDeskArgs> = {
  name: 'add_shop_desk',
  description:
    "A shop's billing desk in one step, from tested files, into an existing React app in JavaScript: Billing (pick items, edit each line's price and quantity, a percentage or fixed discount, tax, totals, amount received and change, save the invoice and take the items out of stock), Inventory (add, edit, count stock), Invoices (view, print, WhatsApp share, email to the customer), Returns (find the invoice, return part of it, never more than was sold, restock, refund) and an Activity log of every sale, stock change and return. Saved in the browser, with the app's design and a menu that becomes a tab bar on a phone, and npm test for its rules. Settings left out are read from the request. Call it once, first, then change only what the request asks beyond it.",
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
          `Already true, and tested by npm${testScript === 'test' ? ' test' : ' run test:desk'} (6 tests): line totals with edited prices and quantities; a percentage or fixed discount; tax after discount; change; no sale beyond stock; a sale takes stock out; invoices numbered in turn; a return never more than was sold less what came back already, restocks, and its refunds add up to the invoice total; every sale, stock change and return is logged.`,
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
