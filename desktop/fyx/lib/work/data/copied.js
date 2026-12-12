'use strict';

/**
 * Category 4, copied text and data: five skills that work on what the person just copied.
 *   copied-to-table    what I copied → an Excel / CSV / JSON file in Documents\Fyx
 *   copied-extract     the emails / phone numbers / links (dates, amounts) in it → a clean list on the clipboard
 *   clean-text         extra spaces, broken lines, curly quotes, invisible characters, bullets, markdown → clipboard
 *   copied-to-contacts contact blocks → a .vcf file
 *   add-to-list        a copied snippet → a new row in a running CSV the person names ("my companies list")
 * Reading the clipboard is looking; files are only written through ctx.apply after the person says yes. A skill that
 * only puts text on the clipboard does not ask first, and hands back what was there before (`previousClipboard`).
 */

const nodePath = require('path');
const { parseCopied } = require('./formats');
const { htmlToText } = require('./html');
const { extractAll } = require('./extract');
const { clean, describe } = require('./clean');
const { contactsFrom, toVcf } = require('./vcard');
const { canonicalField, normHeader } = require('./headers');
const { normText } = require('./fuzzy');
const { parseCsv } = require('./csv');
const { toTable } = require('./table');
const { tableBytes, fyxFolder, safeFileName, stamp, decodeText } = require('./io');
const { has, words, folderFromText, readClipboard, where } = require('./lang');

const CATEGORY = 4;

// ---------- shared ----------

const COPY_WORDS = ['copied', 'copy', 'clipboard', 'pasted', 'paste', 'copyed', 'coppied', 'kiya hua', 'copy kiya', 'copied text', 'copied data'];
const THIS_WORDS = ['this', 'it', 'that', 'these', 'ye', 'yeh', 'isko', 'isse', 'inko', 'what i copied', 'the text', 'the data', 'this data', 'this text'];
const FILE_RE = /\.(csv|xlsx|xlsm|tsv|xls)\b/i;
// A web page in front of the person is the web skills' work (lib/work/web): they read the page itself.
const onPage = (t) => /\b(this|the|that|current|open)\s+(web\s*)?(page|site|website|tab)\b|\bwebpage\b|\bwebsite\b/i.test(t);
// Doing something with a mail or message, rather than pulling addresses out of copied text.
const MAIL_WORK = ['summarise', 'summarize', 'summary', 'reply', 'respond', 'answer', 'write', 'draft', 'compose', 'send', 'forward', 'translate', 'explain', 'read', 'check', 'unread', 'inbox', 'from my boss', 'last mail', 'this mail', 'that mail', 'the mail', 'this message', 'this chat'];
const SHEET_OPS = ['merge', 'combine', 'duplicate', 'duplicates', 'dedupe', 'dublicate', 'compare', 'sort', 'total', 'totals', 'missing', 'blank', 'blanks', 'group', 'summary', 'sum', 'average', 'hatao', 'hata'];

/** "C:\...\Documents\Fyx\Copied table.xlsx" said simply, for summaries. */
const sayPath = (p, ctx) => `${nodePath.basename(p)} in ${where(p, ctx)}`;

async function copiedText(ctx) {
    const { text, html } = await readClipboard(ctx);
    const plain = text && text.trim() ? text : html ? htmlToText(html) : '';
    return { text: plain, html };
}

const NOTHING_COPIED = { summary: 'Nothing is copied right now. Copy the text or table first, then ask again.', details: [], changes: [], needsOk: false, nothing: true };

/** Writes text to the clipboard; the line ends Windows apps expect. */
async function putOnClipboard(ctx, text) {
    const eol = ctx.eol || (process.platform === 'win32' ? '\r\n' : '\n');
    await Promise.resolve(ctx.clipboard.writeText(String(text).replace(/\r?\n/g, eol)));
}

/** Carries out file changes and says what happened. */
async function applyFiles(plan, ctx) {
    const result = await ctx.apply(plan.changes || []);
    const written = (result.done || []).filter((d) => d.op === 'write').map((d) => d.path);
    return { result, written, failed: result.failed || [] };
}

function failedSummary(failed) {
    return failed.map((f) => f.error).filter(Boolean)[0] || 'the file could not be written';
}

// ---------- 1. copied-to-table ----------

const NUMBER_RE = /^-?(?:0|[1-9]\d{0,14}|[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d?(?:,\d{2})*,\d{3})(?:\.\d+)?$/;

/**
 * Cells as Excel should hold them: a column of plain numbers becomes numbers (so it adds up), but phone numbers,
 * PIN codes, IDs and anything with a leading zero stay text; "2026-12-09" becomes a real date.
 */
function typeForExcel(columns, rows) {
    const textOnly = columns.map((c) => ['phone', 'pincode', 'id', 'serial'].includes(canonicalField(c)) || /\b(phone|mobile|pin|zip|aadhaar|pan|account|ifsc|code|roll)\b/i.test(normHeader(c)));
    const numeric = columns.map((_, i) => {
        if (textOnly[i]) {
            return false;
        }
        const vals = rows.map((r) => r[i]).filter((v) => v !== '' && v !== null && v !== undefined);
        return vals.length > 0 && vals.filter((v) => typeof v === 'number' || NUMBER_RE.test(String(v).trim())).length / vals.length >= 0.8;
    });
    return rows.map((r) =>
        r.map((v, i) => {
            if (numeric[i] && typeof v === 'string' && NUMBER_RE.test(v.trim())) {
                return Number(v.trim().replace(/,/g, ''));
            }
            if (!textOnly[i] && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim())) {
                const [y, m, d] = v.trim().split('-').map(Number);
                const date = new Date(y, m - 1, d);
                if (date.getMonth() === m - 1 && date.getDate() === d) {
                    return date;
                }
            }
            return v;
        }),
    );
}

const FORMAT_NAMES = {
    html: 'a web table', tsv: 'cells copied from a spreadsheet', csv: 'comma-separated text', 'csv-semicolon': 'semicolon-separated text',
    'csv-pipe': 'text split by |', markdown: 'a markdown table', keyvalue: '"Key: value" lines', json: 'JSON', aligned: 'columns lined up with spaces', lines: 'a list, one item a line',
};

const copiedToTable = {
    id: 'copied-to-table',
    category: CATEGORY,
    title: 'Turn what you copied into a table',
    examples: ['turn what I copied into an Excel file', 'make a csv from the copied table', 'convert clipboard to json', 'copy kiya hua data excel mein daal do', 'save this table as a spreadsheet'],
    match(text) {
        const t = String(text || '');
        if (FILE_RE.test(t) || onPage(t) || has(t, SHEET_OPS) || has(t, ['contact', 'contacts', 'vcf', 'vcard', 'pdf', 'word', 'docx', 'clean', 'email', 'emails', 'phone', 'list mein', 'to my list'])) {
            return null;
        }
        const ws = words(t);
        let format = null;
        if (ws.includes('json')) {
            format = 'json';
        } else if (ws.includes('csv')) {
            format = 'csv';
        } else if (ws.includes('tsv')) {
            format = 'tsv';
        } else if (has(t, ['excel', 'xlsx', 'xls', 'exel', 'excell', 'spreadsheet', 'spreadsheets', 'spread sheet', 'sheet', 'workbook', 'table', 'tabel', 'tables'])) {
            format = 'xlsx';
        }
        if (!format) {
            return null;
        }
        const copy = has(t, COPY_WORDS);
        const thisWord = has(t, THIS_WORDS);
        const verb = has(t, ['turn', 'make', 'convert', 'save', 'put', 'create', 'banao', 'bana', 'daal', 'dal', 'export', 'into', 'as', 'to', 'mein', 'me', 'change']);
        if (copy && verb) {
            return { score: 0.92, params: { format, folderText: t } };
        }
        if (thisWord && verb) {
            return { score: 0.8, params: { format, folderText: t } };
        }
        return null;
    },
    async plan(params, ctx) {
        const { text, html } = await copiedText(ctx);
        if (!text.trim() && !html) {
            return NOTHING_COPIED;
        }
        const table = parseCopied(text, html);
        if (!table || table.rows.length === 0) {
            return { summary: 'What you copied has no rows I can make into a table.', details: [], changes: [], needsOk: false, nothing: true };
        }
        const format = params.format || 'xlsx';
        const folder = (params.folder || folderFromText(params.folderText, ctx)) || fyxFolder(ctx);
        const base = safeFileName(table.notes && table.notes.title ? table.notes.title : `Copied table ${stamp(ctx)}`);
        const path = nodePath.join(folder, `${base}.${format}`);
        const rows = format === 'xlsx' ? typeForExcel(table.columns, table.rows) : table.rows;
        const content = tableBytes(path, { name: 'Copied', columns: table.columns, rows });
        const details = [
            `${table.rows.length} row${table.rows.length === 1 ? '' : 's'}, ${table.columns.length} column${table.columns.length === 1 ? '' : 's'}, read as ${FORMAT_NAMES[table.format] || table.format}`,
            `Columns: ${table.columns.slice(0, 8).join(', ')}${table.columns.length > 8 ? ` and ${table.columns.length - 8} more` : ''}`,
        ];
        if (table.notes.title) {
            details.push(`Title line above the header left out: "${table.notes.title}"`);
        }
        if (table.notes.blankRows) {
            details.push(`${table.notes.blankRows} blank row${table.notes.blankRows === 1 ? '' : 's'} left out`);
        }
        if (table.notes.headerless) {
            details.push('No header row was found, so the columns are numbered');
        }
        const label = format === 'xlsx' ? 'an Excel file' : `a ${format.toUpperCase()} file`;
        return {
            summary: `Save ${table.rows.length} row${table.rows.length === 1 ? '' : 's'} from what you copied as ${label} in ${where(path, ctx)}`,
            details,
            changes: [{ op: 'mkdir', path: folder }, { op: 'write', path, content }],
            needsOk: true,
            output: { kind: 'table', columns: table.columns, rows: table.rows.slice(0, 20) },
            table,
        };
    },
    async run(plan, ctx) {
        if (plan.nothing) {
            return { ok: false, summary: plan.summary };
        }
        const { result, written, failed } = await applyFiles(plan, ctx);
        if (!written.length) {
            return { ok: false, summary: `The file was not saved: ${failedSummary(failed)}.`, failed, undo: result.undo };
        }
        return { ok: true, summary: `Saved ${sayPath(written[0], ctx)}`, done: written.length, failed, undo: result.undo, output: { kind: 'file', path: written[0] } };
    },
};

// ---------- 2. copied-extract ----------

const KIND_WORDS = {
    emails: ['email', 'emails', 'e mail', 'e mails', 'mail id', 'mail ids', 'email id', 'email ids', 'emial', 'emials', 'email addresses', 'mail addresses'],
    phones: ['phone', 'phones', 'phone number', 'phone numbers', 'mobile', 'mobiles', 'mobile numbers', 'numbers', 'number', 'contact numbers', 'whatsapp', 'nos', 'phone nos', 'mobile nos', 'landline'],
    links: ['link', 'links', 'url', 'urls', 'website', 'websites', 'site', 'sites', 'web addresses'],
    dates: ['date', 'dates', 'tarikh'],
    money: ['amount', 'amounts', 'price', 'prices', 'money', 'rupees', 'rupee', 'cost', 'costs', 'rates', 'figures'],
};
const KIND_NAMES = { emails: ['email', 'emails'], phones: ['phone number', 'phone numbers'], links: ['link', 'links'], dates: ['date', 'dates'], money: ['amount', 'amounts'] };

/** Links, emails and phone numbers that sit only in the HTML (a web page's links copy as their words, not the address). */
function fromHtml(html) {
    const extra = [];
    const re = /href\s*=\s*["']([^"']+)["']/gi;
    let m;
    while ((m = re.exec(html || ''))) {
        const href = m[1].replace(/&amp;/g, '&');
        if (/^mailto:/i.test(href)) {
            extra.push(decodeURIComponent(href.slice(7).split('?')[0]));
        } else if (/^tel:/i.test(href)) {
            extra.push(decodeURIComponent(href.slice(4)));
        } else if (/^https?:\/\//i.test(href)) {
            extra.push(href);
        }
    }
    return extra.join('\n');
}

const copiedExtract = {
    id: 'copied-extract',
    category: CATEGORY,
    title: 'Pull emails, phone numbers or links out of what you copied',
    examples: ['extract the emails from what I copied', 'get all phone numbers from this', 'pull out the links', 'isme se email ids nikaal do', 'list the mobile numbers in the copied text'],
    match(text) {
        const t = String(text || '');
        if (FILE_RE.test(t) || onPage(t) || has(t, ['vcf', 'vcard', 'duplicate', 'duplicates', 'merge', 'compare', 'sort'])) {
            return null;
        }
        // Working with a mail or a chat (summarise it, answer it, write one) is the model's job, not a list of addresses.
        if (has(t, MAIL_WORK)) {
            return null;
        }
        const kinds = Object.keys(KIND_WORDS).filter((k) => has(t, KIND_WORDS[k]));
        const contacts = has(t, ['contacts', 'contact details', 'contact info']);
        if (!kinds.length && !contacts) {
            return null;
        }
        // Only an extracting verb ("extract", "pull out", "nikaal do", "get all") or the words "copied / clipboard /
        // selected" make this about what was copied; "find the email from Rahul" is a search of the inbox.
        const extracting = has(t, ['extract', 'pull', 'grab', 'collect', 'nikaal', 'nikalo', 'nikal', 'nikaalo', 'scrape', 'separate', 'take out', 'copy out', 'list out', 'get all', 'find all', 'list all', 'give me all', 'show all', 'all the', 'every', 'only the']);
        const copied = has(t, ['copied', 'clipboard', 'pasted', 'selected', 'selection', 'what i copied', 'copied text', 'this text', 'the text', 'isme', 'is text', 'copy kiya']);
        const asking = has(t, ['get', 'find', 'list', 'give', 'show', 'fetch', 'take']);
        if (!extracting && !(copied && asking)) {
            return null;
        }
        const toFile = has(t, ['file', 'csv', 'excel', 'sheet', 'save']);
        const params = { kinds: kinds.length ? kinds : ['emails', 'phones'], toFile, folderText: t };
        if (contacts && !kinds.length) {
            return { score: 0.7, params };
        }
        return { score: extracting && copied ? 0.93 : extracting ? 0.85 : 0.88, params };
    },
    async plan(params, ctx) {
        const { text, html } = await copiedText(ctx);
        if (!text.trim() && !html) {
            return NOTHING_COPIED;
        }
        const kinds = params.kinds && params.kinds.length ? params.kinds : ['emails', 'phones', 'links'];
        const source = `${text}\n${fromHtml(html)}`;
        const year = new Date(ctx.now ? ctx.now() : Date.now()).getFullYear();
        const found = extractAll(source, kinds, { nowYear: year });
        const lines = [];
        const counts = [];
        const rows = [];
        for (const k of kinds) {
            const items = found[k] || [];
            if (!items.length) {
                continue;
            }
            counts.push(`${items.length} ${KIND_NAMES[k][items.length === 1 ? 0 : 1]}`);
            for (const it of items) {
                lines.push(it.display);
                rows.push([KIND_NAMES[k][0].replace(/^./, (c) => c.toUpperCase()), it.display]);
            }
        }
        if (!lines.length) {
            const asked = kinds.map((k) => KIND_NAMES[k][1]).join(' or ');
            return { summary: `I found no ${asked} in what you copied.`, details: [], changes: [], needsOk: false, nothing: true };
        }
        const plan = {
            summary: `Found ${counts.join(', ')}${params.toFile ? '' : '; I will put the list on your clipboard'}`,
            details: lines.slice(0, 8).concat(lines.length > 8 ? [`and ${lines.length - 8} more`] : []),
            changes: [],
            needsOk: false,
            clipboardText: lines.join('\n'),
            output: { kind: 'text', text: lines.join('\n') },
        };
        if (params.toFile) {
            const folder = (params.folder || folderFromText(params.folderText, ctx)) || fyxFolder(ctx);
            const single = kinds.filter((k) => (found[k] || []).length).length === 1;
            const path = nodePath.join(folder, `${safeFileName(single ? `${KIND_NAMES[kinds.find((k) => (found[k] || []).length)][1].replace(/^./, (c) => c.toUpperCase())}` : 'Extracted')} ${stamp(ctx)}.csv`);
            const table = single ? { columns: [rows[0][0]], rows: rows.map((r) => [r[1]]) } : { columns: ['Type', 'Value'], rows };
            plan.changes = [{ op: 'mkdir', path: folder }, { op: 'write', path, content: tableBytes(path, table) }];
            plan.needsOk = true;
            plan.summary = `Found ${counts.join(', ')}; save them to ${where(path, ctx)} and put them on your clipboard`;
        }
        return plan;
    },
    async run(plan, ctx) {
        if (plan.nothing) {
            return { ok: false, summary: plan.summary };
        }
        const { text: before } = await readClipboard(ctx);
        await putOnClipboard(ctx, plan.clipboardText);
        const n = plan.clipboardText.split('\n').length;
        if (plan.changes && plan.changes.length) {
            const { result, written, failed } = await applyFiles(plan, ctx);
            if (!written.length) {
                return { ok: false, summary: `The ${n} items are on your clipboard, but the file was not saved: ${failedSummary(failed)}.`, failed, undo: result.undo, previousClipboard: before };
            }
            return { ok: true, summary: `${n} item${n === 1 ? '' : 's'} on your clipboard and saved as ${sayPath(written[0], ctx)}`, done: 1, failed, undo: result.undo, output: { kind: 'file', path: written[0] }, previousClipboard: before };
        }
        return { ok: true, summary: `${n} item${n === 1 ? ' is' : 's are'} on your clipboard; paste with Ctrl+V`, done: 1, undo: [], output: plan.output, previousClipboard: before };
    },
};

// ---------- 3. clean-text ----------

const cleanText = {
    id: 'clean-text',
    category: CATEGORY,
    title: 'Clean up copied text',
    examples: ['clean up this text', 'remove the extra spaces and line breaks', 'fix the smart quotes in what I copied', 'text saaf kar do', 'make this plain text, no markdown'],
    match(text) {
        const t = String(text || '');
        // Folders, mail, pages and files have their own tidying.
        if (FILE_RE.test(t) || onPage(t) || has(t, ['folder', 'desktop', 'downloads', 'inbox', 'mail', 'mails', 'files', 'photos', 'disk', 'drive', 'cache', 'duplicates', 'duplicate', 'pc', 'laptop', 'computer', 'registry'])) {
            return null;
        }
        const specific = has(t, ['extra spaces', 'double spaces', 'line breaks', 'linebreaks', 'smart quotes', 'curly quotes', 'zero width', 'invisible characters', 'hidden characters', 'bullets', 'bullet points', 'markdown', 'hyphens', 'broken lines', 'formatting', 'plain text', 'asterisks']);
        const cleanVerb = has(t, ['clean', 'cleanup', 'tidy', 'fix', 'remove', 'strip', 'saaf', 'sudhar', 'theek', 'normalize', 'normalise', 'unformat', 'plain']);
        const target = has(t, ['text', 'this', 'it', 'copied', 'clipboard', 'paragraph', 'para', 'content', 'formatting', 'spaces', 'ye', 'isko', 'pasted']);
        if (!cleanVerb) {
            return null;
        }
        if (!(specific || target)) {
            return null;
        }
        const params = {
            bullets: has(t, ['remove bullets', 'no bullets', 'drop bullets', 'without bullets', 'remove the bullets', 'bullets hatao']) ? 'drop' : 'dash',
            joinLines: !has(t, ['keep line breaks', 'keep the line breaks', 'keep lines']),
        };
        return { score: specific ? 0.94 : 0.85, params };
    },
    async plan(params, ctx) {
        const { text } = await copiedText(ctx);
        if (!text.trim()) {
            return NOTHING_COPIED;
        }
        const result = clean(text, { bullets: params.bullets, joinLines: params.joinLines });
        if (!result.changed) {
            return { summary: 'What you copied is already clean; nothing to fix.', details: [], changes: [], needsOk: false, nothing: true };
        }
        const preview = result.text.split('\n').slice(0, 6).map((l) => (l.length > 90 ? `${l.slice(0, 87)}...` : l));
        return {
            summary: `Clean the copied text (${describe(result.changes)}) and put it back on your clipboard`,
            details: preview,
            changes: [],
            needsOk: false,
            clipboardText: result.text,
            output: { kind: 'text', text: result.text },
            fixed: result.changes,
        };
    },
    async run(plan, ctx) {
        if (plan.nothing) {
            return { ok: false, summary: plan.summary };
        }
        const { text: before } = await readClipboard(ctx);
        await putOnClipboard(ctx, plan.clipboardText);
        return { ok: true, summary: 'The clean text is on your clipboard; paste with Ctrl+V', done: 1, undo: [], output: plan.output, previousClipboard: before };
    },
};

// ---------- 4. copied-to-contacts ----------

const copiedToContacts = {
    id: 'copied-to-contacts',
    category: CATEGORY,
    title: 'Make contacts from what you copied',
    examples: ['make contacts from this', 'save these as contacts', 'create a vcf from the copied list', 'in sab ko contacts mein save karo', 'turn this into a vcard'],
    match(text) {
        const t = String(text || '');
        if (FILE_RE.test(t) || onPage(t)) {
            return null;
        }
        const strong = has(t, ['vcf', 'vcard', 'vcards', 'v card', 'contact card', 'contact cards']);
        const contacts = has(t, ['contact', 'contacts', 'contcts', 'contats', 'address book', 'phonebook', 'phone book']);
        const verb = has(t, ['make', 'create', 'save', 'add', 'turn', 'convert', 'import', 'banao', 'bana', 'karo', 'export', 'put']);
        if (strong) {
            return { score: 0.95, params: { folderText: t } };
        }
        if (contacts && verb && !has(t, ['extract', 'nikaal', 'nikalo', 'list of'])) {
            return { score: 0.88, params: { folderText: t } };
        }
        return null;
    },
    async plan(params, ctx) {
        const { text, html } = await copiedText(ctx);
        if (!text.trim() && !html) {
            return NOTHING_COPIED;
        }
        const { contacts, skipped } = contactsFrom(text, html);
        if (!contacts.length) {
            return { summary: 'I found no contacts in what you copied (no phone numbers or emails).', details: skipped.slice(0, 3).map((s) => `Left out: ${s}`), changes: [], needsOk: false, nothing: true };
        }
        const folder = (params.folder || folderFromText(params.folderText, ctx)) || fyxFolder(ctx);
        const path = nodePath.join(folder, `Contacts ${stamp(ctx)}.vcf`);
        const details = contacts.slice(0, 8).map((c) =>
            [c.name + (c.guessedName ? ' (name guessed)' : ''), c.org, ...c.phones.map((p) => p.display), ...c.emails.map((e) => e.display)].filter(Boolean).join(' · '),
        );
        if (contacts.length > 8) {
            details.push(`and ${contacts.length - 8} more`);
        }
        for (const s of skipped.slice(0, 2)) {
            details.push(`Left out (no number or email): ${s}`);
        }
        return {
            summary: `Make ${contacts.length} contact${contacts.length === 1 ? '' : 's'} as a .vcf file in ${where(path, ctx)}`,
            details,
            changes: [{ op: 'mkdir', path: folder }, { op: 'write', path, content: toVcf(contacts) }],
            needsOk: true,
            output: { kind: 'table', columns: ['Name', 'Phone', 'Email', 'Company'], rows: contacts.map((c) => [c.name, c.phones.map((p) => p.display).join(', '), c.emails.map((e) => e.display).join(', '), c.org]) },
            contacts,
            skipped,
        };
    },
    async run(plan, ctx) {
        if (plan.nothing) {
            return { ok: false, summary: plan.summary };
        }
        const { result, written, failed } = await applyFiles(plan, ctx);
        if (!written.length) {
            return { ok: false, summary: `The contacts file was not saved: ${failedSummary(failed)}.`, failed, undo: result.undo };
        }
        const n = plan.contacts.length;
        return {
            ok: true,
            summary: `Saved ${n} contact${n === 1 ? '' : 's'} as ${sayPath(written[0], ctx)}; open it to add them, or import it in Google Contacts`,
            done: n,
            failed,
            undo: result.undo,
            output: { kind: 'file', path: written[0] },
        };
    },
};

// ---------- 5. add-to-list ----------

const LIST_EXCLUDE = ['todo', 'to do', 'to-do', 'todos', 'task', 'tasks', 'reminder', 'reminders', 'calendar', 'playlist', 'watchlist', 'watch later', 'contacts', 'whatsapp'];

/** The list a request names: "my companies list" → "companies"; "list: leads" → "leads"; plain "my list" → "My list". */
function listNameFrom(text) {
    const s = String(text || '').replace(/[’']/g, '');
    const patterns = [
        /\blist\s*[:\-–]\s*([\p{L}\p{N} &-]{2,40})\s*$/iu,
        /\b(?:to|in|into|on|onto)\s+(?:my|the|our|mere|meri)\s+([\p{L}\p{N} &-]{1,40}?)\s+(?:list|sheet|tracker|csv)\b/iu,
        /\b(?:my|meri|mera|the)\s+([\p{L}\p{N} &-]{1,40}?)\s+(?:list|sheet|tracker)\s+(?:mein|me|main|pe|par)\b/iu,
        /\b([\p{L}\p{N}&-]{2,30})\s+(?:list|tracker)\s+(?:mein|me|main)\b/iu,
        /\b(?:to|in|into)\s+(?:a\s+|the\s+)?list\s+(?:of|called|named)\s+([\p{L}\p{N} &-]{2,40})$/iu,
    ];
    for (const re of patterns) {
        const m = re.exec(s);
        if (m) {
            const name = m[1].replace(/\b(this|it|that|ye|isko)\b/gi, '').replace(/\s+/g, ' ').trim();
            if (name && !/^(a|an|my|the)$/i.test(name)) {
                return name;
            }
        }
    }
    return 'My';
}

const toTitle = (s) => s.replace(/(^|\s)(\p{Ll})/gu, (m, sp, ch) => sp + ch.toUpperCase());

/** Finds the person's list file in Documents\Fyx\Lists: "companies" matches "Companies list.csv" or "companies.csv". */
async function findListFile(dir, name, ctx) {
    const files = await ctx.fs.readdir(dir).catch(() => []);
    const want = normText(name).replace(/\s+list$/, '');
    const hit = files.find((f) => /\.csv$/i.test(f) && normText(f.replace(/\.csv$/i, '')).replace(/\s+list$/, '') === want);
    return hit ? nodePath.join(dir, hit) : null;
}

/** Rows to add from a snippet, in the list's columns (new columns appended when the snippet brings them). */
function rowsFromSnippet(snippet, html, columns) {
    const parsed = parseCopied(snippet, html);
    const cols = columns.slice();
    const add = (name) => {
        let at = cols.findIndex((c) => normHeader(c) === normHeader(name) || (canonicalField(c) && canonicalField(c) === canonicalField(name)));
        if (at < 0) {
            cols.push(name);
            at = cols.length - 1;
        }
        return at;
    };
    const out = [];
    if (parsed && ['html', 'tsv', 'csv', 'csv-semicolon', 'markdown', 'json', 'keyvalue'].includes(parsed.format) && !parsed.notes.headerless && parsed.rows.length && parsed.columns.length >= 2) {
        for (const r of parsed.rows) {
            const row = {};
            parsed.columns.forEach((c, i) => {
                if (r[i] !== '' && r[i] !== undefined) {
                    row[add(c)] = r[i];
                }
            });
            out.push(row);
        }
        return { cols, rows: out };
    }
    // Free text: the first line that is not just an email, number or link is the item; the rest are notes.
    const found = extractAll(snippet, ['emails', 'phones', 'links']);
    const lines = String(snippet).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const isEntityOnly = (l) => {
        let rest = l;
        for (const e of [...found.emails, ...found.links]) {
            rest = rest.split(e.display).join('');
        }
        for (const p of found.phones) {
            rest = rest.split(p.raw).join('');
        }
        return rest.replace(/\b(email|e-mail|mail|phone|mobile|tel|website|web|url|link)\b|[:\-|,;/()+]/gi, '').trim().length < 2;
    };
    const textLines = lines.filter((l) => !isEntityOnly(l));
    const row = {};
    row[add('Item')] = textLines[0] ? textLines[0].slice(0, 300) : lines[0] ? lines[0].slice(0, 300) : '';
    if (textLines.length > 1) {
        row[add('Notes')] = textLines.slice(1).join('; ').slice(0, 1000);
    }
    if (found.emails.length) {
        row[add('Email')] = found.emails.map((e) => e.display).join(', ');
    }
    if (found.phones.length) {
        row[add('Phone')] = found.phones.map((p) => p.display).join(', ');
    }
    if (found.links.length) {
        row[add('Link')] = found.links.map((l) => l.display).join(', ');
    }
    out.push(row);
    return { cols, rows: out };
}

const addToList = {
    id: 'add-to-list',
    category: CATEGORY,
    title: 'Add what you copied to a list',
    examples: ['add this to my companies list', 'save this in my leads list', 'add the copied text to my list', 'isko meri colleges list mein daal do', 'add to list: job openings'],
    match(text) {
        const t = String(text || '');
        if (has(t, LIST_EXCLUDE) || FILE_RE.test(t) || onPage(t)) {
            return null;
        }
        if (!has(t, ['list', 'lists', 'tracker', 'sheet'])) {
            return null;
        }
        const verb = has(t, ['add', 'save', 'put', 'append', 'daal', 'dal', 'jod', 'jodo', 'store', 'note', 'keep', 'log', 'record']);
        if (!verb) {
            return null;
        }
        const quoted = /["“]([^"”]{1,300})["”]/.exec(t);
        const thisWord = has(t, THIS_WORDS) || has(t, COPY_WORDS);
        if (!quoted && !thisWord && !/\blist\s*[:\-–]/i.test(t)) {
            return null;
        }
        return { score: quoted ? 0.8 : 0.88, params: { list: listNameFrom(t), item: quoted ? quoted[1] : null } };
    },
    async plan(params, ctx) {
        let snippet = params.item;
        let html = '';
        if (!snippet) {
            const copied = await copiedText(ctx);
            snippet = copied.text;
            html = copied.html;
        }
        if (!String(snippet || '').trim()) {
            return NOTHING_COPIED;
        }
        const listName = params.list || 'My';
        const dir = nodePath.join(fyxFolder(ctx), 'Lists');
        const existing = await findListFile(dir, listName, ctx);
        let columns = [];
        let rows = [];
        if (existing) {
            const parsed = parseCsv(decodeText(await ctx.fs.readFile(existing)));
            const t = toTable(parsed.rows, { header: true });
            columns = t.columns;
            rows = t.rows;
        }
        const { cols, rows: adds } = rowsFromSnippet(snippet, html, columns);
        const addedAt = cols.indexOf('Added on') >= 0 ? cols.indexOf('Added on') : (cols.push('Added on'), cols.length - 1);
        const d = new Date(ctx.now ? ctx.now() : Date.now());
        const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        // Already on the list: the same first cell, email or phone.
        const keyCols = cols.map((c, i) => (['email', 'phone'].includes(canonicalField(c)) || i === 0 ? i : -1)).filter((i) => i >= 0 && i !== addedAt);
        const known = new Set();
        for (const r of rows) {
            for (const i of keyCols) {
                if (r[i]) {
                    known.add(`${i}:${normText(r[i])}`);
                }
            }
        }
        const newRows = [];
        const skipped = [];
        for (const a of adds) {
            const row = cols.map((_, i) => (a[i] === undefined ? '' : a[i]));
            row[addedAt] = today;
            const dup = keyCols.find((i) => row[i] && known.has(`${i}:${normText(row[i])}`));
            if (dup !== undefined) {
                skipped.push(String(row[dup]).slice(0, 60));
                continue;
            }
            for (const i of keyCols) {
                if (row[i]) {
                    known.add(`${i}:${normText(row[i])}`);
                }
            }
            newRows.push(row);
        }
        const displayName = /list$/i.test(listName) ? toTitle(listName) : `${toTitle(listName)} list`;
        const path = existing || nodePath.join(dir, `${safeFileName(displayName)}.csv`);
        if (!newRows.length) {
            return { summary: `That is already on your ${displayName.toLowerCase()} (${skipped[0]}).`, details: [], changes: [], needsOk: false, nothing: true };
        }
        const allRows = rows.map((r) => cols.map((_, i) => (r[i] === undefined ? '' : r[i]))).concat(newRows);
        const content = tableBytes(path, { columns: cols, rows: allRows });
        const changes = existing ? [{ op: 'aside', from: existing }, { op: 'write', path, content }] : [{ op: 'mkdir', path: dir }, { op: 'write', path, content }];
        const details = newRows.slice(0, 5).map((r) => cols.map((c, i) => (r[i] && i !== addedAt ? r[i] : '')).filter(Boolean).join(' · ').slice(0, 120));
        if (skipped.length) {
            details.push(`Already on the list, left out: ${skipped.slice(0, 3).join(', ')}`);
        }
        if (existing) {
            details.push(`The list had ${rows.length} row${rows.length === 1 ? '' : 's'}; its old copy is kept in Fyx's set-aside folder`);
        }
        return {
            summary: `Add ${newRows.length} row${newRows.length === 1 ? '' : 's'} to ${existing ? 'your' : 'a new'} ${displayName.toLowerCase()} (${where(path, ctx)})`,
            details,
            changes,
            needsOk: true,
            output: { kind: 'table', columns: cols, rows: newRows },
            listPath: path,
            existed: !!existing,
            added: newRows.length,
        };
    },
    async run(plan, ctx) {
        if (plan.nothing) {
            return { ok: false, summary: plan.summary };
        }
        // The old list is set aside first; if Excel has it open that fails, and nothing else is done.
        const undo = [];
        const failed = [];
        let first = plan.changes;
        let second = [];
        if (plan.existed) {
            first = plan.changes.filter((c) => c.op === 'aside');
            second = plan.changes.filter((c) => c.op !== 'aside');
        }
        const r1 = await ctx.apply(first);
        undo.unshift(...(r1.undo || []));
        failed.push(...(r1.failed || []));
        if (plan.existed && r1.failed && r1.failed.length) {
            return { ok: false, summary: `Your list was not changed: ${failedSummary(r1.failed)}. Close it in Excel and ask again.`, failed, undo };
        }
        let written = (r1.done || []).filter((d) => d.op === 'write').map((d) => d.path);
        if (second.length) {
            const r2 = await ctx.apply(second);
            undo.unshift(...(r2.undo || []));
            failed.push(...(r2.failed || []));
            written = written.concat((r2.done || []).filter((d) => d.op === 'write').map((d) => d.path));
        }
        if (!written.length) {
            if (plan.existed) {
                // Put the old list back where it was.
                await ctx.apply(undo);
            }
            return { ok: false, summary: `The list was not saved: ${failedSummary(failed)}.`, failed, undo: [] };
        }
        const moved = written[0].toLowerCase() !== plan.listPath.toLowerCase();
        return {
            ok: true,
            summary: `Added ${plan.added} row${plan.added === 1 ? '' : 's'} to ${sayPath(written[0], ctx)}${moved ? ' (the usual name was taken)' : ''}`,
            done: plan.added,
            failed,
            undo,
            output: { kind: 'file', path: written[0] },
        };
    },
};

module.exports = [copiedToTable, copiedExtract, cleanText, copiedToContacts, addToList];
module.exports.helpers = { typeForExcel, listNameFrom, rowsFromSnippet, fromHtml };
