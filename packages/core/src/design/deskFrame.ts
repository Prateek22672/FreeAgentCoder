/**
 * The frame a business tool starts in (a shop's desk, a clinic's front desk, an office's records): the app itself on its
 * first screen, never a landing page. On 15 Nov the owner's jewellery desk brief got the app starter's marketing hero
 * ("Get started" over a picture of a dashboard) and a site header and footer; the agent then built the desk by hand
 * beside them, for 2.38M tokens, and it still opened on the hero. ChatGPT's 1 Dash Gram desk, the owner's reference,
 * opens on the work: a top bar in the deep primary with the brand in the detail colour, a white side panel of the shop's
 * parts under a small "Workspace" label, and pages that each start with the date in small capitals, a serif title, one
 * line on what the page is for, and its one main action. On a phone the parts are a tab bar along the bottom.
 *
 * Everything here is drawn from the scheme's tokens (bg-accent, bg-detail, border-card-line, font-display…), so the
 * family and reference still decide the colours, fonts and radius. Written by create_project kind react for a back
 * office; the pages are starters the agent fills from the kit.
 */

export type DeskIcon = 'dashboard' | 'inventory' | 'billing' | 'orders' | 'pricing' | 'customers' | 'bookings' | 'activity' | 'settings' | 'records';

export interface DeskSection {
  /** The page's component and file name, e.g. "Inventory". */
  page: string;
  to: string;
  label: string;
  icon: DeskIcon;
  /** One line under the page's title: what the page is for. */
  sub: string;
  /** Money paid and still owed (fees, memberships), as apart from a shop's bills. */
  owed?: true;
}

/** The parts a brief can name, in the order a desk shows them, each with the words that name it. */
const PARTS: { words: RegExp; section: Omit<DeskSection, 'page'> & { page: string } }[] = [
  { words: /\b(?:inventory|stock|products?|catalog(?:ue)?|items)\b/i, section: { page: 'Inventory', to: '/inventory', label: 'Inventory', icon: 'inventory', sub: 'Every item, how many are left, and what each costs.' } },
  { words: /\b(?:bill(?:s|ing)?|invoices?|cart|checkout|point[\s-]of[\s-]sale|pos|cashier|sales?)\b/i, section: { page: 'Billing', to: '/billing', label: 'Billing', icon: 'billing', sub: 'Add items to a bill and finish the sale.' } },
  { words: /\borders?\b/i, section: { page: 'Orders', to: '/orders', label: 'Orders', icon: 'orders', sub: 'Every order and where it stands.' } },
  { words: /\b(?:appointments?|bookings?|reservations?|schedule)\b/i, section: { page: 'Bookings', to: '/bookings', label: 'Bookings', icon: 'bookings', sub: 'Who is coming, and when.' } },
  // The people themselves as records (a list, a register, a CRM), not a receipt sent to a customer. Named as the brief
  // names them (Students, Patients, Members) in deskSections.
  { words: /\b(?:customers?|clients?|patients?|members?|students?)\s+(?:list|lists|records?|register|database|directory|details|profiles?|management|accounts?)\b|\b(?:manage|list of|register of|records of)\s+(?:customers|clients|patients|members|students)\b|\b(?:students|patients|members)\b|\bcrm\b/i, section: { page: 'Customers', to: '/customers', label: 'Customers', icon: 'customers', sub: 'The people you serve, and what they have had.' } },
  // Money owed and paid, apart from a shop's bills: a tutor's monthly fees, a gym's memberships, who still owes.
  { words: /\b(?:fees?|dues?|owes?|unpaid|subscriptions?|memberships?|collections?)\b/i, section: { page: 'Payments', to: '/payments', label: 'Payments', icon: 'billing', sub: 'Who has paid, and who still owes.', owed: true } },
  { words: /\b(?:pricing|prices?|margins?|discounts?|profit)\b/i, section: { page: 'Pricing', to: '/pricing', label: 'Pricing', icon: 'pricing', sub: 'Margins, discounts and the price that goes on the bill.' } },
  { words: /\b(?:logs?|history|activity|ledger|audit|reports?)\b/i, section: { page: 'Activity', to: '/activity', label: 'Activity', icon: 'activity', sub: 'What happened, newest first.' } },
  { words: /\bsettings?\b/i, section: { page: 'Settings', to: '/settings', label: 'Settings', icon: 'settings', sub: 'The details the rest of the app uses.' } },
];

/** A part a brief named in a "no …" (no customers visiting, no login) is not one it asked for. */
const RULED_OUT = /\b(?:no|without|not)\s+(?:real\s+)?([a-z]+)/gi;

/** The desk's parts for a brief: the dashboard first, then each part it names, at most five more (a phone's tab bar). */
export function deskSections(text: string): DeskSection[] {
  const ruled = new Set([...text.matchAll(RULED_OUT)].map((m) => m[1]!.toLowerCase()));
  const named = PARTS.filter((part) => {
    const found = [...text.matchAll(new RegExp(part.words.source, 'gi'))].map((m) => m[0].toLowerCase());
    return found.some((word) => !ruled.has(word));
  }).map((part) => part.section);
  const parts = named.length ? named.slice(0, 4) : [{ page: 'Records', to: '/records', label: 'Records', icon: 'records' as const, sub: 'Everything you keep, in one list.' }];
  // The people in the brief's own word: a tutor keeps Students, a clinic Patients, a gym Members (the right words per kind).
  const people = /\b(students|patients|members|clients)\b/i.exec(text)?.[1];
  // The file, the address and the name on screen are one word: a part labelled Students in Customers.tsx, or a
  // "Dashboard" in Home.tsx, made a run write its own Students and Dashboard pages beside them (16 Dec).
  const named_as = (part: DeskSection, word: string): DeskSection => ({ ...part, page: word, to: `/${word.toLowerCase()}`, label: word });
  const capital = (word: string) => word[0]!.toUpperCase() + word.slice(1).toLowerCase();
  const worded = parts.map((part) => {
    if (part.page === 'Customers' && people) return { ...named_as(part, capital(people)), sub: `Your ${people.toLowerCase()}, and what each has had.` };
    return part.owed && /\bfees\b/i.test(text) ? named_as(part, 'Fees') : part;
  });
  return [{ page: 'Dashboard', to: '/', label: 'Dashboard', icon: 'dashboard', sub: 'The day at a glance.' }, ...worded];
}

/** The small line under the name in the top bar, after the kind of business when the brief says it. */
export function deskTagline(text: string): string {
  const kinds: [RegExp, string][] = [
    [/\bjewel/i, 'Jewellery desk'],
    [/\b(?:clinic|doctor|dental|patients?)\b/i, 'Front desk'],
    [/\b(?:tuition|tutor(?:ing)?|coaching|students?|classes)\b/i, 'Teaching desk'],
    [/\b(?:gym|fitness|yoga|members?hips?)\b/i, 'Members desk'],
    [/\b(?:restaurant|caf[eé]|kitchen|menu)\b/i, 'Restaurant desk'],
    [/\b(?:salon|spa|barber)\b/i, 'Salon desk'],
    [/\b(?:pharmacy|chemist|medical store)\b/i, 'Pharmacy desk'],
    [/\b(?:shop|store|boutique|retail)\b/i, 'Shop desk'],
    [/\b(?:warehouse|logistics|shipments?)\b/i, 'Warehouse desk'],
  ];
  return kinds.find(([words]) => words.test(text))?.[1] ?? 'Back office';
}

const ICON_PATHS: Record<DeskIcon, string> = {
  dashboard: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
  inventory: 'M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8',
  billing: 'M3 4h2l2.4 11h11.2L21 7H6.2M9 20h.01M18 20h.01',
  orders: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  pricing: 'M4 7h10M18 7h2M4 17h4M12 17h8M14 5v4M8 15v4',
  customers: 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM21 19v-1a4 4 0 0 0-3-3.9M16 4.1a3.5 3.5 0 0 1 0 6.8',
  bookings: 'M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8 12h3M8 16h6',
  activity: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7v5l3 2',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 2v3M12 19v3M4.9 4.9 7 7M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1',
  records: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
};

/**
 * The everyday icons a page reaches for, under their lucide-style names: on 15 Nov a billing page asked the desk's Icon
 * for "trash-2", "download", "send", "receipt-text" and "check-circle-2", and each one failed the build.
 */
const MORE_PATHS: Record<string, string> = {
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  x: 'M18 6 6 18M6 6l12 12',
  check: 'M20 6 9 17l-5-5',
  'check-circle': 'M22 11.1V12a10 10 0 1 1-5.9-9.1M22 4 12 14l-3-3',
  'check-circle-2': 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM9 12l2 2 4-4',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6',
  'trash-2': 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  pencil: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  filter: 'M22 3H2l8 9.5V19l4 2v-8.5z',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  send: 'M22 2 11 13M22 2l-7 20-4-9-9-4z',
  share: 'M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4',
  'message-circle': 'M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l2.1-5.6A8.4 8.4 0 1 1 21 11.5z',
  printer: 'M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z',
  receipt: 'M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1zM8 8h8M8 12h8M8 16h5',
  'receipt-text': 'M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1zM8 8h8M8 12h8M8 16h5',
  'file-text': 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M16 13H8M16 17H8M10 9H8',
  tag: 'M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8zM7 7h.01',
  percent: 'M19 5 5 19M6.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM17.5 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  gem: 'M6 3h12l4 6-10 13L2 9zM2 9h20M12 22 8 9l4-6 4 6z',
  package: 'M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8',
  'shopping-cart': 'M3 4h2l2.4 11h11.2L21 7H6.2M9 20h.01M18 20h.01',
  'trending-up': 'M22 7 13.5 15.5 8.5 10.5 2 17M16 7h6v6',
  'alert-triangle': 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01',
  calendar: 'M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  'chevron-right': 'M9 18l6-6-6-6',
  'chevron-left': 'M15 18l-6-6 6-6',
  'chevron-down': 'M6 9l6 6 6-6',
  'arrow-left': 'M19 12H5M12 19l-7-7 7-7',
  sparkles: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
};

/** src/data/app.ts: the desk's parts, in the order of its side panel and the phone's tab bar. */
export function deskAppTs(sections: DeskSection[]): string {
  const icons = [...new Set(sections.map((s) => s.icon))].map((icon) => `'${icon}'`).join(' | ');
  const rows = sections.map((s) => `  { to: ${JSON.stringify(s.to)}, label: ${JSON.stringify(s.label)}, icon: ${JSON.stringify(s.icon)} },`).join('\n');
  return `/**
 * The app's parts, in the order of its side panel (on a phone, its tab bar: the first five). Add a part: a line here,
 * its route in src/router.tsx, and its page in src/pages/ (start it with PageHead from src/components/desk.tsx).
 */
import type { IconName } from '../components/desk';

export interface AppSection {
  to: string;
  label: string;
  icon: IconName;
}

export const appSections: AppSection[] = [
${rows}
];

// The icons the parts use now: ${icons}.
`;
}

/** src/data/site.ts: the name and the lines the frame shows. */
export function deskSiteTs(name: string, description: string, tagline: string): string {
  const site = {
    name,
    tagline,
    description,
    note: { title: 'Kept on this device', text: 'What you add is saved in this browser, so it is still here next time.' },
  };
  return `/** The app's name and the words its frame shows (the top bar, the side panel's note). */\nexport const site = ${JSON.stringify(site, null, 2)};\n`;
}

/**
 * The icon set every app's ui.tsx carries (the desk's parts and the everyday ones, under their lucide-style names), as
 * source: PATHS, IconName and Icon. An unknown name draws a dot instead of failing the build.
 */
export function iconSource(): string {
  const paths = Object.entries({ ...ICON_PATHS, ...MORE_PATHS })
    .map(([icon, d]) => `  ${/^[a-z]+$/.test(icon) ? icon : `'${icon}'`}: '${d}',`)
    .join('\n');
  return (
    String.raw`
const PATHS = {
` +
    paths +
    String.raw`
} as const;

export type IconName = keyof typeof PATHS;

/**
 * An icon by its name (plus, trash-2, download, send, receipt, inventory, billing…). A name it does not know is tried
 * without its ending (calendar-plus draws calendar); one it still does not know draws a small dot instead of failing
 * the build, so use one of IconName for a real icon.
 */
export function Icon({ name, className = 'size-5' }: { name: IconName | (string & {}); className?: string }) {
  const known = PATHS as Record<string, string>;
  const d = known[name] ?? known[name.replace(/-[^-]+$/, '')] ?? known[name.split('-')[0]!];
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d ? <path d={d} /> : <circle cx="12" cy="12" r="2.5" />}
    </svg>
  );
}
`
  );
}

/** src/components/desk.tsx: the frame's parts every page uses. */
export function deskKitTsx(): string {
  return String.raw`import type { ComponentProps, ReactNode } from 'react';
import { Icon, type IconName } from './ui';

/**
 * The desk's own parts, drawn from the tokens in src/index.css: PageHead (every page starts with it), Panel (a titled
 * card) and Action (a page's one main button). Build pages from these and the kit (ui.tsx, widgets.tsx).
 */

// Every part of the kit, from here too: "import { Card } from './desk'" failed a build on 15 Nov, and
// "import { StatCard } from '../components/desk'" a tuition app's on 28 Nov. The parts defined below win over the kit's.
export * from './ui';

/**
 * The head of every page: the date as a quiet line in normal case (tracked all-caps eyebrows are a stock generic-AI
 * marker, the owner's 28 Nov review), the title in the display face, one line on what the page is for, its one main action.
 */
export function PageHead({ title, sub, action, eyebrow, children }: { title: string; sub?: string; action?: ReactNode; eyebrow?: string; children?: ReactNode }) {
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <header className="desk-head grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-muted">{eyebrow ?? today}</p>
          <h1 className="mt-2 font-display text-3xl leading-tight tracking-tight text-ink md:text-4xl">{title}</h1>
          {sub && <p className="mt-2 max-w-2xl text-sm text-muted md:text-base">{sub}</p>}
        </div>
        {action}
      </div>
      {/* Filters or tabs that belong to the head, under it. */}
      {children}
    </header>
  );
}

/** A titled card: its title and one line under it, something small on the right (a count, a link), then its content. */
export function Panel({ title, sub, aside, children, className = '' }: { title: ReactNode; sub?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={'panel min-w-0 rounded-card border border-card-line bg-surface p-5 md:p-6 ' + className}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-ink">{title}</h2>
          {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
        </div>
        {aside}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

/** A page's one main action, in the accent; quiet (or variant "secondary") for a second one beside it. */
export function Action({ children, icon, quiet, variant, className = '', type = 'button', ...rest }: { children?: ReactNode; icon?: IconName | (string & {}) | ReactNode; quiet?: boolean; variant?: string } & Omit<ComponentProps<'button'>, 'children'>) {
  const second = quiet || (variant !== undefined && variant !== 'primary' && variant !== 'default');
  return (
    <button
      type={type}
      {...rest}
      className={
        'btn inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
        (second ? 'border border-line-strong bg-surface text-ink hover:bg-surface-2 ' : 'bg-accent text-on-accent shadow-card hover:opacity-90 ') +
        className
      }
    >
      {typeof icon === 'string' ? <Icon name={icon} className="size-4" /> : icon}
      {children}
    </button>
  );
}
`;
}

/** How a family lays out its navigation (AppFamily.nav). */
export type DeskNav = 'sidebar' | 'rail' | 'top' | 'pill';

/**
 * src/components/Layout.tsx: the app's frame, in the family's own navigation (the owner, 28 Nov: a full-width bar in the
 * accent read as a ten-year-old government site, and one dated part spoils a good screen). The accent sits only on the
 * small mark and the current item, never as a slab across the page. Every variant: the page on paper, a slim translucent
 * bar on a phone with a tab bar along the bottom, and no landing page, hero or footer: the app opens on its work.
 * - sidebar: the name at the top of a full-height side panel, the parts under "Workspace", no top bar on a computer.
 * - top: a light top bar with a hairline under it, the parts as quiet links, the current one tinted.
 * - pill: the same bar, the parts in a rounded group with the current one filled.
 */
/** A menu across the top, asked for in so many words ("top bar", "tabs at the top", "no sidebar"). */
const TOP_ASKED = /\b(?:top (?:bar|nav(?:igation)?(?: ?bar)?|menu(?! (?:items?|dish(?:es)?|picks?|sellers?))|tabs)|(?:nav(?:igation)?(?: ?bar)?|menu|tabs) (?:at|on|across) (?:the )?top|horizontal (?:nav(?:igation)?(?: ?bar)?|menu|tabs)|(?:no|without(?: a)?) side ?bar)\b/i;
const TOP_REFUSED = /\b(?:no|not|without(?: a)?) (?:a )?top (?:bar|nav|menu|tabs)/i;

/**
 * The menu of an app someone works in: a side panel with names, and beside it the page of the one that is lit (the
 * owner, 16 Dec: "mostly priotize a dashboard like left sidebar and labels"). A bar on top, or a slim icon rail, only
 * when the person asks for it; a design's own picture no longer decides where the menu goes.
 */
export function pickNav(request: string): DeskNav {
  if (TOP_ASKED.test(request) && !TOP_REFUSED.test(request)) return /\bpill/i.test(request) ? 'pill' : 'top';
  return /\bicon(?:-only)? (?:rail|side ?bar|menu)\b/i.test(request) ? 'rail' : 'sidebar';
}

export function deskLayoutTsx(nav: DeskNav = 'sidebar'): string {
  const head = String.raw`import { NavLink, Outlet } from 'react-router';
import { appSections } from '../data/app';
import { site } from '../data/site';
import { Icon } from './desk';

/** The app's frame (navigation: ${nav}). Keep it: every page renders inside it. */
export function Layout() {
  const initials = site.name
    .split(/\s+/)
    .filter((word) => /[a-z0-9]/i.test(word))
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');
  const brand = (
    <div className="flex min-w-0 items-center gap-3">
      <span aria-hidden="true" className="grid size-9 flex-none place-items-center rounded-xl bg-accent font-display text-sm font-semibold text-on-accent shadow-card">
        {initials}
      </span>
      <div className="min-w-0 leading-tight">
        <p className="truncate font-display text-[0.95rem] font-semibold text-ink">{site.name}</p>
        <p className="truncate text-xs text-muted">{site.tagline}</p>
      </div>
    </div>
  );
  return (
    <div className="desk-app min-h-svh bg-paper text-ink">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-ink focus:px-4 focus:py-2 focus:text-paper">
        Skip to content
      </a>
`;
  const tabs = String.raw`      <nav
        aria-label="Sections"
        className="fixed inset-x-0 bottom-0 z-30 grid border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
        style={{ gridTemplateColumns: 'repeat(' + Math.min(appSections.length, 5) + ', minmax(0, 1fr))' }}
      >
        {appSections.slice(0, 5).map((section) => (
          <NavLink
            key={section.to}
            to={section.to}
            end={section.to === '/'}
            className={({ isActive }) => 'flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium ' + (isActive ? 'text-accent-text' : 'text-muted')}
          >
            <Icon name={section.icon} />
            {section.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
`;
  if (nav === 'sidebar' || nav === 'rail') {
    // A side panel that opens and closes (the owner, 28 Nov): closed, a rail of the parts' icons; the choice is kept.
    return (
      head.replace("import { NavLink, Outlet } from 'react-router';", "import { useState } from 'react';\nimport { NavLink, Outlet } from 'react-router';").replace(
        '  return (\n    <div className="desk-app min-h-svh bg-paper text-ink">',
        String.raw`  const [closed, setClosed] = useState(() => {
    try {
      return localStorage.getItem('desk.panel') ${nav === 'rail' ? "!== 'open'" : "=== 'closed'"};
    } catch {
      return ${nav === 'rail'};
    }
  });
  const toggle = () => {
    setClosed((was) => {
      try {
        localStorage.setItem('desk.panel', was ? 'open' : 'closed');
      } catch {
        // The choice is a nicety: without storage the panel still opens and closes.
      }
      return !was;
    });
  };
  return (
    <div className="desk-app min-h-svh bg-paper text-ink">`,
      ) +
      String.raw`      <header className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur md:hidden">
        <div className="flex h-14 items-center px-4">{brand}</div>
      </header>
      <div className={'md:grid md:transition-[grid-template-columns] md:duration-300 ' + (closed ? 'md:grid-cols-[76px_minmax(0,1fr)]' : 'md:grid-cols-[256px_minmax(0,1fr)]')}>
        <aside className="desk-side hidden border-r border-line bg-surface md:block">
          <div className={'sticky top-0 flex h-svh flex-col gap-1 overflow-y-auto overflow-x-hidden ' + (closed ? 'items-center px-3 py-4' : 'p-4')}>
            <div className={'flex items-center gap-2 pb-6 pt-2 ' + (closed ? 'flex-col' : 'justify-between px-2')}>
              {closed ? (
                <span aria-hidden="true" className="grid size-9 place-items-center rounded-xl bg-accent font-display text-sm font-semibold text-on-accent shadow-card">
                  {initials}
                </span>
              ) : (
                brand
              )}
              <button
                type="button"
                onClick={toggle}
                aria-label={closed ? 'Open the side panel' : 'Close the side panel'}
                aria-expanded={!closed}
                title={closed ? 'Open the side panel' : 'Close the side panel'}
                className="grid size-8 flex-none place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-ink"
              >
                <Icon name={closed ? 'chevron-right' : 'chevron-left'} className="size-4" />
              </button>
            </div>
            {closed ? null : <p className="px-3 pb-2 text-xs font-medium text-muted">Workspace</p>}
            <nav aria-label="Sections" className="grid gap-1">
              {appSections.map((section) => (
                <NavLink
                  key={section.to}
                  to={section.to}
                  end={section.to === '/'}
                  title={closed ? section.label : undefined}
                  aria-label={closed ? section.label : undefined}
                  className={({ isActive }) =>
                    'desk-link flex items-center rounded-xl text-[0.95rem] transition ' +
                    (closed ? 'size-11 justify-center ' : 'gap-3 px-3 py-2.5 ') +
                    (isActive ? 'bg-accent-soft font-semibold text-accent-text' : 'text-muted hover:bg-surface-2 hover:text-ink')
                  }
                >
                  <Icon name={section.icon} />
                  {closed ? null : section.label}
                </NavLink>
              ))}
            </nav>
            {closed ? null : (
              <div className="mt-auto rounded-card border border-line bg-surface-2 p-4 text-sm">
                <p className="font-semibold text-ink">{site.note.title}</p>
                <p className="mt-1 text-muted">{site.note.text}</p>
              </div>
            )}
          </div>
        </aside>
        <main id="main" className="min-w-0 px-4 pb-28 pt-6 md:px-8 md:pb-12 md:pt-9">
          <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-6">
            <Outlet />
          </div>
        </main>
      </div>
` +
      tabs
    );
  }
  const group = nav === 'pill' ? 'hidden items-center gap-1 rounded-full border border-line bg-surface-2 p-1 md:flex' : 'hidden items-center gap-1 md:flex';
  const item =
    nav === 'pill'
      ? `'desk-link rounded-full px-4 py-1.5 text-sm transition ' + (isActive ? 'bg-accent font-semibold text-on-accent shadow-card' : 'text-muted hover:text-ink')`
      : `'desk-link rounded-lg px-3 py-2 text-sm transition ' + (isActive ? 'bg-accent-soft font-semibold text-accent-text' : 'text-muted hover:bg-surface-2 hover:text-ink')`;
  return (
    head +
    String.raw`      <header className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-6 px-4 md:h-16 md:px-8">
          {brand}
          <nav aria-label="Sections" className="${group}">
            {appSections.map((section) => (
              <NavLink key={section.to} to={section.to} end={section.to === '/'} className={({ isActive }) => ${item}}>
                {section.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main id="main" className="min-w-0 px-4 pb-28 pt-6 md:px-8 md:pb-12 md:pt-9">
        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-6">
          <Outlet />
          <p className="pt-4 text-xs text-muted">
            <span className="font-semibold text-ink">{site.note.title}.</span> {site.note.text}
          </p>
        </div>
      </main>
` +
    tabs
  );
}

/** The sidebar frame, as before for callers that do not pass a family (and the tests that read it). */
export const DESK_LAYOUT_TSX = deskLayoutTsx('sidebar');

/** src/pages/Home.tsx: the dashboard, laid out as the reference's: four tiles, a chart beside a list. */
export function deskHomeTsx(sections: DeskSection[]): string {
  // Each tile in its part's own words: a tutor's desk counts Students and what is Still owed, not Customers and sales.
  const tileLabel = (s: DeskSection) => (s.owed ? 'Still owed' : s.icon === 'customers' ? s.label : TILE_LABEL[s.icon]);
  const tiles = sections
    .slice(1, 5)
    .map((s) => `  { label: ${JSON.stringify(tileLabel(s))}, icon: ${JSON.stringify(s.icon)} as const },`);
  while (tiles.length < 4) tiles.push(`  { label: ${JSON.stringify(['Today', 'This week', 'This month', 'All time'][tiles.length])}, icon: 'dashboard' as const },`);
  return (
    String.raw`import { EmptyState } from '../components/ui';
import { KpiTile } from '../components/widgets';
import { Icon, PageHead, Panel } from '../components/desk';
import { site } from '../data/site';

/**
 * The first screen: the day at a glance, in the reference's layout (four tiles, then a chart beside a list).
 * Starter: give each tile its real figure from the app's data (src/lib/, read with useRecords) as the parts come in, put a chart
 * (AreaChart or MiniBars from the kit) in the wide panel and the items that need attention in the narrow one.
 */
const TILES = [
` +
    tiles.join('\n') +
    String.raw`
];

export function Home() {
  return (
    <>
      <PageHead title="Overview" sub={site.description} />
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        {TILES.map((tile) => (
          <KpiTile key={tile.label} label={tile.label} value="0" icon={<Icon name={tile.icon} className="size-[18px]" />} />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel title="This week" sub="Day by day">
          <EmptyState title="Nothing yet" text="The week fills in as the work comes in." />
        </Panel>
        <Panel title="Needs attention" sub="What to deal with first">
          <EmptyState title="All clear" />
        </Panel>
      </div>
    </>
  );
}
`
  );
}

const TILE_LABEL: Record<DeskIcon, string> = {
  dashboard: 'Today',
  inventory: 'Items in stock',
  billing: "Today's sales",
  orders: 'Open orders',
  pricing: 'Average margin',
  customers: 'Customers',
  bookings: "Today's bookings",
  activity: 'Changes today',
  settings: 'Settings',
  records: 'Records',
};

/** src/pages/<Part>.tsx: a part's page, started with its head and an empty panel for the agent to fill. */
export function deskPageTsx(section: DeskSection): string {
  return String.raw`import { EmptyState } from '../components/ui';
import { PageHead, Panel } from '../components/desk';

/** Starter: build this part here from the kit, or call add_records for a kind of record (it writes this page). Keep the PageHead. */
export function ${section.page}() {
  return (
    <>
      <PageHead title=${JSON.stringify(section.label)} sub=${JSON.stringify(section.sub)} />
      <Panel title=${JSON.stringify(section.label)}>
        <EmptyState title="Nothing here yet" />
      </Panel>
    </>
  );
}
`;
}

/** src/router.tsx: every part's page in the frame. */
export function deskRouterTsx(sections: DeskSection[]): string {
  const imports = sections.map((s) => `import { ${s.page} } from './pages/${s.page}';`).join('\n');
  const routes = sections.map((s) => (s.to === '/' ? `      { index: true, element: <${s.page} /> },` : `      { path: ${JSON.stringify(s.to.slice(1))}, element: <${s.page} /> },`)).join('\n');
  return `import { createBrowserRouter } from 'react-router';
import { Layout } from './components/Layout';
${imports}
import { NotFound } from './pages/NotFound';

/** Every page of the app, in its frame: add a part in src/data/app.ts, its route here, its page in src/pages/. */
export const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    children: [
${routes}
      { path: '*', element: <NotFound /> },
    ],
  },
]);
`;
}

/** What AGENTS.md says about the frame, after the design notes. */
export function deskNotes(sections: DeskSection[]): string {
  return [
    "## The app's frame",
    '',
    'This is an app, so it opens on its work, never on a landing page: no hero, no marketing sections, no footer.',
    '',
    "- src/components/Layout.tsx: the app's frame (the name and its parts in a side panel or a top bar, as the design family has it), a tab bar along the bottom on a phone. Keep it.",
    "- src/components/desk.tsx: PageHead (every page starts with it), Panel (a titled card), Action (a page's one main button), and every part of the kit (StatCard, Badge, Dialog, Icon...) passed through, so import them from either file.",
    `- src/data/app.ts: the parts (${sections.map((s) => s.label).join(', ')}). Add one: a line there, its route in src/router.tsx, its page in src/pages/.`,
    '- Each part has its page in src/pages/ with its PageHead: fill those pages, from the kit (src/components/ui.tsx, widgets.tsx) and desk.tsx.',
    "- Data: each kind of record in src/lib/<plural>.ts (made by add_records, kept in the browser), read with useRecords from src/lib/records.ts; a page changes it through the list's add, update and remove.",
    '- Mobile first: every page works at 390px wide above the tab bar; tables become cards on a phone.',
  ].join('\n');
}
