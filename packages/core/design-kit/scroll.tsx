/*
 * Fyxable kit: scroll layouts. Import what you need, e.g.
 *   import { StackSections, StackSection, HorizontalScroll } from './kit/scroll';
 * Styles live in ./kit/kit.css. No dependencies beyond React.
 */
import { Children, cloneElement, isValidElement, useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { useMedia, useScrollProgress } from './motion';

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

type StackSectionProps = {
  id?: string;
  /** Marks the section for SiteNav and PillNav: 'light' or 'dark'. */
  nav?: 'light' | 'dark';
  /** Goes on the panel that carries the background, so the turn shows the section below. */
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  /** Set by StackSections. */
  index?: number;
  tilt?: number;
  last?: boolean;
};

/**
 * Sections that deal over one another: each one sticks when its bottom meets
 * the bottom of the screen, and the next slides over it, turning from `tilt`
 * degrees to flat about its bottom-left corner. Do not put overflow:hidden on
 * an ancestor (it breaks sticky); use overflow-x: clip on the body instead.
 */
export function StackSections({ tilt = 25, tiltPhone = 8, children }: { tilt?: number; tiltPhone?: number; children: ReactNode }) {
  const phone = useMedia('(max-width: 720px)');
  const sections = Children.toArray(children).filter((child) => isValidElement(child));
  return (
    <div className="k-stack">
      {sections.map((child, index) =>
        cloneElement(child as ReactElement<StackSectionProps>, { index, tilt: phone ? tiltPhone : tilt, last: index === sections.length - 1 }),
      )}
    </div>
  );
}

export function StackSection({ id, nav, className = '', style, children, index = 0, tilt = 25, last = false }: StackSectionProps) {
  const ref = useRef<HTMLElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced()) return;
    const measure = () => setTop(Math.min(0, window.innerHeight - el.offsetHeight));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  useEffect(() => {
    const el = ref.current;
    const inner = panel.current;
    // The first section has nothing under it to deal over.
    if (!el || !inner || !index || !tilt || reduced()) return;
    let current: number | undefined;
    let raf = 0;
    let visible = false;
    const tick = () => {
      const r = el.getBoundingClientRect();
      // From its top at the bottom of the screen (tilted) to its top at 20% of the screen (flat).
      const t = Math.min(1, Math.max(0, (window.innerHeight - r.top) / (window.innerHeight * 0.8)));
      const goal = tilt * (1 - (1 - Math.pow(1 - t, 3)));
      current = current === undefined ? goal : current + (goal - current) * 0.12;
      inner.style.transform = current > 0.01 ? `rotate(${current.toFixed(3)}deg)` : '';
      raf = visible || Math.abs(goal - current) > 0.01 ? requestAnimationFrame(tick) : 0;
    };
    const io = new IntersectionObserver(([entry]) => {
      visible = entry!.isIntersecting;
      if (visible && !raf) raf = requestAnimationFrame(tick);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [index, tilt]);
  return (
    // The last one is not pinned: it scrolls on with the page, so what follows the stack is never drawn under it.
    <section ref={ref} id={id} data-nav={nav} className={`k-stack-section${last ? ' last' : ''}`} style={{ top: last ? undefined : top, zIndex: index + 1 }}>
      <div ref={panel} className={`k-stack-panel ${className}`} style={style}>
        {children}
      </div>
    </section>
  );
}

/**
 * A row of items that scrolls sideways while the page scrolls down: the
 * section pins and its track slides by exactly the overflow. On phones, and
 * for reduced motion, a native swipe row with snapping instead.
 */
export function HorizontalScroll({
  children,
  itemWidth = 'clamp(280px, 30vw, 420px)',
  gap = 24,
  padding = '4vw',
  header,
  counter = false,
  className = '',
}: {
  children: ReactNode;
  itemWidth?: string;
  gap?: number;
  padding?: string;
  header?: ReactNode;
  /** Shows "03 / 08" as the track moves. */
  counter?: boolean;
  className?: string;
}) {
  const section = useRef<HTMLElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(0);
  const phone = useMedia('(max-width: 720px)');
  const native = phone || reduced();
  const progress = useScrollProgress(section);
  const items = Children.toArray(children);
  useEffect(() => {
    if (native) return;
    const measure = () => setOverflow(Math.max(0, (track.current?.scrollWidth ?? 0) - (frame.current?.clientWidth ?? 0)));
    measure();
    const observer = new ResizeObserver(measure);
    if (track.current) observer.observe(track.current);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [native, items.length]);
  const at = Math.min(items.length, Math.max(1, Math.round(progress * (items.length - 1)) + 1));
  return (
    <section ref={section} className={`k-hs${native ? ' native' : ''} ${className}`} style={native ? undefined : { height: `calc(100dvh + ${overflow}px)` }}>
      <div ref={frame} className="k-hs-frame">
        {header || counter ? (
          <div className="k-hs-head" style={{ paddingInline: padding }}>
            {header}
            {counter ? <span className="k-hs-count">{String(at).padStart(2, '0')} / {String(items.length).padStart(2, '0')}</span> : null}
          </div>
        ) : null}
        <div
          ref={track}
          className="k-hs-track"
          style={{ gap, paddingInline: padding, transform: native ? undefined : `translate3d(${(-progress * overflow).toFixed(1)}px, 0, 0)` }}
        >
          {items.map((item, i) => (
            <div key={i} className="k-hs-item" style={{ width: itemWidth }}>
              {item}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
