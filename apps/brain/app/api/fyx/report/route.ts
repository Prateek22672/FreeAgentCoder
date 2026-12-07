import { addressFrom } from '@/lib/extTrial';
import { settingsNeedStore } from '@/lib/kv';
import { MAX_REPORT_BYTES, parseFyxReport, saveFyxReport, withinReportLimit } from '@/lib/fyxReports';

export const runtime = 'nodejs';

const reply = (status: number, body: { ok: boolean; error?: string }) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const TOO_BIG = 'The report is too big.';
const NOT_SAVED = 'The report could not be saved just now. Please try again later.';

/**
 * Where Fyx's "Report this answer" goes (lib/fyxReports.ts has the rules). Fyx calls it from its main process, so no
 * CORS. The answers are plain: 200 {ok:true}; 400 with the problem in words; 429 {error:"limit"} once an address has
 * sent its reports for the day; 503 when storage fails, so Fyx can tell the person it was not sent.
 */
export async function POST(request: Request): Promise<Response> {
    // Checked before reading where the size is declared, and again after, since a body can come without a length.
    if (Number(request.headers.get('content-length') ?? 0) > MAX_REPORT_BYTES) return reply(400, { ok: false, error: TOO_BIG });
    const body = await request.text();
    if (Buffer.byteLength(body) > MAX_REPORT_BYTES) return reply(400, { ok: false, error: TOO_BIG });

    let parsed;
    try {
        parsed = parseFyxReport(JSON.parse(body));
    } catch {
        return reply(400, { ok: false, error: 'The report must be JSON.' });
    }
    if (!parsed.ok) return reply(400, { ok: false, error: parsed.error });

    // On a deployment with no storage connected the report would vanish within minutes: better to say it was not sent.
    if (settingsNeedStore) return reply(503, { ok: false, error: NOT_SAVED });
    const who = addressFrom(request);
    try {
        if (!(await withinReportLimit(who))) return reply(429, { ok: false, error: 'limit' });
        await saveFyxReport(parsed.report, who);
    } catch {
        return reply(503, { ok: false, error: NOT_SAVED });
    }
    return reply(200, { ok: true });
}
