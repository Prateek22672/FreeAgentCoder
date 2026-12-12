'use strict';

/**
 * "prepare everything for my Cognizant interview", "put together my documents for the TCS application", "Infosys
 * interview ke liye sab ek folder mein rakh do". Finds the files about the topic (by name and by what they say, through
 * the find-file engine), adds the latest resume when it is for a job, and COPIES them (never moves) into
 * Documents/Fyx/<Topic>, with an index.md saying what each file is and why it was picked.
 */

const nodePath = require('path');
const { base, words, hasWord, plural, safeName, ymd, isInside } = require('./common');
const { kindsAsked, guessKind, KINDS } = require('./kinds');
const { topicWords } = require('./ask');
const { findFiles, defaultRoots } = require('./search');
const { runPlan } = require('./apply');

const VERBS = ['prepare', 'preparing', 'prep', 'get ready', 'keep ready', 'ready', 'put together', 'collect', 'gather', 'bundle', 'assemble', 'compile', 'pack', 'one folder', 'single folder', 'ek folder', 'ek jagah', 'sab ek'];
const EVENTS = ['interview', 'interviews', 'application', 'apply', 'applying', 'placement', 'placements', 'joining', 'onboarding', 'admission', 'admissions', 'visa', 'meeting', 'exam', 'presentation', 'audit', 'tax', 'taxes', 'itr', 'loan', 'job', 'hr', 'internship'];
const JOB_EVENTS = /\b(interview|interviews|application|apply|applying|placement|placements|joining|onboarding|job|hr|internship)\b/;
const TRAVEL = /\b(trip|travel|travelling|traveling|journey|flight|flights|train|tickets?|boarding|hotel|vacation|holiday|yatra)\b/;

function match(text) {
    const ws = words(text);
    const joined = ` ${ws.join(' ')} `;
    if (TRAVEL.test(joined)) {
        return null; // travel-folder
    }
    const verb = hasWord(ws, VERBS);
    const forTopic = /\b(for|ke liye|ki liye|related to|about)\b/.test(joined);
    const event = ws.some((w) => EVENTS.includes(w));
    if (!verb || !(forTopic || event)) {
        return null;
    }
    if (/\b(backup|back up|duplicate|rename|whenever|automatically)\b/.test(joined)) {
        return null;
    }
    return { score: event ? 0.9 : 0.75, params: { text: String(text) } };
}

/** "Cognizant interview" from "prepare everything for my Cognizant interview". */
function topicName(text) {
    const s = String(text).replace(/[?.!]+$/, '');
    const m = s.match(/\bfor\s+(?:my|the|our|a|an)?\s*(.+)$/i) || s.match(/^(.+?)\s+ke liye\b/i);
    let t = m ? m[1] : s;
    t = t.replace(/\b(please|pls|plz|now|today|tomorrow|next week|ke liye|sab|everything|all|documents?|files?|in (one|a) folder|ek folder mein|rakh do|kar do)\b/gi, ' ').replace(/\s+/g, ' ').trim();
    if (!t) {
        return 'Prepared';
    }
    return safeName(t.split(' ').slice(0, 5).map((w) => (/^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w)).join(' '), 60);
}

/** Papers that belong to one person: a resume or marksheet naming someone else is not the person's own (a recruiter's or
 * friend's resume can mention the same company). */
const PERSONAL = new Set(['resume', 'marksheet', 'offer', 'certificate', 'idproof']);

/** The person's name words, from the Personal Brain (forms) and the name Fyx calls them; never the Windows account name. */
async function ownerWords(ctx) {
    const names = [];
    try {
        const given = typeof ctx.ownerName === 'function' ? await ctx.ownerName() : ctx.ownerName;
        names.push(...[].concat(given || []));
    } catch {
        // Not known.
    }
    try {
        names.push(ctx.vault?.get?.('full_name') || '');
    } catch {
        // Locked or empty.
    }
    return [...new Set(names.join(' ').toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length >= 3))];
}

const namesWord = (it, words) => {
    const hay = `${it.name || ''} ${it.text || ''}`.toLowerCase();
    return words.some((w) => hay.includes(w));
};

/**
 * Leaves out personal papers that name someone else. Only when the name is trusted: at least one candidate of that kind
 * carries it (a nickname Fyx knows them by, matching none of their files, must not hide their own resume).
 */
function onlyTheirs(items, words) {
    if (!words.length) {
        return { kept: items, left: [] };
    }
    const kindOf = (it) => guessKind(it.name, it.text || '');
    const trusted = new Set(items.filter((it) => PERSONAL.has(kindOf(it)) && namesWord(it, words)).map(kindOf));
    const left = items.filter((it) => trusted.has(kindOf(it)) && !namesWord(it, words));
    return { kept: items.filter((it) => !left.includes(it)), left };
}

async function plan(params, ctx) {
    const c = base(ctx);
    const owner = await ownerWords(ctx);
    const text = params.text || '';
    const ws = words(text);
    const topic = topicWords(text, { extraUsed: EVENTS });
    const kinds = kindsAsked(ws);
    const job = JOB_EVENTS.test(` ${ws.join(' ')} `);
    const folderName = topicName(text);
    const target = nodePath.join(c.dirs.documents, 'Fyx', folderName);
    const roots = defaultRoots(c);
    const picked = new Map(); // lower path -> { path, why, kind }
    const notes = [];
    const pick = (it, why) => {
        if (isInside(it.path, target)) {
            return;
        }
        const key = it.path.toLowerCase();
        if (!picked.has(key)) {
            picked.set(key, { path: it.path, why, time: it.time, name: it.name, text: it.text });
        }
    };
    const topicHits = [];
    if (topic.terms.length) {
        const r = await findFiles({ kinds: [], terms: topic.terms, many: true, roots, timeMs: 12000 }, c);
        topicHits.push(...r.sure.slice(0, 25));
        notes.push(...r.notes);
        if (!r.sure.length) {
            notes.push(`Nothing mentions ${topic.terms.map((t) => `"${t}"`).join(' and ')} by name or inside.`);
        }
    }
    const wanted = [...new Set([...kinds, ...(job ? ['resume'] : [])])];
    const latest = new Map();
    for (const kind of wanted) {
        latest.set(kind, await findFiles({ kinds: [kind], terms: [], latest: true, many: PERSONAL.has(kind), roots, timeMs: 8000 }, c));
    }
    // Someone else's resume that mentions the same company stays out (it is still where it was).
    const { left } = onlyTheirs([...topicHits, ...[...latest.values()].flatMap((r) => r.sure.slice(0, 10))], owner);
    topicHits.filter((it) => !left.includes(it)).forEach((it) => pick(it, it.why.slice(0, 2).join('; ')));
    for (const [kind, r] of latest) {
        const best = r.sure.find((it) => !left.includes(it));
        if (best) {
            pick(best, `your latest ${KINDS[kind].label} (${best.why[0]})`);
        } else {
            notes.push(`No ${KINDS[kind].label} found${r.maybe.length ? ' that I am sure of' : ''}.`);
        }
    }
    const leftNames = [...new Set(left.map((it) => it.name))];
    if (leftNames.length) {
        notes.push(`Left out ${leftNames.length} that name${leftNames.length === 1 ? 's' : ''} someone else: ${leftNames.slice(0, 3).join(', ')}${leftNames.length > 3 ? '…' : ''}`);
    }
    const items = [...picked.values()];
    if (!items.length) {
        return { summary: `I found nothing for ${folderName}.`, details: notes.slice(0, 8), changes: [], needsOk: false };
    }
    const index = [
        `# ${folderName}`,
        '',
        `Put together by Fyx on ${ymd(c.now())}. These are copies; the originals are where they were.`,
        '',
        '| File | What it is | Why it was picked | Original |',
        '| --- | --- | --- | --- |',
        ...items.map((it) => {
            const kind = guessKind(it.name, it.text || '');
            return `| ${md(it.name)} | ${kind ? KINDS[kind].label : 'document'} | ${md(it.why)} | ${md(it.path)} |`;
        }),
        '',
    ].join('\n');
    const changes = [
        { op: 'mkdir', path: target },
        ...items.map((it) => ({ op: 'copy', from: it.path, to: nodePath.join(target, it.name) })),
        { op: 'write', path: nodePath.join(target, 'index.md'), content: index },
    ];
    if (job && !kinds.includes('marksheet') && !kinds.includes('certificate')) {
        notes.push('Want your marksheets or certificates in it too? Say so.');
    }
    return {
        summary: `Copy ${plural(items.length, 'file')} into Documents › Fyx › ${folderName}, with an index of what each one is`,
        details: [...items.slice(0, 6).map((it) => `${it.name}: ${it.why}`), ...notes].slice(0, 8),
        changes,
        needsOk: true,
        output: { kind: 'files', items: items.map((it) => ({ path: it.path, why: it.why })) },
        folder: target,
    };
}

const md = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');

async function run(planned, ctx) {
    const r = await runPlan(planned, ctx, { verb: 'Copied', noun: 'file' });
    // The index is a written file, not a copy.
    r.summary = r.summary.replace(/^Copied (\d+) files?/, (m, n) => `Copied ${plural(Math.max(0, Number(n) - 1), 'file')} and wrote index.md`);
    r.output = { kind: 'file', path: planned.folder };
    return r;
}

module.exports = {
    id: 'prepare-folder',
    category: 6,
    title: 'Put together what you need',
    examples: ['prepare everything for my Cognizant interview', 'collect my documents for the TCS application', 'Infosys interview ke liye sab ek folder mein rakh do'],
    match,
    plan,
    run,
    _topicName: topicName,
};
