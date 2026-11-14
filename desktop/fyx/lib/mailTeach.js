'use strict';

/**
 * What the person taught Fyx about their mail, by sender AND topic (the owner, 14 Nov: important mail must never be
 * missed and never be made up). Taught by sender alone, one college office's placement drive and its fest night were the
 * same thing: marking one fixed the other wrongly. So each answer is kept as an example, the sender and the subject's
 * words, and a new mail follows the example it is most like.
 *
 * Nothing readable is kept: main.js hands in salted marks for the sender and for each word.
 */

const PER_SENDER = 12;
const SENDERS = 150;
/** How alike two subjects must be for one answer to decide the other. */
const ALIKE = 0.6;

const STOP = new Set(
    (
        'the and for with from your you our are was were will this that these those have has had not but all any can its into about ' +
        'regarding reg imp important urgent attention please kindly dear hello greetings note notice info information update updates ' +
        'reminder students student batch team today tomorrow tonight week month year day days new now next last also more here there ' +
        'january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec ' +
        'monday tuesday wednesday thursday friday saturday sunday'
    ).split(' '),
);

/** The words that say what a subject is about: no greetings, dates, numbers, "Re:" or "IMP:". */
function topicWords(subject) {
    const clean = String(subject || '')
        .toLowerCase()
        .replace(/^(?:\s*(?:re|fwd?|fw)\s*:\s*)+/, '')
        .replace(/[^a-z\s]+/g, ' ');
    const words = clean.split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w));
    return [...new Set(words)].slice(0, 10);
}

/** How alike two sets of words are: shared words over the smaller set, and at least two shared when both say much. */
function alike(a, b) {
    if (!a.length || !b.length) {
        return 0;
    }
    const other = new Set(b);
    const shared = a.filter((w) => other.has(w)).length;
    const small = Math.min(a.length, b.length);
    if (!shared || (small >= 3 && shared < 2)) {
        return 0;
    }
    return shared / small;
}

/** One more answer. An answer about the same topic replaces the older one; the oldest senders go first. */
function teach(store, sender, words, value, at = Date.now()) {
    const next = { ...(store || {}) };
    const examples = (next[sender] || []).filter((e) => alike(e.w, words) < 0.8);
    if (value) {
        examples.push({ w: words, v: value > 0 ? 1 : -1, at });
    }
    if (examples.length) {
        next[sender] = examples.slice(-PER_SENDER);
    } else {
        delete next[sender];
    }
    const senders = Object.keys(next);
    if (senders.length > SENDERS) {
        const latest = (s) => Math.max(...next[s].map((e) => e.at || 0));
        for (const s of senders.sort((a, b) => latest(a) - latest(b)).slice(0, senders.length - SENDERS)) {
            delete next[s];
        }
    }
    return next;
}

/**
 * What the answers say about a new mail. 1 or -1: the person answered about this topic from this sender, and that
 * decides. 0.5 or -0.5: only a leaning, the sender's other mails all went one way (or an old answer by sender only), so
 * it nudges the rules and does not overrule them. 0: nothing taught.
 */
function taughtFor(store, sender, words, legacy = 0) {
    const examples = (store || {})[sender] || [];
    let best;
    for (const e of examples) {
        const score = alike(e.w, words);
        if (score >= ALIKE && (!best || score > best.score || (score === best.score && (e.at || 0) > (best.e.at || 0)))) {
            best = { e, score };
        }
    }
    if (best) {
        return best.e.v;
    }
    if (examples.length) {
        const ups = examples.filter((e) => e.v > 0).length;
        if (ups === examples.length) {
            return 0.5;
        }
        if (ups === 0) {
            return -0.5;
        }
        // Mixed: this sender sends both kinds. The rules decide.
        return 0;
    }
    return legacy ? (legacy > 0 ? 0.5 : -0.5) : 0;
}

module.exports = { topicWords, alike, teach, taughtFor, ALIKE };
