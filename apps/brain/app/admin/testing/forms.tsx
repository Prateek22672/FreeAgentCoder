'use client';

import { useActionState } from 'react';
import { CopyButton } from '@/app/testers/copy-button';
import { addTesterAction, pasteEvaluationsAction, renewCodeAction, type CodeState, type PasteState } from './actions';

const FIELD = 'rounded-md border border-line-strong bg-bg px-3 py-2 text-[13.5px] text-fg outline-none placeholder:text-faint focus:border-accent';

function IssuedCode({ issued, siteUrl }: { issued: NonNullable<CodeState['issued']>; siteUrl: string }) {
    const message = `Hi ${issued.name}, here is your place to test FreeAgentCoder: ${siteUrl}/testers\nYour tester code: ${issued.code}`;
    return (
        <div className="mt-3 rounded-lg border border-accent/60 bg-mark p-3 text-[13px]" role="status">
            <p className="font-semibold text-fg">Copy {issued.name}&rsquo;s code now. It is not shown again.</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
                <code className="select-all font-mono text-[15px] tracking-wide text-fg">{issued.code}</code>
                <CopyButton text={message} label="Copy the code and link" />
            </div>
        </div>
    );
}

export function AddTesterForm({ siteUrl }: { siteUrl: string }) {
    const [state, action, pending] = useActionState<CodeState | undefined, FormData>(addTesterAction, undefined);
    return (
        <div>
            <form action={action} className="flex flex-wrap items-center gap-2">
                <input name="name" required maxLength={40} placeholder="Name, like Maya" aria-label="Tester name" className={`${FIELD} h-9 min-w-48 flex-1`} />
                <button type="submit" disabled={pending} className="h-9 rounded-md bg-accent px-3 text-[13px] font-semibold text-accent-fg hover:brightness-110 disabled:opacity-60">
                    {pending ? 'Adding…' : 'Add tester'}
                </button>
            </form>
            {state?.error ? <p className="mt-2 text-[13px] text-bad">{state.error}</p> : null}
            {state?.issued ? <IssuedCode issued={state.issued} siteUrl={siteUrl} /> : null}
        </div>
    );
}

export function RenewCodeForm({ id, siteUrl }: { id: string; siteUrl: string }) {
    const [state, action, pending] = useActionState<CodeState | undefined, FormData>(renewCodeAction, undefined);
    return (
        <div>
            <form action={action}>
                <input type="hidden" name="id" value={id} />
                <button type="submit" disabled={pending} title="For a lost code. The old code stops working." className="text-[12.5px] text-muted hover:text-fg hover:underline disabled:opacity-60">
                    {pending ? 'Making…' : 'New code'}
                </button>
            </form>
            {state?.error ? <p className="mt-1 text-[12.5px] text-bad">{state.error}</p> : null}
            {state?.issued ? <IssuedCode issued={state.issued} siteUrl={siteUrl} /> : null}
        </div>
    );
}

export function PasteEvaluationsForm() {
    const [state, action, pending] = useActionState<PasteState | undefined, FormData>(pasteEvaluationsAction, undefined);
    return (
        <form action={action} className="grid gap-2">
            <textarea
                name="json"
                rows={5}
                required
                spellCheck={false}
                aria-label="Evaluation results as JSON"
                placeholder={'[\n  { "id": "…", "result": "passed", "note": "Filter fixed, count right." }\n]'}
                className={`${FIELD} font-mono text-[12.5px]`}
            />
            <div className="flex flex-wrap items-center gap-3">
                <button type="submit" disabled={pending} className="h-9 rounded-md bg-accent px-3 text-[13px] font-semibold text-accent-fg hover:brightness-110 disabled:opacity-60">
                    {pending ? 'Saving…' : 'Save these results'}
                </button>
                {state?.error ? <span className="text-[13px] text-bad">{state.error}</span> : null}
                {state?.recorded !== undefined ? (
                    <span className={`text-[13px] ${state.skipped ? 'text-warn' : 'text-ok'}`}>
                        {state.recorded} saved{state.skipped ? `, ${state.skipped} could not be read or matched` : ''}.
                    </span>
                ) : null}
            </div>
        </form>
    );
}
