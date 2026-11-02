'use client';

import { useState } from 'react';

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
    const [copied, setCopied] = useState(false);
    async function copy() {
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
        } catch {
            // The text stays on the page to select by hand.
        }
    }
    return (
        <button type="button" onClick={copy} className="shrink-0 rounded-md border border-line-strong px-2.5 py-1 text-[12.5px] font-medium text-fg hover:border-accent">
            {copied ? 'Copied' : label}
        </button>
    );
}
