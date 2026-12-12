'use strict';

/**
 * What someone copied, read as a table whatever shape it came in: a web table (HTML), JSON, a markdown table, cells
 * copied from Excel or Sheets (tab-separated), CSV, "Key: value" blocks, columns lined up with spaces, or one item a
 * line. parseCopied() says which shape it found.
 */

const { parseCsv, parseRows } = require('./csv');
const { bestHtmlTable } = require('./html');
const { toTable, isBlank } = require('./table');

/** Strips inline markdown: **bold**, _it_, `code`, [text](url) → text, ![alt](src) → alt. */
function stripInlineMarkdown(s) {
    return String(s)
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '$1')
        .replace(/`([^`]*)`/g, '$1')
        .replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, '$2')
        .replace(/(^|[^\w*])\*(?=\S)([^*\n]*?\S)\*(?!\w)/g, '$1$2')
        .replace(/(^|[^\w])_(?=\S)([^_\n]*?\S)_(?!\w)/g, '$1$2')
        .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '$1')
        .replace(/<br\s*\/?>/gi, '\n');
}

const SEPARATOR_RE = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;

function splitMarkdownRow(line) {
    let s = line.trim();
    if (s.startsWith('|')) {
        s = s.slice(1);
    }
    if (s.endsWith('|') && !s.endsWith('\\|')) {
        s = s.slice(0, -1);
    }
    const cells = [];
    let cur = '';
    for (let i = 0; i < s.length; i++) {
        if (s[i] === '\\' && s[i + 1] === '|') {
            cur += '|';
            i++;
        } else if (s[i] === '|') {
            cells.push(cur);
            cur = '';
        } else {
            cur += s[i];
        }
    }
    cells.push(cur);
    return cells.map((c) => stripInlineMarkdown(c.trim()));
}

/** A markdown table (header, |---| line, rows): raw rows, or null. */
function markdownRows(text) {
    const lines = text.split(/\r?\n/);
    for (let i = 1; i < lines.length; i++) {
        if (SEPARATOR_RE.test(lines[i]) && lines[i].includes('-') && lines[i - 1].includes('|')) {
            const header = splitMarkdownRow(lines[i - 1]);
            const sepCells = splitMarkdownRow(lines[i]).length;
            if (header.length < 2 && sepCells < 2) {
                continue;
            }
            const rows = [header];
            for (let j = i + 1; j < lines.length; j++) {
                const line = lines[j];
                if (!line.trim()) {
                    if (rows.length > 1) {
                        break;
                    }
                    continue;
                }
                if (!line.includes('|')) {
                    break;
                }
                rows.push(splitMarkdownRow(line));
            }
            return rows;
        }
    }
    return null;
}

const KEY_RE = /^\s*(?:[-*•]\s*)?([\p{L}][\p{L}\p{M}\p{N} .'’()/#&_-]{0,38}?)\s*[:：]\s*(.*)$/u;

/** One "Key: value" line, or null (a link "https://..." or a time "10:30" is not a key). */
function keyValue(line) {
    const m = KEY_RE.exec(line);
    if (!m) {
        return null;
    }
    const key = m[1].trim();
    if (/^(https?|ftp|mailto|www)$/i.test(key) || /^\/\//.test(m[2])) {
        return null;
    }
    if (key.split(/\s+/).length > 5) {
        return null;
    }
    return { key, value: m[2].trim() };
}

/**
 * "Key: value" blocks as rows: records split by blank lines or by a key coming round again. Needs most lines to be
 * key: value and at least two keys.
 */
function keyValueRows(text) {
    const lines = text.split(/\r?\n/);
    const nonEmpty = lines.filter((l) => l.trim());
    if (nonEmpty.length < 2) {
        return null;
    }
    const pairs = nonEmpty.map(keyValue);
    const hits = pairs.filter(Boolean).length;
    if (hits / nonEmpty.length < 0.6 || hits < 2) {
        return null;
    }
    const records = [];
    let record = null;
    let lastKey = null;
    const keyOrder = [];
    const canon = (k) => k.toLowerCase().replace(/\s+/g, ' ');
    const keyNames = new Map();
    for (const line of lines) {
        if (!line.trim()) {
            if (record && Object.keys(record).length) {
                records.push(record);
            }
            record = null;
            lastKey = null;
            continue;
        }
        const kv = keyValue(line);
        if (!kv) {
            // A line with no key continues the value above it (an address over two lines).
            if (record && lastKey) {
                record[lastKey] = record[lastKey] ? `${record[lastKey]}\n${line.trim()}` : line.trim();
            }
            continue;
        }
        const k = canon(kv.key);
        if (!keyNames.has(k)) {
            keyNames.set(k, kv.key);
            keyOrder.push(k);
        }
        if (!record || Object.prototype.hasOwnProperty.call(record, k)) {
            if (record && Object.keys(record).length) {
                records.push(record);
            }
            record = {};
        }
        record[k] = kv.value;
        lastKey = k;
    }
    if (record && Object.keys(record).length) {
        records.push(record);
    }
    if (keyOrder.length < 2) {
        return null;
    }
    return [keyOrder.map((k) => keyNames.get(k)), ...records.map((r) => keyOrder.map((k) => r[k] || ''))];
}

/** Flattens a JSON value into one cell's text; nested objects become "a.b" columns in jsonRows. */
function flatten(obj, prefix, out) {
    for (const [k, v] of Object.entries(obj)) {
        const key = prefix ? `${prefix}.${k}` : k;
        if (v && typeof v === 'object' && !Array.isArray(v)) {
            flatten(v, key, out);
        } else if (Array.isArray(v)) {
            out[key] = v.map((x) => (x && typeof x === 'object' ? JSON.stringify(x) : String(x))).join('; ');
        } else {
            out[key] = v === null || v === undefined ? '' : v;
        }
    }
    return out;
}

/** A JSON array (of objects or of arrays), an object holding one, or one object a line (NDJSON): raw rows, or null. */
function jsonRows(text) {
    const t = text.trim();
    let data;
    if (!/^[[{]/.test(t)) {
        return null;
    }
    try {
        data = JSON.parse(t);
    } catch {
        // NDJSON: one object per line.
        const lines = t.split(/\r?\n/).filter((l) => l.trim());
        try {
            data = lines.map((l) => JSON.parse(l));
        } catch {
            return null;
        }
    }
    if (data && !Array.isArray(data) && typeof data === 'object') {
        const arrays = Object.values(data).filter((v) => Array.isArray(v) && v.length && typeof v[0] === 'object');
        data = arrays.length === 1 ? arrays[0] : [data];
    }
    if (!Array.isArray(data) || data.length === 0) {
        return null;
    }
    if (data.every((r) => Array.isArray(r))) {
        return data.map((r) => r.map((v) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : v)));
    }
    if (!data.every((r) => r && typeof r === 'object')) {
        return [['Value'], ...data.map((v) => [v === null ? '' : v])];
    }
    const flat = data.map((r) => flatten(r, '', {}));
    const keys = [];
    const seen = new Set();
    for (const r of flat) {
        for (const k of Object.keys(r)) {
            if (!seen.has(k)) {
                seen.add(k);
                keys.push(k);
            }
        }
    }
    return [keys, ...flat.map((r) => keys.map((k) => (r[k] === undefined ? '' : r[k])))];
}

/** Columns lined up with two or more spaces (copied from a PDF or a terminal): raw rows, or null. */
function alignedRows(text) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) {
        return null;
    }
    const split = lines.map((l) => l.trim().split(/\s{2,}/));
    const counts = new Map();
    for (const s of split) {
        counts.set(s.length, (counts.get(s.length) || 0) + 1);
    }
    let mode = 0;
    let modeCount = 0;
    for (const [w, c] of counts) {
        if (w >= 2 && c > modeCount) {
            mode = w;
            modeCount = c;
        }
    }
    if (mode < 2 || modeCount / lines.length < 0.7) {
        return null;
    }
    return split;
}

/** Rows with the same width (2+) from delimited text: the share of non-blank rows at the usual width. */
function consistency(rows) {
    const nb = rows.filter((r) => r.some((c) => !isBlank(c)));
    if (nb.length === 0) {
        return 0;
    }
    const widths = new Map();
    for (const r of nb) {
        let w = r.length;
        while (w > 0 && isBlank(r[w - 1])) {
            w--;
        }
        widths.set(w, (widths.get(w) || 0) + 1);
    }
    let best = 0;
    for (const [w, c] of widths) {
        if (w >= 2) {
            best = Math.max(best, c);
        }
    }
    return best / nb.length;
}

/**
 * Reads copied content as a table.
 * @param {string} text the plain text on the clipboard
 * @param {string} [html] the HTML on the clipboard, when there is some
 * @returns {{ format: string, columns: string[], rows: any[][], notes: object } | null}
 */
function parseCopied(text, html) {
    const t = String(text || '').replace(/^﻿/, '');
    if (html && /<t[dh]\b/i.test(html)) {
        const best = bestHtmlTable(html);
        if (best && best.rows.length >= 1 && best.rows[0].length >= 1 && (best.rows.length >= 2 || best.rows[0].length >= 2)) {
            const table = toTable(best.rows, { header: best.hadHeader ? true : 'auto' });
            if (table.rows.length || table.columns.length > 1) {
                return { format: 'html', ...table };
            }
        }
    }
    if (!t.trim()) {
        return null;
    }
    const json = jsonRows(t);
    if (json) {
        return { format: 'json', ...toTable(json, { header: json[0] && json[0].every((v) => typeof v === 'string') ? true : 'auto' }) };
    }
    const md = markdownRows(t);
    if (md) {
        return { format: 'markdown', ...toTable(md, { header: true }) };
    }
    // Cells copied from Excel or Google Sheets come tab-separated.
    const lines = t.split(/\r?\n/).filter((l) => l.trim());
    if (t.includes('\t')) {
        const rows = parseRows(t, '\t');
        if (consistency(rows) >= 0.6 || lines.filter((l) => l.includes('\t')).length >= Math.ceil(lines.length * 0.6)) {
            return { format: 'tsv', ...toTable(rows) };
        }
    }
    const kv = keyValueRows(t);
    if (kv) {
        return { format: 'keyvalue', ...toTable(kv, { header: true }) };
    }
    const csv = parseCsv(t);
    if (csv.delimiter !== '\t' && consistency(csv.rows) >= 0.7 && csv.rows.some((r) => r.length >= 2)) {
        return { format: csv.delimiter === ';' ? 'csv-semicolon' : csv.delimiter === '|' ? 'csv-pipe' : 'csv', ...toTable(csv.rows) };
    }
    const aligned = alignedRows(t);
    if (aligned) {
        return { format: 'aligned', ...toTable(aligned) };
    }
    // One item a line: a list.
    const items = lines.map((l) => [stripInlineMarkdown(l.replace(/^\s*(?:[-*•◦▪●‣]|\d+[.)])\s+/, '').trim())]);
    return { format: 'lines', ...toTable(items) };
}

module.exports = { parseCopied, markdownRows, keyValueRows, keyValue, jsonRows, alignedRows, stripInlineMarkdown };
