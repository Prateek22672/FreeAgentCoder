import type { ChatRequest, Message, Provider, StreamEvent, ToolCall } from '@agentic/core';
import type { FyxPlan } from './plan';

export const FYX_PROVIDER = 'fyx';
export const FYX_MODEL = 'fyx-1';

/**
 * Plays a Fyx plan through the agent loop as if it were a model: one
 * run_command call per step, then a closing message. No network, no tokens.
 * Each step waits for the previous one's result; a step that fails, is denied
 * or is stopped ends the task with what happened and how to carry on.
 */
export class FyxProvider implements Provider {
    readonly id = FYX_PROVIDER;

    constructor(
        private readonly plan: FyxPlan,
        /** The closing line: what was saved by not asking a model. */
        private readonly savedNote = 'Fyx did this on your machine without an AI model, so it used no tokens.',
    ) {}

    async listModels(): Promise<string[]> {
        return [FYX_MODEL];
    }

    async *stream(req: ChatRequest): AsyncGenerator<StreamEvent> {
        // No model ran, so no tokens: said outright, or the loop counts an estimate of a model call (82K for a dev start).
        yield { type: 'usage', usage: { inputTokens: 0, outputTokens: 0 } };
        const since = lastRequestIndex(req.messages);
        const done = req.messages.slice(since + 1).filter((m) => m.role === 'tool');
        const last = done.at(-1);
        // A tool step other than run_command (make_zip) says how it went by its error flag.
        if (last && (last.name !== 'run_command' ? !!last.isError : !succeeded(last.content))) {
            yield* say(failure(this.plan, done.length, last.content));
            return;
        }
        const next = this.plan.steps[done.length];
        if (!next) {
            const address = done.map((m) => /It is serving at (\S+)/.exec(m.content)?.[1]).filter(Boolean).at(-1);
            yield* say(`${this.plan.done}${address ? ` It is at ${address}` : ''}\n\n${this.savedNote}`);
            return;
        }
        const name = next.tool ?? 'run_command';
        const call: ToolCall = {
            id: `fyx${done.length}${Math.random().toString(36).slice(2, 8)}`,
            name,
            args: next.tool
                ? (next.args ?? {})
                : { command: next.command, ...(next.background ? { background: true } : {}), ...(next.timeout ? { timeout: next.timeout } : {}) },
        };
        yield { type: 'tool_call', name };
        yield {
            type: 'done',
            stopReason: 'tool_use',
            message: { role: 'assistant', content: done.length === 0 ? this.plan.intro : '', toolCalls: [call], model: `${FYX_PROVIDER}:${FYX_MODEL}` },
        };
    }
}

/**
 * Where the request starts. A note the editor adds after the plan has run (a completion check) is not a new request:
 * read as one, the plan played again from its first step and started a second dev server.
 */
function lastRequestIndex(messages: Message[]): number {
    for (let i = messages.length - 1; i >= 0; i--) {
        const m = messages[i]!;
        if (m.role === 'user' && !m.synthetic) {return i;}
    }
    return -1;
}

/**
 * run_command answers "Exit code: 0" first when it worked. A background start worked when it serves, or is still
 * running with no error in what it printed: one that already exited, or printed "failed to load config", did not
 * (14 Nov: Fyx said "Started dev … it keeps running" over Vite's own failure).
 */
export function succeeded(content: string): boolean {
    if (/^Exit code: 0\b/.test(content)) {
        return true;
    }
    if (!/(?:^|\n)Started background process\b/.test(content)) {
        return false;
    }
    if (/\nIt is serving at /.test(content)) {
        return true;
    }
    const exited = /It already exited with code (-?\d+)/.exec(content);
    if (exited && exited[1] !== '0') {
        return false;
    }
    const output = content.split(/\nOutput so far:\n/)[1] ?? '';
    return !/\b(?:failed to (?:load|start|compile|resolve)|error:|ERR!|Cannot find module|is not recognized as|command not found|EADDRINUSE|ELIFECYCLE)\b/i.test(output);
}

function failure(plan: FyxPlan, step: number, content: string): string {
    const first = content.split('\n').filter(Boolean).slice(0, 6).join('\n');
    const denied = /declined|denied|not approved|refused/i.test(content);
    return denied
        ? `Stopped: step ${step} was not approved, so nothing more was run.`
        : `Fyx could not finish this (${plan.kind}): step ${step} failed.\n\n\`\`\`\n${first}\n\`\`\`\n\nSay **continue** and the AI agent will take it from here, with this output in front of it.`;
}

async function* say(text: string): AsyncGenerator<StreamEvent> {
    yield { type: 'text', delta: text };
    yield { type: 'done', stopReason: 'stop', message: { role: 'assistant', content: text, model: `${FYX_PROVIDER}:${FYX_MODEL}` } };
}
