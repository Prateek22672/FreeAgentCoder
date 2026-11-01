'use strict';

/**
 * Fyx's voice: Kokoro, an open-weight speech model (82M parameters, Apache-2.0) that runs on this computer, so it
 * sounds like a person, needs no key, and nothing said leaves the laptop. The full-size model (about 330 MB) is
 * downloaded once into ~/.freeagentcoder/voices when the person asks for it; until then Fyx does not speak with a
 * robotic stand-in. Full size, not the 90 MB compact one: on a laptop processor (an i5-1135G7) it is about twice as
 * fast (2.1 s for a two-second sentence against 3.5 s), so with sentence-by-sentence speech there are no gaps.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { phonemes } = require('./say');

const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const DTYPE = 'fp32';
const FILE = 'model.onnx';
const CACHE = path.join(os.homedir(), '.freeagentcoder', 'voices');

/** The voices worth offering: Kokoro's own best-graded ones. */
const VOICES = [
    { id: 'af_heart', name: 'Heart', note: 'warm, American' },
    { id: 'af_bella', name: 'Bella', note: 'bright, American' },
    { id: 'bf_emma', name: 'Emma', note: 'calm, British' },
    { id: 'am_michael', name: 'Michael', note: 'easy, American' },
];

let tts;
let loading;

/** Whether the model has been downloaded before (so it loads from disk, quickly and offline). */
function downloaded() {
    try {
        return fs.statSync(path.join(CACHE, ...MODEL.split('/'), 'onnx', FILE)).size > 100 * 1024 * 1024;
    } catch {
        return false;
    }
}

/** Loads the voice, downloading it the first time; progress is 0 to 100. */
function load(onProgress = () => {}) {
    if (tts) {
        return Promise.resolve(tts);
    }
    if (!loading) {
        loading = (async () => {
            const { env } = await import('@huggingface/transformers');
            env.cacheDir = CACHE;
            const { KokoroTTS } = await import('kokoro-js');
            const files = new Map();
            tts = await KokoroTTS.from_pretrained(MODEL, {
                dtype: DTYPE,
                device: 'cpu',
                progress_callback: (p) => {
                    if (p.status === 'progress' && p.file && p.total) {
                        files.set(p.file, [p.loaded, p.total]);
                        const [loaded, total] = [...files.values()].reduce(([a, b], [c, d]) => [a + c, b + d], [0, 0]);
                        onProgress(Math.min(99, Math.round((loaded / total) * 100)));
                    }
                },
            });
            onProgress(100);
            return tts;
        })().catch((error) => {
            loading = undefined;
            throw error;
        });
    }
    return loading;
}

/**
 * A WAV file (24 kHz, 16-bit mono) of the words, in the chosen voice. Names in the list are said the person's way
 * (see lib/say.js); everything else exactly as Kokoro reads it.
 */
async function speak(text, voice = 'af_heart', lexicon = []) {
    const model = await load();
    const id = VOICES.some((v) => v.id === voice) ? voice : 'af_heart';
    const { input_ids: ids } = model.tokenizer(await phonemes(String(text).slice(0, 600), lexicon, id[0]), { truncation: true });
    const audio = await model.generate_from_ids(ids, { voice: id });
    return Buffer.from(audio.toWav());
}

module.exports = { VOICES, CACHE, downloaded, load, speak };
