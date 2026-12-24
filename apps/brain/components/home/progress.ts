'use client';

import { useEffect, type RefObject } from 'react';

export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
/** Where t sits between a and b, as 0…1. */
export const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
export const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Follows `target` smoothly while `ref` (or `near`, when what it draws is somewhere else) is near the screen. With reduced
 * motion it draws once, at `still`, and stops.
 */
function useFollow(ref: RefObject<HTMLElement | null>, target: (host: HTMLElement) => number, draw: (p: number) => void, still: number, near = ref) {
    useEffect(() => {
        const host = ref.current;
        if (!host) return;
        if (reducedMotion()) {
            host.dataset.still = 'on';
            draw(still);
            return;
        }
        let frame = 0;
        let current = target(host);
        let visible = false;
        const tick = () => {
            const goal = target(host);
            current = Math.abs(goal - current) < 0.0004 ? goal : current + (goal - current) * 0.14;
            draw(current);
            frame = visible ? requestAnimationFrame(tick) : 0;
        };
        const seen = new IntersectionObserver(
            ([entry]) => {
                visible = entry!.isIntersecting;
                // Gone from the screen before it had caught up: leave it where it belongs, not half drawn.
                if (!visible) draw((current = target(host)));
                else if (!frame) frame = requestAnimationFrame(tick);
            },
            { rootMargin: '200px 0px' },
        );
        seen.observe(near.current ?? host);
        draw(current);
        return () => {
            seen.disconnect();
            cancelAnimationFrame(frame);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
}

/**
 * Drives a pinned section from the scroll position. `p` runs 0 → 1 while the section's sticky frame is on screen, and is
 * smoothed so the motion glides rather than stepping with the wheel. With `early` it goes below 0 while the section is
 * still rising into view (-1 screen = -innerHeight / room), so it can start arriving before it pins.
 */
export function useScrollProgress(ref: RefObject<HTMLElement | null>, draw: (p: number) => void, still = 0.5, options: { early?: boolean } = {}) {
    useFollow(
        ref,
        (host) => {
            const rect = host.getBoundingClientRect();
            const room = Math.max(1, rect.height - window.innerHeight);
            return clamp(-rect.top / room, options.early ? -window.innerHeight / room : 0);
        },
        draw,
        still,
    );
}

/**
 * Drives something as it travels up the screen: 0 while its top is at `from` (a share of the screen's height), 1 once it
 * has reached `to`. Measure an element that does not move by itself; one that is being transformed would chase its own tail.
 * `near` is the element that must be on the screen for it to draw, when that is not the one that is measured.
 */
export function useScrollDraw(ref: RefObject<HTMLElement | null>, draw: (p: number) => void, { from = 0.9, to = 0.3, still = 1, near = ref } = {}) {
    useFollow(ref, (host) => clamp((from - host.getBoundingClientRect().top / window.innerHeight) / (from - to)), draw, still, near);
}
