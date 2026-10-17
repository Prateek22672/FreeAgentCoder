/**
 * Small charts for the admin pages: plain SVG drawn on the server, in the
 * site's own colours, with a tooltip on every bar and point. No library.
 */

export const PROVIDER_COLORS: Record<string, string> = {
    gemini: '#4f8cff',
    groq: '#f55036',
    nvidia: '#76b900',
    openrouter: '#a78bfa',
    mistral: '#ff8a1f',
    cerebras: '#f5c518',
    custom: '#22d3ee',
    openai: '#10a37f',
    anthropic: '#d97757',
    pexels: '#05a081',
    pixabay: '#2ec66d',
    unsplash: '#9ca3af',
};
const FALLBACK = ['#4f8cff', '#f55036', '#76b900', '#a78bfa', '#ff8a1f', '#22d3ee', '#f5c518', '#10a37f'];
export const colorFor = (key: string, i = 0) => PROVIDER_COLORS[key] ?? FALLBACK[i % FALLBACK.length]!;

const n = (value: number) => (value >= 10_000 ? `${(value / 1000).toFixed(value >= 100_000 ? 0 : 1)}K` : Math.round(value).toLocaleString('en-US'));

export function Card({ title, subtitle, children, className = '', right }: { title: string; subtitle?: string; children: React.ReactNode; className?: string; right?: React.ReactNode }) {
    return (
        <section className={`rounded-xl border border-line bg-panel p-4 ${className}`}>
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <h2 className="text-[13.5px] font-semibold text-fg">{title}</h2>
                    {subtitle ? <p className="mt-0.5 text-[12px] leading-snug text-muted">{subtitle}</p> : null}
                </div>
                {right}
            </div>
            <div className="mt-3">{children}</div>
        </section>
    );
}

export function Sparkline({ values, color = 'var(--accent)', height = 30 }: { values: (number | null)[]; color?: string; height?: number }) {
    const known = values.map((v) => v ?? 0);
    const peak = Math.max(1, ...known);
    const w = 100;
    const step = values.length > 1 ? w / (values.length - 1) : w;
    const pts = known.map((v, i) => `${(i * step).toFixed(1)},${(height - 2 - (v / peak) * (height - 6)).toFixed(1)}`);
    if (!values.some((v) => v)) return <div style={{ height }} className="flex items-end"><div className="h-px w-full bg-line" /></div>;
    return (
        <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }} aria-hidden>
            <polyline points={`0,${height} ${pts.join(' ')} ${w},${height}`} fill={color} fillOpacity="0.12" stroke="none" />
            <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        </svg>
    );
}

export function Kpi({ label, value, hint, trend, delta, tone }: { label: string; value: string; hint?: string; trend?: (number | null)[]; delta?: number | null; tone?: 'ok' | 'warn' | 'bad' }) {
    const toneClass = tone === 'ok' ? 'text-ok' : tone === 'warn' ? 'text-warn' : tone === 'bad' ? 'text-bad' : 'text-fg';
    return (
        <div className="flex min-w-0 flex-col rounded-xl border border-line bg-panel p-3.5">
            <div className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</div>
            <div className="mt-1 flex items-baseline gap-2">
                <span className={`text-2xl font-semibold tabular-nums ${toneClass}`}>{value}</span>
                {delta !== undefined && delta !== null ? (
                    <span className={`text-[11.5px] font-medium tabular-nums ${delta > 0 ? 'text-ok' : delta < 0 ? 'text-bad' : 'text-muted'}`}>
                        {delta > 0 ? '▲' : delta < 0 ? '▼' : '•'} {Math.abs(Math.round(delta * 100))}%
                    </span>
                ) : null}
            </div>
            {hint ? <div className="mt-0.5 truncate text-[11.5px] text-muted" title={hint}>{hint}</div> : null}
            {trend ? <div className="mt-auto pt-2"><Sparkline values={trend} /></div> : null}
        </div>
    );
}

export interface Series {
    name: string;
    color: string;
    values: number[];
}

export function Legend({ items }: { items: { name: string; color: string; value?: string }[] }) {
    return (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-muted">
            {items.map((s) => (
                <li key={s.name} className="flex items-center gap-1.5">
                    <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />
                    {s.name}
                    {s.value ? <span className="tabular-nums text-fg">{s.value}</span> : null}
                </li>
            ))}
        </ul>
    );
}

/** Bars per day, stacked by series; labels are the days (shown as day of month). */
export function StackedBars({ labels, series, height = 150, empty = 'Nothing yet.' }: { labels: string[]; series: Series[]; height?: number; empty?: string }) {
    const totals = labels.map((_, i) => series.reduce((s, x) => s + (x.values[i] ?? 0), 0));
    const peak = Math.max(...totals, 0);
    if (!peak) return <p className="py-8 text-center text-[13px] text-faint">{empty}</p>;
    const slot = 36;
    const chartH = height - 22;
    const width = labels.length * slot + 34;
    const ticks = [0, 0.5, 1].map((f) => Math.round(peak * f));
    return (
        <>
            <svg viewBox={`0 0 ${width} ${height}`} className="w-full" style={{ maxHeight: height + 40 }} role="img">
                {ticks.map((t) => {
                    const y = chartH - (t / peak) * (chartH - 8);
                    return (
                        <g key={t}>
                            <line x1="30" x2={width} y1={y} y2={y} stroke="var(--border)" strokeDasharray={t ? '3 3' : undefined} />
                            <text x="26" y={y + 3} textAnchor="end" fontSize="9" fill="var(--faint)">{n(t)}</text>
                        </g>
                    );
                })}
                {labels.map((label, i) => {
                    let y = chartH;
                    const x = 34 + i * slot + 6;
                    return (
                        <g key={label}>
                            <title>{`${label}: ${series.map((s) => `${s.name} ${n(s.values[i] ?? 0)}`).join(' · ')}`}</title>
                            {series.map((s) => {
                                const h = ((s.values[i] ?? 0) / peak) * (chartH - 8);
                                y -= h;
                                return h > 0 ? <rect key={s.name} x={x} y={y} width={slot - 12} height={h} rx="2.5" fill={s.color} /> : null;
                            })}
                            <text x={x + (slot - 12) / 2} y={height - 6} textAnchor="middle" fontSize="9" fill="var(--faint)">{label.slice(8)}</text>
                        </g>
                    );
                })}
            </svg>
            <Legend items={series.filter((s) => s.values.some((v) => v)).map((s) => ({ name: s.name, color: s.color, value: n(s.values.reduce((a, b) => a + b, 0)) }))} />
        </>
    );
}

/** Lines over days; a null is a gap (no data that day). */
export function Lines({ labels, series, height = 150, max, empty = 'Nothing yet.' }: { labels: string[]; series: { name: string; color: string; values: (number | null)[] }[]; height?: number; max?: number; empty?: string }) {
    const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
    const peak = max ?? Math.max(0, ...all);
    if (!all.length || !peak) return <p className="py-8 text-center text-[13px] text-faint">{empty}</p>;
    const slot = 36;
    const chartH = height - 22;
    const width = labels.length * slot + 34;
    const x = (i: number) => 34 + i * slot + slot / 2;
    const y = (v: number) => chartH - (v / peak) * (chartH - 10);
    return (
        <>
            <svg viewBox={`0 0 ${width} ${height}`} className="w-full" style={{ maxHeight: height + 40 }} role="img">
                {[0, 0.5, 1].map((f) => (
                    <g key={f}>
                        <line x1="30" x2={width} y1={y(peak * f)} y2={y(peak * f)} stroke="var(--border)" strokeDasharray={f ? '3 3' : undefined} />
                        <text x="26" y={y(peak * f) + 3} textAnchor="end" fontSize="9" fill="var(--faint)">{n(peak * f)}</text>
                    </g>
                ))}
                {series.map((s) => {
                    const segments: string[][] = [[]];
                    s.values.forEach((v, i) => (v === null ? segments.push([]) : segments[segments.length - 1]!.push(`${x(i)},${y(v)}`)));
                    return (
                        <g key={s.name}>
                            {segments.filter((seg) => seg.length > 1).map((seg) => (
                                <polyline key={seg[0]} points={seg.join(' ')} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" />
                            ))}
                            {s.values.map((v, i) =>
                                v === null ? null : (
                                    <circle key={labels[i]} cx={x(i)} cy={y(v)} r="3" fill="var(--panel)" stroke={s.color} strokeWidth="2">
                                        <title>{`${labels[i]}: ${s.name} ${n(v)}`}</title>
                                    </circle>
                                ),
                            )}
                        </g>
                    );
                })}
                {labels.map((label, i) => (
                    <text key={label} x={x(i)} y={height - 6} textAnchor="middle" fontSize="9" fill="var(--faint)">{label.slice(8)}</text>
                ))}
            </svg>
            {series.length > 1 ? <Legend items={series.map((s) => ({ name: s.name, color: s.color }))} /> : null}
        </>
    );
}

export function Donut({ parts, center, empty = 'Nothing yet.' }: { parts: { name: string; value: number; color: string }[]; center?: string; empty?: string }) {
    const total = parts.reduce((s, p) => s + p.value, 0);
    if (!total) return <p className="py-8 text-center text-[13px] text-faint">{empty}</p>;
    const r = 42;
    const c = 2 * Math.PI * r;
    let offset = 0;
    return (
        <div className="flex flex-wrap items-center gap-5">
            <svg viewBox="0 0 120 120" className="h-36 w-36 shrink-0" role="img">
                <circle cx="60" cy="60" r={r} fill="none" stroke="var(--panel-2)" strokeWidth="16" />
                {parts.filter((p) => p.value > 0).map((p) => {
                    const len = (p.value / total) * c;
                    const el = (
                        <circle key={p.name} cx="60" cy="60" r={r} fill="none" stroke={p.color} strokeWidth="16" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-offset} transform="rotate(-90 60 60)">
                            <title>{`${p.name}: ${n(p.value)} (${Math.round((p.value / total) * 100)}%)`}</title>
                        </circle>
                    );
                    offset += len;
                    return el;
                })}
                <text x="60" y="58" textAnchor="middle" fontSize="17" fontWeight="600" fill="var(--text)">{center ?? n(total)}</text>
                <text x="60" y="74" textAnchor="middle" fontSize="9" fill="var(--faint)">total</text>
            </svg>
            <ul className="grid min-w-0 flex-1 gap-1.5 text-[12.5px]">
                {[...parts].sort((a, b) => b.value - a.value).filter((p) => p.value > 0).map((p) => (
                    <li key={p.name} className="flex items-center gap-2">
                        <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: p.color }} />
                        <span className="min-w-0 flex-1 truncate text-fg">{p.name}</span>
                        <span className="tabular-nums text-muted">{n(p.value)}</span>
                        <span className="w-10 text-right tabular-nums text-faint">{Math.round((p.value / total) * 100)}%</span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

/** A filled bar against a limit, coloured by how close it is. */
export function Meter({ label, value, max, detail }: { label: string; value: number; max: number; detail?: string }) {
    const share = max > 0 ? Math.min(1, value / max) : 0;
    const color = share >= 0.9 ? 'var(--bad)' : share >= 0.7 ? 'var(--warn)' : 'var(--ok)';
    return (
        <div>
            <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
                <span className="text-fg">{label}</span>
                <span className="tabular-nums text-muted">
                    {n(value)} / {n(max)} · {Math.round(share * 100)}%
                </span>
            </div>
            <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-panel-2">
                <div className="h-full rounded-full" style={{ width: `${Math.max(share ? 2 : 0, share * 100)}%`, background: color }} />
            </div>
            {detail ? <p className="mt-1 text-[11.5px] text-faint">{detail}</p> : null}
        </div>
    );
}

/** Each step as a share of the first: where people drop off. */
export function Funnel({ steps }: { steps: { label: string; value: number; hint?: string }[] }) {
    const first = Math.max(1, steps[0]?.value ?? 1);
    return (
        <ol className="grid gap-2">
            {steps.map((s, i) => {
                const share = s.value / first;
                const prev = i ? steps[i - 1]!.value : 0;
                return (
                    <li key={s.label} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 text-[12.5px]">
                        <span className="truncate text-fg" title={s.hint ?? s.label}>{s.label}</span>
                        <span className="h-6 overflow-hidden rounded-md bg-panel-2">
                            <span className="flex h-full items-center rounded-md bg-accent/80 pl-2 text-[11px] font-medium text-accent-fg" style={{ width: `${Math.max(3, share * 100)}%` }}>
                                {share >= 0.12 ? n(s.value) : ''}
                            </span>
                        </span>
                        <span className="w-20 text-right tabular-nums text-muted" title={i ? 'Share of the step above' : undefined}>
                            {share < 0.12 ? `${n(s.value)} · ` : ''}
                            {i ? `${prev ? Math.min(100, Math.round((s.value / prev) * 100)) : 0}%` : '100%'}
                        </span>
                    </li>
                );
            })}
        </ol>
    );
}

export function BarList({ rows, color = 'var(--accent)', empty = 'Nothing yet.' }: { rows: { label: string; value: number; hint?: string; color?: string }[]; color?: string; empty?: string }) {
    const peak = Math.max(1, ...rows.map((r) => r.value));
    if (!rows.length) return <p className="text-[13px] text-faint">{empty}</p>;
    return (
        <ul className="grid gap-1.5 text-[12.5px]">
            {rows.map((r) => (
                <li key={r.label} className="flex items-center gap-2.5">
                    <span className="w-36 shrink-0 truncate text-fg" title={r.hint ?? r.label}>{r.label}</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-panel-2">
                        <span className="block h-full rounded-full" style={{ width: `${Math.max(3, (r.value / peak) * 100)}%`, background: r.color ?? color }} />
                    </span>
                    <span className="w-14 shrink-0 text-right tabular-nums text-muted">{n(r.value)}</span>
                </li>
            ))}
        </ul>
    );
}
