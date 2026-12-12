'use strict';

/**
 * "rename my invoices properly", "give my downloads sensible names", "naam theek karo". Reads each document and, only
 * when sure what it is and what it says, proposes a clear name (see ./names.js). Anything unsure keeps its name and the
 * plan says why. Renames happen in the same folder, after the person says yes, with undo kept.
 */

const nodePath = require('path');
const { base, words, hasWord, leaveAlone, plural } = require('./common');
const { kindsAsked, guessKind, KINDS } = require('./kinds');
const { textOf } = require('./text');
const { nameFor } = require('./names');
const { resolveFolder, runPlan, onlineOnly } = require('./apply');

const RENAMEABLE = new Set(['invoice', 'resume', 'marksheet', 'certificate']);
const DOC_EXTS = new Set(['.pdf', '.docx', '.txt', '.rtf', '.jpg', '.jpeg', '.png']);

function match(text) {
    const ws = words(text);
    const joined = ` ${ws.join(' ')} `;
    const rename = hasWord(ws, ['rename', 'renaming', 'renme', 'raname']) || /\b(proper|sensible|better|clear|meaningful|right) names?\b|\bname (them|these|it|my \w+) properly\b|\bnaam (theek|badlo|badal|sahi)\b|\bfix (the |my )?(file )?names\b/.test(joined);
    if (!rename) {
        return null;
    }
    return { score: 0.88, params: { text: String(text) } };
}

async function plan(params, ctx) {
    const c = base(ctx);
    const text = params.text || '';
    const where = await resolveFolder(text, c, { fallback: 'downloads' });
    if (where.ask || !where.path) {
        return { summary: where.ask ? 'Which folder do you mean?' : `I could not find a folder called "${where.missing}".`, details: where.ask || [], changes: [], needsOk: false };
    }
    const only = kindsAsked(words(text)).filter((k) => RENAMEABLE.has(k));
    const ocr = !!params.ocr;
    let entries = [];
    try {
        entries = (await c.fs.readdir(where.path, { withFileTypes: true })).filter((e) => e.isFile());
    } catch {
        return { summary: `I could not open ${where.label}.`, details: [], changes: [], needsOk: false };
    }
    const files = entries.map((e) => nodePath.join(where.path, e.name)).filter((f) => DOC_EXTS.has(nodePath.extname(f).toLowerCase()));
    const online = await onlineOnly(files, c);
    const budget = Date.now() + 25000;
    const changes = [];
    const rows = [];
    const left = [];
    for (const file of files) {
        const name = nodePath.basename(file);
        const ext = nodePath.extname(file);
        let st;
        try {
            st = await c.fs.stat(file);
        } catch {
            continue;
        }
        const skip = await leaveAlone(file, st, c);
        if (skip) {
            left.push([name, skip]);
            continue;
        }
        if (online.has(file.toLowerCase())) {
            left.push([name, 'it is in OneDrive only, not on this computer']);
            continue;
        }
        if (Date.now() > budget) {
            left.push([name, 'ran out of time before reading it']);
            continue;
        }
        const t = await textOf(file, c, { ocr: ocr || /\.(jpe?g|png)$/i.test(ext) ? ocr : false });
        if (!t.text.trim()) {
            if (!/\.(jpe?g|png)$/i.test(ext) || ocr) {
                left.push([name, t.error ? `could not read it: ${t.error}` : 'nothing to read inside']);
            }
            continue;
        }
        const kind = guessKind(name, t.text);
        if (!RENAMEABLE.has(kind) || (only.length && !only.includes(kind))) {
            if (!only.length || only.includes(kind)) {
                left.push([name, kind ? `a ${KINDS[kind].label}, which Fyx does not rename` : 'not sure what it is']);
            }
            continue;
        }
        const better = nameFor(kind, t.text, { ext: ext.toLowerCase(), fileName: name, fileTime: st.mtimeMs, now: c.now() });
        if (!better.name) {
            left.push([name, `${KINDS[kind].label}, but I ${better.why}`]);
            continue;
        }
        if (better.name.toLowerCase() === name.toLowerCase()) {
            continue;
        }
        // Already named the tidy way (by Fyx or by hand): left as it is.
        if (/^\d{4}-\d{2}-\d{2} /.test(name) && kind === 'invoice' && better.name.slice(0, 11) === name.slice(0, 11)) {
            continue;
        }
        if (/^(Resume|Marksheet|Certificate) - /.test(name) && better.name.split(' - ')[0] === name.split(' - ')[0]) {
            continue;
        }
        changes.push({ op: 'rename', from: file, to: nodePath.join(where.path, better.name) });
        rows.push([name, better.name, KINDS[kind].label]);
    }
    const details = rows.slice(0, 6).map(([a, b]) => `${a} → ${b}`);
    if (left.length) {
        details.push(`Kept their names: ${plural(left.length, 'file')} (${[...new Set(left.map((l) => l[1]))].slice(0, 2).join('; ')})`);
    }
    const what = only.length ? only.map((k) => `${KINDS[k].label}s`).join(' and ') : 'files';
    return {
        summary: changes.length ? `Rename ${plural(changes.length, only.length === 1 ? KINDS[only[0]].label : 'file')} in ${where.label} by what they say` : `No ${what} in ${where.label} that I can rename with confidence.`,
        details: details.slice(0, 8),
        changes,
        needsOk: changes.length > 0,
        output: { kind: 'table', columns: ['Now', 'New name', 'What it is'], rows: [...rows, ...left.map(([n, why]) => [n, '(kept)', why])] },
    };
}

async function run(planned, ctx) {
    return runPlan(planned, ctx, { verb: 'Renamed', noun: 'file' });
}

module.exports = {
    id: 'rename-by-content',
    category: 2,
    title: 'Give files clear names',
    examples: ['rename my invoices properly', 'give the files in my downloads sensible names', 'downloads ke files ka naam theek karo'],
    match,
    plan,
    run,
};
