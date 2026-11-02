'use strict';

// Starts the real app in a folder of its own for test/ui-run.js, and removes the folder after. The person's own
// settings and to-dos are never touched. See that file for what it does.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const electron = require('electron');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'fyx-ui-test-'));
const env = { ...process.env, FYX_TEST_HOME: home };
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(electron, [path.join(__dirname, '..'), '--ui-test', ...process.argv.slice(2)], { env, stdio: 'inherit', windowsHide: false });
child.on('exit', (code) => {
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    process.exit(code ?? 0);
});
