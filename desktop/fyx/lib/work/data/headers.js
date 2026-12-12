'use strict';

/**
 * Column headings mean the same thing under many names: "Name", "Full name", "Candidate name"; "Email", "E-mail ID",
 * "Mail id"; "Phone", "Mobile", "Contact no.". canonicalField() gives the common field a heading means (or null), so
 * lists from different people can be merged and compared column by column.
 */

const SYNONYMS = {
    name: [
        'name', 'full name', 'fullname', 'candidate name', 'candidate', 'candidates', 'student name', 'student', 'employee name',
        'applicant name', 'applicant', 'customer name', 'customer', 'client name', 'client', 'contact name', 'contact person',
        'person name', 'person', 'member name', 'member', 'participant name', 'participant', 'attendee name', 'attendee',
        'guest name', 'guest', 'naam', 'नाम', 'your name', 'name of candidate', 'name of the candidate', 'name of student',
        'name of the student', 'name of employee', 'candidate full name', 'student full name', 'lead name', 'lead',
    ],
    first_name: ['first name', 'firstname', 'fname', 'given name', 'first'],
    last_name: ['last name', 'lastname', 'lname', 'surname', 'family name', 'last'],
    email: [
        'email', 'e mail', 'emails', 'email id', 'e mail id', 'emailid', 'email ids', 'mail id', 'mailid', 'mail', 'email address',
        'e mail address', 'gmail', 'gmail id', 'ईमेल', 'email id s', 'mail address',
    ],
    phone: [
        'phone', 'phone no', 'phone number', 'phone num', 'phone nos', 'mobile', 'mobile no', 'mobile number', 'mob', 'mob no',
        'mobile num', 'contact', 'contact no', 'contact number', 'contact num', 'cell', 'cell no', 'cell phone', 'cellphone',
        'whatsapp', 'whatsapp no', 'whatsapp number', 'tel', 'telephone', 'ph', 'ph no', 'phone mobile', 'mobile phone',
        'फ़ोन', 'फोन', 'मोबाइल', 'contact details', 'mobile no s', 'phone no s',
    ],
    city: ['city', 'location', 'town', 'current location', 'current city', 'place', 'शहर', 'city town', 'base location'],
    state: ['state', 'province', 'राज्य'],
    country: ['country', 'nation'],
    pincode: ['pincode', 'pin', 'pin code', 'zip', 'zip code', 'zipcode', 'postal code', 'postcode'],
    address: ['address', 'full address', 'residential address', 'current address', 'permanent address', 'पता', 'addr'],
    company: [
        'company', 'company name', 'organisation', 'organization', 'org', 'employer', 'firm', 'current company',
        'current employer', 'organisation name', 'organization name', 'business', 'business name', 'firm name',
    ],
    role: ['designation', 'role', 'position', 'title', 'job title', 'current designation', 'post', 'job role'],
    college: ['college', 'college name', 'university', 'institute', 'institution', 'school', 'school name', 'university name', 'institute name'],
    degree: ['degree', 'qualification', 'education', 'highest qualification', 'course', 'stream', 'branch'],
    experience: ['experience', 'exp', 'total experience', 'years of experience', 'yoe', 'work experience', 'total exp', 'exp yrs', 'experience years', 'experience in years'],
    ctc: ['ctc', 'current ctc', 'salary', 'current salary', 'package', 'ctc lpa', 'current ctc lpa'],
    notice: ['notice period', 'np', 'notice'],
    dob: ['dob', 'date of birth', 'birth date', 'birthday', 'd o b'],
    gender: ['gender', 'sex'],
    age: ['age'],
    status: ['status', 'stage', 'result', 'current status'],
    notes: ['notes', 'note', 'remarks', 'remark', 'comments', 'comment', 'feedback'],
    serial: ['sr no', 's no', 'sl no', 'serial no', 'serial number', 'sno', 'srno', 'sr', 'no', '#', 's n', 'sr no.'],
    id: ['id', 'roll no', 'roll number', 'employee id', 'emp id', 'candidate id', 'application id', 'reg no', 'registration no', 'registration number', 'student id', 'enrollment no', 'enrolment no'],
    date: ['date', 'applied on', 'application date', 'date applied', 'timestamp', 'created', 'created on', 'added on'],
    amount: ['amount', 'amt', 'total', 'price', 'fees', 'fee', 'cost', 'value', 'payment', 'amount inr', 'amount rs', 'total amount'],
    linkedin: ['linkedin', 'linkedin profile', 'linkedin url', 'linkedin id'],
    website: ['website', 'url', 'link', 'web', 'site', 'web site', 'homepage', 'links'],
};

const LOOKUP = new Map();
for (const [field, names] of Object.entries(SYNONYMS)) {
    for (const n of names) {
        LOOKUP.set(n, field);
    }
}

const PERSON_QUALIFIERS = new Set([
    'candidate', 'student', 'employee', 'applicant', 'customer', 'client', 'member', 'participant', 'attendee', 'guest',
    'person', 'full', 'your', 'contact', 'lead',
]);

/** "E-mail ID:" → "e mail id". Keeps Devanagari and other letters; drops punctuation. */
function normHeader(header) {
    return String(header || '')
        .normalize('NFKC')
        .toLowerCase()
        .replace(/\(s\)/g, ' s')
        .replace(/[^\p{L}\p{M}\p{N}#]+/gu, ' ')
        .trim()
        .replace(/\s+/g, ' ');
}

/** The common field a heading means ("Mail id" → "email"), or null when it is its own thing. */
function canonicalField(header) {
    const h = normHeader(header);
    if (!h) {
        return null;
    }
    if (LOOKUP.has(h)) {
        return LOOKUP.get(h);
    }
    const words = h.split(' ');
    if (/\be ?mail\b|\bmail id\b|\bemail/.test(h)) {
        return 'email';
    }
    if (/\b(mobile|phone|whatsapp|cell|telephone)\b|\bcontact (no|number|num)\b|\bmob no\b/.test(h)) {
        return 'phone';
    }
    if (words.includes('name') && words.some((w) => PERSON_QUALIFIERS.has(w))) {
        return 'name';
    }
    if (/\bfirst name\b/.test(h)) {
        return 'first_name';
    }
    if (/\b(last name|surname)\b/.test(h)) {
        return 'last_name';
    }
    return null;
}

/** Whether a heading is one people commonly use (helps tell a header row from a data row). */
function isKnownHeader(header) {
    const h = normHeader(header);
    return LOOKUP.has(h) || canonicalField(header) !== null;
}

/**
 * The index of the column a word from a request means ("marks", "email id", "city"), or -1. Exact heading first, then
 * the same common field, then a heading that starts with or contains the word.
 */
function findColumn(columns, wanted) {
    const w = normHeader(wanted);
    if (!w) {
        return -1;
    }
    const norm = columns.map(normHeader);
    let at = norm.indexOf(w);
    if (at >= 0) {
        return at;
    }
    const field = LOOKUP.get(w) || canonicalField(wanted);
    if (field) {
        at = columns.findIndex((c) => canonicalField(c) === field);
        if (at >= 0) {
            return at;
        }
    }
    const singular = w.replace(/(?<=\w{3})(es|s)$/, '');
    at = norm.findIndex((c) => c.startsWith(w) || c.startsWith(singular));
    if (at >= 0) {
        return at;
    }
    at = norm.findIndex((c) => c.split(' ').includes(w) || c.split(' ').includes(singular));
    return at;
}

module.exports = { SYNONYMS, normHeader, canonicalField, isKnownHeader, findColumn };
