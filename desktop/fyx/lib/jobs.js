'use strict';

/**
 * Fyx's daily jobs: what it does for the person each day instead of only showing things (the owner, 23 Nov: "chatbots
 * are over, agents are the ones doing the work"; Fyx was forgotten the moment after it was installed, and its own
 * counters had "Do it" at 0). From the day's important mail it:
 *  - puts a date to keep (a deadline, a bill, a registration) on the to-do list with its reminder, by itself;
 *  - gets an exam, interview or meeting in the next day and a half ready in one place (when, the link, the login), by
 *    itself;
 *  - writes the reply a person asked for, which waits for the person: they read it and press Send in Gmail.
 * All of it here, by rules: no model reads a mail and no tokens are spent, as everywhere else in Fyx's mail.
 */

const { findDetails, nameOf } = require('./mailSense');

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Things to do by a date: they go on the list. */
const TASK_KINDS = new Set(['deadline', 'bill', 'placement']);
/** Things that happen at a time: they get ready. */
const EVENT_KINDS = new Set(['exam', 'interview', 'meeting']);
/** How far ahead an event is got ready. */
const PREP_AHEAD = 36 * HOUR;
/** A reply is written for mail this recent. */
const REPLY_WITHIN = 3 * DAY;

/** A mail that asks the person to answer it. */
const ASKS_REPLY =
    /\b(?:please|kindly|do)\s+(?:reply|respond|confirm|revert|acknowledge|let (?:me|us) know)\b|\bconfirm (?:your|the) (?:attendance|participation|slot|availability|presence|interest)\b|\b(?:rsvp|awaiting your (?:reply|response|confirmation)|looking forward to (?:your|hearing))\b|\b(?:can|could|would|will) you\b[^.?!\n]{0,80}\?/i;
/** Addresses nobody reads. */
const NOBODY = /no-?reply|do-?not-?reply|mailer-daemon|notifications?@|newsletter|alerts?@|updates@|news@|bounce/i;
/** A sender that is a place, not a person: "Hi," rather than "Hi Cell,". */
const NOT_A_PERSON = /\b(?:team|cell|office|department|dept|desk|support|admin|hr|careers?|placements?|college|university|institute|centre|center|committee|club|group|no-?reply|info)\b/i;

const jobId = (kind, mail, at) => `${kind}:${mail.uid}:${at || 0}`;
/**
 * The same job whichever mail it came from: senders send a reminder two or three times, and on 23 Nov one session got
 * three prep packs from its three mails. Also worked out for jobs already in the log (main.js), by their title and time.
 */
const jobSig = (kind, title, at) => `${kind}|${String(title || '').toLowerCase()}|${at || 0}`;

/** A subject short enough for a line: no "Re:"/"Fwd:", no shouting, at most 64 characters. */
function shortSubject(subject) {
    const clean = String(subject || '').replace(/^(?:\s*(?:re|fwd?)\s*:\s*)+/i, '').replace(/\s+/g, ' ').trim();
    const letters = clean.replace(/[^A-Za-z]/g, '');
    const shouting = letters.length >= 12 && letters.replace(/[^A-Z]/g, '').length / letters.length >= 0.8;
    const calm = shouting ? clean.toLowerCase().replace(/^./, (c) => c.toUpperCase()) : clean;
    return calm.length > 64 ? `${calm.slice(0, 64).replace(/\s+\S*$/, '')}…` : calm || 'no subject';
}

const dayStart = (ms) => {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
};

/**
 * The to-do for something due by a date: due at its time (or, with only a date, by the end of that day), reminded the
 * evening before when it is a day or more away, else two hours before (or 10 in the morning of the day).
 */
function dateTodo(mail, sense, now) {
    const due = sense.timed ? sense.at : dayStart(sense.at) + DAY - MINUTE;
    let remindAt = sense.timed ? due - 2 * HOUR : dayStart(sense.at) + 10 * HOUR;
    if (dayStart(due) - dayStart(now) >= DAY) {
        remindAt = dayStart(due) - DAY + 18 * HOUR;
    }
    return {
        text: `${sense.label || 'Due'}: ${shortSubject(mail.subject)}`,
        dueAt: due,
        allDay: !sense.timed,
        // A reminder time already gone is not fired late: the to-do is on the list, and that is the news.
        remindAt: remindAt > now ? remindAt : undefined,
        reminded: remindAt <= now,
    };
}

/** What the person will want at hand for an event: when, the links, whether a login is in the mail. */
function prepPack(mail, sense) {
    const details = findDetails(mail.text || mail.snippet || '');
    return { when: sense.when, at: sense.at, links: (details.links || []).slice(0, 2), hasLogin: !!(details.id || details.password), from: nameOf(mail) };
}

/** A shared inbox, read by whoever is on duty. */
const SHARED_INBOX = /^(?:team|info|hello|contact|support|help|hr|admin|office|careers?|jobs|recruit\w*|placements?|events?|registrations?|admissions?|accounts?|billing|sales)@/i;

/** "Hi Asha," for a person, "Hi," for a place (a shared inbox, or a name that is its own domain, like Unstop). */
function greeting(mail) {
    const name = nameOf(mail);
    const first = name.split(/\s+/)[0];
    const address = String(mail.address || '');
    const domain = address.split('@')[1]?.split('.')[0] || '';
    const place = NOT_A_PERSON.test(name) || SHARED_INBOX.test(address) || (domain && first.toLowerCase() === domain.toLowerCase());
    return !first || place || /^[A-Z]{2,}$/.test(first) || /@/.test(first) ? 'Hi,' : `Hi ${first},`;
}

/**
 * The reply, written here from what the mail is: attending an event, finishing something by its date, or a plain "noted,
 * I'll get back to you". Short and true: it promises nothing the mail did not ask for. The person reads it and sends it.
 */
function draftReply(mail, sense, me) {
    const kind = sense.kind;
    const when = sense.when && sense.when !== 'over' ? ` ${sense.when}` : '';
    let middle;
    if (EVENT_KINDS.has(kind)) {
        middle = `Thank you for the details. I confirm I will attend the ${String(sense.label || kind).toLowerCase()}${when}.`;
    } else if (TASK_KINDS.has(kind)) {
        middle = `Thank you for letting me know. I will complete it${when ? ` before${when.replace(/^ (?:on |by )?/, ' ')}` : ' on time'}.`;
    } else {
        middle = 'Thank you for your mail. I have noted it and will get back to you shortly.';
    }
    const subject = /^re:/i.test(mail.subject || '') ? mail.subject : `Re: ${mail.subject || ''}`.trim();
    return { to: mail.address || '', subject, body: `${greeting(mail)}\n\n${middle}\n\nRegards,\n${me || ''}`.trimEnd() };
}

/**
 * The jobs from this mail that are not done yet. rows are the important mails as the stack shows them ({ mail, sense },
 * the person's own "done" and "not mine" already left out); known holds the ids of jobs already made, whatever came of
 * them, so each is made once. todos are looked at so nothing already on the list is added again.
 */
function planJobs({ now = Date.now(), rows = [], todos = [], known = new Set(), me = '' }) {
    const jobs = [];
    const seen = new Set(known);
    const fresh = (job) => {
        const sig = jobSig(job.kind, job.title, job.at);
        if (seen.has(job.id) || seen.has(sig)) {
            return false;
        }
        seen.add(job.id);
        seen.add(sig);
        return true;
    };
    const listed = todos.map((t) => String(t.text || '').toLowerCase());
    for (const { mail, sense } of rows) {
        if (!sense?.important || sense.when === 'over') {
            continue;
        }
        if (TASK_KINDS.has(sense.kind) && sense.at > now) {
            const id = jobId('date', mail, sense.at);
            const todo = dateTodo(mail, sense, now);
            const words = shortSubject(mail.subject).toLowerCase().slice(0, 24);
            const already = todos.some((t) => t.mail === mail.uid) || listed.some((t) => t.includes(words));
            const job = { id, kind: 'date', uid: mail.uid, title: todo.text, at: sense.at, allDay: todo.allDay, auto: true, todo };
            if (!already && fresh(job)) {
                jobs.push(job);
            }
        }
        if (EVENT_KINDS.has(sense.kind) && sense.at > now && sense.at - now <= PREP_AHEAD) {
            const job = { id: jobId('prep', mail, sense.at), kind: 'prep', uid: mail.uid, title: `${sense.label || 'Event'}: ${shortSubject(mail.subject)}`, at: sense.at, auto: true, pack: prepPack(mail, sense) };
            if (fresh(job)) {
                jobs.push(job);
            }
        }
        const recent = now - (mail.at || 0) <= REPLY_WITHIN;
        // Sent to a whole list ("all students, please confirm"), a reply goes to nobody in particular: none is written.
        if (recent && !mail.bulk && mail.address && !NOBODY.test(mail.address) && ASKS_REPLY.test(`${mail.subject || ''}\n${mail.text || mail.snippet || ''}`)) {
            const job = { id: jobId('reply', mail, 0), kind: 'reply', uid: mail.uid, title: `Reply to ${nameOf(mail)}`, at: mail.at || now, auto: false, draft: draftReply(mail, sense, me) };
            if (fresh(job)) {
                jobs.push(job);
            }
        }
    }
    return jobs;
}

/** The jobs worth showing today: what is ready for the person, and what Fyx did today. Newest first, at most six. */
function jobsToShow(log, now = Date.now()) {
    const today = dayStart(now);
    return (log || [])
        // An event got ready leaves the list once it has started: "Ready for 11 AM" at 6 PM was stale (23 Nov).
        .filter((j) => !(j.kind === 'prep' && j.at && j.at < now))
        .filter((j) => j.state === 'ready' || (['done', 'opened'].includes(j.state) && (j.made || 0) >= today))
        .sort((a, b) => (a.state === 'ready' ? 0 : 1) - (b.state === 'ready' ? 0 : 1) || (b.made || 0) - (a.made || 0))
        .slice(0, 6);
}

/** How many things Fyx did today, by itself or with the person's OK: the evening's receipt. */
function didToday(log, now = Date.now()) {
    const today = dayStart(now);
    return (log || []).filter((j) => ['done', 'opened', 'sent'].includes(j.state) && Math.max(j.made || 0, j.acted || 0) >= today).length;
}

/** One line for the morning's notification: "Added 1 date, got 1 exam ready, 1 reply written". */
function jobsLine(jobs) {
    const count = (kind) => jobs.filter((j) => j.kind === kind).length;
    const parts = [];
    const dates = count('date');
    const preps = count('prep');
    const replies = count('reply');
    if (dates) {
        parts.push(`added ${dates} date${dates === 1 ? '' : 's'} to your list`);
    }
    if (preps) {
        parts.push(`got ${preps === 1 ? jobs.find((j) => j.kind === 'prep').title.split(':')[0].toLowerCase() : `${preps} events`} ready`);
    }
    if (replies) {
        parts.push(`wrote ${replies} repl${replies === 1 ? 'y' : 'ies'} for you to check`);
    }
    const line = parts.join(', ');
    return line ? line[0].toUpperCase() + line.slice(1) : '';
}

module.exports = { jobSig, planJobs, jobsToShow, didToday, jobsLine, draftReply, dateTodo, shortSubject, TASK_KINDS, EVENT_KINDS };
