'use strict';

/**
 * Finding the person's files: Windows' own search index first (names and words inside, answered in well under a
 * second), and a careful walk of Downloads, Desktop, Documents and OneDrive for what the index does not cover or has
 * not seen yet. Candidates are ranked by name, words inside, and how recent they are; the best ones are then opened
 * and read locally to confirm they really are what was asked for. A wrong file is worse than "not sure".
 */

const nodePath = require('path');
const { walk, fileTime, nameWords, isPartial, isSystemName, isShortcut, isInside, powershell, psData, lastJson, when } = require('./common');
const { KINDS, nameIs, textIs } = require('./kinds');
const { textOf } = require('./text');
const { readInvoice } = require('./invoice');

const READABLE = new Set(['.pdf', '.docx', '.txt', '.md', '.rtf', '.xlsx', '.pptx', '.html', '.htm', '.csv', '.json']);

/* ---------- the Windows Search index ---------- */

const sqlText = (s) => String(s).replace(/'/g, "''");
const likeText = (s) => sqlText(s).replace(/([%_[])/g, '[$1]');
// Words for full-text search: letters, digits, spaces, dots and dashes only.
const ftsWord = (s) => String(s).replace(/[^\p{L}\p{N} .\-]/gu, '').trim();
const scopeOf = (root) => `SCOPE='file:${sqlText(root.replace(/\\/g, '/'))}'`;

/** The SystemIndex query for names and words inside; exported for tests. */
function buildSql({ roots, nameTerms = [], contentAll = [], contentAny = [], exts = null, top = 300 }) {
    const where = [`(${roots.map(scopeOf).join(' OR ')})`, "System.ItemType <> 'Directory'"];
    if (exts && exts.size) {
        where.push(`(${[...exts].map((e) => `System.FileExtension = '${sqlText(e)}'`).join(' OR ')})`);
    }
    const either = [];
    const names = [...new Set(nameTerms.map(ftsWord).filter(Boolean))];
    if (names.length) {
        either.push(...names.map((t) => `System.FileName LIKE '%${likeText(t)}%'`));
    }
    const groups = [];
    const any = [...new Set(contentAny.map(ftsWord).filter(Boolean))];
    if (any.length) {
        groups.push(`(${any.map((t) => `"${t}"`).join(' OR ')})`);
    }
    for (const t of [...new Set(contentAll.map(ftsWord).filter(Boolean))]) {
        groups.push(`"${t}"`);
    }
    if (groups.length) {
        either.push(`CONTAINS(*, '${sqlText(groups.join(' AND '))}')`);
    }
    if (either.length) {
        where.push(`(${either.join(' OR ')})`);
    }
    return `SELECT TOP ${Math.max(1, Math.min(1000, top | 0))} System.ItemUrl, System.FileAttributes FROM SystemIndex WHERE ${where.join(' AND ')} ORDER BY System.DateModified DESC`;
}

const INDEX_SCRIPT = (request) => `$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$req = ${psData(request)}
$out = [ordered]@{ ok = $false; rows = @(); covered = @(); error = '' }
try {
    $conn = New-Object -ComObject ADODB.Connection
    $conn.Open("Provider=Search.CollatorDSO;Extended Properties='Application=Windows';")
    foreach ($root in @($req.roots)) {
        $rs = New-Object -ComObject ADODB.Recordset
        $rs.Open([string]$root.sql, $conn)
        if (-not $rs.EOF) { $out.covered += [string]$root.path }
        $rs.Close()
    }
    foreach ($sql in @($req.queries)) {
        $rs = New-Object -ComObject ADODB.Recordset
        $rs.Open([string]$sql, $conn)
        while (-not $rs.EOF) {
            $attrs = 0
            try { $attrs = [int64]$rs.Fields.Item('System.FileAttributes').Value } catch { }
            $out.rows += [string]$attrs + '|' + [string]$rs.Fields.Item('System.ItemUrl').Value
            $rs.MoveNext()
        }
        $rs.Close()
    }
    $conn.Close()
    $out.ok = $true
} catch {
    $out.error = [string]$_.Exception.Message
}
$out | ConvertTo-Json -Compress
`;

/**
 * Asks the index. Resolves { ok, rows: [path], covered: Set(root lower-case) }; ok false when the index is off.
 * @param {object} ctx
 * @param {{ roots: string[], queries: string[] }} request
 */
async function askIndex(ctx, { roots, queries }) {
    if (ctx.noIndex) {
        return { ok: false, rows: [], covered: new Set(), error: 'index not used' };
    }
    const r = await powershell(ctx, INDEX_SCRIPT({ roots: roots.map((p) => ({ path: p, sql: `SELECT TOP 1 System.ItemUrl FROM SystemIndex WHERE ${scopeOf(p)}` })), queries }), { timeoutMs: 15000 });
    const json = lastJson(r.stdout);
    if (!json || !json.ok) {
        return { ok: false, rows: [], covered: new Set(), error: (json && json.error) || r.stderr || 'no answer' };
    }
    const raw = (Array.isArray(json.rows) ? json.rows : json.rows ? [json.rows] : []).filter(Boolean);
    const rows = [];
    const online = new Set();
    for (const line of raw) {
        const bar = String(line).indexOf('|');
        const attrs = Number(String(line).slice(0, bar)) || 0;
        const file = urlToPath(String(line).slice(bar + 1));
        if (!file) {
            continue;
        }
        rows.push(file);
        if (onlineOnly(attrs)) {
            online.add(file.toLowerCase());
        }
    }
    const covered = new Set((Array.isArray(json.covered) ? json.covered : json.covered ? [json.covered] : []).map((p) => String(p).toLowerCase()));
    return { ok: true, rows, covered, online };
}

/**
 * The real path of an index row. System.ItemUrl is "file:C:/Users/name/x.pdf"; System.ItemPathDisplay is NOT used
 * because it shows folders by their display names (the profile folder under the account's full name), which do not exist.
 */
function urlToPath(url) {
    const m = String(url).match(/^file:(?:\/\/\/?)?([A-Za-z]:\/.*)$/i);
    if (m) {
        return m[1].replace(/\//g, '\\');
    }
    const unc = String(url).match(/^file:\/\/([^/].*)$/i);
    return unc ? `\\\\${unc[1].replace(/\//g, '\\')}` : '';
}

/** A cloud file not on this computer (OneDrive "online-only"): reading it would download it. */
const onlineOnly = (attrs) => (attrs & 0x400000) !== 0 || (attrs & 0x40000) !== 0 || (attrs & 0x1000) !== 0;

/* ---------- finding ---------- */

/** The person's usual folders, with how deep a walk may go in each. */
function defaultRoots(ctx) {
    const d = ctx.dirs;
    return [
        { path: d.downloads, depth: 3, label: 'Downloads' },
        { path: d.desktop, depth: 3, label: 'Desktop' },
        { path: d.documents, depth: 5, label: 'Documents' },
        d.onedrive ? { path: d.onedrive, depth: 5, label: 'OneDrive', cloud: true } : null,
    ].filter(Boolean);
}

/** Words of a file's name and its folder, for matching topic words ("Cognizant/offer.pdf" mentions Cognizant). */
function nameText(file, root) {
    const rel = root ? nodePath.relative(root, file) : nodePath.basename(file);
    return ` ${nameWords(rel).join(' ')} ${rel.toLowerCase()} `;
}

const termIn = (term, text) => {
    const t = term.toLowerCase();
    return t.length <= 3 ? new RegExp(`(^|[^\\p{L}\\p{N}])${t.replace(/[.\-]/g, '\\$&')}([^\\p{L}\\p{N}]|$)`, 'u').test(text) : text.includes(t);
};

/**
 * Files that fit a query.
 * @param {{ kinds?: string[], terms?: string[], soft?: string[], exts?: Set<string>|null, window?: { from: number, to: number }|null,
 *   latest?: boolean, many?: boolean, roots?: { path, depth, label, cloud? }[], ocr?: boolean, timeMs?: number }} q
 * @returns {Promise<{ sure: object[], maybe: object[], source: string, notes: string[], looked: number }>}
 */
async function findFiles(q, ctx) {
    const started = Date.now();
    const deadline = started + (q.timeMs || 12000);
    const kinds = q.kinds || [];
    const terms = (q.terms || []).map((t) => t.toLowerCase());
    const soft = (q.soft || []).map((t) => t.toLowerCase());
    const roots = (q.roots || defaultRoots(ctx)).filter((r) => r && r.path);
    const notes = [];
    const candidates = new Map(); // lower path -> { path, root, index: bool }
    const add = (file, root, fromIndex) => {
        const key = file.toLowerCase();
        const had = candidates.get(key);
        if (had) {
            had.index = had.index || fromIndex;
        } else {
            candidates.set(key, { path: file, root, index: fromIndex });
        }
    };
    const rootOf = (file) => roots.find((r) => isInside(file, r.path));

    // 1) The index.
    const kindNameWords = kinds.flatMap((k) => KINDS[k].ask.filter((a) => !a.includes(' ') && a.length >= 2 && a !== 'memo' && a !== 'result' && a !== 'results' && a !== 'bill' && a !== 'bills' && a !== 'booking' && a !== 'offer' && a !== 'expense' && a !== 'expenses'));
    const kindContent = kinds.flatMap((k) => KINDS[k].ask.filter((a) => a.length >= 4 && !/^(memo|result|results|bill|bills|booking|bookings|offer|expense|expenses|cert|certs|pan)$/.test(a)));
    const queries = [];
    if (kinds.length || terms.length) {
        queries.push(buildSql({ roots: roots.map((r) => r.path), nameTerms: [...kindNameWords, ...terms], contentAny: kindContent, contentAll: terms, exts: q.exts }));
    }
    let index = { ok: false, rows: [], covered: new Set() };
    if (queries.length) {
        index = await askIndex(ctx, { roots: roots.map((r) => r.path), queries });
        if (index.ok) {
            for (const row of index.rows) {
                const root = rootOf(row);
                if (root && !/[\\/](node_modules|\.git|appdata)[\\/]/i.test(row)) {
                    add(row, root, true);
                    if (index.online.has(row.toLowerCase())) {
                        candidates.get(row.toLowerCase()).online = true;
                    }
                }
            }
        }
    }

    // 2) The walk: every root the index does not cover, and a shallow look at Downloads and Desktop for new arrivals.
    let looked = 0;
    const walked = [];
    for (const root of roots) {
        const covered = index.ok && index.covered.has(root.path.toLowerCase());
        const depth = covered ? (/downloads|desktop/i.test(root.label) ? 1 : -1) : root.depth;
        if (depth < 0) {
            continue;
        }
        const r = await walk(root.path, ctx, { maxDepth: depth, maxFiles: 30000, deadline: Math.min(deadline - 3000, Date.now() + 6000) });
        looked += r.files.length;
        if (r.stopped) {
            notes.push(`Looked through part of ${root.label} only (it is very large).`);
        }
        for (const f of r.files) {
            walked.push({ ...f, root, covered });
        }
    }
    for (const f of walked) {
        const nt = nameText(f.path, f.root.path);
        const nameHit = kinds.some((k) => nameIs(k, f.name)) || terms.some((t) => termIn(t, nt));
        if (nameHit || (!kinds.length && !terms.length)) {
            add(f.path, f.root, false);
        }
    }
    // Words inside, for files the index could not answer for: recent readable documents, newest first.
    if ((kinds.length || terms.length) && !index.ok) {
        const pool = walked
            .filter((f) => !f.root.cloud && READABLE.has(nodePath.extname(f.name).toLowerCase()) && f.size > 0 && f.size < 15 * 1024 * 1024)
            .filter((f) => !q.exts || q.exts.has(nodePath.extname(f.name).toLowerCase()))
            .sort((a, b) => b.time - a.time)
            .slice(0, 80);
        for (const f of pool) {
            if (Date.now() > deadline - 2500) {
                notes.push('Ran out of time reading files, so some were checked by name only.');
                break;
            }
            if (candidates.has(f.path.toLowerCase())) {
                continue;
            }
            const t = await textOf(f.path, ctx);
            const lower = t.text.toLowerCase();
            const termsOk = terms.every((term) => termIn(term, lower) || termIn(term, nameText(f.path, f.root.path)));
            const kindOk = !kinds.length || kinds.some((k) => textIs(k, t.text).yes);
            if (termsOk && kindOk && (terms.length || kinds.length)) {
                add(f.path, f.root, false);
            }
        }
    }

    // 3) Score every candidate.
    const scored = [];
    for (const c of candidates.values()) {
        const name = nodePath.basename(c.path);
        if (isPartial(name) || isSystemName(name) || isShortcut(name)) {
            continue;
        }
        const ext = nodePath.extname(name).toLowerCase();
        if (q.exts && !q.exts.has(ext)) {
            continue;
        }
        let st;
        try {
            st = await ctx.fs.stat(c.path);
        } catch {
            continue;
        }
        if (!st.isFile()) {
            continue;
        }
        const nt = nameText(c.path, c.root.path);
        const item = {
            path: c.path,
            name,
            size: st.size,
            time: fileTime(st),
            root: c.root,
            index: c.index,
            online: !!c.online,
            kindByName: kinds.filter((k) => nameIs(k, name)),
            termsByName: terms.filter((t) => termIn(t, nt)),
            softByName: soft.filter((t) => termIn(t, nt)),
            why: [],
            score: 0,
        };
        scored.push(item);
    }
    const inWindow = (t) => !q.window || (t >= q.window.from && t < q.window.to);

    // A first score from names and times, to choose which to open and read.
    for (const it of scored) {
        it.score = it.kindByName.length * 3 + it.termsByName.length * 2 + it.softByName.length * 0.5 + recency(it.time, ctx.now());
    }
    scored.sort((a, b) => b.score - a.score || b.time - a.time);

    // 4) Read the best ones to be sure.
    const toRead = scored.filter((it) => READABLE.has(nodePath.extname(it.name).toLowerCase()) || q.ocr).slice(0, q.many ? 40 : 12);
    for (const it of toRead) {
        if (Date.now() > deadline) {
            notes.push('Ran out of time, so some files were judged by name only.');
            break;
        }
        if (it.online || (it.root.cloud && !it.index)) {
            continue; // reading an online-only OneDrive file would download it
        }
        const t = await textOf(it.path, ctx, { ocr: !!q.ocr });
        it.text = t.text;
        it.textError = t.error;
    }

    const sure = [];
    const maybe = [];
    for (const it of scored) {
        const text = it.text || '';
        const lower = text.toLowerCase();
        // Enough words to judge by: a file named "resume tips" whose text is about something else is not a resume.
        const readable = text.replace(/\s/g, '').length >= 20;
        // Topic words: each in the name/folder, or in the text, or (unread) found inside by the index.
        const termsInText = terms.filter((t) => termIn(t, lower));
        const termsOk = terms.every((t) => it.termsByName.includes(t) || termsInText.includes(t) || (it.index && it.text === undefined));
        if (!termsOk) {
            continue;
        }
        let kindOk = true;
        let kindSure = true;
        let kindWhy = '';
        if (kinds.length) {
            const byText = kinds.map((k) => ({ k, ...textIs(k, text) })).sort((a, b) => b.hits - a.hits)[0];
            if (it.kindByName.length && (!readable || byText.yes || byText.hits >= 1)) {
                kindWhy = byText.yes ? `name and contents say ${KINDS[byText.k].label}` : `name says ${KINDS[it.kindByName[0]].label}`;
            } else if (byText.yes) {
                kindWhy = `reads like ${article(KINDS[byText.k].label)}`;
            } else if (it.kindByName.length) {
                // The name says so but the text does not read like it at all.
                kindSure = false;
                kindWhy = `name says ${KINDS[it.kindByName[0]].label}, but the inside does not read like one`;
            } else if (it.index && it.text === undefined) {
                kindSure = false;
                kindWhy = 'Windows Search found the word inside';
            } else {
                kindOk = false;
            }
        }
        if (!kindOk) {
            continue;
        }
        // The time asked for: an invoice's own date counts before the file's.
        let t = it.time;
        let timeWhy = '';
        if (q.window && kinds.includes('invoice') && text) {
            const inv = readInvoice(text, it.name);
            if (inv.date) {
                t = inv.date.getTime();
                timeWhy = `dated ${inv.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
            }
        }
        if (!inWindow(t)) {
            continue;
        }
        it.score =
            (it.kindByName.length ? 3 : 0) +
            (kindWhy.startsWith('reads like') || kindWhy.startsWith('name and contents') ? 2 : 0) +
            it.termsByName.length * 2 +
            termsInText.length +
            it.softByName.length * 0.5 +
            soft.filter((s) => termIn(s, lower)).length * 0.3 +
            recency(it.time, ctx.now());
        if (kindWhy) {
            it.why.push(kindWhy);
        }
        if (terms.length) {
            const said = terms.map((term) => (it.termsByName.includes(term) ? `"${term}" in its name` : termsInText.includes(term) ? `mentions "${term}"` : `Windows Search found "${term}" inside`));
            it.why.push(said.join(', '));
        }
        it.why.push(timeWhy || `${it.root.label}, changed ${when(it.time, ctx.now())}`);
        (kindSure ? sure : maybe).push(it);
    }
    const order = q.latest ? (a, b) => b.time - a.time || b.score - a.score : (a, b) => b.score - a.score || b.time - a.time;
    sure.sort(order);
    maybe.sort(order);
    return { sure, maybe, source: index.ok ? (looked ? 'index+walk' : 'index') : 'walk', notes: [...new Set(notes)], looked, indexError: index.ok ? '' : index.error };
}

/** 0..1, newer is higher; a year old is about 0.1. */
function recency(time, now) {
    const days = Math.max(0, (now - time) / 86400000);
    return 1 / (1 + days / 40);
}

const article = (label) => (/^[aeiou]/i.test(label) ? `an ${label}` : `a ${label}`);

module.exports = { findFiles, buildSql, askIndex, defaultRoots, recency, termIn, urlToPath };
