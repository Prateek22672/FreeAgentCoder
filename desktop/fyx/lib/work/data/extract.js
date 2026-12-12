'use strict';

/**
 * Emails, phone numbers, links, dates and money amounts out of any text, cleaned and without repeats.
 *
 * - Emails, also written to dodge spam bots: "name [at] domain [dot] com", "name(at)domain(dot)co(dot)in", and plain
 *   "name at gmail dot com" for well-known mail providers.
 * - Phone numbers the Indian way and the international way: +91 98765 43210, 098765-43210, (+91) 98765 43210,
 *   919876543210, STD landlines (011-2345 6789, (0484) 2345678, 0120-4567890), toll-free 1800 numbers, E.164 (+14155552671).
 *   Left out on purpose: dates, PIN codes, amounts, Aadhaar-shaped 4-4-4 numbers, card-length numbers, IDs glued to letters.
 * - Links with http(s)://, www., and bare domains with a common ending (example.co.in/jobs), trailing punctuation trimmed.
 * - Dates (day first, as in India; month first only when the day cannot be a month): 09/12/2026, 2026-12-09,
 *   9 Dec 2026, Dec 9, 2026, 9th December 2026, 09-Dec-26 → "2026-12-09".
 * - Money: ₹1,23,456.00, Rs. 500, INR 2,500, 1,500/-, 5 lakh, ₹2.5 Cr, $1,234.56, USD 50, €20, £15.
 * Each item is { value (the key used to drop repeats), display (clean text for the person), index (where it was) }.
 */

// ---------- emails ----------

const MAIL_PROVIDERS = new Set(['gmail', 'yahoo', 'outlook', 'hotmail', 'rediffmail', 'icloud', 'protonmail', 'proton', 'live', 'ymail', 'zoho', 'aol', 'msn']);
const EMAIL_RE = /(?:mailto:)?([A-Za-z0-9._%+-]+)@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24})/g;
const AT_BRACKET = String.raw`\s*(?:\[\s*at\s*\]|\(\s*at\s*\)|\{\s*at\s*\}|<\s*at\s*>|\s-at-\s)\s*`;
// A plain "." must touch both sides, so "gmail dot com. Call me" does not run on into the next sentence.
const DOT_ANY = String.raw`(?:\s*(?:\[\s*dot\s*\]|\(\s*dot\s*\)|\{\s*dot\s*\}|<\s*dot\s*>)\s*|\s+dot\s+|\.)`;
const TLDS = 'com|in|org|net|edu|gov|co|io|ai|info|biz|me|us|uk|ac|res|app|dev';
const OBFUSCATED_RE = new RegExp(String.raw`\b([A-Za-z0-9._%+-]+)(?:${AT_BRACKET}|\s+at\s+)([A-Za-z0-9-]+(?:${DOT_ANY}[A-Za-z0-9-]+)*)${DOT_ANY}(${TLDS})\b`, 'gi');

function cleanEmail(local, domain) {
    const l = local.replace(/^[._%+-]+|[._%+-]+$/g, '');
    const d = domain.replace(/^[.-]+|[.-]+$/g, '').toLowerCase();
    if (!l || !d || /\.\./.test(l) || /\.\./.test(d) || !/\.[a-z]{2,24}$/.test(d)) {
        return null;
    }
    return `${l}@${d}`;
}

function findEmails(text) {
    const out = [];
    const s = String(text || '');
    let m;
    EMAIL_RE.lastIndex = 0;
    while ((m = EMAIL_RE.exec(s))) {
        const e = cleanEmail(m[1], m[2]);
        if (e) {
            out.push({ value: e.toLowerCase(), display: e, index: m.index, end: m.index + m[0].length });
        }
    }
    OBFUSCATED_RE.lastIndex = 0;
    while ((m = OBFUSCATED_RE.exec(s))) {
        const whole = m[0];
        const bracketed = /[[({<]\s*at\s*[\])}>]|\s-at-\s/i.test(whole);
        const domainParts = m[2].split(new RegExp(DOT_ANY, 'i')).filter(Boolean);
        const tld = m[3].toLowerCase();
        if (!bracketed) {
            // Plain words ("rahul at gmail dot com") only for well-known mail providers, so "meet me at office dot com"
            // is not read as an address.
            if (!/\s+dot\s+/i.test(whole) || !MAIL_PROVIDERS.has(domainParts[0].toLowerCase())) {
                continue;
            }
        }
        const e = cleanEmail(m[1], `${domainParts.join('.')}.${tld}`);
        if (e && !out.some((o) => m.index < o.end && o.index < m.index + whole.length)) {
            out.push({ value: e.toLowerCase(), display: e, index: m.index, end: m.index + whole.length, obfuscated: true });
        }
    }
    return dedupe(out);
}

// ---------- links ----------

const URL_RE = /\b(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"'`{}|\\^]+/gi;
const BARE_RE = /(?<![@\w.\/-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:com|in|org|net|io|co|ai|app|dev|edu|gov|info|me|xyz|tech|store|shop|online|site|co\.in|org\.in|ac\.in|gov\.in|nic\.in|net\.in|edu\.in)\b(?:\/[^\s<>"'`]*)?/gi;

function trimUrl(u) {
    let s = u.replace(/[.,;:!?'"*]+$/, '');
    // A closing bracket belongs to the link only when the link opened it (Wikipedia-style "_(film)").
    for (const [open, close] of [['(', ')'], ['[', ']'], ['{', '}']]) {
        while (s.endsWith(close) && s.split(open).length < s.split(close).length) {
            s = s.slice(0, -1).replace(/[.,;:!?'"*]+$/, '');
        }
    }
    return s.replace(/&gt;$|&lt;$/, '');
}

function urlKey(u) {
    return u
        .replace(/^[a-z]+:\/\//i, '')
        .replace(/^www\./i, '')
        .replace(/^([^/?#]+)/, (h) => h.toLowerCase())
        .replace(/\/+$/, '');
}

function findLinks(text, emails = findEmails(text)) {
    const s = String(text || '');
    const out = [];
    const spans = [];
    const overlapsEmail = (a, b) => emails.some((e) => a < e.end && e.index < b) || spans.some(([x, y]) => a < y && x < b);
    let m;
    URL_RE.lastIndex = 0;
    while ((m = URL_RE.exec(s))) {
        const u = trimUrl(m[0]);
        if (u.length > 8 || /^www\.[^.]+\./i.test(u)) {
            out.push({ value: urlKey(u), display: u, index: m.index });
            spans.push([m.index, m.index + m[0].length]);
        }
    }
    BARE_RE.lastIndex = 0;
    while ((m = BARE_RE.exec(s))) {
        if (overlapsEmail(m.index, m.index + m[0].length)) {
            continue;
        }
        const u = trimUrl(m[0]);
        // "e.g." and file names like "report.co" are rare; a version-like "1.2.in" is not a site.
        if (/^\d+(\.\d+)*\./.test(u)) {
            continue;
        }
        out.push({ value: urlKey(u), display: u, index: m.index });
    }
    out.sort((a, b) => a.index - b.index);
    return dedupe(out);
}

// ---------- phone numbers ----------

const TWO_DIGIT_STD = new Set(['11', '20', '22', '33', '40', '44', '79', '80']);
const PHONE_CAND_RE = /(?:\(\s*\+?\d{1,4}\s*\)\s*|\+\s?)?\(?\d[\d \t().-]{5,22}\d\)?/g;

/** "+91 98765 43210" style for a 10-digit Indian mobile. */
const showMobile = (ten) => `+91 ${ten.slice(0, 5)} ${ten.slice(5)}`;

/**
 * One candidate as a phone number, or null. `groups` are the digit groups as written (for the STD code and the
 * Aadhaar shape).
 */
function classifyPhone(candidate) {
    const raw = candidate.trim();
    const groups = raw.split(/[^\d]+/).filter(Boolean);
    let digits = groups.join('');
    let plus = /^\(?\s*\+/.test(raw);
    if (!plus && digits.startsWith('00') && digits.length >= 10) {
        plus = true;
        digits = digits.slice(2);
    }
    if (/\.\d/.test(raw) && !plus) {
        return null; // decimals, IP addresses, versions
    }
    if (plus) {
        if (digits.startsWith('91')) {
            let rest = digits.slice(2);
            if (rest.length === 11 && rest[0] === '0') {
                rest = rest.slice(1);
            }
            if (rest.length !== 10) {
                return null;
            }
            if (/^[6-9]/.test(rest)) {
                return { kind: 'mobile', value: `+91${rest}`, display: showMobile(rest) };
            }
            return landline(rest, groups.slice(1));
        }
        if (digits.length < 8 || digits.length > 15 || digits[0] === '0') {
            return null;
        }
        return { kind: 'international', value: `+${digits}`, display: `+${digits}` };
    }
    // Aadhaar numbers are written 1234 5678 9012: twelve digits in fours, never a phone.
    if (digits.length === 12 && groups.length === 3 && groups.every((g) => g.length === 4)) {
        return null;
    }
    if (digits.length === 10 && /^[6-9]/.test(digits)) {
        return { kind: 'mobile', value: `+91${digits}`, display: showMobile(digits) };
    }
    if (digits.length === 11 && /^0[6-9]/.test(digits)) {
        return { kind: 'mobile', value: `+91${digits.slice(1)}`, display: showMobile(digits.slice(1)) };
    }
    if (digits.length === 12 && /^91[6-9]/.test(digits)) {
        return { kind: 'mobile', value: `+${digits}`, display: showMobile(digits.slice(2)) };
    }
    if (/^1(800|860)/.test(digits) && (digits.length === 10 || digits.length === 11)) {
        return { kind: 'toll-free', value: digits, display: `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}` };
    }
    if (digits.length === 11 && /^0[1-5]/.test(digits)) {
        const g = groups.slice();
        g[0] = g[0].replace(/^0/, '');
        return landline(digits.slice(1), g.filter(Boolean));
    }
    return null;
}

/** A 10-digit Indian landline (STD code + number) as "+91 11 23456789". */
function landline(ten, groups) {
    let std = '';
    if (groups.length >= 2 && groups[0].length >= 2 && groups[0].length <= 4 && ten.startsWith(groups[0])) {
        std = groups[0];
    } else if (TWO_DIGIT_STD.has(ten.slice(0, 2))) {
        std = ten.slice(0, 2);
    } else {
        std = ten.slice(0, 3);
    }
    return { kind: 'landline', value: `+91${ten}`, display: `+91 ${std} ${ten.slice(std.length)}` };
}

function findPhones(text, avoid = []) {
    const s = String(text || '');
    const out = [];
    let m;
    PHONE_CAND_RE.lastIndex = 0;
    while ((m = PHONE_CAND_RE.exec(s))) {
        let cand = m[0];
        let start = m.index;
        // Brackets that do not pair up are not part of the number.
        if (cand.endsWith(')') && (cand.match(/\(/g) || []).length < (cand.match(/\)/g) || []).length) {
            cand = cand.slice(0, -1);
        }
        if (cand.startsWith('(') && (cand.match(/\(/g) || []).length > (cand.match(/\)/g) || []).length) {
            cand = cand.slice(1);
            start++;
        }
        cand = cand.replace(/[\s.-]+$/, '');
        const end = start + cand.length;
        const before = s.slice(Math.max(0, start - 2), start);
        const after = s[end] || '';
        // Glued to letters, digits or ID marks: part of something else (INV-9876543210, #9876543210, x9876543210).
        if (/[\p{L}\d_#@/=&?]$/u.test(before) || (/-$/.test(before) && !/:-$/.test(before)) || /[\p{L}\d_@]/u.test(after)) {
            continue;
        }
        if (avoid.some((a) => start < a.end && a.index < end)) {
            continue;
        }
        // A date written with dashes or dots (09-12-2026, 2026-12-09) is never a phone.
        if (/^\d{1,4}[-./]\d{1,2}[-./]\d{2,4}$/.test(cand.trim())) {
            continue;
        }
        out.push(...splitPhones(cand, start));
    }
    return dedupe(out);
}

/**
 * The phone numbers in one run of digits and separators: the whole run when it is one number, else the longest
 * numbers from left to right ("98765 43210 91234 56789" is two).
 */
function splitPhones(cand, start) {
    const groups = [];
    const re = /\d+/g;
    let g;
    while ((g = re.exec(cand))) {
        groups.push({ start: g.index, end: g.index + g[0].length });
    }
    const found = [];
    let i = 0;
    while (i < groups.length) {
        let hit = null;
        for (let j = groups.length; j > i; j--) {
            const from = i === 0 ? 0 : groups[i].start;
            const sub = cand.slice(from, groups[j - 1].end);
            const phone = classifyPhone(sub);
            if (phone) {
                hit = { ...phone, index: start + from, end: start + groups[j - 1].end, raw: sub.trim() };
                i = j;
                break;
            }
        }
        if (hit) {
            found.push(hit);
        } else {
            i++;
        }
    }
    return found;
}

// ---------- dates ----------

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const DATE_RES = [
    { re: /\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/g, order: 'ymd' },
    { re: /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/g, order: 'dmy' },
    { re: new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s-]+(?:of\\s+)?${MONTH_RE}[\\s,-]+(\\d{4}|\\d{2})\\b`, 'gi'), order: 'dMy' },
    { re: new RegExp(`\\b${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, 'gi'), order: 'Mdy' },
];

function validDate(y, mo, d) {
    if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y >= 1900 && y <= 2200)) {
        return false;
    }
    const dt = new Date(Date.UTC(y, mo - 1, d));
    return dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

function fullYear(y, nowYear) {
    if (y.length === 4) {
        return +y;
    }
    const n = +y;
    const pivot = (nowYear % 100) + 10;
    return n <= pivot ? 2000 + n : 1900 + n;
}

function findDates(text, nowYear = new Date().getFullYear()) {
    const s = String(text || '');
    const out = [];
    const taken = [];
    for (const { re, order } of DATE_RES) {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(s))) {
            const start = m.index;
            const end = start + m[0].length;
            if (taken.some(([a, b]) => start < b && a < end)) {
                continue;
            }
            let y;
            let mo;
            let d;
            let ambiguous = false;
            if (order === 'ymd') {
                [y, mo, d] = [+m[1], +m[2], +m[3]];
            } else if (order === 'dmy') {
                // Mixed separators (09-12/2026) are not a date.
                if (m[0].replace(/\d/g, '').split('').some((c, i, a) => c !== a[0])) {
                    continue;
                }
                d = +m[1];
                mo = +m[2];
                y = fullYear(m[3], nowYear);
                if (mo > 12 && d <= 12) {
                    [d, mo] = [mo, d]; // month first (US style), the only reading that works
                } else if (d <= 12 && mo <= 12 && d !== mo) {
                    ambiguous = true; // read day first, as in India
                }
            } else if (order === 'dMy') {
                d = +m[1];
                mo = MONTHS[m[2].toLowerCase().slice(0, m[2].toLowerCase().startsWith('sept') ? 4 : 3)];
                y = fullYear(m[3], nowYear);
            } else {
                mo = MONTHS[m[1].toLowerCase().slice(0, m[1].toLowerCase().startsWith('sept') ? 4 : 3)];
                d = +m[2];
                y = +m[3];
            }
            if (!validDate(y, mo, d)) {
                continue;
            }
            taken.push([start, end]);
            const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            out.push({ value: iso, display: iso, index: start, end, raw: m[0], ambiguous });
        }
    }
    out.sort((a, b) => a.index - b.index);
    return dedupe(out);
}

// ---------- money ----------

const CURRENCY = { '₹': 'INR', rs: 'INR', 'rs.': 'INR', inr: 'INR', rupees: 'INR', rupee: 'INR', '/-': 'INR', $: 'USD', usd: 'USD', 'us$': 'USD', '€': 'EUR', eur: 'EUR', '£': 'GBP', gbp: 'GBP' };
const SCALE = { lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, l: 1e5, crore: 1e7, crores: 1e7, cr: 1e7, k: 1e3, thousand: 1e3, million: 1e6, mn: 1e6, m: 1e6, billion: 1e9, bn: 1e9 };
// A number that runs on into ",2,3" is badly grouped, not an amount followed by a list.
const AMOUNT = String.raw`(\d{1,3}(?:,\d{2,3})+(?:\.\d+)?|\d+(?:\.\d+)?)(?!,?\d)`;
const SCALE_RE = String.raw`(?:\s?(lakhs?|lacs?|crores?|cr|thousand|million|billion|mn|bn|k|l)\b)?`;
const MONEY_BEFORE_RE = new RegExp(String.raw`(₹|\bRs\.?|\bINR|US\$|\$|\bUSD|€|\bEUR|£|\bGBP)\s?${AMOUNT}${SCALE_RE}`, 'gi');
const MONEY_AFTER_RE = new RegExp(String.raw`(?<![\w.,])${AMOUNT}${SCALE_RE}\s?(rupees?|\/-|INR\b|Rs\b\.?)`, 'gi');

/** "1,23,456.00" grouped the Indian way or the Western way; "1,2,3" is not a number. */
function groupingOk(s) {
    const int = s.split('.')[0];
    if (!int.includes(',')) {
        return true;
    }
    return /^\d{1,3}(,\d{3})+$/.test(int) || /^\d{1,2}(,\d{2})*,\d{3}$/.test(int);
}

function showMoney(amount, currency) {
    const locale = currency === 'INR' ? 'en-IN' : currency === 'EUR' ? 'de-DE' : currency === 'GBP' ? 'en-GB' : 'en-US';
    try {
        return new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: amount % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(amount);
    } catch {
        return `${currency} ${amount}`;
    }
}

function findMoney(text) {
    const s = String(text || '');
    const out = [];
    const push = (m, sym, num, scaleWord) => {
        if (!groupingOk(num)) {
            return;
        }
        const currency = CURRENCY[sym.toLowerCase().replace(/\s/g, '')] || CURRENCY[sym] || 'INR';
        let amount = parseFloat(num.replace(/,/g, ''));
        const scale = scaleWord ? SCALE[scaleWord.toLowerCase()] : 1;
        // "L" and "M" only scale right after the number ("₹5L"); a lone "m" is more often metres or minutes.
        amount = Math.round(amount * (scale || 1) * 100) / 100;
        if (!Number.isFinite(amount)) {
            return;
        }
        const end = m.index + m[0].length;
        if (out.some((o) => m.index < o.end && o.index < end)) {
            return;
        }
        out.push({ value: `${currency} ${amount}`, display: showMoney(amount, currency), amount, currency, index: m.index, end, raw: m[0] });
    };
    let m;
    MONEY_BEFORE_RE.lastIndex = 0;
    while ((m = MONEY_BEFORE_RE.exec(s))) {
        push(m, m[1], m[2], m[3]);
    }
    MONEY_AFTER_RE.lastIndex = 0;
    while ((m = MONEY_AFTER_RE.exec(s))) {
        push(m, m[3], m[1], m[2]);
    }
    out.sort((a, b) => a.index - b.index);
    // Amounts are kept even when repeated (two items can cost the same); only the same spot is never counted twice.
    return out;
}

// ---------- all together ----------

function dedupe(items) {
    const seen = new Set();
    const out = [];
    for (const it of items) {
        const key = String(it.value).toLowerCase();
        if (!seen.has(key)) {
            seen.add(key);
            out.push(it);
        }
    }
    return out;
}

/**
 * Everything of the asked kinds in a text.
 * @param {string} text
 * @param {('emails'|'phones'|'links'|'dates'|'money')[]} [kinds]
 */
function extractAll(text, kinds = ['emails', 'phones', 'links', 'dates', 'money'], options = {}) {
    const s = String(text || '');
    const emails = findEmails(s);
    const links = findLinks(s, emails);
    const result = {};
    if (kinds.includes('emails')) {
        result.emails = emails;
    }
    if (kinds.includes('links')) {
        result.links = links;
    }
    if (kinds.includes('phones')) {
        // Digits inside a link or an email are not phone numbers.
        const urlSpans = [];
        let m;
        URL_RE.lastIndex = 0;
        while ((m = URL_RE.exec(s))) {
            urlSpans.push({ index: m.index, end: m.index + m[0].length });
        }
        result.phones = findPhones(s, [...emails, ...urlSpans]);
    }
    if (kinds.includes('dates')) {
        result.dates = findDates(s, options.nowYear);
    }
    if (kinds.includes('money')) {
        result.money = findMoney(s);
    }
    return result;
}

module.exports = { findEmails, findPhones, findLinks, findDates, findMoney, extractAll, classifyPhone, urlKey };
