'use strict';

/**
 * textOf(file): the words inside a file, read locally. The kind is told from the bytes, not the name (a PDF saved as
 * .txt is read as a PDF). Plain text (txt, md, csv, json, log, xml), HTML, RTF, Word (.docx), Excel (.xlsx), PowerPoint
 * (.pptx), digital PDFs (./pdf.js), and with `ocr: true` scanned PDFs and pictures through Windows' OCR (./ocr.js).
 * Never throws: a file that cannot be read gives { text: '', error } in plain words.
 */

const nodePath = require('path');
const nodeFs = require('fs/promises');
const { readZipEntry, listZip } = require('../zip');
const { pdfText } = require('./pdf');
const { ocrFile } = require('./ocr');

const MAX_BYTES = 60 * 1024 * 1024;
const cache = new Map();

/** What a file really is, from its first bytes (and its name only for plain text). */
function sniff(buf, name = '') {
    const head = buf.subarray(0, 1024).toString('latin1');
    if (head.includes('%PDF-')) {
        return 'pdf';
    }
    if (buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) {
        try {
            const names = listZip(buf).map((e) => e.name.toLowerCase());
            if (names.includes('word/document.xml')) {
                return 'docx';
            }
            if (names.includes('xl/workbook.xml')) {
                return 'xlsx';
            }
            if (names.includes('ppt/presentation.xml')) {
                return 'pptx';
            }
        } catch {
            return 'zip';
        }
        return 'zip';
    }
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
        return 'jpeg';
    }
    if (buf[0] === 0x89 && head.slice(1, 4) === 'PNG') {
        return 'png';
    }
    if (head.startsWith('GIF8')) {
        return 'gif';
    }
    if (head.startsWith('II*\u0000') || head.startsWith('MM\u0000*')) {
        return 'tiff';
    }
    if (head.startsWith('BM') && /\.bmp$/i.test(name)) {
        return 'bmp';
    }
    if (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') {
        return 'webp';
    }
    if (buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0) {
        return 'ole';
    }
    if (head.startsWith('{\\rtf')) {
        return 'rtf';
    }
    if ((buf[0] === 0xff && buf[1] === 0xfe) || (buf[0] === 0xfe && buf[1] === 0xff)) {
        return 'text';
    }
    // Text has no NUL bytes in its first KB (UTF-8, ASCII, Latin-1).
    const sample = buf.subarray(0, 4096);
    let nul = 0;
    for (const b of sample) {
        if (b === 0) {
            nul++;
        }
    }
    if (nul === 0) {
        return /\.(html?|xhtml|mht)$/i.test(name) || /<html[\s>]|<!doctype html/i.test(head) ? 'html' : 'text';
    }
    return 'binary';
}

const IMAGE_KINDS = new Set(['jpeg', 'png', 'gif', 'tiff', 'bmp']);

function decodeText(buf) {
    if (buf[0] === 0xff && buf[1] === 0xfe) {
        return buf.subarray(2).toString('utf16le');
    }
    if (buf[0] === 0xfe && buf[1] === 0xff) {
        const swapped = Buffer.from(buf.subarray(2));
        swapped.swap16();
        return swapped.toString('utf16le');
    }
    let s = buf.toString('utf8');
    if (s.charCodeAt(0) === 0xfeff) {
        s = s.slice(1);
    }
    // Not valid UTF-8: Windows-1252/Latin-1 text.
    if (s.includes('�') && !buf.toString('latin1').includes('�')) {
        const bad = (s.match(/�/g) || []).length;
        if (bad > 2) {
            s = buf.toString('latin1');
        }
    }
    return s;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…', rupee: '₹', copy: '©', reg: '®' };

function entities(s) {
    return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
        if (e[0] === '#') {
            const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
            try {
                return String.fromCodePoint(code);
            } catch {
                return m;
            }
        }
        return ENTITIES[e.toLowerCase()] !== undefined ? ENTITIES[e.toLowerCase()] : m;
    });
}

function htmlText(s) {
    return entities(
        s
            .replace(/<(script|style|head|noscript)[\s\S]*?<\/\1>/gi, ' ')
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<\/(p|div|tr|li|h[1-6]|table|section|article)>/gi, '\n')
            .replace(/<\/t[dh]>/gi, '\t')
            .replace(/<[^>]+>/g, ' '),
    )
        .replace(/[ \t]+/g, ' ')
        .replace(/\s*\n\s*/g, '\n')
        .trim();
}

function rtfText(s) {
    return s
        .replace(/\\'([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
        .replace(/\\u(-?\d+)\??/g, (_, n) => String.fromCharCode((Number(n) + 65536) % 65536))
        .replace(/\\(par|line)\b ?/g, '\n')
        .replace(/\\tab\b ?/g, '\t')
        .replace(/\{\\\*[^{}]*\}/g, '')
        .replace(/\\[a-z]+-?\d* ?/gi, '')
        .replace(/[{}]/g, '')
        .replace(/\n\s+/g, '\n')
        .trim();
}

/** Word: paragraphs as lines, tabs and breaks kept; headers and footers after the body. */
function docxText(buf) {
    const entries = listZip(buf);
    const parts = ['word/document.xml', ...entries.map((e) => e.name).filter((n) => /^word\/(header|footer)\d*\.xml$/i.test(n))];
    const out = [];
    for (const part of parts) {
        const xml = readZipEntry(buf, part, entries);
        if (!xml) {
            continue;
        }
        out.push(
            entities(
                xml
                    .toString('utf8')
                    .replace(/<w:tab\/>/g, '\t')
                    .replace(/<w:(br|cr)\/>/g, '\n')
                    .replace(/<\/w:p>/g, '\n')
                    .replace(/<\/w:tc>/g, '\t')
                    .replace(/<(?!w:t[ >])[^>]*>/g, '')
                    .replace(/<w:t[^>]*>/g, ''),
            ),
        );
    }
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Excel: every sheet's cells, one row a line, cells split by tabs (shared and inline strings, numbers as written). */
function xlsxText(buf) {
    const entries = listZip(buf);
    const shared = [];
    const ss = readZipEntry(buf, 'xl/sharedStrings.xml', entries);
    if (ss) {
        for (const si of ss.toString('utf8').matchAll(/<si>([\s\S]*?)<\/si>/g)) {
            shared.push(entities([...si[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join('')));
        }
    }
    const sheets = entries
        .map((e) => e.name)
        .filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(n))
        .sort((a, b) => Number(a.match(/(\d+)\.xml/)[1]) - Number(b.match(/(\d+)\.xml/)[1]));
    const out = [];
    for (const name of sheets) {
        const xml = readZipEntry(buf, name, entries).toString('utf8');
        for (const row of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
            const cells = [];
            for (const c of row[1].matchAll(/<c([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
                const attrs = c[1];
                const body = c[2] || '';
                const t = (attrs.match(/\bt="([^"]+)"/) || [])[1];
                const v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
                if (t === 's' && v !== undefined) {
                    cells.push(shared[Number(v)] || '');
                } else if (t === 'inlineStr') {
                    cells.push(entities([...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join('')));
                } else if (v !== undefined) {
                    cells.push(entities(v));
                }
            }
            if (cells.some((c) => c !== '')) {
                out.push(cells.join('\t'));
            }
        }
    }
    if (!out.length && shared.length) {
        return shared.join('\n');
    }
    return out.join('\n');
}

function pptxText(buf) {
    const entries = listZip(buf);
    const slides = entries
        .map((e) => e.name)
        .filter((n) => /^ppt\/slides\/slide\d+\.xml$/i.test(n))
        .sort((a, b) => Number(a.match(/(\d+)\.xml/)[1]) - Number(b.match(/(\d+)\.xml/)[1]));
    return slides
        .map((n) =>
            [...readZipEntry(buf, n, entries).toString('utf8').matchAll(/<a:p>([\s\S]*?)<\/a:p>/g)]
                .map((p) => entities([...p[1].matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((m) => m[1]).join('')))
                .filter(Boolean)
                .join('\n'),
        )
        .join('\n\n')
        .trim();
}

/**
 * The text of a file.
 * @param {string} file
 * @param {object} [ctx] fs and run (run only needed for OCR)
 * @param {{ ocr?: boolean, maxPages?: number, maxBytes?: number }} [options]
 * @returns {Promise<{ text: string, kind: string, method: string, pages?: number, scanned?: boolean, error?: string }>}
 */
async function textOf(file, ctx = {}, { ocr = false, maxPages = 3, maxBytes = MAX_BYTES } = {}) {
    const fs = ctx.fs || nodeFs;
    let st;
    try {
        st = await fs.stat(file);
    } catch (error) {
        return { text: '', kind: 'missing', method: 'none', error: error.code === 'ENOENT' ? 'it is not there' : plain(error) };
    }
    if (!st.isFile()) {
        return { text: '', kind: 'folder', method: 'none', error: 'it is a folder' };
    }
    if (st.size === 0) {
        return { text: '', kind: 'empty', method: 'none', error: 'the file is empty' };
    }
    if (st.size > maxBytes) {
        return { text: '', kind: 'large', method: 'none', error: 'the file is too big to read here' };
    }
    const key = `${nodePath.resolve(file).toLowerCase()}|${st.size}|${st.mtimeMs}|${ocr ? 1 : 0}`;
    if (cache.has(key)) {
        return cache.get(key);
    }
    let buf;
    try {
        buf = await fs.readFile(file);
    } catch (error) {
        return { text: '', kind: 'unread', method: 'none', error: plain(error) };
    }
    const kind = sniff(buf, nodePath.basename(file));
    let result;
    try {
        result = await read(file, buf, kind, ctx, { ocr, maxPages });
    } catch (error) {
        result = { text: '', kind, method: 'none', error: `could not read it (${String((error && error.message) || error).slice(0, 120)})` };
    }
    result.text = String(result.text || '').replace(/\u0000/g, '');
    remember(key, result);
    return result;
}

async function read(file, buf, kind, ctx, { ocr, maxPages }) {
    switch (kind) {
        case 'pdf': {
            const r = pdfText(buf);
            const enough = r.text.replace(/\s/g, '').length >= 20;
            if (enough && !r.scanned) {
                return { text: r.text, kind, method: 'pdf', pages: r.pages };
            }
            const why = r.encrypted ? 'it is locked (encrypted)' : r.scanned ? 'it is a scan (a picture of pages)' : r.unreadable ? 'its fonts hide the letters' : 'it has no text inside';
            if (ocr) {
                const o = await ocrFile(file, ctx, { kind: 'pdf', maxPages });
                if (o.ok && o.text.replace(/\s/g, '').length) {
                    return { text: o.text, kind, method: 'ocr', pages: o.pageCount, scanned: !!r.scanned };
                }
                return { text: r.text, kind, method: 'pdf', pages: r.pages, scanned: !!r.scanned, error: `${why}, and Windows could not read it either${o.error ? ` (${o.error})` : ''}` };
            }
            return { text: r.text, kind, method: 'pdf', pages: r.pages, scanned: !!r.scanned, encrypted: r.encrypted, error: why };
        }
        case 'docx':
            return { text: docxText(buf), kind, method: 'docx' };
        case 'xlsx':
            return { text: xlsxText(buf), kind, method: 'xlsx' };
        case 'pptx':
            return { text: pptxText(buf), kind, method: 'pptx' };
        case 'html':
            return { text: htmlText(decodeText(buf)), kind, method: 'html' };
        case 'rtf':
            return { text: rtfText(buf.toString('latin1')), kind, method: 'rtf' };
        case 'text':
            return { text: decodeText(buf), kind, method: 'text' };
        default:
            if (IMAGE_KINDS.has(kind)) {
                if (!ocr) {
                    return { text: '', kind, method: 'none', error: 'it is a picture' };
                }
                const o = await ocrFile(file, ctx, { kind: 'image' });
                return o.ok ? { text: o.text, kind, method: 'ocr' } : { text: '', kind, method: 'ocr', error: o.error || 'Windows could not read the picture' };
            }
            if (kind === 'ole') {
                return { text: '', kind, method: 'none', error: 'it is an old Office file (.doc/.xls), which Fyx cannot read yet' };
            }
            return { text: '', kind, method: 'none', error: 'it is not a document Fyx can read' };
    }
}

function remember(key, value) {
    cache.set(key, value);
    if (cache.size > 300) {
        cache.delete(cache.keys().next().value);
    }
}

function plain(error) {
    const code = error && error.code;
    if (code === 'EBUSY') {
        return 'another app has it open';
    }
    if (code === 'EPERM' || code === 'EACCES') {
        return 'Windows did not allow reading it';
    }
    return String((error && error.message) || error);
}

module.exports = { textOf, sniff, docxText, xlsxText, pptxText, htmlText, decodeText, _cache: cache };
