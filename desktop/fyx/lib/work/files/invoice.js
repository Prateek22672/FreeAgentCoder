'use strict';

/**
 * What an invoice or receipt says: number, date, vendor, total, currency and GSTIN, from its text. Indian formats first
 * (₹ / Rs. / INR, 1,23,456.00, dd/mm/yyyy, 14-Nov-2026, GSTIN with its check digit) and the common generic ones ($, €, £,
 * "Nov 14, 2026", 2026-11-14). Each field is found by its label first and only then by shape, and the result says how
 * sure it is: a rename happens only when date, vendor and total are all found.
 */

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';

// Known sellers people buy from, as they should appear in a file name.
const BRANDS = [
    ['Amazon', /\bamazon(\.in|\.com| pay| seller services| retail)?\b/i],
    ['Flipkart', /\bflipkart\b/i],
    ['Myntra', /\bmyntra\b/i],
    ['Swiggy', /\bswiggy\b/i],
    ['Zomato', /\bzomato\b/i],
    ['Blinkit', /\bblinkit\b/i],
    ['Zepto', /\bzepto\b/i],
    ['BigBasket', /\bbig ?basket\b/i],
    ['Nykaa', /\bnykaa\b/i],
    ['Ajio', /\bajio\b/i],
    ['Meesho', /\bmeesho\b/i],
    ['Croma', /\bcroma\b/i],
    ['Reliance Digital', /\breliance digital\b/i],
    ['Tata CLiQ', /\btata cliq\b/i],
    ['Decathlon', /\bdecathlon\b/i],
    ['IKEA', /\bikea\b/i],
    ['Uber', /\buber\b/i],
    ['Ola', /\bola (cabs|money|electric)\b|\bani technologies\b/i],
    ['Rapido', /\brapido\b/i],
    ['IRCTC', /\birctc\b/i],
    ['MakeMyTrip', /\bmakemytrip\b/i],
    ['Goibibo', /\bgoibibo\b/i],
    ['Cleartrip', /\bcleartrip\b/i],
    ['IndiGo', /\bindigo\b|\binterglobe aviation\b/i],
    ['Air India', /\bair india\b/i],
    ['Airtel', /\bairtel\b|\bbharti\b/i],
    ['Jio', /\bjio\b|\breliance jio\b/i],
    ['Vi', /\bvodafone idea\b/i],
    ['BSNL', /\bbsnl\b/i],
    ['ACT Fibernet', /\bact fibernet\b|\batria convergence\b/i],
    ['Netflix', /\bnetflix\b/i],
    ['Spotify', /\bspotify\b/i],
    ['YouTube', /\byoutube premium\b/i],
    ['Google', /\bgoogle (cloud|workspace|play|one|llc|india)\b/i],
    ['Apple', /\bapple (inc|india|services|media)\b|\bitunes\b/i],
    ['Microsoft', /\bmicrosoft\b/i],
    ['Adobe', /\badobe\b/i],
    ['AWS', /\bamazon web services\b|\baws\b/i],
    ['GitHub', /\bgithub\b/i],
    ['Vercel', /\bvercel\b/i],
    ['DigitalOcean', /\bdigitalocean\b/i],
    ['Hostinger', /\bhostinger\b/i],
    ['GoDaddy', /\bgodaddy\b/i],
    ['Namecheap', /\bnamecheap\b/i],
    ['Paytm', /\bpaytm\b/i],
    ['PhonePe', /\bphonepe\b/i],
    ['Apollo Pharmacy', /\bapollo pharmacy\b/i],
    ['PharmEasy', /\bpharmeasy\b/i],
    ['1mg', /\b1mg\b/i],
    ['BookMyShow', /\bbookmyshow\b/i],
    ['Udemy', /\budemy\b/i],
    ['Coursera', /\bcoursera\b/i],
];

const FREE_MAIL = /^(gmail|yahoo|outlook|hotmail|live|icloud|rediffmail|proton|protonmail|aol|zoho)$/i;

/** "1,23,456.00" → 123456; "1.234,50" (European) → 1234.5. NaN when it is not an amount. */
function parseAmount(s) {
    let t = String(s).replace(/\s/g, '');
    if (/^\d{1,3}(\.\d{3})+,\d{2}$/.test(t)) {
        t = t.replace(/\./g, '').replace(',', '.');
    } else {
        t = t.replace(/,/g, '');
    }
    return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

/** 123456.5 → "1,23,456.50" (Indian grouping) or "123,456.50". */
function formatAmount(n, currency = 'INR') {
    const fixed = Math.abs(n).toFixed(2);
    let [int, frac] = fixed.split('.');
    if (currency === 'INR') {
        const last3 = int.slice(-3);
        const rest = int.slice(0, -3);
        int = rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${last3}` : last3;
    } else {
        int = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }
    return frac === '00' ? int : `${int}.${frac}`;
}

const SYMBOL = { INR: '₹', USD: '$', EUR: '€', GBP: '£' };

function currencyOf(token) {
    const t = String(token || '').toLowerCase().replace(/\s/g, '');
    if (!t) {
        return '';
    }
    if (t === '₹' || t.startsWith('rs') || t === 'inr' || t === '₨') {
        return 'INR';
    }
    if (t === '$' || t === 'usd' || t === 'us$') {
        return 'USD';
    }
    if (t === '€' || t === 'eur') {
        return 'EUR';
    }
    if (t === '£' || t === 'gbp') {
        return 'GBP';
    }
    return '';
}

/* ---------- dates ---------- */

function validDate(y, m, d) {
    if (y < 1990 || y > 2100 || m < 0 || m > 11 || d < 1 || d > 31) {
        return null;
    }
    const date = new Date(y, m, d);
    return date.getMonth() === m ? date : null;
}

const fullYear = (y) => (y < 100 ? 2000 + y : y);

/** Every date in a piece of text, with where it starts: [{ date, at }]. `usFirst` reads 03/04 as March 4. */
function datesIn(text, { usFirst = false } = {}) {
    const out = [];
    const s = String(text);
    const push = (date, at) => date && out.push({ date, at });
    for (const m of s.matchAll(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/g)) {
        push(validDate(+m[1], +m[2] - 1, +m[3]), m.index);
    }
    for (const m of s.matchAll(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/g)) {
        const a = +m[1];
        const b = +m[2];
        const y = fullYear(+m[3]);
        let date;
        if (a > 12) {
            date = validDate(y, b - 1, a);
        } else if (b > 12) {
            date = validDate(y, a - 1, b);
        } else {
            date = usFirst ? validDate(y, a - 1, b) : validDate(y, b - 1, a);
        }
        push(date, m.index);
    }
    const dm = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-./,]*(?:of\\s+)?${MONTH_RE}[\\s\\-./,']*(\\d{4}|\\d{2})\\b`, 'gi');
    for (const m of s.matchAll(dm)) {
        push(validDate(fullYear(+m[3]), MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1]), m.index);
    }
    const md = new RegExp(`\\b${MONTH_RE}[\\s.]+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, 'gi');
    for (const m of s.matchAll(md)) {
        push(validDate(+m[3], MONTHS[m[1].slice(0, 3).toLowerCase()], +m[2]), m.index);
    }
    return out.sort((a, b) => a.at - b.at);
}

/* ---------- GSTIN ---------- */

const GSTIN_RE = /\b(\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b/g;
const GST_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** The GSTIN check digit is right (Luhn mod 36 over the first 14 characters). */
function gstinValid(g) {
    if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) {
        return false;
    }
    let sum = 0;
    for (let i = 0; i < 14; i++) {
        const product = GST_CHARS.indexOf(g[i]) * ((i % 2) + 1);
        sum += Math.floor(product / 36) + (product % 36);
    }
    return GST_CHARS[(36 - (sum % 36)) % 36] === g[14];
}

/* ---------- the fields ---------- */

const AMOUNT = '(₹|rs\\.?|inr|₨|\\$|usd|us\\$|€|eur|£|gbp)?\\s*([0-9]{1,3}(?:,[0-9]{2,3})+(?:\\.[0-9]{1,2})?|[0-9]+(?:\\.[0-9]{1,2})?)\\s*(inr|usd|eur|gbp|/-)?';
// A line of column names ("Description Qty Unit Price Net Amount") is a table head, not a total.
const TABLE_HEAD = /\b(description|qty|quantity|unit price|rate|hsn|sac|particulars|sl\.? ?no|s\.? ?no|item)\b/gi;

// Labels for the amount to pay, best first.
const TOTAL_LABELS = [
    [/\b(grand total|total amount payable|amount payable|net payable|total payable|net amount payable|invoice total|total invoice (value|amount)|amount due|balance due|total due|you paid|amount paid|total paid|order total|total \(incl(uding)?\.? (of )?(all )?tax(es)?\)|total incl(uding)?\.? (gst|tax)|total amount \(incl)/i, 3],
    [/\b(total amount|net amount|total value|total \(?(inr|₹|rs\.?|usd)\)?|bill amount|amount \(inr\)|total rs)\b/i, 2],
    [/\btotal\b(?!\s*(tax|gst|cgst|sgst|igst|discount|qty|quantity|items?|weight|savings?|mrp|taxable))/i, 1],
];
const NOT_TOTAL = /\b(sub ?-?total|taxable (value|amount)|total tax|total discount|total savings|you saved|total qty|total items|total quantity|cgst|sgst|igst|cess)\b/i;

function amountsIn(line) {
    const out = [];
    const re = new RegExp(AMOUNT, 'gi');
    for (const m of line.matchAll(re)) {
        const value = parseAmount(m[2]);
        if (!Number.isFinite(value)) {
            continue;
        }
        const raw = m[2];
        // A percentage, a year alone, a long code (phone, account) is not an amount.
        const after = line.slice(m.index + m[0].length, m.index + m[0].length + 2);
        if (/^\s*%/.test(after)) {
            continue;
        }
        const cur = currencyOf(m[1] || m[3]);
        if (!cur && !raw.includes('.') && !raw.includes(',') && (raw.length > 7 || /^(19|20)\d\d$/.test(raw))) {
            continue;
        }
        out.push({ value, currency: cur, at: m.index, raw: m[0].trim() });
    }
    return out;
}

function findTotal(lines) {
    let best = null;
    lines.forEach((line, i) => {
        if (NOT_TOTAL.test(line) && !/\bgrand total\b/i.test(line)) {
            return;
        }
        if ((line.match(TABLE_HEAD) || []).length >= 2) {
            return;
        }
        for (const [re, rank] of TOTAL_LABELS) {
            const m = line.match(re);
            if (!m) {
                continue;
            }
            // The amount after the label on its line, else the first amount on the next line.
            let amounts = amountsIn(line.slice(m.index + m[0].length));
            if (!amounts.length && lines[i + 1] !== undefined) {
                amounts = amountsIn(lines[i + 1]);
            }
            if (amounts.length) {
                const a = amounts[amounts.length - 1];
                const pick = amounts.length > 1 && amounts.some((x) => x.currency) ? amounts.filter((x) => x.currency).pop() : a;
                if (pick.value > 0 && (!best || rank > best.rank || (rank === best.rank && pick.value >= best.value))) {
                    best = { ...pick, rank, line: i };
                }
            }
            break;
        }
    });
    return best;
}

function findNumber(lines) {
    const labels = [
        [/\b(tax invoice|invoice|inv|bill|receipt|document|credit note)\s*(no\.?|number|num|#|id|ref(erence)?)\s*[:.#-]?\s*/i, 3],
        [/\b(order|transaction|txn|booking)\s*(no\.?|number|#|id)\s*[:.#-]?\s*/i, 1],
    ];
    let best = null;
    lines.forEach((line, i) => {
        for (const [re, rank] of labels) {
            const m = line.match(re);
            if (!m) {
                continue;
            }
            const rest = line.slice(m.index + m[0].length);
            const candidates = [rest, lines[i + 1] || ''];
            for (const c of candidates) {
                const v = c.match(/^\s*[:#]?\s*([A-Z0-9](?:[A-Z0-9/_\-]{0,30}[A-Z0-9])?)\b/i);
                if (v && /\d/.test(v[1]) && !datesIn(v[1]).length && !gstinValid(v[1].toUpperCase())) {
                    if (!best || rank > best.rank) {
                        best = { value: v[1], rank };
                    }
                    break;
                }
            }
        }
    });
    return best && best.value;
}

function findDate(lines, text, usFirst) {
    const labelled = /\b(invoice date|inv\.? date|bill date|date of (invoice|issue|bill)|issue(d)? (on|date)|order date|receipt date|transaction date|payment date|dated|date)\b/i;
    for (let i = 0; i < lines.length; i++) {
        const m = lines[i].match(labelled);
        if (!m) {
            continue;
        }
        if (/\b(due|delivery|expiry|birth|joining|supply) date\b/i.test(lines[i])) {
            continue;
        }
        const here = datesIn(lines[i].slice(m.index), { usFirst });
        if (here.length) {
            return here[0].date;
        }
        const next = datesIn(lines[i + 1] || '', { usFirst });
        if (next.length) {
            return next[0].date;
        }
    }
    const all = datesIn(text, { usFirst });
    return all.length ? all[0].date : null;
}

function shortCompany(name) {
    return name
        .replace(/\b(private|pvt\.?|limited|ltd\.?|llp|inc\.?|llc|corp(oration)?\.?|co\.|company|india|opc)\b/gi, '')
        .replace(/[.,]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .split(' ')
        .slice(0, 3)
        .join(' ');
}

function findVendor(lines, text) {
    const top = lines.slice(0, 60).join('\n');
    // A known brand anywhere near the top, or a "sold by" line.
    let best = null;
    for (const [name, re] of BRANDS) {
        const m = top.match(re);
        if (m && (!best || m.index < best.at)) {
            best = { name, at: m.index, how: 'brand' };
        }
    }
    if (best) {
        return best;
    }
    for (const line of lines.slice(0, 80)) {
        const m = line.match(/\b(sold by|seller|vendor|supplier|billed by|issued by|from|merchant|store name|company name)\s*[:\-]\s*(.{3,60})$/i);
        if (m) {
            const v = m[2].replace(/,.*$/, '').trim();
            if (/[a-z]{2}/i.test(v) && !/\d{5,}/.test(v)) {
                return { name: shortCompany(v) || v, at: 0, how: 'label' };
            }
        }
    }
    // A company-looking line near the top that is not the buyer's.
    let buyer = 0;
    for (const line of lines.slice(0, 25)) {
        if (/\b(bill(ed)? to|ship(ped)? to|buyer|customer|deliver(ed)? to|sold to)\b/i.test(line)) {
            buyer = 4;
            continue;
        }
        if (buyer > 0) {
            buyer--;
            continue;
        }
        if (/\b(pvt\.? ?ltd|private limited|limited|ltd\.?|llp|inc\.?|llc|corporation|technologies|enterprises|traders|stores?|services|solutions|industries|mart|retail)\b/i.test(line) && line.length <= 70 && !/\b(invoice|gstin|pan|cin|address|phone|email)\b/i.test(line)) {
            const v = shortCompany(line.replace(/^[^A-Za-z]+/, ''));
            if (v.length >= 3) {
                return { name: v, at: 0, how: 'company line' };
            }
        }
    }
    const mail = text.match(/\b[\w.+-]+@([a-z0-9-]+)\.(?:[a-z.]{2,})\b/i);
    if (mail && !FREE_MAIL.test(mail[1])) {
        const d = mail[1];
        return { name: d.charAt(0).toUpperCase() + d.slice(1), at: 0, how: 'email' };
    }
    return null;
}

/**
 * The fields of an invoice in `text`.
 * @returns {{ invoice: boolean, confident: boolean, number?: string, date?: Date, vendor?: string, total?: number,
 *   currency?: string, gstin?: string, gstins: string[], why: string[] }}
 */
function readInvoice(text, fileName = '') {
    const s = String(text || '').replace(/\r/g, '');
    const lines = s.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const why = [];
    const titled = /\b(tax invoice|invoice|bill of supply|cash memo|receipt|payment receipt|retail invoice|e-?bill)\b/i.test(lines.slice(0, 40).join('\n')) || /\b(invoice|receipt|bill)\b/i.test(fileName);
    const anyCurrency = s.match(/₹|\brs\.?\s?\d|\binr\b|\$\s?\d|\busd\b|€|\beur\b|£|\bgbp\b/i);
    let currency = anyCurrency ? currencyOf(anyCurrency[0].replace(/[\d\s]/g, '')) : '';
    const usFirst = currency === 'USD' && !/₹|\binr\b|\brs\.?\b/i.test(s);
    const total = findTotal(lines);
    if (total && total.currency) {
        currency = total.currency;
    }
    const number = findNumber(lines);
    const date = findDate(lines, s, usFirst);
    const vendor = findVendor(lines, s);
    const gstins = [...new Set([...s.toUpperCase().matchAll(GSTIN_RE)].map((m) => m[1]))];
    const valid = gstins.filter(gstinValid);
    if (titled) {
        why.push('says invoice/receipt');
    }
    if (total) {
        why.push(`total ${currency ? SYMBOL[currency] || currency : ''}${formatAmount(total.value, currency || 'INR')}`);
    }
    if (valid.length) {
        why.push('has a GSTIN');
    }
    const invoice = !!(titled && total && (date || number || valid.length));
    return {
        invoice,
        confident: !!(invoice && date && vendor && total),
        number: number || undefined,
        date: date || undefined,
        vendor: vendor ? vendor.name : undefined,
        vendorHow: vendor ? vendor.how : undefined,
        total: total ? total.value : undefined,
        currency: currency || undefined,
        gstin: valid[0],
        gstins: valid,
        why,
    };
}

/** "2026-11-14 Amazon INV-123 ₹1,299.pdf" from what readInvoice found (undefined unless it is confident). */
function invoiceName(info, ext) {
    if (!info || !info.confident) {
        return undefined;
    }
    const d = info.date;
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const cur = info.currency || 'INR';
    const money = `${SYMBOL[cur] || `${cur} `}${formatAmount(info.total, cur)}`;
    const parts = [day, info.vendor];
    if (info.number) {
        parts.push(info.number.replace(/[\\/:*?"<>|]/g, '-'));
    }
    parts.push(money);
    return `${parts.join(' ')}${ext}`;
}

module.exports = { readInvoice, invoiceName, parseAmount, formatAmount, datesIn, gstinValid, MONTHS, MONTH_RE, SYMBOL };
