'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/icons';

/** A command with a copy button. Where the browser will not let a page copy, the text is selected instead, ready for Ctrl+C. */
export function CopyCommand({ command, className = '' }: { command: string; className?: string }) {
    const [copied, setCopied] = useState(false);
    const text = useRef<HTMLElement>(null);

    useEffect(() => {
        if (!copied) return;
        const timer = window.setTimeout(() => setCopied(false), 2_000);
        return () => window.clearTimeout(timer);
    }, [copied]);

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(command);
            setCopied(true);
        } catch {
            if (text.current) window.getSelection()?.selectAllChildren(text.current);
        }
    };

    return (
        <span className={`inline-flex items-center gap-2 rounded-[10px] bg-white/10 py-1 pl-3 pr-1 text-white ${className}`}>
            <code ref={text} className="whitespace-nowrap font-mono text-[12.5px]">
                {command}
            </code>
            <button type="button" onClick={() => void copy()} aria-label={copied ? 'Copied' : 'Copy the command'} className="flex size-7 items-center justify-center rounded-[7px] text-white/60 transition-colors hover:bg-white/10 hover:text-white">
                <Icon name={copied ? 'check' : 'copy'} size={14} />
            </button>
        </span>
    );
}
