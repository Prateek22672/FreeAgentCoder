import { describe, expect, it } from 'vitest';
import { cleanTrialUrl } from '../lib/trialAddress';

describe('the free trial address in the admin', () => {
    it('is blank (this site) or an https Cloudflare Workers address ending in /v1', () => {
        expect(cleanTrialUrl('')).toBe('');
        expect(cleanTrialUrl('  ')).toBe('');
        expect(cleanTrialUrl('https://fac-trial.prateek.workers.dev/v1/')).toBe('https://fac-trial.prateek.workers.dev/v1');
    });

    it('refuses anything the extension would refuse, so a typo cannot quietly send the trial nowhere', () => {
        for (const bad of ['http://fac-trial.prateek.workers.dev/v1', 'https://evil.example.com/v1', 'https://fac-trial.prateek.workers.dev/', 'https://fac.prateek.workers.dev/v1?x=1', 'nonsense']) {
            expect(cleanTrialUrl(bad), bad).toBeUndefined();
        }
    });
});
