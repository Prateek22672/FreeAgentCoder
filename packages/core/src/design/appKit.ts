/**
 * The building blocks of an app's screens, written into every app whose design was composed (src/components/ui.tsx):
 * the patterns that recur across the twelve app screens a person chose as the standard (KPI cards with a delta and a
 * row of mini bars, status pills, filter chips with counts, time-range pills, a date strip, a search card as the hero,
 * result rows with a route line, an empty state). Tested parts the model composes, as make_deck's layouts are for a
 * deck; they use only the theme's tokens, so each app's family restyles them. Keyboard and screen-reader ready.
 */
import { iconSource } from './deskFrame';

/**
 * The kit's parts with their exact props, for the agent: with only their names, a model read ui.tsx (406 lines) a dozen
 * times in parts to find them and still passed props they do not take (22 Nov, the pet salon release check: about 15
 * steps and two rounds of type errors). Kept short: it rides in AGENTS.md and the create_project result.
 */
export const KIT_API = [
  "The kit, exactly (import from 'src/components/ui' by a relative path; there is no need to read ui.tsx or widgets.tsx):",
  "- Button({ variant: 'primary'|'secondary'|'ghost'|'link'|'danger', size: 'sm'|'md'|'lg'|'icon', icon: an icon name, onClick, disabled, type, aria-label }); its words are its children. A link that looks like a button: <Button asChild><Link to=\"/book\">Book</Link></Button>.",
  "- Card({ className, as: 'section'|'div'|'li'|'article' }), PageHeader({ eyebrow, title, actions }), EmptyState({ title, text, action }).",
  "- Field({ label, hint, error }); Input and Textarea({ label, hint, error, and the element's own props }); Select({ label, options: string[] or { value, label }[], value, onValueChange }).",
  "- Badge({ tone: 'quiet'|'accent'|'success'|'warning'|'danger' }), Pill({ tone: 'neutral'|'accent'|'success'|'warning'|'danger' }).",
  '- ConfirmDialog({ open, title, text, confirmLabel, onConfirm, onCancel }): before a delete or a cancel.',
  '- Dialog (also Modal)({ open, title, description, footer, onClose or onOpenChange, children }): a form or details over the page.',
  '- StatCard({ label, value, delta: number, trend: number[] }), KpiTile({ label, value, note, trend }), Chips({ label, options: { value, label, count }[], selected, onToggle }), Segmented({ label, options, value, onChange }).',
  '- AreaChart({ labels, series: { name, values }[], curve, fill: soft|hatched|none, target, marker: index, ends }), BarChart({ labels, values, variant: solid|soft|hatched|dots|thin, highlight: index, target }), Donut({ label, total, parts: { name, value }[] }), Gauge({ value, label, unit, variant: ticks|arc|segments }), SegmentBar({ parts, variant: solid|ticks|capsules }), RankedList({ items: { name, value }[] }), MiniCalendar({ marked: day numbers }).',
  '- KpiHero({ label, value, unit, delta, values, labels, chart: line|bars, tone: surface|accent, note }): the one big figure with its chart. KpiChart({ label, value, delta, chart: spark|bars|dots|rings|share, values or parts }): a tile with a small chart. HeaderBand({ title, sub, tone: accent|ink|soft, image, figures, actions }). DataTable({ title, columns: { key, label, kind: text|person|status|number|date }[], rows }), AvatarList({ items: { name, sub, value, status }[] }), StatusPill({ status }), PromptCard({ suggestions, onAsk }) only where the app can answer.',
  '- Icon({ name, className }), names: plus, minus, x, check, edit, pencil, trash-2, search, filter, calendar, user, phone, bookings, settings, tag, download, send, receipt, package, shopping-cart, trending-up, info, alert-triangle, chevron-right, arrow-left, sparkles.',
  "- Any other icon: import it by name from lucide-react, which the starter has (import { PawPrint, Scissors, CalendarDays } from 'lucide-react'; <PawPrint className=\"size-4\" aria-hidden />). Icons, never emoji, in the app's screens.",
].join('\n');

export const APP_KIT_TSX = String.raw`import { cloneElement, isValidElement, useEffect, useRef, type ComponentProps, type HTMLAttributes, type ReactNode } from 'react';

// The dashboard parts, from here too: models import them from either file (21 Nov: "KpiTile" from ui failed a build).
export { AreaChart, Avatar, AvatarList, BarChart, DataTable, Donut, Gauge, HeaderBand, KpiChart, KpiHero, KpiTile, MiniCalendar, PromptCard, RankedList, RingRow, SegmentBar, SparkLine, StatusPill, TaskList, ToggleRow, Wave } from './widgets';

/**
 * This app's building blocks: compose screens from these, styled only by the tokens in src/index.css, so every screen
 * keeps the app's design. Add a variant here rather than restyling one in a page.
 */

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

/** A surface for one piece of the screen. */
export function Card({ children, className, as: Tag = 'section', ...rest }: { children?: ReactNode; className?: string; as?: 'section' | 'div' | 'li' | 'article' } & Omit<HTMLAttributes<HTMLElement>, 'children' | 'className'>) {
  // role, id, aria-label, onClick… pass through (22 Nov: role="listitem" on a Card failed the pet salon's build).
  return <Tag {...rest} className={cx('card min-w-0 rounded-card border border-card-line bg-surface p-5 shadow-card', className)}>{children}</Tag>;
}

/** A page's title, a quiet line above it, and its actions on the right. */
export function PageHeader({ eyebrow, title, actions }: { eyebrow?: ReactNode; title: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="mb-1 text-sm text-muted">{eyebrow}</p>}
        <h1 className="text-balance text-3xl tracking-tight text-ink">{title}</h1>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

const VARIANTS = {
  primary: 'bg-accent text-on-accent hover:opacity-90',
  secondary: 'border border-line-strong bg-surface text-ink hover:bg-surface-2',
  ghost: 'text-ink hover:bg-surface-2',
  link: 'px-0 text-accent-text underline-offset-4 hover:underline',
  danger: 'bg-danger text-white hover:opacity-90',
} as const;
/** The names models use for the same looks (shadcn's among them). */
const VARIANT_OF: Record<string, keyof typeof VARIANTS> = { default: 'primary', primary: 'primary', accent: 'primary', success: 'primary', secondary: 'secondary', outline: 'secondary', neutral: 'secondary', quiet: 'secondary', ghost: 'ghost', link: 'link', danger: 'danger', destructive: 'danger', warning: 'danger' };
const SIZES = { sm: 'min-h-8 px-3 text-xs', md: 'min-h-10 px-4 text-sm', lg: 'min-h-12 px-6 text-base', icon: 'size-10 p-0' } as const;

/**
 * The one main action of a screen (primary), or a quieter one beside it (secondary, ghost, link), or danger. An icon by
 * its name (icon="plus") or as an element; every button attribute (className, title, aria-label…) passes through.
 */
export function Button({ children, label: text, variant, tone, quiet, size = 'md', icon, className, type = 'button', asChild, 'aria-label': named, ...rest }: { children?: ReactNode; label?: ReactNode; variant?: string; tone?: string; quiet?: boolean; size?: keyof typeof SIZES | (string & {}); icon?: IconName | (string & {}) | ReactNode; asChild?: boolean } & Omit<ComponentProps<'button'>, 'children'>) {
  // The names models reach for: tone="danger" for variant, label="Save" for the words (22 Nov: both failed a type check).
  const look = VARIANTS[VARIANT_OF[quiet ? 'quiet' : (variant ?? tone ?? 'primary')] ?? 'primary'];
  if (children == null && text != null) children = text;
  const classes = cx(
    'btn inline-flex items-center justify-center gap-2 rounded-full font-semibold transition disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
    SIZES[size as keyof typeof SIZES] ?? SIZES.md,
    look,
    className,
  );
  // shadcn's asChild, which models use for a link that looks like a button: <Button asChild><Link to="/book">Book</Link></Button>
  // (22 Nov: it failed the pet salon's build). The link keeps its own props and takes the button's look.
  if (asChild && isValidElement<{ className?: string }>(children)) {
    return cloneElement(children, { className: cx(classes, children.props.className) });
  }
  // An icon with no words still has a name for screen readers: its title, or the icon's own name.
  const label = named ?? (children == null || children === false ? rest.title ?? (typeof icon === 'string' ? icon.replace(/-/g, ' ') : undefined) : undefined);
  return (
    <button
      type={type}
      aria-label={label}
      {...rest}
      className={classes}
    >
      {typeof icon === 'string' ? <Icon name={icon} className="size-4" /> : icon}
      {children}
    </button>
  );
}

/** A small count or state beside a title: neutral, or a colour that means something. */
const BADGES = { quiet: 'bg-surface-2 text-muted', neutral: 'bg-surface-2 text-muted', detail: 'bg-detail/20 text-ink', accent: 'bg-accent-soft text-accent-text', success: 'bg-success/10 text-success', warning: 'bg-warning/10 text-warning', danger: 'bg-danger/10 text-danger' } as const;
export function Badge({ children, tone = 'quiet', className }: { children: ReactNode; tone?: keyof typeof BADGES | (string & {}); className?: string }) {
  return <span className={cx('kit-badge inline-flex min-w-6 items-center justify-center rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums', BADGES[tone as keyof typeof BADGES] ?? BADGES.quiet, className)}>{children}</span>;
}

const FIELD = 'kit-field min-h-11 w-full rounded-xl border border-line-strong bg-surface px-3.5 text-sm text-ink placeholder:text-muted focus:outline-2 focus:outline-offset-1 focus:outline-accent disabled:opacity-60';

/** A label over its control, with a hint or an error under it. */
export function Field({ label, hint, error, children, className }: { label?: ReactNode; hint?: ReactNode; error?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx('grid gap-1.5 text-sm font-medium text-ink', className)}>
      {label}
      {children}
      {error ? <span role="alert" className="text-xs font-normal text-danger">{error}</span> : hint ? <span className="text-xs font-normal text-muted">{hint}</span> : null}
    </label>
  );
}

/** A text, number, date or search input; with a label, hint or error it comes in its own Field. */
export function Input({ label, hint, error, className, ...rest }: { label?: ReactNode; hint?: ReactNode; error?: ReactNode } & ComponentProps<'input'>) {
  const input = <input aria-invalid={error ? true : undefined} {...rest} className={cx(FIELD, error ? 'border-danger' : '', className)} />;
  return label || hint || error ? <Field label={label} hint={hint} error={error}>{input}</Field> : input;
}

/** A choice from a list: options as strings or { value, label }, or <option> children. */
export function Select({ label, hint, error, options, className, children, onValueChange, onChange, ...rest }: { label?: ReactNode; hint?: ReactNode; error?: ReactNode; options?: (string | { value: string; label: string })[]; onValueChange?: (value: string) => void } & ComponentProps<'select'>) {
  const select = (
    <select aria-invalid={error ? true : undefined} {...rest} onChange={(e) => { onChange?.(e); onValueChange?.(e.target.value); }} className={cx(FIELD, 'pr-8', className)}>
      {options ? options.map((o) => (typeof o === 'string' ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>)) : children}
    </select>
  );
  return label || hint || error ? <Field label={label} hint={hint} error={error}>{select}</Field> : select;
}

/** Longer text, a few lines high. */
export function Textarea({ label, hint, error, className, ...rest }: { label?: ReactNode; hint?: ReactNode; error?: ReactNode } & ComponentProps<'textarea'>) {
  const area = <textarea aria-invalid={error ? true : undefined} {...rest} className={cx(FIELD, 'min-h-24 py-2.5', className)} />;
  return label || hint || error ? <Field label={label} hint={hint} error={error}>{area}</Field> : area;
}

const TONES = {
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
  accent: 'text-accent-text',
  neutral: 'text-muted',
} as const;

/** A status in a few words ("Confirmed", "Pending", "Cancelled"), coloured by what it means. */
export function Pill({ tone = 'neutral', children, className }: { tone?: keyof typeof TONES | (string & {}); children: ReactNode; className?: string }) {
  return <span className={cx('kit-pill inline-flex items-center rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-semibold', TONES[tone as keyof typeof TONES] ?? TONES.neutral, className)}>{children}</span>;
}

/** A row of small bars for a trend, in the accent: the last one full. */
export function MiniBars({ values, label }: { values: number[]; label: string }) {
  const top = Math.max(...values, 1);
  return (
    <div className="mt-4 flex h-10 items-end gap-1" role="img" aria-label={label}>
      {values.map((v, i) => (
        <span key={i} className={cx('flex-1 rounded-t bg-accent', i === values.length - 1 ? 'opacity-100' : 'opacity-50')} style={{ height: String(Math.max(6, (v / top) * 100)) + '%' }} />
      ))}
    </div>
  );
}

/** A key figure: its label, the figure large, the change as a chip (up green, down red) and its trend. */
export function StatCard({ label, value, delta, trend, goodWhenDown }: { label: string; value: string; delta?: number; trend?: number[]; goodWhenDown?: boolean }) {
  const good = delta === undefined ? undefined : goodWhenDown ? delta <= 0 : delta >= 0;
  return (
    <Card>
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 font-display text-3xl tabular-nums lining-nums text-ink">{value}</p>
      {delta !== undefined && (
        <span className={cx('mt-2 inline-flex rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold', good ? 'text-success' : 'text-danger')}>
          {delta >= 0 ? '+' : ''}
          {delta}%
        </span>
      )}
      {trend && trend.length > 1 && <MiniBars values={trend} label={label + ' over time'} />}
    </Card>
  );
}

export interface Choice<T extends string> {
  value: T;
  label: string;
  /** How many there are, shown beside the label ("Hotels 24"). */
  count?: number;
}

/** Filter chips: several may be on at once, each with its count. */
export function Chips<T extends string>({ options, selected, onToggle, label }: { options: Choice<T>[]; selected: T[]; onToggle: (value: T) => void; label: string }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
      {options.map((o) => {
        const on = selected.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(o.value)}
            className={cx('rounded-full border px-3 py-1.5 text-sm transition', on ? 'border-accent bg-accent-soft font-semibold text-accent-text' : 'border-line text-ink hover:bg-surface-2')}
          >
            {o.label}
            {o.count !== undefined && <span className="ml-1.5 text-muted">{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** One choice of a few (7 days, 30 days, 90 days): the current one filled. */
export function Segmented<T extends string>({ options, value, onChange, label }: { options: Choice<T>[]; value: T; onChange: (value: T) => void; label: string }) {
  return (
    <div className="inline-flex gap-1 rounded-full bg-surface-2 p-1" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cx('rounded-full px-3 py-1 text-sm transition', o.value === value ? 'bg-accent font-semibold text-on-accent' : 'text-muted hover:text-ink')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const day = (d: Date) => d.toISOString().slice(0, 10);

/** The next days to pick one from, today first: the weekday small, the date large. */
export function DateStrip({ value, onChange, days = 7, from = new Date() }: { value: string; onChange: (isoDate: string) => void; days?: number; from?: Date }) {
  const list = Array.from({ length: days }, (_, i) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + i, 12));
  return (
    <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Pick a day">
      {list.map((d) => {
        const on = day(d) === value;
        return (
          <button
            key={day(d)}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(day(d))}
            className={cx('flex min-w-16 flex-col items-center rounded-card border px-3 py-2 transition', on ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface text-ink hover:bg-surface-2')}
          >
            <span className={cx('text-xs', on ? 'text-on-accent' : 'text-muted')}>{d.toLocaleDateString(undefined, { weekday: 'short' })}</span>
            <span className="text-lg font-semibold">{d.getDate()}</span>
          </button>
        );
      })}
    </div>
  );
}

export interface SearchField {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'date' | 'number';
  placeholder?: string;
}

/** The search as the hero: its fields side by side in one card, and one round button that searches. */
export function SearchCard({ fields, onSearch, label = 'Search' }: { fields: SearchField[]; onSearch: () => void; label?: string }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSearch();
      }}
      className="flex flex-col gap-3 rounded-card border border-card-line bg-surface p-3 shadow-card md:flex-row md:items-end"
      aria-label={label}
    >
      {fields.map((f) => (
        <label key={f.label} className="flex-1 rounded-card px-3 py-2 hover:bg-surface-2 focus-within:bg-surface-2 focus-within:outline-2 focus-within:outline-accent">
          <span className="block text-xs font-semibold uppercase tracking-wide text-muted">{f.label}</span>
          <input
            type={f.type ?? 'text'}
            value={f.value}
            placeholder={f.placeholder}
            onChange={(e) => f.onChange(e.target.value)}
            className="mt-0.5 w-full bg-transparent text-base text-ink placeholder:text-muted focus:outline-none"
          />
        </label>
      ))}
      <button type="submit" className="flex h-12 w-full items-center justify-center rounded-full bg-accent px-6 font-semibold text-on-accent md:w-12 md:px-0" aria-label={label}>
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <span className="ml-2 md:hidden">{label}</span>
      </button>
    </form>
  );
}

/** A result between two places or times, a dotted line between them, what it costs and one action. */
export function RouteRow({ from, to, fromNote, toNote, middle, price, action }: { from: string; to: string; fromNote?: string; toNote?: string; middle?: string; price?: string; action?: ReactNode }) {
  return (
    <Card as="li" className="flex flex-wrap items-center gap-5">
      <div className="min-w-0">
        <p className="text-lg font-semibold text-ink">{from}</p>
        {fromNote && <p className="text-sm text-muted">{fromNote}</p>}
      </div>
      <div className="flex min-w-24 flex-1 flex-col items-center gap-1" aria-hidden={!middle}>
        {middle && <span className="text-xs text-muted">{middle}</span>}
        <span className="w-full border-t-2 border-dotted border-line-strong" />
      </div>
      <div className="min-w-0 text-right">
        <p className="text-lg font-semibold text-ink">{to}</p>
        {toNote && <p className="text-sm text-muted">{toNote}</p>}
      </div>
      {(price || action) && (
        <div className="ml-auto flex items-center gap-4">
          {price && <p className="font-display text-xl text-ink">{price}</p>}
          {action}
        </div>
      )}
    </Card>
  );
}

/** What a screen says before there is anything on it, and what to do first. */
export function EmptyState({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="rounded-card border border-dashed border-line-strong px-6 py-12 text-center">
      <p className="text-balance font-display text-lg text-ink">{title}</p>
      {text && <p className="mx-auto mt-1 max-w-md text-pretty text-muted">{text}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

/**
 * Asks before anything that cannot be undone (delete, clear, cancel an order): the browser's own modal dialog, so focus
 * stays inside, Escape cancels and focus goes back to the button that opened it. The safe choice has the focus.
 */
export function ConfirmDialog({ open, title, text, confirmLabel = 'Delete', cancelLabel = 'Cancel', danger = true, onConfirm, onCancel }: { open: boolean; title: ReactNode; text?: ReactNode; confirmLabel?: string; cancelLabel?: string; danger?: boolean; onConfirm: () => void; onCancel: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="m-auto w-[min(92vw,26rem)] rounded-card border border-card-line bg-surface p-6 text-ink shadow-card backdrop:bg-ink/40"
      aria-labelledby="confirm-title"
    >
      <h2 id="confirm-title" className="text-balance font-display text-lg">{title}</h2>
      {text && <p className="mt-2 text-pretty text-sm text-muted">{text}</p>}
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={onCancel} autoFocus>
          {cancelLabel}
        </Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}

/**
 * A dialog for a form or details: Escape and its close button close it. It takes onClose, or shadcn's onOpenChange(false),
 * since models write either (22 Nov: a tuition app imported Dialog from here and its build failed on it).
 */
export function Dialog({ open, title, description, children, footer, onClose, onOpenChange, className }: { open: boolean; title?: ReactNode; description?: ReactNode; children?: ReactNode; footer?: ReactNode; onClose?: () => void; onOpenChange?: (open: boolean) => void; className?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => (onClose ? onClose() : onOpenChange?.(false));
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      className={cx('m-auto w-[min(92vw,32rem)] rounded-card border border-card-line bg-surface p-6 text-ink shadow-card backdrop:bg-ink/40', className)}
      aria-label={typeof title === 'string' ? title : undefined}
    >
      <div className="flex items-start justify-between gap-4">
        {title && <h2 className="text-balance font-display text-lg">{title}</h2>}
        <button type="button" onClick={close} aria-label="Close" className="-mr-2 -mt-1 rounded-full p-2 text-muted hover:bg-surface-2 hover:text-ink">
          ×
        </button>
      </div>
      {description && <p className="mt-1 text-pretty text-sm text-muted">{description}</p>}
      <div className="mt-4">{children}</div>
      {footer && <div className="mt-6 flex flex-wrap justify-end gap-2">{footer}</div>}
    </dialog>
  );
}

/** The same dialog under the other name models use. */
export const Modal = Dialog;
` + iconSource();
