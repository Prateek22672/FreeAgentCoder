import { promises as fsp } from 'node:fs';
import { availableParallelism } from 'node:os';
import * as path from 'node:path';
import { promisify } from 'node:util';
import * as zlib from 'node:zlib';
import { toolError, type Tool, type ToolResult } from '../tools/types';
import { displayPath } from '../workspace/types';

/**
 * Zips a folder of any size into a standard .zip with no outside program.
 *
 * Shell zips failed on big folders (4 Dec: a 59 GB data folder): Compress-Archive cannot hold files over 2 GB, a
 * foreground command was stopped at its time limit half-written, and a model "verified" the half-written file by its
 * size. This writes ZIP64 records when a size or offset passes 4 GB, stores files that are already compressed
 * (parquet, zip, images, video) instead of squeezing them again, writes to a .partial file that becomes the real name
 * only once complete, and then reads the finished archive back to prove it opens.
 */

export interface ZipOptions {
  /** Entry names start with this folder name (the archive opens to one folder); default: the folder's own name. */
  top?: string;
  /** Names (a folder or file name at any depth, or "*.ext") left out. */
  exclude?: string[];
  /** Report progress at most this often (ms). */
  progressMs?: number;
  /** Testing only: write ZIP64 records past this size instead of 4 GB. */
  zip64Limit?: number;
}

export interface ZipProgress {
  doneBytes: number;
  totalBytes: number;
  files: number;
  totalFiles: number;
  current: string;
}

export interface ZipResult {
  output: string;
  files: number;
  folders: number;
  inputBytes: number;
  outputBytes: number;
  /** Files that could not be read (in use or no permission), relative to the folder. */
  skipped: { path: string; reason: string }[];
  /** What the exclude rules left out, by name (every `node_modules` together), with sizes, for the person to know. */
  leftOut: { name: string; bytes: number; count: number }[];
  zip64: boolean;
}

export interface ZipPlan {
  files: { abs: string; rel: string; size: number; mtime: Date; store: boolean }[];
  emptyDirs: string[];
  totalBytes: number;
  /** Bytes stored as they are (already compressed) and bytes deflated. */
  storedBytes: number;
  deflatedBytes: number;
  /** A size the archive will not be bigger than. */
  estimateBytes: number;
  /** About the size it will be: stored files whole, the rest at 60% (text and tables usually do far better). */
  likelyBytes: number;
  leftOut: { name: string; bytes: number; count: number }[];
}

/** Already compressed: deflate gains almost nothing and costs minutes on big files. */
const STORED = new Set([
  'zip', 'gz', 'tgz', 'bz2', 'xz', 'zst', '7z', 'rar', 'jar', 'war', 'apk', 'aab', 'ipa', 'vsix', 'whl', 'nupkg',
  'parquet', 'orc', 'avro', 'arrow', 'feather', 'npz', 'h5', 'hdf5', 'pt', 'pth', 'ckpt', 'safetensors', 'onnx', 'tflite', 'gguf',
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'heic', 'mp3', 'mp4', 'm4a', 'm4v', 'mov', 'mkv', 'webm', 'avi', 'ogg', 'opus', 'flac', 'aac',
  'pdf', 'docx', 'xlsx', 'pptx', 'odt', 'ods', 'woff', 'woff2', 'dmg', 'msi', 'iso',
]);

const MAX32 = 0xffffffff;
const MAX16 = 0xffff;
const CHUNK = 4 * 1024 * 1024;

/** Glob-ish match of one exclude rule against a path relative to the folder. A rule starting with / is that one path. */
function excluded(rel: string, rules: string[]): boolean {
  const parts = rel.split('/');
  const name = parts.at(-1)!;
  return rules.some((rule) => {
    if (rule.startsWith('/')) return rel.toLowerCase() === rule.slice(1).toLowerCase();
    if (rule.startsWith('*.')) return name.toLowerCase().endsWith(rule.slice(1).toLowerCase());
    if (rule.includes('*')) {
      const re = new RegExp(`^${rule.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`, 'i');
      return parts.some((part) => re.test(part));
    }
    return parts.some((part) => part.toLowerCase() === rule.toLowerCase());
  });
}

async function folderBytes(dir: string): Promise<number> {
  let total = 0;
  const entries = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) total += await folderBytes(abs);
    else if (e.isFile()) total += (await fsp.stat(abs).catch(() => ({ size: 0 }))).size;
  }
  return total;
}

/** Walks the folder once: what goes in, what is left out, and how big the archive can get. */
export async function planZip(folder: string, output: string, exclude: string[] = [], signal?: AbortSignal): Promise<ZipPlan> {
  const files: ZipPlan['files'] = [];
  const emptyDirs: string[] = [];
  const left = new Map<string, { bytes: number; count: number }>();
  const outAbs = path.resolve(output).toLowerCase();
  const walk = async (dir: string, rel: string): Promise<void> => {
    if (signal?.aborted) throw new Error('Stopped');
    const entries = await fsp.readdir(dir, { withFileTypes: true });
    let kept = 0;
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const abs = path.join(dir, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      const lower = abs.toLowerCase();
      if (lower === outAbs || lower === `${outAbs}.partial`) continue;
      if (e.isSymbolicLink()) continue;
      if (excluded(r, exclude)) {
        const bytes = e.isDirectory() ? await folderBytes(abs) : (await fsp.stat(abs).catch(() => ({ size: 0 }))).size;
        const was = left.get(e.name) ?? { bytes: 0, count: 0 };
        left.set(e.name, { bytes: was.bytes + bytes, count: was.count + 1 });
        continue;
      }
      if (e.isDirectory()) {
        kept++;
        await walk(abs, r);
      } else if (e.isFile()) {
        const st = await fsp.stat(abs).catch(() => undefined);
        if (!st) continue;
        kept++;
        const ext = path.extname(e.name).slice(1).toLowerCase();
        files.push({ abs, rel: r, size: st.size, mtime: st.mtime, store: STORED.has(ext) || st.size === 0 });
      }
    }
    if (!kept && rel) emptyDirs.push(rel);
  };
  await walk(folder, '');
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  const storedBytes = files.filter((f) => f.store).reduce((sum, f) => sum + f.size, 0);
  const deflatedBytes = totalBytes - storedBytes;
  // Deflate never grows data by more than a few bytes a block; headers add ~150 bytes a file.
  const overhead = files.length * 200 + 1024 * 1024;
  const estimateBytes = Math.ceil(totalBytes * 1.001) + overhead;
  const likelyBytes = storedBytes + Math.ceil(deflatedBytes * 0.6) + overhead;
  const leftOut = [...left].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.bytes - a.bytes);
  return { files, emptyDirs, totalBytes, storedBytes, deflatedBytes, estimateBytes, likelyBytes, leftOut };
}

/** Free bytes on the drive that holds `dir`, or undefined when it cannot be told. */
export async function freeBytes(dir: string): Promise<number | undefined> {
  try {
    const st = await fsp.statfs(dir);
    return Number(st.bavail) * Number(st.bsize);
  } catch {
    return undefined;
  }
}

let table: Uint32Array | undefined;
function crcFallback(buf: Buffer, crc: number): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let c = ~crc >>> 0;
  for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  return ~c >>> 0;
}
const nativeCrc = (zlib as unknown as { crc32?: (data: Buffer, value?: number) => number }).crc32;
const crc32 = (buf: Buffer, crc: number): number => (nativeCrc ? nativeCrc(buf, crc) : crcFallback(buf, crc));

function dosTime(d: Date): { time: number; date: number } {
  const year = Math.max(1980, d.getFullYear());
  return {
    time: ((d.getHours() & 0x1f) << 11) | ((d.getMinutes() & 0x3f) << 5) | ((d.getSeconds() >> 1) & 0x1f),
    date: (((year - 1980) & 0x7f) << 9) | (((d.getMonth() + 1) & 0xf) << 5) | (d.getDate() & 0x1f),
  };
}

interface Entry {
  name: Buffer;
  utf8: boolean;
  method: number;
  crc: number;
  compressed: number;
  size: number;
  offset: number;
  time: number;
  date: number;
  dir: boolean;
  /** The local header carries ZIP64 sizes, so the directory entry does too. */
  zip64Local?: boolean;
}

/** A failure writing the archive (a full disk): never a reason to skip one file and carry on. */
class WriteError extends Error {}

/** Writes at an explicit position, so a local header can be filled in once its file is written. */
class Out {
  pos = 0;
  constructor(private readonly fh: fsp.FileHandle) {}
  async write(buf: Buffer): Promise<void> {
    await this.writeAt(buf, this.pos);
    this.pos += buf.length;
  }
  async writeAt(buf: Buffer, at: number): Promise<void> {
    let done = 0;
    try {
      while (done < buf.length) {
        const { bytesWritten } = await this.fh.write(buf, done, buf.length - done, at + done);
        done += bytesWritten;
      }
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      throw new WriteError(code === 'ENOSPC' ? 'The drive ran out of space while writing the archive.' : `Could not write the archive: ${(err as Error).message}`);
    }
  }
}

function localHeader(e: Entry, zip64: boolean): Buffer {
  const extra = zip64 ? Buffer.alloc(20) : Buffer.alloc(0);
  if (zip64) {
    extra.writeUInt16LE(0x0001, 0);
    extra.writeUInt16LE(16, 2);
    extra.writeBigUInt64LE(BigInt(e.size), 4);
    extra.writeBigUInt64LE(BigInt(e.compressed), 12);
  }
  const h = Buffer.alloc(30);
  h.writeUInt32LE(0x04034b50, 0);
  h.writeUInt16LE(zip64 ? 45 : 20, 4);
  h.writeUInt16LE(e.utf8 ? 0x0800 : 0, 6);
  h.writeUInt16LE(e.method, 8);
  h.writeUInt16LE(e.time, 10);
  h.writeUInt16LE(e.date, 12);
  h.writeUInt32LE(e.crc, 14);
  h.writeUInt32LE(zip64 ? MAX32 : e.compressed, 18);
  h.writeUInt32LE(zip64 ? MAX32 : e.size, 22);
  h.writeUInt16LE(e.name.length, 26);
  h.writeUInt16LE(extra.length, 28);
  return Buffer.concat([h, e.name, extra]);
}

function centralHeader(e: Entry, limit: number): Buffer {
  const bigSize = e.size >= limit || e.compressed >= limit || !!e.zip64Local;
  const bigOffset = e.offset >= limit;
  const fields: bigint[] = [];
  if (bigSize) fields.push(BigInt(e.size), BigInt(e.compressed));
  if (bigOffset) fields.push(BigInt(e.offset));
  const extra = Buffer.alloc(fields.length ? 4 + fields.length * 8 : 0);
  if (fields.length) {
    extra.writeUInt16LE(0x0001, 0);
    extra.writeUInt16LE(fields.length * 8, 2);
    fields.forEach((v, i) => extra.writeBigUInt64LE(v, 4 + i * 8));
  }
  const h = Buffer.alloc(46);
  h.writeUInt32LE(0x02014b50, 0);
  h.writeUInt16LE((3 << 8) | (fields.length ? 45 : 20), 4); // made by: Unix layout, so permissions below are read
  h.writeUInt16LE(fields.length ? 45 : 20, 6);
  h.writeUInt16LE(e.utf8 ? 0x0800 : 0, 8);
  h.writeUInt16LE(e.method, 10);
  h.writeUInt16LE(e.time, 12);
  h.writeUInt16LE(e.date, 14);
  h.writeUInt32LE(e.crc, 16);
  h.writeUInt32LE(bigSize ? MAX32 : e.compressed, 20);
  h.writeUInt32LE(bigSize ? MAX32 : e.size, 24);
  h.writeUInt16LE(e.name.length, 28);
  h.writeUInt16LE(extra.length, 30);
  h.writeUInt16LE(0, 32);
  h.writeUInt16LE(0, 34);
  h.writeUInt16LE(0, 36);
  // rw-r--r-- files, rwxr-xr-x folders, plus the DOS folder bit.
  h.writeUInt32LE((((e.dir ? 0o40755 : 0o100644) << 16) | (e.dir ? 0x10 : 0)) >>> 0, 38);
  h.writeUInt32LE(bigOffset ? MAX32 : e.offset, 42);
  return Buffer.concat([h, e.name, extra]);
}

function endRecords(count: number, cdOffset: number, cdSize: number, limit: number): Buffer {
  const zip64 = count >= MAX16 || cdOffset >= limit || cdSize >= limit;
  const parts: Buffer[] = [];
  if (zip64) {
    const rec = Buffer.alloc(56);
    rec.writeUInt32LE(0x06064b50, 0);
    rec.writeBigUInt64LE(44n, 4);
    rec.writeUInt16LE((3 << 8) | 45, 12);
    rec.writeUInt16LE(45, 14);
    rec.writeUInt32LE(0, 16);
    rec.writeUInt32LE(0, 20);
    rec.writeBigUInt64LE(BigInt(count), 24);
    rec.writeBigUInt64LE(BigInt(count), 32);
    rec.writeBigUInt64LE(BigInt(cdSize), 40);
    rec.writeBigUInt64LE(BigInt(cdOffset), 48);
    const loc = Buffer.alloc(20);
    loc.writeUInt32LE(0x07064b50, 0);
    loc.writeUInt32LE(0, 4);
    loc.writeBigUInt64LE(BigInt(cdOffset + cdSize), 8);
    loc.writeUInt32LE(1, 16);
    parts.push(rec, loc);
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(zip64 ? MAX16 : count, 8);
  end.writeUInt16LE(zip64 ? MAX16 : count, 10);
  end.writeUInt32LE(zip64 ? MAX32 : cdSize, 12);
  end.writeUInt32LE(zip64 ? MAX32 : cdOffset, 16);
  parts.push(end);
  return Buffer.concat(parts);
}

/**
 * Fastest deflate setting: on text and tables it gives up only a few percent of size to level 6 and runs about three
 * times faster. Already-compressed files are not deflated at all.
 */
const LEVEL = 1;
const deflateRaw = promisify(zlib.deflateRaw) as (buf: Buffer, opts: zlib.ZlibOptions) => Promise<Buffer>;

/** One 4 MB piece of a file, compressed (or not) and ready to write in order. */
interface Piece {
  file: number;
  data?: Buffer;
  raw: number;
  /** The file's last piece: its CRC and size are final. */
  last: boolean;
  crc: number;
  size: number;
  error?: NodeJS.ErrnoException;
}

/**
 * Reads every file in order in 4 MB pieces and starts compressing each piece at once, so several pieces deflate on
 * separate threads while the writer is still busy with earlier ones (how pigz is fast). Each piece is its own deflate
 * stream ending on a sync flush, and only a file's last piece ends with the final block, so the pieces joined in
 * order are one valid deflate stream. Yields `{ job }`: an async generator would otherwise wait on each promise.
 */
async function* pieces(files: ZipPlan['files'], signal?: AbortSignal): AsyncGenerator<{ job: Promise<Piece> }> {
  for (let i = 0; i < files.length; i++) {
    const file = files[i]!;
    let fh: fsp.FileHandle | undefined;
    try {
      fh = await fsp.open(file.abs, 'r');
      let crc = 0;
      let size = 0;
      for (;;) {
        if (signal?.aborted) throw new Error('Stopped');
        const buf = Buffer.allocUnsafe(CHUNK);
        const { bytesRead } = await fh.read(buf, 0, CHUNK, size);
        const data = buf.subarray(0, bytesRead);
        crc = crc32(data, crc);
        size += bytesRead;
        const last = bytesRead < CHUNK;
        const piece = { file: i, raw: bytesRead, last, crc, size };
        const job = file.store
          ? Promise.resolve<Piece>({ ...piece, data })
          : deflateRaw(data, { level: LEVEL, finishFlush: last ? zlib.constants.Z_FINISH : zlib.constants.Z_SYNC_FLUSH }).then((out): Piece => ({ ...piece, data: out }));
        yield { job };
        if (last) break;
      }
    } catch (err) {
      if ((err as Error).message === 'Stopped') throw err;
      // Unreadable (in use, no permission): the writer drops whatever it wrote of this file and carries on.
      yield { job: Promise.resolve<Piece>({ file: i, raw: 0, last: true, crc: 0, size: 0, error: err as NodeJS.ErrnoException }) };
    } finally {
      await fh?.close().catch(() => undefined);
    }
  }
}

/** Keeps up to `k` pieces compressing ahead of the one being written, and hands them over in order. */
async function* ahead(source: AsyncGenerator<{ job: Promise<Piece> }>, k: number): AsyncGenerator<Piece> {
  const queue: Promise<Piece>[] = [];
  try {
    for await (const { job } of source) {
      job.catch(() => undefined); // A stop can leave a job no one waits for.
      queue.push(job);
      if (queue.length >= k) yield await queue.shift()!;
    }
    while (queue.length) yield await queue.shift()!;
  } finally {
    await source.return(undefined).catch(() => undefined);
  }
}

/** Pieces in flight: enough to keep every compression thread busy without holding much memory (4 MB each). */
function parallelism(): number {
  const cores = typeof availableParallelism === 'function' ? availableParallelism() : 4;
  return Math.max(2, Math.min(8, cores));
}

/**
 * Zips `folder` into `output`. Writes `output.partial` and renames it when complete and checked; a stop or a failure
 * removes the partial file, so a half-written archive never sits under the real name.
 */
export async function zipFolder(
  folder: string,
  output: string,
  opts: ZipOptions = {},
  onProgress?: (p: ZipProgress) => void,
  signal?: AbortSignal,
  planned?: ZipPlan,
): Promise<ZipResult> {
  const limit = opts.zip64Limit ?? MAX32;
  const plan = planned ?? (await planZip(folder, output, opts.exclude));
  const top = (opts.top ?? path.basename(path.resolve(folder))).replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const partial = `${output}.partial`;
  await fsp.mkdir(path.dirname(path.resolve(output)), { recursive: true });
  const fh = await fsp.open(partial, 'w');
  const out = new Out(fh);
  const entries: Entry[] = [];
  const skipped: ZipResult['skipped'] = [];
  let doneBytes = 0;
  let files = 0;
  let last = 0;
  const report = (current: string, force = false) => {
    const now = Date.now();
    if (!onProgress || (!force && now - last < (opts.progressMs ?? 1000))) return;
    last = now;
    onProgress({ doneBytes, totalBytes: plan.totalBytes, files, totalFiles: plan.files.length, current });
  };
  const nameOf = (rel: string, dir = false) => {
    const full = top ? `${top}/${rel}` : rel;
    const name = Buffer.from(dir ? `${full}/` : full, 'utf8');
    return { name, utf8: /[^\x20-\x7e]/.test(full) };
  };
  try {
    if (top) {
      const { name, utf8 } = { name: Buffer.from(`${top}/`, 'utf8'), utf8: /[^\x20-\x7e]/.test(top) };
      const { time, date } = dosTime(new Date());
      const e: Entry = { name, utf8, method: 0, crc: 0, compressed: 0, size: 0, offset: out.pos, time, date, dir: true };
      await out.write(localHeader(e, false));
      entries.push(e);
    }
    for (const rel of plan.emptyDirs) {
      const { name, utf8 } = nameOf(rel, true);
      const { time, date } = dosTime(new Date());
      const e: Entry = { name, utf8, method: 0, crc: 0, compressed: 0, size: 0, offset: out.pos, time, date, dir: true };
      await out.write(localHeader(e, false));
      entries.push(e);
    }
    // The file being written: its entry, where its header is, and what was done before it (to rewind a failed one).
    let cur: { index: number; e: Entry; headerAt: number; before: number; zip64: boolean } | undefined;
    for await (const piece of ahead(pieces(plan.files, signal), parallelism())) {
      if (signal?.aborted) throw new Error('Stopped');
      const file = plan.files[piece.file]!;
      if (cur?.index !== piece.file) {
        report(file.rel);
        const { name, utf8 } = nameOf(file.rel);
        const { time, date } = dosTime(file.mtime);
        // ZIP64 in the local header whenever the file could pass 4 GB, decided before writing (deflate can add a little).
        const zip64 = file.size >= Math.floor(limit * 0.98);
        const e: Entry = { name, utf8, method: file.store ? 0 : 8, crc: 0, compressed: 0, size: file.size, offset: out.pos, time, date, dir: false, zip64Local: zip64 };
        cur = { index: piece.file, e, headerAt: out.pos, before: doneBytes, zip64 };
        await out.write(localHeader(e, zip64));
      }
      const { e, headerAt, before, zip64 } = cur;
      if (piece.error) {
        // Unreadable (in use, no permission): rewind over what was written of it and carry on without it.
        out.pos = headerAt;
        doneBytes = before + file.size;
        skipped.push({ path: file.rel, reason: piece.error.code ?? piece.error.message });
        continue;
      }
      if (piece.data?.length) await out.write(piece.data);
      e.compressed += piece.data?.length ?? 0;
      doneBytes += piece.raw;
      report(file.rel);
      if (!piece.last) continue;
      e.crc = piece.crc;
      e.size = piece.size;
      if (!zip64 && (e.size >= limit || e.compressed >= limit)) throw new Error(`${file.rel} grew past 4 GB while it was being zipped.`);
      await out.writeAt(localHeader(e, zip64), headerAt);
      entries.push(e);
      files++;
    }
    const cdOffset = out.pos;
    for (const e of entries) await out.write(centralHeader(e, limit));
    const cdSize = out.pos - cdOffset;
    await out.write(endRecords(entries.length, cdOffset, cdSize, limit));
    await fh.truncate(out.pos);
    await fh.sync().catch(() => undefined);
    await fh.close();
    report('', true);
    const check = await checkZip(partial);
    if (!check.ok) throw new Error(`The archive did not read back: ${check.problem}`);
    if (check.entries !== entries.length) throw new Error(`The archive lists ${check.entries} entries, but ${entries.length} were written.`);
    await fsp.rm(output, { force: true });
    await fsp.rename(partial, output);
    return {
      output,
      files,
      folders: entries.filter((e) => e.dir).length,
      inputBytes: plan.totalBytes,
      outputBytes: out.pos,
      skipped,
      leftOut: plan.leftOut,
      zip64: out.pos >= limit || entries.length >= MAX16 || entries.some((e) => e.size >= limit || e.compressed >= limit || e.offset >= limit),
    };
  } catch (err) {
    await fh.close().catch(() => undefined);
    await fsp.rm(partial, { force: true }).catch(() => undefined);
    throw err;
  }
}

export interface ZipCheck {
  ok: boolean;
  entries: number;
  problem?: string;
}

/**
 * Reads an archive's directory back: the end record (and its ZIP64 record), every directory entry, and the local
 * header each one points to. A half-written file fails here ("no end record"), which is exactly how the archives
 * of 4 Dec were broken while a model called them done.
 */
export async function checkZip(file: string): Promise<ZipCheck> {
  let fh: fsp.FileHandle | undefined;
  try {
    fh = await fsp.open(file, 'r');
    const { size } = await fh.stat();
    if (size < 22) return { ok: false, entries: 0, problem: 'too small to be a zip' };
    const tailLen = Math.min(size, 22 + 0xffff + 20);
    const tail = Buffer.alloc(tailLen);
    await fh.read(tail, 0, tailLen, size - tailLen);
    let at = -1;
    for (let i = tailLen - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === 0x06054b50) { at = i; break; }
    }
    if (at < 0) return { ok: false, entries: 0, problem: 'no end record (the file was not finished)' };
    let count = tail.readUInt16LE(at + 10);
    let cdSize = tail.readUInt32LE(at + 12);
    let cdOffset = tail.readUInt32LE(at + 16);
    if (count === MAX16 || cdSize === MAX32 || cdOffset === MAX32) {
      const locAt = at - 20;
      if (locAt < 0 || tail.readUInt32LE(locAt) !== 0x07064b50) return { ok: false, entries: 0, problem: 'ZIP64 locator missing' };
      const recOffset = Number(tail.readBigUInt64LE(locAt + 8));
      const rec = Buffer.alloc(56);
      await fh.read(rec, 0, 56, recOffset);
      if (rec.readUInt32LE(0) !== 0x06064b50) return { ok: false, entries: 0, problem: 'ZIP64 end record missing' };
      count = Number(rec.readBigUInt64LE(32));
      cdSize = Number(rec.readBigUInt64LE(40));
      cdOffset = Number(rec.readBigUInt64LE(48));
    }
    if (cdOffset + cdSize > size) return { ok: false, entries: 0, problem: 'the directory points past the end of the file' };
    const cd = Buffer.alloc(cdSize);
    await fh.read(cd, 0, cdSize, cdOffset);
    let p = 0;
    const sig = Buffer.alloc(4);
    for (let i = 0; i < count; i++) {
      if (p + 46 > cd.length || cd.readUInt32LE(p) !== 0x02014b50) return { ok: false, entries: i, problem: `directory entry ${i + 1} is damaged` };
      const nameLen = cd.readUInt16LE(p + 28);
      const extraLen = cd.readUInt16LE(p + 30);
      const commentLen = cd.readUInt16LE(p + 32);
      let offset = cd.readUInt32LE(p + 42);
      let compressed = cd.readUInt32LE(p + 20);
      const usize = cd.readUInt32LE(p + 24);
      if (offset === MAX32 || compressed === MAX32 || usize === MAX32) {
        const extra = cd.subarray(p + 46 + nameLen, p + 46 + nameLen + extraLen);
        for (let q = 0; q + 4 <= extra.length; ) {
          const id = extra.readUInt16LE(q);
          const len = extra.readUInt16LE(q + 2);
          if (id === 0x0001) {
            let r = q + 4;
            if (usize === MAX32) r += 8;
            if (compressed === MAX32) { compressed = Number(extra.readBigUInt64LE(r)); r += 8; }
            if (offset === MAX32) offset = Number(extra.readBigUInt64LE(r));
          }
          q += 4 + len;
        }
      }
      if (offset + compressed > size) return { ok: false, entries: i, problem: `entry ${i + 1} runs past the end of the file` };
      await fh.read(sig, 0, 4, offset);
      if (sig.readUInt32LE(0) !== 0x04034b50) return { ok: false, entries: i, problem: `entry ${i + 1} does not start where the directory says` };
      p += 46 + nameLen + extraLen + commentLen;
    }
    return { ok: true, entries: count };
  } catch (err) {
    return { ok: false, entries: 0, problem: (err as Error).message };
  } finally {
    await fh?.close().catch(() => undefined);
  }
}

export function gb(bytes: number): string {
  return bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : bytes >= 1024 ** 2 ? `${Math.round(bytes / 1024 ** 2)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function duration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${Math.max(1, s)} s`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

// ---------------------------------------------------------------- the make_zip tool

/**
 * What a project makes when it builds (dist/, coverage/; build/ for Create React App and Docusaurus), beside each
 * package.json with a build script, as exact paths: rebuildable, and stale by the time anyone opens the zip. A real
 * user's zip of their site carried its old dist/ (20 Dec). A build/ folder of icons (Electron) stays: only a known
 * builder's is its output.
 */
export async function buildOutputs(folderAbs: string): Promise<string[]> {
  const out: string[] = [];
  const look = async (rel: string, depth: number): Promise<void> => {
    const dir = rel ? path.join(folderAbs, rel) : folderAbs;
    const manifest = await fsp.readFile(path.join(dir, 'package.json'), 'utf8').catch(() => undefined);
    if (manifest) {
      let build = '';
      try {
        build = String((JSON.parse(manifest) as { scripts?: Record<string, string> }).scripts?.build ?? '');
      } catch {
        /* not a manifest we can read */
      }
      if (build) {
        const names = ['dist', 'coverage', ...(/react-scripts|craco|docusaurus/.test(build) ? ['build'] : [])];
        for (const name of names) {
          if ((await fsp.stat(path.join(dir, name)).catch(() => undefined))?.isDirectory()) out.push(`/${rel ? `${rel}/` : ''}${name}`);
        }
      }
    }
    if (depth >= 2) return;
    for (const e of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (e.isDirectory() && !e.name.startsWith('.') && !['node_modules', 'dist', 'build', 'coverage', 'vendor'].includes(e.name)) await look(rel ? `${rel}/${e.name}` : e.name, depth + 1);
    }
  };
  await look('', 0);
  return out;
}

/** Left out unless asked: history, installed packages, caches, and secrets (zips get shared). */
export const ZIP_LEAVE_OUT = [
  '.git', 'node_modules', '.venv', 'venv', '__pycache__', '.pytest_cache', '.mypy_cache', '.next', '.turbo', '.parcel-cache',
  '.freeagentcoder', '.env', '.env.local', '.env.*.local', '.env.production', '.env.development', 'cookies*.txt', '.DS_Store', 'Thumbs.db',
];

interface MakeZipArgs {
  folder: string;
  output?: string;
  keep_all?: boolean;
  exclude?: string[];
  contents_only?: boolean;
}

/** Where the archive goes: the named file, `<name>.zip` inside a named folder, or next to the folder. */
async function outputFor(folderAbs: string, output: string | undefined, resolve: (p: string) => string): Promise<string> {
  if (!output) return `${folderAbs.replace(/[\\/]+$/, '')}.zip`;
  const abs = resolve(output);
  const st = await fsp.stat(abs).catch(() => undefined);
  if (st?.isDirectory()) return path.join(abs, `${path.basename(folderAbs)}.zip`);
  return /\.zip$/i.test(abs) ? abs : `${abs}.zip`;
}

/** The biggest top-level parts, so a "not enough room" answer says what could be left out. */
function biggestParts(plan: ZipPlan, n = 5): string {
  const sizes = new Map<string, number>();
  for (const f of plan.files) {
    const top = f.rel.split('/')[0]!;
    sizes.set(top, (sizes.get(top) ?? 0) + f.size);
  }
  return [...sizes].sort((a, b) => b[1] - a[1]).slice(0, n).map(([name, bytes]) => `${name} (${gb(bytes)})`).join(', ');
}

export function makeZipTool(): Tool<MakeZipArgs> {
  return {
    name: 'make_zip',
    description:
      'Zip a folder into a .zip of any size (files over 2 GB, archives over 4 GB), with live progress and no time limit, then read the finished archive back to prove it opens. Use it for every zip, never a shell zip (Compress-Archive, tar, zip, 7z, Python zipfile): those break on big folders or get cut off by the command time limit. Leaves out .git, node_modules, virtual envs, caches, build output (dist) and .env files unless keep_all. Checks the drive has room first. It returns only when the archive is finished and checked, so there is nothing to poll or verify afterwards.',
    parameters: {
      type: 'object',
      properties: {
        folder: { type: 'string', description: 'The folder to zip (relative to the project, or absolute)' },
        output: { type: 'string', description: 'Where to write the .zip (a file or a folder). Default: next to the folder, named after it' },
        keep_all: { type: 'boolean', description: 'Also pack .git, node_modules, virtual envs, caches, build output and .env files. Default false' },
        exclude: { type: 'array', items: { type: 'string' }, description: 'More to leave out: a file or folder name at any depth, or *.ext' },
        contents_only: { type: 'boolean', description: "Put the folder's contents at the top of the archive instead of the folder itself (AWS Lambda, browser-extension uploads). Default false" },
      },
      required: ['folder'],
    },
    kind: 'write',
    label: (a, ws) => `Zip ${displayPath(ws, ws.resolve(a.folder || '.'))}`,
    paths: (a, ws) => [ws.resolve(a.folder || '.'), ...(a.output ? [ws.resolve(a.output)] : [])],
    async prepare(args, ctx) {
      const ws = ctx.workspace;
      const folderAbs = ws.resolve(args.folder || '.');
      const shown = displayPath(ws, folderAbs);
      const st = await fsp.stat(folderAbs).catch(() => undefined);
      if (!st) return toolError(`There is no folder at ${shown}.`);
      if (!st.isDirectory()) return toolError(`${shown} is a file, not a folder: give the folder that holds it.`);
      const output = await outputFor(folderAbs, args.output, (p) => ws.resolve(p));
      const exclude = [...(args.keep_all ? [] : [...ZIP_LEAVE_OUT, ...(await buildOutputs(folderAbs))]), ...(args.exclude ?? [])];
      let plan: ZipPlan;
      try {
        plan = await planZip(folderAbs, output, exclude, ctx.signal);
      } catch (err) {
        return toolError(`Could not read ${shown}: ${(err as Error).message}`);
      }
      if (!plan.files.length) return toolError(`Nothing to zip in ${shown}${plan.leftOut.length ? ` once ${plan.leftOut.map((l) => l.name).join(', ')} are left out (keep_all: true packs them)` : ''}.`);
      // Room: what the old attempt left behind is freed first, a good older archive only once the new one is done.
      const stale = await fsp.stat(`${output}.partial`).catch(() => undefined);
      const old = await fsp.stat(output).catch(() => undefined);
      const oldBroken = old ? !(await checkZip(output)).ok : false;
      const free = await freeBytes(path.dirname(output));
      const room = free === undefined ? undefined : free + (stale?.size ?? 0) + (oldBroken ? old!.size : 0);
      // 2 GB always stays free: a zip that fills the system drive would stall Windows itself.
      const need = plan.likelyBytes + 2 * 1024 ** 3;
      if (room !== undefined && room < need) {
        return toolError(
          `Not enough room: the zip of ${shown} (${gb(plan.totalBytes)} in ${plan.files.length} files) needs about ${gb(plan.likelyBytes)}, ` +
            `and the drive holding ${displayPath(ws, path.dirname(output))} has ${gb(room)} free. Nothing was written.\n` +
            `Biggest parts: ${biggestParts(plan)}.\n` +
            'Ask the person which to do: free space on that drive, write the zip to another drive (output, e.g. "D:\\backups"), or leave big parts out (exclude).',
        );
      }
      const tight = room !== undefined && room < plan.estimateBytes + 512 * 1024 ** 2;
      return {
        preview: { type: 'text', text: `Zip ${shown} (${gb(plan.totalBytes)}, ${plan.files.length} files) into ${displayPath(ws, output)}` },
        run: async (): Promise<ToolResult> => {
          const started = Date.now();
          await fsp.rm(`${output}.partial`, { force: true }).catch(() => undefined);
          if (oldBroken) await fsp.rm(output, { force: true }).catch(() => undefined);
          ctx.onOutput?.(`Zipping ${shown}: ${gb(plan.totalBytes)} in ${plan.files.length} files into ${displayPath(ws, output)}\n`);
          let result: ZipResult;
          try {
            result = await zipFolder(
              folderAbs,
              output,
              { exclude, top: args.contents_only ? '' : undefined, progressMs: 5000 },
              (p) => {
                if (!p.totalBytes) return;
                const spent = Date.now() - started;
                const left = p.doneBytes > 0 ? (spent / p.doneBytes) * (p.totalBytes - p.doneBytes) : 0;
                const pct = Math.floor((p.doneBytes / p.totalBytes) * 100);
                ctx.onOutput?.(`${gb(p.doneBytes)} of ${gb(p.totalBytes)} (${pct}%) · ${p.files} of ${p.totalFiles} files${p.doneBytes > 0 && pct < 100 ? ` · about ${duration(left)} left` : ''}\n`);
              },
              ctx.signal,
              plan,
            );
          } catch (err) {
            const stopped = ctx.signal.aborted || (err as Error).message === 'Stopped';
            const why = stopped ? 'It was stopped.' : (err as Error).message;
            return toolError(`The zip of ${shown} did not finish: ${why} The half-written file was removed, so nothing broken is left under ${displayPath(ws, output)}.${!stopped && tight ? ' The drive was nearly full: free some space or write to another drive (output).' : ''}`);
          }
          const lines = [
            `Done: ${displayPath(ws, output)} is finished and checked (read back after writing; it opens and lists all ${result.files} files).`,
            `${gb(result.outputBytes)} from ${gb(result.inputBytes)} of files, in ${duration(Date.now() - started)}.${result.zip64 ? ' Over 4 GB, so it uses ZIP64, which Windows, macOS, 7-Zip and Python all open.' : ''}`,
          ];
          if (old && !oldBroken) lines.push(`It replaced the older ${path.basename(output)} that was there.`);
          if (oldBroken) lines.push(`A broken ${path.basename(output)} from an earlier attempt was removed first.`);
          if (result.leftOut.length) {
            lines.push(`Left out: ${result.leftOut.map((l) => `${l.name}${l.count > 1 ? ` ×${l.count}` : ''} (${gb(l.bytes)})`).join(', ')}. Tell the person, and zip again with keep_all: true only if they want those in.`);
          }
          if (result.skipped.length) {
            lines.push(`Could not read ${result.skipped.length} file${result.skipped.length > 1 ? 's' : ''} (in use or no permission), left out: ${result.skipped.slice(0, 10).map((s) => `${s.path} (${s.reason})`).join(', ')}${result.skipped.length > 10 ? ', …' : ''}.`);
          }
          lines.push('Nothing more to check or wait for.');
          const text = lines.join('\n');
          return { content: text, summary: `${path.basename(output)} · ${gb(result.outputBytes)} · checked`, display: { type: 'text', text } };
        },
      };
    },
  };
}

/**
 * A shell command that makes a zip, while make_zip is offered. The 4 Dec run tried Compress-Archive (fails past 2 GB),
 * tar and Python zipfile in turn; each was cut off at the time limit or stopped, leaving a broken file.
 */
export function zipCommandMistake(command: string, offered?: ReadonlySet<string>): string | undefined {
  if (!offered?.has('make_zip')) return undefined;
  const c = command;
  const makes =
    /\bCompress-Archive\b/i.test(c) ||
    /\bZipFile\]::CreateFromDirectory\b/i.test(c) ||
    // Create is a lower-case c (-C is the folder to work in, as in an extract).
    (/\btar(?:\.exe)?\b/i.test(c) && /\.zip\b/i.test(c) && (/\s-[a-zA-Z]*c[a-zA-Z]*\b/.test(c) || /\s--create\b/.test(c))) ||
    /(?:^|[\s;&|("'])zip(?:\.exe)?\s+(?:-\S+\s+)*["']?[^\s"']+\.zip\b/i.test(c) ||
    /(?:^|[\s;&|("'\\/])7z(?:a|r)?(?:\.exe)?["']?\s+a\s/i.test(c) ||
    /\bshutil\.make_archive\s*\(/.test(c) ||
    /\bzipfile\.ZipFile\s*\([^)]*,\s*(?:mode\s*=\s*)?['"][wax]['"]/.test(c) ||
    /-m\s+zipfile\s+(?:-c|--create)\b/.test(c);
  if (!makes) return undefined;
  return 'Zip with the make_zip tool, not a shell command: make_zip handles any size (files over 2 GB, archives over 4 GB), shows progress, has no time limit, and checks that the finished archive opens. Shell zips break on big folders or get cut off at the command time limit, leaving a broken file. Call make_zip with the folder (and output for where the .zip goes; contents_only: true when the files must sit at the top of the archive).';
}
