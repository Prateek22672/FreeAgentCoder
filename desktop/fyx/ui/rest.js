'use strict';

/**
 * What the resting island says at its right end (6 Dec 2026, the owner: "it's just showing some ring with red color progress, that
 * doesn't make any sense in daily usage ... every 5 to 10 seconds it switches from time to hi, and hi to again time, and like that
 * to date and all"). ONE short line that rotates: the time, a greeting, the date, and only when Fyx really has them, the next
 * thing on the person's day within two hours and the battery while it charges or runs low.
 *
 * Plain logic with no page, so it is tested without a window (test/islandrest.test.js). ui/float.js draws it, one span, one
 * quick opacity crossfade every ROTATE_MS, a single timer that only runs while the resting island is on screen.
 */
(function (root) {
    /** How long each line stays, and the whole crossfade (out plus in) in ms. */
    const ROTATE_MS = 8000;
    const FADE_MS = 200;
    /** Only a next thing this close is worth a line. */
    const NEXT_WITHIN_MS = 2 * 60 * 60 * 1000;

    const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const two = (n) => String(n).padStart(2, '0');

    /** "9:41 PM", or "21:41" when the person's Windows is set to 24 hours. Built by hand so it reads the same on every computer. */
    function timeText(date, hour12 = true) {
        const h = date.getHours();
        const mm = two(date.getMinutes());
        return hour12 === false ? `${two(h)}:${mm}` : `${h % 12 || 12}:${mm} ${h < 12 ? 'AM' : 'PM'}`;
    }

    /** The same time without AM or PM, for beside a title ("Standup 3:00"). */
    function shortTime(date, hour12 = true) {
        const h = date.getHours();
        const mm = two(date.getMinutes());
        return hour12 === false ? `${two(h)}:${mm}` : `${h % 12 || 12}:${mm}`;
    }

    /** "Sun 7 Dec". */
    const dateText = (date) => `${DAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}`;
    /** "7 Dec", when the day name does not fit. */
    const dateShort = (date) => `${date.getDate()} ${MONTHS[date.getMonth()]}`;

    /** Morning, afternoon or evening; nothing from 10 pm to 5 am, when "Good night" would say goodbye. */
    function partOfDay(date) {
        const h = date.getHours();
        return h < 5 ? '' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 22 ? 'evening' : '';
    }

    /**
     * The greeting choices, longest first: "Hi Prateek" when Fyx has a short first name, else "Good evening"; each followed by a
     * shorter way of saying it, so the line is shortened rather than the island grown.
     */
    function greetChoices(date, name = '') {
        const first = String(name || '').trim().split(/\s+/)[0] || '';
        const part = partOfDay(date);
        const out = [];
        if (first && first.length <= 9) {
            out.push(`Hi ${first}`);
        }
        if (part) {
            out.push(`Good ${part}`, part[0].toUpperCase() + part.slice(1));
        }
        out.push('Hi there', 'Hi');
        return out;
    }

    /** The next thing, if it is still ahead and within two hours: { title, at } or null. */
    function nextEvent(next, now = Date.now()) {
        const at = Number(next && next.at);
        const title = String((next && next.title) || '').replace(/\s+/g, ' ').trim();
        if (!title || !Number.isFinite(at) || at <= now || at - now > NEXT_WITHIN_MS) {
            return null;
        }
        return { title, at };
    }

    /** "Standup 3:00": the title cut at whole words until the line fits, never a letter, never dots; null when not even one word fits. */
    function eventText(event, hour12, fits) {
        const when = shortTime(new Date(event.at), hour12);
        const words = event.title.split(' ');
        while (words.length) {
            const text = `${words.join(' ')} ${when}`;
            if (fits(text)) {
                return text;
            }
            words.pop();
        }
        return null;
    }

    /** "Charging 75%" while plugged in, "Battery 18%" under 20% unplugged, and nothing otherwise. */
    function powerChoices(power) {
        if (!power || !Number.isFinite(power.level)) {
            return [];
        }
        const level = Math.max(0, Math.min(100, Math.round(power.level)));
        if (power.charging) {
            return [`Charging ${level}%`, `${level}%`];
        }
        return level < 20 ? [`Battery ${level}%`, `${level}%`] : [];
    }

    const firstFit = (choices, fits) => choices.find((c) => fits(c)) || null;

    /**
     * The lines of one turn, in order: time, greeting, date, then the next event and the battery only when real.
     * ctx: { now: Date, hour12, name, nextUp: { title, at }, power: { level, charging } }; fits(text) says whether it sits on the
     * island at its fixed width. Each item is { key, text }.
     */
    function restItems(ctx = {}, fits = () => true) {
        const now = ctx.now instanceof Date ? ctx.now : new Date();
        const hour12 = ctx.hour12 !== false;
        const items = [{ key: 'time', text: timeText(now, hour12) }];
        const greet = firstFit(greetChoices(now, ctx.name), fits);
        if (greet) {
            items.push({ key: 'greet', text: greet });
        }
        const date = firstFit([dateText(now), dateShort(now)], fits);
        if (date) {
            items.push({ key: 'date', text: date });
        }
        const event = nextEvent(ctx.nextUp, now.getTime());
        const said = event ? eventText(event, hour12, fits) : null;
        if (said) {
            items.push({ key: 'event', text: said });
        }
        const power = firstFit(powerChoices(ctx.power), fits);
        if (power) {
            items.push({ key: 'battery', text: power });
        }
        return items;
    }

    /** Ms until the next whole minute, so a clock line is fresh the moment the minute turns. */
    const msToNextMinute = (date = new Date()) => 60000 - (date.getSeconds() * 1000 + date.getMilliseconds());

    const api = { ROTATE_MS, FADE_MS, NEXT_WITHIN_MS, timeText, shortTime, dateText, dateShort, partOfDay, greetChoices, nextEvent, eventText, powerChoices, restItems, msToNextMinute };
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        root.IslandRest = api;
    }
})(typeof window !== 'undefined' ? window : globalThis);
