'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * Parts of Chromium Fyx has no use for: the WebGPU shader compiler, 25 MB that nothing here draws with. Windows, video
 * and the page's own graphics do not need it.
 */
exports.default = async ({ appOutDir }) => {
    for (const file of ['dxcompiler.dll', 'dxil.dll']) {
        fs.rmSync(path.join(appOutDir, file), { force: true });
    }
};
