'use strict';
/*
 * The writing dot (12 Dec 2026, the owner: "remove the write a WhatsApp message card ... instead on any chatting app keep a
 * small popup, a small dot, that can rewrite and ask GPT, Claude, anything from there").
 *
 * A small round Fyx mark sits inside the message box of a chat app (WhatsApp, Telegram, Slack, Discord, Teams, Messenger,
 * Signal, LinkedIn or Instagram messages, Google Chat), only while that box has the keyboard. Pressed, it opens a small menu:
 * Fix spelling (on this computer, no AI), Rewrite and Shorter (the free model, only the words in the box, only on that press),
 * and ChatGPT or Claude with the request written for them. A result is shown first; it goes into the box only on Replace, and
 * Undo puts the person's own words back. It never sends: the person presses Send in the app.
 *
 * Like the form button (formchip.js) it is a window of its own that never takes the keyboard, and its buttons are links to a
 * made-up address main.js stops and reads: no script, no bridge into the app.
 */

const { MARK_SVG } = require('./fyxmark');

const ADDRESS = 'https://dot.fyx.invalid/';
const safe = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Chat apps by the words on their window (an app's own window, or a browser tab's title). */
const CHAT_APPS = [
    ['WhatsApp', /\bwhatsapp\b/i],
    ['Telegram', /\btelegram\b/i],
    ['Slack', /(^|[|·-]\s*)slack\b|\bslack\s*$/i],
    ['Discord', /\bdiscord\s*$|\| discord\b|- discord\b/i],
    ['Teams', /\bmicrosoft teams\b|\|\s*teams\s*$/i],
    ['Messenger', /\bmessenger\b/i],
    ['Signal', /^signal\b/i],
    ['LinkedIn', /\bmessaging\s*\|\s*linkedin\b/i],
    ['Instagram', /\binstagram\b.*\b(direct|chats|messages)\b|\b(direct|chats)\b.*\binstagram\b/i],
    ['Google Chat', /\bgoogle chat\b|^chat\s*-\s*google\b/i],
    ['Skype', /\bskype\b/i],
];

/** The chat app in front, by its window's words; '' when it is not one. */
function chatAppOf(title) {
    const t = String(title || '');
    if (!t || /^fyx\b/i.test(t)) {
        return '';
    }
    for (const [name, re] of CHAT_APPS) {
        if (re.test(t)) {
            return name;
        }
    }
    return '';
}

/**
 * Whether the box with the keyboard is the one to write a message in: one can type in it, it is not a password or a search
 * box, and it sits in the lower part of the window (a chat's box is at the bottom; its search and the browser's address bar are
 * at the top). All in screen pixels: `box` [left, top, width, height], `win` { x, y, width, height }.
 */
function isMessageBox(focus, win) {
    if (!focus || !focus.found || !focus.editable || focus.pw || !Array.isArray(focus.r) || !win) {
        return false;
    }
    const [x, y, w, h] = focus.r;
    if (w < 120 || h < 14 || h > 420) {
        return false;
    }
    if (/\b(search|find|filter|url|address)\b/i.test(String(focus.name || ''))) {
        return false;
    }
    const middle = y + h / 2;
    const inside = x >= win.x - 4 && x + w <= win.x + win.width + 4 && y >= win.y - 4 && y + h <= win.y + win.height + 4;
    return inside && middle > win.y + win.height * 0.45;
}

/**
 * The dot's size, and the menu's width. 18 px, 40% smaller than the 30 px it was (12 Dec 2026, the owner, on a WhatsApp message
 * box: it was "so big" beside the app's own 20 px icons). The window is a little larger than the tile, for its shadow.
 */
const DOT = 18;
const MENU_W = 300;

/**
 * Where the dot goes: inside the box at its right end, by the last line (a long message grows the box upwards), in DIP.
 * Where the menu goes: above the box, its right edge at the dot, kept on the screen.
 */
function dotPlace(box, area, size, open) {
    const right = Math.min(box.x + box.width, area.x + area.width);
    if (!open) {
        const y = box.height > 56 ? box.y + box.height - size.height - 4 : box.y + (box.height - size.height) / 2;
        return { x: Math.round(right - size.width - 4), y: Math.round(y), width: size.width, height: size.height };
    }
    const x = Math.max(area.x + 4, Math.min(right - size.width, area.x + area.width - size.width - 4));
    const above = box.y - size.height - 6;
    const y = above >= area.y + 4 ? above : Math.min(box.y + box.height + 6, area.y + area.height - size.height - 4);
    return { x: Math.round(x), y: Math.round(y), width: size.width, height: size.height };
}

const STYLE = `html,body{margin:0;overflow:hidden;background:transparent;user-select:none;font:500 13px/1.35 "Segoe UI Variable","Segoe UI",system-ui,sans-serif;color:#f2f2f7}
a{color:inherit;text-decoration:none;cursor:pointer}
.dot{position:fixed;inset:3px;display:block;border-radius:5px;overflow:hidden;opacity:.95;box-shadow:0 1px 3px rgba(0,0,0,.4),0 0 0 .5px rgba(0,0,0,.18);transition:transform .14s ease,opacity .14s ease}
.dot:hover{transform:scale(1.14);opacity:1}
.card{margin:6px;padding:10px;border-radius:16px;background:#1c1c1e;border:1px solid rgba(255,255,255,.12);box-shadow:0 10px 32px rgba(0,0,0,.45)}
.top{display:flex;align-items:center;gap:8px;margin:0 0 8px}
.mk{flex:none;display:block;width:20px;height:20px;border-radius:6px;overflow:hidden}
.top span{flex:1;font-weight:600;color:#ebebf5}
.x{flex:none;width:24px;height:24px;display:grid;place-items:center;border-radius:50%;color:#8e8e93}.x:hover{background:#2c2c2e;color:#fff}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.b{display:flex;align-items:center;justify-content:center;gap:5px;min-height:34px;padding:0 10px;border-radius:10px;background:#2c2c2e;font-weight:600;white-space:nowrap}
.b:hover{background:#3a3a3c}.b.main{background:#0a84ff;color:#fff}.b.main:hover{background:#3a9bff}
.b small{font-weight:500;color:#8e8e93}
.note{margin:0 2px 8px;color:#aeaeb2;font-size:12px}
.text{max-height:126px;overflow:auto;margin:0 0 10px;padding:9px 10px;border-radius:10px;background:#2c2c2e;color:#fff;white-space:pre-wrap;word-break:break-word;user-select:text;font-size:13px}
.row{display:flex;gap:6px}.row .b{flex:1}
.foot{display:flex;justify-content:space-between;margin:8px 2px 0;font-size:11.5px;color:#8e8e93}.foot a:hover{color:#fff}`;

/**
 * The page for a state of the dot:
 *   { view: 'dot' }
 *   { view: 'menu', app, note? }
 *   { view: 'busy', note }
 *   { view: 'result', text, note }          what would go in the box: Replace, Copy, Back
 *   { view: 'done', note, undo }            it went in: Undo while it can
 */
function dotHtml(s) {
    const link = (a, label, cls = 'b') => `<a class="${cls}" href="${ADDRESS}${encodeURIComponent(a)}" draggable="false">${label}</a>`;
    const head = (title) => `<div class="top"><i class="mk">${MARK_SVG}</i><span>${safe(title)}</span>${link('close', '&#x2715;', 'x')}</div>`;
    if (!s || s.view === 'dot') {
        return `<!doctype html><meta charset="utf-8"><style>${STYLE}</style><a class="dot" href="${ADDRESS}open" title="Fyx: fix, rewrite, or ask ChatGPT or Claude" draggable="false">${MARK_SVG}</a>`;
    }
    let body = '';
    if (s.view === 'menu') {
        body = `${head('Help with this message')}${s.note ? `<p class="note">${safe(s.note)}</p>` : ''}<div class="grid">${link('fix', 'Fix spelling')}${link('rewrite', 'Rewrite')}${link('shorter', 'Shorter')}${link('polite', 'More polite')}${link('chatgpt', 'ChatGPT <small>&#x2197;</small>')}${link('claude', 'Claude <small>&#x2197;</small>')}</div>
            <div class="foot"><span>Fix spelling stays on this PC</span>${link('hide', `Not in ${safe(s.app || 'this app')}`, '')}</div>`;
    } else if (s.view === 'busy') {
        body = `${head('Working on it')}<p class="note">${safe(s.note || 'One moment…')}</p>`;
    } else if (s.view === 'result') {
        body = `${head('Here it is')}<div class="text">${safe(s.text)}</div>${s.note ? `<p class="note">${safe(s.note)}</p>` : ''}<div class="row">${link('replace', 'Replace in the box', 'b main')}${link('copy', 'Copy')}${link('back', 'Back')}</div>`;
    } else if (s.view === 'done') {
        body = `${head(s.note || 'Done')}<div class="row">${s.undo ? link('undo', 'Undo') : ''}${link('close', 'Close')}</div>`;
    }
    return `<!doctype html><meta charset="utf-8"><style>${STYLE}</style><div class="card">${body}</div>`;
}

/** What was tapped, from the address of the link; undefined for any other address. */
const dotTapped = (url) => (String(url).startsWith(ADDRESS) ? decodeURIComponent(String(url).slice(ADDRESS.length)) : undefined);

/** The request for ChatGPT or Claude: the message and what to do with it, and only the new message back, ready to paste. */
function chatPrompt(text, how = 'rewrite') {
    const ask = {
        rewrite: 'Rewrite this chat message so it reads clearly and naturally, in the same language and tone',
        shorter: 'Make this chat message shorter, keeping what it says',
        polite: 'Make this chat message more polite and warm, keeping what it says',
    }[how] || 'Rewrite this chat message so it reads clearly and naturally';
    return `${ask}. Keep every name, number, date and link exactly as they are. Reply with only the new message, nothing before or after it, so I can paste it.\n\nMessage:\n${String(text || '').trim()}`;
}

module.exports = { chatAppOf, isMessageBox, dotPlace, dotHtml, dotTapped, chatPrompt, DOT, MENU_W, ADDRESS };
