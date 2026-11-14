'use strict';

const { datesIn, timesIn } = require('./mailSense');

const MORNING = 9;
const EVENING = 18;
const NIGHT = 20;
const TIME_WORDS = /^\d{1,2}(?:[:.]\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?/i;

/**
 * "call Maya tomorrow 5pm" is a to-do called "call Maya", due tomorrow at 5 PM, with its reminder. The words for the time
 * come out of the to-do. A to-do with no time in it stays as it is.
 */
function todoWhen(text, now = Date.now()) {
    const line = String(text || '').trim();
    const date = datesIn(line, now)[0];
    const time = timesIn(line)[0];
    if (!date && !time) {
        return { text: line };
    }
    const at = new Date(date ? date.day : now);
    const today = new Date(now).toDateString() === at.toDateString();
    const hour = /\btonight\b/i.test(line) ? NIGHT : today ? EVENING : MORNING;
    at.setHours(time ? time.h : hour, time ? time.min : 0, 0, 0);
    // "at 5pm" with 5pm already gone means tomorrow.
    if (!date && at.getTime() <= now) {
        at.setDate(at.getDate() + 1);
    }
    // "today", said later than the end of the working day, has no time worth reminding at.
    const noReminder = date && !time && at.getTime() <= now;
    const cuts = [];
    if (date) {
        cuts.push([date.index, date.end]);
    }
    if (time) {
        const words = TIME_WORDS.exec(line.slice(time.index));
        cuts.push([time.index, time.index + (words ? words[0].length : 0)]);
    }
    let rest = line;
    // Last first, so the earlier places stay right. The small word before a time goes with it.
    for (const [from, to] of cuts.sort((a, b) => b[0] - a[0])) {
        rest = `${rest.slice(0, from).replace(/\b(?:at|on|by)\s*$/i, '')} ${rest.slice(to)}`;
    }
    rest = rest.replace(/\s+/g, ' ').replace(/\s+([,.!?])/g, '$1').replace(/[,\s]+$/, '').trim();
    // What the date leaves empty goes too: "PayPal AI Hackathon 2026 (Application Deadline: 20 Nov)" was shown as
    // "… (Application Deadline: )" on Today (the owner, 14 Nov). The deadline is the to-do's due time now.
    rest = rest
        .replace(/\s*[([]\s*[^()[\]]{0,40}?[:\-–]?\s*[)\]]/g, (m) => (/[a-z0-9]\s*[)\]]$/i.test(m) && !/[:\-–]\s*[)\]]$/.test(m) ? m : ''))
        .replace(/[\s:\-–]*(?:the\s+)?(?:deadline|due(?:\s+date)?|last\s+date)\s*[:\-–]?\s*$/i, '')
        .replace(/\s*[:\-–]\s*$/, '')
        .trim();
    // Nothing left means the whole line was the time: keep what they said.
    return noReminder ? { text: rest || line } : { text: rest || line, dueAt: at.getTime() };
}

module.exports = { todoWhen };
