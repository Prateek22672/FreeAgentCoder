import { describe, expect, it } from 'vitest';
import { sendWorkerSecrets, workerSecretNames, workerTargetProblem } from '../lib/workerSecrets';

const TARGET = { account: '415b1691db121c6dc4d4969e2ba7ac90', script: 'freeagentcoder-trial', token: 'x'.repeat(40) };
const ENV = { SUPABASE_URL: 'https://db.example.co', SUPABASE_SERVICE_ROLE_KEY: 'service-role-value', KEY_POOL_SECRET: 'pool-secret-value', BRAIN_TRIAL_SALT: 'salt-value', ADMIN_PASSWORD: 'admin-value', GEMINI_API_KEY: 'not-for-the-worker' };

describe("sending the trial's settings to the Cloudflare Worker", () => {
    it('sends only what the trial reads and this site has: never other keys, and the admin password only in place of a missing pool secret', () => {
        expect(workerSecretNames(ENV)).toEqual(['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'KEY_POOL_SECRET', 'BRAIN_TRIAL_SALT']);
        expect(workerSecretNames({ ...ENV, KEY_POOL_SECRET: undefined })).toContain('ADMIN_PASSWORD');
    });

    it("puts each one to Cloudflare's secrets API, and gives back names, never a value", async () => {
        const calls: { url: string; body: { name: string; text: string; type: string }; auth: string | null }[] = [];
        const fetcher = (async (url: string, init: RequestInit) => {
            calls.push({ url, body: JSON.parse(String(init.body)), auth: new Headers(init.headers).get('authorization') });
            return new Response(JSON.stringify({ success: true }), { status: 200 });
        }) as typeof fetch;
        const result = await sendWorkerSecrets(TARGET, ENV, fetcher);
        expect(result).toEqual({ sent: ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'KEY_POOL_SECRET', 'BRAIN_TRIAL_SALT'], failed: [] });
        expect(calls[0]!.url).toBe('https://api.cloudflare.com/client/v4/accounts/415b1691db121c6dc4d4969e2ba7ac90/workers/scripts/freeagentcoder-trial/secrets');
        expect(calls.find((c) => c.body.name === 'BRAIN_TRIAL_SALT')!.body).toEqual({ name: 'BRAIN_TRIAL_SALT', text: 'salt-value', type: 'secret_text' });
        expect(calls[0]!.auth).toBe(`Bearer ${TARGET.token}`);
        expect(JSON.stringify(result)).not.toMatch(/value/);
    });

    it("says which failed, with Cloudflare's reason and no value", async () => {
        const fetcher = (async () => new Response(JSON.stringify({ success: false, errors: [{ message: 'Authentication error' }] }), { status: 403 })) as unknown as typeof fetch;
        const result = await sendWorkerSecrets(TARGET, ENV, fetcher);
        expect(result.sent).toEqual([]);
        expect(result.failed[0]).toEqual({ name: 'SUPABASE_URL', why: 'Authentication error' });
        expect(JSON.stringify(result)).not.toMatch(/value/);
    });

    it('checks the account, the name and the token before sending anything', () => {
        expect(workerTargetProblem(TARGET)).toBeUndefined();
        expect(workerTargetProblem({ ...TARGET, account: 'abc' })).toMatch(/account ID/);
        expect(workerTargetProblem({ ...TARGET, script: 'Bad Name' })).toMatch(/Worker name/);
        expect(workerTargetProblem({ ...TARGET, token: 'short' })).toMatch(/token/);
    });
});
