'use strict';

/**
 * A clear name for a document from what it says, only when sure:
 *   invoice      "2026-11-14 Amazon INV-123 ₹1,299.pdf"
 *   resume       "Resume - Ananya Sharma (2026-11).pdf"
 *   marksheet    "Marksheet - Semester 4 (2023).pdf"
 *   certificate  "Certificate - Machine Learning - Coursera (2025-03).pdf"
 * Each returns { name } or { why } saying what was missing.
 */

const { readInvoice, invoiceName, datesIn } = require('./invoice');
const { safeName } = require('./common');

const HEADINGS = /^(resume|résumé|curriculum vitae|cv|bio-?data|profile|contact|objective|career objective|summary|professional summary|education|skills|experience|work experience|projects|personal details|declaration|address|page \d+)$/i;

const titleCase = (s) =>
    s
        .toLowerCase()
        .split(/\s+/)
        .map((w) => (w.length ? w[0].toUpperCase() + w.slice(1) : w))
        .join(' ');

/** The person's name at the top of a resume, or ''. */
function resumePerson(text) {
    const lines = String(text).split(/\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    for (const line of lines.slice(0, 40)) {
        const m = line.match(/^(?:full )?name\s*[:\-]\s*([\p{L} .'-]{3,40})$/iu);
        if (m && /^\p{L}+(?:[ .'-]+\p{L}+){1,3}\.?$/u.test(m[1].trim())) {
            return titleCase(m[1].trim().replace(/\.$/, ''));
        }
    }
    for (const line of lines.slice(0, 6)) {
        const clean = line.replace(/[|•·,]+.*$/, '').trim();
        if (HEADINGS.test(clean) || /\d|@|https?:|www\.|\+/.test(clean)) {
            continue;
        }
        const parts = clean.split(' ');
        if (parts.length >= 2 && parts.length <= 4 && parts.every((p) => /^\p{Lu}[\p{L}'.-]*$/u.test(p) || /^\p{Lu}+$/u.test(p))) {
            return titleCase(clean);
        }
    }
    return '';
}

const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };

/** "Semester 4", "Class 12", "SSC", "HSC", or ''. */
function examOf(text) {
    const s = String(text);
    let m = s.match(/\b(?:semester|sem)[\s.\-:]*([ivx]{1,4}|\d{1,2})\b/i) || s.match(/\b([ivx]{1,4}|\d{1,2})(?:st|nd|rd|th)?\s+semester\b/i);
    if (m) {
        const v = m[1].toLowerCase();
        const n = ROMAN[v] || Number(v);
        if (n >= 1 && n <= 12) {
            return `Semester ${n}`;
        }
    }
    m = s.match(/\bclass\s*[-:]?\s*(x|xii|10|12|10th|12th)\b/i) || s.match(/\b(10th|12th)\s+(?:class|standard|grade)\b/i);
    if (m) {
        const v = m[1].toLowerCase().replace('th', '');
        return v === 'x' || v === '10' ? 'Class 10' : 'Class 12';
    }
    m = s.match(/\b(SSC|HSC|SSLC|CBSE|ICSE|AISSE|AISSCE)\b/);
    if (m) {
        return m[1].toUpperCase();
    }
    m = s.match(/\b(first|second|third|final|1st|2nd|3rd|4th)\s+year\b/i);
    if (m) {
        return `${titleCase(m[1])} Year`;
    }
    return '';
}

/** The exam year: a year next to "examination/exam/held in/year", else the latest year in the text (not in the future). */
function examYear(text, now = Date.now()) {
    const s = String(text);
    const thisYear = new Date(now).getFullYear();
    const m = s.match(/\b(?:examination|exam|held in|year of passing|month (?:&|and) year|session)\b[^\n]{0,40}?\b((?:19|20)\d{2})\b/i);
    if (m && +m[1] <= thisYear) {
        return m[1];
    }
    const years = [...s.matchAll(/\b((?:19|20)\d{2})\b/g)].map((x) => +x[1]).filter((y) => y <= thisYear && y >= 1980);
    return years.length ? String(Math.max(...years)) : '';
}

const ISSUERS = ['Coursera', 'Udemy', 'NPTEL', 'Swayam', 'edX', 'LinkedIn Learning', 'Google', 'Microsoft', 'AWS', 'Amazon Web Services', 'IBM', 'Oracle', 'Cisco', 'Meta', 'HackerRank', 'freeCodeCamp', 'Kaggle', 'Infosys Springboard', 'Great Learning', 'Simplilearn', 'NASSCOM', 'Udacity', 'DataCamp', 'Salesforce', 'Red Hat', 'Scaler', 'upGrad', 'Internshala', 'Unstop', 'Smart India Hackathon'];

function certificateParts(text) {
    const s = String(text).replace(/\r/g, '');
    let course = '';
    const pats = [
        /(?:for (?:successfully )?(?:completing|completion of|having completed)|has (?:successfully )?completed|completed (?:the )?(?:course|program(?:me)?|training)?(?: on| in| titled)?|for participating in|for participation in|course(?: titled)?|for the course|in recognition of (?:completing|completion of))\s*[:"“]?\s*(?:the\s+)?(?:course\s+|program(?:me)?\s+)?["“]?([A-Z][^\n"”]{3,70})/,
    ];
    for (const re of pats) {
        const m = s.match(re);
        if (m) {
            course = m[1].replace(/\s+(?:on|with|from|offered by|by|conducted by|authorized by|an online)\b.*$/i, '').replace(/[.,;:]+$/, '').trim();
            break;
        }
    }
    const issuer = ISSUERS.find((i) => new RegExp(`\\b${i.replace(/ /g, '\\s+')}\\b`, 'i').test(s)) || '';
    const dates = datesIn(s);
    return { course, issuer, date: dates.length ? dates[dates.length - 1].date : null };
}

const month = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/**
 * A better name for a document of kind `kind` with text `text`. `ext` keeps the extension; `fileTime` dates a resume.
 * @returns {{ name?: string, why?: string }}
 */
function nameFor(kind, text, { ext, fileName = '', fileTime = Date.now(), now = Date.now() } = {}) {
    if (kind === 'invoice') {
        const info = readInvoice(text, fileName);
        if (!info.invoice) {
            return { why: 'it does not read like an invoice' };
        }
        const name = invoiceName(info, ext);
        if (!name) {
            const missing = ['date', 'vendor', 'total'].filter((k) => !info[k]);
            return { why: `could not find its ${missing.join(' and ')}` };
        }
        return { name: safeName(name) };
    }
    if (kind === 'resume') {
        const person = resumePerson(text);
        return person ? { name: safeName(`Resume - ${person} (${month(new Date(fileTime))})${ext}`) } : { why: 'could not find whose resume it is' };
    }
    if (kind === 'marksheet') {
        const exam = examOf(text);
        const year = examYear(text, now);
        if (!exam || !year) {
            return { why: `could not find ${!exam ? 'which exam' : 'the year'}` };
        }
        return { name: safeName(`Marksheet - ${exam} (${year})${ext}`) };
    }
    if (kind === 'certificate') {
        const p = certificateParts(text);
        if (!p.course || (!p.issuer && !p.date)) {
            return { why: !p.course ? 'could not find what the certificate is for' : 'could not find who gave it or when' };
        }
        const bits = ['Certificate', p.course.slice(0, 60)];
        if (p.issuer) {
            bits.push(p.issuer);
        }
        return { name: safeName(`${bits.join(' - ')}${p.date ? ` (${month(p.date)})` : ''}${ext}`) };
    }
    return { why: 'not a kind Fyx renames' };
}

module.exports = { nameFor, resumePerson, examOf, examYear, certificateParts };
