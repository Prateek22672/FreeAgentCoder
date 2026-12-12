'use strict';

/**
 * The real versions of what these skills ask of ctx, for main.js to put in (tests use fakes):
 *   run(file, args, { cwd, timeoutMs })  → { code, stdout, stderr, error? }   execFile, no shell, hidden window
 *   spawn(file, args, { cwd, onLine, onExit }) → { pid, stop() }               a long-running child (the keeper)
 *   probe(url, { timeoutMs })            → { ok, status?, error? }             only this computer's own addresses
 *   alive(pid)                           → boolean
 * Opening things (ctx.open) stays in main.js, which already knows how to start VS Code and apps.
 */

const { execFile, spawn: spawnChild } = require('node:child_process');
const http = require('node:http');

function run(file, args, { cwd, timeoutMs = 20_000, maxBuffer = 32 * 1024 * 1024 } = {}) {
    return new Promise((resolve) => {
        let child;
        try {
            child = execFile(file, args, { cwd, timeout: timeoutMs, windowsHide: true, maxBuffer, encoding: 'utf8', env: cleanEnv() }, (error, stdout, stderr) => {
                if (!error) {
                    resolve({ code: 0, stdout, stderr });
                    return;
                }
                const timedOut = error.killed === true && error.signal === 'SIGTERM';
                resolve({ code: typeof error.code === 'number' ? error.code : -1, stdout: stdout || '', stderr: stderr || String(error.message || ''), error: error.code === 'ENOENT' ? 'ENOENT' : timedOut ? 'TIMEOUT' : undefined });
            });
        } catch (error) {
            resolve({ code: -1, stdout: '', stderr: String(error.message || error), error: error.code === 'ENOENT' ? 'ENOENT' : String(error.code || 'ERROR') });
        }
        if (child && child.stdin) {
            child.stdin.end();
        }
    });
}

/** Electron's own switches must not leak into a dev server or npm. */
function cleanEnv() {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    delete env.ELECTRON_NO_ATTACH_CONSOLE;
    return env;
}

function spawn(file, args, { cwd, onLine, onExit } = {}) {
    const child = spawnChild(file, args, { cwd, windowsHide: true, env: cleanEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
    let done = false;
    const finish = (info) => {
        if (!done) {
            done = true;
            if (onExit) {
                onExit(info);
            }
        }
    };
    for (const stream of [child.stdout, child.stderr]) {
        let rest = '';
        stream.setEncoding('utf8');
        stream.on('data', (chunk) => {
            const lines = (rest + chunk).split(/\r?\n/);
            rest = lines.pop();
            for (const line of lines) {
                if (onLine && line.trim()) {
                    onLine(line);
                }
            }
        });
    }
    child.on('error', (error) => finish({ code: null, error: error.code === 'ENOENT' ? `${file} is not installed` : String(error.message || error) }));
    child.on('exit', (code, signal) => finish({ code, signal }));
    return {
        pid: child.pid,
        stop: () => {
            try {
                child.kill();
            } catch {
                // Already gone.
            }
        },
    };
}

const LOCAL = /^(?:localhost|127\.\d+\.\d+\.\d+|\[::1\])$/i;

function probe(url, { timeoutMs = 2000 } = {}) {
    return new Promise((resolve) => {
        let u;
        try {
            u = new URL(url);
        } catch {
            resolve({ ok: false, error: 'not an address' });
            return;
        }
        if (u.protocol !== 'http:' || !LOCAL.test(u.hostname)) {
            resolve({ ok: false, error: 'Fyx only checks this computer’s own servers' });
            return;
        }
        const req = http.get(url, { timeout: timeoutMs }, (res) => {
            res.resume();
            resolve({ ok: true, status: res.statusCode });
        });
        req.on('timeout', () => {
            req.destroy();
            resolve({ ok: false, error: 'no answer' });
        });
        req.on('error', (error) => resolve({ ok: false, error: error.code === 'ECONNREFUSED' ? 'nothing is answering there' : String(error.code || error.message) }));
    });
}

function alive(pid) {
    try {
        process.kill(pid, 0);
        return true;
    } catch (error) {
        return error.code === 'EPERM';
    }
}

module.exports = { run, spawn, probe, alive };
