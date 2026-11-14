'use strict';

/**
 * What matters in the mail, worked out on this computer with no AI, so what a mail says still goes nowhere: what kind of
 * thing it is about, when that is, how much it matters now, and any login details and links it holds. A "tomorrow" is
 * counted from the day the mail was sent, not from today.
 */

const DAY = 24 * 60 * 60 * 1000;
const IMPORTANT_FROM = 40;

const KINDS = [
    { kind: 'exam', label: 'Exam', base: 70, re: /\b(?:exams?|examination|assessments?|aptitude test|online test|mock test|proctored|graded quiz|quiz (?:on|is|will)|viva|mid-?terms?|sessional (?:exam|test)s?|hall ticket|admit card)\b/i },
    { kind: 'interview', label: 'Interview', base: 70, re: /\b(?:interviews?|hiring round|coding round)\b/i },
    { kind: 'placement', label: 'Placement', base: 65, re: /\b(?:placements?\s+(?:drive|cell|test|registration|process|office|updates?|opportunit(?:y|ies))\b|placements?\s*[:\-–]|campus\s+(?:drive|hiring|recruitment|placements?)\b|recruitment drive\b|hiring drive\b|off-?campus\b|walk-?in (?:drive|interview)\b|job fair\b|shortlisted\b|offer letter\b|career guidance\b|career services\b|training (?:and|&) placement\b|20\d\d\s*(?:batch|passing)\b|internship (?:drive|opportunit|registration)|capture the flag\b)/i },
    { kind: 'deadline', label: 'Deadline', base: 55, re: /\b(?:deadlines?|due (?:date|on|by|today|tomorrow)|last da(?:te|y)|submit by|expires? (?:on|today|tomorrow)|renew by|(?:apply|register) (?:by|before)|registrations? (?:closes?|ends?)|closes? on|(?:open|available|active|live|valid) (?:till|until|upto|up to))\b/i },
    { kind: 'bill', label: 'Bill', base: 50, re: /\b(?:invoice|bill (?:is )?due|payment (?:is )?due|overdue|emi|outstanding balance)\b/i },
    { kind: 'security', label: 'Security', base: 50, re: /\b(?:security alert|new sign-?in|suspicious|password (?:was )?changed|verification code|one[- ]time password|otp)\b/i },
    { kind: 'meeting', label: 'Meeting', base: 45, re: /\b(?:meeting|webinar|lecture|seminar|workshop|orientation|induction|appointment|calendar invite|invitation:)\b/i },
    { kind: 'holiday', label: 'Holiday', base: 40, re: /\b(?:holidays?|no classes|(?:office|college|school|campus)(?: is| will be)? closed|vacation)\b/i },
    { kind: 'delivery', label: 'Delivery', base: 15, re: /\b(?:out for delivery|delivered|shipped|arriving)\b/i },
];

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';

const startOfDay = (ms) => {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
};
const addDays = (ms, n) => {
    const d = new Date(ms);
    d.setDate(d.getDate() + n);
    return d.getTime();
};
const monthIndex = (name) => MONTHS.indexOf(name.slice(0, 3).toLowerCase());

/** Every date the text mentions, each with where it is and the day it means. */
function datesIn(text, sentAt) {
    const sent = startOfDay(sentAt);
    const out = [];
    const add = (index, length, day) => {
        if (Number.isFinite(day)) {
            out.push({ index, end: index + length, day });
        }
    };
    const each = (re, fn) => {
        for (const m of text.matchAll(re)) {
            fn(m);
        }
    };
    each(/\bday after tomorrow\b/gi, (m) => add(m.index, m[0].length, addDays(sent, 2)));
    each(/\b(?:today|tonight)\b/gi, (m) => add(m.index, m[0].length, sent));
    each(/(?<!after )\btomorrow\b/gi, (m) => add(m.index, m[0].length, addDays(sent, 1)));
    each(new RegExp(`\\b(?:(?:this|next|on|coming)\\s+)?(${WEEKDAYS.join('|')})\\b`, 'gi'), (m) => {
        const wanted = WEEKDAYS.indexOf(m[1].toLowerCase());
        const from = new Date(sent).getDay();
        const ahead = (wanted - from + 7) % 7 || 7;
        add(m.index, m[0].length, addDays(sent, /^next\b/i.test(m[0]) && ahead < 7 ? ahead + 7 : ahead));
    });
    const year = (written) => {
        if (!written) {
            return undefined;
        }
        const n = Number(written);
        return n < 100 ? 2000 + n : n;
    };
    const dated = (day, month, written) => {
        if (day < 1 || day > 31 || month < 0 || month > 11) {
            return NaN;
        }
        let y = year(written) ?? new Date(sent).getFullYear();
        let at = new Date(y, month, day).getTime();
        // No year given and it is long past: it means next year.
        if (!written && at < sent - 60 * DAY) {
            y += 1;
            at = new Date(y, month, day).getTime();
        }
        return at;
    };
    each(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b(?:[,\\s]+(\\d{4}))?`, 'gi'), (m) => add(m.index, m[0].length, dated(Number(m[1]), monthIndex(m[2]), m[3])));
    each(new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?`, 'gi'), (m) => add(m.index, m[0].length, dated(Number(m[2]), monthIndex(m[1]), m[3])));
    each(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m) => add(m.index, m[0].length, dated(Number(m[3]), Number(m[2]) - 1, m[1])));
    each(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/g, (m) => add(m.index, m[0].length, dated(Number(m[1]), Number(m[2]) - 1, m[3])));
    return out;
}

/** Times of day the text mentions. */
function timesIn(text) {
    const out = [];
    for (const m of text.matchAll(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)(?![a-z])/gi)) {
        const hour = Number(m[1]);
        const pm = /^p/i.test(m[3]);
        if (hour >= 1 && hour <= 12) {
            out.push({ index: m.index, h: (hour % 12) + (pm ? 12 : 0), min: Number(m[2] || 0) });
        }
    }
    for (const m of text.matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b(?!\s*[ap]\.?m)/gi)) {
        out.push({ index: m.index, h: Number(m[1]), min: Number(m[2]) });
    }
    return out;
}

/** When the thing is: the date nearest what the mail is about, not yet well past if one can be had, with its time. */
function findWhen(text, focus, sentAt, now) {
    const dates = datesIn(text, sentAt);
    if (!dates.length) {
        return undefined;
    }
    const today = startOfDay(now);
    const distance = (d) => Math.abs(d.index - focus);
    const coming = dates.filter((d) => d.day >= today);
    const best = (coming.length ? coming : dates).sort((a, b) => distance(a) - distance(b))[0];
    const times = timesIn(text).map((t) => ({ ...t, far: Math.min(Math.abs(t.index - best.index), Math.abs(t.index - best.end)) })).filter((t) => t.far <= 90).sort((a, b) => a.far - b.far);
    const time = times[0];
    if (time) {
        const d = new Date(best.day);
        d.setHours(time.h, time.min, 0, 0);
        return { at: d.getTime(), hasTime: true };
    }
    return { at: best.day, hasTime: false };
}

/** "today at 3 PM", "tomorrow", "Friday", "5 Nov". */
function whenText(when, now) {
    if (!when) {
        return '';
    }
    const days = Math.round((startOfDay(when.at) - startOfDay(now)) / DAY);
    const date = new Date(when.at);
    const clock = when.hasTime ? ` at ${date.toLocaleTimeString('en-US', { hour: 'numeric', ...(date.getMinutes() ? { minute: '2-digit' } : {}) })}` : '';
    if (days === 0) {
        return `today${clock}`;
    }
    if (days === 1) {
        return `tomorrow${clock}`;
    }
    if (days > 1 && days < 7) {
        return `${date.toLocaleDateString('en-US', { weekday: 'long' })}${clock}`;
    }
    return `${date.getDate()} ${date.toLocaleDateString('en-US', { month: 'short' })}${clock}`;
}

const PROMO = /\b(?:unsubscribe|flat \d+|limited time|deal of the day|sale ends|newsletter|view (?:this email )?in (?:your )?browser)\b|\d+\s?% off\b/i;
// Selling something. Whatever else such a mail mentions, an exam or a date, it is an advert.
const SELLING = /\b(?:flat \d+|limited time|deal of the day|sale ends|discount|coupon|buy now|free trial)\b|\d+\s?% off\b/i;
// What a group adds under every mail. Its "unsubscribe" says nothing about the mail.
const GROUP_FOOTER = /You received this message because[\s\S]*$|To unsubscribe from this group[\s\S]*$/i;
// A college's fest or a club's night is news, not something the person has to do.
const JUST_NEWS = /\b(?:fest|cultural|carnival|club|movie|film|screening|celebrat\w+|contest|lights,? camera|fun|happy (?:birthday|diwali|new year|holi|independence)|wishes|greetings on|tickets? (?:are|now) (?:on sale|available)|come join us|talent show)\b/i;
// Words that write to this person, rather than to everyone.
const TO_YOU = /\b(?:your (?:application|exam|test|interview|account|payment|fee|registration|login|result|offer|slot)|you have been|you are (?:required|shortlisted|selected|invited)|you must|you need to|please (?:register|submit|complete|confirm|attend|fill|pay|respond|reply)|kindly (?:register|submit|complete|confirm|attend|fill|pay|respond|reply)|eligible students?|all students?|students? (?:are|must|should))\b/i;
// Already done: a paid invoice, a receipt, an order placed. Nothing left for the person to do (14 Nov: a "your invoice"
// receipt was said as a bill to pay).
const SETTLED = /\b(?:paid|payment (?:received|successful|confirmed|complete)|receipt|thank you for your (?:payment|order|purchase)|order (?:confirmed|placed)|auto-?debit(?:ed)? successful(?:ly)?|has been (?:paid|debited|credited))\b/i;
// Something to read about a kind, not the thing itself: "Interview tips", "10 exam questions", "How to crack placements".
const ABOUT_IT = /\b(?:tips|tricks|guide|how to|top \d+|\d+\s+(?:\w+\s+){0,2}(?:ways|questions|things|mistakes)|(?:interview|exam|placement|aptitude) (?:questions|prep)|questions? (?:and|&) answers|prep(?:aration)? (?:kit|course|plan|series)|course|blog|article|podcast|episode|digest|roundup|weekly|newsletter|crack(?:ing)?|masterclass|free webinar)\b/i;
/** Below this a mail is Regular; between this and important, Fyx is not sure and asks once. */
const UNSURE_FROM = 22;
const AUTOMATED = /(?:no-?reply|newsletter|marketing|mailer|notifications?|updates?|promo|offers?)@/i;
// "IMP:", "Urgent -", "Action required": whoever sent it says it matters, in the subject.
const MARKED = /^(?:\s*(?:re|fwd?)\s*:)*\s*[[(*]*(?:imp|important|urgent|attention)[\])*]*\s*[:!\-–|]|\b(?:action required|immediate action|urgent)\b/i;

/** Login details and links a mail holds. Only read when the person opens it; kept nowhere. */
function findDetails(text) {
    const body = String(text || '');
    const after = /\s*(?:is|are|:|-|–|=)+\s*/;
    const tidy = (value) => value?.replace(/[.,:;]+$/, '');
    const named = (names) => tidy(new RegExp(`\\b(?:${names})\\b${after.source}([^\\s,;<>]{2,80})`, 'i').exec(body)?.[1]);
    // In a table the value follows with nothing between: it has to look like one.
    const plain = (names) => tidy(new RegExp(`\\b(?:${names})\\b\\s+([^\\s,;<>]*[\\d@#$!%^&*][^\\s,;<>]*)`, 'i').exec(body)?.[1]);
    const ID = 'user\\s*name|user\\s*id|login\\s*id|login|candidate\\s*id|student\\s*id|registration\\s*(?:no|number|id)|roll\\s*(?:no|number)|email\\s*id|id';
    const PASS = 'pass\\s*word|pass\\s*code|pass\\s*key|access\\s*code|pwd|pass|pin';
    const links = [...new Set([...body.matchAll(/https?:\/\/[^\s<>"')\]]+/gi)].map((m) => m[0].replace(/[.,;:!?]+$/, '')))];
    // Not the whole address, or "example.com" would count as an exam.
    const useful = (url) => (/assess|\bexam|\btest|login|sign-?in|portal|meet|zoom|join/i.test(url.replace(/^https?:\/\/[^/]*?([^/.]+\.[^/.]+)(?=\/|$)/i, '')) ? 0 : 1);
    return {
        id: named(ID) ?? plain(ID),
        password: named(PASS) ?? plain(PASS),
        links: links.filter((url) => !/unsubscribe|preferences|optout/i.test(url)).sort((a, b) => useful(a) - useful(b)).slice(0, 3),
    };
}

/**
 * How much a mail matters now, and what to say about it. It depends on the time, so it is worked out again as the day
 * goes on: an exam this morning is on top until it is over, and then it goes.
 *
 * What is said must be true, so a word alone is never enough: an advert may say "exam", a newsletter may mention an
 * interview, and a club may run a quiz. taught is what the person said about this sender, and it wins.
 */
function senseMail(mail, now = Date.now(), taught = 0) {
    const subject = String(mail.subject || '');
    const text = String(mail.text ?? mail.snippet ?? '').replace(GROUP_FOOTER, '').slice(0, 4000);
    const all = `${subject}\n${text}`;
    const sentAt = mail.at || now;

    // Who is writing, and to whom.
    const person = !AUTOMATED.test(mail.address || '');
    const promo = !!mail.bulk || mail.tab === 'promotions' || (!mail.group && PROMO.test(all));
    const selling = mail.tab === 'promotions' || (!mail.group && SELLING.test(all));
    const news = JUST_NEWS.test(subject);
    const toYou = TO_YOU.test(all);
    const marked = !promo && MARKED.test(subject);

    // What it is about.
    const inSubject = KINDS.find((k) => k.re.test(subject));
    const named = inSubject || KINDS.find((k) => k.re.test(text));
    const focus = named ? Math.max(0, all.search(named.re)) : 0;
    const dated = findWhen(all, focus, sentAt, now);
    const daysTo = (w) => (w ? Math.round((startOfDay(w.at) - startOfDay(now)) / DAY) : undefined);
    const passed = (w) => !!w && (w.hasTime ? w.at < now - 3 * 60 * 60 * 1000 : daysTo(w) < 0);
    // Someone asks them to do something by a date, in words no kind knows: that still needs them.
    const asked = !named && !marked && person && !promo && !JUST_NEWS.test(all) && toYou && !!dated && !passed(dated);
    const flagged = !named && !marked && !promo && person && mail.important && mail.unread;
    const found = named || (marked && { kind: 'important', label: 'Important', base: 45 }) || (asked && { kind: 'important', label: 'Needs you', base: 35 }) || (flagged && { kind: 'important', label: 'Important', base: 10 }) || undefined;
    const when = found ? dated : undefined;
    const days = daysTo(when);
    const over = passed(when);

    let score = found ? found.base : 0;
    const why = [];
    if (marked && named) {
        score += 15;
        why.push('marked important');
    }
    // A mention somewhere in the text, not asked of them, is not the point of the mail.
    if (named && !inSubject && !TO_YOU.test(text)) {
        score -= when ? 25 : 45;
    }
    if (toYou) {
        score += 5;
    }
    if (news || (JUST_NEWS.test(text) && !inSubject && !marked)) {
        score -= 40;
    }
    if (over) {
        score -= 80;
    } else if (days === 0) {
        score += 40;
    } else if (days === 1) {
        score += 25;
    } else if (days !== undefined && days <= 7) {
        score += 10;
    }
    const age = now - sentAt;
    if (found && !when && age > 3 * DAY) {
        score -= 40;
    }
    // A code is only worth anything for a few minutes.
    if (found?.kind === 'security' && age > 30 * 60 * 1000) {
        score -= 40;
    }
    if (mail.unread) {
        score += 15;
        why.push('unread');
    }
    if (mail.important) {
        score += 20;
        why.push('Gmail marks it important');
    }
    if (promo) {
        score -= found && found.kind !== 'delivery' ? 15 : 50;
    } else if (person && found) {
        score += 5;
    }
    if (mail.tab === 'social' || mail.tab === 'promotions') {
        score -= 40;
    }
    if (selling) {
        score -= 100;
    }
    // A receipt is about something done; only a bill still to pay is a bill.
    if (found?.kind === 'bill' && SETTLED.test(all) && !/\b(?:overdue|due (?:on|by|today|tomorrow)|outstanding)\b/i.test(all)) {
        score -= 60;
    }
    // Reading about exams or interviews is not having one, unless the mail asks them to do something by a date.
    const aboutIt = !!named && ABOUT_IT.test(subject) && !marked && !(dated && !passed(dated) && TO_YOU.test(text));
    if (aboutIt) {
        score -= 70;
    }
    // Sent to a list: a code or a bill is still theirs, a talk or a day off is for everybody.
    if (mail.bulk && (!inSubject || !['exam', 'interview', 'deadline', 'bill', 'security'].includes(found?.kind))) {
        score -= 40;
    }
    // A parcel matters on the day it comes, and hardly before.
    if (found?.kind === 'delivery') {
        score = Math.min(score, days === 0 ? 45 : 30);
    }
    // What the person said. About this sender and this topic, it decides; about the sender only, it leans (see mailTeach).
    const sure = Math.abs(taught) >= 1;
    if (sure) {
        score = taught > 0 ? Math.max(score, 50) + 15 : Math.min(score, 39) - 40;
    } else if (taught) {
        score += taught > 0 ? 25 : -30;
    }

    const important = score >= IMPORTANT_FROM;
    // Not important by the rules, but close, and not an advert: rather than guess, Fyx asks once (the owner, 14 Nov: a
    // missed important mail costs more than a question).
    const unsure = !important && !sure && !selling && !over && !aboutIt && found?.kind !== 'delivery' && score >= UNSURE_FROM && (!!found || (person && !promo));
    // Nothing is claimed about a mail that does not matter: an advert's "exam today" is not said at all.
    const label = important ? found?.label || 'Important' : '';
    const spoken = whenText(when, now);
    const details = found && ['exam', 'interview', 'placement', 'meeting', 'important'].includes(found.kind) ? findDetails(text) : { links: [] };
    const hasLogin = !!(details.id || details.password);
    const headline = label ? (spoken && !over ? `${label} ${spoken}` : label) : '';
    return { kind: important ? found?.kind || 'important' : 'other', label, score, urgent: score >= 60, important, unsure, taught, timed: !!when?.hasTime && !over, headline, when: over ? 'over' : important ? spoken : '', at: when?.at || 0, hasLogin, why };
}

/** The mails worth showing, most pressing first. */
function rankMails(mails, now = Date.now(), taught = () => 0) {
    return (mails || [])
        .map((mail) => ({ mail, sense: senseMail(mail, now, taught(mail)) }))
        .filter((m) => m.sense.important)
        .sort((a, b) => b.sense.score - a.sense.score || (b.mail.at || 0) - (a.mail.at || 0));
}

const NOT_THE_POINT = /^[*_\s]*(?:dear|hi|hello|hey|greetings|respected|good (?:morning|afternoon|evening)|regards|thanks|thank you|sincerely|best|warm|yours|sent from|from:|to:|subject:|date:|on .* wrote:)\b|unsubscribe|do not reply|no-?reply|confidential|disclaimer|click here|in (?:your )?browser|all rights reserved|copyright|privacy policy/i;
const ASKS_FOR = /\b(?:register|apply|submit|attend|join|complete|fill|pay|confirm|report|carry|bring|upload|reply|respond|must|required|mandatory|kindly|please|last da(?:te|y)|deadline|till|until|before)\b/i;
const POINT_LENGTH = 170;
// A letterhead: "CAREER GUIDANCE CENTER, VISAKHAPATNAM".
const shouted = (line) => (line.match(/[A-Z]/g) || []).length > (line.match(/[a-z]/g) || []).length;

/**
 * The one sentence of a mail that says what it wants: what it is about, when, and what to do. Worked out here, by rules,
 * so what a mail says still goes nowhere. It can be read aloud, so a line with a login or a code in it is never the one.
 */
function mainPoint(mail, now = Date.now()) {
    const text = String(mail.text ?? mail.snippet ?? '').replace(GROUP_FOOTER, '').slice(0, 4000);
    const subject = String(mail.subject || '').trim().toLowerCase();
    const sense = senseMail(mail, now);
    const kind = KINDS.find((k) => k.kind === sense.kind);
    const { id, password } = findDetails(text);
    const secret = (line) => (password && line.includes(password)) || (id && line.includes(id)) || /\b(?:pass\s*(?:word|code|key)|pwd|otp|login|user\s*name)\b/i.test(line) || (sense.kind === 'security' && /\b\d{4,8}\b/.test(line));
    const lines = text
        .split(/(?<=[.!?])\s+|\s*\n+\s*/)
        .map((line) => line.replace(/[*_]{1,3}/g, '').replace(/\s+/g, ' ').trim())
        .filter((line) => line.length >= 12 && !NOT_THE_POINT.test(line) && !/^\S*https?:\/\/\S*$/i.test(line) && line.toLowerCase() !== subject && !secret(line) && !shouted(line));
    let best = '';
    let top = -Infinity;
    lines.forEach((line, i) => {
        const score = (kind?.re.test(line) ? 3 : 0) + (datesIn(line, mail.at || now).length || timesIn(line).length ? 2 : 0) + (ASKS_FOR.test(line) ? 2 : 0) - Math.min(i, 6) * 0.25;
        if (score > top) {
            best = line;
            top = score;
        }
    });
    return best.length > POINT_LENGTH ? `${best.slice(0, POINT_LENGTH).replace(/\s+\S*$/, '')}…` : best;
}

/**
 * The answer to "any new mail?": how many came today, and the one that matters, in a sentence or two. The mail it is
 * about is given with it, so "read more" can open that one.
 */
function mailBrief(mails, now = Date.now(), taught = () => 0) {
    const all = mails || [];
    const today = startOfDay(now);
    const fresh = all.filter((m) => m.unread && startOfDay(m.at || 0) === today).sort((a, b) => (b.at || 0) - (a.at || 0));
    const ranked = rankMails(all, now, taught);
    const isImportant = new Set(ranked.map((r) => r.mail));
    const important = fresh.filter((m) => isImportant.has(m)).length;
    const regular = fresh.length - important;
    const count = !fresh.length
        ? 'Nothing new today'
        : `${[important ? `${important} important` : '', regular ? `${regular} regular` : ''].filter(Boolean).join(' and ')} new today`;
    const item = ({ mail, sense }) => {
        const what = sense.when && sense.when !== 'over' ? sense.headline : `${aboutOf(mail)}`;
        return { uid: mail.uid, from: nameOf(mail), subject: mail.subject, what: what.replace(/[.!?…:;,]+$/, ''), label: sense.label, when: sense.when, urgent: sense.urgent, hasLogin: sense.hasLogin };
    };
    const pick = ranked[0];
    if (!pick) {
        // Nothing to act on, and it says so; it never lifts an ordinary mail up to fill the silence.
        const latest = fresh[0];
        const say = latest ? `${count}, nothing that needs you. The latest is from ${nameOf(latest)}: ${/[.!?…]$/.test(aboutOf(latest)) ? aboutOf(latest) : `${aboutOf(latest)}.`}` : `${count}, and nothing waiting on you.`;
        return { say, uid: latest?.uid || 0, count: fresh.length, important: 0, regular, more: 0, items: [], point: latest ? mainPoint(latest, now) : '' };
    }
    const first = item(pick);
    const say = `${count}. ${fresh.includes(pick.mail) ? 'First' : 'Still waiting on you'}: ${first.what}, from ${first.from}.`;
    return { say, uid: pick.mail.uid, count: fresh.length, important, regular, more: Math.max(0, ranked.length - 1), items: ranked.slice(0, 3).map(item), from: first.from, subject: pick.mail.subject, label: pick.sense.label, when: pick.sense.when, urgent: pick.sense.urgent, hasLogin: pick.sense.hasLogin, point: mainPoint(pick.mail, now) };
}

/** A name to say: "'CGC Office' via 2027 batch" is the CGC Office. */
const nameOf = (mail) => String(mail.from || 'someone').replace(/\s+via\s+.*$/i, '').replace(/^['"‘“]+|['"’”]+$/g, '').trim() || 'someone';

/** What a mail is about, said aloud: "Fwd: IMP:" is noise. */
const aboutOf = (mail) => String(mail.subject || '').replace(/^(?:\s*(?:re|fwd?)\s*:)*\s*(?:[[(*]*(?:imp|important|urgent|attention)[\])*]*\s*[:!\-–|]\s*)?/i, '').trim() || 'no subject';

/**
 * The brief at the top of an opened mail. Every line is the mail's own words or a date read from them; nothing is made
 * up, so it can be short without being wrong.
 */
function mailFacts(mail, now = Date.now(), taught = 0) {
    const sense = senseMail(mail, now, taught);
    const text = String(mail.text ?? '').replace(GROUP_FOOTER, '');
    const { links } = findDetails(text);
    // When it is, for "Remind me" and "Add to Calendar": only a date read from the mail, and only one still to come.
    const coming = sense.at && sense.when !== 'over' ? { at: sense.at, timed: sense.timed } : { at: 0, timed: false };
    return { tier: sense.important ? 'important' : 'regular', kind: sense.kind, label: sense.label, when: sense.when && sense.when !== 'over' ? sense.when : '', over: sense.when === 'over', point: mainPoint(mail, now), link: links[0] || '', taught, ...coming };
}

module.exports = { IMPORTANT_FROM, UNSURE_FROM, aboutOf, senseMail, rankMails, findDetails, whenText, datesIn, timesIn, mainPoint, mailBrief, mailFacts, nameOf };
