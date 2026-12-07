import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
import { POST } from '../app/api/fyx/report/route';
import { KEEP_REPORTS, MAX_REPORT_BYTES, REPORT_LIMITS, REPORTS_PER_DAY, listFyxReports, parseFyxReport, saveFyxReport } from '../lib/fyxReports';

const good = (extra: Record<string, unknown> = {}) => ({
    question: 'Which exam is today?',
    answer: 'You have maths at 10.',
    reason: 'wrong',
    note: 'The exam is tomorrow.',
    version: '0.8.67',
    ...extra,
});

/** A report as Fyx sends it; each test gets its own address unless it names one. */
function send(body: unknown, address: string = crypto.randomUUID(), headers: Record<string, string> = {}) {
    return POST(
        new Request('https://site.test/api/fyx/report', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-forwarded-for': address, ...headers },
            body: typeof body === 'string' ? body : JSON.stringify(body),
        }),
    );
}

const findByQuestion = async (start: string) => (await listFyxReports()).find((r) => r.question.startsWith(start));

describe("Fyx's Report this answer", () => {
    it('keeps a valid report, with only the fields it should', async () => {
        const question = `Which exam is today? ${crypto.randomUUID()}`;
        const out = await send(good({ question, install: 'not-kept', email: 'someone@example.com' }));
        expect(out.status).toBe(200);
        expect(await out.json()).toEqual({ ok: true });

        const kept = await findByQuestion(question);
        expect(kept).toMatchObject({ question, answer: 'You have maths at 10.', reason: 'wrong', note: 'The exam is tomorrow.', version: '0.8.67' });
        expect(Object.keys(kept!).sort()).toEqual(['answer', 'at', 'id', 'note', 'question', 'reason', 'version', 'who']);
        expect(new Date(kept!.at).toISOString()).toBe(kept!.at);
        expect(kept!.who).toMatch(/^[0-9a-f]{12}$/);
        expect(JSON.stringify(kept)).not.toContain('someone@example.com');
    });

    it('takes a report with no note', async () => {
        const question = `No note ${crypto.randomUUID()}`;
        expect((await send(good({ question, note: undefined, reason: 'harmful' }))).status).toBe(200);
        expect(await findByQuestion(question)).toMatchObject({ note: '', reason: 'harmful' });
    });

    it('refuses a missing question or answer, an unknown reason, broken JSON and a body too big, and keeps none of them', async () => {
        const before = (await listFyxReports()).length;
        const bad = [
            good({ question: undefined }),
            good({ question: '   \n ' }),
            good({ answer: undefined }),
            good({ answer: 42 }),
            good({ reason: 'spam' }),
            good({ reason: undefined }),
            'not json{',
            '[1, 2]',
            good({ answer: 'a'.repeat(MAX_REPORT_BYTES + 1) }),
        ];
        for (const body of bad) {
            const out = await send(body);
            expect(out.status).toBe(400);
            const answer = await out.json();
            expect(answer.ok).toBe(false);
            expect(typeof answer.error).toBe('string');
            expect(answer.error.length).toBeGreaterThan(0);
        }
        expect((await listFyxReports()).length).toBe(before);
    });

    it('cuts long text to size instead of refusing it', async () => {
        const marker = crypto.randomUUID();
        const out = await send(good({ question: `${marker} ${'q'.repeat(5_000)}`, answer: 'a'.repeat(9_000), note: 'n'.repeat(3_000), version: `0.8.67-${'x'.repeat(50)}` }));
        expect(out.status).toBe(200);
        const kept = await findByQuestion(marker);
        expect(kept!.question.length).toBe(REPORT_LIMITS.question);
        expect(kept!.answer.length).toBe(REPORT_LIMITS.answer);
        expect(kept!.note.length).toBe(REPORT_LIMITS.note);
        expect(kept!.version.length).toBe(REPORT_LIMITS.version);
    });

    it('cuts by whole characters, so an emoji is never split', () => {
        const parsed = parseFyxReport(good({ question: '😀'.repeat(REPORT_LIMITS.question + 5) }));
        expect(parsed.ok).toBe(true);
        if (!parsed.ok) return;
        expect(Array.from(parsed.report.question)).toHaveLength(REPORT_LIMITS.question);
        expect(parsed.report.question).toBe('😀'.repeat(REPORT_LIMITS.question));
    });

    it("stops one address after the day's limit, without stopping anyone else", async () => {
        const address = '198.51.100.23';
        const before = (await listFyxReports()).length;
        for (let i = 0; i < REPORTS_PER_DAY; i++) {
            expect((await send(good({ question: `Limit ${i}` }), address)).status).toBe(200);
        }
        const refused = await send(good({ question: 'One too many' }), address);
        expect(refused.status).toBe(429);
        expect(await refused.json()).toEqual({ ok: false, error: 'limit' });
        // The same address behind x-real-ip, with no x-forwarded-for, is the same sender.
        const viaRealIp = await POST(new Request('https://site.test/api/fyx/report', { method: 'POST', headers: { 'x-real-ip': address }, body: JSON.stringify(good()) }));
        expect(viaRealIp.status).toBe(429);
        expect((await send(good({ question: 'Someone else' }), '198.51.100.24')).status).toBe(200);
        expect((await listFyxReports()).length).toBe(before + REPORTS_PER_DAY + 1);
    });

    it('never stores the raw address, anywhere in the store', async () => {
        const address = '203.0.113.77';
        const question = `Address check ${crypto.randomUUID()}`;
        expect((await send(good({ question }), `${address}, 10.0.0.1`)).status).toBe(200);
        const kept = await findByQuestion(question);
        expect(kept!.who).not.toContain(address);

        // The tests run on the in-memory store: every key and value in it is checked.
        const memory = (globalThis as unknown as { __stats?: Map<string, { value: unknown }> }).__stats!;
        expect(memory.size).toBeGreaterThan(0);
        for (const [key, entry] of memory) {
            const value = entry.value instanceof Set ? JSON.stringify([...entry.value]) : JSON.stringify(entry.value);
            expect(key).not.toContain(address);
            expect(value).not.toContain(address);
        }
    });

    // Last: it fills the list.
    it(`keeps only the newest ${KEEP_REPORTS}, newest first`, async () => {
        const start = Date.now() + 60_000;
        for (let i = 0; i < KEEP_REPORTS + 5; i++) {
            await saveFyxReport({ question: `Bulk ${i}`, answer: 'An answer.', reason: 'other', note: '', version: '0.8.67' }, 'f'.repeat(32), start + i);
        }
        const list = await listFyxReports();
        expect(list).toHaveLength(KEEP_REPORTS);
        expect(list[0]!.question).toBe(`Bulk ${KEEP_REPORTS + 4}`);
        expect(list.at(-1)!.question).toBe('Bulk 5');
        expect(list.every((r, i) => i === 0 || list[i - 1]!.at >= r.at)).toBe(true);
    });
});
