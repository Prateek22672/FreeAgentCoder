import type { Insight, Severity } from '@/lib/insights';

const STYLE: Record<Severity, { chip: string; dot: string; word: string }> = {
    act: { chip: 'bg-bad/12 text-bad border-bad/30', dot: 'bg-bad', word: 'Act' },
    watch: { chip: 'bg-warn/12 text-warn border-warn/30', dot: 'bg-warn', word: 'Watch' },
    good: { chip: 'bg-ok/12 text-ok border-ok/30', dot: 'bg-ok', word: 'Good' },
};

/** The ranked actions: what to fix first, what to keep an eye on, and what is going well. */
export function InsightList({ items, empty = 'Nothing needs you right now.', here }: { items: Insight[]; empty?: string; /** The page this list is on: its own link is left out. */ here?: string }) {
    if (!items.length) {
        return <p className="rounded-lg border border-ok/30 bg-ok/10 px-4 py-3 text-[13.5px] text-ok">{empty}</p>;
    }
    return (
        <ol className="grid gap-2.5">
            {items.map((item) => {
                const s = STYLE[item.severity];
                const action = item.action?.href === here ? undefined : item.action;
                return (
                    <li key={item.id} className="flex gap-3 rounded-lg border border-line bg-bg/40 p-3">
                        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${s.dot}`} aria-hidden />
                        <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className={`rounded border px-1.5 py-px text-[10.5px] font-semibold uppercase tracking-wide ${s.chip}`}>{s.word}</span>
                                <span className="text-[13.5px] font-medium text-fg">{item.title}</span>
                            </div>
                            <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{item.detail}</p>
                            {action || item.links?.length ? (
                                <div className="mt-2 flex flex-wrap gap-2">
                                    {action ? (
                                        <a href={action.href} className="rounded-md bg-accent px-2.5 py-1 text-[12px] font-semibold text-accent-fg hover:brightness-110">
                                            {action.label}
                                        </a>
                                    ) : null}
                                    {item.links?.map((link) => (
                                        <a key={link.href} href={link.href} target="_blank" rel="noreferrer" className="rounded-md border border-line px-2.5 py-1 text-[12px] text-muted hover:border-accent hover:text-fg">
                                            {link.label} ↗
                                        </a>
                                    ))}
                                </div>
                            ) : null}
                        </div>
                    </li>
                );
            })}
        </ol>
    );
}
