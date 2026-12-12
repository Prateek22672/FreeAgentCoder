'use strict';

// Fix spelling (12 Dec 2026): the owner asked for drafts to be corrected "without using any tokens or AI" and
// "not should loss correct content". So this only makes changes that cannot alter meaning: spacing, capitals,
// I for i, apostrophes in contractions, a fixed list of common misspellings and doubled small words. Links,
// email addresses, numbers and anything code-like are never touched. Nothing is added: no greeting, no sign-off.

/** Common misspellings, each with exactly one right spelling. */
const SPELLING = {
    // Chat slips the word engine cannot be sure of on its own (12 Dec 2026 measure: "chek" is nearer "cheek", "wil" is too short).
    chek: 'check', chekc: 'check', wil: 'will', tonite: 'tonight', tonght: 'tonight', thnx: 'thanks', becuase: 'because', becoz: 'because',
    teh: 'the', recieve: 'receive', recieved: 'received', reciept: 'receipt', beleive: 'believe', belive: 'believe',
    definately: 'definitely', definatly: 'definitely', seperate: 'separate', seperately: 'separately', occured: 'occurred',
    occurence: 'occurrence', untill: 'until', tommorow: 'tomorrow', tomorow: 'tomorrow', tommorrow: 'tomorrow',
    accomodate: 'accommodate', accomodation: 'accommodation', wich: 'which', thier: 'their', freind: 'friend',
    adress: 'address', buisness: 'business', calender: 'calendar', goverment: 'government', neccessary: 'necessary',
    necessery: 'necessary', occassion: 'occasion', alot: 'a lot', truely: 'truly', wierd: 'weird', acheive: 'achieve',
    begining: 'beginning', enviroment: 'environment', existance: 'existence', grammer: 'grammar', independant: 'independent',
    knowlege: 'knowledge', noticable: 'noticeable', persue: 'pursue', posession: 'possession', prefered: 'preferred',
    publically: 'publicly', refered: 'referred', relevent: 'relevant', succesful: 'successful', sucessful: 'successful',
    successfull: 'successful', suprise: 'surprise', thankyou: 'thank you', arguement: 'argument', comming: 'coming',
    commited: 'committed', completly: 'completely', concious: 'conscious', embarass: 'embarrass', excercise: 'exercise',
    familar: 'familiar', finaly: 'finally', foward: 'forward', guidence: 'guidance', immediatly: 'immediately',
    intrested: 'interested', interveiw: 'interview', intreview: 'interview', millenium: 'millennium', mintues: 'minutes',
    oppurtunity: 'opportunity', oppertunity: 'opportunity', paticular: 'particular', priviledge: 'privilege',
    probaly: 'probably', reccomend: 'recommend', recomend: 'recommend', regardes: 'regards', remeber: 'remember',
    resturant: 'restaurant', schedual: 'schedule', sincerly: 'sincerely', speach: 'speech', strenght: 'strength',
    tounge: 'tongue', wether: 'whether', writting: 'writing', yesterdy: 'yesterday', availible: 'available',
    availabe: 'available', attatched: 'attached', attachement: 'attachment', confirmaton: 'confirmation',
    payed: 'paid', meetting: 'meeting', informtion: 'information', reguarding: 'regarding', apreciate: 'appreciate',
    appriciate: 'appreciate', responce: 'response', sucess: 'success', becuase: 'because', becasue: 'because',
    maam: "ma'am",
};

/** Contractions written without the apostrophe. Words that are also real words (wont, ill, lets, its, id) are left. */
const CONTRACTIONS = {
    dont: "don't", cant: "can't", didnt: "didn't", doesnt: "doesn't", isnt: "isn't", wasnt: "wasn't", werent: "weren't",
    havent: "haven't", hasnt: "hasn't", hadnt: "hadn't", couldnt: "couldn't", wouldnt: "wouldn't", shouldnt: "shouldn't",
    arent: "aren't", aint: "ain't", im: "I'm", ive: "I've", youre: "you're", theyre: "they're", thats: "that's",
    whats: "what's", theres: "there's", heres: "here's", wouldve: "would've", couldve: "could've", shouldve: "should've",
};

/** Chat shorthand, spelled out only in an email: in a WhatsApp message it is the person's own style. */
const SHORTHAND = { u: 'you', ur: 'your', pls: 'please', plz: 'please', thx: 'thanks', thnx: 'thanks', msg: 'message', abt: 'about', tmrw: 'tomorrow', tmr: 'tomorrow' };

/** Small words that are never right twice in a row ("the the"). "that that" and "had had" can be, so they are not here. */
const NEVER_TWICE = new Set(['the', 'a', 'an', 'to', 'of', 'and', 'in', 'is', 'for', 'on', 'with', 'it', 'my', 'your', 'at', 'be', 'i', 'you', 'we', 'are']);

/** After these, a full stop does not end the sentence. */
const ABBREVIATIONS = /\b(?:e\.g|i\.e|etc|vs|approx|mr|mrs|ms|dr|prof|sr|jr|fig|dept|est|min|max|ref|incl|govt)\.$/i;

/** Links, email addresses, file names, @mentions, times, numbers and code are kept exactly as typed. */
const KEEP = /(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|@\w+|#\w+|`[^`]*`|\b[\w-]+\.(?:com|in|org|net|io|dev|app|co|ai|pdf|docx?|xlsx?|pptx?|txt|png|jpe?g|zip|js|ts|py)\b|\b\w*\d[\w:./-]*/gi;

function sameCase(from, to) {
    if (from === from.toUpperCase() && from.length > 1) {
        return to.toUpperCase();
    }
    return from[0] === from[0].toUpperCase() ? to[0].toUpperCase() + to.slice(1) : to;
}

/**
 * The draft with only safe fixes made, and what was fixed in plain words.
 * @param {string} text
 * @param {{ kind?: 'mail'|'whatsapp' }} [opts]
 * @returns {{ text: string, fixes: string[] }}
 */
function tidyText(text, { kind = 'mail' } = {}) {
    const input = String(text || '');
    if (!input.trim()) {
        return { text: input, fixes: [] };
    }
    const kept = [];
    // Kept pieces become a placeholder no rule below can match, and come back untouched at the end.
    let s = input.replace(/\r\n/g, '\n').replace(KEEP, (m) => `\u0001${kept.push(m) - 1}\u0002`);
    const counts = { spelling: 0, apostrophes: 0, capitals: 0, spacing: 0, doubled: 0, shorthand: 0 };
    const words = [];

    const swap = (dict, key, label) => {
        s = s.replace(/\b[A-Za-z]+\b/g, (w) => {
            const right = dict[w.toLowerCase()];
            if (!right || (key === 'shorthand' && w !== w.toLowerCase())) {
                return w;
            }
            counts[key] += 1;
            if (label && words.length < 4) {
                words.push(`${w} → ${right}`);
            }
            return right === "I'm" || right === "I've" ? right : sameCase(w, right);
        });
    };
    swap(SPELLING, 'spelling', true);
    swap(CONTRACTIONS, 'apostrophes', false);
    // "wont" is a word of its own, but after I/you/we/they/he/she/it it can only be "won't".
    s = s.replace(/\b(i|you|we|they|he|she|it)(\s+)wont\b/gi, (m, who, gap) => {
        counts.apostrophes += 1;
        return `${who}${gap}won't`;
    });
    if (kind === 'mail') {
        swap(SHORTHAND, 'shorthand', true);
    }
    // Any other misspelt English word (lib/spell): the fixed list above alone let "experincning" through.
    const spelled = require('./spell').fixSpelling(s);
    if (spelled.changes.length) {
        s = spelled.text;
        counts.spelling += spelled.changes.length;
        for (const c of spelled.changes) {
            if (words.length < 4) {
                words.push(`${c.from} → ${c.to}`);
            }
        }
    }

    // i, i'm, i'll, i've, i'd on their own are always I.
    s = s.replace(/(^|[^\w'\u0001\u0002])i(?=$|[\s,.!?;:)]|'(?:m|ll|ve|d)\b)/g, (m, before) => {
        counts.capitals += 1;
        return `${before}I`;
    });

    // Days and months are names. Short months and May only next to a day number, where they cannot be another word.
    s = s.replace(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|april|june|july|august|september|october|november|december)\b/g, (w) => {
        counts.capitals += 1;
        return w[0].toUpperCase() + w.slice(1);
    });
    s = s.replace(/\u0001(\d+)\u0002([ \t]+)(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)\b/g, (m, i, gap, mon) => {
        if (!/^\d{1,2}(?:st|nd|rd|th)?$/i.test(kept[Number(i)])) {
            return m;
        }
        counts.capitals += 1;
        return `\u0001${i}\u0002${gap}${mon[0].toUpperCase()}${mon.slice(1)}`;
    });

    // "the the" once.
    s = s.replace(/\b([A-Za-z]+)(\s+)\1\b/gi, (m, w, gap) => {
        if (!NEVER_TWICE.has(w.toLowerCase()) || gap.includes('\n')) {
            return m;
        }
        counts.doubled += 1;
        return w;
    });

    // Spacing: no space before , . ! ? ; : and one space after , ! ? ; when a word follows at once; no double spaces.
    const spaced = s
        .replace(/[ \t]+$/gm, '')
        .replace(/(\S)[ \t]{2,}(?=\S)/g, '$1 ')
        .replace(/[ \t]+([,.!?;:])(?=\s|$)/g, '$1')
        .replace(/(\w)[ \t]+([,.!?])(?=[a-z])/g, '$1$2 ')
        .replace(/([,!?;])(?=[A-Za-z])/g, '$1 ')
        .replace(/([a-z]{2})\.(?=[A-Z][a-z])/g, '$1. ');
    if (spaced !== s) {
        counts.spacing += 1;
        s = spaced;
    }

    // Capitals: the first letter of the text, of each line, and after a sentence ends.
    s = s.replace(/(^|\n[ \t]*|[.!?][ \t]+)([a-z])/g, (m, before, letter, at) => {
        // "e.g. this" and "hmm... ok" go on in the same sentence.
        if (before[0] === '.' && (s[at - 1] === '.' || ABBREVIATIONS.test(s.slice(Math.max(0, at - 8), at + 1)))) {
            return m;
        }
        counts.capitals += 1;
        return before + letter.toUpperCase();
    });

    const out = s.replace(/\u0001(\d+)\u0002/g, (m, i) => kept[Number(i)]);
    const fixes = [];
    if (counts.spelling) {
        fixes.push(`${counts.spelling === 1 ? 'a spelling' : `${counts.spelling} spellings`}${words.length ? ` (${words.join(', ')})` : ''}`);
    }
    if (counts.shorthand) {
        fixes.push(`${counts.shorthand === 1 ? 'a short form' : `${counts.shorthand} short forms`} spelled out`);
    }
    if (counts.apostrophes) {
        fixes.push(counts.apostrophes === 1 ? 'an apostrophe' : `${counts.apostrophes} apostrophes`);
    }
    if (counts.capitals) {
        fixes.push('capital letters');
    }
    if (counts.doubled) {
        fixes.push('a doubled word');
    }
    if (counts.spacing) {
        fixes.push('spacing');
    }
    return { text: out === input.replace(/\r\n/g, '\n') ? input : out, fixes: out === input.replace(/\r\n/g, '\n') ? [] : fixes };
}

/**
 * The facts a rewrite must keep: numbers, links, email addresses and @mentions in the original. A polished draft
 * that drops one is not used (12 Dec 2026: "not should loss correct content").
 * @param {string} before
 * @param {string} after
 * @returns {string[]} what went missing
 */
function lostFacts(before, after) {
    const facts = String(before || '').match(/(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|@\w+|\d+(?:[.,:/-]\d+)*/g) || [];
    const there = String(after || '');
    const lost = [...new Set(facts.map((f) => f.replace(/[.,;:!?)]+$/, '')))].filter((f) => f && !there.includes(f));
    // Names, and a "not" (12 Dec audit, finding 9: "please tell Ravi sir" became "please tell sir", and "do NOT share" became
    // "share", and both passed). A name is a capitalised word inside a sentence; the first word of a sentence is not counted.
    const lower = there.toLowerCase();
    for (const name of namesIn(before)) {
        if (!new RegExp(`\\b${name.toLowerCase()}\\b`).test(lower) && !lost.includes(name)) {
            lost.push(name);
        }
    }
    if (negations(before) > 0 && negations(there) === 0) {
        lost.push('a “not”');
    }
    return lost;
}

const NOT_NAMES = new Set(['I', 'Im', 'Ill', 'Ive', 'Id', 'OK', 'Ok', 'Okay', 'Hi', 'Hello', 'Hey', 'Dear', 'Thanks', 'Thank', 'Please', 'Regards', 'Sir', 'Madam', 'Mam', 'Maam', 'Team', 'Best', 'Yes', 'No']);
function namesIn(text) {
    const out = new Set();
    for (const sentence of String(text || '').split(/[.!?\n]+/)) {
        const words = sentence.trim().split(/\s+/).slice(1);
        for (const w of words) {
            const word = w.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '').replace(/['’]s$/, '');
            if (/^[A-Z][a-zA-Z]+$/.test(word) && !NOT_NAMES.has(word.replace(/['’]/g, '')) && !/^(?:not|no|never|nahi|mat|please|asap|fyi|eod|urgent)$/i.test(word)) {
                out.add(word);
            }
        }
    }
    return [...out];
}

const NEGATION = /\b(?:not|no|never|cannot|can['’]?t|won['’]?t|don['’]?t|doesn['’]?t|didn['’]?t|isn['’]?t|aren['’]?t|wasn['’]?t|weren['’]?t|shouldn['’]?t|wouldn['’]?t|couldn['’]?t|haven['’]?t|hasn['’]?t|mustn['’]?t|unable|neither|nor|none|nothing|nobody|nahi|nahin|nai|mat)\b/gi;
const negations = (text) => (String(text || '').match(NEGATION) || []).length;

module.exports = { tidyText, lostFacts, SPELLING, CONTRACTIONS };
