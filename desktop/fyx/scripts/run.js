'use strict';

// Starts the app with Electron. A terminal inside VS Code (or a tool it runs) can carry ELECTRON_RUN_AS_NODE, which
// makes Electron start as plain Node, without windows; it is cleared here so `npm start` works from anywhere.
const { spawn } = require('node:child_process');
const path = require('node:path');
const electron = require('electron');

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(electron, [path.join(__dirname, '..'), ...process.argv.slice(2)], { env, stdio: 'inherit', windowsHide: false });
child.on('exit', (code) => process.exit(code ?? 0));
