'use client';

import { useCallback, useRef, useState, type CSSProperties } from 'react';
import { Logo } from '@/components/Logo';
import { TEMPLATES, templateUrl } from '@/lib/templates';
import { Arrow } from './bits';
import { span, useScrollProgress } from './progress';

/** Where the cards stand in a ring that the scroll turns. The same words as in home.css (.designs). */
const RING = '(min-width: 900px) and (min-height: 480px) and (prefers-reduced-motion: no-preference)';
const COUNT = TEMPLATES.length;
/** The part of the scroll the ring turns in; before and after it rests a moment on the first and the last card. */
const FROM = 0.03;
const TO = 0.95;

/**
 * The finished designs, standing in a ring that turns as the page scrolls, with the heading passing through the middle of
 * it: the cards in front cover it, it covers the ones at the back. On a phone, and with reduced motion, they are a row to
 * swipe. Every card is a link that opens the design in Fyxable.
 */
export function Designs() {
    const host = useRef<HTMLElement>(null);
    const ring = useRef<HTMLUListElement>(null);
    const [front, setFront] = useState(0);
    const now = useRef(0);

    useScrollProgress(
        host,
        (p) => {
            const el = host.current;
            if (!el) return;
            const turn = span(p, FROM, TO) * (COUNT - 1);
            el.style.setProperty('--turn', turn.toFixed(4));
            el.style.setProperty('--p', p.toFixed(4));
            const at = Math.round(turn);
            if (at !== now.current) {
                now.current = at;
                setFront(at);
            }
        },
        0,
    );

    /** Someone moving through the cards with the keyboard: turn the ring to the one they are on. */
    const face = useCallback((index: number, card: HTMLElement) => {
        const section = host.current;
        if (!section || !card.matches(':focus-visible') || !window.matchMedia(RING).matches) return;
        const room = section.offsetHeight - window.innerHeight;
        const top = section.getBoundingClientRect().top + window.scrollY;
        window.scrollTo({ top: top + room * (FROM + ((TO - FROM) * index) / (COUNT - 1)), behavior: 'smooth' });
    }, []);

    const shown = TEMPLATES[front]!;
    return (
        <section ref={host} id="designs" className="designs" aria-labelledby="designs-title">
            <div className="designs-pin">
                <div className="designs-scene">
                    <h2 id="designs-title" className="home-h2 designs-title">
                        Pick a design. Make it yours.
                    </h2>
                    <ul ref={ring} className="designs-ring" style={{ '--count': COUNT } as CSSProperties}>
                        {TEMPLATES.map((t, i) => (
                            <li key={t.id} style={{ '--i': i } as CSSProperties} data-front={i === front ? '' : undefined}>
                                <a href={templateUrl(t.id)} onFocus={(event) => face(i, event.currentTarget)}>
                                    {/* eslint-disable-next-line @next/next/no-img-element -- already the right size and format */}
                                    <img src={`/templates/${t.id}.webp`} width={720} height={960} alt="" loading="lazy" decoding="async" />
                                    <span className="designs-name">
                                        <b>{t.name}</b> {t.kind}
                                    </span>
                                </a>
                                <span className="designs-back" aria-hidden>
                                    <Logo size={64} />
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>
                <div className="wrap designs-foot">
                    <p className="designs-lead">Twelve finished pages and small apps. Open one in Fyxable, the browser playground, and change the words, the colours or all of it.</p>
                    <p className="designs-shown" aria-hidden>
                        <b>{shown.name}</b>
                        {shown.kind}
                    </p>
                    <a href={templateUrl(shown.id)} className="btn btn-light">
                        Open this one <Arrow />
                    </a>
                </div>
            </div>
        </section>
    );
}
