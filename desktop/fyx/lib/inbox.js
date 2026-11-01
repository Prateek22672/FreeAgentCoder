'use strict';

/**
 * Answers to FreeAgentCoder's agent from the desktop, without bringing VS Code to the front: written to
 * ~/.freeagentcoder/inbox/<window>.<nonce>.json and signed with the secret in link.key. The extension reads, removes
 * and checks each one (freeagentcoder/src/fyx/inbox.ts, the same format).
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function signCommand(c, secret) {
    return crypto.createHmac('sha256', `fyx-inbox:${secret}`).update(JSON.stringify([c.action, c.window, c.id, c.text, c.at, c.nonce])).digest('hex');
}

/** @param {{ action: 'allow'|'allow-rest'|'deny'|'stop'|'queue', window: string, id?: string, text?: string }} what */
function sendCommand(dir, secret, what, now = Date.now()) {
    const c = { action: what.action, window: what.window, id: what.id || '', text: String(what.text || '').slice(0, 2000), at: now, nonce: crypto.randomBytes(16).toString('hex') };
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${c.window}.${c.nonce}.json`);
    fs.writeFileSync(`${file}.tmp`, JSON.stringify({ ...c, sig: signCommand(c, secret) }));
    // Renamed into place whole, so the extension never reads half a file.
    fs.renameSync(`${file}.tmp`, file);
    return c;
}

module.exports = { signCommand, sendCommand };
