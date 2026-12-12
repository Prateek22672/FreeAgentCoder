'use strict';

/**
 * Understanding a request with rules, no model: the words are lower-cased, common typos and a little Hinglish are
 * mapped to one plain word ("laptp slow ho gaya" → "laptop slow"), then each skill scores its own patterns.
 */

/** Words each skill listens for; a typo within one letter of these (for words of 6+ letters) is read as the word. */
const VOCAB = [
    'project', 'projects', 'server', 'servers', 'laptop', 'computer', 'download', 'downloads', 'workspace', 'routine',
    'morning', 'dependencies', 'dependency', 'commit', 'change', 'changes', 'changed', 'handover', 'health', 'running', 'stopped',
    'opening', 'crashed', 'crashing', 'storage', 'folder', 'folders', 'continue', 'install', 'module', 'package',
    'packages', 'modules', 'stale', 'process', 'responding', 'frozen', 'stuck', 'failed', 'broken', 'summary', 'today',
    'restart', 'memory', 'install', 'python', 'requirements', 'session', 'prepare', 'already', 'blocked', 'occupied',
    'template', 'application', 'started', 'progress', 'report', 'standup', 'yesterday',
    'cleanup', 'hanging', 'vscode', 'visual', 'studio', 'working', 'routines', 'running',
];

/** Fixed misspellings and shorthand people type, and Hinglish words, to the plain word the rules use. */
const SWAPS = {
    slwo: 'slow', solw: 'slow', sloow: 'slow', prot: 'port', poty: 'port', dsik: 'disk', diks: 'disk', ful: 'full', busi: 'busy',
    spce: 'space', spcae: 'space', serer: 'server', srever: 'server', opne: 'open', oepn: 'open', strat: 'start', todya: 'today',
    chek: 'check', chk: 'check', chck: 'check', wat: 'what', wht: 'what', waht: 'what', hw: 'how', y: 'why', mi: 'my',
    laptp: 'laptop', lapi: 'laptop', lappy: 'laptop', pc: 'computer', comp: 'computer', sys: 'system',
    proj: 'project', projet: 'project', prj: 'project', repo: 'project', repos: 'projects',
    sever: 'server', servr: 'server', srv: 'server', devserver: 'dev server', localhost: 'localhost',
    dwnld: 'download', dl: 'download', dloads: 'downloads',
    deps: 'dependencies', dep: 'dependency', pkgs: 'packages', nodemodules: 'node_modules',
    vs: 'vs', vsc: 'vscode', 'vs-code': 'vscode',
    eod: 'end of day', wfh: 'work', plz: 'please', pls: 'please', u: 'you', ur: 'your', r: 'are',
    // Hinglish: "slow ho gaya", "khul nahi raha", "band ho gaya", "kal", "aaj", "chalu", "bhar gaya".
    nahi: 'not', nhi: 'not', nai: 'not', na: 'not', raha: '', rahi: '', rahe: '', hai: '', ho: '', gaya: '', gayi: '',
    gya: '', hua: '', kya: 'what', mera: 'my', meri: 'my', mere: 'my', apna: 'my', kal: 'yesterday', aaj: 'today',
    khul: 'open', khol: 'open', kholo: 'open', chalu: 'start', karo: '', kar: '', bhar: 'full', baar: 'again', jata: '', jaata: '',
    band: 'closed', atak: 'stuck', atka: 'stuck', atki: 'stuck', hang: 'hang', slo: 'slow', sloww: 'slow', bohot: 'very',
    bahut: 'very', bhot: 'very', jagah: 'space', khali: 'free', wapas: 'again', fir: 'again', phir: 'again',
};

/** Edit distance (a swap of two neighbours counts as one), at most `max`, with an early exit. */
function within(a, b, max) {
    if (Math.abs(a.length - b.length) > max) {
        return false;
    }
    const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        let diag = prev[0];
        prev[0] = i;
        let low = prev[0];
        for (let j = 1; j <= b.length; j++) {
            const keep = prev[j];
            prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
            // A swap of two neighbours ("porject") counts as one.
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                prev[j] = Math.min(prev[j], diag);
            }
            diag = keep;
            low = Math.min(low, prev[j]);
        }
        if (low > max) {
            return false;
        }
    }
    return prev[b.length] <= max;
}

const VOCAB_SET = new Set(VOCAB);

/** The request in the plain words the rules look for. Paths, ports and URLs are kept as typed (see `raw`). */
function plain(text) {
    const words = String(text || '')
        .toLowerCase()
        .replace(/[’']/g, '')
        .replace(/[^a-z0-9_.:\\/\-ऀ-ॿ]+/g, ' ')
        .split(/\s+/)
        .filter(Boolean);
    const out = [];
    for (const w0 of words) {
        const w = w0.replace(/^[.:-]+|[.:-]+$/g, '');
        if (!w) {
            continue;
        }
        if (Object.prototype.hasOwnProperty.call(SWAPS, w)) {
            if (SWAPS[w]) {
                out.push(SWAPS[w]);
            }
            continue;
        }
        if (w.length >= 6 && /^[a-z]+$/.test(w) && !VOCAB_SET.has(w)) {
            const near = VOCAB.find((v) => v.length >= 6 && within(w, v, 1));
            out.push(near || w);
            continue;
        }
        out.push(w);
    }
    return ` ${out.join(' ')} `;
}

/**
 * How well `text` fits a skill: the best `score` of the rules that pass. A rule passes when every regex in `all`
 * matches and none in `not` does. Regexes run on the plain words (padded with spaces at both ends).
 * @param {string} text
 * @param {{ all: RegExp[], not?: RegExp[], score: number }[]} rules
 */
function scoreRules(text, rules) {
    const p = plain(text);
    let best = 0;
    for (const rule of rules) {
        if (rule.all.every((r) => r.test(p)) && !(rule.not || []).some((r) => r.test(p))) {
            best = Math.max(best, rule.score);
        }
    }
    return best;
}

/** The words after "on", "in", "for", "of" that may name a project ("continue on packlight" → "packlight"). */
function projectHint(text) {
    const m = /\b(?:on|in|for|of|from|with|named|called)\s+(?:my\s+|the\s+)?([\wÀ-￿][\wÀ-￿ .@&+-]{1,40}?)(?:\s+(?:project|repo|app|folder|since|from|today|please|again)\b|[?.!,]|$)/i.exec(String(text || ''));
    const hint = m ? m[1].trim() : '';
    // "check my projects for problems", "any of them", "for errors": what is wrong or "all of them", not a project's name.
    const filler = /^(?:it|this|that|there|here|vs ?code|vscode|code|the|my|a|an|me|today|yesterday|work|it again|port \d+|\d+|(?:any|some|all|the)?\s*(?:problems?|issues?|errors?|bugs?|changes?|stuff|things?|anything|everything|all|all of them|them|projects?|repos?|folders?)|(?:any|all|each|every) (?:of )?(?:them|projects?|repos?))$/i;
    return hint && !filler.test(hint) ? hint : '';
}

const pad = (n) => String(n).padStart(2, '0');

/** "2 h ago", "3 days ago": plain and short. */
function ago(ms, now) {
    const s = Math.max(0, Math.round((now - ms) / 1000));
    if (s < 90) {
        return 'just now';
    }
    const m = Math.round(s / 60);
    if (m < 90) {
        return `${m} min ago`;
    }
    const h = Math.round(m / 60);
    if (h < 36) {
        return `${h} h ago`;
    }
    const d = Math.round(h / 24);
    return d === 1 ? 'yesterday' : `${d} days ago`;
}

/** 1536 → "1.5 KB", 3.2e9 → "3.0 GB". */
function size(bytes) {
    const n = Number(bytes) || 0;
    const units = ['bytes', 'KB', 'MB', 'GB', 'TB'];
    let i = 0;
    let v = n;
    while (v >= 1024 && i < units.length - 1) {
        v /= 1024;
        i++;
    }
    return i === 0 ? `${n} bytes` : `${v.toFixed(1)} ${units[i]}`;
}

/** A local day stamp: "2026-12-09". */
function day(ms) {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

module.exports = { plain, scoreRules, projectHint, within, ago, size, day, SWAPS, VOCAB };
