'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { DEMO } from '@/lib/media';

const at = (file: string) => `/media/${file}`;

/**
 * The demo, playing by itself while it is on screen: silent, and nothing is loaded until it is needed. The names under it
 * are its chapters; each fills as it plays and jumps there when pressed. For someone who asked for less motion, or who is
 * saving data, the picture stays until they press play. Its children are drawn around the picture itself.
 */
export function DemoPlayer({ priority = false, className = '', children }: { priority?: boolean; className?: string; children?: ReactNode }) {
    const box = useRef<HTMLDivElement>(null);
    const video = useRef<HTMLVideoElement>(null);
    const bars = useRef<(HTMLSpanElement | null)[]>([]);
    const [playing, setPlaying] = useState(false);
    const [started, setStarted] = useState(false);
    const [chapter, setChapter] = useState(0);
    /** Whether it may play: yes once on screen, unless the person has stopped it. */
    const wanted = useRef(true);

    const show = useCallback((time: number) => {
        const { chapters, seconds } = DEMO;
        chapters.forEach((c, i) => {
            const end = chapters[i + 1]?.at ?? seconds;
            const done = Math.min(1, Math.max(0, (time - c.at) / (end - c.at)));
            const bar = bars.current[i];
            if (bar) bar.style.transform = `scaleX(${done.toFixed(3)})`;
        });
        setChapter(chapters.findLastIndex((c) => time >= c.at - 0.05));
    }, []);

    useEffect(() => {
        const host = box.current;
        const el = video.current;
        if (!host || !el) return;
        const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
        if (saving || window.matchMedia('(prefers-reduced-motion: reduce)').matches) wanted.current = false;
        const seen = new IntersectionObserver(
            ([entry]) => {
                // A browser may refuse to play by itself: the picture and the play button are still there.
                if (entry!.isIntersecting && wanted.current) void el.play().catch(() => undefined);
                else if (!entry!.isIntersecting) el.pause();
            },
            { threshold: 0.3 },
        );
        seen.observe(host);
        return () => seen.disconnect();
    }, []);

    useEffect(() => {
        if (!playing) return;
        let frame = 0;
        const tick = () => {
            if (video.current) show(video.current.currentTime);
            frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
    }, [playing, show]);

    const toggle = () => {
        const el = video.current;
        if (!el) return;
        wanted.current = el.paused;
        if (el.paused) void el.play().catch(() => undefined);
        else el.pause();
    };
    const jump = (index: number) => {
        const el = video.current;
        if (!el) return;
        const time = DEMO.chapters[index]!.at + 0.01;
        el.currentTime = time;
        show(time);
        wanted.current = true;
        void el.play().catch(() => undefined);
    };

    return (
        <div ref={box} className={className}>
            <div className="demo-shot">
                <div className="demo-frame">
                    <picture>
                        <source media="(max-width: 639px)" srcSet={at(DEMO.phone.poster)} width={DEMO.phone.width} height={DEMO.phone.height} />
                        {/* eslint-disable-next-line @next/next/no-img-element -- already the right size and format */}
                        <img src={at(DEMO.poster)} width={DEMO.width} height={DEMO.height} alt="FreeAgentCoder open in VS Code, next to a pricing page’s code" fetchPriority={priority ? 'high' : undefined} loading={priority ? undefined : 'lazy'} decoding="async" />
                    </picture>
                    <video
                        ref={video}
                        muted
                        loop
                        playsInline
                        preload="none"
                        aria-label={DEMO.name}
                        data-started={started ? '' : undefined}
                        onPlaying={() => {
                            setPlaying(true);
                            setStarted(true);
                        }}
                        onPause={() => setPlaying(false)}
                    >
                        <source media="(max-width: 639px)" src={at(DEMO.phone.file)} type="video/mp4" />
                        <source src={at(DEMO.file)} type="video/mp4" />
                    </video>
                </div>
                {children}
            </div>
            <div className="demo-bar">
                <button type="button" onClick={toggle} aria-label={playing ? 'Pause the demo' : 'Play the demo'} className="demo-play">
                    <svg viewBox="0 0 16 16" width={14} height={14} fill="currentColor" aria-hidden>
                        <path d={playing ? 'M4 2.5h3v11H4zM9 2.5h3v11H9z' : 'M4.5 2.2 13 8l-8.5 5.8z'} />
                    </svg>
                </button>
                <ol className="demo-chapters">
                    {DEMO.chapters.map((c, i) => (
                        <li key={c.name}>
                            <button type="button" onClick={() => jump(i)} aria-current={i === chapter ? 'step' : undefined}>
                                <span className="demo-line">
                                    <span
                                        ref={(el) => {
                                            bars.current[i] = el;
                                        }}
                                    />
                                </span>
                                {c.name}
                            </button>
                        </li>
                    ))}
                </ol>
            </div>
            {/* All five are laid out in the same place, so nothing below moves when the words change. */}
            <div className="demo-words">
                {DEMO.chapters.map((c, i) => (
                    <p key={c.name} aria-hidden={i !== chapter} data-on={i === chapter ? '' : undefined}>
                        {c.text}
                    </p>
                ))}
            </div>
        </div>
    );
}
