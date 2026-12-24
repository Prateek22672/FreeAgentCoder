/**
 * The landing page's sections, written into every app whose design was composed (src/components/sections.tsx): five
 * heroes and the sections around them, each the structure and craft of a group of the 30 references a person chose
 * (docs/research/new_references), drawn on the app's own tokens and look (src/styles/look.css), never a copy of one:
 *   HeroGlassKpi       a huge headline on a deep band, a light beam, a frosted figure card (Apogee, SyncDepth, Alpine)
 *   HeroProductGlow    centred words over a glowing dashboard (Ameta, Cudling, GROW)
 *   HeroFloatingCards  the product with tilted cards floating off it, in a rounded canvas (Payline, payr, Fingoals)
 *   HeroSplitControl   words left, a control panel right, in one rounded frame (Lumio, Voltex)
 *   HeroEditorial      a headline ending in italic serif, an arch-topped picture, a pick card (VineWinner, GroundAI, PureAir)
 * The figures in a hero are a drawing of the product, hidden from screen readers; the words come from src/data/site.ts.
 */
export const APP_SECTIONS_TSX = String.raw`import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { MiniBars, Pill } from './ui';
import { DashboardPreview, Gauge } from './widgets';

export interface Action {
  label: string;
  to: string;
}

export interface HeroCopy {
  eyebrow?: string;
  title: string;
  /** The last word or words of the title, set apart: in the accent, or in italic serif. */
  key?: string;
  sub: string;
  primary: Action;
  secondary?: Action;
}

function Title({ hero, className = '' }: { hero: HeroCopy; className?: string }) {
  return (
    <h1 className={'look-title ' + className}>
      {hero.title} {hero.key && <span className="look-key">{hero.key}</span>}
    </h1>
  );
}

function Actions({ hero, centre }: { hero: HeroCopy; centre?: boolean }) {
  return (
    <div className={'mt-9 flex flex-wrap gap-3 ' + (centre ? 'justify-center' : '')}>
      <Link to={hero.primary.to} className="look-btn">
        {hero.primary.label}
      </Link>
      {hero.secondary && (
        <Link to={hero.secondary.to} className="look-btn look-quiet-btn">
          {hero.secondary.label}
        </Link>
      )}
    </div>
  );
}

/**
 * What the hero's drawing of the product shows: this app's own things (its sections, what it counts, what happens in
 * it), from site.preview in src/data/site.ts, never one sample shared by every app (21 Nov: a notes app showed
 * the same four made-up figures as every other app).
 */
export interface Preview {
  menu: readonly string[];
  figures: readonly { label: string; value: string; delta: string }[];
  chart: string;
  list: readonly string[];
}

const LINES = [
  [12, 18, 15, 22, 28, 26, 34, 38, 36, 44, 48, 52],
  [10, 14, 16, 19, 22, 25, 28, 31, 34, 37, 40, 43],
];

/** A huge headline on a deep band with a beam of the accent, and a frosted card with one figure and its trend. */
export function HeroGlassKpi({ hero, preview }: { hero: HeroCopy; preview: Preview }) {
  const figure = preview.figures[0]!;
  const bars = [4, 7, 5, 9, 6, 11, 8, 12, 7, 10, 14, 9, 13, 16, 11, 15, 18, 12, 17, 20, 14, 19];
  return (
    <section className="look-band look-hero">
      <span className="look-beam" aria-hidden="true" />
      <div className="relative mx-auto grid max-w-6xl items-end gap-12 px-5 pb-20 pt-40 md:grid-cols-[1.25fr_1fr] md:pb-28 md:pt-48">
        <div>
          {hero.eyebrow && <span className="look-eyebrow">{hero.eyebrow}</span>}
          <Title hero={hero} className="mt-6 max-w-2xl" />
          <p className="look-quiet mt-6 max-w-md text-lg">{hero.sub}</p>
          <Actions hero={hero} />
        </div>
        <div className="look-card w-full max-w-sm p-6 md:justify-self-end" aria-hidden="true">
          <p className="flex items-center justify-between gap-3 text-sm">
            {figure.label}
            <em className="text-[10px] not-italic uppercase tracking-[0.08em] opacity-70">Preview</em>
          </p>
          <p className="mt-3 font-display text-5xl tabular-nums tracking-tight">{figure.value}</p>
          <p className="mt-3 flex items-center gap-2 text-xs">
            <span className="rounded-md bg-white/15 px-2 py-0.5">{figure.delta}</span>
            <span className="look-quiet">{preview.chart}</span>
          </p>
          <div className="mt-6 flex h-24 items-end gap-[3px]">
            {bars.map((b, i) => (
              <span key={i} className="flex-1 rounded-sm bg-current opacity-80" style={{ height: (b / 20) * 100 + '%' }} />
            ))}
          </div>
          <p className="look-quiet mt-2 flex justify-between text-[11px]">
            <span>Week 1</span>
            <span>Week 2</span>
            <span>Week 3</span>
            <span>Week 4</span>
          </p>
        </div>
      </div>
    </section>
  );
}

/** Centred words over the product: a dashboard in a frame, with a glow of the accent behind it. */
export function HeroProductGlow({ hero, brand, preview }: { hero: HeroCopy; brand: string; preview: Preview }) {
  return (
    <section className="look-band look-hero">
      <div className="mx-auto max-w-6xl px-5 pb-6 pt-40 text-center sm:pt-44">
        {hero.eyebrow && <span className="look-eyebrow">{hero.eyebrow}</span>}
        <Title hero={hero} className="mx-auto mt-6 max-w-4xl" />
        <p className="look-quiet mx-auto mt-6 max-w-xl text-lg">{hero.sub}</p>
        <Actions hero={hero} centre />
        <div className="look-proof mt-16" aria-hidden="true">
          <span className="look-glow" />
          <div className="look-card look-frame">
            <div className="look-frame-bar">
              <span />
              <span />
              <span />
            </div>
            <DashboardPreview brand={brand} figures={preview.figures} lines={LINES} list={preview.list} menu={preview.menu} chart={preview.chart} />
          </div>
        </div>
      </div>
    </section>
  );
}

/** The product in a rounded canvas, with cards tilted off its corners: a figure, a person, a chart. */
export function HeroFloatingCards({ hero, brand, preview }: { hero: HeroCopy; brand: string; preview: Preview }) {
  return (
    <section className="look-band look-hero">
      <div className="mx-auto max-w-6xl px-5 pb-10 pt-16 text-center sm:pt-24">
        {hero.eyebrow && <span className="look-eyebrow">{hero.eyebrow}</span>}
        <Title hero={hero} className="mx-auto mt-6 max-w-4xl" />
        <p className="look-quiet mx-auto mt-6 max-w-xl text-lg">{hero.sub}</p>
        <Actions hero={hero} centre />
        <div className="look-proof mt-16 text-left" aria-hidden="true">
          <div className="look-card look-frame">
            <DashboardPreview brand={brand} figures={preview.figures.slice(0, 3)} lines={LINES} list={preview.list} menu={preview.menu} chart={preview.chart} />
          </div>
          <div className="look-card look-float look-float-a">
            <p className="flex items-center gap-2 font-display text-xl tabular-nums">
              <span className="grid size-7 place-items-center rounded-full bg-accent text-sm text-on-accent">+</span>
              {(preview.figures[1] ?? preview.figures[0]!).value} {(preview.figures[1] ?? preview.figures[0]!).label.toLowerCase()}
            </p>
          </div>
          <div className="look-card look-float look-float-b">
            <p className="text-xs font-semibold">{preview.chart}</p>
            <MiniBars values={[3, 6, 2, 7, 5, 4]} label={preview.chart} />
          </div>
          <div className="look-card look-float look-float-c">
            <p className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-full bg-accent-soft font-semibold text-accent-text">{brand.slice(0, 1)}</span>
              <span>
                <span className="block text-sm font-semibold">{preview.list[0]}</span>
                <span className="look-quiet block text-xs">Just now</span>
              </span>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Words on the left, a control panel on the right (tabs, a dial, switches, scenes), in one rounded frame. */
export function HeroSplitControl({ hero, foot }: { hero: HeroCopy; foot?: string }) {
  return (
    <section className="px-3 py-3">
      <div className="look-split mx-auto grid max-w-7xl overflow-hidden rounded-[32px] md:grid-cols-2">
        <div className="flex flex-col justify-between gap-12 bg-paper p-8 md:p-14">
          <div className="pt-6 md:pt-16">
            {hero.eyebrow && <p className="text-muted">{hero.eyebrow}</p>}
            <Title hero={hero} className="mt-4 text-ink" />
            <p className="mt-6 max-w-md text-lg text-muted">{hero.sub}</p>
            <Actions hero={hero} />
          </div>
          {foot && <p className="max-w-md text-sm text-muted">{foot}</p>}
        </div>
        <div className="grid content-center gap-4 bg-surface-2 p-6 md:p-10" aria-hidden="true">
          <div className="flex flex-wrap gap-2 rounded-full bg-surface p-1.5 shadow-card">
            {['Overview', 'Live', 'Devices', 'Assistant'].map((t, i) => (
              <span key={t} className={'rounded-full px-4 py-2 text-sm ' + (i === 1 ? 'bg-ink text-paper' : 'text-ink')}>
                {t}
              </span>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-card bg-surface p-5 shadow-card">
              <Gauge value={22} min={10} max={30} unit="°" label="Temperature" />
            </div>
            <div className="grid gap-4">
              <div className="rounded-card bg-surface p-4 shadow-card">
                <p className="text-sm font-semibold text-ink">Morning</p>
                <p className="text-xs text-muted">7 things on</p>
              </div>
              <div className="rounded-card bg-ink p-4 text-paper shadow-card">
                <p className="text-sm font-semibold">Night</p>
                <p className="text-xs opacity-70">2 things on</p>
              </div>
            </div>
          </div>
          {['Living room', 'Kitchen', 'Bedroom'].map((room, i) => (
            <div key={room} className="flex items-center justify-between rounded-card bg-surface px-5 py-4 shadow-card">
              <span>
                <span className="block text-sm font-semibold text-ink">{room}</span>
                <span className="block text-xs text-muted">{i + 2} on · 18 kWh</span>
              </span>
              <span className={'relative h-6 w-11 rounded-full ' + (i === 1 ? 'bg-surface-2' : 'bg-accent')}>
                <span className={'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow ' + (i === 1 ? 'left-0.5' : 'left-[22px]')} />
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** What the drawn picture of the hero lists, from site.art: this app's own things, marked an example. */
export interface Art {
  title: string;
  rows: readonly { label: string; value: string }[];
}

/** A headline that ends in italic serif, an arch-topped picture beside it, and a small card of this week's pick. */
export function HeroEditorial({
  hero,
  image,
  pick,
  art,
  points = [],
}: {
  hero: HeroCopy;
  image?: { src: string; alt: string };
  pick?: { label: string; title: string; note: string };
  art?: Art;
  points?: readonly { title: string }[];
}) {
  return (
    <section className="look-band look-hero">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-16 md:grid-cols-[1.1fr_1fr] md:py-24">
        <div>
          {hero.eyebrow && <span className="look-eyebrow">{hero.eyebrow}</span>}
          <Title hero={hero} className="mt-6" />
          <p className="look-quiet mt-6 max-w-md text-lg">{hero.sub}</p>
          <Actions hero={hero} />
        </div>
        <div className="relative">
          <div className="look-arch aspect-[4/5] w-full overflow-hidden">
            {image && image.src ? (
              <img src={image.src} alt={image.alt} className="h-full w-full object-cover" />
            ) : (
              // Until the business's own photo is set (hero.image in src/data/site.ts): a drawing of what happens there
              // (site.art), in its own colours. One giant initial stood here, and every landing page looked alike and
              // unfinished (14 Dec). Centred, clear of an arch's round top and of the pick card over the bottom corner.
              <div className="look-arch-fill flex h-full w-full flex-col items-center justify-center gap-5 px-6 pb-28 pt-20 sm:px-10">
                {art && art.rows.length > 0 && (
                  <div className="look-card w-full max-w-sm p-5 text-left" aria-hidden="true">
                    <p className="flex items-center justify-between gap-3">
                      <span className="font-display text-lg">{art.title}</span>
                      <em className="text-[10px] not-italic uppercase tracking-[0.08em] opacity-60">Example</em>
                    </p>
                    <ul className="mt-3 grid gap-2">
                      {art.rows.slice(0, 4).map((row, i) => (
                        <li key={row.label} className="flex items-center justify-between gap-3 border-t border-line pt-2 text-sm">
                          <span className="flex min-w-0 items-center gap-2.5">
                            <span className={'size-2 shrink-0 rounded-full ' + (i % 2 ? 'bg-line' : 'bg-accent')} />
                            <span className="truncate tabular-nums">{row.label}</span>
                          </span>
                          <span className="look-chip">{row.value}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {!art && points.length > 0 && (
                  <ul className="flex max-w-xs flex-wrap justify-center gap-2" aria-label="What we offer">
                    {points.slice(0, 3).map((p) => (
                      <li key={p.title} className="look-chip">{p.title}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
          {pick && (
            <div className="absolute -bottom-6 left-4 max-w-[220px] rounded-card bg-ink p-5 text-paper shadow-card">
              <p className="text-xs opacity-70">{pick.label}</p>
              <p className="mt-2 font-display text-xl">{pick.title}</p>
              <p className="mt-2 text-xs opacity-70">{pick.note}</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/**
 * One calm column: the headline, a line, the next step and three things it does, with no drawing of the product. For a
 * personal tool (notes, a habit, a journal) whose knowledge recommends a minimal single column, so it does not open
 * like a SaaS product (22 Nov: every kind of app opened with the same dashboard drawing).
 */
export function HeroMinimal({ hero, points }: { hero: HeroCopy; points: readonly { title: string; text: string }[] }) {
  return (
    <section className="look-band look-hero">
      <div className="mx-auto max-w-3xl px-5 pb-20 pt-28 text-center md:pt-36">
        {hero.eyebrow && <span className="look-eyebrow">{hero.eyebrow}</span>}
        <Title hero={hero} className="mx-auto mt-6 max-w-2xl" />
        <p className="look-quiet mx-auto mt-6 max-w-xl text-lg">{hero.sub}</p>
        <Actions hero={hero} centre />
        <ul className="mx-auto mt-14 grid max-w-2xl gap-6 text-left sm:grid-cols-3">
          {points.slice(0, 3).map((point) => (
            <li key={point.title}>
              <p className="font-semibold">{point.title}</p>
              <p className="look-quiet mt-1 text-sm">{point.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** What it does, in cards of two sizes: the first one wide, with its own small picture. */
export function FeatureBento({ title, eyebrow, features, icons = [] }: { title: string; eyebrow?: string; features: readonly { title: string; text: string }[]; icons?: ReactNode[] }) {
  return (
    <section className="mx-auto max-w-6xl px-5 py-20">
      {eyebrow && <span className="look-eyebrow look-eyebrow-page">{eyebrow}</span>}
      <h2 className="mt-4 max-w-2xl font-display text-4xl tracking-tight text-ink sm:text-5xl">{title}</h2>
      <div className="look-bento mt-10">
        {features.map((feature, i) => (
          <article key={feature.title} className={'rounded-card border border-card-line bg-surface p-6 shadow-card ' + (i === 0 ? 'flex flex-col justify-between gap-8' : '')}>
            <div>
              <span className="look-icon">{icons[i] ?? <Dot />}</span>
              <h3 className="mt-5 text-lg font-semibold text-ink">{feature.title}</h3>
              <p className="mt-2 text-muted">{feature.text}</p>
            </div>
            {i === 0 && (
              <div className="rounded-xl bg-surface-2 p-4" aria-hidden="true">
                <MiniBars values={[3, 5, 4, 7, 6, 9, 8, 11]} label={feature.title} />
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

function Dot() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M5 12l4 4 10-10" />
    </svg>
  );
}

/** How it works, three steps joined by a dotted line, each in a round icon. */
export function Steps({ title, steps }: { title: string; steps: readonly { title: string; text: string }[] }) {
  return (
    <section className="mx-auto max-w-6xl px-5 py-20 text-center">
      <h2 className="font-display text-4xl tracking-tight text-ink sm:text-5xl">{title}</h2>
      <ol className="relative mt-14 grid gap-10 sm:grid-cols-3">
        <span className="look-steps-line" aria-hidden="true" />
        {steps.map((step, i) => (
          <li key={step.title} className="relative">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-card-line bg-surface font-display text-lg text-ink shadow-card">{'0' + (i + 1)}</span>
            <h3 className="mt-5 text-lg font-semibold text-ink">{step.title}</h3>
            <p className="mx-auto mt-2 max-w-xs text-muted">{step.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export interface Plan {
  name: string;
  price: string;
  per?: string;
  note: string;
  points: readonly string[];
  action: Action;
  /** The one to choose: marked, and its button in the accent. */
  popular?: boolean;
}

/** Plans side by side, the middle one marked and lifted. */
export function Pricing({ title, sub, plans }: { title: string; sub?: string; plans: readonly Plan[] }) {
  return (
    <section className="mx-auto max-w-6xl px-5 py-20">
      <div className="text-center">
        <h2 className="font-display text-4xl tracking-tight text-ink sm:text-5xl">{title}</h2>
        {sub && <p className="mx-auto mt-3 max-w-xl text-muted">{sub}</p>}
      </div>
      <div className="mt-12 grid items-start gap-5 md:grid-cols-3">
        {plans.map((plan) => (
          <article key={plan.name} className={'relative rounded-card border p-7 ' + (plan.popular ? 'look-popular border-transparent shadow-card md:-mt-4' : 'border-card-line bg-surface text-ink')}>
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">{plan.name}</h3>
              {plan.popular && <span className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-on-accent">Popular</span>}
            </div>
            <p className="mt-6 font-display text-5xl tabular-nums tracking-tight">
              {plan.price}
              {plan.per && <span className={'ml-1 text-base ' + (plan.popular ? 'look-quiet' : 'text-muted')}>{plan.per}</span>}
            </p>
            <p className={'mt-2 text-sm ' + (plan.popular ? 'look-quiet' : 'text-muted')}>{plan.note}</p>
            <Link to={plan.action.to} className={'look-btn mt-6 w-full ' + (plan.popular ? '' : 'look-quiet-btn')}>
              {plan.action.label}
            </Link>
            <ul className="mt-6 grid gap-3 text-sm">
              {plan.points.map((point) => (
                <li key={point} className="flex gap-2">
                  <span className={plan.popular ? 'look-key' : 'text-accent-text'} aria-hidden="true">
                    ✓
                  </span>
                  {point}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}

/** What each plan includes, row by row: a tick, a dash, or the words. */
export function Comparison({ plans, rows }: { plans: readonly string[]; rows: readonly { label: string; values: readonly (boolean | string)[] }[] }) {
  return (
    <section className="mx-auto max-w-6xl overflow-x-auto px-5 py-10">
      <table className="w-full min-w-[560px] border-collapse text-sm">
        <thead>
          <tr>
            <th className="py-3 text-left font-semibold text-ink">Compare</th>
            {plans.map((p) => (
              <th key={p} className="py-3 text-center font-semibold text-ink">
                {p}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-t border-line">
              <td className="py-3 text-ink">{row.label}</td>
              {row.values.map((v, i) => (
                <td key={i} className="py-3 text-center text-muted">
                  {v === true ? <span className="text-success">✓</span> : v === false ? <span aria-label="no">—</span> : v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** What people say, in cards of different heights. */
export function Testimonials({ title, quotes }: { title: string; quotes: readonly { text: string; name: string; role: string }[] }) {
  return (
    <section className="mx-auto max-w-6xl px-5 py-20">
      <h2 className="text-center font-display text-4xl tracking-tight text-ink sm:text-5xl">{title}</h2>
      <div className="mt-12 columns-1 gap-5 sm:columns-2 lg:columns-3">
        {quotes.map((q) => (
          <figure key={q.name} className="mb-5 break-inside-avoid rounded-card border border-card-line bg-surface p-6 shadow-card">
            <blockquote className="text-ink">{q.text}</blockquote>
            <figcaption className="mt-5 flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-accent-soft font-semibold text-accent-text">
                {q.name
                  .split(' ')
                  .map((w) => w[0])
                  .join('')
                  .slice(0, 2)}
              </span>
              <span>
                <span className="block text-sm font-semibold text-ink">{q.name}</span>
                <span className="block text-xs text-muted">{q.role}</span>
              </span>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

/** The closing call to action: a panel in the accent, with two small cards floating at its edges. */
export function CtaPanel({ title, sub, action }: { title: string; sub?: string; action: Action }) {
  return (
    <section className="px-3 py-10">
      <div className="look-cta relative mx-auto max-w-6xl overflow-hidden rounded-[32px] px-6 py-20 text-center">
        <div className="relative z-10">
          <h2 className="look-title mx-auto max-w-3xl">{title}</h2>
          {sub && <p className="mx-auto mt-4 max-w-md opacity-80">{sub}</p>}
          <Link to={action.to} className="look-btn mt-8">
            {action.label}
          </Link>
        </div>
        <div className="look-cta-card left-6 top-10 -rotate-6 max-md:hidden" aria-hidden="true">
          <MiniBars values={[2, 5, 3, 6, 4, 7]} label="" />
        </div>
        <div className="look-cta-card bottom-10 right-8 rotate-6 max-md:hidden" aria-hidden="true">
          <Pill tone="success">All set</Pill>
        </div>
      </div>
    </section>
  );
}

/** The footer: what it is, the links in columns, and the name set very large along the bottom. */
export function BigFooter({ name, description, columns }: { name: string; description: string; columns: readonly { title: string; links: readonly Action[] }[] }) {
  const year = new Date().getFullYear();
  return (
    <footer className="look-band overflow-hidden">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 pt-16 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div>
          <p className="font-display text-xl">{name}</p>
          <p className="look-quiet mt-3 max-w-xs text-sm">{description}</p>
        </div>
        {columns.map((col) => (
          <div key={col.title}>
            <p className="text-sm font-semibold">{col.title}</p>
            <ul className="mt-3 grid gap-2 text-sm">
              {col.links.map((link) => (
                <li key={link.to + link.label}>
                  <Link to={link.to} className="look-quiet hover:underline">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="look-wordmark" aria-hidden="true">
        {name}
      </p>
      <p className="look-quiet mx-auto max-w-6xl px-5 pb-8 text-xs">
        © {year} {name}
      </p>
    </footer>
  );
}

/*
 * More ways to lay the same words out (the owner, 28 Nov: every landing page came out hero, bento, three steps, panel).
 * Which ones a page uses is picked by create_project for the product (landingTsx); each takes the words from site.ts.
 */

/** What it does as alternating rows: a large numbered tile on one side, its words on the other. */
export function FeatureRows({ title, eyebrow, features, icons = [] }: { title: string; eyebrow?: string; features: readonly { title: string; text: string }[]; icons?: ReactNode[] }) {
  return (
    <section className="mx-auto max-w-6xl px-5 py-20">
      {eyebrow && <p className="text-sm font-medium text-muted">{eyebrow}</p>}
      <h2 className="mt-3 max-w-2xl font-display text-4xl tracking-tight text-ink sm:text-5xl">{title}</h2>
      <div className="mt-12 grid gap-6">
        {features.map((feature, i) => (
          <article key={feature.title} className={'grid items-center gap-6 rounded-card border border-card-line bg-surface p-6 shadow-card md:grid-cols-2 md:p-10 ' + (i % 2 ? 'md:[&>*:first-child]:order-2' : '')}>
            <div className="grid aspect-[16/10] place-items-center rounded-2xl bg-surface-2 text-accent-text" aria-hidden="true">
              <span className="grid size-16 place-items-center rounded-2xl bg-accent-soft">{icons[i] ?? <span className="font-display text-2xl">{'0' + (i + 1)}</span>}</span>
            </div>
            <div>
              <p className="text-sm font-medium text-muted">{'0' + (i + 1)}</p>
              <h3 className="mt-2 font-display text-2xl tracking-tight text-ink md:text-3xl">{feature.title}</h3>
              <p className="mt-3 max-w-md text-muted">{feature.text}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

/** What it does as a quiet grid, no cards: an icon, a title and a line each, between hairlines. */
export function FeatureGrid({ title, eyebrow, features, icons = [] }: { title: string; eyebrow?: string; features: readonly { title: string; text: string }[]; icons?: ReactNode[] }) {
  return (
    <section className="mx-auto max-w-6xl px-5 py-20">
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] md:items-end">
        <h2 className="max-w-md font-display text-4xl tracking-tight text-ink sm:text-5xl">{title}</h2>
        {eyebrow && <p className="max-w-lg text-muted md:justify-self-end">{eyebrow}</p>}
      </div>
      <div className="mt-12 grid border-t border-line sm:grid-cols-2 lg:grid-cols-3">
        {features.map((feature, i) => (
          <article key={feature.title} className="border-b border-line py-8 sm:pr-8">
            <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent-text" aria-hidden="true">{icons[i] ?? <Dot />}</span>
            <h3 className="mt-5 text-lg font-semibold text-ink">{feature.title}</h3>
            <p className="mt-2 text-muted">{feature.text}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

/** How it works as a vertical timeline: a numbered dot on a line, each step beside it. */
export function StepsTimeline({ title, steps }: { title: string; steps: readonly { title: string; text: string }[] }) {
  return (
    <section className="mx-auto grid max-w-6xl gap-10 px-5 py-20 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <h2 className="font-display text-4xl tracking-tight text-ink sm:text-5xl md:sticky md:top-24 md:self-start">{title}</h2>
      <ol className="relative grid gap-10 border-l border-line pl-8">
        {steps.map((step, i) => (
          <li key={step.title} className="relative">
            <span className="absolute -left-[3.05rem] grid size-9 place-items-center rounded-full border border-card-line bg-surface text-sm font-semibold text-ink shadow-card">{i + 1}</span>
            <h3 className="text-lg font-semibold text-ink">{step.title}</h3>
            <p className="mt-2 max-w-md text-muted">{step.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The next step as a full-width band: the words on one side, the button on the other. */
export function CtaBand({ title, sub, action }: { title: string; sub?: string; action: Action }) {
  return (
    <section className="border-y border-line bg-accent-soft">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-5 py-14">
        <div className="max-w-xl">
          <h2 className="font-display text-3xl tracking-tight text-ink sm:text-4xl">{title}</h2>
          {sub && <p className="mt-2 text-muted">{sub}</p>}
        </div>
        <Link to={action.to} className="look-btn">
          {action.label}
        </Link>
      </div>
    </section>
  );
}

/** A strip of short, true things about the product (kept on this device, works on a phone), right under the hero. */
export function FactStrip({ facts }: { facts: readonly string[] }) {
  return (
    <section className="border-y border-line">
      <ul className="mx-auto flex max-w-6xl flex-wrap justify-center gap-x-10 gap-y-3 px-5 py-6 text-sm text-muted">
        {facts.map((fact) => (
          <li key={fact} className="flex items-center gap-2">
            <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
            {fact}
          </li>
        ))}
      </ul>
    </section>
  );
}
`;
