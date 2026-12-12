'use strict';

/**
 * The spreadsheet work itself, on tables { name, columns, rows } (no files here; see io.js):
 *   mergeTables   one table from several, columns matched by meaning ("E-mail ID" lines up with "Email")
 *   dedupe        exact repeats dropped; rows that are the same person by email / phone / name dropped and shown;
 *                 near-misses listed as "maybe", kept
 *   compareTables who is in one list and not the other, rows whose details differ, and "maybe the same" pairs
 *   findMissing   rows with empty (or placeholder, or invalid) required cells
 *   sortTable     by one or more columns, numbers as numbers, dates as dates, names A-Z the Indian-English way
 *   summarize     totals, or counts and sums per group ("total fees by city")
 */

const { canonicalField, normHeader, findColumn } = require('./headers');
const { nameScore, nameTokens, normText, SAME, MAYBE } = require('./fuzzy');
const { findPhones, findEmails, findDates } = require('./extract');

const PLACEHOLDER_RE = /^(n\/?a|n\.a\.?|-+|–|—|nil|null|none|\.|not available|not applicable|tbd|tba|\?+|na\.|#n\/a|undefined|xx+)$/i;

const isEmpty = (v) => v === null || v === undefined || String(v).trim() === '';
const isPlaceholder = (v) => !isEmpty(v) && PLACEHOLDER_RE.test(String(v).trim());

/** A phone cell as +91XXXXXXXXXX (or the plain digits when it is not a phone we know). */
function phoneKey(v) {
    if (isEmpty(v)) {
        return '';
    }
    const s = String(v);
    const found = findPhones(s);
    if (found.length) {
        return found[0].value;
    }
    // Excel may have turned 9876543210 into a number; findPhones takes digits only as text.
    const digits = s.replace(/\D/g, '');
    return digits.length >= 6 ? digits.slice(-10) : '';
}

const emailKey = (v) => {
    const found = findEmails(String(v || ''));
    return found.length ? found[0].value : normText(v);
};

/** The key a cell is compared by, for its column's meaning. */
function cellKey(field, v) {
    if (isEmpty(v) || isPlaceholder(v)) {
        return '';
    }
    if (field === 'phone') {
        return phoneKey(v) || normText(v);
    }
    if (field === 'email') {
        return emailKey(v);
    }
    if (field === 'name') {
        return nameTokens(v).join(' ');
    }
    if (typeof v === 'number') {
        return String(v);
    }
    return normText(v);
}

/** A number from a cell: "₹1,23,456.50", "Rs. 500", "(1,200)", "12%", "1.5 lakh"; NaN when it is not one. */
function parseNumber(v) {
    if (typeof v === 'number') {
        return v;
    }
    if (typeof v === 'boolean' || isEmpty(v)) {
        return NaN;
    }
    let s = String(v).trim();
    let sign = 1;
    if (/^\(.*\)$/.test(s)) {
        sign = -1;
        s = s.slice(1, -1);
    }
    s = s.replace(/^(₹|rs\.?|inr|\$|usd|€|£)\s*/i, '').replace(/\s*(\/-|rs\.?|inr|rupees?)$/i, '');
    let scale = 1;
    const sc = /\s*(lakhs?|lacs?|crores?|cr|k)$/i.exec(s);
    if (sc) {
        scale = /^l/i.test(sc[1]) ? 1e5 : /^c/i.test(sc[1]) ? 1e7 : 1e3;
        s = s.slice(0, sc.index);
    }
    s = s.replace(/%$/, '').trim();
    // Spaces inside are not a grouping used here ("9876 543" is a phone or an ID, not a number).
    if (!/^[+-]?(\d{1,3}(,\d{2,3})+|\d+)(\.\d+)?$|^[+-]?\.\d+$/.test(s)) {
        return NaN;
    }
    return sign * parseFloat(s.replace(/,/g, '')) * scale;
}

/** Each column's field: its common meaning, or "col:<heading>" for its own thing. */
function fieldsOf(columns) {
    return columns.map((c) => canonicalField(c) || `col:${normHeader(c)}`);
}

// ---------- merge ----------

/**
 * One table from several. Columns that mean the same line up; the first table's heading names them; a "Source" column
 * says which file each row came from (when there is more than one). A table with First name + Last name but no Name
 * fills Name in too.
 * @returns {{ columns: string[], rows: any[][], mapping: { table: string, from: string, to: string }[] }}
 */
function mergeTables(tables, options = {}) {
    const keys = [];
    const titles = new Map();
    const mapping = [];
    for (const t of tables) {
        fieldsOf(t.columns).forEach((f, i) => {
            if (!titles.has(f)) {
                titles.set(f, t.columns[i]);
                keys.push(f);
            } else if (normHeader(titles.get(f)) !== normHeader(t.columns[i])) {
                mapping.push({ table: t.name, from: t.columns[i], to: titles.get(f) });
            }
        });
    }
    const needName = keys.includes('name');
    const withSource = options.source !== false && tables.length > 1;
    const rows = [];
    for (const t of tables) {
        const fields = fieldsOf(t.columns);
        const at = new Map();
        fields.forEach((f, i) => {
            if (!at.has(f)) {
                at.set(f, i);
            }
        });
        for (const r of t.rows) {
            const out = keys.map((k) => (at.has(k) ? r[at.get(k)] : ''));
            if (needName && !at.has('name') && (at.has('first_name') || at.has('last_name'))) {
                const first = at.has('first_name') ? r[at.get('first_name')] : '';
                const last = at.has('last_name') ? r[at.get('last_name')] : '';
                out[keys.indexOf('name')] = `${first || ''} ${last || ''}`.trim();
            }
            if (withSource) {
                out.push(t.name);
            }
            rows.push(out);
        }
    }
    const columns = keys.map((k) => titles.get(k));
    if (withSource) {
        columns.push(columns.some((c) => normHeader(c) === 'source') ? 'Source file' : 'Source');
    }
    return { columns, rows, mapping };
}

// ---------- duplicates ----------

/** Candidate pairs of rows whose names could match: rows sharing a word or a word's first three letters. */
function namePairs(names) {
    const buckets = new Map();
    names.forEach((n, i) => {
        if (!n) {
            return;
        }
        const keys = new Set();
        for (const w of nameTokens(n)) {
            keys.add(Array.from(w).slice(0, 3).join(''));
        }
        for (const k of keys) {
            if (!buckets.has(k)) {
                buckets.set(k, []);
            }
            buckets.get(k).push(i);
        }
    });
    const pairs = new Set();
    for (const list of buckets.values()) {
        if (list.length > 3000) {
            continue; // a word nearly everyone has ("kumar") says nothing on its own
        }
        for (let a = 0; a < list.length; a++) {
            for (let b = a + 1; b < list.length; b++) {
                pairs.add(list[a] < list[b] ? `${list[a]},${list[b]}` : `${list[b]},${list[a]}`);
            }
        }
    }
    return [...pairs].map((p) => p.split(',').map(Number));
}

/**
 * Drops repeated rows.
 * @param {{ columns: string[], rows: any[][] }} table
 * @param {{ keys?: string[] }} [options] column names (as the person said them) to judge by; default email, phone, name
 * @returns {{ rows: any[][], dropped: { row: number, keptRow: number, why: string }[], maybe: { a: number, b: number, score: number, why: string }[], filled: number, keys: string[] }}
 *   row numbers are 0-based indexes into table.rows
 */
function dedupe(table, options = {}) {
    const { columns, rows } = table;
    const fields = fieldsOf(columns);
    let keyCols = [];
    if (options.keys && options.keys.length) {
        for (const k of options.keys) {
            const at = findColumn(columns, k);
            if (at >= 0 && !keyCols.includes(at)) {
                keyCols.push(at);
            }
        }
    }
    const chosen = keyCols.length > 0;
    if (!chosen) {
        keyCols = ['email', 'phone', 'name'].map((f) => fields.indexOf(f)).filter((i) => i >= 0);
    }
    const parent = rows.map((_, i) => i);
    const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const why = new Map();
    const join = (a, b, reason) => {
        const ra = find(a);
        const rb = find(b);
        if (ra === rb) {
            return;
        }
        const [keep, drop] = ra < rb ? [ra, rb] : [rb, ra];
        parent[drop] = keep;
        if (!why.has(Math.max(a, b))) {
            why.set(Math.max(a, b), reason);
        }
    };
    // 1. The very same row (case, spaces and phone format aside).
    const rowKeys = rows.map((r) => r.map((v, i) => cellKey(fields[i], v)).join('\u0001'));
    const firstByKey = new Map();
    rowKeys.forEach((k, i) => {
        if (!k.replace(/\u0001/g, '')) {
            return;
        }
        if (firstByKey.has(k)) {
            join(firstByKey.get(k), i, 'the same row again');
        } else {
            firstByKey.set(k, i);
        }
    });
    // 2. The same email, phone or other exact key.
    const maybe = [];
    const conflicts = (a, b, skip) => {
        // Two rows clash when a strong field (email, phone, id) is filled in both and differs.
        return ['email', 'phone', 'id'].some((f) => {
            const i = fields.indexOf(f);
            if (i < 0 || i === skip) {
                return false;
            }
            const ka = cellKey(f, rows[a][i]);
            const kb = cellKey(f, rows[b][i]);
            return ka && kb && ka !== kb;
        });
    };
    for (const col of keyCols) {
        const f = fields[col];
        if (f === 'name') {
            continue;
        }
        const seen = new Map();
        rows.forEach((r, i) => {
            const k = cellKey(f, r[col]);
            if (!k) {
                return;
            }
            if (seen.has(k)) {
                const j = seen.get(k);
                if (chosen || !conflicts(j, i, col) || f === 'email') {
                    join(j, i, `same ${columns[col]}`);
                }
            } else {
                seen.set(k, i);
            }
        });
    }
    // 3. Names: the same after normalising counts when chosen, or when nothing else clashes; near names are "maybe".
    const nameCol = keyCols.find((c) => fields[c] === 'name');
    if (nameCol !== undefined) {
        const names = rows.map((r) => (isEmpty(r[nameCol]) ? '' : String(r[nameCol])));
        for (const [a, b] of namePairs(names)) {
            if (find(a) === find(b)) {
                continue;
            }
            const s = nameScore(names[a], names[b]);
            if (s.score >= SAME) {
                const otherKeys = keyCols.filter((c) => c !== nameCol);
                const othersAgree = otherKeys.every((c) => {
                    const ka = cellKey(fields[c], rows[a][c]);
                    const kb = cellKey(fields[c], rows[b][c]);
                    return !ka || !kb || ka === kb;
                });
                // Chosen keys are the person's rule ("by name"): other columns do not overrule it.
                if (othersAgree && (chosen || (!conflicts(a, b, -1) && otherCellsAgree(rows[a], rows[b], fields)))) {
                    join(a, b, s.score === 1 && names[a].trim() === names[b].trim() ? `same ${columns[nameCol]}` : `same ${columns[nameCol]} (${s.why})`);
                } else {
                    maybe.push({ a, b, score: s.score, why: `${s.why}, but other details differ` });
                }
            } else if (s.score >= MAYBE) {
                maybe.push({ a, b, score: s.score, why: s.why });
            }
        }
    }
    // Keep the first row of each group, its blanks filled from the rows dropped.
    const kept = [];
    const dropped = [];
    let filled = 0;
    const out = new Map();
    rows.forEach((r, i) => {
        const root = find(i);
        if (root === i) {
            const copy = r.slice();
            out.set(i, copy);
            kept.push(i);
        }
    });
    rows.forEach((r, i) => {
        const root = find(i);
        if (root !== i) {
            const target = out.get(root);
            r.forEach((v, c) => {
                if (isEmpty(target[c]) && !isEmpty(v)) {
                    target[c] = v;
                    filled++;
                }
            });
            dropped.push({ row: i, keptRow: root, why: why.get(i) || 'same as another row' });
        }
    });
    const keptMaybe = maybe.filter((m) => find(m.a) !== find(m.b) && kept.includes(m.a) && kept.includes(m.b));
    keptMaybe.sort((x, y) => y.score - x.score);
    return { rows: kept.map((i) => out.get(i)), dropped, maybe: keptMaybe, filled, keys: keyCols.map((c) => columns[c]) };
}

/** Two rows agree when every cell filled in both is the same (case, spaces and phone format aside). */
function otherCellsAgree(a, b, fields) {
    return a.every((v, i) => {
        if (fields[i] === 'name' || fields[i] === 'serial' || fields[i] === 'date') {
            return true;
        }
        const ka = cellKey(fields[i], v);
        const kb = cellKey(fields[i], b[i]);
        return !ka || !kb || ka === kb;
    });
}

// ---------- compare ----------

/**
 * Two lists side by side.
 * @param {{ name, columns, rows }} a  usually the full list
 * @param {{ name, columns, rows }} b  usually the shortlist
 * @param {{ key?: string }} [options] a column (as the person said it) to match by; default email, phone, id, then name
 * @returns {{ onlyA: number[], onlyB: number[], matched: { a, b, by, score }[], maybe: { a, b, score, why }[],
 *   differ: { a, b, column, aValue, bValue }[], matchedBy: string[] }}
 */
function compareTables(a, b, options = {}) {
    const fa = fieldsOf(a.columns);
    const fb = fieldsOf(b.columns);
    const matchA = new Map();
    const matchB = new Map();
    const matched = [];
    const matchedBy = [];
    const link = (i, j, by, score = 1) => {
        if (matchA.has(i) || matchB.has(j)) {
            return false;
        }
        matchA.set(i, j);
        matchB.set(j, i);
        matched.push({ a: i, b: j, by, score });
        return true;
    };
    // Strong fields both lists have; with a chosen key column, that column alone (plus names fuzzily if it is a name).
    let strong = ['email', 'phone', 'id'].filter((f) => fa.includes(f) && fb.includes(f));
    let nameA = fa.indexOf('name');
    let nameB = fb.indexOf('name');
    if (options.key) {
        const ia = findColumn(a.columns, options.key);
        const ib = findColumn(b.columns, options.key);
        if (ia >= 0 && ib >= 0) {
            const f = fa[ia] === fb[ib] ? fa[ia] : `col:${normHeader(a.columns[ia])}`;
            if (f === 'name') {
                strong = [];
                nameA = ia;
                nameB = ib;
            } else {
                strong = [{ ia, ib, f }];
                nameA = -1;
                nameB = -1;
            }
        }
    }
    for (const s of strong) {
        const ia = typeof s === 'string' ? fa.indexOf(s) : s.ia;
        const ib = typeof s === 'string' ? fb.indexOf(s) : s.ib;
        const f = typeof s === 'string' ? s : s.f;
        const byKey = new Map();
        b.rows.forEach((r, j) => {
            const k = cellKey(f, r[ib]);
            if (k && !byKey.has(k)) {
                byKey.set(k, j);
            }
        });
        let n = 0;
        a.rows.forEach((r, i) => {
            const k = cellKey(f, r[ia]);
            if (k && byKey.has(k) && link(i, byKey.get(k), a.columns[ia])) {
                n++;
            }
        });
        if (n) {
            matchedBy.push(a.columns[ia]);
        }
    }
    // Names for the rest: the same name is a match unless a strong field filled in both says otherwise; near names
    // are only ever "maybe".
    const maybe = [];
    if (nameA >= 0 && nameB >= 0) {
        const restA = a.rows.map((_, i) => i).filter((i) => !matchA.has(i));
        const restB = b.rows.map((_, j) => j).filter((j) => !matchB.has(j));
        const names = [...restA.map((i) => String(a.rows[i][nameA] || '')), ...restB.map((j) => String(b.rows[j][nameB] || ''))];
        const scored = [];
        for (const [x, y] of namePairs(names)) {
            const inA = x < restA.length;
            const inB = y >= restA.length;
            if (!(inA && inB)) {
                continue;
            }
            const i = restA[x];
            const j = restB[y - restA.length];
            const s = nameScore(a.rows[i][nameA], b.rows[j][nameB]);
            if (s.score >= MAYBE) {
                scored.push({ i, j, ...s });
            }
        }
        scored.sort((x, y) => y.score - x.score);
        const clash = (i, j) =>
            ['email', 'phone', 'id'].some((f) => {
                const ia = fa.indexOf(f);
                const ib = fb.indexOf(f);
                if (ia < 0 || ib < 0) {
                    return false;
                }
                const ka = cellKey(f, a.rows[i][ia]);
                const kb = cellKey(f, b.rows[j][ib]);
                return ka && kb && ka !== kb;
            });
        let byName = 0;
        const maybeA = new Set();
        const maybeB = new Set();
        for (const s of scored) {
            if (matchA.has(s.i) || matchB.has(s.j)) {
                continue;
            }
            if (s.score >= SAME && !clash(s.i, s.j)) {
                link(s.i, s.j, a.columns[nameA], s.score);
                byName++;
            } else if (!maybeA.has(s.i) && !maybeB.has(s.j)) {
                maybe.push({ a: s.i, b: s.j, score: s.score, why: s.score >= SAME ? `${s.why}, but their ${clashWhat(s.i, s.j)} differ` : s.why });
                maybeA.add(s.i);
                maybeB.add(s.j);
            }
        }
        if (byName) {
            matchedBy.push(a.columns[nameA]);
        }
        function clashWhat(i, j) {
            return ['email', 'phone', 'id']
                .filter((f) => {
                    const ia = fa.indexOf(f);
                    const ib = fb.indexOf(f);
                    return ia >= 0 && ib >= 0 && cellKey(f, a.rows[i][ia]) && cellKey(f, b.rows[j][ib]) && cellKey(f, a.rows[i][ia]) !== cellKey(f, b.rows[j][ib]);
                })
                .map((f) => (f === 'id' ? 'IDs' : `${f}s`))
                .join(' and ');
        }
    }
    // A "maybe" is not a match: those rows stay in the missing lists, flagged, so nobody is hidden by a guess.
    const onlyA = a.rows.map((_, i) => i).filter((i) => !matchA.has(i));
    const onlyB = b.rows.map((_, j) => j).filter((j) => !matchB.has(j));
    // Details that differ between matched rows, column by column for the columns both lists have.
    const shared = [];
    fa.forEach((f, ia) => {
        const ib = fb.indexOf(f);
        if (ib >= 0 && f !== 'serial') {
            shared.push({ f, ia, ib });
        }
    });
    const differ = [];
    for (const m of matched) {
        for (const { f, ia, ib } of shared) {
            const va = a.rows[m.a][ia];
            const vb = b.rows[m.b][ib];
            // A blank on one side is a list that does not have it, not a difference.
            if (isEmpty(va) || isEmpty(vb)) {
                continue;
            }
            const ka = f === 'name' ? nameTokens(va).slice().sort().join(' ') : cellKey(f, va);
            const kb = f === 'name' ? nameTokens(vb).slice().sort().join(' ') : cellKey(f, vb);
            if (ka !== kb) {
                differ.push({ a: m.a, b: m.b, column: a.columns[ia], aValue: va, bValue: vb });
            }
        }
    }
    return { onlyA, onlyB, matched, maybe, differ, matchedBy };
}

// ---------- missing ----------

/**
 * Rows with a required cell empty, a placeholder ("NA", "-", "nil") or, for emails and phone numbers, not valid.
 * @param {{ required?: string[] }} [options] column names; default the name, email and phone columns, else all
 * @returns {{ problems: { row: number, issues: { column: string, what: string }[] }[], required: string[], counts: object }}
 */
function findMissing(table, options = {}) {
    const { columns, rows } = table;
    const fields = fieldsOf(columns);
    let req = [];
    for (const k of options.required || []) {
        const at = findColumn(columns, k);
        if (at >= 0 && !req.includes(at)) {
            req.push(at);
        }
    }
    if (!req.length) {
        req = ['name', 'email', 'phone'].map((f) => fields.indexOf(f)).filter((i) => i >= 0);
    }
    if (!req.length) {
        req = columns.map((_, i) => i);
    }
    const problems = [];
    const counts = {};
    rows.forEach((r, i) => {
        const issues = [];
        for (const c of req) {
            const v = r[c];
            let what = null;
            if (isEmpty(v)) {
                what = 'empty';
            } else if (isPlaceholder(v)) {
                what = `says "${String(v).trim()}"`;
            } else if (fields[c] === 'email' && !findEmails(String(v)).length) {
                what = 'not a valid email';
            } else if (fields[c] === 'phone' && !findPhones(String(v)).length && !/^\d{10}$/.test(String(v).replace(/\D/g, ''))) {
                what = 'not a valid phone number';
            }
            if (what) {
                issues.push({ column: columns[c], what });
                counts[columns[c]] = (counts[columns[c]] || 0) + 1;
            }
        }
        if (issues.length) {
            problems.push({ row: i, issues });
        }
    });
    return { problems, required: req.map((c) => columns[c]), counts };
}

// ---------- sort ----------

/** How a column sorts: 'number' when most cells are numbers, 'date' when most are dates, else 'text'. */
function columnKind(rows, c) {
    const values = rows.map((r) => r[c]).filter((v) => !isEmpty(v) && !isPlaceholder(v));
    if (!values.length) {
        return 'text';
    }
    const nums = values.filter((v) => Number.isFinite(parseNumber(v))).length;
    if (nums / values.length >= 0.8) {
        return 'number';
    }
    const dates = values.filter((v) => {
        const d = findDates(String(v));
        return d.length === 1 && d[0].raw.length >= String(v).trim().length - 1;
    }).length;
    if (dates / values.length >= 0.8) {
        return 'date';
    }
    return 'text';
}

const collator = new Intl.Collator('en-IN', { numeric: true, sensitivity: 'base' });

/**
 * Sorted rows (a new array; the table is not changed). Blanks always go last.
 * @param {{ by: { column: string, desc?: boolean }[] }} options
 */
function sortTable(table, options) {
    const keys = [];
    for (const k of options.by || []) {
        const c = findColumn(table.columns, k.column);
        if (c >= 0) {
            keys.push({ c, desc: !!k.desc, kind: columnKind(table.rows, c) });
        }
    }
    if (!keys.length) {
        return { rows: table.rows.slice(), keys: [] };
    }
    const value = (v, kind) => {
        if (isEmpty(v) || isPlaceholder(v)) {
            return null;
        }
        if (kind === 'number') {
            const n = parseNumber(v);
            return Number.isFinite(n) ? n : null;
        }
        if (kind === 'date') {
            const d = findDates(String(v));
            return d.length ? d[0].value : null;
        }
        return String(v).trim();
    };
    const decorated = table.rows.map((r, i) => ({ r, i, vals: keys.map((k) => value(r[k.c], k.kind)) }));
    decorated.sort((x, y) => {
        for (let k = 0; k < keys.length; k++) {
            const a = x.vals[k];
            const b = y.vals[k];
            if (a === null && b === null) {
                continue;
            }
            if (a === null) {
                return 1;
            }
            if (b === null) {
                return -1;
            }
            let d = keys[k].kind === 'text' ? collator.compare(a, b) : a < b ? -1 : a > b ? 1 : 0;
            if (keys[k].desc) {
                d = -d;
            }
            if (d) {
                return d;
            }
        }
        return x.i - y.i;
    });
    return { rows: decorated.map((d) => d.r), keys: keys.map((k) => ({ column: table.columns[k.c], desc: k.desc, kind: k.kind })) };
}

// ---------- totals ----------

/** Columns that hold numbers worth adding (not serial numbers, phones, PIN codes, years or IDs). */
function numericColumns(table) {
    const fields = fieldsOf(table.columns);
    return table.columns
        .map((c, i) => i)
        .filter((i) => !['serial', 'phone', 'pincode', 'id', 'age', 'date', 'dob'].includes(fields[i]) && !/\b(year|yr|pin|zip|roll|id|no|number|phone|mobile)\b/i.test(normHeader(table.columns[i])))
        .filter((i) => columnKind(table.rows, i) === 'number');
}

const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Totals. With groupBy: a row per group (Count and the sum of each value column), biggest first, and a Total row.
 * Without: a row per value column with its count, sum, average, smallest and largest.
 * @param {{ groupBy?: string, values?: string[], average?: boolean }} [options]
 */
function summarize(table, options = {}) {
    let valueCols = [];
    for (const v of options.values || []) {
        const at = findColumn(table.columns, v);
        if (at >= 0 && !valueCols.includes(at)) {
            valueCols.push(at);
        }
    }
    if (!valueCols.length) {
        valueCols = numericColumns(table);
    }
    const g = options.groupBy ? findColumn(table.columns, options.groupBy) : -1;
    if (options.groupBy && g < 0) {
        return { error: `there is no "${options.groupBy}" column`, columns: [], rows: [] };
    }
    if (g >= 0) {
        valueCols = valueCols.filter((c) => c !== g);
        const groups = new Map();
        for (const r of table.rows) {
            const raw = isEmpty(r[g]) ? '' : String(r[g]).trim();
            const key = normText(raw);
            if (!groups.has(key)) {
                groups.set(key, { label: raw || '(blank)', count: 0, sums: valueCols.map(() => 0), n: valueCols.map(() => 0) });
            }
            const grp = groups.get(key);
            grp.count++;
            valueCols.forEach((c, k) => {
                const num = parseNumber(r[c]);
                if (Number.isFinite(num)) {
                    grp.sums[k] += num;
                    grp.n[k]++;
                }
            });
        }
        const list = [...groups.values()].sort((x, y) => (valueCols.length ? y.sums[0] - x.sums[0] : 0) || y.count - x.count || collator.compare(x.label, y.label));
        const columns = [table.columns[g], 'Count', ...valueCols.flatMap((c) => (options.average ? [`Total ${table.columns[c]}`, `Average ${table.columns[c]}`] : [`Total ${table.columns[c]}`]))];
        const rows = list.map((grp) => [grp.label, grp.count, ...valueCols.flatMap((c, k) => (options.average ? [round2(grp.sums[k]), grp.n[k] ? round2(grp.sums[k] / grp.n[k]) : ''] : [round2(grp.sums[k])]))]);
        const total = ['Total', table.rows.length];
        valueCols.forEach((c, k) => {
            const s = list.reduce((acc, grp) => acc + grp.sums[k], 0);
            const n = list.reduce((acc, grp) => acc + grp.n[k], 0);
            total.push(round2(s));
            if (options.average) {
                total.push(n ? round2(s / n) : '');
            }
        });
        rows.push(total);
        return { columns, rows, groups: list.length, valueColumns: valueCols.map((c) => table.columns[c]), groupColumn: table.columns[g] };
    }
    const columns = ['Column', 'Count', 'Total', 'Average', 'Smallest', 'Largest'];
    const rows = valueCols.map((c) => {
        const nums = table.rows.map((r) => parseNumber(r[c])).filter(Number.isFinite);
        const sum = nums.reduce((a, b) => a + b, 0);
        return [table.columns[c], nums.length, round2(sum), nums.length ? round2(sum / nums.length) : '', nums.length ? Math.min(...nums) : '', nums.length ? Math.max(...nums) : ''];
    });
    return { columns, rows, groups: 0, valueColumns: valueCols.map((c) => table.columns[c]) };
}

module.exports = { mergeTables, dedupe, compareTables, findMissing, sortTable, summarize, parseNumber, cellKey, phoneKey, columnKind, numericColumns, isPlaceholder };
