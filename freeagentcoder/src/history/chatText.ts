import type { ToWebview } from '../shared/protocol';

/**
 * A chat as plain text, as it reads in the panel: each request, the replies,
 * every step with whether it worked, and how each task ended. For "give this
 * chat history into a .txt" and the copy button. A model asked for the chat
 * only has its own folded notes of earlier turns; this has every message.
 */

/** Routing chatter: which model was busy and which took over. It says nothing about the work. */
const ROUTING = /\bswitching to\b|\bis unavailable; using\b|used today's limit|cooling down|could not be reached|looks down|^Reading the image|^Read the image here/i;

const seconds = (ms: number) => (ms >= 90_000 ? `${Math.round(ms / 60_000)} min` : `${Math.round(ms / 1000)} s`);
const tokens = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(2)}M` : n >= 1000 ? `${Math.round(n / 1000)}K` : String(n));

export function chatText(transcript: ToWebview[], title?: string): string {
    const lines: string[] = [];
    if (title) {
        lines.push(`# ${title}`, '');
    }
    let text = '';
    let turn = 0;
    const flush = (final?: string) => {
        const reply = (final ?? text).trim();
        text = '';
        if (reply) {
            lines.push('', reply, '');
        }
    };
    for (const message of transcript) {
        switch (message.type) {
            case 'turnStart':
                flush();
                lines.push('', `## ${++turn}. You${message.at ? ` · ${new Date(message.at).toLocaleString()}` : ''}`, '', message.prompt.trim(), '', '### FreeAgentCoder');
                break;
            case 'text':
                text += message.delta;
                break;
            case 'resetText':
                text = '';
                break;
            case 'assistant':
                flush(message.content || undefined);
                break;
            case 'toolEnd':
                flush();
                lines.push(`- ${message.ok ? '✓' : message.denied ? '⊘ not allowed:' : '✕'} ${message.label}${message.summary ? ` (${message.summary})` : ''}`);
                if (!message.ok && message.error) {
                    lines.push(`    ${message.error.split('\n').slice(0, 3).join('\n    ')}`);
                }
                break;
            case 'notice':
                if (!ROUTING.test(message.message)) {
                    lines.push(`> ${message.message}`);
                }
                break;
            case 'error':
                lines.push(`> Error: ${message.message}${message.hint ? ` ${message.hint}` : ''}`);
                break;
            case 'turnEnd':
                flush();
                lines.push('', `[${message.reason === 'completed' ? 'done' : message.reason === 'budget' ? 'paused for Continue' : message.reason} · ${seconds(message.durationMs)} · ${tokens(message.tokens)} tokens · ${message.steps} steps${message.files.length ? ` · changed ${message.files.map((f) => f.path).join(', ')}` : ''}]`);
                break;
            default:
                break;
        }
    }
    flush();
    return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}

/** How many requests the chat holds. */
export function chatTurns(transcript: ToWebview[]): number {
    return transcript.filter((m) => m.type === 'turnStart').length;
}
