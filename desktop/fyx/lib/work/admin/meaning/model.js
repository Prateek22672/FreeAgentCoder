'use strict';
/*
 * Comparing what a question means with what a passage says, with a small model on this computer: all-MiniLM-L6-v2
 * (Apache-2.0, about 23 MB, shipped with the app in models/). Chosen on 10 Dec 2026 on made-up documents with questions
 * worded differently from them: word matching alone showed the right passage for 4 of 18, with this model 13 of 18.
 * Nothing is downloaded and nothing leaves the computer. Fyx runs it in a process of its own that closes after two quiet
 * minutes: loaded inside Fyx it added about 124 MB, and 86 MB of that stayed even after the model was let go.
 * (In its own folder so that the skill loader, which reads every file beside answers.js, does not read this one.)
 */

const fs = require('fs');
const path = require('path');

const MODEL = 'Xenova/all-MiniLM-L6-v2';

/** The model itself, in the process that calls it. */
function createRunner(dir) {
    let loading;

    const load = () => {
        loading = loading || (async () => {
            const { env, AutoTokenizer, AutoModel } = await import('@huggingface/transformers');
            env.localModelPath = dir;
            const tokenizer = await AutoTokenizer.from_pretrained(MODEL, { local_files_only: true });
            const net = await AutoModel.from_pretrained(MODEL, { local_files_only: true, dtype: 'q8' });
            return { tokenizer, net };
        })().catch((error) => {
            loading = undefined;
            throw error;
        });
        return loading;
    };

    const run = async (texts) => {
        const { tokenizer, net } = await load();
        const input = tokenizer(texts, { padding: true, truncation: true, max_length: 128 });
        const { last_hidden_state: out } = await net(input);
        const [n, len, size] = out.dims;
        const mask = input.attention_mask.data;
        return Array.from({ length: n }, (_, i) => {
            // The average of the words' vectors, then to length one: a dot product is then the likeness.
            const v = new Float32Array(size);
            for (let j = 0; j < len; j++) {
                if (Number(mask[i * len + j])) {
                    for (let d = 0; d < size; d++) {
                        v[d] += out.data[(i * len + j) * size + d];
                    }
                }
            }
            const length = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
            return v.map((x) => x / length);
        });
    };

    const stop = async () => {
        const was = loading;
        loading = undefined;
        if (was) {
            await was.then((m) => m.net.dispose()).catch(() => {});
        }
    };

    return { run, stop };
}

/**
 * The model in a process of its own (worker.js): stopping it gives all its memory back.
 * `fork` is Electron's utilityProcess.fork.
 */
function processRunner(fork, script, dir, { waitMs = 60000 } = {}) {
    let child;
    let next = 0;
    const waiting = new Map();
    const settle = (id, error, value) => {
        const w = waiting.get(id);
        if (w) {
            waiting.delete(id);
            clearTimeout(w.timer);
            if (error) {
                w.reject(new Error(error));
            } else {
                w.resolve(value);
            }
        }
    };
    const stop = async () => {
        const was = child;
        child = undefined;
        if (was) {
            was.kill();
        }
    };
    const start = () => {
        const made = fork(script, [], { serviceName: 'Fyx meaning' });
        made.on('message', (m) => settle(m.id, m.error, m.vectors));
        made.on('exit', () => {
            if (child === made) {
                child = undefined;
            }
            [...waiting.keys()].forEach((id) => settle(id, 'the meaning model stopped'));
        });
        child = made;
    };
    return {
        run: (texts) => new Promise((resolve, reject) => {
            if (!child) {
                start();
            }
            const id = ++next;
            const timer = setTimeout(() => {
                settle(id, 'the meaning model took too long');
                void stop();
            }, waitMs);
            waiting.set(id, { resolve, reject, timer });
            child.postMessage({ id, dir, texts });
        }),
        stop,
    };
}

function createMeaning({ dir, idleMs = 120000, runner = createRunner(dir) }) {
    let idle;
    const kept = new Map();
    const run = (texts) => runner.run(texts);

    const rest = () => {
        clearTimeout(idle);
        idle = setTimeout(() => void close(), idleMs);
        if (idle.unref) {
            idle.unref();
        }
    };

    const close = async () => {
        clearTimeout(idle);
        await runner.stop();
    };

    return {
        available: () => fs.existsSync(path.join(dir, MODEL, 'onnx', 'model_quantized.onnx')),
        /** How alike each text is to the question, from -1 to 1. A text seen before is not worked out again. */
        async likeness(question, texts) {
            clearTimeout(idle);
            try {
                const unseen = [...new Set(texts)].filter((t) => !kept.has(t));
                if (kept.size + unseen.length > 6000) {
                    kept.clear();
                    unseen.splice(0, unseen.length, ...new Set(texts));
                }
                // Texts of like length together: a batch is as long as its longest, and the padding is wasted work.
                unseen.sort((a, b) => a.length - b.length);
                for (let i = 0; i < unseen.length; i += 16) {
                    const part = unseen.slice(i, i + 16);
                    (await run(part)).forEach((v, k) => kept.set(part[k], v));
                }
                const [q] = await run([question]);
                return texts.map((t) => kept.get(t).reduce((s, x, d) => s + x * q[d], 0));
            } finally {
                rest();
            }
        },
        close,
    };
}

module.exports = { createMeaning, createRunner, processRunner, MODEL };
