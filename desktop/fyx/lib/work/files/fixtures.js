'use strict';

/**
 * Makers of small real-shaped files for the tests (test/work-files-*.test.js): PDFs written by hand (FlateDecode text,
 * a Type0 font with a ToUnicode map, TJ arrays with kerning, object streams, a page that is only a JPEG), Word and Excel
 * files through ../zip.js, and JPEGs carrying an EXIF date. Nothing here is used by the skills themselves.
 */

const zlib = require('zlib');
const { writeZip } = require('../zip');

const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

/** Bytes of a PDF from [{ dict: string, stream?: Buffer }] objects numbered from 1; object 1 must be the catalog. */
function assemble(objects, { version = '1.4', trailerExtra = '' } = {}) {
    const chunks = [Buffer.from(`%PDF-${version}\n%\xe2\xe3\xcf\xd3\n`, 'latin1')];
    let size = chunks[0].length;
    const offsets = [];
    objects.forEach((o, i) => {
        offsets.push(size);
        const parts = [Buffer.from(`${i + 1} 0 obj\n${o.dict}\n`, 'latin1')];
        if (o.stream) {
            parts.push(Buffer.from('stream\n', 'latin1'), o.stream, Buffer.from('\nendstream\n', 'latin1'));
        }
        parts.push(Buffer.from('endobj\n', 'latin1'));
        for (const p of parts) {
            chunks.push(p);
            size += p.length;
        }
    });
    const xrefAt = size;
    let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (const off of offsets) {
        xref += `${String(off).padStart(10, '0')} 00000 n \n`;
    }
    xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R ${trailerExtra}>>\nstartxref\n${xrefAt}\n%%EOF\n`;
    chunks.push(Buffer.from(xref, 'latin1'));
    return Buffer.concat(chunks);
}

function streamObj(content, compress) {
    const raw = Buffer.isBuffer(content) ? content : Buffer.from(content, 'latin1');
    const data = compress ? zlib.deflateSync(raw) : raw;
    return { dict: `<< /Length ${data.length}${compress ? ' /Filter /FlateDecode' : ''} >>`, stream: data };
}

/**
 * A PDF with text pages. pages: array of arrays of lines (strings), or of { x, y, text } pieces.
 * options:
 *   compress (default true)  FlateDecode content streams
 *   unicode                  a Type0 font with a ToUnicode map (any script: Hindi, ₹), text as 2-byte hex codes
 *   tj                       each line split into TJ pieces with small kerning and word gaps as numbers
 *   objectStream             font and page dicts kept inside an object stream (PDF 1.5)
 *   encrypt                  mark it encrypted (a trailer /Encrypt), for the "locked" path
 */
function makePdf(pages, { compress = true, unicode = false, tj = false, objectStream = false, encrypt = false } = {}) {
    // Codes for the unicode font: each distinct character gets the next 2-byte code.
    const codes = new Map();
    const codeOf = (ch) => {
        if (!codes.has(ch)) {
            codes.set(ch, codes.size + 1);
        }
        return codes.get(ch);
    };
    const show = (text) => {
        if (unicode) {
            return `<${[...text].map((ch) => codeOf(ch).toString(16).padStart(4, '0')).join('')}> Tj`;
        }
        if (tj) {
            // Words with a big gap between them, letters with small kerning inside.
            const parts = text.split(' ').map((w) => {
                const half = Math.ceil(w.length / 2);
                return `(${esc(w.slice(0, half))}) -15 (${esc(w.slice(half))})`;
            });
            return `[${parts.join(' -280 ')}] TJ`;
        }
        return `(${esc(text)}) Tj`;
    };
    const contents = pages.map((lines) => {
        let s = 'BT\n/F1 12 Tf\n';
        let y = 740;
        for (const line of lines) {
            if (typeof line === 'string') {
                s += `1 0 0 1 72 ${y} Tm\n${show(line)}\n`;
                y -= 18;
            } else {
                s += `1 0 0 1 ${line.x} ${line.y} Tm\n${show(line.text)}\n`;
            }
        }
        return `${s}ET\n`;
    });
    // Object numbers: 1 catalog, 2 pages, 3 font, 4 (unicode: descendant), 5 (unicode: ToUnicode), then page + content pairs.
    const objects = [];
    const pageStart = 6;
    const kids = pages.map((_, i) => `${pageStart + i * 2} 0 R`).join(' ');
    objects[0] = { dict: '<< /Type /Catalog /Pages 2 0 R >>' };
    objects[1] = { dict: `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>` };
    // Build content first so the unicode code table is complete.
    const contentObjs = contents.map((c) => streamObj(c, compress));
    if (unicode) {
        objects[2] = { dict: '<< /Type /Font /Subtype /Type0 /BaseFont /NotoSans /Encoding /Identity-H /DescendantFonts [4 0 R] /ToUnicode 5 0 R >>' };
        objects[3] = { dict: '<< /Type /Font /Subtype /CIDFontType2 /BaseFont /NotoSans /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /DW 600 >>' };
        let cmap = '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CMapName /Adobe-Identity-UCS def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n';
        const entries = [...codes.entries()];
        for (let i = 0; i < entries.length; i += 100) {
            const chunk = entries.slice(i, i + 100);
            cmap += `${chunk.length} beginbfchar\n`;
            for (const [ch, code] of chunk) {
                const u16 = Buffer.from(ch, 'utf16le');
                u16.swap16();
                cmap += `<${code.toString(16).padStart(4, '0')}> <${u16.toString('hex').toUpperCase()}>\n`;
            }
            cmap += 'endbfchar\n';
        }
        cmap += 'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n';
        objects[4] = streamObj(cmap, compress);
    } else {
        objects[2] = { dict: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>' };
        objects[3] = { dict: '<< /Producer (Fyx test) >>' };
        objects[4] = { dict: '<< /Creator (Fyx test) >>' };
    }
    pages.forEach((_, i) => {
        objects[pageStart - 1 + i * 2] = { dict: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageStart + i * 2 + 1} 0 R >>` };
        objects[pageStart + i * 2] = contentObjs[i];
    });
    if (objectStream) {
        // Move the font (3) and the page dicts into one object stream; leave empty placeholders where they were.
        const moved = [3, ...pages.map((_, i) => pageStart + i * 2)];
        let head = '';
        let body = '';
        for (const num of moved) {
            head += `${num} ${body.length} `;
            body += `${objects[num - 1].dict}\n`;
        }
        const raw = head + body;
        const packed = zlib.deflateSync(Buffer.from(raw, 'latin1'));
        for (const num of moved) {
            objects[num - 1] = { dict: 'null' };
        }
        objects.push({ dict: `<< /Type /ObjStm /N ${moved.length} /First ${head.length} /Length ${packed.length} /Filter /FlateDecode >>`, stream: packed });
        // Placeholders would shadow the packed objects: a real writer leaves them out, so drop them from the file.
        const bytes = assemble(objects.map((o, i) => (moved.includes(i + 1) ? { dict: '<< /Fyx /Placeholder >>' } : o)), { version: '1.5' });
        return Buffer.from(bytes.toString('latin1').replace(/(\d+) 0 obj\n<< \/Fyx \/Placeholder >>\nendobj\n/g, (m) => ' '.repeat(m.length)), 'latin1');
    }
    return assemble(objects, { trailerExtra: encrypt ? '/Encrypt << /Filter /Standard /V 2 /R 3 /Length 128 /P -4 >> ' : '' });
}

/** A one-page PDF that is only a picture (a scan): the JPEG bytes drawn over the page. */
function makeImagePdf(jpeg, width, height) {
    const content = `q 612 0 0 ${Math.round((792 * height) / width) > 792 ? 792 : Math.round((612 * height) / width)} 0 ${792 - Math.min(792, Math.round((612 * height) / width))} cm /Im1 Do Q\n`;
    return assemble([
        { dict: '<< /Type /Catalog /Pages 2 0 R >>' },
        { dict: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>' },
        { dict: '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Im1 5 0 R >> >> /Contents 4 0 R >>' },
        streamObj(content, true),
        { dict: `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, stream: jpeg },
    ]);
}

/** A .docx with the given paragraphs. */
function makeDocx(paragraphs) {
    const body = paragraphs
        .map((p) => `<w:p><w:r><w:t xml:space="preserve">${xml(p)}</w:t></w:r></w:p>`)
        .join('');
    return writeZip([
        { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>' },
        { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
        { name: 'word/document.xml', data: `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>` },
    ]);
}

/** An .xlsx with one sheet of rows (strings go to shared strings, numbers stay numbers). */
function makeXlsx(rows) {
    const shared = [];
    const idx = (s) => {
        let i = shared.indexOf(s);
        if (i < 0) {
            shared.push(s);
            i = shared.length - 1;
        }
        return i;
    };
    const col = (i) => String.fromCharCode(65 + i);
    const sheetRows = rows
        .map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => (typeof v === 'number' ? `<c r="${col(ci)}${ri + 1}"><v>${v}</v></c>` : `<c r="${col(ci)}${ri + 1}" t="s"><v>${idx(String(v))}</v></c>`)).join('')}</row>`)
        .join('');
    return writeZip([
        { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>' },
        { name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheets><sheet name="Sheet1" sheetId="1"/></sheets></workbook>' },
        { name: 'xl/worksheets/sheet1.xml', data: `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>` },
        { name: 'xl/sharedStrings.xml', data: `<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${shared.length}">${shared.map((s) => `<si><t>${xml(s)}</t></si>`).join('')}</sst>` },
    ]);
}

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A JPEG header carrying an EXIF DateTimeOriginal ("2023:11:14 10:10:10"), little- or big-endian. */
function makeJpeg(dateTimeOriginal, { bigEndian = false, extra = 0 } = {}) {
    const le = !bigEndian;
    const tiff = Buffer.alloc(8 + 2 + 12 + 4 + 2 + 12 + 4 + 20);
    const w16 = (v, o) => (le ? tiff.writeUInt16LE(v, o) : tiff.writeUInt16BE(v, o));
    const w32 = (v, o) => (le ? tiff.writeUInt32LE(v, o) : tiff.writeUInt32BE(v, o));
    tiff.write(le ? 'II' : 'MM', 0, 'latin1');
    w16(42, 2);
    w32(8, 4);
    // IFD0: one entry, the Exif IFD pointer.
    w16(1, 8);
    w16(0x8769, 10);
    w16(4, 12);
    w32(1, 14);
    w32(26, 18);
    w32(0, 22);
    // Exif IFD at 26: DateTimeOriginal, ASCII, 20 bytes at 44.
    w16(1, 26);
    w16(0x9003, 28);
    w16(2, 30);
    w32(20, 32);
    w32(44, 36);
    w32(0, 40);
    tiff.write(`${dateTimeOriginal}\u0000`, 44, 'latin1');
    const exif = Buffer.concat([Buffer.from('Exif\u0000\u0000', 'latin1'), tiff]);
    const app1 = Buffer.alloc(4);
    app1.writeUInt16BE(0xffe1, 0);
    app1.writeUInt16BE(exif.length + 2, 2);
    // A JFIF APP0 first, as cameras and phones often write.
    const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]);
    return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, app1, exif, Buffer.alloc(extra, 0x11), Buffer.from([0xff, 0xd9])]);
}

/* ---------- a sandbox home for tests ---------- */

const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { execFile, spawn } = require('child_process');
const { applyChanges } = require('../changes');
const { psEncoded, psData } = require('./common');

/** Runs a program the way main.js's ctx.run does: no shell, hidden, with a time limit. */
function realRun(file, args, { timeoutMs = 30000 } = {}) {
    return new Promise((resolve) => {
        execFile(file, args, { windowsHide: true, timeout: timeoutMs, maxBuffer: 20 * 1024 * 1024, encoding: 'utf8' }, (error, stdout, stderr) => {
            resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, stdout: String(stdout || ''), stderr: String(stderr || (error && `${error.code || ''} ${error.message}`) || '') });
        });
    });
}

/**
 * A temp home with Downloads, Desktop, Documents and Pictures, and a ctx pointing only there. The clock is 10 minutes
 * ahead so files made by the test do not look "changed in the last 2 minutes". The index is off unless asked.
 */
async function sandbox({ index = false } = {}) {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fyx-files-'));
    const home = path.join(root, 'home');
    const dirs = {
        downloads: path.join(home, 'Downloads'),
        desktop: path.join(home, 'Desktop'),
        documents: path.join(home, 'Documents'),
        pictures: path.join(home, 'Pictures'),
        onedrive: null,
    };
    for (const d of Object.values(dirs)) {
        if (d) {
            await fs.mkdir(d, { recursive: true });
        }
    }
    const now = Date.now() + 10 * 60 * 1000;
    const ctx = { fs, path, home, dirs, now: () => now, setAside: path.join(root, 'Set aside'), run: realRun, noIndex: !index, log: () => undefined };
    ctx.apply = (changes) => applyChanges(changes, ctx);
    return { root, home, dirs, ctx, cleanup: () => fs.rm(root, { recursive: true, force: true, maxRetries: 3 }) };
}

/** Writes files: { 'Downloads/a.pdf': Buffer|string } relative to home. Returns full paths in the same order. */
async function put(home, files) {
    const out = [];
    for (const [rel, data] of Object.entries(files)) {
        const p = path.join(home, rel);
        await fs.mkdir(path.dirname(p), { recursive: true });
        await fs.writeFile(p, data);
        out.push(p);
    }
    return out;
}

/** Sets created and changed times (Windows keeps both; Node can only set the changed one). [{ path, ms }] */
async function setTimes(list) {
    for (const { path: p, ms } of list) {
        await fs.utimes(p, ms / 1000, ms / 1000);
    }
    if (process.platform !== 'win32') {
        return;
    }
    const script = `$ErrorActionPreference = 'Stop'
$req = ${psData(list.map((x) => ({ p: x.path, t: new Date(x.ms).toISOString() })))}
foreach ($x in @($req)) { $d = [DateTime]::Parse([string]$x.t).ToUniversalTime(); [IO.File]::SetCreationTimeUtc([string]$x.p, $d); [IO.File]::SetLastWriteTimeUtc([string]$x.p, $d) }
'ok'`;
    const r = await realRun('powershell.exe', psEncoded(script), { timeoutMs: 30000 });
    if (!/ok/.test(r.stdout)) {
        throw new Error(`could not set file times: ${r.stderr}`);
    }
}

/**
 * Holds a file open with no sharing in another process (as an app would). Resolves { release } once it is held.
 * Starting PowerShell is now and then refused (spawn EPERM, seen twice on the test machine), so it tries three times.
 */
async function lockFile(p) {
    let last;
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            return await lockOnce(p);
        } catch (error) {
            last = error;
            await new Promise((r) => setTimeout(r, 700));
        }
    }
    throw last;
}

function lockOnce(p) {
    return new Promise((resolve, reject) => {
        const script = `$f = [System.IO.File]::Open([string]${psData(p)}, 'Open', 'Read', 'None'); [Console]::Out.WriteLine('locked'); [Console]::Out.Flush(); Start-Sleep -Seconds 120; $f.Close()`;
        let child;
        try {
            child = spawn('powershell.exe', psEncoded(script), { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
        } catch (error) {
            reject(error);
            return;
        }
        let done = false;
        let err = '';
        child.stderr.on('data', (d) => {
            err += String(d);
        });
        child.on('error', (e) => {
            if (!done) {
                done = true;
                reject(e);
            }
        });
        const timer = setTimeout(() => {
            if (!done) {
                done = true;
                child.kill();
                reject(new Error(`lock helper did not start ${err.slice(0, 300)}`));
            }
        }, 20000);
        child.stdout.on('data', (d) => {
            if (!done && String(d).includes('locked')) {
                done = true;
                clearTimeout(timer);
                resolve({
                    release: () =>
                        new Promise((r) => {
                            child.once('exit', () => r());
                            child.kill();
                        }),
                });
            }
        });
        child.on('exit', () => {
            if (!done) {
                done = true;
                clearTimeout(timer);
                reject(new Error('lock helper exited'));
            }
        });
    });
}

/** A picture with text on it, drawn by Windows (GDI+), as PNG or JPEG bytes; for OCR tests. */
async function textPicture(lines, { format = 'png', width = 1400, height = 900 } = {}) {
    const out = path.join(os.tmpdir(), `fyx-ocr-${process.pid}-${Date.now()}.${format}`);
    const script = `$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$req = ${psData({ lines, out, format, width, height })}
$bmp = New-Object System.Drawing.Bitmap ([int]$req.width), ([int]$req.height)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.Clear([System.Drawing.Color]::White)
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$font = New-Object System.Drawing.Font('Arial', 36)
$y = 60
foreach ($line in @($req.lines)) { $g.DrawString([string]$line, $font, [System.Drawing.Brushes]::Black, 60, $y); $y += 80 }
$g.Dispose()
if ($req.format -eq 'png') { $bmp.Save([string]$req.out, [System.Drawing.Imaging.ImageFormat]::Png) } else { $bmp.Save([string]$req.out, [System.Drawing.Imaging.ImageFormat]::Jpeg) }
$bmp.Dispose()
'ok'`;
    const r = await realRun('powershell.exe', psEncoded(script), { timeoutMs: 30000 });
    if (!/ok/.test(r.stdout)) {
        throw new Error(`could not draw the picture: ${r.stderr}`);
    }
    const bytes = await fs.readFile(out);
    await fs.rm(out, { force: true });
    return bytes;
}

module.exports = { makePdf, makeImagePdf, makeDocx, makeXlsx, makeJpeg, assemble, sandbox, put, setTimes, lockFile, textPicture, realRun };
