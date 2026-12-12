'use strict';

/**
 * Category 7, spreadsheets and lists: six skills on CSV and Excel files the person names (or picks, or copied).
 *   sheet-merge    merge these files into one, columns matched by meaning
 *   sheet-dedupe   remove duplicates (exact, then by email / phone / name), showing what would go
 *   sheet-compare  compare two lists: who is missing from which, what differs, which names only look alike
 *   sheet-missing  rows with empty, placeholder or invalid required cells
 *   sheet-sort     sort by columns, numbers and dates understood
 *   sheet-summary  totals and group-by counts and sums
 * Every result is a NEW file beside the original (never overwritten: a taken name gets " (2)"), written through
 * ctx.apply after the person says yes, plus a short summary.
 *
 * Where the files come from: `params.files` (full paths, from a picker or a selection the host passes), names in the
 * request ("jan.csv", "C:\...\list.xlsx", "shortlist" in quotes) looked for in Downloads, Desktop, Documents and
 * Documents\Fyx, `ctx.pickedFiles`, or, when the request says so, a table on the clipboard.
 */

const nodePath = require('path');
const { loadTable, tableBytes, fyxFolder, besideName, safeFileName, stamp, resolveFiles, TABLE_EXT } = require('./io');
const { mergeTables, dedupe, compareTables, findMissing, sortTable, summarize, numericColumns } = require('./ops');
const { parseCopied } = require('./formats');
const { has, fileNames, withoutFiles, columnsMentioned, after, readClipboard, where } = require('./lang');
const { normHeader } = require('./headers');

const CATEGORY = 7;
const SHEET_WORDS = ['excel', 'xlsx', 'csv', 'sheet', 'sheets', 'spreadsheet', 'spreadsheets', 'workbook', 'list', 'lists', 'table', 'rows', 'entries', 'records', 'exel', 'column', 'columns', 'tsv', 'data', 'shortlist', 'candidates', 'students'];
const OTHER_THINGS = ['pdf', 'pdfs', 'photo', 'photos', 'pictures', 'images', 'videos', 'video', 'docx', 'word', 'folders', 'folder', 'downloads', 'desktop', 'mails', 'emails in inbox', 'inbox', 'songs', 'music', 'disk', 'drive', 'tabs', 'windows', 'apps'];
// Old .xls counts as a sheet request too, so it reaches a skill that can say plainly why it cannot read it.
const FILE_RE = /\.(csv|tsv|txt|xlsx|xlsm|xls)$/i;

function mentionsSheets(text) {
    const names = fileNames(text);
    return names.some((n) => FILE_RE.test(n)) || has(text, SHEET_WORDS);
}

function otherThings(text) {
    // "open the totals sheet", "where is the attendance sheet", "send the merged list to Rahul": about the file, not its rows.
    // ("open candidates.xlsx and remove duplicates" is still a sheet job.)
    if (/^\s*(please\s+|pls\s+|can you\s+)?(open|where|locate|send|share|print|attach|upload|rename|email|mail|show me where)\b/i.test(text) && !/\b(and|then|aur|phir)\b/i.test(text)) {
        return true;
    }
    return has(text, OTHER_THINGS) && !fileNames(text).some((n) => FILE_RE.test(n)) && !has(text, ['excel', 'csv', 'xlsx', 'sheet', 'sheets', 'spreadsheet']);
}

const fromClipboardWords = (t) => has(t, ['copied', 'clipboard', 'what i copied', 'pasted']);

/** The tables a request is about. */
async function gatherInputs(params, ctx) {
    const paths = [];
    const missing = [];
    for (const p of params.files || []) {
        if (!paths.some((q) => q.toLowerCase() === p.toLowerCase())) {
            paths.push(p);
        }
    }
    if (params.names && params.names.length) {
        const { found, missing: lost } = await resolveFiles(params.names, ctx);
        for (const p of found) {
            if (!paths.some((q) => q.toLowerCase() === p.toLowerCase())) {
                paths.push(p);
            }
        }
        // A quoted word that is no file was probably a column ("sort by 'Total marks'"); only named files are missed.
        missing.push(...lost.filter((n) => /\.(csv|xlsx|xlsm|tsv|xls|txt)$/i.test(n)));
    }
    if (!paths.length && Array.isArray(ctx.pickedFiles)) {
        paths.push(...ctx.pickedFiles);
    }
    const tables = [];
    const problems = [];
    for (const p of paths) {
        try {
            const t = await loadTable(p, ctx, { sheet: params.sheet });
            if (!t.columns.length) {
                problems.push(`${nodePath.basename(p)} is empty`);
            } else {
                tables.push(t);
            }
        } catch (error) {
            const base = nodePath.basename(p);
            const why = error.code === 'ENOENT' ? 'it is not there any more' : error.code === 'EBUSY' ? 'another app has it open' : error.message;
            problems.push(why.startsWith(base) ? why : `${base}: ${why}`);
        }
    }
    if (!tables.length && params.fromClipboard) {
        const { text, html } = await readClipboard(ctx);
        const parsed = parseCopied(text, html);
        if (parsed && parsed.rows.length) {
            tables.push({ name: 'What you copied', path: null, kind: 'xlsx', columns: parsed.columns, rows: parsed.rows, notes: parsed.notes });
        }
    }
    return { tables, missing, problems };
}

/** A plan that asks for files instead of doing anything. */
function askForFiles(need, missing, problems, what) {
    const lines = [];
    if (missing.length) {
        lines.push(`I could not find ${missing.map((m) => `"${m}"`).join(', ')} in Downloads, Desktop or Documents.`);
    }
    lines.push(...problems);
    return {
        summary: `${what}: which ${need === 1 ? 'file' : `${need} files`}? Pick the CSV or Excel file${need === 1 ? '' : 's'}, or say ${need === 1 ? 'its name' : 'their names'}.`,
        details: lines,
        changes: [],
        needsOk: false,
        nothing: true,
        ask: { files: need, types: ['csv', 'xlsx'] },
    };
}

/** Where a result goes: beside the source file, or Documents\Fyx for a copied table. */
function outPath(source, suffix, ctx, ext) {
    const e = ext || (source.kind === 'xlsx' ? '.xlsx' : '.csv');
    if (source.path) {
        return besideName(source.path, suffix, e);
    }
    return nodePath.join(fyxFolder(ctx), `${safeFileName(`${source.name} - ${suffix}`)} ${stamp(ctx)}${e}`);
}

function writeChanges(path, sheets) {
    return [{ op: 'mkdir', path: nodePath.dirname(path) }, { op: 'write', path, content: tableBytes(path, sheets) }];
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;

async function runWrite(plan, ctx, said) {
    if (plan.nothing) {
        return { ok: false, summary: plan.summary };
    }
    const result = await ctx.apply(plan.changes || []);
    const written = (result.done || []).filter((d) => d.op === 'write').map((d) => d.path);
    if (!written.length) {
        const why = (result.failed || []).map((f) => f.error)[0] || 'it could not be written';
        return { ok: false, summary: `The new file was not saved: ${why}.`, failed: result.failed, undo: result.undo };
    }
    return {
        ok: true,
        summary: `${said} Saved as ${nodePath.basename(written[0])} in ${where(written[0], ctx)}.`,
        done: 1,
        failed: result.failed || [],
        undo: result.undo,
        output: { kind: 'file', path: written[0] },
    };
}

/** Rows of a table as short readable lines ("Rahul Sharma · rahul@x.com"), for details. */
function rowLine(table, r, max = 3) {
    return table.columns
        .map((_, i) => r[i])
        .filter((v) => v !== '' && v !== null && v !== undefined)
        .slice(0, max)
        .join(' · ')
        .slice(0, 100);
}

const baseMatch = (text) => {
    const t = String(text || '');
    return { t, names: fileNames(t), text: t, fromClipboard: fromClipboardWords(t) };
};

// ---------- merge ----------

const sheetMerge = {
    id: 'sheet-merge',
    category: CATEGORY,
    title: 'Merge spreadsheets into one',
    examples: ['merge jan.csv and feb.xlsx', 'combine these excel files into one', 'merge the two candidate lists', 'dono sheets ko ek kar do', 'join all these csv files'],
    match(text) {
        const { t, names, fromClipboard } = baseMatch(text);
        if (otherThings(t)) {
            return null;
        }
        const verb = has(t, ['merge', 'merging', 'combine', 'combining', 'consolidate', 'club', 'ek kar', 'ek karo', 'milao', 'mila do', 'jodo', 'append', 'join', 'stack', 'put together']);
        if (!verb || has(t, ['compare', 'difference', 'duplicate', 'duplicates', 'missing'])) {
            return null;
        }
        const tableFiles = names.filter((n) => FILE_RE.test(n));
        if (tableFiles.length >= 2 || mentionsSheets(t)) {
            return { score: tableFiles.length >= 2 ? 0.95 : 0.92, params: { names, text: t, fromClipboard } };
        }
        if (has(t, ['files'])) {
            return { score: 0.7, params: { names, text: t, fromClipboard } };
        }
        return null;
    },
    async plan(params, ctx) {
        const { tables, missing, problems } = await gatherInputs(params, ctx);
        if (tables.length < 2) {
            return askForFiles(2, missing, problems, 'Merge');
        }
        const merged = mergeTables(tables);
        const first = tables[0];
        const path = outPath(first, 'merged', ctx, tables.some((t) => t.kind === 'xlsx') ? '.xlsx' : '.csv');
        const strong = dedupe({ columns: merged.columns, rows: merged.rows });
        const details = tables.map((t) => `${t.name}${t.sheet ? ` (${t.sheet})` : ''}: ${plural(t.rows.length, 'row')}`);
        for (const m of merged.mapping.slice(0, 4)) {
            details.push(`"${m.from}" in ${m.table} lined up with "${m.to}"`);
        }
        if (strong.dropped.length) {
            details.push(`${plural(strong.dropped.length, 'row looks', 'rows look')} like repeats; say "remove duplicates" on the merged file to drop them`);
        }
        problems.forEach((p) => details.push(`Left out: ${p}`));
        return {
            summary: `Merge ${plural(tables.length, 'file')} into one with ${plural(merged.rows.length, 'row')} and ${plural(merged.columns.length, 'column')}`,
            details,
            changes: writeChanges(path, { name: 'Merged', columns: merged.columns, rows: merged.rows }),
            needsOk: true,
            output: { kind: 'table', columns: merged.columns, rows: merged.rows.slice(0, 20) },
            counts: { rows: merged.rows.length, columns: merged.columns.length, repeats: strong.dropped.length },
        };
    },
    async run(plan, ctx) {
        return runWrite(plan, ctx, plan.nothing ? '' : `Merged ${plural(plan.counts.rows, 'row')}.`);
    },
};

// ---------- duplicates ----------

const DUP_WORDS = ['duplicate', 'duplicates', 'duplicated', 'dupes', 'dups', 'dedupe', 'deduplicate', 'de duplicate', 'dublicate', 'dublicates', 'duplicat', 'repeated', 'repeats', 'repeating', 'double entries', 'same entries', 'same rows', 'unique rows', 'unique entries', 'twice'];

function keysFrom(text, columns) {
    const tail = after(withoutFiles(text), ['by', 'based on', 'on the basis of', 'using', 'on', 'according to', 'with same', 'with the same', 'same', 'ke hisaab se', 'wise', 'where']);
    if (!tail) {
        return [];
    }
    return columnsMentioned(tail, columns).map((i) => columns[i]);
}

const sheetDedupe = {
    id: 'sheet-dedupe',
    category: CATEGORY,
    title: 'Remove duplicate rows',
    examples: ['remove duplicates from candidates.xlsx', 'find duplicate entries in this sheet by email', 'dedupe the merged list', 'duplicate entries hata do', 'remove repeated rows'],
    match(text) {
        const { t, names, fromClipboard } = baseMatch(text);
        if (!has(t, DUP_WORDS) || otherThings(t)) {
            return null;
        }
        if (has(t, ['files', 'photos', 'songs']) && !mentionsSheets(t)) {
            return null;
        }
        const strong = names.some((n) => FILE_RE.test(n)) || mentionsSheets(t);
        return { score: strong ? 0.93 : 0.75, params: { names, text: t, fromClipboard } };
    },
    async plan(params, ctx) {
        const { tables, missing, problems } = await gatherInputs(params, ctx);
        if (!tables.length) {
            return askForFiles(1, missing, problems, 'Remove duplicates');
        }
        const table = tables[0];
        const keys = params.keys || keysFrom(params.text, table.columns);
        const result = dedupe(table, { keys });
        if (!result.dropped.length && !result.maybe.length) {
            return { summary: `${table.name} has no duplicate rows (checked ${result.keys.length ? result.keys.join(', ') : 'whole rows'}).`, details: [], changes: [], needsOk: false, nothing: true };
        }
        const byWhy = new Map();
        for (const d of result.dropped) {
            byWhy.set(d.why, (byWhy.get(d.why) || 0) + 1);
        }
        const details = result.dropped.slice(0, 5).map((d) => `Drop row ${d.row + 2} (${rowLine(table, table.rows[d.row], 2)}): ${d.why} as row ${d.keptRow + 2}`);
        if (result.dropped.length > 5) {
            details.push(`and ${result.dropped.length - 5} more`);
        }
        for (const m of result.maybe.slice(0, 3)) {
            details.push(`Kept, maybe the same: row ${m.a + 2} "${rowLine(table, table.rows[m.a], 1)}" and row ${m.b + 2} "${rowLine(table, table.rows[m.b], 1)}" (${m.why})`);
        }
        if (result.filled) {
            details.push(`${plural(result.filled, 'empty cell')} in kept rows filled from their repeats`);
        }
        if (!result.dropped.length) {
            return { summary: `No sure duplicates in ${table.name}; ${plural(result.maybe.length, 'pair only looks', 'pairs only look')} alike`, details, changes: [], needsOk: false, nothing: true, maybe: result.maybe };
        }
        const path = outPath(table, 'no duplicates', ctx);
        const sheets = [{ name: 'No duplicates', columns: table.columns, rows: result.rows }];
        if (/\.xlsx$/i.test(path)) {
            sheets.push({ name: 'Removed', columns: ['Row', 'Same as row', 'Why', ...table.columns], rows: result.dropped.map((d) => [d.row + 2, d.keptRow + 2, d.why, ...table.rows[d.row]]) });
            if (result.maybe.length) {
                sheets.push({ name: 'Maybe the same', columns: ['Row', 'Row', 'Score', 'Why', 'First', 'Second'], rows: result.maybe.map((m) => [m.a + 2, m.b + 2, m.score, m.why, rowLine(table, table.rows[m.a]), rowLine(table, table.rows[m.b])]) });
            }
        }
        const reasons = [...byWhy.entries()].map(([w, n]) => `${n} ${w}`).join(', ');
        return {
            summary: `Drop ${plural(result.dropped.length, 'duplicate row')} from ${table.name} (${reasons}); ${plural(result.rows.length, 'row')} left`,
            details,
            changes: writeChanges(path, sheets),
            needsOk: true,
            output: { kind: 'table', columns: ['Row', 'Why', ...table.columns], rows: result.dropped.slice(0, 20).map((d) => [d.row + 2, d.why, ...table.rows[d.row]]) },
            counts: { dropped: result.dropped.length, left: result.rows.length, maybe: result.maybe.length },
        };
    },
    async run(plan, ctx) {
        return runWrite(plan, ctx, plan.nothing ? '' : `Removed ${plural(plan.counts.dropped, 'duplicate')}; ${plural(plan.counts.left, 'row')} left.`);
    },
};

// ---------- compare ----------

/** Which of two tables a phrase ("missing from the shortlist") points at: its index, or -1. */
function tableNamed(phrase, tables) {
    const p = normHeader(phrase);
    if (!p) {
        return -1;
    }
    let best = -1;
    let bestLen = 0;
    tables.forEach((t, i) => {
        const n = normHeader(t.name.replace(/\.\w+$/, ''));
        for (const w of n.split(' ')) {
            if (w.length >= 3 && p.includes(w) && w.length > bestLen) {
                best = i;
                bestLen = w.length;
            }
        }
    });
    return best;
}

const sheetCompare = {
    id: 'sheet-compare',
    category: CATEGORY,
    title: 'Compare two lists',
    examples: ['who is missing from the shortlist', 'compare applicants.xlsx with shortlist.csv', 'which names are in list A but not in list B', 'dono list compare karo', 'find the difference between these two sheets'],
    match(text) {
        const { t, names, fromClipboard } = baseMatch(text);
        if (otherThings(t)) {
            return null;
        }
        const compare = has(t, ['compare', 'comparison', 'difference', 'differences', 'diff', 'tally', 'cross check', 'crosscheck', 'reconcile', 'versus', 'vs', 'check against', 'match the', 'milan', 'milao', 'match these', 'against']);
        // "missing from the shortlist", not "missing emails in candidates.xlsx" (that is one sheet's blanks).
        const missingFrom = /\b(missing|absent|not there|left out|not present|nahi hai|nahin hai)\s+(from|in|on)\b|\bnot in\b|\bbut not\b|\bkaun\b.*\bnahi\b/i.test(t);
        const tableFiles = names.filter((n) => FILE_RE.test(n));
        if (!(compare || missingFrom)) {
            return null;
        }
        if (tableFiles.length >= 2 || (mentionsSheets(t) && (compare || missingFrom))) {
            return { score: tableFiles.length >= 2 ? 0.95 : 0.92, params: { names, text: t, fromClipboard } };
        }
        // Without a file or a list word, only lists people keep ("missing from the register"), never "from the meeting".
        if (missingFrom && has(t, ['who', 'which', 'whose', 'names', 'people', 'kaun', 'kis']) && has(t, ['register', 'roster', 'attendance', 'selection', 'merit'])) {
            return { score: 0.85, params: { names, text: t, fromClipboard } };
        }
        return null;
    },
    async plan(params, ctx) {
        const { tables, missing, problems } = await gatherInputs(params, ctx);
        if (tables.length < 2) {
            return askForFiles(2, missing, problems, 'Compare');
        }
        let [a, b] = tables;
        // "missing from the shortlist" / "not in X": X is the list checked against (b).
        const m = /\b(?:missing|absent|left out|not present|not there)\s+(?:from|in|on)\s+(.{1,60})|\bnot in\s+(.{1,60})|\bbut not (?:in|on)\s+(.{1,60})/i.exec(params.text || '');
        if (m) {
            const target = tableNamed(m[1] || m[2] || m[3], tables);
            if (target === 0) {
                [a, b] = [tables[1], tables[0]];
            }
        }
        const key = params.key || (() => {
            const tail = after(withoutFiles(params.text || ''), ['by', 'using', 'based on', 'on the basis of']);
            const hit = tail ? columnsMentioned(tail, a.columns) : [];
            return hit.length ? a.columns[hit[0]] : undefined;
        })();
        const r = compareTables(a, b, { key });
        const an = a.name.replace(/\.\w+$/, '');
        const bn = b.name.replace(/\.\w+$/, '');
        const keyOf = (t) => {
            const c = t.columns.findIndex((col) => /name/i.test(col));
            return c >= 0 ? c : 0;
        };
        const maybeOfA = new Map(r.maybe.map((x) => [x.a, x]));
        const maybeOfB = new Map(r.maybe.map((x) => [x.b, x]));
        const sheets = [
            { name: `Not in ${bn}`, columns: [...a.columns, `Maybe in ${bn} as`], rows: r.onlyA.map((i) => [...a.rows[i], maybeOfA.has(i) ? `${rowLine(b, b.rows[maybeOfA.get(i).b], 1)} (${maybeOfA.get(i).why})` : '']) },
            { name: `Not in ${an}`, columns: [...b.columns, `Maybe in ${an} as`], rows: r.onlyB.map((j) => [...b.rows[j], maybeOfB.has(j) ? `${rowLine(a, a.rows[maybeOfB.get(j).a], 1)} (${maybeOfB.get(j).why})` : '']) },
            { name: 'Different details', columns: [a.columns[keyOf(a)], 'Column', `In ${an}`, `In ${bn}`], rows: r.differ.map((d) => [a.rows[d.a][keyOf(a)], d.column, d.aValue, d.bValue]) },
            { name: 'Maybe the same', columns: [`In ${an}`, `In ${bn}`, 'Score', 'Why'], rows: r.maybe.map((x) => [rowLine(a, a.rows[x.a]), rowLine(b, b.rows[x.b]), x.score, x.why]) },
            { name: 'In both', columns: [`${an} row`, `${bn} row`, 'Matched by', a.columns[keyOf(a)]], rows: r.matched.map((x) => [x.a + 2, x.b + 2, x.by, a.rows[x.a][keyOf(a)]]) },
        ];
        const path = outPath(a.path ? a : { ...a, kind: 'xlsx' }, `compared with ${bn}`, ctx, '.xlsx');
        const details = [
            `${plural(r.onlyA.length, `row in ${an} is`, `rows in ${an} are`)} not in ${bn}`,
            `${plural(r.onlyB.length, `row in ${bn} is`, `rows in ${bn} are`)} not in ${an}`,
            `${plural(r.matched.length, 'row matched', 'rows matched')}${r.matchedBy.length ? ` (by ${r.matchedBy.join(', then ')})` : ''}`,
        ];
        if (r.differ.length) {
            details.push(`${plural(new Set(r.differ.map((d) => d.a)).size, 'matched row has', 'matched rows have')} different details (${[...new Set(r.differ.map((d) => d.column))].slice(0, 3).join(', ')})`);
        }
        for (const x of r.maybe.slice(0, 3)) {
            details.push(`Maybe the same, check: "${rowLine(a, a.rows[x.a], 1)}" and "${rowLine(b, b.rows[x.b], 1)}" (${x.why})`);
        }
        for (const i of r.onlyA.slice(0, 3)) {
            details.push(`Not in ${bn}: ${rowLine(a, a.rows[i])}`);
        }
        return {
            summary: `${plural(r.onlyA.length, `from ${an} is`, `from ${an} are`)} missing in ${bn}${r.maybe.length ? ` (${r.maybe.length} of them maybe there under another spelling)` : ''}, ${r.onlyB.length} in ${bn} not in ${an}; save the comparison as an Excel file`,
            details: details.slice(0, 10),
            changes: writeChanges(path, sheets),
            needsOk: true,
            output: { kind: 'table', columns: a.columns, rows: r.onlyA.slice(0, 20).map((i) => a.rows[i]) },
            result: r,
            names: { a: an, b: bn },
        };
    },
    async run(plan, ctx) {
        return runWrite(plan, ctx, plan.nothing ? '' : `${plural(plan.result.onlyA.length, 'row')} from ${plan.names.a} not in ${plan.names.b}.`);
    },
};

// ---------- missing entries ----------

const sheetMissing = {
    id: 'sheet-missing',
    category: CATEGORY,
    title: 'Find missing entries',
    examples: ['find rows with missing emails in candidates.xlsx', 'which entries have blank phone numbers', 'show incomplete rows', 'kis kis ka email nahi hai is sheet mein', 'find empty cells in the city column'],
    match(text) {
        const { t, names, fromClipboard } = baseMatch(text);
        if (otherThings(t)) {
            return null;
        }
        if (/\b(missing|absent|not present)\s+(from|in)\s+(the|my|our)?\s*\w*\s*(list|shortlist|sheet|file)\b|\bnot in\b|\bbut not\b/i.test(t) || has(t, ['compare', 'difference'])) {
            return null;
        }
        const empty = has(t, ['missing', 'empty', 'blank', 'blanks', 'incomplete', 'not filled', 'unfilled', 'khali', 'nahi hai', 'na hai', 'left empty', 'no email', 'no phone', 'without email', 'without phone', 'without', 'invalid']);
        if (!empty) {
            return null;
        }
        const what = mentionsSheets(t) || has(t, ['cells', 'cell', 'fields', 'field', 'values', 'details', 'email', 'emails', 'phone', 'phones', 'mobile', 'numbers', 'entries', 'rows']);
        if (!what) {
            return null;
        }
        return { score: names.some((n) => FILE_RE.test(n)) || mentionsSheets(t) ? 0.92 : 0.78, params: { names, text: t, fromClipboard } };
    },
    async plan(params, ctx) {
        const { tables, missing, problems } = await gatherInputs(params, ctx);
        if (!tables.length) {
            return askForFiles(1, missing, problems, 'Find missing entries');
        }
        const table = tables[0];
        const required = params.required || columnsMentioned(withoutFiles(params.text || ''), table.columns).map((i) => table.columns[i]);
        const r = findMissing(table, { required });
        if (!r.problems.length) {
            return { summary: `Nothing is missing in ${table.name} (checked ${r.required.join(', ')}).`, details: [], changes: [], needsOk: false, nothing: true };
        }
        const path = outPath(table, 'missing entries', ctx);
        const rows = r.problems.map((p) => [p.issues.map((x) => `${x.column} ${x.what}`).join('; '), p.row + 2, ...table.rows[p.row]]);
        const counts = Object.entries(r.counts).map(([c, n]) => `${c} ${n}`).join(', ');
        const details = r.problems.slice(0, 6).map((p) => `Row ${p.row + 2} (${rowLine(table, table.rows[p.row], 2) || 'empty'}): ${p.issues.map((x) => `${x.column} ${x.what}`).join(', ')}`);
        if (r.problems.length > 6) {
            details.push(`and ${r.problems.length - 6} more`);
        }
        return {
            summary: `${plural(r.problems.length, 'row has', 'rows have')} something missing in ${table.name} (${counts}); list them in a new file`,
            details,
            changes: writeChanges(path, { name: 'Missing entries', columns: ['What is missing', 'Row', ...table.columns], rows }),
            needsOk: true,
            output: { kind: 'table', columns: ['What is missing', 'Row', ...table.columns], rows: rows.slice(0, 20) },
            counts: r.counts,
            problems: r.problems.length,
        };
    },
    async run(plan, ctx) {
        return runWrite(plan, ctx, plan.nothing ? '' : `${plural(plan.problems, 'row')} with something missing.`);
    },
};

// ---------- sort ----------

const DESC_WORDS = ['descending', 'desc', 'high to low', 'highest first', 'largest first', 'biggest first', 'latest first', 'newest first', 'recent first', 'z to a', 'reverse', 'decreasing', 'top first', 'most first', 'zyada se kam', 'bade se chhote'];

/** "sort by experience high to low, then name" → [{ column: 'Experience', desc: true }, { column: 'Name' }]. */
function sortKeysFrom(text, columns) {
    const s = withoutFiles(text);
    const tail = after(s, ['by', 'on', 'based on', 'according to', 'acc to', 'using']) || s.replace(/\b(\S+)\s*[- ]?wise\b.*$/i, '$1');
    const wise = /([\p{L}\p{N} ]+?)\s*[- ]?wise\b/iu.exec(s);
    const phrase = tail || (wise ? wise[1] : '');
    const parts = phrase.split(/\bthen\b|\band then\b|,|\bafter that\b|\bfir\b/i);
    const keys = [];
    for (const part of parts) {
        const cols = columnsMentioned(part, columns);
        const desc = has(part, DESC_WORDS);
        for (const c of cols) {
            if (!keys.some((k) => k.column === columns[c])) {
                keys.push({ column: columns[c], desc });
            }
        }
    }
    if (!keys.length && wise) {
        for (const c of columnsMentioned(wise[1], columns)) {
            keys.push({ column: columns[c], desc: has(s, DESC_WORDS) });
        }
    }
    // A direction said once for the whole request ("sort by marks descending") applies to the first key.
    if (keys.length && has(s, DESC_WORDS) && !keys.some((k) => k.desc)) {
        keys[0].desc = true;
    }
    return keys;
}

const sheetSort = {
    id: 'sheet-sort',
    category: CATEGORY,
    title: 'Sort a spreadsheet',
    examples: ['sort candidates.xlsx by experience high to low', 'sort this sheet by name a to z', 'arrange the list by date, newest first', 'city wise sort karo', 'sort marks.csv by marks then name'],
    match(text) {
        const { t, names, fromClipboard } = baseMatch(text);
        if (otherThings(t) || has(t, ['emails', 'mails', 'tabs'])) {
            return null;
        }
        const sort = has(t, ['sort', 'sorted', 'sorting', 'arrange', 'arranged', 'order by', 'alphabetical', 'alphabetically', 'ascending', 'descending', 'rank', 'high to low', 'low to high', 'a to z', 'z to a', 'sort karo', 'kram']);
        if (!sort) {
            return null;
        }
        const strong = names.some((n) => FILE_RE.test(n)) || mentionsSheets(t);
        if (strong) {
            return { score: 0.92, params: { names, text: t, fromClipboard } };
        }
        if (/\bby\b|\bwise\b/i.test(t)) {
            return { score: 0.72, params: { names, text: t, fromClipboard } };
        }
        return null;
    },
    async plan(params, ctx) {
        const { tables, missing, problems } = await gatherInputs(params, ctx);
        if (!tables.length) {
            return askForFiles(1, missing, problems, 'Sort');
        }
        const table = tables[0];
        const by = params.by || sortKeysFrom(params.text || '', table.columns);
        if (!by.length) {
            return {
                summary: `Sort ${table.name} by which column? It has: ${table.columns.slice(0, 10).join(', ')}.`,
                details: [],
                changes: [],
                needsOk: false,
                nothing: true,
                ask: { column: table.columns },
            };
        }
        const r = sortTable(table, { by });
        const said = r.keys.map((k) => `${k.column} ${k.kind === 'number' ? (k.desc ? 'high to low' : 'low to high') : k.kind === 'date' ? (k.desc ? 'newest first' : 'oldest first') : k.desc ? 'Z to A' : 'A to Z'}`).join(', then ');
        const path = outPath(table, `sorted by ${safeFileName(r.keys.map((k) => k.column).join(' and '), 'column')}`, ctx);
        const firstCol = table.columns.indexOf(r.keys[0].column);
        return {
            summary: `Sort ${plural(table.rows.length, 'row')} of ${table.name} by ${said}`,
            details: r.rows.slice(0, 5).map((row, i) => `${i + 1}. ${row[firstCol] === '' ? '(blank)' : row[firstCol]} · ${rowLine(table, row, 2)}`),
            changes: writeChanges(path, { name: 'Sorted', columns: table.columns, rows: r.rows }),
            needsOk: true,
            output: { kind: 'table', columns: table.columns, rows: r.rows.slice(0, 20) },
            said,
        };
    },
    async run(plan, ctx) {
        return runWrite(plan, ctx, plan.nothing ? '' : `Sorted by ${plan.said}.`);
    },
};

// ---------- totals ----------

function summaryParamsFrom(text, columns) {
    const s = withoutFiles(text);
    let groupBy;
    const groupPhrase = after(s, ['group by', 'grouped by', 'per', 'for each', 'for every', 'by', 'each']);
    const wise = /([\p{L}\p{N}]+(?: [\p{L}\p{N}]+)?)\s*[- ]?wise\b/iu.exec(s);
    const candidates = [];
    if (groupPhrase) {
        candidates.push(groupPhrase);
    }
    if (wise) {
        candidates.push(wise[1]);
    }
    for (const c of candidates) {
        const hit = columnsMentioned(c, columns);
        if (hit.length) {
            groupBy = columns[hit[0]];
            break;
        }
    }
    // Value columns: those named before the group ("total fees by city": fees).
    const head = groupPhrase ? s.slice(0, s.toLowerCase().lastIndexOf(groupPhrase.slice(0, 12)) || s.length) : s;
    const values = columnsMentioned(head, columns)
        .map((i) => columns[i])
        .filter((c) => c !== groupBy);
    return { groupBy, values, average: has(s, ['average', 'avg', 'mean', 'averages']) };
}

const sheetSummary = {
    id: 'sheet-summary',
    category: CATEGORY,
    title: 'Totals and group-by summary',
    examples: ['total fees by city in students.xlsx', 'how many candidates per city', 'sum of amount for each category', 'city wise total nikaalo', 'give me totals of this sheet'],
    match(text) {
        const { t, names, fromClipboard } = baseMatch(text);
        if (otherThings(t) || has(t, ['size', 'storage', 'space', 'gb', 'mb', 'disk', 'battery', 'screen time'])) {
            return null;
        }
        const sum = has(t, ['total', 'totals', 'sum', 'subtotal', 'subtotals', 'summary', 'summarise', 'summarize', 'group by', 'grouped', 'count by', 'count per', 'how many', 'pivot', 'average', 'avg', 'tally', 'jod', 'kitne']);
        if (!sum) {
            return null;
        }
        const grouped = /\b(per|each|every|by|wise|group)\b/i.test(t);
        const strong = names.some((n) => FILE_RE.test(n)) || mentionsSheets(t);
        if (strong) {
            return { score: 0.92, params: { names, text: t, fromClipboard } };
        }
        if (grouped && has(t, ['how many', 'count', 'total', 'sum', 'kitne'])) {
            return { score: 0.7, params: { names, text: t, fromClipboard } };
        }
        return null;
    },
    async plan(params, ctx) {
        const { tables, missing, problems } = await gatherInputs(params, ctx);
        if (!tables.length) {
            return askForFiles(1, missing, problems, 'Totals');
        }
        const table = tables[0];
        const opts = { ...summaryParamsFrom(params.text || '', table.columns), ...(params.groupBy ? { groupBy: params.groupBy } : {}), ...(params.values ? { values: params.values } : {}) };
        const r = summarize(table, opts);
        if (r.error) {
            return { summary: `I could not total ${table.name}: ${r.error}.`, details: [`Its columns: ${table.columns.join(', ')}`], changes: [], needsOk: false, nothing: true };
        }
        if (!r.rows.length || (!r.groups && !r.valueColumns.length)) {
            return { summary: `${table.name} has no number columns to total. Say which column to group by ("count by city").`, details: [`Its columns: ${table.columns.join(', ')}`], changes: [], needsOk: false, nothing: true };
        }
        const path = outPath(table, r.groupColumn ? `totals by ${safeFileName(r.groupColumn, 'group')}` : 'totals', ctx);
        const details = r.rows.slice(0, 8).map((row) => row.map((v) => (typeof v === 'number' ? v.toLocaleString('en-IN') : v)).join(' · '));
        return {
            summary: r.groupColumn
                ? `${plural(r.groups, `${r.groupColumn} group`)} in ${table.name}${r.valueColumns.length ? `, totals of ${r.valueColumns.join(', ')}` : ', with counts'}`
                : `Totals of ${r.valueColumns.join(', ')} in ${table.name}`,
            details,
            changes: writeChanges(path, { name: 'Totals', columns: r.columns, rows: r.rows }),
            needsOk: true,
            output: { kind: 'table', columns: r.columns, rows: r.rows },
            counts: { groups: r.groups },
        };
    },
    async run(plan, ctx) {
        return runWrite(plan, ctx, plan.nothing ? '' : 'Totals ready.');
    },
};

module.exports = [sheetMerge, sheetDedupe, sheetCompare, sheetMissing, sheetSort, sheetSummary];
module.exports.helpers = { gatherInputs, sortKeysFrom, summaryParamsFrom, keysFrom, tableNamed, numericColumns };
