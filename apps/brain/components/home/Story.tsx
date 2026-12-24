'use client';

import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Icon } from '@/components/icons';
import { clamp, reducedMotion, useScrollDraw } from './progress';

/** When something on a card appears, as a share of that card's own scroll (see .at in home.css). */
const at = (when: number, more?: CSSProperties) => ({ '--at': when, ...more }) as CSSProperties;

const STEPS: { title: string; body: string; picture: ReactNode }[] = [
    {
        title: 'It reads before it edits',
        body: 'It finds the files that matter and follows how they connect. The change then fits the code you already have.',
        picture: <Reads />,
    },
    {
        title: 'It shows you the plan',
        body: 'A short list of steps and a time estimate, before anything changes. You can stop it or change your mind at any point.',
        picture: <Plans />,
    },
    {
        title: 'It runs your own checks',
        body: 'Your tests, your type check, your build. When one fails, it reads the error, fixes the code and runs them again.',
        picture: <Checks />,
    },
    {
        title: 'You keep it, or undo it',
        body: 'Every file it changed is listed with what changed in it. One button puts everything back. Try it here.',
        picture: <Undo />,
    },
];

/** One task, in four posters, each the size of the screen and in its own two colours. Each draws itself as it comes up, then the next slides over it. */
export function Story() {
    return (
        <section id="task" className="story" aria-labelledby="story-title">
            <h2 id="story-title" className="wrap home-h2 rise">
                One task, from your words to working code
            </h2>
            <ol className="story-cards">
                {STEPS.map((step, i) => (
                    <Card key={step.title} index={i} {...step} />
                ))}
            </ol>
        </section>
    );
}

/** Where the posters are held at the top of the screen in turn. The same words as in home.css (.story-hold). */
const HELD = '(min-width: 900px) and (min-height: 480px) and (prefers-reduced-motion: no-preference)';

function Card({ index, title, body, picture }: { index: number; title: string; body: string; picture: ReactNode }) {
    const mark = useRef<HTMLDivElement>(null);
    const hold = useRef<HTMLDivElement>(null);
    const paint = useRef<HTMLDivElement>(null);
    const held = useRef<MediaQueryList | null>(null);
    const card = useRef<HTMLDivElement>(null);
    const nextMark = useRef<HTMLSpanElement>(null);

    // Its own place in the page, not the card itself: a card that is held at the top of the screen stops moving.
    useScrollDraw(
        mark,
        (p) => {
            if (!card.current) return;
            if (!(held.current ??= window.matchMedia(HELD)).matches) {
                // Laid out one under the other, the picture comes up after the words: it draws as it arrives itself.
                const top = (paint.current?.getBoundingClientRect().top ?? 0) / window.innerHeight;
                card.current.style.setProperty('--p', reducedMotion() ? '1' : clamp((0.85 - top) / 0.7).toFixed(4));
                card.current.style.setProperty('--covered', '0');
                return;
            }
            card.current.style.setProperty('--p', p.toFixed(4));
            // As the next one covers it, it goes into its shadow.
            const next = nextMark.current?.getBoundingClientRect().top ?? Infinity;
            const covered = clamp(1 - next / window.innerHeight);
            card.current.style.setProperty('--covered', index === STEPS.length - 1 ? '0' : covered.toFixed(4));
        },
        { from: 0.72, to: -0.22, near: hold },
    );

    return (
        <li className="contents">
            <div ref={mark} aria-hidden />
            <div ref={hold} className="story-hold" style={{ '--index': index } as CSSProperties}>
                <div ref={card} className="story-card">
                    <div className="story-words">
                        <span className="story-count" aria-hidden>
                            {index + 1}
                        </span>
                        <div>
                            <h3>{title}</h3>
                            <p>{body}</p>
                        </div>
                    </div>
                    <div ref={paint} className="story-picture">
                        {picture}
                    </div>
                </div>
            </div>
            <span ref={nextMark} className="story-gap" aria-hidden />
        </li>
    );
}

/* The pictures. The task is the one in the demo, so the page tells one story. */

const FILES: { name: string; read?: number }[] = [
    { name: 'README.md' },
    { name: 'Pricing.tsx', read: 0.24 },
    { name: 'Header.tsx' },
    { name: 'PricingCard.tsx', read: 0.33 },
    { name: 'auth.ts' },
    { name: 'types.ts', read: 0.51 },
    { name: 'Home.tsx' },
    { name: 'useBilling.ts', read: 0.42 },
    { name: 'app.css' },
    { name: 'package.json', read: 0.69 },
    { name: 'vite.config.ts' },
    { name: 'pricing.test.ts', read: 0.6 },
];

/** From the page to its card, the hook, the types, the tests and the package list, one after the other. */
const LINKS = ['M150 50C150 100 50 100 50 150', 'M50 150C50 200 150 200 150 250', 'M150 250C150 200 250 200 250 150', 'M150 250C150 300 250 300 250 350', 'M150 250C150 300 50 300 50 350'];

function Reads() {
    return (
        <div className="reads" aria-hidden>
            <svg viewBox="0 0 300 400" preserveAspectRatio="none">
                {LINKS.map((d, i) => (
                    <path key={d} d={d} style={{ '--from': 0.22 + i * 0.09 } as CSSProperties} />
                ))}
            </svg>
            {FILES.map((file) => (
                <span key={file.name} data-read={file.read ? '' : undefined} style={file.read ? at(file.read) : undefined}>
                    {file.name}
                </span>
            ))}
        </div>
    );
}

const PLAN = [
    ['Read the pricing page and billing hook', 'under a minute'],
    ['Add the billing switch', '1 minute'],
    ['Show yearly prices on each card', '1 minute'],
    ['Run the tests', '1 minute'],
] as const;

function Plans() {
    return (
        <div className="sheet plans" aria-hidden>
            <p className="plans-ask">Add a yearly billing switch to the pricing page</p>
            <div className="plans-head">
                <b>Plan</b>
                <span>about 3 to 6 minutes</span>
            </div>
            <div className="plans-bar">
                <i />
            </div>
            <ol>
                {PLAN.map(([step, time], i) => (
                    <li key={step} style={at(0.3 + i * 0.16)}>
                        <span className="tick">
                            <Icon name="check" size={12} strokeWidth={3} />
                        </span>
                        <b>{step}</b>
                        <em>{time}</em>
                    </li>
                ))}
            </ol>
        </div>
    );
}

function Checks() {
    return (
        <div className="checks" aria-hidden>
            <p className="checks-command">npm test</p>
            <div className="checks-grid">
                {Array.from({ length: 12 }, (_, i) => (
                    <span key={i} data-breaks={i === 7 ? '' : undefined} style={at(0.16 + i * 0.022)}>
                        <Icon name="check" size={34} strokeWidth={2.6} />
                        {i === 7 && <Icon name="close" size={34} strokeWidth={2.6} />}
                    </span>
                ))}
            </div>
            <ul>
                <li className="bad" style={at(0.44)}>
                    <Icon name="close" size={18} strokeWidth={2.6} /> 1 failed: yearly price is shown per month
                </li>
                <li style={at(0.58)}>
                    <Icon name="code" size={18} strokeWidth={2} /> Fixed PricingCard.tsx
                </li>
                <li className="good" style={at(0.74)}>
                    <Icon name="check" size={18} strokeWidth={2.8} /> 12 passed
                </li>
            </ul>
        </div>
    );
}

const CHANGED = [
    ['PricingCard.tsx', '+5', '−1'],
    ['BillingSwitch.tsx', '+31', '−0'],
    ['Pricing.tsx', '+4', '−1'],
] as const;

/** The one picture you can use: press Undo and the changes go away; press it again and they come back. */
function Undo() {
    const [undone, setUndone] = useState(false);
    return (
        <div className="sheet undo" data-undone={undone ? '' : undefined}>
            <p className="undo-head" role="status">
                {undone ? 'Everything is back as it was' : '3 files changed'}
            </p>
            <ul>
                {CHANGED.map(([file, added, removed], i) => (
                    <li key={file} style={at(0.24 + i * 0.1, { '--row': i } as CSSProperties)}>
                        <span>{file}</span>
                        <b>{added}</b>
                        <i>{removed}</i>
                    </li>
                ))}
            </ul>
            <button type="button" onClick={() => setUndone(!undone)}>
                {undone ? 'Bring the changes back' : 'Undo all changes'}
            </button>
        </div>
    );
}
