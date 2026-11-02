'use client';

import { useActionState } from 'react';
import { testerSignInAction, type TesterSignInState } from './actions';

export function TesterLogin({ configured }: { configured: boolean }) {
    const [state, action, pending] = useActionState<TesterSignInState | undefined, FormData>(testerSignInAction, undefined);
    return (
        <div className="mx-auto mt-24 max-w-sm px-4">
            <h1 className="text-center font-display text-xl font-semibold tracking-tight">Testing FreeAgentCoder</h1>
            <p className="mt-2 text-center text-sm text-muted">{configured ? 'Type the tester code you were given.' : 'Testing is not switched on yet on this site.'}</p>
            <form action={action} className="mt-6 flex flex-col gap-3">
                <input
                    name="code"
                    autoFocus
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="ABCD-EFGH-JKLM-NPQR"
                    aria-label="Tester code"
                    className="h-11 rounded-md border border-line-strong bg-panel px-3 text-center font-mono text-[15px] tracking-wide text-fg outline-none placeholder:text-faint focus:border-accent"
                />
                <button type="submit" disabled={pending} className="h-11 rounded-md bg-accent px-4 text-[15px] font-semibold text-accent-fg hover:brightness-110 disabled:opacity-60">
                    {pending ? 'Checking…' : 'Sign in'}
                </button>
            </form>
            {state?.error ? <p className="mt-3 text-center text-sm text-bad" role="alert">{state.error}</p> : null}
        </div>
    );
}
