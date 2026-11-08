'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

/** Draws the page again every minute, so it can be left open to watch. */
export function AutoRefresh({ seconds = 60 }: { seconds?: number }) {
    const router = useRouter();
    useEffect(() => {
        const timer = setInterval(() => router.refresh(), seconds * 1000);
        return () => clearInterval(timer);
    }, [router, seconds]);
    return null;
}

/** A time in the viewer's own clock (the page is drawn on a server in UTC), with the day when it is not today. */
export function Clock({ at }: { at: number }) {
    const [text, setText] = useState('');
    useEffect(() => {
        const when = new Date(at);
        const today = when.toDateString() === new Date().toDateString();
        setText(when.toLocaleString([], today ? { hour: '2-digit', minute: '2-digit' } : { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }));
    }, [at]);
    return <span className="tabular-nums">{text || '…'}</span>;
}
