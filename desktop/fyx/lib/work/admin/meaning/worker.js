'use strict';
// The meaning model's own process (Electron utilityProcess): texts in, their vectors out. See model.js.
const { createRunner } = require('./model');

let runner;
process.parentPort.on('message', async (event) => {
    const { id, dir, texts } = event.data;
    try {
        runner = runner || createRunner(dir);
        process.parentPort.postMessage({ id, vectors: await runner.run(texts) });
    } catch (error) {
        process.parentPort.postMessage({ id, error: String((error && error.message) || error) });
    }
});
