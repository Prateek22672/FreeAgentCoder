'use strict';

/**
 * "Which exam do I have today?", "anything tomorrow?", "when is my interview?": answered here, from the dates in the person's
 * mail and to-dos. A model never sees what a mail says, so it could only ever say it did not understand. No tokens are used,
 * and what it says is what it is and when.
 */

const { aboutOf, datesIn, nameOf } = require('./mailSense');
const { readWhen, cutOut } = require('./when');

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
/** The same, said in Hinglish: "kal mera exam hai kya", "interview kab hai". */
const ASKING_HI = /\b(?:kya|kab|kaun\s?sa|kaunsa|konsa|kitne|kitna|koi)\b/i;
/** Asked to do something: that is for the model, which may well use this as one of its steps. */
const DOING = /\b(?:add|remind|note|remember|open|launch|search|google|write|send|draft|compose|run|start|build|fix|create|make|delete|remove|hide)\b/i;
const ABOUT_CODE = /\b(?:npm|code|unit tests?|bug|repo|function|test cases?|tests? (?:pass|fail)\w*|failing)\b/i;
const THE_DAY_AHEAD = /\b(?:what(?:['’]?s| is) (?:on|up next|next|coming up|happening)|what (?:do|have) i (?:have|got)|anything (?:on|important|due|coming|today|tomorrow)|my (?:schedule|day|plan|agenda)|plans? (?:for )?(?:today|tomorrow))\b|\b(?:aaj|kal|parso)\b.{0,30}\b(?:kya\s+(?:hai|h|plan)|kuch\s+(?:hai|h))\b/i;
const THE_WEEK = /\b(?:this week|coming up|upcoming|soon|next (?:\d+|few) days)\b/i;

// ---- Said as a fact: "my exam is on 15 dec" (12 Dec audit, finding 17) ----

/** Something that happens on a day, which a person may want reminding of. */
const EVENT = /\b(?:exams?|examinations?|tests?|assessments?|quiz(?:zes)?|viva|mid-?terms?|mid-?sems?|practicals?|interviews?|meetings?|class(?:es)?|lectures?|seminars?|webinars?|workshops?|presentations?|submissions?|deadlines?|appointments?|flights?|trains?|journey|trip|party|wedding|shaadi|birthday|anniversary|function|hackathons?|drives?|results?|fees?|payments?|bills?|renewal|recharge|reporting|orientation|induction|convocation|review|demo)\b/i;
const FACT_START = /^(?:my|our|the|mera|meri|mere|hamara|hamari)\b|^(?:i|we)\s+(?:have|has|got|have\s+got|am\s+having|will\s+have)\b|^(?:i['’]ve|we['’]ve)\b/i;
const PAST_FACT = /\b(?:was|were|had|went|tha|thi|hua|hui|gaya|gayi)\b/i;
const FACT_WORDS = new Set(['my', 'our', 'the', 'mera', 'meri', 'mere', 'hamara', 'hamari', 'i', 'we', "i've", "we've", 'have', 'has', 'got', 'am', 'having', 'will', 'be', 'is', 'are', 'a', 'an', 'on', 'at', 'from', 'scheduled', 'fixed', 'for', 'due', 'by', 'hai', 'h', 'ko', 'se', 'starts', 'start', 'begins', 'falls', "it's", 'its', 'there', 'happening']);

/**
 * "my exam is on 15 dec", "I have an interview tomorrow at 11", "mera exam 15 dec ko hai": something on a day, told rather
 * than asked. { what, at, timed, kind } — what it is in their words — or undefined. Such a line is not a question about
 * the day (it was once answered "No exams on Tuesday", and nothing was kept); Fyx offers to remind them instead.
 */
function factOf(text, now = Date.now()) {
    const line = String(text || '').trim().replace(/[.!]+$/, '');
    if (!line || line.length > 100 || /\?/.test(line) || ASKING.test(line) || ASKING_HI.test(line) || DOING.test(line) || PAST_FACT.test(line) || !FACT_START.test(line) || !EVENT.test(line)) {
        return undefined;
    }
    const when = readWhen(line, now);
    if (!when?.at || when.repeat || when.at <= now || when.at - now > 300 * DAY) {
        return undefined;
    }
    const left = cutOut(line, when.cuts).split(/\s+/).filter((w) => w && !FACT_WORDS.has(w.toLowerCase().replace(/[^a-z'’]/g, '').replace('’', "'")));
    if (!left.length || left.length > 3 || !EVENT.test(left.join(' '))) {
        return undefined;
    }
    const what = left.join(' ');
    const kind = /\binterview/i.test(what) ? 'interview' : /\b(?:exam|test|quiz|viva|mid-?term|mid-?sem|assessment|practical)/i.test(what) ? 'exam' : '';
    return { what, at: when.at, timed: !!when.hasTime, kind };
}

/** Words in a question that are not names: "when is my TCS test" leaves "tcs", which picks the TCS mail. */
const NOT_NAMES = new Set(`a an the is are am was were be do does did i my me mine any anything when what whats which where who how many much there here have has had having got get getting on in at for of to this that these next coming upcoming soon week weeks today tomorrow tonight day days date time kal aaj parso hai h kya kab mera meri mere koi ka ki ke ko please tell show give list will should can it its up all about from with by scheduled planned due left pending important urgent big main first last new
    exam exams examination examinations test tests assessment assessments quiz quizzes viva midterm midterms mid term terms interview interviews deadline deadlines submission submissions registration registrations meeting meetings class classes lecture lectures webinar webinars session sessions seminar seminars workshop workshops hackathon hackathons contest contests competition competitions drive drives placement placements event events thing things schedule plan plans agenda
    jan january feb february mar march apr april may jun june jul july aug august sep sept september oct october nov november dec december sunday monday tuesday wednesday thursday friday saturday st nd rd th`.split(/\s+/));
const namesIn = (line) => (String(line || '').toLowerCase().match(/[a-z][a-z0-9]+/g) || []).filter((w) => !NOT_NAMES.has(w));

/** What is being asked, or undefined when this is not such a question. */
function whatsOnQuestion(text, now = Date.now()) {
    const line = String(text || '').trim();
    if (!line || line.length > 100 || DOING.test(line) || ABOUT_CODE.test(line) || factOf(line, now)) {
        return undefined;
    }
    const asked = ASKED.find((a) => a.re.test(line));
    const days = [...new Set(datesIn(line, now).map((d) => startOf(d.day)))].sort((a, b) => a - b);
    const week = THE_WEEK.test(line);
    if (asked) {
        const short = line.split(/\s+/).length <= 4;
        const asking = ASKING.test(line) || ASKING_HI.test(line) || /\bmy\b/i.test(line) || /\?\s*$/.test(line) || short;
        const aboutTheirs = days.length || week || /\b(?:my|i|any|when|next|mera|meri|mere|kab|koi)\b/i.test(line);
        if (!asking || !aboutTheirs) {
            return undefined;
        }
    } else if (!THE_DAY_AHEAD.test(line)) {
        return undefined;
    }
    // "What's on?" with no day means today.
    return { asked: asked?.noun || '', days: days.length || week || asked ? days : [startOf(now)], week, names: namesIn(line) };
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
        .map(({ mail, sense }) => ({ at: sense.at, until: sense.until || 0, name: aboutOf(mail), when: sense.when || '', timed: !!sense.timed, kind: sense.kind, words: `${mail.subject}`, item: { uid: mail.uid, from: nameOf(mail), subject: mail.subject, what: aboutOf(mail), label: sense.label, when: sense.when, urgent: sense.urgent }, hasLogin: !!sense.hasLogin }));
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
    const anyOfKind = asked ? everything.filter((t) => t.kind && asked.kinds.includes(t.kind) || asked.words.test(t.words)) : everything;
    // "when is my TCS test": the TCS one, when there is one, not every exam.
    const names = query.names || [];
    const byName = names.length ? anyOfKind.filter((t) => names.every((n) => new RegExp(`\\b${n}`, 'i').test(`${t.words} ${t.name}`))) : [];
    const ofKind = byName.length ? byName : anyOfKind;
    const until = startOf(now) + 7 * DAY;
    const dayKnown = query.days.length === 1;
    // Exams "from 18th-20th December" are on each of those days.
    const onDay = (t, day) => day >= startOf(t.at) && day <= startOf(t.until || t.at);
    const found = query.days.length ? ofKind.filter((t) => query.days.some((day) => onDay(t, day))) : query.week ? ofKind.filter((t) => t.at < until) : ofKind;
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

module.exports = { whatsOnQuestion, whatsOnPlan, whatsOn, factOf };
