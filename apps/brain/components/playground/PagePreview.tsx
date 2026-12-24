'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from '@/components/icons';
import { FRAME_SCRIPT } from '@/lib/frameScript';
import { framed, pageColours, palettes, setColours, setWords } from '@/lib/staticPage';

/**
 * A plain page, shown at once: no runtime, no install. Its words change where they stand, its colours with one press, and
 * neither asks a model. The page is loaded again only when it was changed from outside (the agent, the code, undo).
 */
export function PagePreview({ files, page, notes, start, onChange, onFix, children }: { files: Record<string, string>; page: string; notes?: string[]; /** The colours the page came with. */ start?: string[]; onChange: (html: string) => void; onFix: (problem: string) => void; children?: ReactNode }) {
    const frame = useRef<HTMLIFrameElement>(null);
    const html = files[page] ?? '';
    /** The page as the frame has it, with the changes that were made in it. */
    const inFrame = useRef<string | undefined>(undefined);
    const [source, setSource] = useState('');
    const [words, setWordsOn] = useState(false);
    const [why, setWhy] = useState(false);
    const [tip, setTip] = useState<string>();
    const [problem, setProblem] = useState<string>();
    const others = useMemo(() => JSON.stringify(Object.entries(files).filter(([path]) => path !== page)), [files, page]);

    useEffect(() => {
        if (inFrame.current === html + others) return;
        // Half a page while someone is typing in the code is not worth loading.
        const timer = window.setTimeout(
            () => {
                inFrame.current = html + others;
                setProblem(undefined);
                setSource(framed(files, page, FRAME_SCRIPT));
            },
            source ? 250 : 0,
        );
        return () => window.clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [html, others, page]);

    const tell = useCallback((message: unknown) => frame.current?.contentWindow?.postMessage(message, '*'), []);
    const latest = useRef({ html, others, words, why, notes, onChange });
    latest.current = { html, others, words, why, notes, onChange };

    useEffect(() => {
        const listen = (event: MessageEvent) => {
            if (!frame.current || event.source !== frame.current.contentWindow) return;
            const m = event.data as { fy?: string; index?: unknown; text?: unknown };
            const now = latest.current;
            if (m.fy === 'ready') {
                tell({ fy: 'words', on: now.words });
                tell({ fy: 'notes', notes: now.why ? now.notes : [] });
            } else if (m.fy === 'words' && typeof m.index === 'number' && typeof m.text === 'string') {
                const next = setWords(now.html, m.index, m.text.slice(0, 2_000));
                if (next === now.html) return;
                inFrame.current = next + now.others;
                now.onChange(next);
            } else if (m.fy === 'fixed') {
                setTip('This part is drawn by the page’s own code. Ask for the change in the chat.');
            } else if (m.fy === 'error' && typeof m.text === 'string') {
                setProblem(m.text.slice(0, 300));
            }
        };
        window.addEventListener('message', listen);
        return () => window.removeEventListener('message', listen);
    }, [tell]);

    useEffect(() => tell({ fy: 'words', on: words }), [words, tell]);
    useEffect(() => tell({ fy: 'notes', notes: why ? notes : [] }), [why, notes, tell]);
    useEffect(() => {
        if (!tip) return;
        const timer = window.setTimeout(() => setTip(undefined), 5_000);
        return () => window.clearTimeout(timer);
    }, [tip]);

    const colours = pageColours(html);
    // Worked out from the colours the page came with, so the choice does not wander off with each press.
    const base = start?.length === colours.length ? start : colours;
    const choices = useMemo(() => (base.length ? palettes(base) : []), [base.join()]); // eslint-disable-line react-hooks/exhaustive-deps
    const paint = (next: string[]) => {
        const page = setColours(html, next);
        if (page === html) return;
        inFrame.current = page + others;
        tell({ fy: 'colours', colours: next });
        onChange(page);
    };

    return (
        <div className="fz-page">
            <div className="fz-tools">
                <button type="button" aria-pressed={words} onClick={() => setWordsOn(!words)} className="fz-tool">
                    <svg viewBox="0 0 16 16" width={15} height={15} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden>
                        <path d="M3 4V2.8h10V4M8 2.8v10.4M6 13.2h4" />
                    </svg>
                    Change words
                </button>
                {notes?.length ? (
                    <button type="button" aria-pressed={why} onClick={() => setWhy(!why)} className="fz-tool">
                        <Icon name="spark" size={15} /> Why it works
                    </button>
                ) : null}
                {colours.length ? (
                    <div className="fz-colours" role="group" aria-label="Colours">
                        {choices.map((choice, i) => (
                            <button key={i} type="button" aria-label={i ? `Colours ${i + 1}` : 'The first colours'} aria-pressed={choice.join() === colours.join()} onClick={() => paint(choice)} className="fz-palette">
                                {choice.map((hex, n) => (
                                    <i key={n} style={{ background: hex }} />
                                ))}
                            </button>
                        ))}
                        <span className="fz-own">
                            {colours.map((hex, n) => (
                                <label key={n} style={{ background: hex }} title="Pick this colour yourself">
                                    <input type="color" value={hex} aria-label={`Colour ${n + 1}`} onChange={(event) => paint(colours.map((c, i) => (i === n ? event.target.value : c)))} />
                                </label>
                            ))}
                        </span>
                    </div>
                ) : null}
                {children}
            </div>
            {words && <p className="fz-tip">{tip ?? 'Press any words on the page and type. Enter keeps them, Escape puts them back.'}</p>}
            {problem && (
                <p className="fz-tip" data-bad>
                    <span>The page has a fault: {problem}</span>
                    <button type="button" onClick={() => onFix(problem)}>
                        Ask for a fix
                    </button>
                </p>
            )}
            {/* No allow-same-origin: whatever the page's code does, it cannot read this site's storage, where the person's keys are. */}
            <iframe ref={frame} title="Your page" srcDoc={source} sandbox="allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox" className="fz-frame" />
        </div>
    );
}
