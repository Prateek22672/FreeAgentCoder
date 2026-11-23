'use strict';

/**
 * What Fyx thinks matters right now: what goes on top of the stack, what it says, and the one thing it suggests. It weighs
 * what the agent is doing, what mail is due and how soon, what is new, the to-dos and which kind of app the person is in.
 * Worked out on this computer by rules, with no model and no tokens, so what a mail says still goes nowhere.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const LINE_LENGTH = 38;

const APPS = [
    ['meeting', /zoom meeting|zoom workplace|microsoft teams|\bmeet - |webex|google meet/i],
    ['coding', /visual studio code|\bcursor\b|intellij|pycharm|webstorm|android studio|visual studio\b|antigravity|windsurf/i],
    ['docs', /\b(?:word|powerpoint|excel|onenote|acrobat|notion)\b/i],
    ['video', /youtube|netflix|prime video|vlc media/i],
    ['browser', /google chrome|microsoft.{0,3}edge|firefox|brave|opera/i],
];

/** The kind of app from its window's title. Only the kind is ever used; the title is not kept. */
function appKind(title) {
    return APPS.find(([, re]) => re.test(title || ''))?.[0] || 'other';
}

const AGENT_WEIGHT = { waiting: 100, failed: 88, done: 72, working: 60, paused: 52, stopped: 40 };

const shortly = (text) => {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    return clean.length > LINE_LENGTH ? `${clean.slice(0, LINE_LENGTH).replace(/\s+\S*$/, '')}…` : clean;
};

/** How much a mail matters this minute, and the words for it. */
function weighMail(m, now) {
    const minutes = m.timed && m.at > now ? Math.round((m.at - now) / MINUTE) : undefined;
    const named = m.when && m.when !== 'over' ? m.headline : shortly(m.subject);
    if (minutes !== undefined && minutes <= 60) {
        return { score: 96, line: { plain: `In ${minutes} minute${minutes === 1 ? '' : 's'}:`, bold: shortly(m.subject) } };
    }
    if (/^today/.test(m.when || '')) {
        return { score: m.isNew ? 86 : 82, line: { plain: m.isNew ? 'New:' : '', bold: named } };
    }
    if (m.isNew) {
        return { score: 78, line: { plain: 'New:', bold: named } };
    }
    if (/^tomorrow/.test(m.when || '')) {
        return { score: 58, line: { plain: '', bold: named } };
    }
    return { score: m.unread ? 46 : 30, line: { plain: '', bold: named } };
}

/** The one thing worth suggesting, if there is one. Only what can be done at once with a press. */
function suggest({ now, status, todos, projects, front, codingFor, skipped, mails, doneToday, fyxDid = 0 }) {
    const hour = new Date(now).getHours();
    const free = (id) => !skipped.has(id);
    const busy = status?.state === 'working' || status?.state === 'waiting';
    const open = todos.filter((t) => !t.done);
    // The start of the day: what it holds, said once.
    if (free('morning') && hour >= 5 && hour < 12 && mails.length + open.length > 0) {
        const count = mails.length + open.length;
        const first = mails[0] ? (mails[0].when && mails[0].when !== 'over' ? mails[0].headline : mails[0].subject) : open[0].text;
        return { id: 'morning', score: 62, text: `${count} thing${count === 1 ? '' : 's'} today. First: ${shortly(first)}.`, act: null, data: {} };
    }
    // The end of it: how it went, and the rest moved on if they like.
    // With what Fyx did for them today first: the day's receipt (the owner's plan, 23 Nov).
    if (free('evening') && hour >= 18 && (doneToday > 0 || open.length > 0 || fyxDid > 0)) {
        const did = fyxDid ? `Fyx did ${fyxDid} thing${fyxDid === 1 ? '' : 's'} for you today. ` : '';
        const today = fyxDid ? '' : ' today';
        if (!open.length) {
            return { id: 'evening', score: 42, text: doneToday ? `${did}You finished all ${doneToday}${today}. Nice work.` : `${did}Nothing is left on your list.`, act: null, data: {} };
        }
        return { id: 'evening', score: 42, text: `${did}You finished ${doneToday}${today}, and ${open.length} ${open.length === 1 ? 'is' : 'are'} left.`, act: 'tomorrow', label: 'Move to tomorrow', data: {} };
    }
    if (free('break') && codingFor >= 90 * MINUTE) {
        const hours = Math.floor(codingFor / HOUR);
        const minutes = Math.round((codingFor % HOUR) / MINUTE);
        return { id: 'break', score: 44, text: `You have been coding for ${hours ? `${hours} h ` : ''}${minutes} min. A minute away helps.`, act: 'breathe', label: 'Breathe', data: {} };
    }
    const changed = projects.find((p) => p.changes >= 5);
    if (free('commit') && changed && front === 'coding' && hour >= 18) {
        return { id: 'commit', score: 40, text: `${changed.name} has ${changed.changes} changes not committed.`, act: 'open', label: 'Open it', data: { i: projects.indexOf(changed) } };
    }
    const next = todos.find((t) => !t.done);
    if (free('hand') && next && front === 'coding' && !busy) {
        return { id: 'hand', score: 36, text: `Hand “${shortly(next.text)}” to FreeAgentCoder?`, act: 'doit', label: 'Do it', data: { id: next.id } };
    }
    if (free('focus') && next && !busy && hour >= 8 && hour < 21) {
        return { id: 'focus', score: 24, text: `Give “${shortly(next.text)}” your full attention for a while?`, act: 'focus', label: 'Start focus', data: { id: next.id } };
    }
    return null;
}

/**
 * The decision. widgets is what the person chose to have in the stack. Important mail takes a card each, so the new one
 * and the ones before it are all there, the most pressing in front.
 */
function decide({ now = Date.now(), status, mails = [], todos = [], projects = [], front = 'other', codingFor = 0, widgets = [], use = {}, skipped = new Set(), doneToday = 0, jobs = [], fyxDid = 0 }) {
    const cards = [];
    // What Fyx did and what waits for the person: on top in the morning, high while a reply waits, else behind.
    if (jobs.length) {
        const hour = new Date(now).getHours();
        const ready = jobs.some((j) => j.state === 'ready');
        cards.push({ id: 'jobs', score: hour >= 5 && hour < 12 ? 92 : ready ? 80 : 48, line: null });
    }
    const open = todos.filter((t) => !t.done);
    const overdue = open.find((t) => t.dueAt && t.dueAt < now);
    const soon = open.find((t) => t.dueAt && t.dueAt >= now && t.dueAt - now <= 2 * HOUR);
    if (widgets.includes('now')) {
        const agent = AGENT_WEIGHT[status?.state] || 0;
        const dueScore = overdue ? 74 : soon ? 70 : 0;
        const line = dueScore > agent ? { plain: overdue ? 'Overdue:' : 'Soon:', bold: shortly((overdue || soon).text) } : null;
        cards.push({ id: 'now', score: Math.max(agent, dueScore, 20), line });
    }
    if (widgets.includes('mail')) {
        for (const m of mails) {
            const { score, line } = weighMail(m, now);
            cards.push({ id: `mail:${m.uid}`, score, line });
        }
    }
    const hint = suggest({ now, status, todos, projects, front, codingFor, skipped, mails, doneToday, fyxDid });
    if (hint) {
        cards.push({ id: 'hint', score: hint.score, line: null });
    }
    cards.sort((a, b) => b.score - a.score);
    const dynamic = cards.map((c) => c.id);
    // With no important mail, the mail widget still says so.
    // The rest in the order the person actually goes to them.
    const rest = widgets.filter((id) => id !== 'now' && (id !== 'mail' || !mails.length)).sort((a, b) => (use[b] || 0) - (use[a] || 0));
    const order = [...dynamic, ...rest];
    const top = order[0] || 'now';
    return {
        top,
        order,
        line: cards[0]?.line || null,
        hint,
        // In a call nothing moves and nothing pops up: it can all wait a few minutes.
        quiet: front === 'meeting',
    };
}

/** Mail due within the hour that has not been reminded of yet. */
function dueSoon(mails, told, now = Date.now()) {
    return mails.filter((m) => m.timed && m.at > now && m.at - now <= HOUR && !told.includes(`${m.uid}:${m.at}`));
}

module.exports = { decide, dueSoon, appKind };
