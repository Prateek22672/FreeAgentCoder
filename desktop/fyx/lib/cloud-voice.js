'use strict';

/**
 * The online voices, with the person's own free keys: Orpheus on Groq (six voices, 200 characters a request, about
 * 100 requests a day free) and Gemini 3.8 Flash-Lite TTS (natural with names and accents; free tier, limits shown in
 * AI Studio). They hear what Fyx says, so they are a choice in Settings, never the default; when one fails or is out
 * of requests Fyx speaks with the voice on the laptop instead.
 */

const GROQ_VOICES = [
    { id: 'hannah', name: 'Hannah' },
    { id: 'autumn', name: 'Autumn' },
    { id: 'diana', name: 'Diana' },
    { id: 'troy', name: 'Troy' },
    { id: 'daniel', name: 'Daniel' },
    { id: 'austin', name: 'Austin' },
];

const GEMINI_VOICES = [
    { id: 'Sulafat', name: 'Sulafat', note: 'warm' },
    { id: 'Achird', name: 'Achird', note: 'friendly' },
    { id: 'Aoede', name: 'Aoede', note: 'breezy' },
    { id: 'Charon', name: 'Charon', note: 'informative' },
];

/** Why an online voice could not speak: out of requests for now, a key refused, or anything else. */
class VoiceError extends Error {
    constructor(message, kind) {
        super(message);
        this.kind = kind;
    }
}

async function failure(res, who) {
    const body = await res.text().catch(() => '');
    const said = /"message"\s*:\s*"([^"]+)"/.exec(body)?.[1] || `HTTP ${res.status}`;
    // Groq asks the account's owner to accept a voice model's terms once, in its console, before it will speak.
    const kind = res.status === 429 ? 'limit' : /terms acceptance/i.test(said) ? 'terms' : res.status === 401 || res.status === 403 || /restricted|invalid api key|permission/i.test(said) ? 'refused' : 'other';
    return new VoiceError(`${who}: ${said}`, kind);
}

/** WAV bytes from Orpheus on Groq. */
async function orpheus(key, text, voice = 'hannah') {
    const res = await fetch('https://api.groq.com/openai/v1/audio/speech', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'canopylabs/orpheus-v1-english', voice: GROQ_VOICES.some((v) => v.id === voice) ? voice : 'hannah', input: String(text).slice(0, 200), response_format: 'wav' }),
        signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
        throw await failure(res, 'Groq');
    }
    return Buffer.from(await res.arrayBuffer());
}

/** The last audio block anywhere in a Gemini reply (its shape differs between API versions). */
function findAudio(node) {
    let found;
    const walk = (n) => {
        if (!n || typeof n !== 'object') {
            return;
        }
        if (typeof n.data === 'string' && n.data.length > 100 && (n.type === 'audio' || /audio/.test(n.mime_type || n.mimeType || ''))) {
            found = n.data;
        }
        Object.values(n).forEach(walk);
    };
    walk(node);
    return found;
}

/** WAV bytes from Gemini 3.8 Flash-Lite TTS (unary requests return a whole WAV file). */
async function gemini(key, text, voice = 'Sulafat') {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            model: 'gemini-3.8-flash-lite-tts',
            input: [{ type: 'user_input', content: [{ type: 'text', text: String(text).slice(0, 1200), annotations: [{ type: 'speech_metadata', style: 'warm, friendly, natural' }] }] }],
            response_format: { type: 'audio' },
            generation_config: { speech_config: [{ voice: GEMINI_VOICES.some((v) => v.id === voice) ? voice : 'Sulafat' }] },
        }),
        signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) {
        throw await failure(res, 'Gemini');
    }
    const data = findAudio(await res.json());
    if (!data) {
        throw new VoiceError('Gemini: no audio in the reply', 'other');
    }
    const wav = Buffer.from(data, 'base64');
    // Raw 24 kHz 16-bit mono sound (older replies) gets the WAV header it needs to play.
    return wav.subarray(0, 4).toString() === 'RIFF' ? wav : withHeader(wav);
}

function withHeader(pcm, rate = 24000) {
    const head = Buffer.alloc(44);
    head.write('RIFF', 0);
    head.writeUInt32LE(36 + pcm.length, 4);
    head.write('WAVEfmt ', 8);
    head.writeUInt32LE(16, 16);
    head.writeUInt16LE(1, 20);
    head.writeUInt16LE(1, 22);
    head.writeUInt32LE(rate, 24);
    head.writeUInt32LE(rate * 2, 28);
    head.writeUInt16LE(2, 32);
    head.writeUInt16LE(16, 34);
    head.write('data', 36);
    head.writeUInt32LE(pcm.length, 40);
    return Buffer.concat([head, pcm]);
}

/** Where the person accepts Orpheus's terms (Groq shows it once, signed in). */
const GROQ_TERMS = 'https://console.groq.com/playground?model=canopylabs%2Forpheus-v1-english';

module.exports = { GROQ_TERMS, GROQ_VOICES, GEMINI_VOICES, VoiceError, orpheus, gemini, findAudio, withHeader };
