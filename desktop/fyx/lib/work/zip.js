'use strict';

/**
 * Just enough zip for Office files (.docx, .xlsx and .pptx are zip archives of XML): list and read the entries of one,
 * and write a new one. Node's own zlib does the compression, so Fyx needs no package for it. Not handled: encrypted
 * archives, ZIP64 (an Office file is never near 4 GB), archives split over disks.
 */

const zlib = require('zlib');

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

/** The entries of a zip held in a Buffer: [{ name, method, compressedSize, size, offset }]. */
function listZip(buffer) {
    // The end record sits in the last 22 bytes plus up to 64 KB of comment.
    let end = -1;
    for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 22 - 65_535); i--) {
        if (buffer.readUInt32LE(i) === EOCD) {
            end = i;
            break;
        }
    }
    if (end < 0) {
        throw new Error('not a zip file');
    }
    const count = buffer.readUInt16LE(end + 10);
    let at = buffer.readUInt32LE(end + 16);
    const entries = [];
    for (let n = 0; n < count; n++) {
        if (at + 46 > buffer.length || buffer.readUInt32LE(at) !== CENTRAL) {
            throw new Error('the zip directory is damaged');
        }
        const flags = buffer.readUInt16LE(at + 8);
        const method = buffer.readUInt16LE(at + 10);
        const compressedSize = buffer.readUInt32LE(at + 20);
        const size = buffer.readUInt32LE(at + 24);
        const nameLength = buffer.readUInt16LE(at + 28);
        const extraLength = buffer.readUInt16LE(at + 30);
        const commentLength = buffer.readUInt16LE(at + 32);
        const offset = buffer.readUInt32LE(at + 42);
        const name = buffer.subarray(at + 46, at + 46 + nameLength).toString(flags & 0x800 ? 'utf8' : 'latin1');
        entries.push({ name, method, compressedSize, size, offset, encrypted: !!(flags & 1) });
        at += 46 + nameLength + extraLength + commentLength;
    }
    return entries;
}

/** One entry's bytes, by name (case-insensitive, "/" or "\\"); undefined when it is not there. */
function readZipEntry(buffer, wanted, entries = listZip(buffer)) {
    const key = String(wanted).replace(/\\/g, '/').toLowerCase();
    const entry = entries.find((e) => e.name.replace(/\\/g, '/').toLowerCase() === key);
    if (!entry) {
        return undefined;
    }
    if (entry.encrypted) {
        throw new Error('the file is password-protected');
    }
    const at = entry.offset;
    if (buffer.readUInt32LE(at) !== LOCAL) {
        throw new Error('the zip entry is damaged');
    }
    const start = at + 30 + buffer.readUInt16LE(at + 26) + buffer.readUInt16LE(at + 28);
    const data = buffer.subarray(start, start + entry.compressedSize);
    if (entry.method === 0) {
        return Buffer.from(data);
    }
    if (entry.method === 8) {
        return zlib.inflateRawSync(data);
    }
    throw new Error(`unsupported zip compression (${entry.method})`);
}

const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) {
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        }
        table[n] = c >>> 0;
    }
    return table;
})();

function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
        c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
}

/** A new zip from [{ name, data }] (data a Buffer or a string), each entry deflated. */
function writeZip(files) {
    const locals = [];
    const centrals = [];
    let offset = 0;
    // A fixed date (1 Jan 2026) keeps the same input giving the same bytes.
    const dosTime = 0;
    const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;
    for (const file of files) {
        const name = Buffer.from(file.name.replace(/\\/g, '/'), 'utf8');
        const raw = Buffer.isBuffer(file.data) ? file.data : Buffer.from(String(file.data), 'utf8');
        const packed = zlib.deflateRawSync(raw);
        const crc = crc32(raw);
        const local = Buffer.alloc(30);
        local.writeUInt32LE(LOCAL, 0);
        local.writeUInt16LE(20, 4);
        local.writeUInt16LE(0x800, 6);
        local.writeUInt16LE(8, 8);
        local.writeUInt16LE(dosTime, 10);
        local.writeUInt16LE(dosDate, 12);
        local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(packed.length, 18);
        local.writeUInt32LE(raw.length, 22);
        local.writeUInt16LE(name.length, 26);
        local.writeUInt16LE(0, 28);
        locals.push(local, name, packed);
        const central = Buffer.alloc(46);
        central.writeUInt32LE(CENTRAL, 0);
        central.writeUInt16LE(20, 4);
        central.writeUInt16LE(20, 6);
        central.writeUInt16LE(0x800, 8);
        central.writeUInt16LE(8, 10);
        central.writeUInt16LE(dosTime, 12);
        central.writeUInt16LE(dosDate, 14);
        central.writeUInt32LE(crc, 16);
        central.writeUInt32LE(packed.length, 20);
        central.writeUInt32LE(raw.length, 24);
        central.writeUInt16LE(name.length, 28);
        central.writeUInt32LE(offset, 42);
        centrals.push(central, name);
        offset += 30 + name.length + packed.length;
    }
    const directory = Buffer.concat(centrals);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(EOCD, 0);
    end.writeUInt16LE(files.length, 8);
    end.writeUInt16LE(files.length, 10);
    end.writeUInt32LE(directory.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, directory, end]);
}

module.exports = { listZip, readZipEntry, writeZip, crc32 };
