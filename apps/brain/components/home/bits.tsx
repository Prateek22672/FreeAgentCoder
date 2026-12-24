import type { ReactNode } from 'react';

export function Arrow({ size = 15 }: { size?: number }) {
    return (
        <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="btn-arrow" aria-hidden>
            <path d="M3 8h10M9 4l4 4-4 4" />
        </svg>
    );
}

/** A section's heading and the line under it. `small` is for a heading that shares its row with something else. */
export function Heading({ id, title, children, small = false, className = '' }: { id?: string; title: ReactNode; children?: ReactNode; small?: boolean; className?: string }) {
    return (
        <div className={`rise ${className}`}>
            <h2 id={id} className={small ? 'home-h2 home-h2-small' : 'home-h2'}>
                {title}
            </h2>
            {children && <p className="home-lead mt-7">{children}</p>}
        </div>
    );
}
