'use client';

import { useEffect } from 'react';
import { clamp, reducedMotion } from './progress';

/** A box inside the page that can still scroll the way the wheel is turning keeps the wheel for itself. */
function scrollsInside(target: EventTarget | null, down: boolean): boolean {
    for (let el = target instanceof Element ? target : null; el && el !== document.body; el = el.parentElement) {
        if (el.scrollHeight <= el.clientHeight + 1) continue;
        const flow = getComputedStyle(el).overflowY;
        if ((flow === 'auto' || flow === 'scroll') && (down ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0)) return true;
    }
    return false;
}

/**
 * A mouse wheel moves a page in steps; this turns each step into a short glide, so what the page draws from the scroll
 * position moves evenly. Only for wheels that click: a trackpad, a touch screen and the keyboard are smooth already and
 * are left alone, and so is everyone who asked for less motion.
 */
export function SmoothScroll() {
    useEffect(() => {
        if (reducedMotion() || !window.matchMedia('(pointer: fine)').matches) return;
        let at = 0;
        let goal = 0;
        let last = 0;
        let frame = 0;
        const stop = () => {
            cancelAnimationFrame(frame);
            frame = 0;
        };
        const tick = (now: number) => {
            // Something else moved the page (a link, a key, the scrollbar): let it.
            if (Math.abs(window.scrollY - at) > 3) return stop();
            at += (goal - at) * (1 - Math.exp(-Math.min(50, now - last) / 105));
            last = now;
            if (Math.abs(goal - at) < 0.6) at = goal;
            window.scrollTo({ top: at, behavior: 'instant' });
            frame = at === goal ? 0 : requestAnimationFrame(tick);
        };
        const onWheel = (event: WheelEvent) => {
            if (event.defaultPrevented || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey || event.deltaX) return;
            const lines = event.deltaMode === WheelEvent.DOM_DELTA_LINE;
            // One click of a wheel is 120 in this old measure, whatever the zoom; a trackpad gives anything else.
            const clicks = (event as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY ?? 0;
            if (!lines && (Math.abs(clicks) < 120 || clicks % 120 !== 0)) return;
            if (scrollsInside(event.target, event.deltaY > 0)) return;
            event.preventDefault();
            if (!frame) {
                at = goal = window.scrollY;
                last = performance.now();
                frame = requestAnimationFrame(tick);
            }
            goal = clamp(goal + event.deltaY * (lines ? 34 : 1), 0, document.documentElement.scrollHeight - window.innerHeight);
        };
        window.addEventListener('wheel', onWheel, { passive: false });
        window.addEventListener('pointerdown', stop);
        window.addEventListener('keydown', stop);
        return () => {
            stop();
            window.removeEventListener('wheel', onWheel);
            window.removeEventListener('pointerdown', stop);
            window.removeEventListener('keydown', stop);
        };
    }, []);
    return null;
}
