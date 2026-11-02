/** Which version you are testing. Links and a plain form, so it works before anything else on the page has loaded. */
export function VersionPicker({ basePath, version, versions, published, testing }: { basePath: string; version: string; versions: string[]; published?: string; testing?: string }) {
    return (
        <div className="flex flex-wrap items-center gap-2">
            {versions.map((v) => (
                <a
                    key={v}
                    href={`${basePath}?v=${encodeURIComponent(v)}`}
                    aria-current={v === version ? 'true' : undefined}
                    className={`rounded-md border px-3 py-1.5 text-[13.5px] tabular-nums ${v === version ? 'border-accent bg-mark font-semibold text-fg' : 'border-line-strong text-muted hover:border-accent hover:text-fg'}`}
                >
                    {v}
                    {v === published ? <span className="ml-1.5 text-[11.5px] font-normal text-faint">published</span> : v === testing ? <span className="ml-1.5 text-[11.5px] font-normal text-faint">test build</span> : null}
                </a>
            ))}
            <form action={basePath} className="flex items-center gap-1.5">
                <input name="v" placeholder="Another version" aria-label="Another version" className="h-8.5 w-36 rounded-md border border-line-strong bg-bg px-2.5 text-[13.5px] text-fg outline-none placeholder:text-faint focus:border-accent" />
                <button type="submit" className="h-8.5 rounded-md border border-line-strong px-2.5 text-[13px] text-muted hover:border-accent hover:text-fg">
                    Use
                </button>
            </form>
        </div>
    );
}
