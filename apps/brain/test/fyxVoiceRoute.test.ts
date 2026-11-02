import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const pool = vi.hoisted(() => ({ targets: [] as Array<{ id: string; provider: string; baseURL: string; apiKey: string; usedToday: number }>, calls: [] as Array<[string, boolean]> }));
vi.mock('@/lib/keypool', () => ({
    poolTargets: async () => pool.targets,
    recordPoolCall: async (id: string, ok: boolean) => void pool.calls.push([id, ok]),
}));

const { POST } = await import('../app/api/trial/v1/audio/transcriptions/route');
const { MAX_AUDIO_BYTES, VOICE_PER_DAY, VOICE_PER_KEY_A_DAY, chargeVoice, voiceRoom } = await import('../lib/fyxVoice');

const key = (id: string, usedToday = 0) => ({ id, provider: 'groq', baseURL: 'https://groq.test/openai/v1', apiKey: `secret-${id}`, usedToday });

function ask({ install = crypto.randomUUID() as string | null, address = crypto.randomUUID(), sound = new Blob(['sound'], { type: 'audio/webm' }) as Blob | null } = {}) {
    const form = new FormData();
    if (sound) form.append('file', sound, 'speech.webm');
    return new Request('https://site.test/api/trial/v1/audio/transcriptions', {
        method: 'POST',
        headers: { ...(install ? { authorization: `Bearer fact_${install}` } : {}), 'x-forwarded-for': address },
        body: form,
    });
}

const groq = vi.fn();

beforeEach(() => {
    pool.targets = [key('a')];
    pool.calls = [];
    groq.mockReset();
    groq.mockImplementation(async () => Response.json({ text: ' Open my project ' }));
    vi.stubGlobal('fetch', groq);
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("Fyx's free voice, over the wire", () => {
    it('needs an install id', async () => {
        const out = await POST(ask({ install: null }));
        expect(out.status).toBe(401);
        expect(groq).not.toHaveBeenCalled();
    });

    it('turns sound into words on the least used key, says how many are left, and hands back no key', async () => {
        pool.targets = [key('busy', 900), key('quiet', 10)];
        const out = await POST(ask());
        const body = await out.json();
        expect(out.status).toBe(200);
        expect(body).toEqual({ text: 'Open my project', left: VOICE_PER_DAY - 1, limit: VOICE_PER_DAY });
        expect(groq.mock.calls[0][0]).toBe('https://groq.test/openai/v1/audio/transcriptions');
        expect(groq.mock.calls[0][1].headers.authorization).toBe('Bearer secret-quiet');
        expect(JSON.stringify(body)).not.toContain('secret');
    });

    it('a key that fails is passed over, and is not charged to the person', async () => {
        pool.targets = [key('first', 1), key('second', 2)];
        groq.mockImplementationOnce(async () => new Response('busy', { status: 429 }));
        const install = crypto.randomUUID();
        const out = await POST(ask({ install }));
        expect(out.status).toBe(200);
        expect(pool.calls).toEqual([['first', false], ['second', true]]);
        expect((await out.json()).left).toBe(VOICE_PER_DAY - 1);
    });

    it('when every key fails it says so, and that try costs the person nothing', async () => {
        groq.mockImplementation(async () => new Response('down', { status: 500 }));
        const install = crypto.randomUUID();
        const address = crypto.randomUUID();
        const out = await POST(ask({ install, address }));
        expect(out.status).toBe(503);
        expect((await out.json()).error.code).toBe('voice_busy');
        groq.mockImplementation(async () => Response.json({ text: 'Fine now' }));
        expect((await (await POST(ask({ install, address }))).json()).left).toBe(VOICE_PER_DAY - 1);
    });

    it('with no key in the pool it says it is busy', async () => {
        pool.targets = [];
        const out = await POST(ask());
        expect(out.status).toBe(503);
        expect((await out.json()).error.code).toBe('voice_busy');
    });

    it('after the day\'s free ones it says so and points to a key of their own', async () => {
        const install = crypto.randomUUID();
        const address = crypto.randomUUID();
        for (let i = 0; i < VOICE_PER_DAY; i++) {
            await chargeVoice(install, address);
        }
        const out = await POST(ask({ install, address }));
        const body = await out.json();
        expect(out.status).toBe(429);
        expect(body.error.code).toBe('voice_daily_limit');
        expect(body.error.message).toMatch(/Groq key/);
        expect(groq).not.toHaveBeenCalled();
    });

    it('refuses no sound, and a recording too long', async () => {
        expect((await POST(ask({ sound: null }))).status).toBe(400);
        expect((await POST(ask({ sound: new Blob([new Uint8Array(MAX_AUDIO_BYTES + 1)], { type: 'audio/webm' }) }))).status).toBe(413);
        expect(groq).not.toHaveBeenCalled();
    });

    // Last: it uses up the whole day's room.
    it('stops for the day before the keys run out, and more keys make more room', async () => {
        expect(await voiceRoom(0)).toBe(false);
        expect(await voiceRoom(1)).toBe(true);
        for (let i = 0; i < VOICE_PER_KEY_A_DAY; i++) {
            await chargeVoice(crypto.randomUUID(), crypto.randomUUID());
        }
        expect(await voiceRoom(1)).toBe(false);
        expect(await voiceRoom(2)).toBe(true);
        const out = await POST(ask());
        expect(out.status).toBe(503);
        expect((await out.json()).error.code).toBe('voice_busy');
        expect(groq).not.toHaveBeenCalled();
    });
});
