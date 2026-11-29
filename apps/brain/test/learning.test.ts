import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
// Supabase as recordLearning sees it: every call answered, and kept to look at.
const supabaseRest = vi.hoisted(() => vi.fn(async (_path: string, _init?: { body?: unknown }) => new Response(null, { status: 204 })));
vi.mock('../lib/kv', () => ({ supabaseAvailable: true, supabaseRest }));

const { aggregateKinds, isShareablePattern, isShareableRule, learnedOrder, parseLearning, recordLearning, ruleHash, sortDeviceHealth } = await import('../lib/learning');

const install = '0b5f3c1e-7a2d-4c8e-9f10-123456789abc';

describe('what installs may share', () => {
    it('keeps general rules and refuses anything about one person or project', () => {
        expect(isShareableRule('python-pptx takes RGBColor values from 0 to 255; matplotlib takes hex strings.')).toBe(true);
        expect(isShareableRule('Use pnpm, not npm, for installs.')).toBe(true);
        expect(isShareableRule('Edit C:\\Users\\prateek\\Desktop\\py\\build.py first')).toBe(false);
        expect(isShareableRule('The API lives in src/server/routes/users.ts')).toBe(false);
        expect(isShareableRule('Deploy to https://my-company.internal')).toBe(false);
        expect(isShareableRule('Email reports to ravi@example.com')).toBe(false);
        expect(isShareableRule('api_key = sk-proj-abcdefghijklmnopqrstuvwxyz123')).toBe(false);
    });

    it('keeps chore patterns only once every name is replaced', () => {
        expect(isShareablePattern('zip the {folder} folder', 'tar -a -c -f {folder}.zip {folder}')).toBe(true);
        expect(isShareablePattern('push to {branch}', 'git push origin {branch}')).toBe(true);
        expect(isShareablePattern('zip my files', 'tar -a -c -f /home/ravi/secret.zip /home/ravi')).toBe(false);
    });

    it('parses a report, dropping malformed and personal items', () => {
        const report = parseLearning({
            v: 1,
            install,
            extension: '0.6.1',
            outcomes: [
                { kind: 'build', tier: 'deep', provider: 'gemini', model: 'gemini-3.8-flash', completed: true, steps: 7, tokens: 41000, durationMs: 90000 },
                { kind: 'build', tier: 'huge' },
                // A hard task (0.6.8 on): kept, so the admin learns which models do best on them.
                { kind: 'build', tier: 'strong', provider: 'custom', model: 'qwen-max', completed: true, steps: 21, tokens: 300000, durationMs: 600000 },
            ],
            feedback: [{ kind: 'build', provider: 'gemini', model: 'gemini-3.8-flash', good: false, reasons: ['did-not-run', 'made-up-reason'] }],
            lessons: [{ text: 'Write the PDF in the same script; LibreOffice is rarely installed.', stack: 'python' }, { text: 'Look in D:\\work\\acme\\api first' }],
            errors: [{ signature: 'run_command: ValueError: RGBA values should be within #-# range', tool: 'run_command', count: 3, repeats: 2 }],
            fyx: [{ pattern: 'zip the {folder} folder', command: 'tar -a -c -f {folder}.zip {folder}' }],
        })!;
        expect(report.outcomes).toHaveLength(2);
        expect(report.outcomes[1]).toMatchObject({ tier: 'strong', provider: 'custom' });
        expect(report.outcomes[0]).toMatchObject({ completed: true, steps: 7, corrected: false });
        expect(report.feedback[0]!.reasons).toEqual(['did-not-run']);
        expect(report.lessons.map((l) => l.stack)).toEqual(['python']);
        expect(report.errors[0]!.repeats).toBe(2);
        expect(report.fyx).toHaveLength(1);
        expect(parseLearning({ v: 1, install: 'not an id' })).toBeUndefined();
    });

    it('merges the same rule however it is spelled', () => {
        expect(ruleHash('Use pnpm, not npm.')).toBe(ruleHash('use PNPM not npm'));
    });
});

describe('what the guards on devices saw (the owner, 30 Nov: "see what we missed")', () => {
    const good = [
        { product: 'fac', version: '0.7.0', kind: 'error', where: 'session.ts:212', count: 3 },
        { product: 'fac', version: '0.7.0', kind: 'crash', where: 'extension.js:1:48211', count: 1 },
        { product: 'fyx', version: '0.8.59', kind: 'offscreen', where: 'pill.js:88', count: 2 },
        { product: 'fac', version: '0.7.0', kind: 'stuck', where: 'tool:run_command', count: 10_000 },
    ];

    it('keeps rows exactly as the guards write them and drops anything else', () => {
        const report = parseLearning({
            v: 1,
            install,
            extension: '0.7.0',
            health: [
                ...good,
                { product: 'vscode', version: '0.7.0', kind: 'error', where: 'session.ts:1', count: 1 },
                { product: 'fac', version: '0.7', kind: 'error', where: 'session.ts:1', count: 1 },
                { product: 'fac', version: '0.7.0-beta', kind: 'error', where: 'session.ts:1', count: 1 },
                { product: 'fac', version: '0.7.0', kind: 'segfault', where: 'session.ts:1', count: 1 },
                { product: 'fac', version: '0.7.0', kind: 'error', where: 'C:\\Users\\ravi\\shop\\api.ts:4', count: 1 },
                { product: 'fac', version: '0.7.0', kind: 'error', where: '/home/ravi/api.ts:4', count: 1 },
                { product: 'fac', version: '0.7.0', kind: 'stuck', where: 'make me a tuition app', count: 1 },
                { product: 'fac', version: '0.7.0', kind: 'error', where: 'session.ts:1', count: 0 },
                { product: 'fac', version: '0.7.0', kind: 'error', where: 'session.ts:1', count: 10_001 },
                { product: 'fac', version: '0.7.0', kind: 'error', where: 'session.ts:1', count: 2.5 },
                { product: 'fac', version: '0.7.0', kind: 'error', where: 'session.ts:1', count: '3' },
                'not a row',
                null,
            ],
        })!;
        expect(report.health).toEqual(good);
        // Older installs send no health at all.
        expect(parseLearning({ v: 1, install })!.health).toEqual([]);
    });

    it('stores each row through fac_learn_health, with the install so installs count once each', async () => {
        supabaseRest.mockClear();
        const report = parseLearning({ v: 1, install, extension: '0.7.0', health: good.slice(0, 2) })!;
        await recordLearning(report);
        const calls = supabaseRest.mock.calls.filter(([path]) => path === 'rpc/fac_learn_health');
        expect(calls.map(([, init]) => init?.body)).toEqual([
            { p_product: 'fac', p_version: '0.7.0', p_kind: 'error', p_where: 'session.ts:212', p_count: 3, p_install: install },
            { p_product: 'fac', p_version: '0.7.0', p_kind: 'crash', p_where: 'extension.js:1:48211', p_count: 1, p_install: install },
        ]);
    });

    it('lists FreeAgentCoder before Fyx, the newest version first, the most frequent first within it', () => {
        const row = (product: 'fac' | 'fyx', version: string, occurrences: number) => ({ product, version, kind: 'error', where: 'a.ts:1', occurrences, installs: 1, first_seen: '', last_seen: '2026-11-30' });
        const sorted = sortDeviceHealth([row('fyx', '0.8.59', 9), row('fac', '0.6.9', 50), row('fac', '0.7.0', 2), row('fac', '0.7.0', 7), row('fac', '0.6.10', 1)]);
        expect(sorted.map((r) => `${r.product} ${r.version} ${r.occurrences}`)).toEqual(['fac 0.7.0 7', 'fac 0.7.0 2', 'fac 0.6.10 1', 'fac 0.6.9 50', 'fyx 0.8.59 9']);
    });
});

describe('learned model order', () => {
    const score = (provider: string, tasks: number, completed: number, extra: Partial<{ corrected: number; bad: number; good: number; avg_steps: number; useful: number; reported: number }> = {}) => ({
        tier: 'deep' as const,
        provider,
        model: 'm',
        tasks,
        completed,
        corrected: extra.corrected ?? 0,
        avg_steps: extra.avg_steps ?? 8,
        avg_tokens: 30000,
        good: extra.good ?? 0,
        bad: extra.bad ?? 0,
        ...(extra.useful === undefined ? {} : { useful: extra.useful, reported: extra.reported ?? 0 }),
    });

    it('keeps the default first choice unless a challenger is clearly better on twice the evidence', () => {
        // Today's real case: a model that finishes often (by telling the user to do it) on modest evidence.
        const order = learnedOrder([score('gemini', 40, 30, { corrected: 6 }), score('nvidia', 30, 29), score('groq', 5, 5), score('openrouter', 50, 50)]);
        expect(order.deep).toEqual(['gemini', 'nvidia']);
        expect(order.fast).toBeUndefined();
    });

    it('never ranks Cohere, Mistral, the trial or the free router, whatever their numbers', () => {
        const order = learnedOrder([score('gemini', 45, 36), score('cohere', 60, 60), score('mistral', 60, 60), score('trial', 60, 60), score('nvidia', 40, 30)]);
        expect(order.deep).toEqual(['gemini', 'nvidia']);
    });

    it('does not reward finishing without doing the work', () => {
        // With the 0.6.2 signal: cohere finished 29 of 45 but changed something in only 3.
        const order = learnedOrder([
            score('gemini', 45, 36, { useful: 33, reported: 45 }),
            score('groq', 45, 44, { useful: 3, reported: 45 }),
        ]);
        expect(order.deep).toEqual(['gemini', 'groq']);
    });

    it('lets a clearly better provider go first on enough evidence', () => {
        const order = learnedOrder([score('gemini', 45, 30, { useful: 20, reported: 45 }), score('nvidia', 45, 42, { useful: 40, reported: 45 })]);
        expect(order.deep).toEqual(['nvidia', 'gemini']);
    });

    it('gives no order when the default first choice has too few tasks to compare', () => {
        expect(learnedOrder([score('gemini', 5, 5), score('groq', 60, 60), score('nvidia', 60, 50)]).deep).toBeUndefined();
    });
});

describe('outcomes by kind of work', () => {
    it('groups rows by kind with rates, averages and the models that answered', () => {
        const row = (kind: string, provider: string, model: string, completed: boolean, steps: number) => ({ kind, provider, model, completed, corrected: false, paused: false, steps, tokens: steps * 1000, duration_ms: steps * 2000 });
        const out = aggregateKinds([row('fix', 'gemini', 'g', true, 6), row('fix', 'gemini', 'g', false, 10), row('fix', 'groq', 'o', true, 5), row('quick', 'groq', 'o', true, 1)]);
        expect(out.map((k) => k.kind)).toEqual(['fix', 'quick']);
        const fix = out[0]!;
        expect(fix).toMatchObject({ tasks: 3, completed: 2 });
        expect(fix.avgSteps).toBeCloseTo(7, 5);
        expect(fix.byModel[0]).toMatchObject({ provider: 'gemini', tasks: 2, completed: 1 });
    });
});
