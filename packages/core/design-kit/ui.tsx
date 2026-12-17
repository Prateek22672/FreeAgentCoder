/*
 * Fyxable kit: interface pieces. Import what you need, e.g.
 *   import { PillNav, Faq, StatStrip } from './kit/ui';
 */
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useInView, useParallax } from './motion';

/**
 * A floating pill navigation that stays readable everywhere: over any section
 * marked data-nav="light" it turns light, elsewhere it is dark. On phones the
 * links fold into a menu button.
 */
export function PillNav({ brand, links = [], cta }: { brand: ReactNode; links?: { href: string; label: string }[]; cta?: { href: string; label: string } }) {
  const [light, setLight] = useState(false);
  const [open, setOpen] = useState(false);
  const raf = useRef(0);
  useEffect(() => {
    const check = () => {
      raf.current = 0;
      const y = 36;
      setLight([...document.querySelectorAll('[data-nav="light"]')].some((el) => {
        const r = el.getBoundingClientRect();
        return r.top <= y && r.bottom >= y;
      }));
    };
    const schedule = () => {
      if (!raf.current) raf.current = requestAnimationFrame(check);
    };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    check();
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(raf.current);
    };
  }, []);
  return (
    <header className="k-nav">
      <nav className={`k-nav-pill${light ? ' light' : ''}${open ? ' open' : ''}`} aria-label="Main">
        <a className="k-nav-brand" href="#top">{brand}</a>
        <span className="k-nav-links">
          {links.map((link) => (
            <a key={link.href} href={link.href} onClick={() => setOpen(false)}>{link.label}</a>
          ))}
        </span>
        {links.length > 0 && (
          <button type="button" className="k-nav-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? 'Close' : 'Menu'}
          </button>
        )}
        {cta && <a className="k-nav-cta" href={cta.href}>{cta.label}</a>}
      </nav>
    </header>
  );
}

/**
 * A site's own top navigation instead of the floating pill: `bar` is fixed,
 * clear at the top and frosted once the page scrolls; `tab` hangs from the top
 * edge of the first section (put it inside a position:relative hero). The link
 * of the section on screen is marked. On phones a menu button opens
 * MenuOverlay. While the bar is clear, its text turns light over a dark
 * section and dark over a light one, by what is painted there, so it reads over
 * a light hero on a dark site and the other way round. Over a photo, where the
 * paint cannot tell, a section marked data-nav="dark" or "light" decides.
 */
const shadeCache = new Map<string, number[]>();
let pen: CanvasRenderingContext2D | null | undefined;
const rgba = (value: string) => {
  pen ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!pen) return [0, 0, 0, 0];
  if (!shadeCache.has(value)) {
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = 'rgba(0, 0, 0, 0)';
    pen.fillStyle = value;
    pen.fillRect(0, 0, 1, 1);
    shadeCache.set(value, [...pen.getImageData(0, 0, 1, 1).data]);
  }
  return shadeCache.get(value)!;
};

/**
 * 'dark' or 'light': what is really painted under a point, skipping one element (the nav itself); '' for a photo or
 * nothing painted. A hero labelled data-nav="light" that was dark made a weather page's nav dark on dark (17 Dec), so a
 * label counts only where the paint cannot tell.
 */
function toneAt(x: number, y: number, skip: Element | null): string {
  for (const el of document.elementsFromPoint(x, y)) {
    if (skip?.contains(el)) continue;
    if (/^(IMG|VIDEO|CANVAS|PICTURE|IFRAME)$/.test(el.tagName)) return '';
    const look = getComputedStyle(el);
    if (/url\(/.test(look.backgroundImage)) return '';
    const stops = look.backgroundImage.match(/(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\([^()]*\)/g) ?? [];
    const shades = [look.backgroundColor, ...stops].map(rgba).filter((c) => c[3] > 128).map(([r, g, b]) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255).sort((a, b) => a - b);
    if (shades.length) return shades[shades.length >> 1] < 0.5 ? 'dark' : 'light';
  }
  return '';
}

export function SiteNav({
  variant = 'bar',
  brand,
  links = [],
  cta,
  solidAfter = 40,
  menuFooter,
}: {
  variant?: 'bar' | 'tab';
  brand: ReactNode;
  links?: { href: string; label: string }[];
  cta?: { href: string; label: string };
  solidAfter?: number;
  menuFooter?: ReactNode;
}) {
  const [solid, setSolid] = useState(false);
  const [over, setOver] = useState<string | undefined>();
  const [active, setActive] = useState('');
  const [open, setOpen] = useState(false);
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    let raf = 0;
    const check = () => {
      raf = 0;
      setSolid(window.scrollY > solidAfter);
      // What is painted under the bar's middle line; where that cannot tell (a photo), the topmost marked section:
      // stacked sections overlap, the last one drawn wins.
      const under = [...document.querySelectorAll<HTMLElement>('[data-nav]')].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.top <= 40 && r.bottom >= 40;
      });
      setOver(toneAt(window.innerWidth / 2, 40, bar.current) || under.at(-1)?.dataset.nav);
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    check();
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(raf);
    };
  }, [solidAfter]);
  useEffect(() => {
    const sections = links.map((link) => document.getElementById(link.href.replace(/^#/, ''))).filter((el): el is HTMLElement => !!el);
    if (!sections.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) setActive(`#${entry.target.id}`);
      },
      { rootMargin: '-45% 0px -50% 0px' },
    );
    sections.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [links]);
  return (
    <header ref={bar} className={`k-site-nav k-site-nav-${variant}${solid ? ' solid' : over === 'dark' ? ' over-dark' : over === 'light' ? ' over-light' : ''}`}>
      <a className="k-site-brand" href="#top">{brand}</a>
      <nav className="k-site-links" aria-label="Main">
        {links.map((link) => (
          <a key={link.href} href={link.href} aria-current={active === link.href ? 'true' : undefined}>{link.label}</a>
        ))}
      </nav>
      {cta ? <a className="k-site-cta" href={cta.href}>{cta.label}</a> : null}
      {links.length > 0 ? (
        <button type="button" className="k-site-menu" aria-expanded={open} aria-label="Open the menu" onClick={() => setOpen(true)}>
          <span />
          <span />
        </button>
      ) : null}
      <MenuOverlay open={open} onClose={() => setOpen(false)} links={links} cta={cta} footer={menuFooter} />
    </header>
  );
}

/**
 * A full-screen menu for phones: links in the display face, rising in turn.
 * Esc closes it, focus moves into it and back to where it was, and the page
 * behind does not scroll while it is open.
 */
export function MenuOverlay({ open, onClose, links, cta, footer }: { open: boolean; onClose: () => void; links: { href: string; label: string }[]; cta?: { href: string; label: string }; footer?: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.querySelector<HTMLElement>('a, button')?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', key);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener('keydown', key);
      before?.focus();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div ref={panel} className="k-menu" role="dialog" aria-modal="true" aria-label="Menu">
      <button type="button" className="k-menu-close" onClick={onClose}>Close</button>
      <nav className="k-menu-links">
        {links.map((link, i) => (
          <a key={link.href} href={link.href} onClick={onClose} style={{ '--k-delay': `${i * 60}ms` } as CSSProperties}>{link.label}</a>
        ))}
      </nav>
      {cta ? <a className="k-menu-cta" href={cta.href} onClick={onClose}>{cta.label}</a> : null}
      {footer ? <div className="k-menu-footer">{footer}</div> : null}
    </div>
  );
}

/**
 * A photo that zooms from `zoom` to 1 the first time it is seen and drifts
 * `drift` px with the scroll, in a clipping frame of `ratio`. Without `src` it
 * is a crafted panel in the site's colours (`fallback`), marked
 * data-placeholder so the owner can find and replace it. `outside` is drawn
 * after the clip, for a card hanging off the frame's corner.
 */
export function Frame({
  src,
  alt = '',
  ratio = '4 / 3',
  radius = 0,
  zoom = 1.16,
  drift = 0,
  tone,
  scrim = 'none',
  fallback = 'ink',
  caption,
  outside,
  className = '',
  children,
}: {
  src?: string;
  alt?: string;
  ratio?: string;
  radius?: number;
  zoom?: number;
  drift?: number;
  /** A CSS filter for the photo, e.g. 'saturate(.82)'. */
  tone?: string;
  scrim?: 'none' | 'bottom' | 'left';
  fallback?: 'ink' | 'accent' | 'stone' | 'dusk';
  caption?: ReactNode;
  outside?: ReactNode;
  className?: string;
  /** Overlays inside the frame, such as a tag. */
  children?: ReactNode;
}) {
  const clip = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const inView = useInView(clip, { margin: '0px 0px -8% 0px' });
  useParallax(layer, drift);
  return (
    <figure className={`k-frame ${className}`}>
      <div ref={clip} className={`k-frame-clip${inView ? ' is-in' : ''}`} style={{ aspectRatio: ratio, borderRadius: radius }}>
        <div ref={layer} className="k-frame-layer" style={{ inset: `-${drift}px 0` }}>
          {src ? (
            <img className="k-frame-img" src={src} alt={alt} loading="lazy" decoding="async" style={{ filter: tone, '--k-zoom': zoom } as CSSProperties} />
          ) : (
            <div className="k-frame-fallback" data-tone={fallback} data-placeholder="photo" role="img" aria-label={alt || 'A place for a photo'}>
              <div className="k-grain" />
            </div>
          )}
        </div>
        {scrim !== 'none' ? <div className="k-frame-scrim" data-scrim={scrim} /> : null}
        {children}
        {caption ? <figcaption className="k-frame-caption">{caption}</figcaption> : null}
      </div>
      {outside}
    </figure>
  );
}

/**
 * Steps on a spine: alternating sides on desktop, one rail on phones. Each node
 * pops in and the line draws down as the step is reached; `highlight` puts a
 * step in the accent colour.
 */
export function Timeline({ steps, align = 'alternate', className = '' }: { steps: { title: ReactNode; text?: ReactNode; meta?: ReactNode; highlight?: boolean }[]; align?: 'alternate' | 'left'; className?: string }) {
  return (
    <ol className={`k-timeline k-timeline-${align} ${className}`}>
      {steps.map((step, i) => (
        <TimelineStep key={i} index={i} {...step} />
      ))}
    </ol>
  );
}

function TimelineStep({ index, title, text, meta, highlight }: { index: number; title: ReactNode; text?: ReactNode; meta?: ReactNode; highlight?: boolean }) {
  const ref = useRef<HTMLLIElement>(null);
  const inView = useInView(ref);
  return (
    <li ref={ref} className={`k-step k-armed${inView ? ' is-in' : ''}${highlight ? ' highlight' : ''}`} style={{ '--k-delay': `${index * 40}ms` } as CSSProperties}>
      <span className="k-step-node" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
      <div className="k-step-card">
        {meta ? <span className="k-step-meta">{meta}</span> : null}
        <h3 className="k-step-title">{title}</h3>
        {text ? <div className="k-step-text">{text}</div> : null}
      </div>
    </li>
  );
}

type FieldSpec = { name: string; label: string; type?: 'text' | 'email' | 'tel' | 'textarea'; required?: boolean };

/** A form field whose label rests in the field and rises when it is used: `line` (underline only) or `box`. */
export function Field({
  label,
  name,
  type = 'text',
  required = false,
  variant = 'line',
  value,
  onChange,
  error,
}: FieldSpec & { variant?: 'line' | 'box'; value?: string; onChange?: (value: string) => void; error?: string }) {
  const [own, setOwn] = useState('');
  const text = value ?? own;
  const id = `k-field-${name}`;
  const change = (next: string) => (onChange ? onChange(next) : setOwn(next));
  const props = {
    id,
    name,
    required,
    value: text,
    placeholder: ' ',
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? `${id}-error` : undefined,
  };
  return (
    <div className={`k-field k-field-${variant}${text ? ' filled' : ''}`}>
      {type === 'textarea' ? (
        <textarea {...props} rows={4} onChange={(event) => change(event.target.value)} />
      ) : (
        <input {...props} type={type} onChange={(event) => change(event.target.value)} />
      )}
      <label htmlFor={id}>
        {label}
        {required ? ' *' : ''}
      </label>
      {error ? <span id={`${id}-error`} className="k-field-error">{error}</span> : null}
    </div>
  );
}

/** A choice of options as pills: one (radio) or several (`multiple`, checkboxes). */
export function Choices({ label, name, options, multiple = false, value = [], onChange }: { label: string; name: string; options: string[]; multiple?: boolean; value?: string[]; onChange?: (value: string[]) => void }) {
  return (
    <fieldset className="k-choices">
      <legend>{label}</legend>
      {options.map((option) => (
        <label key={option} className={value.includes(option) ? 'on' : ''}>
          <input
            type={multiple ? 'checkbox' : 'radio'}
            name={name}
            value={option}
            checked={value.includes(option)}
            onChange={() => onChange?.(multiple ? (value.includes(option) ? value.filter((v) => v !== option) : [...value, option]) : [option])}
          />
          {option}
        </label>
      ))}
    </fieldset>
  );
}

/**
 * A complete enquiry or contact form: fields, optional choice pills, checks
 * (required fields, a real email), a submit that waits until it is valid, and
 * a success panel. With no backend it keeps submissions in localStorage under
 * `storageKey`; `onSubmit` receives them too.
 */
export function EnquiryForm({
  fields,
  choices,
  variant = 'line',
  submitLabel = 'Send',
  success = { title: 'Thank you', text: 'Your message is in.' },
  storageKey = 'enquiries',
  onSubmit,
  className = '',
}: {
  fields: FieldSpec[];
  choices?: { name: string; label: string; options: string[]; multiple?: boolean };
  variant?: 'line' | 'box';
  submitLabel?: string;
  success?: { title: ReactNode; text?: ReactNode };
  storageKey?: string;
  onSubmit?: (data: Record<string, string | string[]>) => void;
  className?: string;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [picked, setPicked] = useState<string[]>([]);
  const [touched, setTouched] = useState(false);
  const [sent, setSent] = useState(false);
  const problem = (field: FieldSpec) => {
    const value = (values[field.name] ?? '').trim();
    if (field.required && !value) return 'Required';
    if (field.type === 'email' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return 'Enter a valid email address';
    return undefined;
  };
  const valid = fields.every((field) => !problem(field));
  if (sent) {
    return (
      <div className={`k-form-success ${className}`} role="status">
        <span className="k-form-tick" aria-hidden="true">✓</span>
        <strong>{success.title}</strong>
        {success.text ? <p>{success.text}</p> : null}
      </div>
    );
  }
  return (
    <form
      className={`k-form k-form-${variant} ${className}`}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTouched(true);
        if (!valid) return;
        const data: Record<string, string | string[]> = { ...values, ...(choices ? { [choices.name]: picked } : {}), sentAt: new Date().toISOString() };
        try {
          const saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]') as unknown[];
          localStorage.setItem(storageKey, JSON.stringify([...saved, data]));
        } catch {
          // Private browsing or a full store: the form still thanks the person.
        }
        onSubmit?.(data);
        setSent(true);
      }}
    >
      {choices ? <Choices {...choices} value={picked} onChange={setPicked} /> : null}
      {fields.map((field) => (
        <Field
          key={field.name}
          {...field}
          variant={variant}
          value={values[field.name] ?? ''}
          onChange={(value) => setValues((current) => ({ ...current, [field.name]: value }))}
          error={touched ? problem(field) : undefined}
        />
      ))}
      <button type="submit" className="k-form-submit" aria-disabled={!valid}>
        {submitLabel}
      </button>
    </form>
  );
}

/** Questions and answers that open smoothly. `items` is [{ q, a }]. */
export function Faq({ items, className = '' }: { items: { q: string; a: ReactNode }[]; className?: string }) {
  return (
    <div className={`k-faq ${className}`}>
      {items.map((item) => (
        <details key={item.q}>
          <summary>{item.q}</summary>
          <div className="k-faq-a"><div>{item.a}</div></div>
        </details>
      ))}
    </div>
  );
}

/** A row of figures with hairline dividers. `stats` is [{ value, label }]. */
export function StatStrip({ stats, className = '' }: { stats: { value: ReactNode; label: string }[]; className?: string }) {
  return (
    <dl className={`k-stats ${className}`} style={{ '--k-cols': stats.length } as CSSProperties}>
      {stats.map((stat) => (
        <div key={stat.label}>
          <dd>{stat.value}</dd>
          <dt>{stat.label}</dt>
        </div>
      ))}
    </dl>
  );
}
