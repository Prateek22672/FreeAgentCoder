'use strict';

/**
 * Reading a request about files: when ("yesterday", "last week", "in November", "pichle hafte"), what type ("PDFs",
 * "Word files", "photos"), which folder, and the topic words left over ("Cognizant", "college"). Rules only.
 */

const { words, near, folderWord } = require('./common');
const { kindsAsked, KINDS } = require('./kinds');
const { MONTHS } = require('./invoice');

const DAY = 86400000;

const startOfDay = (ms) => {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
};
const startOfWeek = (ms) => {
    const d = new Date(startOfDay(ms));
    const back = (d.getDay() + 6) % 7; // Monday first
    return d.getTime() - back * DAY;
};
const startOfMonth = (y, m) => new Date(y, m, 1).getTime();

const MONTH_WORDS = {
    january: 0, jan: 0, february: 1, feb: 1, march: 2, mar: 2, april: 3, apr: 3, may: 4, june: 5, jun: 5, july: 6, jul: 6,
    august: 7, aug: 7, september: 8, sept: 8, sep: 8, october: 9, oct: 9, november: 10, nov: 10, december: 11, dec: 11,
};

/**
 * The time a request means: { from, to, label, words: [used words] } (ms, `to` exclusive), plus latest: true for
 * "latest/newest/most recent". Empty object when it names no time.
 */
function parseWhen(text, now) {
    const ws = words(text);
    const joined = ` ${ws.join(' ')} `;
    const out = { used: new Set() };
    const use = (...list) => list.forEach((w) => out.used.add(w));
    const set = (from, to, label) => {
        out.from = from;
        out.to = to;
        out.label = label;
    };
    const today = startOfDay(now);
    if (/\b(latest|newest|most recent|last one|recent one|updated|new one|nayi|naya|latest wala)\b/.test(joined)) {
        out.latest = true;
        use('latest', 'newest', 'most', 'recent', 'updated', 'nayi', 'naya', 'wala');
    }
    let m;
    if (/\b(day before yesterday|parso)\b/.test(joined)) {
        set(today - 2 * DAY, today - DAY, 'the day before yesterday');
        use('day', 'before', 'yesterday', 'parso');
    } else if (/\b(yesterday|yday|yesterdy|kal)\b/.test(joined)) {
        set(today - DAY, today, 'yesterday');
        use('yesterday', 'yday', 'yesterdy', 'kal');
    } else if (/\b(today|aaj|todays|this morning)\b/.test(joined)) {
        set(today, today + DAY, 'today');
        use('today', 'aaj', 'todays', 'this', 'morning');
    } else if ((m = joined.match(/\b(last|past|previous|pichle|pichhle) (\d{1,3}) (days?|din)\b/))) {
        set(today - Number(m[2]) * DAY, today + DAY, `in the last ${m[2]} days`);
        use(m[1], m[2], m[3]);
    } else if ((m = joined.match(/\b(\d{1,3}) (days?|din) (ago|pehle|pahle)\b/))) {
        const d = today - Number(m[1]) * DAY;
        set(d, d + DAY, `${m[1]} days ago`);
        use(m[1], m[2], m[3]);
    } else if (/\b(last|past|previous|pichle|pichhle) (week|hafte|hafta)\b/.test(joined)) {
        // Both meanings: the calendar week before this one, and the past 7 days.
        set(Math.min(startOfWeek(now) - 7 * DAY, today - 7 * DAY), today + DAY, 'last week');
        use('last', 'past', 'previous', 'pichle', 'pichhle', 'week', 'hafte', 'hafta');
    } else if (/\b(this week|is hafte|is week)\b/.test(joined)) {
        set(startOfWeek(now), today + DAY, 'this week');
        use('this', 'week', 'is', 'hafte');
    } else if (/\b(last|previous|pichle|pichhle) (month|mahine|mahina)\b/.test(joined)) {
        const d = new Date(now);
        set(startOfMonth(d.getFullYear(), d.getMonth() - 1), startOfMonth(d.getFullYear(), d.getMonth()), 'last month');
        use('last', 'previous', 'pichle', 'pichhle', 'month', 'mahine', 'mahina');
    } else if (/\b(this month|is mahine|is month)\b/.test(joined)) {
        const d = new Date(now);
        set(startOfMonth(d.getFullYear(), d.getMonth()), today + DAY, 'this month');
        use('this', 'month', 'is', 'mahine');
    } else if (/\b(last|previous|pichle) (year|saal)\b/.test(joined)) {
        const y = new Date(now).getFullYear() - 1;
        set(new Date(y, 0, 1).getTime(), new Date(y + 1, 0, 1).getTime(), `in ${y}`);
        use('last', 'previous', 'pichle', 'year', 'saal');
    } else if (/\b(this year|is saal)\b/.test(joined)) {
        const y = new Date(now).getFullYear();
        set(new Date(y, 0, 1).getTime(), today + DAY, `in ${y}`);
        use('this', 'year', 'is', 'saal');
    } else {
        // "in November", "from Nov 2025", "november ke": the most recent such month that has begun, or the year said.
        for (let i = 0; i < ws.length; i++) {
            const w = ws[i];
            const month = MONTH_WORDS[w] !== undefined ? MONTH_WORDS[w] : w.length >= 5 ? nearMonth(w) : undefined;
            if (month === undefined) {
                continue;
            }
            // "may" is a month only next to a time word or a year ("in May", "May 2025").
            if (w === 'may' && !/^(in|from|of|during|since)$/.test(ws[i - 1] || '') && !/^\d{4}$/.test(ws[i + 1] || '')) {
                continue;
            }
            if ((w === 'mar' || w === 'jun' || w === 'jan' || w === 'dec' || w === 'oct' || w === 'sep' || w === 'aug' || w === 'apr' || w === 'feb' || w === 'nov' || w === 'jul') && !/^(in|from|of|during|since|for)$/.test(ws[i - 1] || '') && !/^\d{4}$/.test(ws[i + 1] || '')) {
                continue;
            }
            const d = new Date(now);
            let y = /^\d{4}$/.test(ws[i + 1] || '') ? Number(ws[i + 1]) : d.getFullYear();
            if (!/^\d{4}$/.test(ws[i + 1] || '') && month > d.getMonth()) {
                y -= 1;
            }
            const names = Object.keys(MONTH_WORDS).filter((k) => MONTH_WORDS[k] === month);
            set(startOfMonth(y, month), startOfMonth(y, month + 1), `in ${new Date(y, month, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}`);
            use(w, ...names);
            if (/^\d{4}$/.test(ws[i + 1] || '')) {
                use(ws[i + 1]);
            }
            break;
        }
        if (out.from === undefined && (m = joined.match(/\b(in|from|during|of) ((?:19|20)\d{2})\b/))) {
            const y = Number(m[2]);
            set(new Date(y, 0, 1).getTime(), new Date(y + 1, 0, 1).getTime(), `in ${y}`);
            use(m[2]);
        }
    }
    if (out.from === undefined && /\b(recent|recently|abhi abhi|haal hi)\b/.test(joined)) {
        out.recent = true;
        use('recent', 'recently');
    }
    return out;
}

function nearMonth(w) {
    for (const [name, m] of Object.entries(MONTH_WORDS)) {
        if (name.length >= 5 && near(w, [name])) {
            return m;
        }
    }
    return undefined;
}

/* ---------- file types ---------- */

const TYPES = {
    pdf: { words: ['pdf', 'pdfs', 'pdf files'], exts: ['.pdf'] },
    word: { words: ['word', 'docx', 'doc', 'word files', 'word documents'], exts: ['.docx', '.doc', '.odt', '.rtf'] },
    excel: { words: ['excel', 'xlsx', 'xls', 'spreadsheet', 'spreadsheets', 'sheet', 'sheets', 'csv'], exts: ['.xlsx', '.xls', '.xlsm', '.csv', '.ods'] },
    slides: { words: ['ppt', 'pptx', 'powerpoint', 'presentation', 'presentations', 'slides', 'deck'], exts: ['.pptx', '.ppt', '.odp', '.key'] },
    image: { words: ['photo', 'photos', 'image', 'images', 'picture', 'pictures', 'pic', 'pics', 'screenshot', 'screenshots', 'jpg', 'jpeg', 'png', 'scan', 'scans', 'tasveer', 'photu'], exts: ['.jpg', '.jpeg', '.png', '.heic', '.webp', '.gif', '.bmp', '.tif', '.tiff'] },
    video: { words: ['video', 'videos', 'mp4', 'movie', 'movies', 'recording', 'recordings'], exts: ['.mp4', '.mkv', '.mov', '.avi', '.webm', '.wmv', '.m4v'] },
    zip: { words: ['zip', 'zips', 'archive', 'archives', 'rar'], exts: ['.zip', '.rar', '.7z', '.tar', '.gz'] },
    document: { words: ['document', 'documents', 'doc', 'docs', 'file', 'files'], exts: ['.pdf', '.docx', '.doc', '.odt', '.rtf', '.txt', '.md', '.xlsx', '.xls', '.csv', '.pptx', '.ppt'] },
};

/** File types a request names: { exts: Set | null, labels: [], used: Set }. "documents" counts only when nothing narrower is said. */
function typesAsked(ws) {
    const used = new Set();
    const exts = new Set();
    const labels = [];
    for (const [key, t] of Object.entries(TYPES)) {
        if (key === 'document') {
            continue;
        }
        const hit = t.words.find((w) => (w.includes(' ') ? ` ${ws.join(' ')} `.includes(` ${w} `) : ws.includes(w)));
        if (hit) {
            t.exts.forEach((e) => exts.add(e));
            labels.push(key);
            t.words.forEach((w) => used.add(w));
        }
    }
    if (!exts.size && ws.some((w) => /^(document|documents|doc|docs)$/.test(w))) {
        TYPES.document.exts.forEach((e) => exts.add(e));
        labels.push('document');
    }
    TYPES.document.words.forEach((w) => used.add(w));
    return { exts: exts.size ? exts : null, labels, used };
}

/* ---------- topic words ---------- */

const STOP = new Set(`a an the my me mine i i'm im we our your you yours it its this that these those of for to from in on at by with about
regarding related relating around into onto and or all any every each some some one find found search look looking locate show get give
fetch open where wheres where's is are was were be been which what whats who whom whose when how please pls plz kindly can could would
will shall should may might must do does did done have has had just also only there here file files folder folders stuff thing things
copy copies version versions old new final latest newest recent recently most last one ones yesterday today week month year days ago
downloaded download saved save kept put made created sent received got mera meri mere mujhe hai hain tha thi kahan kaha kidhar dhundo
dhoondo dhund dhoondh khojo dikhao dikha batao bata wala wali wale ka ki ke ko se mein me par aur ya sab saare sare jo kya kyu kyun
karo kar kardo do de dena chahiye nikalo laao lao everything anything something need want needed wanted keep ready prepare prepared
gather collect bring together place one liye ek rakh rakho jagah chahiye saath bhi kuch koi isko usko inko unko`.split(/\s+/));

// Words that describe a document but are not worth requiring.
const SOFT = new Set(['college', 'school', 'university', 'uni', 'official', 'original', 'scanned', 'signed', 'soft', 'hard', 'updated', 'pdf', 'personal', 'main', 'proper', 'full', 'complete']);

/** The words of a request left once kinds, types, times and folder names are taken out: { terms, soft }. */
function topicWords(text, { extraUsed = [] } = {}) {
    const ws = words(text);
    const used = new Set(extraUsed);
    for (const key of kindsAsked(ws)) {
        for (const a of KINDS[key].ask) {
            a.split(' ').forEach((w) => used.add(w));
        }
    }
    const types = typesAsked(ws);
    types.used.forEach((w) => used.add(w));
    const terms = [];
    const soft = [];
    for (const w of ws) {
        if (used.has(w) || STOP.has(w) || w.length < 2) {
            continue;
        }
        if (MONTH_WORDS[w] !== undefined) {
            continue;
        }
        if (/^(downloads|desktop|documents|onedrive|pictures)$/.test(w)) {
            continue;
        }
        // Kind words with a typo ("resum") are not topics.
        if (kindsAsked([w]).length) {
            continue;
        }
        if (SOFT.has(w)) {
            soft.push(w);
        } else if (/^\d{4}$/.test(w) && /^(19|20)/.test(w)) {
            soft.push(w);
        } else {
            terms.push(w.replace(/[^\p{L}\p{N}.\-]/gu, ''));
        }
    }
    return { terms: [...new Set(terms.filter(Boolean))], soft: [...new Set(soft)] };
}

/** Whether the request asks for many ("all", "every", plural kind or type words). */
function wantsMany(text) {
    const ws = words(text);
    if (ws.some((w) => /^(all|every|sab|saare|sare|sabhi|list|each)$/.test(w))) {
        return true;
    }
    return ws.some((w) => /^(invoices|bills|receipts|certificates|pdfs|resumes|cvs|marksheets|documents|photos|tickets|files|transcripts|offers|letters|screenshots|bookings)$/.test(w));
}

/** The person's folder a request is about, if it names one ("in my downloads", "on desktop"). */
function scopeAsked(text) {
    const ws = words(text);
    const f = folderWord(ws);
    if (f === 'documents' && !/\b(in|inside|from) (my )?documents\b|\bdocuments folder\b|\bmy documents\b/.test(` ${ws.join(' ')} `)) {
        // "documents" is usually the type, not the folder.
        return /\bdownloaded\b/.test(ws.join(' ')) ? 'downloads' : undefined;
    }
    if (!f && ws.includes('downloaded')) {
        return 'downloads';
    }
    if (!f && ws.includes('onedrive')) {
        return 'onedrive';
    }
    return f;
}

module.exports = { parseWhen, typesAsked, topicWords, wantsMany, scopeAsked, TYPES, DAY, startOfDay };
