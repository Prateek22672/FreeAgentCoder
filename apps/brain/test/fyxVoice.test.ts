import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { VOICE_PER_DAY, VOICE_PER_ADDRESS, chargeVoice, voiceAllowance } = await import('../lib/fyxVoice');

describe("Fyx's free voice", () => {
    it('counts down by install, then says no for the day', async () => {
        const install = crypto.randomUUID();
        const address = crypto.randomUUID();
        expect(await voiceAllowance(install, address)).toEqual({ ok: true, left: VOICE_PER_DAY });
        for (let i = 0; i < VOICE_PER_DAY; i++) {
            await chargeVoice(install, address);
        }
        expect(await voiceAllowance(install, address)).toEqual({ ok: false, left: 0 });
    });

    it('a fresh install id on the same address does not go on for ever', async () => {
        const address = crypto.randomUUID();
        for (let i = 0; i < VOICE_PER_ADDRESS; i++) {
            await chargeVoice(crypto.randomUUID(), address);
        }
        const fresh = await voiceAllowance(crypto.randomUUID(), address);
        expect(fresh.ok).toBe(false);
        expect(fresh.left).toBe(VOICE_PER_DAY);
    });
});
