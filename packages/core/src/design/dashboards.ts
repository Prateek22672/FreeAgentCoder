import type { AppFamilyId } from './appFamilies';
import { deskHomeTsx, type DeskIcon, type DeskSection } from './deskFrame';

/**
 * The first screen of an app that keeps records, in one of several layouts, each from a reference the owner chose, and
 * picked for what the app is about (the owner, 28 Nov: "every project that needs a dashboard gets the same design and
 * placement; make the engine think, not look a word up"). The pick reads what the app keeps (money, times, statuses,
 * stock, goals, people, figures), weighs each layout's fit and the family's character, then keeps away from the layouts
 * the person was given lately, and says why in DESIGN.md. Every layout is built from the kit's own parts, so it carries
 * the family's look, and is written for a fresh app: real figures come from the app's store as the parts are built.
 */

export type Signal = 'money' | 'time' | 'status' | 'stock' | 'goals' | 'people' | 'figures';
export type DashboardId = 'ledger' | 'headline' | 'rail' | 'bento' | 'agenda' | 'lanes' | 'register' | 'progress';

const SIGNALS: Record<Signal, RegExp> = {
  money: /\b(?:fees?|payments?|paid|dues?|owes?|owed|rupees?|₹|invoices?|billing|bills?|sales?|revenue|income|expenses?|budgets?|price[sd]?|collections?|earnings?|refunds?|gst)\b/gi,
  time: /\b(?:appointments?|bookings?|book|schedules?|slots?|classes|sessions?|today'?s|calendar|reservations?|visits?|shifts?|timetable|rota|batches)\b/gi,
  status: /\b(?:status(?:es)?|pending|overdue|due|stages?|pipeline|orders?|tickets?|requests?|approvals?|open|closed|in progress|done|returns?)\b/gi,
  stock: /\b(?:inventory|stock|sku|products?|items?|warehouse|restock|reorder|suppliers?|catalog(?:ue)?)\b/gi,
  goals: /\b(?:habits?|goals?|streaks?|workouts?|fitness|progress|learn(?:ing)?|courses?|lessons?|reading|practice|targets?)\b/gi,
  people: /\b(?:students?|members?|customers?|clients?|patients?|employees?|staff|team|guests?|tenants?|parents?)\b/gi,
  figures: /\b(?:analytics|metrics?|reports?|kpis?|campaigns?|insights?|traffic|engagement|charts?|stats|statistics|dashboard)\b/gi,
};

export interface DashboardLayout {
  id: DashboardId;
  name: string;
  /** The reference it is drawn from. */
  from: string;
  /** The arrangement in one line, for the agent and DESIGN.md. */
  shape: string;
  /** How much each thing the app keeps calls for this layout. */
  fits: Partial<Record<Signal, number>>;
  /** Families whose character it suits. */
  families: AppFamilyId[];
}

export const DASHBOARDS: DashboardLayout[] = [
  {
    id: 'ledger',
    name: 'Ledger',
    from: "the owner's 1 Dash Gram desk",
    shape: 'four figure tiles across, then a wide panel (a chart) beside a narrow one (what needs attention)',
    fits: { figures: 0.6, people: 0.4, money: 0.4, stock: 0.4 },
    families: ['desk', 'corporate'],
  },
  {
    id: 'headline',
    name: 'Headline figure',
    from: "Fingoals' finance dashboard",
    shape: 'a greeting, one big figure for the month with a dial to its goal, the parts as a column of linked figures beside it, the latest entries under it',
    fits: { money: 2, goals: 0.6 },
    families: ['editorial-luxe', 'airy', 'soft-saas'],
  },
  {
    id: 'rail',
    name: 'Side rail',
    from: "Beyond's helpdesk dashboard",
    shape: 'three softly tinted figure cards, a breakdown beside a ranked list, and a rail on the right with the month and today’s to-dos',
    fits: { people: 1.2, time: 1.2, status: 0.5 },
    families: ['soft-saas', 'night', 'warm-playful'],
  },
  {
    id: 'bento',
    name: 'Bento',
    from: "Grow's analytics dashboard",
    shape: 'a grid of mixed-size cards: a wide chart, a split, a summary of four figures, progress by part, and the latest entries',
    fits: { figures: 2, money: 0.8, stock: 0.4 },
    families: ['night', 'soft-saas', 'corporate'],
  },
  {
    id: 'agenda',
    name: 'Today first',
    from: 'a day planner',
    shape: 'today’s schedule hour by hour as the main column, with a button to add, the parts’ figures and what is next in a column beside it',
    fits: { time: 2.4, people: 0.4 },
    families: ['warm-playful', 'airy'],
  },
  {
    id: 'lanes',
    name: 'Status lanes',
    from: 'a kanban board',
    shape: 'a strip of figures without cards, then a lane for each state (for example Due, Paid, Overdue), each with its count',
    fits: { status: 1.8, money: 0.7 },
    families: ['warm-playful', 'corporate', 'soft-saas'],
  },
  {
    id: 'register',
    name: 'Register',
    from: 'an inventory and order desk',
    shape: 'a strip of figures without cards, then the main table full width with a search and an Add button',
    fits: { stock: 2.4, money: 0.4, status: 0.4 },
    families: ['desk', 'corporate'],
  },
  {
    id: 'progress',
    name: 'Progress',
    from: "Fingoals' dot-grid breakdown and a habit tracker",
    shape: 'a dial for today’s goal with the streak beside it, twelve weeks as a grid of dots, and milestones under them',
    fits: { goals: 2.4 },
    families: ['warm-playful', 'night', 'airy'],
  },
];

/** What the app keeps, from its brief: each signal with the words that showed it. */
export function signalsOf(brief: string): Record<Signal, string[]> {
  const out = {} as Record<Signal, string[]>;
  for (const [signal, re] of Object.entries(SIGNALS) as [Signal, RegExp][]) {
    out[signal] = [...new Set([...brief.matchAll(re)].map((m) => m[0].toLowerCase()))];
  }
  return out;
}

const hash = (text: string) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

export interface DashboardPick {
  layout: DashboardLayout;
  /** Why, in a sentence a person reads. */
  why: string;
  /** Each layout's score, best first, for DESIGN.md and tests. */
  scores: { id: DashboardId; score: number }[];
}

/**
 * The layout for this app: each one scored by what the app keeps (up to three words of a signal count, so a long brief
 * does not win by repetition) and by its family's character; among those close to the best, the one the person was not
 * given lately, then the project's own seed. `recent` is the layouts given lately, newest first.
 */
export function pickDashboard(brief: string, family: AppFamilyId, recent: DashboardId[] = [], seed = brief): DashboardPick {
  const found = signalsOf(brief);
  const scored = DASHBOARDS.map((layout) => {
    let score = layout.id === 'ledger' ? 0.5 : 0;
    for (const [signal, weight] of Object.entries(layout.fits) as [Signal, number][]) {
      score += weight * Math.min(3, found[signal].length) * 0.5;
    }
    if (layout.families.includes(family)) score += 0.6;
    return { layout, score: Math.round(score * 100) / 100 };
  }).sort((a, b) => b.score - a.score);
  const best = scored[0]!.score;
  // Close to the best: within a fifth of it (and a little more for a thin brief), so a fit layout is never passed over
  // for a poor one only to be different.
  const close = scored.filter((s) => s.score >= best - Math.max(0.6, best * 0.2));
  const fresh = close.filter((s) => !recent.slice(0, 3).includes(s.layout.id));
  const pool = fresh.length ? fresh : close;
  const chosen = pool[hash(`dashboard:${seed}`) % Math.min(pool.length, 3)]!.layout;
  const reasons = (Object.entries(chosen.fits) as [Signal, number][])
    .filter(([signal]) => found[signal].length)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([signal]) => `${SIGNAL_WORDS[signal]} (${found[signal].slice(0, 3).map((w) => `"${w}"`).join(', ')})`);
  const why = `${chosen.name}, after ${chosen.from}: ${reasons.length ? `the app keeps ${reasons.join(' and ')}` : 'a general first screen for an app without one strong thread'}${chosen.families.includes(family) ? ', and it suits this family' : ''}${recent.length && !recent.slice(0, 3).includes(chosen.id) && close.some((s) => recent.slice(0, 3).includes(s.layout.id)) ? ', and it is not one of your last few' : ''}.`;
  return { layout: chosen, why, scores: scored.map((s) => ({ id: s.layout.id, score: s.score })) };
}

const SIGNAL_WORDS: Record<Signal, string> = {
  money: 'money',
  time: 'times and days',
  status: 'things in states',
  stock: 'stock',
  goals: 'goals and progress',
  people: 'people',
  figures: 'figures to watch',
};

const TILE_LABEL: Partial<Record<DeskIcon, string>> = {
  inventory: 'Items in stock',
  billing: "Today's sales",
  orders: 'Open orders',
  pricing: 'Average margin',
  bookings: "Today's bookings",
  activity: 'Changes today',
  records: 'Records',
};

/** The app's parts as the first screen names them, in its own words, with their links. */
function partsOf(sections: DeskSection[]): { label: string; icon: DeskIcon; to: string }[] {
  return sections.slice(1, 5).map((s) => ({
    label: s.page === 'Payments' ? 'Still owed' : s.page === 'Customers' || !TILE_LABEL[s.icon] ? s.label : TILE_LABEL[s.icon]!,
    icon: s.icon,
    to: s.to,
  }));
}

const PARTS = (sections: DeskSection[]) => `const PARTS = ${JSON.stringify(partsOf(sections), null, 2).replace(/"icon": "(\w+)"/g, '"icon": "$1" as const')};\n`;

/** The lanes of a status board, in the app's own states. */
function lanesFor(brief: string): string[] {
  const words = signalsOf(brief);
  if (/\b(?:paid|due|owes?|owed|fees?)\b/i.test(brief)) return ['Due', 'Paid', 'Overdue'];
  if (words.time.length) return ['Upcoming', 'Today', 'Done'];
  if (/\b(?:orders?|returns?)\b/i.test(brief)) return ['New', 'In progress', 'Ready'];
  return ['To do', 'In progress', 'Done'];
}

/** src/pages/Home.tsx in the chosen layout. */
export function dashboardTsx(id: DashboardId, sections: DeskSection[], brief = ''): string {
  switch (id) {
    case 'ledger':
      return deskHomeTsx(sections);
    case 'headline':
      return headlineTsx(sections);
    case 'rail':
      return railTsx(sections);
    case 'bento':
      return bentoTsx(sections);
    case 'agenda':
      return agendaTsx(sections);
    case 'lanes':
      return lanesTsx(sections, lanesFor(brief));
    case 'register':
      return registerTsx(sections);
    case 'progress':
      return progressTsx(sections);
  }
}

function headlineTsx(sections: DeskSection[]): string {
  const first = partsOf(sections)[0];
  return (
    String.raw`import { Link } from 'react-router';
import { EmptyState } from '../components/ui';
import { Gauge } from '../components/widgets';
import { Icon, PageHead, Panel } from '../components/desk';
import { site } from '../data/site';

/**
 * The first screen, round one headline figure (after Fingoals' finance dashboard): a greeting, the month's main figure
 * large with a dial to its goal, the parts as a column of linked figures beside it, and the latest entries under it.
 * Starter: give HEADLINE its real figure, goal and share done from the app's data (src/lib/, read with useRecords), each part its figure, and fill
 * Latest with the newest entries. Keep the arrangement.
 */
const HEADLINE = { label: ` +
    JSON.stringify(first ? `${first.label} this month` : 'This month') +
    String.raw`, value: '0', done: 0 };
` +
    PARTS(sections) +
    String.raw`
function greeting(): string {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

export function Home() {
  return (
    <>
      <PageHead title={greeting()} sub={site.description} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section className="grid min-w-0 gap-6 rounded-card border border-card-line bg-surface p-6 shadow-card md:grid-cols-[minmax(0,1fr)_auto] md:p-8">
          <div className="min-w-0">
            <p className="text-sm font-medium text-muted">{HEADLINE.label}</p>
            <p className="mt-3 font-display text-5xl leading-none tracking-tight text-ink md:text-6xl">{HEADLINE.value}</p>
            <p className="mt-4 max-w-sm text-sm text-muted">So far this month. It grows as the work comes in.</p>
          </div>
          <div className="w-40 justify-self-center md:w-44 md:justify-self-end">
            <Gauge value={HEADLINE.done} unit="%" label="Of this month's goal" />
          </div>
        </section>
        <div className="grid content-start gap-3">
          {PARTS.map((part) => (
            <Link key={part.to} to={part.to} className="part flex min-w-0 items-center gap-4 rounded-card border border-card-line bg-surface p-4 shadow-card transition hover:border-line-strong">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
                <Icon name={part.icon} className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-muted">{part.label}</span>
                <span className="block text-xl font-semibold text-ink">0</span>
              </span>
              <Icon name="chevron-right" className="size-4 text-muted" />
            </Link>
          ))}
        </div>
      </div>
      <Panel title="Latest" sub="The newest entries first">
        <EmptyState title="Nothing yet" text="New entries show here as they are added." />
      </Panel>
    </>
  );
}
`
  );
}

function railTsx(sections: DeskSection[]): string {
  return (
    String.raw`import { useState } from 'react';
import { EmptyState } from '../components/ui';
import { MiniCalendar, TaskList } from '../components/widgets';
import { Icon, PageHead, Panel } from '../components/desk';
import { site } from '../data/site';

/**
 * The first screen with a side rail (after Beyond's helpdesk dashboard): three softly tinted figure cards, a breakdown
 * beside a ranked list, and on the right the month and today's to-dos.
 * Starter: each card its real figure from the app's data (src/lib/, read with useRecords); a Donut in Breakdown and a RankedList in Leading (both in
 * src/components/widgets.tsx) once there is data; mark the calendar's busy days and fill To do. Keep the arrangement.
 */
` +
    PARTS(sections) +
    String.raw`
export function Home() {
  const [todos, setTodos] = useState<{ id: string; text: string; done: boolean }[]>([]);
  return (
    <>
      <PageHead title="Overview" sub={site.description} />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="grid min-w-0 content-start gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            {PARTS.slice(0, 3).map((part, index) => (
              <div
                key={part.to}
                className="min-w-0 rounded-card p-5"
                style={{ background: 'color-mix(in oklch, var(--color-chart-' + (index + 1) + ') 13%, var(--color-surface))' }}
              >
                <div className="flex items-center gap-2 text-sm font-medium text-ink">
                  <Icon name={part.icon} className="size-4" />
                  <span className="truncate">{part.label}</span>
                </div>
                <p className="mt-4 text-3xl font-semibold tracking-tight text-ink">0</p>
              </div>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Breakdown" sub="How it splits">
              <EmptyState title="Nothing to split yet" />
            </Panel>
            <Panel title="Leading" sub="This month's top">
              <EmptyState title="No one yet" />
            </Panel>
          </div>
        </div>
        <aside className="grid content-start gap-4" aria-label="Today">
          <Panel title="This month">
            <MiniCalendar />
          </Panel>
          <Panel title="To do today">
            {todos.length ? (
              <TaskList items={todos} onToggle={(id) => setTodos((all) => all.map((t) => (t.id === id ? { ...t, done: !t.done } : t)))} />
            ) : (
              <EmptyState title="Nothing to do" />
            )}
          </Panel>
        </aside>
      </div>
    </>
  );
}
`
  );
}

function bentoTsx(sections: DeskSection[]): string {
  return (
    String.raw`import { EmptyState } from '../components/ui';
import { Icon, PageHead, Panel } from '../components/desk';
import { site } from '../data/site';

/**
 * The first screen as a bento grid (after Grow's analytics dashboard): a wide chart, a split, a summary of four figures,
 * progress by part and the latest entries, each card its own size.
 * Starter: an AreaChart or MiniBars in This month and a Donut in Split (src/components/widgets.tsx, src/components/ui.tsx)
 * once there is data, the summary's real figures and each part's share from the app's data (src/lib/, read with useRecords). Keep the arrangement.
 */
` +
    PARTS(sections) +
    String.raw`
export function Home() {
  return (
    <>
      <PageHead title="Overview" sub={site.description} />
      <div className="grid gap-4 md:grid-cols-6">
        <div className="min-w-0 md:col-span-4">
          <Panel title="This month" sub="Week by week">
            <EmptyState title="Nothing yet" text="The chart fills in as the work comes in." />
          </Panel>
        </div>
        <div className="min-w-0 md:col-span-2">
          <Panel title="Split" sub="By part">
            <EmptyState title="Nothing to split yet" />
          </Panel>
        </div>
        <section className="grid min-w-0 grid-cols-2 gap-px overflow-hidden rounded-card border border-card-line bg-line shadow-card md:col-span-2" aria-label="Summary">
          {PARTS.map((part) => (
            <div key={part.to} className="part min-w-0 bg-surface p-4">
              <p className="truncate text-xs font-medium text-muted">{part.label}</p>
              <p className="mt-2 text-2xl font-semibold text-ink">0</p>
            </div>
          ))}
        </section>
        <div className="min-w-0 md:col-span-2">
          <Panel title="By part" sub="Share of the month">
            <ul className="grid gap-3">
              {PARTS.map((part) => (
                <li key={part.to} className="grid gap-1.5">
                  <span className="flex items-center justify-between gap-2 text-sm">
                    <span className="flex min-w-0 items-center gap-2 text-ink">
                      <Icon name={part.icon} className="size-4 text-muted" />
                      <span className="truncate">{part.label}</span>
                    </span>
                    <span className="text-muted">0%</span>
                  </span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                    <span className="block h-full w-0 rounded-full bg-accent" />
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
        <div className="min-w-0 md:col-span-2">
          <Panel title="Latest" sub="Newest first">
            <EmptyState title="Nothing yet" />
          </Panel>
        </div>
      </div>
    </>
  );
}
`
  );
}

function agendaTsx(sections: DeskSection[]): string {
  const first = partsOf(sections)[0];
  return (
    String.raw`import { Link } from 'react-router';
import { Icon, PageHead, Panel } from '../components/desk';
import { site } from '../data/site';

/**
 * The first screen as today's schedule (a day planner): the day hour by hour as the main column, a button to add, the
 * parts' figures and what is next beside it.
 * Starter: put the day's items from the app's data (src/lib/, read with useRecords) in their hours (time, who or what, a Badge for its state), the
 * parts' real figures beside, and the next item in Next up. Keep the arrangement.
 */
const HOURS = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18];
` +
    PARTS(sections) +
    `const ADD = ${JSON.stringify(first ? { to: first.to, label: `Add to ${first.label.toLowerCase()}` } : { to: '/', label: 'Add' })};\n` +
    String.raw`
function hourLabel(hour: number): string {
  return new Date(2000, 0, 1, hour).toLocaleTimeString(undefined, { hour: 'numeric' });
}

export function Home() {
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <>
      <PageHead title="Today" eyebrow={today} sub={site.description} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Panel title="Schedule" sub="Hour by hour">
          <ol className="grid">
            {HOURS.map((hour) => (
              <li key={hour} className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-start gap-3 border-t border-line py-3 first:border-t-0">
                <span className="pt-0.5 text-sm tabular-nums text-muted">{hourLabel(hour)}</span>
                <span className="min-h-6 text-sm text-muted">Free</span>
              </li>
            ))}
          </ol>
        </Panel>
        <aside className="grid content-start gap-4" aria-label="Beside the schedule">
          <Link to={ADD.to} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-on-accent shadow-card transition hover:opacity-90">
            <Icon name="plus" className="size-4" />
            {ADD.label}
          </Link>
          <section className="grid gap-px overflow-hidden rounded-card border border-card-line bg-line shadow-card" aria-label="Figures">
            {PARTS.map((part) => (
              <Link key={part.to} to={part.to} className="flex items-center gap-3 bg-surface px-4 py-3 transition hover:bg-surface-2">
                <Icon name={part.icon} className="size-4 text-accent-text" />
                <span className="min-w-0 flex-1 truncate text-sm text-ink">{part.label}</span>
                <span className="text-sm font-semibold text-ink">0</span>
              </Link>
            ))}
          </section>
          <Panel title="Next up">
            <p className="text-sm text-muted">Nothing booked yet today.</p>
          </Panel>
        </aside>
      </div>
    </>
  );
}
`
  );
}

function lanesTsx(sections: DeskSection[], lanes: string[]): string {
  return (
    String.raw`import { Badge, EmptyState } from '../components/ui';
import { PageHead } from '../components/desk';
import { site } from '../data/site';

/**
 * The first screen as status lanes (a kanban board): a strip of figures without cards, then a lane for each state with
 * its count.
 * Starter: sort the app's entries from the app's data (src/lib/, read with useRecords) into the lanes by their state, each a small card (name, amount
 * or time, one action), the counts and the strip's figures real. Keep the arrangement and the lanes' names.
 */
` +
    PARTS(sections) +
    `const LANES = ${JSON.stringify(lanes)};\n` +
    String.raw`
export function Home() {
  return (
    <>
      <PageHead title="Overview" sub={site.description} />
      <dl className="flex flex-wrap gap-x-10 gap-y-4 border-y border-line py-5">
        {PARTS.map((part) => (
          <div key={part.to} className="min-w-0">
            <dt className="text-sm text-muted">{part.label}</dt>
            <dd className="mt-1 font-display text-3xl tracking-tight text-ink">0</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-4 md:grid-cols-3">
        {LANES.map((lane) => (
          <section key={lane} className="grid min-w-0 content-start gap-3 rounded-card bg-surface-2 p-3" aria-label={lane}>
            <header className="flex items-center justify-between px-1 pt-1">
              <h2 className="text-sm font-semibold text-ink">{lane}</h2>
              <Badge>0</Badge>
            </header>
            <EmptyState title={'Nothing ' + lane.toLowerCase()} />
          </section>
        ))}
      </div>
    </>
  );
}
`
  );
}

function registerTsx(sections: DeskSection[]): string {
  const first = partsOf(sections)[0];
  return (
    String.raw`import { Link } from 'react-router';
import { Icon, PageHead, Panel } from '../components/desk';
import { site } from '../data/site';

/**
 * The first screen as a register (an inventory and order desk): a strip of figures without cards, then the main table
 * full width, with a search and an Add button.
 * Starter: the table's rows from the app's data (src/lib/, read with useRecords) (on a phone each row becomes a card), the search filtering them, the
 * strip's figures real, Add opening the form. Keep the arrangement.
 */
` +
    PARTS(sections) +
    `const ADD = ${JSON.stringify(first ? { to: first.to, label: 'Add' } : { to: '/', label: 'Add' })};\n` +
    String.raw`
export function Home() {
  return (
    <>
      <PageHead
        title="Overview"
        sub={site.description}
        action={
          <Link to={ADD.to} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-on-accent shadow-card transition hover:opacity-90">
            <Icon name="plus" className="size-4" />
            {ADD.label}
          </Link>
        }
      />
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-card border border-card-line bg-line md:grid-cols-4">
        {PARTS.map((part) => (
          <div key={part.to} className="part min-w-0 bg-surface px-5 py-4">
            <dt className="truncate text-sm text-muted">{part.label}</dt>
            <dd className="mt-1 text-2xl font-semibold tracking-tight text-ink">0</dd>
          </div>
        ))}
      </dl>
      <Panel
        title="All entries"
        aside={
          <label className="relative block w-full max-w-56">
            <span className="sr-only">Search</span>
            <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input type="search" placeholder="Search" className="min-h-10 w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-sm text-ink outline-none focus-visible:border-accent" />
          </label>
        }
      >
        <div className="overflow-x-auto">
          <table className="records-table w-full min-w-[32rem] text-left text-sm">
            <thead className="text-muted">
              <tr className="border-b border-line">
                <th className="py-2 pr-4 font-medium">Name</th>
                <th className="py-2 pr-4 font-medium">Status</th>
                <th className="py-2 pr-4 text-right font-medium">Amount</th>
                <th className="py-2 font-medium">Updated</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td colSpan={4} className="py-10 text-center text-muted">
                  Nothing yet. Add the first one.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}
`
  );
}

function progressTsx(sections: DeskSection[]): string {
  return (
    String.raw`import { EmptyState } from '../components/ui';
import { Gauge } from '../components/widgets';
import { PageHead, Panel } from '../components/desk';
import { site } from '../data/site';

/**
 * The first screen as progress (Fingoals' dot grid and a habit tracker): a dial for today's goal with the streak beside
 * it, twelve weeks as a grid of dots, and milestones under them.
 * Starter: the dial's share and the streak from the app's data (src/lib/, read with useRecords), each dot coloured by that day's progress (the accent
 * at its strength), milestones from the app's goals. Keep the arrangement.
 */
` +
    PARTS(sections) +
    String.raw`const WEEKS = 12;

export function Home() {
  return (
    <>
      <PageHead title="Overview" sub={site.description} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <section className="grid min-w-0 items-center gap-6 rounded-card border border-card-line bg-surface p-6 shadow-card sm:grid-cols-[auto_minmax(0,1fr)]">
          <div className="w-40 justify-self-center">
            <Gauge value={0} unit="%" label="Today's goal" />
          </div>
          <div className="grid gap-4">
            <div>
              <p className="text-sm text-muted">Streak</p>
              <p className="font-display text-4xl tracking-tight text-ink">0 days</p>
            </div>
            <ul className="grid gap-2 text-sm">
              {PARTS.slice(0, 3).map((part) => (
                <li key={part.to} className="flex items-center justify-between gap-3">
                  <span className="truncate text-muted">{part.label}</span>
                  <span className="font-semibold text-ink">0</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
        <Panel title="Last twelve weeks" sub="A dot for each day">
          <div className="grid grid-flow-col grid-rows-7 justify-start gap-1.5" role="img" aria-label="No days recorded yet">
            {Array.from({ length: WEEKS * 7 }, (_, day) => (
              <span key={day} className="size-3 rounded-[4px] bg-surface-2 sm:size-3.5" />
            ))}
          </div>
        </Panel>
      </div>
      <Panel title="Milestones" sub="What is next to reach">
        <EmptyState title="No milestones yet" text="Set a goal and its milestones show here." />
      </Panel>
    </>
  );
}
`
  );
}
