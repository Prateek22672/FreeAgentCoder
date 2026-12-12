'use strict';

/**
 * Is "Mohd. Irfan Khan" the same person as "Khan Mohammed Irfan"? Names are matched in two steps:
 *
 * 1. Normalise: case, dots, commas and hyphens, extra spaces, titles (Mr, Dr, Shri, Smt...), spelling variants that
 *    mean the same name (Mohd / Md / Mohammad / Muhammad, Sk / Shaikh, Kr / Kumar, Agarwal / Aggarwal...), initials
 *    written apart or together ("A. P. J." = "APJ"). Names equal after this, in any order, are the SAME (score 1.0 /
 *    0.99 for a swapped order / 0.98 for words run together).
 * 2. Everything else is at most a MAYBE: Jaro-Winkler on each word (an initial matching its word counts 0.9) and on the
 *    word-sorted name, never above 0.95. So "Priya Sinha" and "Priya Singh" can be listed as a maybe, but are never
 *    silently taken as one person. A caller decides "same" at >= SAME (0.97) and "maybe" at >= MAYBE (0.85).
 */

const { editDistance } = require('./lang');

const SAME = 0.97;
const MAYBE = 0.85;

const VARIANTS = new Map(
    Object.entries({
        muhammad: ['mohd', 'md', 'mohammad', 'mohammed', 'muhammed', 'mohamed', 'mohamad', 'mohammd', 'muhamad', 'mohmmad', 'mohd.'],
        shaikh: ['sk', 'sheikh', 'shaik', 'shaikh', 'shekh'],
        syed: ['sayed', 'saiyed', 'sayyed', 'syyed', 'sayyad'],
        kumar: ['kr', 'kumaar'],
        kumari: ['kmr', 'kum'],
        agarwal: ['aggarwal', 'agrawal', 'aggrawal', 'agarwala', 'agrwal'],
        chaudhary: ['choudhary', 'chaudhari', 'choudhury', 'chowdhury', 'chaudhry', 'choudhari', 'chowdhary'],
        srivastava: ['shrivastava', 'srivastav', 'shrivastav', 'shrivas'],
        lakshmi: ['laxmi', 'luxmi'],
        abdul: ['abd'],
        prasad: ['prashad', 'pd'],
        singh: ['sing'],
        venkatesh: ['venkatesan'],
        mishra: ['misra'],
        sharma: ['sarma'],
        reddy: ['reddi'],
        bhattacharya: ['bhattacharjee', 'bhattacharyya'],
        mukherjee: ['mukherji', 'mukerjee'],
        chatterjee: ['chatterji'],
        banerjee: ['banerji'],
        iyer: ['ayyar', 'aiyer'],
        gupta: ['gupt'],
    }).flatMap(([canon, list]) => list.map((v) => [v, canon]).concat([[canon, canon]])),
);
const TITLES = new Set(['mr', 'mrs', 'ms', 'miss', 'dr', 'shri', 'sri', 'smt', 'kumari', 'prof', 'er', 'adv', 'ca', 'late', 'master', 'sh', 'km']);

/** A name as a list of comparable words. */
function nameTokens(name) {
    let s = String(name || '')
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '') // é → e (Latin accents only; Devanagari marks are kept)
        .normalize('NFC')
        .toLowerCase()
        .replace(/[.,'’`"_\-/()]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    let words = s ? s.split(' ') : [];
    words = words.filter((w, i) => !(TITLES.has(w) && words.length > 1 && (i === 0 || TITLES.has(words[i - 1]))));
    words = words.map((w) => VARIANTS.get(w) || w);
    // Initials written apart are one word: "a p j abdul kalam" → "apj abdul kalam".
    const merged = [];
    for (const w of words) {
        const last = merged[merged.length - 1];
        if (w.length === 1 && last !== undefined && /^[a-z]+$/.test(last) && last.length <= 3 && merged.isInitials) {
            merged[merged.length - 1] = last + w;
        } else {
            merged.push(w);
        }
        merged.isInitials = w.length === 1;
    }
    return merged.slice();
}

function codepoints(s) {
    return Array.from(s);
}

/** Jaro similarity (0..1). */
function jaro(a, b) {
    const s1 = codepoints(a);
    const s2 = codepoints(b);
    if (s1.length === 0 && s2.length === 0) {
        return 1;
    }
    if (s1.length === 0 || s2.length === 0) {
        return 0;
    }
    const range = Math.max(0, Math.floor(Math.max(s1.length, s2.length) / 2) - 1);
    const m1 = new Array(s1.length).fill(false);
    const m2 = new Array(s2.length).fill(false);
    let matches = 0;
    for (let i = 0; i < s1.length; i++) {
        const lo = Math.max(0, i - range);
        const hi = Math.min(i + range + 1, s2.length);
        for (let j = lo; j < hi; j++) {
            if (!m2[j] && s1[i] === s2[j]) {
                m1[i] = m2[j] = true;
                matches++;
                break;
            }
        }
    }
    if (matches === 0) {
        return 0;
    }
    let t = 0;
    let k = 0;
    for (let i = 0; i < s1.length; i++) {
        if (m1[i]) {
            while (!m2[k]) {
                k++;
            }
            if (s1[i] !== s2[k]) {
                t++;
            }
            k++;
        }
    }
    return (matches / s1.length + matches / s2.length + (matches - t / 2) / matches) / 3;
}

/** Jaro-Winkler similarity (0..1): Jaro with a bonus for a shared start of up to four characters. */
function jaroWinkler(a, b, p = 0.1) {
    const j = jaro(a, b);
    const s1 = codepoints(a);
    const s2 = codepoints(b);
    let l = 0;
    while (l < 4 && l < s1.length && l < s2.length && s1[l] === s2[l]) {
        l++;
    }
    return j + l * p * (1 - j);
}

/** How a Latin-script Indian name sounds, roughly: "pooja" and "puja", "shweta" and "sweta", "mohith" and "mohit". */
function soundKey(w) {
    return w
        .replace(/oo|ou/g, 'u')
        .replace(/ee|ie/g, 'i')
        .replace(/aa/g, 'a')
        .replace(/(.)\1+/g, '$1')
        .replace(/ph/g, 'f')
        .replace(/([kgcjtdpb])h/g, '$1')
        .replace(/sh/g, 's')
        .replace(/w/g, 'v')
        .replace(/z/g, 'j')
        .replace(/q/g, 'k')
        .replace(/ck/g, 'k')
        .replace(/y$/, 'i');
}

/**
 * How alike two words of a name are: 1 equal; 0.93 they sound the same; 0.9 an initial of the other, or one typo
 * (two in long words); else Jaro-Winkler scaled down, so different names ("Amit" and "Sumit") stay apart.
 */
function wordScore(a, b) {
    if (a === b) {
        return 1;
    }
    if ((a.length === 1 && b.startsWith(a)) || (b.length === 1 && a.startsWith(b))) {
        return 0.9;
    }
    if (/^[a-z]+$/.test(a) && /^[a-z]+$/.test(b) && a.length > 2 && b.length > 2 && soundKey(a) === soundKey(b)) {
        return 0.93;
    }
    const allowed = Math.max(a.length, b.length) >= 8 ? 2 : 1;
    if (Math.min(a.length, b.length) >= 4 && editDistance(a, b, allowed) <= allowed) {
        return 0.9;
    }
    return jaroWinkler(a, b) * 0.85;
}

/**
 * How alike two names are, and why.
 * @returns {{ score: number, why: string }}
 */
function nameScore(a, b) {
    const ta = nameTokens(a);
    const tb = nameTokens(b);
    if (ta.length === 0 || tb.length === 0) {
        return { score: 0, why: 'no name' };
    }
    const ja = ta.join(' ');
    const jb = tb.join(' ');
    if (ja === jb) {
        return { score: 1, why: String(a).trim() === String(b).trim() ? 'same name' : 'same name, written differently' };
    }
    const sa = ta.slice().sort().join(' ');
    const sb = tb.slice().sort().join(' ');
    if (sa === sb) {
        return { score: 0.99, why: 'same name, words in another order' };
    }
    if (ta.join('') === tb.join('') || sa.replace(/ /g, '') === sb.replace(/ /g, '')) {
        return { score: 0.98, why: 'same name, spaced differently' };
    }
    // Word by word: each word of the shorter name to its best partner in the longer one.
    const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
    const used = new Set();
    let total = 0;
    let weight = 0;
    let initials = 0;
    let weakest = 1;
    let sharedWord = false;
    for (const w of short) {
        let best = 0;
        let bestAt = -1;
        long.forEach((v, i) => {
            if (!used.has(i)) {
                const s = wordScore(w, v);
                if (s > best) {
                    best = s;
                    bestAt = i;
                }
            }
        });
        if (bestAt >= 0) {
            used.add(bestAt);
        }
        if (best === 0.9 && (w.length === 1 || (bestAt >= 0 && long[bestAt].length === 1))) {
            initials++;
        }
        if (best === 1 && w.length >= 2) {
            sharedWord = true;
        }
        const wgt = Math.max(w.length, bestAt >= 0 ? long[bestAt].length : 1);
        total += best * wgt;
        weight += wgt;
        weakest = Math.min(weakest, best);
    }
    let byWords = total / weight;
    // A word only one of the names has (a middle name) costs a little.
    byWords -= 0.06 * (long.length - short.length);
    // The weakest word pulls the whole down, so one different first name is not hidden by a long shared surname.
    let score = Math.min(byWords, weakest * 0.6 + byWords * 0.4 + 0.05);
    // Without one whole word in common ("S. Ramesh" and "Suresh R."), it is never even a maybe.
    if (!sharedWord) {
        score = Math.min(score, 0.8);
    }
    score = Math.max(0, Math.min(0.95, score));
    let why = 'similar names';
    if (initials && weakest >= 0.9) {
        why = 'an initial matches a name';
    } else if (long.length > short.length && weakest >= 0.95) {
        why = 'one has an extra name';
    } else if (weakest >= 0.85) {
        why = 'spelt a little differently';
    }
    return { score: Math.round(score * 1000) / 1000, why };
}

/** Plain lower-case comparable text for any cell: case, spaces and the zero-width marks copied text carries. */
function normText(v) {
    return String(v === null || v === undefined ? '' : v)
        .normalize('NFKC')
        .replace(/[​‌‍﻿]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

module.exports = { nameScore, nameTokens, jaro, jaroWinkler, normText, SAME, MAYBE };
