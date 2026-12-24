'use client';

import { useRef } from 'react';
import { InstallLink } from '@/components/InstallLink';
import { Icon } from '@/components/icons';
import { CLI_LIVE } from '@/lib/site';
import { AgentDemo } from './AgentDemo';
import { TypedHeadline } from './TypedHeadline';

const HEADLINE = ['Your codebase', 'has a brain.'];
import { ease, span, useScrollProgress } from './progress';

export function Star({ size = 14, className }: { size?: number; className?: string }) {
    return (
        <svg viewBox="0 0 24 24" width={size} height={size} className={className} fill="currentColor" aria-hidden>
            <path d="M12 0c.9 6.6 4.8 10.9 12 12-7.2 1.1-11.1 5.4-12 12-.9-6.6-4.8-10.9-12-12C7.2 10.9 11.1 6.6 12 0z" />
        </svg>
    );
}

function DownloadIcon() {
    return (
        <svg viewBox="0 0 16 16" width={16} height={16} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10" />
        </svg>
    );
}

export function Arrow({ size = 13 }: { size?: number }) {
    return (
        <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M3 8h10M9 4l4 4-4 4" />
        </svg>
    );
}

/** The live Marketplace figures, shown as they are. */
export interface Trust {
    installs: number;
    rating: number;
    ratings: number;
}

function installs(n: number): string {
    return n >= 1_000 ? `${(Math.floor(n / 100) / 10).toLocaleString('en-US')}K+` : n.toLocaleString('en-US');
}

/** A second way in, beside the install button: the same shape, quieter. */
const OTHER = 'items-center gap-3 rounded-[14px] border border-white/15 bg-white/10 py-2.5 pl-4 pr-5 text-white backdrop-blur transition-colors hover:bg-white/20 sm:pl-3.5';

/**
 * The opening card, in layers. Scrolling leans the headline back into the card
 * while the words under it follow more slowly, and the panel, which stands at an
 * angle, turns to face you, ready to fly on to the carousel (see PanelFlight).
 */
export function Hero({ trust }: { trust?: Trust }) {
    const host = useRef<HTMLElement>(null);
    const headline = useRef<HTMLDivElement>(null);
    const words = useRef<HTMLDivElement>(null);
    const live = useRef<HTMLDivElement>(null);

    useScrollProgress(
        host,
        (p) => {
            const t = ease(span(p, 0, 1));
            // With reduced motion this draws once: everything stays flat and in place.
            const turn = host.current?.dataset.still === 'on' ? 0 : 1 - t;
            if (headline.current) headline.current.style.transform = `translate3d(0, ${t * 9}vh, ${t * -320}px) rotateX(${t * 24}deg)`;
            if (words.current) words.current.style.transform = `translate3d(0, ${t * -2}vh, ${t * -110}px)`;
            // Flat by the time the copy of it takes off, so the hand-over is not seen.
            if (live.current) live.current.style.transform = `translate3d(${-t * 4}vw, ${t * 16}vh, 0) perspective(1500px) rotateX(${turn * 4}deg) rotateY(${turn * -13}deg)`;
        },
        0,
    );

    return (
        <section ref={host} className="cine-hero relative h-[150vh] bg-[#ececf0]">
            <div className="sticky top-0 h-dvh p-2 sm:p-3">
                <div className="cine-graphite relative h-full overflow-hidden rounded-[22px] sm:rounded-[28px]">
                    <div className="relative flex h-full flex-col px-6 pt-24 [perspective-origin:14%_60%] [perspective:1300px] sm:px-12 sm:pt-[4.5rem] md:pb-10">
                        <div ref={headline} className="origin-[0%_100%] will-change-transform">
                            <TypedHeadline
                                className="cine-display text-[clamp(2.9rem,9.2vw,7.4rem)] font-semibold leading-[0.95] tracking-[-0.035em]"
                                lines={HEADLINE}
                                lineClassNames={['text-white', 'text-white/45']}
                            />
                        </div>

                        {/* On a phone the panel comes last and rises from the bottom edge: the words and the buttons are never pushed off the screen. */}
                        <div className="order-last flex justify-center pt-8 md:hidden">
                            <AgentDemo width="w-[min(270px,72vw)]" />
                        </div>
                        <div ref={words} className="mt-6 flex origin-[0%_100%] flex-col gap-8 will-change-transform md:mt-auto md:flex-row md:items-end md:justify-between">
                            <div className="md:max-w-[58vw]">
                                <p className="max-w-[27rem] text-[15px] leading-relaxed text-white/80 sm:text-[16px]">
                                    One free AI coding agent that reads your code before it changes it.{' '}
                                    {CLI_LIVE ? 'Use it in VS Code, in your browser or in your terminal' : 'Use it in VS Code or in your browser today, and in your terminal soon'}, on your own free keys.
                                </p>
                                <div className="mt-7 flex flex-wrap items-stretch gap-3">
                                    {/* The main action: install, in two lines, like a download button. */}
                                    <InstallLink className="group inline-flex items-center gap-3 rounded-[14px] bg-white py-2.5 pl-3.5 pr-5 text-zinc-950 shadow-[0_14px_40px_-12px_rgb(0_0_0/0.6)] transition-transform hover:scale-[1.03]">
                                        <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-zinc-950 text-white">
                                            <DownloadIcon />
                                        </span>
                                        <span className="flex flex-col text-left leading-tight">
                                            <span className="text-[15px] font-semibold">Install extension</span>
                                            <span className="text-[11.5px] font-medium text-zinc-500">for VS Code · free</span>
                                        </span>
                                    </InstallLink>
                                    <a href="/fyxable" className={`inline-flex ${OTHER}`}>
                                        <span className="hidden size-9 shrink-0 items-center justify-center rounded-[10px] bg-white/10 sm:flex">
                                            <Icon name="spark" size={17} />
                                        </span>
                                        <span className="flex flex-col text-left leading-tight">
                                            <span className="text-[15px] font-semibold">Fyxable</span>
                                            <span className="text-[11.5px] font-medium text-white/55">in your browser</span>
                                        </span>
                                    </a>
                                    <a href="#ways" className={`hidden sm:inline-flex ${OTHER}`}>
                                        <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-white/10">
                                            <Icon name="chevronRight" size={17} />
                                        </span>
                                        <span className="flex flex-col text-left leading-tight">
                                            <span className="text-[15px] font-semibold">Terminal</span>
                                            <span className="text-[11.5px] font-medium text-white/55">{CLI_LIVE ? 'one command' : 'coming to npm soon'}</span>
                                        </span>
                                    </a>
                                </div>
                                <a
                                    href="https://marketplace.visualstudio.com/items?itemName=PrateekKoratala.freeagentcoder"
                                    target="_blank"
                                    rel="noreferrer noopener"
                                    className="mt-5 inline-flex flex-wrap items-center gap-x-3 gap-y-1 rounded-full border border-white/10 bg-white/[0.06] py-1.5 pl-2 pr-4 text-[12.5px] text-white/75 backdrop-blur transition-colors hover:bg-white/10"
                                >
                                    <span className="flex items-center gap-1.5 rounded-full bg-[#4ade80]/15 px-2 py-0.5 font-medium text-[#4ade80]">
                                        <svg viewBox="0 0 16 16" width={12} height={12} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                                            <path d="M8 1.5 13.5 4v4c0 3.2-2.3 5.6-5.5 6.5C4.8 13.6 2.5 11.2 2.5 8V4L8 1.5Z" />
                                            <path d="m5.5 8 1.8 1.8L10.8 6.3" />
                                        </svg>
                                        Visual Studio Marketplace
                                    </span>
                                    {/* The real install count, shown once it reaches 1,000 and kept up to date from the Marketplace. */}
                                    {trust && trust.installs >= 1_000 ? <span>{installs(trust.installs)} installs</span> : <span>Free · install in one click</span>}
                                </a>
                                <p className="mt-3 max-w-[30rem] text-[12px] leading-relaxed text-white/45">
                                    Free keys that work: Gemini, Groq, NVIDIA and OpenRouter, no card needed. Mistral, Cerebras and keys copied from the internet will fail.
                                </p>
                            </div>
                            <p data-fly-avoid className="hidden max-w-[19rem] text-right text-[13px] leading-relaxed text-white/60 transition-opacity duration-300 data-[covered]:opacity-0 motion-reduce:!hidden xl:block">
                                From a GitHub link to a verified change: it maps the code, plans the edit and runs your tests before it says done.
                            </p>
                        </div>
                    </div>
                    <div ref={live} data-fly="from" className="absolute right-[7%] top-[13%] hidden will-change-transform md:block">
                        <AgentDemo width="w-[min(340px,44vh,26vw)]" />
                    </div>
                </div>
            </div>
        </section>
    );
}
