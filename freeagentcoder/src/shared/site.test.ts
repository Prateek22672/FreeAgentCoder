import { describe, expect, it } from 'vitest';
import { TRIAL_URL, trialAddress } from './site';

describe("the free trial's address from the site's settings", () => {
    it("is the site's own when none is named or the named one is not ours", () => {
        expect(trialAddress(undefined)).toBe(TRIAL_URL);
        for (const bad of ['http://fac-trial.me.workers.dev/v1', 'https://evil.example.com/v1', 'https://workers.dev/v1', 'https://a.b.c.workers.dev/v1', 'https://x:y@fac.me.workers.dev/v1', 'https://fac.me.workers.dev/v1?k=1', 'not a url']) {
            expect(trialAddress(bad), bad).toBe(TRIAL_URL);
        }
    });

    it('takes a Cloudflare Workers address, or the site itself, without a trailing slash', () => {
        expect(trialAddress('https://fac-trial.prateek.workers.dev/v1/')).toBe('https://fac-trial.prateek.workers.dev/v1');
        expect(trialAddress('https://brain-rho-roan.vercel.app/api/trial/v1')).toBe(TRIAL_URL);
    });
});
