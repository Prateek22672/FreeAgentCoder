'use strict';

/**
 * Fyx's voice: Kokoro, an open-weight speech model (82M parameters, Apache-2.0) that runs on this computer, so it
 * sounds like a person, needs no key, and nothing said leaves the laptop. The model is downloaded once into
 * ~/.freeagentcoder/voices when the person asks for it; until then Fyx does not speak with a robotic stand-in.
 *
 * The 16-bit model (about 156 MB), not the 8-bit one (90 MB) or the 32-bit one (311 MB). On a laptop processor (an
 * i5-1135G7) it is as quick as the 32-bit one, 3.1 s for 4.4 s of speech against 3.2 s, and the 8-bit one takes about
 * twice as long, which leaves gaps between sentences. Someone who already has the 32-bit model keeps it, so nothing is
 * downloaded again.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { phonemes } = require('./say');

const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const FILES = { fp16: 'model_fp16.onnx', fp32: 'model.onnx' };
const CACHE = path.join(os.homedir(), '.freeagentcoder', 'voices');
const STYLE_SIZE = 256;

/**
 * The voices worth offering. Kokoro grades its voices by how much good recording each was trained on, and Heart alone
 * has the top grade; the others can sound like a reader. Each voice is a set of numbers, so a voice can be mixed from
 * several: Heart's warmth with another's colour, and a man's voice from three, as no single one is strong.
 */
const VOICES = [
    { id: 'af_heart', name: 'Heart', note: 'warm, the most natural' },
    { id: 'mix_heart_bella', name: 'Heart + Bella', note: 'warm and brighter', mix: [['af_heart', 6], ['af_bella', 4]] },
    { id: 'mix_heart_nicole', name: 'Heart + Nicole', note: 'warm and softer', mix: [['af_heart', 6], ['af_nicole', 4]] },
    { id: 'af_bella', name: 'Bella', note: 'bright' },
    { id: 'mix_men', name: 'Michael + Fenrir', note: 'a man’s voice', mix: [['am_michael', 4], ['am_fenrir', 3], ['am_puck', 3]] },
];

let tts;
let loading;

/** Whether the model has been downloaded before (so it loads from disk, quickly and offline). */
function modelOnDisk(dtype) {
    try {
        return fs.statSync(path.join(CACHE, ...MODEL.split('/'), 'onnx', FILES[dtype])).size > 100 * 1024 * 1024;
    } catch {
        return false;
    }
}

function downloaded() {
    return modelOnDisk('fp16') || modelOnDisk('fp32');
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
                dtype: modelOnDisk('fp32') ? 'fp32' : 'fp16',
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
    const chosen = VOICES.find((v) => v.id === voice) ?? VOICES[0];
    // Every voice here is American: a voice's first letter says which English its words are read in.
    const { input_ids: ids } = model.tokenizer(await phonemes(String(text).slice(0, 600), lexicon, 'a'), { truncation: true });
    if (!chosen.mix) {
        return Buffer.from((await model.generate_from_ids(ids, { voice: chosen.id })).toWav());
    }
    const { Tensor, RawAudio } = await import('@huggingface/transformers');
    const style = mixed(chosen.mix);
    // As Kokoro does it: each length of text has its own style, kept one after another.
    const at = STYLE_SIZE * Math.min(Math.max(ids.dims.at(-1) - 2, 0), 509);
    const { waveform } = await model.model({
        input_ids: ids,
        style: new Tensor('float32', style.slice(at, at + STYLE_SIZE), [1, STYLE_SIZE]),
        speed: new Tensor('float32', [1], [1]),
    });
    return Buffer.from(new RawAudio(waveform.data, 24_000).toWav());
}

const mixes = new Map();

/** A voice made of several, weighted, kept once made. The voice files ship with kokoro-js. */
function mixed(parts) {
    const key = JSON.stringify(parts);
    if (!mixes.has(key)) {
        const folder = path.join(__dirname, '..', 'node_modules', 'kokoro-js', 'voices');
        const total = parts.reduce((sum, [, weight]) => sum + weight, 0);
        let out;
        for (const [name, weight] of parts) {
            const bytes = fs.readFileSync(path.join(folder, `${name}.bin`));
            const data = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
            out ??= new Float32Array(data.length);
            for (let i = 0; i < data.length; i++) {
                out[i] += (data[i] * weight) / total;
            }
        }
        mixes.set(key, out);
    }
    return mixes.get(key);
}

module.exports = { VOICES, CACHE, downloaded, load, speak };
