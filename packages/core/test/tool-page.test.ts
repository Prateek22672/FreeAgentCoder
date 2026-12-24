import { promises as fs } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { loanStart, TOOL_JS, toolKind, toolNextSteps, toolPageFiles, toolPlace } from '../src/design/toolPage';
import { tokensCss } from '../src/design';
import { writeFiles } from '../src/node/scaffold';

const CAFE = 'Make a QR menu for my cafe, Filter Kaapi House in Chennai. Customers scan the QR on their table and see the menu by category (coffee, tiffin, sweets) with a veg mark and the price in rupees, add items to an order, and send the order to us on WhatsApp with their table number, which comes from the QR link (like ?table=4). Just the menu page, no admin or login.';
const EMI = "I'm comparing home loans. Make me an EMI calculator page: loan amount, interest rate and years, the monthly EMI, total interest, a year-by-year table of principal and interest paid, and what changes if I prepay a lump sum in a year I choose. Open it with 10 lakh rupees at 8.5% for 20 years already filled in. Just this one page, nothing saved anywhere.";
const WEATHER = 'Make a small weather page to plan treks: search a place by name, then show the next 7 days with chance of rain, min and max temperature and wind, using Open-Meteo (it needs no API key). Remember my last 5 places in the browser. Front end only.';

/** A page's script run against a stand-in document: every element it asks for is made on first use. */
function runPage(appJs: string, values: Record<string, string>) {
  const made: Record<string, any> = {};
  const element = (key = ''): any => ({
    key,
    value: values[key],
    textContent: '',
    hidden: false,
    style: {},
    children: [] as unknown[],
    dataset: {},
    className: '',
    setAttribute() {},
    removeAttribute() {},
    addEventListener() {},
    append(...kids: unknown[]) {
      this.children.push(...kids);
    },
    replaceChildren(...kids: unknown[]) {
      this.children = kids;
    },
  });
  const document = { querySelector: (s: string) => (made[s] ??= element(s)), querySelectorAll: () => [], createElement: () => element(), getElementById: (id: string) => (made[`#${id}`] ??= element(`#${id}`)) };
  const context: Record<string, unknown> = { document, requestAnimationFrame: (f: () => void) => f(), Event: class {}, URLSearchParams, location: { search: '' }, sessionStorage: { getItem: () => null, setItem() {} }, localStorage: { getItem: () => null, setItem() {} } };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(TOOL_JS, context);
  vm.runInContext(appJs, context);
  return made;
}

const text = (node: any): string => (typeof node === 'string' ? node : `${node?.textContent ?? ''}${(node?.children ?? []).map(text).join('')}`);

describe('tool pages (17 Dec: the EMI, weather and café pages were hand-written over a placeholder)', () => {
  it('knows a page people use from one they read', () => {
    expect(toolKind(CAFE)).toBe('menu');
    expect(toolKind(EMI)).toBe('calculator');
    expect(toolKind(WEATHER)).toBe('weather');
    expect(toolKind('A landing page for my cafe in Chennai with the menu, hours and reviews')).toBeUndefined();
    expect(toolKind('A website for my weather app, to promote it')).toBeUndefined();
  });

  it('opens a loan on the numbers the person gave', () => {
    expect(loanStart(EMI, 'INR')).toEqual({ amount: 1_000_000, rate: 8.5, years: 20 });
    expect(loanStart('a 1.2 crore home loan at 9 percent over 25 yrs', 'INR')).toEqual({ amount: 12_000_000, rate: 9, years: 25 });
    expect(loanStart('a $450,000 mortgage at 6.75% for 30 years', 'USD')).toEqual({ amount: 450_000, rate: 6.75, years: 30 });
    expect(loanStart('an EMI calculator', 'INR')).toEqual({ amount: 3_000_000, rate: 8.5, years: 20 });
  });

  it('works out the EMI the bank does: 10 lakh at 8.5% for 20 years is ₹8,678 a month', () => {
    const files = toolPageFiles('calculator', 'editorial-light', 'Home loan EMI', 'Compare home loans.', EMI, (look) => tokensCss(look));
    expect(files['index.html']).toContain('value="10,00,000"');
    expect(files['index.html']).toContain('id="lump"');
    const page = runPage(files['js/app.js']!, { '#amount': '10,00,000', '#rate': '8.5', '#years': '20' });
    expect(page['#emi']!.textContent).toBe('₹8,678');
    expect(page['#rows']!.children).toHaveLength(20);
    expect(text(page['#saving'])).toContain('Add a lump sum');
  });

  it('shows what a prepayment saves, with the EMI kept', () => {
    const files = toolPageFiles('calculator', 'warm-catalog', 'Home loan EMI', 'Compare home loans.', EMI, (look) => tokensCss(look));
    const page = runPage(files['js/app.js']!, { '#amount': '10,00,000', '#rate': '8.5', '#years': '20', '#lump': '2,00,000', '#lump-year': '5' });
    expect(page['#emi']!.textContent).toBe('₹8,678');
    expect(text(page['#saving'])).toMatch(/With the prepayment you save ₹[\d,]+ in interest and finish \d+ months sooner/);
    expect(page['#rows']!.children.length).toBeLessThan(20);
  });

  it('leaves the prepayment out when it is not asked for', () => {
    const files = toolPageFiles('calculator', 'mono-app', 'EMI', 'Monthly EMI.', 'An EMI calculator for a car loan', (look) => tokensCss(look));
    expect(files['index.html']).not.toContain('id="lump"');
    const page = runPage(files['js/app.js']!, { '#amount': '5,00,000', '#rate': '9', '#years': '5' });
    expect(page['#emi']!.textContent).toBe('₹10,379');
  });

  it('never invents the café’s WhatsApp number, and reads the table from the link', () => {
    const files = toolPageFiles('menu', 'warm-catalog', 'Filter Kaapi House', 'Order from your table.', CAFE, (look) => tokensCss(look));
    expect(files['js/app.js']).toContain("const WHATSAPP = '';");
    expect(files['js/app.js']).toContain("get('table')");
  });

  it('opens a weather page on a place the request names', () => {
    expect(toolPlace('the weather in Manali for my trek')).toBe('Manali');
    expect(toolPlace(WEATHER)).toBe('New Delhi');
    const files = toolPageFiles('weather', 'editorial-light', 'Trek weather', 'Plan treks.', WEATHER, (look) => tokensCss(look));
    expect(files['js/app.js']).toContain('geocoding-api.open-meteo.com');
    expect(files['js/app.js']).toContain('wind_speed_10m_max');
    expect(files['js/app.js']).toContain('const KEEP = 5;');
  });

  it('never moves or focuses the page by itself (the EMI page scrolled 696 px on open)', () => {
    for (const kind of ['calculator', 'weather', 'menu'] as const) {
      const files = toolPageFiles(kind, 'editorial-light', 'X', 'Y.', '', (look) => tokensCss(look));
      expect(files['index.html']).not.toMatch(/autofocus/);
      expect(files['js/app.js']).not.toMatch(/\.focus\(|scrollTo\(/);
      // The menu's chips scroll to a section only when one is clicked.
      expect(files['js/app.js']!.replace(/onclick: \(\) => document\.getElementById\(slug\(s\.section\)\)\.scrollIntoView/, '')).not.toMatch(/scrollIntoView/);
    }
    expect(TOOL_JS).not.toMatch(/\.focus\(|scrollIntoView|scrollTo\(/);
  });

  it('is what create_project writes for a plain page people use, without the landing kit', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fac-tool-'));
    try {
      const written = await writeFiles('static', dir, 'Home Loan EMI', 'Compare home loans.', undefined, undefined, 'node', EMI);
      expect(written.sort()).toEqual(['css/style.css', 'css/tool.css', 'favicon.svg', 'index.html', 'js/app.js', 'js/tool.js']);
      expect(await fs.readFile(path.join(dir, 'css/style.css'), 'utf8')).toContain('every part of the tool kit reads them (tool.css)');
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
    expect(toolNextSteps('menu', 'cafe', 'warm-catalog')).toMatch(/never invent one/);
  });
});

describe('a tool page begun by hand (17 Dec: the EMI page skipped create_project and spent 1.5M tokens)', () => {
  it('is pointed to create_project once, and written on the second try', async () => {
    const { writeFileTool } = await import('../src/tools/write');
    const { FileReadTracker } = await import('../src/agent/state');
    const { MemoryWorkspace } = await import('../src/workspace/memory');
    const ws = new MemoryWorkspace({});
    const write = async (request: string) => {
      const ctx = { workspace: ws, signal: new AbortController().signal, files: new FileReadTracker(), checkpoints: { record() {} }, todos: { get: () => [], set() {} }, request } as never;
      const prepared = await writeFileTool.prepare!({ path: 'index.html', content: '<!doctype html>\n<title>EMI</title>\n<main></main>\n' }, ctx);
      return 'content' in prepared ? prepared.content : 'written';
    };
    expect(await write(EMI)).toContain('create_project with kind "static" sets it up as a working calculator');
    expect(await write(EMI)).toBe('written');
    expect(await write('A landing page for my bakery with the menu and hours')).toBe('written');
  });
});
