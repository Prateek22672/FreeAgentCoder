'use strict';

/**
 * A detail made to fit the field it goes into: a date the way the box wants it, a phone number with or without +91, the
 * right option picked from a dropdown that words it its own way ("B.Tech" is "Bachelor of Technology", "TS" is
 * Telangana). When it cannot be made to fit for sure, nothing comes back: a blank the person fills beats a wrong answer.
 */

const { norm } = require('./fields');
const { parseDate } = require('./vault');

// Ways forms write the same thing. Each group is one meaning; the first is how Fyx keeps it.
const SAME = [
    ['b tech', 'btech', 'bachelor of technology', 'b tech (bachelor of technology)'],
    ['b e', 'be', 'bachelor of engineering'],
    ['m tech', 'mtech', 'master of technology'],
    ['m e', 'me', 'master of engineering'],
    ['b sc', 'bsc', 'bachelor of science'],
    ['m sc', 'msc', 'master of science'],
    ['b com', 'bcom', 'bachelor of commerce'],
    ['m com', 'mcom', 'master of commerce'],
    ['b a', 'ba', 'bachelor of arts'],
    ['m a', 'ma', 'master of arts'],
    ['bca', 'bachelor of computer applications', 'bachelor of computer application'],
    ['mca', 'master of computer applications', 'master of computer application'],
    ['bba', 'bachelor of business administration'],
    ['mba', 'master of business administration', 'pgdm'],
    ['diploma', 'polytechnic diploma'],
    ['computer science', 'cse', 'computer science and engineering', 'computer science engineering', 'cs', 'computer engineering', 'computers', 'computer', 'comp sci', 'computer sc'],
    ['information technology', 'it'],
    ['electronics and communication', 'ece', 'electronics and communication engineering', 'electronics communication engineering', 'e c e'],
    ['electrical and electronics', 'eee', 'electrical and electronics engineering'],
    ['mechanical', 'mech', 'mechanical engineering'],
    ['civil', 'civil engineering'],
    ['artificial intelligence and machine learning', 'aiml', 'ai ml', 'cse aiml', 'cse (ai ml)', 'ai and ml'],
    ['data science', 'ds', 'cse ds', 'cse (data science)'],
    ['male', 'm', 'man', 'पुरुष'],
    ['female', 'f', 'woman', 'महिला'],
    ['yes', 'y', 'true', 'i am', 'i do', 'हाँ'],
    ['no', 'n', 'false', 'i am not', 'i do not', 'नहीं'],
    ['general', 'gen', 'ur', 'unreserved', 'open', 'oc'],
    ['obc', 'obc ncl', 'other backward class', 'other backward classes', 'bc'],
    ['sc', 'scheduled caste'],
    ['st', 'scheduled tribe'],
    ['ews', 'economically weaker section'],
    ['single', 'unmarried', 'never married', 'अविवाहित', 'avivahit'],
    ['married', 'विवाहित', 'vivahit'],
    ['working professional', 'working', 'employed', 'experienced', 'salaried', 'employee', 'currently working', 'in a job', 'job holder', 'professional', 'working (experienced)', 'नौकरी'],
    ['student', 'studying', 'currently studying', 'college student', 'छात्र'],
    ['home', 'house', 'residence', 'residential', 'घर'],
    ['mobile', 'cell', 'cell phone', 'mobile phone', 'cellular', 'personal mobile', 'मोबाइल'],
    ['cgpa out of 10', 'cgpa 10', 'scale of 10', 'out of 10', '10 point scale', '10 point', 'cgpa on 10', 'cgpa scale of 10', 'cgpa 10 point', '10 point cgpa', 'gpa out of 10'],
    ['percentage', 'percent', '%', 'marks percentage', 'percentage marks', 'प्रतिशत'],
    ['india', 'in', 'ind', 'bharat', 'republic of india', 'indian'],
    ['united states', 'us', 'usa', 'united states of america'],
    ['united kingdom', 'uk', 'gb', 'great britain'],
    ['andhra pradesh', 'ap'], ['arunachal pradesh', 'ar'], ['assam', 'as'], ['bihar', 'br'], ['chhattisgarh', 'cg', 'ct'],
    ['goa', 'ga'], ['gujarat', 'gj'], ['haryana', 'hr'], ['himachal pradesh', 'hp'], ['jharkhand', 'jh'], ['karnataka', 'ka'],
    ['kerala', 'kl'], ['madhya pradesh', 'mp'], ['maharashtra', 'mh'], ['manipur', 'mn'], ['meghalaya', 'ml'], ['mizoram', 'mz'],
    ['nagaland', 'nl'], ['odisha', 'od', 'or', 'orissa'], ['punjab', 'pb'], ['rajasthan', 'rj'], ['sikkim', 'sk'], ['tamil nadu', 'tn'],
    ['telangana', 'ts', 'tg'], ['tripura', 'tr'], ['uttar pradesh', 'up'], ['uttarakhand', 'uk', 'ut', 'uttaranchal'], ['west bengal', 'wb'],
    ['delhi', 'dl', 'new delhi', 'nct of delhi'], ['jammu and kashmir', 'jk', 'j k'], ['ladakh', 'la'], ['puducherry', 'py', 'pondicherry'],
    ['chandigarh', 'ch'],
    ['immediately', 'immediate', '0 days', 'immediate joiner', 'can join immediately', 'serving notice'],
    ['15 days', '2 weeks', 'two weeks'],
    ['30 days', '1 month', 'one month'],
    ['60 days', '2 months', 'two months'],
    ['90 days', '3 months', 'three months'],
];
const MEANING = new Map();
SAME.forEach((group, i) => group.forEach((w) => {
    // Two-letter codes are ambiguous across groups ("uk": Uttarakhand or United Kingdom); the first group keeps them.
    if (!MEANING.has(w)) {
        MEANING.set(w, i);
    }
}));
const meaningOf = (text) => MEANING.get(norm(text));

const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/**
 * The option a value means, from a select's or radio group's options [{ value, text }]; undefined when none is a sure
 * match (two equally good ones count as none).
 */
function pickOption(options, value, kind) {
    const want = norm(value);
    if (!want || !Array.isArray(options)) {
        return undefined;
    }
    const usable = options.filter((o) => norm(o.text || o.value) && !/^(select|choose|please select|--|-- select --|none|pick one)/.test(norm(o.text || o.value)));
    const scored = usable.map((o) => {
        const text = norm(o.text);
        const val = norm(o.value);
        let score = 0;
        if (text === want || val === want) {
            score = 10;
        } else if (meaningOf(want) !== undefined && (meaningOf(want) === meaningOf(text) || meaningOf(want) === meaningOf(val))) {
            score = 9;
        } else if (kind === 'dob_month' || kind === 'month') {
            const n = Number(want);
            if (n >= 1 && n <= 12 && (Number(val) === n || Number(text) === n || text.startsWith(MONTH_NAMES[n - 1].slice(0, 3)))) {
                score = 9;
            }
        } else if (/^\d+$/.test(want) && (Number(val) === Number(want) || Number(text) === Number(want))) {
            score = 9;
        } else if (want.length >= 4 && (text.startsWith(`${want} `) || text.endsWith(` ${want}`) || text.includes(` ${want} `) || text.includes(`(${want})`))) {
            // "Computer Science" in "B.Tech - Computer Science": only a whole-word fit, and only for longer values.
            score = 6;
        } else if (text.length >= 4 && want.includes(text) && text.split(' ').length >= 2) {
            score = 5;
        }
        // An "Other" option is never a match by itself.
        if (/^other/.test(text)) {
            score = Math.min(score, 3);
        }
        return { option: o, score };
    });
    scored.sort((a, b) => b.score - a.score);
    const [best, next] = scored;
    if (!best || best.score < 5 || (next && next.score === best.score)) {
        // A degree against a list of levels ("UG / PG", "Graduate", "Bachelor's", "स्नातक"): the level is the answer.
        if (kind === 'degree' && levelOf(want)) {
            const same = usable.filter((o) => levelOf(norm(o.text)) === levelOf(want) || levelOf(norm(o.value)) === levelOf(want));
            return same.length === 1 ? same[0] : undefined;
        }
        return undefined;
    }
    return best.option;
}

// Levels of education, for lists that ask the level rather than the degree. Post-graduate is tested before graduate.
const LEVELS = [
    ['doctorate', /^(ph ?d|doctorate|doctoral|d phil)$/],
    ['master', /^(m ?tech|m ?e|m ?sc|m ?com|m ?a|mca|mba|pgdm|m ?arch|m ?pharm|llm|masters?( degree| s degree)?|master of .+|pg|post ?graduat(e|ion)|postgraduate|स्नातकोत्तर|snatakottar)$/],
    ['bachelor', /^(b ?tech|b ?e|b ?sc|b ?com|b ?a|bca|bba|b ?arch|b ?pharm|mbbs|llb|bachelors?( degree| s degree)?|bachelor of .+|ug|under ?graduat(e|ion)|undergraduate|graduate|graduation|bach|स्नातक|snatak|degree)$/],
    ['diploma', /^(diploma|polytechnic( diploma)?)$/],
    ['twelfth', /^(12 th|12th|hsc|intermediate|higher secondary|senior secondary|xii|class 12|puc)$/],
    ['tenth', /^(10 th|10th|ssc|sslc|matric(ulation)?|secondary|class 10|x)$/],
];
function levelOf(text) {
    const t = norm(text);
    const hit = LEVELS.find(([, re]) => re.test(t));
    return hit ? hit[0] : undefined;
}

/** Which part of a date a dropdown asks for, from its choices: 12 months, up to 31 days, or four-digit years. */
function datePartOf(options) {
    const texts = (options || []).map((o) => norm(o.text || o.value)).filter((t) => t && !/^(select|choose|dd|mm|yyyy|day|month|year)$/.test(t));
    if (!texts.length) {
        return undefined;
    }
    if (texts.every((t) => /^\d{4}$/.test(t))) {
        return 'year';
    }
    if (texts.some((t) => MONTH_NAMES.some((m) => t.startsWith(m.slice(0, 3))))) {
        return 'month';
    }
    const nums = texts.map(Number).filter((n) => Number.isInteger(n));
    if (nums.length === texts.length && Math.max(...nums) <= 12 && texts.length <= 12) {
        return 'month';
    }
    if (nums.length === texts.length && Math.max(...nums) <= 31) {
        return 'day';
    }
    return undefined;
}

/** The date format a text box asks for, from its placeholder, pattern or label: "dd/mm/yyyy" by default in India. */
function dateFormatOf(field) {
    const hint = `${field.placeholder || ''} ${field.pattern || ''} ${field.label || ''} ${field.title || ''}`.toLowerCase();
    const m = /(dd|mm|yyyy)([-/. ])(dd|mm|yyyy)\2(dd|mm|yyyy)/.exec(hint);
    if (m) {
        return `${m[1]}${m[2]}${m[3]}${m[2]}${m[4]}`;
    }
    if (/\bmmm\b|dd mon yyyy|dd-mon-yyyy/.test(hint)) {
        return 'dd mmm yyyy';
    }
    return 'dd/mm/yyyy';
}

function formatDate(date, format) {
    const two = (n) => String(n).padStart(2, '0');
    if (format === 'iso') {
        return `${date.y}-${two(date.m)}-${two(date.d)}`;
    }
    if (format === 'dd mmm yyyy') {
        return `${two(date.d)} ${MONTH_NAMES[date.m - 1].slice(0, 3).replace(/^./, (c) => c.toUpperCase())} ${date.y}`;
    }
    return format.replace('dd', two(date.d)).replace('mm', two(date.m)).replace('yyyy', String(date.y));
}

/** Only the digits of a phone number, without India's +91 or a leading 0, when it is an Indian mobile. */
function nationalNumber(phone) {
    const digits = String(phone || '').replace(/\D/g, '');
    if (digits.length === 12 && digits.startsWith('91')) {
        return digits.slice(2);
    }
    if (digits.length === 11 && digits.startsWith('0')) {
        return digits.slice(1);
    }
    return digits;
}

/** Rupees from how people write pay: "650000", "6,50,000", "₹6.5 LPA", "6.5 lakh", "45k". A bare "6.5" is lakhs. */
function rupeesOf(text) {
    const t = String(text || '').toLowerCase().replace(/rs\.?|inr|₹|,/g, '').trim();
    const m = /^(\d+(?:\.\d+)?)\s*(lpa|lakhs?|lacs?|l|k|thousand|cr|crores?)?\b/.exec(t);
    if (!m) {
        return undefined;
    }
    const n = Number(m[1]);
    const unit = m[2] || '';
    if (/^(lpa|lakhs?|lacs?|l)$/.test(unit)) {
        return n * 1e5;
    }
    if (/^(k|thousand)$/.test(unit)) {
        return n * 1e3;
    }
    if (/^(cr|crores?)$/.test(unit)) {
        return n * 1e7;
    }
    return n < 1000 ? n * 1e5 : n;
}

const plainNumber = (n) => String(Math.round(n * 100) / 100);

/**
 * A number in the unit the box asks for, read from its label and placeholder: pay in lakhs a year ("CTC in LPA"), in
 * thousands a month, or the lakhs and thousands halves of a split pay box; a notice period in days, weeks or months;
 * experience in months. undefined when the box names no unit (the value then goes in as the person keeps it).
 */
function inUnit(field, kind, text) {
    const asks = norm(`${field.label || ''} ${field.placeholder || ''} ${field.aria || ''} ${field.title || ''}`);
    if (/_ctc$|^annual_income$/.test(kind)) {
        const rupees = rupeesOf(text);
        if (rupees === undefined) {
            return undefined;
        }
        const options = Array.isArray(field.options) ? field.options : [];
        const numbers = options.map((o) => Number(String(o.value).replace(/[^\d.]/g, ''))).filter((v) => Number.isFinite(v) && String(v) !== '');
        // The unit may be in the choices instead of the label ("6 Lakhs", "50 Thousand").
        const choiceWords = norm(options.map((o) => o.text).join(' '));
        const thousandsHalf = (/\bthousands?\b/.test(asks) || /\bthousands?\b/.test(choiceWords)) && !/\blakhs?\b|\blacs?\b/.test(choiceWords);
        if (thousandsHalf && numbers.length && Math.max(...numbers) < 100) {
            // The thousands half of a "Lakhs + Thousands" pair: 6,50,000 is 6 and 50.
            return plainNumber(Math.round((rupees % 1e5) / 1e3));
        }
        if (/\b(lpa|lakhs?|lacs?)\b/.test(asks) || (numbers.length && /\b(lakhs?|lacs?)\b/.test(choiceWords))) {
            return plainNumber(numbers.length ? Math.floor(rupees / 1e5) : rupees / 1e5);
        }
        if (/\b(thousands?|k)\b.*\b(month|monthly|pm)\b|\b(month|monthly|pm)\b.*\b(thousands?|k)\b/.test(asks)) {
            return plainNumber(rupees / 12 / 1e3);
        }
        if (/\b(per month|monthly|a month|pm)\b/.test(asks)) {
            return String(Math.round(rupees / 12));
        }
        return undefined;
    }
    if (kind === 'notice_period') {
        const m = /(\d+(?:\.\d+)?)\s*(day|week|month)/.exec(String(text).toLowerCase());
        const days = m ? Number(m[1]) * (m[2] === 'week' ? 7 : m[2] === 'month' ? 30 : 1) : /^immediate/i.test(text) ? 0 : undefined;
        if (days === undefined) {
            return undefined;
        }
        if (/\bdays?\b/.test(asks) || String(field.type).toLowerCase() === 'number') {
            return /\bmonths?\b/.test(asks) ? (days % 30 === 0 ? String(days / 30) : undefined) : /\bweeks?\b/.test(asks) ? (days % 7 === 0 ? String(days / 7) : undefined) : String(days);
        }
        if (/\bmonths?\b/.test(asks)) {
            return days % 30 === 0 ? String(days / 30) : undefined;
        }
        return undefined;
    }
    if (kind === 'experience_years' && /\bmonths?\b/.test(asks) && !/\byears?\b/.test(asks)) {
        const years = Number(String(text).replace(/[^\d.]/g, ''));
        return Number.isFinite(years) ? plainNumber(years * 12) : undefined;
    }
    if (kind === 'experience_years') {
        // "2 years" in a box that wants the number.
        const m = /^(\d+(?:\.\d+)?)/.exec(String(text).trim());
        return m ? m[1] : undefined;
    }
    return undefined;
}

/**
 * The value to put in a field for a kind, shaped for it, or undefined when it does not fit for sure.
 * Returns { value } for text, { option } for a select or radio group, { checked } for a checkbox.
 */
function shape(field, kind, raw) {
    if (raw === undefined || raw === null || raw === '') {
        return undefined;
    }
    const tag = String(field.tag || '').toLowerCase();
    const type = String(field.type || '').toLowerCase();
    let text = String(raw).trim();

    if (/^dob$|start_date|date$/.test(kind) || type === 'date') {
        const date = parseDate(text);
        if (!date) {
            return type === 'date' ? undefined : { value: text };
        }
        if (type === 'date') {
            return { value: formatDate(date, 'iso') };
        }
        if (type === 'month') {
            return { value: formatDate(date, 'iso').slice(0, 7) };
        }
        if (tag === 'select' || field.options) {
            // One of three dropdowns (day, month, year) all labelled "Date of birth": its choices say which.
            const part = datePartOf(field.options);
            if (!part) {
                return undefined;
            }
            const option = pickOption(field.options, String(part === 'day' ? date.d : part === 'month' ? date.m : date.y), part === 'month' ? 'month' : 'number');
            return option ? { option } : undefined;
        }
        text = formatDate(date, dateFormatOf(field));
    }
    // A two-box day or month ("MM", "DD") takes two digits.
    if (/^dob_(day|month)$/.test(kind) && tag !== 'select' && !field.options && String(field.type).toLowerCase() !== 'number' && (Number(field.maxLength) === 2 || /^(dd|mm)$/i.test(String(field.placeholder || '').trim()))) {
        text = text.padStart(2, '0');
    }
    if (/^(phone|alt_phone|whatsapp)$/.test(kind)) {
        const national = nationalNumber(text);
        const max = Number(field.maxLength) || 0;
        const asksCode = /(with|including|incl) (the )?(country|dial(l?ing)?|isd|calling) code/.test(norm(`${field.label || ''} ${field.placeholder || ''} ${field.aria || ''}`));
        const wantsPlus = asksCode || /^\+/.test(String(field.placeholder || '').trim()) || (max >= 13 && !/^\d{10}$/.test(String(field.placeholder || '').replace(/\D/g, '')));
        text = wantsPlus && national.length === 10 ? `+91 ${national}` : national;
        // The page's own pattern decides between the usual ways of writing it.
        if (field.pattern && national.length === 10) {
            let re;
            try {
                re = new RegExp(`^(?:${field.pattern})$`);
            } catch {
                re = undefined;
            }
            const fits = re && [text, `+91${national}`, `+91 ${national}`, `+91-${national}`, national, `91${national}`, `0${national}`].find((v) => re.test(v));
            if (re && !fits) {
                return undefined;
            }
            text = fits || text;
        }
    }
    if (kind === 'phone_country_code' && !(tag === 'select' || field.options)) {
        text = /^\+/.test(text) ? text : `+${text.replace(/\D/g, '')}`;
    }
    if (kind === 'pincode') {
        text = text.replace(/\s+/g, '');
        if (!/^\d{6}$/.test(text) && /^\d+$/.test(String(field.pattern || '').replace(/\D/g, ''))) {
            return undefined;
        }
    }
    const converted = inUnit(field, kind, text);
    if (converted !== undefined) {
        text = converted;
    }

    if (tag === 'select' || type === 'radio' || (Array.isArray(field.options) && field.options.length && type !== 'checkbox')) {
        const option = pickOption(field.options, text, kind);
        return option ? { option } : undefined;
    }
    if (type === 'checkbox') {
        const yes = meaningOf(text) === meaningOf('yes');
        const no = meaningOf(text) === meaningOf('no');
        return yes ? { checked: true } : no ? { checked: false } : undefined;
    }
    if (type === 'number') {
        const n = Number(text.replace(/[^\d.]/g, ''));
        if (!Number.isFinite(n) || text.replace(/[^\d.]/g, '') === '') {
            return undefined;
        }
        if ((field.max !== undefined && field.max !== '' && n > Number(field.max)) || (field.min !== undefined && field.min !== '' && n < Number(field.min))) {
            return undefined;
        }
        text = String(n);
    }
    if (type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
        return undefined;
    }
    // Too long for the box: left for the person rather than cut.
    const max = Number(field.maxLength) || 0;
    if (max > 0 && text.length > max) {
        return undefined;
    }
    return { value: text };
}

module.exports = { shape, pickOption, dateFormatOf, formatDate, nationalNumber, meaningOf };
