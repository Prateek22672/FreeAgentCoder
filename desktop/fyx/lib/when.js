'use strict';

/**
 * When something is, read from what a person in India writes, says or gets in a mail: "14-Dec-2026 at 11:00 AM",
 * "1100 hrs", "15/12", "18th-20th December", "call Rahul at 4:30", "kal subah 9 baje", "every day at 9pm".
 *
 * chrono-node (MIT) reads the English. What it does not know is added here: a date is always day first ("05/01/2027" is
 * 5 January); "Dec 14" is a day, not the year 2014; "1100 hrs"; "18 to 20 Dec"; "by EOD"; Hinglish day and time words
 * (aaj, kal, parso, subah, dopahar, shaam, raat, baje, saade); and what a time said with no am or pm means in a day.
 * Everything is local time, which for the people Fyx is made for is India time. Nothing leaves the computer and no model
 * is asked.
 */

const chrono = require('chrono-node');

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

const startOfDay = (ms) => new Date(ms).setHours(0, 0, 0, 0);
const addDays = (ms, n) => {
    const d = new Date(ms);
    d.setDate(d.getDate() + n);
    return d.getTime();
};
const atClock = (day, h, min) => {
    const d = new Date(day);
    d.setHours(h, min, 0, 0);
    return d.getTime();
};

/** A part of the day said instead of a time, and the hour it means when no time is given. */
const PARTS = [
    { part: 'morning', hour: 9, re: /\b(?:morning|subah|subha|savere|sawere|savera)\b/i },
    { part: 'afternoon', hour: 14, re: /\b(?:afternoon|dopahar|dopahr|dophar|dopehar)\b/i },
    { part: 'evening', hour: 18, re: /\b(?:evening|shaam|sham)\b/i },
    { part: 'night', hour: 20, re: /\b(?:night|tonight|raat)\b/i },
];
const partOf = (text) => PARTS.find((p) => p.re.test(text))?.part || '';
const partHour = (part) => PARTS.find((p) => p.part === part)?.hour;

const MONTH_NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const HINDI_DAYS = { ravivar: 0, raviwar: 0, itvaar: 0, itwar: 0, somvar: 1, somwar: 1, mangalvar: 2, mangalwar: 2, budhvar: 3, budhwar: 3, guruvar: 4, guruwar: 4, brihaspativar: 4, shukravar: 5, shukrawar: 5, shanivar: 6, shaniwar: 6 };
const HINDI_DAY = `(${Object.keys(HINDI_DAYS).join('|')})`;
/** A weekday written out in full: "Sat" in a mail is too often something else to be a day. */
const FULL_WEEKDAY = new RegExp(`\\b(?:${WEEKDAYS.join('|')}|${Object.keys(HINDI_DAYS).join('|')})\\b`, 'i');
const B = '(?<![\\p{L}\\p{N}])';
const E = '(?![\\p{L}\\p{N}])';
const ORD = '(?:st|nd|rd|th)?';
const monthOf = (name) => MONTH_NAMES.indexOf(name.slice(0, 3).toLowerCase()) + 1;
// 2024 is a leap year, so 29 Feb with no year is let through.
const validDay = (year, month, day) => {
    const d = new Date(year ?? 2024, month - 1, day);
    return month >= 1 && d.getMonth() === month - 1 && d.getDate() === day;
};
const ymd = (ms) => {
    const d = new Date(ms);
    return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
};
const refOf = (context) => (context.reference?.instant || context.refDate).getTime();

/** A chrono parser from a pattern. A match that starts inside a word ("akal") is not one. */
function rule(source, extract) {
    const re = new RegExp(source, 'iu');
    return {
        pattern: () => re,
        extract: (context, match) => (match.index > 0 && /[\p{L}\p{N}]/u.test(context.text[match.index - 1]) ? null : extract(context, match)),
    };
}

/** "Dec 14", "Sun Dec 13", "December 14th, 2026": a day of the month. chrono's day-first reading takes "Dec 14" as 2014. */
const MONTH_DAY = rule(`${B}(?:(?:sun|mon|tues?|wed|thu(?:rs?)?|fri|sat)[a-z]*\\.?,?\\s+)?${MONTH}\\.?\\s+(\\d{1,2})(?!\\d)${ORD}(?![:.]\\d)(?:,?\\s+(\\d{4})(?!\\d))?${E}`, (context, m) => {
    const month = monthOf(m[1]);
    const day = Number(m[2]);
    const year = m[3] ? Number(m[3]) : undefined;
    return validDay(year, month, day) ? { day, month, ...(year ? { year } : {}) } : null;
});

/** "18th-20th December", "from 18 to 20 Dec", "18 se 20 Dec": it starts on the first day, and the end is kept. */
const DAY_RANGE = rule(`${B}(?:(?:from|between)\\s+)?(\\d{1,2})${ORD}\\s*(?:-|–|—|to|till|until|thru|through|and|se)\\s*(\\d{1,2})${ORD}\\s+(?:of\\s+)?${MONTH}\\.?(?:,?\\s+(\\d{4})(?!\\d))?${E}`, (context, m) => range(context, m, Number(m[1]), Number(m[2]), monthOf(m[3]), m[4]));
/** "Dec 18-20", "from December 18 to 20". */
const MONTH_RANGE = rule(`${B}(?:(?:from|between)\\s+)?${MONTH}\\.?\\s+(\\d{1,2})${ORD}\\s*(?:-|–|—|to|till|until|and)\\s*(\\d{1,2})${ORD}(?:,?\\s+(\\d{4})(?!\\d))?${E}`, (context, m) => range(context, m, Number(m[2]), Number(m[3]), monthOf(m[1]), m[4]));

function range(context, m, first, last, month, written) {
    const year = written ? { year: Number(written) } : {};
    if (!validDay(year.year, month, first) || !validDay(year.year, month, last) || last <= first) {
        return null;
    }
    return context.createParsingResult(m.index, m[0], { day: first, month, ...year }, { day: last, month, ...year });
}

/** "1100 hrs", "0930 hours", "11:00 hrs": a 24-hour time. chrono reads "1100 hrs" as 1100 hours from now. */
const HOURS_CLOCK = rule(`${B}(?:([01]\\d|2[0-3])[:.]?([0-5]\\d)|(\\d)[:.]([0-5]\\d))\\s*(?:hrs?|hours)\\.?${E}`, (context, m) => {
    const hour = Number(m[1] ?? m[3]);
    return { hour, minute: Number(m[2] ?? m[4]), meridiem: hour >= 12 ? 1 : 0 };
});

/** "by EOD", "end of day", "COB": six in the evening. */
const END_OF_DAY = rule(`${B}(?:e\\.?o\\.?d|end\\s+of\\s+(?:the\\s+)?day|c\\.?o\\.?b|close\\s+of\\s+business)${E}`, () => ({ hour: 18, minute: 0, meridiem: 1 }));

/** "12 noon", "midday", "midnight": chrono leaves the 12 of "12 noon" out. */
const NOON = rule(`${B}(?:12\\s*)?(?:noon|midday)${E}`, () => ({ hour: 12, minute: 0, meridiem: 1 }));
const MIDNIGHT = rule(`${B}(?:12\\s*)?midnight${E}`, () => ({ hour: 0, minute: 0, meridiem: 0 }));

/**
 * "aaj", "kal", "parso". Kal is tomorrow, or yesterday when what follows is in the past ("kal exam tha"). Not "the": it is
 * English far more often ("parso to submit the form" was read as the day before yesterday).
 */
const PAST = /\b(?:tha|thi|hua|hui|hue|huye|gaya|gayi|gaye|gya|gyi|kiya|kia|liya|diya|aaya|aayi|aya|ayi)\b/i;
const DAY_WORD = rule(`${B}(aaj|kal|parso|parson|parsoon)${E}`, (context, m) => {
    const word = m[1].toLowerCase();
    // "call Kal at 5": a name.
    if (m[1] === 'Kal' && /\b(?:call|meet|tell|ask|text|message|mail|email|with|to|and)\s+$/i.test(context.text.slice(0, m.index))) {
        return null;
    }
    const after = context.text.slice(m.index + m[0].length).split(/[.!?\n]/)[0].slice(0, 80);
    const past = word !== 'aaj' && PAST.test(after);
    const ahead = word === 'aaj' ? 0 : word === 'kal' ? 1 : 2;
    return ymd(addDays(startOfDay(refOf(context)), past ? -ahead : ahead));
});

/** chrono reads only "tomorrow" in "day after tomorrow". */
const DAY_AFTER = rule(`${B}(?:the\\s+)?day\\s+after\\s+tomorrow${E}`, (context) => ymd(addDays(startOfDay(refOf(context)), 2)));

/** "somvar", "agle shukravar ko". */
const HINDI_WEEKDAY = rule(`${B}(?:(?:agle|agla|is|next|this|coming)\\s+)?${HINDI_DAY}(?:\\s+ko)?${E}`, (context, m) => ({ weekday: HINDI_DAYS[m[1].toLowerCase()] }));

/** "shaam 7 baje", "subah saade 9 baje", "9:30 baje raat ko": the part of the day says morning or evening. */
const PART = '(subah|subha|savere|sawere|dopahar|dopahr|dophar|dopehar|shaam|sham|raat)';
const BAJE = rule(`${B}(?:${PART}\\s+(?:ko\\s+|ke\\s+|mein\\s+|me\\s+)?)?(?:(saade|sade|sawa|sava|paune|pone)\\s+)?(\\d{1,2})(?:[:.]([0-5]\\d))?\\s*(?:baje|bje|bajey|baj)(?:\\s+${PART})?(?:\\s+ko)?${E}`, (context, m) => {
    let hour = Number(m[3]);
    let minute = Number(m[4] || 0);
    const by = (m[2] || '').toLowerCase();
    if (/^sa?a?de$/.test(by)) {
        minute += 30;
    } else if (/^saw?v?a$/.test(by)) {
        minute += 15;
    } else if (by) {
        hour = hour === 1 ? 12 : hour - 1;
        minute += 45;
    }
    return hour <= 23 && minute <= 59 ? { hour, minute } : null;
});
const DEDH = rule(`${B}(dedh|derh|dhai|dhaai|adhai)\\s*(?:baje|bje)${E}`, (context, m) => ({ hour: /^de/i.test(m[1]) ? 1 : 2, minute: 30 }));
/** "kal subah", "shaam ko": a part of the day on its own. */
const PART_ALONE = rule(`${B}${PART}(?:\\s+(?:ko|mein|me))?${E}`, (context, m) => ({ hour: partHour(partOf(m[1])), minute: 0 }));

/** "30 minute baad", "do ghante mein": from now. */
const HINDI_NUMBERS = { ek: 1, do: 2, teen: 3, char: 4, chaar: 4, panch: 5, paanch: 5, das: 10, pandrah: 15, bees: 20, tees: 30, aadha: 0.5, aadhe: 0.5, aadhi: 0.5, dedh: 1.5, dhai: 2.5 };
const FROM_NOW = rule(`${B}(\\d{1,3}|ek|do|teen|chaa?r|paa?nch|das|pandrah|bees|tees|aadh[aei]|dedh|dhai)\\s*(min(?:ute)?s?|ghan?te|ghanta|ghanton|hours?|hrs?)\\s*(?:baad|mein|me|main|mai)${E}`, (context, m) => {
    const n = Number(m[1]) || HINDI_NUMBERS[m[1].toLowerCase()];
    const at = new Date(refOf(context) + n * (/^m/i.test(m[2]) ? MINUTE : HOUR));
    return { ...ymd(at.getTime()), hour: at.getHours(), minute: at.getMinutes(), meridiem: at.getHours() >= 12 ? 1 : 0 };
});

/** "9.30" said for a reminder. Only there: in a mail it is as often an amount or a CGPA. */
const NOT_A_TIME_BEFORE = /(?:rs|inr|₹|\$|usd|cgpa|gpa|sgpa|score|marks|rating|version|ver|v)\.?\s*:?\s*$/i;
const NOT_A_TIME_AFTER = /^\s*(?:%|kg|km|g\b|l\b|lakh|lac|cr|crore|cgpa|gpa|percent|rs|rupees|\.\d)/i;
const dotTime = (text, index, length) => !NOT_A_TIME_BEFORE.test(text.slice(Math.max(0, index - 12), index)) && !NOT_A_TIME_AFTER.test(text.slice(index + length));
const DOT_TIME = rule(`${B}(\\d{1,2})\\.([0-5]\\d)(?![\\d.])${E}`, (context, m) => (Number(m[1]) <= 23 && dotTime(context.text, m.index, m[0].length) ? { hour: Number(m[1]), minute: Number(m[2]) } : null));

const INDIAN = [MONTH_RANGE, DAY_RANGE, MONTH_DAY, HOURS_CLOCK, END_OF_DAY, NOON, MIDNIGHT, DAY_AFTER, DAY_WORD, HINDI_WEEKDAY, FROM_NOW, BAJE, DEDH, PART_ALONE];

/** Dates day first (en.GB), with the Indian forms in front so they win where both read the same words. */
function engine(extra) {
    const config = chrono.en.GB.clone();
    config.parsers.unshift(...INDIAN, ...extra);
    return config;
}
const READERS = { mail: engine([]), say: engine([DOT_TIME]) };

// chrono drops anything written like a plain number, "9.30" too. Said for a reminder, that is a time.
(() => {
    const refiners = READERS.say.refiners;
    const i = refiners.findIndex((r) => r?.constructor?.name === 'UnlikelyFormatFilter');
    if (i < 0) {
        return;
    }
    const inner = refiners[i];
    refiners[i] = {
        refine: (context, results) => {
            const kept = inner.refine(context, results);
            const times = results.filter((r) => !kept.includes(r) && /^\d{1,2}\.[0-5]\d$/.test(r.text) && r.start.isCertain('hour') && dotTime(context.text, r.index, r.text.length));
            return times.length ? [...kept, ...times].sort((a, b) => a.index - b.index) : kept;
        },
    };
})();

// The same mail is read again on every refresh: what chrono found is kept for a while.
const CACHE_SIZE = 600;
const cache = new Map();
function parsed(text, ref, mode) {
    const key = mode === 'say' ? '' : `${mode}|${ref}|${text}`;
    if (key && cache.has(key)) {
        return cache.get(key);
    }
    let found;
    try {
        found = READERS[mode === 'say' ? 'say' : 'mail'].parse(text, new Date(ref));
    } catch {
        found = [];
    }
    if (key) {
        cache.set(key, found);
        if (cache.size > CACHE_SIZE) {
            cache.delete(cache.keys().next().value);
        }
    }
    return found;
}

/**
 * Each place in the text that says a day or a time, with what it says: a calendar day, a weekday, a clock time, a part of
 * the day, an end day for a range, or an exact moment ("in 30 minutes"). mode 'say' is a person asking for a reminder;
 * 'mail' is a mail or a question about one, where only what plainly names a day or a time counts.
 */
function spansIn(text, ref, mode = 'mail') {
    const say = mode === 'say';
    const out = [];
    for (const r of parsed(String(text || ''), ref, mode)) {
        const s = r.start;
        const tags = typeof r.tags === 'function' ? r.tags() : new Set();
        const words = r.text;
        // "now", "2 days ago", "yesterday", "last Monday": nothing to remind about or to come.
        if (tags.has('casualReference/now') || tags.has('casualReference/yesterday') || /\b(?:ago|last|pichle|pichla)\b/i.test(words)) {
            continue;
        }
        const relative = tags.has('result/relativeDate') || tags.has('result/relativeDateAndTime');
        // In a mail "within 24 hours", "in 2 days" and "this week" are not when anything is.
        if (!say && relative) {
            continue;
        }
        const part = partOf(words);
        const hasDay = s.isCertain('day');
        const hasHour = s.isCertain('hour');
        const weekday = !hasDay && s.isCertain('weekday') && (say || FULL_WEEKDAY.test(words)) ? { day: s.get('weekday'), next: /\b(?:next|agle|agla)\b/i.test(words), self: /\b(?:this|is)\b/i.test(words) } : undefined;
        if (!hasDay && !weekday && !hasHour && !(say && part)) {
            continue;
        }
        let time;
        if (hasHour) {
            const h = s.get('hour');
            // Said with am or pm, or written as a 24-hour time: "17:40", "06:15", "1100 hrs".
            const sure = s.isCertain('meridiem') || h === 0 || h > 12 || /(?:^|[^\d])0\d[:.]\d\d|\bh(?:ou)?rs?\b/i.test(words);
            time = { h, min: s.get('minute') || 0, sure };
        }
        const day = (c) => ({ y: c.get('year'), m: c.get('month') - 1, d: c.get('day'), yearSure: c.isCertain('year') });
        out.push({
            index: r.index,
            end: r.index + words.length,
            words,
            date: hasDay ? day(s) : undefined,
            until: r.end && r.end.isCertain('day') ? day(r.end) : undefined,
            weekday,
            time,
            part,
            exact: say && relative && hasHour ? s.date().getTime() : undefined,
        });
    }
    return out;
}

/**
 * The day a date with no year means. Said for a reminder, the next such day ("15/12" said on the 16th is next year). In a
 * mail, the one nearest when it was sent, so a January mail's "20 Dec" is the December just gone.
 */
function dayOf(date, ref, mode) {
    if (date.yearSure) {
        return new Date(date.y, date.m, date.d).getTime();
    }
    const today = startOfDay(ref);
    const year = new Date(ref).getFullYear();
    const at = (y) => new Date(y, date.m, date.d).getTime();
    if (mode === 'say') {
        return at(year) < today ? at(year + 1) : at(year);
    }
    const DAY = 24 * HOUR;
    if (at(year) < today - 60 * DAY) {
        return at(year + 1);
    }
    return at(year) > today + 300 * DAY ? at(year - 1) : at(year);
}

/**
 * A weekday's date. "Friday" is the coming one, a week away when it is today; "this Friday" on a Friday is today; "next
 * Monday" is the Monday of next week, weeks starting on Monday ("next Monday" on a Saturday is in two days).
 */
function weekdayOf(weekday, ref) {
    const today = startOfDay(ref);
    const from = new Date(ref).getDay();
    if (weekday.next) {
        return addDays(today, 7 - ((from + 6) % 7) + ((weekday.day + 6) % 7));
    }
    const ahead = (weekday.day - from + 7) % 7;
    return addDays(today, ahead || (weekday.self ? 0 : 7));
}

/**
 * The hour on the clock. With am, pm or a 24-hour time it is what was said; a part of the day decides the rest ("shaam
 * 7 baje" is 7 PM, "raat 12 baje" midnight). A bare time is read as the day goes: 1 to 7 is afternoon or evening, 8 to
 * 11 is morning, 12 is noon. bare says nothing settled it; late is after midnight, the next day.
 */
function clockOf(time, part) {
    const { h, min } = time;
    if (time.sure) {
        return { h, min, bare: false, late: false };
    }
    switch (part) {
        case 'morning':
            return { h, min, bare: false, late: false };
        case 'afternoon':
            return { h: h < 12 && h <= 6 ? h + 12 : h, min, bare: false, late: false };
        case 'evening':
            return { h: h < 12 ? h + 12 : h, min, bare: false, late: false };
        case 'night':
            return h === 12 ? { h: 0, min, bare: false, late: true } : h <= 4 ? { h, min, bare: false, late: true } : { h: h < 12 ? h + 12 : h, min, bare: false, late: false };
        default:
            return { h: h >= 1 && h <= 7 ? h + 12 : h, min, bare: true, late: false };
    }
}

/**
 * The days and times in a mail, or in a question about one: [{ index, end, day?, until?, h?, min? }]. day is the start of
 * the day; until, the last day of a range; h and min, a time of day. A time with no am or pm is read as the day goes.
 */
function mailTimes(text, sentAt) {
    return spansIn(text, sentAt, 'mail').map((s) => {
        const out = { index: s.index, end: s.end };
        if (s.date || s.weekday) {
            out.day = s.date ? dayOf(s.date, sentAt, 'mail') : weekdayOf(s.weekday, sentAt);
            if (s.until) {
                out.until = dayOf(s.until, sentAt, 'mail');
                if (out.until < out.day) {
                    out.until = addDays(out.until, 365);
                }
            }
        }
        if (s.time) {
            const clock = clockOf(s.time, s.part);
            out.h = clock.h;
            out.min = clock.min;
        }
        return out;
    });
}

// ---- Asked for a reminder ----

/** Every day, or one day each week; anything else Fyx cannot repeat yet, and says so. */
const NOT_YET = /\b(?:every\s+(?:month|year|hour|other\s+day|weekday|\d+\s+(?:minutes?|mins?|hours?|days?|weeks?|months?))|monthly|yearly|annually|hourly|alternate\s+days?|weekdays|har\s+(?:mahine|saal|ghante))\b/i;
const EVERY_WEEKDAY = new RegExp(`\\b(?:every|each|har)\\s+(?:week\\s+on\\s+)?(${WEEKDAYS.join('|')}|${Object.keys(HINDI_DAYS).join('|')})\\b|\\b(?:on\\s+)?(${WEEKDAYS.map((d) => `${d}s`).join('|')})\\b`, 'i');
const EVERY_WEEK = /\b(?:every\s+week|each\s+week|weekly|har\s+hafte)\b/i;
const EVERY_DAY = /\b(?:every\s*day|each\s+day|daily|every\s+(?:morning|afternoon|evening|night)|roz(?:ana)?|har\s+(?:din|roz|subah|dopahar|shaam|raat))\b/i;

/** A repeat asked for: { every: 'day' | 'week', day?, index, end }, or { notYet } for one Fyx cannot do. */
function repeatIn(text) {
    const line = String(text || '');
    const at = (m, extra) => ({ index: m.index, end: m.index + m[0].length, ...extra });
    let m = NOT_YET.exec(line);
    if (m) {
        return at(m, { notYet: m[0].toLowerCase() });
    }
    m = EVERY_WEEKDAY.exec(line);
    if (m) {
        const name = (m[1] || m[2]).toLowerCase().replace(/s$/, '');
        return at(m, { every: 'week', day: WEEKDAYS.includes(name) ? WEEKDAYS.indexOf(name) : HINDI_DAYS[name] ?? HINDI_DAYS[`${name}s`] });
    }
    m = EVERY_WEEK.exec(line);
    if (m) {
        return at(m, { every: 'week' });
    }
    m = EVERY_DAY.exec(line);
    return m ? at(m, { every: 'day' }) : undefined;
}

/** "4:30 PM", "9 AM". */
function clockWords(at) {
    const d = new Date(at);
    const h = d.getHours();
    const min = d.getMinutes();
    return `${h % 12 || 12}${min ? `:${String(min).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "today", "tomorrow", "on Monday", "on Fri, 25 Dec", with the year when it is not this one. */
function dayWords(at, now = Date.now()) {
    const days = Math.round((startOfDay(at) - startOfDay(now)) / (24 * HOUR));
    const d = new Date(at);
    if (days === 0) {
        return 'today';
    }
    if (days === 1) {
        return 'tomorrow';
    }
    if (days > 1 && days < 7) {
        return `on ${WEEKDAYS[d.getDay()].replace(/^./, (c) => c.toUpperCase())}`;
    }
    const year = d.getFullYear() !== new Date(now).getFullYear() ? ` ${d.getFullYear()}` : '';
    return `on ${SHORT_DAYS[d.getDay()]}, ${d.getDate()} ${SHORT_MONTHS[d.getMonth()]}${year}`;
}

/** What is said back: "4:30 PM today", "9 AM tomorrow", "every day at 9 PM", "every Monday at 9 AM". */
function whenWords(at, now = Date.now(), repeat) {
    if (repeat === 'daily') {
        return `every day at ${clockWords(at)}`;
    }
    if (repeat === 'weekly') {
        return `every ${WEEKDAYS[new Date(at).getDay()].replace(/^./, (c) => c.toUpperCase())} at ${clockWords(at)}`;
    }
    const soon = at - now > 0 && at - now < HOUR ? `, in ${Math.max(1, Math.round((at - now) / MINUTE))} minutes` : '';
    return `${clockWords(at)} ${dayWords(at, now)}${soon}`;
}

/** "5", "9:30": a bare time as it was said. */
const bareWords = (h, min) => `${h % 12 || 12}${min ? `:${String(min).padStart(2, '0')}` : ''}`;

/**
 * When a reminder or a to-do is due, from what the person typed or said, at `now`:
 * { at, hasTime, repeat?, cuts } or, when it cannot be worked out for sure, { ask: { kind, say, offer? }, cuts }.
 * cuts are where the words for the time are, so they can come out of the to-do. Undefined when no time is said.
 *
 * A time with no am or pm is the next sensible time in the day: 1 to 7 is PM ("call Rahul at 4:30" said at 10 AM is
 * 4:30 PM today), 8 to 11 is morning. Gone already today, it is tomorrow morning only when the evening reading has gone too;
 * otherwise Fyx asks ("Is that 9 tonight, or 9 tomorrow morning?").
 */
function readWhen(text, now = Date.now()) {
    const line = String(text || '');
    const found = spansIn(line, now, 'say');
    const repeat = repeatIn(line);
    if (!found.length && !repeat) {
        return undefined;
    }
    const cuts = [...found.map((s) => [s.index, s.end]), ...(repeat ? [[repeat.index, repeat.end]] : [])];
    const today = startOfDay(now);
    const asks = (kind, say, offer) => ({ cuts, ask: { kind, say, ...(offer ? { offer } : {}) } });
    const exact = found.find((s) => s.exact);
    const dated = found.find((s) => s.date || s.weekday);
    const timed = found.find((s) => s.time);
    const part = timed?.part || dated?.part || found.find((s) => s.part)?.part || partOf(line);
    const clock = timed ? clockOf(timed.time, timed.part || part) : part ? { h: partHour(part), min: 0, bare: false, late: false } : undefined;
    const day = dated ? (dated.date ? dayOf(dated.date, now, 'say') : weekdayOf(dated.weekday, now)) : undefined;

    // Said once, it is set once: "every month" is not quietly made a single reminder.
    if (repeat?.notYet) {
        const once = readWhen(`${line.slice(0, repeat.index)} ${line.slice(repeat.end)}`, now);
        const offer = once?.at ? { at: once.at } : undefined;
        return asks('repeat', `I can repeat a reminder every day or every week, not ${repeat.notYet} yet.${offer ? ` Shall I set it once, for ${whenWords(offer.at, now)}?` : ' When should I remind you, just once?'}`, offer);
    }
    if (exact && !repeat) {
        return { at: exact.exact, hasTime: true, cuts };
    }
    if (repeat) {
        const c = clock || { h: 9, min: 0, bare: false, late: false };
        let first;
        if (repeat.every === 'week') {
            const wd = repeat.day ?? dated?.weekday?.day ?? new Date(day ?? now).getDay();
            first = atClock(addDays(today, (wd - new Date(now).getDay() + 7) % 7), c.h, c.min);
            if (first <= now) {
                first = addDays(first, 7);
            }
        } else {
            first = atClock(today, c.h, c.min);
            if (first <= now) {
                // "every day at 9" at 10 AM: 9 tonight or 9 each morning is not for Fyx to guess.
                if (c.bare && c.h >= 8 && c.h <= 11 && atClock(today, c.h + 12, c.min) > now) {
                    return asks('ampm', `Is that ${bareWords(c.h, c.min)} in the morning, or ${bareWords(c.h, c.min)} at night?`);
                }
                first = addDays(first, 1);
            }
        }
        return { at: first, hasTime: true, repeat: repeat.every === 'week' ? 'weekly' : 'daily', cuts };
    }
    if (day === undefined && !clock) {
        return undefined;
    }
    if (day === undefined) {
        let at = atClock(today, clock.h, clock.min);
        if (at > now) {
            return { at, hasTime: true, cuts };
        }
        if (!clock.bare) {
            // "at 5pm" with 5 PM gone means tomorrow.
            return { at: addDays(at, 1), hasTime: true, cuts };
        }
        const said = bareWords(clock.h, clock.min);
        if (clock.h >= 8 && clock.h <= 11) {
            if (atClock(today, clock.h + 12, clock.min) > now) {
                return asks('ampm', `Is that ${said} tonight, or ${said} tomorrow morning?`);
            }
            at = addDays(at, 1);
            return { at, hasTime: true, cuts };
        }
        return asks('ampm', clock.h === 12 ? 'Is that 12 midnight tonight, or 12 noon tomorrow?' : `Is that ${said} AM or ${said} PM tomorrow?`);
    }
    if (day < today) {
        return asks('past', 'That day has already gone. Which day did you mean?');
    }
    if (!clock) {
        // A day with no time: the morning, or the evening when it is today.
        const at = atClock(day, day === today ? 18 : 9, 0);
        return at > now ? { at, hasTime: false, cuts } : asks('when', 'What time today?');
    }
    let at = atClock(day, clock.h, clock.min);
    if (clock.late && clock.h < 5) {
        at = addDays(at, 1);
    }
    if (at <= now) {
        const offer = { at: addDays(at, 1) };
        return asks('passed', `${clockWords(at)} today has already gone. Shall I make it ${clockWords(offer.at)} tomorrow?`, offer);
    }
    return { at, hasTime: true, cuts };
}

/**
 * The words left once the time is cut out. The small word before a time ("at", "on", "by") goes with it, and the one after
 * it in Hinglish ("kal ko", "5 baje tak"); "mummy ko 9 baje" keeps its "ko".
 */
function cutOut(text, cuts = []) {
    const merged = [];
    for (const [from, to] of [...cuts].sort((a, b) => a[0] - b[0])) {
        const last = merged[merged.length - 1];
        if (last && from <= last[1]) {
            last[1] = Math.max(last[1], to);
        } else {
            merged.push([from, to]);
        }
    }
    let rest = String(text || '');
    // Last first, so the earlier places stay right.
    for (const [from, to] of merged.reverse()) {
        const before = rest.slice(0, from).replace(/\s*\b(?:in\s+the|at|on|by|from|for|in|till|until|before|around|this|coming)\s*$/i, '');
        const after = rest.slice(to).replace(/^\s*(?:ko|tak|se)\b/i, '');
        rest = `${before} ${after}`;
    }
    return rest.replace(/\s+/g, ' ').replace(/\s+([,.!?])/g, '$1').replace(/^[,\s]+|[,\s]+$/g, '').trim();
}

/** The next time a repeating reminder is due once it has come: the same time the next day, or the next week. 0 if none. */
function nextRepeat(item, now = Date.now()) {
    const step = item?.repeat === 'weekly' ? 7 : item?.repeat === 'daily' ? 1 : 0;
    if (!step || !(item.dueAt > 0)) {
        return 0;
    }
    let at = item.dueAt;
    while (at <= now) {
        at = addDays(at, step);
    }
    return at;
}

module.exports = { readWhen, mailTimes, spansIn, repeatIn, cutOut, whenWords, clockWords, dayWords, nextRepeat, startOfDay, addDays, atClock, WEEKDAYS };
