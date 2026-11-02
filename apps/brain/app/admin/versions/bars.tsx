import type { Measure } from '@/lib/versionCharts';

/**
 * One measure per version, as plain SVG drawn on the server. Version order runs
 * left to right, every column names how many tasks it stands on, and a column
 * resting on too few is drawn muted and says so. A version with nothing behind
 * this measure gets no bar at all: never a number from nothing.
 */

export interface VersionPoint extends Measure {
    version: string;
    /** Replaces "few tasks" under the column, and mutes it the same way. */
    note?: string;
}

const compact = (value: number) => {
    if (value >= 1_000_000) return `${(value / 1_000_000).toLocaleString('en-US', { maximumFractionDigits: 1 })}M`;
    return value >= 10_000 ? `${(value / 1000).toFixed(value >= 100_000 ? 0 : 1)}K` : value.toLocaleString('en-US', { maximumFractionDigits: 1 });
};

/** A round top for the axis: 1, 2 or 5 times a power of ten. */
function niceTop(peak: number): number {
    if (peak <= 0) return 1;
    const power = 10 ** Math.floor(Math.log10(peak));
    const step = [1, 2, 5, 10].find((m) => m * power >= peak) ?? 10;
    return step * power;
}

/** A column with a rounded top, square on the baseline. */
function column(x: number, top: number, width: number, base: number): string {
    const r = Math.min(4, width / 2, base - top);
    return `M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + width - r} Q${x + width},${top} ${x + width},${top + r} V${base} Z`;
}

const SLOT = 52;
const BAR = 24;
const LEFT = 34;
const TOP = 16;
const PLOT_BASE = 118;
const HEIGHT = 158;

export function VersionBars({
    points,
    format = compact,
    max,
    ticks,
    label,
    minWidth = 460,
    empty = 'No tasks from this version yet.',
}: {
    points: VersionPoint[];
    /** How a value reads on its column and in its tooltip. */
    format?: (value: number) => string;
    /** A fixed top for measures with one, such as 100%. */
    max?: number;
    ticks?: number[];
    /** What this chart shows, for screen readers and for naming the column on hover. */
    label: string;
    minWidth?: number;
    empty?: string;
}) {
    if (!points.some((p) => p.value !== null)) return <p className="py-10 text-center text-[13px] text-faint">{empty}</p>;
    const top = max ?? niceTop(Math.max(...points.map((p) => p.value ?? 0)));
    const y = (value: number) => PLOT_BASE - (value / top) * (PLOT_BASE - TOP);
    const width = Math.max(minWidth, LEFT + points.length * SLOT + 4);
    const axis = ticks ?? [0, top / 2, top];
    return (
        <div className="overflow-x-auto">
            <svg
                viewBox={`0 0 ${width} ${HEIGHT}`}
                preserveAspectRatio="xMinYMin meet"
                className="w-full"
                style={{ maxHeight: HEIGHT + 60, minWidth: Math.min(width, 420) }}
                role="img"
                aria-label={`${label}: ${points.map((p) => `${p.version} ${p.value === null ? 'no tasks' : `${format(p.value)} from ${p.tasks} tasks`}`).join(', ')}`}
            >
                {axis.map((tick) => (
                    <g key={tick}>
                        <line x1={LEFT - 4} x2={width} y1={y(tick)} y2={y(tick)} stroke="var(--border)" strokeWidth="1" />
                        <text x={LEFT - 8} y={y(tick) + 3} textAnchor="end" fontSize="9" fill="var(--faint)" style={{ fontVariantNumeric: 'tabular-nums' }}>
                            {compact(tick)}
                        </text>
                    </g>
                ))}
                {points.map((point, i) => {
                    const slotX = LEFT + i * SLOT;
                    const x = slotX + (SLOT - BAR) / 2;
                    const center = x + BAR / 2;
                    const muted = point.few || !!point.note;
                    const known = point.value !== null;
                    const say = known ? `${point.version}: ${label} ${format(point.value!)}, from ${point.tasks.toLocaleString('en-US')} tasks${point.note ? ` (${point.note})` : point.few ? ' (few tasks)' : ''}` : `${point.version}: no tasks from this version yet`;
                    return (
                        <g key={point.version}>
                            <title>{say}</title>
                            {/* The whole slot answers to the pointer, not just the bar. */}
                            <rect x={slotX} y={0} width={SLOT} height={HEIGHT} fill="transparent" />
                            {known && point.value! > 0 ? <path d={column(x, y(point.value!), BAR, PLOT_BASE)} fill={muted ? 'var(--border-strong)' : 'var(--accent)'} /> : null}
                            {known ? (
                                <text x={center} y={y(point.value!) - 4} textAnchor="middle" fontSize="10" fontWeight={muted ? 400 : 600} fill={muted ? 'var(--faint)' : 'var(--text)'} style={{ fontVariantNumeric: 'tabular-nums' }}>
                                    {format(point.value!)}
                                </text>
                            ) : null}
                            <text x={center} y={PLOT_BASE + 12} textAnchor="middle" fontSize="9.5" fill={muted ? 'var(--faint)' : 'var(--muted)'} style={{ fontVariantNumeric: 'tabular-nums' }}>
                                {point.version}
                            </text>
                            <text x={center} y={PLOT_BASE + 23} textAnchor="middle" fontSize="8.5" fill="var(--faint)" style={{ fontVariantNumeric: 'tabular-nums' }}>
                                {known ? `${compact(point.tasks)} ${point.tasks === 1 ? 'task' : 'tasks'}` : 'no tasks'}
                            </text>
                            {known && muted ? (
                                <text x={center} y={PLOT_BASE + 34} textAnchor="middle" fontSize="8.5" fill="var(--faint)">
                                    {point.note ?? 'few tasks'}
                                </text>
                            ) : null}
                        </g>
                    );
                })}
            </svg>
        </div>
    );
}
