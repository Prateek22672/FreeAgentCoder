'use strict';

/**
 * The details a form asks for, read from the person's own resume, so "fill this form" works before they have typed a
 * thing. Only what the text plainly says is taken; nothing is guessed, and nothing is kept until they say yes.
 */

const path = require('path');
const { textOf } = require('../files/text');

const RESUME = /(resume|curriculum vitae|bio ?data|(^|[^a-z])cv([^a-z]|$))/i;
const plain = (s) => String(s || '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();

/** What a resume's text says about its writer, as vault kinds. */
function factsFromResume(text) {
    const lines = String(text || '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const all = lines.join('\n');
    const head = lines.slice(0, 8).join('\n');
    const out = {};
    const put = (kind, value) => {
        const v = String(value || '').trim();
        if (v) {
            out[kind] = v;
        }
    };
    const name = lines.slice(0, 3).find((l) => /^[A-Za-z][A-Za-z .'-]{3,40}$/.test(l) && l.split(' ').length >= 2 && !RESUME.test(l));
    put('full_name', name && name === name.toUpperCase() ? name.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : name);
    put('email', (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.exec(head) || [])[0]);
    put('phone', (/(\+91[ -]?)?\b[6-9]\d{4}[ -]?\d{5}\b/.exec(head) || [])[0]);
    const url = (re) => {
        const m = re.exec(head) || re.exec(all);
        return m ? `https://${m[0].replace(/^https?:\/\//i, '').replace(/^www\./i, 'www.')}` : '';
    };
    put('linkedin', url(/(www\.)?linkedin\.com\/in\/[A-Za-z0-9_-]+/i));
    put('github', url(/(www\.)?github\.com\/[A-Za-z0-9_-]+/i));
    put('portfolio', url(/[A-Za-z0-9-]+\.(netlify\.app|vercel\.app|github\.io)\b/i));
    const place = /(?:^|\|)\s*([A-Z][A-Za-z ]{2,30}),\s*India\b/m.exec(head);
    if (place) {
        put('city', place[1]);
        put('country', 'India');
    }
    put('degree', (/\b(B\.? ?Tech|B\.?E\.?(?= )|M\.? ?Tech|BCA|MCA|B\.? ?Sc|M\.? ?Sc|MBA|BBA)\b/.exec(all) || [])[1]);
    const college = lines.find((l) => /\b(University|Institute|College)\b/.test(l) && l.length < 140);
    if (college) {
        put('college', college.split(/\s*[|–—]\s*/).find((part) => /\b(University|Institute|College)\b/.test(part)).replace(/[,\s]+\d{4}.*$/, ''));
    }
    put('grad_year', (/\b(?:graduating|graduation|expected|class of|batch of)\D{0,12}(20\d\d)\b/i.exec(all) || [])[1]);
    put('cgpa', (/\b(?:CGPA|GPA)\s*[:\-]?\s*(\d(?:\.\d{1,2})?|10(?:\.0+)?)\b/i.exec(all) || [])[1]);
    return out;
}

const SKIP = /^(node_modules|\.git|\.vscode|appdata|dist|build|out|__pycache__|\$recycle\.bin)$/i;
const NOT_A_HINT = new Set('resume resumes cv my the use take details detail from of fill this form with for a an please read save open find show one that to in it and me information info data get pick latest new which can you i want upload attach add put here there form choose select insert'.split(' '));

/** The words of a request that say which resume: "use my JTP resume" gives ["jtp"]. */
const hintWords = (text) => plain(String(text || '').replace(/\d+/g, ' ')).split(' ').filter((w) => w.length > 1 && !NOT_A_HINT.has(w));

/** Resume files under Desktop, Documents and Downloads, three folders deep. */
async function resumeFiles(ctx) {
    const found = [];
    let seen = 0;
    const walk = async (dir, depth) => {
        let entries = [];
        try {
            entries = await ctx.fs.readdir(dir, { withFileTypes: true });
        } catch {
            return;
        }
        const inResumes = /resume|\bcv\b/i.test(path.basename(dir));
        for (const e of entries) {
            if (++seen > 6000) {
                return;
            }
            const full = path.join(dir, e.name);
            if (e.isDirectory()) {
                if (depth < 3 && !SKIP.test(e.name) && !e.name.startsWith('.')) {
                    await walk(full, depth + 1);
                }
            } else if (/\.(pdf|docx)$/i.test(e.name) && (RESUME.test(e.name) || /cv\.(pdf|docx)$/i.test(e.name) || inResumes)) {
                try {
                    const st = await ctx.fs.stat(full);
                    found.push({ file: full, at: st.mtimeMs, same: `${e.name.toLowerCase()}|${st.size}` });
                } catch {
                    // Gone or locked: skipped.
                }
            }
        }
    };
    for (const dir of [ctx.dirs.desktop, ctx.dirs.documents, ctx.dirs.downloads].filter(Boolean)) {
        await walk(dir, 0);
    }
    return found;
}

/** "Prateek_Koratala_JTP_System_Integration_Resume.pdf" for the person is "JTP System Integration". */
function shortName(file, owners) {
    const own = new Set(owners.flatMap((o) => plain(o).split(' ')));
    const words = path.basename(file).replace(/\.(pdf|docx)$/i, '').split(/[^A-Za-z0-9()]+/).filter((w) => w && !own.has(w.toLowerCase()) && !/^(resume|cv)$/i.test(w));
    return words.join(' ') || 'Resume';
}

/**
 * The person's resumes, the one asked for first. A resume that does not name them is left out when Fyx knows their name:
 * a folder often holds other people's resumes too.
 */
async function findResumes(ctx, hint = []) {
    const owners = (ctx.ownerName ? ctx.ownerName() : []).filter(Boolean).map(String);
    const first = [...new Set(owners.map((o) => plain(o).split(' ')[0]).filter((w) => w.length > 2))];
    const named = (f) => hint.reduce((n, w) => n + (plain(path.basename(f.file)).includes(w) ? 3 : plain(path.dirname(f.file)).includes(w) ? 1 : 0), 0);
    const files = (await resumeFiles(ctx)).map((f) => ({ ...f, score: named(f) })).sort((a, b) => b.score - a.score || b.at - a.at);
    const out = [];
    // The same file copied to two places is one resume.
    const had = new Set();
    for (const f of files.filter((x) => !had.has(x.same) && had.add(x.same)).slice(0, 30)) {
        if (out.length >= 12) {
            break;
        }
        const { text } = await textOf(f.file, ctx);
        if (!text || (first.length && !first.some((w) => plain(`${path.basename(f.file)} ${text.slice(0, 300)}`).includes(w)))) {
            continue;
        }
        const facts = factsFromResume(text);
        if (!facts.email && !facts.phone) {
            continue;
        }
        const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
        const headline = lines.slice(1, 6).find((l) => !/@|\+?\d{5}|linkedin|github/i.test(l) && plain(l) !== plain(facts.full_name)) || '';
        const score = f.score + hint.filter((w) => plain(text).includes(w)).length;
        const folder = path.relative(ctx.home || path.parse(f.file).root, path.dirname(f.file)).replace(/^OneDrive[^\\/]*[\\/]/i, '');
        out.push({ file: f.file, at: f.at, score, facts, headline: headline.slice(0, 90), name: shortName(f.file, [...owners, facts.full_name || '']), folder });
    }
    return out.sort((a, b) => b.score - a.score || b.at - a.at);
}

/** The one resume the words point to, if they clearly do. */
const clearPick = (list, hint) => (list.length === 1 || (hint.length && list[0] && list[0].score >= 3 && !(list[1] && list[1].score >= list[0].score)) ? list[0] : undefined);

/** A resume as a card to choose from: its name, where and when, and the first line of what it says. */
const resumeCard = (r) => ({
    title: r.name,
    sub: `${r.folder} · ${new Date(r.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`,
    preview: r.headline,
    file: r.file,
});

module.exports = { factsFromResume, findResumes, clearPick, resumeCard, hintWords };
