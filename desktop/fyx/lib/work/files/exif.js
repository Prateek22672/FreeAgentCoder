'use strict';

/**
 * When a photo was taken, read from the JPEG's own bytes (EXIF DateTimeOriginal, else DateTimeDigitized, else the
 * camera's DateTime), or from a phone-style file name (IMG_20231114_101010, PXL_…, WhatsApp Image 2023-11-14 at …,
 * Screenshot 2023-11-14 …). Only the first 256 KB of a file is read.
 */

const nodeFs = require('fs/promises');

/** EXIF "2023:11:14 10:10:10" → Date (local time), or null. */
function exifDate(s) {
    const m = String(s || '').match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
    if (!m || m[1] === '0000') {
        return null;
    }
    const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
    return Number.isNaN(d.getTime()) || d.getFullYear() < 1980 ? null : d;
}

/** The date a JPEG's EXIF holds, from its bytes, or null. */
function jpegDate(buf) {
    if (!buf || buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) {
        return null;
    }
    let at = 2;
    while (at + 4 <= buf.length) {
        if (buf[at] !== 0xff) {
            return null;
        }
        const marker = buf[at + 1];
        if (marker === 0xd9 || marker === 0xda) {
            return null;
        }
        if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01 || marker === 0xff) {
            at += marker === 0xff ? 1 : 2;
            continue;
        }
        const len = buf.readUInt16BE(at + 2);
        if (marker === 0xe1 && buf.toString('latin1', at + 4, at + 10) === 'Exif\u0000\u0000') {
            return tiffDate(buf.subarray(at + 10, Math.min(buf.length, at + 2 + len)));
        }
        at += 2 + len;
    }
    return null;
}

function tiffDate(t) {
    if (t.length < 8) {
        return null;
    }
    const le = t.toString('latin1', 0, 2) === 'II';
    if (!le && t.toString('latin1', 0, 2) !== 'MM') {
        return null;
    }
    const u16 = (o) => (o + 2 <= t.length ? (le ? t.readUInt16LE(o) : t.readUInt16BE(o)) : 0);
    const u32 = (o) => (o + 4 <= t.length ? (le ? t.readUInt32LE(o) : t.readUInt32BE(o)) : 0);
    const readIfd = (offset) => {
        const tags = new Map();
        if (!offset || offset + 2 > t.length) {
            return tags;
        }
        const n = u16(offset);
        for (let i = 0; i < n && i < 500; i++) {
            const e = offset + 2 + i * 12;
            if (e + 12 > t.length) {
                break;
            }
            const tag = u16(e);
            const type = u16(e + 2);
            const count = u32(e + 4);
            if (type === 2) {
                const at = count > 4 ? u32(e + 8) : e + 8;
                if (at + count <= t.length) {
                    tags.set(tag, t.toString('latin1', at, at + count).replace(/\u0000+$/, ''));
                }
            } else if (type === 4 || type === 3) {
                tags.set(tag, type === 4 ? u32(e + 8) : u16(e + 8));
            }
        }
        return tags;
    };
    const ifd0 = readIfd(u32(4));
    const exif = ifd0.has(0x8769) ? readIfd(ifd0.get(0x8769)) : new Map();
    return exifDate(exif.get(0x9003)) || exifDate(exif.get(0x9004)) || exifDate(ifd0.get(0x0132));
}

/** A date in a phone or app style file name, or null. */
function nameDate(name, now = Date.now()) {
    const s = String(name);
    const patterns = [
        // IMG_20231114_101010, PXL_20231114_..., VID-20231114-WA0001, 20231114_101010, Screenshot_20231114-101010
        /(?:^|[^\d])((?:19|20)\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[_\-T ]?(?:\d{6}|wa\d+|\d{4})?/i,
        // WhatsApp Image 2023-11-14 at 10.10.10, Screenshot 2023-11-14 101010, Photo 2023-11-14
        /((?:19|20)\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])/,
    ];
    for (const re of patterns) {
        const m = s.match(re);
        if (m) {
            const d = new Date(+m[1], +m[2] - 1, +m[3], 12);
            if (d.getMonth() === +m[2] - 1 && d.getTime() <= now + 86400000 && d.getFullYear() >= 1990) {
                return d;
            }
        }
    }
    return null;
}

/** When a photo was taken: { date, how: 'camera' | 'name' | 'file' }. */
async function photoDate(file, st, ctx = {}) {
    const fs = ctx.fs || nodeFs;
    if (/\.(jpe?g|jfif)$/i.test(file)) {
        let handle;
        try {
            handle = await fs.open(file, 'r');
            const buf = Buffer.alloc(Math.min(st.size, 256 * 1024));
            await handle.read(buf, 0, buf.length, 0);
            const d = jpegDate(buf);
            if (d) {
                return { date: d, how: 'camera' };
            }
        } catch {
            // unreadable: fall through
        } finally {
            if (handle) {
                await handle.close().catch(() => undefined);
            }
        }
    }
    const byName = nameDate(require('path').basename(file), ctx.now ? ctx.now() : Date.now());
    if (byName) {
        return { date: byName, how: 'name' };
    }
    // The earlier of created and changed: a copied photo keeps its old change time.
    const t = Math.min(st.mtimeMs || Infinity, st.birthtimeMs || Infinity);
    return { date: new Date(Number.isFinite(t) ? t : st.mtimeMs), how: 'file' };
}

module.exports = { jpegDate, nameDate, photoDate, exifDate };
