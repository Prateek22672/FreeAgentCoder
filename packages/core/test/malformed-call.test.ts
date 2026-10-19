import { afterEach, describe, expect, it, vi } from 'vitest';
import { announcesPlan } from '../src/agent/agent';
import { ProviderError } from '../src/providers/errors';
import { OpenAICompatProvider } from '../src/providers/openai';
import { ModelRouter, type RouterEntry } from '../src/providers/router';
import type { AssistantMessage } from '../src/types';

/** What Gemini's OpenAI endpoint streamed in a real chat: the plan as text, then a malformed call and no tool call. */
const PLAN =
  "Node.js and npm are installed, so I can proceed with creating the portfolio website. I'll use Vite with React, TypeScript, and Tailwind CSS.\n\nHere's my plan to build Prateek Koratala's portfolio website:\n1. Create a new Vite project in `prateek-koratala-portfolio` with React and TypeScript.\n2. Install and configure Tailwind CSS.\n3. Clean up the default Vite project files and set up the basic project structure.\n4. Implement the core sections: Hero, About, Projects, and Contact.\n5. Ensure the project builds successfully.";
const sse = (chunks: unknown[]) => `${chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join('')}data: [DONE]\n\n`;
const malformed = sse([
    { choices: [{ delta: { content: PLAN } }] },
    { choices: [{ delta: {}, finish_reason: 'function_call_filter: MALFORMED_FUNCTION_CALL' }] },
]);
const answered = sse([{ choices: [{ delta: { content: 'Created the project.' }, finish_reason: 'stop' }] }]);

const provider = (id: string) => new OpenAICompatProvider({ id, baseURL: `https://${id}.test/v1`, apiKey: 'k' });

async function drain(gen: AsyncGenerator<unknown, AssistantMessage>): Promise<AssistantMessage> {
    let next = await gen.next();
    while (!next.done) next = await gen.next();
    return next.value;
}

describe('a malformed tool call is a failed attempt, never an answer', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('makes the provider fail with bad_tool_call instead of returning the plan as the reply', async () => {
        vi.stubGlobal('fetch', async () => new Response(malformed, { headers: { 'content-type': 'text/event-stream' } }));
        const events = provider('gemini').stream({ model: 'gemini-2.5-flash', system: '', messages: [{ role: 'user', content: 'build it' }], tools: [] });
        await expect(
            (async () => {
                for await (const _event of events) {
                    // drain
                }
            })(),
        ).rejects.toMatchObject({ kind: 'bad_tool_call' } satisfies Partial<ProviderError>);
    });

    it('lets the router retry, then move to the next model, which does the work', async () => {
        const seen: string[] = [];
        vi.stubGlobal('fetch', async (url: string) => {
            seen.push(new URL(url).host);
            return new Response(url.includes('gemini') ? malformed : answered, { headers: { 'content-type': 'text/event-stream' } });
        });
        const entries: RouterEntry[] = [
            { provider: provider('gemini'), model: 'gemini-2.5-flash', contextWindow: 1_000_000 },
            { provider: provider('nvidia'), model: 'nemotron', contextWindow: 128_000 },
        ];
        const message = await drain(new ModelRouter(entries).stream({ system: '', messages: [{ role: 'user', content: 'build it' }], tools: [] }));
        expect(message.content).toBe('Created the project.');
        // Once more on the same model (cooler), then the next model.
        expect(seen).toEqual(['gemini.test', 'gemini.test', 'nvidia.test']);
    });
});

describe('a reply that only lays out a plan', () => {
    it('is recognised, so the agent is told to start instead of the task ending', () => {
        expect(announcesPlan(PLAN)).toBe(true);
        expect(announcesPlan("My apologies! Here's my updated plan:\n1. Create the project\n2. Install Tailwind")).toBe(true);
    });

    it('is not confused with an explanation or a question', () => {
        expect(announcesPlan('The router works in three stages:\n1. It picks a model\n2. It retries on errors\n3. It moves on')).toBe(false);
        expect(announcesPlan("Here's my plan:\n1. Use React\n2. Use Tailwind\nShall I go ahead?")).toBe(false);
        expect(announcesPlan('Done. I created the project and the build passes.')).toBe(false);
    });
});
