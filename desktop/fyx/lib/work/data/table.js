'use strict';

/**
 * Raw rows (from CSV, a copied table, a sheet) into a table: { columns, rows, notes }. Finds the header row under a
 * title line ("Candidates - Dec 2026") or a group row ("Personal details,,,Contact,,"), joins a two-row header whose
 * second row fills the first one's gaps, drops blank rows and repeated header rows, and names unnamed columns.
 */

const { isKnownHeader } = require('./headers');

const isBlank = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
const filled = (row) => row.reduce((n, v) => n + (isBlank(v) ? 0 : 1), 0);
const clean = (v) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[ \t ]+/g, ' ').replace(/ ?\n ?/g, '\n').trim() : v);

// Headings a one-column list often has (a list of items has nothing else to tell its heading from its rows).
const LIST_HEADINGS = new Set(['item', 'items', 'title', 'titles', 'task', 'tasks', 'keyword', 'keywords', 'product', 'products', 'value', 'values', 'word', 'words', 'topic', 'topics', 'companies', 'skill', 'skills', 'tag', 'tags', 'names', 'emails', 'links', 'urls', 'numbers', 'books', 'colleges', 'cities']);
const EMAIL_RE = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const NUMBERISH_RE = /^[+\-(]?[\d\s,.()₹$%/-]+$/;
const URL_RE = /^(https?:\/\/|www\.)/i;

/** A cell that reads as data rather than a heading: a number, amount, date, phone, email or link. */
function looksLikeData(v) {
    if (isBlank(v)) {
        return false;
    }
    if (typeof v === 'number' || typeof v === 'boolean') {
        return true;
    }
    const s = String(v).trim();
    return EMAIL_RE.test(s) || URL_RE.test(s) || (NUMBERISH_RE.test(s) && /\d/.test(s));
}

/** Header cells: one line, collapsed spaces; empty ones "Column N"; a repeated name gets " (2)". */
function nameColumns(cells) {
    const seen = new Map();
    return cells.map((c, i) => {
        let name = isBlank(c) ? `Column ${i + 1}` : String(c).replace(/\s+/g, ' ').trim();
        const key = name.toLowerCase();
        const count = (seen.get(key) || 0) + 1;
        seen.set(key, count);
        if (count > 1) {
            name = `${name} (${count})`;
        }
        return name;
    });
}

/**
 * @param {any[][]} raw rows of cells
 * @param {{ header?: boolean|'auto', headerRows?: number }} [options]
 * @returns {{ columns: string[], rows: any[][], notes: { title?: string, titleRows: number, blankRows: number, repeatedHeaders: number, headerless: boolean } }}
 */
function toTable(raw, options = {}) {
    const notes = { titleRows: 0, blankRows: 0, repeatedHeaders: 0, headerless: false };
    let rows = (raw || []).map((r) => (Array.isArray(r) ? r.map(clean) : [clean(r)]));
    // Trailing empty cells do not make a row wider.
    rows = rows.map((r) => {
        let end = r.length;
        while (end > 0 && isBlank(r[end - 1])) {
            end--;
        }
        return r.slice(0, end);
    });
    const nonBlank = rows.filter((r) => filled(r) > 0);
    notes.blankRows = rows.length - nonBlank.length;
    rows = nonBlank;
    if (rows.length === 0) {
        return { columns: [], rows: [], notes };
    }
    const width = Math.max(...rows.map((r) => r.length));

    let headerAt = 0;
    let header = null;
    if (options.header === false) {
        notes.headerless = true;
    } else {
        // The header: the first of the top rows that fills at least half the width (and two cells), so a title line or
        // a sparse group row above it is passed over.
        const need = Math.max(width >= 2 ? 2 : 1, Math.ceil(width * 0.5));
        headerAt = -1;
        for (let r = 0; r < Math.min(rows.length, 8); r++) {
            if (filled(rows[r]) >= need) {
                headerAt = r;
                break;
            }
        }
        if (headerAt < 0) {
            headerAt = 0;
        }
        const candidate = rows[headerAt];
        const body = rows.slice(headerAt + 1);
        if (options.header === true || isHeaderRow(candidate, body, width)) {
            header = candidate;
        } else {
            notes.headerless = true;
            // Rows above the would-be header were a title only when a header follows them.
            headerAt = 0;
        }
    }
    if (header) {
        if (headerAt > 0) {
            notes.titleRows = headerAt;
            const title = rows
                .slice(0, headerAt)
                .map((r) => r.filter((v) => !isBlank(v)).join(' '))
                .join(' - ');
            if (title) {
                notes.title = title;
            }
        }
        header = header.slice();
        while (header.length < width) {
            header.push('');
        }
        // A second header row that fills the first one's gaps (merged cells in the sheet): "Name,Contact,,City" over
        // ",Email,Phone," reads as Name, Email, Phone, City.
        const next = rows[headerAt + 1];
        if (next && isSubHeader(header, next, rows.slice(headerAt + 2))) {
            header = header.map((h, i) => (!isBlank(next[i]) ? next[i] : h));
            headerAt++;
            notes.headerRows = 2;
        }
    }
    let columns = header ? nameColumns(header) : Array.from({ length: width }, (_, i) => `Column ${i + 1}`);
    const startAt = header ? headerAt + 1 : 0;
    const headerKey = header ? header.map((h) => String(h || '').trim().toLowerCase()).join('\u0001') : null;
    const out = [];
    for (const r of rows.slice(startAt)) {
        if (headerKey && r.map((h) => String(h || '').trim().toLowerCase()).join('\u0001') === headerKey.replace(/(\u0001)+$/, '')) {
            notes.repeatedHeaders++;
            continue;
        }
        const row = r.slice();
        while (row.length < columns.length) {
            row.push('');
        }
        if (row.length > columns.length) {
            columns = columns.concat(Array.from({ length: row.length - columns.length }, (_, k) => `Column ${columns.length + k + 1}`));
        }
        out.push(row.map((v) => (v === null || v === undefined ? '' : v)));
    }
    // Pad earlier rows if a later one widened the table.
    for (const row of out) {
        while (row.length < columns.length) {
            row.push('');
        }
    }
    // A column with no heading and nothing in it is dropped.
    const keep = columns.map((c, i) => !/^Column \d+$/.test(c) || out.some((r) => !isBlank(r[i])));
    if (keep.some((k) => !k)) {
        columns = columns.filter((_, i) => keep[i]);
        for (let k = 0; k < out.length; k++) {
            out[k] = out[k].filter((_, i) => keep[i]);
        }
    }
    return { columns, rows: out, notes };
}

/** Whether a row is a header over these body rows. */
function isHeaderRow(row, body, width) {
    const cells = row.filter((v) => !isBlank(v));
    if (cells.length === 0) {
        return false;
    }
    if (cells.some(looksLikeData)) {
        return false;
    }
    if (cells.some((c) => String(c).length > 60)) {
        return false;
    }
    if (cells.some((c) => isKnownHeader(c) || LIST_HEADINGS.has(String(c).trim().toLowerCase()))) {
        return true;
    }
    const distinct = new Set(cells.map((c) => String(c).toLowerCase()));
    if (distinct.size < cells.length) {
        return false;
    }
    if (body.length === 0) {
        return width > 1;
    }
    // A column whose heading is text but whose cells are numbers, emails or dates: a header.
    for (let i = 0; i < row.length; i++) {
        if (isBlank(row[i])) {
            continue;
        }
        const values = body.map((r) => r[i]).filter((v) => !isBlank(v));
        if (values.length && values.filter(looksLikeData).length / values.length >= 0.6) {
            return true;
        }
    }
    // Everything is text: for a one-column list the first line is an item, not a heading; for a wider table assume a
    // heading (copied tables nearly always have one).
    return width > 1;
}

/** A second header row: text only, filling at least one gap of the first and with gaps of its own. */
function isSubHeader(header, next, after) {
    const gaps = header.map((h, i) => (isBlank(h) ? i : -1)).filter((i) => i >= 0);
    if (gaps.length === 0) {
        return false;
    }
    const cells = next.filter((v) => !isBlank(v));
    if (cells.length < 2 || cells.some(looksLikeData)) {
        return false;
    }
    if (!gaps.some((i) => !isBlank(next[i]))) {
        return false;
    }
    if (filled(next) >= header.length) {
        return false;
    }
    // The rows below must look different (data); a table of plain text words would be misread otherwise.
    return after.length > 0 && after.slice(0, 5).some((r) => r.some(looksLikeData) || filled(r) > cells.length);
}

module.exports = { toTable, isBlank, looksLikeData, nameColumns };
