import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChainBuilder, startTrialTask } from './chain';

describe('the free trial provider', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('sends the current task id with every request, so a running task can finish past the daily limit', async () => {
        const seen: (string | null)[] = [];
        vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
            seen.push(new Headers(init.headers).get('x-fac-task'));
            const sse = 'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';
            return new Response(sse, { headers: { 'content-type': 'text/event-stream' } });
        });
        const chain = new ChainBuilder({ onHeaders: () => undefined, onResult: () => undefined, onAttempt: () => undefined } as never);
        const [entry] = chain.build([{ model: 'deep', keys: [{ id: 'trial', provider: 'trial', label: 'FreeAgentCoder free trial', secret: 'fact_0f8fad5b-d9cb-469f-a165-70867728950e' }] }] as never);
        const ask = async () => {
            for await (const _event of entry!.provider.stream({ model: 'deep', system: '', messages: [{ role: 'user', content: 'hi' }], tools: [] })) {
                // drain
            }
        };
        startTrialTask('task-one-1234');
        await ask();
        await ask();
        startTrialTask('task-two-5678');
        await ask();
        expect(seen).toEqual(['task-one-1234', 'task-one-1234', 'task-two-5678']);
    });
});
