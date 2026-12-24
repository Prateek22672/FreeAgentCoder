import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { typecheckThatChecks } from '../src/node/toolchain-mistakes';
import { appDesign, deskFor, emptyWorkspace, landingPlan, nextSteps, relaxAppTsconfig } from '../src/node/scaffold';
import { DESK_LAYOUT_TSX, deskAppTs, deskHomeTsx, deskKitTsx, deskPageTsx, deskRouterTsx, deskSections, deskSiteTs } from '../src/design/deskFrame';
import { syntaxError } from '../src/util/syntax';
import { landingKind } from '../src/design/sections';
import { pickDirection, readAsk } from '../src/design';

describe('a page people use wears a working look, never a showpiece (17 Dec weather page)', () => {
    const look = (asked: string) => pickDirection(readAsk(asked), undefined, asked).id;
    it.each([
        'Make a small weather page to plan treks: search a place by name, then show the next 7 days with chance of rain, min and max temperature and wind, using Open-Meteo (it needs no API key). Remember my last 5 places in the browser, and say so plainly if the weather cannot be fetched. Front end only.',
        "I'm comparing home loans. Make me an EMI calculator page: loan amount, interest rate and years, the monthly EMI, total interest, a year-by-year table of principal and interest paid, and what changes if I prepay a lump sum in a year I choose. Open it with 10 lakh rupees at 8.5% for 20 years already filled in. Just this one page, nothing saved anywhere.",
        'Make a QR menu for my cafe, Filter Kaapi House in Chennai. Customers scan the QR on their table and see the menu by category (coffee, tiffin, sweets) with a veg mark and the price in rupees, add items to an order, and send the order to us on WhatsApp with their table number, which comes from the QR link (like ?table=4). Just the menu page, no admin or login. It will mostly be opened on phones.',
        'a unit converter tool for cooking: cups, grams and spoons',
    ])('%s', (asked) => {
        expect(['mono-app', 'editorial-light', 'warm-catalog']).toContain(look(asked));
    });
    it('still gives a product launch its showpiece', () => {
        expect(look('A launch page for our AI assistant app with a waitlist')).toBe('cinema');
    });
});
import { APP_KIT_TSX } from '../src/design/appKit';
import { APP_WIDGETS_TSX } from '../src/design/appWidgets';

/**
 * The fixes from the owner's jewellery brief run on 15 Nov (2.38M tokens, an app that did not build): a type check that
 * checked nothing, a project put in a folder inside the empty one opened for it, and a back office that started as a
 * marketing page.
 */

const JEWEL = { name: '1 Gram Jewelry Shop', description: 'A mobile-first React demo app for a 1-gram jewelry shop with inventory management, cart, pricing, invoice PDF generation, and WhatsApp receipt sharing' };

const dirs: string[] = [];
function project(tsconfig: object): string {
  const root = mkdtempSync(path.join(tmpdir(), 'fac-tsc-'));
  dirs.push(root);
  mkdirSync(path.join(root, 'app'));
  writeFileSync(path.join(root, 'app', 'tsconfig.json'), JSON.stringify(tsconfig, null, 2));
  return root;
}
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

describe('a type check that checks something', () => {
  const vite = { files: [], references: [{ path: './tsconfig.app.json' }, { path: './tsconfig.node.json' }] };

  it('runs tsc --noEmit as tsc -b where tsconfig.json only points to others, and says so', () => {
    const root = project(vite);
    const fixed = typecheckThatChecks('cd app && npx tsc --noEmit', root);
    expect(fixed?.command).toBe('cd app && npx tsc -b');
    expect(fixed?.note).toContain('checks nothing and always passes');
    expect(typecheckThatChecks('cd app && npx tsc --noEmit --pretty false 2>&1 | head -40', root)?.command).toBe('cd app && npx tsc -b --pretty false 2>&1 | head -40');
  });

  it('leaves a check that names its config, a build, or a project that lists its files', () => {
    const root = project(vite);
    expect(typecheckThatChecks('cd app && npx tsc --noEmit -p tsconfig.app.json', root)).toBeUndefined();
    expect(typecheckThatChecks('cd app && npx tsc -b', root)).toBeUndefined();
    expect(typecheckThatChecks('cd app && npm run build', root)).toBeUndefined();
    const plain = project({ compilerOptions: { strict: true }, include: ['src'] });
    expect(typecheckThatChecks('cd app && npx tsc --noEmit', plain)).toBeUndefined();
  });
});

describe('the tool itself is an app, not a page about it (21 Nov)', () => {
  it('gives no landing page to a tracker, a planner or an app, and keeps it for a page about a product or a business', () => {
    expect(landingKind('A study planner to track my courses, lessons and progress')).toBeUndefined();
    expect(landingKind('A personal dashboard to track social media reach and engagement')).toBeUndefined();
    expect(landingKind('An analytics app for social media teams to follow reach and engagement')).toBeUndefined();
    expect(landingKind('A fitness tracker for my gym workouts')).toBeUndefined();
    expect(landingKind('A landing page for my analytics startup')).toBe('saas');
    expect(landingKind('A website for my yoga studio where members can track their classes')).toBe('local');
    expect(landingKind('Online courses in watercolour painting, with lessons and a coach')).toBe('course');
    expect(landingKind('A neighbourhood bakery with sourdough and coffee')).toBe('food');
  });

  it("gives a café's QR menu neither the café's landing page nor the back office's desk (17 Dec)", () => {
    const ask =
      'Make a QR menu for my cafe, Filter Kaapi House in Chennai. Customers scan the QR on their table and see the menu by category (coffee, tiffin, sweets) with a veg mark and the price in rupees, add items to an order, and send the order to us on WhatsApp with their table number, which comes from the QR link (like ?table=4). Just the menu page, no admin or login. It will mostly be opened on phones.';
    expect(landingKind(ask)).toBeUndefined();
    // The model's own one-line description says only what the business is: the request decides.
    const design = appDesign('Filter Kaapi House', 'Menu and orders for the cafe', undefined, undefined, ask);
    expect(design).toBeDefined();
    expect(design!.family.id).not.toBe('desk');
    expect(deskFor('Filter Kaapi House', 'Menu and orders for the cafe', design!.family.id, ask)).toBeUndefined();
    // A café's or restaurant's own site is still one.
    expect(landingKind('A website for my bakery in Pune with our menu and opening hours')).toBe('food');
    expect(landingKind('A restaurant website where people can book a table')).toBe('food');
  });

  it('gives a calculator or a weather page no business page, even with a headline passed for it (17 Dec)', () => {
    const emi = "I'm comparing home loans. Make me an EMI calculator page: loan amount, interest rate and years, the monthly EMI, total interest. Just this one page, nothing saved anywhere.";
    const headline = { headline: 'Know your EMI before you sign', intro: 'Monthly EMI, total interest and a yearly table.' };
    expect(landingPlan('EMI Calculator', 'Home loan EMI calculator with a yearly table', undefined, undefined, emi, headline)).toBeUndefined();
    expect(landingKind('Trek Weather. A 7-day weather page for treks using the Open-Meteo API')).toBeUndefined();
    // A business's own words still make a business site, and a page about a tool is still a page.
    expect(landingPlan("Asha's Kitchen", 'Home-cooked tiffins in Pune', undefined, undefined, 'A website for my tiffin service', headline)?.kind).toBeDefined();
    expect(landingKind('A landing page for our currency converter app')).toBeDefined();
  });
});

describe("Vite's lint switches", () => {
  it('no longer fail the build over an unused import or a type imported without `type`', () => {
    const vite = '{\n  "compilerOptions": {\n    /* Bundler mode */\n    "moduleResolution": "bundler",\n    "verbatimModuleSyntax": true,\n    "noEmit": true,\n\n    /* Linting */\n    "noUnusedLocals": true,\n    "noUnusedParameters": true,\n    "erasableSyntaxOnly": true\n  },\n  "include": ["src"]\n}\n';
    const relaxed = relaxAppTsconfig(vite);
    expect(relaxed).toContain('"noUnusedLocals": false');
    expect(relaxed).toContain('"noUnusedParameters": false');
    expect(relaxed).toContain('"verbatimModuleSyntax": false,\n    "isolatedModules": true,\n    "noEmit": true');
    expect(relaxed).toContain('/* Bundler mode */');
    expect(relaxAppTsconfig(relaxed)).toBe(relaxed);
  });
});

describe('an empty folder opened for the work', () => {
  it('is the project folder, whatever name the model gives it', () => {
    expect(emptyWorkspace([])).toBe(true);
    expect(emptyWorkspace(['.git', 'README.md', '.vscode', 'LICENSE'])).toBe(true);
    expect(emptyWorkspace(['notes.txt'])).toBe(false);
    expect(emptyWorkspace(['.git', 'src'])).toBe(false);
  });
});

describe("the owner's rule: solid colours only", () => {
  it('puts no gradient in the app kit, its widgets or the desk frame', () => {
    for (const [name, text] of Object.entries({ APP_KIT_TSX, APP_WIDGETS_TSX, DESK_LAYOUT_TSX, desk: deskKitTsx() })) {
      expect(/linearGradient|radialGradient|gradient\(/i.test(text), name).toBe(false);
    }
  });
});

describe('the desk frame for a business tool', () => {
  it('gives the jewellery brief its parts, and no frame to an app that is not a back office', () => {
    const design = appDesign(JEWEL.name, JEWEL.description)!;
    expect(deskFor(JEWEL.name, JEWEL.description, design.family.id)?.map((s) => s.label)).toEqual(['Dashboard', 'Inventory', 'Billing', 'Pricing']);
    expect(deskFor('Quiz Maker', 'Make a quiz and play it with friends', 'warm-playful')).toBeUndefined();
  });

  it('leaves out a part the brief rules out, and a customer who only gets a receipt', () => {
    const parts = deskSections('A shop desk with stock and billing. There will be no real customers visiting.').map((s) => s.label);
    expect(parts).toContain('Inventory');
    expect(parts).not.toContain('Customers');
    expect(deskSections('Billing that sends the PDF to the customer on WhatsApp').map((s) => s.label)).not.toContain('Customers');
    expect(deskSections('Billing, and a customer list with their phone numbers').map((s) => s.label)).toContain('Customers');
  });

  it("takes the parts from the person's own words when the model's line leaves one out", () => {
    // 15 Nov: the model's description named inventory, cart and billing; the brief also asked for pricing and margins.
    const short = 'A single-page React demo for a 1-gram jewelry shop with inventory, cart, billing and WhatsApp receipts';
    const brief = 'Take seven sample items in the inventory. Billing: add items to a cart and make a bill. Pricing: cost price plus a margin, and a discount in percent or rupees.';
    expect(deskFor('1 Dash Gram', short, 'desk')?.map((s) => s.label)).not.toContain('Pricing');
    expect(deskFor('1 Dash Gram', short, 'desk', brief)?.map((s) => s.label)).toEqual(['Dashboard', 'Inventory', 'Billing', 'Pricing']);
  });

  it('writes files that parse, and tells the agent to keep the frame and check types with tsc -b', () => {
    const desk = deskSections(`${JEWEL.name}. ${JEWEL.description}`);
    const files: Record<string, string> = {
      'src/data/app.ts': deskAppTs(desk),
      'src/data/site.ts': deskSiteTs(JEWEL.name, JEWEL.description, 'Jewellery desk'),
      'src/components/desk.tsx': deskKitTsx(),
      'src/components/Layout.tsx': DESK_LAYOUT_TSX,
      'src/router.tsx': deskRouterTsx(desk),
      'src/pages/Home.tsx': deskHomeTsx(desk),
      ...Object.fromEntries(desk.slice(1).map((s) => [`src/pages/${s.page}.tsx`, deskPageTsx(s)])),
    };
    for (const [file, text] of Object.entries(files)) expect(syntaxError(file, text), file).toBeUndefined();
    expect(files['src/pages/Inventory.tsx']).toContain('export function Inventory()');
    expect(files['src/router.tsx']).toContain("{ path: \"inventory\", element: <Inventory /> }");
    const steps = nextSteps('react', '.', undefined, undefined, appDesign(JEWEL.name, JEWEL.description), desk);
    expect(steps).toContain('no landing page, hero or footer');
    expect(steps).toContain('npx tsc -b');
  });
});
