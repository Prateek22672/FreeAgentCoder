'use strict';

/**
 * The widget's new layouts (7 Dec 2026, the owner: "try different ways"): Bento, Glance and Black grid, beside Classic (today's,
 * in stack.js, which stays the default). They show the same things and press the same buttons as Classic, from the same data:
 *   - the agent (what it is doing, or the last thing, or what is next),
 *   - Today (the to-dos, tickable),
 *   - Focus (the timer),
 *   - the daily brief (what Fyx did for the day, or the one thing it suggests),
 *   - important mail, and a reply waiting to be checked,
 *   - the week (to-dos finished on each of the last seven days; hidden while there is no history, never made up).
 * lib/tileOrder.js decides which tile has the big slot and what follows: what is happening now first, then the time of day,
 * then what the person really uses. Every number here is read from the data; nothing is invented.
 */

const LAYOUT_CHOICES = [
    ['classic', 'Classic', 'The stack you know'],
    ['bento', 'Bento', 'Mixed tiles, one big'],
    ['glance', 'Glance', 'Small glass cards'],
    ['blackgrid', 'Black grid', 'Short black rows'],
];

const layoutId = (d) => (window.TileOrder ? window.TileOrder.layoutOf(d?.widgetLayout) : 'classic');
const inLayout = (d) => layoutId(d) !== 'classic';

// ---- What is true now, and so what comes first ----

const RECENT_AS_STATE = { done: 'done', answered: 'done', failed: 'failed', paused: 'paused', stopped: 'stopped' };

/** The facts tileOrder needs: only what the data already says. */
function layoutFacts(d) {
    const n = agentNow(d);
    const last = n.recent?.[0];
    const fresh = !n.status && last && Date.now() - last.at < 30 * 60_000;
    const todos = (d.todos || []).filter((t) => !t.done);
    return {
        agent: n.status ? n.status.state : fresh ? RECENT_AS_STATE[last.state] || 'idle' : 'idle',
        timer: !!state.focus,
        replyReady: (d.jobs || []).some((j) => j.state === 'ready'),
        mailCount: d.mailCards?.length || 0,
        hasBrief: !!((d.jobs && d.jobs.length) || d.decision?.hint),
        hasWeek: (d.week?.total || 0) > 0,
        // What makes a card worth a page of the Glance stack (lib/tileOrder.js stackWorthy), and a top card worth the top.
        now: Date.now(),
        agentLive: !!(n.status || fresh),
        openCount: d.counts?.open || todos.length,
        priorityOpen: todos.filter((t) => t.priority || t.pinned).length,
        jobCount: d.jobs?.length || 0,
        hintAct: !!d.decision?.hint?.act,
        mailUrgent: (d.mailCards || []).some((m) => m.urgent),
        streak: d.week?.streak || 0,
        weekTotal: d.week?.total || 0,
    };
}

function layoutOrder(d) {
    return window.TileOrder.tileOrder({ now: Date.now(), state: layoutFacts(d), usage: d.layoutUse, adapt: d.widgetAdapt !== false });
}

/** Which tile sits in which shape. The first is the big one; the rest follow in order. */
function layoutPlan(layout, size, order) {
    // What fits: three tiles on Small, five on Medium, six on Large; the ones after are one press away (the stack, the dock).
    const [hero, ...rest] = order.slice(0, size === 's' ? 3 : size === 'm' ? 4 : 6);
    if (size === 's') {
        return [[hero, 'hero'], ...rest.slice(0, 2).map((id) => [id, 'mini'])];
    }
    if (layout === 'blackgrid') {
        return [[hero, 'hero'], ...rest.map((id) => [id, 'row'])];
    }
    if (layout === 'glance') {
        // Wide for the brief and mail; the squares go in pairs, so an odd one out is made wide rather than left beside a gap.
        const plan = rest.map((id) => [id, id === 'brief' || id === 'mail' ? 'wide' : 'sq']);
        const squares = plan.filter((p) => p[1] === 'sq');
        if (squares.length % 2) {
            squares[squares.length - 1][1] = 'wide';
        }
        return [[hero, 'hero'], ...plan];
    }
    // Bento: the big one, a tall one beside two squares (Today is the tall one unless it is the big one), then what is left.
    const tall = hero !== 'today' && rest.includes('today') ? 'today' : rest[0];
    const others = rest.filter((id) => id !== tall);
    const plan = [[hero, 'hero'], [tall, others.length ? 'tall' : 'wide']];
    if (others.length === 1) {
        plan[1][1] = 'tall';
        plan.push([others[0], 'tall']);
        return plan;
    }
    others.slice(0, 2).forEach((id) => plan.push([id, 'sq']));
    const left = others.slice(2);
    left.forEach((id, i) => plan.push([id, left.length % 2 === 1 && i === left.length - 1 ? 'wide' : 'sq']));
    return plan;
}

// ---- Small parts ----

const ltBtn = (b, extra = '') => `<button class="lt-btn ${b.kind || ''} ${extra}" data-act="${b.act}" ${b.attrs || ''}${b.title ? ` title="${esc(b.title)}"` : ''}>${b.label}</button>`;
// The overline is the name and then the details after " · "; the details give way first when the tile is narrow, so no word is cut.
const ltTop = (ov, corner = '') => {
    const [head, ...more] = String(ov).split(' · ');
    return `<div class="lt-top"><span class="lt-ov"><i class="lt-dot"></i><span>${head}</span>${more.map((m) => `<span class="lt-ovx"> · ${m}</span>`).join('')}</span>${corner}</div>`;
};
const ltCorner = (act = 'vscode', title = 'Open in VS Code', attrs = '') => `<button class="lt-corner" data-act="${act}" ${attrs} title="${esc(title)}" aria-label="${esc(title)}">${ICONS.arrow}</button>`;
const ltBar = (id, pct) => `<div class="lt-bar"><i ${id ? `id="${id}"` : ''} data-width="${Math.max(0, Math.min(100, pct)).toFixed(1)}"></i></div>`;
// What a tile is made of: a card, a dark tile, an accent-filled one (the big slot), or glass. Set per tile just before it is drawn.
let ltRoleNow = 'card';
const ltTile = (id, acc, shape, extra, inner, attrs = '') => `<div class="lt lt-${id} sh-${shape} r-${ltRoleNow} ${extra || ''}" data-tile="${id}" data-acc="${acc}" ${attrs}><i class="lt-wall" aria-hidden="true"></i>${inner}</div>`;

/** Bento: the big one is filled with its colour, Focus and the week are dark, mail is filled blue, the rest are cards. Glance is all glass, Black grid all black. */
function ltRole(layout, id, shape) {
    if (layout === 'glance') {
        return 'glass';
    }
    if (layout === 'blackgrid') {
        return 'dark';
    }
    return shape === 'hero' || id === 'mail' ? 'hero' : id === 'focus' || id === 'week' ? 'dark' : 'card';
}
const roomy = (shape) => shape === 'hero' || shape === 'tall';
// A small square or mini tile of words has no room for a button: the tile itself is the press, and the label says what it does.
const tilePress = (b) => (b ? `data-act="${b.act}" ${b.attrs || ''}` : '');
const ltHint = (b) => (b ? `<div class="lt-hint">${b.label}</div>` : '');

// ---- Notices: every card the person can answer has "Got it" (gone for good) and "Add to priority" (first on today's list) ----

const LT_FLAG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/></svg>';
/**
 * The buttons of a notice: its own press first (the solid one), then Got it, then Add to priority. The page sends only the kind
 * ('mail' or 'brief') and the card's number; Fyx looks the rest up (main.js noticeAct). `solidGot`: Got it is the only way on.
 */
function ltNoticeActs(kind, id, buttons = [], solidGot = false, withPriority = true) {
    const mail = kind === 'mail';
    const got = { act: mail ? 'mailgot' : 'briefgot', label: 'Got it', kind: solidGot && !buttons.length ? 'solid' : '', attrs: `data-v="${esc(id)}"`, title: 'Got it: it does not come back' };
    // The label has three sizes, and fitActs() picks the largest that stays inside the card: "Add to priority", "Priority", the flag alone.
    const prio = { act: mail ? 'mailprio' : 'briefprio', label: `${LT_FLAG}<span class="pl">Add to priority</span><span class="ps">Priority</span>`, kind: 'prio', attrs: `data-v="${esc(id)}" aria-label="Add to priority"`, title: "Add to priority: it goes first on today's list" };
    return `<div class="lt-acts nacts">${[...buttons, got, ...(withPriority ? [prio] : [])].map((b) => ltBtn(b)).join('')}</div>`;
}
/** The way into the exact message in Gmail, only for a card that has Gmail's own id (the page never sends an address). */
const ltMailWeb = (m, kind = 'solid') => (m.gmailId ? { act: 'mailweb', label: 'Open', kind, attrs: `data-v="${m.uid}"`, title: 'Open this mail in Gmail' } : null);

// ---- The agent ----

/** What the agent tile says, from the same facts as Classic's main tile. */
function ltAgentModel(d) {
    const n = agentNow(d);
    const s = n.status;
    const press = (act, label, kind = '', attrs = '') => ({ act, label, kind, attrs });
    const agent = (a, label, kind) => press('agent', label, kind, `data-a="${a}"`);
    if (s) {
        const acc = { working: 'indigo', waiting: 'orange', paused: 'orange', done: 'green', failed: 'red' }[s.state] || 'indigo';
        const ov = AGENT_STATE[s.state] || '';
        const reply = s.reply || '';
        const model = { state: s.state, acc, ov, title: s.task, sub: '', pct: null, meta: '', buttons: [] };
        if (s.state === 'working') {
            Object.assign(model, { sub: s.doing ? fileOnly(s.doing) : '', pct: s.estimate ? estimatePct(s) : null, meta: stepLine(s), buttons: [agent('stop', 'Stop')] });
        } else if (s.state === 'waiting') {
            Object.assign(model, {
                sub: s.approval?.label || 'It needs your OK to go on.',
                buttons: [agent('allow', 'Allow', 'solid'), ...(s.approval && !s.approval.dangerous ? [agent('allow-rest', 'Allow all')] : []), agent('deny', 'Deny')],
            });
        } else if (s.state === 'done') {
            Object.assign(model, { sub: reply, meta: `In ${durText(s)}${s.files ? ` · ${s.files} file${s.files === 1 ? '' : 's'} changed` : ''}`, buttons: [...(s.preview ? [agent('preview', 'See it', 'solid')] : []), agent('open', 'Review', s.preview ? '' : 'solid')] });
        } else if (s.state === 'paused') {
            Object.assign(model, { sub: reply, meta: `After ${durText(s)}: it can pick up where it stopped`, buttons: [agent('continue', 'Continue', 'solid'), agent('open', 'Look')] });
        } else {
            Object.assign(model, { sub: reply, meta: `After ${durText(s)}`, buttons: [agent('open', 'Look in VS Code', 'solid')] });
        }
        return model;
    }
    const last = n.recent?.[0];
    const recent = (r) => ({
        state: r.state,
        acc: { failed: 'red', answered: 'blue' }[r.state] || 'green',
        ov: `${RECENT_WORD[r.state] || 'Done'} · ${r.at ? agoText(r.at) : r.when || 'Last task'}`,
        title: r.task,
        sub: r.reply || '',
        pct: null,
        meta: r.files ? `${r.files} file${r.files === 1 ? '' : 's'} changed` : '',
        buttons: [...(r.preview ? [press('agent', 'See it', 'solid', `data-a="preview" data-v="${esc(r.preview)}"`)] : []), press('vscode', 'Open', r.preview ? '' : 'solid'), press('newtask', 'New task')],
    });
    if (last && Date.now() - last.at < 30 * 60_000) {
        return recent(last);
    }
    if (d.focus) {
        const f = d.focus;
        return { state: 'next', acc: 'indigo', ov: 'Next up', todoId: f.id, title: f.text, sub: f.dueAt ? dueLabel(f.dueAt) : '', pct: null, meta: '', buttons: [press('doit', 'Do it', 'solid', `data-id="${esc(f.id)}"`), press('toggle', 'Done', '', `data-id="${esc(f.id)}"`)] };
    }
    if (d.pickUp) {
        return { state: 'next', acc: 'orange', ov: 'Pick up', title: d.pickUp.prompt, sub: `Paused in ${d.pickUp.project}`, pct: null, meta: '', buttons: [press('continue', 'Continue', 'solid')] };
    }
    if (d.linked === false) {
        return { state: 'next', acc: 'indigo', ov: 'Not connected yet', title: 'Open VS Code', sub: 'With FreeAgentCoder there, they connect by themselves.', pct: null, meta: '', buttons: [press('vscode', 'Open VS Code', 'solid')] };
    }
    if (last) {
        return recent(last);
    }
    if (d.finished?.[0]) {
        return recent({ task: d.finished[0].prompt, state: 'done', when: d.finished[0].when });
    }
    const project = d.projects.find((x) => x.name === n.project) || (n.project ? { name: n.project } : d.projects.find((x) => x.changes) || d.projects[0]);
    return { state: 'next', acc: 'indigo', ov: project ? [project.name, project.branch].filter(Boolean).join(' · ') : 'Ready', title: 'Build, fix or explain anything', sub: project?.note || '', pct: null, meta: '', buttons: [press('newtask', 'New task', 'solid')] };
}

const SHORT_OV = { 'Needs your OK': 'Needs OK', 'Ran into a problem': 'Problem' };

function ltAgent(d, shape) {
    const m = ltAgentModel(d);
    const lines = { hero: 2, tall: 4, sq: 2, wide: 1, row: 1, mini: 2 }[shape];
    const small = shape === 'sq' || shape === 'mini';
    const title = `<div class="lt-title" data-fit="${lines}" title="${esc(m.title)}">${esc(m.title)}</div>`;
    const sub = m.sub && shape !== 'sq' && shape !== 'mini' ? `<div class="lt-sub" data-fit="${roomy(shape) ? 2 : 1}">${esc(m.sub)}</div>` : '';
    const bar = m.pct !== null && shape !== 'mini' && shape !== 'sq' ? ltBar('hbar', m.pct) : '';
    const meta = m.meta && (roomy(shape) || shape === 'row') ? `<div class="lt-meta">${m.meta}</div>` : '';
    const count = shape === 'hero' ? Math.min(2, m.buttons.length) : shape === 'tall' ? m.buttons.length : shape === 'row' || shape === 'wide' ? Math.min(2, m.buttons.length) : 0;
    const acts = count ? `<div class="lt-acts">${m.buttons.slice(0, count).map((b) => ltBtn(b)).join('')}</div>` : '';
    const corner = roomy(shape) || shape === 'wide' ? ltCorner() : '';
    const ov = shape === 'sq' || shape === 'mini' ? String(m.ov).replace(/^(Needs your OK|Ran into a problem)/, (w) => SHORT_OV[w]) : m.ov;
    return ltTile('agent', m.acc, shape, `st-${m.state}`, `${ltTop(esc(ov), corner)}<div class="lt-body">${title}${sub}${bar}${meta}${shape === 'sq' ? ltHint(m.buttons[0]) : ''}</div>${acts}`, small ? tilePress(m.buttons[0]) : '');
}

// ---- Today ----

function ltToday(d, shape) {
    const done = d.counts.doneToday;
    const total = d.counts.open + done;
    if (!total) {
        const add = ltBtn({ act: 'addtodo', label: 'Add a to-do', kind: 'solid' });
        return ltTile('today', 'pink', shape, 'empty', `${ltTop('Today')}<div class="lt-body"><div class="lt-title">Nothing yet</div>${shape === 'mini' ? '' : '<div class="lt-sub">What is on your mind?</div>'}</div>${shape === 'mini' ? '' : `<div class="lt-acts">${add}</div>`}`, shape === 'mini' ? 'data-act="addtodo"' : '');
    }
    const shown = Math.min(total, 8);
    const filled = Math.round((done / total) * shown);
    const dots = `<span class="lt-dots" aria-hidden="true">${Array.from({ length: shown }, (_, i) => `<i class="${i < filled ? 'on' : ''}"></i>`).join('')}</span>`;
    const line = d.counts.open ? `${done} of ${total} done` : `All ${total} done`;
    const num = `<b class="lt-num" title="${esc(line)}">${d.counts.open ? `${done}<i>/${total}</i>` : `All ${total}`}</b>`;
    const rows = { hero: 2, tall: 4, sq: 0, wide: 0, row: 0, mini: 0 }[shape];
    // The to-do the agent tile names as "Next up" is not listed twice (in Glance that card is not a page, so nothing is left out).
    const nextId = layoutId(d) === 'glance' ? '' : ltAgentModel(d).todoId;
    // What the person put first is listed first.
    const first = (t) => (t.priority || t.pinned ? 0 : 1);
    const open = (d.todos || []).filter((t) => !t.done && t.id !== nextId).sort((a, b) => first(a) - first(b));
    const list = rows ? `<div class="lt-list">${open.slice(0, rows).map((t) => `<button class="lt-tick" data-act="toggle" data-id="${esc(t.id)}" title="Mark it done"><i>${ICONS.check}</i><span data-fit="2">${esc(t.text)}</span></button>`).join('')}</div>` : '';
    // The one next to-do, inline, on the wide and short shapes.
    const next = (shape === 'wide' || shape === 'row') && open[0] ? `<button class="lt-tick" data-act="toggle" data-id="${esc(open[0].id)}" title="Mark it done"><i>${ICONS.check}</i><span data-fit="2">${esc(open[0].text)}</span></button>` : d.counts.open ? '' : '<span class="lt-sub">Nice work.</span>';
    const buttons = shape === 'mini' ? '' : `<div class="lt-acts">${ltBtn({ act: 'addtodo', label: '+', kind: 'plus', title: 'Add a to-do', attrs: 'aria-label="Add a to-do"' })}${shape === 'sq' || shape === 'wide' || shape === 'row' ? '' : ltBtn({ act: 'expand', label: 'See all' })}</div>`;
    if (shape === 'wide' || shape === 'row') {
        return ltTile('today', 'pink', shape, '', `${ltTop('Today')}<div class="lt-body lt-split"><div>${num}${dots}</div>${next}</div>${buttons}`);
    }
    return ltTile('today', 'pink', shape, '', `${ltTop('Today')}<div class="lt-body">${num}${dots}${list}${shape === 'sq' && !d.counts.open ? '<span class="lt-sub">Nice work.</span>' : ''}</div>${buttons}`, shape === 'mini' ? 'data-act="expand"' : '');
}

// ---- Focus ----

function ltFocus(d, shape) {
    const f = state.focus;
    const total = f ? f.total : focusMinutes() * 60_000;
    const left = f ? (f.paused ? f.left : Math.max(0, f.endsAt - Date.now())) : total;
    const name = f ? d.todos.find((t) => t.id === f.id)?.text : '';
    const tools = f
        ? `<button class="lt-round main" data-act="${f.paused ? 'resume' : 'pause'}" title="${f.paused ? 'Resume' : 'Pause'}" aria-label="${f.paused ? 'Resume' : 'Pause'}">${f.paused ? ICONS.play : ICONS.paused}</button>${shape === 'sq' ? '' : `<button class="lt-round" data-act="stopfocus" title="Start over" aria-label="Start over">${ICONS.reset}</button>`}`
        : '';
    const start = f ? '' : ltBtn({ act: 'focus', label: 'Start', kind: 'solid', attrs: `data-id="${esc(d.focus?.id || 'free')}"` });
    const c = 2 * Math.PI * 34;
    const ring = `<svg class="lt-ring" viewBox="0 0 84 84" aria-hidden="true"><circle class="track" cx="42" cy="42" r="34"/><circle class="value" id="fring" cx="42" cy="42" r="34" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - left / total)).toFixed(1)}"/></svg>`;
    const time = f
        ? `<b class="lt-num" id="ftime">${mmss(left)}</b>`
        : `<button class="lt-num lt-len" data-act="focuslen" title="Change how long" id="ftime">${Math.round(total / 60_000)}<i>min</i></button>`;
    const hasRing = f && shape === 'row';
    const sub = f && name && shape !== 'sq' && shape !== 'mini' ? `<div class="lt-sub" data-fit="1">${esc(name)}</div>` : '';
    const bar = f && (roomy(shape) || shape === 'wide') ? ltBar('fbar', 100 * (1 - left / total)) : '';
    const acts = shape === 'mini' ? '' : `<div class="lt-acts">${tools}${start}</div>`;
    return ltTile('focus', 'orange', shape, f ? 'on' : 'idle', `${ltTop('Focus')}<div class="lt-body">${hasRing ? ring : ''}${time}${sub}${bar}</div>${acts}`);
}

// ---- The brief ----

/** One job as a row: what it is, what came of it, and its one press. */
function ltJob(j) {
    const press = (a, label, solid) => ({ act: 'job', label, kind: solid ? 'solid' : '', attrs: `data-a="${a}" data-v="${esc(j.id)}"` });
    if (j.kind === 'reply') {
        return { title: j.title, sub: 'A short starting draft: edit it, then send', b: press('draft', 'Review', true) };
    }
    if (j.kind === 'prep') {
        const p = j.pack || {};
        const has = [p.links?.length ? 'the link' : '', p.hasLogin ? 'the login' : ''].filter(Boolean).join(' and ');
        return { title: j.title, sub: `Ready${p.when ? ` for ${p.when}` : ''}${has ? `, ${has} at hand` : ''}`, b: press('open', 'Open', false) };
    }
    return { title: j.title, sub: `Added to your list${j.at ? `, due ${dayText(j.at)}` : ''}`, b: press('undo', 'Undo', false) };
}

function ltBrief(d, shape) {
    const jobs = d.jobs || [];
    const hour = new Date().getHours();
    if (jobs.length) {
        const title = hour < 12 ? 'Morning brief' : hour >= 18 ? 'Evening wrap' : 'Fyx today';
        const ready = jobs.filter((j) => j.state === 'ready').length;
        const label = ready ? `${ready} for you` : jobs.length ? `${jobs.length} done` : '';
        // The big and tall shapes show one job at a time as a notice (what it is, its press, Got it, Add to priority); the next
        // one comes up when this one is answered. The small shapes list their jobs.
        if (roomy(shape)) {
            const j = jobs[0];
            const r = ltJob(j);
            const where = jobs.length > 1 ? ` · 1 of ${jobs.length}` : '';
            return ltTile('brief', 'teal', shape, 'jobs notice', `${ltTop(esc(`${title}${label ? ` · ${label}` : ''}${where}`))}<div class="lt-body"><div class="lt-title" data-fit="2" title="${esc(r.title)}">${esc(r.title)}</div><div class="lt-sub" data-fit="2">${esc(r.sub)}</div></div>${ltNoticeActs('brief', j.id, [{ ...r.b, kind: 'solid' }])}`);
        }
        const rows = { sq: 1, wide: 2, row: 2, mini: 0 }[shape];
        const list = jobs.slice(0, rows).map((j) => {
            const r = ltJob(j);
            // A small square has no room for a button: its first job is the tile itself, with what pressing it does written under it.
            return `<div class="lt-row"><span><b data-fit="${shape === 'sq' ? 2 : 1}" title="${esc(r.title)}">${esc(r.title)}</b>${shape === 'sq' ? `<small>${esc(r.b.label)}</small>` : `<small data-fit="1">${esc(r.sub)}</small>`}</span>${shape === 'sq' ? '' : ltBtn(r.b, 'small')}</div>`;
        }).join('');
        const first = shape === 'sq' ? ltJob(jobs[0]).b : null;
        return ltTile('brief', 'teal', shape, 'jobs', `${ltTop(esc(`${title}${label ? ` · ${label}` : ''}`))}<div class="lt-body lt-rows">${list}</div>`, first ? `data-act="job" ${first.attrs}` : '');
    }
    const h = d.decision?.hint;
    const title = { morning: 'Your day', evening: 'Your day so far' }[h?.id] || 'A thought';
    const data = Object.entries(h?.data || {}).map(([k, v]) => `data-${k}="${esc(String(v))}"`).join(' ');
    const hintId = `hint-${h?.id || ''}`;
    const main = h?.act ? { act: h.act, label: h.label, kind: 'solid', attrs: data } : null;
    const text = `<div class="lt-body"><div class="lt-title" data-fit="${roomy(shape) ? 4 : 2}" title="${esc(h?.text || '')}">${esc(h?.text || '')}</div></div>`;
    if (roomy(shape)) {
        // A thought or a recap is not a thing to put on the priority list: its press and Got it are all it needs.
        return ltTile('brief', 'teal', shape, 'hint notice', `${ltTop(esc(title))}${text}${ltNoticeActs('brief', hintId, main ? [main] : [], true, false)}`);
    }
    // Small: the one press is the hint's own, or Got it when it is only a thought.
    const one = main || { act: 'briefgot', label: 'Got it', kind: 'solid', attrs: `data-v="${esc(hintId)}"` };
    return ltTile('brief', 'teal', shape, 'hint', `${ltTop(esc(title))}${text}${shape === 'mini' ? '' : `<div class="lt-acts">${ltBtn(one)}</div>`}`);
}

// ---- Mail ----

/** `index`: which of the important mails (Glance gives the first three a page each; the other layouts show the first). */
function ltMail(d, shape, index = 0) {
    const reply = (d.jobs || []).find((j) => j.state === 'ready' && j.kind === 'reply');
    const mails = d.mailCards || [];
    if (reply && !mails.length && !index) {
        const r = ltJob(reply);
        const small = shape === 'sq' || shape === 'mini';
        const acts = roomy(shape) ? ltNoticeActs('brief', reply.id, [{ ...r.b, kind: 'solid' }]) : small ? '' : `<div class="lt-acts">${ltBtn(r.b)}</div>`;
        return ltTile('mail', 'blue', shape, `reply${roomy(shape) ? ' notice' : ''}`, `${ltTop('Reply ready')}<div class="lt-body"><div class="lt-title" data-fit="2" title="${esc(r.title)}">${esc(r.title)}</div>${small ? '' : `<div class="lt-sub" data-fit="${roomy(shape) ? 2 : 1}">${esc(r.sub)}</div>`}${shape === 'sq' ? ltHint(r.b) : ''}</div>${acts}`, small ? tilePress(r.b) : '');
    }
    const m = mails[index];
    if (!m) {
        return '';
    }
    const when = m.when && m.when !== 'over' ? ` · ${m.when}` : '';
    const hot = m.urgent ? 'hot' : '';
    const more = mails.length > 1 ? ` · ${index + 1} of ${mails.length}` : '';
    const title = `<div class="lt-title" data-fit="${{ hero: 2, tall: 4, sq: 2, wide: 1, row: 1, mini: 2 }[shape]}" title="${esc(m.subject)}">${esc(calmCase(m.subject))}</div>`;
    const sub = roomy(shape) || shape === 'wide' || shape === 'row' ? `<div class="lt-sub" data-fit="${roomy(shape) ? 2 : 1}">From ${esc(m.from)}${m.point && roomy(shape) ? `. ${esc(m.point)}` : ''}</div>` : '';
    // Fyx's own reader (the login details, the text) is the tile's press; "Open" goes to the exact message in Gmail.
    const read = { act: 'mailtop', label: m.hasLogin ? 'Login details' : 'Open it', kind: 'solid', attrs: `data-v="${m.uid}"` };
    const web = ltMailWeb(m);
    const small = shape === 'sq' || shape === 'mini';
    let acts = '';
    let corner = '';
    if (roomy(shape)) {
        // Open (Gmail) is the solid one; the reader is the corner arrow. With a login in the mail the reader is the solid one.
        const first = m.hasLogin || !web ? read : web;
        acts = ltNoticeActs('mail', m.uid, [first, ...(m.hasLogin && web ? [{ ...web, kind: '' }] : [])]);
        corner = web && !m.hasLogin ? ltCorner('mailtop', 'Read it here', `data-v="${m.uid}"`) : '';
    } else if (!small) {
        acts = `<div class="lt-acts">${ltBtn(web || read)}</div>`;
    }
    const press = small || web ? tilePress(read) : '';
    return ltTile('mail', 'blue', shape, `${hot}${roomy(shape) ? ' notice' : ''}`, `${ltTop(esc(`${m.label}${when}${more}`), corner)}<div class="lt-body">${title}${sub}${shape === 'sq' ? ltHint(read) : ''}</div>${acts}`, press);
}

/**
 * Glance's mail page (12 Dec 2026, the owner: "make sure a user should not miss an important mail ... keep them in a better
 * viewing position, not on the bottom"): the important mails as a short list at the top of the stack, most important first, the
 * urgent ones marked red and the ones that came since the person last looked marked New. Each row opens the mail; its ✕ puts it
 * away for good. The to-dos stay in Up next underneath, so mail and to-dos are never mixed in one place.
 */
/**
 * 12 Dec 2026, the owner's redesign: ONE mail at a time, the way a mail app shows it (what it is, when, who from), with "1 of 3" and two
 * arrows to go through the rest, and two plain-text answers on the last line: Dismiss (it does not come back) and Open mail. Red is
 * only for the mail that is urgent, amber for one that is today or tomorrow; nothing else on the card shouts.
 */
function inboxTone(m) {
    if (m.urgent) {
        return 'hot';
    }
    return /^(today|tonight|tomorrow)\b/i.test(m.when || '') ? 'soon' : '';
}

function ltInbox(d) {
    const mails = d.mailCards || [];
    if (!mails.length) {
        return ltMail(d, 'hero');
    }
    const n = mails.length;
    const at = Math.min(Math.max(0, Number(state.inboxAt) || 0), n - 1);
    const m = mails[at];
    const fresh = mails.filter((x) => x.isNew).length;
    const head = fresh ? `Important mail · ${fresh} new` : 'Important mail';
    // "1 of 3" with the arrows; one mail alone has only the way into the inbox
    const pager = n > 1
        ? `<span class="ib2-pg" role="group" aria-label="Mail ${at + 1} of ${n}"><button class="ib2-ar" data-act="inboxto" data-v="prev" title="Previous mail" aria-label="Previous mail">${ICONS.chevronLeft}</button><span class="ib2-n">${at + 1} of ${n}</span><button class="ib2-ar" data-act="inboxto" data-v="next" title="Next mail" aria-label="Next mail">${ICONS.chevronRight}</button></span>`
        : `<button class="lt-link" data-act="openmail" title="See all your important mail">View inbox${ICONS.chevronRight}</button>`;
    const when = m.when && m.when !== 'over' ? m.when.replace(/^./, (c) => c.toUpperCase()) : '';
    const kind = [m.label, m.from].filter(Boolean).join(' · ');
    const read = ltMailWeb(m) || { act: 'mailtop', attrs: `data-v="${m.uid}"`, title: 'Open this mail' };
    const open = `<button class="ib2-b open" data-act="${read.act}" ${read.attrs || ''} title="${esc(read.title || 'Open this mail')}">Open mail${ICONS.arrow}</button>`;
    const dismiss = `<button class="ib2-b" data-act="mailgot" data-v="${m.uid}" title="Dismiss: it does not come back">Dismiss</button>`;
    const body = `<div class="ib2-t"><b data-fit="2" title="${esc(m.subject)}">${esc(calmCase(m.subject))}</b>${m.isNew ? '<i class="ib2-new" title="New" aria-label="New"></i>' : ''}</div>${when ? `<div class="ib2-d">${esc(when)}</div>` : ''}`;
    return ltTile('mail', 'blue', 'hero', `ib2 ${inboxTone(m)}`, `${ltTop(esc(head), pager)}<div class="lt-body ib2-body">${body}</div><div class="ib2-foot"><span class="ib2-k" data-fit="1" title="${esc(kind)}">${esc(kind)}</span><span class="ib2-acts">${dismiss}${open}</span></div>`);
}

// ---- The week ----

function ltWeek(d, shape) {
    const w = d.week;
    if (!w || !w.total) {
        return '';
    }
    const peak = Math.max(1, w.best);
    const bars = w.days.map((day) => `<span class="lt-wcol ${day.today ? 'today' : ''} ${day.done ? 'has' : ''}" title="${esc(`${day.day}: ${day.done} done`)}"><b><i data-h="${Math.max(day.done ? 14 : 0, Math.round((day.done / peak) * 100))}"></i></b>${shape === 'mini' || shape === 'sq' ? '' : `<u>${esc(day.day.slice(0, 1))}</u>`}</span>`).join('');
    const line = w.streak > 1 ? `${w.streak}-day streak` : `${w.best} on your best day`;
    return ltTile('week', 'green', shape, '', `${ltTop('This week')}<div class="lt-body"><b class="lt-num">${w.total}<i> done</i></b>${shape === 'mini' || shape === 'sq' ? '' : `<div class="lt-sub">${esc(line)}</div>`}</div><div class="lt-chart" role="img" aria-label="${esc(`${w.total} to-dos done in the last seven days`)}">${bars}</div>`);
}

// ---- Fyx today: what Fyx did for the person, and how far the day has come (6 Dec 2026, the owner: "no progress, no nothing") ----

/** The real counts of the day, each only when it is more than nothing. */
function fyxStats(d) {
    const jobs = d.jobs || [];
    const count = (kind) => jobs.filter((j) => j.kind === kind).length;
    const n = typeof agentNow === 'function' ? agentNow(d) : {};
    const dayStart = new Date().setHours(0, 0, 0, 0);
    const coded = (n.recent || []).filter((r) => ['done', 'answered'].includes(r.state) && (r.at || 0) >= dayStart).length;
    const mail = d.mailCount?.connected ? (d.mailCount.important || 0) + (d.mailCount.regular || 0) : 0;
    const plural = (k, one, many) => (k === 1 ? one : many);
    return [
        mail && { tone: 'blue', n: mail, what: plural(mail, 'mail sorted', 'mails sorted'), sub: d.mailCount.important ? `${d.mailCount.important} important` : '' },
        count('reply') && { tone: 'indigo', n: count('reply'), what: plural(count('reply'), 'reply started', 'replies started'), sub: 'short drafts to edit' },
        count('prep') && { tone: 'teal', n: count('prep'), what: plural(count('prep'), 'event got ready', 'events got ready'), sub: '' },
        (count('date') + count('todo')) && { tone: 'pink', n: count('date') + count('todo'), what: plural(count('date') + count('todo'), 'date added', 'dates added'), sub: 'to your list' },
        coded && { tone: 'green', n: coded, what: plural(coded, 'coding task done', 'coding tasks done'), sub: '' },
        d.notes?.total && { tone: 'orange', n: d.notes.total, what: plural(d.notes.total, 'note kept', 'notes kept'), sub: '' },
    ].filter(Boolean);
}

function ltFyxToday(d, shape) {
    const stats = fyxStats(d);
    const done = d.counts?.doneToday || 0;
    const total = (d.counts?.open || 0) + done;
    if (!stats.length && !total) {
        return '';
    }
    // The ring is the person's day (to-dos done of all); Fyx's own work is listed beside it.
    const c = 2 * Math.PI * 30;
    const pct = total ? done / total : 0;
    const ring = `<div class="fx-ring" role="img" aria-label="${esc(total ? `${done} of ${total} to-dos done today` : 'No to-dos today')}"><svg viewBox="0 0 72 72" aria-hidden="true"><circle class="track" cx="36" cy="36" r="30"/><circle class="value" cx="36" cy="36" r="30" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - pct)).toFixed(1)}"/></svg><span class="fx-in"><b>${total ? `${done}<i>/${total}</i>` : '0'}</b><small>${total ? 'done' : 'to-dos'}</small></span></div>`;
    // The detail ("3 important") is a small second line of its own, so it is never cut down to a stray number.
    const rows = stats.slice(0, 4).map((s) => `<div class="fx-stat"><i class="fx-dot ${s.tone}" aria-hidden="true"></i><b>${s.n}</b><span class="fx-what"><em>${esc(s.what)}</em>${s.sub ? `<small>${esc(s.sub)}</small>` : ''}</span></div>`).join('');
    const did = d.fyxDid ? ` · ${d.fyxDid} done for you` : '';
    const line = total ? (done === total ? 'Your list is clear. Nice work.' : `${total - done} left on your list`) : '';
    return ltTile('fyx', 'indigo', shape, 'fx', `${ltTop(esc(`Fyx today${did}`), ltCorner('expand', "Open today's list"))}<div class="lt-body fx-body"><div class="fx-main">${ring}<div class="fx-stats">${rows || `<div class="lt-sub">${esc(line)}</div>`}</div></div>${rows && line ? `<div class="lt-meta fx-line">${esc(line)}</div>` : ''}</div>`);
}

/**
 * Fyx today as one small square of four numbers (12 Dec 2026, the owner: "not only 0/8 every time ... one 2/2 square block is
 * enough, no need of showing the big rectangle"). What is left to do (and what got done), the mail that needs them (or, with no
 * mail connected, the way to connect it), and the two biggest things Fyx did. Each number is real; a press opens where it came from.
 */
function ltFyxSquare(d) {
    const open = d.counts?.open || 0;
    const done = d.counts?.doneToday || 0;
    if (!open && !done && !fyxStats(d).length && d.mailCount?.connected) {
        return '';
    }
    // One or two words under each number: the cell is small, and the full words are its tooltip.
    // A number wears a colour only when its colour means something (12 Dec 2026, the owner's redesign: four colours meant nothing, and red meant three things):
    // amber when something is overdue, blue when important mail is waiting, green for what is done. The rest stay in plain ink, and a zero goes quiet.
    const late = window.TileOrder.rankNext({ todos: d.todos || [], mails: [], now: Date.now(), max: 50 }).some((r) => r.tone === 'late');
    const cells = [{ n: String(open), what: 'to do', tone: late ? 'orange' : 'ink', act: 'expand', title: `${open} to do on your list${late ? ', some are overdue' : ''}` }];
    if (d.mailCount?.connected) {
        cells.push({ n: String(d.mailCount.important || 0), what: 'mail', tone: d.mailCount.important ? 'blue' : 'ink', act: 'openmail', title: `${d.mailCount.important || 0} important mails. Open your mail` });
    } else {
        cells.push({ n: '+', what: 'mail', tone: 'blue', act: 'openmail', title: 'Connect your mail: Fyx walks you through it' });
    }
    if (done) {
        cells.push({ n: String(done), what: 'done', tone: 'green', act: 'expand', title: `${done} done today` });
    }
    const SHORT = { indigo: 'drafts', teal: 'ready', pink: 'dates', green: 'coded', orange: 'notes' };
    for (const s of fyxStats(d).filter((x) => x.tone !== 'blue')) {
        if (cells.length < 4) {
            cells.push({ n: String(s.n), what: SHORT[s.tone] || s.what, tone: 'ink', act: 'expand', title: `${s.n} ${s.what}` });
        }
    }
    if (cells.length < 4) {
        cells.push({ n: String(d.fyxDid || 0), what: 'by Fyx', tone: 'ink', act: 'expand', title: `${d.fyxDid || 0} things Fyx did for you today` });
    }
    const cell = (c) => `<button class="fx2-c ${['blue', 'green', 'orange'].includes(c.tone) ? c.tone : ''} ${c.n === '0' ? 'zero' : ''}" data-act="${c.act}" title="${esc(c.title)}"><b class="fx2-n">${esc(c.n)}</b><small data-fit="2">${esc(c.what)}</small></button>`;
    return ltTile('fyx', 'indigo', 'sq', 'fx2', `<div class="fx2-grid">${cells.slice(0, 4).map(cell).join('')}</div>`);
}

// ---- Notes: what Fyx wrote down for the person, and what it noticed about them (lib/notes.js) ----

function ltNotes(d, shape) {
    const forYou = d.notes?.forYou || [];
    const aboutYou = d.notes?.aboutYou || [];
    if (!forYou.length && !aboutYou.length) {
        return '';
    }
    const row = (n) => `<div class="nt-row"><i class="nt-src ${esc(n.source)}" aria-hidden="true"></i><span data-fit="2" title="${esc(n.text)}">${esc(n.text)}</span><button class="nt-x" data-act="noteforget" data-v="${esc(n.id)}" title="Forget this note" aria-label="Forget this note">${ICONS.close}</button></div>`;
    // The page fits what it has room for: fitTiles takes a row from the kind that has more, so both kinds stay while they can.
    // The first kind's name is in the card's own top line, so it needs no heading of its own.
    const [first, ...more] = [['For you', forYou], ['About you', aboutYou]].filter(([, list]) => list.length);
    const sec = ([title, list], heading) => `<div class="nt-sec">${heading ? `<small class="nt-h">${title}</small>` : ''}${list.slice(0, 2).map(row).join('')}</div>`;
    return ltTile('notes', 'orange', shape, 'nt', `${ltTop(esc(`Notes · ${first[0]}`))}<div class="lt-body nt-body">${sec(first, false)}${more.map((s) => sec(s, true)).join('')}</div>`);
}

// ---- What Fyx can do, and what it has saved about the person on this PC (10 Dec 2026, the owner) ----

const FYX_CAN = [
    ['Fill this form', 'fill this form'],
    ['Find a file', 'find my resume'],
    ['Tidy Downloads', 'organize my downloads'],
    ['Slow PC?', 'why is my laptop slow'],
];

/**
 * For someone whose mail is not connected (12 Dec 2026, the owner: "what about the people who dont connect the mail"): one page
 * that says what it is for and starts the guided connect. "Not now" rests it for the week (main.js sends mailInvite).
 */
function ltLink(d, shape) {
    if (!d.mailInvite || d.mailCount?.connected) {
        return '';
    }
    const body = '<div class="lt-title" data-fit="2">Never miss an exam, fee or interview mail</div><div class="lt-sub" data-fit="2">3 short steps, about 2 minutes. I&rsquo;ll guide you.</div>';
    const acts = '<div class="lt-acts">' + ltBtn({ act: 'openmail', label: 'Start', kind: 'solid' }) + ltBtn({ act: 'briefgot', label: 'Not now', attrs: 'data-v="' + esc(d.mailInvite) + '"', title: 'Not this week' }) + '</div>';
    return ltTile('link', 'blue', shape, 'lk', ltTop('Connect Gmail') + '<div class="lt-body">' + body + '</div>' + acts);
}

/** "open vs code" as a card says it: "VS Code". */
function routineItem(line) {
    return String(line || '')
        .replace(/^(open|launch|start|play|go to|show)\s+/i, '')
        .replace(/\b\w/g, (c) => c.toUpperCase())
        .replace(/\bVs Code\b/, 'VS Code')
        .replace(/\bYoutube\b/, 'YouTube')
        .replace(/\bGmail\b/i, 'Gmail');
}

/**
 * Routines (lib/routines.js, 12 Dec 2026, the owner: "find routine tasks ... and suggest shortcut enable or not"). Two faces:
 * things the person does together, offered once as one shortcut; and a shortcut they made, offered near its usual time.
 * Nothing runs until they press.
 */
function ltLearn(d, shape) {
    const r = d.routine;
    if (!r || !Array.isArray(r.labels) || !r.labels.length) {
        return '';
    }
    const items = r.labels.map(routineItem).join(' · ');
    if (r.kind === 'due') {
        const acts = '<div class="lt-acts">' + ltBtn({ act: 'routine', label: 'Run', kind: 'solid', attrs: 'data-a="run" data-v="' + esc(r.id) + '"' }) + ltBtn({ act: 'routine', label: 'Not today', attrs: 'data-a="skip" data-v="' + esc(r.id) + '"' }) + '</div>';
        return ltTile('learn', 'indigo', shape, 'lr', ltTop('Your routine') + '<div class="lt-body"><div class="lt-title" data-fit="1">' + esc(r.name) + '</div><div class="lt-sub" data-fit="2">' + esc(items) + '</div></div>' + acts);
    }
    const acts = '<div class="lt-acts">' + ltBtn({ act: 'routine', label: 'Make shortcut', kind: 'solid', attrs: 'data-a="yes" data-v="' + esc(r.id) + '"' }) + ltBtn({ act: 'routine', label: 'No thanks', attrs: 'data-a="no" data-v="' + esc(r.id) + '"' }) + '</div>';
    return ltTile('learn', 'indigo', shape, 'lr', ltTop('Fyx noticed') + '<div class="lt-body"><div class="lt-title" data-fit="2">' + esc(items) + '</div><div class="lt-sub" data-fit="2">You open these together, ' + esc(r.when) + '.</div></div>' + acts);
}

function ltCan(d, shape) {
    const rows = FYX_CAN.map(([label, say]) => `<button class="can-row" data-act="fyxsay" data-v="${esc(say)}">${esc(label)}</button>`).join('');
    return ltTile('can', 'teal', shape, 'cn', `${ltTop('Fyx can')}<div class="lt-body can-body">${rows}</div>`);
}

/** Names and counts only: the widget sits on the desktop, so the values themselves are shown only when asked. */
function ltMine(d, shape) {
    const m = d.mine || { details: [], docs: 0, answers: 0 };
    const empty = !m.details.length && !m.docs && !m.answers;
    const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
    const here = [d.notes?.total && plural(d.notes.total, 'note'), d.counts?.open && plural(d.counts.open, 'to-do'), m.docs && plural(m.docs, 'document'), m.answers && plural(m.answers, 'saved answer')].filter(Boolean).join(' · ');
    const chips = m.details.slice(0, 3).map((k) => `<span class="mine-chip">${esc(k)}</span>`).join('') + (m.details.length > 3 ? `<span class="mine-chip">+${m.details.length - 3}</span>` : '');
    const body = empty
        ? '<div class="lt-sub" data-fit="3">No details saved yet. Say “my email is …” or “add my resume”.</div>'
        : `<div class="mine-chips">${chips}</div>`;
    const act = empty ? { say: '', label: 'Add a detail' } : { say: 'what do you know about me', label: 'See it all' };
    return ltTile('mine', 'indigo', shape, 'mn', `${ltTop('Saved on this PC')}<div class="lt-body mine-body">${body}${here ? `<div class="lt-meta">${esc(here)}</div>` : ''}</div><div class="lt-acts">${ltBtn({ act: 'fyxsay', label: act.label, kind: 'solid', attrs: `data-v="${esc(act.say)}"` })}</div>`);
}

// ---- Up next, as a stack: one thing per card (priorities, then up to five important mails until the person closes them) ----

/**
 * Up next, most important first (lib/tileOrder.js rankNext, 12 Dec 2026): what is due soonest, then what kind of thing it is (an
 * exam, a payment, an interview), then the person's own mark and urgent mail. Rules only, no model; the full words stay in the title.
 */
function nextPages(d) {
    // Mail has the stack's first page (ltInbox) in Glance; the other layouts have no Up next.
    return window.TileOrder.rankNext({ todos: d.todos || [], mails: [], now: Date.now(), max: 6 }).map((r) => ({ id: r.id, rank: r, todo: r.type === 'todo' ? r.ref : undefined, mail: r.type === 'mail' ? r.ref : undefined }));
}

function nextCard(p) {
    const r = p.rank || {};
    if (p.todo) {
        const t = p.todo;
        // A plain to-do needs only its time; an exam or a payment says what it is.
        const sub = [r.label || (r.when ? '' : 'To-do'), r.when].filter(Boolean).join(' · ');
        // A ring to press, not a "Done" pill (12 Dec 2026, the owner's redesign): it fills green, the title is struck through, and the next task slides up.
        const ring = `<button class="np-ring" data-act="toggle" data-id="${esc(t.id)}" title="Mark it done" aria-label="Mark done: ${esc(t.text)}">${ICONS.check}</button>`;
        return `<div class="np td ${r.flagged || r.label ? 'pri' : ''} ${r.tone === 'late' || r.tone === 'soon' ? 'hot' : ''}" data-np="${esc(p.id)}">${ring}<b class="np-t" data-fit="2" title="${esc(t.text)}">${esc(calmCase(r.title || t.text))}</b><small class="np-s">${esc(sub)}</small></div>`;
    }
    const m = p.mail;
    // The time before the sender: when the line is cut, it is the sender that goes.
    const sub = [m.label || r.label, r.when || (m.when && m.when !== 'over' ? m.when : ''), m.from].filter(Boolean).join(' · ');
    const open = ltMailWeb(m) || { act: 'mailtop', label: 'Open', kind: 'solid', attrs: `data-v="${m.uid}"` };
    const close = { act: 'mailgot', label: '&#x2715;', kind: 'npx', attrs: `data-v="${m.uid}" aria-label="Close"`, title: 'Close: it does not come back' };
    return `<div class="np mail ${m.urgent ? 'hot' : ''}" data-np="${esc(p.id)}"><b class="np-t" data-fit="2" title="${esc(m.subject)}">${esc(calmCase(m.subject))}</b><small class="np-s">${esc(sub)}</small><div class="lt-acts">${ltBtn(open)}${ltBtn(close)}</div></div>`;
}

function nextStack(d, pages) {
    const top = pages.some((p) => p.id === state.nextTop) ? state.nextTop : pages[0].id;
    state.nextTop = top;
    const dots = pages.length > 1 ? `<div class="lstack-dots nstack-dots" role="tablist" aria-label="Up next">${pages.map((p, i) => `<button class="${p.id === top ? 'on' : ''}" data-act="nstackto" data-v="${esc(p.id)}" role="tab" aria-selected="${p.id === top}" aria-label="${i + 1} of ${pages.length}"></button>`).join('')}</div>` : '';
    const open = (d.todos || []).filter((t) => !t.done).length;
    const corner = `<button class="lt-link ll-all" data-act="expand" title="Open today's list">${open ? `${open} task${open === 1 ? '' : 's'}` : 'See all'}${ICONS.chevronRight}</button>`;
    return `<div class="lm nstack" data-tile="list"><i class="lt-wall" aria-hidden="true"></i><div class="ll-head"><span class="lt-ov"><i class="lt-dot"></i><span>Up next</span></span>${corner}</div><div class="nstack-wrap"><div class="nstack-view">${pages.map(nextCard).join('')}</div>${dots}</div></div>`;
}

function markNext() {
    const dots = [...document.querySelectorAll('.nstack-dots button')];
    dots.forEach((b) => {
        const on = b.dataset.v === state.nextTop;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', String(on));
    });
    windowRail(dots, Math.max(0, dots.findIndex((b) => b.dataset.v === state.nextTop)));
}

function settleNext() {
    const view = document.querySelector('.nstack-view');
    if (view) {
        const at = [...view.children].findIndex((c) => c.dataset.np === state.nextTop);
        view.scrollTop = Math.max(0, at) * view.clientHeight;
        markNext();
    }
}

function nextTo(id) {
    const view = document.querySelector('.nstack-view');
    const at = view ? [...view.children].findIndex((c) => c.dataset.np === id) : -1;
    if (at >= 0) {
        state.nextTop = id;
        view.scrollTo({ top: at * view.clientHeight, behavior: glide() });
        markNext();
    }
}

window.addEventListener('scroll', (e) => {
    const view = e.target;
    if (view?.classList?.contains?.('nstack-view')) {
        const id = view.children[Math.round(view.scrollTop / Math.max(1, view.clientHeight))]?.dataset.np;
        if (id && id !== state.nextTop) {
            state.nextTop = id;
            markNext();
        }
    }
}, true);

const LAYOUT_TILES = { agent: ltAgent, today: ltToday, focus: ltFocus, brief: ltBrief, mail: ltMail, week: ltWeek };
/** Glance's stack also has pages that are not tiles of the other layouts. */
const STACK_EXTRA = { fyx: ltFyxToday, notes: ltNotes, can: ltCan, mine: ltMine, link: ltLink, learn: ltLearn };

/** The grid of tiles for the layout, in the order Fyx decided. */
function layoutGrid(d) {
    const layout = layoutId(d);
    const size = state.layout?.size || 'm';
    const order = layoutOrder(d);
    if (layout === 'glance') {
        return glanceGrid(d, size, order);
    }
    const plan = layoutPlan(layout, size, order.order).map(([id, shape]) => {
        ltRoleNow = ltRole(layout, id, shape);
        return { id, html: LAYOUT_TILES[id](d, shape) };
    }).filter((t) => t.html);
    // A tile with nothing to show (no mail left, say) has left a gap that the next one fills.
    const n = plan.length;
    return `<div class="lgrid l-${layout} sz-${size} n${Math.min(n, 6)}" data-slot="ltgrid" data-hero="${esc(order.hero)}" data-why="${esc(order.reason)}">${plan.map((t) => t.html).join('')}</div>`;
}

// ---- Glance: a Smart Stack, then a Stocks-style list (6 Dec 2026) ----

const STACK_NAMES = { agent: 'Agent', today: 'Today', focus: 'Focus', brief: 'Brief', mail: 'Mail', week: 'Week', fyx: 'Fyx today', notes: 'Notes', can: 'Fyx can', mine: 'Saved on this PC', link: 'Connect mail', learn: 'Your routine' };
const pageName = (id) => {
    const [base, n] = String(id).split(':');
    return `${STACK_NAMES[base] || base}${n ? ` ${Number(n) + 1}` : ''}`;
};
/** A page's card, marked with its page id (the second mail is "mail:1"), so the stack can find it. */
const asPage = (id, card) => (card ? card.replace('data-tile="', `data-page="${id}" data-tile="`) : '');
const pageOf = (el) => el?.dataset.page || el?.dataset.tile;

/**
 * Glance is one glass module that holds a card for each of Today, Brief, Mail, Agent, Focus and the week (what has nothing to show
 * is not a page), with a column of page dots at its edge, like the iPhone's Smart Stack. The top card is the one lib/tileOrder.js
 * puts first now (what is happening, then the time of day, then what this person really uses); the person goes through the cards
 * by wheel or swipe (scroll-snap, the browser's own) or by pressing a dot, and what they choose stays put for 45 s. Under it a
 * list of what is coming up, from the person's own to-dos and mail; where there is none, two small cards of numerals instead.
 * 6 Dec 2026 (the owner): the stack turns by itself, longer on what matters (stackAutoPlan); the first three important mails are a
 * page each; "Fyx today" (what Fyx did, how far the day has come) and Fyx's notes are pages too.
 */
function glanceGrid(d, size, order) {
    ltRoleNow = 'glass';
    const html = {};
    for (const id of order.order) {
        const card = LAYOUT_TILES[id](d, 'hero');
        if (card) {
            html[id] = asPage(id, card);
        }
    }
    // Only the cards that have something worth saying are pages; the rest are one press away (the dock, the list under the stack).
    let ids = window.TileOrder.stackPages(order.order.filter((id) => html[id]), layoutFacts(d));
    if (!ids.length) {
        ids = order.order.filter((id) => html[id]).slice(0, 1);
    }
    const next = size === 's' ? [] : nextPages(d);
    // Important mail is the stack's first page, as a list (ltInbox), and the top one unless the agent is waiting on the person;
    // Up next underneath holds the to-dos only (12 Dec 2026, the owner: important mail was left at the bottom).
    const mailNow = (d.mailCards || []).length > 0;
    if (mailNow) {
        html.mail = asPage('mail', ltInbox(d));
        ids = ['mail', ...ids.filter((id) => id !== 'mail')];
        if (order.reason !== 'state') {
            order = { ...order, hero: 'mail' };
        }
    }
    // Fyx today is a small square beside Up next now (ltFyxSquare), not a big page; its notes come last.
    const fyxSq = size === 's' ? '' : ltFyxSquare(d);
    for (const [id, at] of [['learn', 1], ['link', 1], ['fyx', 1], ['notes', 99], ['can', 2], ['mine', 3]].filter(([id]) => id !== 'fyx' || !fyxSq)) {
        const card = asPage(id, STACK_EXTRA[id](d, 'hero'));
        if (card) {
            html[id] = card;
            ids.splice(Math.min(at, ids.length), 0, id);
        }
    }
    state.sstack = window.TileOrder.stackNext(state.sstack, { ...order, order: ids, hero: ids.includes(order.hero) ? order.hero : ids[0] }, Date.now());
    const stack = state.sstack;
    // Snapshots only (--stack <card>): which page of the stack is on top, so every card can be looked at
    const asked = new URLSearchParams(location.search).get('stack');
    if (asked && stack.ids.includes(asked)) {
        stack.top = asked;
    }
    const dots = stack.ids.length > 1
        ? `<div class="lstack-dots" role="tablist" aria-label="Cards">${stack.ids.map((id) => `<button class="${id === stack.top ? 'on' : ''}" data-act="sstackto" data-v="${id}" role="tab" aria-selected="${id === stack.top}" title="${pageName(id)}" aria-label="${pageName(id)}"></button>`).join('')}</div>`
        : '';
    const stackHtml = `<div class="lm lstack" data-tile="stack" data-top="${esc(stack.top)}"><i class="lt-wall" aria-hidden="true"></i><div class="lstack-view" data-sview>${stack.ids.map((id) => html[id]).join('')}</div>${dots}</div>`;
    let under = next.length ? (fyxSq ? `<div class="lnextrow">${nextStack(d, next)}${fyxSq}</div>` : nextStack(d, next)) : '';
    if (!under && size !== 's') {
        // Nothing coming up: the numbers instead (Fyx today's square, then Focus and Today, or the week), small and glass.
        ltRoleNow = 'glass';
        const pair = [fyxSq, ...['focus', 'today', 'week'].filter((id) => ids.includes(id)).map((id) => LAYOUT_TILES[id](d, 'sq'))].filter(Boolean).slice(0, 2);
        under = pair.length ? `<div class="lpair">${pair.join('')}</div>` : '';
    }
    const kind = under ? (under.startsWith('<div class="lpair"') ? 'pair' : 'list') : 'alone';
    // (a row of Up next and the square counts as the list)
    return `<div class="lgrid l-glance sz-${size} u-${kind}" data-slot="ltgrid" data-hero="${esc(order.hero)}" data-why="${esc(order.reason)}">${stackHtml}${under}</div>`;
}

/** The Stocks-style list: a title on the left, a small second line, and on the right a small pill with the time. */
function glanceList(rows, d) {
    const row = (r) => {
        const lead = r.kind === 'todo' ? `<i class="ll-tick" aria-hidden="true">${ICONS.check}</i>` : '<i class="ll-mark" aria-hidden="true"></i>';
        const press = r.kind === 'todo' ? `data-act="toggle" data-id="${esc(r.id)}" title="Mark it done"` : `data-act="mailtop" data-v="${esc(r.id)}" title="Open it"`;
        const name = r.kind === 'mail' ? calmCase(r.title) : r.title;
        return `<button class="ll-row ${r.kind} ${r.priority ? 'pri' : ''}" ${press}>${lead}<span class="ll-t"><b data-fit="${r.sub ? 1 : 2}" title="${esc(name)}">${esc(name)}</b>${r.sub ? `<small data-fit="1">${esc(r.sub)}</small>` : ''}</span>${r.when ? `<em class="ll-when ${r.tone}">${esc(r.when)}</em>` : ''}</button>`;
    };
    const open = (d.todos || []).filter((t) => !t.done).length;
    const corner = `<button class="lt-btn small ll-all" data-act="expand" title="Open today's list">See all${open ? ` · ${open}` : ''}</button>`;
    return `<div class="lm llist" data-tile="list"><i class="lt-wall" aria-hidden="true"></i><div class="ll-head"><span class="lt-ov"><i class="lt-dot"></i><span>Up next</span></span>${corner}</div><div class="ll-rows">${rows.map(row).join('')}</div></div>`;
}

/**
 * At most five dots show, the iPhone's way (12 Dec 2026, the owner: "the side stack slot is overflowing"): eight pages made a
 * column taller than its card. The five around the page on top show; an end dot with more pages behind it is drawn smaller.
 */
const RAIL_MAX = 5;
function windowRail(buttons, at) {
    const n = buttons.length;
    const start = n <= RAIL_MAX ? 0 : Math.min(Math.max(0, at - 2), n - RAIL_MAX);
    const end = Math.min(n, start + RAIL_MAX) - 1;
    buttons.forEach((b, i) => {
        b.classList.toggle('far', i < start || i > end);
        b.classList.toggle('edge', n > RAIL_MAX && ((i === start && start > 0) || (i === end && end < n - 1)));
    });
}

/** The stack's page that is on top, marked on the dots (no drawing again, so nothing flickers under the hand). */
function markStack(view) {
    const top = state.sstack?.top;
    const dots = [...document.querySelectorAll('.lstack-dots:not(.nstack-dots) button')];
    dots.forEach((b) => {
        const on = b.dataset.v === top;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', String(on));
    });
    windowRail(dots, Math.max(0, dots.findIndex((b) => b.dataset.v === top)));
    view?.closest('.lstack')?.setAttribute('data-top', top || '');
    // when this page came on top: how long it has had is counted from here, however often the grid is drawn again
    if (top && stackShown.top !== top) {
        stackShown = { top, at: Date.now() };
    }
}

let stackSettling = false;
let stackFrame = 0;
let stackShown = { top: '', at: 0 };
const glide = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
const pageIndex = (view, id) => [...view.children].findIndex((c) => pageOf(c) === id);

/** After a drawing: the stack sits on the same card it was on (at once, no travelling). */
function settleStack() {
    settleNext();
    const view = document.querySelector('.lstack-view');
    if (!view || !state.sstack?.top) {
        return;
    }
    const at = Math.max(0, pageIndex(view, state.sstack.top));
    stackSettling = true;
    view.scrollTop = at * view.clientHeight;
    requestAnimationFrame(() => (stackSettling = false));
    markStack(view);
    stackAutoPlan();
}

/** A dot pressed: the stack glides to that card (a short move the person asked for). */
function stackTo(id) {
    const view = document.querySelector('.lstack-view');
    if (!view || !state.sstack?.ids?.includes(id)) {
        return;
    }
    state.sstack = { ...state.sstack, top: id, touched: Date.now() };
    view.scrollTo({ top: pageIndex(view, id) * view.clientHeight, behavior: glide() });
    markStack(view);
    stackAutoPlan();
}

// ---- The stack turns by itself (6 Dec 2026, the owner: "switches automatically, smartly, about every 2 min; more time for
// important tasks or to-dos, less for timers and the rest"). How long each page stays is lib/tileOrder.js stackDwell: two
// minutes for what matters, 80 s for what is useful, 40 s for the rest. It never turns under the person's hand: not while the
// pointer is on it, not for 45 s after they moved it, not while the widget is put away, hidden or asleep, not in a snapshot.

const STACK_STILL = !!new URLSearchParams(location.search).get('snapshot');
let stackAutoTimer = 0;
// While the stack glides by itself its own scrolling is not a hand on it.
let stackAutoAt = 0;

function stackAutoPlan() {
    clearTimeout(stackAutoTimer);
    const s = state.sstack;
    if (STACK_STILL || !s?.ids || s.ids.length < 2 || !state.data || layoutId(state.data) !== 'glance') {
        return;
    }
    const dwell = window.TileOrder.stackDwell(s.top, layoutFacts(state.data));
    const shown = stackShown.top === s.top ? Date.now() - stackShown.at : 0;
    stackAutoTimer = setTimeout(stackAutoTurn, Math.max(5_000, dwell - shown));
}

function stackAutoTurn() {
    const s = state.sstack;
    const view = document.querySelector('.lstack-view');
    if (!s?.ids || s.ids.length < 2 || !view) {
        return;
    }
    const now = Date.now();
    const handOn = s.touched && now - s.touched < window.TileOrder.STACK_HANDS_OFF;
    const busy = document.hidden || state.mode !== 'widget' || document.body.classList.contains('away') || document.body.classList.contains('asleep') || view.closest('.lstack')?.matches(':hover') || !!document.querySelector('.asheet');
    if (handOn || busy) {
        // look again a little later; a page the person is reading is not taken from under them
        stackAutoTimer = setTimeout(stackAutoTurn, 15_000);
        return;
    }
    // New or urgent mail on top is not turned away from by itself: the person sees it until they open it or put it away.
    if (s.top === 'mail' && (state.data?.mailCards || []).some((m) => m.isNew || m.urgent)) {
        stackAutoTimer = setTimeout(stackAutoTurn, 60_000);
        return;
    }
    const next = window.TileOrder.stackAutoNext(s.ids, s.top);
    const at = pageIndex(view, next);
    if (!next || next === s.top || at < 0) {
        return;
    }
    stackAutoAt = now;
    state.sstack = { ...s, top: next };
    view.scrollTo({ top: at * view.clientHeight, behavior: glide() });
    markStack(view);
    stackAutoPlan();
}

// The wheel, a swipe or a scroll bar moved the stack: the card in view is the top one now, and for 45 s it stays where the person put it.
document.addEventListener('scroll', (e) => {
    const view = e.target;
    if (stackSettling || Date.now() - stackAutoAt < 1500 || !view?.classList?.contains?.('lstack-view')) {
        return;
    }
    cancelAnimationFrame(stackFrame);
    stackFrame = requestAnimationFrame(() => {
        const id = pageOf(view.children[Math.round(view.scrollTop / Math.max(1, view.clientHeight))]);
        if (id && state.sstack && id !== state.sstack.top) {
            state.sstack = { ...state.sstack, top: id, touched: Date.now() };
            markStack(view);
            stackAutoPlan();
        }
    });
}, true);

// ---- The Control Centre's picture of each layout ----

/** A tiny live drawing of a layout, in the colours of the look the person has chosen. */
function layoutPreview(id) {
    // The tiles borrow the colours of the design's own picture (lk-t a, b, c), so the layout is shown in the look that is chosen.
    const tile = (kind, pos) => `<i class="lk-t ${kind} ${pos}"><u></u><u></u></i>`;
    const body = {
        bento: tile('a', 'lp-hero') + tile('c', 'lp-tall') + tile('b', 'lp-sq') + tile('b', 'lp-sq'),
        glance: tile('c', 'lp-wide') + tile('c', 'lp-wide'),
        blackgrid: tile('b', 'lp-row') + tile('b', 'lp-row') + tile('b', 'lp-row') + tile('b', 'lp-row'),
    }[id];
    // Classic is the picture the design already draws: nothing is passed.
    return body ? `<span class="lk-b lp lp-${id}">${body}</span>` : '';
}

// ---- Keeping the page in step with the layout ----

/** The layout on the page's root, so the styles can follow it; the desktop's picture is fetched when Glance needs it. */
function syncLayout(d) {
    const id = layoutId(d);
    const root = document.documentElement;
    if (root.dataset.layout !== id) {
        root.dataset.layout = id;
        if (typeof wallNeeded === 'function' && wallNeeded()) {
            void loadWall();
        }
    }
}

/** Glance's glass cards each draw their own piece of the blurred desktop, lined up with where the window sits. */
function placeTileWalls() {
    const layers = document.querySelectorAll('.lt-wall');
    if (!layers.length || typeof wall === 'undefined' || !wall) {
        return;
    }
    for (const el of layers) {
        const box = el.parentElement.getBoundingClientRect();
        el.style.backgroundImage = wallEl.style.backgroundImage;
        el.style.backgroundSize = wallEl.style.backgroundSize;
        el.style.backgroundPosition = `${-geometry.x - box.left + 40}px ${-geometry.y - box.top + 40}px`;
    }
}

/**
 * A notice's answers stay inside its card (6 Dec 2026, the owner: the third button hung out of the box). "Add to priority" gives way
 * to "Priority" and then to the flag alone, whichever of the three still fits; the words are never cut. It is the button that
 * gives way, not the first one (that is the press the card is about), and the size does not change the card's height.
 */
function fitActs(tile) {
    const row = tile.querySelector('.nacts');
    const prio = row?.querySelector('.lt-btn.prio');
    if (!row || !prio) {
        return;
    }
    prio.classList.remove('tight', 'tiny');
    const over = () => row.scrollWidth > row.clientWidth + 1;
    if (over()) {
        prio.classList.add('tight');
        if (over()) {
            prio.classList.replace('tight', 'tiny');
        }
    }
}

/** A tile shows only what fits: the last row of a list or of the brief is left out until the body stops overflowing. The words stay whole. */
function fitTiles() {
    for (const tile of document.querySelectorAll('.lgrid .lt, .lgrid .llist')) {
        fitActs(tile);
        const body = tile.querySelector('.lt-body, .ll-rows');
        // (the tile's own scrollHeight is not used: a glass tile's picture layer reaches past its edge on purpose)
        const edge = tile.getBoundingClientRect().bottom;
        // it overflows when something inside reaches below the body, or the body itself reaches below the tile's padding
        const over = () => {
            const bottom = body.getBoundingClientRect().bottom;
            return bottom > edge - 4 || [...body.children].some((c) => getComputedStyle(c).position !== 'absolute' && c.getBoundingClientRect().bottom > bottom + 1);
        };
        for (let guard = 8; body && guard > 0 && over(); guard--) {
            // the small print goes first, then a line off the words under the title, then the last row of a list
            const meta = body.querySelector('.lt-meta');
            const sub = [...body.querySelectorAll('.lt-sub[data-fit]')].find((el) => Number(el.dataset.fit) > 1);
            const rows = body.querySelectorAll('.lt-tick, .lt-row, .ll-row, .fx-stat, .nt-row, .ib-row');
            if (!meta && sub) {
                sub.dataset.fit = String(Number(sub.dataset.fit) - 1);
                fitWords(sub, Number(sub.dataset.fit));
                continue;
            }
            // last, a whole line of small words under the title leaves (the title is the point of the tile)
            // Notes: both kinds stay as long as they can, so a row goes from the kind that has more than one first
            const fat = [...body.querySelectorAll('.nt-sec')].filter((s) => s.querySelectorAll('.nt-row').length > 1).pop();
            const out = meta || (fat ? [...fat.querySelectorAll('.nt-row')].pop() : rows[rows.length - 1]) || [...body.querySelectorAll('.lt-sub')].pop();
            if (!out) {
                break;
            }
            const sec = out.closest('.nt-sec');
            out.remove();
            // a heading of notes with none left under it goes too
            if (sec && !sec.querySelector('.nt-row')) {
                sec.remove();
            }
        }
        // an overline that does not fit gives up its details from the end, so no word is cut
        const ov = tile.querySelector('.lt-ov');
        for (let guard = 4; ov && guard > 0 && ov.scrollWidth > ov.clientWidth + 1; guard--) {
            const details = ov.querySelectorAll('.lt-ovx');
            if (!details.length) {
                break;
            }
            details[details.length - 1].remove();
        }
    }
}

/** After the tiles are drawn: bar heights, whole-word fits and the glass layers. The page allows no style attributes in what is drawn. */
function afterGrid() {
    document.querySelectorAll('.lgrid [data-width]').forEach((el) => (el.style.width = `${el.dataset.width}%`));
    document.querySelectorAll('.lgrid [data-h]').forEach((el) => (el.style.height = `${el.dataset.h}%`));
    glassHosts();
    placeTileWalls();
    settleStack();
    watchGrid();
}

/**
 * The grid's room changes after it is drawn (the greeting is fitted, the window settles, the font arrives). When it does, the
 * tiles are drawn again at the new size and fitted again, so what was left out for lack of room comes back if the room does.
 */
let gridWatch;
let gridBox = '';
/** Drawn again because of a size change: when (ms), and how many in a row. A size that never settles must not draw for ever. */
let redraws = { at: 0, n: 0 };
const boxOf = (g) => (g ? `${Math.round(g.clientWidth)}x${Math.round(g.clientHeight)}` : '');
/**
 * The size the grid is known by is the one it ends at, AFTER its words are fitted (6 Dec, 1.0.6): fitting a line can change the
 * grid's height, and a size taken before it made every drawing look like a new change, so the grid was drawn again 35 times a
 * second (one core busy). Call this once drawing and fitting are both done.
 */
function noteGridBox() {
    gridBox = boxOf(document.querySelector('.lgrid'));
}
function watchGrid() {
    const grid = document.querySelector('.lgrid');
    if (!grid || typeof ResizeObserver === 'undefined') {
        return;
    }
    gridBox = boxOf(grid);
    gridWatch ??= new ResizeObserver(() => {
        const g = document.querySelector('.lgrid');
        const box = boxOf(g);
        if (!g || box === gridBox || !state.data) {
            return;
        }
        gridBox = box;
        requestAnimationFrame(() => {
            const now = document.querySelector('.lgrid');
            if (now && state.data && state.mode === 'widget') {
                // The brake: more than 4 drawings from size changes inside one second means the size is not settling. Stop watching it
                // (the next real drawing from new data watches again) rather than keep a core busy.
                const t = Date.now();
                redraws = t - redraws.at < 1000 ? { at: redraws.at, n: redraws.n + 1 } : { at: t, n: 1 };
                if (redraws.n > 4) {
                    gridWatch.disconnect();
                    return;
                }
                now.outerHTML = layoutGrid(state.data);
                afterGrid();
                fitText();
                noteGridBox();
            }
        });
    });
    gridWatch.disconnect();
    gridWatch.observe(grid);
}

/** Glance: the head pill, the greeting card and the dock are glass cards too, each with its own piece of the blurred desktop. */
function glassHosts() {
    const on = document.documentElement.dataset.layout === 'glance' && ['s', 'm', 'l'].includes(document.body.dataset.size) && !document.body.classList.contains('away');
    for (const el of document.querySelectorAll('.bhead, .bnav, .bhello')) {
        el.classList.toggle('lt-gh', on);
        const layer = el.querySelector(':scope > .lt-wall');
        if (on && !layer) {
            el.insertAdjacentHTML('afterbegin', '<i class="lt-wall" aria-hidden="true"></i>');
        } else if (!on && layer) {
            layer.remove();
        }
    }
}

// The font arrives a moment after the first drawing and takes more room: the words are fitted again, or a line is cut off.
document.fonts?.addEventListener('loadingdone', () => {
    if (document.querySelector('.lgrid') && typeof fitCards === 'function') {
        fitCards();
    }
});

/** The grid as text with what moves by itself taken out, so an unchanged grid is not drawn again under the hand. */
const gridKey = (html) => html.replace(/>\d+:\d\d</g, '><').replace(/data-width="[\d.]+"/g, '').replace(/data-h="[\d.]+"/g, '').replace(/stroke-dashoffset="[\d.]+"/g, '').replace(/data-since="\d+"/g, '').replace(/ data-top="[^"]*"/g, '').replace(/ aria-selected="(true|false)"/g, '').replace(/<button class="on" data-act="sstackto"/g, '<button class="" data-act="sstackto"');
