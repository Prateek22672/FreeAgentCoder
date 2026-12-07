import { sizeText, type Offer, type ProductLine } from '@/lib/publicBuilds';
import { CHANNEL_NAME } from '@/lib/testRules';
import { compareVersions } from '@/lib/versionCharts';
import { ForYou } from './for-you';

const day = (at: number) => (at ? new Date(at).toISOString().slice(0, 10) : '');

const Badge = ({ latest }: { latest: boolean }) => (
    <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${latest ? 'bg-ok/15 text-ok' : 'border border-line-strong text-muted'}`}>{latest ? 'Latest' : 'Old'}</span>
);

function HowToInstall({ line, open }: { line: ProductLine; open: boolean }) {
    const { product, mac, linux } = line;
    return (
        <details open={open} className="mt-2.5 text-[13px] text-muted">
            <summary className="cursor-pointer font-medium text-fg">How to install</summary>
            {mac ? (
                <ol className="mt-1.5 list-decimal space-y-1 pl-5 leading-relaxed">
                    <li>Download the file, open it, and drag Fyx into Applications.</li>
                    <li>
                        Open Fyx. Your Mac warns that it cannot check who made it, because this test version is not signed with Apple yet. Go to <span className="font-medium text-fg">System Settings</span>, <span className="font-medium text-fg">Privacy &amp; Security</span>, scroll down and press <span className="font-medium text-fg">Open Anyway</span>.
                    </li>
                    <li>
                        If it says the app is damaged, run this once in Terminal: <code className="select-all text-fg">xattr -cr /Applications/Fyx.app</code>
                    </li>
                    <li>Fyx sits in the menu bar at the top of your screen. New versions come from this page: on a Mac it does not update itself yet.</li>
                    <li>Please tell us what looks wrong or does not work: the Mac version is new, and it does not yet stay on the desktop behind your apps as it does on Windows.</li>
                </ol>
            ) : linux ? (
                <ol className="mt-1.5 list-decimal space-y-1 pl-5 leading-relaxed">
                    <li>Download the file. It is the whole app: there is nothing to install.</li>
                    <li>
                        Let it run, once: right-click it, Properties, Permissions, tick <span className="font-medium text-fg">Allow executing file as program</span>. Or in a terminal: <code className="select-all text-fg">chmod +x Fyx-*.AppImage</code>
                    </li>
                    <li>Double-click it to open Fyx. New versions come from this page: on Linux it does not update itself yet.</li>
                    <li>Please tell us what looks wrong or does not work: the Linux version is new, and it does not yet stay on the desktop behind your apps as it does on Windows.</li>
                </ol>
            ) : product === 'extension' ? (
                <ol className="mt-1.5 list-decimal space-y-1 pl-5 leading-relaxed">
                    <li>Download the file. There is nothing to unzip.</li>
                    <li>
                        In VS Code, open Extensions, press <span className="font-medium text-fg">⋯</span> at the top, and choose <span className="font-medium text-fg">Install from VSIX</span>.
                    </li>
                    <li>Pick the file. That&rsquo;s it. Come back here when a newer one is marked Latest.</li>
                </ol>
            ) : (
                <ol className="mt-1.5 list-decimal space-y-1 pl-5 leading-relaxed">
                    <li>Download the file and open it. It installs by itself in about 10 seconds.</li>
                    <li>
                        If Windows says it protected your PC, press <span className="font-medium text-fg">More info</span>, then <span className="font-medium text-fg">Run anyway</span>. This goes away once Fyx is on the Microsoft Store.
                    </li>
                    <li>That&rsquo;s the only time. From then on Fyx updates itself, and you can check under Settings, More.</li>
                </ol>
            )}
        </details>
    );
}

function OfferCard({ line, got }: { line: ProductLine; got?: string }) {
    const { latest, older } = line;
    const behind = got !== undefined && compareVersions(latest.version, got) > 0;
    const current = got !== undefined && compareVersions(latest.version, got) === 0;
    return (
        <li className="rounded-lg border border-line bg-bg/40 p-3.5">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <h3 className="text-[14px] font-semibold">{line.name}</h3>
                <span className="tabular-nums text-[13.5px] font-medium">{latest.version}</span>
                <Badge latest />
                <span className="rounded border border-line-strong px-1.5 text-[11px] text-muted">{CHANNEL_NAME[latest.channel]}</span>
                {line.product === 'fyx' ? <ForYou os={line.mac ? 'mac' : line.linux ? 'linux' : 'win'} /> : null}
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-3">
                <a href={`/testers/build/${latest.id}`} className="rounded-md bg-accent px-3.5 py-1.5 text-[13.5px] font-semibold text-accent-fg hover:brightness-110">
                    Download {latest.version}
                </a>
                {sizeText(latest.bytes) ? <span className="text-[12.5px] tabular-nums text-muted">{sizeText(latest.bytes)}</span> : null}
                <span className="text-[12.5px] text-muted">{line.worksOn}</span>
                {behind ? <span className="text-[13px] font-semibold text-accent">New: you have {got}</span> : null}
                {current ? <span className="text-[13px] text-ok">You have this one</span> : null}
            </div>
            {latest.note ? <p className="mt-2 text-[13px] leading-relaxed text-muted">{latest.note}</p> : null}
            <HowToInstall line={line} open={got === undefined} />
            {older.length ? <OlderOnes older={older} /> : null}
        </li>
    );
}

function OlderOnes({ older }: { older: Offer[] }) {
    return (
        <details className="mt-2 text-[13px] text-muted">
            <summary className="cursor-pointer font-medium text-fg">Older versions: {older.length}</summary>
            <ul className="mt-1.5 grid gap-1.5">
                {older.map((offer) => (
                    <li key={offer.id} className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <span className="font-medium tabular-nums text-fg">{offer.version}</span>
                        <Badge latest={false} />
                        <span className="tabular-nums text-[12.5px]">{day(offer.at)}</span>
                        <a href={`/testers/build/${offer.id}`} className="text-accent underline">
                            Download
                        </a>
                        {offer.note ? <span className="min-w-0 text-[12.5px]">{offer.note}</span> : null}
                    </li>
                ))}
            </ul>
        </details>
    );
}

/**
 * What testers download: the newest of each product at the top, marked Latest, one press away, and whatever came before
 * it marked Old. The install steps are open until a tester has downloaded that product once. New versions appear here by
 * themselves when they are published. The admin sees this same card, so what it shows is what testers get.
 */
export function Builds({ lines, got = {}, empty }: { lines: ProductLine[]; got?: Partial<Record<'extension' | 'fyx' | 'fyx-mac' | 'fyx-linux', string>>; empty?: string }) {
    if (!lines.length) {
        return empty ? <p className="mt-5 rounded-xl border border-line bg-panel p-4 text-[13.5px] text-muted">{empty}</p> : null;
    }
    return (
        <section id="build" className="mt-5 rounded-xl border border-accent/50 bg-panel p-4">
            <h2 className="text-[13.5px] font-semibold">Download the newest version</h2>
            <p className="mt-1 text-[12.5px] text-muted">Fyx needs testing on Windows, Mac and Linux: the one for your computer is marked.</p>
            <ul className="mt-3 grid gap-3">
                {lines.map((line) => (
                    <OfferCard key={line.key} line={line} got={got[line.mac ? 'fyx-mac' : line.linux ? 'fyx-linux' : line.product]} />
                ))}
                {lines.some((line) => line.mac) ? null : (
                    <li className="rounded-lg border border-dashed border-line p-3.5 text-[13px] text-muted">
                        <span className="font-semibold text-fg">Fyx for Mac</span> is on its way. It shows up here by itself as soon as the first build is ready.
                    </li>
                )}
            </ul>
        </section>
    );
}
