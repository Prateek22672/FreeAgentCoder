'use strict';

/**
 * Where a Windows shortcut (.lnk, MS-SHLLINK) points, read from its bytes: the LinkInfo block (local path, or a network
 * share + suffix) first, else the shell item list (drive + folder/file names, long names from the 0xBEEF0004 block).
 * Read only; nothing is resolved through the shell, so a shortcut to a missing file still says where it pointed.
 * Shortcuts to non-file places (a Settings page, a screen-clip URI, a Control Panel item) give `undefined`.
 */

const HEADER_SIZE = 0x4c;
const LINK_CLSID = '0114020000000000c000000000000046';

const cstr = (buf, at, end = buf.length) => {
    let stop = at;
    while (stop < end && buf[stop] !== 0) {
        stop++;
    }
    return buf.toString('latin1', at, stop);
};

const wstr = (buf, at, end = buf.length) => {
    let stop = at;
    while (stop + 1 < end && (buf[stop] !== 0 || buf[stop + 1] !== 0)) {
        stop += 2;
    }
    return buf.toString('utf16le', at, stop);
};

/** The path in a LinkInfo block, or undefined. */
function fromLinkInfo(buf, at) {
    const size = buf.readUInt32LE(at);
    const end = at + size;
    if (size < 0x1c || end > buf.length) {
        return undefined;
    }
    const headerSize = buf.readUInt32LE(at + 4);
    const flags = buf.readUInt32LE(at + 8);
    const localOffset = buf.readUInt32LE(at + 16);
    const networkOffset = buf.readUInt32LE(at + 20);
    const suffixOffset = buf.readUInt32LE(at + 24);
    const unicode = headerSize >= 0x24;
    const suffix = unicode && buf.readUInt32LE(at + 32) ? wstr(buf, at + buf.readUInt32LE(at + 32), end) : cstr(buf, at + suffixOffset, end);
    if (flags & 1) {
        const base = unicode && buf.readUInt32LE(at + 28) ? wstr(buf, at + buf.readUInt32LE(at + 28), end) : cstr(buf, at + localOffset, end);
        if (base) {
            return joinWin(base, suffix);
        }
    }
    if (flags & 2 && networkOffset) {
        const net = at + networkOffset;
        const netNameOffset = buf.readUInt32LE(net + 8);
        const netName = netNameOffset > 0x14 && buf.readUInt32LE(net + 20) ? wstr(buf, net + buf.readUInt32LE(net + 20), end) : cstr(buf, net + netNameOffset, end);
        if (netName) {
            return joinWin(netName, suffix);
        }
    }
    return undefined;
}

const joinWin = (base, rest) => (!rest ? base : base.endsWith('\\') ? base + rest : `${base}\\${rest}`);

/** The long name inside a file entry's 0xBEEF0004 extension block, if there is one. */
function longName(item, from) {
    for (let at = from; at + 8 <= item.length; ) {
        const size = item.readUInt16LE(at);
        if (size < 8 || at + size > item.length) {
            break;
        }
        if (item.readUInt32LE(at + 4) === 0xbeef0004) {
            const version = item.readUInt16LE(at + 2);
            const nameAt = version >= 9 ? 46 : version >= 8 ? 42 : version >= 7 ? 38 : 20;
            if (nameAt < size) {
                const name = wstr(item, at + nameAt, at + size);
                if (name) {
                    return name;
                }
            }
        }
        at += size;
    }
    return undefined;
}

/** A path rebuilt from the shell item list (drive, then folder and file names), or undefined. */
function fromIdList(buf, at, end) {
    const parts = [];
    let drive;
    while (at + 2 <= end) {
        const size = buf.readUInt16LE(at);
        if (size === 0) {
            break;
        }
        if (size < 3 || at + size > end) {
            return undefined;
        }
        const item = buf.subarray(at, at + size);
        const type = item[2];
        if ((type & 0x70) === 0x20 && size >= 6) {
            drive = cstr(item, 3, Math.min(size, 3 + 4)).replace(/\\?$/, '\\');
        } else if ((type & 0x70) === 0x30 && size >= 14 && drive) {
            const isUnicode = (type & 0x04) !== 0;
            const name = isUnicode ? wstr(item, 14) : cstr(item, 14);
            let after = 14 + (isUnicode ? (name.length + 1) * 2 : name.length + 1);
            if (after % 2) {
                after++;
            }
            parts.push(longName(item, after) || name);
        } else if ((type & 0x70) === 0x30 && !drive) {
            // A file item under a virtual folder (a library, Home): no real path to rebuild.
            return undefined;
        }
        at += size;
    }
    return drive ? drive + parts.join('\\') : undefined;
}

/**
 * @param {Buffer} buf a .lnk file's bytes
 * @returns {{ target?: string, args?: string, workingDir?: string, written?: number, size?: number } | undefined}
 *   undefined when it is not a shortcut at all; `target` missing when it points somewhere that is not a file.
 */
function parseLnk(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < HEADER_SIZE || buf.readUInt32LE(0) !== HEADER_SIZE || buf.toString('hex', 4, 20) !== LINK_CLSID) {
        return undefined;
    }
    try {
        const flags = buf.readUInt32LE(0x14);
        const writeTime = buf.readBigUInt64LE(0x2c);
        const out = {
            size: buf.readUInt32LE(0x34),
            written: writeTime ? Number(writeTime / 10000n) - 11644473600000 : undefined,
        };
        let at = HEADER_SIZE;
        let fromIds;
        if (flags & 0x1) {
            const idSize = buf.readUInt16LE(at);
            fromIds = fromIdList(buf, at + 2, at + 2 + idSize);
            at += 2 + idSize;
        }
        if (flags & 0x2) {
            const infoSize = buf.readUInt32LE(at);
            out.target = fromLinkInfo(buf, at);
            at += infoSize;
        }
        if (!out.target && fromIds) {
            out.target = fromIds;
        }
        // StringData: name, relative path, working dir, arguments, icon location, in that order when present.
        const unicode = (flags & 0x80) !== 0;
        const strings = {};
        for (const [bit, key] of [[0x4, 'name'], [0x8, 'relative'], [0x10, 'workingDir'], [0x20, 'args'], [0x40, 'icon']]) {
            if (flags & bit) {
                if (at + 2 > buf.length) {
                    break;
                }
                const count = buf.readUInt16LE(at);
                const bytes = unicode ? count * 2 : count;
                strings[key] = buf.toString(unicode ? 'utf16le' : 'latin1', at + 2, Math.min(buf.length, at + 2 + bytes));
                at += 2 + bytes;
            }
        }
        if (strings.workingDir) {
            out.workingDir = strings.workingDir;
        }
        if (strings.args) {
            out.args = strings.args;
        }
        return out;
    } catch {
        return {};
    }
}

/**
 * The newest shortcuts in the Recent folder and where they point: [{ path, at, lnk }], newest first.
 * `limit` is how many file targets to give; at most `maxRead` shortcuts are read for them (a Recent folder holds
 * thousands, most of them screen-clip and app links with no file: 1044 of 1559 on the owner's PC, 9 Dec 2026).
 * @param {{ fs: typeof import('fs/promises'), path: typeof import('path') }} ctx
 */
async function recentFiles(ctx, recentDir, { limit = 80, maxRead = limit * 5 } = {}) {
    const fs = ctx.fs;
    const p = ctx.path || require('path');
    let names;
    try {
        names = (await fs.readdir(recentDir)).filter((n) => /\.lnk$/i.test(n));
    } catch {
        return [];
    }
    const stamped = await Promise.all(
        names.map(async (name) => {
            try {
                const st = await fs.stat(p.join(recentDir, name));
                return { name, at: st.mtimeMs };
            } catch {
                return undefined;
            }
        }),
    );
    const newest = stamped.filter(Boolean).sort((a, b) => b.at - a.at).slice(0, maxRead);
    const out = [];
    for (const item of newest) {
        if (out.length >= limit) {
            break;
        }
        try {
            const parsed = parseLnk(await fs.readFile(p.join(recentDir, item.name)));
            if (parsed && parsed.target) {
                out.push({ path: parsed.target, at: item.at, lnk: item.name });
            }
        } catch {
            // A shortcut being rewritten as we read it: skipped.
        }
    }
    return out;
}

module.exports = { parseLnk, recentFiles };
