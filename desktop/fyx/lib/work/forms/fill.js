'use strict';

/**
 * The fill plan for one form: for every field, either the value Fyx puts in it and why, or the reason it leaves it to
 * the person. Nothing here touches a page; forms/page.js (a web page) or forms/uia.js (any window) carries the plan out
 * and reads back what really landed.
 *
 * What Fyx never does: fill a password, one-time code, card number, CVV, PIN or CAPTCHA; tick "I agree", a declaration
 * or a newsletter box; overwrite something already typed; press Submit. Aadhaar, PAN and passport numbers are filled
 * only when the person said yes for this form. Below the confidence bar a field is left empty and named, so the person
 * sees what is missing instead of finding a wrong answer later.
 */

const { classify, norm, KINDS } = require('./fields');
const { shape } = require('./values');

// How sure the classifier must be (1 = one strong signal such as a clear label).
const FLOOR = 1.0;

// Long answers come from the person's own earlier answers to questions like this one.
const ANSWER_KINDS = new Set(['summary', 'cover_letter', 'how_heard']);

// Boxes only the person ticks: agreeing to terms, declarations, consent, marketing.
const ONLY_YOU = /\b(i )?agree|terms|conditions|consent|declar|certif(y|ied) that|hereby|privacy|policy|subscribe|newsletter|marketing|promotional|updates by|accept|acknowledge|undertak|authori[sz]e .* to (contact|share)/;

/** Whether a field already holds an answer the person (or the page) gave. */
function alreadyAnswered(f) {
    const type = String(f.type || '').toLowerCase();
    if (type === 'checkbox' || type === 'radio') {
        return !!f.checked;
    }
    const value = String(f.value ?? '').trim();
    if (!value) {
        return false;
    }
    // A select sitting on its first "Select…" option has no answer yet.
    if (String(f.tag || '').toLowerCase() === 'select' && Array.isArray(f.options)) {
        const chosen = f.options.find((o) => String(o.value) === String(f.value));
        if (chosen && /^(select|choose|please select|--|- select|pick)/i.test(String(chosen.text || '').trim())) {
            return false;
        }
    }
    return true;
}

const words = (text) => new Set(norm(text).split(' ').filter((w) => w.length > 2));

// Lists the person keeps whose items show up as tick boxes: "React ☐ Node.js ☐", "English ☐ Hindi ☐". Each item is ticked
// when the box's own text is exactly one of them and the question around it is about that list.
const LISTS = {
    skills: /skill|stack|technolog|tools?\b|framework|librar|proficien|expertise|experience (with|in)|worked with|familiar|know|comfortable/,
    languages: /languages?|speak|spoken|fluent|known/,
};
function listItemFor(f, vault) {
    const own = norm(f.label || f.aria || f.value || '');
    if (!own || own.length > 40) {
        return undefined;
    }
    const around = norm(`${f.question || ''} ${f.nearby || ''} ${f.section || ''} ${f.name || ''}`);
    for (const [kind, context] of Object.entries(LISTS)) {
        const raw = vault.get(kind);
        if (!raw) {
            continue;
        }
        const items = String(raw).split(/\s*(?:,|;|\/|\||\band\b)\s*/).map(norm).filter(Boolean);
        if (items.includes(own) && context.test(around)) {
            return { kind, item: f.label || own };
        }
    }
    return undefined;
}

// "Choice 2", "Second preference", "Alternate city": a second box for the same detail wants a different answer.
const SECOND = /\b(2|2 nd|2nd|second|ii|3|3 rd|3rd|third|alternate|alternative|another|other|backup|optional) ?(choice|preference|option|city|centre|center|location)?\b|\b(choice|preference|option) ?(2|3|ii|iii)\b/;

/**
 * Which of the person's documents fits this form: the resume tagged "frontend" for a React job, the "data" one for an
 * analyst role. Most context words in common wins; the newest wins a tie.
 */
function pickDoc(docs, context) {
    if (!docs.length) {
        return undefined;
    }
    const want = words(context);
    const scored = docs.map((d) => {
        const have = new Set([...d.tags, ...words(`${d.name} ${d.words || ''}`)]);
        const hits = [...have].filter((w) => want.has(w));
        return { doc: d, hits };
    });
    scored.sort((a, b) => b.hits.length - a.hits.length || b.doc.at - a.doc.at);
    return scored[0];
}

/**
 * @param {object[]} fields descriptors from page.js/uia.js: { id, tag, type, label, name, placeholder, aria, autocomplete,
 *   section, nearby, options, value, checked, required, disabled, readonly, visible, maxLength, pattern, min, max, accept }
 * @param {{ vault: object, host?: string, context?: string, allowPrivate?: boolean }} opts
 *   context: the page title and the job or event text, used to choose between documents.
 */
// The one part of a date a tiny box names ("DD", "Month", name="MMERGE5[day]"), or null when it names none or several.
function datePartHint(f) {
    const t = norm(`${f.placeholder || ''} ${f.label || ''} ${f.name || ''} ${f.idAttr || ''}`);
    const hits = [['day', /\b(dd|day)\b/], ['month', /\b(mm|month)\b/], ['year', /\b(yy|yyyy|year)\b/]].filter(([, re]) => re.test(t));
    return hits.length === 1 ? hits[0][0] : null;
}

function planFill(fields, opts) {
    const { vault, host = '', context = '', allowPrivate = false } = opts;
    const learned = vault.learnedMap(host);
    const plan = { fills: [], ask: [], untouched: [], privateAsk: [] };
    const filledKinds = new Map();
    let addressMode = { on: false };
    let lastKind = '';

    for (const f of fields) {
        const label = String(f.label || f.aria || f.placeholder || f.name || '').trim();
        const entry = { id: f.id, label };
        if (f.disabled || f.readonly || f.visible === false) {
            continue;
        }
        const type = String(f.type || '').toLowerCase();
        if (type === 'checkbox' && !ONLY_YOU.test(norm(`${f.label || ''} ${f.nearby || ''}`))) {
            const item = listItemFor(f, vault);
            if (item) {
                if (!f.checked) {
                    plan.fills.push({ ...entry, kind: item.kind, checked: true, score: 2, why: `${item.item} is in your ${item.kind}` });
                }
                continue;
            }
        }
        let c = classify(f, { learned });
        // A split date whose "Birthday" label sits only on its first box: the next tiny box saying just "DD" is the
        // next part of the same date.
        if (!c.kind && /^dob_(day|month|year)$/.test(lastKind)) {
            const part = datePartHint(f);
            if (part && `dob_${part}` !== lastKind) {
                c = { ...c, kind: `dob_${part}`, score: 3, why: 'the next part of the date of birth' };
            }
        }
        lastKind = String(c.kind || '');
        // Address parts that follow a permanent address box ("Permanent address [box]", then "PIN code") are its parts
        // too, until a current address starts again or the form moves to another part.
        const k0 = String(c.kind || '');
        if (addressMode.on && f.section && f.section !== addressMode.section) {
            addressMode = { on: false };
        }
        const afterPermanent = addressMode.on;
        if (k0 === 'permanent_address' || k0.startsWith('permanent:')) {
            addressMode = { on: true, section: f.section };
        } else if (/^(address_full|address_line1)$/.test(k0)) {
            addressMode = { on: false };
        }
        if (c.sensitive) {
            plan.untouched.push({ ...entry, kind: c.kind, reason: 'Fyx never fills passwords, codes or card details' });
            continue;
        }
        if (type === 'checkbox' && ONLY_YOU.test(norm(`${f.label || ''} ${f.nearby || ''}`))) {
            plan.untouched.push({ ...entry, reason: 'only you tick this one' });
            continue;
        }
        if (alreadyAnswered(f)) {
            plan.untouched.push({ ...entry, kind: c.kind, reason: 'already has an answer' });
            continue;
        }

        let kind = c.kind;
        if (afterPermanent && /^(pincode|city|state|district|address_line2)$/.test(String(kind))) {
            kind = `permanent:${kind}`;
        }
        // "Occupation" typed in a box is the person's job title; as a list it is "Working professional / Student".
        const hasChoices = String(f.tag).toLowerCase() === 'select' || type === 'radio' || type === 'checkbox' || (Array.isArray(f.options) && f.options.length > 0);
        if (kind === 'occupation' && !hasChoices) {
            kind = 'current_title';
        }
        // A long question nothing recognises may still be one the person answered before.
        if (!kind || ANSWER_KINDS.has(kind)) {
            const earlier = label.length >= 8 && vault.answerFor(label);
            if (earlier && (type === 'textarea' || String(f.tag).toLowerCase() === 'textarea' || type === 'text' || !type)) {
                const shaped = shape(f, 'summary', earlier.answer);
                if (shaped) {
                    plan.fills.push({ ...entry, kind: kind || 'answer', ...shaped, score: earlier.score * 3, why: `your answer to "${earlier.question.slice(0, 50)}"` });
                    continue;
                }
            }
        }
        if (!kind) {
            plan.ask.push({ ...entry, required: !!f.required, reason: c.maybe ? `could be your ${c.maybe.join(' or your ').replace(/_/g, ' ')}` : 'Fyx is not sure what it asks' });
            continue;
        }
        if (c.score < FLOOR) {
            plan.ask.push({ ...entry, kind, required: !!f.required, reason: 'Fyx is not sure what it asks' });
            continue;
        }
        if (c.file) {
            const pick = pickDoc(vault.docs(kind), `${context} ${label}`);
            if (!pick) {
                plan.ask.push({ ...entry, kind, required: !!f.required, reason: `no ${kind.replace(/_file$/, '').replace(/_/g, ' ')} saved yet` });
            } else if (c.private && !allowPrivate) {
                plan.privateAsk.push({ ...entry, kind, file: pick.doc.path });
            } else {
                const why = pick.hits.length ? `your ${pick.doc.name} (fits "${pick.hits.slice(0, 3).join(', ')}")` : `your ${pick.doc.name}`;
                plan.fills.push({ ...entry, kind, file: pick.doc.path, score: c.score, why });
            }
            continue;
        }
        if (c.private && !allowPrivate) {
            if (vault.has(kind)) {
                plan.privateAsk.push({ ...entry, kind });
            } else {
                plan.ask.push({ ...entry, kind, required: !!f.required, reason: `Fyx does not keep your ${kind} unless you give it` });
            }
            continue;
        }
        const raw = vault.get(kind);
        if (raw === undefined) {
            plan.ask.push({ ...entry, kind, required: !!f.required, reason: `Fyx does not know your ${kind.replace(/^permanent:/, 'permanent ').replace(/_/g, ' ')} yet` });
            continue;
        }
        const base = kind.replace(/^permanent:/, '');
        const shaped = shape(f, base, raw);
        if (!shaped) {
            plan.ask.push({ ...entry, kind, required: !!f.required, reason: `your ${base.replace(/_/g, ' ')} does not fit this box as it is` });
            continue;
        }
        // The same detail twice in one form is fine (email and confirm email); two different boxes claiming to be the
        // person's one phone number is a sign one of them is someone else's: the weaker one is left.
        const before = filledKinds.get(kind);
        if (before && !/^(email|email_confirm|phone_confirm)$/.test(kind) && !KINDS[base]?.file) {
            const earlier = plan.fills.find((x) => x.id === before.id);
            // Equal is not enough either when the box says it is a second choice: "Choice 2" wants a different city.
            if (earlier && (c.score < before.score || (c.score === before.score && SECOND.test(norm(`${label} ${f.name || ''} ${f.idAttr || ''}`))))) {
                plan.ask.push({ ...entry, kind, required: !!f.required, reason: `another box already took your ${base.replace(/_/g, ' ')}` });
                continue;
            }
        }
        filledKinds.set(kind, { id: f.id, score: c.score });
        plan.fills.push({ ...entry, kind, ...shaped, score: c.score, why: c.why });
    }
    plan.counts = { filled: plan.fills.length, ask: plan.ask.length, untouched: plan.untouched.length, privateAsk: plan.privateAsk.length, requiredMissing: plan.ask.filter((a) => a.required).length };
    return plan;
}

/** The plan in one line for Fyx's one surface: "Fill 14 of 17 boxes? 3 are yours to type: PAN, Why us, Notice period." */
function planLine(plan) {
    const { filled, ask, requiredMissing } = plan.counts;
    if (!filled) {
        return ask ? `Nothing here Fyx knows yet. Fill it once and Fyx will remember for next time.` : 'Nothing to fill here.';
    }
    const total = filled + ask;
    const yours = plan.ask.slice(0, 3).map((a) => a.label.replace(/\s*\*$/, '').slice(0, 24)).filter(Boolean);
    const rest = ask ? ` ${ask === 1 ? '1 is' : `${ask} are`} yours to type${requiredMissing ? ` (${requiredMissing} needed)` : ''}: ${yours.join(', ')}${ask > 3 ? '…' : ''}.` : '';
    return `Fill ${filled} of ${total} boxes?${rest}`;
}

module.exports = { planFill, planLine, pickDoc, alreadyAnswered, FLOOR, ONLY_YOU };
