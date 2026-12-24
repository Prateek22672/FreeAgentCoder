'use client';

import { useRef, type CSSProperties } from 'react';
import { span, useScrollDraw } from './progress';

const LINES = [
    ['Read 6 files', '$0.00'],
    ['Make a plan', '$0.00'],
    ['Edit 3 files', '$0.00'],
    ['Run 12 tests', '$0.00'],
    ['Subscription', 'none'],
] as const;

const KEYS = ['Google Gemini', 'Groq', 'NVIDIA', 'OpenRouter'];
const PARTS = 24;

/** What a task costs, as a till would print it, and how four free keys share the work. */
export function Cost() {
    const box = useRef<HTMLDivElement>(null);
    const paper = useRef<HTMLDivElement>(null);
    const keys = useRef<HTMLUListElement>(null);

    useScrollDraw(
        box,
        (p) => {
            // It prints line by line, so it comes out in small pushes rather than one slide.
            const steps = 9;
            const x = span(p, 0.12, 0.74) * steps;
            const pushed = (Math.floor(x) + span(x - Math.floor(x), 0, 0.55)) / steps;
            if (paper.current) paper.current.style.transform = `translate3d(0, ${((Math.min(1, pushed) - 1) * 100).toFixed(2)}%, 0)`;

            // The first two are used up one after the other; the third is at work and the fourth still waits.
            const used = span(p, 0.2, 1) * 2.4;
            keys.current?.querySelectorAll<HTMLElement>('li').forEach((row, i) => {
                const gone = Math.min(1, Math.max(0, used - i));
                row.style.setProperty('--left', String(Math.round((1 - gone) * PARTS)));
                row.dataset.state = gone >= 1 ? 'used' : used >= i ? 'on' : 'ready';
            });
        },
        { from: 0.82, to: -0.08 },
    );

    return (
        <section id="bill" className="cost" aria-labelledby="cost-title">
            <div ref={box} className="wrap cost-row">
                <div className="cost-words">
                    <h2 id="cost-title" className="home-h2">
                        The bill for all of that
                    </h2>
                    <p className="home-lead mt-8 !text-white/70">FreeAgentCoder is free, and the AI runs on free keys you make yourself. There is no card, no subscription and no credits to buy.</p>

                    <h3 className="mt-16 text-[21px] font-semibold tracking-[-0.02em]">When one key runs out, the next takes over</h3>
                    <ul ref={keys} className="cost-keys">
                        {KEYS.map((name) => (
                            <li key={name} data-state="ready" style={{ '--left': PARTS } as CSSProperties}>
                                <span>{name}</span>
                                <span className="cost-meter" aria-hidden>
                                    {Array.from({ length: PARTS }, (_, i) => (
                                        <i key={i} style={{ '--i': i } as CSSProperties} />
                                    ))}
                                </span>
                                <em aria-hidden />
                            </li>
                        ))}
                    </ul>
                    <p className="mt-8 text-[15px] leading-relaxed text-white/60">
                        Free keys do have daily limits.{' '}
                        <a href="/free-ai-api-limits" className="text-white underline decoration-white/40 underline-offset-4 hover:decoration-white">
                            See the real numbers
                        </a>
                    </p>
                </div>

                <div className="till" aria-hidden>
                    <div className="till-slot" />
                    <div className="till-window">
                        <div ref={paper} className="receipt">
                            <p className="text-center font-semibold">FREEAGENTCODER</p>
                            <p className="mt-1 text-center">Yearly billing switch</p>
                            <hr />
                            {LINES.map(([what, price]) => (
                                <p key={what} className="receipt-line">
                                    <span>{what}</span>
                                    <span>{price}</span>
                                </p>
                            ))}
                            <hr />
                            <p className="receipt-line receipt-total">
                                <span>TOTAL</span>
                                <span>$0.00</span>
                            </p>
                            <p className="mt-4 text-center">Paid with your own free keys</p>
                            <div className="receipt-code" />
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}
