'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { InstallLink } from '@/components/InstallLink';
import { Logo } from '@/components/Logo';
import { Icon } from '@/components/icons';
import { GITHUB } from '@/lib/site';

const LINKS = [
    { href: '/demo', label: 'Demo' },
    { href: '/#ways', label: 'Ways to use it' },
    { href: '/fyxable', label: 'Fyxable' },
    { href: '/guides', label: 'Guides' },
];

/**
 * The menu of every page. At the top of a page it lines up with the page's own edges; once the page moves it draws in to
 * a small glass bar that floats, so it stays in reach without covering much. Plain links on purpose: real page loads.
 * `children` stand next to the name (the home page's list of its own parts).
 */
export function SiteNav({ children }: { children?: ReactNode }) {
    const [away, setAway] = useState(false);
    const [open, setOpen] = useState(false);
    /** The footer has every link itself: the menu makes room for it. */
    const [ended, setEnded] = useState(false);
    const top = useRef<HTMLSpanElement>(null);

    useEffect(() => {
        const seen = new IntersectionObserver(([entry]) => setAway(!entry!.isIntersecting));
        if (top.current) seen.observe(top.current);
        return () => seen.disconnect();
    }, []);
    useEffect(() => {
        const footer = document.querySelector('.site-footer');
        if (!footer) return;
        const seen = new IntersectionObserver(([entry]) => setEnded(entry!.isIntersecting), { rootMargin: '0px 0px -70% 0px' });
        seen.observe(footer);
        return () => seen.disconnect();
    }, []);
    useEffect(() => {
        if (!open) return;
        const close = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
        window.addEventListener('keydown', close);
        return () => window.removeEventListener('keydown', close);
    }, [open]);

    return (
        <>
            <span ref={top} className="site-nav-top" aria-hidden />
            <header className="site-nav" data-away={away || open ? '' : undefined} data-ended={ended && !open ? '' : undefined}>
                <div className="site-nav-bar">
                    <a href="/" aria-label="FreeAgentCoder home" className="flex items-center gap-2.5 whitespace-nowrap text-[16.5px] font-semibold tracking-[-0.02em] text-fg">
                        <Logo size={20} className="site-nav-logo" /> FreeAgentCoder
                    </a>
                    {children}
                    <nav aria-label="Main" className="mx-auto hidden items-center md:flex">
                        {LINKS.map((link) => (
                            <a key={link.href} href={link.href} className="site-nav-link">
                                {link.label}
                            </a>
                        ))}
                        <a href={GITHUB} target="_blank" rel="noreferrer noopener" className="site-nav-link">
                            GitHub
                        </a>
                    </nav>
                    <InstallLink className="site-nav-install ml-auto hidden sm:inline-flex md:ml-0">Install free</InstallLink>
                    <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="site-menu" aria-label={open ? 'Close the menu' : 'Open the menu'} className="site-nav-more ml-auto sm:ml-2 md:hidden">
                        {open ? (
                            <Icon name="close" size={18} />
                        ) : (
                            <svg viewBox="0 0 18 18" width={18} height={18} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                                <path d="M2.5 6h13M2.5 12h13" />
                            </svg>
                        )}
                    </button>
                </div>
                {open && (
                    <nav id="site-menu" aria-label="Menu" className="site-menu md:hidden" onClick={() => setOpen(false)}>
                        {[...LINKS, { href: GITHUB, label: 'GitHub' }].map((link) => (
                            <a key={link.href} href={link.href}>
                                {link.label}
                            </a>
                        ))}
                        <InstallLink className="site-nav-install mt-2 justify-center !py-3.5 text-[16px]">Install free for VS Code</InstallLink>
                    </nav>
                )}
            </header>
        </>
    );
}
