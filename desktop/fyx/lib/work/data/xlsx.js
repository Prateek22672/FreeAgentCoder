'use strict';

/**
 * Excel workbooks (.xlsx) read and written with no package: an .xlsx is a zip (../zip.js) of XML parts.
 *
 * Reading follows what Excel itself writes: shared strings (rich text runs, phonetic runs left out, _x000D_ escapes),
 * inline strings, numbers, booleans, errors, formula results, sparse rows and cells (an empty cell is simply absent),
 * cells without an "r" reference, dates kept as serial numbers with a date style (built-in ids and custom codes, the
 * 1900 leap-year bug, the 1904 system), several sheets (hidden ones marked), and parts found through the relationship
 * files rather than assumed paths.
 *
 * Writing makes the smallest workbook Excel opens without a repair prompt: [Content_Types].xml, _rels/.rels,
 * xl/workbook.xml, xl/_rels/workbook.xml.rels, xl/styles.xml (a bold header style and a date style), xl/sharedStrings.xml
 * and one xl/worksheets/sheetN.xml per sheet, with the header row frozen and columns sized to their text.
 */

const { listZip, readZipEntry, writeZip } = require('../zip');
const { parseXml, kids, kid, textOf, attr, escapeXml } = require('./xml');

const NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const NS_CT = 'http://schemas.openxmlformats.org/package/2006/content-types';
const REL_DOC = `${NS_REL}/officeDocument`;
const REL_SHEET = `${NS_REL}/worksheet`;
const REL_STYLES = `${NS_REL}/styles`;
const REL_STRINGS = `${NS_REL}/sharedStrings`;
const CT = {
    rels: 'application/vnd.openxmlformats-package.relationships+xml',
    xml: 'application/xml',
    workbook: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml',
    sheet: 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml',
    styles: 'application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml',
    strings: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml',
};

// ---------- cell references ----------

/** "A" → 0, "AA" → 26. */
function colIndex(letters) {
    let n = 0;
    for (const ch of letters.toUpperCase()) {
        n = n * 26 + (ch.charCodeAt(0) - 64);
    }
    return n - 1;
}

/** 0 → "A", 26 → "AA". */
function colLetters(index) {
    let n = index + 1;
    let s = '';
    while (n > 0) {
        const r = (n - 1) % 26;
        s = String.fromCharCode(65 + r) + s;
        n = Math.floor((n - 1) / 26);
    }
    return s;
}

function parseRef(ref) {
    const m = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(ref || '');
    return m ? { col: colIndex(m[1]), row: parseInt(m[2], 10) - 1 } : null;
}

// ---------- dates ----------

const DATE_IDS = new Set([14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 34, 35, 36, 50, 51, 52, 53, 54, 57, 58]);
const TIME_IDS = new Set([18, 19, 20, 21, 32, 33, 45, 46, 47, 55, 56]);
const DATETIME_IDS = new Set([22]);

/** What a number format shows: 'date', 'datetime', 'time', or null for a plain number. */
function formatKind(numFmtId, code) {
    if (DATETIME_IDS.has(numFmtId)) {
        return 'datetime';
    }
    if (code === undefined) {
        return DATE_IDS.has(numFmtId) ? 'date' : TIME_IDS.has(numFmtId) ? 'time' : null;
    }
    // Quoted text, escaped characters, padding and fill characters say nothing about dates.
    let s = String(code).replace(/"[^"]*"/g, '').replace(/\\./g, '').replace(/[_*]./g, '');
    // Only the first section (positive numbers) matters.
    s = s.split(';')[0];
    if (/\[(h+|m+|s+)\]/i.test(s)) {
        return 'time';
    }
    s = s.replace(/\[[^\]]*\]/g, '').replace(/General/gi, '');
    const hasDate = /[dy]/i.test(s) || (/m/i.test(s) && !/[hs]/i.test(s) && /[\/\-.]/.test(s) && !/[0#?]/.test(s));
    const hasTime = /[hs]/i.test(s) || /AM\/PM|A\/P/i.test(s);
    if (hasDate && hasTime) {
        return 'datetime';
    }
    if (hasDate) {
        return 'date';
    }
    if (hasTime && !/[0#?]/.test(s)) {
        return 'time';
    }
    return null;
}

const two = (n) => String(n).padStart(2, '0');

/** An Excel serial date as "2026-12-09", "2026-12-09 14:30" or "14:30". */
function serialToText(serial, kind, date1904) {
    if (!Number.isFinite(serial)) {
        return String(serial);
    }
    let days = Math.floor(serial);
    let seconds = Math.round((serial - days) * 86400);
    if (seconds >= 86400) {
        days += 1;
        seconds -= 86400;
    }
    const hh = Math.floor(seconds / 3600);
    const mm = Math.floor((seconds % 3600) / 60);
    const ss = seconds % 60;
    const time = `${two(hh)}:${two(mm)}${ss ? `:${two(ss)}` : ''}`;
    if (kind === 'time') {
        // [h]:mm can run past a day.
        return serial >= 1 ? `${two(Math.floor(serial * 24))}:${two(mm)}${ss ? `:${two(ss)}` : ''}` : time;
    }
    let ms;
    if (date1904) {
        ms = Date.UTC(1904, 0, 1) + days * 86400000;
    } else if (days === 60) {
        // Excel's 29 Feb 1900 does not exist (the Lotus 1-2-3 bug Excel kept).
        return kind === 'datetime' ? `1900-02-29 ${time}` : '1900-02-29';
    } else if (days < 60) {
        ms = Date.UTC(1899, 11, 31) + days * 86400000;
    } else {
        ms = Date.UTC(1899, 11, 30) + days * 86400000;
    }
    const d = new Date(ms);
    const date = `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`;
    return kind === 'datetime' ? `${date} ${time}` : date;
}

/** A JS Date (or "2026-12-09") as an Excel serial number (1900 system). */
function dateToSerial(value) {
    let ms;
    if (value instanceof Date) {
        ms = Date.UTC(value.getFullYear(), value.getMonth(), value.getDate(), value.getHours(), value.getMinutes(), value.getSeconds());
    } else {
        const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(String(value));
        if (!m) {
            return NaN;
        }
        ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    }
    const serial = (ms - Date.UTC(1899, 11, 30)) / 86400000;
    return serial < 61 ? serial - 1 : serial;
}

// ---------- reading ----------

/** "_x000D_" → "\r" (Excel's escape for characters XML cannot hold); "_x005F_" escapes a literal "_". */
const unescapeX = (s) => (s.indexOf('_x') < 0 ? s : s.replace(/_x([0-9A-Fa-f]{4})_/g, (m, h) => String.fromCharCode(parseInt(h, 16))));

function resolvePart(base, target) {
    if (target.startsWith('/')) {
        return target.slice(1);
    }
    const parts = base.split('/').slice(0, -1);
    for (const p of target.split('/')) {
        if (p === '..') {
            parts.pop();
        } else if (p !== '.' && p !== '') {
            parts.push(p);
        }
    }
    return parts.join('/');
}

function relsOf(buffer, entries, part) {
    const at = part.lastIndexOf('/');
    const relsPath = `${part.slice(0, at + 1)}_rels/${part.slice(at + 1)}.rels`;
    const raw = readZipEntry(buffer, relsPath, entries);
    if (!raw) {
        return [];
    }
    return kids(parseXml(raw.toString('utf8'), { strict: false }), 'Relationship').map((r) => ({
        id: r.attrs.Id,
        type: r.attrs.Type || '',
        target: r.attrs.TargetMode === 'External' ? null : resolvePart(part, r.attrs.Target || ''),
    }));
}

/** The text of a shared or inline string item: its <t>, or its rich-text runs; phonetic guides (<rPh>) left out. */
function stringItem(node) {
    let out = '';
    for (const c of kids(node)) {
        if (c.local === 't') {
            out += textOf(c);
        } else if (c.local === 'r') {
            for (const t of kids(c, 't')) {
                out += textOf(t);
            }
        }
    }
    return unescapeX(out);
}

/**
 * Reads a workbook.
 * @param {Buffer} buffer
 * @returns {{ sheets: { name: string, hidden: boolean, rows: (string|number|boolean)[][] }[], date1904: boolean }}
 */
function readXlsx(buffer) {
    let entries;
    try {
        entries = listZip(buffer);
    } catch (error) {
        if (buffer.length >= 8 && buffer.readUInt32LE(0) === 0xe011cfd0) {
            throw new Error('this is an old .xls (Excel 97-2003) or a password-protected file; save it as .xlsx first');
        }
        throw error;
    }
    const read = (p) => {
        const raw = readZipEntry(buffer, p, entries);
        return raw ? raw.toString('utf8') : undefined;
    };
    const rootRels = relsOf(buffer, entries, '');
    const docRel = rootRels.find((r) => r.type === REL_DOC || r.type.endsWith('/officeDocument'));
    const workbookPath = docRel && docRel.target ? docRel.target : 'xl/workbook.xml';
    const workbookXml = read(workbookPath);
    if (!workbookXml) {
        if (entries.some((e) => /^word\//.test(e.name))) {
            throw new Error('this is a Word document, not a spreadsheet');
        }
        throw new Error('this file has no workbook inside (not an Excel .xlsx)');
    }
    const workbook = parseXml(workbookXml, { strict: false });
    const pr = kid(workbook, 'workbookPr');
    const date1904 = !!pr && /^(1|true)$/i.test(pr.attrs.date1904 || '');
    const rels = relsOf(buffer, entries, workbookPath);
    const byId = new Map(rels.map((r) => [r.id, r]));

    const strings = [];
    const stringsRel = rels.find((r) => r.type === REL_STRINGS || r.type.endsWith('/sharedStrings'));
    const stringsXml = read(stringsRel ? stringsRel.target : 'xl/sharedStrings.xml');
    if (stringsXml) {
        for (const si of kids(parseXml(stringsXml, { strict: false }), 'si')) {
            strings.push(stringItem(si));
        }
    }

    // Each cell style's number format, as 'date' / 'datetime' / 'time' / null.
    const styleKinds = [];
    const stylesRel = rels.find((r) => r.type === REL_STYLES || r.type.endsWith('/styles'));
    const stylesXml = read(stylesRel ? stylesRel.target : 'xl/styles.xml');
    if (stylesXml) {
        const styles = parseXml(stylesXml, { strict: false });
        const custom = new Map();
        for (const f of kids(kid(styles, 'numFmts'), 'numFmt')) {
            custom.set(parseInt(f.attrs.numFmtId, 10), f.attrs.formatCode || '');
        }
        for (const xf of kids(kid(styles, 'cellXfs'), 'xf')) {
            const id = parseInt(xf.attrs.numFmtId || '0', 10);
            styleKinds.push(formatKind(id, custom.get(id)));
        }
    }

    const sheets = [];
    for (const sheet of kids(kid(workbook, 'sheets'), 'sheet')) {
        const rel = byId.get(attr(sheet, 'id'));
        if (!rel || !rel.target || !/worksheet/.test(rel.type)) {
            continue; // chart sheets and dialog sheets hold no cells
        }
        const xml = read(rel.target);
        if (!xml) {
            continue;
        }
        sheets.push({
            name: sheet.attrs.name || `Sheet${sheets.length + 1}`,
            hidden: /hidden/i.test(sheet.attrs.state || ''),
            rows: readSheet(xml, strings, styleKinds, date1904),
        });
    }
    return { sheets, date1904 };
}

function readSheet(xml, strings, styleKinds, date1904) {
    const ws = parseXml(xml, { strict: false });
    const data = kid(ws, 'sheetData');
    const rows = [];
    let rowAt = -1;
    for (const row of kids(data, 'row')) {
        rowAt = row.attrs.r ? parseInt(row.attrs.r, 10) - 1 : rowAt + 1;
        const cells = [];
        let colAt = -1;
        for (const c of kids(row, 'c')) {
            const ref = parseRef(c.attrs.r);
            colAt = ref ? ref.col : colAt + 1;
            const value = cellValue(c, strings, styleKinds, date1904);
            if (value === null) {
                continue;
            }
            while (cells.length < colAt) {
                cells.push('');
            }
            cells[colAt] = value;
        }
        rows[rowAt] = cells;
    }
    for (let i = 0; i < rows.length; i++) {
        if (!rows[i]) {
            rows[i] = [];
        }
    }
    return rows;
}

function cellValue(c, strings, styleKinds, date1904) {
    const type = c.attrs.t || 'n';
    const v = kid(c, 'v');
    const raw = v ? textOf(v) : null;
    switch (type) {
        case 's': {
            const s = strings[parseInt(raw, 10)];
            return s === undefined ? null : s;
        }
        case 'inlineStr': {
            const is = kid(c, 'is');
            return is ? stringItem(is) : raw === null ? null : unescapeX(raw);
        }
        case 'str':
            return raw === null ? null : unescapeX(raw);
        case 'b':
            return raw === null ? null : raw.trim() === '1' || /^true$/i.test(raw.trim());
        case 'e':
            return raw;
        case 'd':
            return raw === null ? null : raw.replace('T', ' ').replace(/(:\d{2})\.\d+Z?$|Z$/, '$1').replace(/ 00:00(:00)?$/, '');
        default: {
            if (raw === null || raw.trim() === '') {
                return null;
            }
            const num = Number(raw);
            if (!Number.isFinite(num)) {
                return raw;
            }
            const kind = styleKinds[parseInt(c.attrs.s || '0', 10)] || null;
            if (kind) {
                return serialToText(num, kind, date1904);
            }
            // What Excel shows: 15 significant digits, without float noise (0.1+0.2 stored as 0.30000000000000004).
            return Number(num.toPrecision(15));
        }
    }
}

// ---------- writing ----------

const BAD_SHEET_CHARS = /[\\/?*[\]:]/g;

/** A sheet name Excel accepts: no \ / ? * [ ] :, not quoted at the ends, at most 31 characters, unique, not "History". */
function sheetName(name, used) {
    let s = String(name || 'Sheet').replace(BAD_SHEET_CHARS, ' ').replace(/^'+|'+$/g, '').replace(/\s+/g, ' ').trim() || 'Sheet';
    if (s.toLowerCase() === 'history') {
        s = 'History list';
    }
    s = Array.from(s).slice(0, 31).join('');
    let candidate = s;
    for (let n = 2; used.has(candidate.toLowerCase()); n++) {
        const tail = ` (${n})`;
        candidate = Array.from(s).slice(0, 31 - tail.length).join('') + tail;
    }
    used.add(candidate.toLowerCase());
    return candidate;
}

/** Text escaped for a cell: XML escapes, plus Excel's _xHHHH_ for control characters and a literal "_x0000_". */
function cellText(s) {
    const str = String(s)
        .replace(/_x[0-9A-Fa-f]{4}_/g, (m) => `_x005F${m}`)
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, (ch) => `_x${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}_`);
    return escapeXml(Array.from(str).length > 32767 ? Array.from(str).slice(0, 32767).join('') : str);
}

const STYLES_XML =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' +
    `<styleSheet xmlns="${NS_MAIN}">` +
    '<numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/><numFmt numFmtId="165" formatCode="yyyy\\-mm\\-dd\\ hh:mm"/></numFmts>' +
    '<fonts count="2">' +
    '<font><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font>' +
    '<font><b/><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font>' +
    '</fonts>' +
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="4">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '</cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
    '<dxfs count="0"/><tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/>' +
    '</styleSheet>';

const STYLE = { normal: 0, header: 1, date: 2, datetime: 3 };
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/;

/** Display width of text in Excel's character units (wide scripts count more). */
function textWidth(s) {
    let w = 0;
    for (const ch of String(s).split('\n').reduce((a, b) => (b.length > a.length ? b : a), '')) {
        const code = ch.codePointAt(0);
        w += code > 0x2e80 ? 2 : code >= 0x0900 && code <= 0x0dff ? 1.2 : 1;
    }
    return w;
}

/**
 * Writes a workbook.
 * @param {{ name: string, columns?: string[], rows: any[][] }[]} sheets each sheet's rows; with `columns` they become a
 *   bold, frozen first row. Values: strings, numbers, booleans, Date objects; "YYYY-MM-DD" strings stay text unless
 *   `options.isoDates` turns them into real dates.
 * @param {{ isoDates?: boolean }} [options]
 * @returns {Buffer}
 */
function writeXlsx(sheets, options = {}) {
    if (!Array.isArray(sheets) || sheets.length === 0) {
        throw new Error('a workbook needs at least one sheet');
    }
    const strings = [];
    const stringIndex = new Map();
    let stringCount = 0;
    const share = (s) => {
        stringCount++;
        let at = stringIndex.get(s);
        if (at === undefined) {
            at = strings.length;
            strings.push(s);
            stringIndex.set(s, at);
        }
        return at;
    };
    const used = new Set();
    const parts = [];
    sheets.forEach((sheet, si) => {
        const name = sheetName(sheet.name || `Sheet${si + 1}`, used);
        const all = [];
        const hasHeader = Array.isArray(sheet.columns) && sheet.columns.length > 0;
        if (hasHeader) {
            all.push(sheet.columns);
        }
        for (const r of sheet.rows || []) {
            all.push(r);
        }
        if (all.length > 1048576) {
            throw new Error(`the sheet "${name}" has more rows than Excel allows (1,048,576)`);
        }
        let maxCol = 0;
        const widths = [];
        const rowsXml = [];
        all.forEach((row, ri) => {
            const cellsXml = [];
            const header = hasHeader && ri === 0;
            (row || []).forEach((value, ci) => {
                if (ci >= 16384) {
                    throw new Error(`the sheet "${name}" has more columns than Excel allows (16,384)`);
                }
                const ref = `${colLetters(ci)}${ri + 1}`;
                const s = header ? STYLE.header : STYLE.normal;
                const sAttr = s ? ` s="${s}"` : '';
                let xml = null;
                let shown = '';
                if (value === null || value === undefined || value === '') {
                    return; // sparse, as Excel writes it
                }
                if (typeof value === 'number' && Number.isFinite(value)) {
                    xml = `<c r="${ref}"${sAttr}><v>${String(value)}</v></c>`;
                    shown = String(value);
                } else if (typeof value === 'boolean') {
                    xml = `<c r="${ref}"${sAttr} t="b"><v>${value ? 1 : 0}</v></c>`;
                    shown = value ? 'TRUE' : 'FALSE';
                } else if (value instanceof Date && !Number.isNaN(value.getTime())) {
                    const hasTime = value.getHours() || value.getMinutes() || value.getSeconds();
                    xml = `<c r="${ref}" s="${hasTime ? STYLE.datetime : STYLE.date}"><v>${dateToSerial(value)}</v></c>`;
                    shown = hasTime ? '2026-12-09 00:00' : '2026-12-09';
                } else if (!header && options.isoDates && typeof value === 'string' && (ISO_DATE_RE.test(value) || ISO_DATETIME_RE.test(value)) && Number.isFinite(dateToSerial(value))) {
                    const dt = ISO_DATETIME_RE.test(value);
                    xml = `<c r="${ref}" s="${dt ? STYLE.datetime : STYLE.date}"><v>${dateToSerial(value)}</v></c>`;
                    shown = value;
                } else {
                    const text = String(value);
                    xml = `<c r="${ref}"${sAttr} t="s"><v>${share(text)}</v></c>`;
                    shown = text;
                }
                cellsXml.push(xml);
                maxCol = Math.max(maxCol, ci + 1);
                widths[ci] = Math.max(widths[ci] || 0, textWidth(shown) + (header ? 2 : 1));
            });
            if (cellsXml.length) {
                rowsXml.push(`<row r="${ri + 1}">${cellsXml.join('')}</row>`);
            }
        });
        const lastRef = `${colLetters(Math.max(maxCol, 1) - 1)}${Math.max(all.length, 1)}`;
        const cols = widths
            .map((w, i) => (w ? `<col min="${i + 1}" max="${i + 1}" width="${Math.min(60, Math.max(8.43, Math.round(w * 1.1 * 100) / 100))}" customWidth="1"/>` : ''))
            .join('');
        const freeze = hasHeader && all.length > 1
            ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>'
            : `<sheetViews><sheetView${si === 0 ? ' tabSelected="1"' : ''} workbookViewId="0"/></sheetViews>`;
        const xml =
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' +
            `<worksheet xmlns="${NS_MAIN}" xmlns:r="${NS_REL}">` +
            `<dimension ref="${maxCol ? `A1:${lastRef}` : 'A1'}"/>` +
            freeze +
            '<sheetFormatPr defaultRowHeight="15"/>' +
            (cols ? `<cols>${cols}</cols>` : '') +
            (rowsXml.length ? `<sheetData>${rowsXml.join('')}</sheetData>` : '<sheetData/>') +
            '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>' +
            '</worksheet>';
        parts.push({ name, path: `xl/worksheets/sheet${si + 1}.xml`, xml });
    });

    const sst =
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' +
        `<sst xmlns="${NS_MAIN}" count="${stringCount}" uniqueCount="${strings.length}">` +
        strings.map((s) => `<si><t${/^\s|\s$|\n/.test(s) ? ' xml:space="preserve"' : ''}>${cellText(s)}</t></si>`).join('') +
        '</sst>';
    const n = parts.length;
    const contentTypes =
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' +
        `<Types xmlns="${NS_CT}">` +
        `<Default Extension="rels" ContentType="${CT.rels}"/>` +
        `<Default Extension="xml" ContentType="${CT.xml}"/>` +
        `<Override PartName="/xl/workbook.xml" ContentType="${CT.workbook}"/>` +
        parts.map((p) => `<Override PartName="/${p.path}" ContentType="${CT.sheet}"/>`).join('') +
        `<Override PartName="/xl/styles.xml" ContentType="${CT.styles}"/>` +
        `<Override PartName="/xl/sharedStrings.xml" ContentType="${CT.strings}"/>` +
        '</Types>';
    const rootRels =
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' +
        `<Relationships xmlns="${NS_PKG_REL}"><Relationship Id="rId1" Type="${REL_DOC}" Target="xl/workbook.xml"/></Relationships>`;
    const workbookXml =
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' +
        `<workbook xmlns="${NS_MAIN}" xmlns:r="${NS_REL}">` +
        '<bookViews><workbookView xWindow="0" yWindow="0" windowWidth="16384" windowHeight="8192"/></bookViews>' +
        `<sheets>${parts.map((p, i) => `<sheet name="${escapeXml(p.name, true)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>` +
        '</workbook>';
    const workbookRels =
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' +
        `<Relationships xmlns="${NS_PKG_REL}">` +
        parts.map((p, i) => `<Relationship Id="rId${i + 1}" Type="${REL_SHEET}" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
        `<Relationship Id="rId${n + 1}" Type="${REL_STYLES}" Target="styles.xml"/>` +
        `<Relationship Id="rId${n + 2}" Type="${REL_STRINGS}" Target="sharedStrings.xml"/>` +
        '</Relationships>';
    return writeZip([
        { name: '[Content_Types].xml', data: contentTypes },
        { name: '_rels/.rels', data: rootRels },
        { name: 'xl/workbook.xml', data: workbookXml },
        { name: 'xl/_rels/workbook.xml.rels', data: workbookRels },
        ...parts.map((p) => ({ name: p.path, data: p.xml })),
        { name: 'xl/styles.xml', data: STYLES_XML },
        { name: 'xl/sharedStrings.xml', data: sst },
    ]);
}

// ---------- checking ----------

/**
 * What would make Excel refuse or "repair" a workbook: every XML part well-formed (strict), every part listed in
 * [Content_Types].xml with the right type, every relationship pointing at a part that exists, sheet names valid and
 * unique, cell references in order, shared string and style indexes in range, the styles counts right.
 * Returns the problems (empty when it is fine).
 */
function checkXlsx(buffer) {
    const problems = [];
    let entries;
    try {
        entries = listZip(buffer);
    } catch (error) {
        return [error.message];
    }
    const names = new Set(entries.map((e) => e.name));
    const docs = {};
    for (const e of entries) {
        if (/\.(xml|rels)$/i.test(e.name)) {
            try {
                docs[e.name] = parseXml(readZipEntry(buffer, e.name, entries).toString('utf8'), { strict: true });
            } catch (error) {
                problems.push(`${e.name}: ${error.message}`);
            }
        }
    }
    const types = docs['[Content_Types].xml'];
    if (!types) {
        problems.push('no [Content_Types].xml');
        return problems;
    }
    if (types.name !== 'Types' || types.attrs.xmlns !== NS_CT) {
        problems.push('[Content_Types].xml has the wrong root or namespace');
    }
    const defaults = new Map(kids(types, 'Default').map((d) => [String(d.attrs.Extension).toLowerCase(), d.attrs.ContentType]));
    const overrides = new Map(kids(types, 'Override').map((o) => [o.attrs.PartName, o.attrs.ContentType]));
    for (const [part] of overrides) {
        if (!names.has(part.replace(/^\//, ''))) {
            problems.push(`[Content_Types].xml lists ${part}, which is not in the file`);
        }
    }
    const typeOf = (part) => overrides.get(`/${part}`) || defaults.get(part.split('.').pop().toLowerCase());
    for (const name of names) {
        if (name === '[Content_Types].xml' || name.endsWith('/')) {
            continue;
        }
        if (!typeOf(name)) {
            problems.push(`${name} has no content type`);
        }
    }
    const rels = docs['_rels/.rels'];
    const docRel = rels && kids(rels, 'Relationship').find((r) => r.attrs.Type === REL_DOC);
    if (!docRel) {
        problems.push('_rels/.rels does not point at the workbook');
        return problems;
    }
    const wbPath = resolvePart('', docRel.attrs.Target);
    if (typeOf(wbPath) !== CT.workbook) {
        problems.push(`${wbPath} is not typed as a workbook`);
    }
    const wb = docs[wbPath];
    if (!wb) {
        problems.push('no workbook part');
        return problems;
    }
    if (wb.attrs.xmlns !== NS_MAIN) {
        problems.push('the workbook has the wrong namespace');
    }
    const relsPath = wbPath.replace(/([^/]+)$/, '_rels/$1.rels');
    const wbRels = docs[relsPath];
    if (!wbRels) {
        problems.push(`no ${relsPath}`);
        return problems;
    }
    const relById = new Map();
    for (const r of kids(wbRels, 'Relationship')) {
        const target = resolvePart(wbPath, r.attrs.Target);
        if (relById.has(r.attrs.Id)) {
            problems.push(`relationship id ${r.attrs.Id} twice`);
        }
        relById.set(r.attrs.Id, { type: r.attrs.Type, target });
        if (!names.has(target)) {
            problems.push(`a relationship points at ${target}, which is not in the file`);
        }
    }
    const seenNames = new Set();
    const sheetIds = new Set();
    const sheetsNode = kid(wb, 'sheets');
    if (!sheetsNode || kids(sheetsNode, 'sheet').length === 0) {
        problems.push('the workbook has no sheets');
    }
    let stringsCount = 0;
    const stringsRel = [...relById.values()].find((r) => r.type === REL_STRINGS);
    if (stringsRel) {
        const sst = docs[stringsRel.target];
        if (sst) {
            stringsCount = kids(sst, 'si').length;
            if (typeOf(stringsRel.target) !== CT.strings) {
                problems.push('sharedStrings.xml has the wrong content type');
            }
            if (sst.attrs.uniqueCount !== undefined && +sst.attrs.uniqueCount !== stringsCount) {
                problems.push('sharedStrings uniqueCount is wrong');
            }
        }
    }
    let xfCount = 1;
    const stylesRel = [...relById.values()].find((r) => r.type === REL_STYLES);
    if (stylesRel && docs[stylesRel.target]) {
        const st = docs[stylesRel.target];
        if (typeOf(stylesRel.target) !== CT.styles) {
            problems.push('styles.xml has the wrong content type');
        }
        for (const list of ['numFmts', 'fonts', 'fills', 'borders', 'cellStyleXfs', 'cellXfs', 'cellStyles']) {
            const node = kid(st, list);
            if (node && node.attrs.count !== undefined && +node.attrs.count !== kids(node).length) {
                problems.push(`styles ${list} count is ${node.attrs.count} but has ${kids(node).length}`);
            }
        }
        const fonts = kids(kid(st, 'fonts')).length;
        const xfs = kids(kid(st, 'cellXfs'), 'xf');
        xfCount = xfs.length;
        for (const xf of xfs) {
            if (+xf.attrs.fontId >= fonts) {
                problems.push('a cell style uses a font that is not there');
            }
        }
        // Element order inside styleSheet is fixed by the schema.
        const order = ['numFmts', 'fonts', 'fills', 'borders', 'cellStyleXfs', 'cellXfs', 'cellStyles', 'dxfs', 'tableStyles', 'colors', 'extLst'];
        const seen = kids(st).map((k) => order.indexOf(k.local));
        if (seen.some((v, i) => i > 0 && v < seen[i - 1])) {
            problems.push('styles.xml has its parts in the wrong order');
        }
    }
    for (const sheet of kids(sheetsNode, 'sheet')) {
        const name = sheet.attrs.name || '';
        if (!name || name.length > 31 || /[\\/?*[\]:]/.test(name) || /^'|'$/.test(name)) {
            problems.push(`a bad sheet name "${name}"`);
        }
        if (seenNames.has(name.toLowerCase())) {
            problems.push(`the sheet name "${name}" twice`);
        }
        seenNames.add(name.toLowerCase());
        if (sheetIds.has(sheet.attrs.sheetId)) {
            problems.push(`sheetId ${sheet.attrs.sheetId} twice`);
        }
        sheetIds.add(sheet.attrs.sheetId);
        const rel = relById.get(attr(sheet, 'id'));
        if (!rel) {
            problems.push(`the sheet "${name}" has no relationship`);
            continue;
        }
        if (typeOf(rel.target) !== CT.sheet) {
            problems.push(`${rel.target} is not typed as a worksheet`);
        }
        const ws = docs[rel.target];
        if (!ws) {
            continue;
        }
        const order = ['sheetPr', 'dimension', 'sheetViews', 'sheetFormatPr', 'cols', 'sheetData', 'sheetCalcPr', 'sheetProtection', 'protectedRanges', 'scenarios', 'autoFilter', 'sortState', 'dataConsolidate', 'customSheetViews', 'mergeCells', 'phoneticPr', 'conditionalFormatting', 'dataValidations', 'hyperlinks', 'printOptions', 'pageMargins', 'pageSetup', 'headerFooter'];
        const seen = kids(ws).map((k) => order.indexOf(k.local)).filter((v) => v >= 0);
        if (seen.some((v, i) => i > 0 && v < seen[i - 1])) {
            problems.push(`${rel.target} has its parts in the wrong order`);
        }
        let lastRow = 0;
        for (const row of kids(kid(ws, 'sheetData'), 'row')) {
            const r = parseInt(row.attrs.r, 10);
            if (!(r > lastRow)) {
                problems.push(`${rel.target}: row ${row.attrs.r} out of order`);
            }
            lastRow = r;
            let lastCol = -1;
            for (const c of kids(row, 'c')) {
                const ref = parseRef(c.attrs.r);
                if (!ref || ref.row !== r - 1 || ref.col <= lastCol) {
                    problems.push(`${rel.target}: cell ${c.attrs.r} out of order or in the wrong row`);
                    break;
                }
                lastCol = ref.col;
                if (c.attrs.t === 's') {
                    const idx = parseInt(textOf(kid(c, 'v')), 10);
                    if (!(idx >= 0 && idx < stringsCount)) {
                        problems.push(`${rel.target}: cell ${c.attrs.r} points at a missing shared string`);
                    }
                }
                if (c.attrs.s !== undefined && +c.attrs.s >= xfCount) {
                    problems.push(`${rel.target}: cell ${c.attrs.r} uses a style that is not there`);
                }
            }
        }
    }
    return problems;
}

module.exports = { readXlsx, writeXlsx, checkXlsx, colLetters, colIndex, serialToText, dateToSerial, formatKind, sheetName };
