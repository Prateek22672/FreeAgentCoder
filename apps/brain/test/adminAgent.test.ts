import { describe, expect, it, vi } from 'vitest';
import type { ChatRequest, StreamEvent } from '@agentic/core';

vi.mock('server-only', () => ({}));
vi.mock('../lib/marketplace', () => ({ marketplaceStats: async () => ({ installs: 573, downloads: 1_190, rating: 5, ratings: 7 }) }));

const requests: ChatRequest[] = [];
/** A model that first asks for two tools, then answers from what they returned. */
const scripted = {
    id: 'gemini',
    listModels: async () => ['gemini-test'],
    async *stream(req: ChatRequest): AsyncGenerator<StreamEvent> {
        requests.push(structuredClone({ ...req, signal: undefined }));
        const toolResults = req.messages.filter((m) => m.role === 'tool');
        if (!toolResults.length) {
            yield { type: 'done', stopReason: 'tool_use', message: { role: 'assistant', content: '', toolCalls: [{ id: 'call1', name: 'growth', args: {} }, { id: 'call2', name: 'project_docs', args: { query: 'free trial allowance' } }] } };
            return;
        }
        yield { type: 'text', delta: 'You have 573 installs.' };
        yield { type: 'done', stopReason: 'stop', message: { role: 'assistant', content: 'You have 573 installs.' } };
    },
};
vi.mock('../lib/keypool', async (original) => ({
    ...(await original<typeof import('../lib/keypool')>()),
    poolEntries: async () => [{ provider: scripted, model: 'gemini-test', contextWindow: 1_000_000, label: 'test' }],
}));

const { runAdminAgent, SYSTEM, TOOL_NAMES } = await import('../lib/adminAgent');

describe('the admin agent', () => {
    it('reads the data with its tools, then answers from it', async () => {
        const events: { type: string; name?: string; delta?: string }[] = [];
        await runAdminAgent([{ role: 'user', content: 'How many installs do we have?' }], (e) => events.push(e), new AbortController().signal);
        expect(events.filter((e) => e.type === 'tool').map((e) => e.name)).toEqual(['growth', 'project_docs']);
        expect(events.filter((e) => e.type === 'text').map((e) => e.delta).join('')).toBe('You have 573 installs.');
        expect(events.at(-1)!.type).toBe('done');
        // The second request carried both tool results back to the model.
        const results = requests[1]!.messages.filter((m) => m.role === 'tool');
        expect(results).toHaveLength(2);
        expect(results[0]!.content).toContain('"installs":573');
        expect(results[1]!.content).toMatch(/free trial/i);
    });

    it('offers only tools that read', () => {
        expect(TOOL_NAMES).toEqual(['overview', 'people', 'free_trial', 'key_pool', 'tasks', 'quality', 'models', 'events', 'learning', 'test_lab', 'growth', 'roles', 'roadmap', 'project_docs']);
        expect(SYSTEM).toContain('You can only read');
    });
});
