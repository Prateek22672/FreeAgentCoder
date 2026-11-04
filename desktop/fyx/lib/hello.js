'use strict';

/**
 * What Fyx says at the top of the widget. It greets differently each time someone comes back, and between what matters now
 * it asks something it can act on, so it is a companion and not a label. Only rules: no model, no tokens.
 */

const dayOfYear = (d) => Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86_400_000);

/** The same list, starting somewhere else each day, so no two days go alike. */
const turned = (list, by) => list.map((_, i) => list[(i + by) % list.length]);

/** Ways to say hello at this hour. The plain one comes first, then the rest in an order that changes by the day. */
function firstLines({ name, now }) {
    const d = new Date(now);
    const hour = d.getHours();
    const comma = name ? `, ${name}` : '';
    const space = name ? ` ${name}` : '';
    const weekday = d.toLocaleDateString('en', { weekday: 'long' });
    const weekend = /^(?:Friday|Saturday|Sunday)$/.test(weekday) ? [`Happy ${weekday}${comma}!`] : [];
    if (hour >= 23 || hour < 5) {
        return [`Still up${comma}?`, ...turned([`Hey${space}, late one tonight.`, `Night owl mode${comma}?`, `Good to see you${comma}.`], dayOfYear(d))];
    }
    if (hour < 12) {
        return [`Good morning${comma}.`, ...turned([`Morning${comma}!`, `Hey${space}, ready for today?`, `Good to see you${comma}.`, ...weekend], dayOfYear(d))];
    }
    if (hour < 17) {
        return [`Good afternoon${comma}.`, ...turned([`Hi${space}, how’s it going?`, `Good to see you${comma}.`, `Hey${space}, welcome back.`, ...weekend], dayOfYear(d))];
    }
    return [`Good evening${comma}.`, ...turned([`Evening${comma}!`, `Hey${space}, how was your day?`, `Hey${space}, welcome back.`, ...weekend], dayOfYear(d))];
}

const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** What it asks or says between the main point, each with what pressing it does. Short enough for one line. */
function moments({ now, open = 0, done = 0, newMail = 0, nextTodo }) {
    const d = new Date(now);
    const hour = d.getHours();
    const late = hour >= 23 || hour < 5;
    const list = [];
    if (newMail) {
        list.push({ bold: `${count(newMail, 'new mail')}. Read them?`, act: 'hellomail' });
    }
    if (done && open) {
        list.push({ bold: `${done} done, ${open} to go. Nice pace!`, act: 'askopen' });
    } else if (done && !open) {
        list.push({ bold: 'All done today. Well played!', act: 'addtodo' });
    }
    if (nextTodo && !late) {
        list.push({ bold: 'Ready for 25 minutes of focus?', act: 'focus', id: nextTodo, min: 25 });
    }
    const asks = late
        ? [{ bold: 'Shall I remind you tomorrow?', act: 'addtodo' }, { bold: 'What’s on your mind?', act: 'askopen' }]
        : [{ bold: 'Anything special today?', act: 'addtodo' }, { bold: 'Shall I note something?', act: 'addtodo' }, { bold: 'What’s on your mind?', act: 'askopen' }, { bold: 'Need a hand with anything?', act: 'askopen' }];
    return [...list, ...turned(asks, dayOfYear(d))];
}

function helloWords(today) {
    return { firsts: firstLines(today), moments: moments(today) };
}

module.exports = { helloWords, firstLines, moments };
