'use strict';
/*
 * A question about the person's own things, answered on this computer with no model (10 Dec 2026, the owner: "can't we get
 * this basic retrievals ... with our in device installed with the app ... without an AI"). First the details Fyx has saved,
 * then what is inside their own documents: by meaning with the small model the app ships (meaning/model.js), and by words,
 * ranked the way a search engine ranks them (BM25). Nothing leaves the computer. Where the model is not there, words alone.
 */

const path = require('path');
const { textOf } = require('../files/text');
const { norm, kindsIn } = require('../forms/fields');
const { keepable } = require('../forms/vault');

const STOP = new Set('what whats which when where who how much many is are was were am do does did i my me mine the a an of in on to for and or from by be been tell show give about have has had it its with at your you can please there this that resume resumes cv document documents doc docs file files pdf say says written mentioned'.split(' '));
const ALSO = [
    ['cgpa', 'gpa', 'sgpa', 'percentage', 'aggregate', 'marks'],
    ['expire', 'expires', 'expiry', 'expiration', 'valid', 'validity', 'upto'],
    ['salary', 'ctc', 'compensation', 'stipend', 'pay'],
    ['experience', 'internship', 'intern', 'worked', 'employment'],
    ['project', 'projects'],
    ['skill', 'skills', 'technologies', 'tools'],
    ['college', 'university', 'institute'],
    ['phone', 'mobile', 'contact'],
    ['fee', 'fees', 'premium', 'amount', 'payable', 'total'],
    ['certificate', 'certification', 'certifications', 'certified'],
    ['birth', 'born', 'dob'],
];

const stem = (w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const tokens = (text) => (String(text || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).map(stem);
/** Each word asked for, with the other words that mean it. */
const wanted = (text) => tokens(norm(text))
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => new Set([w, ...((ALSO.find((g) => g.map(stem).includes(w)) || []).map(stem))]));

const SKIP = /^(node_modules|\.git|\.vscode|dist|build|out|target|venv|__pycache__|appdata|\$recycle\.bin)$/i;
const TEXTUAL = /\.(pdf|docx|txt|md|rtf|odt)$/i;

async function candidates(ctx) {
    const found = [];
    let seen = 0;
    const walk = async (dir, depth) => {
        let entries = [];
        try {
            entries = await ctx.fs.readdir(dir, { withFileTypes: true });
        } catch {
            return;
        }
        for (const e of entries) {
            if (++seen > 8000) {
                return;
            }
            const full = path.join(dir, e.name);
            if (e.isDirectory()) {
                if (depth < 3 && !SKIP.test(e.name) && !e.name.startsWith('.')) {
                    await walk(full, depth + 1);
                }
            } else if (TEXTUAL.test(e.name) && !/^(readme|changelog|license)/i.test(e.name)) {
                try {
                    const s = await ctx.fs.stat(full);
                    if (s.size && s.size < 8 * 1024 * 1024) {
                        found.push({ file: full, name: e.name, mtime: s.mtimeMs });
                    }
                } catch {
                    // Gone meanwhile.
                }
            }
        }
    };
    const dirs = ctx.dirs || {};
    for (const dir of [dirs.documents, dirs.desktop, dirs.downloads]) {
        if (dir) {
            await walk(dir, 0);
        }
    }
    return found;
}

/** Three lines at a time (a label and its value), and each short heading with the lines under it. */
function passages(text) {
    const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const out = [];
    const add = (from, count, head) => {
        const block = lines.slice(from, from + count).join(' · ').slice(0, 400);
        out.push({ block, words: tokens(block), head });
    };
    for (let i = 0; i < lines.length; i++) {
        if (i % 2 === 0) {
            add(i, 3, []);
        }
        if (lines[i].length <= 30 && lines[i].split(/\s+/).length <= 3 && !/\d/.test(lines[i])) {
            add(i, 5, tokens(lines[i]));
        }
    }
    return out;
}

// ("BharatCV" is one too.)
const RESUME = { test: (name) => /resume|(^|[^a-z])cv([^a-z]|$)|curriculum/i.test(name) || /[a-z]CV(?![a-z])/.test(name) };

/** The best passage of each file, best file first. `owners` are the words of the person's own name. */
function rank(question, files, owners = []) {
    const asked = wanted(question);
    const all = files.flatMap((f) => f.passages.map((p) => ({ ...p, f })));
    if (!asked.length || !all.length) {
        return [];
    }
    const avg = all.reduce((n, p) => n + p.words.length, 0) / all.length;
    const idf = asked.map((set) => {
        const n = all.filter((p) => p.words.some((w) => set.has(w))).length;
        return Math.log(1 + (all.length - n + 0.5) / (n + 0.5));
    });
    const best = new Map();
    for (const p of all) {
        let score = 0;
        let hit = 0;
        const name = tokens(p.f.name);
        asked.forEach((set, i) => {
            const tf = p.words.filter((w) => set.has(w)).length;
            const named = name.some((w) => set.has(w));
            if (tf) {
                score += idf[i] * ((tf * 2.2) / (tf + 1.2 * (0.25 + (0.75 * p.words.length) / avg)));
            }
            if (named) {
                score += 1.5;
            }
            // Asked for a section by its name: what stands under that heading is the answer.
            if (p.head.some((w) => set.has(w))) {
                score += 2;
            }
            if (tf || named) {
                hit++;
            }
        });
        // Most of what was asked has to be there, and something of it in the words themselves.
        if (hit < Math.ceil(asked.length * 0.6) || !p.words.some((w) => asked.some((set) => set.has(w)))) {
            continue;
        }
        // The person's own file before anyone else's, and their own resume before a report that mentions the same word.
        const theirs = owners.some((o) => p.f.name.toLowerCase().includes(o));
        if (theirs) {
            score += RESUME.test(p.f.name) ? 6 : 1.5;
        }
        // A newer file before an older copy of it.
        score += 2 * Math.max(0, 1 - (Date.now() - p.f.mtime) / (365 * 86400000)) - (/(^|[^a-z])old([^a-z]|$)|resumeold/i.test(p.f.name) ? 2 : 0);
        const had = best.get(p.f.file);
        if (!had || score > had.score) {
            best.set(p.f.file, { score, block: p.block, f: p.f });
        }
    }
    return [...best.values()].sort((a, b) => b.score - a.score || b.f.mtime - a.f.mtime);
}

// Set on made-up documents (10 Dec): sure above every question that had no answer there, shown from where nine in ten
// real answers still are. More files give a question more chances to look alike, so "sure" is checked on real folders too.
const SURE = 0.45;
const SHOW = 0.25;
const MOST = 300;

const title = (name) => name.replace(/\.[a-z0-9]+$/i, '').replace(/[_\-]+/g, ' ');

/**
 * The best passage of each file, best first, and whether Fyx is sure of the first. `files` are in the order they matter:
 * only so many passages are compared, and the person's own and newest come first.
 */
async function search(question, files, owners, meaning) {
    const words = rank(question, files, owners);
    if (!meaning || !meaning.available()) {
        return { sure: true, hits: words.slice(0, 3) };
    }
    const all = files.flatMap((f) => f.passages.slice(0, 40).map((p) => ({ block: p.block, f })));
    // A passage the words already point at is compared however far down the list its file is.
    const worded = new Map(words.map((h) => [`${h.f.file}|${h.block}`, h]));
    all.sort((a, b) => Number(worded.has(`${b.f.file}|${b.block}`)) - Number(worded.has(`${a.f.file}|${a.block}`)));
    const pool = all.slice(0, MOST);
    let likeness;
    try {
        likeness = await meaning.likeness(question, pool.map((p) => `${title(p.f.name)}: ${p.block}`));
    } catch {
        return { sure: true, hits: words.slice(0, 3) };
    }
    const best = new Map();
    pool.forEach((p, i) => {
        const theirs = owners.some((o) => p.f.name.toLowerCase().includes(o));
        const lex = (worded.get(`${p.f.file}|${p.block}`) || {}).score || 0;
        const score = likeness[i] + (0.1 * lex) / (lex + 4)
            + (theirs ? (RESUME.test(p.f.name) ? 0.08 : 0.03) : 0)
            - (/(^|[^a-z])old([^a-z]|$)|resumeold/i.test(p.f.name) ? 0.04 : 0);
        const had = best.get(p.f.file);
        if (!had || score > had.score) {
            best.set(p.f.file, { score, like: likeness[i], block: p.block, f: p.f });
        }
    });
    const hits = [...best.values()].sort((a, b) => b.score - a.score || b.f.mtime - a.f.mtime);
    if (!hits.length || hits[0].like < SHOW) {
        return { sure: false, hits: [] };
    }
    // Real folders hold other people's files and handouts: of a file without their name, sure takes a much closer match.
    const theirs = !owners.length || owners.some((o) => hits[0].f.name.toLowerCase().includes(o));
    return { sure: hits[0].like >= (theirs ? SURE : SURE + 0.15), hits: hits.slice(0, 3) };
}

const pretty = (kind) => String(kind).replace(/^permanent:/, 'permanent ').replace(/_/g, ' ');

/** A saved detail that is what was asked. */
function saved(question, vault) {
    if (!vault || /\b(resume|cv|document|file|pdf)s?\b/.test(question)) {
        return undefined;
    }
    const about = /\b(when|expir\w*|valid\w*|till|until)\b/.test(question);
    for (const kind of kindsIn(question)) {
        if (!keepable(kind) || /_file$/.test(kind) || (about && !/date|dob|expiry|year/.test(kind))) {
            continue;
        }
        const value = vault.get(kind);
        if (value !== undefined) {
            return { kind, value };
        }
    }
    return undefined;
}

const answerFiles = {
    id: 'answer-from-files',
    category: 10,
    title: 'Answer from your own files',
    examples: ['when does my insurance expire', 'what projects are in my resume', 'what is my cgpa', 'which certificates do I have'],
    match(text) {
        const t = norm(text);
        const question = /^(what|whats|which|when|where|who|how much|how many|did|do|does|have|has|is|tell me|show me)\b/.test(t);
        const mine = /\bmy\b|\b(do|did|am|have|was) i\b|\bi (am|was|did|have|got)\b|\bin (the |my )?(resume|cv|documents?|files?)\b/.test(t);
        if (!question || !mine || /\b(mails?|inbox|to ?dos?|tasks?|schedule|calendar|meetings?|reminders?|weather|laptop|computer|battery|disk|storage|slow|app|apps|server|port|git|screen|today|tonight|tomorrow|yesterday|week|build|deploy|download|downloads|wifi|internet|ip|passwords?|pin|otp|cvv)\b/.test(t)) {
            return null;
        }
        return { score: 0.65, params: { question: t } };
    },
    async plan(params, ctx) {
        const q = params.question;
        const known = saved(q, ctx.vault);
        if (known) {
            return { summary: `Your ${pretty(known.kind)} is ${known.value}.`, details: [], needsOk: false };
        }
        let list = await candidates(ctx);
        const owners = tokens(((ctx.ownerName && ctx.ownerName()) || []).join(' ')).filter((w) => w.length > 2);
        const own = (f) => owners.some((o) => f.name.toLowerCase().includes(o));
        // Their resume, when the question is about it.
        if (/\b(resume|cv)\b/.test(q)) {
            const kept = ((ctx.vault && ctx.vault.docs('resume_file')) || []).slice(-1)[0];
            const resumes = list.filter((f) => RESUME.test(f.name));
            // The one picked before; else their own by name; other people's resumes are not "my resume".
            const mine = resumes.filter(own);
            list = kept && resumes.some((f) => f.file === kept.path) ? resumes.filter((f) => f.file === kept.path) : mine.length ? mine : resumes;
        }
        // Files whose names speak of it first, then the newest: reading stops after a few seconds.
        const asked = wanted(q);
        const named = (f) => asked.filter((set) => tokens(f.name).some((w) => set.has(w))).length;
        list.sort((a, b) => Number(own(b)) - Number(own(a)) || named(b) - named(a) || b.mtime - a.mtime);
        // Someone else's resume says nothing about them, whatever was asked.
        if (list.some((f) => RESUME.test(f.name) && own(f))) {
            list = list.filter((f) => !RESUME.test(f.name) || own(f));
        }
        const until = Date.now() + 5000;
        const read = [];
        for (const f of list.slice(0, 200)) {
            if (Date.now() > until) {
                break;
            }
            const got = await textOf(f.file, ctx, { maxPages: 4 });
            if (got.text) {
                read.push({ ...f, passages: passages(got.text) });
            }
        }
        const { sure, hits } = await search(q, read, owners, ctx.meaning);
        if (!hits.length) {
            // Nothing in their things: let Fyx's other ways try.
            return { pass: true, summary: '' };
        }
        const when = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
        return {
            summary: sure ? `From ${hits[0].f.name}: ${hits[0].block.slice(0, 260)}` : 'I’m not sure. The closest I found in your files:',
            details: [],
            needsOk: false,
            choices: hits.map((h) => ({ title: h.f.name, sub: `${path.basename(path.dirname(h.f.file))} · ${when(h.f.mtime)}`, preview: h.block.slice(0, 150), file: h.f.file, plan: { open: h.f.file } })),
        };
    },
    async run(plan, ctx) {
        if (ctx.open) {
            await ctx.open(plan.open);
        }
        return { ok: true, summary: `Opened ${path.basename(plan.open)}.` };
    },
};

module.exports = [answerFiles];
module.exports.rank = rank;
module.exports.passages = passages;
module.exports.search = search;
