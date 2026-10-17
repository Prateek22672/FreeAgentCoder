import type { Metadata } from 'next';
import { isSignedIn } from '@/lib/admin';
import { AskChat } from './ask-chat';

export const metadata: Metadata = { title: 'Ask · Admin', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** The admin agent: questions about FreeAgentCoder answered from the live admin data and the project's documents. */
export default async function AskPage() {
    if (!(await isSignedIn())) {
        return (
            <main className="mx-auto max-w-xl px-4 py-16 text-fg">
                <p>
                    Sign in on the <a href="/admin" className="text-accent underline">admin page</a> first.
                </p>
            </main>
        );
    }
    return (
        <main className="mx-auto w-full max-w-4xl px-4 pb-10 pt-6 text-fg">
            <h1 className="text-2xl font-semibold tracking-tight">Ask</h1>
            <p className="mt-1 max-w-3xl text-[13.5px] leading-relaxed text-muted">
                An agent that reads everything this admin has (users, the free trial, the key pool, tasks, models, failures, learning, the test lab, the roadmap) and the
                project&rsquo;s own documents, then answers with the real numbers and what to do. It only reads: it never changes a setting or a key. It runs on the
                pool&rsquo;s models, so the numbers it reads go to that provider; no key, code or prompt of a user is among them.
            </p>
            <div className="mt-5">
                <AskChat />
            </div>
        </main>
    );
}
