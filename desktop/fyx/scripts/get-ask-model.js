'use strict';
// Fetches the small meaning model into models/ before a build, if it is not there (about 23 MB, Apache-2.0, from
// Hugging Face). It is shipped inside the app; Fyx itself never downloads it. Without it, answers go by words alone.
const fs = require('fs');
const path = require('path');

const MODEL = 'Xenova/all-MiniLM-L6-v2';
const FILES = ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model_quantized.onnx'];

(async () => {
    for (const name of FILES) {
        const to = path.join(__dirname, '..', 'models', MODEL, name);
        if (fs.existsSync(to) && fs.statSync(to).size) {
            continue;
        }
        const res = await fetch(`https://huggingface.co/${MODEL}/resolve/main/${name}`);
        if (!res.ok) {
            throw new Error(`could not get ${name}: ${res.status}`);
        }
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.writeFileSync(`${to}.partial`, Buffer.from(await res.arrayBuffer()));
        fs.renameSync(`${to}.partial`, to);
        console.log(`got ${name}`);
    }
})().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
