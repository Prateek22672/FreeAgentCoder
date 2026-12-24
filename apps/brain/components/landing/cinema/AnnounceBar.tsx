'use client';

import { useState } from 'react';
import { CLI_COMMAND } from '@/lib/site';
import { CopyCommand } from './CopyCommand';

/** Named after what it announces, so the next announcement shows even to someone who closed this one. */
const KEY = 'announce:terminal';

/** Runs before the first paint: someone who closed the bar never sees it flash. */
const DECIDE = `(function(){try{if(localStorage.getItem('${KEY}')==='closed')document.documentElement.dataset.announce='closed';}catch(e){}})();`;

/** The slim bar above everything: one piece of news, one thing to do. It scrolls away with the page; the menu follows it up (see PillNav). */
export function AnnounceBar() {
    const [closed, setClosed] = useState(false);
    if (closed) return null;

    const close = () => {
        try {
            localStorage.setItem(KEY, 'closed');
        } catch {
            // Private windows may refuse: closed for this visit only.
        }
        setClosed(true);
        // The menu sits under the bar: let it move up.
        requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    };

    return (
        <>
            <script dangerouslySetInnerHTML={{ __html: DECIDE }} />
            <aside data-announce aria-label="News" className="announce relative flex min-h-12 flex-wrap items-center justify-center gap-x-4 gap-y-1.5 bg-[#0a0a0b] py-2 pl-4 pr-12 text-[13.5px] text-white">
                <p>
                    <strong className="font-semibold">FreeAgentCoder for the terminal is here.</strong> <span className="hidden text-white/60 md:inline">The same free agent, in any folder.</span>
                </p>
                <CopyCommand command={CLI_COMMAND} />
                <a href="#ways" className="hidden font-medium underline decoration-white/40 underline-offset-4 hover:decoration-white lg:inline">
                    See every way to use it
                </a>
                <button type="button" onClick={close} aria-label="Close" className="absolute right-3 top-2 flex size-8 items-center justify-center rounded-md text-white/60 hover:bg-white/10 hover:text-white">
                    ✕
                </button>
            </aside>
        </>
    );
}
