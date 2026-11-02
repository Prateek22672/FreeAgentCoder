import type { Metadata } from 'next';
import { currentTester } from '@/lib/testing';
import { testerSignOutAction } from './actions';

export const metadata: Metadata = { title: 'Testing', robots: { index: false, follow: false } };

/** The testers' own area: separate from the admin, which holds the key pool, and not linked from the public site. */
export default async function TestersLayout({ children }: { children: React.ReactNode }) {
    const tester = await currentTester();
    return (
        <>
            {tester ? (
                <header className="border-b border-line bg-bg">
                    <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-4 px-4 py-3">
                        <a href="/testers" className="flex items-center gap-2 text-[14px] font-semibold text-fg">
                            <span className="inline-block h-2.5 w-2.5 rounded-full bg-accent" aria-hidden />
                            FreeAgentCoder <span className="font-normal text-muted">testing</span>
                        </a>
                        <form action={testerSignOutAction}>
                            <button type="submit" className="rounded-md border border-line px-2.5 py-1 text-[12px] text-muted hover:border-accent hover:text-fg">
                                Sign out
                            </button>
                        </form>
                    </div>
                </header>
            ) : null}
            {children}
        </>
    );
}
