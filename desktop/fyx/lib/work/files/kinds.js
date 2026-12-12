'use strict';

/**
 * The kinds of document people ask for by name ("my resume", "my marksheet", "my invoices"), how a request says them
 * (synonyms, plurals, common misspellings, a little Hinglish), how a file NAME shows them, and what their TEXT says
 * (signals; a kind is confirmed by text only when `need` different signals are there). Rules, not a model.
 */

const { nameWords, near } = require('./common');

/**
 * ask:   words in a request (matched with typo tolerance from 5 letters)
 * name:  regex on the file name's words (joined by spaces)
 * text:  regexes on the file's text; `need` of them must hit to call the text this kind
 */
const KINDS = {
    resume: {
        label: 'resume',
        folder: 'Resumes',
        ask: ['resume', 'resumes', 'résumé', 'cv', 'cvs', 'biodata', 'bio-data', 'curriculum vitae', 'resum'],
        name: /\b(resume|résumé|resumé|cv|curriculum vitae|bio ?data)\b/,
        text: [
            /\bcurriculum vitae\b|\bresume\b|\brésumé\b|\bbio-?data\b/i,
            /\b(work|professional) experience\b|\bexperience\b/i,
            /\beducation(al)? (qualification|background)?|\bacademic/i,
            /\b(technical )?skills\b/i,
            /\bcareer objective\b|\bobjective\b|\bprofessional summary\b|\bprofile summary\b/i,
            /\bprojects?\b/i,
            /\bI hereby declare\b|\bdeclaration\b/i,
            /\b(linkedin\.com|github\.com)\b|[\w.+-]+@[\w-]+\.[\w.]+/i,
            /\bcertifications?\b|\binternships?\b|\bhobbies\b|\blanguages known\b/i,
        ],
        need: 3,
    },
    marksheet: {
        label: 'marksheet',
        folder: 'Marksheets',
        ask: ['marksheet', 'marksheets', 'mark sheet', 'marks sheet', 'marks card', 'markscard', 'marks memo', 'memo', 'grade card', 'gradecard', 'grade sheet', 'transcript', 'transcripts', 'scorecard', 'score card', 'report card', 'result', 'results', 'consolidated marks', 'statement of marks'],
        name: /\b(mark ?sheets?|marks ?(card|memo|sheet|statement)?|memo|grade ?(card|sheet)|transcripts?|score ?card|report ?card|results?|sgpa|cgpa|semester|sem \d)\b/,
        text: [
            /\bstatement of (marks|grades)\b|\bmarks? ?sheet\b|\bgrade (card|sheet)\b|\bmemorandum of marks\b|\btranscript\b|\breport card\b/i,
            /\bmarks obtained\b|\bmax(imum)?\.? marks\b|\btotal marks\b|\bmarks secured\b/i,
            /\b[sc]gpa\b|\bgrade points?\b|\bcredits?\b/i,
            /\bsemester\b|\bsem\b|\bclass\s+(x|xii|10|12)\b|\bannual examination\b|\bexamination\b/i,
            /\broll (no|number)\b|\bregister(ed)? (no|number)\b|\benrol?ment (no|number)\b|\bseat (no|number)\b|\bhall ticket\b/i,
            /\buniversity\b|\bboard of\b|\bcollege\b|\binstitute\b|\bschool\b/i,
            /\b(pass|passed|fail|first class|distinction)\b|\bresult\b/i,
        ],
        need: 3,
    },
    invoice: {
        label: 'invoice',
        folder: 'Invoices',
        ask: ['invoice', 'invoices', 'invoce', 'invoces', 'invoic', 'invioce', 'bill', 'bills', 'receipt', 'receipts', 'reciept', 'reciepts', 'tax invoice', 'payment receipt', 'expense', 'expenses'],
        name: /\b(invoice|invoices|inv|receipt|receipts|tax invoice|bill|bills)\b/,
        text: [
            /\btax invoice\b|\binvoice\b|\bbill of supply\b|\bcash memo\b|\breceipt\b|\bbill\b/i,
            /\b(invoice|bill|receipt|order)\s*(no|number|num|#|id)\b/i,
            /\b(grand total|total amount|amount payable|net payable|amount due|balance due|total payable|amount paid|total)\b/i,
            /₹|\brs\.?\s?\d|\binr\b|\$\s?\d|€\s?\d|£\s?\d/i,
            /\bgstin\b|\bgst\b|\bcgst\b|\bsgst\b|\bigst\b|\bvat\b|\bhsn\b|\bsac\b|\btax\b/i,
            /\b(bill(ed)? to|ship(ped)? to|sold by|seller|buyer|customer)\b/i,
        ],
        need: 3,
    },
    offer: {
        label: 'offer letter',
        folder: 'Offer letters',
        ask: ['offer letter', 'offer letters', 'offerletter', 'appointment letter', 'joining letter', 'offer'],
        name: /\b(offer( letter)?|appointment( letter)?|joining letter|loi)\b/,
        text: [
            /\boffer letter\b|\bletter of (offer|appointment|intent)\b|\bappointment letter\b/i,
            /\bpleased to (offer|inform|appoint)\b|\bwe are delighted\b|\bhappy to offer\b/i,
            /\b(ctc|cost to company|annual compensation|gross salary|compensation|salary|stipend)\b/i,
            /\bdate of joining\b|\bjoining date\b|\breport(ing)? (on|to)\b|\bstart date\b/i,
            /\bdesignation\b|\bposition of\b|\brole of\b/i,
            /\bacceptance\b|\baccept this offer\b|\bsign(ed)? (and|&) return\b/i,
        ],
        need: 3,
    },
    certificate: {
        label: 'certificate',
        folder: 'Certificates',
        ask: ['certificate', 'certificates', 'certificat', 'certifcate', 'cert', 'certs', 'certification', 'certifications'],
        name: /\b(certificate|certificates|cert|certification|certified|completion)\b/,
        text: [
            /\bcertificate\b|\bcertification\b/i,
            /\bthis is to certify\b|\bis hereby (awarded|certified)\b|\bcertifies that\b/i,
            /\b(successfully )?complet(ed|ing|ion)\b|\bparticipat(ed|ion)\b|\bachievement\b|\bappreciation\b/i,
            /\bawarded to\b|\bpresented to\b|\bin recognition\b|\bgranted to\b/i,
            /\bcourse\b|\btraining\b|\bworkshop\b|\binternship\b|\bprogram(me)?\b|\bhackathon\b/i,
            /\bcredential( id)?\b|\bverify at\b|\bcertificate (no|number|id)\b/i,
        ],
        need: 2,
    },
    ticket: {
        label: 'travel booking',
        folder: 'Travel',
        ask: ['ticket', 'tickets', 'e-ticket', 'eticket', 'boarding pass', 'boarding passes', 'itinerary', 'flight', 'flights', 'train ticket', 'hotel booking', 'booking', 'bookings', 'reservation', 'pnr'],
        name: /\b(e ?ticket|tickets?|boarding( pass)?|itinerary|pnr|booking|reservation|hotel|flight|irctc|voucher)\b/,
        text: [
            /\be-?ticket\b|\bboarding pass\b|\bitinerary\b|\belectronic reservation slip\b|\bbooking (confirmation|id|reference)\b|\bhotel voucher\b/i,
            /\bpnr\b|\bbooking ref(erence)?\b|\bconfirmation (no|number|code)\b/i,
            /\bdepart(ure|s)?\b|\barriv(al|es)\b|\bboarding\b|\bgate\b|\bseat\b|\bcoach\b|\bberth\b/i,
            /\bflight\b|\btrain\b|\bbus\b|\bhotel\b|\bcheck-?in\b|\bcheck-?out\b/i,
            /\bpassenger\b|\bguest\b|\btraveller\b|\bnights?\b|\broom\b/i,
        ],
        need: 3,
    },
    idproof: {
        label: 'ID proof',
        folder: 'ID proofs',
        ask: ['aadhaar', 'aadhar', 'adhar', 'pan card', 'pan', 'passport', 'voter id', 'driving licence', 'driving license', 'id proof', 'id card'],
        name: /\b(aadhaa?r|adhar|e ?aadhaar|pan ?card|passport|voter ?id|driving ?licen[cs]e|dl|id ?proof)\b/,
        text: [
            /\baadhaa?r\b|\bunique identification authority\b|\bincome tax department\b|\bpermanent account number\b|\brepublic of india\b|\bpassport\b|\belection commission\b|\bdriving licen[cs]e\b/i,
            /\b\d{4}\s\d{4}\s\d{4}\b|\b[A-Z]{5}\d{4}[A-Z]\b/,
            /\bdate of birth\b|\bdob\b|\byear of birth\b/i,
            /\bgovernment of india\b|\bgovt\.? of india\b/i,
        ],
        need: 2,
    },
};

/** Kinds a request asks for (keys of KINDS), in the order said. */
function kindsAsked(ws) {
    const joined = ` ${ws.join(' ')} `;
    const out = [];
    for (const [key, kind] of Object.entries(KINDS)) {
        const hit = kind.ask.some((a) => (a.includes(' ') ? joined.includes(` ${a} `) : ws.some((w) => (a.length >= 5 ? near(w, [a]) : w === a))));
        if (hit) {
            out.push(key);
        }
    }
    // "offer" alone is too common ("any offer on shoes"): only with letter/job words.
    if (out.includes('offer') && !/\b(letter|job|joining|appointment|company|offerletter)\b/.test(joined)) {
        out.splice(out.indexOf('offer'), 1);
    }
    // "pan" only as "pan card" or next to id words.
    if (out.includes('idproof') && !/\b(aadhaa?r|adhar|pan card|passport|voter id|driving licen[cs]e|id proof|id card)\b/.test(joined)) {
        out.splice(out.indexOf('idproof'), 1);
    }
    // "result" in "search results" is not a marksheet.
    if (out.includes('marksheet') && /\b(search|google) results?\b/.test(joined)) {
        out.splice(out.indexOf('marksheet'), 1);
    }
    return out;
}

/** Whether a file name shows the kind. */
function nameIs(kindKey, fileName) {
    const kind = KINDS[kindKey];
    const ws = nameWords(fileName.replace(/\.[^.]+$/, '')).join(' ');
    if (!kind.name.test(` ${ws} `)) {
        return false;
    }
    // "bill" alone needs another sign (digits, a month, a provider word): "Bill Gates.pdf" is not a bill.
    if (kindKey === 'invoice' && /\bbills?\b/.test(ws) && !/\b(invoice|receipt|inv)\b/.test(ws)) {
        return /\d|\b(electricity|phone|mobile|internet|broadband|water|gas|rent|credit|card|airtel|jio|bsnl|vi|bescom|tata|power|due|paid|payment)\b/.test(ws);
    }
    if (kindKey === 'invoice' && /\binv\b/.test(ws) && !/\b(invoice|receipt|bill)\b/.test(ws)) {
        return /\binv \d/.test(ws);
    }
    if (kindKey === 'marksheet' && /\b(results?|memo|semester|sem)\b/.test(ws) && !/\b(mark|marks|marksheet|grade|transcript|score|report card|sgpa|cgpa)\b/.test(ws)) {
        // "result" or "memo" alone is weak; "Sem 4 result" or "results 2023" is fine.
        return /\b(sem|semester|class|10th|12th|ssc|hsc|cbse|icse|university|exam|\d{4})\b/.test(ws) && !/\bmeeting\b/.test(ws);
    }
    if (kindKey === 'resume' && /\bcv\b/.test(ws)) {
        return true;
    }
    return true;
}

/** How many of the kind's text signals the text shows, and whether that is enough to call it this kind. */
function textIs(kindKey, text) {
    const kind = KINDS[kindKey];
    const sample = String(text || '').slice(0, 20000);
    const hits = kind.text.filter((re) => re.test(sample)).length;
    return { hits, yes: hits >= kind.need };
}

/** The kind a document most looks like from its text (and name), or '' when none is clear. */
function guessKind(fileName, text) {
    let best = '';
    let bestScore = 0;
    for (const key of Object.keys(KINDS)) {
        const byName = nameIs(key, fileName) ? 2 : 0;
        const t = text ? textIs(key, text) : { hits: 0, yes: false };
        const score = byName + (t.yes ? 2 + t.hits / 10 : 0);
        if (score > bestScore) {
            best = key;
            bestScore = score;
        }
    }
    return bestScore >= 2 ? best : '';
}

module.exports = { KINDS, kindsAsked, nameIs, textIs, guessKind };
