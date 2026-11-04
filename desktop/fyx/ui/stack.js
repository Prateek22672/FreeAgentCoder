'use strict';

/**
 * The stack: one place on the widget holding as many widgets as the person wants, with the next ones showing just behind
 * the one on top. Scroll or swipe to go through them. What needs the person comes to the top by itself, unless they were
 * just going through it. Hold it, or use the widget's menu, to choose which ones and in what order.
 */
const WIDGETS = [
    { id: 'now', name: 'Right now', note: 'What the agent is doing, or what is next', html: (d) => heroTile(d) },
    { id: 'mail', name: 'Important mail', note: 'Only what matters from your Gmail', html: (d) => mailWidget(d) },
    { id: 'next', name: 'Up next', note: 'Your to-dos, ticked off right here', html: (d) => nextWidget(d) },
    { id: 'projects', name: 'Projects', note: 'Open any of them in VS Code', html: (d) => projectsWidget(d) },
    { id: 'focus', name: 'Focus', note: 'A timer for one thing at a time', html: (d) => focusTile(d) },
    { id: 'today', name: 'Today', note: 'How much of the day is done', html: (d) => todayTile(d) },
    { id: 'clock', name: 'Clock', note: 'The time, the date, what is left', html: (d) => clockWidget(d) },
    { id: 'breathe', name: 'Breathe', note: 'A calm minute when you need one', html: () => breatheWidget() },
];
const DEFAULT_WIDGETS = ['now', 'mail', 'next', 'projects'];
const widgetNamed = (id) => WIDGETS.find((w) => w.id === id);
const STACK_HANDS_OFF = 45_000;
const HOLD_TO_EDIT = 550;

function stackCards(d) {
    const chosen = (Array.isArray(d.widgets) ? d.widgets : DEFAULT_WIDGETS).filter(widgetNamed);
    return chosen.length ? chosen : ['now'];
}

function mailWidget(d) {
    const count = d.mailCount;
    if (!count?.connected) {
        return `<div class="bt owidget omail"><span class="blabel">Mail</span><b class="otitle">See only what matters in your Gmail</b><span class="spacer"></span><div class="hrow">${bbtn('openmail', 'Connect Gmail', 'solid')}</div></div>`;
    }
    const rows = (d.mailTop || []).slice(0, 3).map((m) => {
        const when = m.when && m.when !== 'over' ? ` · ${m.when}` : '';
        return `<button class="omailrow ${m.urgent ? 'urgent' : ''}" data-key="omail-${m.uid}" data-act="mailtop" data-v="${m.uid}" title="${esc(m.subject)}"><span class="blabel">${esc(m.label)}${esc(when)}</span><b>${esc(m.subject)}</b></button>`;
    }).join('');
    const line = `${count.important} important · ${count.regular} regular`;
    return `<div class="bt owidget omail"><span class="blabel">${esc(line)}</span>${rows ? `<div class="orows">${rows}</div>` : '<b class="otitle">Nothing needs you right now</b>'}<span class="spacer"></span><div class="hrow">${bbtn('openmail', 'All mail', rows ? '' : 'solid')}</div></div>`;
}

function nextWidget(d) {
    const open = d.todos.filter((t) => !t.done);
    if (!open.length) {
        return `<div class="bt owidget onext"><span class="blabel">Up next</span><b class="otitle">Nothing on your list</b><span class="spacer"></span><div class="hrow">${bbtn('addtodo', 'Add a to-do', 'solid')}</div></div>`;
    }
    const rows = open.slice(0, 4).map((t) => `<button class="onextrow" data-key="onext-${esc(t.id)}" data-act="toggle" data-id="${esc(t.id)}" title="Mark it done"><i></i><span>${esc(t.text)}</span></button>`).join('');
    return `<div class="bt owidget onext"><span class="blabel">Up next · ${open.length}</span><div class="orows">${rows}</div></div>`;
}

function projectsWidget(d) {
    if (!d.projects.length) {
        return `<div class="bt owidget oproj"><span class="blabel">Projects</span><b class="otitle">Your projects show here once FreeAgentCoder has worked on them</b></div>`;
    }
    const rows = d.projects.slice(0, 4).map((p, i) => `<button class="oprojrow" data-key="oproj-${i}" data-act="open" data-i="${i}" title="${esc([p.branch, p.note].filter(Boolean).join(' · ') || 'Open in VS Code')}"><b>${esc(p.name)}</b><small>${esc(p.changes ? `${p.changes} not committed` : p.branch || 'Open')}</small></button>`).join('');
    return `<div class="bt owidget oproj"><span class="blabel">Projects</span><div class="orows">${rows}</div></div>`;
}

function clockWidget(d) {
    const now = new Date();
    const left = d.counts.open;
    return `<div class="bt owidget oclock"><span class="blabel">${esc(now.toLocaleDateString([], { weekday: 'long' }))}</span><b class="otime" id="otime">${esc(now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}</b><small>${esc(now.toLocaleDateString([], { day: 'numeric', month: 'long' }))}${left ? ` · ${left} left to do` : ''}</small></div>`;
}

function breatheWidget() {
    return `<div class="bt owidget obreathe"><span class="blabel">Breathe</span><b class="otitle">One calm minute</b><span class="spacer"></span><div class="hrow">${bbtn('breathe', 'Start', 'solid')}</div></div>`;
}

/** One important mail: what it is, when, what it wants, and the way to it. */
function mailCard(m, place, total) {
    const when = m.when && m.when !== 'over' ? ` · ${m.when}` : '';
    return `<div class="bt hero mailhero ${m.urgent ? 'hot' : ''}"><div class="htop"><span class="blabel">${esc(m.label)}${esc(when)}</span>${m.isNew ? '<span class="onew">New</span>' : ''}</div>
        <div class="htitle" title="${esc(m.subject)}">${esc(m.subject)}</div><div class="hmeta"><span>From ${esc(m.from)}${total > 1 ? ` · ${place} of ${total}` : ''}</span></div>${m.point ? `<p class="opoint">${esc(m.point)}</p>` : ''}<span class="spacer"></span>
        <div class="hrow">${bbtn('mailtop', m.hasLogin ? 'Login details' : 'Open it', 'solid', `data-v="${m.uid}"`)}${bbtn('mailgot', 'Got it', '', `data-v="${m.uid}" title="Take it off the stack. It stays in your mail"`)}</div></div>`;
}

/** The one thing Fyx suggests right now, and the way to say not now. */
function hintCard(h) {
    const data = Object.entries(h.data || {}).map(([k, v]) => `data-${k}="${esc(String(v))}"`).join(' ');
    return `<div class="bt owidget ohint"><span class="blabel">A thought</span><b class="otitle">${esc(h.text)}</b><span class="spacer"></span><div class="hrow">${bbtn(h.act, h.label, 'solid', data)}${bbtn('hintskip', 'Not now', '', `data-v="${esc(h.id)}"`)}</div></div>`;
}

/** The cards, in the order Fyx decided. While the person is going through them, the order holds still under their hand. */
function deckIds(d) {
    const hint = d.decision?.hint;
    const fresh = (d.decision?.order?.length ? d.decision.order : stackCards(d)).filter((id) => id !== 'hint' || (hint && !(state.focus && hint.act === 'focus')));
    if (state.deckHeld && Date.now() - (state.stackTouched || 0) < STACK_HANDS_OFF) {
        const kept = state.deckHeld.filter((id) => fresh.includes(id));
        return [...kept, ...fresh.filter((id) => !kept.includes(id))];
    }
    state.deckHeld = fresh;
    return fresh;
}

function deckName(id, d) {
    if (id.startsWith('mail:')) {
        return d.mailCards?.find((m) => `mail:${m.uid}` === id)?.subject || 'Mail';
    }
    return id === 'hint' ? 'A thought' : widgetNamed(id)?.name || id;
}

function deckCard(id, d) {
    if (id.startsWith('mail:')) {
        const mails = d.mailCards || [];
        const at = mails.findIndex((m) => `mail:${m.uid}` === id);
        return at < 0 ? '' : mailCard(mails[at], at + 1, mails.length);
    }
    return id === 'hint' ? hintCard(d.decision.hint) : widgetNamed(id)?.html(d) || '';
}

/** The stack as it stands. Everything about where a card sits is in what is drawn, and the CSS moves it there. */
function stackHtml(d) {
    const ids = deckIds(d);
    const top = Math.max(0, ids.indexOf(state.stackTop));
    const n = ids.length;
    const cards = ids.map((id, i) => {
        const ahead = (i - top + n) % n;
        // The one before this has gone up, ready to come back down.
        const place = n > 2 && ahead === n - 1 ? -1 : ahead;
        return `<div class="ocard" data-key="card-${esc(id)}" data-card="${esc(id)}" data-d="${place}" ${place === 0 ? '' : 'inert'}>${deckCard(id, d)}</div>`;
    }).join('');
    const dots = n > 1
        ? `<div class="odots">${ids.map((id, i) => `<button class="odot ${i === top ? 'on' : ''}" data-key="dot-${esc(id)}" data-act="stackto" data-v="${esc(id)}" title="${esc(deckName(id, d))}" aria-label="${esc(deckName(id, d))}"></button>`).join('')}</div>`
        : '';
    return `<div class="ostack ${n > 1 ? 'many' : ''}" id="ostack" data-stack>${cards}${dots}</div>`;
}

/** Choosing the widgets. */
function editView(d) {
    const ids = stackCards(d);
    const rows = ids.map((id) => {
        const w = widgetNamed(id);
        return `<div class="orow" data-key="row-${id}" data-row="${id}"><button class="oround minus" data-act="wremove" data-v="${id}" title="Remove ${esc(w.name)}" aria-label="Remove ${esc(w.name)}" ${ids.length === 1 ? 'disabled' : ''}></button>
            <span class="oname"><b>${esc(w.name)}</b><small>${esc(w.note)}</small></span>
            <button class="ogrip" data-grip="${id}" title="Drag to put it in order" aria-label="Move ${esc(w.name)}"><i></i><i></i><i></i></button></div>`;
    }).join('');
    const more = WIDGETS.filter((w) => !ids.includes(w.id)).map((w) => `<button class="orow add" data-key="add-${w.id}" data-act="wadd" data-v="${w.id}"><span class="oround plus"></span><span class="oname"><b>${esc(w.name)}</b><small>${esc(w.note)}</small></span></button>`).join('');
    return `<div class="oedit"><div class="otop"><h2>Your widgets</h2>${bbtn('wdone', 'Done', 'solid')}</div>
        <p class="said">Scroll or swipe the stack to go through them. What needs you comes to the top by itself.</p>
        <div class="olist" id="olist">${rows}</div>
        ${more ? `<div class="mhead">Add a widget</div><div class="olist">${more}</div>` : ''}</div>`;
}

async function saveWidgetChoice(ids) {
    state.data.widgets = ids;
    await window.fyx.saveWidgets(ids);
    return render();
}

/** Goes to the next card, or back. */
function stackStep(by, d = state.data) {
    const ids = deckIds(d);
    if (ids.length < 2) {
        return;
    }
    const at = Math.max(0, ids.indexOf(state.stackTop));
    state.stackTop = ids[(at + by + ids.length) % ids.length];
    state.stackTouched = Date.now();
    void render();
}

/**
 * What Fyx decided matters most comes to the top, unless the person was just going through the stack, or is in a call: a
 * card never moves from under a hand.
 */
function stackRaise(d) {
    const top = d.decision?.top;
    if (!top || d.decision.quiet || top === state.stackDecided || Date.now() - (state.stackTouched || 0) <= STACK_HANDS_OFF) {
        return;
    }
    state.stackDecided = top;
    state.stackTop = top;
}

// ---- Going through it, by wheel or by hand ----
(() => {
    let wheel = 0;
    let wheelUntil = 0;
    let hold = null;

    document.addEventListener('wheel', (e) => {
        if (!e.target.closest?.('#ostack')) {
            return;
        }
        e.preventDefault();
        const now = Date.now();
        wheel += e.deltaY;
        if (now < wheelUntil) {
            wheel = 0;
        } else if (Math.abs(wheel) >= 40) {
            stackStep(Math.sign(wheel));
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
        const stack = e.target.closest?.('#ostack');
        if (!stack || e.button !== 0 || e.target.closest('.odots')) {
            return;
        }
        const started = { y: e.clientY, at: Date.now(), id: e.pointerId, moved: false };
        const held = setTimeout(() => {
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
        const up = (ev) => {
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
            if (Math.abs(dy) > 44 || Math.abs(speed) > 0.5) {
                stackStep(dy < 0 ? 1 : -1);
            }
            // What was under the finger when it let go is not pressed.
            const swallow = (click) => {
                click.stopPropagation();
                click.preventDefault();
            };
            window.addEventListener('click', swallow, { capture: true, once: true });
            setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 60);
            void ev;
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

    // The clock keeps time without drawing anything else.
    setInterval(() => {
        const shown = document.getElementById('otime');
        if (shown) {
            shown.textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        }
    }, 15_000);
})();
