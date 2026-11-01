'use strict';

/**
 * How Fyx says words: the text Kokoro reads, turned into sounds (phonemes) by eSpeak, with the names it gets wrong
 * said the person's way. eSpeak reads "Prateek" as PRAT-eek (pɹˈæɾiːk); said "pruh-TEEK" it becomes pɹətˈiːk, which
 * is how the name sounds. The text clean-up and the sound fixes after eSpeak are kokoro-js's own (Apache-2.0,
 * src/phonemize.js), so everything not in the list is read exactly as before.
 */

let espeakModule;
async function espeak(text, lang) {
    espeakModule ??= import('phonemizer');
    return (await espeakModule).phonemize(text, lang);
}

function splitNum(m) {
    if (m.includes('.')) {
        return m;
    }
    if (m.includes(':')) {
        const [h, min] = m.split(':').map(Number);
        return min === 0 ? `${h} o'clock` : min < 10 ? `${h} oh ${min}` : `${h} ${min}`;
    }
    const year = parseInt(m.slice(0, 4), 10);
    if (year < 1100 || year % 1000 < 10) {
        return m;
    }
    const left = m.slice(0, 2);
    const right = parseInt(m.slice(2, 4), 10);
    const s = m.endsWith('s') ? 's' : '';
    if (year % 1000 >= 100 && year % 1000 <= 999) {
        if (right === 0) {
            return `${left} hundred${s}`;
        }
        if (right < 10) {
            return `${left} oh ${right}${s}`;
        }
    }
    return `${left} ${right}${s}`;
}

function flipMoney(m) {
    const unit = m[0] === '$' ? 'dollar' : 'pound';
    if (Number.isNaN(Number(m.slice(1)))) {
        return `${m.slice(1)} ${unit}s`;
    }
    if (!m.includes('.')) {
        return `${m.slice(1)} ${unit}${m.slice(1) === '1' ? '' : 's'}`;
    }
    const [whole, part] = m.slice(1).split('.');
    const cents = parseInt(part.padEnd(2, '0'), 10);
    const small = m[0] === '$' ? (cents === 1 ? 'cent' : 'cents') : cents === 1 ? 'penny' : 'pence';
    return `${whole} ${unit}${whole === '1' ? '' : 's'} and ${cents} ${small}`;
}

const pointNum = (m) => {
    const [a, b] = m.split('.');
    return `${a} point ${b.split('').join(' ')}`;
};

function normalize(text) {
    return text
        .replace(/[‘’]/g, "'").replace(/«/g, '“').replace(/»/g, '”').replace(/[“”]/g, '"').replace(/\(/g, '«').replace(/\)/g, '»')
        .replace(/[^\S \n]/g, ' ').replace(/  +/, ' ').replace(/(?<=\n) +(?=\n)/g, '')
        .replace(/\bD[Rr]\.(?= [A-Z])/g, 'Doctor').replace(/\b(?:Mr\.|MR\.(?= [A-Z]))/g, 'Mister').replace(/\b(?:Ms\.|MS\.(?= [A-Z]))/g, 'Miss').replace(/\b(?:Mrs\.|MRS\.(?= [A-Z]))/g, 'Mrs').replace(/\betc\.(?! [A-Z])/gi, 'etc')
        .replace(/\b(y)eah?\b/gi, "$1e'a")
        .replace(/\d*\.\d+|\b\d{4}s?\b|(?<!:)\b(?:[1-9]|1[0-2]):[0-5]\d\b(?!:)/g, splitNum)
        .replace(/(?<=\d),(?=\d)/g, '')
        .replace(/[$£]\d+(?:\.\d+)?(?: hundred| thousand| (?:[bm]|tr)illion)*\b|[$£]\d+\.\d\d?\b/gi, flipMoney)
        .replace(/\d*\.\d+/g, pointNum)
        .replace(/(?<=\d)-(?=\d)/g, ' to ')
        .replace(/(?<=\d)S/g, ' S')
        .replace(/(?<=[BCDFGHJ-NP-TV-Z])'?s\b/g, "'S")
        .replace(/(?<=X')S\b/g, 's')
        .replace(/(?:[A-Za-z]\.){2,} [a-z]/g, (m) => m.replace(/\./g, '-'))
        .replace(/(?<=[A-Z])\.(?=[A-Z])/gi, '-')
        .trim();
}

const PUNCTUATION = /(\s*[;:,.!?¡¿—…"«»“”(){}[\]]+\s*)+/g;

function pieces(text, pattern) {
    const out = [];
    let at = 0;
    for (const m of text.matchAll(pattern)) {
        if (at < m.index) {
            out.push({ match: false, text: text.slice(at, m.index) });
        }
        if (m[0].length) {
            out.push({ match: true, text: m[0], m });
        }
        at = m.index + m[0].length;
    }
    if (at < text.length) {
        out.push({ match: false, text: text.slice(at) });
    }
    return out;
}

function afterEspeak(ps, lang) {
    let out = ps
        .replace(/kəkˈoːɹoʊ/g, 'kˈoʊkəɹoʊ').replace(/kəkˈɔːɹəʊ/g, 'kˈəʊkəɹəʊ')
        .replace(/ʲ/g, 'j').replace(/r/g, 'ɹ').replace(/x/g, 'k').replace(/ɬ/g, 'l')
        .replace(/(?<=[a-zɹː])(?=hˈʌndɹɪd)/g, ' ')
        .replace(/ z(?=[;:,.!?¡¿—…"«»“” ]|$)/g, 'z');
    if (lang === 'a') {
        out = out.replace(/(?<=nˈaɪn)ti(?!ː)/g, 'di');
    }
    return out.trim();
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The phonemes Kokoro reads for this text, with each word in the list said as given.
 * @param {string} text
 * @param {{ word: string, ipa: string }[]} lexicon
 * @param {string} lang 'a' (American voices) or 'b' (British)
 */
async function phonemes(text, lexicon = [], lang = 'a') {
    const code = lang === 'a' ? 'en-us' : 'en';
    const words = lexicon.filter((l) => l && l.word && l.ipa);
    const named = words.length ? new RegExp(`\\b(${words.map((l) => escapeRe(l.word)).join('|')})('s)?\\b`, 'gi') : null;
    const said = async (part) => {
        if (!named) {
            return (await espeak(part, code)).join(' ');
        }
        const out = [];
        for (const p of pieces(part, named)) {
            if (p.match) {
                const entry = words.find((l) => l.word.toLowerCase() === p.m[1].toLowerCase());
                out.push(entry.ipa + (p.m[2] ? 'z' : ''));
            } else if (p.text.trim()) {
                out.push((await espeak(p.text.trim(), code)).join(' '));
            }
        }
        return out.join(' ');
    };
    const parts = await Promise.all(pieces(normalize(text), PUNCTUATION).map(async (p) => (p.match ? p.text : said(p.text))));
    return afterEspeak(parts.join(''), lang);
}

const VOWEL = /[aeiouæɑɒɔəɛɜɪʊʌɐᵻɚɝ]/;

/**
 * A name spelled the way it sounds ("pruh-TEEK": syllables split by hyphens, the loud one in capitals) as phonemes.
 * Each syllable is read on its own, the capital one stressed and the quiet ones relaxed, as a person says them.
 */
async function sounds(respelling, lang = 'a') {
    const code = lang === 'a' ? 'en-us' : 'en';
    const syllables = String(respelling || '').trim().split(/[\s-]+/).filter((s) => /[a-z]/i.test(s));
    if (!syllables.length) {
        return '';
    }
    const loud = (s) => /[A-Z]/.test(s) && s === s.toUpperCase();
    if (!syllables.some(loud)) {
        return afterEspeak((await espeak(syllables.join('').toLowerCase(), code)).join(''), lang);
    }
    let out = '';
    for (const s of syllables) {
        let ipa = (await espeak(s.toLowerCase(), code)).join('').replace(/[ˈˌ\s]/g, '');
        if (loud(s)) {
            const i = ipa.search(VOWEL);
            ipa = i < 0 ? ipa : `${ipa.slice(0, i)}ˈ${ipa.slice(i)}`;
        } else {
            ipa = ipa.replace(/ʌ/g, 'ə');
        }
        out += ipa;
    }
    return afterEspeak(out, lang);
}

/** A respelling Fyx can use: letters, hyphens, spaces and apostrophes, short. */
const cleanRespelling = (s) => {
    const t = String(s || '').trim();
    return /^[a-zA-Z' -]{2,40}$/.test(t) ? t : '';
};

/** Text for a voice that reads words, not phonemes (online voices): the name written the way it sounds. */
function respelled(text, list) {
    let out = String(text);
    for (const { word, says } of list.filter((l) => l && l.word && l.says)) {
        out = out.replace(new RegExp(`\\b${escapeRe(word)}\\b`, 'gi'), says.replace(/-/g, '').toLowerCase().replace(/^./, (c) => c.toUpperCase()));
    }
    return out;
}

/** Sentences joined into pieces no longer than max characters (online voices take 200 at a time). */
function chunks(text, max = 190) {
    const sentences = String(text).replace(/\s+/g, ' ').match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) || [];
    const out = [];
    for (const sentence of sentences) {
        // A sentence longer than max is split at its commas, then at spaces.
        const parts = sentence.length <= max ? [sentence] : sentence.split(/(?<=,)\s+/).flatMap((p) => (p.length <= max ? [p] : p.match(new RegExp(`.{1,${max}}(\\s|$)`, 'g')).map((x) => x.trim())));
        for (const p of parts) {
            const last = out[out.length - 1];
            if (last && last.length + 1 + p.length <= max) {
                out[out.length - 1] = `${last} ${p}`;
            } else {
                out.push(p);
            }
        }
    }
    return out;
}

module.exports = { phonemes, sounds, cleanRespelling, respelled, chunks, normalize };
