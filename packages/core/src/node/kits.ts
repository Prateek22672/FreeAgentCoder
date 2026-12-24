import { designLine, lookFor } from '../design/kitLook';
import { upgradeDesign } from '../design/upgradeStyles';
import { BOOKING_DESK_FILES } from './bookingDeskFiles';
import { FEES_DESK_FILES } from './feesDeskFiles';
import { appFiles, kitPlace, type KitInput } from './kit-app';
import { MEMBERS_DESK_FILES } from './membersDeskFiles';
import { currencyOf, sellsFromStock, shopKit, shopKitWords, wantsShopKit } from './shop-desk';
import { SHOP_DESK_FILES } from './shopDeskFiles';

/**
 * Finished apps for the requests that keep repeating. create_project writes one from tested files, so the model changes
 * only what differs: the jewellery demo written by hand took 40 minutes and 3.5M tokens (16 Dec), most of it on a
 * cart, a store and their type errors.
 */

export type KitKind = 'shop' | 'fees' | 'booking' | 'members';

export interface AppKit {
  kind: KitKind;
  files: Record<string, string>;
  themeId: string;
  /** What the model is told after the files are written. */
  words(folder: string): string;
}

/** Which kit a request is, or none. TypeScript asked for by name is written by hand, as before. */
export function pickKit(request: string): KitKind | undefined {
  if (/\btypescript\b/i.test(request)) return undefined;
  if (wantsShopKit(request)) return 'shop';
  if (wantsBookingKit(request)) return 'booking';
  if (wantsMembersKit(request)) return 'members';
  if (wantsFeesKit(request)) return 'fees';
  if (sellsFromStock(request)) return 'shop';
  return undefined;
}

/**
 * Members on plans of different lengths: when each plan ends, renewals, daily check-ins and who to remind (a gym, a
 * yoga studio, a pool, a coworking space, a club). Not monthly dues (the fees kit), a plain list of members, a library's
 * lending or a page about the place. The gym of 17 Dec matched no kit and was written by hand: 2.86M tokens, 22 minutes.
 */
export function wantsMembersKit(request: string): boolean {
  if (/\b(?:hotels?|homestays?|hostels?|nights?|flights?|tickets?|tenants?|rent|patients?|borrow\w*|lend(?:ing)?)\b/i.test(request)) return false;
  // A library that lends books (issue, return, fines), not a reading room's seats on plans.
  if (/\blibrar/i.test(request) && /\b(?:books?|issue[sd]?|returns?|fines?)\b/i.test(request)) return false;
  const who =
    /\b(?:members?|memberships?|gyms?|fitness|workouts?|yoga|pilates|zumba|aerobics|cross ?fit|swim(?:ming)?|pools?|clubs?|co-?working|librar(?:y|ies)|reading rooms?|dance|martial arts?|karate|taekwondo|judo|kickboxing|boxing|badminton|tennis|squash|sports? (?:centre|center|complex|academy))\b/i;
  const shape =
    /\b(?:renew\w*|expir\w*|end(?:ing)? dates?|ends? (?:in|on|soon|within|this|next|today)|ending soon|valid (?:till|until|up ?to)|validity|check(?:ed|s)?[- ]?ins?|passes|(?:day|weekly|monthly|quarterly|yearly|annual|season) pass|quarterly|half[- ]?yearly|yearly|annual(?:ly)?|(?:3|6|12|three|six|twelve)[- ]?months? (?:plans?|pass(?:es)?|memberships?)|membership plans?)\b/i;
  // Said short ("a members desk for my gym", "manage my yoga studio's members"): a place that sells memberships, its
  // members and something to keep them in is this desk, unless it is about fees or dues (the fees kit).
  const trade =
    /\b(?:gyms?|fitness|yoga|pilates|zumba|aerobics|cross ?fit|swim(?:ming)?|pools?|co-?working|dance (?:studio|school|academy)|martial arts?|karate|taekwondo|judo|kickboxing|boxing|sports? (?:centre|center|complex|academy))\b/i;
  const kept =
    trade.test(request) &&
    /\bmembers?(?:hips?)?\b/i.test(request) &&
    /\b(?:desk|app|dashboard|manag\w*|track\w*|register|records?|system|software)\b/i.test(request) &&
    !/\b(?:fees?|dues|owes?|owed|unpaid)\b/i.test(request);
  if (!who.test(request) || !(shape.test(request) || kept)) return false;
  // A page about the place, its plans and prices for visitors, is not the desk that keeps its members.
  const page = /\b(?:website|web ?site|landing page|home ?page|portfolio)\b/i.test(request);
  return !page || /\b(?:desk|dashboard|track\w*|manag\w*|admin|records?|register|check(?:ed|s)?[- ]?ins?|renew\w*|remind\w*)\b/i.test(request);
}

/** Appointments for a service business, run by the business: not a hotel's nights, a restaurant's tables or a page only. */
export function wantsBookingKit(request: string): boolean {
  if (/\b(?:hotel|rooms?|homestay|nights?|restaurant|table reservations?|flights?|tickets?|movie|cinema|library)\b/i.test(request)) return false;
  return (
    /\b(?:bookings?|appointments?)\b/i.test(request) &&
    /\b(?:salon|spa|clinic|doctor|dentist|dental|groom(?:ing|er)|barber|parlou?r|studio|physio\w*|therap\w*|car ?wash|garage|tutor\w*|coach\w*|services?)\b/i.test(request) &&
    /\b(?:app|desk|system|manage\w*|dashboard|today'?s|edit|cancel)\b/i.test(request)
  );
}

/** People who pay every month, and who still owes. */
export function wantsFeesKit(request: string): boolean {
  return /\b(?:fees?|dues|rent|maintenance charges?)\b/i.test(request) && /\b(?:students?|members?|tenants?|residents?|flats?|players?|pupils?)\b/i.test(request) && /\b(?:month(?:ly)?|paid|due|owes?|pending)\b/i.test(request);
}

/** Every file the desk styles and helpers are shared from, the board (a first screen in the design's shape) with them. */
const SHARED = [
  'src/desk/desk.css',
  'src/desk/format.js',
  'src/desk/icons.jsx',
  'src/desk/Chips.jsx',
  'src/desk/board/Board.jsx',
  'src/desk/board/charts.jsx',
  'src/desk/board/board.css',
  // Where the desk is kept (the browser, or the server with accounts), the sign-in screen, and the account in the menu.
  'src/desk/saved.js',
  'src/desk/SignIn.jsx',
  'src/desk/Account.jsx',
  'src/desk/Side.jsx',
] as const;
const shared = () => Object.fromEntries(SHARED.map((file) => [file, SHOP_DESK_FILES[file]!]));

/**
 * Rupee figures as believable ones in another currency: what such a fee or service costs there, not the exchange
 * rate (16 Dec: tuition came out at $12.50 a month, which made the sample desk look made up). Rounded to fives.
 */
const price = (rupees: number, currency: string) => (currency === 'INR' || !rupees ? rupees : Math.max(5, Math.round(rupees / 15 / 5) * 5));

const PLACES: Record<string, { locale: string; country: string }> = {
  INR: { locale: 'en-IN', country: '91' },
  USD: { locale: 'en-US', country: '1' },
  GBP: { locale: 'en-GB', country: '44' },
  EUR: { locale: 'en-IE', country: '' },
  AED: { locale: 'en-AE', country: '971' },
  SGD: { locale: 'en-SG', country: '65' },
  AUD: { locale: 'en-AU', country: '61' },
  CAD: { locale: 'en-CA', country: '1' },
};

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'desk';

/** config.js from its settings and the starting list. */
function configFile(about: string, settings: object, listName: string, list: object[]): string {
  return [
    `/** ${about} Change them here: every screen reads them. */`,
    '',
    `export const DESK = ${JSON.stringify(settings, null, 2).replace(/"([a-zA-Z]+)":/g, '$1:')};`,
    '',
    `export const ${listName} = [`,
    ...list.map((item) => `  ${JSON.stringify(item)},`),
    '];',
    '',
  ].join('\n');
}

interface Money {
  currency: string;
  locale: string;
  countryCode: string;
}

function moneyOf(words: string): Money {
  const currency = currencyOf(words);
  const place = PLACES[currency] ?? { locale: 'en-US', country: '' };
  return { currency, locale: place.locale, countryCode: place.country };
}

/* ------------------------------------------------------------------ fees */

const PAYERS: [RegExp, { one: string; many: string; group: string; fee: number; groups: string[] }][] = [
  [/\btenants?\b|\brent\b|\bhostel\b|\bpg\b/i, { one: 'Tenant', many: 'Tenants', group: 'Room', fee: 8000, groups: ['101', '102', '201'] }],
  [/\bresidents?\b|\bflats?\b|\bsociety\b|\bmaintenance\b|\bapartments?\b/i, { one: 'Resident', many: 'Residents', group: 'Flat', fee: 2500, groups: ['A-101', 'A-102', 'B-201'] }],
  [/\bgym\b|\bfitness\b|\bmembers?\b|\bclub\b|\byoga\b/i, { one: 'Member', many: 'Members', group: 'Plan', fee: 1500, groups: ['Morning', 'Evening', 'Full day'] }],
  [/\bplayers?\b|\bacademy\b|\bcricket\b|\bfootball\b/i, { one: 'Player', many: 'Players', group: 'Batch', fee: 1200, groups: ['Under 12', 'Under 16', 'Seniors'] }],
  [/./, { one: 'Student', many: 'Students', group: 'Class', fee: 1000, groups: ['Class 8', 'Class 9', 'Class 10'] }],
];

const PEOPLE = ['Asha Rao', 'Ravi Kumar', 'Meena Iyer', 'Imran Sheikh', 'Priya Nair', 'Karan Singh'];

function feesKit(input: KitInput): AppKit {
  const words = `${input.description}\n${input.request}`;
  const money = moneyOf(words);
  const payer = PAYERS.find(([who]) => who.test(words))![1];
  const fee = price(payer.fee, money.currency);
  const settings = {
    name: input.name,
    ...money,
    one: payer.one,
    many: payer.many,
    group: payer.group,
    fee,
    payments: money.currency === 'INR' ? ['Cash', 'UPI', 'Bank transfer'] : ['Cash', 'Card', 'Bank transfer'],
    storageKey: `${slug(input.name)}-fees`,
    ...(input.accounts ? { about: `Who has paid, who still owes, and the reminders to send`, icon: 'wallet' } : {}),
  };
  const people = PEOPLE.map((name, i) => ({ name, group: payer.groups[i % payer.groups.length], phone: `90000000${String(i + 1).padStart(2, '0')}`, fee }));
  const design = upgradeDesign(words, input.name, input.design);
  const look = lookFor(design.themeId, design.css);
  const has = [
    `Dashboard (collected and due this month, who still owes, latest payments); ${payer.many} (add, edit, remove, search, filter by ${payer.group.toLowerCase()}); Fees (month by month: mark paid, part payment, undo); Reminders (a WhatsApp message or a copy for everyone who owes). Six sample ${payer.many.toLowerCase()} show it working, with a button that removes them.`,
  ];
  const files = appFiles(input, {
    css: design.css,
    desk: { ...shared(), ...FEES_DESK_FILES },
    config: configFile("The fee desk's settings.", look ? { ...settings, look } : settings, 'STARTING_MEMBERS', people),
    test: 'src/desk/fees.test.js',
    checks: 'the fee, dues and payment rules',
    has,
  });
  return {
    kind: 'fees',
    files,
    themeId: design.themeId,
    words: (folder) =>
      kitSays(folder, files, designLine(design.theme, design.why, look), has, input.accounts),
  };
}

/* ------------------------------------------------------------------ bookings */

interface Trade {
  services: [string, number, number][];
  extra: string;
  headline: string;
  intro: string;
}

const TRADES: [RegExp, Trade][] = [
  [/groom|\bpet\b|\bpets\b|\bdog\b/i, { services: [['Bath and brush', 600, 45], ['Full groom', 1200, 90], ['Nail trim', 250, 15], ['Puppy first groom', 800, 60]], extra: "Pet's name", headline: 'A happy, clean pet', intro: 'Gentle grooming by people who like animals.' }],
  [/dent/i, { services: [['Consultation', 500, 20], ['Cleaning and polish', 1200, 45], ['Filling', 1500, 45], ['Follow-up', 300, 15]], extra: '', headline: 'Care for your smile', intro: 'Book a time and skip the waiting room.' }],
  [/clinic|doctor|physio|therap/i, { services: [['Consultation', 500, 20], ['Follow-up', 300, 15], ['Physiotherapy session', 900, 45], ['Health check', 1500, 30]], extra: '', headline: 'See us without the wait', intro: 'Choose a time that suits you.' }],
  [/car ?wash|garage/i, { services: [['Exterior wash', 400, 30], ['Full clean', 1200, 90], ['Polish', 2000, 120], ['Check-up', 800, 60]], extra: 'Vehicle number', headline: 'A car that looks new', intro: 'Drop it at your time and collect it shining.' }],
  [/tutor|coach|\bclass(?:es)?\b|lesson/i, { services: [['Trial lesson', 0, 45], ['One-to-one lesson', 600, 60], ['Group class', 300, 90]], extra: '', headline: 'Learn at your own pace', intro: 'Pick a lesson and a time.' }],
  [/salon|barber|parlou?r|spa|beauty|hair/i, { services: [['Haircut', 300, 30], ['Hair colour', 1500, 90], ['Facial', 900, 60], ['Beard trim', 150, 20]], extra: '', headline: 'Look your best', intro: 'Book your chair in a few taps.' }],
  [/./, { services: [['Consultation', 500, 30], ['Standard service', 1000, 60], ['Premium service', 2000, 90]], extra: '', headline: 'Book a time that suits you', intro: 'Choose a service and a time.' }],
];

function bookingKit(input: KitInput): AppKit {
  const words = `${input.description}\n${input.request}`;
  const money = moneyOf(words);
  const trade = TRADES.find(([what]) => what.test(words))![1];
  const settings = {
    name: input.name,
    ...money,
    headline: trade.headline,
    intro: trade.intro,
    extra: trade.extra,
    open: '09:00',
    close: '19:00',
    capacity: 1,
    landing: !input.accounts && /\b(?:landing|front page|home ?page|website|online booking|customers? (?:can )?book)\b/i.test(input.request),
    storageKey: `${slug(input.name)}-bookings`,
    ...(input.accounts ? { about: "Today's appointments, every booking, and your customers", icon: 'calendar' } : {}),
  };
  const services = trade.services.map(([name, rupees, minutes]) => ({ name, price: price(rupees, money.currency), minutes }));
  const design = upgradeDesign(words, input.name, input.design);
  const look = lookFor(design.themeId, design.css);
  const has = [
    `${settings.landing ? 'A front page (name, services with prices, a booking form) at #/, and the staff desk: ' : ''}Today (the day's appointments, done and earnings, the next seven days); Bookings (add, edit, cancel after a confirm, search, upcoming, past and cancelled; a time already taken or outside the hours is refused; WhatsApp confirmation); Services (add, edit, remove); Customers (visits and money spent).${settings.landing ? ' Bookings stay in the browser they are made in, so customers booking from their own phones need a server first: say this in your reply.' : input.accounts ? ' There is no front page for customers: with sign-in the bookings are the business\'s own, and customers booking from their own phones need a public booking route on the server first; say this in your reply if the request asks for it.' : ' There is no front page for customers; set landing: true in config.js if the request wants one.'}`,
  ];
  const files = appFiles(input, {
    css: design.css,
    desk: { ...shared(), ...BOOKING_DESK_FILES },
    config: configFile("The booking desk's settings.", look ? { ...settings, look } : settings, 'STARTING_SERVICES', services),
    test: 'src/desk/booking.test.js',
    checks: 'the booking, clash and figure rules',
    has,
  });
  return {
    kind: 'booking',
    files,
    themeId: design.themeId,
    words: (folder) =>
      kitSays(folder, files, designLine(design.theme, design.why, look), has, input.accounts),
  };
}

/* ------------------------------------------------------------------ memberships */

export interface Plan {
  name: string;
  months?: number;
  days?: number;
  price: number;
}

interface Club {
  one: string;
  many: string;
  /** [name, months, rupees] */
  plans: [string, number, number][];
}

const CLUBS: [RegExp, Club][] = [
  [/co-?working|shared office|hot ?desks?/i, { one: 'Member', many: 'Members', plans: [['Monthly', 1, 6000], ['Quarterly', 3, 17000], ['Yearly', 12, 65000]] }],
  [/librar|reading rooms?|study (?:hall|room|centre|center)/i, { one: 'Member', many: 'Members', plans: [['Monthly', 1, 700], ['Quarterly', 3, 2000], ['Yearly', 12, 7500]] }],
  [/swim|\bpools?\b/i, { one: 'Member', many: 'Members', plans: [['Monthly', 1, 1800], ['Quarterly', 3, 5000], ['Yearly', 12, 18000]] }],
  [/dance|martial|karate|taekwondo|judo|kickbox|music school|academy/i, { one: 'Student', many: 'Students', plans: [['Monthly', 1, 1800], ['Quarterly', 3, 5000], ['Yearly', 12, 18000]] }],
  [/yoga|pilates|zumba|aerobics|meditation/i, { one: 'Member', many: 'Members', plans: [['Monthly', 1, 2000], ['Quarterly', 3, 5500], ['Yearly', 12, 20000]] }],
  [/\bclubs?\b|badminton|tennis|squash|sports?/i, { one: 'Member', many: 'Members', plans: [['Monthly', 1, 1200], ['Quarterly', 3, 3300], ['Yearly', 12, 12000]] }],
  [/./, { one: 'Member', many: 'Members', plans: [['Monthly', 1, 1500], ['Quarterly', 3, 4000], ['Yearly', 12, 14000]] }],
];

const PLAN_NAMES: Record<number, string> = { 1: 'Monthly', 3: 'Quarterly', 6: 'Half-yearly', 12: 'Yearly' };
const COUNTS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, six: 6, nine: 9, twelve: 12 };

/**
 * The plan lengths a request can name, as { months } or { days }. `sure` ones (monthly, quarterly, yearly…) are a plan
 * on their own; the rest ("6 months", "per month", "weekly") only with a price beside them or a plan word after them,
 * since "the last 6 months" or "a weekly report" is no plan.
 */
const LENGTHS: [RegExp, boolean, (m: RegExpExecArray) => { months?: number; days?: number }][] = [
  [/\bweekly\b|\b(?:1|one)[- ]?week\b/gi, false, () => ({ days: 7 })],
  [/\bmonthly\b/gi, true, () => ({ months: 1 })],
  [/\bper month\b|\/ ?(?:month|mo)\b/gi, false, () => ({ months: 1 })],
  [/\bquarterly\b/gi, true, () => ({ months: 3 })],
  [/\bhalf[- ]?(?:yearly|year|annual)\b/gi, true, () => ({ months: 6 })],
  [/(?<!half[- ]?)\b(?:yearly|annual(?:ly)?)\b/gi, true, () => ({ months: 12 })],
  [/\bper (?:year|annum)\b|\/ ?(?:year|yr)\b/gi, false, () => ({ months: 12 })],
  [/\b(\d{1,2}|one|two|three|four|six|nine|twelve)[- ]?months?\b/gi, false, (m) => ({ months: COUNTS[m[1]!.toLowerCase()] ?? Number(m[1]) })],
  [/\b(\d|one|two|three)[- ]?years?\b/gi, false, (m) => ({ months: 12 * (COUNTS[m[1]!.toLowerCase()] ?? Number(m[1])) })],
];
const PLAN_WORD = /^[\s-]*(?:plans?|pass(?:es)?|memberships?|packages?)\b/i;

const AMOUNT = String.raw`(?:₹|rs\.?|inr|\$|£|€|usd|aed|sgd)?\s*(\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d+)?)\s*(k\b)?`;
const PRICE_AFTER = new RegExp(String.raw`^\s*(?:plans?|pass(?:es)?|membership|fees?)?\s*(?:[:=(@-]|–|for|at|is|costs?|of)?\s*` + AMOUNT, 'i');
const PRICE_BEFORE = new RegExp(AMOUNT + String.raw`\s*(?:rupees?|rs\.?|inr|dollars?|usd|pounds?|euros?|aed|dirhams?)?\s*(?:[:=/-]|–|for(?: an?| the| one)?|per|an?)?\s*(?:the\s+)?$`, 'i');

const amountOf = (m: RegExpExecArray | null) => {
  if (!m) return undefined;
  const value = Number(m[1]!.replace(/,/g, '')) * (m[2] ? 1000 : 1);
  return value > 0 && value < 10_000_000 ? value : undefined;
};

/**
 * The plans a request names, with the price beside each where it gives one: "monthly 1500, quarterly 4000, yearly
 * 14000 rupees", "₹1500 a month… 6 months 7500". Only priced ones when any has a price (a "monthly collection" is not a
 * plan); else the lengths named, priced as the trade's.
 */
export function plansIn(request: string): { name: string; months?: number; days?: number; price?: number }[] {
  const found: { at: number; end: number; sure: boolean; months?: number; days?: number }[] = [];
  for (const [re, sure, length] of LENGTHS) {
    for (const m of request.matchAll(re)) {
      const at = m.index!;
      if (found.some((f) => at < f.end && f.at < at + m[0].length)) continue;
      found.push({ at, end: at + m[0].length, sure, ...length(m as RegExpExecArray) });
    }
  }
  found.sort((a, b) => a.at - b.at);
  const plans: { name: string; months?: number; days?: number; price?: number }[] = [];
  // Where the last price taken ends, so "monthly 1500 quarterly" does not give the 1500 to both.
  let taken = 0;
  found.forEach((f, i) => {
    if (!(f.days || (f.months && f.months > 0 && f.months <= 36))) return;
    const after = request.slice(f.end, Math.min(found[i + 1]?.at ?? Infinity, f.end + 30));
    const before = request.slice(Math.max(found[i - 1]?.end ?? 0, taken, f.at - 30), f.at);
    const ahead = PRICE_AFTER.exec(after);
    let price = amountOf(ahead);
    if (price !== undefined) taken = f.end + ahead![0].length;
    else price = amountOf(PRICE_BEFORE.exec(before));
    if (price === undefined && !f.sure && !PLAN_WORD.test(after)) return;
    const name = f.days ? 'Weekly' : (PLAN_NAMES[f.months!] ?? `${f.months} months`);
    const same = plans.find((p) => p.name === name);
    if (same) {
      same.price ??= price;
      return;
    }
    plans.push({ name, ...(f.days ? { days: f.days } : { months: f.months }), ...(price !== undefined ? { price } : {}) });
  });
  const priced = plans.filter((p) => p.price !== undefined);
  return priced.length ? priced : plans;
}

/**
 * The plans the desk starts with, shortest first: the request's own with their prices; else the lengths it names
 * (two or more), or the trade's plans with the one it names, priced as the trade's in the request's currency.
 */
function plansFor(request: string, club: Club, currency: string): Plan[] {
  const named = plansIn(request);
  const monthly = club.plans[0]![2];
  const rupeesFor = (p: { months?: number; days?: number }) => {
    if (p.days) return Math.round((monthly * (p.days / 30) * 1.2) / 50) * 50 || 50;
    const own = club.plans.find(([, m]) => m === p.months)?.[2];
    if (own) return own;
    const months = p.months ?? 1;
    const off = months >= 12 ? 0.78 : months >= 6 ? 0.85 : months > 1 ? 0.9 : 1;
    return Math.round((monthly * months * off) / 50) * 50;
  };
  const trade: { name: string; months?: number; days?: number; price?: number }[] = club.plans.map(([name, months]) => ({ name, months }));
  const unpriced = named.length > 0 && named.every((p) => p.price === undefined);
  const chosen = !named.length ? trade : unpriced && named.length < 2 ? [...trade, ...named.filter((p) => !trade.some((t) => t.name === p.name))] : named;
  const plans: Plan[] = chosen.map((p) => ({
    name: p.name,
    ...(p.days ? { days: p.days } : { months: p.months ?? 1 }),
    price: p.price ?? price(rupeesFor(p), currency),
  }));
  const length = (p: Plan) => p.days ?? (p.months ?? 0) * 30;
  return plans.sort((a, b) => length(a) - length(b));
}

/** How many days ahead a plan counts as ending soon: the request's "next 10 days" or "3 days before", else a week. */
function remindDaysIn(request: string): number {
  const m = /\b(?:next|within|in|coming)\s+(\d{1,2})\s+days?\b|\b(\d{1,2})\s+days?\s+(?:before|ahead|in advance|prior)\b/i.exec(request);
  const days = Number(m?.[1] ?? m?.[2]);
  return days >= 1 && days <= 60 ? days : 7;
}

function membersKit(input: KitInput): AppKit {
  const words = `${input.description}\n${input.request}`;
  const money = moneyOf(words);
  const club = CLUBS.find(([what]) => what.test(words))![1];
  const plans = plansFor(input.request, club, money.currency);
  const remindDays = remindDaysIn(input.request);
  const settings = {
    name: input.name,
    ...money,
    one: club.one,
    many: club.many,
    plans,
    payments: money.currency === 'INR' ? ['Cash', 'UPI', 'Card'] : ['Cash', 'Card', 'Bank transfer'],
    remindDays,
    storageKey: `${slug(input.name)}-members`,
    ...(input.accounts ? { about: `${club.many}, their plans and renewals, and who is in today` } : {}),
    icon: 'people',
  };
  // Each sample's place says what shape its dates take (store.js): midway, ending soon, ended, new today, ending today.
  const longest = plans[plans.length - 1]!.name;
  const shortest = plans[0]!.name;
  const middle = plans[Math.min(1, plans.length - 1)]!.name;
  const people = PEOPLE.map((name, i) => ({ name, phone: `90000000${String(i + 1).padStart(2, '0')}`, plan: [longest, shortest, middle, shortest, middle, shortest][i]! }));
  const design = upgradeDesign(words, input.name, input.design);
  const look = lookFor(design.themeId, design.css);
  const many = club.many.toLowerCase();
  const lengthWords = (p: Plan) => (p.days ? `${p.days} days` : `${p.months} month${p.months === 1 ? '' : 's'}`);
  const has = [
    `Dashboard (active ${many}, plans ending in the next ${remindDays} days, checked in today, collected this month; collected by month, ${many} by plan, the plans ending soon with a WhatsApp reminder and Renew, today's check-ins, a month of check-ins); ${club.many} (add, edit, remove, search, filter by plan; name, phone, plan and start date, with the end date worked out: the day before the same date the plan's months later, to the month's end where that date does not exist; Check in on each row); Renewals (ending soon, and ended in the last 30 days: a WhatsApp reminder naming the plan and its end date, or a copy; Renew with a plan and how it was paid records the payment and moves the end date on, from the day after the current end while the plan still runs, else from today; Undo for the last renewal); Check-ins (find by name or phone, once a day each, today's list with Take back). The plans and prices are DESK.plans in config.js: ${plans.map((p) => `${p.name} (${lengthWords(p)})`).join(', ')}. Six sample ${many} show it working, with a button that removes them.`,
  ];
  const config = configFile("The members desk's settings.", look ? { ...settings, look } : settings, 'STARTING_MEMBERS', people)
    // One plan a line.
    .replace(/\{\n\s+name: ("[^"\n]*"),\n\s+(months|days): (\d+),\n\s+price: ([\d.]+)\n\s+\}/g, '{ name: $1, $2: $3, price: $4 }');
  const files = appFiles(input, {
    css: design.css,
    desk: { ...shared(), ...MEMBERS_DESK_FILES },
    config,
    test: 'src/desk/plans.test.js',
    checks: 'the plan, renewal and check-in rules',
    has,
  });
  return {
    kind: 'members',
    files,
    themeId: design.themeId,
    words: (folder) => kitSays(folder, files, designLine(design.theme, design.why, look), has, input.accounts),
  };
}

/* ------------------------------------------------------------------ shared */

function kitSays(folder: string, files: Record<string, string>, design: string, has: string[], accounts = false): string {
  const { cd, saved, run } = kitPlace(folder, accounts);
  return [
    `Ready in ${folder === '.' ? 'the workspace' : folder}: a finished ${accounts ? 'full-stack ' : ''}app (Vite + React, JavaScript${accounts ? ', with an Express and MongoDB server' : ''}) written from tested files; npm test and npm run build already pass. It has a side menu (a tab bar on a phone) with: ${has.join(' ')} ${saved}`,
    `Screens: ${cd}src/desk/pages/ (one file each); its look in ${cd}src/design.css. ${design} Its settings and starting data, ${cd}src/desk/config.js:`,
    '```js',
    files[`${accounts ? 'client/' : ''}src/desk/config.js`]!.trimEnd(),
    '```',
    ...(run ? [run] : []),
    `This is the app the request describes. Change only what it asks that is not above (usually config.js; a price, hour or name the person did not give is a sample one, so say so in your reply), then npm run build once. Do not rewrite these screens, add a stylesheet or another design, or read the files to check them.${accounts ? '' : ' Before the task ends FreeAgentCoder opens the built app itself, on a desktop and a phone, and presses its buttons: no check_page or browser of your own unless you change a screen.'}`,
  ].join('\n');
}

export function buildKit(kind: KitKind, input: KitInput): AppKit {
  if (kind === 'fees') return feesKit(input);
  if (kind === 'booking') return bookingKit(input);
  if (kind === 'members') return membersKit(input);
  const kit = shopKit(input);
  return { kind, files: kit.files, themeId: kit.themeId, words: (folder) => shopKitWords(kit, folder) };
}
