/**
 * Dashboard parts, written into every app whose design was composed (src/components/widgets.tsx), from the dashboards
 * in the second set of references (Beyond's gradient tiles and donut, Cudling's dark sidebar and forecast line,
 * Voltex's and Lumio's device toggles and dials, Ameta's analytics): drawn in SVG and CSS on the app's own tokens, so
 * each app's family restyles them. Each takes its data as props; nothing is fetched here.
 */
export const APP_WIDGETS_TSX = String.raw`import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router';

// The kit's figure parts, from here too: "import { MiniBars } from '../components/widgets'" failed a build (21 Nov).
export { Badge, Button, Card, ConfirmDialog, EmptyState, Icon, Input, MiniBars, Pill, Select, StatCard } from './ui';

/**
 * This app's dashboard parts: tiles, charts and dials drawn on its own tokens. Give them the app's real figures; the
 * series colours are chart-1 to chart-5 from src/index.css, in order.
 */

const SERIES = ['var(--color-chart-1)', 'var(--color-chart-2)', 'var(--color-chart-3)', 'var(--color-chart-4)', 'var(--color-chart-5)'];

/**
 * A key figure on a calm card: its label, the figure in ink, a note, and a faint trend in the accent. Every tile the
 * same, so a row of them reads as one thing (14 Nov: four tiles in four deepened colours looked pasted together).
 * \`tone\` is kept for older pages and changes nothing; \`icon\` sits in a soft accent chip.
 */
export function KpiTile({ label, value, note, trend, icon, className }: { label: ReactNode; value: ReactNode; note?: ReactNode; tone?: number | string; iconTone?: string; trend?: number[]; icon?: ReactNode; className?: string; [extra: string]: unknown }) {
  return (
    <div className={'kpi relative min-w-0 overflow-hidden rounded-card border border-line bg-surface p-5 shadow-card ' + (className ?? '')}>
      <span className="kpi-icon mb-4 grid size-9 place-items-center rounded-xl bg-accent-soft text-accent-text" aria-hidden="true">
        {icon ?? (
          <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19V9m6 10V5m6 14v-7m4 7H3" /></svg>
        )}
      </span>
      <p className="kpi-label text-sm text-muted">{label}</p>
      <p className="kpi-value mt-1 font-display text-3xl tabular-nums lining-nums text-ink">{value}</p>
      {note && <p className="kpi-note mt-1 text-xs text-muted">{note}</p>}
      {trend && trend.length > 1 && <Wave values={trend} className="pointer-events-none absolute inset-x-0 bottom-0 h-12 w-full text-accent opacity-[0.08]" />}
    </div>
  );
}

/** A filled wave of a series, edge to edge: the background of a tile, or a small chart on its own. */
export function Wave({ values, className }: { values: number[]; className?: string }) {
  const top = Math.max(...values, 1);
  const step = 100 / Math.max(1, values.length - 1);
  const points = values.map((v, i) => [i * step, 40 - (v / top) * 34] as const);
  const line = points.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)).join(' ');
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" className={className} aria-hidden="true">
      <path d={line + ' L100 40 L0 40 Z'} fill="currentColor" />
    </svg>
  );
}

/** A line chart of one or two series over the same labels, with the area under the first one filled. */
export function AreaChart({ labels, series, height = 180 }: { labels: string[]; series: { name: string; values: number[] }[]; height?: number }) {
  const all = series.flatMap((s) => s.values);
  const top = Math.max(...all, 1);
  // Across the points, not the labels: twelve months under six labels ran off the card.
  const points = Math.max(1, ...series.map((s) => s.values.length));
  const x = (i: number) => (i / Math.max(1, points - 1)) * 100;
  const y = (v: number) => 92 - (v / top) * 82;
  const path = (values: number[]) => values.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(2) + ' ' + y(v).toFixed(2)).join(' ');
  return (
    <figure className="m-0">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ height }} className="w-full" role="img" aria-label={series.map((s) => s.name).join(' and ') + ', by ' + labels.join(', ')}>
        {[25, 50, 75].map((g) => (
          <line key={g} x1="0" x2="100" y1={g} y2={g} stroke="var(--color-line)" strokeWidth="0.4" vectorEffect="non-scaling-stroke" />
        ))}
        {/* A solid, faint fill: the owner's rule is solid colours only, never a gradient on a chart (15 Nov). */}
        {series[0] && <path d={path(series[0].values) + ' L100 100 L0 100 Z'} fill="var(--color-chart-1)" fillOpacity="0.1" />}
        {series.map((s, i) => (
          <path key={s.name} d={path(s.values)} fill="none" stroke={SERIES[i % SERIES.length]} strokeWidth="2" strokeDasharray={i ? '4 4' : undefined} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        ))}
      </svg>
      <figcaption className="mt-2 flex justify-between text-xs text-muted">
        {labels.map((l, i) => (
          <span key={l + i}>{l}</span>
        ))}
      </figcaption>
    </figure>
  );
}

/** A ring of parts of a whole, the total in its middle, and the parts named beside it with their counts. */
export function Donut({ parts, total, label }: { parts: { name: string; value: number }[]; total?: string; label: string }) {
  const sum = parts.reduce((n, p) => n + p.value, 0) || 1;
  const r = 15.9155;
  let offset = 25;
  return (
    <div className="flex flex-wrap items-center gap-6">
      <svg viewBox="0 0 42 42" className="h-36 w-36 -rotate-0" role="img" aria-label={label + ': ' + parts.map((p) => p.name + ' ' + p.value).join(', ')}>
        <circle cx="21" cy="21" r={r} fill="none" stroke="var(--color-surface-2)" strokeWidth="5" />
        {parts.map((p, i) => {
          const share = (p.value / sum) * 100;
          const ring = <circle key={p.name} cx="21" cy="21" r={r} fill="none" stroke={SERIES[i % SERIES.length]} strokeWidth="5" strokeDasharray={share + ' ' + (100 - share)} strokeDashoffset={offset} />;
          offset -= share;
          return ring;
        })}
        <text x="21" y="21" textAnchor="middle" dominantBaseline="central" className="fill-ink font-display" style={{ fontSize: 7 }}>
          {total ?? String(sum)}
        </text>
      </svg>
      <ul className="grid gap-2 text-sm">
        {parts.map((p, i) => (
          <li key={p.name} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: SERIES[i % SERIES.length] }} />
            <span className="text-ink">{p.name}</span>
            <span className="ml-auto pl-6 tabular-nums text-muted">{p.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A dial with ticks (a thermostat, a progress, a score): the value in its middle, the part reached in the accent. */
export function Gauge({ value, min = 0, max = 100, unit = '', label }: { value: number; min?: number; max?: number; unit?: string; label: string }) {
  const ticks = 40;
  const reached = Math.round(((Math.min(max, Math.max(min, value)) - min) / Math.max(1, max - min)) * ticks);
  return (
    <figure className="m-0 grid place-items-center">
      <svg viewBox="0 0 120 70" className="w-full max-w-[220px]" role="img" aria-label={label + ': ' + value + unit}>
        {Array.from({ length: ticks + 1 }, (_, i) => {
          const angle = Math.PI - (i / ticks) * Math.PI;
          const long = i % 5 === 0;
          const r1 = long ? 44 : 47;
          return (
            <line
              key={i}
              x1={60 + r1 * Math.cos(angle)}
              y1={62 - r1 * Math.sin(angle)}
              x2={60 + 53 * Math.cos(angle)}
              y2={62 - 53 * Math.sin(angle)}
              stroke={i <= reached ? 'var(--color-accent)' : 'var(--color-line-strong)'}
              strokeWidth={long ? 1.6 : 1}
              strokeLinecap="round"
            />
          );
        })}
        <text x="60" y="54" textAnchor="middle" className="fill-ink font-display" style={{ fontSize: 18 }}>
          {value}
          {unit}
        </text>
      </svg>
      <figcaption className="text-xs text-muted">{label}</figcaption>
    </figure>
  );
}

/** A thing that is on or off (a device, a setting, a reminder), with a word on it and its switch. */
export function ToggleRow({ title, note, on, onChange, icon }: { title: string; note?: string; on: boolean; onChange: (on: boolean) => void; icon?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-card border border-card-line bg-surface px-4 py-3">
      {icon && <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface-2 text-ink">{icon}</span>}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-ink">{title}</p>
        {note && <p className="truncate text-xs text-muted">{note}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={title}
        onClick={() => onChange(!on)}
        className={'relative h-6 w-11 shrink-0 rounded-full transition ' + (on ? 'bg-accent' : 'bg-surface-2')}
      >
        <span aria-hidden="true" className={'absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow transition-transform ' + (on ? 'translate-x-5' : 'translate-x-0')} />
      </button>
    </div>
  );
}

/** A month to look at: today marked, days with something on them dotted. */
export function MiniCalendar({ month = new Date(), marked = [] }: { month?: Date; marked?: number[] }) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const today = new Date();
  const isToday = (d: number) => today.getFullYear() === month.getFullYear() && today.getMonth() === month.getMonth() && today.getDate() === d;
  return (
    <div>
      <p className="font-semibold text-ink">{first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</p>
      <div className="mt-3 grid grid-cols-7 gap-1 text-center text-xs">
        {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => (
          <span key={d} className="py-1 text-muted">
            {d}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={'lead' + i} />
        ))}
        {Array.from({ length: days }, (_, i) => i + 1).map((d) => (
          <span key={d} className={'relative grid h-8 place-items-center rounded-lg ' + (isToday(d) ? 'bg-accent font-semibold text-on-accent' : 'text-ink')}>
            {d}
            {marked.includes(d) && !isToday(d) && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-accent" />}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Things to do: ticked off with a click, done ones struck through. */
export function TaskList({ items, onToggle }: { items: { id: string; text: string; done: boolean }[]; onToggle: (id: string) => void }) {
  return (
    <ul className="grid gap-2">
      {items.map((t) => (
        <li key={t.id}>
          <label className="flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2 hover:bg-surface-2">
            <input type="checkbox" checked={t.done} onChange={() => onToggle(t.id)} className="mt-0.5 h-4 w-4 accent-accent" />
            <span className={'text-sm ' + (t.done ? 'text-muted line-through' : 'text-ink')}>{t.text}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}

/** A row of people or things ranked, each with its count and a bar of its share. */
export function RankedList({ items }: { items: { name: string; value: number; note?: string }[] }) {
  const top = Math.max(...items.map((i) => i.value), 1);
  // Bars only when they compare something: all the same, each would be full and say nothing (a tuition app's reminders,
  // 28 Nov: five full bars beside five names).
  const ranked = new Set(items.map((i) => i.value)).size > 1;
  return (
    <ol className="grid gap-3">
      {items.map((item, i) => (
        <li key={item.name} className="grid grid-cols-[1.5rem_1fr_auto] items-center gap-3">
          <span className="text-sm text-muted">{i + 1}.</span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink">{item.name}</p>
            {ranked && (
              <div className="mt-1 h-1.5 rounded-full bg-surface-2">
                <div className="h-1.5 rounded-full bg-accent" style={{ width: Math.max(4, (item.value / top) * 100) + '%' }} />
              </div>
            )}
          </div>
          <span className="text-sm tabular-nums text-muted">{item.note ?? item.value}</span>
        </li>
      ))}
    </ol>
  );
}

/** The signed-in frame: a sidebar of the app's sections (a row on phones), its title bar, and the page. */
export function DashboardShell({ brand, nav, title, actions, children }: { brand?: string; nav?: { to: string; label: string; icon?: ReactNode }[]; title: string; actions?: ReactNode; children: ReactNode }) {
  // Inside AppShell, which has the sections already: the page alone.
  if (!nav?.length) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-3xl tracking-tight text-ink">{title}</h1>
          {actions}
        </div>
        <div className="mt-6">{children}</div>
      </div>
    );
  }
  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 md:grid-cols-[220px_1fr] md:px-6">
      <aside className="look-band rounded-card p-4 md:sticky md:top-6 md:self-start">
        <p className="px-2 font-display text-lg">{brand}</p>
        <nav aria-label="Sections" className="mt-4 flex gap-1 overflow-x-auto md:mt-8 md:flex-col">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end
              className={({ isActive }) => 'flex items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2 text-sm transition ' + (isActive ? 'bg-accent font-semibold text-on-accent' : 'look-quiet hover:opacity-100')}
            >
              {item.icon}
              {item.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-3xl tracking-tight text-ink">{title}</h1>
          {actions}
        </div>
        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}

/**
 * The signed-in app's frame: a full-height side panel in the look's band (the name, each section, the account and
 * sign out) with the page beside it; on a phone, a bar on top with the sections as tabs. The landing page, sign-in
 * and sign-up keep the site's own header and footer.
 */
export function AppShell({ brand, sections, account, onSignOut, children }: { brand: string; sections: { to: string; label: string }[]; account?: string; onSignOut?: () => void; children: ReactNode }) {
  const initial = (account || brand).trim().charAt(0).toUpperCase();
  return (
    <div className="min-h-svh md:grid md:grid-cols-[252px_minmax(0,1fr)]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-ink focus:px-4 focus:py-2 focus:text-paper">
        Skip to content
      </a>
      <aside className="look-band look-app-side">
        <div className="flex items-center justify-between gap-3">
          <Link to="/" className="font-display text-lg font-semibold">
            {brand}
          </Link>
          {onSignOut && (
            <button type="button" onClick={onSignOut} className="look-quiet text-sm md:hidden">
              Sign out
            </button>
          )}
        </div>
        <nav aria-label="Sections" className="look-app-nav">
          {sections.map((section) => (
            <NavLink key={section.to} to={section.to}>
              <span aria-hidden="true" className="look-app-dot" />
              {section.label}
            </NavLink>
          ))}
        </nav>
        <div className="look-app-foot">
          {account && (
            <p className="flex min-w-0 items-center gap-3">
              <span aria-hidden="true" className="look-app-avatar">
                {initial}
              </span>
              <span className="min-w-0 truncate text-sm">{account}</span>
            </p>
          )}
          <Link to="/" className="look-quiet text-sm">
            The home page
          </Link>
          {onSignOut && (
            <button type="button" onClick={onSignOut} className="look-btn look-quiet-btn w-full">
              Sign out
            </button>
          )}
        </div>
      </aside>
      <main id="main" className="min-w-0">
        {children}
      </main>
    </div>
  );
}

/** A drawing of a dashboard for a landing page's hero: a sidebar, four figures, a forecast and a list. Not data. */
export function DashboardPreview({ brand, figures, lines, list, menu = ['Home', 'Insights', 'Reports', 'Settings'], chart = 'Over the year' }: { brand: string; figures: readonly { label: string; value: string; delta: string }[]; lines: number[][]; list: readonly string[]; menu?: readonly string[]; chart?: string }) {
  return (
    <div className="grid min-h-[340px] grid-cols-[150px_1fr] gap-3 rounded-card bg-paper p-3 text-left text-ink max-sm:grid-cols-1">
      <div className="rounded-xl bg-surface-2 p-3 max-sm:hidden">
        <p className="font-display text-sm font-semibold">{brand}</p>
        {menu.map((s, i) => (
          <p key={s} className={'mt-2 rounded-lg px-2 py-1.5 text-xs ' + (i === 0 ? 'bg-accent text-on-accent' : 'text-muted')}>
            {s}
          </p>
        ))}
      </div>
      <div className="grid content-start gap-3">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {figures.map((f) => (
            <div key={f.label} className="rounded-xl border border-line p-3">
              <p className="text-[11px] text-muted">{f.label}</p>
              <p className="mt-1 font-display text-lg tabular-nums">{f.value}</p>
              <p className={'text-[11px] ' + (f.delta.startsWith('-') ? 'text-danger' : 'text-success')}>{f.delta}</p>
            </div>
          ))}
        </div>
        <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr]">
          <div className="rounded-xl border border-line p-3">
            <p className="flex items-center justify-between gap-2 text-xs font-semibold">
              {chart}
              <em className="text-[10px] font-normal not-italic uppercase tracking-[0.08em] text-muted">Preview</em>
            </p>
            <AreaChart labels={['Jan', 'Mar', 'May', 'Jul', 'Sep', 'Nov']} series={lines.map((values, i) => ({ name: i ? 'Expected' : 'Actual', values }))} height={110} />
          </div>
          <div className="rounded-xl border border-line p-3">
            <p className="text-xs font-semibold">Latest</p>
            <ul className="mt-2 grid gap-2">
              {list.map((item, i) => (
                <li key={item} className="flex items-center gap-2 text-xs">
                  <span className="h-2 w-2 rounded-full" style={{ background: SERIES[i % SERIES.length] }} />
                  <span className="truncate">{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
`;
