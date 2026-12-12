'use strict';

/**
 * "compare resume_v1.docx and resume_v2.pdf", "what changed between these two offer letters", "dono file mein kya
 * farak hai". Two documents (PDF, Word, text, Excel, even one of each) are read locally and compared line by line:
 * lines added, removed, and changed (a removed and an added line that are mostly the same words). Looks only.
 */

const nodePath = require('path');
const { base, words, hasWord, walk, pathsIn } = require('./common');
const { textOf } = require('./text');
const { defaultRoots } = require('./search');

function match(text) {
    const ws = words(text);
    const joined = ` ${ws.join(' ')} `;
    const verb = hasWord(ws, ['compare', 'comparison', 'diff', 'difference', 'differences', 'farak', 'fark', 'antar']) || /\bwhat (has )?changed\b|\bwhats? different\b|\bkya badla\b|\bkya farak\b/.test(joined);
    if (!verb) {
        return null;
    }
    const files = fileRefs(text);
    const docWords = /\b(files?|documents?|docs?|pdfs?|versions?|resumes?|letters?|contracts?|drafts?|offer letters?|sheets?)\b/.test(joined);
    if (files.length >= 2) {
        return { score: 0.93, params: { text: String(text), files } };
    }
    if (docWords) {
        return { score: 0.75, params: { text: String(text), files } };
    }
    return null;
}

/** File names or paths written in a request: quoted ones, paths, and words ending in a document extension. */
function fileRefs(text) {
    const s = String(text);
    const out = [];
    for (const m of s.matchAll(/["“']([^"“”']+\.[A-Za-z0-9]{2,5})["”']/g)) {
        out.push(m[1]);
    }
    if (out.length < 2) {
        for (const p of pathsIn(s)) {
            if (/\.[A-Za-z0-9]{2,5}$/.test(p) && !out.includes(p)) {
                out.push(p);
            }
        }
    }
    if (out.length < 2) {
        for (const m of s.matchAll(/(?:^|[\s,])([^\s,"“”']+\.(?:pdf|docx|txt|md|rtf|xlsx|csv|pptx|html?))(?=$|[\s,.?!])/gi)) {
            if (!out.some((o) => o.toLowerCase().endsWith(m[1].toLowerCase()))) {
                out.push(m[1]);
            }
        }
    }
    return out.slice(0, 2);
}

/** A file by path, or by name in the person's usual folders: { path } or { many: [...] } or { none: true }. */
async function locate(ref, ctx) {
    if (nodePath.isAbsolute(ref)) {
        try {
            if ((await ctx.fs.stat(ref)).isFile()) {
                return { path: ref };
            }
        } catch {
            return { none: true };
        }
    }
    const want = nodePath.basename(ref).toLowerCase();
    const hits = [];
    for (const root of defaultRoots(ctx)) {
        const r = await walk(root.path, ctx, { maxDepth: 4, maxFiles: 30000, deadline: Date.now() + 4000 });
        for (const f of r.files) {
            if (f.name.toLowerCase() === want) {
                hits.push(f);
            }
        }
    }
    if (hits.length === 1) {
        return { path: hits[0].path };
    }
    if (hits.length > 1) {
        return { many: hits.sort((a, b) => b.time - a.time).map((h) => h.path) };
    }
    return { none: true };
}

const norm = (line) => line.replace(/\s+/g, ' ').trim();

/** Line diff: [{ op: '=', a, b } | { op: '-', a } | { op: '+', b } | { op: '~', a, b }]. */
function diffLines(aText, bText, { maxLines = 2500 } = {}) {
    const A = aText.split(/\r?\n/).map(norm).filter(Boolean).slice(0, maxLines);
    const B = bText.split(/\r?\n/).map(norm).filter(Boolean).slice(0, maxLines);
    // Common lines at both ends first, so the table is small.
    let start = 0;
    while (start < A.length && start < B.length && A[start] === B[start]) {
        start++;
    }
    let endA = A.length;
    let endB = B.length;
    while (endA > start && endB > start && A[endA - 1] === B[endB - 1]) {
        endA--;
        endB--;
    }
    const a = A.slice(start, endA);
    const b = B.slice(start, endB);
    const n = a.length;
    const m = b.length;
    const table = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
            table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
        }
    }
    const raw = [];
    for (let k = 0; k < start; k++) {
        raw.push({ op: '=', a: A[k], b: B[k] });
    }
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
        if (i < n && j < m && a[i] === b[j]) {
            raw.push({ op: '=', a: a[i], b: b[j] });
            i++;
            j++;
        } else if (j < m && (i >= n || table[i][j + 1] >= table[i + 1][j])) {
            raw.push({ op: '+', b: b[j++] });
        } else {
            raw.push({ op: '-', a: a[i++] });
        }
    }
    for (let k = endA; k < A.length; k++) {
        raw.push({ op: '=', a: A[k], b: B[k - endA + endB] });
    }
    // Within each run of changes, pair removed and added lines that share most of their words.
    const out = [];
    for (let k = 0; k < raw.length; ) {
        if (raw[k].op === '=') {
            out.push(raw[k++]);
            continue;
        }
        const run = [];
        while (k < raw.length && raw[k].op !== '=') {
            run.push(raw[k++]);
        }
        const removed = run.filter((r) => r.op === '-');
        const added = run.filter((r) => r.op === '+');
        const used = new Set();
        for (const r of removed) {
            let best = -1;
            let bestSim = 0.5;
            added.forEach((x, idx) => {
                if (!used.has(idx)) {
                    const s = similarity(r.a, x.b);
                    if (s > bestSim) {
                        bestSim = s;
                        best = idx;
                    }
                }
            });
            if (best >= 0) {
                used.add(best);
                out.push({ op: '~', a: r.a, b: added[best].b });
            } else {
                out.push(r);
            }
        }
        added.forEach((x, idx) => {
            if (!used.has(idx)) {
                out.push(x);
            }
        });
    }
    return out;
}

function similarity(x, y) {
    // Bare words: "Excel" and "Excel," are the same word.
    const bare = (s) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const wa = bare(x);
    const wb = bare(y);
    if (!wa.length || !wb.length) {
        return 0;
    }
    const setB = new Map();
    wb.forEach((w) => setB.set(w, (setB.get(w) || 0) + 1));
    let common = 0;
    for (const w of wa) {
        if (setB.get(w)) {
            common++;
            setB.set(w, setB.get(w) - 1);
        }
    }
    return (2 * common) / (wa.length + wb.length);
}

async function plan(params, ctx) {
    const c = base(ctx);
    const refs = params.files && params.files.length ? params.files : fileRefs(params.text || '');
    if (refs.length < 2) {
        return { summary: 'Which two files should I compare? Say their names, like resume_v1.docx and resume_v2.pdf.', details: [], changes: [], needsOk: false };
    }
    const found = [];
    for (const ref of refs) {
        const r = await locate(ref, c);
        if (r.none) {
            return { summary: `I could not find "${ref}".`, details: ['Say the full path, or check the name.'], changes: [], needsOk: false };
        }
        if (r.many) {
            return { summary: `There is more than one "${nodePath.basename(ref)}". Which one?`, details: r.many.slice(0, 6), changes: [], needsOk: false, output: { kind: 'files', items: r.many.slice(0, 6).map((p) => ({ path: p, why: 'same name' })) } };
        }
        found.push(r.path);
    }
    const [ta, tb] = await Promise.all(found.map((p) => textOf(p, c, { ocr: true, maxPages: 5 })));
    for (const [t, p] of [[ta, found[0]], [tb, found[1]]]) {
        if (!t.text.trim()) {
            return { summary: `I could not read ${nodePath.basename(p)}${t.error ? `: ${t.error}` : ''}.`, details: [], changes: [], needsOk: false };
        }
    }
    const d = diffLines(ta.text, tb.text);
    const added = d.filter((x) => x.op === '+');
    const removed = d.filter((x) => x.op === '-');
    const changed = d.filter((x) => x.op === '~');
    const [na, nb] = found.map((p) => nodePath.basename(p));
    const total = added.length + removed.length + changed.length;
    const rows = d.filter((x) => x.op !== '=').map((x) => [x.op === '+' ? 'Added' : x.op === '-' ? 'Removed' : 'Changed', x.a || '', x.b || '']);
    const details = [
        ...changed.slice(0, 3).map((x) => `Changed: "${cut(x.a)}" → "${cut(x.b)}"`),
        ...added.slice(0, 3).map((x) => `Added: "${cut(x.b)}"`),
        ...removed.slice(0, 2).map((x) => `Removed: "${cut(x.a)}"`),
    ];
    return {
        summary: total ? `${na} → ${nb}: ${added.length} added, ${removed.length} removed, ${changed.length} changed` : `${na} and ${nb} say the same thing (line by line).`,
        details: details.slice(0, 8),
        changes: [],
        needsOk: false,
        output: { kind: 'table', columns: ['Change', `In ${na}`, `In ${nb}`], rows },
        counts: { added: added.length, removed: removed.length, changed: changed.length },
    };
}

const cut = (s) => (s.length > 70 ? `${s.slice(0, 67)}…` : s);

module.exports = {
    id: 'compare-docs',
    category: 2,
    title: 'Compare two documents',
    examples: ['compare resume_v1.docx and resume_v2.pdf', 'what changed between offer_old.pdf and offer_new.pdf', 'dono files mein kya farak hai'],
    match,
    plan,
    _diffLines: diffLines,
    _fileRefs: fileRefs,
};
