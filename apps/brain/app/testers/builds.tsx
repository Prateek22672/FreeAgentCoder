import type { Build } from '@/lib/testing';
import { CHANNEL_NAME } from '@/lib/testRules';
import { compareVersions } from '@/lib/versionCharts';

/**
 * A version that is not out yet: the button, and how to install it. The steps are open the first time and folded after
 * a tester has downloaded one, as by then they know them. Someone on an older build is told a newer one is here.
 */
export function Builds({ builds, got }: { builds: Build[]; got?: string }) {
    if (!builds.length) return null;
    return (
        <section id="build" className="mt-5 rounded-xl border border-accent/50 bg-panel p-4">
            <h2 className="text-[13.5px] font-semibold">Test a version that is not out yet</h2>
            <ul className="mt-3 grid gap-3">
                {builds.map((build) => {
                    const newer = got !== undefined && compareVersions(build.version, got) > 0;
                    return (
                        <li key={build.id} className="flex flex-wrap items-center gap-3">
                            <a href={`/testers/build/${build.id}`} className="rounded-md bg-accent px-3 py-1.5 text-[13.5px] font-semibold text-accent-fg hover:brightness-110">
                                Download {build.version}
                            </a>
                            <span className="rounded border border-line-strong px-1.5 text-[11.5px] text-muted">{CHANNEL_NAME[build.channel]}</span>
                            {newer ? <span className="text-[13px] font-semibold text-accent">New: you have {got}</span> : null}
                            {build.note ? <span className="min-w-0 flex-1 text-[13px] text-muted">{build.note}</span> : null}
                        </li>
                    );
                })}
            </ul>
            <details open={got === undefined} className="mt-3 text-[13px] text-muted">
                <summary className="cursor-pointer font-medium text-fg">How to install</summary>
                <ol className="mt-1.5 list-decimal space-y-1 pl-5 leading-relaxed">
                    <li>Download the file. There is nothing to unzip.</li>
                    <li>
                        In VS Code, open Extensions, press <span className="font-medium text-fg">⋯</span> at the top, and choose <span className="font-medium text-fg">Install from VSIX</span>.
                    </li>
                    <li>Pick the file. That&rsquo;s it.</li>
                </ol>
            </details>
        </section>
    );
}
