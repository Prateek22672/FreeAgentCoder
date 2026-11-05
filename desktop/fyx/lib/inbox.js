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

/** @param {{ action: 'allow'|'allow-rest'|'deny'|'stop'|'queue'|'focus'|'share-keys'|'ask', window: string, id?: string, text?: string, folder?: string }} what */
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

/**
 * The other way: what the person typed into VS Code's own "Ask Fyx" box (freeagentcoder/src/fyx/inbox.ts sendAsk, the
 * same format), written to ~/.freeagentcoder/asks/<nonce>.json and signed with link.key. Typing there keeps VS Code in
 * front, with no blur, because the box is VS Code's own.
 */
function signAsk(a, secret) {
    return crypto.createHmac('sha256', `fyx-ask:${secret}`).update(JSON.stringify([a.text, a.window, a.at, a.nonce])).digest('hex');
}

/** Takes what VS Code's box sent: each file read, removed and checked, so only a genuine, fresh, never-seen ask comes back. */
function takeAsks(dir, secret, now = Date.now(), seen = new Set(), maxAge = 2 * 60 * 1000) {
    let names = [];
    try {
        names = fs.readdirSync(dir).filter((n) => n.endsWith('.json'));
    } catch {
        return [];
    }
    const out = [];
    for (const name of names) {
        const file = path.join(dir, name);
        let text;
        try {
            text = fs.readFileSync(file, 'utf8');
            fs.rmSync(file, { force: true });
        } catch {
            // Busy for a moment: looked at again next time.
            continue;
        }
        let raw;
        try {
            raw = JSON.parse(text);
        } catch {
            continue;
        }
        if (!raw || typeof raw !== 'object') {
            continue;
        }
        const a = {
            text: typeof raw.text === 'string' ? raw.text : '',
            window: typeof raw.window === 'string' ? raw.window : '',
            at: Number(raw.at),
            nonce: typeof raw.nonce === 'string' ? raw.nonce : '',
        };
        if (!a.text.trim() || a.text.length > 2000 || !/^[a-f0-9]{16,64}$/i.test(a.nonce) || seen.has(a.nonce)) {
            continue;
        }
        if (!Number.isFinite(a.at) || a.at < now - maxAge || a.at > now + 30_000) {
            continue;
        }
        const sig = Buffer.from(typeof raw.sig === 'string' ? raw.sig : '', 'hex');
        const want = Buffer.from(signAsk(a, secret), 'hex');
        if (sig.length !== want.length || !crypto.timingSafeEqual(sig, want)) {
            continue;
        }
        seen.add(a.nonce);
        out.push(a);
    }
    return out;
}

module.exports = { signCommand, sendCommand, sweepOld, signAsk, takeAsks };
