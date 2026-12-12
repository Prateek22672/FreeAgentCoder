'use strict';

/**
 * The Personal Brain: the person's own details, documents and answers, kept on this computer only and encrypted (the
 * caller passes `load`/`save`, which use Electron's safeStorage, the same as Fyx's mail login). Everything in it was
 * given by the person or confirmed by them after Fyx saw it in a form they filled; nothing is guessed. The person can
 * read, change and remove every entry.
 *
 *   facts      kind → { value, source, at, uses }        "email" → "prateek@…" (kinds are fields.js KINDS)
 *   docs       [{ id, kind, path, name, tags, words, at }] several resumes, a photo, a signature, certificates
 *   answers    [{ question, answer, at, uses }]          "Why do you want to join us?" → the person's own answer
 *   learned    label → kind                               "your institute" means college (from the person's forms)
 *   sites      host → { label → kind }                    what a particular site's odd questions mean
 *
 * Never kept: anything fields.js marks sensitive (passwords, one-time codes, card numbers, CVV, PINs, CAPTCHAs).
 */

const { KINDS, norm } = require('./fields');

const EMPTY = () => ({ version: 1, facts: {}, docs: [], answers: [], learned: {}, sites: {} });

/** Whether a kind may be kept at all. */
function keepable(kind) {
    const base = String(kind || '').replace(/^permanent:/, '');
    const rule = KINDS[base];
    return !!base && !(rule && rule.sensitive) && !/password|otp|captcha|cvv|card_/.test(base);
}

/**
 * @param {{ load: () => (string | undefined), save: (text: string) => void, now?: () => number }} io
 */
function createVault(io) {
    const now = io.now || Date.now;
    let data = EMPTY();
    try {
        const text = io.load();
        if (text) {
            data = { ...EMPTY(), ...JSON.parse(text) };
        }
    } catch {
        data = EMPTY();
    }
    const persist = () => io.save(JSON.stringify(data));

    const vault = {
        /** A detail, made from others when it is not kept itself: a first name from the full name, an age from the birth date. */
        get(kind) {
            const own = data.facts[kind];
            if (own && own.value !== '') {
                return own.value;
            }
            return derive(kind, (k) => data.facts[k] && data.facts[k].value);
        },
        has(kind) {
            return vault.get(kind) !== undefined;
        },
        set(kind, value, source = 'you') {
            if (!keepable(kind)) {
                return false;
            }
            const text = typeof value === 'string' ? value.trim() : value;
            if (text === '' || text === undefined || text === null) {
                return false;
            }
            data.facts[kind] = { value: text, source, at: now(), uses: (data.facts[kind] && data.facts[kind].uses) || 0 };
            persist();
            return true;
        },
        forget(kind) {
            delete data.facts[kind];
            persist();
        },
        used(kind) {
            if (data.facts[kind]) {
                data.facts[kind].uses = (data.facts[kind].uses || 0) + 1;
                persist();
            }
        },
        facts() {
            return Object.entries(data.facts).map(([kind, f]) => ({ kind, ...f }));
        },

        docs(kind) {
            return data.docs.filter((d) => !kind || d.kind === kind);
        },
        addDoc(doc) {
            const id = doc.id || `d${now().toString(36)}${data.docs.length}`;
            const entry = { id, kind: doc.kind, path: doc.path, name: doc.name || require('path').basename(doc.path || ''), tags: (doc.tags || []).map(norm).filter(Boolean), words: doc.words || '', at: now() };
            data.docs = data.docs.filter((d) => d.path !== entry.path || d.kind !== entry.kind).concat(entry);
            persist();
            return entry;
        },
        removeDoc(id) {
            data.docs = data.docs.filter((d) => d.id !== id);
            persist();
        },

        /** The person's own answer to a question like this one, when they wrote one before (most words in common). */
        answerFor(question) {
            const want = words(question);
            if (want.size < 2) {
                return undefined;
            }
            let best;
            for (const a of data.answers) {
                const have = words(a.question);
                const common = [...want].filter((w) => have.has(w)).length;
                // Either the two questions share most words, or every word of the saved one is in the new one (which
                // only adds the company's name: "Why do you want to join Kirana Club?" is "Why do you want to join us?").
                const score = Math.max(common / Math.max(want.size, have.size), common >= 2 && common === have.size && want.size - common <= 3 ? 0.8 : 0);
                if (score >= 0.6 && (!best || score > best.score)) {
                    best = { ...a, score };
                }
            }
            return best;
        },
        addAnswer(question, answer) {
            const q = String(question || '').trim();
            const text = String(answer || '').trim();
            if (q.length < 8 || text.length < 2) {
                return false;
            }
            data.answers = data.answers.filter((a) => norm(a.question) !== norm(q)).concat({ question: q, answer: text, at: now(), uses: 0 });
            persist();
            return true;
        },
        answers() {
            return data.answers.slice();
        },

        /** What a question means, as the person's own forms taught it: for this site first, then anywhere. */
        learnedMap(host) {
            const map = new Map(Object.entries(data.learned));
            for (const [label, kind] of Object.entries((host && data.sites[host]) || {})) {
                map.set(label, kind);
            }
            return map;
        },
        learn(label, kind, host) {
            const key = norm(label);
            if (!key || key.length > 120 || !keepable(kind)) {
                return false;
            }
            if (host) {
                data.sites[host] = { ...(data.sites[host] || {}), [key]: kind };
            } else {
                data.learned[key] = kind;
            }
            persist();
            return true;
        },
        unlearn(label, host) {
            const key = norm(label);
            if (host && data.sites[host]) {
                delete data.sites[host][key];
            }
            delete data.learned[key];
            persist();
        },

        /** Everything, for the person to read: what Fyx knows about them. */
        snapshot() {
            return JSON.parse(JSON.stringify(data));
        },
        clear() {
            data = EMPTY();
            persist();
        },
    };
    return vault;
}

const STOP = new Set(['the', 'a', 'an', 'to', 'you', 'your', 'do', 'did', 'is', 'are', 'of', 'in', 'for', 'and', 'or', 'with', 'this', 'that', 'what', 'why', 'how', 'us', 'our', 'we', 'me', 'my', 'please', 'tell', 'about']);
function words(text) {
    return new Set(norm(text).split(' ').filter((w) => w.length > 1 && !STOP.has(w)));
}

/** A detail made from others the person gave. */
function derive(kind, raw) {
    const full = raw('full_name');
    const parts = full ? String(full).trim().split(/\s+/) : [];
    switch (kind) {
        case 'full_name': {
            const first = raw('first_name');
            const last = raw('last_name');
            return first ? [first, raw('middle_name'), last].filter(Boolean).join(' ') : undefined;
        }
        case 'first_name':
            return parts.length >= 2 ? parts[0] : undefined;
        case 'last_name':
            return parts.length >= 2 ? parts[parts.length - 1] : undefined;
        case 'middle_name':
            return parts.length >= 3 ? parts.slice(1, -1).join(' ') : undefined;
        case 'email_confirm':
            return raw('email');
        case 'phone_confirm':
            return raw('phone');
        // Answers worked out from what is kept, never guessed: each is undefined when its source is missing.
        case 'adult': {
            const age = derive('age', raw);
            return age === undefined ? undefined : Number(age) >= 18 ? 'yes' : 'no';
        }
        case 'address_type':
            // Fyx fills the person's own home address, so the address it puts in is "Home".
            return raw('address_line1') || raw('address_full') ? 'home' : undefined;
        case 'occupation':
            return raw('current_company') ? 'working professional' : raw('college') ? 'student' : undefined;
        case 'currently_here':
            return raw('current_company') ? 'yes' : undefined;
        case 'grading_scale': {
            const cgpa = Number(String(raw('cgpa') || '').replace(/[^\d.]/g, ''));
            return cgpa > 0 && cgpa <= 10 ? 'cgpa out of 10' : cgpa > 10 && cgpa <= 100 ? 'percentage' : undefined;
        }
        case 'email_or_phone':
            return raw('email') || raw('phone');
        case 'phone_type': {
            const digits = String(raw('phone') || '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
            return /^[6-9]\d{9}$/.test(digits) ? 'mobile' : undefined;
        }
        case 'role_and_company': {
            const title = raw('current_title');
            const company = raw('current_company');
            return title && company ? `${title} at ${company}` : undefined;
        }
        case 'company_or_college':
            // "College / Organisation": where the person is now, their employer once they work.
            return raw('current_company') || raw('college');
        case 'whatsapp':
            return raw('phone');
        case 'age': {
            const dob = parseDate(raw('dob'));
            if (!dob) {
                return undefined;
            }
            const today = new Date();
            let age = today.getFullYear() - dob.y;
            if (today.getMonth() + 1 < dob.m || (today.getMonth() + 1 === dob.m && today.getDate() < dob.d)) {
                age--;
            }
            return String(age);
        }
        case 'dob_day':
        case 'dob_month':
        case 'dob_year': {
            const dob = parseDate(raw('dob'));
            return dob ? String(kind === 'dob_day' ? dob.d : kind === 'dob_month' ? dob.m : dob.y) : undefined;
        }
        case 'address_full': {
            const lines = [raw('address_line1'), raw('address_line2'), raw('city'), raw('state'), raw('pincode')].filter(Boolean);
            return lines.length >= 2 ? lines.join(', ') : undefined;
        }
        case 'permanent_address':
            // "Permanent address" asked in one box: the permanent one if kept, the current one when they are the same.
            return raw('permanent:address_full') || derive('permanent:address_full', raw);
        default:
            if (kind.startsWith('permanent:')) {
                const same = raw('permanent_same');
                return same === true || same === 'yes' ? raw(kind.slice('permanent:'.length)) : raw(kind) || undefined;
            }
            return undefined;
    }
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** A date as the person or a form wrote it: "2003-04-15", "15/04/2003", "15-Apr-2003", "April 15, 2003" → { y, m, d }. */
function parseDate(value) {
    const s = String(value || '').trim();
    let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
    if (m) {
        return valid(+m[1], +m[2], +m[3]);
    }
    m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})$/.exec(s);
    if (m) {
        // India writes day first; a first number over 12 settles it anyway.
        return valid(+m[3], +m[2], +m[1]) || valid(+m[3], +m[1], +m[2]);
    }
    m = /^(\d{1,2})[-/. ]?([a-z]{3})[a-z]*[-/. ,]+(\d{4})$/i.exec(s);
    if (m) {
        return valid(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]);
    }
    m = /^([a-z]{3})[a-z]*[ .]+(\d{1,2}),? (\d{4})$/i.exec(s);
    if (m) {
        return valid(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2]);
    }
    return undefined;
}

function valid(y, m, d) {
    if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) {
        return undefined;
    }
    const date = new Date(y, m - 1, d);
    return date.getMonth() === m - 1 ? { y, m, d } : undefined;
}

module.exports = { createVault, keepable, parseDate, derive };
