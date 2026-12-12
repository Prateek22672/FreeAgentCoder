'use strict';

/**
 * Tables in and out of files, and where results go. Reading is free; writing is only ever prepared here as a `write`
 * change (../changes.js) for a NEW file, so the original is never touched and a taken name becomes " (2)".
 */

const nodePath = require('path');
const { parseCsv, writeCsv } = require('./csv');
const { readXlsx, writeXlsx } = require('./xlsx');
const { toTable } = require('./table');

const TABLE_EXT = /\.(csv|tsv|txt|xlsx|xlsm)$/i;

/** Bytes of a text file as a string: UTF-8 (with or without BOM), UTF-16 (Excel's "Unicode text"), else Windows-1252. */
function decodeText(buf) {
    if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
        return new TextDecoder('utf-16le').decode(buf.subarray(2));
    }
    if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
        return new TextDecoder('utf-16be').decode(buf.subarray(2));
    }
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^\uFEFF/, '');
    } catch {
        // Excel's plain "CSV" on Windows is in the ANSI code page.
        return new TextDecoder('windows-1252').decode(buf);
    }
}

/**
 * A table from a file the person named.
 * @returns {Promise<{ name: string, path: string, kind: 'csv'|'xlsx', columns: string[], rows: any[][], notes: object,
 *   sheet?: string, otherSheets?: string[], delimiter?: string }>}
 */
async function loadTable(path, ctx, options = {}) {
    const fs = ctx.fs;
    const base = nodePath.basename(path);
    if (/\.xls$/i.test(path)) {
        throw new Error(`${base} is an old Excel 97-2003 file; open it in Excel and save it as .xlsx first`);
    }
    if (/\.(numbers|ods)$/i.test(path)) {
        throw new Error(`${base} is not a CSV or Excel file; export it as .xlsx or .csv first`);
    }
    const buf = await fs.readFile(path);
    if (/\.(xlsx|xlsm)$/i.test(path)) {
        const book = readXlsx(buf);
        const visible = book.sheets.filter((s) => !s.hidden);
        let sheet = null;
        if (options.sheet) {
            const want = String(options.sheet).toLowerCase();
            sheet = book.sheets.find((s) => s.name.toLowerCase() === want) || book.sheets.find((s) => s.name.toLowerCase().includes(want));
        }
        sheet = sheet || visible.find((s) => s.rows.some((r) => r.some((v) => v !== '' && v !== null))) || book.sheets[0];
        if (!sheet) {
            throw new Error(`${base} has no sheets with cells`);
        }
        const t = toTable(sheet.rows);
        return {
            name: base,
            path,
            kind: 'xlsx',
            sheet: sheet.name,
            otherSheets: book.sheets.filter((s) => s !== sheet && s.rows.some((r) => r.length)).map((s) => s.name),
            ...t,
        };
    }
    const text = decodeText(buf);
    const parsed = parseCsv(text, /\.tsv$/i.test(path) ? { delimiter: '\t' } : {});
    return { name: base, path, kind: 'csv', delimiter: parsed.delimiter, ...toTable(parsed.rows) };
}

/** The bytes of a table saved as .xlsx, .csv, .tsv or .json (by the path's extension). */
function tableBytes(path, sheets) {
    const list = Array.isArray(sheets) ? sheets : [sheets];
    if (/\.xlsx$/i.test(path)) {
        return writeXlsx(list.map((s) => ({ name: s.name || 'Sheet1', columns: s.columns, rows: s.rows })));
    }
    const first = list[0];
    if (/\.json$/i.test(path)) {
        const objects = first.rows.map((r) => Object.fromEntries(first.columns.map((c, i) => [c, r[i] === undefined ? '' : r[i]])));
        return JSON.stringify(objects, null, 2) + '\n';
    }
    if (/\.tsv$/i.test(path)) {
        return writeCsv([first.columns, ...first.rows], { delimiter: '\t' });
    }
    return writeCsv([first.columns, ...first.rows]);
}

/** Fyx's own folder for results: Documents\Fyx. */
function fyxFolder(ctx) {
    const docs = (ctx.dirs && ctx.dirs.documents) || nodePath.join(ctx.home || '', 'Documents');
    return nodePath.join(docs, 'Fyx');
}

/** "C:\...\Candidates.xlsx" + "no duplicates" → "C:\...\Candidates - no duplicates.xlsx" (same folder, new file). */
function besideName(original, suffix, ext) {
    const { dir, name, ext: own } = nodePath.parse(original);
    return nodePath.join(dir, `${name} - ${suffix}${ext || own}`);
}

/** A file name safe on Windows: no \ / : * ? " < > |, no trailing dot or space, not too long. */
function safeFileName(s, fallback = 'Fyx') {
    const clean = String(s || '')
        .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/[. ]+$/, '');
    const short = Array.from(clean).slice(0, 80).join('').trim();
    return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(short) || !short ? fallback : short;
}

/** A date stamp for file names from ctx.now(): "2026-12-09 0812". */
function stamp(ctx) {
    const d = new Date(ctx.now ? ctx.now() : Date.now());
    const two = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}${two(d.getMinutes())}`;
}

const exists = (ctx, p) => ctx.fs.access(p).then(() => true, () => false);

/**
 * Where the files a request names are: full paths as given; bare names ("jan.csv", "shortlist") looked for in
 * Downloads, Desktop, Documents and Documents\Fyx. Returns { found: [paths], missing: [names] }.
 */
async function resolveFiles(names, ctx) {
    const found = [];
    const missing = [];
    const places = [ctx.dirs && ctx.dirs.downloads, ctx.dirs && ctx.dirs.desktop, ctx.dirs && ctx.dirs.documents, fyxFolder(ctx)].filter(Boolean);
    for (const name of names) {
        if (nodePath.isAbsolute(name)) {
            if (await exists(ctx, name)) {
                found.push(name);
            } else {
                missing.push(name);
            }
            continue;
        }
        let hit = null;
        for (const dir of places) {
            const direct = nodePath.join(dir, name);
            // A name given with its extension is taken as it is, so an old .xls or a .docx gets a plain reason later.
            if (/\.\w{2,5}$/.test(name) && (await exists(ctx, direct))) {
                hit = direct;
                break;
            }
            // Without an extension, or with different case: look through the folder.
            const list = await ctx.fs.readdir(dir).catch(() => []);
            const want = name.toLowerCase().replace(/\.(csv|xlsx|tsv|xlsm)$/i, '');
            const match = list.find((f) => TABLE_EXT.test(f) && f.toLowerCase().replace(TABLE_EXT, '') === want);
            if (match) {
                hit = nodePath.join(dir, match);
                break;
            }
        }
        if (hit) {
            found.push(hit);
        } else {
            missing.push(name);
        }
    }
    return { found, missing };
}

module.exports = { loadTable, tableBytes, fyxFolder, besideName, safeFileName, stamp, resolveFiles, decodeText, TABLE_EXT };
