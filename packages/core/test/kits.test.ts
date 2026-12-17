import { describe, expect, it } from 'vitest';
import { BOOKING_DESK_FILES } from '../src/node/bookingDeskFiles';
import { FEES_DESK_FILES } from '../src/node/feesDeskFiles';
import { buildKit, pickKit, plansIn, type KitKind } from '../src/node/kits';
import { MEMBERS_DESK_FILES } from '../src/node/membersDeskFiles';
import { addRecords } from '../src/node/records';
import { deskServerFiles, wantsSignIn } from '../src/node/scaffold';
import { configJs, itemFieldsOf } from '../src/node/shop-desk';
import { MemoryWorkspace } from '../src/workspace/memory';

const TUITION =
  "Make a small app for a home tuition teacher: a list of students with their class and phone, monthly fees marked paid or due in rupees, a reminder list of who still owes this month, and a simple dashboard of the month's collection. Front end only, save in the browser.";
const SALON =
  "Make a booking app for a small pet grooming salon: today's appointments, add, edit or cancel a booking (ask before cancelling), a services list with prices in rupees, and a simple landing page. Front end only, save in the browser.";
// The release check's gym, word for word (17 Dec: no kit matched, 2.86M tokens and 22 minutes by hand).
const GYM =
  'i run a small gym in Kochi called Iron Temple Fitness. need an app for my front desk: members with phone number, plan (monthly 1500, quarterly 4000, yearly 14000 rupees), join date and the plan end date worked out from it, mark who checked in today, a list of members whose plan ends in the next 7 days with a whatsapp reminder button, and a dashboard with active members and this month collection. front end only, save in the browser';

const build = (kind: KitKind, request: string) => buildKit(kind, { name: 'Demo', packageName: 'demo', description: 'A demo', request, favicon: '<svg/>' });

/** Every `from './x'` in a kit's screens points to a file the kit writes. */
function importsMissing(files: Record<string, string>): string[] {
  const missing: string[] = [];
  for (const [file, content] of Object.entries(files)) {
    if (!/\.jsx?$/.test(file)) continue;
    for (const m of content.matchAll(/(?:from|import)\s+'(\.{1,2}\/[^']+)'/g)) {
      const target = new URL(m[1]!, `file:///${file}`).pathname.slice(1);
      if (files[target] === undefined) missing.push(`${file} -> ${m[1]}`);
    }
  }
  return missing;
}

describe('finished apps for the requests that keep repeating (16 Dec)', () => {
  it('picks the kit the request is', () => {
    expect(pickKit(TUITION)).toBe('fees');
    expect(pickKit('Track the monthly rent my tenants owe')).toBe('fees');
    expect(pickKit(SALON)).toBe('booking');
    expect(pickKit('A clinic app to manage appointments')).toBe('booking');
    expect(pickKit('Inventory and billing for my hardware shop')).toBe('shop');
  });

  it('leaves alone what no kit covers', () => {
    for (const request of [
      'A website for a hair salon where people can see our services',
      'A hotel room booking app with check-in dates',
      'Book table reservations at my restaurant with a dashboard',
      'A school website with the fee structure',
      'A personal expense tracker with monthly budgets',
      'A booking app for a salon, in TypeScript',
    ]) {
      expect(pickKit(request), request).toBeUndefined();
    }
  });

  it('writes every file its screens import, with nothing in TypeScript', () => {
    for (const [kind, request, own] of [['fees', TUITION, FEES_DESK_FILES], ['booking', SALON, BOOKING_DESK_FILES], ['members', GYM, MEMBERS_DESK_FILES]] as const) {
      const { files } = build(kind, request);
      for (const file of Object.keys(own)) expect(files[file], `${kind} ${file}`).toBeTruthy();
      expect(importsMissing(files), kind).toEqual([]);
      expect(Object.keys(files).some((file) => /\.tsx?$/.test(file))).toBe(false);
    }
    expect(importsMissing(build('shop', 'Inventory and billing with GST').files)).toEqual([]);
  });

  it('words the desk and its money for the trade', () => {
    const tuition = build('fees', TUITION).files['src/desk/config.js']!;
    expect(tuition).toContain('many: "Students"');
    expect(tuition).toContain('currency: "INR"');
    const salon = build('booking', SALON).files['src/desk/config.js']!;
    expect(salon).toContain('extra: "Pet\'s name"');
    expect(salon).toContain('landing: true');
    expect(salon).toContain('Full groom');
    const clinic = build('booking', 'A clinic app to manage appointments').files['src/desk/config.js']!;
    expect(clinic).toContain('landing: false');
    expect(clinic).toContain('Consultation');
  });

  it('writes the notes a later chat reads: where things are, and the design', () => {
    for (const [kind, request] of [['fees', TUITION], ['booking', SALON], ['members', GYM], ['shop', 'Inventory and billing with GST']] as const) {
      const { files } = build(kind, request);
      expect(files['DESIGN.md'], kind).toMatch(/^---\nname: "Demo"\ncolors:\n {2}page: "#/);
      expect(files['DESIGN.md'], kind).toContain('font-head: ');
      expect(files['AGENTS.md'], kind).toContain('src/desk/config.js');
    }
  });

  it('tells the model the app is built and asks for no rewrite', () => {
    const words = build('booking', SALON).words('.');
    expect(words).toContain('STARTING_SERVICES');
    expect(words).toMatch(/Do not rewrite these screens/);
  });

  it('refuses add_records in a finished app, which would add a second set of records reached from nowhere', async () => {
    const ws = new MemoryWorkspace(build('fees', TUITION).files);
    const out = await addRecords(ws, { name: 'student', fields: [{ name: 'name', type: 'text', required: true }] }, { checkpoints: { record() {} } });
    expect(out).toMatch(/^Not added: this app came finished/);
  });
});

describe('a kit with sign-in: its screens on the full-stack server, each account’s desk saved there (16 Dec)', () => {
  // The release check's jewellery shop, word for word: it skipped the kit and took 3.3M tokens and 50 minutes.
  const JEWELLERY =
    'Build a jewellery shop desk with sign-in. Inventory: products with a name, a category (coins, earrings, bangles, chains, pendants, rings), weight in grams, cost price, stock and a reorder level. A billing desk: find products by name or category, add them to a bill, a discount, 3% GST, and completing the bill lowers the stock. A dashboard: today’s sales, gross profit, pieces in stock, stock value at cost, and the items at or below their reorder level.';
  const withAccounts = (kind: KitKind, request: string) => buildKit(kind, { name: 'Demo', packageName: 'demo', description: 'A demo', request, favicon: '<svg/>', accounts: true });

  it('says in AGENTS.md what it already does, so "now add margins" is answered from it (16 Dec: 83 steps, 2M tokens)', () => {
    const shop = withAccounts('shop', JEWELLERY).files['AGENTS.md']!;
    expect(shop).toContain('## What it already does');
    expect(shop).toMatch(/item's own when it has one, else its category's, else the shop's default/);
    expect(shop).toContain('client/src/desk/billing.js');
    expect(shop).toContain('GST at 3%');
    expect(shop).toContain('weight (g)');
    // Without cost prices the margins are there and off, and the note says how to turn them on.
    const plain = buildKit('shop', { name: 'Kirana', packageName: 'kirana', description: 'A kirana billing desk', request: 'a billing desk for my kirana store', favicon: '<svg/>' }).files['AGENTS.md']!;
    expect(plain).toMatch(/pricing: true in src\/desk\/config\.js turns it on/);
    for (const kind of ['fees', 'booking', 'members'] as const) {
      expect(buildKit(kind, { name: 'Demo', packageName: 'demo', description: 'A demo', request: 'a tuition fees app', favicon: '<svg/>' }).files['AGENTS.md']).toContain('## What it already does');
    }
  });

  it('asks for sign-in only when the request does', () => {
    expect(wantsSignIn(JEWELLERY)).toBe(true);
    expect(wantsSignIn('a fees app with login for my tuition')).toBe(true);
    expect(wantsSignIn(TUITION)).toBe(false);
    // A shop's accounts are its books, and "front end only" keeps it in the browser.
    expect(wantsSignIn('a billing app to keep the accounts of my shop')).toBe(false);
    expect(wantsSignIn('a booking app with sign in, front end only')).toBe(false);
  });

  it('puts the screens in client/ with the server under them, and every import is there', () => {
    for (const [kind, request] of [
      ['shop', JEWELLERY],
      ['fees', 'a tuition fees app with login: students, monthly fees, who owes'],
      ['booking', 'a booking app with sign in for my pet grooming salon'],
      ['members', 'a gym membership desk with login: plans, renewals, check-ins'],
    ] as const) {
      const kit = withAccounts(kind, request);
      const files = { ...kit.files, ...deskServerFiles('Demo') };
      expect(Object.keys(kit.files).filter((file) => !file.startsWith('client/')).sort(), kind).toEqual(['.gitignore', 'AGENTS.md', 'DESIGN.md', 'README.md']);
      const client = Object.fromEntries(Object.entries(files).filter(([file]) => file.startsWith('client/')).map(([file, text]) => [file.slice('client/'.length), text]));
      expect(importsMissing(client), kind).toEqual([]);
      // Who is signed in decides what opens; /api goes to the server in development.
      expect(files['client/src/main.jsx'], kind).toContain("import { openDesk } from './desk/saved.js';");
      expect(files['client/vite.config.js'], kind).toContain("proxy: { '/api': 'http://localhost:4000' }");
      expect(files['client/src/desk/config.js'], kind).toMatch(/about: "[^"]+",\s*icon: "\w+"/);
      expect(files['AGENTS.md'], kind).toContain('server/src/routes/desk.ts');
      expect(kit.words('.'), kind).toContain('demo@example.com / Demo-pass-123');
      expect(kit.words('.'), kind).toContain('client/src/desk/config.js');
    }
  });

  it('mounts the desk on the starter’s server, before its 1 MB body limit, behind sign-in', () => {
    const server = deskServerFiles('Demo Shop');
    const app = server['server/src/app.ts']!;
    expect(app).toContain("import { desk } from './routes/desk.js';");
    expect(app.indexOf("app.use('/api/desk', express.json({ limit: '16mb' }), desk);")).toBeLessThan(app.indexOf("app.use(express.json({ limit: '1mb' }));"));
    expect(server['server/src/routes/desk.ts']).toContain('desk.use(requireAuth);');
    expect(server['server/src/routes/auth.ts']).toContain("auth.post('/signup'");
    expect(server['server/src/db.ts']).toContain('MongoMemoryServer');
    expect(JSON.parse(server['package.json']!).scripts.build).toBe('npm run build --prefix server && npm run build --prefix client');
  });

  it('keeps a booking desk with sign-in to the business: no customer front page it could not save from', () => {
    const config = withAccounts('booking', 'a booking app with login for my salon, with a landing page').files['client/src/desk/config.js']!;
    expect(config).toContain('landing: false');
  });

  it('leaves a desk without sign-in as it was: in the browser, no client/ or server', () => {
    const { files } = build('shop', 'Inventory and billing with GST');
    expect(files['src/main.jsx']).toContain("import App from './App.jsx';");
    expect(Object.keys(files).some((file) => file.startsWith('client/') || file.startsWith('server/'))).toBe(false);
    expect(build('shop', 'Inventory and billing with GST').words('.')).toContain('Everything is saved in the browser.');
  });

  it('gives every item the details the request names, and the jewellery samples their weights', () => {
    expect(itemFieldsOf(JEWELLERY)).toEqual([{ key: 'weight', label: 'Weight', unit: 'g', number: true }]);
    expect(itemFieldsOf('a pharmacy billing app with batch expiry dates and HSN codes').map((field) => field.key)).toEqual(['hsn', 'batch', 'expiry']);
    expect(itemFieldsOf('Inventory and billing with GST')).toEqual([]);
    const config = withAccounts('shop', JEWELLERY).files['client/src/desk/config.js']!;
    expect(config).toContain('{"name":"1 gram gold coin","category":"Coins","cost":6800,"stock":12,"weight":1}');
  });
});

describe("each kit's first screen in its design's own layout (16 Dec)", () => {
  const SHOP = 'billing and inventory app for my jewellery shop';
  const kits = [build('fees', TUITION), build('booking', SALON), build('shop', SHOP), build('members', GYM)];

  it('writes the design’s layout into config.js and the board every first screen is drawn with', () => {
    for (const kit of kits) {
      expect(kit.files['src/desk/config.js']).toMatch(/look: \{\s*menu: "(panel|pill|dark)"/);
      for (const file of ['src/desk/board/Board.jsx', 'src/desk/board/charts.jsx', 'src/desk/board/board.css']) expect(kit.files[file]).toBeDefined();
      expect(kit.files['src/desk/DeskApp.jsx']).toMatch(/lookClass\(DESK\.look\)/);
    }
  });

  it('lays a design out as its picture is: a table-led ledger, traffic-light blocks, a breakdown with a gauge', () => {
    const look = (design: string) => /look: (\{[\s\S]*?\n {2}\})/.exec(buildKit('fees', { name: 'Demo', packageName: 'demo', description: 'A demo', request: TUITION, favicon: '', design }).files['src/desk/config.js']!)![1]!;
    expect(look('orbix-white-ledger')).toMatch(/list: "table"[\s\S]*lead: "list"[\s\S]*icons: true/);
    expect(look('class-sky-traffic-light')).toMatch(/figures: "blocks"[\s\S]*list: "tinted"/);
    expect(look('analytics-pro-pastel-purple')).toMatch(/figures: "breakdown"[\s\S]*share: "gauge"[\s\S]*gaugeStyle: "segments"/);
    expect(look('profile-mint-pastel')).toMatch(/menu: "dark"[\s\S]*list: "cards"/);
  });

  it('names the design and why in the hand-over, with what its first screen is built from', () => {
    for (const kit of kits) expect(kit.words('.')).toMatch(/Its design: "[^"]+" \((suits|feels|the design asked for|a good fit)[^)]*\), its first screen laid out like that design's own dashboard: .+\. Name the design and why/);
  });

  it('opens on example data, never an empty first screen, and the examples go in one click', () => {
    const shop = kits[2]!.files;
    expect(shop['src/desk/config.js']).toMatch(/export const SAMPLE_BILLS = true;/);
    expect(shop['src/desk/store.js']).toMatch(/function withSampleBills[\s\S]*sample: true/);
    expect(shop['src/desk/store.js']).toMatch(/removeSamples\(\)/);
    expect(kits[1]!.files['src/desk/store.js']).toMatch(/\[-6, 3\][\s\S]*\[6, 2\]/);
    expect(shop['src/desk/pages/Dashboard.jsx']).toMatch(/Remove the examples/);
  });

  it('never makes up sales over a shop’s own items (a desk made over an existing app)', () => {
    const settings = JSON.parse(JSON.stringify((kits[2] as unknown as { settings?: object }).settings ?? {}));
    expect(configJs(settings as never, { name: 'products', from: '../data/products.js' })).toMatch(/export const SAMPLE_BILLS = false;/);
  });

  it('prices samples in another currency as they would cost there, not at the exchange rate', () => {
    const fees = buildKit('fees', { name: 'Demo', packageName: 'demo', description: 'A demo', request: 'a tuition fees desk in dollars: students, monthly fees, who owes', favicon: '' });
    const fee = Number(/fee: (\d+(?:\.\d+)?)/.exec(fees.files['src/desk/config.js']!)?.[1]);
    expect(fee).toBeGreaterThanOrEqual(40);
    expect(fee % 5).toBe(0);
  });

  it('wears what the picture shows: a navy band with cards over its edge, every pastel tile, cards that show on a dark page', () => {
    const kit = (design: string) => buildKit('fees', { name: 'Demo', packageName: 'demo', description: 'A demo', request: TUITION, favicon: '', design }).files;
    // Label analytics names its band colour, and its figure cards straddle the band.
    expect(kit('label-analytics-navy-dot-matrix')['src/desk/config.js']).toMatch(/head: "band",\s*band: "#2b3150",\s*over: true/);
    // Intelly's olive and periwinkle reach the app (they were its fifth and sixth colours, so only pink and yellow showed).
    const intelly = kit('intelly-clinic-pastel-tiles')['src/design.css']!;
    expect(intelly).toMatch(/--c5: #93a23a;/);
    expect(intelly).toMatch(/--c6: #b0bfdc;/);
    // Financia's cards were measured at #181818 on a #161616 page: lifted so they show, and its bars kept brighter.
    const financia = kit('financia-black-neon-yellow')['src/design.css']!;
    expect(financia).toMatch(/--page: #161616;/);
    expect(financia).not.toMatch(/--surface: #181818;/);
    expect(financia).toMatch(/--bar-mix: 62%;/);
    // A light design keeps its measured cards.
    expect(kit('orbix-white-ledger')['src/design.css']).toMatch(/--surface: #ffffff;/);
    // The tile colours Intelly's notes name are drawn as they are; its month calendar and Profile's are drawn.
    expect(kit('intelly-clinic-pastel-tiles')['src/desk/config.js']).toMatch(/calendar: "month"[\s\S]*tiles: \[\s*"#eac856",\s*"#deaed2",\s*"#93a23a",\s*"#b0bfdc"\s*\]/);
    expect(kit('profile-mint-pastel')['src/desk/config.js']).toMatch(/calendar: "month"/);
    expect(kit('profile-mint-pastel')['src/desk/config.js']).not.toMatch(/tiles:/);
    expect(kit('profile-mint-pastel')['src/desk/pages/Dashboard.jsx']).toMatch(/calendar=\{\{[\s\S]*paidOn\(i \+ 1\)/);
    expect(build('booking', SALON).files['src/desk/pages/Today.jsx']).toMatch(/calendar=\{\{[\s\S]*agenda\(bookings, d\)\.length/);
  });
});

describe('a members desk: plans of different lengths, end dates, renewals and check-ins (17 Dec)', () => {
  it('is the kit for members on plans that end, renew and check in', () => {
    for (const request of [
      GYM,
      'membership desk for my yoga studio: plans, renewals, who expires',
      'swimming pool members with monthly/quarterly passes and check-ins',
      'coworking members plans and renewals',
      'A fitness studio app: members on 1, 3 and 6 month plans, expiry alerts and a dashboard',
      'karate school students with quarterly and yearly plans, show whose plan ends this week',
      // Said short, with no word for plans or renewals.
      'Make a members desk for Iron Temple, my gym in Hyderabad',
      'an app to manage the members of my yoga studio',
      'a members tracker for our coworking space',
    ]) {
      expect(pickKit(request), request).toBe('members');
    }
    // Short, but about what members owe: the fees desk.
    expect(pickKit('a gym members app to track monthly fees and who owes')).toBe('fees');
  });

  it('leaves monthly dues, bookings, shops, a plain list and a page about the place to the others', () => {
    expect(pickKit(TUITION)).toBe('fees');
    expect(pickKit('Track the monthly rent my tenants owe')).toBe('fees');
    // Monthly fees that are paid or owed are dues, even at a gym.
    expect(pickKit('gym members monthly fees: who has paid this month and who still owes')).toBe('fees');
    expect(pickKit(SALON)).toBe('booking');
    expect(pickKit('A clinic app to manage appointments')).toBe('booking');
    expect(pickKit('a booking app for my yoga studio classes with check-in')).toBe('booking');
    expect(pickKit('Inventory and billing for my hardware shop')).toBe('shop');
    expect(pickKit('billing and inventory app for my jewellery shop')).toBe('shop');
    for (const request of [
      'A members list for my book club with names and phone numbers',
      'A website for my gym showing our monthly, quarterly and yearly membership plans',
      'A hotel app with room check-ins and check-outs',
      'A library app: books, members, issue and return, renew books',
      'a gym membership desk in TypeScript with renewals',
    ]) {
      expect(pickKit(request), request).toBeUndefined();
    }
  });

  it('takes the plans and prices the request names, else the trade’s', () => {
    expect(plansIn(GYM)).toEqual([
      { name: 'Monthly', months: 1, price: 1500 },
      { name: 'Quarterly', months: 3, price: 4000 },
      { name: 'Yearly', months: 12, price: 14000 },
    ]);
    expect(plansIn('₹1500 monthly, ₹7,500 for 6 months, annual ₹14k')).toEqual([
      { name: 'Monthly', months: 1, price: 1500 },
      { name: 'Half-yearly', months: 6, price: 7500 },
      { name: 'Yearly', months: 12, price: 14000 },
    ]);
    // A plan word with no price beside it is not given the one before it.
    expect(plansIn('monthly 1500 quarterly and half-yearly plans')).toEqual([{ name: 'Monthly', months: 1, price: 1500 }]);
    // "The last 6 months" and a "monthly collection" are not plans when the plans have prices.
    expect(plansIn('quarterly 4000, yearly 14000; a monthly collection and the last 6 months of payments').map((p) => p.name)).toEqual(['Quarterly', 'Yearly']);
    const config = (request: string) => build('members', request).files['src/desk/config.js']!;
    const gym = config(GYM);
    expect(gym).toContain('{ name: "Monthly", months: 1, price: 1500 }');
    expect(gym).toContain('{ name: "Quarterly", months: 3, price: 4000 }');
    expect(gym).toContain('{ name: "Yearly", months: 12, price: 14000 }');
    expect(gym).toContain('currency: "INR"');
    expect(gym).toContain('remindDays: 7');
    expect(gym).toMatch(/payments: \[\s*"Cash",\s*"UPI",\s*"Card"\s*\]/);
    expect(gym).toContain('many: "Members"');
    // Lengths named without prices: those lengths at the trade's prices; nothing named: the trade's plans.
    expect(config('a yoga studio membership desk in rupees: monthly, quarterly and half-yearly plans, renewals')).toMatch(/"Monthly", months: 1, price: 2000 \}[\s\S]*"Quarterly", months: 3, price: 5500 \}[\s\S]*"Half-yearly", months: 6, price: 10200 \}/);
    expect(config('coworking members plans and renewals in rupees, remind 10 days before they end')).toMatch(/"Monthly", months: 1, price: 6000 \}[\s\S]*remindDays: 10/);
    expect(config('a dance school: students on plans with renewals and check-ins')).toContain('many: "Students"');
  });

  it('prices plans in another currency as they would cost there', () => {
    const config = build('members', 'a gym membership desk in dollars: plans, renewals, check-ins').files['src/desk/config.js']!;
    expect(config).toContain('currency: "USD"');
    expect(config).toContain('{ name: "Monthly", months: 1, price: 100 }');
    expect(config).toMatch(/payments: \[\s*"Cash",\s*"Card",\s*"Bank transfer"\s*\]/);
    expect(plansIn('swim club in dollars: monthly $60, yearly $600, renewals')).toEqual([
      { name: 'Monthly', months: 1, price: 60 },
      { name: 'Yearly', months: 12, price: 600 },
    ]);
  });

  it('says what it already does, and opens on six sample members that go in one click', () => {
    const kit = build('members', GYM);
    const agents = kit.files['AGENTS.md']!;
    expect(agents).toContain('## What it already does');
    expect(agents).toMatch(/Renewals \(ending soon[\s\S]*Check-ins \(find by name or phone, once a day each/);
    expect(agents).toContain('Monthly (1 month), Quarterly (3 months), Yearly (12 months)');
    expect(kit.files['package.json']).toContain('"test": "node --test src/desk/plans.test.js"');
    expect(kit.files['src/desk/config.js']!.match(/^ {2}\{"name":/gm)).toHaveLength(6);
    expect(kit.files['src/desk/store.js']).toMatch(/removeSamples\(\)/);
    expect(kit.files['src/desk/pages/Dashboard.jsx']).toMatch(/Remove the samples/);
    expect(kit.words('.')).toContain('STARTING_MEMBERS');
    // The WhatsApp reminder names the plan and the day it ends.
    expect(kit.files['src/desk/reminder.js']).toMatch(/Your \$\{member\.plan\} plan \$\{when\}/);
  });
});
