'use strict';

/**
 * Contacts out of copied text, saved as a .vcf (vCard 3.0, which Google Contacts, Outlook, iPhone and Android import).
 * It reads:
 *   - a copied table or Key: value blocks with name / phone / email headings (any of their usual names)
 *   - blocks split by blank lines: a name line, numbers, emails, a company, a designation, an address
 *   - one contact a line: "Rahul Sharma - 98765 43210 - rahul@x.com"
 * A block with neither a phone number nor an email is left out and said so; a contact whose name had to be guessed
 * from the email is marked.
 */

const { parseCopied, keyValue } = require('./formats');
const { canonicalField } = require('./headers');
const { findEmails, findPhones, findLinks } = require('./extract');

const LABEL_RE = /\b(name|full name|phone|phone no|mobile|mobile no|mob|tel|telephone|email|e-mail|email id|mail|mail id|whatsapp|contact|contact no|ph|cell|office|home|work|fax|website|web|url|landline|direct|res|off)\b\.?\s*(no\.?|number|id)?\s*[:：=-]*\s*/gi;
const COMPANY_RE = /\b(pvt|private|ltd|limited|llp|inc|corp|corporation|company|co\.|technologies|technology|tech|solutions|services|enterprises|industries|consultancy|consultants|group|bank|hospital|clinic|school|college|university|institute|labs?|systems|software|infotech|associates|traders|agency|studio|foundation|trust|ventures|global)\b/i;
const ROLE_RE = /\b(manager|engineer|director|founder|co-founder|ceo|cto|cfo|coo|hr|recruiter|talent|developer|consultant|executive|head|lead|officer|analyst|designer|sales|marketing|intern|professor|teacher|principal|partner|owner|proprietor|president|vp|associate|architect|admin|accountant|advocate|lawyer|ca)\b/i;
const ADDRESS_RE = /\b\d{6}\b|\b(road|rd|street|st|nagar|colony|sector|lane|marg|chowk|floor|flat|building|bldg|tower|plot|near|opp|phase|block|society|apartment|apts?|layout|cross|main|village|dist|district)\b/i;
const HONORIFIC_RE = /^(dr|mr|mrs|ms|miss|shri|smt|sri|prof|er|adv|ca|capt|col)\.?$/i;

/** The text left on a line once its emails, numbers, links and labels are taken out. */
function leftover(line, emails, phones, links) {
    let s = line;
    for (const e of [...emails, ...links]) {
        s = s.split(e.raw || e.display).join(' ');
    }
    for (const p of phones) {
        s = s.split(p.raw).join(' ');
    }
    return s
        .replace(/mailto:\S*/gi, ' ')
        .replace(LABEL_RE, ' ')
        .replace(/[|;/•·–—()+:]+/g, ' ')
        .replace(/\s-+\s|^\s*-+|-+\s*$/g, ' ')
        .replace(/\s+/g, ' ')
        .replace(/\s+,/g, ',')
        .replace(/^[\s,-]+|[\s,-]+$/g, '');
}

/** The label written just before a number on its line ("Off: 020-..." → "off"). */
function labelBefore(line, index) {
    const m = /([A-Za-z]{2,12})\.?\s*(?:no\.?|number)?\s*[:：=-]*\s*\(?$/i.exec(line.slice(0, index).replace(/[|,;/]\s*$/, ''));
    return m ? m[1].toLowerCase() : '';
}

function looksLikeName(s) {
    if (!s || s.length > 50 || /\d|@/.test(s)) {
        return false;
    }
    if (COMPANY_RE.test(s) || ADDRESS_RE.test(s)) {
        return false;
    }
    const words = s.split(/\s+/);
    return words.length >= 1 && words.length <= 5 && words.every((w) => /^[\p{L}\p{M}.'’]+$/u.test(w));
}

/** Spots of the emails and links in a line, with what was written (to strip it out). */
function entities(line) {
    const emails = findEmails(line).map((e) => ({ ...e, raw: line.slice(e.index, e.end) }));
    const links = findLinks(line, emails).map((l) => ({ ...l, raw: l.display }));
    const phones = findPhones(line, emails);
    return { emails, links, phones };
}

function contactFromBlock(lines) {
    const c = { name: '', org: '', title: '', phones: [], emails: [], urls: [], address: '', note: '' };
    const leftovers = [];
    for (const line of lines) {
        const kv = keyValue(line);
        const field = kv ? canonicalField(kv.key) : null;
        if (kv && field === 'name' && kv.value) {
            c.name = kv.value;
            continue;
        }
        if (kv && field === 'company' && kv.value) {
            c.org = kv.value;
            continue;
        }
        if (kv && field === 'role' && kv.value) {
            c.title = kv.value;
            continue;
        }
        if (kv && field === 'address' && kv.value) {
            c.address = kv.value;
            continue;
        }
        const { emails, links, phones } = entities(line);
        for (const p of phones) {
            c.phones.push({ ...p, label: labelBefore(line, p.index) });
        }
        for (const e of emails) {
            c.emails.push(e);
        }
        for (const l of links) {
            c.urls.push(l);
        }
        const rest = leftover(line, emails, phones, links);
        if (rest && !(kv && !kv.value)) {
            leftovers.push(rest);
        }
    }
    for (const rest of leftovers) {
        if (!c.name && looksLikeName(rest)) {
            c.name = rest;
        } else if (!c.org && COMPANY_RE.test(rest) && !ADDRESS_RE.test(rest)) {
            c.org = rest;
        } else if (!c.title && ROLE_RE.test(rest) && rest.length <= 60 && !ADDRESS_RE.test(rest)) {
            c.title = rest;
        } else if (ADDRESS_RE.test(rest) && rest.length > 6) {
            c.address = c.address ? `${c.address}, ${rest}` : rest;
        } else if (rest.length > 1) {
            c.note = c.note ? `${c.note}; ${rest}` : rest;
        }
    }
    finish(c);
    return c;
}

/** Drops repeats and guesses a name from the email when there is none. */
function finish(c) {
    const seen = new Set();
    c.phones = c.phones.filter((p) => !seen.has(p.value) && seen.add(p.value));
    c.emails = c.emails.filter((e) => !seen.has(e.value) && seen.add(e.value));
    c.urls = c.urls.filter((u) => !seen.has(u.value) && seen.add(u.value) && !c.emails.some((e) => u.value === e.value.split('@')[1]));
    c.name = String(c.name || '').replace(/\s+/g, ' ').trim();
    if (!c.name && c.emails.length) {
        const local = c.emails[0].display.split('@')[0].replace(/\d+/g, '').replace(/[._-]+/g, ' ').trim();
        if (local.length >= 3) {
            c.name = local.replace(/\b\p{L}/gu, (ch) => ch.toUpperCase());
            c.guessedName = true;
        }
    }
    if (!c.name && c.org) {
        c.name = c.org;
        c.guessedName = true;
    }
    return c;
}

/** A contact from a table row with name / phone / email (and maybe company, role, address) columns. */
function contactFromRow(columns, row) {
    const c = { name: '', org: '', title: '', phones: [], emails: [], urls: [], address: '', note: '' };
    let first = '';
    let last = '';
    columns.forEach((col, i) => {
        const v = String(row[i] === undefined || row[i] === null ? '' : row[i]).trim();
        if (!v) {
            return;
        }
        const field = canonicalField(col);
        if (field === 'name') {
            c.name = v;
        } else if (field === 'first_name') {
            first = v;
        } else if (field === 'last_name') {
            last = v;
        } else if (field === 'phone') {
            for (const p of findPhones(v)) {
                c.phones.push({ ...p, label: String(col).toLowerCase() });
            }
        } else if (field === 'email') {
            c.emails.push(...findEmails(v));
        } else if (field === 'company') {
            c.org = v;
        } else if (field === 'role') {
            c.title = v;
        } else if (field === 'address' || field === 'city') {
            c.address = c.address ? `${c.address}, ${v}` : v;
        } else if (field === 'website' || field === 'linkedin') {
            c.urls.push(...findLinks(v));
        }
    });
    if (!c.name && (first || last)) {
        c.name = `${first} ${last}`.trim();
    }
    return finish(c);
}

/**
 * Contacts in copied text (and its HTML, when a table was copied).
 * @returns {{ contacts: object[], skipped: string[] }}
 */
function contactsFrom(text, html) {
    const parsed = parseCopied(text, html);
    if (parsed && ['html', 'tsv', 'csv', 'csv-semicolon', 'csv-pipe', 'markdown', 'json', 'keyvalue'].includes(parsed.format)) {
        const fields = parsed.columns.map(canonicalField);
        const hasWho = fields.includes('name') || fields.includes('first_name');
        const hasHow = fields.includes('phone') || fields.includes('email');
        if (hasWho && hasHow) {
            const contacts = [];
            const skipped = [];
            for (const row of parsed.rows) {
                const c = contactFromRow(parsed.columns, row);
                if (c.phones.length || c.emails.length) {
                    contacts.push(c);
                } else {
                    skipped.push(row.filter(Boolean).join(' ').slice(0, 60));
                }
            }
            return { contacts, skipped };
        }
    }
    const all = String(text || '').replace(/\r\n?/g, '\n');
    const blocks = all.split(/\n\s*\n/).map((b) => b.split('\n').map((l) => l.trim()).filter(Boolean)).filter((b) => b.length);
    // One contact a line: several lines each with a number or an email and a name of its own.
    const perLine = (lines) => {
        const withEntity = lines.filter((l) => {
            const e = entities(l);
            return (e.phones.length || e.emails.length) && looksLikeName(leftover(l, e.emails, e.phones, e.links));
        });
        return withEntity.length >= 2 && withEntity.length >= lines.length * 0.6;
    };
    const units = [];
    for (const b of blocks) {
        if (perLine(b)) {
            for (const l of b) {
                units.push([l]);
            }
        } else {
            units.push(b);
        }
    }
    const contacts = [];
    const skipped = [];
    for (const u of units) {
        const c = contactFromBlock(u);
        if (c.phones.length || c.emails.length) {
            contacts.push(c);
        } else {
            skipped.push(u.join(' ').slice(0, 60));
        }
    }
    return { contacts, skipped };
}

// ---------- writing ----------

const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');

/** Lines longer than 75 bytes are folded (CRLF + space), never inside a character. */
function fold(line) {
    if (Buffer.byteLength(line, 'utf8') <= 75) {
        return line;
    }
    const parts = [];
    let cur = '';
    let bytes = 0;
    let limit = 75;
    for (const ch of line) {
        const b = Buffer.byteLength(ch, 'utf8');
        if (bytes + b > limit) {
            parts.push(cur);
            cur = '';
            bytes = 0;
            limit = 74; // the leading space of a continuation counts
        }
        cur += ch;
        bytes += b;
    }
    parts.push(cur);
    return parts.join('\r\n ');
}

function splitName(full) {
    const words = String(full).replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
    const prefix = [];
    while (words.length > 1 && HONORIFIC_RE.test(words[0])) {
        prefix.push(words.shift());
    }
    if (words.length === 1) {
        return { family: '', given: words[0], middle: '', prefix: prefix.join(' ') };
    }
    const family = words.pop();
    return { family, given: words.shift() || '', middle: words.join(' '), prefix: prefix.join(' ') };
}

const charset = (s) => (/[^\x00-\x7f]/.test(s) ? ';CHARSET=UTF-8' : '');

/** A .vcf file's text for these contacts (vCard 3.0, CRLF lines). */
function toVcf(contacts) {
    const out = [];
    for (const c of contacts) {
        const n = splitName(c.name || '');
        const lines = ['BEGIN:VCARD', 'VERSION:3.0'];
        lines.push(`N${charset(c.name)}:${[n.family, n.given, n.middle, n.prefix, ''].map(esc).join(';')}`);
        lines.push(`FN${charset(c.name)}:${esc(c.name || (c.emails[0] && c.emails[0].display) || 'Contact')}`);
        if (c.org) {
            lines.push(`ORG${charset(c.org)}:${esc(c.org)}`);
        }
        if (c.title) {
            lines.push(`TITLE${charset(c.title)}:${esc(c.title)}`);
        }
        for (const p of c.phones) {
            const label = p.label || '';
            const type = /home|res/.test(label) ? 'HOME' : /office|work|off|direct/.test(label) ? 'WORK' : /fax/.test(label) ? 'FAX' : p.kind === 'mobile' || /mob|cell|whatsapp/.test(label) ? 'CELL' : 'VOICE';
            lines.push(`TEL;TYPE=${type}:${p.value}`);
        }
        for (const e of c.emails) {
            lines.push(`EMAIL;TYPE=INTERNET:${e.display}`);
        }
        for (const u of c.urls) {
            lines.push(`URL:${/^[a-z]+:\/\//i.test(u.display) ? u.display : `https://${u.display}`}`);
        }
        if (c.address) {
            lines.push(`ADR${charset(c.address)};TYPE=WORK:;;${esc(c.address)};;;;`);
        }
        if (c.note) {
            lines.push(`NOTE${charset(c.note)}:${esc(c.note)}`);
        }
        lines.push('END:VCARD');
        out.push(...lines.map(fold));
    }
    return out.join('\r\n') + (out.length ? '\r\n' : '');
}

/** Reads a .vcf back (for checking): [{ fn, n, tel: [], email: [], org, title }]. */
function readVcf(text) {
    const unfolded = String(text).replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
    const cards = [];
    let cur = null;
    for (const line of unfolded.split(/\r?\n/)) {
        if (/^BEGIN:VCARD$/i.test(line)) {
            cur = { tel: [], email: [], url: [] };
        } else if (/^END:VCARD$/i.test(line) && cur) {
            cards.push(cur);
            cur = null;
        } else if (cur) {
            const at = line.indexOf(':');
            const key = line.slice(0, at).split(';')[0].toUpperCase();
            const value = line.slice(at + 1).replace(/\\n/g, '\n').replace(/\\([,;\\])/g, '$1');
            if (key === 'TEL') {
                cur.tel.push(value);
            } else if (key === 'EMAIL') {
                cur.email.push(value);
            } else if (key === 'URL') {
                cur.url.push(value);
            } else {
                cur[key.toLowerCase()] = value;
            }
        }
    }
    return cards;
}

module.exports = { contactsFrom, toVcf, readVcf, splitName, fold };
