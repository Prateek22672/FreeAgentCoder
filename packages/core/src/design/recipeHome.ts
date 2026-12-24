/**
 * The first screen of a desk that wears a reference design, laid out as that design's picture is (designRecipes.ts,
 * made from the component catalogue): how the page opens, rows of parts on the design's own column widths, a side
 * column when it has one, and in every place the kit's coded part of that kind (a big figure card, a dot-matrix chart,
 * a segmented gauge, a table), not one of the eight fixed layouts. A desk wearing no reference keeps dashboards.ts.
 *
 * The figures start at zero and every chart says "No figures yet": the record kinds are made after this, so the page
 * names what to fill and from where (its Starter note), and the parts already show the design's shapes.
 */
import { partsOf } from './dashboards';
import { DESIGN_RECIPES, type DesignRecipe, type RecipeSlot } from './designRecipes';
import type { DeskSection } from './deskFrame';

export function recipeOf(reference: string | undefined): DesignRecipe | undefined {
  return reference ? DESIGN_RECIPES[reference] : undefined;
}

/** Each part in plain words, for the page's own note, DESIGN.md and AGENTS.md. */
const SAY: Record<RecipeSlot, string> = {
  hero: 'a big figure card with its trend',
  tile: 'a figure tile',
  tiles: 'a row of figure tiles',
  'tile-chart': 'a figure tile with a small chart',
  'tiles-chart': 'figure tiles with small charts',
  'tile-share': 'a figure tile split by part',
  area: 'a line chart',
  'area:target': 'a line chart with a target',
  'area:ends': 'a line chart with its last values at the ends',
  bars: 'a bar chart',
  'bars-hatched': 'a hatched bar chart',
  'bars-thin': 'thin day-by-day bars',
  dots: 'a dot-matrix chart',
  gauge: 'a dial',
  'gauge:arc': 'an arc dial',
  'gauge:segments': 'a segmented dial',
  donut: 'a donut split',
  rings: 'a row of day rings',
  segments: 'a split bar',
  'segments:ticks': 'a split in tick marks',
  progress: 'progress by part',
  table: 'a table of the latest entries',
  people: 'a list of people',
  ranked: 'a ranked list',
  tasks: 'a to-do list',
  calendar: 'a month calendar',
  shortcuts: 'links to the parts',
  notice: 'a start-here card',
  latest: 'the latest entries',
};

const TOP_SAY = { band: 'a coloured band with a greeting and three figures', greeting: 'a greeting', title: 'a title' } as const;

/** The arrangement in words: "a greeting; then a big figure card with its trend beside …; then …". */
export function recipeShape(recipe: DesignRecipe): string {
  const say = (slot: RecipeSlot | RecipeSlot[]) => [slot].flat().map((s) => SAY[s]).join(' over ');
  const rows = recipe.rows.map((row) => row.slots.map(say).join(' beside '));
  return `${TOP_SAY[recipe.top]}; then ${rows.join('; then ')}${recipe.side?.length ? `; and a side column of ${recipe.side.map((s) => SAY[s]).join(', ')}` : ''}`;
}

const cols = (fr: number[]) => (fr.length < 2 ? '' : `${fr.length > 2 ? 'md:grid-cols-2 ' : ''}lg:grid-cols-[${fr.map((f) => `minmax(0,${f}fr)`).join('_')}]`);
const LINK_BUTTON = 'inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition hover:opacity-90';

/** src/pages/Home.tsx for a desk wearing the design whose recipe this is. */
export function recipeHomeTsx(recipe: DesignRecipe, sections: DeskSection[], design: string): string {
  const parts = partsOf(sections);
  const own = sections.slice(1, 5);
  const customers = sections.some((s) => s.icon === 'customers');
  // The big figure is the app's main thread: money first, then orders, then bookings, else its first part. The charts
  // follow the parts in that order, each with its own month-by-month series (TRENDS, in PARTS order).
  const lead = Math.max(0, ['billing', 'orders', 'bookings'].map((icon) => parts.findIndex((p) => p.icon === icon)).find((i) => i >= 0) ?? 0);
  const order = parts.length ? [lead, ...parts.map((_, i) => i).filter((i) => i !== lead)] : [0];
  const MONTHLY: Record<string, string> = { billing: 'Sales by month', orders: 'Orders by month', bookings: 'Bookings by month', inventory: 'Stock by month', customers: 'New customers by month', activity: 'Changes by month' };
  const chartTitle = (i: number) => (own[i] ? (own[i]!.owed ? 'Paid by month' : MONTHLY[own[i]!.icon] ?? `${own[i]!.label} by month`) : 'Month by month');
  const heroLabel = own[lead] ? (own[lead]!.owed ? 'Paid this month' : ({ billing: 'Sales this month', orders: 'Orders this month', bookings: 'Bookings this month' } as Record<string, string>)[own[lead]!.icon] ?? `${parts[lead]!.label} this month`) : 'This month';
  let chart = 0;
  const nextChart = () => order[chart++ % order.length]!;
  const widgets = new Set<string>();
  const desk = new Set<string>(['PageHead']);
  const data = new Set<string>();
  let link = false;
  let empty = false;
  let state = false;
  let tile = 0;
  let heroes = 0;
  let charts = 0;
  let todo = 0;

  const use = (...names: string[]) => names.forEach((n) => widgets.add(n));
  const need = (...names: string[]) => names.forEach((n) => data.add(n));
  const panel = (title: string, sub: string, body: string) => {
    desk.add('Panel');
    return `<Panel title=${title} sub=${JSON.stringify(sub)}>\n${body}\n</Panel>`;
  };
  // A part's figure, one after another so neighbouring tiles show different parts.
  const nextPart = () => {
    need(parts.length ? 'PARTS' : 'HERO');
    return parts.length ? `PARTS[${tile++ % parts.length}]!` : 'HERO';
  };

  const slot = (s: RecipeSlot, wide: boolean, side = false): string => {
    switch (s) {
      case 'hero': {
        use('KpiHero');
        need('HERO', 'TRENDS');
        const first = heroes++ === 0;
        if (!first) need('WEEK');
        return first
          ? `<KpiHero label={HERO.label} value={HERO.value} values={TRENDS[${lead}]!} labels={MONTHS} tone="accent" note="So far this month. It grows as the work comes in." />`
          : `<KpiHero label={HERO.label} value={HERO.value} values={WEEK} labels={WEEKDAYS} chart="bars" note="This week, day by day." />`;
      }
      case 'tile': {
        const p = nextPart();
        // Beside the page, a bare figure looks unfinished: a small card with the week's line.
        if (side) {
          use('KpiChart');
          need('WEEK');
          return `<KpiChart label={${p}.label} value={${p}.value} chart="spark" values={WEEK} />`;
        }
        use('KpiTile');
        desk.add('Icon');
        return p === 'HERO' ? `<KpiTile label={HERO.label} value={HERO.value} />` : `<KpiTile label={${p}.label} value={${p}.value} icon={<Icon name={${p}.icon} className="size-4" />} />`;
      }
      case 'tiles':
        use('KpiTile');
        desk.add('Icon');
        link = true;
        need('PARTS');
        return `<div className="grid grid-cols-2 gap-4${wide ? ` xl:grid-cols-${Math.min(4, Math.max(2, parts.length))}` : ''}">\n{PARTS.map((part) => (\n<Link key={part.to} to={part.to} className="grid min-w-0">\n<KpiTile label={part.label} value={part.value} icon={<Icon name={part.icon} className="size-4" />} />\n</Link>\n))}\n</div>`;
      case 'tile-chart': {
        use('KpiChart');
        need('WEEK');
        const p = nextPart();
        return charts++ % 2 === 0
          ? `<KpiChart label={${p}.label} value={${p}.value} chart="bars" values={WEEK} labels={WEEKDAYS} />`
          : `<KpiChart label={${p}.label} value={${p}.value} chart="spark" values={WEEK} />`;
      }
      case 'tiles-chart':
        use('KpiChart');
        link = true;
        need('PARTS', 'WEEK');
        return `<div className="grid grid-cols-2 gap-4${wide ? ` xl:grid-cols-${Math.min(4, Math.max(2, parts.length))}` : ''}">\n{PARTS.map((part) => (\n<Link key={part.to} to={part.to} className="grid min-w-0">\n<KpiChart label={part.label} value={part.value} chart="spark" values={WEEK} />\n</Link>\n))}\n</div>`;
      case 'tile-share':
        use('KpiChart');
        need('HERO', 'SPLIT');
        return `<KpiChart label="Split by part" value={HERO.value} chart="share" parts={SPLIT} />`;
      case 'area':
      case 'area:target':
      case 'area:ends': {
        use('AreaChart');
        need('TRENDS');
        if (s === 'area:target') need('TARGET');
        const i = nextChart();
        const title = JSON.stringify(chartTitle(i));
        return panel(title, 'The last twelve months', `<AreaChart labels={MONTHS} series={[{ name: ${title}, values: TRENDS[${i}]! }]} curve${s === 'area:target' ? ' target={TARGET || undefined}' : ''}${s === 'area:ends' ? ' ends' : ''} />`);
      }
      case 'bars':
      case 'bars-hatched': {
        use('BarChart');
        need('TRENDS');
        const i = nextChart();
        const title = JSON.stringify(chartTitle(i));
        return panel(title, 'The last twelve months', `<BarChart labels={MONTHS} values={TRENDS[${i}]!} variant="${s === 'bars' ? 'soft' : 'hatched'}" highlight={MONTHS.length - 1} label=${title} />`);
      }
      case 'bars-thin':
        use('BarChart');
        need('DAILY');
        return panel('"Day by day"', 'The last two weeks', `<BarChart labels={DAYS} values={DAILY} variant="thin" highlight={DAILY.length - 1} label="Day by day" />`);
      case 'dots': {
        use('BarChart');
        need('TRENDS');
        const i = nextChart();
        const title = JSON.stringify(chartTitle(i));
        return panel(title, 'The last twelve months', `<BarChart labels={MONTHS} values={TRENDS[${i}]!} variant="dots" range={[MONTHS.length - 3, MONTHS.length - 1]} label=${title} />`);
      }
      case 'gauge':
      case 'gauge:arc':
      case 'gauge:segments':
        use('Gauge');
        need('GOAL');
        return panel('"This month\'s goal"', 'How much of it is done', `<div className="mx-auto w-full max-w-56">\n<Gauge value={GOAL} unit="%" label="Of the goal"${s === 'gauge' ? '' : ` variant="${s.slice(6)}"`} />\n</div>`);
      case 'donut':
        use('Donut');
        need('SPLIT');
        return panel('"Split"', 'By part', `<Donut parts={SPLIT} label="Split by part" />`);
      case 'rings':
        use('RingRow');
        need('WEEK');
        return panel('"This week"', 'Day by day', `<RingRow values={WEEK} labels={WEEKDAYS} highlight={(new Date().getDay() + 6) % 7} />`);
      case 'segments':
      case 'segments:ticks':
        use('SegmentBar');
        need('SPLIT');
        return panel('"Split"', 'By part', `<SegmentBar parts={SPLIT}${s === 'segments:ticks' ? ' variant="ticks"' : ''} />`);
      case 'progress':
        desk.add('Icon');
        need('SPLIT');
        return panel(
          '"By part"',
          'Share of the month',
          `<ul className="grid gap-3">\n{SPLIT.map((part, i) => (\n<li key={part.name} className="grid gap-1.5">\n<span className="flex items-center justify-between gap-2 text-sm">\n<span className="flex min-w-0 items-center gap-2 text-ink">\n<Icon name={PARTS[i]!.icon} className="size-4 text-muted" />\n<span className="truncate">{part.name}</span>\n</span>\n<span className="text-muted">{part.value}%</span>\n</span>\n<span className="h-1.5 overflow-hidden rounded-full bg-surface-2">\n<span className="block h-full rounded-full bg-accent" style={{ width: part.value + '%' }} />\n</span>\n</li>\n))}\n</ul>`,
        );
      case 'table':
        use('DataTable');
        need('LATEST');
        return `<DataTable title="Latest" columns={[{ key: 'name', label: 'Name', kind: 'person' }, { key: 'what', label: 'What' }, { key: 'date', label: 'Date', kind: 'date' }, { key: 'status', label: 'Status', kind: 'status' }, { key: 'amount', label: 'Amount', kind: 'number' }]} rows={LATEST} empty="New entries show here as they are added." />`;
      case 'people':
        use('AvatarList');
        need('PEOPLE');
        return panel(customers ? '"Customers"' : '"Recent"', customers ? 'The newest first' : 'Who was in last', `<AvatarList items={PEOPLE} empty="People show here as they are added." />`);
      case 'ranked':
        use('RankedList');
        empty = true;
        need('TOP');
        return panel('"Top this month"', 'The most first', `{TOP.length ? <RankedList items={TOP} /> : <EmptyState title="Nothing ranked yet" text="The top entries show here once there are a few." />}`);
      case 'tasks': {
        use('TaskList');
        empty = true;
        state = true;
        need('TASKS');
        const n = todo++;
        if (n > 1) return panel('"Coming up"', 'Next few days', `<EmptyState title="Nothing coming up yet." />`);
        const [title, filter, none] = n === 0 ? ['To do', '!task.done', 'Nothing to do yet.'] : ['Done', 'task.done', 'Nothing done yet.'];
        return panel(JSON.stringify(title), n === 0 ? 'Tick each when it is done' : 'Finished this week', `{tasks.some((task) => ${filter}) ? <TaskList items={tasks.filter((task) => ${filter})} onToggle={toggle} /> : <EmptyState title=${JSON.stringify(none)} />}`);
      }
      case 'calendar':
        use('MiniCalendar');
        need('MARKED');
        return panel('"This month"', 'Days with entries are marked', `<MiniCalendar marked={MARKED} />`);
      case 'shortcuts':
        desk.add('Icon');
        link = true;
        need('PARTS');
        return panel(
          '"Go to"',
          'Every part of the app',
          `<ul className="grid gap-2">\n{PARTS.map((part) => (\n<li key={part.to}>\n<Link to={part.to} className="flex items-center gap-3 rounded-xl bg-surface-2 px-4 py-3 text-sm font-medium text-ink transition hover:bg-line">\n<Icon name={part.icon} className="size-4 text-muted" />\n<span className="min-w-0 flex-1 truncate">{part.label}</span>\n<Icon name="chevron-right" className="size-4 text-muted" />\n</Link>\n</li>\n))}\n</ul>`,
        );
      case 'notice':
        link = true;
        if (!parts.length) return `<section className="rounded-card bg-accent-soft p-5 text-accent-text">\n<p className="font-display text-lg">Start here</p>\n<p className="mt-1 text-sm opacity-80">Add the first entry and this page fills in.</p>\n</section>`;
        need('PARTS');
        return `<section className="rounded-card bg-accent-soft p-5 text-accent-text">\n<p className="font-display text-lg">Start with ${own[lead]!.label}</p>\n<p className="mt-1 text-sm opacity-80">Add the first entry and this page fills in.</p>\n<Link to={PARTS[${lead}]!.to} className="${LINK_BUTTON} mt-4">Open ${own[lead]!.label}</Link>\n</section>`;
      case 'latest':
        empty = true;
        return panel('"Latest"', 'The newest entries first', `<EmptyState title="Nothing yet" text="New entries show here as they are added." />`);
    }
  };

  const cell = (s: RecipeSlot | RecipeSlot[], wide: boolean, side = false) => {
    const stack = [s].flat();
    return stack.length > 1 ? `<div className="grid min-w-0 gap-4">\n${stack.map((x) => slot(x, false, side)).join('\n')}\n</div>` : `<div className="grid min-w-0">\n${slot(stack[0]!, wide, side)}\n</div>`;
  };
  const rows = recipe.rows.map((row) => `<div className="${`grid gap-4 ${cols(row.cols)}`.trim()}">\n${row.slots.map((s) => cell(s, row.slots.length === 1 && !recipe.side?.length)).join('\n')}\n</div>`);
  const side = recipe.side?.length ? `<aside className="grid min-w-0 content-start gap-4">\n${recipe.side.map((s) => cell(s, false, true)).join('\n')}\n</aside>` : '';

  let top: string;
  if (recipe.top === 'band') {
    use('HeaderBand');
    need('PARTS');
    link = true;
    // Its figures only when no row of figure tiles comes straight under it (the same figures twice otherwise).
    const tilesNext = recipe.rows[0]?.slots.some((s) => [s].flat().some((x) => x === 'tiles' || x === 'tiles-chart'));
    top = `<HeaderBand title={greeting()} sub={site.description}${tilesNext ? '' : ` figures={PARTS.slice(0, 3).map((part) => ({ label: part.label, value: part.value }))}`}${parts.length ? ` actions={<Link to={PARTS[${lead}]!.to} className="inline-flex rounded-full bg-surface px-4 py-2 text-sm font-semibold text-ink">Open ${own[lead]!.label}</Link>}` : ''} />`;
  } else {
    top = `<PageHead title=${recipe.top === 'greeting' ? '{greeting()}' : '"Overview"'} sub={site.description} />`;
  }
  const greets = recipe.top !== 'title';
  if (recipe.top === 'band') desk.delete('PageHead');

  // The page's data: only what its parts read, each starting empty, named where the Starter note says to fill it.
  if (data.has('TRENDS')) need('MONTHS');
  if (data.has('WEEK')) need('WEEKDAYS');
  if (data.has('DAILY')) need('DAYS');
  if (data.has('SPLIT')) need('PARTS');
  const decl: [string, string][] = [
    ['PARTS', `const PARTS = ${JSON.stringify(parts.map((p) => ({ ...p, value: '0' })), null, 2).replace(/"icon": "(\w+)"/g, '"icon": "$1" as const')};`],
    ['HERO', `const HERO = { label: ${JSON.stringify(heroLabel)}, value: '0' };`],
    ['MONTHS', `const MONTHS = lastMonths(12);`],
    ['TRENDS', `const TRENDS: number[][] = Array.from({ length: ${Math.max(1, parts.length)} }, () => MONTHS.map(() => 0));`],
    ['WEEKDAYS', `const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];`],
    ['WEEK', `const WEEK: number[] = WEEKDAYS.map(() => 0);`],
    ['DAYS', `const DAYS = lastDays(14);`],
    ['DAILY', `const DAILY: number[] = DAYS.map(() => 0);`],
    ['SPLIT', `const SPLIT = PARTS.map((part) => ({ name: part.label, value: 0 }));`],
    ['GOAL', `const GOAL = 0;`],
    ['TARGET', `const TARGET = 0;`],
    ['LATEST', `const LATEST: Record<string, string>[] = [];`],
    ['PEOPLE', `const PEOPLE: { name: string; sub?: string; value?: string; status?: string }[] = [];`],
    ['TOP', `const TOP: { name: string; value: number; note?: string }[] = [];`],
    ['TASKS', `const TASKS: { id: string; text: string; done: boolean }[] = [];`],
    ['MARKED', `const MARKED: number[] = [];`],
  ];
  const fill: Record<string, string> = {
    PARTS: 'each part its figure (value)',
    HERO: 'HERO the main figure this month',
    TRENDS: 'TRENDS each part month by month (in PARTS order)',
    WEEK: 'WEEK day by day this week',
    DAILY: 'DAILY the last 14 days',
    SPLIT: 'SPLIT each part\'s share',
    GOAL: 'GOAL the share of the month\'s goal done (0 to 100)',
    TARGET: 'TARGET the line to reach',
    LATEST: 'LATEST the newest entries (name, what, date, status, amount)',
    PEOPLE: 'PEOPLE the newest people',
    TOP: 'TOP the leading entries',
    TASKS: 'TASKS what is to do',
    MARKED: 'MARKED the days of this month with entries',
  };
  const helpers = [
    data.has('MONTHS') ? `function lastMonths(n: number): string[] {\n  const now = new Date();\n  return Array.from({ length: n }, (_, i) => new Date(now.getFullYear(), now.getMonth() - n + 1 + i, 1).toLocaleString(undefined, { month: 'short' }));\n}` : '',
    data.has('DAYS') ? `function lastDays(n: number): string[] {\n  const now = new Date();\n  return Array.from({ length: n }, (_, i) => String(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n + 1 + i).getDate()));\n}` : '',
    greets ? `function greeting(): string {\n  const hour = new Date().getHours();\n  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';\n}` : '',
  ].filter(Boolean);

  const imports = [
    state ? `import { useState } from 'react';` : '',
    link ? `import { Link } from 'react-router';` : '',
    empty ? `import { EmptyState } from '../components/ui';` : '',
    widgets.size ? `import { ${[...widgets].sort().join(', ')} } from '../components/widgets';` : '',
    desk.size ? `import { ${[...desk].sort().join(', ')} } from '../components/desk';` : '',
    `import { site } from '../data/site';`,
  ].filter(Boolean);

  const body = side ? `<div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">\n<div className="grid min-w-0 content-start gap-4">\n${rows.join('\n')}\n</div>\n${side}\n</div>` : rows.join('\n');
  const hooks = state ? `  const [tasks, setTasks] = useState(TASKS);\n  const toggle = (id: string) => setTasks((all) => all.map((task) => (task.id === id ? { ...task, done: !task.done } : task)));\n` : '';

  return `${imports.join('\n')}

/**
 * The first screen, laid out as the ${design} design is: ${recipeShape(recipe)}.
 * Starter: every figure starts at zero and every chart says "No figures yet". Fill them from the app's data (each kind's
 * list in src/lib/, read with useRecords): ${decl.filter(([k]) => data.has(k) && fill[k]).map(([k]) => fill[k]).join('; ')}. Keep the arrangement and the parts; change what they show.
 */
${decl.filter(([k]) => data.has(k)).map(([, d]) => d).join('\n')}

${helpers.join('\n\n')}

export function Home() {
${hooks}  return (
    <>
${indent(`${top}\n${body}`, 3)}
    </>
  );
}
`;
}

/** Indents the page's JSX (written one element a line) by its nesting, so the file reads as hand-written code. */
function indent(jsx: string, base: number): string {
  let depth = base;
  return jsx
    .split('\n')
    .map((raw) => {
      const line = raw.trim();
      if (/^(<\/|\)|\})/.test(line)) depth--;
      const out = '  '.repeat(Math.max(0, depth)) + line;
      if (line.endsWith('(') || (line.startsWith('<') && line.endsWith('>') && !line.endsWith('/>') && !line.includes('</'))) depth++;
      return out;
    })
    .join('\n');
}
