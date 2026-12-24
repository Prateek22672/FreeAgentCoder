'use client';

import { useEffect, useRef } from 'react';

/**
 * A card that leans toward the pointer in 3D, with a soft light that follows it. It eases back flat when the pointer
 * leaves. Mouse and pen only (a touch screen keeps it flat), and nothing moves with reduced motion.
 */
export function TiltStage({ children, className = '', max = 7 }: { children: React.ReactNode; className?: string; max?: number }) {
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const el = ref.current;
        if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches || !window.matchMedia('(pointer: fine)').matches) return;
        // Eased toward the pointer every frame, so the card glides rather than snaps.
        const goal = { x: 0, y: 0, glow: 0 };
        const now = { x: 0, y: 0, glow: 0 };
        let raf = 0;
        const tick = () => {
            now.x += (goal.x - now.x) * 0.12;
            now.y += (goal.y - now.y) * 0.12;
            now.glow += (goal.glow - now.glow) * 0.12;
            el.style.setProperty('--tilt-x', `${(-now.y * max).toFixed(2)}deg`);
            el.style.setProperty('--tilt-y', `${(now.x * max).toFixed(2)}deg`);
            el.style.setProperty('--glow-x', `${((now.x + 1) * 50).toFixed(1)}%`);
            el.style.setProperty('--glow-y', `${((now.y + 1) * 50).toFixed(1)}%`);
            el.style.setProperty('--glow', now.glow.toFixed(3));
            const moving = Math.abs(goal.x - now.x) + Math.abs(goal.y - now.y) + Math.abs(goal.glow - now.glow) > 0.002;
            raf = moving ? requestAnimationFrame(tick) : 0;
        };
        const wake = () => {
            if (!raf) raf = requestAnimationFrame(tick);
        };
        const move = (event: PointerEvent) => {
            if (event.pointerType === 'touch') return;
            const r = el.getBoundingClientRect();
            goal.x = ((event.clientX - r.left) / r.width) * 2 - 1;
            goal.y = ((event.clientY - r.top) / r.height) * 2 - 1;
            goal.glow = 1;
            wake();
        };
        const leave = () => {
            goal.x = 0;
            goal.y = 0;
            goal.glow = 0;
            wake();
        };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerleave', leave);
        return () => {
            cancelAnimationFrame(raf);
            el.removeEventListener('pointermove', move);
            el.removeEventListener('pointerleave', leave);
        };
    }, [max]);

    return (
        <div className="tilt-scene">
            <div ref={ref} className={`tilt-card ${className}`}>
                {children}
                <div className="tilt-glare" aria-hidden />
            </div>
        </div>
    );
}
