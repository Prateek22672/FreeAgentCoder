'use strict';

/**
 * How Fyx gets ready for the next form: from forms the person fills and from what they tell it. Nothing is kept
 * silently: this file only PROPOSES ("Keep your city as Hyderabad?"), and the caller saves what the person accepts.
 * Labels are the exception: when the person types a detail Fyx already knows into a box it did not recognise ("Your
 * institute" → their college), that label is learned for the site without asking, because it holds no new personal
 * detail, only what a question means, and the person can see and remove it.
 *
 * Never proposed: passwords, codes, card details (fields.js sensitive), or private numbers (Aadhaar, PAN, passport)
 * unless the person said them themselves.
 */

const { classify, kindsIn, norm, KINDS } = require('./fields');
const { keepable, parseDate } = require('./vault');

const same = (a, b) => {
    const x = norm(a);
    const y = norm(b);
    if (!x || !y) {
        return false;
    }
    if (x === y) {
        return true;
    }
    const dx = String(a).replace(/\D/g, '');
    const dy = String(b).replace(/\D/g, '');
    // Phone numbers with and without +91, dates written two ways.
    if (dx.length >= 10 && dy.length >= 10 && (dx.endsWith(dy) || dy.endsWith(dx))) {
        return true;
    }
    const px = parseDate(a);
    const py = parseDate(b);
    return !!(px && py && px.y === py.y && px.m === py.m && px.d === py.d);
};

/** The text a field ended with, as a person would read it: a select's shown option, a radio's label. */
function answerOf(f) {
    const type = String(f.type || '').toLowerCase();
    if (type === 'checkbox') {
        return undefined;
    }
    if (Array.isArray(f.options) && f.options.length) {
        const chosen = f.options.find((o) => String(o.value) === String(f.value));
        if (!chosen || /^(select|choose|please|--)/i.test(String(chosen.text || ''))) {
            return undefined;
        }
        return String(chosen.text || chosen.value).trim();
    }
    const text = String(f.value ?? '').trim();
    return text || undefined;
}

/**
 * What to learn from a form the person finished.
 * @param {object[]} fields the form as read after the person filled it (same descriptors as fill.js)
 * @param {{ vault: object, host?: string, fyxFilled?: Map<string, {kind: string, value: string}> }} opts
 *   fyxFilled: what Fyx put in, by field id, to tell the person's corrections from Fyx's own values.
 * @returns {{ facts: object[], answers: object[], labels: object[], corrections: object[] }}
 */
function learnFromForm(fields, opts) {
    const { vault, host = '', fyxFilled = new Map() } = opts;
    const learned = vault.learnedMap(host);
    const out = { facts: [], answers: [], labels: [], corrections: [] };
    const known = vault.facts();

    for (const f of fields) {
        const value = answerOf(f);
        if (value === undefined || f.visible === false) {
            continue;
        }
        const label = String(f.label || f.aria || f.placeholder || '').trim();
        const c = classify(f, { learned });
        if (c.sensitive || String(f.type).toLowerCase() === 'password' || String(f.type).toLowerCase() === 'file') {
            continue;
        }
        const fyx = fyxFilled.get(f.id);
        if (fyx && same(fyx.value, value)) {
            // Fyx's own answer, kept by the person: it was right.
            continue;
        }

        // The person typed something Fyx already knows under another name: the label means that kind.
        const match = known.find((k) => same(k.value, value) && keepable(k.kind));
        if (match && label && (!c.kind || c.kind !== match.kind)) {
            // A value two kinds share (the same city twice) is not proof of either.
            const twice = known.filter((k) => same(k.value, value)).length > 1;
            if (!twice && norm(label).length >= 2) {
                out.labels.push({ label, kind: match.kind, host, id: f.id });
            }
            if (fyx) {
                out.corrections.push({ id: f.id, label, from: fyx.kind, to: match.kind });
            }
            continue;
        }

        if (fyx) {
            // The person changed what Fyx filled. Their new value is the one to keep for that kind.
            if (c.kind && keepable(c.kind) && !c.private) {
                out.facts.push({ kind: c.kind, value, label, change: true, before: fyx.value });
            }
            continue;
        }

        // Long written answers (about you, why us) go to the answer bank below, tied to their question.
        if (c.kind && keepable(c.kind) && !(KINDS[c.kind.replace(/^permanent:/, '')] || {}).file && !/^(summary|cover_letter)$/.test(c.kind)) {
            const have = vault.get(c.kind);
            if (have === undefined) {
                out.facts.push({ kind: c.kind, value, label, private: !!c.private });
            } else if (!same(have, value) && !c.private) {
                out.facts.push({ kind: c.kind, value, label, change: true, before: have });
            }
            continue;
        }

        // A question nothing recognises, answered in the person's own words: kept for questions like it.
        const long = value.length >= 30 || String(f.tag).toLowerCase() === 'textarea';
        if ((!c.kind || /^(summary|cover_letter|how_heard)$/.test(c.kind)) && long && label.length >= 8) {
            const had = vault.answerFor(label);
            if (!had || !same(had.answer, value)) {
                out.answers.push({ question: label, answer: value });
            }
        }
    }
    return out;
}

/** Labels are learned at once; facts and answers only when the person accepts them. */
function keepLabels(vault, labels) {
    let n = 0;
    for (const l of labels) {
        if (vault.learn(l.label, l.kind, l.host || undefined)) {
            n++;
        }
    }
    return n;
}

function keepAccepted(vault, accepted) {
    let n = 0;
    for (const p of accepted.facts || []) {
        if (vault.set(p.kind, p.value, 'your form')) {
            n++;
        }
    }
    for (const a of accepted.answers || []) {
        if (vault.addAnswer(a.question, a.answer)) {
            n++;
        }
    }
    return n;
}

/** The proposals in one line: "Keep 4 new details from this form (city, pincode, college, 12th marks)?" */
function learnLine(found) {
    const items = [...found.facts, ...found.answers];
    if (!items.length) {
        return '';
    }
    const names = found.facts.map((f) => f.kind.replace(/^permanent:/, 'permanent ').replace(/_/g, ' '));
    if (found.answers.length) {
        names.push(found.answers.length === 1 ? 'one answer' : `${found.answers.length} answers`);
    }
    const changes = found.facts.filter((f) => f.change).length;
    const what = names.slice(0, 4).join(', ') + (names.length > 4 ? '…' : '');
    return changes === items.length
        ? `Update ${what} to what you typed here?`
        : `Keep ${items.length === 1 ? 'this detail' : `${items.length} details`} from this form for next time (${what})?`;
}

// ---------------------------------------------------------------------------------------------------------------------
// What the person says: "my PAN is ABCDE1234F", "remember my college is JNTU Hyderabad", "I was born on 12 May 2002".

const SAID = [
    [/\b(?:i was born on|my (?:date of birth|dob|birthday) is)\s+(.+)$/i, 'dob'],
    [/\bi live (?:in|at)\s+(.+)$/i, 'city'],
    [/\bi (?:study|studied) (?:at|in)\s+(.+)$/i, 'college'],
    [/\bi work (?:at|for)\s+(.+)$/i, 'current_company'],
    [/\bi(?:'m| am) an? (.+?) at (.+)$/i, 'current_title'],
    [/\bmy name is\s+(.+)$/i, 'full_name'],
    [/\bcall me\s+(.+)$/i, 'first_name'],
];

const SHAPES = {
    email: /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i,
    phone: /^(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}$/,
    pincode: /^\d{6}$/,
    pan: /^[A-Z]{5}\d{4}[A-Z]$/i,
    aadhaar: /^\d{4}\s?\d{4}\s?\d{4}$/,
    linkedin: /linkedin\.com\//i,
    github: /github\.com\//i,
};

/** Someone else's detail ("my mom's birthday"), unless the kind is about that person (father_name). */
const SOMEONE_ELSE = /\b(?:mom|mother|mum|mummy|maa|dad|father|papa|sister|brother|sis|bro|friend|wife|husband|son|daughter|boss|manager|uncle|aunt|aunty|cousin|grand\w*|neighbou?r)['’]?s?\b/i;

/**
 * A value that fits its kind (12 Dec audit, finding 16: "my phone is not charging" offered to keep "not charging" as the phone,
 * "my mom's birthday is on 20 Dec" as the person's own date of birth).
 */
function fits(kind, value, what) {
    const v = String(value || '').trim();
    if (/^(?:not|no|never|so|very|too|really|broken|dead|off|down|slow|fine|okay|ok|good|bad|working|charging|lost|stolen)\b/i.test(v)) {
        return false;
    }
    if (SHAPES[kind] && !SHAPES[kind].test(v)) {
        return false;
    }
    if (kind === 'dob' && !/\b(?:19|20)\d{2}\b|\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/.test(v)) {
        return false;
    }
    return !(SOMEONE_ELSE.test(what) && !/^(?:father|mother|guardian|parent)/.test(kind));
}

/**
 * Details in a sentence the person said or typed to Fyx. Returns [{ kind, value }]; the caller confirms in one line
 * ("Keep your PAN as ABCDE1234F?") before saving. Private numbers are fine here: the person chose to say them.
 */
function factsFromWords(text) {
    const out = [];
    const sentences = String(text || '').split(/(?<=[.!?])\s+|\n|;|\band\b(?= my\b)/i).map((s) => s.trim()).filter(Boolean);
    for (let s of sentences) {
        s = s.replace(/^(?:fyx[, ]+)?(?:please )?(?:remember|note|save|keep in mind)(?: that)?[:,]?\s*/i, '').replace(/[.!]+$/, '');
        // A sentence about a password, code, card or PIN is never mined, not even for a number in it.
        if (kindsIn(s).some((k) => (KINDS[k] || {}).sensitive) || /\b(otp|password|pin|cvv|passcode)\b/i.test(s)) {
            continue;
        }
        const my = /\bmy\s+(.{2,40}?)\s+(?:is|are|=|:)\s+(.+)$/i.exec(s);
        if (my) {
            const [, what, value] = my;
            const kinds = kindsIn(what).filter((k) => keepable(k) && !(KINDS[k] || {}).file);
            // "my father's name is …" → father_name, not full_name: the narrow one wins.
            const kind = kinds.find((k) => k !== 'full_name') || kinds[0];
            if (kind && value.trim() && fits(kind, value, what)) {
                out.push({ kind, value: value.trim() });
                continue;
            }
        }
        let matched = false;
        for (const [re, kind] of SAID) {
            const m = re.exec(s);
            if (m) {
                if (kind === 'current_title') {
                    out.push({ kind: 'current_title', value: m[1].trim() }, { kind: 'current_company', value: m[2].trim() });
                } else if (fits(kind, m[1], '')) {
                    out.push({ kind, value: m[1].trim() });
                }
                matched = true;
                break;
            }
        }
        if (matched) {
            continue;
        }
        // A bare detail with an unmistakable shape: an email address, an Indian mobile number, a PAN.
        for (const token of s.split(/\s+(?=\S)/)) {
            const t = token.replace(/[,.;]+$/, '');
            for (const [kind, re] of Object.entries(SHAPES)) {
                if (re.test(t)) {
                    out.push({ kind, value: t });
                }
            }
        }
    }
    // One value per kind: the last said wins.
    const byKind = new Map();
    for (const f of out) {
        byKind.set(f.kind, f);
    }
    return [...byKind.values()].filter((f) => keepable(f.kind));
}

module.exports = { learnFromForm, keepLabels, keepAccepted, learnLine, factsFromWords, answerOf, same };
