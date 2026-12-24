'use client';

import { useCallback, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { InstallLink } from '@/components/InstallLink';
import { Logo } from '@/components/Logo';
import { Icon, type IconName } from '@/components/icons';
import { CLI_COMMAND, CLI_LIVE } from '@/lib/site';
import { CopyCommand } from './CopyCommand';
import { Arrow } from './Hero';
import { span, useScrollProgress } from './progress';

type WayId = 'editor' | 'browser' | 'terminal';

const WAYS: { id: WayId; tab: string; icon: IconName; address: string; note: string; title: string; body: string }[] = [
    {
        id: 'editor',
        tab: 'VS Code',
        icon: 'code',
        address: 'shop · Visual Studio Code',
        note: 'Your own checks, run for you',
        title: 'The agent, in VS Code',
        body: 'For real projects. It reads the code first, shows every change, runs your checks and fixes what fails. A free daily trial starts it with no key.',
    },
    {
        id: 'browser',
        tab: 'Browser',
        icon: 'spark',
        address: 'freeagentcoder.com/fyxable',
        note: 'Runs live, next to the chat',
        title: 'Fyxable, in your browser',
        body: 'Say what you want and watch the page appear next to the chat. Nothing to install, no account. Take the code with you whenever you like.',
    },
    {
        id: 'terminal',
        tab: 'Terminal',
        icon: 'chevronRight',
        address: 'Terminal',
        note: 'Works beside any editor',
        title: 'The same agent, in your terminal',
        body: 'Open any folder and ask. It runs on your own free key, and asks before it changes a file or runs a command.',
    },
];

/** Where the windows pass like a deck of cards while the section is pinned. The same words as in globals.css (.ways). */
const DECK = '(min-width: 1024px) and (min-height: 620px) and (prefers-reduced-motion: no-preference)';
/** The part of the scroll the deck turns in; the rest is a moment on the last window before the page moves on. */
const TURN = 0.92;

const smooth = (t: number) => t * t * (3 - 2 * t);
/** Scroll 0…1 to a place in the deck 0…2, resting on each window before the next one comes. */
const place = (p: number) => {
    const x = span(p, 0, TURN) * (WAYS.length - 1);
    const at = Math.min(WAYS.length - 2, Math.floor(x));
    return at + smooth(span(x - at, 0.28, 0.92));
};

const CTA = 'group inline-flex items-center gap-2 rounded-full bg-zinc-950 px-7 py-4 text-[15.5px] font-semibold text-white shadow-[0_18px_50px_-14px_rgb(0_0_0/0.7)] transition-transform hover:scale-[1.03]';

/**
 * Every way to use FreeAgentCoder, shown at work. The windows arrive lying back and settle upright as the section comes
 * in. On a wide screen the section then holds still while the three windows pass, front to back; on a phone, and with
 * reduced motion, one shows at a time and the tabs change it.
 */
export function Ways() {
    const [active, setActive] = useState<WayId>('editor');
    const host = useRef<HTMLElement>(null);
    const stage = useRef<HTMLDivElement>(null);
    const hills = useRef<HTMLDivElement>(null);
    const tabs = useRef<HTMLDivElement>(null);
    const front = useRef(0);
    const deck = useRef<MediaQueryList | null>(null);
    const isDeck = useCallback(() => (deck.current ??= window.matchMedia(DECK)).matches, []);

    useScrollProgress(
        host,
        (p) => {
            const section = host.current;
            if (!section || !stage.current) return;
            const still = section.dataset.still === 'on';
            const vh = window.innerHeight;
            // Screens scrolled since the section's top came in at the bottom: 1 when it reaches the top.
            const risen = 1 + (p * Math.max(1, section.offsetHeight - vh)) / vh;
            const up = still ? 1 : smooth(span(risen, 0.1, 0.98));
            stage.current.style.transform = up === 1 ? '' : `translate3d(0, ${(1 - up) * 80}px, ${(1 - up) * -420}px) rotateX(${(1 - up) * 46}deg)`;
            hills.current?.querySelectorAll<HTMLElement>('[data-hill]').forEach((hill, i) => {
                hill.style.transform = still ? '' : `translate3d(0, ${((1.6 - risen) * (26 - i * 9)).toFixed(1)}px, 0)`;
            });

            const windows = Array.from(stage.current.children) as HTMLElement[];
            if (still || !isDeck()) {
                for (const el of windows) el.style.transform = el.style.visibility = '';
                return;
            }
            const at = place(p);
            windows.forEach((el, i) => {
                const d = i - at;
                // Waiting: further back and higher, leaning away. Leaving: tips toward you and drops out of the scene.
                // Always solid: seen through each other, two windows of text read as a smudge.
                const move =
                    d >= 0
                        ? `translate3d(${d * 22}px, ${d * -62}px, ${d * -170}px) rotateX(${Math.min(1, d) * 6}deg)`
                        : `translate3d(${d * -30}px, ${-d * vh * 0.98}px, ${-d * 120}px) rotateX(${d * 38}deg) rotateZ(${d * 5}deg)`;
                el.style.transform = Math.abs(d) < 0.001 ? '' : move;
                el.style.visibility = d <= -0.98 ? 'hidden' : 'visible';
            });
            const now = Math.round(at);
            if (now !== front.current) {
                front.current = now;
                setActive(WAYS[now]!.id);
            }
        },
        0,
        { early: true },
    );

    const pick = (index: number) => {
        const section = host.current;
        // In the deck the scroll decides which window is in front, so go to that place in it.
        if (section && isDeck()) {
            const room = section.offsetHeight - window.innerHeight;
            const top = section.getBoundingClientRect().top + window.scrollY;
            window.scrollTo({ top: top + room * TURN * (index / (WAYS.length - 1)) + 1, behavior: 'smooth' });
        } else {
            setActive(WAYS[index]!.id);
        }
    };

    /** Arrow keys move between the tabs, as people using a keyboard or a screen reader expect. */
    const onKeyDown = (event: KeyboardEvent) => {
        const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        event.preventDefault();
        const next = (WAYS.findIndex((w) => w.id === active) + step + WAYS.length) % WAYS.length;
        pick(next);
        tabs.current?.querySelector<HTMLElement>(`#way-${WAYS[next]!.id}`)?.focus({ preventScroll: true });
    };

    return (
        <section ref={host} id="ways" data-nav="light" className="ways relative bg-[#070708]" aria-labelledby="ways-title">
            <div className="ways-pin px-2 pt-4 sm:px-3 sm:pt-6">
                <div className="ways-scene relative h-full overflow-hidden rounded-[22px] text-zinc-950 sm:rounded-[28px]">
                    <Hills host={hills} />
                    <div className="ways-grid relative mx-auto grid h-full max-w-[1320px] gap-x-12 px-4 pb-14 pt-24 sm:px-10">
                        <div className="ways-head text-center">
                            <h2 id="ways-title" className="cine-display text-[clamp(2.3rem,4.6vw,4.2rem)] font-semibold leading-[1] tracking-[-0.035em]">
                                One free agent. <span className="block text-zinc-950/60">Three ways in.</span>
                            </h2>
                            <div ref={tabs} role="tablist" aria-label="Ways to use it" onKeyDown={onKeyDown} className="mt-8 inline-flex rounded-full bg-white/75 p-1 shadow-[0_10px_30px_-14px_rgb(0_0_0/0.4)]">
                                {WAYS.map((w, i) => (
                                    <button
                                        key={w.id}
                                        id={`way-${w.id}`}
                                        type="button"
                                        role="tab"
                                        aria-selected={w.id === active}
                                        aria-controls={`way-panel-${w.id}`}
                                        tabIndex={w.id === active ? 0 : -1}
                                        onClick={() => pick(i)}
                                        className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-[14px] font-medium transition-colors sm:gap-2 sm:px-5 ${w.id === active ? 'bg-zinc-950 text-white' : 'text-zinc-700 hover:text-zinc-950'}`}
                                    >
                                        <Icon name={w.icon} size={15} />
                                        {w.tab}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="ways-stage" aria-hidden>
                            <div ref={stage} className="ways-deck">
                                {WAYS.map((w) => (
                                    <div key={w.id} data-on={w.id === active ? '' : undefined} className="ways-window">
                                        <div className={`overflow-hidden rounded-[18px] border text-left ${w.id === 'browser' ? 'border-black/10 bg-white' : 'border-black/60 bg-[#181818]'} shadow-[0_50px_100px_-40px_rgb(40_20_10/0.65)]`}>
                                            <Window dark={w.id !== 'browser'} address={w.address}>
                                                {w.id === 'browser' ? <Browser /> : w.id === 'editor' ? <Editor /> : <Term />}
                                            </Window>
                                        </div>
                                        <p className="ways-note">
                                            <Icon name="check" size={14} strokeWidth={2.6} className="text-[#b4552f]" />
                                            {w.note}
                                        </p>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* All three are laid out in the same place, so nothing below moves when the words change. */}
                        <div className="ways-words grid text-center">
                            {WAYS.map((w) => (
                                <div key={w.id} id={`way-panel-${w.id}`} role="tabpanel" aria-labelledby={`way-${w.id}`} className={`transition-opacity duration-300 [grid-area:1/1] ${w.id === active ? '' : 'invisible opacity-0'}`}>
                                    <h3 className="text-[19px] font-semibold">{w.title}</h3>
                                    <p className="mt-2 text-[15px] leading-relaxed text-zinc-800">{w.body}</p>
                                    <div className="mt-6">
                                        <Action id={w.id} />
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}

function Action({ id }: { id: WayId }) {
    const arrow = (
        <span className="transition-transform group-hover:translate-x-0.5">
            <Arrow size={15} />
        </span>
    );
    if (id === 'browser') {
        return (
            <a href="/fyxable" className={CTA}>
                Design a page {arrow}
            </a>
        );
    }
    if (id === 'editor') return <InstallLink className={CTA}>Install in VS Code {arrow}</InstallLink>;
    // Until the package is on npm the command would fail for whoever copies it.
    return CLI_LIVE ? (
        <CopyCommand command={CLI_COMMAND} className="!rounded-full !bg-zinc-950 !py-2.5 !pl-6 !pr-3 [&_code]:text-[14px]" />
    ) : (
        <p className="inline-flex rounded-full bg-zinc-950/10 px-6 py-4 text-[15px] font-semibold text-zinc-800">Coming to npm soon</p>
    );
}

function Window({ address, dark, children }: { address: string; dark: boolean; children: ReactNode }) {
    return (
        <>
            <div className={`flex items-center gap-2 border-b px-4 py-3 ${dark ? 'border-white/10 bg-[#1f1f22]' : 'border-black/10 bg-[#f1f1f3]'}`}>
                {[0, 1, 2].map((dot) => (
                    <span key={dot} className={`size-3 rounded-full ${dark ? 'bg-white/20' : 'bg-black/15'}`} />
                ))}
                <span className={`mx-auto max-w-[72%] truncate rounded-[8px] px-3 py-1 sm:px-8 text-[12.5px] ${dark ? 'text-white/60' : 'bg-white text-zinc-500'}`}>{address}</span>
                <span className="hidden w-[52px] sm:block" />
            </div>
            <div className="ways-body">{children}</div>
        </>
    );
}

function Step({ children, busy }: { children: ReactNode; busy?: boolean }) {
    return (
        <li className="flex items-start gap-2.5">
            <span className={`mt-px flex size-[18px] shrink-0 items-center justify-center rounded-full ${busy ? 'border-2 border-zinc-300 border-t-[#d97757] motion-safe:animate-spin' : 'bg-zinc-900 text-white'}`}>{!busy && <Icon name="check" size={11} strokeWidth={3} />}</span>
            {children}
        </li>
    );
}

/** Fyxable at work: the request and its steps on the left, the page it is making on the right. */
function Browser() {
    return (
        <div className="grid h-full grid-rows-[auto_1fr] sm:grid-cols-[232px_1fr] sm:grid-rows-1">
            <div className="flex flex-col border-b border-black/10 bg-[#fafafa] p-4 text-[13.5px] text-zinc-700 sm:border-b-0 sm:border-r">
                <p className="rounded-[12px] bg-zinc-900 px-3.5 py-2.5 font-medium text-white">A page for my pottery studio</p>
                <ul className="mt-4 space-y-2.5">
                    <Step>Clay colours, a soft serif</Step>
                    <Step>This week’s pieces first</Step>
                    <Step>Class times and a map</Step>
                    <Step busy>Building the page…</Step>
                </ul>
                <div className="mt-auto hidden rounded-[14px] border border-black/10 bg-white p-3 sm:block">
                    <p className="text-zinc-400">Make the photos bigger…</p>
                    <div className="mt-3 flex items-center justify-between text-[12.5px] text-zinc-600">
                        <span className="flex items-center gap-1.5">
                            <Logo size={12} className="text-[#d97757]" /> Your free key
                        </span>
                        <span className="flex size-7 -rotate-90 items-center justify-center rounded-full bg-zinc-900 text-white">
                            <Arrow size={13} />
                        </span>
                    </div>
                </div>
            </div>
            <div className="min-h-0 overflow-hidden bg-[#ece7e1] p-2.5 sm:p-4">
                <div className="flex h-full flex-col rounded-[12px] bg-[#f7efe6] px-5 py-4 text-[#33251d] sm:px-7 sm:py-5" style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}>
                    <div className="flex items-center justify-between">
                        <span className="text-[17px] font-bold">Slow Kiln</span>
                        <span className="flex gap-4 font-sans text-[12px] text-[#33251d]/75">
                            <span>Pieces</span>
                            <span>Classes</span>
                            <span>Find us</span>
                        </span>
                    </div>
                    <div className="mt-5 grid flex-1 items-center gap-5 sm:grid-cols-2">
                        <div>
                            <p className="text-[clamp(1.55rem,2.1vw,2.3rem)] leading-[1.12]">Thrown by hand, fired on Fridays.</p>
                            <p className="mt-3 max-w-[17rem] font-sans text-[12.5px] leading-relaxed text-[#33251d]/75">Bowls, cups and vases in small batches. Come and make your own.</p>
                            <span className="mt-4 inline-block rounded-full bg-[#33251d] px-4 py-2 font-sans text-[12px] font-medium text-[#f7efe6]">Book a class</span>
                        </div>
                        <Pots />
                    </div>
                </div>
            </div>
        </div>
    );
}

/** Drawn here, so the sample page has a picture of its own. */
function Pots() {
    return (
        <svg viewBox="0 0 300 260" className="hidden h-auto w-full rounded-[12px] sm:block">
            <rect width="300" height="260" fill="#d9b99b" />
            <circle cx="222" cy="74" r="42" fill="#f3dcc0" />
            <rect y="196" width="300" height="64" fill="#a9745a" />
            <path d="M58 196c-20-26-22-62 2-84 6-6 6-14 4-26h34c-2 12-2 20 4 26 24 22 22 58 2 84z" fill="#6f4433" />
            <path d="M60 86h42v7H60z" fill="#8a5641" />
            <path d="M134 150h76c0 28-14 46-38 46s-38-18-38-46z" fill="#f4e6d4" />
            <path d="M134 150h76v8h-76z" fill="#e3cdb4" />
            <path d="M226 160h40v36h-40z" fill="#4f6158" />
            <path d="M266 168c14 0 14 20 0 20" fill="none" stroke="#4f6158" strokeWidth="6" />
        </svg>
    );
}

const FILES = ['app', '  checkout.py', '  orders.py', '  stock.py', 'tests', '  test_checkout.py', 'README.md'];

function Editor() {
    return (
        <div className="grid h-full bg-[#181818] text-[12.5px] text-[#cccccc] sm:grid-cols-[122px_1fr_250px]">
            <ul className="hidden space-y-1.5 border-r border-white/[0.07] p-4 text-white/60 sm:block">
                {FILES.map((file) => (
                    <li key={file} className={`whitespace-pre ${file.includes('stock.py') ? 'text-white' : ''}`}>
                        {file}
                    </li>
                ))}
            </ul>
            <pre className="hidden overflow-hidden p-4 font-mono text-[11.5px] leading-[1.95] sm:block">
                <span className="text-white/35"># app/stock.py{'\n\n'}</span>
                <span className="tk-kw">def</span> <span className="tk-fn">take</span>(item, count):{'\n'}
                <span className="-mx-4 block bg-[#f87171]/15 px-4">-   item.stock = item.stock - count</span>
                <span className="-mx-4 block bg-[#4ade80]/15 px-4">+   if count &gt; item.stock:</span>
                <span className="-mx-4 block bg-[#4ade80]/15 px-4">+       raise OutOfStock(item)</span>
                <span className="-mx-4 block bg-[#4ade80]/15 px-4">+   item.stock -= count</span>
                {'    '}item.save(){'\n\n\n'}
                <span className="tk-kw">def</span> <span className="tk-fn">put_back</span>(item, count):{'\n'}
                {'    '}item.stock += count{'\n'}
                {'    '}item.save()
            </pre>
            <div className="flex flex-col border-white/[0.07] bg-[#1e1e1e] p-4 pb-9 sm:border-l">
                <p className="flex items-center gap-2 text-[13.5px] font-semibold text-white">
                    <Logo size={14} className="text-[#d97757]" /> FreeAgentCoder
                </p>
                <p className="mt-4 self-end rounded-[12px] border border-white/10 bg-[#292929] px-3 py-2 text-white">The shop sells items we don’t have</p>
                <ul className="mt-4 space-y-2.5">
                    {['Read 6 files', 'Found it: stock can go below zero', 'Changed app/stock.py', 'Added a test for it', 'Ran the tests: 14 passed'].map((line) => (
                        <li key={line} className="flex gap-2">
                            <Icon name="check" size={14} className="mt-0.5 shrink-0 text-[#4ade80]" />
                            {line}
                        </li>
                    ))}
                </ul>
                <p className="mt-4 leading-relaxed text-white">An order for more than you have is now refused.</p>
                <div className="mt-auto flex gap-2 pt-4 text-[12px] font-medium">
                    <span className="rounded-[8px] bg-white px-3 py-1.5 text-zinc-950">Keep</span>
                    <span className="rounded-[8px] border border-white/15 px-3 py-1.5 text-white">Undo</span>
                </div>
            </div>
        </div>
    );
}

/** Drawn from the terminal version's real output (packages/cli). */
function Term() {
    const dim = 'text-white/45';
    return (
        <pre className="h-full overflow-hidden whitespace-pre-wrap bg-[#0f0f11] p-5 font-mono text-[12.5px] leading-[1.65] text-white/90 sm:px-7 sm:py-5 sm:text-[13px]">
            <span className={dim}>~/shop $</span> freeagentcoder{'\n'}
            <span className="font-bold text-[#d97757]">FreeAgentCoder</span> <span className={dim}>~/shop · /help for commands</span>
            {'\n\n'}
            <span className="text-[#d97757]">›</span> add a health check to the api{'\n\n'}
            <span className="text-[#4ade80]">●</span> Read app/main.py{'\n'}
            <span className="text-[#4ade80]">●</span> Edit app/main.py{'\n'}
            <span className={dim}>{'  ⎿ '}</span>
            <span className="text-[#4ade80]">+4</span>
            {'\n'}
            <span className="text-[#4ade80]">{'    + @app.get("/health")\n    + def health():\n    +     return {"ok": True}'}</span>
            {'\n\n'}
            <span className="text-[#e8b44a]">?</span> <b>$ pytest -q</b> <span className={dim}>— runs a command</span>
            {'\n'}
            {'  Allow? '}
            <span className={dim}>(yes / no / always)</span> y{'\n'}
            <span className="text-[#4ade80]">●</span> $ pytest -q{'\n'}
            <span className={dim}>{'  ⎿ '}</span>9 passed{'\n\n'}
            The API now answers at /health.
        </pre>
    );
}

/** Low hills behind the windows: a quiet horizon, drawn for this page. The near ones move less than the far ones as you scroll. */
const HILLS = [
    { d: 'M0 90C190 10 330 120 520 70S880-10 1080 40s260 60 360 20v320H0z', fill: '#eec8ae', height: '58%' },
    { d: 'M0 110c210-70 380 20 600-20s340-90 520-50 220 70 320 40v300H0z', fill: '#e3ab8b', height: '44%' },
    { d: 'M0 90c260-60 420 10 700-20s460-70 740-10v320H0z', fill: '#d18d6b', height: '26%' },
];

function Hills({ host }: { host: RefObject<HTMLDivElement | null> }) {
    return (
        <div ref={host} aria-hidden>
            <div className="absolute left-[58%] top-[12%] size-[min(46vw,420px)] rounded-full bg-[#fff6ec] opacity-80" />
            {HILLS.map((hill) => (
                <svg key={hill.fill} data-hill viewBox="0 0 1440 380" preserveAspectRatio="none" className="absolute inset-x-0 -bottom-10 w-full will-change-transform" style={{ height: hill.height }}>
                    <path d={hill.d} fill={hill.fill} />
                </svg>
            ))}
        </div>
    );
}
