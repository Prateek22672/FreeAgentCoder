import { MAX_AUDIO_BYTES, VOICE_PER_DAY, chargeVoice, voiceAllowance, voiceRoom } from '@/lib/fyxVoice';
import { addressFrom, installFrom, readExtTrialSettings } from '@/lib/extTrial';
import { poolTargets, recordPoolCall } from '@/lib/keypool';

export const runtime = 'nodejs';
export const maxDuration = 30;

/**
 * Speech to text for Fyx's free voice (lib/fyxVoice.ts): the sound goes to Groq's Whisper on a pool key, the words come
 * back, and nothing but a count is kept.
 */

const MODEL = 'whisper-large-v3-turbo';
const MAX_KEYS = 3;

function error(message: string, status: number, code: string, left?: number): Response {
    return Response.json({ error: { message, code, type: code }, ...(left === undefined ? {} : { left, limit: VOICE_PER_DAY }) }, { status });
}

export async function POST(request: Request): Promise<Response> {
    const install = installFrom(request);
    if (!install) {
        return error('Free voice needs an install id.', 401, 'unauthorized');
    }
    if (!(await readExtTrialSettings()).enabled) {
        return error('Free voice is off right now. Your own free Groq key works without it.', 403, 'voice_off');
    }
    const address = addressFrom(request);
    const allowed = await voiceAllowance(install, address);
    if (!allowed.ok) {
        return error('That is today’s free voice. Add your own free Groq key for no daily limit.', 429, 'voice_daily_limit', 0);
    }
    const form = await request.formData().catch(() => undefined);
    const file = form?.get('file');
    if (!(file instanceof Blob) || !file.size || !/^(audio|video)\/webm|^audio\//.test(file.type)) {
        return error('No sound in the request.', 400, 'invalid_request');
    }
    if (file.size > MAX_AUDIO_BYTES) {
        return error('That recording is too long.', 413, 'too_large');
    }
    const prompt = String(form?.get('prompt') ?? '').slice(0, 300);
    const keys = (await poolTargets()).filter((t) => t.provider === 'groq');
    if (!(await voiceRoom(keys.length))) {
        return error('Free voice is busy today. Your own free Groq key works right now.', 503, 'voice_busy');
    }
    const targets = keys.sort((a, b) => a.usedToday - b.usedToday).slice(0, MAX_KEYS);
    for (const target of targets) {
        const out = new FormData();
        out.append('file', file, 'speech.webm');
        out.append('model', MODEL);
        out.append('response_format', 'json');
        if (prompt) out.append('prompt', prompt);
        try {
            const answer = await fetch(`${target.baseURL.replace(/\/+$/, '')}/audio/transcriptions`, { method: 'POST', headers: { authorization: `Bearer ${target.apiKey}` }, body: out, signal: AbortSignal.timeout(15_000) });
            void recordPoolCall(target.id, answer.ok);
            if (answer.ok) {
                const body = (await answer.json()) as { text?: unknown };
                await chargeVoice(install, address);
                return Response.json({ text: String(body.text ?? '').trim(), left: allowed.left - 1, limit: VOICE_PER_DAY });
            }
        } catch {
            void recordPoolCall(target.id, false);
        }
    }
    return error('Free voice has no key free right now. Try again in a minute, or add your own free Groq key.', 503, 'voice_busy');
}
