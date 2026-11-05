'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

/**
 * Windows: parts of Chromium Fyx has no use for, the WebGPU shader compiler, 25 MB that nothing here draws with. Windows, video
 * and the page's own graphics do not need it.
 *
 * Mac: packing changes the app, which breaks the signature it came with, and an Apple chip refuses to run anything without
 * one. This signs it with no name attached, which is free and is what lets it run at all. People still get Apple's warning
 * the first time, until there is a paid Apple developer account.
 */
exports.default = async ({ appOutDir, electronPlatformName, packager }) => {
    if (electronPlatformName === 'darwin') {
        execFileSync('codesign', ['--force', '--deep', '--sign', '-', path.join(appOutDir, `${packager.appInfo.productFilename}.app`)], { stdio: 'inherit' });
        return;
    }
    for (const file of ['dxcompiler.dll', 'dxil.dll']) {
        fs.rmSync(path.join(appOutDir, file), { force: true });
    }
};
