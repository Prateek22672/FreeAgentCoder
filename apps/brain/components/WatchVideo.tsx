'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Video } from '@/lib/media';

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/**
 * A video to sit and watch, with the browser's own controls, and its chapters as a list to jump by. A link with ?t=12
 * starts there: search engines link to the chapters that way. Its children are the title above it, on the same field.
 */
export function WatchVideo({ video, children }: { video: Video; children?: ReactNode }) {
    const el = useRef<HTMLVideoElement>(null);
    const [chapter, setChapter] = useState(0);

    const go = (seconds: number) => {
        if (!el.current) return;
        el.current.currentTime = seconds;
        void el.current.play().catch(() => undefined);
    };
    useEffect(() => {
        const start = Number(new URLSearchParams(window.location.search).get('t'));
        if (start > 0 && start < video.seconds) go(start);
    }, [video.seconds]);

    return (
        <>
            <div className="page-top">
                <div className="wrap max-w-[1320px]">
                    {children}
                    <video
                        ref={el}
                        controls
                        muted
                        playsInline
                        preload="metadata"
                        poster={`/media/${video.thumbnail}`}
                        width={video.width}
                        height={video.height}
                        aria-label={video.name}
                        className="mt-12 block h-auto w-full bg-[#1a1016]"
                        onTimeUpdate={(event) => {
                            const time = event.currentTarget.currentTime;
                            setChapter(Math.max(0, video.chapters.findLastIndex((c) => time >= c.at - 0.05)));
                        }}
                    >
                        <source src={`/media/${video.file}`} type="video/mp4" />
                    </video>
                </div>
            </div>
            <ol className="wrap mt-10 max-w-[1320px]">
                {video.chapters.map((c, i) => (
                    <li key={c.name} className="border-b-[1.5px] border-fg">
                        <button type="button" onClick={() => go(c.at + 0.01)} aria-current={i === chapter ? 'step' : undefined} className="group grid w-full grid-cols-[52px_1fr] gap-x-4 py-5 text-left sm:grid-cols-[72px_170px_1fr]">
                            <span className="pt-0.5 text-[16px] tabular-nums text-accent">{clock(c.at)}</span>
                            <span className="text-[clamp(1.4rem,2.1vw,2rem)] font-semibold leading-none tracking-[-0.04em] group-hover:text-accent group-aria-[current]:text-accent">{c.name}</span>
                            <span className="col-start-2 mt-1 text-[16.5px] leading-relaxed text-muted sm:col-start-3 sm:mt-0">{c.text}</span>
                        </button>
                    </li>
                ))}
            </ol>
        </>
    );
}
