'use client';

import { useEffect, useState } from 'react';
import { desktopOs, type DesktopOs } from '@/lib/desktopOs';

/** "For your computer" on the Fyx download that fits this computer (both Macs on a Mac: a browser cannot tell the chip). */
export function ForYou({ os }: { os: DesktopOs }) {
    const [mine, setMine] = useState(false);
    useEffect(() => {
        const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
        setMine(desktopOs(`${nav.userAgentData?.platform ?? ''} ${nav.platform ?? ''} ${nav.userAgent}`) === os);
    }, [os]);
    return mine ? <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[11px] font-semibold text-accent">For your computer</span> : null;
}
