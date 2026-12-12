'use strict';

const { readWhen, cutOut, whenWords } = require('./when');

/**
 * "call Maya tomorrow 5pm" is a to-do called "call Maya", due tomorrow at 5 PM, with its reminder. The words for the time
 * come out of the to-do. A to-do with no time in it stays as it is. One whose time is not clear ("at 5" said at 6 PM)
 * keeps all its words and gets no reminder, since a guess could be twelve hours out; ask says what to ask. A repeat
 * ("take medicine every day at 9pm") comes back as repeat: 'daily' or 'weekly'.
 */
function todoWhen(text, now = Date.now()) {
    const line = String(text || '').trim();
    const when = readWhen(line, now);
    if (!when) {
        return { text: line };
    }
    if (when.ask && when.ask.kind !== 'when') {
        return { text: line, ask: when.ask.say };
    }
    // Nothing left means the whole line was the time: keep what they said.
    const rest = tidy(cutOut(line, when.cuts)) || line;
    // "today", said later than the end of the working day, has no time worth reminding at.
    if (!when.at) {
        return { text: rest };
    }
    return { text: rest, dueAt: when.at, ...(when.repeat ? { repeat: when.repeat } : {}) };
}

/**
 * What the date leaves empty goes too: "PayPal AI Hackathon 2026 (Application Deadline: 20 Nov)" was shown as
 * "… (Application Deadline: )" on Today (the owner, 14 Nov). The deadline is the to-do's due time now.
 */
function tidy(rest) {
    return rest
        .replace(/\s*[([]\s*[^()[\]]{0,40}?[:\-–]?\s*[)\]]/g, (m) => (/[a-z0-9]\s*[)\]]$/i.test(m) && !/[:\-–]\s*[)\]]$/.test(m) ? m : ''))
        .replace(/[\s:\-–]*(?:the\s+)?(?:deadline|due(?:\s+date)?|last\s+date)\s*[:\-–]?\s*$/i, '')
        .replace(/\s*[:\-–]\s*$/, '')
        .trim();
}

const LEAD = /^(?:to|about|regarding|that|ki|ke\s+liye|for|mujhe|me)\s+/i;
const TAIL = /\s+(?:please|pls|plz|na|ok|okay|ke\s+liye|yaad\s+dila\w*)$/i;

/** What to remind about, without the "to" or the "ki" in front: "to call Rahul" is "call Rahul". */
function whatOf(words) {
    let text = String(words || '').trim();
    for (let i = 0; i < 3; i++) {
        text = text.replace(LEAD, '').replace(TAIL, '').trim();
    }
    return text.replace(/^[,:\-–\s]+|[,:\-–\s]+$/g, '');
}

/**
 * A reminder asked for in words, from what follows "remind me": "to call Rahul at 4:30", "in 30 minutes to drink water",
 * "to take medicine every day at 9pm". { text, at, repeat?, say } when it is clear; otherwise { ask }, one short question
 * to put back ("When should I remind you to call the bank?", "Is that 5 AM or 5 PM tomorrow?"), and nothing is set.
 * accept: the person said yes to what the last question offered ("Shall I make it 6 PM tomorrow?").
 */
function remindFrom(words, now = Date.now(), { accept = false } = {}) {
    const line = String(words || '').trim();
    const when = readWhen(line, now);
    const rest = when ? cutOut(line, when.cuts) : line;
    const text = whatOf(rest);
    // Asked back in their words, turned to face them: "about my exam" is "about your exam".
    const theirs = text.replace(/\bmy\b/gi, 'your').replace(/\bmine\b/gi, 'yours').replace(/\bmyself\b/gi, 'yourself');
    const about = text ? ` ${/^(?:about|regarding)\b/i.test(rest) ? 'about' : 'to'} ${theirs}` : '';
    if (!when) {
        return { ask: `When should I remind you${about}?`, text };
    }
    const offer = accept ? when.ask?.offer : undefined;
    if (when.ask && !offer) {
        return { ask: when.ask.kind === 'when' ? `What time today should I remind you${about}?` : when.ask.say, text };
    }
    const at = offer ? offer.at : when.at;
    const repeat = offer ? undefined : when.repeat;
    if (!text) {
        return { ask: `What should I remind you about ${repeat ? '' : 'at '}${whenWords(at, now, repeat)}?`, text };
    }
    return { text, at, ...(repeat ? { repeat } : {}), say: whenWords(at, now, repeat) };
}

/** A question Fyx put back about a reminder, so the next words can answer it. */
const ASKED_BACK = /\bshould I remind you\b|^Is that .+\?$|has already gone\. Shall I make it\b|^I can repeat a reminder\b|\bShall I remind you\b/;
/** The question offered something, and a yes sets it. */
const OFFERED = /\bShall I (?:make it|set it once|remind you)\b/;

module.exports = { todoWhen, remindFrom, whatOf, ASKED_BACK, OFFERED };
