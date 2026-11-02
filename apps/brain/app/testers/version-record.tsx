import type { ReactNode } from 'react';
import type { Build, VersionLine } from '@/lib/testing';
import { CHANNEL_NAME } from '@/lib/testRules';

const day = (at: number) => new Date(at).toISOString().slice(0, 10);

/**
 * The record of every version so far: published ones come from the Marketplace by themselves, and each build stays here
 * after newer ones arrive. Testers and the admin read the same list; the admin also gets `manage`.
 */
export function VersionRecord({ lines, open = false, manage }: { lines: VersionLine[]; open?: boolean; manage?: (build: Build) => ReactNode }) {
    if (!lines.length) return null;
    return (
        <details open={open} className="rounded-xl border border-line bg-panel px-4 py-3 text-[13px]">
            <summary className="cursor-pointer font-medium text-fg">All versions so far: {lines.length}</summary>
            <ul className="mt-2 divide-y divide-line">
                {lines.map((line) => (
                    <li key={line.version} className="grid gap-1 py-2 sm:grid-cols-[5.5rem_1fr]">
                        <span className="font-semibold tabular-nums">{line.version}</span>
                        <div className="grid gap-1 text-[12.5px] text-muted">
                            {line.publishedAt !== undefined ? (
                                <span>
                                    <span className="font-medium text-ok">Published</span>
                                    {line.publishedAt ? <span className="tabular-nums"> · {line.publishedAt}</span> : null}
                                </span>
                            ) : null}
                            {line.builds.map((build) => (
                                <div key={build.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                                    <span>
                                        <span className="font-medium text-fg">{CHANNEL_NAME[build.channel]} build</span>
                                        <span className="tabular-nums"> · {day(build.at)}</span>
                                    </span>
                                    {build.note ? <span className="min-w-0">{build.note}</span> : null}
                                    {build.removedAt ? (
                                        <span className="text-faint">File removed</span>
                                    ) : (
                                        <>
                                            <a href={`/testers/build/${build.id}`} className="text-accent underline">
                                                Download
                                            </a>
                                            {manage?.(build)}
                                        </>
                                    )}
                                </div>
                            ))}
                        </div>
                    </li>
                ))}
            </ul>
        </details>
    );
}
