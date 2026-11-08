import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
// The trial failing inside the Worker the way it did on a new instance: Cloudflare's call limit.
vi.mock('../lib/trialHandler', () => ({
    handleTrial: async () => {
        throw new Error('Too many subrequests.');
    },
}));

const worker = await import('../worker/index');
const { extTrialStats } = await import('../lib/extTrial');

describe('the Worker when a request fails inside it', () => {
    it('answers with a server error the extension passes on to the site, and counts why', async () => {
        const tasks: Promise<unknown>[] = [];
        const ctx = { waitUntil: (task: Promise<unknown>) => void tasks.push(task) };
        const request = new Request('https://trial.example/v1/chat/completions', {
            method: 'POST',
            headers: { authorization: 'Bearer fact_0f8fad5b-d9cb-469f-a165-70867728950e', 'content-type': 'application/json' },
            body: '{}',
        });
        const response = await worker.default.fetch(request, {}, ctx);
        // 5xx and not the trial's own words: the extension's placeFailed sends it to the site at once.
        expect(response.status).toBe(502);
        expect(response.headers.get('x-fac-worker-error')).toBe('calls');
        expect(await response.text()).not.toMatch(/free trial/i);
        await Promise.all(tasks);
        const [today] = await extTrialStats(1);
        expect(today!.via.why.calls).toBe(1);
    });

    it('names the reason from what the runtime threw', () => {
        expect(worker.workerErrorKind(new Error('Too many subrequests.'))).toBe('calls');
        expect(worker.workerErrorKind(new Error('Worker exceeded CPU time limit.'))).toBe('cpu');
        expect(worker.workerErrorKind(new TypeError('fetch failed'))).toBe('network');
        expect(worker.workerErrorKind(new TypeError("Cannot read properties of undefined (reading 'x')"))).toBe('crash');
    });

    it("runs the shared cap's timer without throwing, its work kept alive by waitUntil", async () => {
        const tasks: Promise<unknown>[] = [];
        await worker.default.scheduled({}, {}, { waitUntil: (task: Promise<unknown>) => void tasks.push(task) });
        expect(tasks).toHaveLength(1);
        await expect(Promise.all(tasks)).resolves.toBeDefined();
    });
});
