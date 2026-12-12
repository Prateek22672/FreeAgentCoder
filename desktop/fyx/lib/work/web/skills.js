'use strict';

/**
 * Category 3, websites and browser work, on the page the person is looking at (the window they called Fyx from), read
 * through Windows UI Automation: their own Chrome or Edge, logged in as they are, nothing sent anywhere.
 *
 *   "save this table as excel"         the page's tables → an .xlsx in Documents\Fyx (undo sets it aside)
 *   "copy all emails on this page"     emails, phone numbers or links on the page → the clipboard
 *   "copy the text of this page"       the page's readable text → the clipboard, or a note file
 *
 * Forms on websites are category 1 (forms/skills.js); what a site's questions mean is learned there.
 */

const path = require('path');
const { writeXlsx } = require('../data/xlsx');
const { findEmails, findPhones, findLinks } = require('../data/extract');

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const norm = (s) => clean(s).toLowerCase();

/** Tables on the page: [{ columns, rows }] from UI Automation's table, row and cell nodes. */
function tablesIn(nodes) {
    const kids = new Map();
    for (const n of nodes) {
        if (n.p >= 0) {
            kids.set(n.p, [...(kids.get(n.p) || []), n]);
        }
    }
    const textOf = (n) => {
        if (clean(n.name)) {
            return clean(n.name);
        }
        return clean((kids.get(n.i) || []).map(textOf).join(' '));
    };
    const tables = [];
    for (const t of nodes.filter((n) => n.ct === 'Table')) {
        const rows = (kids.get(t.i) || []).filter((r) => r.ct === 'DataItem' && /row/i.test(r.lct));
        const grid = [];
        let columns;
        for (const r of rows) {
            const cells = (kids.get(r.i) || []).filter((c) => c.ct === 'DataItem' || c.ct === 'HeaderItem' || c.ct === 'Text');
            const values = cells.map(textOf);
            if (!columns && cells.length && cells.every((c) => /header/i.test(c.lct))) {
                columns = values;
                continue;
            }
            if (values.some(Boolean)) {
                grid.push(values);
            }
        }
        if (!grid.length) {
            continue;
        }
        const width = Math.max(columns ? columns.length : 0, ...grid.map((r) => r.length));
        tables.push({ columns: columns || Array.from({ length: width }, (_, i) => `Column ${i + 1}`), rows: grid.map((r) => [...r, ...Array(width - r.length).fill('')]), named: !!columns });
    }
    return tables;
}

/** The page's words in reading order, a line per block, with links' addresses kept apart. */
function pageText(nodes) {
    const doc = nodes.find((n) => n.ct === 'Document');
    const inDoc = (n) => {
        for (let p = n.p; p >= 0; p = nodes[p].p) {
            if (nodes[p] === doc) {
                return true;
            }
        }
        return false;
    };
    const lines = [];
    const links = [];
    let lastParent = -2;
    for (const n of nodes) {
        if (!doc || !inDoc(n)) {
            continue;
        }
        if (n.ct === 'Hyperlink' && n.val) {
            links.push({ text: clean(n.name), url: n.val });
        }
        if (n.ct !== 'Text' && n.ct !== 'Hyperlink' && !(n.ct === 'DataItem' && !/row/i.test(n.lct))) {
            continue;
        }
        const t = clean(n.name);
        if (!t) {
            continue;
        }
        if (n.p === lastParent && lines.length) {
            lines[lines.length - 1] += ` ${t}`;
        } else {
            lines.push(t);
        }
        lastParent = n.p;
    }
    return { title: doc ? clean(doc.name) : '', text: lines.join('\n'), links };
}

async function readPage(ctx) {
    if (!ctx.target || !ctx.target.hwnd) {
        throw new Error('Open the page first, then call Fyx from it.');
    }
    if (!ctx.hand) {
        throw new Error('Reading pages needs Windows.');
    }
    const raw = await ctx.hand.readRaw(ctx.target.hwnd);
    if (!raw.nodes.some((n) => n.ct === 'Document')) {
        throw new Error('That window is not a web page I can read. Call Fyx from the browser tab.');
    }
    return raw.nodes;
}

const pageTable = {
    id: 'page-table',
    category: 3,
    title: 'Save a table from a web page as a spreadsheet',
    examples: ['save this table as excel', 'copy the table on this page to a spreadsheet', 'download this table', 'put this table in excel'],
    match(text) {
        const t = norm(text);
        if (/\btables?\b/.test(t) && /\b(save|copy|download|export|get|put|make|turn)\b/.test(t) && !/\bfrom (my )?(clipboard|copied)\b/.test(t)) {
            return { score: /\b(this|the) (page|site|website|tab)\b|\bon (this|the) page\b|\bthis table\b/.test(t) ? 0.92 : 0.7, params: { csv: /\bcsv\b/.test(t) } };
        }
        return null;
    },
    async plan(params, ctx) {
        const nodes = await readPage(ctx);
        const tables = tablesIn(nodes);
        const { title } = pageText(nodes);
        if (!tables.length) {
            return { summary: 'I do not see a table on this page. If it is drawn with boxes and not a real table, select it, copy it, and say "make a table from what I copied".', needsOk: false };
        }
        const name = `${(title || 'Table').replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 60).trim()} - ${new Date(ctx.now()).toISOString().slice(0, 10)}.xlsx`;
        const file = path.join(ctx.dirs.documents, 'Fyx', name);
        const biggest = tables.reduce((a, b) => (b.rows.length > a.rows.length ? b : a));
        return {
            summary: `Save ${tables.length === 1 ? 'the table' : `the ${tables.length} tables`} on this page (${biggest.rows.length} rows × ${biggest.columns.length} columns${tables.length > 1 ? ' in the biggest' : ''}) as ${name} in Documents\\Fyx?`,
            details: [biggest.columns.join(' · ').slice(0, 80), ...biggest.rows.slice(0, 3).map((r) => r.join(' · ').slice(0, 80))],
            needsOk: true,
            tables,
            file,
        };
    },
    async run(plan, ctx) {
        const sheets = plan.tables.map((t, i) => ({ name: plan.tables.length === 1 ? 'Table' : `Table ${i + 1}`, columns: t.columns, rows: t.rows.map((r) => r.map((c) => (/^-?\d+(\.\d+)?$/.test(c) && !/^0\d/.test(c) ? Number(c) : c))) }));
        const done = await ctx.apply([{ op: 'write', path: plan.file, content: writeXlsx(sheets) }]);
        if (done.failed && done.failed.length) {
            return { ok: false, summary: `I could not save it: ${done.failed[0].error}` };
        }
        const where = done.done[0].path;
        return { ok: true, summary: `Saved as ${path.basename(where)} in Documents\\Fyx.`, done: 1, undo: done.undo, output: { kind: 'file', path: where } };
    },
};

const COLLECT = [
    ['emails', /\be ?mails?\b|\bmail ids?\b|\bemail address(es)?\b/],
    ['phones', /\bphones?( numbers?)?\b|\bmobile( numbers?)?\b|\bcontact numbers?\b|\bnumbers\b/],
    ['links', /\blinks?\b|\burls?\b|\baddresses of the pages\b|\bpdfs?\b/],
];

const pageCollect = {
    id: 'page-collect',
    category: 3,
    title: 'Copy all emails, phone numbers or links on a web page',
    examples: ['copy all emails on this page', 'get the phone numbers from this page', 'copy every link on this page', 'collect all pdf links here'],
    match(text) {
        const t = norm(text);
        const kinds = COLLECT.filter(([, re]) => re.test(t)).map(([k]) => k);
        if (kinds.length && /\b(copy|get|collect|grab|list|extract|find|pull)\b/.test(t) && /\b(this|the) (page|site|website|tab)\b|\bon (this|the) page\b|\bhere\b/.test(t) && !/\b(copied|clipboard)\b/.test(t)) {
            // Above the copied-text skills (0.9): "on this page" means the page, not what is on the clipboard.
            return { score: 0.95, params: { kinds, pdfOnly: /\bpdfs?\b/.test(t) } };
        }
        return null;
    },
    async plan(params, ctx) {
        const nodes = await readPage(ctx);
        const { text, links } = pageText(nodes);
        const found = [];
        if (params.kinds.includes('emails')) {
            found.push(...findEmails(`${text}\n${links.map((l) => l.url.replace(/^mailto:/i, '')).join('\n')}`).map((e) => e.display || e.value));
        }
        if (params.kinds.includes('phones')) {
            found.push(...findPhones(text).map((p) => p.display || p.value));
        }
        if (params.kinds.includes('links')) {
            const urls = links.map((l) => l.url).filter((u) => /^https?:/i.test(u) && (!params.pdfOnly || /\.pdf(\?|#|$)/i.test(u)));
            found.push(...(urls.length ? urls : findLinks(text).map((l) => l.display || l.value)));
        }
        const unique = [...new Set(found.map(clean).filter(Boolean))];
        if (!unique.length) {
            return { summary: `I found no ${params.kinds.join(' or ')} on this page.`, needsOk: false };
        }
        return {
            summary: `Copy ${unique.length} ${(params.pdfOnly ? ['PDF links'] : params.kinds).map((k) => (unique.length === 1 ? k.replace(/s$/, '') : k)).join(' and ')} from this page?`,
            details: unique.slice(0, 8),
            needsOk: true,
            items: unique,
        };
    },
    async run(plan, ctx) {
        ctx.clipboard.writeText(plan.items.join('\r\n'));
        return { ok: true, summary: `Copied ${plan.items.length}, one per line. Paste anywhere.`, done: plan.items.length, output: { kind: 'text', text: plan.items.join('\n') } };
    },
};

const pageCopy = {
    id: 'page-text',
    category: 3,
    title: 'Copy or keep the text of a web page',
    examples: ['copy the text of this page', 'save this page as a note', 'keep this article for later'],
    match(text) {
        const t = norm(text);
        if (/\b(copy|save|keep|store)\b.*\b(text|words|article|page|post)\b/.test(t) && /\b(this|the) (page|article|post|site|tab)\b/.test(t) && !/\btables?\b|\bemails?\b|\blinks?\b|\bphones?\b/.test(t)) {
            return { score: 0.85, params: { save: /\b(save|keep|store|note|later)\b/.test(t) } };
        }
        return null;
    },
    async plan(params, ctx) {
        const nodes = await readPage(ctx);
        const { title, text } = pageText(nodes);
        if (text.length < 40) {
            return { summary: 'There is hardly any text on this page for me to take.', needsOk: false };
        }
        const words = text.split(/\s+/).length;
        if (!params.save) {
            return { summary: `Copy this page's text (${words} words)?`, details: text.split('\n').slice(0, 3).map((l) => l.slice(0, 80)), needsOk: true, text, title };
        }
        const name = `${(title || 'Page').replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 60).trim()}.txt`;
        return { summary: `Keep this page (${words} words) as ${name} in Documents\\Fyx\\Notes?`, details: text.split('\n').slice(0, 3).map((l) => l.slice(0, 80)), needsOk: true, text, title, file: path.join(ctx.dirs.documents, 'Fyx', 'Notes', name) };
    },
    async run(plan, ctx) {
        if (!plan.file) {
            ctx.clipboard.writeText(plan.text);
            return { ok: true, summary: 'Copied the page’s text.', done: 1 };
        }
        const done = await ctx.apply([{ op: 'write', path: plan.file, content: `${plan.title}\r\n\r\n${plan.text.replace(/\n/g, '\r\n')}\r\n` }]);
        if (done.failed && done.failed.length) {
            return { ok: false, summary: `I could not save it: ${done.failed[0].error}` };
        }
        return { ok: true, summary: `Kept as ${path.basename(done.done[0].path)} in Documents\\Fyx\\Notes.`, done: 1, undo: done.undo, output: { kind: 'file', path: done.done[0].path } };
    },
};

module.exports = [pageTable, pageCollect, pageCopy];
module.exports.helpers = { tablesIn, pageText };
