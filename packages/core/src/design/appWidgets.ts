/**
 * Dashboard parts, written into every app whose design was composed (src/components/widgets.tsx), from the dashboards
 * in the second set of references (Beyond's gradient tiles and donut, Cudling's dark sidebar and forecast line,
 * Voltex's and Lumio's device toggles and dials, Ameta's analytics): drawn in SVG and CSS on the app's own tokens, so
 * each app's family restyles them. Each takes its data as props; nothing is fetched here.
 */
export const APP_WIDGETS_TSX = String.raw`import { useEffect, useId, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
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

/** A short figure for a chart's labels: 1200 as 1.2k, 3400000 as 3.4M. */
export function short(v: number): string {
  const a = Math.abs(v);
  const cut = (n: number) => n.toFixed(1).replace(/\.0$/, '');
  return a >= 1e6 ? cut(v / 1e6) + 'M' : a >= 1e3 ? cut(v / 1e3) + 'k' : String(Math.round(v * 100) / 100);
}

/** The width a chart has to draw in, followed as the card resizes (so lines, dots and stripes are never stretched). */
function useWidth(fallback = 600): [(el: HTMLDivElement | null) => void, number] {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!node) return;
    setWidth(Math.round(node.getBoundingClientRect().width));
    const watch = new ResizeObserver((entries) => setWidth(Math.round(entries[0]!.contentRect.width)));
    watch.observe(node);
    return () => watch.disconnect();
  }, [node]);
  return [setNode, width || fallback];
}

/**
 * A chart with no figures yet draws its own shape faintly (these heights, in the text colour), never a made-up figure:
 * a new app's first screen then shows the design's bars, dots and lines from the start, with "No figures yet" over them.
 */
const GHOST = [34, 52, 44, 63, 55, 72, 61, 80, 68, 58, 76, 66];
const GHOST_INK = 'color-mix(in srgb, currentColor 16%, transparent)';
const GHOST_FILL = 'color-mix(in srgb, currentColor 6%, transparent)';
const ghostOf = (n: number) => Array.from({ length: n }, (_, i) => GHOST[i % GHOST.length]!);
function NoFigures() {
  return (
    <span className="pointer-events-none absolute inset-0 grid place-items-center">
      <span className="rounded-full bg-surface px-3 py-1 text-xs font-medium text-muted shadow-sm">No figures yet</span>
    </span>
  );
}

/** An id for an SVG pattern, safe inside url(#…). */
const usePatternId = () => 'p' + useId().replace(/[^a-zA-Z0-9]/g, '');

/** A line through points, straight or smooth (a curve through every point, never past it by much). */
function linePath(points: [number, number][], smooth: boolean): string {
  const f = (n: number) => n.toFixed(1);
  if (points.length < 3 || !smooth) return points.map(([x, y], i) => (i ? 'L' : 'M') + f(x) + ' ' + f(y)).join(' ');
  let d = 'M' + f(points[0]![0]) + ' ' + f(points[0]![1]);
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[i + 2] ?? p2;
    d += ' C' + [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]].map(f).join(' ');
  }
  return d;
}

/** Diagonal stripes in a colour, for a hatched area or bar: lines, never a gradient (the owner's rule). */
function Stripes({ id, color }: { id: string; color: string }) {
  return (
    <pattern id={id} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="7" height="7" fill={color} fillOpacity="0.08" />
      <rect width="2.4" height="7" fill={color} fillOpacity="0.55" />
    </pattern>
  );
}

/**
 * A line chart of one or more series over the same labels, the area under the first one filled (softly, hatched or
 * not at all), as most of the reference dashboards draw their main chart. Optional: smooth curves, a dashed target,
 * a marked point (a dashed line down, a dot on each series and the first one's value in a pill), and each line's last
 * value in a pill at its end.
 */
export function AreaChart({ labels, series, height = 180, curve = false, fill = 'soft', target, marker, ends = false, format = short }: { labels: string[]; series: { name: string; values: number[] }[]; height?: number; curve?: boolean; fill?: 'soft' | 'hatched' | 'none'; target?: number; marker?: number; ends?: boolean; format?: (v: number) => string }) {
  const [ref, width] = useWidth();
  const pattern = usePatternId();
  const all = series.flatMap((s) => s.values);
  const top = Math.max(...all, target ?? 0, 1) * 1.08;
  // Across the points, not the labels: twelve months under six labels ran off the card.
  const count = Math.max(2, ...series.map((s) => s.values.length));
  const right = ends ? 56 : 4;
  const x = (i: number) => 4 + (i / (count - 1)) * (width - 4 - right);
  const y = (v: number) => height - 6 - (v / top) * (height - 18);
  const pointsOf = (values: number[]) => values.map((v, i) => [x(i), y(v)] as [number, number]);
  const empty = !all.some((v) => v);
  const first = series[0];
  return (
    <figure className="m-0">
      <div ref={ref} className="relative" style={{ height }}>
        <svg width={width} height={height} className="block overflow-visible" role="img" aria-label={series.map((s) => s.name).join(' and ') + ', by ' + labels.join(', ')}>
          <defs>
            <Stripes id={pattern} color="var(--color-chart-1)" />
          </defs>
          {[0.25, 0.5, 0.75].map((g) => (
            <line key={g} x1="0" x2={width} y1={height * g} y2={height * g} stroke="var(--color-line)" strokeDasharray="3 5" />
          ))}
          {/* Solid, faint or hatched: the owner's rule is solid colours only, never a gradient on a chart (15 Nov). */}
          {first && fill !== 'none' && !empty && (
            <path d={linePath(pointsOf(first.values), curve) + ' L' + x(first.values.length - 1) + ' ' + height + ' L' + x(0) + ' ' + height + ' Z'} fill={fill === 'hatched' ? 'url(#' + pattern + ')' : 'var(--color-chart-1)'} fillOpacity={fill === 'hatched' ? 1 : 0.1} />
          )}
          {target !== undefined && <line x1="0" x2={width - right} y1={y(target)} y2={y(target)} stroke="var(--color-ink)" strokeOpacity="0.45" strokeDasharray="5 5" />}
          {marker !== undefined && <line x1={x(marker)} x2={x(marker)} y1="0" y2={height} stroke="var(--color-ink)" strokeOpacity="0.35" strokeDasharray="3 4" />}
          {empty && (
            <>
              <path d={linePath(pointsOf(ghostOf(count).map((g) => (g / 100) * top * 0.85)), true) + ' L' + x(count - 1) + ' ' + height + ' L' + x(0) + ' ' + height + ' Z'} style={{ fill: GHOST_FILL }} />
              <path d={linePath(pointsOf(ghostOf(count).map((g) => (g / 100) * top * 0.85)), true)} fill="none" style={{ stroke: GHOST_INK }} strokeWidth="2.2" strokeLinecap="round" />
            </>
          )}
          {!empty &&
            series.map((s, i) => (
              <path key={s.name} d={linePath(pointsOf(s.values), curve)} fill="none" stroke={SERIES[i % SERIES.length]} strokeWidth="2.2" strokeDasharray={i && !ends ? '5 5' : undefined} strokeLinejoin="round" strokeLinecap="round" />
            ))}
          {marker !== undefined && !empty &&
            series.map((s, i) => s.values[marker] !== undefined && <circle key={s.name} cx={x(marker)} cy={y(s.values[marker]!)} r="4.5" fill="var(--color-surface)" stroke={SERIES[i % SERIES.length]} strokeWidth="2.2" />)}
        </svg>
        {marker !== undefined && !empty && first?.values[marker] !== undefined && (
          <span className="absolute -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-full bg-ink px-2 py-0.5 text-[11px] font-semibold tabular-nums text-paper" style={{ left: x(marker), top: y(first.values[marker]!) - 10 }}>
            {format(first.values[marker]!)}
          </span>
        )}
        {ends &&
          !empty &&
          series.map((s, i) =>
            s.values.length ? (
              <span key={s.name} className="absolute right-0 -translate-y-1/2 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums text-ink" style={{ top: y(s.values[s.values.length - 1]!), background: 'color-mix(in srgb, ' + SERIES[i % SERIES.length] + ' 26%, var(--color-surface))' }}>
                {format(s.values[s.values.length - 1]!)}
              </span>
            ) : null,
          )}
        {target !== undefined && (
          <span className="absolute left-0 -translate-y-full pb-0.5 text-[11px] text-muted" style={{ top: y(target) }}>
            Target {format(target)}
          </span>
        )}
        {empty && <NoFigures />}
      </div>
      <figcaption className="mt-2 flex justify-between text-xs text-muted">
        {labels.map((l, i) => (
          <span key={l + i} className={marker === i ? 'font-semibold text-ink' : undefined}>
            {l}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

/** A ring of parts of a whole, the total in its middle, and the parts named beside it with their counts. */
export function Donut({ parts, total, label }: { parts: { name: string; value: number }[]; total?: string; label: string }) {
  const real = parts.reduce((n, p) => n + p.value, 0);
  const sum = real || 1;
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
          {total ?? String(real)}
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

/** A point on a half circle round (60, 62): 0 is the left end, 1 the right. */
function onDial(share: number, r: number): [number, number] {
  const angle = Math.PI - share * Math.PI;
  return [60 + r * Math.cos(angle), 62 - r * Math.sin(angle)];
}

/** An arc of the half circle from one share to another. */
function dialArc(from: number, to: number, r: number): string {
  const [x1, y1] = onDial(from, r);
  const [x2, y2] = onDial(to, r);
  return 'M' + x1.toFixed(2) + ' ' + y1.toFixed(2) + ' A' + r + ' ' + r + ' 0 0 1 ' + x2.toFixed(2) + ' ' + y2.toFixed(2);
}

/**
 * A dial (a thermostat, a progress, a score): the value in its middle, the part reached in the accent. As ticks (the
 * default), a smooth arc with a dot at its end, or a row of rounded segments with gaps, as the reference designs draw it.
 */
export function Gauge({ value, min = 0, max = 100, unit = '', label, variant = 'ticks', segments = 5 }: { value: number; min?: number; max?: number; unit?: string; label: string; variant?: 'ticks' | 'arc' | 'segments'; segments?: number }) {
  const share = (Math.min(max, Math.max(min, value)) - min) / Math.max(1, max - min);
  if (variant !== 'ticks') {
    const gap = 0.025;
    const [dx, dy] = onDial(share, 50);
    return (
      <figure className="m-0 grid place-items-center">
        <svg viewBox="0 0 120 70" className="w-full max-w-[220px]" role="img" aria-label={label + ': ' + value + unit}>
          {variant === 'arc' ? (
            <>
              <path d={dialArc(0, 1, 50)} fill="none" stroke="var(--color-surface-2)" strokeWidth="9" strokeLinecap="round" />
              {share > 0 && <path d={dialArc(0, Math.max(share, 0.001), 50)} fill="none" stroke="var(--color-accent)" strokeWidth="9" strokeLinecap="round" />}
              <circle cx={dx} cy={dy} r="6.5" fill="var(--color-surface)" stroke="var(--color-accent)" strokeWidth="3" />
            </>
          ) : (
            <>
              {Array.from({ length: segments }, (_, i) => {
                const from = i / segments + (i ? gap : 0);
                const to = (i + 1) / segments - (i < segments - 1 ? gap : 0);
                const lit = share > i / segments;
                return <path key={i} d={dialArc(from, to, 50)} fill="none" stroke={lit ? 'var(--color-accent)' : 'var(--color-surface-2)'} strokeWidth="11" strokeLinecap="round" />;
              })}
              <circle cx={dx} cy={dy} r="3.2" fill="var(--color-ink)" />
            </>
          )}
          <text x="60" y="56" textAnchor="middle" className="fill-ink font-display" style={{ fontSize: 18 }}>
            {value}
            {unit}
          </text>
        </svg>
        <figcaption className="text-xs text-muted">{label}</figcaption>
      </figure>
    );
  }
  const ticks = 40;
  const reached = Math.round(share * ticks);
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

/*
 * The parts most of the 93 reference designs are built from (docs/research/design_references/components.html, 15 Dec
 * 2026): bar charts (solid, soft with one picked, hatched, dot-matrix, thin), a hero figure with its chart, figure tiles
 * with a small chart, a share bar, an ask card, a header band, a table and a list of people. All on the app's tokens.
 */

/** Thin upright marks, for a share drawn as runs of ticks (a mask: the colour shows only through the marks). */
const TICK_MASK = "url('data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%225%22 height=%2210%22%3E%3Crect width=%221.6%22 height=%2210%22/%3E%3C/svg%3E')";
/** Diagonal stripes as a mask, for a hatched bar. */
const STRIPE_MASK = "url('data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%227%22 height=%227%22%3E%3Cpath d=%22M-1 8L8-1M-1 1L1-1M6 8L8 6%22 stroke=%22%23000%22 stroke-width=%222.2%22/%3E%3C/svg%3E')";
const masked = (color: string, mask: string): CSSProperties => ({ background: color, WebkitMaskImage: mask, maskImage: mask, WebkitMaskRepeat: 'repeat', maskRepeat: 'repeat' });
const tint = (color: string, amount: number) => 'color-mix(in srgb, ' + color + ' ' + amount + '%, transparent)';
/** The unlit part of dots, rings and empty bars: from the text colour, so it shows on light, dark and accent cards alike. */
const TRACK = 'color-mix(in srgb, currentColor 13%, transparent)';

/**
 * Columns over labels. solid: every bar in the series colour. soft: pale bars, the picked one (highlight) solid with
 * its value above. hatched: striped bars. dots: each column a stack of dots, as many as the value (a range can be
 * picked: those columns dark, the rest pale). thin: narrow rounded bars on a tight pitch. Optional dashed target.
 */
export function BarChart({ labels = [], values, variant = 'solid', highlight, range, target, height = 180, color = 'var(--color-chart-1)', format = short, label = 'Chart' }: { labels?: string[]; values: number[]; variant?: 'solid' | 'soft' | 'hatched' | 'dots' | 'thin'; highlight?: number; range?: [number, number]; target?: number; height?: number; color?: string; format?: (v: number) => string; label?: string }) {
  const top = Math.max(...values, target ?? 0, 1);
  const empty = !values.some((v) => v);
  const [box, width] = useWidth(values.length * 24);
  // Dots: as wide as a column allows (at most 16 px), small enough that at least five rows fit the height.
  const dot = Math.max(4, Math.min(16, Math.floor((width - 3 * (values.length - 1)) / Math.max(1, values.length)), Math.floor((height + 3) / 5) - 3));
  const rows = Math.max(3, Math.floor((height + 3) / (dot + 3)));
  // As many labels as fit whole (about 34 px each), the rest left out evenly: never "J…", "F…" under narrow bars.
  const every = Math.ceil(labels.length / Math.max(2, Math.min(12, Math.floor(width / 34))));
  const picked = (i: number) => (range ? i >= range[0] && i <= range[1] : highlight === undefined || i === highlight);
  const gap = variant === 'dots' ? 'gap-[3px]' : variant === 'thin' ? 'gap-1' : values.length > 16 ? 'gap-1' : 'gap-2';
  return (
    <figure className="m-0" role="img" aria-label={label + ': ' + values.map((v, i) => (labels[i] ? labels[i] + ' ' : '') + format(v)).join(', ')}>
      <div ref={box} className={'relative flex items-end ' + gap} style={{ height }}>
        {values.map((v, i) => {
          const pct = empty ? GHOST[i % GHOST.length]! : Math.max(2, (v / top) * 100);
          const lit = picked(i);
          return (
            <div key={i} className="relative flex h-full min-w-0 flex-1 flex-col items-center justify-end">
              {highlight === i && !empty && (
                <span className="absolute z-10 mb-1.5 whitespace-nowrap rounded-full bg-ink px-2 py-0.5 text-[11px] font-semibold tabular-nums text-paper" style={{ bottom: pct + '%' }}>
                  {format(v)}
                </span>
              )}
              {variant === 'dots' ? (
                <div className="flex flex-col items-center justify-end gap-[3px]">
                  {Array.from({ length: rows }, (_, r) => {
                    const on = rows - r <= Math.round(((empty ? pct : (v / top) * 100) / 100) * rows);
                    return <span key={r} className="block shrink-0 rounded-full" style={{ width: dot, height: dot, background: !on ? (empty ? GHOST_FILL : TRACK) : empty ? GHOST_INK : lit ? color : tint(color, 32) }} />;
                  })}
                </div>
              ) : variant === 'hatched' ? (
                <div className="relative w-full max-w-14 overflow-hidden rounded-t-[10px]" style={{ height: pct + '%', background: empty ? GHOST_FILL : tint(color, 14) }}>
                  <div className="absolute inset-0" style={masked(empty ? GHOST_INK : color, STRIPE_MASK)} />
                </div>
              ) : (
                <div
                  className={variant === 'thin' ? 'w-1.5 rounded-full' : 'w-full max-w-12 rounded-t-[8px]'}
                  style={{ height: pct + '%', background: empty ? TRACK : variant === 'solid' ? color : lit && highlight !== undefined ? color : tint(color, variant === 'thin' ? 38 : 24) }}
                />
              )}
            </div>
          );
        })}
        {target !== undefined && <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-ink/40" style={{ bottom: (target / top) * 100 + '%' }} />}
        {empty && height >= 80 && <NoFigures />}
      </div>
      {labels.length > 0 && (
        <figcaption className={'mt-2 flex text-[11px] text-muted ' + gap}>
          {labels.map((l, i) => (
            <span key={l + i} className={'flex min-w-0 flex-1 justify-center whitespace-nowrap ' + (highlight === i || (range && picked(i)) ? 'font-semibold text-ink' : '')}>
              {(labels.length - 1 - i) % every ? '' : l}
            </span>
          ))}
        </figcaption>
      )}
    </figure>
  );
}

/** A small smooth line with a soft area under it and a dot at its last point: the trend inside a figure card. */
export function SparkLine({ values, height = 56, color = 'var(--color-chart-1)', fill = true }: { values: number[]; height?: number; color?: string; fill?: boolean }) {
  const [ref, width] = useWidth(240);
  const top = Math.max(...values, 1);
  const low = Math.min(...values, 0);
  const x = (i: number) => 3 + (i / Math.max(1, values.length - 1)) * (width - 6);
  const y = (v: number) => height - 4 - ((v - low) / Math.max(1, top - low)) * (height - 10);
  const points = values.map((v, i) => [x(i), y(v)] as [number, number]);
  const last = points[points.length - 1];
  return (
    <div ref={ref} className="relative" style={{ height }}>
      {height >= 80 && !values.some((v) => v) && <NoFigures />}
      <svg width={width} height={height} className="block overflow-visible" aria-hidden="true">
        {values.some((v) => v) ? (
          <>
            {fill && <path d={linePath(points, true) + ' L' + x(values.length - 1) + ' ' + height + ' L' + x(0) + ' ' + height + ' Z'} fill={color} fillOpacity="0.12" />}
            <path d={linePath(points, true)} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" />
            {last && <circle cx={last[0]} cy={last[1]} r="3.5" fill={color} />}
          </>
        ) : (
          (() => {
            const ghost = ghostOf(Math.max(6, values.length)).map((g, i, all) => [3 + (i / (all.length - 1)) * (width - 6), height - 4 - (g / 100) * (height - 10)] as [number, number]);
            return (
              <>
                {fill && <path d={linePath(ghost, true) + ' L' + (width - 3) + ' ' + height + ' L3 ' + height + ' Z'} style={{ fill: GHOST_FILL }} />}
                <path d={linePath(ghost, true)} fill="none" style={{ stroke: GHOST_INK }} strokeWidth="2" strokeLinecap="round" />
              </>
            );
          })()
        )}
      </svg>
    </div>
  );
}

/** A row of rings, one a day or a period, each filled to its value; the picked one in ink. */
export function RingRow({ values, labels = [], max, highlight }: { values: number[]; labels?: string[]; max?: number; highlight?: number }) {
  const top = max ?? Math.max(...values, 1);
  return (
    <div className="flex justify-between gap-1">
      {values.map((v, i) => {
        const share = Math.min(1, v / top) * 100;
        return (
          <div key={i} className="grid min-w-0 flex-1 justify-items-center gap-1">
            <svg viewBox="0 0 36 36" className="aspect-square w-full max-w-9" role="img" aria-label={(labels[i] ?? '') + ' ' + Math.round(share) + '%'}>
              <circle cx="18" cy="18" r="14" fill="none" style={{ stroke: TRACK }} strokeWidth="3.5" />
              {share > 0 && <circle cx="18" cy="18" r="14" fill="none" stroke={highlight === i ? 'var(--color-ink)' : 'var(--color-chart-1)'} strokeWidth="3.5" strokeLinecap="round" pathLength="100" strokeDasharray={share + ' 100'} transform="rotate(-90 18 18)" />}
            </svg>
            {labels[i] && <span className={'text-[10px] ' + (highlight === i ? 'font-semibold text-ink' : 'text-muted')}>{labels[i]}</span>}
          </div>
        );
      })}
    </div>
  );
}

/**
 * One whole split into its parts by share. solid: one bar of coloured segments with each share above it. ticks: each
 * part a run of thin marks. capsules: rounded segments with the share written inside. A legend of names under it.
 */
export function SegmentBar({ parts, variant = 'solid', legend = true, format = short }: { parts: { name: string; value: number }[]; variant?: 'solid' | 'ticks' | 'capsules'; legend?: boolean; format?: (v: number) => string }) {
  const sum = parts.reduce((n, p) => n + p.value, 0);
  const shown = sum ? parts.filter((p) => p.value > 0) : [];
  const share = (p: { value: number }) => (p.value / (sum || 1)) * 100;
  const colour = (p: { name: string }) => SERIES[parts.indexOf(p as { name: string; value: number }) % SERIES.length]!;
  return (
    <div className="grid gap-2">
      {variant === 'solid' && shown.length > 0 && (
        <div className="flex gap-1 text-[11px] tabular-nums text-muted">
          {shown.map((p) => (
            <span key={p.name} className="min-w-0 truncate" style={{ width: share(p) + '%' }}>
              {Math.round(share(p))}%
            </span>
          ))}
        </div>
      )}
      <div className={'flex w-full ' + (variant === 'ticks' ? 'h-9 gap-2' : variant === 'capsules' ? 'h-9 gap-1.5' : 'h-3 gap-1')} role="img" aria-label={parts.map((p) => p.name + ' ' + format(p.value)).join(', ')}>
        {shown.length === 0 && <span className="h-full w-full rounded-full bg-surface-2" />}
        {shown.map((p) =>
          variant === 'ticks' ? (
            <span key={p.name} className="h-full min-w-1" style={{ width: share(p) + '%', ...masked(colour(p), TICK_MASK) }} />
          ) : variant === 'capsules' ? (
            <span key={p.name} className="grid h-full min-w-8 place-items-center rounded-full text-xs font-semibold tabular-nums text-ink" style={{ width: share(p) + '%', background: 'color-mix(in srgb, ' + colour(p) + ' 30%, var(--color-surface))' }}>
              {Math.round(share(p))}%
            </span>
          ) : (
            <span key={p.name} className="h-full min-w-1 rounded-full" style={{ width: share(p) + '%', background: colour(p) }} />
          ),
        )}
      </div>
      {legend && (
        <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {parts.map((p) => (
            <li key={p.name} className="flex items-center gap-1.5">
              <span className="size-2 rounded-full" style={{ background: colour(p) }} />
              <span className="text-muted">{p.name}</span>
              <span className="font-semibold tabular-nums text-ink">{format(p.value)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A change as a small chip: up in green, down in red, or in the card's own colour on an accent card. */
function Delta({ value, onAccent }: { value: number | string; onAccent?: boolean }) {
  const n = typeof value === 'number' ? value : parseFloat(value);
  const down = n < 0;
  const text = typeof value === 'number' ? Math.abs(value) + '%' : value.replace(/^[+-]/, '');
  return (
    <span className={'inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ' + (onAccent ? 'bg-on-accent/15 text-on-accent' : down ? 'bg-danger/10 text-danger' : 'bg-success/10 text-success')}>
      {down ? '↓' : '↑'} {text}
    </span>
  );
}

/**
 * The one figure a dashboard leads with, large, with its change, and its chart filling the card under it (a line or
 * bars with the latest picked), as in most of the reference designs. tone 'accent': the card in the accent colour.
 */
export function KpiHero({ label, value, unit, delta, note, values = [], labels = [], chart = 'line', tone = 'surface', highlight, action }: { label: ReactNode; value: ReactNode; unit?: string; delta?: number | string; note?: ReactNode; values?: number[]; labels?: string[]; chart?: 'line' | 'bars' | 'none'; tone?: 'surface' | 'accent'; highlight?: number; action?: ReactNode }) {
  const onAccent = tone === 'accent';
  const ink = onAccent ? 'var(--color-on-accent)' : 'var(--color-chart-1)';
  return (
    <section className={'kpi-hero relative flex min-h-64 min-w-0 flex-col overflow-hidden rounded-card p-6 ' + (onAccent ? 'bg-accent text-on-accent' : 'card border border-card-line bg-surface text-ink shadow-card')}>
      <div className="flex items-start justify-between gap-3">
        <p className={'text-sm font-medium ' + (onAccent ? 'opacity-80' : 'text-muted')}>{label}</p>
        <div className="flex shrink-0 items-center gap-2">
          {delta !== undefined && <Delta value={delta} onAccent={onAccent} />}
          {action}
        </div>
      </div>
      <p className="mt-3 font-display text-5xl leading-none tracking-tight tabular-nums">
        {value}
        {unit && <span className={'ml-1.5 align-baseline text-base font-normal tracking-normal ' + (onAccent ? 'opacity-75' : 'text-muted')}>{unit}</span>}
      </p>
      {chart !== 'none' && (
        <div className="mt-auto pt-6">
          {chart === 'bars' ? (
            <BarChart values={values.length ? values : [0, 0, 0, 0, 0, 0, 0]} labels={labels} variant="soft" highlight={highlight ?? values.length - 1} height={110} color={ink} />
          ) : (
            <SparkLine values={values.length ? values : [0, 0]} height={96} color={ink} />
          )}
        </div>
      )}
      {note && <p className={'mt-4 text-sm ' + (onAccent ? 'opacity-80' : 'text-muted')}>{note}</p>}
    </section>
  );
}

/**
 * A figure tile with a small chart in it: a trend line (spark), bars with the latest picked, a dot matrix, a row of
 * rings, or the figure's split as a share bar. Tiles in a row should all use the same chart.
 */
export function KpiChart({ label, value, unit, delta, note, chart = 'spark', values = [], parts = [], labels = [], highlight, icon }: { label: ReactNode; value: ReactNode; unit?: string; delta?: number | string; note?: ReactNode; chart?: 'spark' | 'bars' | 'dots' | 'rings' | 'share'; values?: number[]; parts?: { name: string; value: number }[]; labels?: string[]; highlight?: number; icon?: ReactNode }) {
  const series = values.length ? values : [0, 0, 0, 0, 0, 0, 0];
  return (
    <div className="card kpi-chart relative flex min-w-0 flex-col overflow-hidden rounded-card border border-card-line bg-surface p-5 text-ink shadow-card">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-muted">{label}</p>
        {icon && <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 text-ink">{icon}</span>}
      </div>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <p className="font-display text-3xl leading-none tracking-tight tabular-nums">
          {value}
          {unit && <span className="ml-1 text-sm font-normal tracking-normal text-muted">{unit}</span>}
        </p>
        {delta !== undefined && <Delta value={delta} />}
      </div>
      <div className="mt-auto pt-4">
        {chart === 'spark' && <SparkLine values={series} height={52} />}
        {chart === 'bars' && <BarChart values={series} variant="soft" highlight={highlight ?? series.length - 1} height={52} />}
        {chart === 'dots' && <BarChart values={series} variant="dots" highlight={undefined} range={highlight !== undefined ? [highlight, highlight] : undefined} height={76} />}
        {chart === 'rings' && <RingRow values={series} labels={labels} highlight={highlight} />}
        {chart === 'share' && <SegmentBar parts={parts} legend />}
      </div>
      {note && <p className="mt-3 text-xs text-muted">{note}</p>}
    </div>
  );
}

/**
 * An ask box for an app with an assistant or a search: a title with a spark, a few suggested questions to click, and a
 * line to type in. onAsk gets the question; use it only where the app can answer.
 */
export function PromptCard({ title = 'Ask anything', suggestions = [], placeholder = 'Ask a question…', onAsk }: { title?: string; suggestions?: string[]; placeholder?: string; onAsk: (text: string) => void }) {
  const [text, setText] = useState('');
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim()) onAsk(text.trim());
    setText('');
  };
  return (
    <section className="card flex min-w-0 flex-col gap-4 rounded-card border border-card-line bg-surface p-5 text-ink shadow-card">
      <p className="flex items-center gap-2 font-semibold">
        <span className="grid size-8 place-items-center rounded-full bg-accent-soft text-accent-text" aria-hidden="true">
          <svg viewBox="0 0 24 24" className="size-4" fill="currentColor"><path d="M12 2.5l1.9 5.6 5.6 1.9-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.9zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z" /></svg>
        </span>
        {title}
      </p>
      {suggestions.length > 0 && (
        <div className="grid gap-2">
          {suggestions.map((s) => (
            <button key={s} type="button" onClick={() => onAsk(s)} className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3.5 py-2.5 text-left text-sm text-ink transition hover:bg-accent-soft">
              <span className="min-w-0">{s}</span>
              <span aria-hidden="true" className="text-muted">→</span>
            </button>
          ))}
        </div>
      )}
      <form onSubmit={send} className="mt-auto flex items-center gap-2 rounded-full border border-line bg-surface py-1.5 pl-4 pr-1.5">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label={title} className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-muted" />
        <button type="submit" aria-label="Ask" className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-on-accent">
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
        </button>
      </form>
    </section>
  );
}

/**
 * A page's opening band, in place of a plain title: the accent colour, ink, a soft tint, or a photo with the words on
 * it, with a line under the title, a few figures in a row, and actions on the right.
 */
export function HeaderBand({ title, sub, image, tone = 'accent', figures = [], actions }: { title: ReactNode; sub?: ReactNode; image?: string; tone?: 'accent' | 'ink' | 'soft'; figures?: { label: string; value: ReactNode }[]; actions?: ReactNode }) {
  const colours = image ? 'bg-ink text-white' : tone === 'ink' ? 'bg-ink text-paper' : tone === 'soft' ? 'bg-accent-soft text-ink' : 'bg-accent text-on-accent';
  return (
    <section className={'header-band relative isolate overflow-hidden rounded-card ' + colours}>
      {image && (
        <>
          <img src={image} alt="" className="absolute inset-0 -z-10 h-full w-full object-cover" />
          <div className="absolute inset-0 -z-10 bg-black/45" aria-hidden="true" />
        </>
      )}
      <div className="flex flex-wrap items-end justify-between gap-6 p-6 md:p-8">
        <div className="min-w-0">
          <h1 className="text-balance font-display text-3xl tracking-tight md:text-4xl">{title}</h1>
          {sub && <p className="mt-2 max-w-xl text-sm opacity-80 md:text-base">{sub}</p>}
          {figures.length > 0 && (
            <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3">
              {figures.map((f) => (
                <div key={f.label}>
                  <dt className="text-xs opacity-75">{f.label}</dt>
                  <dd className="mt-0.5 font-display text-2xl tabular-nums">{f.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </section>
  );
}

/** A status in its colour by what it says: paid and done green, overdue and failed red, pending and due amber. */
export function StatusPill({ status }: { status: string }) {
  const tone = /paid|done|complete|active|confirmed|delivered|approved|in stock|resolved|online|ready|success/i.test(status)
    ? 'bg-success/10 text-success'
    : /overdue|fail|cancel|declined|out of stock|critical|urgent|offline|error|rejected|lost/i.test(status)
      ? 'bg-danger/10 text-danger'
      : /pending|due|waiting|draft|low|review|progress|scheduled|new|open/i.test(status)
        ? 'bg-warning/10 text-warning'
        : 'bg-surface-2 text-muted';
  return <span className={'kit-pill inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ' + tone}>{status}</span>;
}

/** A round picture of a person, or their initials on a soft colour of their own. */
export function Avatar({ name, image, className = 'size-9' }: { name: string; image?: string; className?: string }) {
  if (image) return <img src={image} alt="" className={'shrink-0 rounded-full object-cover ' + className} />;
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');
  const hue = SERIES[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % SERIES.length]!;
  return (
    <span aria-hidden="true" className={'grid shrink-0 place-items-center rounded-full text-xs font-semibold text-ink ' + className} style={{ background: 'color-mix(in srgb, ' + hue + ' 24%, var(--color-surface))' }}>
      {initials || '?'}
    </span>
  );
}

/**
 * Records as a table, in a card with its title and actions over it. A column's kind draws its cells: person (avatar and
 * name), status (a coloured pill), number (right, even figures), date or text.
 */
export function DataTable({ columns, rows, title, actions, empty = 'Nothing yet' }: { columns: { key: string; label: string; kind?: 'text' | 'person' | 'status' | 'number' | 'date' }[]; rows: Record<string, ReactNode>[]; title?: ReactNode; actions?: ReactNode; empty?: string }) {
  const cell = (kind: string | undefined, value: ReactNode) =>
    kind === 'person' && typeof value === 'string' ? (
      <span className="flex items-center gap-2.5">
        <Avatar name={value} className="size-7" />
        <span className="font-medium text-ink">{value}</span>
      </span>
    ) : kind === 'status' && typeof value === 'string' ? (
      <StatusPill status={value} />
    ) : (
      value
    );
  return (
    <section className="card min-w-0 overflow-hidden rounded-card border border-card-line bg-surface text-ink shadow-card">
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
          {title && <h2 className="text-base font-semibold">{title}</h2>}
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      <div className="overflow-x-auto px-3 pb-3 pt-2">
        <table className="records-table w-full min-w-[32rem] text-left text-sm">
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={'border-b border-line px-3 py-2.5 text-xs font-medium text-muted ' + (c.kind === 'number' ? 'text-right' : '')}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={columns.length} className="px-3 py-10 text-center text-muted">
                  {empty}
                </td>
              </tr>
            )}
            {rows.map((row, i) => (
              <tr key={i} className="[&:not(:last-child)>td]:border-b [&>td]:border-line">
                {columns.map((c) => (
                  <td key={c.key} className={'px-3 py-3 ' + (c.kind === 'number' ? 'text-right tabular-nums' : c.kind === 'date' ? 'whitespace-nowrap text-muted' : '')}>
                    {cell(c.kind, row[c.key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** People or things as rows: avatar, name over a quiet line, and their figure or status on the right. */
export function AvatarList({ items, empty = 'Nothing yet' }: { items: { name: string; sub?: string; value?: ReactNode; status?: string; image?: string }[]; empty?: string }) {
  if (!items.length) return <p className="py-6 text-center text-sm text-muted">{empty}</p>;
  return (
    <ul className="divide-y divide-line">
      {items.map((item) => (
        <li key={item.name + (item.sub ?? '')} className="flex items-center gap-3 py-3">
          <Avatar name={item.name} image={item.image} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-ink">{item.name}</p>
            {item.sub && <p className="truncate text-xs text-muted">{item.sub}</p>}
          </div>
          {item.value !== undefined && <span className="shrink-0 text-sm font-semibold tabular-nums text-ink">{item.value}</span>}
          {item.status && <StatusPill status={item.status} />}
        </li>
      ))}
    </ul>
  );
}
`;
