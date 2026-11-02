'use client';

import { useRef, useState } from 'react';
import { looksLikeZip, putFile } from '@/app/testers/run-form';
import { BUILD_CHANNELS, buildRefusal, CHANNEL_NAME, MAX_BUILD_NOTE, versionFromBuildName, type BuildChannel } from '@/lib/testRules';
import { finishBuildAction, startBuildAction } from './actions';

type Stage = { name: 'idle' } | { name: 'uploading'; percent: number } | { name: 'saving' } | { name: 'done'; version: string };

/** Sends a .vsix straight to private storage, as testers' zips go. The version comes from the file's name. */
export function BuildForm() {
    const formRef = useRef<HTMLFormElement>(null);
    const [stage, setStage] = useState<Stage>({ name: 'idle' });
    const [error, setError] = useState('');
    const [version, setVersion] = useState('');
    const [channel, setChannel] = useState<BuildChannel>('alpha');
    const busy = stage.name === 'uploading' || stage.name === 'saving';

    async function submit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError('');
        const form = new FormData(event.currentTarget);
        const file = form.get('file');
        if (!(file instanceof File) || !file.size) {
            setError('Choose the .vsix file.');
            return;
        }
        const refusal = buildRefusal({ fileName: file.name, bytes: file.size });
        if (refusal || !(await looksLikeZip(file))) {
            setError(refusal ?? 'That is not a real .vsix file. Please choose the one vsce package made.');
            return;
        }
        try {
            setStage({ name: 'uploading', percent: 0 });
            const started = await startBuildAction({ version, channel, note: form.get('note'), fileName: file.name, bytes: file.size });
            if ('error' in started) throw new Error(started.error);
            await putFile(started.uploadUrl, file, (percent) => setStage({ name: 'uploading', percent }));
            setStage({ name: 'saving' });
            const finished = await finishBuildAction(started.id);
            if ('error' in finished) throw new Error(finished.error);
            setStage({ name: 'done', version });
            setVersion('');
            formRef.current?.reset();
        } catch (problem) {
            setStage({ name: 'idle' });
            setError(problem instanceof Error ? problem.message : 'The upload stopped. Please try again.');
        }
    }

    const field = 'h-8.5 rounded-md border border-line-strong bg-bg px-2 text-[13px] text-fg';
    return (
        <form ref={formRef} onSubmit={submit} className="grid gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
                <input
                    type="file"
                    name="file"
                    accept=".vsix"
                    aria-label="The .vsix file"
                    className="text-[13px] text-muted"
                    onChange={(event) => {
                        const name = event.target.files?.[0]?.name ?? '';
                        setVersion(versionFromBuildName(name) ?? '');
                    }}
                />
                <input value={version} onChange={(event) => setVersion(event.target.value)} placeholder="Version, like 0.6.8" aria-label="Version" className={`${field} w-36 tabular-nums`} />
                <div role="radiogroup" aria-label="Kind of build" className="flex gap-1.5">
                    {BUILD_CHANNELS.map((id) => (
                        <button
                            key={id}
                            type="button"
                            role="radio"
                            aria-checked={channel === id}
                            onClick={() => setChannel(id)}
                            className={`h-8.5 rounded-md border px-3 text-[13px] ${channel === id ? 'border-accent bg-mark font-semibold text-fg' : 'border-line-strong text-muted hover:border-accent'}`}
                        >
                            {CHANNEL_NAME[id]}
                        </button>
                    ))}
                </div>
            </div>
            <input name="note" maxLength={MAX_BUILD_NOTE} placeholder="What to look at in this build (testers see this)" aria-label="What to look at" className={`${field} w-full`} />
            <div className="flex flex-wrap items-center gap-3">
                <button type="submit" disabled={busy} className="rounded-md bg-accent px-3 py-1.5 text-[13px] font-semibold text-accent-fg hover:brightness-110 disabled:opacity-60">
                    {stage.name === 'uploading' ? `Uploading ${stage.percent}%` : stage.name === 'saving' ? 'Saving…' : 'Upload build'}
                </button>
                {stage.name === 'done' ? <span className="text-[13px] text-ok">{stage.version} is on the testers&rsquo; page now.</span> : null}
                {error ? (
                    <span role="alert" className="text-[13px] text-bad">
                        {error}
                    </span>
                ) : null}
            </div>
        </form>
    );
}
