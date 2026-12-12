'use strict';
/*
 * The small button on a form page (10 Dec 2026, the owner: "a small active icon or popup on this form only"). It sits at
 * the bottom left of that browser window and goes when another tab or app comes forward. It never takes the keyboard.
 * Its buttons are links to a made-up address that main.js stops and reads: no script, no bridge into the app.
 */

const { MARK_SVG } = require('./fyxmark');

const ADDRESS = 'https://chip.fyx.invalid/';
const safe = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function chipHtml({ note, items }) {
    const buttons = items.map((i, n) => `<a class="b${n ? '' : ' main'}" href="${ADDRESS}${encodeURIComponent(i.a)}" draggable="false">${safe(i.label)}</a>`).join('');
    return `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;overflow:hidden;background:transparent;user-select:none;font:600 12.5px/1 "Segoe UI Variable","Segoe UI",sans-serif}
.pill{display:inline-flex;align-items:center;gap:6px;margin:8px;padding:6px;border-radius:999px;background:#141416;box-shadow:0 4px 16px rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.14);white-space:nowrap;color:#f2f2f7}
.dot{flex:none;display:block;width:22px;height:22px;border-radius:7px;overflow:hidden;margin:0 2px}
.note{color:#a1a1aa;font-weight:500;padding:0 4px}
a{color:#f2f2f7;text-decoration:none;padding:8px 12px;border-radius:999px;background:#2c2c2e;cursor:pointer}
a:hover{background:#3a3a3c}
a.main{background:#0a84ff}
a.main:hover{background:#3a9bff}
a.x{background:transparent;color:#8e8e93;padding:8px 8px}
</style><div class="pill"><span class="dot" title="Fyx">${MARK_SVG}</span>${note ? `<span class="note">${safe(note)}</span>` : ''}${buttons}<a class="x" href="${ADDRESS}close" title="Not on this page" draggable="false">✕</a></div>`;
}

/** What was tapped, from the address of the link; undefined for any other address. */
const tapped = (url) => (String(url).startsWith(ADDRESS) ? decodeURIComponent(String(url).slice(ADDRESS.length)) : undefined);

/**
 * Where it goes: inside the window's bottom LEFT corner, and never off the screen (a maximised window's edges are).
 * 12 Dec 2026, the owner's screenshot: at the bottom right it sat on the page's own orange Submit button. Submit, Next and
 * Save are at the bottom right or the middle on most forms; the bottom left is where they are least often.
 * All in the same units (DIP).
 */
function chipPlace(window, area, size) {
    const left = Math.max(window.x, area.x);
    const bottom = Math.min(window.y + window.height, area.y + area.height);
    return { x: Math.round(left + 20), y: Math.round(bottom - size.height - 14), width: size.width, height: size.height };
}

module.exports = { chipHtml, chipPlace, tapped };
