'use strict';

/**
 * The person's own Groq and Gemini keys from FreeAgentCoder, shared with Fyx after they allowed it in VS Code. The
 * extension writes them to ~/.freeagentcoder/keys.enc, encrypted (AES-256-GCM) with a key made from the secret only
 * the two of them read (link.key); see freeagentcoder/src/fyx/desktop.ts, which writes the same format.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function cipherKey(linkSecret) {
    return crypto.createHash('sha256').update(`fyx-keys:${linkSecret}`).digest();
}

/** @returns {{ provider: string, label: string, last4: string, secret: string }[]} none when missing or unreadable */
function readSharedKeys(dir, linkSecret) {
    try {
        const body = JSON.parse(fs.readFileSync(path.join(dir, 'keys.enc'), 'utf8'));
        const decipher = crypto.createDecipheriv('aes-256-gcm', cipherKey(linkSecret), Buffer.from(body.iv, 'base64'));
        decipher.setAuthTag(Buffer.from(body.tag, 'base64'));
        const plain = Buffer.concat([decipher.update(Buffer.from(body.data, 'base64')), decipher.final()]).toString('utf8');
        const keys = JSON.parse(plain).keys;
        return Array.isArray(keys) ? keys.filter((k) => k && typeof k.secret === 'string' && typeof k.provider === 'string') : [];
    } catch {
        return [];
    }
}

/** The same format, for tests (the extension writes the real file). */
function writeSharedKeys(dir, linkSecret, keys) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', cipherKey(linkSecret), iv);
    const data = Buffer.concat([cipher.update(JSON.stringify({ keys, at: Date.now() })), cipher.final()]);
    fs.writeFileSync(path.join(dir, 'keys.enc'), JSON.stringify({ v: 1, iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') }));
}

module.exports = { readSharedKeys, writeSharedKeys };
