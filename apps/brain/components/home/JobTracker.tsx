'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/icons';

/** The parts of the page as one job. Each is done once its end has been on the screen. */
const STEPS: { id: string; label: string }[] = [
    { id: 'top', label: 'Open the logo' },
    { id: 'task', label: 'Watch one task get done' },
    { id: 'bill', label: 'Look at the bill' },
    { id: 'small-jobs', label: 'Meet Fyx' },
    { id: 'ways', label: 'Find your way in' },
    { id: 'designs', label: 'Turn the ring of designs' },
    { id: 'brain', label: 'Look inside a repo' },
    { id: 'faq', label: 'Get straight answers' },
    { id: 'start', label: 'Give it your own task' },
];

/**
 * This page finishes its job too: a row of squares in the menu bar that fill in as you go down, and open into the list of
 * parts when pressed. In the menu it covers nothing; it comes once the hero is behind you.
 */
export function JobTracker() {
    const [done, setDone] = useState(0);
    const [shown, setShown] = useState(false);
    const [open, setOpen] = useState(false);
    const box = useRef<HTMLDivElement>(null);

    useEffect(() => {
        let frame = 0;
        const look = () => {
            frame = 0;
            const height = window.innerHeight;
            const end = (id: string) => document.getElementById(id)?.getBoundingClientRect().bottom ?? Infinity;
            const finished = STEPS.findLastIndex((step) => end(step.id) <= height * 1.02) + 1;
            setDone((before) => Math.max(before, finished));
            const show = end('top') < height * 0.5;
            // The menu, and this with it, makes room for the footer.
            if ((document.querySelector('.site-footer')?.getBoundingClientRect().top ?? Infinity) < height * 0.4) setOpen(false);
            setShown(show);
            if (!show) setOpen(false);
        };
        const later = () => {
            frame ||= requestAnimationFrame(look);
        };
        look();
        window.addEventListener('scroll', later, { passive: true });
        window.addEventListener('resize', later);
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener('scroll', later);
            window.removeEventListener('resize', later);
        };
    }, []);

    useEffect(() => {
        if (!open) return;
        const close = (event: Event) => {
            if (event instanceof KeyboardEvent ? event.key === 'Escape' : !box.current?.contains(event.target as Node)) setOpen(false);
        };
        window.addEventListener('keydown', close);
        window.addEventListener('pointerdown', close);
        return () => {
            window.removeEventListener('keydown', close);
            window.removeEventListener('pointerdown', close);
        };
    }, [open]);

    const all = done === STEPS.length;
    return (
        <div ref={box} className="job" data-shown={shown ? '' : undefined} data-all={all ? '' : undefined} inert={!shown}>
            <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="job-list" title="This page, as a job" aria-label={`The parts of this page: ${done} of ${STEPS.length} seen`} className="job-pill">
                <span className="job-squares" aria-hidden>
                    {STEPS.map((step, i) => (
                        <i key={step.id} data-done={i < done ? '' : undefined} />
                    ))}
                </span>
                <span className="job-words" aria-hidden>
                    {all ? 'Done' : `${done} of ${STEPS.length}`}
                </span>
            </button>
            {open && (
                <ol id="job-list" className="job-list">
                    {STEPS.map((step, i) => (
                        <li key={step.id} data-done={i < done ? '' : undefined}>
                            <a href={`#${step.id}`} onClick={() => setOpen(false)}>
                                <span className="job-tick">
                                    <Icon name="check" size={11} strokeWidth={3.2} />
                                </span>
                                {step.label}
                            </a>
                        </li>
                    ))}
                </ol>
            )}
        </div>
    );
}
