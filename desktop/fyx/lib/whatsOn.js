'use strict';

/**
 * "Which exam do I have today?", "anything tomorrow?", "when is my interview?": answered here, from the dates in the person's
 * mail and to-dos. A model never sees what a mail says, so it could only ever say it did not understand. No tokens are used,
 * and what it says is what it is and when.
 */

const { aboutOf, datesIn, nameOf } = require('./mailSense');

const DAY = 24 * 60 * 60 * 1000;
const startOf = (at) => new Date(at).setHours(0, 0, 0, 0);

/** What someone may ask about, the kinds Fyx sorts mail into, and the words that mean it in a subject or a to-do. */
const ASKED = [
    { noun: 'exam', re: /\b(?:exams?|examinations?|tests?|assessments?|quiz(?:zes)?|viva|mid-?terms?)\b/i, kinds: ['exam'], words: /\b(?:exam|test|assessment|quiz|viva|mid-?term)/i, cheer: true },
    { noun: 'interview', re: /\binterviews?\b/i, kinds: ['interview'], words: /\b(?:interview|hiring round|coding round)/i, cheer: true },
    { noun: 'deadline', re: /\b(?:deadlines?|last dates?|due|submissions?|registrations?)\b/i, kinds: ['deadline', 'bill'], words: /\b(?:deadline|last date|due|submission|submit|registration|register)/i },
    { noun: 'meeting', re: /\b(?:meetings?|class(?:es)?|lectures?|webinars?|sessions?|seminars?|workshops?)\b/i, kinds: ['meeting'], words: /\b(?:meeting|class|lecture|webinar|session|seminar|workshop)/i },
    { noun: 'event', re: /\b(?:hackathons?|contests?|competitions?|drives?|placements?|events?)\b/i, kinds: ['placement'], words: /\b(?:hackathon|contest|competition|drive|placement|event|codevita)/i },
];

const ASKING = /^(?:which|what(?:['’]?s| is| are)?|when|where|any|do i|did i|have i|am i|is there|are there|how many|tell me|show me|give me|list|got any|anything)\b/i;
/** Asked to do something: that is for the model, which may well use this as one of its steps. */
const DOING = /\b(?:add|remind|note|remember|open|launch|search|google|write|send|draft|compose|run|start|build|fix|create|make|delete|remove|hide)\b/i;
const ABOUT_CODE = /\b(?:npm|code|unit tests?|bug|repo|function|test cases?|tests? (?:pass|fail)\w*|failing)\b/i;
const THE_DAY_AHEAD = /\b(?:what(?:['’]?s| is) (?:on|up next|next|coming up|happening)|what (?:do|have) i (?:have|got)|anything (?:on|important|due|coming|today|tomorrow)|my (?:schedule|day|plan|agenda)|plans? (?:for )?(?:today|tomorrow))\b/i;
const THE_WEEK = /\b(?:this week|coming up|upcoming|soon|next (?:\d+|few) days)\b/i;

/** What is being asked, or undefined when this is not such a question. */
function whatsOnQuestion(text, now = Date.now()) {
    const line = String(text || '').trim();
    if (!line || line.length > 100 || DOING.test(line) || ABOUT_CODE.test(line)) {
        return undefined;
    }
    const asked = ASKED.find((a) => a.re.test(line));
    const days = [...new Set(datesIn(line, now).map((d) => startOf(d.day)))].sort((a, b) => a - b);
    const week = THE_WEEK.test(line);
    if (asked) {
        const short = line.split(/\s+/).length <= 4;
        const asking = ASKING.test(line) || /\bmy\b/i.test(line) || /\?\s*$/.test(line) || short;
        const aboutTheirs = days.length || week || /\b(?:my|i|any|when|next)\b/i.test(line);
        if (!asking || !aboutTheirs) {
            return undefined;
        }
    } else if (!THE_DAY_AHEAD.test(line)) {
        return undefined;
    }
    // "What's on?" with no day means today.
    return { asked: asked?.noun || '', days: days.length || week || asked ? days : [startOf(now)], week };
}

/** The same from a model's plan: when and what. */
function whatsOnPlan(when, about, now = Date.now()) {
    const asked = ASKED.find((a) => a.noun === about)?.noun || '';
    const today = startOf(now);
    if (when === 'tomorrow') {
        return { asked, days: [startOf(today + DAY + DAY / 2)], week: false };
    }
    return when === 'week' ? { asked, days: [], week: true } : when === 'today' ? { asked, days: [today], week: false } : { asked, days: [], week: false };
}

const plural = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;
const said = (at, now) => {
    const days = Math.round((startOf(at) - startOf(now)) / DAY);
    return days === 0 ? 'today' : days === 1 ? 'tomorrow' : `on ${new Date(at).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'short' })}`;
};

/** A list as said aloud: "A, B, and 2 more". */
function spoken(names) {
    const shown = names.slice(0, 3);
    const more = names.length - shown.length;
    if (more) {
        return `${shown.join(', ')}, and ${more} more`;
    }
    return shown.length > 1 ? `${shown.slice(0, -1).join(', ')}, and ${shown[shown.length - 1]}` : shown[0] || '';
}

/** Everything with a date that is still to come, soonest first. */
function allDated({ rows, todos, now }) {
    const mails = rows
        .filter(({ mail, sense }) => sense.at && sense.when !== 'over' && !mail.bulk && mail.tab !== 'promotions' && (sense.important || sense.score > 20))
        .map(({ mail, sense }) => ({ at: sense.at, name: aboutOf(mail), when: sense.when || '', timed: !!sense.timed, kind: sense.kind, words: `${mail.subject}`, item: { uid: mail.uid, from: nameOf(mail), subject: mail.subject, what: aboutOf(mail), label: sense.label, when: sense.when, urgent: sense.urgent }, hasLogin: !!sense.hasLogin }));
    const dated = todos
        .filter((t) => t.dueAt && !t.done && startOf(t.dueAt) >= startOf(now))
        .map((t) => ({ at: t.dueAt, name: t.text, when: new Date(t.dueAt).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' }), timed: true, words: t.text, todo: true }));
    return [...mails, ...dated].sort((a, b) => a.at - b.at);
}

/** "IBM online test at 3 PM": what it is and when, without saying the day already asked about. */
function named(thing, now, dayKnown) {
    const time = thing.todo ? thing.when : (/\bat\s+\d[^,]*/i.exec(thing.when)?.[0] || '').replace(/^at\s+/i, '');
    const at = time ? ` at ${time}` : '';
    return dayKnown ? `${thing.name}${at}` : `${thing.name}, ${said(thing.at, now)}${at}`;
}

/**
 * The answer: what it is and when, warmly, and what is next when there is nothing. rows are { mail, sense } for every mail
 * looked at, without any the person has waved away.
 */
function whatsOn(query, { rows = [], todos = [], now = Date.now(), connected = true } = {}) {
    const asked = ASKED.find((a) => a.noun === query.asked);
    const everything = allDated({ rows, todos, now });
    const ofKind = asked ? everything.filter((t) => t.kind && asked.kinds.includes(t.kind) || asked.words.test(t.words)) : everything;
    const until = startOf(now) + 7 * DAY;
    const dayKnown = query.days.length === 1;
    const found = query.days.length ? ofKind.filter((t) => query.days.includes(startOf(t.at))) : query.week ? ofKind.filter((t) => t.at < until) : ofKind;
    const noun = asked?.noun || 'thing';
    const dayWord = dayKnown ? said(query.days[0], now) : query.week ? 'this week' : '';
    const open = todos.filter((t) => !t.done).length;
    const mail = (list) => {
        const mails = list.filter((t) => t.item);
        return mails.length ? { uid: mails[0].item.uid, point: '', items: mails.slice(0, 3).map((t) => t.item), count: mails.length, hasLogin: mails[0].hasLogin } : undefined;
    };
    if (found.length) {
        const list = spoken(found.map((t) => named(t, now, dayKnown)));
        const soon = dayKnown && Math.round((query.days[0] - startOf(now)) / DAY) <= 1;
        const cheer = asked?.cheer && soon ? ' You’ve got this!' : '';
        const lead = `You have ${plural(found.length, noun)}${dayWord ? ` ${dayWord}` : ''}`;
        const rest = !asked && dayKnown && open ? ` Plus ${plural(open, 'to-do')} on your list.` : '';
        return { say: `${lead}: ${list}.${cheer}${rest}`, mail: mail(found), found: found.length };
    }
    const none = asked ? `No ${noun}s${dayWord ? ` ${dayWord}` : ''}` : `Nothing with a date${dayWord ? ` ${dayWord}` : ''}`;
    const next = ofKind[0];
    if (next) {
        return { say: `${none}. Next up: ${named(next, now, false)}.`, mail: mail([next]), found: 0 };
    }
    if (!connected) {
        return { say: `${none} on your list. Connect your Gmail under Mail and messages, and I’ll check your mail for dates too.`, found: 0 };
    }
    const free = asked ? `, and none coming up in your recent mail. Enjoy the breather!` : open ? `. You have ${plural(open, 'to-do')} waiting if you fancy one.` : '. Looks like a free day!';
    return { say: `${none}${free}`, found: 0 };
}

module.exports = { whatsOnQuestion, whatsOnPlan, whatsOn };
