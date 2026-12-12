'use strict';

/**
 * Reading a request with rules, no model: words with small typos ("dublicates", "exel", "spredsheet"), a little
 * Hinglish ("nikaal do", "hata do", "saaf karo", "list mein daal do"), file names and paths, and which columns of a
 * table a request mentions ("sort by experience, high to low").
 */

const nodePath = require('path');
const { normHeader, SYNONYMS, canonicalField } = require('./headers');

/** Lower-case words of a request (letters, digits, Devanagari), apostrophes dropped. */
function words(text) {
    return String(text || '')
        .toLowerCase()
        .replace(/[’']/g, '')
        .split(/[^\p{L}\p{M}\p{N}]+/u)
        .filter(Boolean);
}

/** Edit distance with swaps (Damerau), stopping early past `max`. */
function editDistance(a, b, max = 2) {
    if (Math.abs(a.length - b.length) > max) {
        return max + 1;
    }
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) {
        d[0][j] = j;
    }
    for (let i = 1; i <= a.length; i++) {
        let rowMin = Infinity;
        for (let j = 1; j <= b.length; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
            }
            rowMin = Math.min(rowMin, d[i][j]);
        }
        if (rowMin > max) {
            return max + 1;
        }
    }
    return d[a.length][b.length];
}

// Real words one letter away from a keyword: never read as a typo of it.
const NEVER_TYPO = new Set(['clear', 'short', 'member', 'members', 'cleared', 'sheet', 'shirt', 'liste', 'lost', 'least', 'merger', 'emailed', 'phoned', 'copies', 'copier', 'tables', 'cable', 'linked', 'linkedin', 'sites', 'datum', 'model', 'mode', 'totally', 'nights', 'bank', 'banks', 'band', 'meeting', 'meetings']);

/**
 * Whether a word is one of these, allowing one typo in words of 5+ letters and two in words of 9+ (the first letter
 * must be right: people rarely get that wrong, and "members" is not "numbers").
 */
function isWord(word, list) {
    for (const w of list) {
        if (word === w) {
            return true;
        }
        if (w.length >= 5 && word.length >= 4 && word[0] === w[0] && !NEVER_TYPO.has(word)) {
            const allowed = w.length >= 9 ? 2 : 1;
            if (editDistance(word, w, allowed) <= allowed) {
                return true;
            }
        }
    }
    return false;
}

/** Whether the request has any of these words (typo-tolerant) or phrases (exact, on normalised text). */
function has(text, list) {
    const ws = words(text);
    const flat = ` ${ws.join(' ')} `;
    for (const item of list) {
        if (item.includes(' ')) {
            if (flat.includes(` ${item} `)) {
                return true;
            }
        } else if (ws.some((w) => isWord(w, [item]))) {
            return true;
        }
    }
    return false;
}

const FILE_EXT = 'csv|xlsx|xlsm|tsv|xls|txt';

/** File names and paths in a request: quoted names, Windows paths, and names ending .csv / .xlsx. */
function fileNames(text) {
    const s = String(text || '');
    const out = [];
    const add = (n) => {
        const v = n.trim();
        if (v && !out.some((o) => o.toLowerCase() === v.toLowerCase())) {
            out.push(v);
        }
    };
    const spans = [];
    let m;
    const pathRe = new RegExp(String.raw`[A-Za-z]:\\[^"<>|*?\n]+?\.(?:${FILE_EXT})\b`, 'gi');
    while ((m = pathRe.exec(s))) {
        add(m[0]);
        spans.push([m.index, m.index + m[0].length]);
    }
    // Quoted names: double quotes anywhere; single quotes only standing apart (not the one in "don't" or "Rahul's").
    for (const quotedRe of [/["“”]([^"“”\n]{1,120})["“”]/g, /(?<![\p{L}\p{N}])['‘]([^'‘’\n]{1,120})['’](?![\p{L}\p{N}])/gu]) {
        while ((m = quotedRe.exec(s))) {
            if (!spans.some(([a, b]) => m.index < b && a < m.index + m[0].length)) {
                if (new RegExp(`\\.(${FILE_EXT})$`, 'i').test(m[1]) || m[1].trim().split(/\s+/).length <= 4) {
                    add(m[1]);
                    spans.push([m.index, m.index + m[0].length]);
                }
            }
        }
    }
    const bareRe = new RegExp(String.raw`[\w\-.()\u0900-\u097F]+\.(?:${FILE_EXT})\b`, 'gi');
    while ((m = bareRe.exec(s))) {
        if (!spans.some(([a, b]) => m.index < b && a < m.index + m[0].length)) {
            add(m[0]);
        }
    }
    return out;
}

/** Text without the file names in it (so "jan.csv" is not read as a column called "jan"). */
function withoutFiles(text) {
    let s = String(text || '');
    for (const f of fileNames(s)) {
        s = s.split(f).join(' ');
    }
    return s;
}

/**
 * The columns a piece of a request names, in the order it names them: a heading itself ("experience"), a word of it,
 * or a usual name for the same thing ("mobile" for "Phone no."). Returns column indexes.
 */
function columnsMentioned(phrase, columns) {
    const text = ` ${normHeader(phrase)} `;
    const hits = [];
    columns.forEach((col, i) => {
        const h = normHeader(col);
        if (!h) {
            return;
        }
        let pos = text.indexOf(` ${h} `);
        if (pos < 0) {
            const field = canonicalField(col);
            if (field && SYNONYMS[field]) {
                for (const syn of SYNONYMS[field].concat(field.replace('_', ' '))) {
                    const p = text.indexOf(` ${normHeader(syn)} `);
                    if (p >= 0 && (pos < 0 || p < pos)) {
                        pos = p;
                    }
                }
            }
        }
        if (pos < 0) {
            // A distinctive word of a longer heading ("experience" for "Total experience (yrs)").
            for (const w of h.split(' ')) {
                if (w.length >= 4 && !['total', 'name', 'number', 'date', 'current'].includes(w)) {
                    const p = text.indexOf(` ${w} `);
                    const plural = text.indexOf(` ${w}s `);
                    const q = p >= 0 ? p : plural;
                    if (q >= 0 && (pos < 0 || q < pos)) {
                        pos = q;
                    }
                }
            }
        }
        if (pos >= 0) {
            hits.push({ i, pos, len: h.length });
        }
    });
    hits.sort((a, b) => a.pos - b.pos || b.len - a.len);
    const out = [];
    const usedPos = new Set();
    for (const h of hits) {
        if (!out.includes(h.i) && !usedPos.has(h.pos)) {
            out.push(h.i);
            usedPos.add(h.pos);
        }
    }
    return out;
}

/** The text after the first of these markers ("by", "per", "group by"), or ''. */
function after(text, markers) {
    const s = ` ${String(text || '').toLowerCase()} `;
    let best = -1;
    let len = 0;
    for (const m of markers) {
        const at = s.indexOf(` ${m} `);
        if (at >= 0 && (best < 0 || at < best)) {
            best = at;
            len = m.length + 2;
        }
    }
    return best < 0 ? '' : s.slice(best + len).trim();
}

/** The folder a request names for results: Desktop, Downloads or Documents; else null. */
function folderFromText(text, ctx) {
    const s = String(text || '').toLowerCase();
    const dirs = ctx && ctx.dirs ? ctx.dirs : {};
    if (/\b(on|to|in)\s+(my\s+|the\s+)?desktop\b/.test(s) && dirs.desktop) {
        return dirs.desktop;
    }
    if (/\b(in|to)\s+(my\s+|the\s+)?downloads?\b/.test(s) && dirs.downloads) {
        return dirs.downloads;
    }
    const path = /\b(?:in|to|into)\s+([A-Za-z]:\\[^"<>|*?\n]+?)(?:\s*$|\s+(?:as|and)\b)/.exec(String(text || ''));
    if (path && !/\.\w{2,4}$/.test(path[1])) {
        return path[1].replace(/[\\. ]+$/, '');
    }
    return null;
}

/** What is on the clipboard: { text, html } (readHTML is optional; Electron's calls may be sync or async). */
async function readClipboard(ctx) {
    const cb = ctx && ctx.clipboard;
    if (!cb) {
        return { text: '', html: '' };
    }
    const text = String((await Promise.resolve(cb.readText ? cb.readText() : '')) || '');
    let html = '';
    if (typeof cb.readHTML === 'function') {
        try {
            html = String((await Promise.resolve(cb.readHTML())) || '');
        } catch {
            html = '';
        }
    }
    return { text, html };
}

/** "C:\Users\me\Documents\Fyx" said the way a person reads it: "Documents\Fyx". */
function where(path, ctx) {
    const home = ctx && ctx.home;
    const dir = nodePath.dirname(path);
    if (home && dir.toLowerCase().startsWith(home.toLowerCase())) {
        return dir.slice(home.length).replace(/^[\\/]+/, '') || dir;
    }
    return dir;
}

module.exports = { words, has, isWord, editDistance, fileNames, withoutFiles, columnsMentioned, after, folderFromText, readClipboard, where };
