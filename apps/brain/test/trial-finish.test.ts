import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { allowance, charge, DEFAULT_EXT_TRIAL, noteTaskRunning } = await import('../lib/extTrial');

const settings = { ...DEFAULT_EXT_TRIAL, requestsPerInstall: 2, tokensPerInstall: 1_000_000, requestsPerAddress: 1_000, bonusTokens: 0, finishRequests: 3, quietTimes: 1 };

/** One request the way the trial route makes it: ask, mark the task, charge. */
async function request(install: string, task: string | undefined) {
    const allowed = await allowance(install, 'addr', settings, task);
    if (allowed.ok) {
        await noteTaskRunning(install, task, !allowed.fromFinish);
        await charge(install, 'addr', 1_000, 'gemini', allowed.fromFinish ? 'finish' : 'allowance');
    }
    return allowed;
}

describe('a running task finishes past the free limits', () => {
    it('lets a task that started inside the allowance finish, then refuses a new one', async () => {
        const install = '11111111-1111-4111-8111-111111111111';
        expect((await request(install, 'task-aaaa-1')).ok).toBe(true);
        expect((await request(install, 'task-aaaa-1')).ok).toBe(true);
        // The daily allowance is spent; the same task carries on.
        const third = await request(install, 'task-aaaa-1');
        expect(third).toMatchObject({ ok: true, fromFinish: true, finishLeft: 3 });
        expect((await request(install, 'task-aaaa-1')).ok).toBe(true);
        // A task that starts now is refused, with the usual message.
        const fresh = await request(install, 'task-bbbb-2');
        expect(fresh.ok).toBe(false);
        expect(fresh.code).toBe('trial_daily_limit');
        // The finishing requests have a cap per day.
        expect((await request(install, 'task-aaaa-1')).ok).toBe(true);
        const capped = await request(install, 'task-aaaa-1');
        expect(capped.ok).toBe(false);
        expect(capped.reason).toContain('let a running task finish are used up too');
    });

    it('treats requests minutes apart as one task for installs that send no task id', async () => {
        const install = '22222222-2222-4222-8222-222222222222';
        await request(install, undefined);
        await request(install, undefined);
        expect(await request(install, undefined)).toMatchObject({ ok: true, fromFinish: true });
    });

    it('does not let a task that started after the limits ran out use the finishing requests', async () => {
        const install = '33333333-3333-4333-8333-333333333333';
        await request(install, 'task-cccc-1');
        await request(install, 'task-cccc-1');
        expect((await request(install, 'task-late-9')).ok).toBe(false);
    });
});
