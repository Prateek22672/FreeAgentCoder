'use client';

import { usePathname } from 'next/navigation';
import { signOutAction } from './actions';

const ITEMS = [
    { href: '/admin', label: 'Overview', hint: 'What to do next, and the numbers behind it' },
    { href: '/admin/people', label: 'People', hint: 'Each person once: today, this week (Monday 00:00 IST on), week on week, installs, and what each number means' },
    { href: '/admin/ask', label: 'Ask', hint: 'An agent that answers from all the admin data and the project docs' },
    { href: '/admin/keys', label: 'Keys & trial', hint: 'The key pool, photo keys and the free trial' },
    { href: '/admin/hosting', label: 'Hosting', hint: 'Vercel and Cloudflare: who answers the trial, failures, fallbacks, and what to do' },
    { href: '/admin/system', label: 'System map', hint: 'Every part of the system as a live workflow' },
    { href: '/admin/models', label: 'Models', hint: 'Every role, its models and real results' },
    { href: '/admin/learning', label: 'Learning', hint: 'Lessons, error patterns and Fyx chores' },
    { href: '/admin/testing', label: 'Testing', hint: 'Testers, their runs and zips, and evaluating a batch' },
    { href: '/admin/versions', label: 'Versions', hint: 'Performance, output, clarity and consumption per version' },
    { href: '/admin/references', label: 'References', hint: 'Design references' },
    { href: '/admin/roadmap', label: 'Roadmap', hint: 'What is planned' },
    { href: '/admin/settings', label: 'Settings', hint: 'Specialists, paid tier and this site’s keys' },
];

/** The admin pages' shared bar: one place to move between them, the current one marked. */
export function AdminNav() {
    const path = usePathname() ?? '/admin';
    const current = (href: string) => (href === '/admin' ? path === '/admin' : path.startsWith(href));
    return (
        <header className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur">
            <div className="mx-auto flex w-full max-w-350 items-center gap-4 px-4">
                <a href="/admin" className="flex shrink-0 items-center gap-2 py-3 text-[14px] font-semibold text-fg">
                    <span className="inline-block h-2.5 w-2.5 rounded-full bg-accent" aria-hidden />
                    FreeAgentCoder <span className="font-normal text-muted">admin</span>
                </a>
                <nav className="-mb-px flex min-w-0 flex-1 gap-1 overflow-x-auto" aria-label="Admin pages">
                    {ITEMS.map((item) => (
                        <a
                            key={item.href}
                            href={item.href}
                            title={item.hint}
                            aria-current={current(item.href) ? 'page' : undefined}
                            className={`shrink-0 whitespace-nowrap border-b-2 px-2.5 py-3 text-[13px] transition-colors ${
                                current(item.href) ? 'border-accent font-medium text-fg' : 'border-transparent text-muted hover:text-fg'
                            }`}
                        >
                            {item.label}
                        </a>
                    ))}
                </nav>
                <form action={signOutAction} className="shrink-0">
                    <button type="submit" className="rounded-md border border-line px-2.5 py-1 text-[12px] text-muted hover:border-accent hover:text-fg">
                        Sign out
                    </button>
                </form>
            </div>
        </header>
    );
}
