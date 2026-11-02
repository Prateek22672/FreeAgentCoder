import type { ToWebview } from '../shared/protocol';

/**
 * A chat as plain text, as it reads in the panel: each request, the replies,
 * every step with whether it worked, and how each task ended. For "give this
 * chat history into a .txt" and the copy button. A model asked for the chat
 * only has its own folded notes of earlier turns; this has every message.
 *
 * Exported whole (`full`), it also keeps what a person reviewing a run needs: which models ran and every switch between
 * them, the plan, command output, the checks, the agentic test and the files each task changed.
 */

/** Routing chatter: which model was busy and which took over. It says nothing about the work. */
const ROUTING = /\bswitching to\b|\bis unavailable; using\b|used today's limit|cooling down|could not be reached|looks down|^Reading the image|^Read the image here/i;

const seconds = (ms: number) => (ms >= 90_000 ? `${Math.round(ms / 60_000)} min` : `${Math.round(ms / 1000)} s`);
const tokens = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(2)}M` : n >= 1000 ? `${Math.round(n / 1000)}K` : String(n));

const OUTPUT_LINES = 12;
const OUTPUT_KEPT = 4_000;

export function chatText(transcript: ToWebview[], title?: string, full?: { about: string }): string {
    const lines: string[] = [];
    if (title) {
        lines.push(`# ${title}`, '');
    }
    if (full) {
        lines.push(full.about, `Exported ${new Date().toLocaleString()}`, '');
    }
    const outputs = new Map<string, string>();
    let plan: { content: string; status: string }[] | undefined;
    const total = { tokens: 0, ms: 0, steps: 0 };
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
            case 'toolOutput':
                if (full) {
                    outputs.set(message.callId, `${outputs.get(message.callId) ?? ''}${message.chunk}`.slice(-OUTPUT_KEPT));
                }
                break;
            case 'toolEnd': {
                flush();
                lines.push(`- ${message.ok ? '✓' : message.denied ? '⊘ not allowed:' : '✕'} ${message.label}${message.summary ? ` (${message.summary})` : ''}`);
                if (!message.ok && message.error) {
                    lines.push(`    ${message.error.split('\n').slice(0, 3).join('\n    ')}`);
                }
                const output = outputs.get(message.callId)?.trim();
                if (output) {
                    lines.push(...output.split(/\r?\n/).slice(-OUTPUT_LINES).map((line) => `    ${line.slice(0, 300)}`));
                }
                break;
            }
            case 'notice':
                if (full || !ROUTING.test(message.message)) {
                    lines.push(`> ${message.message}`);
                }
                break;
            case 'model':
                if (full) {
                    lines.push(`> Model: ${message.providerLabel} · ${message.model}`);
                }
                break;
            case 'todos':
                plan = message.todos;
                break;
            case 'checks':
                if (full && message.gates.length) {
                    lines.push(`> Checks: ${message.gates.map((gate) => `${gate.label} ${gate.status === 'not_run' ? 'not run' : gate.status}`).join(' · ')}`);
                }
                break;
            case 'agenticTest':
                if (full && message.state !== 'running') {
                    lines.push(`> Agentic test ${message.state}: pressed ${message.done} of ${message.total} on ${message.pages} page${message.pages === 1 ? '' : 's'}, ${message.problems.length} problem${message.problems.length === 1 ? '' : 's'}`);
                    lines.push(...message.problems.slice(0, 12).map((problem) => `    ${problem.where}: ${problem.what}`));
                }
                break;
            case 'error':
                lines.push(`> Error: ${message.message}${message.hint ? ` ${message.hint}` : ''}`);
                break;
            case 'turnEnd':
                flush();
                total.tokens += message.tokens;
                total.ms += message.durationMs;
                total.steps += message.steps;
                if (full && plan?.length) {
                    lines.push('', `Plan: ${plan.filter((todo) => todo.status === 'completed').length} of ${plan.length} done`, ...plan.map((todo) => `- [${todo.status === 'completed' ? 'x' : ' '}] ${todo.content}`));
                }
                plan = undefined;
                if (full && message.files.length) {
                    lines.push('', 'Files changed:', ...message.files.map((file) => `- ${file.path}${file.created ? ' (new)' : ''} +${file.added} -${file.removed}`));
                }
                lines.push('', `[${message.reason === 'completed' ? 'done' : message.reason === 'budget' ? 'paused for Continue' : message.reason} · ${seconds(message.durationMs)} · ${tokens(message.tokens)} tokens · ${message.steps} steps${message.files.length ? ` · changed ${message.files.map((f) => f.path).join(', ')}` : ''}]`);
                break;
            default:
                break;
        }
    }
    flush();
    if (full) {
        lines.push('', `Whole chat: ${seconds(total.ms)} · ${tokens(total.tokens)} tokens · ${total.steps} steps`);
    }
    return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}

/** How many requests the chat holds. */
export function chatTurns(transcript: ToWebview[]): number {
    return transcript.filter((m) => m.type === 'turnStart').length;
}
