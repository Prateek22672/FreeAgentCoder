'use strict';

/**
 * Reading Gmail and starting a message. Reading speaks IMAP to Google with the person's App Password, and only ever sends
 * the commands in this file, all of which read: EXAMINE opens the inbox read-only and BODY.PEEK leaves mail unread, so Fyx
 * cannot send, delete or change anything, whatever a mail says. Writing only opens Gmail or WhatsApp with the words filled
 * in, and the person presses Send there. What a mail says never goes to a model, and is shown as plain text.
 */

const tls = require('node:tls');
const { findDetails } = require('./mailSense');

const HOST = 'imap.gmail.com';
const PORT = 993;
const TIMEOUT = 15_000;
/** Enough of each mail for its first lines in the list, and of one mail to read it. */
const LIST_BYTES = 16_384;
const READ_BYTES = 262_144;
const MAX_URL_BODY = 6_000;

const APP_PASSWORDS_PAGE = 'https://myaccount.google.com/apppasswords';

const validAddress = (text) => /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/.test(String(text || '').trim());

/** Gmail's compose page with the words filled in. Nothing goes until the person presses Send there. */
function composeUrl({ to = '', subject = '', body = '' }, user = '') {
    const q = new URLSearchParams({ view: 'cm', fs: '1' });
    if (validAddress(user)) {
        q.set('authuser', user.trim());
    }
    if (validAddress(to)) {
        q.set('to', to.trim());
    }
    if (subject) {
        q.set('su', String(subject).slice(0, 300));
    }
    if (body) {
        q.set('body', String(body).slice(0, MAX_URL_BODY));
    }
    return `https://mail.google.com/mail/?${q}`;
}

/** WhatsApp with the words filled in: to that number, or for the person to choose who. */
function whatsappUrl({ to = '', body = '' }) {
    const digits = String(to).replace(/[^\d]/g, '');
    const q = new URLSearchParams();
    if (body) {
        q.set('text', String(body).slice(0, MAX_URL_BODY));
    }
    const query = q.toString();
    return `https://wa.me/${digits.length >= 7 && digits.length <= 15 ? digits : ''}${query ? `?${query}` : ''}`;
}

/**
 * This one mail in Gmail, in the right account. The account goes in ?authuser=, the form Google supports: in the path
 * as /u/name%40school.in/ a Workspace account got Gmail's "Temporary Error (404)" page (the owner, 14 Nov). Without
 * Gmail's own id, the mail is found by its Message-ID.
 */
function gmailLink(id, user = '', messageId = '') {
    const account = validAddress(user) ? `?authuser=${encodeURIComponent(user.trim())}` : '';
    if (/^\d+$/.test(String(id || ''))) {
        return `https://mail.google.com/mail/${account}#all/${BigInt(id).toString(16)}`;
    }
    const mid = String(messageId || '').trim().replace(/^<|>$/g, '');
    return mid ? `https://mail.google.com/mail/${account}#search/${encodeURIComponent(`rfc822msgid:${mid}`)}` : `https://mail.google.com/mail/${account}#inbox`;
}

/**
 * The address a mail card's "Open" goes to: that one message in Gmail, in the browser (6 Dec 2026). Pure. The host looks the
 * card up by its number and passes it here; only Gmail's own id (X-GM-MSGID, digits) names the exact message, so a card
 * without one gets no address (the page hides the button) rather than a guess. With the account's address the right account
 * opens (?authuser=), without it the first signed-in one (/u/0/). The answer is on https://mail.google.com/ or empty.
 */
function mailWebUrl(mail, user = '') {
    const id = String(mail?.gmailId ?? '').trim();
    if (!/^\d{1,20}$/.test(id)) {
        return '';
    }
    const account = validAddress(user) ? `?authuser=${encodeURIComponent(String(user).trim())}` : 'u/0/';
    const url = `https://mail.google.com/mail/${account}#all/${BigInt(id).toString(16)}`;
    return url.startsWith('https://mail.google.com/') ? url : '';
}

/**
 * Google Calendar's "new event" page with the mail's event filled in: an hour at its time, or the whole day. Nothing is
 * saved until the person presses Save there; Fyx has no access to the calendar.
 */
function calendarUrl({ title = '', at = 0, timed = false, details = '' }, user = '') {
    const pad = (n) => String(n).padStart(2, '0');
    const day = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
    const utc = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const start = new Date(at);
    const next = new Date(at);
    next.setDate(next.getDate() + 1);
    const q = new URLSearchParams({ action: 'TEMPLATE', text: String(title).slice(0, 200), dates: timed ? `${utc(at)}/${utc(at + 60 * 60 * 1000)}` : `${day(start)}/${day(next)}` });
    if (details) {
        q.set('details', String(details).slice(0, 1500));
    }
    if (validAddress(user)) {
        q.set('authuser', user.trim());
    }
    return `https://calendar.google.com/calendar/render?${q}`;
}

/**
 * When to remind about a mail's event: an hour before a time, 9 in the morning of a day (the evening before for an exam
 * or an interview, which need getting ready), and never in the past: then in ten minutes.
 */
function remindAt({ at = 0, timed = false, kind = '' }, now = Date.now()) {
    if (!at) {
        return 0;
    }
    let when;
    if (timed) {
        when = at - 60 * 60 * 1000;
    } else {
        const d = new Date(at);
        if (kind === 'exam' || kind === 'interview') {
            d.setDate(d.getDate() - 1);
            d.setHours(19, 0, 0, 0);
        } else {
            d.setHours(9, 0, 0, 0);
        }
        when = d.getTime();
    }
    return when > now ? when : now + 10 * 60 * 1000;
}

// ---- What a mail says: headers and parts, into plain text ----
function decodeBytes(bytes, charset = 'utf-8') {
    try {
        return new TextDecoder(charset.trim().toLowerCase()).decode(bytes);
    } catch {
        return new TextDecoder().decode(bytes);
    }
}

const fromLatin = (text) => Buffer.from(text, 'latin1');

function quotedPrintable(text, inHeader = false) {
    const clean = (inHeader ? text.replace(/_/g, ' ') : text).replace(/=\r?\n/g, '');
    const out = [];
    for (let i = 0; i < clean.length; i++) {
        const hex = clean[i] === '=' ? clean.slice(i + 1, i + 3) : '';
        if (/^[0-9a-f]{2}$/i.test(hex)) {
            out.push(parseInt(hex, 16));
            i += 2;
        } else {
            out.push(clean.charCodeAt(i) & 0xff);
        }
    }
    return Buffer.from(out);
}

/** A mail cut off at the end of what was asked for may stop in the middle of a group: what is there is still read. */
function base64(text) {
    const clean = text.replace(/[^A-Za-z0-9+/]/g, '');
    return Buffer.from(clean.length % 4 === 1 ? clean.slice(0, -1) : clean, 'base64');
}

/** "=?utf-8?B?...?=" in a header, into words. Encoded words side by side join with no space. */
function decodeHeader(value) {
    return String(value || '')
        .replace(/(=\?[^?\s]+\?[bq]\?[^?\s]*\?=)\s+(?==\?)/gi, '$1')
        .replace(/=\?([^?\s]+)\?([bq])\?([^?\s]*)\?=/gi, (_m, charset, kind, text) => decodeBytes(kind.toLowerCase() === 'b' ? base64(text) : quotedPrintable(text, true), charset))
        .replace(/\s+/g, ' ')
        .trim();
}

function parseHeaders(text) {
    const headers = {};
    for (const line of text.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
        const at = line.indexOf(':');
        if (at > 0) {
            const name = line.slice(0, at).trim().toLowerCase();
            if (!(name in headers)) {
                headers[name] = line.slice(at + 1).trim();
            }
        }
    }
    return headers;
}

function headerParams(value) {
    const [main, ...rest] = String(value || '').split(';');
    const params = {};
    for (const part of rest) {
        const at = part.indexOf('=');
        if (at > 0) {
            params[part.slice(0, at).trim().toLowerCase()] = part.slice(at + 1).trim().replace(/^"|"$/g, '');
        }
    }
    return { value: main.trim().toLowerCase(), params };
}

/** "Maya Rao <maya@example.com>" into its two parts. */
function parseAddress(value) {
    const text = decodeHeader(value);
    const angle = /^(.*?)<([^<>]+)>\s*$/.exec(text);
    if (angle) {
        return { name: angle[1].trim().replace(/^"|"$/g, '').trim(), address: angle[2].trim() };
    }
    return { name: '', address: text };
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** A mail with no plain version: its words, never its page. Nothing of it runs, loads or links. */
function htmlToText(html) {
    return String(html)
        .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1\s*>/gi, ' ')
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<(br|\/p|\/div|\/tr|\/h[1-6]|\/li)\b[^>]*>/gi, '\n')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&(#\d+|#x[0-9a-f]+|\w+);/gi, (m, code) => {
            if (code[0] !== '#') {
                return ENTITIES[code.toLowerCase()] ?? m;
            }
            const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
            return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ' ';
        });
}

const tidy = (text) => String(text)
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** The readable text of a part: the first plain one, else the first page. Attachments are left out. */
function findText(raw, depth = 0) {
    const split = /\r?\n\r?\n/.exec(raw);
    const head = parseHeaders(split ? raw.slice(0, split.index) : raw);
    const body = split ? raw.slice(split.index + split[0].length) : '';
    const type = headerParams(head['content-type'] || 'text/plain');
    if (type.value.startsWith('multipart/') && type.params.boundary && depth < 8) {
        const marker = `--${type.params.boundary}`;
        const parts = body.split(marker).slice(1).filter((p) => !p.startsWith('--'));
        let page;
        for (const part of parts) {
            const found = findText(part.replace(/^\r?\n/, ''), depth + 1);
            if (found?.kind === 'plain' && found.text.trim()) {
                return found;
            }
            page = page || (found?.kind === 'html' ? found : undefined);
        }
        return page;
    }
    if (/^attachment/i.test(head['content-disposition'] || '') || !/^text\/(plain|html)/.test(type.value)) {
        return undefined;
    }
    const encoding = (head['content-transfer-encoding'] || '').trim().toLowerCase();
    const bytes = encoding === 'base64' ? base64(body) : encoding === 'quoted-printable' ? quotedPrintable(body) : fromLatin(body);
    const text = decodeBytes(bytes, type.params.charset);
    return type.value === 'text/html' ? { kind: 'html', text: htmlToText(text) } : { kind: 'plain', text };
}

/** A whole mail, as bytes held in a latin1 string, into what is shown. */
const isGroup = (head) => !!head['x-google-group-id'] || /googlegroups|\.groups\.|groups\.io/i.test(head['list-id'] || '') || /\svia\s/i.test(head.from || '');

function parseMail(raw) {
    const split = /\r?\n\r?\n/.exec(raw);
    const head = parseHeaders(split ? raw.slice(0, split.index) : raw);
    const from = parseAddress(head.from);
    return {
        from: from.name || from.address || 'Unknown',
        address: from.address,
        subject: decodeHeader(head.subject) || '(no subject)',
        messageId: (head['message-id'] || '').trim(),
        // A group's mail carries the same list headers as an advert, but a college or a team is writing to its people.
        group: isGroup(head),
        bulk: !isGroup(head) && (!!head['list-unsubscribe'] || /^(?:bulk|list)$/i.test((head.precedence || '').trim())),
        text: tidy(findText(raw)?.text || ''),
    };
}

const snippetOf = (text) => text.replace(/\s+/g, ' ').trim().slice(0, 140);

// ---- Talking to Google ----
/** One line of a server's answer: its words, and the bytes of what it carried. */
class Reader {
    constructor(socket) {
        this.buffer = Buffer.alloc(0);
        this.waiting = null;
        this.failed = null;
        socket.on('data', (data) => {
            this.buffer = Buffer.concat([this.buffer, data]);
            this.wake();
        });
        const fail = (error) => {
            this.failed = this.failed || error || new Error('closed');
            this.wake();
        };
        socket.on('error', fail);
        socket.on('close', () => fail(new Error('closed')));
    }

    wake() {
        const w = this.waiting;
        this.waiting = null;
        w?.();
    }

    async more() {
        if (this.failed) {
            throw this.failed;
        }
        await new Promise((resolve) => (this.waiting = resolve));
    }

    async line() {
        for (;;) {
            const at = this.buffer.indexOf('\r\n');
            if (at >= 0) {
                const text = this.buffer.toString('latin1', 0, at);
                this.buffer = this.buffer.subarray(at + 2);
                return text;
            }
            await this.more();
        }
    }

    async bytes(n) {
        while (this.buffer.length < n) {
            await this.more();
        }
        const text = this.buffer.toString('latin1', 0, n);
        this.buffer = this.buffer.subarray(n);
        return text;
    }

    /** An answer may run across several lines, with the bytes of a mail between them. */
    async answer() {
        let words = await this.line();
        const carried = [];
        for (let size = /\{(\d+)\}$/.exec(words); size; size = /\{(\d+)\}$/.exec(words)) {
            carried.push(await this.bytes(Number(size[1])));
            words += ` ${await this.line()}`;
        }
        return { words, carried };
    }
}

const quoted = (text) => `"${String(text).replace(/[\r\n]/g, '').replace(/(["\\])/g, '\\$1')}"`;

/** A short conversation with the inbox, opened read-only. It always hangs up. */
async function withInbox(account, run, options = {}) {
    const socket = options.connect ? options.connect() : tls.connect({ host: HOST, port: PORT, servername: HOST });
    const timer = setTimeout(() => socket.destroy(new Error('timeout')), options.timeout || TIMEOUT);
    const reader = new Reader(socket);
    let tag = 0;
    const command = async (text) => {
        const name = `f${++tag}`;
        socket.write(`${name} ${text}\r\n`);
        const answers = [];
        for (;;) {
            const a = await reader.answer();
            if (a.words.startsWith(`${name} `)) {
                return { ok: a.words.startsWith(`${name} OK`), last: a.words, answers };
            }
            answers.push(a);
        }
    };
    try {
        const hello = await reader.answer();
        if (!hello.words.startsWith('* OK')) {
            throw new Error('not answered');
        }
        const login = await command(`LOGIN ${quoted(account.user)} ${quoted(account.password)}`);
        if (!login.ok) {
            const error = new Error('login refused');
            error.code = 'login';
            throw error;
        }
        const opened = await command('EXAMINE "INBOX"');
        if (!opened.ok) {
            throw new Error('no inbox');
        }
        const exists = Number(opened.answers.map((a) => /^\* (\d+) EXISTS/i.exec(a.words)?.[1]).find(Boolean) || 0);
        const out = await run({ command, exists });
        void command('LOGOUT').catch(() => {});
        return out;
    } finally {
        clearTimeout(timer);
        setTimeout(() => socket.destroy(), 300);
    }
}

function fetched(answer) {
    const { words, carried } = answer;
    return {
        uid: Number(/\bUID (\d+)/.exec(words)?.[1] || 0),
        unread: !/\\Seen/i.test(/\bFLAGS \(([^)]*)\)/.exec(words)?.[1] || ''),
        at: Date.parse(/\bINTERNALDATE "([^"]+)"/.exec(words)?.[1] || '') || 0,
        gmailId: /\bX-GM-MSGID (\d+)/.exec(words)?.[1] || '',
        important: /\\+Important/i.test(/\bX-GM-LABELS \(([^)]*)\)/.exec(words)?.[1] || ''),
        raw: carried[0] || '',
    };
}

/** Checks the address and App Password work. */
async function checkAccount(account, options) {
    return withInbox(account, async () => true, options);
}

const LIST_FIELDS = `UID FLAGS INTERNALDATE X-GM-MSGID X-GM-LABELS BODY.PEEK[]<0.${LIST_BYTES}>`;

/** Mails as they are listed, newest first. `text` is for working out what matters: it stays in this program. */
function listed(answers) {
    return answers.filter((a) => /^\* \d+ FETCH/i.test(a.words)).map((a) => {
        const f = fetched(a);
        const mail = parseMail(f.raw);
        // A list can be looked at over a shoulder: a password in a mail's first words does not show in it.
        const { password } = findDetails(mail.text);
        const snippet = snippetOf(password ? mail.text.split(password).join('••••••••') : mail.text);
        return { uid: f.uid, unread: f.unread, important: f.important, bulk: mail.bulk, group: mail.group, at: f.at, gmailId: f.gmailId, from: mail.from, address: mail.address, subject: mail.subject, snippet, text: mail.text.slice(0, 4000) };
    }).reverse();
}

/** The latest mail in the inbox: who, about what, and its first words. */
async function listMail(account, { limit = 8, ...options } = {}) {
    return withInbox(account, async ({ command, exists }) => {
        if (!exists) {
            return [];
        }
        const range = `${Math.max(1, exists - limit + 1)}:${exists}`;
        const out = await command(`FETCH ${range} (${LIST_FIELDS})`);
        const mails = listed(out.answers);
        const tabs = await gmailTabs(command, range);
        return mails.map((mail) => ({ ...mail, tab: tabs.get(mail.uid) || '' }));
    }, options);
}

/**
 * Which of Gmail's tabs each mail is in, as Gmail itself sorted them: its own judgement, for nothing. An account without
 * tabs simply finds none.
 */
async function gmailTabs(command, range) {
    const tabs = new Map();
    for (const tab of ['promotions', 'social', 'forums']) {
        const found = await command(`UID SEARCH ${range} X-GM-RAW ${quoted(`category:${tab}`)}`).catch(() => null);
        const line = found?.answers.find((a) => /^\* SEARCH/i.test(a.words));
        for (const uid of line?.words.match(/\d+/g) || []) {
            tabs.set(Number(uid), tab);
        }
    }
    return tabs;
}

/** Mail holding any of these words, newest first, searched by Gmail. Reading only. */
async function searchMail(account, words, { limit = 8, ...options } = {}) {
    const clean = [...new Set((Array.isArray(words) ? words : [words]).map((w) => String(w).replace(/[^\p{L}\p{N}.@_-]/gu, '')).filter((w) => w.length > 1))].slice(0, 6);
    if (!clean.length) {
        return [];
    }
    return withInbox(account, async ({ command }) => {
        const found = await command(`UID SEARCH X-GM-RAW ${quoted(`{${clean.join(' ')}}`)}`);
        const line = found.answers.find((a) => /^\* SEARCH/i.test(a.words));
        const uids = (line?.words.match(/\d+/g) || []).slice(-limit);
        if (!uids.length) {
            return [];
        }
        const out = await command(`UID FETCH ${uids.join(',')} (${LIST_FIELDS})`);
        return listed(out.answers).sort((a, b) => b.at - a.at);
    }, options);
}

/** One mail, to read. */
async function readMail(account, uid, options) {
    if (!Number.isInteger(uid) || uid <= 0) {
        throw new Error('no such mail');
    }
    return withInbox(account, async ({ command }) => {
        const out = await command(`UID FETCH ${uid} (UID FLAGS INTERNALDATE X-GM-MSGID BODY.PEEK[]<0.${READ_BYTES}>)`);
        const answer = out.answers.find((a) => /^\* \d+ FETCH/i.test(a.words));
        if (!answer) {
            throw new Error('no such mail');
        }
        const f = fetched(answer);
        const mail = parseMail(f.raw);
        return { uid: f.uid, unread: f.unread, at: f.at, gmailId: f.gmailId, from: mail.from, address: mail.address, subject: mail.subject, text: mail.text, details: findDetails(mail.text), cut: f.raw.length >= READ_BYTES };
    }, options);
}

/** What went wrong, in words for the person. No password or mail is ever in it. */
function mailProblem(error) {
    if (error?.code === 'login') {
        return 'Google said no. It needs an App Password (16 letters), not your normal password, and 2-Step Verification has to be on.';
    }
    return 'Could not reach Gmail just now. Check your connection and try again.';
}

module.exports = { HOST, PORT, APP_PASSWORDS_PAGE, validAddress, composeUrl, whatsappUrl, gmailLink, mailWebUrl, calendarUrl, remindAt, decodeHeader, parseAddress, htmlToText, parseMail, checkAccount, listMail, searchMail, readMail, mailProblem };
