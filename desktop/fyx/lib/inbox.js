'use strict';

/**
 * Everything Fyx asks of FreeAgentCoder, with no vscode:// link for VS Code to ask permission about: written to
 * ~/.freeagentcoder/inbox/<window>.<nonce>.json and signed with the secret in link.key. The extension reads, removes
 * and checks each one (freeagentcoder/src/fyx/inbox.ts, the same format). With VS Code closed or the project not open, it
 * goes to window "any", with the project's folder, for the window that opens it.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function signCommand(c, secret) {
    const signed = [c.action, c.window, c.id, c.text, c.at, c.nonce, ...(c.folder ? [c.folder] : [])];
    return crypto.createHmac('sha256', `fyx-inbox:${secret}`).update(JSON.stringify(signed)).digest('hex');
}

/** @param {{ action: 'allow'|'allow-rest'|'deny'|'stop'|'queue'|'focus'|'share-keys', window: string, id?: string, text?: string, folder?: string }} what */
function sendCommand(dir, secret, what, now = Date.now()) {
    const c = { action: what.action, window: what.window, id: what.id || '', text: String(what.text || '').slice(0, 2000), at: now, nonce: crypto.randomBytes(16).toString('hex'), ...(what.folder ? { folder: what.folder } : {}) };
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${c.window}.${c.nonce}.json`);
    fs.writeFileSync(`${file}.tmp`, JSON.stringify({ ...c, sig: signCommand(c, secret) }));
    // Renamed into place whole, so the extension never reads half a file.
    fs.renameSync(`${file}.tmp`, file);
    return c;
}

/** Removes what no window took: commands go stale after a few minutes anyway. */
function sweepOld(dir, now = Date.now(), maxAge = 6 * 60 * 1000) {
    let names = [];
    try {
        names = fs.readdirSync(dir);
    } catch {
        return;
    }
    for (const name of names) {
        const file = path.join(dir, name);
        try {
            if (now - fs.statSync(file).mtimeMs > maxAge) {
                fs.rmSync(file, { force: true });
            }
        } catch {
            // Taken by a window a moment ago.
        }
    }
}

module.exports = { signCommand, sendCommand, sweepOld };
