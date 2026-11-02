'use strict';

/**
 * What matters in the mail, worked out on this computer with no AI, so what a mail says still goes nowhere: what kind of
 * thing it is about, when that is, how much it matters now, and any login details and links it holds. A "tomorrow" is
 * counted from the day the mail was sent, not from today.
 */

const DAY = 24 * 60 * 60 * 1000;

const KINDS = [
    { kind: 'exam', label: 'Exam', base: 70, re: /\b(?:exams?|examination|assessments?|aptitude test|online test|mock test|proctored|quiz|viva|mid-?terms?)\b/i },
    { kind: 'interview', label: 'Interview', base: 70, re: /\b(?:interviews?|hiring round|coding round)\b/i },
    { kind: 'deadline', label: 'Deadline', base: 55, re: /\b(?:deadlines?|due (?:date|on|by|today|tomorrow)|last date|submit by|expires? (?:on|today|tomorrow)|renew by)\b/i },
    { kind: 'bill', label: 'Bill', base: 50, re: /\b(?:invoice|bill (?:is )?due|payment (?:is )?due|overdue|emi|outstanding balance)\b/i },
    { kind: 'security', label: 'Security', base: 50, re: /\b(?:security alert|new sign-?in|suspicious|password (?:was )?changed|verification code|one[- ]time password|otp)\b/i },
    { kind: 'meeting', label: 'Meeting', base: 45, re: /\b(?:meeting|webinar|lecture|appointment|calendar invite|invitation:)\b/i },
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

const PROMO = /\b(?:unsubscribe|% off|flat \d+|limited time|deal of the day|sale ends|newsletter|view (?:this email )?in (?:your )?browser)\b/i;
const AUTOMATED = /(?:no-?reply|newsletter|marketing|mailer|notifications?|updates?|promo|offers?)@/i;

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
 */
function senseMail(mail, now = Date.now()) {
    const subject = String(mail.subject || '');
    const text = String(mail.text ?? mail.snippet ?? '').slice(0, 4000);
    const all = `${subject}\n${text}`;
    const found = KINDS.find((k) => k.re.test(subject)) || KINDS.find((k) => k.re.test(text));
    const focus = found ? Math.max(0, all.search(found.re)) : 0;
    const sentAt = mail.at || now;
    const when = found ? findWhen(all, focus, sentAt, now) : undefined;
    let score = found ? found.base : 0;
    const why = [];
    const days = when ? Math.round((startOfDay(when.at) - startOfDay(now)) / DAY) : undefined;
    const over = when && (when.hasTime ? when.at < now - 3 * 60 * 60 * 1000 : days < 0);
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
    const promo = !!mail.bulk || PROMO.test(all);
    if (promo) {
        score -= found && found.kind !== 'delivery' ? 15 : 50;
    } else if (!AUTOMATED.test(mail.address || '') && found) {
        score += 5;
    }
    const details = found && ['exam', 'interview', 'meeting'].includes(found.kind) ? findDetails(text) : { links: [] };
    const hasLogin = !!(details.id || details.password);
    const spoken = whenText(when, now);
    const headline = found ? (spoken && !over ? `${found.label} ${spoken}` : found.label) : '';
    return { kind: found?.kind || 'other', label: found?.label || '', score, urgent: score >= 60, headline, when: over ? 'over' : spoken, at: when?.at || 0, hasLogin, why };
}

/** The mails worth showing, most pressing first. */
function rankMails(mails, now = Date.now()) {
    return (mails || [])
        .map((mail) => ({ mail, sense: senseMail(mail, now) }))
        .filter((m) => m.sense.score >= 40)
        .sort((a, b) => b.sense.score - a.sense.score || (b.mail.at || 0) - (a.mail.at || 0));
}

module.exports = { senseMail, rankMails, findDetails, whenText, datesIn, timesIn };
