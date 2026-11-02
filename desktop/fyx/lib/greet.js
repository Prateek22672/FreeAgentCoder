'use strict';

/**
 * What Fyx says when the laptop opens: a greeting for the time of day, a question a person would ask ("how was your
 * day?"), and the plan in a sentence. Several ways of saying each, picked by the day, so it is never the same line
 * every morning, and short, because it is spoken.
 */

function pick(list, seed) {
    return list[Math.abs(seed) % list.length];
}

/** A number of things, as said aloud: "one thing", "three things". */
function count(n, one) {
    const words = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
    return `${words[n] ?? n} ${n === 1 ? one : `${one}s`}`;
}

/**
 * @param {{ name?: string, now: number, open: number, done: number, first?: string, paused?: string }} day
 * @returns {string}
 */
function greetLine({ name, now, open, done, first, paused }) {
    const d = new Date(now);
    const hour = d.getHours();
    const seed = d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate() + hour;
    const you = name ? `, ${name}` : '';
    // "Hey Prateek", "Hi Prateek": no comma after a short hello.
    const hey = name ? ` ${name}` : '';
    const weekday = d.getDay();

    let hello;
    if (hour < 5) {
        hello = pick([`Still up${you}? Don't forget to rest.`, `Late one tonight${you}. I'm here if you need me.`], seed);
    } else if (hour < 12) {
        hello = weekday === 1
            ? pick([`Good morning${you}. New week, fresh start.`, `Morning${you}. Happy Monday.`], seed)
            : pick([`Good morning${you}. How did you sleep?`, `Morning${you}! Ready when you are.`, `Good morning${you}. Hope you're feeling good today.`], seed);
    } else if (hour < 17) {
        hello = pick([`Hey${hey}. How's your day going?`, `Good afternoon${you}. How's it going so far?`, `Hi${hey}. Good to see you back.`], seed);
    } else {
        hello = weekday === 5
            ? pick([`Hey${hey}, happy Friday. How was your week?`, `Good evening${you}. You made it to Friday.`], seed)
            : pick([`Hey${hey}, how was your day?`, `Good evening${you}. How did today go?`, `Welcome back${you}. How was your day?`], seed);
    }

    let plan;
    if (paused && open === 0) {
        plan = `One task is waiting for you: ${paused}.`;
    } else if (open === 0 && done > 0) {
        plan = pick([`Everything on your list is done. Nice work.`, `You've cleared your list today. Well done.`], seed);
    } else if (open === 0) {
        plan = pick([`Your list is clear. What would you like to get done?`, `Nothing planned yet. Tell me what's on your mind.`], seed);
    } else if (done > 0) {
        const left = count(open, 'thing').split(' ')[0];
        plan = `You've done ${count(done, 'thing')} already. ${left[0].toUpperCase()}${left.slice(1)} to go${first ? `, starting with ${first}` : ''}.`;
    } else {
        plan = `You've got ${count(open, 'thing')} on your list${first ? `. First up: ${first}` : ''}.`;
    }
    return `${hello} ${plan}`.replace(/\s+/g, ' ').trim();
}

/** Said when the laptop opens, to someone who asked Fyx to talk: a hello and the day, and no question it did not need. */
function helloLine({ name, now, open }) {
    const hour = new Date(now).getHours();
    const word = hour < 5 ? 'Hi' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const you = name ? `${word}, ${name}.` : `${word}.`;
    return open ? `${you} ${count(open, 'thing')[0].toUpperCase()}${count(open, 'thing').slice(1)} on your list today.` : you;
}

module.exports = { greetLine, helloLine };
