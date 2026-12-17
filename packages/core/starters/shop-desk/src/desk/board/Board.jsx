import { Fragment, useState } from 'react';
import { Icon } from '../icons.jsx';
import { AreaChart, Bars, Donut, Gauge, SegmentBar, Spark, Ticks } from './charts.jsx';
import './board.css';

/**
 * A desk's first screen, laid out the way the app's design lays out its dashboard: DESK.look (src/desk/config.js)
 * says which header, figures, charts and list it uses, taken from the reference design the app wears. Every screen
 * gives it its own figures; nothing here is made up.
 *
 *   look.head      title | greeting | band
 *   look.figures   tiles | chart | strip | breakdown | blocks
 *   look.chart     area | hatched | bars | thin | stacked | dots
 *   look.share     gauge | segments | donut
 *   look.list      lines | table | tinted | cards
 *   look.lead      charts | list      (list: the design is led by its table, so the list comes first, full width)
 *   look.calendar  month, where the design has a month calendar (the page passes `calendar`, else none is drawn)
 *   look.icons     true when the design's figure tiles carry a round icon
 *   look.tint      true when its figure tiles are in its soft colours (pastel tiles)
 *   look.tiles     the tiles' own solid colours, where the design names them (drawn in full)
 *   look.ticks     a band of thin ticks under each strip figure (its last days), in these solid colours
 *   look.labels    plain | caps          look.figure  bold | regular | display
 *   look.surface   line | tone | shadow  look.pills   soft | outline | solid
 */

export const DEFAULT_LOOK = { menu: 'panel', head: 'title', figures: 'tiles', chart: 'area', share: 'gauge', list: 'lines', lead: 'charts', icons: false, tint: false, labels: 'plain', figure: 'bold', surface: 'line', pills: 'soft' };

/** The classes on the app's frame that carry the look (its menu, cards, labels and figures). */
export function lookClass(look) {
  const l = { ...DEFAULT_LOOK, ...look };
  return `look menu-${l.menu} surface-${l.surface} labels-${l.labels} figure-${l.figure} pills-${l.pills}`;
}

const TONE = { good: 'var(--c2)', warn: 'var(--c3)', bad: 'var(--c4)' };
const TONE_VAR = { good: '--c2', warn: '--c3', bad: '--c4' };
const TINTS = ['var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c1)'];

/** Ink or white on one of the design's colours, whichever reads: worked out from the colour itself. */
function inkOn(variable) {
  if (typeof window === 'undefined') return 'var(--ink)';
  return inkOnHex(getComputedStyle(document.documentElement).getPropertyValue(variable).trim());
}

/** Ink or white on a colour written as #rgb or #rrggbb. */
function inkOnHex(raw) {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(raw)?.[1];
  if (!hex) return 'var(--ink)';
  const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  // Whichever of the two has more contrast (white on Intelly's olive was 2.8 to 1; the dark ink is 6).
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (lum + 0.05) / 0.061 >= 1.05 / (lum + 0.05) ? '#1b1c20' : '#ffffff';
}

/** The design's colours that are colours (not near-black or grey), for tinting tiles: worked out from the values. */
function coloured() {
  const fallback = ['--c1', '--c3', '--c4', '--c2'].map((v) => ({ v }));
  if (typeof window === 'undefined') return fallback;
  const css = getComputedStyle(document.documentElement);
  const kept = [];
  for (const v of ['--c1', '--c3', '--c4', '--c2', '--c5', '--c6']) {
    const hex = /^#([0-9a-f]{6})$/i.exec(css.getPropertyValue(v).trim())?.[1];
    if (!hex) continue;
    const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    // A colour, not a grey; and not one nearly the same as a colour already kept.
    if (Math.max(...rgb) - Math.min(...rgb) <= 0.12 || kept.some((k) => Math.hypot(...k.rgb.map((c, i) => c - rgb[i])) < 0.12)) continue;
    kept.push({ v, rgb });
  }
  return kept.length ? kept : fallback;
}

/**
 * A tile's colour: the design's own tile colour in full, with the ink that reads on it (Intelly's yellow, pink, olive
 * and periwinkle), or one of its colours softened into the card (Profile's butter, sky and blush).
 */
function tintStyle(tint) {
  return tint.hex ? { '--tint': tint.hex, '--tint-mix': '100%', '--ink': inkOnHex(tint.hex) } : { '--tint': `var(${tint.v})` };
}

const initials = (name) =>
  String(name)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('') || '·';

/** A round mark: the name's initials, or a short figure such as a day of the month or what is left. */
export function Avatar({ name, index = 0, mark }) {
  return (
    <span className="bd-avatar" style={{ '--tint': TINTS[index % 3] }} aria-hidden="true">
      {mark ?? initials(name)}
    </span>
  );
}

export function Pill({ tone = 'none', children }) {
  return <span className={`bd-pill tone-${tone}`}>{children}</span>;
}

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

function Head({ look, head, figures }) {
  const action = head.action && (
    <a className="btn primary" href={head.action.href}>
      {head.action.icon && <Icon name={head.action.icon} size={16} />}
      {head.action.label}
    </a>
  );
  if (look.head === 'band') {
    // The band in the design's own colour where it names one (Label analytics' navy), its button then the accent.
    const own = look.band ? { '--band': look.band, '--on-band': inkOnHex(look.band) } : undefined;
    return (
      <header className={`bd-band${look.band ? ' own' : ''}${look.over ? ' over' : ''}`} style={own}>
        <div className="bd-band-top">
          <div>
            <h1>{head.title}</h1>
            <p>{head.sub}</p>
          </div>
          {action}
        </div>
        {!look.over && (
          <dl className="bd-band-figures">
            {figures.slice(0, 3).map((f) => (
              <div key={f.label}>
                <dt>{f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </header>
    );
  }
  return (
    <header className="head bd-head">
      <div>
        {look.head === 'greeting' && <p className="bd-eyebrow">{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>}
        <h1>{look.head === 'greeting' ? `${greeting()}` : head.title}</h1>
        <p>{look.head === 'greeting' ? `${head.title} · ${head.sub}` : head.sub}</p>
      </div>
      {action}
    </header>
  );
}

function Figure({ figure, look, tick }) {
  return (
    <div className={`bd-tile${figure.tone ? ` tone-${figure.tone}` : ''}`}>
      {look.icons && figure.icon && (
        <span className="bd-ico" aria-hidden="true">
          <Icon name={figure.icon} size={17} />
        </span>
      )}
      <span className="bd-label">{figure.label}</span>
      <strong className="bd-figure">{figure.value}</strong>
      {figure.note && <small>{figure.note}</small>}
      {look.figures === 'chart' && <Spark values={figure.trend} />}
      {tick && <Ticks values={figure.trend} colour={tick} label={figure.label} />}
    </div>
  );
}

function Blocks({ parts }) {
  const sum = parts.reduce((n, p) => n + p.value, 0) || 1;
  return (
    <div className="bd-blocks" role="img" aria-label={parts.map((p) => `${p.name} ${p.value}`).join(', ')}>
      {parts.map((p, i) => {
        const fill = ['--c2', '--c3', '--c4'][i % 3];
        return (
          <div key={p.name} className="bd-block" style={{ flexGrow: Math.max(0.6, (p.value / sum) * parts.length), background: `var(${fill})`, color: inkOn(fill) }}>
            <strong>{p.shown ?? p.value}</strong>
            <span>{p.name}</span>
            {p.note && <small>{p.note}</small>}
          </div>
        );
      })}
    </div>
  );
}

function Figures({ look, figures, share }) {
  if (look.figures === 'blocks' && share) {
    return (
      <div className="bd-row bd-row-blocks">
        <section className="card bd-big">
          {figures.slice(0, 4).map((f) => (
            <div key={f.label}>
              <span className="bd-label">{f.label}</span>
              <strong className="bd-figure">{f.value}</strong>
              {f.note && <small>{f.note}</small>}
            </div>
          ))}
        </section>
        <Blocks parts={share.parts} />
      </div>
    );
  }
  if (look.figures === 'breakdown' && share) {
    const [lead, ...rest] = figures;
    return (
      <div className="bd-row bd-row-charts">
        <section className="card bd-breakdown">
          <div className="bd-breakdown-lead">
            <span className="bd-label">{lead.label}</span>
            <strong className="bd-figure">{lead.value}</strong>
            {lead.note && <small>{lead.note}</small>}
          </div>
          <SegmentBar parts={lead.parts ?? share.parts} compact />
          <div className="bd-breakdown-tiles">
            {rest.map((f) => (
              <Figure key={f.label} figure={f} look={look} />
            ))}
          </div>
        </section>
        <ShareCard look={look} share={share} compact />
      </div>
    );
  }
  if (look.figures === 'strip') {
    return (
      <section className={`card bd-strip${look.ticks?.length ? ' bd-strip-ticks' : ''}`}>
        {figures.map((f, i) => (
          <Figure key={f.label} figure={f} look={look} tick={look.ticks?.length ? look.ticks[i % look.ticks.length] : undefined} />
        ))}
      </section>
    );
  }
  const tints = !look.tint ? [] : look.tiles?.length ? look.tiles.map((hex) => ({ hex })) : coloured();
  return (
    <div className="bd-tiles">
      {figures.map((f, i) => (
        <section key={f.label} className={`card${look.tint ? ' bd-tinted-tile' : ''}`} style={look.tint ? tintStyle(tints[i % tints.length]) : undefined}>
          <Figure figure={f} look={look} />
        </section>
      ))}
    </div>
  );
}

function TrendCard({ look, trend }) {
  const kind = look.chart;
  return (
    <section className="card bd-card bd-trend">
      <div className="bd-card-head">
        <div>
          <span className="bd-label">{trend.title}</span>
          {trend.total !== undefined && <strong className="bd-figure bd-figure-md">{trend.total}</strong>}
        </div>
        {trend.note && <small>{trend.note}</small>}
      </div>
      {kind === 'area' || kind === 'hatched' ? (
        <AreaChart labels={trend.labels} series={trend.series} fill={kind === 'hatched' ? 'hatched' : 'soft'} id="trend" />
      ) : kind === 'stacked' && (trend.stacks?.length > 1 || trend.series.length > 1) ? (
        <Bars labels={trend.labels} stacks={trend.stacks?.length > 1 ? trend.stacks : trend.series} id="trend" />
      ) : (
        <Bars labels={trend.labels} values={trend.series[0]?.values ?? []} variant={kind === 'stacked' ? 'solid' : kind} id="trend" />
      )}
    </section>
  );
}

/** Parts of a whole as the design draws them; compact beside a breakdown that already shows the bar. */
function ShareCard({ look, share, compact = false }) {
  const sum = share.parts.reduce((n, p) => n + p.value, 0);
  const lead = share.parts[0]?.value ?? 0;
  return (
    <section className={`card bd-card bd-share share-${look.share}`}>
      <div className="bd-card-head">
        <span className="bd-label">{share.title}</span>
      </div>
      {look.share === 'donut' ? (
        <Donut parts={share.parts} center={share.center} label={share.title} />
      ) : look.share === 'segments' ? (
        <>
          <div className="bd-share-lead">
            <strong className="bd-figure">{share.center}</strong>
            {share.caption && <small>{share.caption}</small>}
          </div>
          <SegmentBar parts={share.parts} />
        </>
      ) : (
        <>
          <Gauge share={sum ? lead / sum : 0} value={share.center} label={share.caption ?? share.parts[0]?.name ?? ''} variant={look.gaugeStyle === 'segments' ? 'segments' : 'arc'} />
          {!compact && <SegmentBar parts={share.parts} />}
        </>
      )}
    </section>
  );
}

function Circle({ value, max, tone, children }) {
  const size = 34 + Math.round(Math.sqrt(max ? value / max : 0) * 30);
  return (
    <span className="bd-circle" style={{ width: size, height: size, background: TONE[tone] ?? 'var(--c1)', color: inkOn(TONE_VAR[tone] ?? '--c1') }}>
      {children}
    </span>
  );
}

/** Status chips over a table that really filter it, as the design's table toolbar does. */
function useStatusFilter(rows) {
  const [only, setOnly] = useState('');
  const counts = new Map();
  for (const r of rows) if (r.status) counts.set(r.status.label, (counts.get(r.status.label) ?? 0) + 1);
  const shown = only ? rows.filter((r) => r.status?.label === only) : rows;
  const chips =
    counts.size > 1 ? (
      <div className="bd-toolbar" role="group" aria-label="Show">
        {[['', rows.length], ...counts].map(([label, count]) => (
          <button key={label || 'all'} type="button" className={`bd-chip${only === label ? ' on' : ''}`} aria-pressed={only === label} onClick={() => setOnly(label)}>
            {label || 'All'} <b>{count}</b>
          </button>
        ))}
      </div>
    ) : null;
  return { shown, chips };
}

function TableList({ list, rows }) {
  const { shown, chips } = useStatusFilter(rows);
  const acts = rows.some((r) => r.action);
  return (
    <>
      {chips}
      <div className="bd-table-wrap">
        <table className="bd-table">
          <thead>
            <tr>
              {list.columns.map((c, i) => (
                <th key={c} className={i === list.columns.length - 1 ? 'num' : undefined}>
                  {c}
                </th>
              ))}
              {acts && <th aria-label="Actions" />}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={r.id}>
                <td>
                  <span className="bd-who">
                    <Avatar name={r.name} index={i} />
                    <span>
                      <strong>{r.name}</strong>
                      {r.sub && <small>{r.sub}</small>}
                    </span>
                  </span>
                </td>
                <td>{r.status && <Pill tone={r.status.tone}>{r.status.label}</Pill>}</td>
                <td className="num">
                  <strong>{r.value}</strong>
                </td>
                {acts && <td className="bd-act">{r.action}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="bd-foot">
        Showing {shown.length} of {rows.length}
        {list.total ? ` · ${list.total}` : ''}
      </p>
    </>
  );
}

function TintedList({ list, rows }) {
  const max = Math.max(...rows.map((r) => r.amount || 0), 1);
  const acts = rows.some((r) => r.action);
  const shares = rows.some((r) => r.share !== undefined);
  return (
    <div className={`bd-tinted${acts ? ' has-act' : ''}${shares ? '' : ' no-share'}`}>
      <div className="bd-tinted-head" aria-hidden="true">
        <span>{list.columns[0]}</span>
        {shares && <span>{list.shareLabel ?? 'Done'}</span>}
        <span>{list.columns[list.columns.length - 1]}</span>
        {acts && <span />}
      </div>
      {rows.map((r, i) => (
        <div key={r.id} className="bd-tinted-row" style={{ '--tint': TONE[r.status?.tone] ?? 'var(--c1)' }}>
          <span className="bd-who">
            <Avatar name={r.name} index={i} />
            <span>
              <strong>{r.name}</strong>
              {r.sub && <small>{r.sub}</small>}
            </span>
          </span>
          {shares && (
            <span className="bd-fill" aria-label={`${Math.round((r.share ?? 0) * 100)}%`}>
              <span style={{ width: `${Math.round(Math.min(1, r.share ?? 0) * 100)}%` }} />
              <b>{Math.round(Math.min(1, r.share ?? 0) * 100)}%</b>
            </span>
          )}
          <span className="bd-circle-cell">
            <Circle value={r.amount || 0} max={max} tone={r.status?.tone}>
              {r.short ?? r.value}
            </Circle>
          </span>
          {acts && <span className="bd-act">{r.action}</span>}
        </div>
      ))}
    </div>
  );
}

function ListCard({ look, list }) {
  const rows = list.rows;
  const body =
    rows.length === 0 ? (
      <p className="empty">{list.empty}</p>
    ) : look.list === 'table' ? (
      <TableList list={list} rows={rows} />
    ) : look.list === 'tinted' ? (
      <TintedList list={list} rows={rows} />
    ) : look.list === 'cards' ? (
      <div className="bd-cards" style={{ '--card-cols': rows.length <= 4 ? rows.length : rows.length % 4 === 0 ? 4 : 3 }}>
        {rows.map((r, i) => (
          <div key={r.id} className="bd-item" style={{ '--tint': TINTS[i % 3] }}>
            <div className="bd-item-top">
              <strong>{r.name}</strong>
              {r.status && <Pill tone={r.status.tone}>{r.status.label}</Pill>}
            </div>
            {r.sub && <small>{r.sub}</small>}
            {r.share !== undefined && (
              <span className="bd-progress">
                <span style={{ width: `${Math.round(Math.min(1, r.share) * 100)}%` }} />
              </span>
            )}
            <div className="bd-item-foot">
              <Avatar name={r.name} index={i} />
              <strong>{r.value}</strong>
            </div>
            {r.action && <div className="bd-act">{r.action}</div>}
          </div>
        ))}
      </div>
    ) : (
      <div className="list">
        {rows.map((r, i) => (
          <div className="row" key={r.id}>
            <Avatar name={r.name} index={i} />
            <div className="grow">
              <strong>{r.name}</strong>
              {r.sub && (
                <div>
                  <small>{r.sub}</small>
                </div>
              )}
            </div>
            {r.status && <Pill tone={r.status.tone}>{r.status.label}</Pill>}
            <strong>{r.value}</strong>
            {r.action}
          </div>
        ))}
      </div>
    );
  return (
    <section className="card bd-card bd-list">
      <div className="bd-card-head">
        <h2>{list.title}</h2>
        {list.link && <a href={list.link.href}>{list.link.label}</a>}
      </div>
      {body}
    </section>
  );
}

function SideCard({ side }) {
  return (
    <section className="card bd-card bd-side">
      <div className="bd-card-head">
        <h2>{side.title}</h2>
        {side.link && <a href={side.link.href}>{side.link.label}</a>}
      </div>
      {side.items.length === 0 ? (
        <p className="empty">{side.empty}</p>
      ) : (
        <div className="list">
          {side.items.map((item, i) => (
            <div className="row" key={item.id}>
              <Avatar name={item.name} index={i + 1} mark={item.mark} />
              <div className="grow">
                <strong>{item.name}</strong>
                {item.sub && (
                  <div>
                    <small>{item.sub}</small>
                  </div>
                )}
              </div>
              <strong>{item.value}</strong>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** Weekday initials from Monday, in the app's language (1 Jan 2024 was a Monday). */
const weekdays = () => Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'narrow' }));

/**
 * A month as the design's calendar draws it: a grid of day tiles, darker the busier the day, today in the accent.
 * calendar = { title, link?, lead (blank days before the 1st, from Monday), days: [{ key, day, count, today, label }] }
 */
function CalendarCard({ calendar }) {
  const most = Math.max(1, ...calendar.days.map((d) => d.count));
  const level = (n) => (!n ? '' : n >= most * 0.75 ? ' n3' : n >= most * 0.4 ? ' n2' : ' n1');
  return (
    <section className="card bd-card bd-calendar">
      <div className="bd-card-head">
        <h2>{calendar.title}</h2>
        {calendar.link && <a href={calendar.link.href}>{calendar.link.label}</a>}
      </div>
      <div className="bd-cal-week" aria-hidden="true">
        {weekdays().map((w, i) => (
          <span key={i}>{w}</span>
        ))}
      </div>
      <div className="bd-cal-grid">
        {Array.from({ length: calendar.lead }, (_, i) => (
          <span key={`gap-${i}`} className="gap" aria-hidden="true" />
        ))}
        {calendar.days.map((d) => (
          <span key={d.key} className={`${level(d.count)}${d.today ? ' today' : ''}`} title={d.label} aria-label={d.label}>
            {d.day}
          </span>
        ))}
      </div>
    </section>
  );
}

/** The whole first screen. */
export default function Board({ look: chosen, head, notice, figures, trend, share, list, side, calendar }) {
  const look = { ...DEFAULT_LOOK, ...chosen };
  const shareShown = (look.figures === 'blocks' || look.figures === 'breakdown') && share;
  const over = look.head === 'band' && look.over;
  const figuresRow =
    look.head === 'band' && look.figures === 'tiles' && !over ? null : over ? (
      // The figure cards straddle the band's lower edge, so the sample notice comes after them.
      <div className="bd-over">
        <Figures look={look} figures={figures} share={share} />
      </div>
    ) : (
      <Figures look={look} figures={figures} share={share} />
    );
  const top = over ? (
    <>
      {figuresRow}
      {notice}
    </>
  ) : (
    <>
      {notice}
      {figuresRow}
    </>
  );
  const trendCard = trend && <TrendCard look={look} trend={trend} />;
  const shareCard = !shareShown && share && <ShareCard look={look} share={share} />;
  const calendarCard = look.calendar === 'month' && calendar && <CalendarCard calendar={calendar} />;
  const sideOnly = side && <SideCard side={side} />;
  // The design's month calendar sits over the side list, in the right-hand column as in its picture.
  const sideCard = calendarCard ? (
    <div className="bd-col">
      {calendarCard}
      {sideOnly}
    </div>
  ) : (
    sideOnly
  );
  const listCard = list && <ListCard look={look} list={list} />;

  // A design led by its table: the list right under the figures, full width, then the charts and the side list.
  if (look.lead === 'list') {
    // With a calendar: the charts in one row, the calendar beside the side list in the next, so neither row is
    // stretched to the height of the other (Profile and projects, 16 Dec).
    if (calendarCard) {
      return (
        <div className={`bd stack figures-${look.figures} list-${look.list} lead-list`}>
          <Head look={look} head={head} figures={figures} />
          {top}
          {listCard}
          <div className="bd-row bd-row-charts">
            {trendCard}
            {shareCard}
          </div>
          <div className="bd-row bd-row-pair">
            {calendarCard}
            {sideOnly}
          </div>
        </div>
      );
    }
    const below = [trendCard, shareCard, sideCard].filter(Boolean);
    return (
      <div className={`bd stack figures-${look.figures} list-${look.list} lead-list`}>
        <Head look={look} head={head} figures={figures} />
        {top}
        {listCard}
        {below.length > 0 && (
          <div className={`bd-row bd-row-${below.length === 3 ? 'three' : below.length === 2 ? 'charts' : 'full'}`}>
            {below.map((card, i) => (
              <Fragment key={i}>{card}</Fragment>
            ))}
          </div>
        )}
      </div>
    );
  }
  return (
    <div className={`bd stack figures-${look.figures} list-${look.list}`}>
      <Head look={look} head={head} figures={figures} />
      {top}
      <div className="bd-row bd-row-charts">
        {trendCard}
        {shareShown ? sideCard : shareCard}
      </div>
      <div className={`bd-row${shareShown || !sideCard ? ' bd-row-full' : ' bd-row-list'}`}>
        {listCard}
        {!shareShown && sideCard}
      </div>
    </div>
  );
}
