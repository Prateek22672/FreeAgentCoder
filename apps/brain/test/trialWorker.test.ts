import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const worker = await import('../worker/index');
const ctx = { waitUntil: () => undefined };

describe('the free trial Worker', () => {
    it("counts the network by Cloudflare's own header, never an address the client sent", () => {
        const spoofed = new Request('https://trial.example/v1/chat/completions', {
            method: 'POST',
            headers: { 'x-forwarded-for': '198.51.100.1', 'x-real-ip': '198.51.100.2', 'cf-connecting-ip': '203.0.113.9' },
            body: '{}',
        });
        const clean = worker.withClientAddress(spoofed);
        expect(clean.headers.get('x-forwarded-for')).toBe('203.0.113.9');
        expect(clean.headers.get('x-real-ip')).toBeNull();
        const noHeader = worker.withClientAddress(new Request('https://trial.example/v1/models', { headers: { 'x-forwarded-for': '198.51.100.1' } }));
        expect(noHeader.headers.get('x-forwarded-for')).toBe('unknown');
    });

    it('answers only the trial: no key is refused, other paths are not there', async () => {
        const refused = await worker.default.fetch(new Request('https://trial.example/v1/chat/completions', { method: 'POST', body: '{}' }), {}, ctx);
        expect(refused.status).toBe(401);
        expect((await worker.default.fetch(new Request('https://trial.example/admin'), {}, ctx)).status).toBe(404);
        expect((await worker.default.fetch(new Request('https://trial.example/'), {}, ctx)).status).toBe(200);
    });
});
