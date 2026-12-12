'use strict';

/**
 * Which tile gets the big slot on the widget's new layouts (Bento, Glance, Black grid), and what comes after it. Pure: the
 * same inputs always give the same order, and nothing here reads a file or the clock by itself.
 *
 * The order is decided in three layers, each only able to move the last:
 *   1. What is happening now wins: the agent waiting for an OK or working, a focus timer running, a reply waiting.
 *   2. Then the time of day: the morning is the brief and Today, work hours are the agent and Focus, the evening is the wrap-up.
 *   3. Then what the person really uses: counts of how often each tile was pressed, and in which hours. Only counts are kept,
 *      never what a tile said. Until there is about a week of them, the first two layers decide alone.
 *
 * It runs in the main process (usage record, validation) and, as a plain script, in the widget page (the timer lives there).
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        root.TileOrder = api;
    }
})(typeof self !== 'undefined' ? self : globalThis, function () {
    const DAY = 24 * 60 * 60 * 1000;

    /** The widget's layouts: Classic is today's, and stays the default so nothing changes until the person chooses. */
    const LAYOUTS = ['classic', 'bento', 'glance', 'blackgrid'];
    const layoutOf = (name) => (LAYOUTS.includes(name) ? name : 'classic');

    /** The kinds of tile the new layouts draw. */
    const TILES = ['agent', 'today', 'focus', 'brief', 'mail', 'week'];

    /** What the time of day suggests, before anything else is known. */
    const DAY_PART_BASE = {
        morning: { brief: 60, today: 50, mail: 40, agent: 30, focus: 20, week: 5 },
        work: { agent: 60, focus: 50, today: 40, mail: 35, brief: 25, week: 5 },
        evening: { brief: 60, week: 50, today: 40, agent: 30, mail: 25, focus: 15 },
    };

    /** Morning is until noon, work hours the afternoon, the evening runs through the night to five. */
    function dayPart(now) {
        const hour = new Date(now).getHours();
        return hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 18 ? 'work' : 'evening';
    }

    /** The agent: what needs the person is first, then what is under way, then what just ended. */
    const AGENT_STATE_BOOST = { waiting: 1000, working: 900, failed: 850, paused: 300, done: 200, stopped: 120 };
    const TIMER_BOOST = 800;
    const REPLY_BOOST = 700;
    const MAIL_PRESENT = 20;
    // A mail with a deadline or marked urgent, and a to-do the person put first: both are worth the top card (above the day part).
    const URGENT_MAIL_BOOST = 260;
    const PRIORITY_BOOST = 240;
    const STATE_FLOOR = 100;

    /** About a week of counts: six days since the first, and enough presses for a pattern to mean something. */
    const READY_DAYS = 6;
    const READY_PRESSES = 12;

    const clean = (n) => (Number.isFinite(n) && n > 0 ? Math.min(100000, Math.floor(n)) : 0);

    function emptyUsage(now) {
        return { v: 1, since: Number.isFinite(now) ? now : 0, counts: {}, hours: {} };
    }

    /** Whatever was on disk, read as a usage record: only known tiles, only whole numbers, 24 hours each. */
    function normalizeUsage(raw, now) {
        const out = emptyUsage(now);
        if (!raw || typeof raw !== 'object') {
            return out;
        }
        if (Number.isFinite(raw.since) && raw.since > 0 && raw.since <= (Number.isFinite(now) ? now : Infinity)) {
            out.since = raw.since;
        }
        for (const tile of TILES) {
            const count = clean(raw.counts?.[tile]);
            if (count) {
                out.counts[tile] = count;
            }
            const hours = Array.isArray(raw.hours?.[tile]) ? raw.hours[tile] : [];
            const row = Array.from({ length: 24 }, (_, h) => clean(hours[h]));
            if (row.some(Boolean)) {
                out.hours[tile] = row;
            }
        }
        return out;
    }

    /** One more press of a tile, at this hour. A new record: the old one is not changed. */
    function recordUse(usage, tile, now) {
        const base = normalizeUsage(usage, now);
        if (!TILES.includes(tile)) {
            return base;
        }
        const hour = new Date(now).getHours();
        const row = base.hours[tile] ? base.hours[tile].slice() : new Array(24).fill(0);
        row[hour] = clean(row[hour] + 1);
        return { ...base, counts: { ...base.counts, [tile]: clean((base.counts[tile] || 0) + 1) }, hours: { ...base.hours, [tile]: row } };
    }

    const totalPresses = (usage) => TILES.reduce((sum, tile) => sum + (usage?.counts?.[tile] || 0), 0);

    /** Whole days of counts so far. */
    const usageDays = (usage, now) => (usage?.since > 0 ? Math.max(0, Math.floor((now - usage.since) / DAY)) : 0);

    function usageReady(usage, now) {
        return !!usage && usageDays(usage, now) >= READY_DAYS && totalPresses(usage) >= READY_PRESSES;
    }

    /** Which tile a pressed button belongs to; anything else is not counted. */
    const ACT_TILE = {
        agent: 'agent', stop: 'agent', allow: 'agent', 'allow-rest': 'agent', deny: 'agent', preview: 'agent', continue: 'agent', vscode: 'agent', newtask: 'agent',
        toggle: 'today', expand: 'today', addtodo: 'today', doit: 'today',
        focus: 'focus', focuslen: 'focus', pause: 'focus', resume: 'focus', stopfocus: 'focus', breathe: 'focus',
        job: 'brief', hintskip: 'brief', tomorrow: 'brief',
        mailtop: 'mail', mailgot: 'mail', openmail: 'mail', mailmore: 'mail', mailall: 'mail', mailweb: 'mail', mailprio: 'mail',
        briefgot: 'brief', briefprio: 'brief',
        weekopen: 'week',
    };
    const tileOfAct = (act) => ACT_TILE[String(act)] || null;

    /** How much the person's own habit says a tile belongs first now: this hour (and the ones beside it) and overall. */
    function habitScore(usage, tile, hour) {
        const near = (h) => [(h + 23) % 24, h, (h + 1) % 24];
        const inHour = (t) => near(hour).reduce((sum, h) => sum + (usage.hours?.[t]?.[h] || 0), 0);
        const hourAll = TILES.reduce((sum, t) => sum + inHour(t), 0);
        const all = totalPresses(usage);
        const hourShare = hourAll ? inHour(tile) / hourAll : 0;
        const share = all ? (usage.counts?.[tile] || 0) / all : 0;
        return Math.round(35 * hourShare + 25 * share);
    }

    /**
     * @param {{ now: number, state?: { agent?: string, timer?: boolean, replyReady?: boolean, mailCount?: number, hasBrief?: boolean, hasWeek?: boolean }, usage?: any, adapt?: boolean }} input
     * @returns {{ hero: string, order: string[], reason: 'state' | 'usage' | 'time', part: string, learned: boolean }}
     */
    function tileOrder({ now, state = {}, usage, adapt = true }) {
        const part = dayPart(now);
        const hour = new Date(now).getHours();
        const learned = adapt !== false && usageReady(usage, now);
        const here = TILES.filter((tile) => tile === 'agent' || tile === 'today' || tile === 'focus'
            || (tile === 'brief' && state.hasBrief) || (tile === 'mail' && (state.mailCount > 0 || state.replyReady)) || (tile === 'week' && state.hasWeek));
        const stateBoost = (tile) => {
            if (tile === 'agent') {
                return AGENT_STATE_BOOST[state.agent] || 0;
            }
            if (tile === 'focus') {
                return state.timer ? TIMER_BOOST : 0;
            }
            if (tile === 'mail') {
                return (state.replyReady ? REPLY_BOOST : 0) + (state.mailCount > 0 ? MAIL_PRESENT : 0) + (state.mailUrgent ? URGENT_MAIL_BOOST : 0);
            }
            if (tile === 'today') {
                // Something the person put first is what the day is about.
                return state.priorityOpen > 0 ? PRIORITY_BOOST : 0;
            }
            return 0;
        };
        const score = (tile, withUsage) => stateBoost(tile) + DAY_PART_BASE[part][tile] + (withUsage ? habitScore(usage, tile, hour) : 0);
        const rank = (withUsage) => here.slice().sort((a, b) => score(b, withUsage) - score(a, withUsage) || TILES.indexOf(a) - TILES.indexOf(b));
        const order = rank(learned);
        const hero = order[0];
        const reason = stateBoost(hero) >= STATE_FLOOR ? 'state' : learned && rank(false)[0] !== hero ? 'usage' : 'time';
        return { hero, order, reason, part, learned };
    }

    // ---- The Smart Stack (Glance, 6 Dec 2026): one module holding a card for each tile, the top one chosen here ----

    /** Open to-dos from which a day counts as heavy (the Today page earns its place). */
    const HEAVY_DAY = 3;

    /** After a hand has gone through the stack, its order and its top card hold still this long. */
    const STACK_HANDS_OFF = 45_000;

    /**
     * A page of the stack is a tile, a tile with a number (the second and third important mail: "mail:1", "mail:2"), or one of the
     * pages that are not tiles: what Fyx did today ("fyx") and Fyx's notes ("notes").
     */
    const EXTRA_PAGES = ['fyx', 'notes', 'can', 'mine', 'link', 'learn'];
    const pageBase = (id) => String(id).split(':')[0];
    const isPage = (id) => typeof id === 'string' && /^[a-z]+(?::\d)?$/.test(id) && (TILES.includes(pageBase(id)) || EXTRA_PAGES.includes(pageBase(id)));

    /**
     * How long a page stays on top when the stack turns by itself (6 Dec 2026, the owner: "switches automatically, smartly, about every
     * 2 min; more time for important tasks or to-dos, less for timers and the rest"). Important: two minutes. Useful: 80 s. Light: 40 s.
     */
    const DWELL = { high: 120_000, mid: 80_000, low: 40_000 };
    function stackDwell(id, f = {}) {
        const base = pageBase(id);
        const first = !String(id).includes(':');
        switch (base) {
            case 'agent':
                return ['waiting', 'working', 'failed'].includes(f.agent) ? DWELL.high : DWELL.mid;
            case 'mail':
                return first && (f.mailUrgent || f.replyReady) ? DWELL.high : DWELL.mid;
            case 'today':
                return f.priorityOpen > 0 ? DWELL.high : DWELL.mid;
            case 'brief':
                return f.jobCount > 0 ? DWELL.mid : DWELL.low;
            case 'fyx':
            case 'link':
            case 'learn':
                return DWELL.mid;
            default:
                // the focus timer, the week, the notes: a glance is enough
                return DWELL.low;
        }
    }

    /** The page the stack turns to by itself: the one after the top, round to the first again. */
    function stackAutoNext(ids, top) {
        const list = Array.isArray(ids) ? ids : [];
        if (list.length < 2) {
            return list[0] || '';
        }
        const at = list.indexOf(top);
        return list[(at + 1) % list.length];
    }

    /**
     * The stack's pages and which is on top. `prev` is what this returned last time (or nothing). The top card is the one
     * tileOrder puts first; it changes when that changes, never from under a hand that went through the stack in the last 45 s
     * (then the pages keep their order too, so what the person was reading stays where it was), and a page the person chose
     * stays on top until Fyx's own choice changes. A card that is gone (a mail put away) gives its place to the next.
     * @returns {{ ids: string[], top: string, touched: number, decided: string }}
     */
    function stackNext(prev, order, now, handsOff = STACK_HANDS_OFF) {
        const fresh = Array.isArray(order?.order) ? order.order.filter(isPage) : [];
        const was = prev && typeof prev === 'object' ? prev : {};
        const touched = Number.isFinite(was.touched) && was.touched > 0 ? was.touched : 0;
        const kept = Array.isArray(was.ids) ? was.ids : [];
        const held = touched > 0 && now - touched < handsOff && kept.length > 0;
        const ids = held ? [...kept.filter((id) => fresh.includes(id)), ...fresh.filter((id) => !kept.includes(id))] : fresh.slice();
        const hero = ids.includes(order?.hero) ? order.hero : ids[0] || '';
        // What was decided: the card, and whether the state (an OK asked for, work under way) put it there. The agent asking
        // for an OK is a new decision even when the agent was already first for the hour.
        const decision = hero + (order?.reason === 'state' ? '!' : '');
        let top = hero;
        if (ids.includes(was.top) && (held || was.decided === decision)) {
            top = was.top;
        }
        // While a hand is on the stack the decision is not taken in, so it is acted on the moment the hand has been away.
        return { ids, top: ids.length ? top : '', touched, decided: held && was.decided ? was.decided : decision };
    }

    /**
     * Whether a card has something worth a page in the stack (6 Dec 2026, the owner: of six pages only three or four said
     * anything; the rest were filler until the person had put something first or had a heavy day). A page has to earn its place:
     *   agent  - only while it is doing, waiting on, or has just finished something (not the idle "build anything" card);
     *   today  - a to-do put first, or three or more open (a heavy day); one or two small ones are in the list under the stack;
     *   focus  - only while a timer runs, or when a to-do was put first (so there is something to focus on);
     *   brief  - jobs Fyx did or a thought with a real press (not a recap that only says how the day went);
     *   mail   - a mail card or a reply waiting;
     *   week   - a streak of three days, or the Sunday-evening look back with a few done.
     * @param {string} tile
     * @param {{ now?: number, agentLive?: boolean, openCount?: number, priorityOpen?: number, timer?: boolean, jobCount?: number, hintAct?: boolean, mailCount?: number, replyReady?: boolean, streak?: number, weekTotal?: number }} f
     */
    function stackWorthy(tile, f = {}) {
        const when = new Date(Number.isFinite(f.now) ? f.now : 0);
        switch (tile) {
            case 'agent':
                return !!f.agentLive;
            case 'today':
                return f.priorityOpen > 0 || f.openCount >= HEAVY_DAY;
            case 'focus':
                return !!f.timer || f.priorityOpen > 0;
            case 'brief':
                return f.jobCount > 0 || !!f.hintAct;
            case 'mail':
                return f.mailCount > 0 || !!f.replyReady;
            case 'week':
                return f.streak >= 3 || (when.getDay() === 0 && when.getHours() >= 18 && f.weekTotal >= 3);
            default:
                return false;
        }
    }

    /**
     * The pages the Smart Stack holds: the cards of `ids` (already in order) that earn a place. The stack is never empty: when
     * nothing does, the agent card stays, because it is the way to start something (New task).
     * @param {string[]} ids
     * @param {Parameters<typeof stackWorthy>[1]} facts
     */
    function stackPages(ids, facts) {
        const list = (Array.isArray(ids) ? ids : []).filter((id) => TILES.includes(id));
        const worthy = list.filter((id) => stackWorthy(id, facts));
        return worthy.length ? worthy : list.includes('agent') ? ['agent'] : list.slice(0, 1);
    }

    /** A moment as the small right-hand label of a row: a clock time today, "Tomorrow", a weekday, or "Overdue". */
    function whenLabel(at, now) {
        if (!Number.isFinite(at) || at <= 0) {
            return { text: '', tone: '' };
        }
        const day = (ms) => new Date(ms).setHours(0, 0, 0, 0);
        const apart = Math.round((day(at) - day(now)) / DAY);
        if (apart < 0) {
            return { text: 'Overdue', tone: 'late' };
        }
        if (apart === 0) {
            const clock = new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
            return { text: clock, tone: at < now ? 'late' : at - now < 60 * 60 * 1000 ? 'soon' : '' };
        }
        if (apart === 1) {
            return { text: 'Tomorrow', tone: '' };
        }
        return { text: apart < 7 ? new Date(at).toLocaleDateString([], { weekday: 'short' }) : new Date(at).toLocaleDateString([], { day: 'numeric', month: 'short' }), tone: '' };
    }

    /**
     * What is coming up, as rows of one list (the Stocks-style list under the stack): to-dos the person put first, then
     * whatever has a time (to-dos with a due time, mail events), soonest first, then the rest of the open to-dos. Real rows only:
     * nothing is made up, and a row the caller already shows elsewhere is left out (`skip`: ids).
     * @param {{ todos?: any[], mails?: any[], now: number, max?: number, skip?: string[] }} input
     * @returns {{ kind: 'todo' | 'mail', id: string, title: string, sub: string, when: string, tone: string, priority: boolean, at: number }[]}
     */
    function agendaRows({ todos = [], mails = [], now, max = 4, skip = [] }) {
        const leave = new Set(skip.map(String));
        const rows = [];
        for (const t of Array.isArray(todos) ? todos : []) {
            if (!t || t.done || !t.text || leave.has(String(t.id))) {
                continue;
            }
            const priority = !!(t.priority || t.pinned);
            const at = Number(t.dueAt) || 0;
            const w = whenLabel(at, now);
            rows.push({ kind: 'todo', id: String(t.id), title: String(t.text), sub: priority ? 'Priority' : '', when: w.text, tone: w.tone, priority, at, made: Number(t.at) || 0 });
        }
        for (const m of Array.isArray(mails) ? mails : []) {
            if (!m || !m.subject || !(Number(m.at) > 0) || !m.timed || m.at < now - 60 * 60 * 1000 || leave.has(`mail:${m.uid}`)) {
                continue;
            }
            const w = whenLabel(m.at, now);
            rows.push({ kind: 'mail', id: String(m.uid), title: String(m.subject), sub: [m.label, m.from].filter(Boolean).join(' · '), when: w.text, tone: w.tone, priority: false, at: Number(m.at), made: 0 });
        }
        const rank = (r) => (r.priority ? 0 : r.at > 0 ? 1 : 2);
        rows.sort((a, b) => rank(a) - rank(b) || (a.at && b.at ? a.at - b.at : 0) || a.made - b.made);
        return rows.slice(0, Math.max(0, max)).map(({ made, ...row }) => row);
    }

    // ---- Up next, ranked (12 Dec 2026, the owner: "prioritizing looks so useless ... mails and important things should be on top,
    // others at the bottom ... without using any tokens or AI, and not lose correct content"). Rules a person can check, nothing sent
    // anywhere: how soon it is, what kind of thing it is (an exam, a payment), whether they marked it, whether the mail is urgent. ----

    const HOUR = 60 * 60 * 1000;
    /** What kind of thing a line is about, by its own words; the first that fits. */
    const KINDS = [
        ['Exam', /\b(?:exams?|tests?|quiz(?:zes)?|viva|mid-?sems?|end-?sems?|assessments?)\b/i],
        ['Interview', /\binterviews?\b/i],
        ['Deadline', /\b(?:deadlines?|due date|last date|submit|submission|apply by|closes on)\b/i],
        ['Payment', /\b(?:payments?|pay|bills?|fees?|invoices?|rent|emi|recharge)\b/i],
        ['Appointment', /\b(?:appointments?|doctor|dentist|hospital|clinic)\b/i],
        ['Travel', /\b(?:flights?|trains?|boarding|check-?in|pnr)\b/i],
        ['Results', /\b(?:results?|placements?|offer letter|shortlist(?:ed)?|selected)\b/i],
        ['Meeting', /\b(?:meetings?|call with|stand-?up|catch-?up)\b/i],
    ];
    /** Mail and to-dos that are rarely what matters today. */
    const LOW = /\b(?:newsletters?|digest|webinars?|sale|discounts?|\d+% off|promo(?:tion)?s?|unsubscribe|recommended for you|deal of the day)\b/i;
    const kindOf = (text) => (KINDS.find(([, re]) => re.test(String(text || ''))) || [''])[0];
    const dayOf = (ms) => new Date(ms).setHours(0, 0, 0, 0);

    /** How much the time counts: within three hours most, then today, tomorrow, the next days; an overdue to-do stays high. */
    function timeScore(at, now) {
        if (!(at > 0)) {
            return 0;
        }
        const days = Math.round((dayOf(at) - dayOf(now)) / DAY);
        if (at < now - HOUR) {
            return days < 0 ? 85 : 92;
        }
        if (at - now <= 3 * HOUR) {
            return 100;
        }
        return days <= 0 ? 90 : days === 1 ? 70 : days <= 3 ? 45 : days <= 7 ? 25 : 10;
    }

    // Written out here, not by the computer's locale, so the widget reads the same everywhere: "Mon 14 Dec", "1 PM", "10:30 AM".
    const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const dayText = (d) => `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTH_NAMES[d.getMonth()]}`;
    const clockText = (d) => `${d.getHours() % 12 || 12}${d.getMinutes() ? `:${String(d.getMinutes()).padStart(2, '0')}` : ''} ${d.getHours() < 12 ? 'AM' : 'PM'}`;

    /** "Today, 1 PM", "Tomorrow, 10:30 AM", "Mon 14 Dec, 1 PM · in 2 days", "Overdue". A time of exactly 9:00 or 0:00 was guessed, so it is left out. */
    function whenFull(at, now) {
        if (!(at > 0)) {
            return { text: '', tone: '' };
        }
        const d = new Date(at);
        const guessed = (d.getHours() === 9 || d.getHours() === 0) && d.getMinutes() === 0;
        const clock = guessed ? '' : clockText(d);
        const days = Math.round((dayOf(at) - dayOf(now)) / DAY);
        if (at < now - HOUR) {
            return { text: days < 0 ? `Overdue since ${dayText(d)}` : `Overdue, was ${clock || 'today'}`, tone: 'late' };
        }
        const day = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : dayText(d);
        const soon = days >= 2 && days <= 6 ? ` · in ${days} days` : '';
        return { text: `${day}${clock ? `, ${clock}` : ''}${soon}`, tone: at - now <= 3 * HOUR ? 'soon' : '' };
    }

    const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    const WEEKDAY = '(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?';
    const TIME = '\\d{1,2}(?:[:.]\\d{2})?\\s*(?:am|pm)';

    /**
     * A title without the date at its end, when that date is exactly the to-do's own due day and time, so it shows once, in the
     * time line ("JTP ONLINE TEST (IN CAMPUS) - 01 PM, 14 DEC 26 (MONDAY)" → "JTP ONLINE TEST (IN CAMPUS)" with "Mon 14 Dec, 1 PM").
     * Anything that does not match exactly is left as it was: nothing true is ever dropped.
     */
    function tidyTitle(text, at) {
        const line = String(text || '').replace(/\s+/g, ' ').trim();
        if (!(at > 0) || line.length < 12) {
            return line;
        }
        const d = new Date(at);
        const tail = new RegExp(`(?:\\s*[-\\u2013|,:]\\s*|\\s+)\\(?\\s*(?:(${TIME})\\s*,?\\s*)?(?:on\\s+)?(?:${WEEKDAY},?\\s*)?0?${d.getDate()}(?:st|nd|rd|th)?\\s*${MONTHS[d.getMonth()]}[a-z]*\\.?,?\\s*(?:'?\\d{2,4})?\\s*(?:,?\\s*(?:at\\s+)?(${TIME}))?\\s*(?:\\(\\s*${WEEKDAY}\\s*\\))?\\s*\\)?\\s*$`, 'i');
        const m = tail.exec(line);
        if (!m) {
            return line;
        }
        // A time in the words must be the due time itself, or the date stays where it was.
        const said = m[1] || m[2];
        if (said) {
            const t = /(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)/i.exec(said);
            const hour = (Number(t[1]) % 12) + (/pm/i.test(t[3]) ? 12 : 0);
            if (hour !== d.getHours() || Number(t[2] || 0) !== d.getMinutes()) {
                return line;
            }
        }
        const cut = line.slice(0, m.index).trim();
        return cut.length >= 6 ? cut : line;
    }

    /**
     * Up next, most important first. Each row: what it is (`type`), the reason it is where it is (`label`: Exam, Payment, Priority,
     * Mail …), its time in words (`when`), the title to show (`title`, tidied) and the words as they were (`full`).
     * @param {{ todos?: any[], mails?: any[], now: number, max?: number }} input
     */
    function rankNext({ todos = [], mails = [], now, max = 6 }) {
        const rows = [];
        for (const t of Array.isArray(todos) ? todos : []) {
            if (!t || t.done || !t.text) {
                continue;
            }
            const at = Number(t.dueAt) || 0;
            const kind = kindOf(t.text);
            const flagged = !!(t.priority || t.pinned);
            const made = Number(t.at) || 0;
            const stale = !at && made && now - made > 14 * DAY ? 10 : 0;
            // Time leads (what is due today beats what is due Monday); what kind of thing it is and the person's own mark come next.
            const score = timeScore(at, now) + (flagged ? 25 : 0) + (kind ? 20 : 0) - (LOW.test(t.text) ? 40 : 0) - stale;
            const w = whenFull(at, now);
            rows.push({ type: 'todo', id: `t${t.id}`, ref: t, score, at, made, label: kind || (flagged ? 'Priority' : ''), flagged, title: tidyTitle(t.text, at), full: String(t.text), when: w.text, tone: w.tone });
        }
        for (const m of Array.isArray(mails) ? mails : []) {
            if (!m || !m.subject) {
                continue;
            }
            const at = m.timed && Number(m.at) > 0 ? Number(m.at) : 0;
            const kind = kindOf(`${m.label || ''} ${m.subject}`);
            // Every mail here is one Fyx already found important; an urgent one, or one with a time soon, goes higher.
            const score = 10 + (m.urgent ? 25 : 0) + timeScore(at, now) + (kind ? 20 : 0) - (LOW.test(m.subject) ? 40 : 0);
            const w = whenFull(at, now);
            rows.push({ type: 'mail', id: `m${m.uid}`, ref: m, score, at, made: 0, label: m.label || kind || 'Mail', flagged: !!m.urgent, title: String(m.subject), full: String(m.subject), when: w.text, tone: w.tone });
        }
        rows.sort((a, b) => b.score - a.score || (a.at && b.at ? a.at - b.at : a.at ? -1 : b.at ? 1 : 0) || b.made - a.made);
        return rows.slice(0, Math.max(0, max));
    }

    return { LAYOUTS, layoutOf, TILES, tileOrder, dayPart, emptyUsage, normalizeUsage, recordUse, usageDays, usageReady, tileOfAct, totalPresses, stackNext, stackWorthy, stackPages, stackDwell, stackAutoNext, pageBase, isPage, DWELL, agendaRows, whenLabel, STACK_HANDS_OFF, rankNext, tidyTitle, whenFull, kindOf };
});
