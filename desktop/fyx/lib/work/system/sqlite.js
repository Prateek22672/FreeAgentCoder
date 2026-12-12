'use strict';

/**
 * A small read-only SQLite reader: enough to read VS Code's state.vscdb (one table, `ItemTable (key TEXT, value BLOB)`)
 * without a native module. It reads a file's bytes as they are and walks the table b-tree; it never writes, never takes
 * a lock and never touches a -journal or -wal file. A page that does not make sense stops the read with an error
 * instead of a guess (a torn read while VS Code is saving: the caller tries `state.vscdb.backup`).
 *
 * Not read: index b-trees, WITHOUT ROWID tables, WAL frames not yet copied back (VS Code's DBs use the rollback journal,
 * file format bytes 18-19 = 1, checked on this machine 9 Dec 2026).
 */

const MAX_PAGES_WALKED = 200_000;

class SqliteError extends Error {}

/** A big-endian SQLite varint at `at`: [value, bytes used]. Values past 2^53 lose precision (never needed here). */
function varint(buf, at) {
    let value = 0;
    for (let i = 0; i < 8; i++) {
        if (at + i >= buf.length) {
            throw new SqliteError('varint runs past the page');
        }
        const byte = buf[at + i];
        value = value * 128 + (byte & 0x7f);
        if (byte < 0x80) {
            return [value, i + 1];
        }
    }
    if (at + 8 >= buf.length) {
        throw new SqliteError('varint runs past the page');
    }
    return [value * 256 + buf[at + 8], 9];
}

function header(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 100 || buf.toString('latin1', 0, 16) !== 'SQLite format 3\0') {
        throw new SqliteError('not an SQLite file');
    }
    const raw = buf.readUInt16BE(16);
    const pageSize = raw === 1 ? 65536 : raw;
    if (pageSize < 512 || (pageSize & (pageSize - 1)) !== 0) {
        throw new SqliteError(`odd page size ${raw}`);
    }
    const reserved = buf[20];
    const encoding = buf.readUInt32BE(56) || 1;
    return { pageSize, usable: pageSize - reserved, encoding, wal: buf[18] === 2 || buf[19] === 2 };
}

function decodeText(bytes, encoding) {
    if (encoding === 2) {
        return bytes.toString('utf16le');
    }
    if (encoding === 3) {
        const swapped = Buffer.from(bytes);
        swapped.swap16();
        return swapped.toString('utf16le');
    }
    return bytes.toString('utf8');
}

/** One record's values (numbers, strings, Buffers, null). */
function readRecord(payload, encoding) {
    const [headerSize, used] = varint(payload, 0);
    if (headerSize > payload.length) {
        throw new SqliteError('record header is longer than the record');
    }
    const types = [];
    for (let at = used; at < headerSize; ) {
        const [t, n] = varint(payload, at);
        types.push(t);
        at += n;
    }
    const values = [];
    let at = headerSize;
    for (const t of types) {
        if (t === 0 || t === 10 || t === 11) {
            values.push(null);
        } else if (t >= 1 && t <= 6) {
            const size = [0, 1, 2, 3, 4, 6, 8][t];
            values.push(size === 8 ? Number(payload.readBigInt64BE(at)) : payload.readIntBE(at, size));
            at += size;
        } else if (t === 7) {
            values.push(payload.readDoubleBE(at));
            at += 8;
        } else if (t === 8 || t === 9) {
            values.push(t - 8);
        } else {
            const size = t % 2 === 0 ? (t - 12) / 2 : (t - 13) / 2;
            if (at + size > payload.length) {
                throw new SqliteError('a value runs past its record');
            }
            const bytes = payload.subarray(at, at + size);
            values.push(t % 2 === 0 ? Buffer.from(bytes) : decodeText(bytes, encoding));
            at += size;
        }
    }
    return values;
}

/**
 * Every row of the table b-tree rooted at `root`, as [rowid, values]. Follows overflow pages; stops on a loop.
 */
function walkTable(buf, info, root) {
    const rows = [];
    const seen = new Set();
    const page = (n) => {
        if (!Number.isInteger(n) || n < 1 || n * info.pageSize > buf.length) {
            throw new SqliteError(`page ${n} is outside the file`);
        }
        return (n - 1) * info.pageSize;
    };
    const stack = [root];
    while (stack.length) {
        const n = stack.pop();
        if (seen.has(n) || seen.size > MAX_PAGES_WALKED) {
            throw new SqliteError('the table b-tree loops');
        }
        seen.add(n);
        const start = page(n);
        const h = start + (n === 1 ? 100 : 0);
        const kind = buf[h];
        const cells = buf.readUInt16BE(h + 3);
        if (kind === 0x05) {
            const pointers = h + 12;
            const children = [];
            for (let i = 0; i < cells; i++) {
                const cell = start + buf.readUInt16BE(pointers + i * 2);
                children.push(buf.readUInt32BE(cell));
            }
            children.push(buf.readUInt32BE(h + 8));
            // Left to right: pushed in reverse so the smallest rowids come out first.
            for (let i = children.length - 1; i >= 0; i--) {
                stack.push(children[i]);
            }
        } else if (kind === 0x0d) {
            const pointers = h + 8;
            for (let i = 0; i < cells; i++) {
                let at = start + buf.readUInt16BE(pointers + i * 2);
                const [size, a] = varint(buf, at);
                at += a;
                const [rowid, b] = varint(buf, at);
                at += b;
                const payload = readPayload(buf, info, at, size, page);
                rows.push([rowid, readRecord(payload, info.encoding)]);
            }
        } else {
            throw new SqliteError(`page ${n} is not a table page (${kind})`);
        }
    }
    return rows;
}

function readPayload(buf, info, at, size, page) {
    const U = info.usable;
    const X = U - 35;
    if (size <= X) {
        return buf.subarray(at, at + size);
    }
    const M = Math.floor(((U - 12) * 32) / 255) - 23;
    const K = M + ((size - M) % (U - 4));
    const local = K <= X ? K : M;
    const parts = [buf.subarray(at, at + local)];
    let left = size - local;
    let next = buf.readUInt32BE(at + local);
    const seen = new Set();
    while (left > 0) {
        if (!next || seen.has(next)) {
            throw new SqliteError('an overflow chain is broken');
        }
        seen.add(next);
        const start = page(next);
        const take = Math.min(left, U - 4);
        parts.push(buf.subarray(start + 4, start + 4 + take));
        left -= take;
        next = buf.readUInt32BE(start);
    }
    return Buffer.concat(parts);
}

/** The schema: [{ type, name, tableName, rootPage, sql }]. */
function schema(buf) {
    const info = header(buf);
    return walkTable(buf, info, 1).map(([, v]) => ({ type: v[0], name: v[1], tableName: v[2], rootPage: v[3], sql: v[4] }));
}

/** Every row of one table, as arrays of values. */
function readTable(buf, tableName) {
    const info = header(buf);
    const entry = schema(buf).find((s) => s.type === 'table' && String(s.name).toLowerCase() === String(tableName).toLowerCase());
    if (!entry) {
        throw new SqliteError(`no table "${tableName}"`);
    }
    return walkTable(buf, info, entry.rootPage).map(([, values]) => values);
}

/**
 * VS Code's key/value table as a Map (key → text). `wanted` (optional) keeps only those keys.
 * @param {Buffer} buf
 * @param {string[]} [wanted]
 */
function readItemTable(buf, wanted) {
    const keep = wanted ? new Set(wanted) : null;
    const out = new Map();
    for (const [key, value] of readTable(buf, 'ItemTable')) {
        if (typeof key !== 'string' || (keep && !keep.has(key))) {
            continue;
        }
        out.set(key, Buffer.isBuffer(value) ? value.toString('utf8') : value == null ? null : String(value));
    }
    return out;
}

module.exports = { readItemTable, readTable, schema, varint, SqliteError };
