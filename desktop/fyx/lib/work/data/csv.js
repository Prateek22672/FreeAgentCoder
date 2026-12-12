'use strict';

/**
 * CSV and TSV as people really have them (RFC 4180 plus what Excel and Google Sheets do): quoted cells with commas,
 * quotes and line breaks inside, a byte-order mark, CRLF and LF mixed, ";" files from European/Indian-locale Excel,
 * Excel's "sep=;" first line, and tab-separated text as Excel copies it. A quote that never closes is taken as a plain
 * character instead of swallowing the rest of the file.
 */

const CANDIDATES = [',', ';', '\t', '|'];

/**
 * Rows of cells (strings) from delimited text. `literalQuotes` are offsets of quotes to read as plain characters
 * (used to recover from a quote that never closes).
 */
function parseRows(text, delimiter = ',', literalQuotes = new Set()) {
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    let wasQuoted = false;
    let openedAt = -1;
    const n = text.length;
    let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
    while (i < n) {
        const ch = text[i];
        if (quoted) {
            if (ch === '"') {
                if (text[i + 1] === '"') {
                    field += '"';
                    i += 2;
                    continue;
                }
                quoted = false;
                i++;
                continue;
            }
            if (ch === '\r') {
                field += '\n';
                i += text[i + 1] === '\n' ? 2 : 1;
                continue;
            }
            field += ch;
            i++;
            continue;
        }
        if (ch === '"' && !wasQuoted && !literalQuotes.has(i) && /^[ \t]*$/.test(field)) {
            // A quoted cell may have stray spaces before its quote ("a, "b, c"").
            field = '';
            quoted = true;
            wasQuoted = true;
            openedAt = i;
            i++;
            continue;
        }
        if (ch === delimiter) {
            row.push(field);
            field = '';
            wasQuoted = false;
            i++;
            continue;
        }
        if (ch === '\r' || ch === '\n') {
            row.push(field);
            rows.push(row);
            row = [];
            field = '';
            wasQuoted = false;
            i += ch === '\r' && text[i + 1] === '\n' ? 2 : 1;
            continue;
        }
        field += ch;
        i++;
    }
    if (quoted) {
        // The quote at openedAt never closed: read it as a plain character and parse again.
        const again = new Set(literalQuotes);
        again.add(openedAt);
        if (again.size <= 50) {
            return parseRows(text, delimiter, again);
        }
    }
    if (field !== '' || row.length) {
        row.push(field);
        rows.push(row);
    }
    return rows;
}

/**
 * Which delimiter a text uses: the one that gives the most rows of one same width (2+ cells). Excel's "sep=;" first
 * line decides it outright. Returns { delimiter, skip } where skip is how many characters of directive to drop.
 */
function sniffDelimiter(text) {
    const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
    const directive = /^sep=(.)\r?\n/i.exec(body);
    if (directive) {
        return { delimiter: directive[1], skip: directive[0].length + (body === text ? 0 : 1) };
    }
    const sample = body.slice(0, 64 * 1024);
    let best = { delimiter: ',', score: -1 };
    for (const d of CANDIDATES) {
        const rows = parseRows(sample, d).filter((r) => r.some((c) => c.trim() !== ''));
        if (rows.length === 0) {
            continue;
        }
        // Drop a last row that may be cut off by the sample.
        const looked = rows.length > 2 && sample.length < body.length ? rows.slice(0, -1) : rows;
        const widths = new Map();
        for (const r of looked) {
            widths.set(r.length, (widths.get(r.length) || 0) + 1);
        }
        let modeWidth = 1;
        let modeCount = 0;
        for (const [w, c] of widths) {
            if (w > 1 && (c > modeCount || (c === modeCount && w > modeWidth))) {
                modeWidth = w;
                modeCount = c;
            }
        }
        if (modeWidth < 2) {
            continue;
        }
        // Rows at the usual width count fully; rows a little short (a title line) cost little. Cells left holding a
        // stray quote mean the quoting was read wrong with this delimiter.
        const share = modeCount / looked.length;
        let cells = 0;
        let strayQuotes = 0;
        for (const r of looked) {
            for (const c of r) {
                cells++;
                if (c.includes('"')) {
                    strayQuotes++;
                }
            }
        }
        const score = share * 10 - (cells ? (strayQuotes / cells) * 5 : 0) + Math.min(modeWidth, 20) * 0.01 + (d === '\t' ? 0.005 : 0);
        if (score > best.score) {
            best = { delimiter: d, score };
        }
    }
    return { delimiter: best.delimiter, skip: 0 };
}

/** Parses CSV/TSV text, finding the delimiter when it is not given. Returns { rows, delimiter }. */
function parseCsv(text, options = {}) {
    let src = String(text || '');
    if (src.charCodeAt(0) === 0xfeff) {
        src = src.slice(1);
    }
    let delimiter = options.delimiter;
    if (!delimiter) {
        const sniffed = sniffDelimiter(src);
        delimiter = sniffed.delimiter;
        src = src.slice(sniffed.skip);
    } else {
        const directive = /^sep=(.)\r?\n/i.exec(src);
        if (directive) {
            src = src.slice(directive[0].length);
        }
    }
    return { rows: parseRows(src, delimiter), delimiter };
}

/** A value Excel would run as a formula (=, @, or +/- straight into a function): kept as text with a leading '. */
function guardFormula(value) {
    const s = String(value);
    if (/^[=@]/.test(s) || /^[+-]\s*[A-Za-z_][\w.]*\s*\(/.test(s)) {
        return `'${s}`;
    }
    return s;
}

/**
 * CSV text from rows. Cells with the delimiter, quotes, line breaks or edge spaces are quoted. A BOM is added by default
 * so Excel reads Hindi and other non-English text correctly; lines end CRLF as RFC 4180 says.
 */
function writeCsv(rows, options = {}) {
    const delimiter = options.delimiter || ',';
    const eol = options.eol || '\r\n';
    const bom = options.bom !== false;
    const needsQuote = new RegExp(`[${delimiter === '\t' ? '\\t' : delimiter.replace(/[\\^\]-]/g, '\\$&')}"\\r\\n]|^\\s|\\s$`);
    const lines = rows.map((row) =>
        row
            .map((cell) => {
                if (cell === null || cell === undefined) {
                    return '';
                }
                let s = cell instanceof Date ? cell.toISOString().slice(0, 10) : String(cell);
                if (options.guard !== false) {
                    s = guardFormula(s);
                }
                return needsQuote.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
            })
            .join(delimiter),
    );
    return (bom ? '﻿' : '') + lines.join(eol) + (lines.length ? eol : '');
}

module.exports = { parseCsv, parseRows, sniffDelimiter, writeCsv, guardFormula };
