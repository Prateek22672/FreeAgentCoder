'use strict';

/**
 * Every place on the widget is a stack: one thing on top, the next ones showing just behind, and scroll or swipe goes
 * through them. The big one is what Fyx decided matters now. Beside it are the to-dos and the time: to-dos one by one,
 * focus in three lengths. Hold the big one, or use the widget's menu, to choose what is in it.
 */
const WIDGETS = [
    { id: 'now', name: 'Right now', note: 'What the agent is doing, or what is next', html: (d) => heroTile(d) },
    { id: 'mail', name: 'Important mail', note: 'A card for each mail that matters', html: (d) => mailWidget(d) },
    { id: 'projects', name: 'Projects', note: 'Open any of them in VS Code', html: (d) => projectsWidget(d) },
    { id: 'next', name: 'Up next', note: 'All your to-dos at a glance', html: (d) => nextWidget(d) },
    { id: 'clock', name: 'Clock', note: 'The time, large', html: (d) => clockWidget(d) },
    // On the small widget there is no room beside the big stack, so these go in it.
    { id: 'today', name: 'Today', hidden: true, html: (d) => todayCard(d) },
    { id: 'focus', name: 'Focus', hidden: true, html: (d) => focusTile(d) },
];
const DEFAULT_WIDGETS = ['now', 'mail', 'projects'];
const widgetNamed = (id) => WIDGETS.find((w) => w.id === id);
const HANDS_OFF = 45_000;
const HOLD_TO_EDIT = 550;
const FOCUS_LENGTHS = [[25, 'Focus'], [45, 'Deep work'], [15, 'Quick sprint']];

function stackCards(d) {
    const chosen = (Array.isArray(d.widgets) ? d.widgets : DEFAULT_WIDGETS).filter((id) => widgetNamed(id) && !widgetNamed(id).hidden);
    return chosen.length ? chosen : ['now'];
}

// ---- What is on the cards ----

function mailWidget(d) {
    const count = d.mailCount;
    if (!count?.connected) {
        return `<div class="bt owidget omail"><span class="blabel">Mail</span><b class="otitle">See only what matters in your Gmail</b><span class="spacer"></span><div class="hrow">${bbtn('openmail', 'Connect Gmail', 'solid')}</div></div>`;
    }
    return `<div class="bt owidget omail"><span class="blabel">${esc(`${count.important} important · ${count.regular} regular`)}</span><b class="otitle">Nothing needs you right now</b><span class="spacer"></span><div class="hrow">${bbtn('openmail', 'All mail', 'solid')}</div></div>`;
}

function nextWidget(d) {
    const open = d.todos.filter((t) => !t.done);
    if (!open.length) {
        return `<div class="bt owidget onext"><span class="blabel">Up next</span><b class="otitle">Nothing on your list</b><span class="spacer"></span><div class="hrow">${bbtn('addtodo', 'Add a to-do', 'solid')}</div></div>`;
    }
    const rows = open.slice(0, 5).map((t, i) => `<button class="onextrow" ${i ? `data-opt="${i + 1}"` : ''} data-key="onext-${esc(t.id)}" data-act="toggle" data-id="${esc(t.id)}" title="Mark it done"><i></i><span>${esc(t.text)}</span></button>`).join('');
    return `<div class="bt owidget onext"><span class="blabel">Up next · ${open.length}</span><div class="orows">${rows}</div></div>`;
}

function projectsWidget(d) {
    if (!d.projects.length) {
        return `<div class="bt owidget oproj"><span class="blabel">Projects</span><b class="otitle">Your projects show here once FreeAgentCoder has worked on them</b></div>`;
    }
    const rows = d.projects.slice(0, 6).map((p, i) => `<button class="oprojrow" ${i ? `data-opt="${i + 1}"` : ''} data-key="oproj-${i}" data-act="open" data-i="${i}" title="${esc([p.branch, p.note].filter(Boolean).join(' · ') || 'Open in VS Code')}"><b>${esc(p.name)}</b><small>${esc(p.changes ? `${p.changes} not committed` : p.branch || 'Open')}</small></button>`).join('');
    return `<div class="bt owidget oproj"><span class="blabel">Projects</span><div class="orows">${rows}</div></div>`;
}

/** The time, and what the rest of the day holds, so there is something to act on rather than a big empty card. */
function clockWidget(d) {
    const now = new Date();
    const coming = [
        ...(d.mailCards || []).slice(0, 2).map((m) => `<button class="oagenda" data-key="oag-m${m.uid}" data-act="mailtop" data-v="${m.uid}"><b>${esc(m.when && m.when !== 'over' ? m.when : m.label)}</b><span>${esc(calmCase(m.subject))}</span></button>`),
        ...d.todos.filter((t) => !t.done).slice(0, 2).map((t) => `<button class="oagenda" data-key="oag-t${esc(t.id)}" data-act="toggle" data-id="${esc(t.id)}" title="Mark it done"><b>To do</b><span>${esc(t.text)}</span></button>`),
    ].slice(0, 3).map((row, i) => (i ? row.replace('<button ', `<button data-opt="${i + 1}" `) : row)).join('');
    return `<div class="bt owidget oclock"><span class="blabel">${esc(now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }))}</span><b class="otime" id="otime">${esc(now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}</b>${coming ? `<div class="orows oagendas">${coming}</div>` : ''}</div>`;
}

/** How long until something: "in 2 h 14 min", kept up to date on the card. */
function untilText(ms) {
    const minutes = Math.max(0, Math.round(ms / 60_000));
    if (minutes < 60) {
        return `in ${minutes} min`;
    }
    return `in ${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
}

/** One important mail: what it is, when, what it wants, and the way to it. */
function mailCard(m, place, total) {
    const when = m.when && m.when !== 'over' ? ` · ${m.when}` : '';
    const soon = m.timed && m.at > Date.now() && m.at - Date.now() < 24 * 60 * 60 * 1000;
    return `<div class="bt hero mailhero ${m.urgent ? 'hot' : ''}"><div class="htop"><span class="blabel">${esc(m.label)}${esc(when)}${m.isNew ? ' · New' : ''}</span></div>
        <div class="htitle" title="${esc(m.subject)}">${esc(calmCase(m.subject))}</div><div class="hmeta" data-opt="2"><span>From ${esc(m.from)}${total > 1 ? ` · ${place} of ${total}` : ''}</span></div>${soon ? `<div class="ocount" data-until="${m.at}">${esc(untilText(m.at - Date.now()))}</div>` : ''}${m.point ? `<p class="opoint" data-opt="1">${esc(m.point)}</p>` : ''}<span class="spacer"></span>
        <div class="hrow">${mailActs(m)}</div></div>`;
}

/** The small flag button that puts a notice first on today's list (the page sends the notice's kind and id; the host does the rest). */
const prioBtn = (act, id, cls = 'bbtn') => `<button class="${cls} flag" data-act="${act}" data-v="${esc(id)}" title="Add to priority: it goes first on today's list" aria-label="Add to priority">${LT_FLAG}</button>`;

/**
 * A mail's presses: Open (Gmail, at that very message, when the card comes from Gmail), the reader, Got it (it never shows
 * again) and Add to priority. Gmail's Open is the main one unless there are login details to read first.
 */
function mailActs(m) {
    const web = m.gmailId ? bbtn('mailweb', 'Open', m.hasLogin ? '' : 'solid', `data-v="${m.uid}" title="Open it in Gmail"`) : '';
    const read = bbtn('mailtop', m.hasLogin ? 'Login details' : web ? 'Read' : 'Open it', m.hasLogin || !web ? 'solid' : '', `data-v="${m.uid}" title="Read it here"`);
    const got = bbtn('mailgot', 'Got it', '', `data-v="${m.uid}" title="Take it off the stack. It stays in your mail"`);
    return `${m.hasLogin ? read + web : web + read}${got}${prioBtn('mailprio', m.uid)}`;
}

/** The one thing Fyx suggests right now, and the way to say not now. */
function hintCard(h) {
    const data = Object.entries(h.data || {}).map(([k, v]) => `data-${k}="${esc(String(v))}"`).join(' ');
    const title = { morning: 'Your day', evening: 'Your day so far' }[h.id] || 'A thought';
    return `<div class="bt owidget ohint"><span class="blabel">${title}</span><b class="otitle">${esc(h.text)}</b><span class="spacer"></span><div class="hrow">${h.act ? bbtn(h.act, h.label, 'solid', data) : ''}${bbtn('briefgot', 'Got it', h.act ? '' : 'solid', `data-v="hint-${esc(h.id)}"`)}${prioBtn('briefprio', `hint-${h.id}`)}</div></div>`;
}

/**
 * Fyx's jobs (lib/jobs.js): what it did for the day by itself and what waits for the person, each with its one press.
 * Morning brief before noon, Evening wrap after six, Fyx today between (the owner's plan, 23 Nov).
 */
function jobsCard(d) {
    const jobs = d.jobs || [];
    const hour = new Date().getHours();
    const title = hour < 12 ? 'Morning brief' : hour >= 18 ? 'Evening wrap' : 'Fyx today';
    const ready = jobs.filter((j) => j.state === 'ready').length;
    const done = jobs.length - ready;
    const label = ready ? `${ready} for you` : done ? `${done} done` : '';
    return `<div class="bt owidget ojobs"><span class="blabel">${title}${label ? ` · ${label}` : ''}</span><div class="ojobrows">${jobs.slice(0, 3).map(jobRow).join('')}</div></div>`;
}

/** One job: what it is, what came of it, and its press (Review a reply, Open what was got ready, Undo a to-do added). */
function jobRow(j, i = 0) {
    const opt = i ? `data-opt="${i + 1}"` : '';
    // its own press, then Got it (it never shows again) and Add to priority
    const btn = (a, label, solid = false) => `<span class="ojacts"><button class="ojbtn${solid ? ' solid' : ''}" data-act="job" data-a="${a}" data-v="${esc(j.id)}">${label}</button><button class="ojbtn" data-act="briefgot" data-v="${esc(j.id)}" title="Take it off. It does not come back">Got it</button>${prioBtn('briefprio', j.id, 'ojbtn')}</span>`;
    if (j.kind === 'reply') {
        return `<div class="ojob ready" ${opt}><i class="ojic">${ICONS.chat}</i><span><b>${esc(j.title)}</b><small>A short starting draft: edit it, then send</small></span>${btn('draft', 'Review', true)}</div>`;
    }
    if (j.kind === 'prep') {
        const p = j.pack || {};
        const has = [p.links?.length ? 'the link' : '', p.hasLogin ? 'the login' : ''].filter(Boolean).join(' and ');
        return `<div class="ojob" ${opt}><i class="ojic">${ICONS.check}</i><span><b>${esc(j.title)}</b><small>Ready${p.when ? ` for ${esc(p.when)}` : ''}${has ? `, ${has} at hand` : ''}</small></span>${btn('open', 'Open')}</div>`;
    }
    return `<div class="ojob" ${opt}><i class="ojic">${ICONS.check}</i><span><b>${esc(j.title)}</b><small>Added to your list${j.at ? `, due ${esc(dayText(j.at))}` : ''}</small></span>${btn('undo', 'Undo')}</div>`;
}

/** The day at a glance: how far along it is. */
function todayCard(d) {
    const done = d.counts.doneToday;
    const total = d.counts.open + done;
    if (!total) {
        return `<div class="bt btoday otoday"><span class="blabel">Today</span><b>Nothing yet</b><small>What is on your mind?</small><span class="spacer"></span><div class="hrow">${bbtn('addtodo', 'Add a to-do', 'solid')}</div></div>`;
    }
    const shown = Math.min(total, 8);
    const filled = Math.round((done / total) * shown);
    const line = d.counts.open ? `${done} of ${total} done` : `All ${total} done`;
    // What is next, to tick off right here, instead of an empty middle.
    const next = (d.todos || []).filter((t) => !t.done).slice(0, 4).map((t, i) => `<button class="otick" ${i ? `data-opt="${i + 1}"` : ''} data-act="toggle" data-id="${esc(t.id)}" title="Mark it done"><i>${ICONS.check}</i><span>${esc(t.text)}</span></button>`).join('');
    return `<div class="bt btoday otoday"><span class="blabel">Today</span><b class="bignum" title="${esc(line)}">${d.counts.open ? `${done}<i>/${total}</i>` : `All ${total}`}</b>${d.counts.open ? '' : '<small>Nice work.</small>'}
        <span class="bsegs" aria-hidden="true">${Array.from({ length: shown }, (_, i) => `<i class="${i < filled ? 'on' : ''}"></i>`).join('')}</span>${next ? `<div class="oupnext">${next}</div>` : ''}<span class="spacer"></span><div class="hrow">${bbtn('addtodo', '+', 'plus', 'title="Add a to-do" aria-label="Add a to-do"')}${bbtn('expand', 'See all', '')}</div></div>`;
}

/** One to-do: press the circle and it is done, and the next one comes up. */
function todoCard(t, place, total) {
    const due = t.dueAt ? `<small class="odue">${esc(dueLabel(t.dueAt))}</small>` : '';
    return `<div class="bt btoday otodo"><span class="blabel" data-opt="2">To-do ${place} of ${total}</span>
        <button class="otick" data-act="toggle" data-id="${esc(t.id)}" title="Mark it done"><i>${ICONS.check}</i><span>${esc(t.text)}</span></button>${due}<span class="spacer"></span>
        <div class="hrow" data-opt="1">${bbtn('doit', 'Do it', '', `data-id="${esc(t.id)}" title="Hand it to FreeAgentCoder"`)}</div></div>`;
}

/** A length of focus: small, and the whole of it is the button. */
function focusStart(minutes, name, d) {
    const today = focusToday();
    const on = d.focus?.text ? ` on ${d.focus.text}` : '';
    return `<button class="bt ostart" data-act="focus" data-id="${esc(d.focus?.id || 'free')}" data-min="${minutes}" title="Start ${minutes} minutes${esc(on)}"><span class="ostartword"><small class="ov">${esc(name)}</small><b>${minutes}<i>min</i></b></span><span class="ostartgo">Start</span></button>`;
}

const focusDayKey = () => `fyx-focus-day-${new Date().toDateString()}`;

/** Minutes of focus finished today. Kept on this computer, only to show here. */
function focusToday() {
    try {
        return Number(localStorage.getItem(focusDayKey())) || 0;
    } catch {
        return 0;
    }
}

function addFocusToday(minutes) {
    try {
        localStorage.setItem(focusDayKey(), String(focusToday() + minutes));
    } catch {
        // Not worth stopping for.
    }
}

function breatheStart() {
    return `<button class="bt ostart" data-act="breathe" title="A calm minute"><span class="ostartword"><small class="ov">Breathe</small><b>1<i>min</i></b></span><span class="ostartgo">Start</span></button>`;
}

// ---- The stacks ----

/** The big stack, in the order Fyx decided. While the person is going through it, the order holds still under their hand. */
function mainIds(d) {
    const hint = d.decision?.hint;
    const fresh = (d.decision?.order?.length ? d.decision.order : stackCards(d)).filter((id) => id !== 'hint' || (hint && !(state.focus && hint.act === 'focus')));
    if (state.layout?.size === 's') {
        fresh.push('today', 'focus');
    }
    if (state.deckHeld && Date.now() - deckState('main').touched < HANDS_OFF) {
        const kept = state.deckHeld.filter((id) => fresh.includes(id));
        return [...kept, ...fresh.filter((id) => !kept.includes(id))];
    }
    state.deckHeld = fresh;
    return fresh;
}

const listIds = (d) => ['today', ...d.todos.filter((t) => !t.done).slice(0, 8).map((t) => `todo:${t.id}`)];
const timeIds = () => (state.focus ? ['running'] : [...FOCUS_LENGTHS.map(([minutes]) => `focus:${minutes}`), 'breathe']);
const DECKS = { main: mainIds, list: listIds, time: timeIds };

function deckState(name) {
    state.decks ??= {};
    return (state.decks[name] ??= { top: '', at: 0, touched: 0 });
}

function mainCard(id, d) {
    if (id.startsWith('mail:')) {
        const mails = d.mailCards || [];
        const at = mails.findIndex((m) => `mail:${m.uid}` === id);
        return at < 0 ? '' : mailCard(mails[at], at + 1, mails.length);
    }
    if (id === 'jobs') {
        return d.jobs?.length ? jobsCard(d) : '';
    }
    return id === 'hint' ? hintCard(d.decision.hint) : widgetNamed(id)?.html(d) || '';
}

function listCard(id, d) {
    if (id === 'today') {
        return todayCard(d);
    }
    const open = d.todos.filter((t) => !t.done);
    const at = open.findIndex((t) => `todo:${t.id}` === id);
    return at < 0 ? '' : todoCard(open[at], at + 1, open.length);
}

function timeCard(id, d) {
    if (id === 'running') {
        return focusTile(d);
    }
    if (id === 'breathe') {
        return breatheStart();
    }
    const length = FOCUS_LENGTHS.find(([minutes]) => `focus:${minutes}` === id);
    return length ? focusStart(length[0], length[1], d) : '';
}

function deckName(id, d) {
    if (id.startsWith('mail:')) {
        return d.mailCards?.find((m) => `mail:${m.uid}` === id)?.subject || 'Mail';
    }
    if (id.startsWith('todo:')) {
        return d.todos.find((t) => `todo:${t.id}` === id)?.text || 'To-do';
    }
    if (id.startsWith('focus:')) {
        return `${id.slice(6)} minutes`;
    }
    return { hint: 'A thought', breathe: 'Breathe', running: 'Focus' }[id] || widgetNamed(id)?.name || id;
}

/** Everything about where a card sits is in what is drawn, and the CSS moves it there. */
function deckHtml(name, d, draw) {
    const ids = DECKS[name](d);
    const n = ids.length;
    const deck = deckState(name);
    // The card on top went away (a to-do done, a mail waved off): the next one comes up in its place.
    const found = ids.indexOf(deck.top);
    const top = found >= 0 ? found : Math.min(deck.at, n - 1);
    deck.at = Math.max(0, top);
    const drawn = document.querySelector(`[data-stack="${name}"]`);
    const cards = ids.map((id, i) => {
        const ahead = (i - top + n) % n;
        // The one before this has gone up, ready to come back down.
        const place = n > 2 && ahead === n - 1 ? -1 : ahead;
        // A card going right round, from the top of the stack to its back or the other way, moves at once and unseen. It used
        // to fly the length of the stack, in front of everything, and that was the glitch.
        const was = drawn?.querySelector(`[data-card="${CSS.escape(id)}"]`)?.dataset.d;
        const round = was !== undefined && Number(was) !== place && Number(was) !== 0 && place !== 0 && (Number(was) < 0 || place < 0);
        return `<div class="ocard" data-key="card-${esc(id)}" data-card="${esc(id)}" data-d="${place}" ${round ? 'data-jump' : ''} data-leave ${place === 0 ? '' : 'inert'}>${draw(id, d)}</div>`;
    }).join('');
    // Up to five: dots along the bottom. More than that, a quiet "1 of 12" instead (never a column of dots).
    const dots = n > 5
        ? `<div class="ocap" aria-hidden="true">${top + 1} of ${n}</div>`
        : n > 1
        ? `<div class="odots">${ids.map((id, i) => `<button class="odot ${i === top ? 'on' : ''}" data-key="dot-${esc(id)}" data-act="stackto" data-s="${name}" data-v="${esc(id)}" title="${esc(deckName(id, d))}" aria-label="${esc(deckName(id, d))}"></button>`).join('')}</div>`
        : '';
    return `<div class="ostack ${name === 'main' ? '' : `small s-${name}`} ${n > 1 ? 'many' : ''}" id="${name === 'main' ? 'ostack' : `ostack-${name}`}" data-stack="${name}">${cards}${dots}</div>`;
}

const stackHtml = (d) => deckHtml('main', d, mainCard);

/** Beside the big stack: the to-dos, and the time in a small strip. */
const sideStacks = (d) => `<div class="bside">${deckHtml('list', d, listCard)}${deckHtml('time', d, timeCard)}</div>`;

function stackGoTo(name, id) {
    const deck = deckState(name);
    deck.top = id;
    deck.touched = Date.now();
    if (name === 'main' && !id.includes(':') && id !== 'hint') {
        window.fyx.noteCard(id);
    }
    return render();
}

/** Goes to the next card, or back. */
function stackStep(by, name = 'main', d = state.data) {
    const ids = DECKS[name](d);
    if (ids.length < 2) {
        return;
    }
    const at = Math.max(0, ids.indexOf(deckState(name).top));
    void stackGoTo(name, ids[(at + by + ids.length) % ids.length]);
}

/**
 * What Fyx decided matters most comes to the top, unless the person was just going through the stack, or is in a call: a
 * card never moves from under a hand.
 */
function stackRaise(d) {
    const top = d.decision?.top;
    const deck = deckState('main');
    if (!top || d.decision.quiet || top === state.stackDecided || Date.now() - deck.touched <= HANDS_OFF) {
        return;
    }
    state.stackDecided = top;
    deck.top = top;
}

// ---- Choosing what is in the big stack ----

function editView(d) {
    const ids = stackCards(d);
    const rows = ids.map((id) => {
        const w = widgetNamed(id);
        return `<div class="orow" data-key="row-${id}" data-row="${id}"><button class="oround minus" data-act="wremove" data-v="${id}" title="Remove ${esc(w.name)}" aria-label="Remove ${esc(w.name)}" ${ids.length === 1 ? 'disabled' : ''}></button>
            <span class="oname"><b>${esc(w.name)}</b><small>${esc(w.note)}</small></span>
            <button class="ogrip" data-grip="${id}" title="Drag to put it in order" aria-label="Move ${esc(w.name)}"><i></i><i></i><i></i></button></div>`;
    }).join('');
    const more = WIDGETS.filter((w) => !w.hidden && !ids.includes(w.id)).map((w) => `<button class="orow add" data-key="add-${w.id}" data-act="wadd" data-v="${w.id}"><span class="oround plus"></span><span class="oname"><b>${esc(w.name)}</b><small>${esc(w.note)}</small></span></button>`).join('');
    return `<div class="oedit"><div class="otop"><h2>Your widgets</h2>${bbtn('wdone', 'Done', 'solid')}</div>
        <p class="said">Scroll or swipe any stack to go through it. What needs you comes to the top by itself.</p>
        <div class="olist" id="olist">${rows}</div>
        ${more ? `<div class="mhead">Add a widget</div><div class="olist">${more}</div>` : ''}</div>`;
}

async function saveWidgetChoice(ids) {
    state.data.widgets = ids;
    await window.fyx.saveWidgets(ids);
    state.data = await window.fyx.today();
    return render();
}

// ---- Going through a stack, by wheel or by hand ----
(() => {
    let wheel = 0;
    let wheelUntil = 0;
    let hold = null;

    document.addEventListener('wheel', (e) => {
        const stack = e.target.closest?.('[data-stack]');
        if (!stack) {
            return;
        }
        e.preventDefault();
        const now = Date.now();
        wheel += e.deltaY;
        if (now < wheelUntil) {
            wheel = 0;
        } else if (Math.abs(wheel) >= 40) {
            stackStep(Math.sign(wheel), stack.dataset.stack);
            wheel = 0;
            wheelUntil = now + 320;
        }
    }, { passive: false });

    const settle = (stack) => {
        stack.classList.remove('dragging');
        stack.style.removeProperty('--drag');
        stack.style.removeProperty('--pull');
        stack.style.removeProperty('--p');
    };

    document.addEventListener('pointerdown', (e) => {
        const stack = e.target.closest?.('[data-stack]');
        if (!stack || e.button !== 0 || e.target.closest('.odots')) {
            return;
        }
        const name = stack.dataset.stack;
        const started = { y: e.clientY, at: Date.now(), id: e.pointerId, moved: false };
        const held = name !== 'main' ? 0 : setTimeout(() => {
            if (!started.moved) {
                started.moved = true;
                started.done = true;
                state.editing = true;
                void render();
            }
        }, HOLD_TO_EDIT);
        const move = (ev) => {
            const dy = ev.clientY - started.y;
            if (!started.moved && Math.abs(dy) < 6) {
                return;
            }
            if (!started.moved) {
                started.moved = true;
                stack.setPointerCapture?.(started.id);
                stack.classList.add('dragging');
            }
            clearTimeout(held);
            if (started.done) {
                return;
            }
            const height = stack.offsetHeight || 200;
            stack.style.setProperty('--p', String(Math.min(1, Math.abs(dy) / height)));
            // Up takes the top card with the finger. Down brings the one before back over it.
            stack.style.setProperty('--drag', `${dy < 0 ? dy : dy * 0.12}px`);
            stack.style.setProperty('--pull', `${Math.max(0, dy)}px`);
            started.dy = dy;
        };
        const up = () => {
            clearTimeout(held);
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            window.removeEventListener('pointercancel', up);
            if (started.done || !started.moved) {
                return;
            }
            const dy = started.dy || 0;
            const speed = dy / Math.max(1, Date.now() - started.at);
            settle(stack);
            if (Math.abs(dy) > Math.min(44, stack.offsetHeight * 0.4) || Math.abs(speed) > 0.5) {
                stackStep(dy < 0 ? 1 : -1, name);
            }
            // What was under the finger when it let go is not pressed.
            const swallow = (click) => {
                click.stopPropagation();
                click.preventDefault();
            };
            window.addEventListener('click', swallow, { capture: true, once: true });
            setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 60);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
    });

    // Putting them in order: the row follows the hand, the others make way, and it is saved when let go.
    document.addEventListener('pointerdown', (e) => {
        const grip = e.target.closest?.('[data-grip]');
        if (!grip || e.button !== 0) {
            return;
        }
        e.preventDefault();
        const list = grip.closest('#olist');
        const rows = [...list.querySelectorAll('[data-row]')];
        const row = grip.closest('[data-row]');
        const from = rows.indexOf(row);
        const size = row.offsetHeight + 6;
        hold = { y: e.clientY, to: from };
        row.classList.add('lifted');
        const place = () => {
            rows.forEach((other, i) => {
                if (other === row) {
                    return;
                }
                const shift = from < hold.to && i > from && i <= hold.to ? -size : from > hold.to && i < from && i >= hold.to ? size : 0;
                other.style.transform = shift ? `translateY(${shift}px)` : '';
            });
        };
        const move = (ev) => {
            const dy = ev.clientY - hold.y;
            row.style.transform = `translateY(${dy}px) scale(1.02)`;
            hold.to = Math.max(0, Math.min(rows.length - 1, from + Math.round(dy / size)));
            place();
        };
        const up = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            window.removeEventListener('pointercancel', up);
            const ids = rows.map((r) => r.dataset.row);
            ids.splice(hold.to, 0, ids.splice(from, 1)[0]);
            rows.forEach((r) => {
                r.classList.remove('lifted');
                r.style.transform = '';
            });
            if (hold.to !== from) {
                void saveWidgetChoice(ids);
            }
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
    });

    // Time passing, without drawing anything else: the clock, the date and every countdown.
    setInterval(() => {
        if (document.body.classList.contains('asleep')) {
            return;
        }
        const now = new Date();
        const clock = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        const big = document.getElementById('otime');
        if (big) {
            big.textContent = clock;
        }
        const line = document.getElementById('wnow');
        if (line) {
            line.textContent = nowLine(now);
        }
        // Glance's greeting card: the time and the date take turns (a fade, once every 15 s).
        const ck = document.getElementById('hclock');
        if (ck && ck.offsetParent) {
            helloClockDate = !helloClockDate;
            ck.querySelector('.ck-t').textContent = clock;
            ck.querySelector('.ck-d').textContent = clockDay(now);
            ck.classList.toggle('show-date', helloClockDate);
        }
        document.querySelectorAll('[data-until]').forEach((el) => {
            el.textContent = untilText(Number(el.dataset.until) - now.getTime());
        });
    }, 15_000);
})();
