'use client';

import { useRef } from 'react';
import { DemoPlayer } from '@/components/DemoPlayer';
import { InstallLink } from '@/components/InstallLink';
import { MARKETPLACE } from '@/lib/site';
import { Arrow } from './bits';
import { span, useScrollProgress } from './progress';

const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * A poster: the name of the thing in the largest letters the screen will take, and the logo beside it, its middle square a
 * small window with the demo running inside. Scrolling opens the logo: the window grows to the full demo and the two
 * brackets end as its corners. Where the screen is too small for that, or less motion was asked for, everything is simply
 * laid out one under the other (see .hero in home.css; all sizes are there, this only says how far along it is).
 */
export function Hero({ installs }: { installs?: number }) {
    const host = useRef<HTMLElement>(null);
    const pin = useRef<HTMLDivElement>(null);
    const seen = useRef(false);

    useScrollProgress(
        host,
        (p) => {
            const el = pin.current;
            if (!el) return;
            const open = smooth(span(p, 0.06, 0.72));
            el.style.setProperty('--open', open.toFixed(4));
            el.style.setProperty('--out', (span(p, 0, 0.5) ** 1.7).toFixed(4));
            el.style.setProperty('--bar', span(p, 0.7, 0.82).toFixed(3));
            el.toggleAttribute('data-open', p > 0.7);
            // The demo has been running small all this time: let it tell its story from the start, once.
            if (!seen.current && open > 0.6) {
                seen.current = true;
                const video = el.querySelector('video');
                if (video && video.currentTime > 1.5) video.currentTime = 0;
            }
        },
        0,
    );

    return (
        <section ref={host} id="top" className="hero" aria-labelledby="hero-title">
            <div ref={pin} className="hero-pin">
                <h1 id="hero-title">
                    <span>The free AI </span>
                    <span>coding agent </span>
                    <span>that finishes </span>
                    <span>the job</span>
                </h1>

                <div className="hero-foot">
                    <p className="hero-lead">It reads your project, makes a plan, edits the code and runs your tests. In VS Code, on free AI keys you own.</p>
                    <div className="hero-go">
                        <InstallLink className="btn btn-dark">
                            Install for VS Code <Arrow />
                        </InstallLink>
                        <a href="/fyxable" className="btn btn-clear">
                            Try it in the browser
                        </a>
                    </div>
                    <dl className="hero-facts">
                        <div>
                            <dt>Price</dt>
                            <dd>$0, no card</dd>
                        </div>
                        <div>
                            <dt>Code</dt>
                            <dd>Open source</dd>
                        </div>
                        {installs ? (
                            <div>
                                <dt>Installs</dt>
                                <dd>
                                    <a href={MARKETPLACE} target="_blank" rel="noreferrer noopener">
                                        {installs.toLocaleString('en-US')}
                                    </a>
                                </dd>
                            </div>
                        ) : null}
                    </dl>
                </div>

                <DemoPlayer priority className="hero-stage">
                    {/* The logo's two brackets; its square is the demo itself. */}
                    <svg className="mark-a" viewBox="3 3 13 13" aria-hidden>
                        <path d="M3 3h13v4H7v9H3z" />
                    </svg>
                    <svg className="mark-b" viewBox="8 8 13 13" aria-hidden>
                        <path d="M21 21H8v-4h9V8h4z" />
                    </svg>
                </DemoPlayer>
                {/* In the logo's own empty corner. */}
                <p className="hero-hint" aria-hidden>
                    Scroll to open it
                    <svg viewBox="0 0 16 16" width={20} height={20} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M8 2.5v11M3.5 9 8 13.5 12.5 9" />
                    </svg>
                </p>
            </div>
        </section>
    );
}
