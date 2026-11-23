'use strict';

/**
 * Moments: Fyx coming to the person at the points of the day where it helps, instead of waiting to be opened (the owner,
 * 23 Nov: "people won't open it; it opens only when the device starts; guiding the user and following them is missing").
 * Each moment is the next step of something on the person's day, with that step ready, and each follows the thing to its
 * end: before an event, at its start, after it; the evening before a deadline, on its day. Worked out here, by rules,
 * from the mail's dates and the to-do list: no model reads anything.
 *
 * At most one at a time, each shown once (for two minutes, then it is on the widget), never during a call; one
 * that is put off comes back when asked. Event moments always come; the others at most six a day.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const SHOWN_FOR = 2 * MINUTE;
const DAILY = 6;
/** How long an event usually takes, to know when it is over and worth asking about. */
const LASTS = { interview: 60 * MINUTE, exam: 90 * MINUTE, meeting: 60 * MINUTE };

const dayStart = (ms) => new Date(ms).setHours(0, 0, 0, 0);
const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1);
/** What to call it: a session is a session, even when the mail was taken for an exam. */
const noun = (e) => (/\b(?:session|webinar|workshop|seminar|talk|class|masterclass|bootcamp)\b/i.test(e.title) ? 'session' : String(e.label || 'event').toLowerCase());
const minutesTo = (at, now) => Math.round((at - now) / MINUTE);

/**
 * The moment to show now, or null. events: { id, kind, label, title, at, link, hasLogin, uid, address }, from the mail
 * that matters with a time; dues: open to-dos with a due time { id, text, dueAt, allDay, mail }; seen: what came of
 * each moment so far ({ [id]: { shown, acted, until } }); front: the kind of app in front.
 */
function momentNow({ now = Date.now(), events = [], dues = [], seen = {}, front = 'other' } = {}) {
    if (front === 'meeting') {
        return null;
    }
    const today = dayStart(now);
    const shownToday = Object.values(seen).filter((s) => (s.shown || 0) >= today && !s.event).length;
    const open = (id, event = false) => {
        const s = seen[id];
        if (!s) {
            return event || shownToday < DAILY;
        }
        if (s.until && s.until > now) {
            return false;
        }
        if (s.until && s.until <= now && !s.acted) {
            return true;
        }
        // Shown already: it stays for its two minutes unless it was answered or closed.
        return !s.acted && now - (s.shown || 0) < SHOWN_FOR;
    };
    const list = [];
    // What the person said about taking part: "in", "out", or nothing yet. Fyx asks before it assumes (the owner, 23 Nov:
    // "she may not even have taken part, or not been on the list"), and speaks as a friend who is on their side.
    const rsvp = (e) => seen[`ask:${e.id}`]?.acted;
    for (const e of events) {
        const going = rsvp(e);
        if (going === 'out') {
            continue;
        }
        const left = minutesTo(e.at, now);
        const ends = e.at + (LASTS[e.kind] || HOUR);
        const what = noun(e);
        const when = new Date(e.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        // From a mail sent to a whole list: only the question, until the person says it is theirs.
        const askOnly = e.bulk && going !== 'in';
        if (!going && (askOnly ? left > 5 : left > 45) && left <= 4 * 60 && open(`ask:${e.id}`, true)) {
            list.push({
                id: `ask:${e.id}`, event: true, rank: 80, title: `Are you joining the ${what} at ${when}?`, line: e.title,
                actions: [{ a: 'in', label: "I'm in", solid: true }, { a: 'out', label: 'Not for me' }],
                ref: { uid: e.uid },
            });
        } else if (askOnly) {
            // Nothing more about it until they say so.
        } else if (left <= 7 && left >= -5 && open(`start:${e.id}`, true)) {
            list.push({
                id: `start:${e.id}`, event: true, rank: 100, title: left > 0 ? `Your ${what} starts in ${left} min. Good luck!` : `Your ${what} is starting. Good luck!`, line: e.title,
                actions: [e.link ? { a: 'join', label: 'Join now', solid: true } : { a: 'details', label: 'Open the details', solid: true }, ...(e.hasLogin ? [{ a: 'details', label: 'Login details' }] : []), ...(going ? [] : [{ a: 'out', label: 'Not for me' }])],
                ref: { uid: e.uid, link: e.link },
            });
        } else if (left >= 20 && left <= 40 && open(`before:${e.id}`, true)) {
            const ready = [e.link ? 'the link' : '', e.hasLogin ? 'the login' : ''].filter(Boolean).join(' and ');
            list.push({
                id: `before:${e.id}`, event: true, rank: 90, title: going === 'in' ? `${cap(what)} in ${left} min. You've got this.` : `${cap(what)} in ${left} min`, line: ready ? `${e.title}. I have ${ready} ready.` : e.title,
                actions: [{ a: 'details', label: 'Get ready', solid: true }, ...(e.link ? [{ a: 'join', label: 'Open the link' }] : []), ...(going ? [] : [{ a: 'out', label: 'Not for me' }])],
                ref: { uid: e.uid, link: e.link },
            });
        } else if (now >= ends && now - ends <= 3 * HOUR && open(`after:${e.id}`)) {
            // Said they were going: hoping it went well. Never said: first, did they make it.
            const thanks = e.kind === 'interview' && e.address ? [{ a: 'thanks', label: 'Write a thank-you' }] : [];
            list.push(going === 'in'
                ? { id: `after:${e.id}`, rank: 50, title: `Hope the ${what} went well!`, line: e.title,
                    actions: [{ a: 'good', label: 'It went well', solid: true }, { a: 'meh', label: 'Could be better' }, ...thanks], ref: { uid: e.uid, address: e.address, kind: e.kind, title: e.title } }
                : { id: `after:${e.id}`, rank: 50, title: `Did you make it to the ${what}?`, line: e.title,
                    actions: [{ a: 'good', label: 'Yes, it went well', solid: true }, { a: 'meh', label: 'Yes, could be better' }, { a: 'skipped', label: "Didn't go" }], ref: { uid: e.uid, address: e.address, kind: e.kind, title: e.title } });
        }
        // It could have gone better: a friend offers a way forward, once, and that is all.
        if (!askOnly && seen[`after:${e.id}`]?.acted === 'meh' && open(`practice:${e.id}`)) {
            list.push({ id: `practice:${e.id}`, rank: 55, title: 'That happens, and it all counts as practice.', line: `Want a 25-minute practice slot tomorrow evening for ${e.title}?`,
                actions: [{ a: 'plan', label: 'Plan it', solid: true }, { a: 'no', label: 'No thanks' }], ref: { title: e.title } });
        }
    }
    const hour = new Date(now).getHours();
    for (const t of dues) {
        const day = dayStart(t.dueAt);
        if (day === today && hour >= 9 && (t.allDay || t.dueAt > now) && open(`day:${t.id}`)) {
            list.push({ id: `day:${t.id}`, rank: 70, title: t.allDay ? 'Due today' : `Due at ${new Date(t.dueAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`, line: t.text,
                actions: [...(t.mail ? [{ a: 'details', label: 'Open it', solid: true }] : []), { a: 'done', label: 'Done', solid: !t.mail }, { a: 'later', label: 'In 2 hours' }], ref: { todo: t.id, uid: t.mail } });
        } else if (day === today + 24 * HOUR && hour >= 18 && hour < 22 && open(`eve:${t.id}`)) {
            list.push({ id: `eve:${t.id}`, rank: 60, title: 'Due tomorrow', line: t.text,
                actions: [...(t.mail ? [{ a: 'details', label: 'Do it now', solid: true }] : []), { a: 'done', label: 'Already done', solid: !t.mail }, { a: 'tomorrow', label: 'Remind me tomorrow' }], ref: { todo: t.id, uid: t.mail } });
        }
    }
    list.sort((a, b) => b.rank - a.rank);
    return list[0] || null;
}

/** What an answer to a moment leaves in `seen`: answered for good, or put off until a time. */
function afterAnswer(seen, id, action, now = Date.now()) {
    const was = seen[id] || {};
    if (action === 'later') {
        return { ...seen, [id]: { ...was, until: now + 2 * HOUR, acted: undefined } };
    }
    if (action === 'tomorrow') {
        return { ...seen, [id]: { ...was, acted: 'tomorrow' } };
    }
    return { ...seen, [id]: { ...was, acted: action } };
}

/** Kept small: what was shown or answered in the last two weeks. */
function trimSeen(seen, now = Date.now()) {
    const keep = now - 14 * 24 * HOUR;
    return Object.fromEntries(Object.entries(seen || {}).filter(([, s]) => Math.max(s.shown || 0, s.until || 0) >= keep).slice(-300));
}

module.exports = { momentNow, afterAnswer, trimSeen, SHOWN_FOR };
