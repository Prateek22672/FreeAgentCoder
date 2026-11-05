'use client';

import { useRef, useState } from 'react';
import { isZipName, MAX_ZIP_BYTES, MAX_ZIP_LABEL, parseAnswers, type PromptKind } from '@/lib/testRules';
import { finishUploadAction, startUploadAction } from './actions';

const LABEL = 'block text-[13px] font-medium text-fg';
const FIELD = 'mt-1 w-full rounded-md border border-line-strong bg-bg px-3 py-2 text-[14px] text-fg outline-none placeholder:text-faint focus:border-accent';

const RATINGS = [
    { name: 'output', title: 'Output', hint: 'Is what it made right, and good?' },
    { name: 'clarity', title: 'Clarity', hint: 'Did it understand? Did it ask when it needed to? Was the reply clear?' },
    { name: 'speed', title: 'Speed', hint: 'Did it take a fair time for this job?' },
];

function Choices({ name, options, legend }: { name: string; legend: string; options: { value: string; label: string }[] }) {
    return (
        <fieldset>
            <legend className={LABEL}>{legend}</legend>
            <div className="mt-1 flex flex-wrap gap-2">
                {options.map((option) => (
                    <label key={option.value} className="cursor-pointer rounded-md border border-line-strong px-3 py-1.5 text-[13.5px] text-muted has-checked:border-accent has-checked:bg-mark has-checked:text-fg has-focus-visible:outline-2 has-focus-visible:outline-accent">
                        <input type="radio" name={name} value={option.value} className="sr-only" />
                        {option.label}
                    </label>
                ))}
            </div>
        </fieldset>
    );
}

type Stage = { name: 'idle' } | { name: 'checking' } | { name: 'uploading'; percent: number } | { name: 'saving' } | { name: 'done' };

/** Sends the file straight to storage. An XMLHttpRequest because fetch cannot report upload progress. */
export function putFile(url: string, file: File, onProgress: (percent: number) => void): Promise<void> {
    return new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open('PUT', url);
        request.setRequestHeader('content-type', 'application/zip');
        request.upload.onprogress = (event) => {
            if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
        };
        request.onload = () => {
            if (request.status >= 200 && request.status < 300) return resolve();
            reject(new Error(request.status === 413 || /"413"|maximum allowed size/i.test(request.responseText) ? `That zip is over the storage limit of ${MAX_ZIP_LABEL}. Let FreeAgentCoder make the zip: type "zip this project".` : `Storage refused the zip (error ${request.status}). Please try again.`));
        };
        request.onerror = () => reject(new Error('The upload stopped. Check your connection and press the button again.'));
        request.send(file);
    });
}

export async function looksLikeZip(file: File): Promise<boolean> {
    const start = new Uint8Array(await file.slice(0, 2).arrayBuffer());
    return start[0] === 0x50 && start[1] === 0x4b;
}

/**
 * The upload and the answers about a run. Testers get one task and one version
 * from the page around it; the owner picks both here (`tasks`, `asOwner`).
 */
export function RunForm({
    taskId,
    version,
    tasks,
    versions,
    prompts,
    asOwner = false,
    nextHref,
}: {
    taskId?: string;
    version?: string;
    tasks?: { id: string; title: string }[];
    versions?: string[];
    prompts: { kind: PromptKind; label: string }[];
    asOwner?: boolean;
    nextHref?: string;
}) {
    const formRef = useRef<HTMLFormElement>(null);
    const [stage, setStage] = useState<Stage>({ name: 'idle' });
    const [error, setError] = useState('');
    const [ticket, setTicket] = useState<string>();
    const busy = stage.name === 'checking' || stage.name === 'uploading' || stage.name === 'saving';

    async function submit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy) return;
        setError('');
        const data = new FormData(event.currentTarget);
        const answers = {
            computer: data.get('computer'),
            prompt: data.get('prompt'),
            worked: data.get('worked'),
            output: data.get('output'),
            clarity: data.get('clarity'),
            speed: data.get('speed'),
            minutes: data.get('minutes'),
            tokens: data.get('tokens'),
            notes: data.get('notes'),
        };
        const checked = parseAnswers(answers);
        if ('error' in checked) return setError(checked.error);
        const chosenVersion = version ?? String(data.get('version') ?? '');
        const chosenTask = taskId ?? String(data.get('taskId') ?? '');

        try {
            let id = ticket;
            // A failure after the file arrived keeps the ticket, so pressing again does not send it twice.
            if (!id) {
                const file = data.get('zip');
                if (!(file instanceof File) || !file.size) return setError('Choose the zip to upload.');
                if (!isZipName(file.name)) return setError('Only .zip files can be uploaded. Type "zip this project" to FreeAgentCoder and upload that file.');
                if (file.size > MAX_ZIP_BYTES) return setError(`That zip is over ${MAX_ZIP_LABEL}, the limit of our free Supabase plan. Let FreeAgentCoder make the zip (type "zip this project"): it leaves node_modules and .env out, which is nearly always enough.`);
                setStage({ name: 'checking' });
                if (!(await looksLikeZip(file))) throw new Error('That file is not a real zip. Type "zip this project" to FreeAgentCoder and upload that file.');
                const started = await startUploadAction({ version: chosenVersion, taskId: chosenTask, fileName: file.name, bytes: file.size, answers, asOwner });
                if ('error' in started) throw new Error(started.error);
                setStage({ name: 'uploading', percent: 0 });
                await putFile(started.uploadUrl, file, (percent) => setStage({ name: 'uploading', percent }));
                id = started.id;
                setTicket(id);
            }
            setStage({ name: 'saving' });
            const finished = await finishUploadAction({ id, answers, asOwner });
            if ('error' in finished) throw new Error(finished.error);
            setTicket(undefined);
            setStage({ name: 'done' });
            formRef.current?.reset();
        } catch (problem) {
            setStage({ name: 'idle' });
            setError(problem instanceof Error ? problem.message : 'Something went wrong. Please try again.');
        }
    }

    if (stage.name === 'done') {
        return (
            <div className="rounded-lg border border-line bg-bg/40 p-4" role="status">
                <p className="text-[15px] font-semibold text-ok">Saved. Thank you!</p>
                <p className="mt-1 text-[13.5px] text-muted">Your zip and answers are in. They get evaluated together with the rest of the batch.</p>
                <div className="mt-3 flex flex-wrap gap-3 text-[13.5px]">
                    {nextHref ? (
                        <a href={nextHref} className="rounded-md bg-accent px-3 py-1.5 font-semibold text-accent-fg hover:brightness-110">
                            Pick the next task
                        </a>
                    ) : null}
                    <button type="button" onClick={() => setStage({ name: 'idle' })} className="rounded-md border border-line-strong px-3 py-1.5 text-fg hover:border-accent">
                        Add another run
                    </button>
                </div>
            </div>
        );
    }

    return (
        <form ref={formRef} onSubmit={submit} className="grid gap-4">
            {tasks ? (
                <div className="grid gap-3 sm:grid-cols-2">
                    <label className={LABEL}>
                        Task
                        <select name="taskId" className={FIELD}>
                            {tasks.map((task) => (
                                <option key={task.id} value={task.id}>
                                    {task.title}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className={LABEL}>
                        Version
                        <input name="version" list="testing-versions" defaultValue={versions?.[0]} className={FIELD} />
                        <datalist id="testing-versions">
                            {versions?.map((v) => <option key={v} value={v} />)}
                        </datalist>
                    </label>
                </div>
            ) : null}
            <Choices name="prompt" legend="Which prompt did you use?" options={prompts.map((p) => ({ value: p.kind, label: p.label }))} />
            <label className={LABEL}>
                The zip of your project
                <input name="zip" type="file" accept=".zip,application/zip" disabled={!!ticket} className="mt-1 block w-full text-[13.5px] text-muted file:mr-3 file:rounded-md file:border-0 file:bg-panel-2 file:px-3 file:py-1.5 file:text-fg" />
                <span className="mt-1 block text-[12px] font-normal text-faint">{ticket ? 'Your zip already arrived: press the button below to finish.' : `Up to ${MAX_ZIP_LABEL}. Let FreeAgentCoder make it: it leaves node_modules and .env out.`}</span>
            </label>
            <Choices
                name="worked"
                legend="Did it work?"
                options={[
                    { value: 'yes', label: 'Yes' },
                    { value: 'partly', label: 'Partly' },
                    { value: 'no', label: 'No' },
                ]}
            />
            <div className="grid gap-4 sm:grid-cols-3">
                {RATINGS.map((rating) => (
                    <div key={rating.name}>
                        <Choices name={rating.name} legend={`${rating.title}, 1 to 5`} options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }))} />
                        <p className="mt-1 text-[12px] text-faint">{rating.hint}</p>
                    </div>
                ))}
            </div>
            <label className={LABEL}>
                Which computer did you test on?
                <select name="computer" defaultValue="" className={FIELD}>
                    <option value="" disabled>
                        Choose one
                    </option>
                    <option value="windows">Windows</option>
                    <option value="mac">Mac</option>
                    <option value="linux">Linux</option>
                </select>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
                <label className={LABEL}>
                    Minutes it took
                    <input name="minutes" inputMode="decimal" placeholder="5" className={FIELD} />
                </label>
                <label className={LABEL}>
                    Tokens used
                    <input name="tokens" placeholder="41K" className={FIELD} />
                    <span className="mt-1 block text-[12px] font-normal text-faint">From the line at the end of the chat, like &ldquo;12 steps · 3m 20s · 41K tokens&rdquo;. Leave empty if it shows none.</span>
                </label>
            </div>
            <label className={LABEL}>
                What went wrong, in your own words
                <textarea name="notes" rows={4} placeholder="Anything that surprised you, annoyed you or broke. If all went well, say so." className={FIELD} />
            </label>
            {error ? (
                <p className="rounded-md border border-bad/40 bg-bad/10 p-3 text-[13.5px] text-bad" role="alert">
                    {error}
                </p>
            ) : null}
            {stage.name === 'uploading' ? (
                <div role="status">
                    <div className="flex justify-between text-[12.5px] text-muted">
                        <span>Uploading your zip. Please keep this page open.</span>
                        <span className="tabular-nums">{stage.percent}%</span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-panel-2">
                        <div className="h-full rounded-full bg-accent" style={{ width: `${stage.percent}%` }} />
                    </div>
                </div>
            ) : null}
            <div>
                <button type="submit" disabled={busy} className="h-10 rounded-md bg-accent px-4 text-[14px] font-semibold text-accent-fg hover:brightness-110 disabled:opacity-60">
                    {stage.name === 'checking' ? 'Checking…' : stage.name === 'uploading' ? 'Uploading…' : stage.name === 'saving' ? 'Saving…' : ticket ? 'Finish saving' : 'Upload and send'}
                </button>
            </div>
        </form>
    );
}
