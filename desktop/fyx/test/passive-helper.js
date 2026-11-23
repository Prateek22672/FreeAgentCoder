'use strict';

// Talks to test/passive-keys.ps1 (keys and clicks for the passive-typing acceptance test), one line each way.
const { spawn } = require('node:child_process');
const path = require('node:path');

function startHelper() {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'passive-keys.ps1')], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    const waiting = [];
    let buffer = '';
    let ready;
    const readyNow = new Promise((resolve) => (ready = resolve));
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
        buffer += chunk;
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop();
        for (const line of lines) {
            if (line === 'ready') {
                ready(true);
            } else {
                waiting.shift()?.(line);
            }
        }
    });
    child.on('exit', () => {
        ready(false);
        while (waiting.length) {
            waiting.shift()('err helper ended');
        }
    });
    const ask = (line, ms = 8000) => new Promise((resolve) => {
        const timer = setTimeout(() => resolve('err no answer'), ms);
        waiting.push((answer) => {
            clearTimeout(timer);
            resolve(answer);
        });
        child.stdin.write(`${line}\n`);
    });
    return {
        ready: () => Promise.race([readyNow, new Promise((r) => setTimeout(() => r(false), 30000))]),
        ask,
        stop: () => {
            try {
                child.stdin.write('quit\n');
            } catch {
                // Already gone.
            }
            setTimeout(() => child.kill(), 1500).unref?.();
        },
    };
}

/** The keys for plain text: letters (Shift for capitals), digits and spaces. */
function keysFor(text) {
    return [...text].map((ch) => {
        if (ch >= 'a' && ch <= 'z') {
            return `tap ${ch.toUpperCase().charCodeAt(0)}`;
        }
        if (ch >= 'A' && ch <= 'Z') {
            return `tap ${ch.charCodeAt(0)} shift`;
        }
        if (ch >= '0' && ch <= '9') {
            return `tap ${ch.charCodeAt(0)}`;
        }
        if (ch === ' ') {
            return 'tap 32';
        }
        throw new Error(`no key for ${ch}`);
    });
}

module.exports = { startHelper, keysFor };
