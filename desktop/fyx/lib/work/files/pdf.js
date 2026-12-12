'use strict';

/**
 * Text out of a digital PDF, with no package: objects (plain and inside object streams), FlateDecode / LZW / ASCIIHex /
 * ASCII85 streams, the text operators (Tj, TJ, ', "), fonts' ToUnicode maps, simple encodings with /Differences, and
 * glyph widths so words get their spaces. Form XObjects are followed. Pages are read in the order the page tree gives.
 *
 * Not handled (said in the result, so a caller can try Windows' OCR instead): encrypted files, pages that are only a
 * picture (scanned), Type 3 fonts without a ToUnicode map, and CID fonts with no ToUnicode map (their codes are glyph
 * numbers, not letters).
 */

const zlib = require('zlib');

/* ---------- lexer ---------- */

const WS = new Set([0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]);
const DELIM = new Set([0x28, 0x29, 0x3c, 0x3e, 0x5b, 0x5d, 0x7b, 0x7d, 0x2f, 0x25]);

class Ref {
    constructor(num, gen) {
        this.num = num;
        this.gen = gen;
    }
}
class Name {
    constructor(name) {
        this.name = name;
    }
}
class Str {
    constructor(bytes) {
        this.bytes = bytes; // a latin1 string, one char per byte
    }
}
class Op {
    constructor(op) {
        this.op = op;
    }
}

class Lexer {
    /** @param {string} s latin1 text of the bytes */
    constructor(s, pos = 0, end = s.length) {
        this.s = s;
        this.pos = pos;
        this.end = end;
    }

    skipSpace() {
        const s = this.s;
        while (this.pos < this.end) {
            const c = s.charCodeAt(this.pos);
            if (WS.has(c)) {
                this.pos++;
            } else if (c === 0x25) {
                while (this.pos < this.end && s.charCodeAt(this.pos) !== 0x0a && s.charCodeAt(this.pos) !== 0x0d) {
                    this.pos++;
                }
            } else {
                break;
            }
        }
    }

    /** The next token: number, Name, Str, Op (keywords and operators), or the punctuation '[', ']', '<<', '>>'. */
    next() {
        this.skipSpace();
        if (this.pos >= this.end) {
            return undefined;
        }
        const s = this.s;
        const c = s[this.pos];
        if (c === '(') {
            return this.literal();
        }
        if (c === '<') {
            if (s[this.pos + 1] === '<') {
                this.pos += 2;
                return '<<';
            }
            return this.hex();
        }
        if (c === '>') {
            if (s[this.pos + 1] === '>') {
                this.pos += 2;
                return '>>';
            }
            this.pos++;
            return this.next();
        }
        if (c === '[' || c === ']' || c === '{' || c === '}') {
            this.pos++;
            return c;
        }
        if (c === '/') {
            this.pos++;
            const start = this.pos;
            while (this.pos < this.end && !WS.has(s.charCodeAt(this.pos)) && !DELIM.has(s.charCodeAt(this.pos))) {
                this.pos++;
            }
            return new Name(s.slice(start, this.pos).replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))));
        }
        if (c === ')') {
            this.pos++;
            return this.next();
        }
        const start = this.pos;
        while (this.pos < this.end && !WS.has(s.charCodeAt(this.pos)) && !DELIM.has(s.charCodeAt(this.pos))) {
            this.pos++;
        }
        const word = s.slice(start, this.pos);
        if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word)) {
            return Number(word);
        }
        if (/^[+-]?\d*\.?\d*[+-.\d]*$/.test(word) && word.length) {
            // Broken numbers like "1.-2" are read as 0, the way readers do.
            return Number.parseFloat(word) || 0;
        }
        if (!word.length) {
            this.pos++;
            return this.next();
        }
        return new Op(word);
    }

    literal() {
        const s = this.s;
        this.pos++;
        let depth = 1;
        let out = '';
        while (this.pos < this.end) {
            const c = s[this.pos++];
            if (c === '\\') {
                const n = s[this.pos++];
                const esc = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' }[n];
                if (esc !== undefined) {
                    out += esc;
                } else if (n >= '0' && n <= '7') {
                    let oct = n;
                    while (oct.length < 3 && s[this.pos] >= '0' && s[this.pos] <= '7') {
                        oct += s[this.pos++];
                    }
                    out += String.fromCharCode(parseInt(oct, 8) & 0xff);
                } else if (n === '\r') {
                    if (s[this.pos] === '\n') {
                        this.pos++;
                    }
                } else if (n !== '\n') {
                    out += n;
                }
            } else if (c === '(') {
                depth++;
                out += c;
            } else if (c === ')') {
                depth--;
                if (depth === 0) {
                    break;
                }
                out += c;
            } else {
                out += c;
            }
        }
        return new Str(out);
    }

    hex() {
        const s = this.s;
        this.pos++;
        let digits = '';
        while (this.pos < this.end && s[this.pos] !== '>') {
            const c = s[this.pos++];
            if (/[0-9a-fA-F]/.test(c)) {
                digits += c;
            }
        }
        this.pos++;
        if (digits.length % 2) {
            digits += '0';
        }
        let out = '';
        for (let i = 0; i < digits.length; i += 2) {
            out += String.fromCharCode(parseInt(digits.slice(i, i + 2), 16));
        }
        return new Str(out);
    }
}

/** A whole value from the lexer: dicts as plain objects, arrays, Refs ("1 0 R"). */
function parseValue(lx, first = lx.next()) {
    const t = first;
    if (t === '<<') {
        const dict = Object.create(null);
        for (;;) {
            const key = lx.next();
            if (key === '>>' || key === undefined) {
                return dict;
            }
            if (!(key instanceof Name)) {
                continue;
            }
            dict[key.name] = parseValue(lx);
        }
    }
    if (t === '[') {
        const arr = [];
        for (;;) {
            const save = lx.pos;
            const v = lx.next();
            if (v === ']' || v === undefined) {
                return arr;
            }
            if (v instanceof Op && v.op === 'R' && arr.length >= 2 && typeof arr[arr.length - 1] === 'number' && typeof arr[arr.length - 2] === 'number') {
                const gen = arr.pop();
                const num = arr.pop();
                arr.push(new Ref(num, gen));
                continue;
            }
            if (v instanceof Op && (v.op === 'endobj' || v.op === 'stream')) {
                lx.pos = save;
                return arr;
            }
            arr.push(parseValue(lx, v));
        }
    }
    if (typeof t === 'number' && Number.isInteger(t)) {
        // "12 0 R" is a reference.
        const save = lx.pos;
        const gen = lx.next();
        if (typeof gen === 'number' && Number.isInteger(gen)) {
            const r = lx.next();
            if (r instanceof Op && r.op === 'R') {
                return new Ref(t, gen);
            }
        }
        lx.pos = save;
        return t;
    }
    if (t instanceof Op) {
        if (t.op === 'true') {
            return true;
        }
        if (t.op === 'false') {
            return false;
        }
        if (t.op === 'null') {
            return null;
        }
    }
    return t;
}

/* ---------- the document ---------- */

class PdfDoc {
    /** @param {Buffer} buf */
    constructor(buf) {
        this.buf = buf;
        this.s = buf.toString('latin1');
        this.objects = new Map(); // num -> { value, stream?: { start, end } } | { inStream, index }
        this.trailers = [];
        this.scan();
    }

    scan() {
        const s = this.s;
        const re = /(\d+)\s+(\d+)\s+obj\b/g;
        let m;
        while ((m = re.exec(s))) {
            const num = Number(m[1]);
            const lx = new Lexer(s, re.lastIndex);
            let value;
            try {
                value = parseValue(lx);
            } catch {
                continue;
            }
            const entry = { value };
            const save = lx.pos;
            const kw = lx.next();
            if (kw instanceof Op && kw.op === 'stream' && value && typeof value === 'object') {
                let start = lx.pos;
                if (s[start] === '\r') {
                    start++;
                }
                if (s[start] === '\n') {
                    start++;
                }
                let end = -1;
                const len = value.Length;
                if (typeof len === 'number' && start + len <= s.length) {
                    const after = s.slice(start + len, start + len + 20);
                    if (/^\s*endstream/.test(after)) {
                        end = start + len;
                    }
                }
                if (end < 0) {
                    end = s.indexOf('endstream', start);
                    if (end < 0) {
                        end = s.length;
                    }
                    // Drop the end-of-line before "endstream".
                    if (s[end - 1] === '\n') {
                        end--;
                    }
                    if (s[end - 1] === '\r') {
                        end--;
                    }
                }
                entry.stream = { start, end };
                re.lastIndex = end;
            } else {
                lx.pos = save;
                re.lastIndex = Math.max(re.lastIndex, lx.pos);
            }
            this.objects.set(num, entry);
        }
        for (const t of s.matchAll(/trailer\s*<</g)) {
            try {
                const lx = new Lexer(s, t.index + 'trailer'.length);
                this.trailers.push(parseValue(lx));
            } catch {
                // a broken trailer is skipped
            }
        }
        // Objects kept inside object streams (PDF 1.5+): fonts and pages often live there.
        for (const [, entry] of [...this.objects]) {
            const v = entry.value;
            if (entry.stream && v && v.Type instanceof Name && v.Type.name === 'ObjStm') {
                this.readObjectStream(entry);
            }
            if (entry.stream && v && v.Type instanceof Name && v.Type.name === 'XRef') {
                this.trailers.push(v);
            }
        }
    }

    readObjectStream(entry) {
        const data = this.streamData(entry);
        if (!data) {
            return;
        }
        const s = data.toString('latin1');
        const n = Number(entry.value.N) || 0;
        const first = Number(entry.value.First) || 0;
        const head = new Lexer(s, 0, first);
        const pairs = [];
        for (let i = 0; i < n; i++) {
            const num = head.next();
            const off = head.next();
            if (typeof num !== 'number' || typeof off !== 'number') {
                break;
            }
            pairs.push([num, off]);
        }
        for (const [num, off] of pairs) {
            if (this.objects.has(num)) {
                continue;
            }
            try {
                const value = parseValue(new Lexer(s, first + off));
                this.objects.set(num, { value });
            } catch {
                // skipped
            }
        }
    }

    get(v, depth = 0) {
        if (v instanceof Ref) {
            if (depth > 20) {
                return undefined;
            }
            const entry = this.objects.get(v.num);
            return entry ? this.get(entry.value, depth + 1) : undefined;
        }
        return v;
    }

    entryOf(v) {
        return v instanceof Ref ? this.objects.get(v.num) : undefined;
    }

    /** The decoded bytes of a stream object (entry or Ref), or null when it is a picture or cannot be read. */
    streamData(entryOrRef) {
        const entry = entryOrRef instanceof Ref ? this.objects.get(entryOrRef.num) : entryOrRef;
        if (!entry || !entry.stream) {
            return null;
        }
        if (entry.decoded !== undefined) {
            return entry.decoded;
        }
        let data = this.buf.subarray(entry.stream.start, entry.stream.end);
        const dict = entry.value || {};
        const filters = toArray(this.get(dict.Filter)).map((f) => (f instanceof Name ? f.name : ''));
        const parms = toArray(this.get(dict.DecodeParms));
        try {
            for (let i = 0; i < filters.length; i++) {
                data = decodeFilter(filters[i], data, this.get(parms[i]) || {});
                if (data === null) {
                    break;
                }
            }
        } catch {
            data = null;
        }
        entry.decoded = data;
        return data;
    }

    root() {
        for (let i = this.trailers.length - 1; i >= 0; i--) {
            const root = this.get(this.trailers[i].Root);
            if (root) {
                return root;
            }
        }
        for (const [, entry] of this.objects) {
            const v = entry.value;
            if (v && v.Type instanceof Name && v.Type.name === 'Catalog') {
                return v;
            }
        }
        return undefined;
    }

    encrypted() {
        return this.trailers.some((t) => t && t.Encrypt !== undefined);
    }

    /** Page dicts in reading order, each with its inherited Resources. */
    pages() {
        const out = [];
        const seen = new Set();
        const walk = (node, inherited, depth) => {
            const dict = this.get(node);
            if (!dict || typeof dict !== 'object' || depth > 40) {
                return;
            }
            if (node instanceof Ref) {
                if (seen.has(node.num)) {
                    return;
                }
                seen.add(node.num);
            }
            const resources = dict.Resources !== undefined ? dict.Resources : inherited;
            const type = dict.Type instanceof Name ? dict.Type.name : '';
            if (type === 'Pages' || Array.isArray(this.get(dict.Kids))) {
                for (const kid of toArray(this.get(dict.Kids))) {
                    walk(kid, resources, depth + 1);
                }
            } else {
                out.push({ dict, resources });
            }
        };
        const root = this.root();
        if (root) {
            walk(root.Pages, undefined, 0);
        }
        if (!out.length) {
            // No usable page tree: every Page object, in object order.
            const nums = [...this.objects.keys()].sort((a, b) => a - b);
            for (const num of nums) {
                const v = this.objects.get(num).value;
                if (v && v.Type instanceof Name && v.Type.name === 'Page') {
                    out.push({ dict: v, resources: v.Resources });
                }
            }
        }
        return out;
    }
}

const toArray = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);

/* ---------- filters ---------- */

function decodeFilter(name, data, parms) {
    switch (name) {
        case 'FlateDecode':
        case 'Fl': {
            let out;
            try {
                out = zlib.inflateSync(data);
            } catch {
                // Damaged or cut-off streams: keep what can be read.
                try {
                    out = zlib.inflateSync(data, { finishFlush: zlib.constants.Z_SYNC_FLUSH });
                } catch {
                    out = zlib.inflateRawSync(data.subarray(2), { finishFlush: zlib.constants.Z_SYNC_FLUSH });
                }
            }
            return predictor(out, parms);
        }
        case 'LZWDecode':
        case 'LZW':
            return predictor(lzw(data, parms.EarlyChange === 0 ? 0 : 1), parms);
        case 'ASCIIHexDecode':
        case 'AHx': {
            const hex = data.toString('latin1').replace(/>.*$/s, '').replace(/[^0-9a-fA-F]/g, '');
            return Buffer.from(hex.length % 2 ? `${hex}0` : hex, 'hex');
        }
        case 'ASCII85Decode':
        case 'A85':
            return ascii85(data);
        case 'RunLengthDecode':
        case 'RL':
            return runLength(data);
        default:
            // DCT, JPX, CCITT, JBIG2: pictures, no text.
            return null;
    }
}

function predictor(data, parms) {
    const p = Number(parms && parms.Predictor) || 1;
    if (p < 10) {
        return data;
    }
    const colors = Number(parms.Colors) || 1;
    const bpc = Number(parms.BitsPerComponent) || 8;
    const columns = Number(parms.Columns) || 1;
    const bpp = Math.max(1, Math.ceil((colors * bpc) / 8));
    const rowLen = Math.ceil((colors * bpc * columns) / 8);
    const rows = Math.floor(data.length / (rowLen + 1));
    const out = Buffer.alloc(rows * rowLen);
    let prev = Buffer.alloc(rowLen);
    for (let r = 0; r < rows; r++) {
        const type = data[r * (rowLen + 1)];
        const row = Buffer.from(data.subarray(r * (rowLen + 1) + 1, (r + 1) * (rowLen + 1)));
        for (let i = 0; i < rowLen; i++) {
            const left = i >= bpp ? row[i - bpp] : 0;
            const up = prev[i];
            const upLeft = i >= bpp ? prev[i - bpp] : 0;
            if (type === 1) {
                row[i] = (row[i] + left) & 0xff;
            } else if (type === 2) {
                row[i] = (row[i] + up) & 0xff;
            } else if (type === 3) {
                row[i] = (row[i] + ((left + up) >> 1)) & 0xff;
            } else if (type === 4) {
                const pa = Math.abs(up - upLeft);
                const pb = Math.abs(left - upLeft);
                const pc = Math.abs(left + up - 2 * upLeft);
                row[i] = (row[i] + (pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft)) & 0xff;
            }
        }
        row.copy(out, r * rowLen);
        prev = row;
    }
    return out;
}

function lzw(data, early) {
    const out = [];
    let dict = [];
    const reset = () => {
        dict = [];
        for (let i = 0; i < 256; i++) {
            dict.push([i]);
        }
        dict.push(null, null);
    };
    reset();
    let bits = 9;
    let buffer = 0;
    let have = 0;
    let prev = null;
    for (let i = 0; i < data.length; i++) {
        buffer = (buffer << 8) | data[i];
        have += 8;
        while (have >= bits) {
            const code = (buffer >> (have - bits)) & ((1 << bits) - 1);
            have -= bits;
            if (code === 256) {
                reset();
                bits = 9;
                prev = null;
                continue;
            }
            if (code === 257) {
                return Buffer.from(out);
            }
            let entry;
            if (code < dict.length && dict[code]) {
                entry = dict[code];
            } else if (prev) {
                entry = [...prev, prev[0]];
            } else {
                return Buffer.from(out);
            }
            out.push(...entry);
            if (prev) {
                dict.push([...prev, entry[0]]);
            }
            prev = entry;
            if (dict.length + early >= 1 << bits && bits < 12) {
                bits++;
            }
        }
        buffer &= (1 << have) - 1;
    }
    return Buffer.from(out);
}

function ascii85(data) {
    const s = data.toString('latin1').replace(/^<~/, '').replace(/~>.*$/s, '').replace(/\s+/g, '');
    const out = [];
    let group = [];
    for (const ch of s) {
        if (ch === 'z' && group.length === 0) {
            out.push(0, 0, 0, 0);
            continue;
        }
        group.push(ch.charCodeAt(0) - 33);
        if (group.length === 5) {
            let v = 0;
            for (const g of group) {
                v = v * 85 + g;
            }
            out.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
            group = [];
        }
    }
    if (group.length) {
        const n = group.length;
        while (group.length < 5) {
            group.push(84);
        }
        let v = 0;
        for (const g of group) {
            v = v * 85 + g;
        }
        const bytes = [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
        out.push(...bytes.slice(0, n - 1));
    }
    return Buffer.from(out);
}

function runLength(data) {
    const out = [];
    for (let i = 0; i < data.length; ) {
        const n = data[i++];
        if (n === 128) {
            break;
        }
        if (n < 128) {
            out.push(...data.subarray(i, i + n + 1));
            i += n + 1;
        } else {
            out.push(...new Array(257 - n).fill(data[i++]));
        }
    }
    return Buffer.from(out);
}

/* ---------- fonts ---------- */

// Windows' code page 1252 for 0x80-0x9F; the rest of WinAnsi is Latin-1.
const WIN_ANSI_HIGH = {
    0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡', 0x88: 'ˆ', 0x89: '‰', 0x8a: 'Š', 0x8b: '‹',
    0x8c: 'Œ', 0x8e: 'Ž', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0x98: '˜', 0x99: '™',
    0x9a: 'š', 0x9b: '›', 0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ',
};

// Glyph names a /Differences array may use (the common part of Adobe's list).
const GLYPHS = {
    space: ' ', exclam: '!', quotedbl: '"', numbersign: '#', dollar: '$', percent: '%', ampersand: '&', quotesingle: "'",
    quoteright: '’', quoteleft: '‘', parenleft: '(', parenright: ')', asterisk: '*', plus: '+', comma: ',', hyphen: '-',
    minus: '−', period: '.', slash: '/', zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7',
    eight: '8', nine: '9', colon: ':', semicolon: ';', less: '<', equal: '=', greater: '>', question: '?', at: '@',
    bracketleft: '[', backslash: '\\', bracketright: ']', asciicircum: '^', underscore: '_', grave: '`', braceleft: '{',
    bar: '|', braceright: '}', asciitilde: '~', bullet: '•', endash: '–', emdash: '—', quotedblleft: '“', quotedblright: '”',
    ellipsis: '…', trademark: '™', registered: '®', copyright: '©', degree: '°', fi: 'fi', fl: 'fl', ff: 'ff', ffi: 'ffi',
    ffl: 'ffl', Euro: '€', sterling: '£', yen: '¥', section: '§', paragraph: '¶', periodcentered: '·', multiply: '×',
    divide: '÷', nbspace: ' ', sfthyphen: '-', rupee: '₹', rupeeindian: '₹', dagger: '†', daggerdbl: '‡',
    eacute: 'é', egrave: 'è', ecircumflex: 'ê', aacute: 'á', agrave: 'à', acircumflex: 'â', adieresis: 'ä', odieresis: 'ö',
    udieresis: 'ü', ccedilla: 'ç', ntilde: 'ñ', oacute: 'ó', uacute: 'ú', iacute: 'í', Eacute: 'É', germandbls: 'ß',
};

function glyphToText(name) {
    if (GLYPHS[name] !== undefined) {
        return GLYPHS[name];
    }
    if (/^[A-Za-z]$/.test(name)) {
        return name;
    }
    let m = name.match(/^uni([0-9A-Fa-f]{4,})$/);
    if (m) {
        const hex = m[1];
        let out = '';
        for (let i = 0; i + 4 <= hex.length; i += 4) {
            out += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
        }
        return out;
    }
    m = name.match(/^u([0-9A-Fa-f]{4,6})$/);
    if (m) {
        return String.fromCodePoint(parseInt(m[1], 16));
    }
    m = name.match(/^([A-Za-z]+)\.[a-z0-9]+$/);
    if (m && m[1] !== name) {
        return glyphToText(m[1]);
    }
    return undefined;
}

/** A ToUnicode CMap: { map: Map(code -> text), codeLen }. */
function parseCMap(text) {
    const map = new Map();
    let codeLen = 0;
    const ranges = text.match(/begincodespacerange([\s\S]*?)endcodespacerange/);
    if (ranges) {
        const first = ranges[1].match(/<([0-9a-fA-F]+)>/);
        if (first) {
            codeLen = Math.ceil(first[1].length / 2);
        }
    }
    const utf16 = (hex) => {
        if (hex.length % 4) {
            hex = hex.padStart(Math.ceil(hex.length / 4) * 4, '0');
        }
        let out = '';
        for (let i = 0; i < hex.length; i += 4) {
            out += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
        }
        return out;
    };
    for (const block of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
        for (const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) {
            map.set(parseInt(m[1], 16), utf16(m[2]));
            codeLen = codeLen || Math.ceil(m[1].length / 2);
        }
    }
    for (const block of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
        for (const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<([0-9a-fA-F]*)>|\[([^\]]*)\])/g)) {
            const lo = parseInt(m[1], 16);
            const hi = Math.min(parseInt(m[2], 16), lo + 65535);
            codeLen = codeLen || Math.ceil(m[1].length / 2);
            if (m[4] !== undefined) {
                const dst = utf16(m[4]);
                const head = dst.slice(0, -1);
                const lastCode = dst.charCodeAt(dst.length - 1);
                for (let c = lo; c <= hi; c++) {
                    map.set(c, head + String.fromCharCode(lastCode + (c - lo)));
                }
            } else {
                const list = [...m[5].matchAll(/<([0-9a-fA-F]*)>/g)].map((x) => utf16(x[1]));
                list.forEach((t, i) => map.set(lo + i, t));
            }
        }
    }
    return { map, codeLen: codeLen || 1 };
}

class Font {
    constructor(doc, dict) {
        this.doc = doc;
        this.dict = dict || {};
        const subtype = this.dict.Subtype instanceof Name ? this.dict.Subtype.name : '';
        this.type0 = subtype === 'Type0';
        this.type3 = subtype === 'Type3';
        this.toUnicode = null;
        const tu = this.dict.ToUnicode;
        if (tu instanceof Ref) {
            const data = doc.streamData(tu);
            if (data) {
                this.toUnicode = parseCMap(data.toString('latin1'));
            }
        }
        this.codeLen = this.toUnicode && this.toUnicode.codeLen ? this.toUnicode.codeLen : this.type0 ? 2 : 1;
        if (this.type0) {
            this.codeLen = this.toUnicode && this.toUnicode.codeLen === 1 ? 1 : 2;
        }
        // Simple fonts: base encoding plus /Differences.
        this.differences = new Map();
        const enc = doc.get(this.dict.Encoding);
        if (enc && typeof enc === 'object' && !(enc instanceof Name)) {
            let code = 0;
            for (const item of toArray(doc.get(enc.Differences))) {
                if (typeof item === 'number') {
                    code = item;
                } else if (item instanceof Name) {
                    this.differences.set(code++, item.name);
                }
            }
        }
        // Widths for spacing.
        this.firstChar = Number(doc.get(this.dict.FirstChar)) || 0;
        this.widths = toArray(doc.get(this.dict.Widths)).map((w) => Number(doc.get(w)) || 0);
        const fd = doc.get(this.dict.FontDescriptor);
        this.missingWidth = (fd && Number(doc.get(fd.MissingWidth))) || 0;
        this.cidWidths = null;
        this.dw = 1000;
        if (this.type0) {
            const desc = doc.get(toArray(doc.get(this.dict.DescendantFonts))[0]);
            if (desc) {
                this.dw = Number(doc.get(desc.DW)) || 1000;
                this.cidWidths = new Map();
                const w = toArray(doc.get(desc.W));
                for (let i = 0; i < w.length; ) {
                    const a = doc.get(w[i]);
                    const b = doc.get(w[i + 1]);
                    if (Array.isArray(b)) {
                        b.forEach((x, k) => this.cidWidths.set(a + k, Number(doc.get(x)) || 0));
                        i += 2;
                    } else {
                        const width = Number(doc.get(w[i + 2])) || 0;
                        for (let c = a; c <= b && c - a < 65536; c++) {
                            this.cidWidths.set(c, width);
                        }
                        i += 3;
                    }
                }
            }
        }
        this.fontMatrixScale = 0.001;
        if (this.type3) {
            const fm = toArray(doc.get(this.dict.FontMatrix));
            this.fontMatrixScale = Number(fm[0]) || 0.001;
        }
        // Text a font cannot give (CID fonts without a map) is counted, not guessed.
        this.unreadable = this.type0 && !this.toUnicode;
    }

    /** [{ text, width (in text-space units per 1 of font size), code }] for the bytes of a string. */
    decode(bytes) {
        const out = [];
        const n = this.codeLen;
        for (let i = 0; i + n <= bytes.length; i += n) {
            let code = 0;
            for (let k = 0; k < n; k++) {
                code = code * 256 + bytes.charCodeAt(i + k);
            }
            let text;
            if (this.toUnicode && this.toUnicode.map.has(code)) {
                text = this.toUnicode.map.get(code);
            } else if (this.type0) {
                text = '';
            } else if (this.differences.has(code)) {
                text = glyphToText(this.differences.get(code));
                if (text === undefined) {
                    text = '';
                }
            } else {
                text = WIN_ANSI_HIGH[code] || (code >= 32 || code === 9 ? String.fromCharCode(code) : '');
            }
            out.push({ text, width: this.width(code), code });
        }
        return out;
    }

    width(code) {
        let w;
        if (this.type0) {
            w = this.cidWidths && this.cidWidths.has(code) ? this.cidWidths.get(code) : this.dw;
        } else {
            const i = code - this.firstChar;
            w = i >= 0 && i < this.widths.length ? this.widths[i] : this.missingWidth || (this.widths.length ? 0 : 500);
        }
        return w * this.fontMatrixScale;
    }
}

/* ---------- content streams ---------- */

const mul = (m, n) => [
    m[0] * n[0] + m[1] * n[2],
    m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2],
    m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4],
    m[4] * n[1] + m[5] * n[3] + n[5],
];

class TextSink {
    constructor() {
        this.parts = [];
        this.lastY = null;
        this.lastX = null;
        this.lastSize = 10;
    }

    /** Text shown at (x, y) in device space, ending at endX. */
    put(text, x, y, endX, size) {
        if (!text) {
            return;
        }
        const tol = Math.max(1, Math.abs(size) * 0.5);
        if (this.lastY !== null) {
            if (Math.abs(y - this.lastY) > tol) {
                this.newline();
            } else if (this.lastX !== null && x - this.lastX > Math.abs(size) * 0.18 && !this.endsWithSpace() && !/^\s/.test(text)) {
                this.parts.push(' ');
            } else if (this.lastX !== null && x < this.lastX - Math.abs(size) * 3 && !this.endsWithSpace()) {
                // Jumped far back on the same line (a new column cell): keep words apart.
                this.parts.push(' ');
            }
        }
        this.parts.push(text);
        this.lastY = y;
        this.lastX = endX;
        this.lastSize = size;
    }

    newline() {
        if (this.parts.length && this.parts[this.parts.length - 1] !== '\n') {
            this.parts.push('\n');
        }
    }

    endsWithSpace() {
        const last = this.parts[this.parts.length - 1];
        return !last || /\s$/.test(last);
    }

    text() {
        return this.parts.join('').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    }
}

/** Reads one content stream into the sink. */
function runContent(doc, data, resources, sink, state, depth = 0) {
    if (!data || depth > 4) {
        return;
    }
    const res = doc.get(resources) || {};
    const fontsDict = doc.get(res.Font) || {};
    const xobjects = doc.get(res.XObject) || {};
    const s = data.toString('latin1');
    const lx = new Lexer(s);
    const stack = [];
    let ctm = state.ctm.slice();
    const gstack = [];
    let tm = [1, 0, 0, 1, 0, 0];
    let tlm = tm;
    let font = null;
    let size = 10;
    let charSpace = 0;
    let wordSpace = 0;
    let hScale = 1;
    let leading = 0;
    let rise = 0;
    const fontOf = (name) => {
        const ref = fontsDict[name];
        const key = ref instanceof Ref ? `r${ref.num}` : `n${name}${depth}${state.page}`;
        if (!state.fonts.has(key)) {
            state.fonts.set(key, new Font(doc, doc.get(ref)));
        }
        return state.fonts.get(key);
    };
    const show = (str) => {
        if (!font) {
            font = new Font(doc, {});
        }
        const glyphs = font.decode(str.bytes);
        let text = '';
        let advance = 0;
        for (const g of glyphs) {
            text += g.text;
            let w = g.width * size + charSpace;
            if (font.codeLen === 1 && g.code === 32) {
                w += wordSpace;
            }
            advance += w * hScale;
        }
        if (font.unreadable && glyphs.length) {
            state.unreadable += glyphs.length;
        }
        const m = mul(mul([size * hScale, 0, 0, size, 0, rise], tm), ctm);
        const end = mul([1, 0, 0, 1, advance, 0], mul(tm, ctm));
        const scale = Math.hypot(m[2], m[3]) || Math.abs(size);
        sink.put(text, m[4], m[5], end[4], scale);
        tm = mul([1, 0, 0, 1, advance, 0], tm);
        state.chars += text.length;
    };
    for (;;) {
        if (state.deadline && Date.now() > state.deadline) {
            state.stopped = true;
            return;
        }
        const tok = lx.next();
        if (tok === undefined) {
            break;
        }
        if (!(tok instanceof Op)) {
            if (tok === '[') {
                stack.push(parseValue(lx, '['));
            } else if (tok === '<<') {
                stack.push(parseValue(lx, '<<'));
            } else {
                stack.push(tok);
            }
            continue;
        }
        const op = tok.op;
        const num = (i) => Number(stack[stack.length - i]) || 0;
        switch (op) {
            case 'BT':
                tm = [1, 0, 0, 1, 0, 0];
                tlm = tm;
                break;
            case 'ET':
                break;
            case 'q':
                gstack.push(ctm.slice());
                break;
            case 'Q':
                if (gstack.length) {
                    ctm = gstack.pop();
                }
                break;
            case 'cm':
                ctm = mul([num(6), num(5), num(4), num(3), num(2), num(1)], ctm);
                break;
            case 'Tf': {
                const name = stack[stack.length - 2];
                size = num(1);
                if (name instanceof Name) {
                    font = fontOf(name.name);
                }
                break;
            }
            case 'Tc':
                charSpace = num(1);
                break;
            case 'Tw':
                wordSpace = num(1);
                break;
            case 'Tz':
                hScale = num(1) / 100;
                break;
            case 'TL':
                leading = num(1);
                break;
            case 'Ts':
                rise = num(1);
                break;
            case 'Td':
                tlm = mul([1, 0, 0, 1, num(2), num(1)], tlm);
                tm = tlm;
                break;
            case 'TD':
                leading = -num(1);
                tlm = mul([1, 0, 0, 1, num(2), num(1)], tlm);
                tm = tlm;
                break;
            case 'Tm':
                tlm = [num(6), num(5), num(4), num(3), num(2), num(1)];
                tm = tlm;
                break;
            case 'T*':
                tlm = mul([1, 0, 0, 1, 0, -leading], tlm);
                tm = tlm;
                break;
            case 'Tj': {
                const str = stack[stack.length - 1];
                if (str instanceof Str) {
                    show(str);
                }
                break;
            }
            case "'": {
                tlm = mul([1, 0, 0, 1, 0, -leading], tlm);
                tm = tlm;
                const str = stack[stack.length - 1];
                if (str instanceof Str) {
                    show(str);
                }
                break;
            }
            case '"': {
                wordSpace = num(3);
                charSpace = num(2);
                tlm = mul([1, 0, 0, 1, 0, -leading], tlm);
                tm = tlm;
                const str = stack[stack.length - 1];
                if (str instanceof Str) {
                    show(str);
                }
                break;
            }
            case 'TJ': {
                const arr = stack[stack.length - 1];
                if (Array.isArray(arr)) {
                    for (const item of arr) {
                        if (item instanceof Str) {
                            show(item);
                        } else if (typeof item === 'number') {
                            tm = mul([1, 0, 0, 1, (-item / 1000) * size * hScale, 0], tm);
                        }
                    }
                }
                break;
            }
            case 'Do': {
                const name = stack[stack.length - 1];
                if (name instanceof Name) {
                    const ref = xobjects[name.name];
                    const entry = doc.entryOf(ref);
                    const dict = entry && entry.value;
                    if (dict && dict.Subtype instanceof Name) {
                        if (dict.Subtype.name === 'Form') {
                            const matrix = toArray(doc.get(dict.Matrix)).map(Number);
                            const saved = state.ctm;
                            state.ctm = matrix.length === 6 ? mul(matrix, ctm) : ctm;
                            runContent(doc, doc.streamData(entry), dict.Resources || resources, sink, state, depth + 1);
                            state.ctm = saved;
                        } else if (dict.Subtype.name === 'Image') {
                            state.images++;
                        }
                    }
                }
                break;
            }
            case 'BI': {
                // An inline picture: skip its bytes up to "EI".
                const re = /\sEI(?=[\s\x00]|$)/g;
                const idAt = s.indexOf('ID', lx.pos);
                re.lastIndex = idAt < 0 ? lx.pos : idAt + 3;
                const m = re.exec(s);
                lx.pos = m ? m.index + 3 : s.length;
                state.images++;
                break;
            }
            default:
                break;
        }
        stack.length = 0;
    }
}

/**
 * The text of a PDF held in a Buffer.
 * @returns {{ text: string, pages: number, pageTexts: string[], encrypted: boolean, scanned: boolean, unreadable: number, images: number, stopped: boolean }}
 */
function pdfText(buf, { maxPages = 300, timeMs = 15000 } = {}) {
    const head = buf.subarray(0, 1024).toString('latin1');
    if (!head.includes('%PDF-')) {
        throw new Error('not a PDF');
    }
    const doc = new PdfDoc(buf);
    const encrypted = doc.encrypted();
    const pages = doc.pages();
    const state = { fonts: new Map(), chars: 0, unreadable: 0, images: 0, deadline: Date.now() + timeMs, stopped: false, ctm: [1, 0, 0, 1, 0, 0] };
    const pageTexts = [];
    let imagePages = 0;
    if (!encrypted) {
        for (const page of pages.slice(0, maxPages)) {
            const sink = new TextSink();
            const before = state.images;
            // /Contents is one stream (kept as its reference) or an array of them, maybe itself behind a reference.
            const raw = page.dict.Contents;
            const rawEntry = doc.entryOf(raw);
            const contents = rawEntry && rawEntry.stream ? [raw] : toArray(doc.get(raw));
            const parts = [];
            for (const c of contents) {
                const data = doc.streamData(c);
                if (data) {
                    parts.push(data);
                }
            }
            state.ctm = [1, 0, 0, 1, 0, 0];
            state.page = pageTexts.length;
            runContent(doc, Buffer.concat(parts.flatMap((p) => [p, Buffer.from('\n')])), page.resources, sink, state);
            const text = sink.text();
            pageTexts.push(text);
            if (state.images > before && text.replace(/\s/g, '').length < 20) {
                imagePages++;
            }
            if (state.stopped) {
                break;
            }
        }
    }
    const text = pageTexts.join('\n\n').trim();
    const readable = text.replace(/\s/g, '').length;
    return {
        text,
        pages: pages.length,
        pageTexts,
        encrypted,
        scanned: !encrypted && pages.length > 0 && imagePages >= Math.ceil(Math.min(pages.length, maxPages) / 2) && readable < 40 * Math.max(1, pageTexts.length),
        unreadable: state.unreadable,
        images: state.images,
        stopped: state.stopped,
    };
}

module.exports = { pdfText, parseCMap, PdfDoc, Lexer, parseValue, glyphToText };
