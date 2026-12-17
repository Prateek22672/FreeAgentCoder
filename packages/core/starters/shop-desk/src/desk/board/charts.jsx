/**
 * The board's charts, drawn in SVG on the app's own colours (--c1 to --c4 from src/design.css), so every design
 * restyles them. Solid fills or stripes only, never a gradient. Each takes its figures as props.
 */

const SERIES = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)'];
const W = 600;

/** 1200 as 1.2k, 3400000 as 3.4M: for a chart's labels. */
export function short(v) {
  const a = Math.abs(v);
  const cut = (n) => n.toFixed(1).replace(/\.0$/, '');
  return a >= 1e6 ? `${cut(v / 1e6)}M` : a >= 1e3 ? `${cut(v / 1e3)}k` : String(Math.round(v * 100) / 100);
}

function linePath(points, smooth) {
  const f = (n) => n.toFixed(1);
  if (points.length < 3 || !smooth) return points.map(([x, y], i) => `${i ? 'L' : 'M'}${f(x)} ${f(y)}`).join(' ');
  let d = `M${f(points[0][0])} ${f(points[0][1])}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    d += ` C${[p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]].map(f).join(' ')}`;
  }
  return d;
}

/** Diagonal stripes in a colour: lines, never a gradient. */
function Stripes({ id, color }) {
  return (
    <pattern id={id} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="7" height="7" fill={color} fillOpacity="0.1" />
      <rect width="2.4" height="7" fill={color} fillOpacity="0.6" />
    </pattern>
  );
}

function Labels({ labels, mark }) {
  return (
    <div className="bd-axis">
      {labels.map((label, i) => (
        <span key={`${label}${i}`} className={i === mark ? 'on' : undefined}>
          {label}
        </span>
      ))}
    </div>
  );
}

/** A line over time, the area under the first series filled softly or with stripes, the last point marked. */
export function AreaChart({ labels, series, height = 190, fill = 'soft', curve = true, id = 'area' }) {
  const all = series.flatMap((s) => s.values);
  const top = Math.max(...all, 1) * 1.12;
  const count = Math.max(2, ...series.map((s) => s.values.length));
  const x = (i) => (i / (count - 1)) * W;
  const y = (v) => height - 4 - (v / top) * (height - 16);
  const pointsOf = (values) => values.map((v, i) => [x(i), y(v)]);
  const first = series[0];
  const last = first ? first.values.length - 1 : 0;
  return (
    <figure className="bd-chart">
      <div className="bd-plot" style={{ minHeight: height }}>
        <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" role="img" aria-label={`${series.map((s) => s.name).join(' and ')}, by ${labels.join(', ')}`}>
          <defs>
            <Stripes id={`${id}-stripes`} color="var(--c2)" />
          </defs>
          {[0.25, 0.5, 0.75].map((g) => (
            <line key={g} x1="0" x2={W} y1={height * g} y2={height * g} className="bd-grid" />
          ))}
          {first && fill !== 'none' && (
            <path d={`${linePath(pointsOf(first.values), curve)} L${x(last)} ${height} L0 ${height} Z`} fill={fill === 'hatched' ? `url(#${id}-stripes)` : 'var(--c2)'} fillOpacity={fill === 'hatched' ? 1 : 0.16} />
          )}
          {series.map((s, i) => (
            <path key={s.name} d={linePath(pointsOf(s.values), curve)} fill="none" stroke={SERIES[(i + 1) % SERIES.length]} strokeWidth="2.5" strokeDasharray={i ? '6 6' : undefined} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
          ))}
        </svg>
        {first && first.values.length > 0 && (
          <span className="bd-pin" style={{ left: `${(x(last) / W) * 100}%`, top: `${(y(first.values[last]) / height) * 100}%` }}>
            {short(first.values[last])}
          </span>
        )}
      </div>
      <Labels labels={labels} mark={last} />
    </figure>
  );
}

/**
 * Bars over time: solid (the last one in the accent), striped, thin, as stacks of dots, or stacked from several
 * series. `stacks` is a list of series for stacked bars; `values` one series for the rest.
 */
export function Bars({ labels, values = [], stacks, variant = 'solid', height = 190, id = 'bars' }) {
  const columns = stacks ? stacks[0]?.values.length ?? 0 : values.length;
  const totals = Array.from({ length: columns }, (_, i) => (stacks ? stacks.reduce((n, s) => n + (s.values[i] || 0), 0) : values[i] || 0));
  const top = Math.max(...totals, 1) * 1.1;
  const slot = W / Math.max(1, columns);
  const width = variant === 'thin' ? Math.min(10, slot * 0.25) : slot * 0.56;
  const last = columns - 1;
  if (variant === 'dots') {
    // A dot matrix: each period a block of small dots as tall as its value, the latest in the design's colour. Few
    // periods get wider blocks, so six months fill the card as densely as the design's twelve (16 Dec: six thin columns
    // of ten looked sparse beside Label analytics).
    const rows = 16;
    const per = columns <= 7 ? 8 : columns <= 12 ? 4 : 2;
    return (
      <figure className="bd-chart">
        <div className="bd-dots" style={{ '--h': `${height}px`, gridTemplateColumns: `repeat(${columns}, 1fr)` }} role="img" aria-label={labels.map((l, i) => `${l} ${totals[i]}`).join(', ')}>
          {totals.map((total, i) => {
            const lit = total > 0 ? Math.max(1, Math.round((total / top) * rows)) : 0;
            return (
              <span key={i} className={`bd-dot-col${i === last ? ' last' : ''}`} style={{ '--per': per }}>
                {Array.from({ length: rows * per }, (_, k) => (
                  <i key={k} className={rows - Math.floor(k / per) <= lit ? 'on' : undefined} />
                ))}
              </span>
            );
          })}
        </div>
        <Labels labels={labels} mark={last} />
      </figure>
    );
  }
  return (
    <figure className="bd-chart">
      <div className="bd-plot" style={{ minHeight: height }}>
        <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" role="img" aria-label={labels.map((l, i) => `${l} ${totals[i]}`).join(', ')}>
          <defs>
            <Stripes id={`${id}-stripes`} color="var(--c2)" />
          </defs>
          {[0.25, 0.5, 0.75].map((g) => (
            <line key={g} x1="0" x2={W} y1={height * g} y2={height * g} className="bd-grid" />
          ))}
          {Array.from({ length: columns }, (_, i) => {
            const cx = slot * i + slot / 2;
            if (stacks) {
              let base = height;
              return (
                <g key={i}>
                  <rect x={cx - width / 2} y={height * 0.04} width={width} height={height * 0.96} rx="6" className="bd-track" />
                  {stacks.map((s, k) => {
                    const h = ((s.values[i] || 0) / top) * height;
                    base -= h;
                    return <rect key={s.name} x={cx - width / 2} y={base} width={width} height={Math.max(0, h - 2)} rx="4" fill={SERIES[(k + 1) % SERIES.length]} />;
                  })}
                </g>
              );
            }
            const h = Math.max(2, (totals[i] / top) * height);
            const fillOf = variant === 'hatched' && i !== last ? `url(#${id}-stripes)` : i === last ? 'var(--c2)' : 'var(--bd-bar)';
            return <rect key={i} x={cx - width / 2} y={height - h} width={width} height={h} rx={variant === 'thin' ? width / 2 : 6} fill={fillOf} />;
          })}
        </svg>
      </div>
      <Labels labels={labels} mark={last} />
      {stacks && (
        <div className="bd-legend">
          {stacks.map((s, k) => (
            <span key={s.name}>
              <i style={{ background: SERIES[(k + 1) % SERIES.length] }} />
              {s.name}
            </span>
          ))}
        </div>
      )}
    </figure>
  );
}

function onDial(share, r) {
  const angle = Math.PI - share * Math.PI;
  return [60 + r * Math.cos(angle), 62 - r * Math.sin(angle)];
}

function dialArc(from, to, r) {
  const [x1, y1] = onDial(from, r);
  const [x2, y2] = onDial(to, r);
  return `M${x1.toFixed(2)} ${y1.toFixed(2)} A${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

/** A half dial: a smooth arc with a dot at its end, or rounded segments; the figure in its middle. */
export function Gauge({ share, value, label, variant = 'arc', segments = 5 }) {
  const part = Math.min(1, Math.max(0, share));
  const [dx, dy] = onDial(part, 50);
  const gap = 0.025;
  return (
    <figure className="bd-gauge">
      <svg viewBox="0 0 120 70" role="img" aria-label={`${label}: ${value}`}>
        {variant === 'segments' ? (
          Array.from({ length: segments }, (_, i) => {
            const from = i / segments + (i ? gap : 0);
            const to = (i + 1) / segments - (i < segments - 1 ? gap : 0);
            return <path key={i} d={dialArc(from, to, 50)} fill="none" stroke={part > i / segments ? SERIES[(i % 3) + 1] : 'var(--surface-2)'} strokeWidth="11" strokeLinecap="round" />;
          })
        ) : (
          <>
            <path d={dialArc(0, 1, 50)} fill="none" stroke="var(--surface-2)" strokeWidth="10" strokeLinecap="round" />
            {part > 0 && <path d={dialArc(0, Math.max(part, 0.001), 50)} fill="none" stroke="var(--c2)" strokeWidth="10" strokeLinecap="round" />}
            <circle cx={dx} cy={dy} r="6.5" fill="var(--surface)" stroke="var(--c2)" strokeWidth="3" />
          </>
        )}
        <text x="60" y="56" textAnchor="middle" className="bd-gauge-value">
          {value}
        </text>
      </svg>
      <figcaption>{label}</figcaption>
    </figure>
  );
}

/** A ring of parts of a whole, its total in the middle and the parts named beside it. */
export function Donut({ parts, center, label }) {
  const sum = parts.reduce((n, p) => n + p.value, 0) || 1;
  const r = 15.9155;
  let offset = 25;
  return (
    <div className="bd-donut">
      <svg viewBox="0 0 42 42" role="img" aria-label={`${label}: ${parts.map((p) => `${p.name} ${p.value}`).join(', ')}`}>
        <circle cx="21" cy="21" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="5" />
        {parts.map((p, i) => {
          const share = (p.value / sum) * 100;
          const ring = <circle key={p.name} cx="21" cy="21" r={r} fill="none" stroke={SERIES[(i % 3) + 1]} strokeWidth="5" strokeDasharray={`${share} ${100 - share}`} strokeDashoffset={offset} />;
          offset -= share;
          return ring;
        })}
        <text x="21" y="21" textAnchor="middle" dominantBaseline="central" className="bd-donut-value">
          {center}
        </text>
      </svg>
      <Legend parts={parts} />
    </div>
  );
}

/** Parts of a whole as one bar of coloured pieces, with their names and figures under it (on one line if compact). */
export function SegmentBar({ parts, compact = false }) {
  const sum = parts.reduce((n, p) => n + p.value, 0) || 1;
  return (
    <div className={`bd-segments${compact ? ' compact' : ''}`}>
      <div className="bd-segment-bar" role="img" aria-label={parts.map((p) => `${p.name} ${p.value}`).join(', ')}>
        {parts.map((p, i) => (p.value > 0 ? <span key={p.name} style={{ flexGrow: p.value / sum, background: SERIES[(i % 3) + 1] }} /> : null))}
      </div>
      {compact ? (
        <div className="bd-legend">
          {parts.map((p, i) => (
            <span key={p.name}>
              <i style={{ background: SERIES[(i % 3) + 1] }} />
              {p.name} <b>{p.shown ?? p.value}</b>
            </span>
          ))}
        </div>
      ) : (
        <Legend parts={parts} />
      )}
    </div>
  );
}

function Legend({ parts }) {
  return (
    <ul className="bd-key">
      {parts.map((p, i) => (
        <li key={p.name}>
          <i style={{ background: SERIES[(i % 3) + 1] }} />
          <span>{p.name}</span>
          <strong>{p.shown ?? p.value}</strong>
        </li>
      ))}
    </ul>
  );
}

/** A small line in a tile. */
export function Spark({ values }) {
  if (!values || values.length < 2) return null;
  const top = Math.max(...values, 1);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * 100, 30 - (v / top) * 26]);
  return (
    <svg className="bd-spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
      <path d={`${linePath(pts, true)} L100 32 L0 32 Z`} fill="var(--c2)" fillOpacity="0.14" />
      <path d={linePath(pts, true)} fill="none" stroke="var(--c2)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/**
 * A band of thin ticks: each day of a figure's week a run of ticks as tall as that day, in one solid colour, the first
 * tick full height as the band's marker. A week with nothing in it is a low, even band, never an empty gap.
 */
export function Ticks({ values, colour, label, per = 6 }) {
  if (!values || values.length < 2) return null;
  const top = Math.max(...values, 0);
  const count = values.length * per;
  return (
    <svg className="bd-ticks" viewBox={`0 0 ${count * 4} 40`} preserveAspectRatio="none" shapeRendering="crispEdges" role="img" aria-label={`${label}: last ${values.length} days`}>
      {values.flatMap((value, day) =>
        Array.from({ length: per }, (_, k) => {
          const i = day * per + k;
          const h = i === 0 ? 40 : top > 0 ? 8 + (Math.max(0, value) / top) * 24 : 10;
          return <rect key={i} x={i * 4 + 1.5} y={40 - h} width="1" height={h} fill={colour} />;
        }),
      )}
    </svg>
  );
}
