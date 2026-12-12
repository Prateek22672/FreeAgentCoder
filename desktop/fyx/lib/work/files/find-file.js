'use strict';

/**
 * "find my latest resume", "where is my offer letter", "find all PDFs related to Cognizant", "the document I downloaded
 * yesterday", "find all invoices from November", "meri marksheet kahan hai". Looks only; the answer is a short list of
 * files with why each was picked. When nothing is clearly it, Fyx says so and shows what might be, marked as unsure.
 */

const { base, words, hasWord, plural } = require('./common');
const { kindsAsked, KINDS } = require('./kinds');
const { parseWhen, typesAsked, topicWords, wantsMany, scopeAsked } = require('./ask');
const { findFiles, defaultRoots } = require('./search');

const DOC_LIKE = new Set(['.pdf', '.docx', '.doc', '.odt', '.rtf', '.txt', '.tex', '.pages', '.jpg', '.jpeg', '.png', '.heic', '.webp', '.tif', '.tiff', '.html', '.htm', '.xlsx', '.xls']);

const FIND_VERBS = ['find', 'search', 'locate', 'where', 'wheres', 'show', 'fetch', 'look for', 'looking for', 'get me', 'dhundo', 'dhoondo', 'dhund', 'dhoondh', 'dhundh', 'khojo', 'kahan', 'kaha', 'kidhar', 'dikhao', 'nikalo', 'which file', 'pull up', 'trace', 'track down', 'can you find', 'serach', 'seach', 'fnd'];
const OTHER_VERBS = ['organise', 'organize', 'sort', 'clean', 'tidy', 'rename', 'compare', 'diff', 'prepare', 'backup', 'back up', 'duplicate', 'duplicates', 'move', 'delete', 'remove', 'whenever', 'automatically', 'copy', 'collect', 'gather', 'saaf', 'arrange', 'declutter', 'watch'];

function match(text) {
    const ws = words(text);
    if (!ws.length) {
        return null;
    }
    const joined = ` ${ws.join(' ')} `;
    const verb = hasWord(ws, FIND_VERBS) || /\bwhere('?s| is| are| did)\b/i.test(text);
    if (hasWord(ws, OTHER_VERBS) && !/^\s*(find|where|search|locate)\b/i.test(text)) {
        return null;
    }
    if (/\b(duplicates?|dupes?|duplicated)\b/.test(joined) || /\b(search|google) results?\b/.test(joined)) {
        return null;
    }
    const kinds = kindsAsked(ws);
    const types = typesAsked(ws);
    const fileWord = /\b(file|files|document|documents|doc|docs|pdf|pdfs|downloaded|attachment)\b/.test(joined);
    // "show me mails from my bank" is about the mail, not files on this computer (12 Dec showcase).
    if (/\b(e-?mails?|mails?|g-?mail|inbox)\b/.test(joined) && !fileWord) {
        return null;
    }
    const topic = topicWords(text);
    let score = 0;
    const timeSaid = /\b(yesterday|today|last|this|week|month|ago|recent|recently|latest|kal|aaj|january|february|march|april|may|june|july|august|september|october|november|december)\b/.test(joined);
    if (verb && (kinds.length || types.exts || fileWord)) {
        score = 0.9;
    } else if (!verb && (fileWord || kinds.length || types.exts) && /\b(downloaded|saved|received|got|sent|scanned)\b/.test(joined) && timeSaid) {
        score = 0.8;
    } else if (verb && topic.terms.length && /\b(my|meri|mera|mere)\b/.test(joined)) {
        score = 0.65;
    } else if (!verb && kinds.length && /\b(latest|my|meri|mera)\b/.test(joined) && ws.length <= 6) {
        score = 0.62;
    }
    if (!score) {
        return null;
    }
    return { score, params: { text: String(text) } };
}

function query(text, ctx) {
    const ws = words(text);
    const when = parseWhen(text, ctx.now());
    const types = typesAsked(ws);
    const topic = topicWords(text, { extraUsed: [...when.used] });
    const kinds = kindsAsked(ws);
    const scope = scopeAsked(text);
    let roots = defaultRoots(ctx);
    if (scope && ctx.dirs[scope]) {
        roots = roots.filter((r) => r.path === ctx.dirs[scope]);
        if (!roots.length) {
            roots = [{ path: ctx.dirs[scope], depth: 4, label: scope[0].toUpperCase() + scope.slice(1) }];
        }
    }
    // A kind of document (resume, invoice) is a document or a picture of one, never code or data files; "document"
    // alone narrows nothing more (a resume may be a .docx, a .pdf or a scan).
    const exts = kinds.length && types.labels.every((l) => l === 'document') ? DOC_LIKE : types.exts;
    return {
        kinds,
        terms: topic.terms,
        soft: topic.soft,
        exts,
        window: when.from !== undefined ? { from: when.from, to: when.to, label: when.label } : null,
        latest: !!when.latest,
        many: wantsMany(text),
        roots,
        ocr: false,
        timeMs: 12000,
        scope,
    };
}

function describe(q) {
    const what = q.kinds.length ? q.kinds.map((k) => KINDS[k].label).join(' or ') : q.exts ? 'file' : 'file';
    const about = q.terms.length ? ` about ${q.terms.map((t) => `"${t}"`).join(' and ')}` : '';
    const time = q.window ? ` from ${q.window.label.replace(/^in /, '')}` : '';
    return `${what}${about}${time}`;
}

async function plan(params, ctx) {
    const c = base(ctx);
    const q = query(params.text || '', c);
    if (!q.kinds.length && !q.terms.length && !q.window && !q.exts) {
        return { summary: 'What should I look for? Say a name, a kind (resume, invoice) or when you saved it.', details: [], changes: [], needsOk: false, output: { kind: 'text', text: 'Tell me what the file is about or when you saved it.' } };
    }
    const r = await findFiles(q, c);
    const where = q.roots.map((x) => x.label).join(', ');
    const details = [];
    let items;
    let summary;
    if (r.sure.length) {
        items = r.sure.slice(0, q.many ? 50 : 3);
        const label = q.kinds.length ? KINDS[q.kinds[0]].label : 'file';
        summary = q.many ? `Found ${plural(r.sure.length, label)}${r.sure.length > 50 ? ' (showing 50)' : ''}` : `This looks like your ${describe(q)}: ${items[0].name}`;
        if (!q.many && items.length > 1) {
            details.push(`Also: ${items.slice(1).map((i) => i.name).join(', ')}`);
        }
    } else if (r.maybe.length) {
        items = r.maybe.slice(0, 3);
        summary = `Not sure I found your ${describe(q)}. ${plural(items.length, 'file')} might be it.`;
    } else {
        items = [];
        summary = `I could not find ${q.many ? 'any' : 'your'} ${describe(q)} in ${where}.`;
        details.push(r.source.startsWith('index') ? 'Checked Windows Search and the folders themselves.' : 'Checked the folders themselves (Windows Search did not answer).');
    }
    details.push(...r.notes);
    return {
        summary,
        details: details.slice(0, 8),
        changes: [],
        needsOk: false,
        output: { kind: 'files', items: items.map((i) => ({ path: i.path, why: (r.sure.includes(i) ? '' : 'Maybe: ') + i.why.join('; ') })) },
        found: { sure: r.sure.length, maybe: r.maybe.length, source: r.source },
    };
}

module.exports = {
    id: 'find-file',
    category: 2,
    title: 'Find a file',
    examples: ['find my latest resume', 'where is my offer letter', 'find all PDFs related to Cognizant', 'the document I downloaded yesterday', 'find all invoices from November', 'meri marksheet kahan hai'],
    match,
    plan,
    _query: query,
};
