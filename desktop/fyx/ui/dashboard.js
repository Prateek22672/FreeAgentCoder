'use strict';

/**
 * The Fyx dashboard window (13 Dec 2026): everything Fyx knows and does, in one place, with the controls beside it.
 * It only reads what Fyx already keeps (today, settings, the jobs log) and presses the same named actions the cards use,
 * so nothing here is a copy of a setting: a switch shows what is saved and saves it back. No page here makes anything up;
 * where Fyx has nothing to show, it says so.
 */
(() => {
    const fyx = window.fyx;
    const $ = (s, r = document) => r.querySelector(s);
    const $$ = (s, r = document) => [...r.querySelectorAll(s)];
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

    let T = {};
    let S = {};
    let R = { on: true, shortcuts: [], learned: { requests: 0, since: 0 } };
    let D = { jobs: [], setupDone: true, health: [] };
    /** The computer's numbers and problems (the Computer page asks for them while it is open). */
    let P = { ready: false, issues: [] };
    let page = 'home';
    let filter = 'all';
    let obAt = 0;
    let obPick = {};
    let obTouched = new Set();
    let loaded = false;

    const CIRC = 2 * Math.PI * 52;
    const nameKeys = { fullname: 'Full name', full_name: 'Full name' };

    // ---- small helpers ----------------------------------------------------------------------------------------------

    const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase();
    const dayStart = (ms) => new Date(new Date(ms).setHours(0, 0, 0, 0)).getTime();
    const when = (ms) => {
        const now = Date.now();
        const diff = now - ms;
        if (diff < 90_000) {
            return 'just now';
        }
        if (diff < 3_600_000) {
            return `${Math.round(diff / 60_000)} min ago`;
        }
        return dayStart(ms) === dayStart(now) ? clock(ms) : new Date(ms).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
    };
    /** When a to-do is due, in words that read right for the past and the future. */
    const due = (ms) => {
        const now = Date.now();
        if (ms < now - 60_000) {
            return `overdue since ${when(ms)}`;
        }
        const days = Math.round((dayStart(ms) - dayStart(now)) / 86_400_000);
        const time = new Date(ms).getHours() || new Date(ms).getMinutes() ? ` at ${clock(ms)}` : '';
        return `due ${days <= 0 ? 'today' : days === 1 ? 'tomorrow' : new Date(ms).toLocaleDateString([], { weekday: 'long' })}${time}`;
    };
    const cap = (s) => String(s || '').replace(/^./, (c) => c.toUpperCase());
    const keys = () => ({ bar: S.shortcuts?.bar || 'Ctrl+Space', show: S.shortcuts?.show || 'Ctrl+Alt+S' });
    const ico = (id) => `<svg class="ic"><use href="#i-${id}"/></svg>`;

    let toastTimer;
    function toast(text) {
        const el = $('#toast');
        el.textContent = text;
        el.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => (el.hidden = true), 2600);
    }

    /** Sizes that come from numbers are set here, because the page's policy allows no inline style. */
    function sized(root = document) {
        $$('[data-h]', root).forEach((e) => (e.style.height = `${e.dataset.h}px`));
        $$('[data-w]', root).forEach((e) => (e.style.width = `${e.dataset.w}%`));
    }

    const toggles = (patch) => fyx.saveToggles({ showOnOpen: S.showOnOpen, startAtLogin: S.startAtLogin, wakeWord: S.wakeWord, widget: S.widget, talk: S.talk, ...patch });
    const tog = (key, on, label, small) => `<div class="setting"><div class="t"><b>${esc(label)}</b>${small ? `<small>${esc(small)}</small>` : ''}</div><button class="tog${on ? ' on' : ''}" role="switch" aria-checked="${on ? 'true' : 'false'}" aria-label="${esc(label)}" data-tog="${key}"></button></div>`;
    // What Fyx calls the person (lib/callme.js, 12 Dec 2026): their name, a popular word, or their own.
    const CALLS = [['name', ''], ['boss', 'Boss'], ['sir', 'Sir'], ['maam', 'Ma’am'], ['chief', 'Chief'], ['captain', 'Captain'], ['dude', 'Dude'], ['bro', 'Bro'], ['buddy', 'Buddy'], ['dear', 'Dear'], ['agent', 'Agent'], ['custom', 'Custom…']];
    const realName = () => String(S.myName || S.name || '').trim().split(/\s+/)[0] || 'My name';
    const callChips = (pick, custom) => `<div class="calls" data-calls>${CALLS.map(([id, word]) => `<button class="opt call${pick === id ? ' on' : ''}" data-call="${id}">${esc(id === 'name' ? realName() : word)}</button>`).join('')}</div><input class="callinput${pick === 'custom' ? '' : ' off'}" id="callcustom" type="text" maxlength="20" placeholder="What should I call you?" value="${esc(custom || '')}" autocomplete="off" spellcheck="false">`;
    const seg = (key, value, options) => `<div class="seg" data-seg="${key}">${options.map(([v, label]) => `<button data-v="${v}" class="${String(value) === v ? 'on' : ''}">${esc(label)}</button>`).join('')}</div>`;
    const setting = (label, small, control) => `<div class="setting"><div class="t"><b>${esc(label)}</b>${small ? `<small>${esc(small)}</small>` : ''}</div>${control}</div>`;

    // ---- data -------------------------------------------------------------------------------------------------------

    let lastSig = '';

    /** A box the person is typing in: the page is not drawn over it (the 5-second refresh used to wipe what they typed). */
    const typing = () => !!document.activeElement && document.activeElement.matches('input, textarea, select') && !!document.activeElement.closest('#main');
    let drawLater = false;
    document.addEventListener('focusout', () => setTimeout(() => {
        if (drawLater && !typing()) {
            drawLater = false;
            void load(true);
        }
    }, 0));

    async function load(force = false) {
        const [t, s, d, r, ms] = await Promise.all([fyx.today(), fyx.settings(), fyx.dashData(), fyx.routine ? fyx.routine('list').catch(() => null) : null, fyx.missions ? fyx.missions().catch(() => null) : null]);
        R = r || R;
        M = ms || M;
        // Nothing changed since the last look: nothing is drawn again (an open section stays open).
        const sig = JSON.stringify([t, s, d, r, ms]);
        if (!force && loaded && sig === lastSig) {
            return;
        }
        if (loaded && typing()) {
            drawLater = true;
            return;
        }
        lastSig = sig;
        T = t || {};
        S = s || {};
        D = d || D;
        const first = !loaded;
        loaded = true;
        theme();
        if (first) {
            document.body.classList.toggle('mac', !!S.isMac);
            if (D.setupDone === false) {
                obAt = 0;
                openOb();
            }
        }
        draw();
    }

    function theme() {
        const mode = S.appearance || T.appearance || 'auto';
        const dark = mode === 'dark' || (mode === 'auto' && !!T.systemDark);
        document.documentElement.dataset.theme = dark ? 'dark' : 'light';
        $('#moon-i').innerHTML = dark ? '&#9788;' : '&#9790;';
    }

    // ---- what Fyx is doing ------------------------------------------------------------------------------------------

    const agent = () => T.agentNow?.status || null;
    const working = () => agent()?.state === 'working';
    const waitingOk = () => agent()?.state === 'waiting' && agent()?.approval;

    function heroText() {
        const st = agent();
        if (st?.state === 'working') {
            return { busy: true, title: 'Working on it', line: st.task };
        }
        if (waitingOk()) {
            return { busy: false, title: 'Waiting for your OK', line: st.approval?.label || st.task };
        }
        if (st && st.task) {
            return { busy: false, title: st.state === 'done' ? 'Just finished' : 'Stopped', line: st.task };
        }
        return { busy: false, title: 'Fyx is ready', line: T.agentNow?.connected ? 'FreeAgentCoder is connected' : T.summary || 'Ask for something, or press ' + keys().bar };
    }

    function ringState() {
        const st = agent();
        if (st?.state === 'working') {
            const plan = st.plan;
            const pct = plan?.total ? Math.min(1, plan.done / plan.total) : 0.3;
            return { pct, line: st.task, started: st.startedAt, hint: plan?.total ? `Step ${Math.min(plan.done + 1, plan.total)} of ${plan.total}` : '' };
        }
        return { pct: 0, line: 'nothing running', started: 0, hint: `Press ${keys().bar} and tell Fyx what to do.` };
    }

    // ---- the dashboard page -----------------------------------------------------------------------------------------

    function needsItems() {
        const items = [];
        // An agent task waiting for a press comes first: the same buttons as the card in the corner.
        const waitingTask = M.list.find((m) => m.state === 'waiting' && m.ask);
        if (waitingTask) {
            items.push({ kind: 'agent', icon: 'bolt', title: waitingTask.ask.job || waitingTask.title, small: waitingTask.ask.line, m: waitingTask });
        }
        const st = agent();
        if (waitingOk()) {
            items.push({ kind: 'ask', icon: 'bolt', title: st.approval?.label || 'It needs your OK to go on', small: st.task || 'FreeAgentCoder', key: T.agentNow?.key, rest: !st.approval?.dangerous });
        }
        // A problem with the computer that has lasted: Fix it asks Fyx, which shows what it would do and waits for the yes.
        for (const i of D.health || []) {
            items.push({ kind: 'pc', icon: 'sys', title: i.title, small: i.cause || i.line, issue: i });
        }
        const jobUids = new Set();
        for (const j of D.jobs.filter((x) => x.state === 'ready')) {
            jobUids.add(j.uid);
            items.push({ kind: 'job', icon: j.kind === 'reply' ? 'mail' : 'clock', title: j.title, small: j.kind === 'reply' ? 'a starting draft to edit' : j.at ? `ready for ${clock(j.at)}` : 'ready', job: j });
        }
        for (const m of (T.mailTop || []).filter((x) => x.important && x.unread && !jobUids.has(x.uid)).slice(0, 2)) {
            items.push({ kind: 'mail', icon: 'mail', title: m.from || 'Mail', small: m.subject || '', uid: m.uid });
        }
        for (const t of (T.todos || []).filter((x) => !x.done).slice(0, 4)) {
            items.push({ kind: 'todo', icon: 'todo', title: t.text, small: t.dueAt ? due(t.dueAt) : t.pinned ? 'next up' : 'to do', todo: t });
        }
        return items;
    }

    function drawHome() {
        $('#h-greet').textContent = T.greeting || 'Hello';
        const open = T.counts?.open ?? 0;
        const mailN = T.mailCount?.connected ? T.mailCount.important : 0;
        $('#meter').innerHTML = `<div>To do<i class="m-black">${open}</i></div><div>Mail<i class="m-pop">${T.mailCount?.connected ? mailN : '–'}</i></div><div>Fyx did today<i class="m-hatch">${T.fyxDid ?? 0}</i></div><div>Done<i class="m-out">${T.counts?.doneToday ?? 0}</i></div>`;
        const w = T.week || { total: 0, streak: 0 };
        $('#nums').innerHTML = `<div><b>${w.total}</b><span>Done this week</span></div><div><b>${w.streak}</b><span>Day streak</span></div><div><b>${T.fyxDid ?? 0}</b><span>Fyx did today</span></div>`;

        const h = heroText();
        const hero = $('#c-hero');
        hero.classList.toggle('busy', h.busy);
        hero.innerHTML = `<div class="orbwrap"><div class="orb"></div></div><div class="meta"><div><b>${esc(h.title)}</b><small>${esc(h.line || '')}</small></div><button class="chipbtn" data-act="bar">Ask Fyx</button></div>`;

        const days = (w.days || []);
        const best = Math.max(1, w.best || 0);
        $('#c-week').innerHTML = `<h3>This week <button class="arrow" data-act="today" aria-label="Open today's card">&#8599;</button></h3>
            <div class="weekhead"><span class="big-num">${w.total}</span> <span class="sub">to-dos<br>you finished</span></div>
            <div class="bars7">${w.best ? `<em>best ${w.best}</em>` : ''}${days.map((d) => `<div><i class="${d.today ? 'pop' : d.done ? '' : 'hat'}" data-h="${Math.max(6, Math.round((d.done / best) * 92))}"></i>${esc(String(d.day).slice(0, 1))}</div>`).join('')}</div>`;

        const r = ringState();
        $('#c-task').innerHTML = `<h3>Right now <button class="arrow" data-act="bar" aria-label="Ask Fyx">&#8599;</button></h3>
            <div class="ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" fill="none" stroke="var(--card-2)" stroke-width="12"/>${r.pct > 0 ? `<circle cx="60" cy="60" r="52" fill="none" stroke="var(--pop)" stroke-width="12" stroke-linecap="round" stroke-dasharray="${(r.pct * CIRC).toFixed(1)} 400"/>` : ''}</svg><div class="c"><span><span id="ring-t">${r.started ? '' : '&ndash;'}</span><small>${esc(r.line)}</small></span></div></div>
            <div class="hint">${esc(r.hint)}</div>`;
        ringTick();

        const items = needsItems();
        const shown = items.slice(0, 6);
        $('#c-needs').innerHTML = `<h3>Needs you <b>${items.length}</b></h3><div class="tasks">${shown.length ? shown.map(taskRow).join('') : '<div class="empty">Nothing needs you right now.</div>'}</div>`;

        const mine = T.mine || { details: [], docs: 0, answers: 0 };
        $('#c-mine').innerHTML = `<details class="acc" open><summary>My details</summary><div class="in">${mine.details.length ? mine.details.slice(0, 5).map((d) => `<span><b>${esc(cap(nameKeys[d] || d))}</b> saved</span>`).join('') + (mine.details.length > 5 ? `<span>and ${mine.details.length - 5} more</span>` : '') : '<span>Nothing saved yet. Fill a form with Fyx and it remembers what you type.</span>'}</div></details>
            <details class="acc"><summary>Documents</summary><div class="in"><span>${mine.docs ? `<b>${mine.docs}</b> saved on this computer` : 'None saved yet.'}</span></div></details>
            <details class="acc"><summary>What Fyx may see</summary><div class="in"><span>Screen: only when you press ${esc(keys().show)}</span><span>Mic: ${S.wakeWord ? 'only when you press it, and for the wake word on this computer' : 'only when you press it'}</span><span>Mail: ${S.mailUser ? 'connected, read on this computer' : 'not connected'}</span></div></details>`;

        drawDays();
        $('#askchip-t').textContent = `Ask Fyx anything, or press ${keys().bar}`;
        $('#ping').hidden = !(items.length && (waitingOk() || D.jobs.some((j) => j.state === 'ready') || (D.health || []).length));
        sized($('#p-home'));
    }

    function taskRow(it) {
        if (it.kind === 'agent') {
            return `<div class="task off ask"><div class="ti">${ico(it.icon)}</div><div class="tt"><b>${esc(it.title)}</b><small>${esc(it.small)}</small></div><div class="btns">${(it.m.ask.buttons || []).filter((b) => ASK_BTN[b]).map((b) => `<button class="mini ${ASK_BTN[b][1] ? 'no' : 'ok'}" data-ag="${b}" data-id="${esc(it.m.id)}">${ASK_BTN[b][0]}</button>`).join('')}</div></div>`;
        }
        if (it.kind === 'ask') {
            return `<div class="task off ask"><div class="ti">${ico(it.icon)}</div><div class="tt"><b>${esc(it.title)}</b><small>${esc(it.small)}</small></div><div class="btns"><button class="mini ok" data-act="allow" data-key="${esc(it.key)}">Allow</button>${it.rest ? `<button class="mini no" data-act="allow-rest" data-key="${esc(it.key)}">Allow the rest</button>` : ''}<button class="mini no" data-act="deny" data-key="${esc(it.key)}">Deny</button></div></div>`;
        }
        if (it.kind === 'pc') {
            return `<div class="task off ask"><div class="ti">${ico(it.icon)}</div><div class="tt"><b>${esc(it.title)}</b><small>${esc(it.small)}</small></div><div class="btns">${it.issue.fix ? `<button class="mini ok" data-pc="fix" data-id="${esc(it.issue.id)}">Fix it</button>` : ''}<button class="mini no" data-pc="no" data-id="${esc(it.issue.id)}">Not now</button></div></div>`;
        }
        if (it.kind === 'job') {
            const act = it.job.kind === 'reply' ? 'draft' : 'open';
            return `<div class="task off ask"><div class="ti">${ico(it.icon)}</div><div class="tt"><b>${esc(it.title)}</b><small>${esc(it.small)}</small></div><div class="btns"><button class="mini ok" data-job="${act}" data-id="${esc(it.job.id)}">${it.job.kind === 'reply' ? 'Review' : 'Open'}</button><button class="mini no" data-job="dismiss" data-id="${esc(it.job.id)}">Got it</button></div></div>`;
        }
        if (it.kind === 'mail') {
            return `<div class="task off"><div class="ti">${ico(it.icon)}</div><div class="tt"><b>${esc(it.title)}</b><small>${esc(it.small)}</small></div><button class="check no" data-mail="${esc(it.uid)}" aria-label="Open this mail">&#8250;</button></div>`;
        }
        return `<div class="task off"><div class="ti">${ico(it.icon)}</div><div class="tt"><b>${esc(it.title)}</b><small>${esc(it.small)}</small></div><button class="check no" data-todo="${esc(it.todo.id)}" aria-label="Mark done"></button></div>`;
    }

    function drawDays() {
        const today = dayStart(Date.now());
        const cols = Array.from({ length: 6 }, (_, i) => ({ at: today + i * 86_400_000, list: [] }));
        const put = (at, ev) => {
            const col = cols.find((c) => at >= c.at && at < c.at + 86_400_000) || (at < today ? cols[0] : null);
            if (col && col.list.length < 3) {
                col.list.push(ev);
            }
        };
        for (const t of (T.todos || []).filter((x) => !x.done && x.dueAt)) {
            put(t.dueAt, { cls: t.agent === 'working' ? 'pp' : 'wh', title: t.text, small: dayStart(t.dueAt) < today ? 'late' : t.allDay ? 'all day' : clock(t.dueAt) });
        }
        for (const j of D.jobs.filter((x) => x.kind === 'prep' && x.at && x.at > Date.now() && x.state !== 'dismissed' && x.state !== 'undone')) {
            put(j.at, { cls: 'dk', title: j.title, small: clock(j.at) });
        }
        const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        const none = cols.every((c) => !c.list.length);
        $('#c-days').innerHTML = `<div class="calhead"><span>Today</span><b>Coming up</b><span>6 days</span></div>
            <div class="days">${cols.map((c, i) => `<div class="day${i === 0 ? ' today' : ''}"><div class="hd">${names[new Date(c.at).getDay()]}<b>${new Date(c.at).getDate()}</b></div>${c.list.map((e) => `<div class="ev ${e.cls}"><b>${esc(e.title)}</b><small>${esc(e.small)}</small></div>`).join('')}</div>`).join('')}</div>${none ? '<div class="hint">Nothing is due in the next 6 days.</div>' : ''}`;
    }

    function ringTick() {
        const el = $('#ring-t');
        const st = agent();
        if (!el || !st || st.state !== 'working' || !st.startedAt) {
            return;
        }
        const s = Math.max(0, Math.floor((Date.now() - st.startedAt) / 1000));
        el.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    }

    // ---- work -------------------------------------------------------------------------------------------------------

    const AREAS = [
        ['form', 'Forms and your details', 'fill what is in front of you, and keep what you type'],
        ['file', 'Files and documents', 'find, move, zip, tidy'],
        ['web', 'Websites and browser work', 'look things up, compare, collect'],
        ['data', 'Copied text and data', 'clean up, convert, reshape'],
        ['code', 'Your projects and apps', 'start, run and hand work to FreeAgentCoder'],
        ['sys', 'Spreadsheets and lists', 'sort, total and tidy tables'],
        ['clock', 'Your day and routines', 'reminders, focus, what is on today'],
        ['life', 'Life admin', 'dates to keep, bills, forms and mail'],
    ];

    function workItems() {
        const items = [];
        // Agent tasks, with their counts; Open goes to the Agents page.
        for (const m of M.list.slice(0, 6)) {
            const c = m.counts || {};
            const state = { finding: 'run', running: 'run', waiting: 'need', paused: 'need', done: 'done' }[m.state] || 'fail';
            items.push({ id: m.id, area: 'Agent', icon: 'bolt', title: m.title, sub: `applied to ${c.sent || 0} of ${c.picked || 0}, found ${c.found || 0}`, state, pct: c.picked ? Math.round(((c.done || 0) / c.picked) * 100) : 0, mission: m });
        }
        const st = agent();
        if (st?.task) {
            const state = { working: 'run', waiting: 'need', done: 'done' }[st.state] || 'fail';
            items.push({ id: 'agent', area: 'Coding', icon: 'code', title: st.task, sub: [st.project || 'FreeAgentCoder', st.plan?.total ? `step ${Math.min(st.plan.done + 1, st.plan.total)} of ${st.plan.total}` : ''].filter(Boolean).join(', '), state, pct: st.plan?.total ? Math.round((st.plan.done / st.plan.total) * 100) : state === 'done' ? 100 : 0, key: T.agentNow?.key, ask: state === 'need' });
        }
        for (const j of D.jobs) {
            if (['dismissed', 'undone'].includes(j.state)) {
                continue;
            }
            const area = { reply: 'Mail', prep: 'Event', date: 'Reminder' }[j.kind] || 'Fyx';
            const sub = j.kind === 'reply' ? (j.state === 'ready' ? 'a starting draft for you to edit' : 'draft opened') : j.kind === 'prep' ? (j.at ? `got ready for ${when(j.at)}` : 'got ready') : 'put on your list with its reminder';
            items.push({ id: j.id, area, icon: j.kind === 'reply' ? 'mail' : j.kind === 'prep' ? 'clock' : 'todo', title: j.title, sub: `${sub}, ${when(j.made)}`, state: j.state === 'ready' ? 'need' : 'done', job: j });
        }
        for (const t of (T.todos || []).filter((x) => x.agent && x.sentAt)) {
            if (items.some((i) => i.title.toLowerCase() === String(t.text).toLowerCase())) {
                continue;
            }
            items.push({ id: `t:${t.id}`, area: 'Coding', icon: 'code', title: t.text, sub: 'handed to FreeAgentCoder', state: { working: 'run', done: 'done' }[t.agent] || 'fail', pct: t.agent === 'done' ? 100 : 0 });
        }
        return items;
    }

    const CHIP = { run: ['Running', 'run'], need: ['Needs you', 'need'], done: ['Done', 'done'], fail: ['Stopped', 'fail'] };

    // ---- routines and shortcuts (lib/routines.js) -----------------------------------------------------------------
    // What Fyx learned and from what, in plain words, with the switch, each shortcut's Run and Remove, and Forget.
    const routineItem = (l) => String(l || '').replace(/^(open|launch|start|play|go to|show)\s+/i, '').replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\bVs Code\b/, 'VS Code').replace(/\bYoutube\b/, 'YouTube');
    // To the quarter hour, as the widget says it (lib/routines.js clockOf): "around 9 AM", not "around 9:05 AM".
    const minuteClock = (m) => { const q = Math.round(m / 15) * 15; const h = Math.floor(q / 60) % 24; const mm = q % 60; return `${h % 12 || 12}${mm ? ':' + String(mm).padStart(2, '0') : ''} ${h < 12 ? 'AM' : 'PM'}`; };

    function drawRoutines() {
        const box = $('#w-routines');
        if (!box) {
            return;
        }
        const L = R.learned || { requests: 0, since: 0 };
        const list = (R.shortcuts || []).length
            ? R.shortcuts.map((s) => `<div class="row"><div class="t"><b>${esc(s.name)}</b><small>${esc(s.labels.map(routineItem).join(' · '))}, offered ${s.weekdays ? 'weekdays' : 'daily'} around ${esc(minuteClock(s.minute))}. Say “${esc(s.name.toLowerCase())}” to run it.</small></div><button class="btn sm" data-rt="run" data-id="${esc(s.id)}">Run</button><button class="btn sm ghost" data-rt="remove" data-id="${esc(s.id)}">Remove</button></div>`).join('')
            : '<div class="empty">No shortcuts yet. When you ask me for the same things together on a few days, I offer to make them one, once, on your widget.</div>';
        const learned = L.requests
            ? `I hold ${L.requests} request${L.requests === 1 ? '' : 's'} you made to me since ${esc(new Date(L.since).toLocaleDateString([], { day: 'numeric', month: 'short' }))}.`
            : 'Nothing learned yet.';
        box.innerHTML = `<h2 class="sec">Routines and shortcuts</h2>
            <p class="note">I learn only from what you ask me to open or play: apps, sites, folders, timers and music. Never your screen, your mail or what you type elsewhere. It stays on this computer for 4 weeks. A shortcut can only open and play things; it can never send, delete, buy or submit anything.</p>` +
            tog('learnRoutines', R.on !== false && S.learnRoutines !== false, 'Learn my routines', 'off: I stop noticing and stop offering') +
            list +
            `<div class="foot-row"><small class="note">${learned}</small>${L.requests ? '<button class="btn sm ghost" data-rt="forget">Forget what you learned</button>' : ''}</div>`;
    }

    function drawWork() {
        drawRoutines();
        const all = workItems();
        const list = all.filter((i) => filter === 'all' || i.state === filter);
        const lead = [...all].sort((a, b) => ['run', 'need', 'fail', 'done'].indexOf(a.state) - ['run', 'need', 'fail', 'done'].indexOf(b.state)).slice(0, 3);
        const tint = { run: 'p-y', need: 'p-b', done: 'p-g', fail: 'p-r' };
        $('#w-cards').innerHTML = lead.length
            ? lead.map((i) => `<div class="pastel ${tint[i.state]}"><span class="tag">${esc(i.area)}</span><h4>${esc(i.title)}</h4><small>${esc(i.sub)}</small><div class="prog"><i data-w="${i.pct || (i.state === 'done' ? 100 : 0)}"></i></div><span class="tag">${CHIP[i.state][0]}</span></div>`).join('')
            : `<div class="pastel p-y"><span class="tag">Fyx</span><h4>Nothing running yet</h4><small>Press ${esc(keys().bar)} and say what you want done.</small><div class="prog"><i data-w="0"></i></div></div>`;
        $('#w-list').innerHTML = list.length
            ? list.slice(0, 14).map((i) => `<div class="row"><div class="ico">${ico(i.icon)}</div><div class="t"><b>${esc(i.title)}</b><small>${esc(i.area)}, ${esc(i.sub)}</small></div><span class="chip ${CHIP[i.state][1]}">${CHIP[i.state][0]}</span>${rowAction(i)}</div>`).join('')
            : `<div class="empty">${all.length ? 'Nothing in this group.' : 'Nothing yet. What Fyx does for you, and what you hand to FreeAgentCoder, is listed here.'}</div>`;
        $('#w-can').innerHTML = AREAS.map(([icon, title, small]) => `<div class="row"><div class="ico">${ico(icon)}</div><div class="t"><b>${esc(title)}</b><small>${esc(small)}</small></div></div>`).join('');
        $$('#filters [data-f]').forEach((b) => b.classList.toggle('on', b.dataset.f === filter));
        sized($('#p-work'));
    }

    function rowAction(i) {
        if (i.mission) {
            return '<button class="btn sm" data-p="agents">Open</button>';
        }
        if (i.job?.state === 'ready') {
            return `<button class="btn sm" data-job="${i.job.kind === 'reply' ? 'draft' : 'open'}" data-id="${esc(i.job.id)}">${i.job.kind === 'reply' ? 'Review' : 'Open'}</button>`;
        }
        if (i.job && i.job.kind === 'date' && i.job.todoId) {
            return `<button class="btn sm ghost" data-job="undo" data-id="${esc(i.job.id)}">Undo</button>`;
        }
        if (i.ask) {
            return `<button class="btn sm" data-act="allow" data-key="${esc(i.key)}">Allow</button>`;
        }
        return '';
    }

    // ---- my details -------------------------------------------------------------------------------------------------

    function drawVault() {
        const mine = T.mine || { details: [], docs: 0, answers: 0 };
        $('#v-fields').innerHTML = mine.details.length
            ? mine.details.map((d) => `<div class="field"><span class="dot"><i></i></span><div class="t"><small>Saved</small><b>${esc(cap(nameKeys[d] || d))}</b></div><span class="chip done">on this computer</span></div>`).join('')
            : '<div class="empty">Nothing saved yet. The first form you fill with Fyx teaches it what to keep.</div>';
        $('#v-docs').innerHTML = `<span class="tag">Documents</span><h4>${mine.docs ? `${mine.docs} saved` : 'None saved yet'}</h4><small>Resumes and papers Fyx can attach to a form when you ask.</small>`;
        $('#v-answers').innerHTML = `<span class="tag">Answers</span><h4>${mine.answers ? `${mine.answers} remembered` : 'None remembered yet'}</h4><small>Things a form asked once, kept for next time.</small>`;
        $('#v-set').innerHTML = tog('formWatch', S.formWatch !== false, 'Offer to fill forms in front of me', 'a small button appears on a form; nothing is sent') + tog('captureHide', S.captureHide !== false, 'Keep Fyx out of screen sharing', 'also hides this window from recordings');
    }

    // ---- computer ---------------------------------------------------------------------------------------------------
    // The processor, memory and drive, and what has lasted long enough to be a problem (lib/health.js reads them every ten seconds).

    const gb = (bytes) => `${(bytes / 1024 ** 3).toFixed(bytes >= 100 * 1024 ** 3 ? 0 : 1)} GB`;
    const mb = (bytes) => `${Math.round(bytes / 1024 ** 2)} MB`;
    const tone = (v, warn, bad) => (v >= bad ? 'bad' : v >= warn ? 'warn' : 'ok');

    async function loadPc() {
        try {
            P = (await fyx.health()) || P;
        } catch {
            // The last look stays on the page.
        }
        drawPc();
    }

    const gauge = (label, pct, small, tn, run) => `<div class="gauge ${tn}"><div class="gl"><b>${esc(label)}</b><span>${pct}%</span></div><div class="gbar"><i data-w="${Math.max(2, Math.min(100, pct))}"></i></div><div class="gs"><small>${esc(small)}</small>${run ? `<div class="spark" aria-hidden="true">${run.slice(-24).map((v) => `<i data-h="${Math.max(3, Math.round(v * 0.3))}"></i>`).join('')}</div>` : ''}</div></div>`;

    function drawPc() {
        const about = `<h2 class="sec">What Fyx watches</h2>` +
            `<p class="note">Every ten seconds Fyx reads how busy the processor is, how much memory is free, how much room the drive has and how long since a restart. It keeps only the last few minutes, sends nothing anywhere, and speaks up only when something has lasted (at most twice a day). It never changes anything by itself: <b>Fix it</b> shows you what it would do and waits for your yes.</p>` +
            tog('healthWatch', S.healthWatch !== false, 'Watch my computer for problems', 'off, Fyx stops reading these numbers');
        $('#pc-about').innerHTML = about;
        if (P.off) {
            $('#pc-now').innerHTML = `<h2 class="sec">Right now</h2><div class="empty">Watching is off. Turn it on below and Fyx looks again.</div>`;
            $('#pc-needs').innerHTML = `<h2 class="sec">Needs attention</h2><div class="empty">Nothing is being watched.</div>`;
            return;
        }
        if (!P.ready) {
            $('#pc-now').innerHTML = `<h2 class="sec">Right now</h2><div class="empty">Taking the first look…</div>`;
            $('#pc-needs').innerHTML = `<h2 class="sec">Needs attention</h2><div class="empty">One moment.</div>`;
            return;
        }
        const cpuSay = P.cpu < 50 ? 'Plenty of room' : P.cpu < 80 ? 'Busy' : 'Working very hard';
        const up = P.uptimeDays ? `${P.uptimeDays} day${P.uptimeDays === 1 ? '' : 's'} ${P.uptimeHours} h` : `${P.uptimeHours} h`;
        $('#pc-now').innerHTML = `<h2 class="sec">Right now</h2>` +
            gauge('Processor', P.cpu, cpuSay, tone(P.cpu, 80, 92), P.spark?.cpu) +
            gauge('Memory', P.ram.used, `${gb(P.ram.free)} free of ${gb(P.ram.total)}`, tone(P.ram.used, 88, 94), P.spark?.ram) +
            (P.disk ? gauge(`Drive ${P.disk.drive}`, P.disk.used, `${gb(P.disk.free)} free of ${gb(P.disk.total)}`, tone(P.disk.used, 90, 95)) : '') +
            `<div class="pcrow"><span><b>Since the last restart</b><small>${esc(up)}</small></span><span><b>What Fyx itself uses</b><small>${P.fyx.cpu}% of the processor, ${esc(mb(P.fyx.ram))}</small></span></div>`;
        const list = P.issues || [];
        const row = (i) => `<div class="issue ${i.level}"><div class="tt"><b>${esc(i.title)}</b><small>${esc(i.cause || i.line)}</small>${i.cause && i.line ? `<small class="dim">${esc(i.line)}</small>` : ''}</div><div class="btns">${i.snoozed ? '<span class="chip done">left for today</span>' : `${i.fix ? `<button class="btn sm" data-pc="fix" data-id="${esc(i.id)}">Fix it</button>` : ''}<button class="btn sm ghost" data-pc="no" data-id="${esc(i.id)}">${i.fix ? 'Not now' : 'Got it'}</button>`}</div></div>`;
        $('#pc-needs').innerHTML = `<h2 class="sec">Needs attention <b class="cnt">${list.filter((i) => !i.snoozed).length}</b></h2>` +
            (list.length ? list.map(row).join('') : `<div class="allclear"><b>All clear</b><small>Nothing has lasted long enough to be a problem. If it feels slow anyway, ask me to look.</small></div>`) +
            `<div class="foot-row"><button class="btn sm ghost" data-act="slow">Why is it slow?</button><button class="btn sm ghost" data-act="space">Free up space</button></div>`;
        sized($('#p-pc'));
    }

    // ---- customize --------------------------------------------------------------------------------------------------

    function drawLook() {
        const rest = S.islandRest || 'island';
        const scr = $('#scr');
        scr.className = `screen ${rest === 'notch' ? 'notch' : rest === 'line' ? 'line' : ''}${S.float ? '' : ' noisl'}${S.widget ? '' : ' nowid'}`;
        const h = heroText();
        const said = String(h.line || 'Working');
        $('#scr-t').textContent = working() ? (said.length > 32 ? `${said.slice(0, 31)}…` : said) : S.islandName || 'Fyx';
        $('#scr-wt').textContent = T.focus?.text ? `Next: ${T.focus.text}`.slice(0, 40) : `${T.counts?.open ?? 0} to do`;
        const widgetNow = S.widget ? S.widgetLook || 'fyx' : 'off';
        $('#l-main').innerHTML =
            `<div class="setting col"><div class="t"><b>What should I call you?</b><small>I’ll use it when I greet you and on the island</small></div>${callChips(S.callMe || 'name', S.callMeCustom)}</div>` +
            setting('Top of the screen', 'where the island rests; never under the menu bar', seg('islandRest', rest, [['island', 'Island'], ['notch', 'Notch'], ['line', 'Bar']])) +
            setting('Appearance', '', seg('appearance', S.appearance || 'auto', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']])) +
            setting('Desktop widget', 'on your home screen only', seg('widgetLook', widgetNow, [['fyx', 'Fyx'], ['glass', 'Glass'], ['material', 'Material'], ['custom', 'Custom'], ['off', 'Off']])) +
            setting('Island face', 'what the island shows when it is quiet', seg('islandFace', S.islandFace || 'dot', [['dot', 'Dot'], ['orb', 'Orb'], ['soft', 'Soft'], ['square', 'Square'], ['robot', 'Robot'], ['name', 'Name']]));
        $('#l-more').innerHTML =
            setting('Voice', S.voiceReady ? 'the natural voice runs on this computer' : `the natural voice runs on this computer (${S.voiceMb || 156} MB, once)`, seg('talk', S.talk ? 'yes' : 'no', [['yes', 'Talk to me'], ['no', 'Text only']])) +
            setting('Orb on the card', 'what the card shows beside the words', seg('face', S.face || 'auto', [['auto', 'Auto'], ['sphere', 'Sphere'], ['material', 'Material'], ['logo', 'Logo'], ['none', 'None']])) +
            tog('float', !!S.float, 'Floating island', 'over any app; press it for everything') +
            tog('islandRotate', S.islandRotate !== false, 'Show time, greeting and date on the island');
    }

    // ---- controls ---------------------------------------------------------------------------------------------------

    /** The updater's state (lib/update.js: a stage, the version it goes to, a problem) in plain words. */
    function updateWords(u) {
        if (!u || typeof u !== 'object') {
            return typeof u === 'string' ? u : '';
        }
        return {
            checking: 'Checking…',
            latest: `You have the latest Fyx${S.version ? ` (${S.version})` : ''}.`,
            available: `Fyx ${u.to || ''} is out. It downloads on its own.`,
            downloading: `Getting Fyx ${u.to || ''}${Number.isFinite(u.percent) ? ` (${u.percent}%)` : ''}…`,
            ready: `Fyx ${u.to || ''} is ready. It installs the next time Fyx starts.`,
            error: u.problem || 'Could not check for updates.',
        }[u.stage] || '';
    }

    function drawControls() {
        $('#k-act').innerHTML = `<h2 class="sec">When Fyx acts</h2>` +
            `<div class="setting"><div class="t"><b>Asks before it changes anything</b><small>Fyx shows what it is about to do and waits for your yes. Only a yes runs it.</small></div></div>` +
            setting('Show FreeAgentCoder on the island', 'while it works for you', seg('agentMode', S.agentCard || 'always', [['always', 'Always'], ['needs', 'When it needs me'], ['never', 'Never']])) +
            tog('barReady', S.barReady !== false, 'Ready to type when I call it', 'the bar takes your typing at once') +
            tog('writeDot', S.writeDot !== false, 'Writing dot in chat apps', 'a small dot in WhatsApp, Telegram, Slack and others: fix spelling, rewrite, or ask ChatGPT or Claude. It never sends anything.') +
            ((S.writeDotOff || []).length ? `<div class="setting"><div class="t"><b>Dot hidden in</b><small>${esc(S.writeDotOff.join(', '))}</small></div><button class="btn sm ghost" data-act="dotall">Show it everywhere</button></div>` : '') +
            tog('autoSkip', S.autoSkip !== false, 'Skip ads and intros for me', `presses the Skip button on a YouTube ad and Skip Intro on streaming sites, only in the tab in front.${S.skipped?.total ? ` Skipped ${S.skipped.today} today, ${S.skipped.total} in all.` : ''}`);
        $('#k-reach').innerHTML = `<h2 class="sec">What Fyx can reach</h2>` +
            `<div class="setting"><div class="t"><b>Your screen</b><small>only the part you pick, when you press ${esc(keys().show)}</small></div></div>` +
            tog('wakeWord', !!S.wakeWord, 'Listen for the wake word', 'on this computer; off, the mic opens only when you press it') +
            tog('noticeApp', S.noticeApp !== false, 'Notice the kind of app in front', 'only the kind, kept nowhere; times its hints') +
            `<div class="setting"><div class="t"><b>Gmail</b><small>${S.mailUser ? `connected as ${esc(S.mailUser)}; read on this computer` : 'not connected'}</small></div></div>`;
        const up = updateWords(S.update);
        $('#k-start').innerHTML = `<h2 class="sec">Start &amp; shortcuts</h2>` +
            tog('startAtLogin', !!S.startAtLogin, 'Open when I sign in') +
            tog('showOnOpen', !!S.showOnOpen, 'Show today when I open my laptop') +
            setting('Ask Fyx', '', `<kbd>${esc(keys().bar)}</kbd>`) +
            setting('Show it your screen', '', `<kbd>${esc(keys().show)}</kbd>`) +
            tog('updateAuto', S.updateAuto !== false, 'Keep Fyx up to date', up) +
            `<div class="foot-row"><button class="btn sm ghost" data-act="keys">Change shortcuts</button><button class="btn sm ghost" data-act="update">Check for updates</button></div>`;
        const did = D.jobs.filter((j) => ['done', 'opened'].includes(j.state)).slice(0, 6);
        $('#k-did').innerHTML = `<h2 class="sec">What Fyx did</h2>` +
            (did.length ? did.map((j) => `<div class="row"><div class="t"><b>${esc(j.title)}</b><small>${esc(when(j.made))}, ${j.kind === 'reply' ? 'Mail' : j.kind === 'prep' ? 'Event' : 'Reminder'}</small></div>${j.kind === 'date' && j.todoId ? `<button class="btn sm ghost" data-job="undo" data-id="${esc(j.id)}">Undo</button>` : ''}</div>`).join('') : '<div class="empty">Nothing yet. When Fyx does something for you, it is listed here with an Undo where one is possible.</div>') +
            `<div class="foot-row"><button class="btn sm ghost" data-act="settings">All settings</button><button class="btn sm ghost" data-act="privacy">Privacy</button></div>`;
    }

    // ---- find a setting (12 Dec 2026, the owner: people get "lost in the encyclopedia of Fyx") --------------------------
    // Every setting and task by the words people use for it; Go opens its page and lights it up.
    const FIND = [
        ['apply jobs job hunt internship agent resume career', 'Apply to jobs for me', 'Agents', 'agents:new', ''],
        ['agent task progress running stop pause', 'Your agent tasks', 'Agents', 'agents', ''],
        ['dark light theme appearance night', 'Appearance: light or dark', 'Customize', 'look', 'Appearance'],
        ['island notch bar top screen where position', 'Where the island rests', 'Customize', 'look', 'Top of the screen'],
        ['widget desktop home screen glass material look style', 'Desktop widget look', 'Customize', 'look', 'Desktop widget'],
        ['name call me boss sir greet', 'What Fyx calls you', 'Customize', 'look', 'What should I call you?'],
        ['voice talk speak out loud sound quiet text', 'Talk out loud or text only', 'Customize', 'look', 'Voice'],
        ['orb face sphere logo card', 'The orb on the card', 'Customize', 'look', 'Orb on the card'],
        ['island face dot robot', 'What the island shows when quiet', 'Customize', 'look', 'Island face'],
        ['floating island over apps', 'Floating island', 'Customize', 'look', 'Floating island'],
        ['ads skip youtube intro netflix', 'Skip ads and intros', 'Controls', 'ctl', 'Skip ads and intros for me'],
        ['writing dot whatsapp telegram slack chat rewrite chatgpt claude spelling message', 'Writing dot in chat apps', 'Controls', 'ctl', 'Writing dot in chat apps'],
        ['wake word mic microphone listen hey', 'Listen for the wake word', 'Controls', 'ctl', 'Listen for the wake word'],
        ['start login startup sign in boot open', 'Open Fyx when I sign in', 'Controls', 'ctl', 'Open when I sign in'],
        ['morning open laptop today show', 'Show today when I open my laptop', 'Controls', 'ctl', 'Show today when I open my laptop'],
        ['shortcut keys keyboard ctrl space hotkey', 'Keyboard shortcuts', 'Controls', 'ctl', 'Ask Fyx'],
        ['update version new latest', 'Keep Fyx up to date', 'Controls', 'ctl', 'Keep Fyx up to date'],
        ['gmail mail email inbox connect', 'Gmail', 'Controls', 'ctl', 'Gmail'],
        ['vs code freeagentcoder coding agent island show', 'FreeAgentCoder on the island', 'Controls', 'ctl', 'Show FreeAgentCoder on the island'],
        ['screen share recording hide capture zoom meet', 'Keep Fyx out of screen sharing', 'My details', 'vault', 'Keep Fyx out of screen sharing'],
        ['form fill details remember name email phone', 'What Fyx remembers about you', 'My details', 'vault', ''],
        ['form pill fill button offer', 'Offer to fill forms', 'My details', 'vault', 'Offer to fill forms in front of me'],
        ['computer slow health memory disk space cpu', 'Computer health', 'Computer', 'pc', 'Watch my computer for problems'],
        ['routine shortcut learn habits', 'Routines and shortcuts', 'Work', 'work', 'Learn my routines'],
        ['setup start again onboarding first', 'Run the setup again', 'Help', 'setup', ''],
        ['privacy data what fyx sees', 'Privacy', 'Controls', 'ctl', ''],
    ];

    function drawFind(q) {
        const out = $('#find-out');
        const words = String(q || '').toLowerCase().split(/\s+/).filter((w) => w.length >= 2);
        if (!words.length) {
            out.innerHTML = '';
            return;
        }
        const hits = FIND.map((f) => ({ f, n: words.filter((w) => `${f[0]} ${f[1].toLowerCase()}`.includes(w)).length })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 6);
        out.innerHTML = hits.length
            ? hits.map(({ f }) => `<div class="row"><div class="t"><b>${esc(f[1])}</b><small>${esc(f[2])}</small></div><button class="btn sm" data-find="${esc(f[3])}" data-mark="${esc(f[4])}">Go</button></div>`).join('')
            : '<div class="empty">Nothing by that name. Ask Fyx in plain words instead: press the button below.</div><button class="btn sm ghost" data-act="bar">Ask Fyx</button>';
    }

    /** Opens the page and lights up the setting, so the eye lands on it. */
    function findGo(target, label) {
        if (target === 'setup') {
            $('#replay').click();
            return;
        }
        if (target === 'agents:new') {
            go('agents');
            openIntake();
            return;
        }
        go(target);
        if (!label) {
            return;
        }
        setTimeout(() => {
            const hit = $$(`#p-${target} .setting`).find((s) => ($('b', s)?.textContent || '').trim().toLowerCase().startsWith(label.toLowerCase()));
            if (hit) {
                hit.scrollIntoView({ block: 'center' });
                hit.classList.add('flash');
                setTimeout(() => hit.classList.remove('flash'), 2400);
            }
        }, 60);
    }
    $('#find').addEventListener('input', (e) => drawFind(e.target.value));

    function drawHelp() {
        const k = keys();
        $('#h-tips').innerHTML = `<div class="pastel p-y"><h4>Say it, do not search</h4><small>Press ${esc(k.bar)} anywhere and tell Fyx in plain words.</small></div>
            <div class="pastel p-b"><h4>Hand it a boring job</h4><small>Agents apply to jobs for you, stopping for anything only you should answer. Nothing is sent without you.</small></div>
            <div class="pastel p-g"><h4>Writing in a chat app?</h4><small>Click in the message box: a small Fyx dot fixes spelling, rewrites, or asks ChatGPT or Claude. It never sends.</small></div>`;
        $('#h-ver').textContent = `Fyx ${S.version || ''}`;
    }

    function draw() {
        const opened = $$('details.acc').map((d) => d.open);
        drawHome();
        drawAgents();
        drawWork();
        drawVault();
        drawLook();
        drawControls();
        drawHelp();
        drawPc();
        $$('details.acc').forEach((d, i) => opened[i] !== undefined && (d.open = opened[i]));
    }

    // ---- agents (lib/missions) --------------------------------------------------------------------------------------
    // Tasks Fyx does start to end (the first: applying to jobs). Started only here, after the person said what they want
    // and saw what Fyx will do; steered here or from the card in the corner; every one listed with honest counts.

    let M = { list: [], setup: {} };
    let openTask = '';
    const LIVE = ['finding', 'running', 'waiting', 'paused'];
    const AG_STATE = { finding: ['Looking', 'run'], running: ['Working', 'run'], waiting: ['Needs you', 'need'], paused: ['Paused', 'done'], done: ['Finished', 'done'], stopped: ['Stopped', 'fail'], failed: ['Stopped', 'fail'] };
    const IT_CHIP = { queued: 'done', working: 'run', waiting: 'need', sent: 'run', skipped: 'done', failed: 'fail', closed: 'done' };
    const ASK_BTN = { continue: ['Continue', ''], skip: ['Skip this one', 'ghost'], send: ['Send it', ''], 'sent-yes': ['It went through', ''], 'sent-no': ['It didn’t', 'ghost'] };
    const AG_SITES = [['linkedin', 'LinkedIn'], ['naukri', 'Naukri'], ['indeed', 'Indeed'], ['internshala', 'Internshala']];
    const DETAILS = [['full_name', 'Full name', 'as on your resume'], ['email', 'Email', 'where employers reply'], ['phone', 'Phone', 'with country code, like +91 98…']];
    const EXTRAS = [['linkedin', 'LinkedIn profile link', 'https://linkedin.com/in/…'], ['experience_years', 'Years of experience', '0 if you are a fresher'], ['notice_period', 'Notice period', 'Immediate, 30 days…'], ['expected_ctc', 'Expected salary (CTC)', 'e.g. 8 LPA'], ['city', 'Your city', 'Bengaluru']];
    const splitList = (s) => String(s || '').split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);
    const liveTask = () => M.list.find((m) => LIVE.includes(m.state));

    let setupSig = '';
    async function loadMissions() {
        try {
            M = (await fyx.missions()) || M;
        } catch {
            // The last list stays.
        }
        drawAgents();
        // The questions are drawn again only when what is saved changed (a resume added, details now known).
        const sig = JSON.stringify(M.setup || {});
        if (wiz && wiz.stage === 'pick' && sig !== setupSig && !typing()) {
            drawWizard();
        }
        setupSig = sig;
    }

    const agNums = (c) => `<div class="ag-nums"><div><b>${c.found || 0}</b><small>Found</small></div><div class="ok"><b>${c.sent || 0}</b><small>Applied</small></div><div><b>${c.skipped || 0}</b><small>Skipped</small></div><div class="bad"><b>${(c.failed || 0) + (c.closed || 0)}</b><small>Not sent</small></div></div>`;

    function agItems(m) {
        if (!m.items.length) {
            return '<div class="empty">No jobs picked yet.</div>';
        }
        return m.items.map((it) => `<div class="row"><div class="t"><b>${esc(it.title)}</b><small>${esc([it.company, it.place].filter(Boolean).join(' · '))}${it.why ? ` · ${esc(it.why)}` : ''}</small></div><span class="chip ${IT_CHIP[it.state] || 'done'}">${esc(it.label)}</span>${it.view ? `<button class="btn sm ghost" data-ag="view:${esc(it.key)}" data-id="${esc(m.id)}">See the job</button>` : ''}</div>`).join('');
    }

    function drawAgentsLive() {
        const box = $('#a-live');
        const m = liveTask();
        $('#agdot').hidden = !(m && m.state === 'waiting');
        if (!m) {
            box.innerHTML = '';
            return;
        }
        const opened = $$('details', box).map((d) => d.open);
        const [word, tone] = AG_STATE[m.state] || ['', 'done'];
        const c = m.counts || {};
        if (m.kind === 'flow') {
            // Any other task: the plan's boxes, lit as it goes, the one press it needs, and what it did.
            const ask = m.ask
                ? `<div class="ag-ask"><b>${esc(m.ask.job || '')}</b><p>${esc(m.ask.line)}</p><div class="btns">${(m.ask.buttons || []).filter((b) => ASK_BTN[b]).map((b) => `<button class="btn sm ${ASK_BTN[b][1]}" data-ag="${b}" data-id="${esc(m.id)}">${ASK_BTN[b][0]}</button>`).join('')}<button class="btn sm ghost" data-ag="front" data-id="${esc(m.id)}">Show me the page</button></div></div>`
                : `<p class="ag-now">${esc(m.now || '')}</p>`;
            box.innerHTML = `<div class="card ag-live"><div class="ag-top"><div><span class="chip ${tone}">${word}</span><h2>${esc(m.title)}</h2><small>${esc(m.line)}</small></div><div class="btns">${m.state === 'paused' ? `<button class="btn sm" data-ag="resume" data-id="${esc(m.id)}">Continue</button>` : `<button class="btn sm ghost" data-ag="pause" data-id="${esc(m.id)}">Pause</button>`}<button class="btn sm red" data-ag="stop" data-id="${esc(m.id)}">Stop</button><button class="btn sm ghost" data-ag="monitor" data-id="${esc(m.id)}">Corner card</button></div></div>
                ${ask}${legendHtml()}${graphHtml(m.steps || [], m.items)}
                <details class="acc ag-det"><summary>What it did</summary><div class="in col">${m.log.map((l) => `<span><b>${esc(clock(l.at))}</b> ${esc(l.text)}</span>`).join('')}</div></details></div>`;
            $$('details', box).forEach((d, i) => opened[i] !== undefined && (d.open = opened[i]));
            wireGraphs(box);
            return;
        }
        const pct = c.picked ? Math.round((c.done / c.picked) * 100) : m.state === 'finding' ? 6 : 0;
        const ask = m.ask
            ? `<div class="ag-ask"><b>${esc(m.ask.job || '')}</b><p>${esc(m.ask.line)}</p><div class="btns">${(m.ask.buttons || []).filter((b) => ASK_BTN[b]).map((b) => `<button class="btn sm ${ASK_BTN[b][1]}" data-ag="${b}" data-id="${esc(m.id)}">${ASK_BTN[b][0]}</button>`).join('')}<button class="btn sm ghost" data-ag="front" data-id="${esc(m.id)}">Show me the page</button></div></div>`
            : `<p class="ag-now">${esc(m.now || '')}</p>`;
        const sites = ((m.opened || []).length ? `<p class="note">Opened in your browser for you to apply there yourself (their rules ban bots): ${m.opened.map((o) => esc(o.name)).join(', ')}.</p>` : '') + offerHtml(m);
        box.innerHTML = `<div class="card ag-live"><div class="ag-top"><div><span class="chip ${tone}">${word}</span><h2>${esc(m.title)}</h2><small>${esc(m.line)}</small></div><div class="btns">${m.state === 'paused' ? `<button class="btn sm" data-ag="resume" data-id="${esc(m.id)}">Continue</button>` : `<button class="btn sm ghost" data-ag="pause" data-id="${esc(m.id)}">Pause</button>`}<button class="btn sm red" data-ag="stop" data-id="${esc(m.id)}">Stop</button><button class="btn sm ghost" data-ag="monitor" data-id="${esc(m.id)}">Corner card</button></div></div>
            <div class="prog ag-prog"><i data-w="${Math.max(2, pct)}"></i></div>${agNums(c)}${ask}${sites}
            <details class="acc ag-det" open><summary>Jobs (${c.picked || 0})</summary><div class="in col">${agItems(m)}</div></details>
            <details class="acc ag-det"><summary>What it did</summary><div class="in col">${m.log.map((l) => `<span><b>${esc(clock(l.at))}</b> ${esc(l.text)}</span>`).join('')}</div></details></div>`;
        $$('details', box).forEach((d, i) => opened[i] !== undefined && (d.open = opened[i]));
        sized(box);
    }

    function drawAgentsList() {
        const box = $('#a-list');
        const past = M.list.filter((m) => !LIVE.includes(m.state));
        // Nothing yet: the tasks to pick from, unless the questions are already open above.
        const ideas = wiz ? '' : `<h2 class="sec gap-top">Start a new one</h2>${pickHtml()}`;
        if (!past.length && !liveTask()) {
            box.innerHTML = ideas;
            return;
        }
        box.innerHTML = past.length ? `<div class="card gap-top"><h2 class="sec">Earlier tasks</h2>${past.map((m) => {
            const c = m.counts || {};
            const left = m.items.some((i) => i.state === 'queued');
            const notSent = (c.failed || 0) + (c.closed || 0);
            const flow = m.kind === 'flow';
            const said = flow ? `${esc(m.now || '')} ${esc(m.line)}` : `Applied to ${c.sent || 0} of ${c.picked || 0}${c.skipped ? `, ${c.skipped} skipped` : ''}${notSent ? `, ${notSent} not sent` : ''}. Found ${c.found || 0}. ${esc(m.line)}`;
            const more = openTask === m.id ? (flow ? `<div class="ag-items">${graphHtml(m.steps || [], m.items)}</div>` : `<div class="ag-items">${offerHtml(m)}${agItems(m)}</div>`) : '';
            return `<div class="row ag-row"><div class="t"><b>${esc(m.title)} · ${esc(new Date(m.made).toLocaleDateString([], { day: 'numeric', month: 'short' }))}</b><small>${said}</small></div><span class="chip ${(AG_STATE[m.state] || [])[1] || 'done'}">${(AG_STATE[m.state] || [''])[0]}</span>${flow && m.file ? `<button class="btn sm" data-ag="file" data-id="${esc(m.id)}">Open the file</button>` : ''}${left && m.state !== 'done' ? `<button class="btn sm" data-ag="resume" data-id="${esc(m.id)}">Carry on</button>` : ''}<button class="btn sm ghost" data-ag="details" data-id="${esc(m.id)}">${openTask === m.id ? 'Hide' : flow ? 'The plan' : 'Details'}</button><button class="btn sm ghost" data-ag="remove" data-id="${esc(m.id)}">Remove</button></div>${more}`;
        }).join('')}</div>${ideas}` : ideas;
        wireGraphs(box);
    }

    /** The big job sites' own search, offered when the company boards had nothing (opened only on a press; you apply there). */
    const offerHtml = (m) => ((m.offer || []).length ? `<div class="btns ag-offer">${m.offer.map((o) => `<button class="btn sm ghost" data-ag="site:${esc(o.id)}" data-id="${esc(m.id)}">Search ${esc(o.name)} ↗</button>`).join('')}</div>` : '');

    function drawAgents() {
        drawAgentsLive();
        drawAgentsList();
    }

    // ---- a new agent task: pick one, its questions one at a time, what it may do, then the plan as boxes -------------------
    // (12 Dec 2026, the owner: "a wizard ... not like a google form scroll, fill and submitting", "asking prior permissions and
    // telling the boundaries ... more access with your own risks", "plan and connect the task visually ... this is the working
    // plan".) Nothing is saved or started before Start; the main process checks the plan again with what was allowed.

    let wiz = null;
    const JOB_Q = [
        { key: 'roles', ask: 'Which roles should I look for?', hint: 'Separate with commas.', type: 'text', ph: 'Frontend developer, React developer' },
        { key: 'places', ask: 'Which cities?', hint: 'Separate with commas. Leave it empty for anywhere in India.', type: 'text', ph: 'Bengaluru, Hyderabad', optional: true },
        { key: 'remote', ask: 'Are remote jobs fine too?', type: 'choice', options: [['yes', 'Yes, remote is fine', 'open to people in India'], ['no', 'No, only those cities', '']] },
        { key: 'level', ask: 'What level?', type: 'choice', options: [['intern', 'Internship', ''], ['entry', 'Entry level', '0–2 years'], ['mid', 'Mid level', '2–5 years'], ['senior', 'Senior', '5+ years'], ['any', 'Any level', '']] },
        { key: 'skills', ask: 'Your key skills?', hint: 'Optional. The closest jobs come first.', type: 'text', ph: 'React, TypeScript, Node.js', optional: true },
        { key: 'cap', ask: 'How many applications this time?', type: 'choice', options: [['5', '5', 'a first try'], ['10', '10', ''], ['20', '20', '']] },
        { key: 'resume', ask: 'Which resume goes with them?', type: 'resume' },
        { key: 'details', ask: 'How do employers reach you?', hint: 'Every application asks. Kept only on this computer, encrypted.', type: 'details', when: () => DETAILS.some(([k]) => !(M.setup.has || {})[k]) },
        { key: 'submit', ask: 'Before each application is sent…', type: 'choice', options: [['ask', 'Ask me first (best)', 'you press Send it'], ['auto', 'Send on its own', 'one every half a minute or more']] },
        { key: 'assist', ask: 'Should I also open these for you?', hint: 'They don’t allow bots, so I only open their search in your browser and you apply there yourself.', type: 'multi', optional: true, options: AG_SITES.map(([id, name]) => [id, name, '']) },
    ];
    const JOB_TPL = { id: 'jobs', title: 'Apply to jobs for me', blurb: '', tone: 'p-y', questions: JOB_Q };
    const tplOf = (id) => (id === 'jobs' ? JOB_TPL : (M.setup.flows || []).find((t) => t.id === id));
    const shows = (q, a) => (typeof q.when === 'function' ? q.when() : !q.show || a[q.show[0]] === q.show[1]);
    const qsOf = () => (tplOf(wiz.id)?.questions || []).filter((q) => shows(q, wiz.answers));

    function openPick() {
        wiz = { stage: 'pick', answers: {}, i: 0, grants: {} };
        drawWizard();
        drawAgentsList();
        $('#a-new').scrollIntoView({ block: 'start' });
    }
    // The old entry points open the picker, or a task straight away.
    const openIntake = (id) => (id ? openTask_(id) : openPick());
    function openTask_(id, answers = {}, note = '') {
        wiz = { stage: 'ask', id, answers: { ...answers }, i: 0, grants: {}, note };
        // Already said: start at the first question still open.
        const qs = qsOf();
        const first = qs.findIndex((q) => !String(wiz.answers[q.key] ?? '').trim() && !q.optional);
        wiz.i = first < 0 ? Math.max(0, qs.length - 1) : first;
        if (id === 'jobs') {
            wiz.answers = { remote: 'yes', level: 'entry', cap: '10', submit: 'ask', assist: [], resume: (M.setup.resumes || [])[0]?.id || '', details: {}, ...wiz.answers };
            wiz.i = 0;
        }
        drawWizard();
        drawAgentsList();
        $('#a-new').scrollIntoView({ block: 'start' });
    }

    const PICK_ICON = { jobs: 'todo', watch: 'clock', compare: 'data', form: 'form', whatsapp: 'mail', setup: 'sys', custom: 'bolt' };
    function pickHtml() {
        const tasks = [JOB_TPL, ...(M.setup.flows || [])];
        const blurbs = { jobs: `Finds jobs that fit you on ${M.setup.boards || 32} company job boards, fills each application from your details and resume, and sends each one only when you say so.` };
        return `<div class="g3 ag-ideas">${tasks.map((t) => `<button class="pastel ${esc(t.tone || 'p-b')} ag-idea" data-wz-pick="${esc(t.id)}"><span class="tag">${ico(PICK_ICON[t.id] || 'bolt')}</span><h4>${esc(t.title)}</h4><small>${esc(blurbs[t.id] || t.blurb)}</small></button>`).join('')}
            <div class="pastel p-g ag-idea"><span class="tag">You stay in charge</span><h4>Nothing is sent without you</h4><small>Before it starts you see what it may do, what it never does, and the plan. Pause or stop it at any step.</small></div></div>`;
    }

    function questionHtml(q, value) {
        const v = value ?? '';
        switch (q.type) {
            case 'choice':
                return `<div class="wz-opts">${q.options.map(([o, label, small]) => `<button class="wz-opt${String(v) === o ? ' on' : ''}" data-wz-opt="${esc(o)}"><b>${esc(label)}</b>${small ? `<small>${esc(small)}</small>` : ''}</button>`).join('')}</div>`;
            case 'multi':
                return `<div class="wz-opts">${q.options.map(([o, label]) => `<button class="wz-opt${(v || []).includes(o) ? ' on' : ''}" data-wz-multi="${esc(o)}"><b>${esc(label)}</b></button>`).join('')}</div>`;
            case 'long':
                return `<textarea class="wz-in long" data-wz-in rows="3" placeholder="${esc(q.ph || '')}" spellcheck="false">${esc(v)}</textarea>`;
            case 'resume': {
                const list = M.setup.resumes || [];
                return `<div class="wz-opts">${list.map((r) => `<button class="wz-opt${v === r.id ? ' on' : ''}" data-wz-opt="${esc(r.id)}"><b>${esc(r.name)}</b></button>`).join('')}<button class="wz-opt ghost" data-wz="resume"><b>${list.length ? 'Another file…' : 'Choose your resume…'}</b><small>PDF or Word</small></button></div>`;
            }
            case 'details':
                return `<div class="wz-details">${DETAILS.filter(([k]) => !(M.setup.has || {})[k]).map(([k, l, s]) => `<label><span>${esc(l)}<small>${esc(s)}</small></span><input class="wz-in" data-wz-d="${k}" value="${esc((wiz.answers.details || {})[k] || '')}" autocomplete="off" spellcheck="false"></label>`).join('')}</div>`;
            default:
                return `<input class="wz-in" data-wz-in value="${esc(v)}" placeholder="${esc(q.ph || '')}" autocomplete="off" spellcheck="false" inputmode="${q.type === 'number' ? 'numeric' : 'text'}">`;
        }
    }

    function drawWizard() {
        const box = $('#a-new');
        if (!wiz) {
            box.innerHTML = '';
            return;
        }
        const t = tplOf(wiz.id);
        const head = (step) => `<div class="wz-top"><span class="wz-tag">${t ? ico(PICK_ICON[t.id] || 'bolt') : ''}${esc(t ? t.title : 'New agent task')}</span><span class="wz-stages">${['Questions', 'What it may do', 'The plan'].map((s, n) => `<i class="${n === step ? 'on' : n < step ? 'done' : ''}">${esc(s)}</i>`).join('')}</span><button class="linkbtn" data-wz="cancel">Cancel</button></div>`;
        if (wiz.stage === 'pick') {
            box.innerHTML = `<div class="card wiz"><div class="wz-top"><span class="wz-tag">What should the agent do?</span><button class="linkbtn" data-wz="cancel">Cancel</button></div>${pickHtml()}</div>`;
            return;
        }
        if (wiz.stage === 'ask') {
            const qs = qsOf();
            const q = qs[Math.min(wiz.i, qs.length - 1)];
            const dots = qs.map((_, n) => `<i class="${n === wiz.i ? 'on' : n < wiz.i ? 'done' : ''}"></i>`).join('');
            const last = wiz.i >= qs.length - 1;
            box.innerHTML = `<div class="card wiz">${head(0)}${wiz.note ? `<p class="wz-note">${esc(wiz.note)}</p>` : ''}
                <div class="wz-q"><small>Question ${wiz.i + 1} of ${qs.length}${q.optional ? ' · optional' : ''}</small><h2>${esc(q.ask)}</h2>${q.hint ? `<p class="note">${esc(q.hint)}</p>` : ''}${questionHtml(q, wiz.answers[q.key])}</div>
                <div class="foot-row wz-foot"><span class="wz-dots">${dots}</span>${wiz.i > 0 ? '<button class="btn ghost" data-wz="back">Back</button>' : '<button class="btn ghost" data-wz="pick">Other tasks</button>'}<button class="btn" data-wz="next">${last ? (wiz.id === 'custom' ? 'Plan it' : 'Next: what it may do') : q.optional && !String(wiz.answers[q.key] ?? '').trim() ? 'Skip' : 'Next'}</button><span class="sub" id="wz-msg"></span></div></div>`;
            const input = $('[data-wz-in], [data-wz-d]', box);
            if (input) {
                input.focus();
            }
            return;
        }
        if (wiz.stage === 'model') {
            box.innerHTML = `<div class="card wiz">${head(0)}<div class="wz-q"><h2>That’s not one of my ready tasks.</h2><p class="note">I can plan it with the AI: your words (“${esc(wiz.answers.ask || '')}”) go to the AI model, and it suggests steps. Nothing runs: you see the steps, what they may do, and you press Start.</p></div>
                <div class="foot-row"><button class="btn" data-wz="model">Plan it with the AI</button><button class="btn ghost" data-wz="back">Change my words</button><span class="sub" id="wz-msg"></span></div></div>`;
            return;
        }
        if (wiz.stage === 'bounds') {
            box.innerHTML = `<div class="card wiz">${head(1)}<div class="wz-q"><h2>Before I start: what I may do</h2><p class="note">Turn on more only if you want it. You can stop the task at any step.</p></div>${boundsHtml()}
                <div class="foot-row"><button class="btn" data-wz="plan">See the plan</button><button class="btn ghost" data-wz="back">Back</button></div></div>`;
            return;
        }
        // The plan.
        const steps = planSteps();
        box.innerHTML = `<div class="card wiz">${head(2)}<div class="wz-q"><small>This is the working plan</small><h2>${esc(wiz.plan?.title || 'Applying to jobs')}</h2><p class="note">${esc(wiz.plan?.line || jobLine())}</p></div>
            ${legendHtml()}${graphHtml(steps)}
            ${wiz.blocked?.length ? `<p class="note warn">Left for you (Fyx never does these): ${wiz.blocked.map((b) => esc(b.label)).join('; ')}.</p>` : ''}
            ${wiz.fromModel ? '<p class="note">The AI suggested these steps. Fyx checked each one: only known kinds of steps, safe addresses, nothing on the never list.</p>' : ''}
            <div class="foot-row"><button class="btn" data-wz="start">Start</button><button class="btn ghost" data-wz="bounds">Change what it may do</button><button class="btn ghost" data-wz="edit">Change answers</button><span class="sub" id="wz-msg"></span></div></div>`;
        wireGraphs(box);
    }

    // What the job hunt does, as boxes (its own runner, lib/missions/index.js).
    const jobLine = () => {
        const a = wiz.answers;
        const roles = splitList(a.roles).join(' or ') || 'any role';
        const where = `${splitList(a.places).join(', ') || 'anywhere in India'}${a.remote !== 'no' ? ' or remote' : ''}`;
        return `${roles}, in ${where}, up to ${a.cap || 10}`;
    };
    function jobSteps() {
        const auto = wiz.answers.submit === 'auto';
        return [
            { kind: 'search', label: `Search ${M.setup.boards || 32} company job boards` },
            { kind: 'check', label: 'Pick the jobs that fit you' },
            { kind: 'open', label: 'Open the next application' },
            { kind: 'fill', label: 'Fill it from your details and resume' },
            { kind: 'you', label: 'You: sign-ins, checks, questions only you can answer' },
            auto ? { kind: 'click', label: 'Send it, one every half a minute', access: 'click' } : { kind: 'you', label: 'You press Send it' },
            { kind: 'check', label: 'Count it only on the thank-you page', back: 2 },
        ].map((s) => ({ ...s, access: s.access || (s.kind === 'fill' ? 'type' : (M.setup.kinds?.[s.kind] || {}).access || 'look'), loop: s.back !== undefined }));
    }

    /** The plan's steps as they will run with what is allowed now: a step not allowed becomes the person's (a dashed box). */
    function planSteps() {
        if (wiz.id === 'jobs') {
            return jobSteps();
        }
        return (wiz.plan?.steps || []).map((s) => {
            const access = (M.setup.kinds?.[s.kind] || {}).access || 'look';
            const opt = (M.setup.access?.[access] || {}).ask;
            return { ...s, access: opt && !wiz.grants[access] ? 'you' : access, asYou: opt && !wiz.grants[access], off: access };
        });
    }

    function boundsHtml() {
        const A = M.setup.access || {};
        if (wiz.id === 'jobs') {
            const auto = wiz.answers.submit === 'auto';
            return `<div class="bd-cols"><div class="bd-col"><h4>What I’ll do</h4>
                <div class="bd-item"><b>${ico('web')}Look</b><small>Searches ${M.setup.boards || 32} public company job boards and opens each application in my own window.</small></div>
                <div class="bd-item"><b>${ico('form')}Type</b><small>Fills each application from your saved details and your resume. You can watch the window.</small></div>
                <div class="bd-item"><b>${ico('bolt')}${auto ? 'Send' : 'Wait for you'}</b><small>${auto ? 'Sends each one once everything is filled, one every half a minute or more (you chose this).' : 'Sends nothing: you press Send it for each one.'}</small></div></div>
                <div class="bd-col never"><h4>Never</h4>${[...(M.setup.never || []).filter((n) => !/^Send/.test(n) || !auto), 'Use LinkedIn, Naukri or Indeed for you: their rules ban bots', 'Count an application as sent before the employer’s thank-you page'].map((n) => `<div class="bd-item"><b>${ico('no')}${esc(n)}</b></div>`).join('')}</div></div>`;
        }
        const steps = wiz.plan?.steps || [];
        const used = [...new Set(steps.map((s) => (M.setup.kinds?.[s.kind] || {}).access).filter(Boolean))];
        const always = used.filter((a) => A[a] && !A[a].ask && a !== 'you');
        const opt = (wiz.wants || []).filter((a) => A[a]);
        const icon = { look: 'web', open: 'sys', tell: 'bell', save: 'file', ai: 'life', type: 'form', click: 'bolt' };
        return `<div class="bd-cols">
            <div class="bd-col"><h4>Always, no need to ask</h4>${always.map((a) => `<div class="bd-item"><b>${ico(icon[a] || 'web')}${esc(A[a].label)}</b><small>${esc(A[a].say)}</small></div>`).join('') || '<div class="bd-item"><small>Nothing beyond waiting for you.</small></div>'}</div>
            <div class="bd-col"><h4>Only if you turn it on</h4>${opt.length ? opt.map((a) => `<div class="bd-item opt"><div class="bd-row"><b>${ico(icon[a] || 'bolt')}${esc(A[a].label)}</b><button class="tog${wiz.grants[a] ? ' on' : ''}" role="switch" aria-checked="${wiz.grants[a] ? 'true' : 'false'}" aria-label="${esc(A[a].label)}" data-wz-grant="${a}"></button></div><small>${esc(A[a].say)}</small><small class="risk">Your risk: ${esc(A[a].risk || '')} Off, I show you exactly what to do and wait.</small></div>`).join('') : '<div class="bd-item"><small>This task needs nothing more.</small></div>'}</div>
            <div class="bd-col never"><h4>Never, whatever you turn on</h4>${[...(M.setup.never || []), ...(wiz.never || [])].map((n) => `<div class="bd-item"><b>${ico('no')}${esc(n)}</b></div>`).join('')}</div></div>`;
    }

    const ACC_TONE = { look: 'look', open: 'look', tell: 'look', save: 'look', ai: 'ai', type: 'type', click: 'click', you: 'you' };
    const legendHtml = () => `<div class="fg-legend">${[['look', 'Looks, opens, saves'], ['ai', 'AI reads'], ['type', 'Types'], ['click', 'Clicks'], ['you', 'Your step']].map(([k, l]) => `<span class="lg ${k}"><i></i>${esc(l)}</span>`).join('')}</div>`;
    const STEP_STATE = { queued: '', working: 'run', waiting: 'need', sent: 'done', skipped: 'skip', failed: 'fail', closed: 'fail' };

    /** The plan as connected boxes. Lines are drawn after the boxes are placed (wireGraphs). */
    function graphHtml(steps, items) {
        const icon = (s) => (M.setup.kinds?.[s.kind] || {}).icon || (s.kind === 'fill' ? 'form' : s.kind === 'search' ? 'web' : 'bolt');
        const nodes = steps.map((s, i) => {
            const it = items && items[i];
            const st = it ? STEP_STATE[it.state] || '' : '';
            const acc = s.asYou || s.access === 'you' ? 'you' : ACC_TONE[s.access] || 'look';
            const accLabel = acc === 'you' ? 'You' : (M.setup.access?.[s.access] || {}).label || 'Looks';
            return `<div class="fnode ${acc}${st ? ` st-${st}` : ''}" data-fi="${i}"><div class="fn-top"><span class="fn-ico">${ico(acc === 'you' ? 'todo' : icon(s))}</span><span class="fn-n">${i + 1}</span><span class="fn-acc">${esc(accLabel)}</span></div><b>${esc(s.label)}</b>${it && (it.why || it.label) ? `<small>${esc(it.why || it.label)}</small>` : s.asYou ? `<small>Yours while “${esc((M.setup.access?.[s.off] || {}).label || 'this')}” is off</small>` : ''}</div>`;
        }).join('');
        const edges = [];
        steps.forEach((s, i) => {
            if (s.kind === 'wait' && Number.isInteger(s.back)) {
                edges.push([i, s.back, 'again', 'back']);
            } else if (s.loop && Number.isInteger(s.back)) {
                edges.push([i, s.back, 'next one', 'back']);
                if (i + 1 < steps.length) {
                    edges.push([i, i + 1, '', '']);
                }
            } else if (s.kind === 'check' && (Number.isInteger(s.yes) || Number.isInteger(s.no))) {
                if (Number.isInteger(s.yes)) {
                    edges.push([i, s.yes, 'yes', 'yes']);
                }
                if (Number.isInteger(s.no)) {
                    edges.push([i, s.no, 'no', 'no']);
                }
            } else if (i + 1 < steps.length) {
                edges.push([i, i + 1, '', '']);
            }
        });
        return `<div class="fgraph" data-edges="${esc(JSON.stringify(edges))}"><svg class="fg-lines" aria-hidden="true"></svg><div class="fg-nodes">${nodes}</div></div>`;
    }

    /** Lines between the boxes, as n8n draws them: curves from box to box, a loop drawn under the row. */
    function wireGraphs(root = document) {
        for (const g of $$('.fgraph', root)) {
            const svg = $('svg', g);
            const base = g.getBoundingClientRect();
            const box = (i) => {
                const el = $(`[data-fi="${i}"]`, g);
                if (!el) {
                    return undefined;
                }
                const r = el.getBoundingClientRect();
                return { l: r.left - base.left, r: r.right - base.left, t: r.top - base.top, b: r.bottom - base.top, x: (r.left + r.right) / 2 - base.left, y: (r.top + r.bottom) / 2 - base.top };
            };
            let edges = [];
            try {
                edges = JSON.parse(g.dataset.edges || '[]');
            } catch {
                edges = [];
            }
            svg.setAttribute('width', String(Math.ceil(base.width)));
            svg.setAttribute('height', String(Math.ceil(base.height)));
            svg.setAttribute('viewBox', `0 0 ${Math.ceil(base.width)} ${Math.ceil(base.height)}`);
            const parts = ['<defs><marker id="fg-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" class="fg-head"/></marker></defs>'];
            for (const [from, to, label, kind] of edges) {
                const a = box(from);
                const b = box(to);
                if (!a || !b) {
                    continue;
                }
                let d;
                let lx;
                let ly;
                const sameRow = Math.abs(a.t - b.t) < 8;
                if (kind === 'back') {
                    const low = Math.max(a.b, b.b) + 26;
                    d = `M${a.x} ${a.b} C${a.x} ${low}, ${b.x} ${low}, ${b.x} ${b.b + 4}`;
                    lx = (a.x + b.x) / 2;
                    ly = low - 4;
                } else if (sameRow && to === from + 1 && b.l > a.r) {
                    const mid = (a.r + b.l) / 2;
                    d = `M${a.r} ${a.y} C${mid} ${a.y}, ${mid} ${b.y}, ${b.l - 3} ${b.y}`;
                    lx = mid;
                    ly = a.y - 7;
                } else if (sameRow) {
                    const high = Math.min(a.t, b.t) - 22;
                    d = `M${a.x} ${a.t} C${a.x} ${high}, ${b.x} ${high}, ${b.x} ${b.t - 3}`;
                    lx = (a.x + b.x) / 2;
                    ly = high + 2;
                } else {
                    const mid = (a.b + b.t) / 2;
                    d = `M${a.x} ${a.b} C${a.x} ${mid + 10}, ${b.x} ${mid - 10}, ${b.x} ${b.t - 3}`;
                    lx = (a.x + b.x) / 2;
                    ly = mid - 4;
                }
                parts.push(`<path d="${d}" class="fg-line ${kind}" marker-end="url(#fg-arrow)"/>`);
                if (label) {
                    parts.push(`<text x="${lx}" y="${ly}" class="fg-label ${kind}" text-anchor="middle">${esc(label)}</text>`);
                }
            }
            svg.innerHTML = parts.join('');
        }
    }
    window.addEventListener('resize', () => wireGraphs());

    function wizProblem(q) {
        const v = wiz.answers[q.key];
        if (q.type === 'details') {
            const d = wiz.answers.details || {};
            const miss = DETAILS.filter(([k]) => !(M.setup.has || {})[k] && !String(d[k] || '').trim());
            if (miss.length) {
                return `I need your ${miss.map((x) => x[1].toLowerCase()).join(', ')}.`;
            }
            return d.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(d.email).trim()) ? 'That email does not look right.' : '';
        }
        if (q.type === 'resume') {
            return (M.setup.resumes || []).length ? '' : 'Choose your resume first: most applications need one.';
        }
        if (q.optional) {
            return '';
        }
        if (q.type === 'multi') {
            return '';
        }
        return String(v ?? '').trim() ? '' : q.type === 'choice' ? 'Pick one.' : 'I need this one.';
    }

    async function wizNext() {
        const qs = qsOf();
        const q = qs[wiz.i];
        const problem = q ? wizProblem(q) : '';
        if (problem) {
            $('#wz-msg').textContent = problem;
            return;
        }
        if (wiz.i < qs.length - 1) {
            wiz.i++;
            drawWizard();
            return;
        }
        await wizDone();
    }

    /** All questions answered: the plan from them (checked in the main process), then what it may do. */
    async function wizDone() {
        const msg = (t) => {
            const el = $('#wz-msg');
            if (el) {
                el.textContent = t;
            }
        };
        if (wiz.id === 'jobs') {
            wiz.stage = 'bounds';
            drawWizard();
            return;
        }
        msg('Working out the plan…');
        if (wiz.id === 'custom') {
            const out = await fyx.flowPlan({ words: wiz.answers.ask });
            if (out?.pick) {
                const t = tplOf(out.pick.id);
                openTask_(out.pick.id, out.pick.answers, `Sounds like “${t ? t.title : out.pick.id}”. A few questions so I get it right.`);
                return;
            }
            if (out?.needsModel) {
                wiz.stage = 'model';
                drawWizard();
                return;
            }
            msg(out?.text || 'I could not plan that.');
            return;
        }
        const out = await fyx.flowPlan({ id: wiz.id, answers: wiz.answers });
        if (!out?.ok) {
            const qs = qsOf();
            const at = qs.findIndex((x) => x.key === out?.key);
            if (at >= 0) {
                wiz.i = at;
                drawWizard();
            }
            msg(out?.text || 'Something in the answers is not right.');
            return;
        }
        Object.assign(wiz, { stage: 'bounds', plan: out.plan, wants: out.wants || [], blocked: out.blocked || [], never: out.never || [], fromModel: false });
        drawWizard();
    }

    async function wizClick(el) {
        const what = el.dataset.wz;
        if (el.dataset.wzPick) {
            openTask_(el.dataset.wzPick);
            return true;
        }
        if (el.dataset.wzOpt !== undefined) {
            const q = qsOf()[wiz.i];
            wiz.answers[q.key] = el.dataset.wzOpt;
            $$('[data-wz-opt]', el.parentElement).forEach((b) => b.classList.toggle('on', b === el));
            // One tap answers a choice: on to the next question.
            setTimeout(() => wiz && wiz.stage === 'ask' && void wizNext(), 160);
            return true;
        }
        if (el.dataset.wzMulti !== undefined) {
            const q = qsOf()[wiz.i];
            const list = Array.isArray(wiz.answers[q.key]) ? wiz.answers[q.key] : [];
            const id = el.dataset.wzMulti;
            wiz.answers[q.key] = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
            el.classList.toggle('on', wiz.answers[q.key].includes(id));
            return true;
        }
        if (el.dataset.wzGrant) {
            const a = el.dataset.wzGrant;
            wiz.grants[a] = !wiz.grants[a];
            el.classList.toggle('on', wiz.grants[a]);
            el.setAttribute('aria-checked', String(wiz.grants[a]));
            return true;
        }
        if (!what) {
            return false;
        }
        if (what === 'cancel') {
            wiz = null;
            drawWizard();
            drawAgentsList();
        } else if (what === 'pick') {
            openPick();
        } else if (what === 'next') {
            await wizNext();
        } else if (what === 'back') {
            if (wiz.stage === 'ask') {
                wiz.i = Math.max(0, wiz.i - 1);
            } else if (wiz.stage === 'plan') {
                wiz.stage = 'bounds';
            } else {
                wiz.stage = 'ask';
                wiz.i = Math.max(0, qsOf().length - 1);
            }
            drawWizard();
        } else if (what === 'edit') {
            wiz.stage = 'ask';
            wiz.i = 0;
            drawWizard();
        } else if (what === 'bounds') {
            wiz.stage = 'bounds';
            drawWizard();
        } else if (what === 'plan') {
            wiz.stage = 'plan';
            drawWizard();
        } else if (what === 'model') {
            el.disabled = true;
            $('#wz-msg').textContent = 'Asking the AI for a plan…';
            const out = await fyx.flowPlan({ words: wiz.answers.ask, useModel: true });
            el.disabled = false;
            if (!out?.ok || !out.plan) {
                $('#wz-msg').textContent = out?.text || 'No plan came back.';
                return true;
            }
            Object.assign(wiz, { stage: 'bounds', plan: out.plan, wants: out.wants || [], blocked: out.blocked || [], never: [], fromModel: true });
            drawWizard();
        } else if (what === 'resume') {
            const r = await fyx.missionResume();
            if (r) {
                M.setup.resumes = [...(M.setup.resumes || []).filter((x) => x.id !== r.id), r];
                wiz.answers.resume = r.id;
                drawWizard();
            }
        } else if (what === 'start') {
            el.disabled = true;
            $('#wz-msg').textContent = 'Starting…';
            const a = wiz.answers;
            const out = wiz.id === 'jobs'
                ? await fyx.missionStart({ roles: a.roles || '', places: a.places || '', remote: a.remote !== 'no', level: a.level || 'entry', skills: a.skills || '', cap: Number(a.cap) || 10, submit: a.submit || 'ask', assist: a.assist || [], resume: a.resume || '', details: a.details || {} })
                : await fyx.flowStart({ plan: wiz.plan, grants: wiz.grants });
            if (!out?.ok) {
                el.disabled = false;
                $('#wz-msg').textContent = out?.text || 'It did not start.';
                return true;
            }
            wiz = null;
            drawWizard();
            toast('Started. The card in the corner shows how it’s going.');
            await loadMissions();
        }
        return true;
    }

    document.addEventListener('input', (e) => {
        if (!wiz || wiz.stage !== 'ask') {
            return;
        }
        const q = qsOf()[wiz.i];
        if (e.target?.dataset?.wzD) {
            wiz.answers.details = { ...(wiz.answers.details || {}), [e.target.dataset.wzD]: e.target.value };
        } else if (e.target?.matches?.('[data-wz-in]') && q) {
            wiz.answers[q.key] = e.target.value;
            const next = $('[data-wz="next"]');
            if (next && q.optional && wiz.i < qsOf().length - 1) {
                next.textContent = e.target.value.trim() ? 'Next' : 'Skip';
            }
        }
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && wiz && wiz.stage === 'ask' && e.target?.closest?.('.wiz') && e.target.matches('input, textarea')) {
            e.preventDefault();
            void wizNext();
        }
    });

    async function agentClick(el) {
        const what = el.dataset.ag;
        const id = el.dataset.id;
        if (what === 'details') {
            openTask = openTask === id ? '' : id;
            drawAgentsList();
            return;
        }
        if (what === 'file') {
            if (!(await fyx.flowOpen(id))) {
                toast('That file is no longer there.');
            }
            return;
        }
        const ok = await fyx.missionAct(id, what);
        if (what === 'stop') {
            toast(ok ? 'Stopped. Nothing more is sent.' : 'It had already stopped.');
        } else if (what === 'resume') {
            toast(ok ? 'Carrying on.' : 'Another task is running; this one waits its turn.');
        } else if (what === 'pause') {
            toast(ok ? 'Pausing after this step.' : 'It is not running.');
        } else if (!ok && !what.startsWith('view:') && !what.startsWith('site:') && !['front', 'monitor', 'remove'].includes(what)) {
            toast('That is no longer waiting.');
        }
        await loadMissions();
        if (page === 'home') {
            drawHome();
        }
    }

    // ---- pages ------------------------------------------------------------------------------------------------------

    function go(p) {
        page = p;
        $$('#nav .pill').forEach((x) => x.classList.toggle('on', x.dataset.p === p));
        $$('.topbar .pill.soft').forEach((x) => x.classList.toggle('on', x.dataset.p === p));
        $$('.page').forEach((s) => s.classList.toggle('on', s.id === `p-${p}`));
        $('#main').scrollTop = 0;
        if (p === 'pc') {
            void loadPc();
        }
        if (p === 'agents') {
            void loadMissions();
        }
    }

    /** A choice of what Fyx calls them: a custom word is saved once it is typed (Enter or leaving the box). */
    async function saveCall(id, custom) {
        if (id === 'custom' && !String(custom || '').trim()) {
            return;
        }
        await fyx.saveLook({ callMe: id, callMeCustom: custom });
        S.callMe = id;
        S.callMeCustom = custom;
    }
    document.addEventListener('change', async (e) => {
        if (e.target?.id === 'callcustom' && e.target.closest('#l-main') && e.target.value.trim()) {
            await saveCall('custom', e.target.value);
            await afterSave();
            toast(`I’ll call you ${e.target.value.trim()}.`);
        }
    });

    // ---- first run and replay ---------------------------------------------------------------------------------------

    const STEPS = [
        () => `<div class="orb"></div><h2>Hi, I'm Fyx</h2><p>Your sidekick on the desktop: ask anything, keep reminders, and let me do the boring work. It takes about 30 seconds.</p><button class="btn" data-next>Set me up</button>`,
        () => `<h2>What should I call you?</h2><p>Pick what feels right. I’m here to help, so you’re the boss. Change it any time in Customize.</p>${callChips(obPick.call || S.callMe || 'name', obPick.callCustom ?? S.callMeCustom)}<button class="btn" data-next>Continue</button>`,
        () => `<h2>Should I talk out loud?</h2><p>I always show the words. Your call, and you can change it any time.</p><div class="opts" data-opts="talk"><button class="opt${obPick.talk !== 'no' ? ' on' : ''}" data-v="yes"><b>Yes, talk to me</b><small>The natural voice runs on this computer (${S.voiceMb || 156} MB, once)</small></button><button class="opt${obPick.talk === 'no' ? ' on' : ''}" data-v="no"><b>No, text only</b><small>Quiet. I will just show words.</small></button></div><button class="btn" data-next>Continue</button>`,
        () => `<h2>Talk to me for free</h2><p>You get ${S.voiceFree?.limit || 20} free voice requests a day with nothing to set up. A free Groq key removes the limit.</p><div class="opts" data-opts="keys"><button class="opt${obPick.keys !== 'own' ? ' on' : ''}" data-v="free"><b>Start with the free ones</b><small>Nothing to set up</small></button><button class="opt${obPick.keys === 'own' ? ' on' : ''}" data-v="own"><b>Add my own free key</b><small>About a minute; opens Groq's page</small></button></div><button class="btn" data-next>Continue</button>`,
        () => `<h2>Where should I sit?</h2><p>You can change it any time in Customize.</p><div class="opts" data-opts="rest"><button class="opt${(obPick.rest || 'island') === 'island' ? ' on' : ''}" data-v="island"><b>Island</b><small>A small pill at the top, never under the menu bar</small></button><button class="opt${obPick.rest === 'notch' ? ' on' : ''}" data-v="notch"><b>Notch</b><small>Joins the top edge</small></button><button class="opt${obPick.rest === 'line' ? ' on' : ''}" data-v="line"><b>Thin bar</b><small>Quietest</small></button><button class="opt${obPick.rest === 'off' ? ' on' : ''}" data-v="off"><b>Nothing on screen</b><small>Call me with ${esc(keys().bar)}</small></button></div><button class="btn" data-next>Continue</button>`,
        () => `<h2>You stay in charge</h2><p>I show you what I am about to do and wait for your yes before I change anything. I only look at your screen when you press ${esc(keys().show)}.</p><div class="opts" data-opts="agent"><button class="opt${(obPick.agent || 'always') === 'always' ? ' on' : ''}" data-v="always"><b>Show FreeAgentCoder's work</b><small>On the island while it works</small></button><button class="opt${obPick.agent === 'needs' ? ' on' : ''}" data-v="needs"><b>Only when it needs me</b><small>Quieter</small></button></div><button class="btn" data-next>Looks good</button>`,
        () => `<div class="orb"></div><h2>You're all set</h2><p>Press ${esc(keys().bar)} anywhere to ask me something. This window is always here when you want to see or change anything.</p><button class="btn" data-next>Open my dashboard</button>`,
    ];

    function openOb() {
        $('#ob').classList.remove('off');
        drawOb();
    }

    function drawOb() {
        const c = $('#obcard');
        c.innerHTML = STEPS[obAt]() + `<div class="steps">${STEPS.map((_, i) => `<i class="${i <= obAt ? 'on' : ''}"></i>`).join('')}</div><div class="ob-foot"><button class="linkbtn" data-skip>${D.setupDone === false ? 'Skip setup' : 'Close'}</button><span class="sub">${obAt + 1} of ${STEPS.length}</span></div>`;
        $$('[data-opts]', c).forEach((group) => $$('.opt', group).forEach((o) => (o.onclick = () => {
            obPick[group.dataset.opts] = o.dataset.v;
            obTouched.add(group.dataset.opts);
            $$('.opt', group).forEach((x) => x.classList.toggle('on', x === o));
        })));
        $$('[data-call]', c).forEach((b) => (b.onclick = () => {
            obPick.call = b.dataset.call;
            obTouched.add('call');
            $$('[data-call]', c).forEach((x) => x.classList.toggle('on', x === b));
            $('#callcustom', c).classList.toggle('off', b.dataset.call !== 'custom');
            if (b.dataset.call === 'custom') {
                $('#callcustom', c).focus();
            }
        }));
        const custom = $('#callcustom', c);
        if (custom) {
            custom.oninput = () => {
                obPick.callCustom = custom.value;
                obTouched.add('call');
            };
        }
        $('[data-next]', c).onclick = () => void nextStep();
        $('[data-skip]', c).onclick = () => void finishOb();
    }

    async function nextStep() {
        // What was chosen on this step is saved as the step is left, so a closed window loses nothing. Run again from
        // Help, a step the person did not touch saves nothing (it used to put talk, the island and the agent card back
        // to their first-run choices).
        const first = D.setupDone === false;
        const keep = (group) => first || obTouched.has(group);
        if (obAt === 1) {
            if (keep('call')) {
                await saveCall(obPick.call || S.callMe || 'name', obPick.callCustom ?? $('#callcustom')?.value);
            }
        } else if (obAt === 2 && !keep('talk')) {
            // Left as it is.
        } else if (obAt === 3 && !keep('keys')) {
            // Left as it is.
        } else if (obAt === 4 && !keep('rest')) {
            // Left as it is.
        } else if (obAt === 5 && !keep('agent')) {
            // Left as it is.
        } else if (obAt === 2) {
            const yes = obPick.talk !== 'no';
            await fyx.setupAct('talk', yes ? 'yes' : 'no');
            if (yes) {
                void fyx.getVoice();
            }
        } else if (obAt === 3 && obPick.keys === 'own') {
            void fyx.openKeysPage();
        } else if (obAt === 4) {
            const rest = obPick.rest || 'island';
            if (rest === 'off') {
                await fyx.floatSet({ float: false });
            } else {
                await fyx.floatSet({ float: true, islandRest: rest });
            }
        } else if (obAt === 5) {
            await fyx.saveAgentMode(obPick.agent || 'always');
        }
        // Not asked about voice keys when voice is off.
        obAt += obAt === 2 && obPick.talk === 'no' ? 2 : 1;
        if (obAt >= STEPS.length) {
            await finishOb();
            return;
        }
        drawOb();
    }

    async function finishOb() {
        $('#ob').classList.add('off');
        if (D.setupDone === false) {
            await fyx.setupAct('done');
            D.setupDone = true;
        }
        obAt = 0;
        obPick = {};
        await load(true);
        go('home');
    }

    // ---- what the person presses ------------------------------------------------------------------------------------

    async function afterSave() {
        await load(true);
    }

    document.addEventListener('click', async (e) => {
        const el = e.target.closest('button');
        if (!el) {
            return;
        }
        // The job hunt's questions keep their answers on the page until Start; nothing there is saved before it.
        if ((wiz && el.closest('#a-new') && (await wizClick(el))) || (el.dataset.wzPick && (await wizClick(el)))) {
            return;
        }
        if (el.dataset.agNew !== undefined) {
            openIntake();
            return;
        }
        if (el.dataset.find) {
            findGo(el.dataset.find, el.dataset.mark || '');
            return;
        }
        if (el.dataset.ag) {
            await agentClick(el);
            return;
        }
        if (el.dataset.p) {
            go(el.dataset.p);
            return;
        }
        if (el.dataset.f) {
            filter = el.dataset.f;
            drawWork();
            return;
        }
        if (el.dataset.call && el.closest('#l-main')) {
            $$('#l-main [data-call]').forEach((x) => x.classList.toggle('on', x === el));
            const box = $('#l-main #callcustom');
            box.classList.toggle('off', el.dataset.call !== 'custom');
            if (el.dataset.call === 'custom') {
                box.focus();
                return;
            }
            await saveCall(el.dataset.call);
            await afterSave();
            return;
        }
        if (el.dataset.rt) {
            const what = el.dataset.rt;
            const out = await fyx.routine(what, el.dataset.id || '');
            R = (await fyx.routine('list')) || R;
            drawRoutines();
            toast(what === 'run' ? out?.reply || 'Done.' : what === 'remove' ? 'Shortcut removed.' : 'Forgotten. Your shortcuts stay.');
            return;
        }
        if (el.dataset.tog) {
            const key = el.dataset.tog;
            const on = !el.classList.contains('on');
            el.classList.toggle('on', on);
            el.setAttribute('aria-checked', on ? 'true' : 'false');
            if (['startAtLogin', 'showOnOpen', 'wakeWord'].includes(key)) {
                await toggles({ [key]: on });
            } else if (key === 'float' || key === 'islandRotate') {
                await fyx.floatSet({ [key]: on });
            } else if (key === 'updateAuto') {
                await fyx.update(on ? 'auto-on' : 'auto-off');
            } else {
                await fyx.saveLook({ [key]: on });
            }
            await afterSave();
            return;
        }
        const group = el.closest('[data-seg]');
        if (group && el.dataset.v !== undefined) {
            const key = group.dataset.seg;
            const v = el.dataset.v;
            if (key === 'islandRest') {
                await fyx.floatSet({ float: true, islandRest: v });
            } else if (key === 'appearance') {
                await fyx.saveLook({ appearance: v });
            } else if (key === 'widgetLook') {
                if (v === 'off') {
                    await toggles({ widget: false });
                } else {
                    if (!S.widget) {
                        await toggles({ widget: true });
                    }
                    await fyx.saveLook({ widgetLook: v });
                }
            } else if (key === 'islandFace') {
                await fyx.floatSet({ islandFace: v });
            } else if (key === 'talk') {
                await fyx.saveVoice({ talk: v === 'yes' });
                if (v === 'yes' && !S.voiceReady) {
                    void fyx.getVoice();
                }
            } else if (key === 'face') {
                await fyx.saveLook({ face: v });
            } else if (key === 'agentMode') {
                await fyx.saveAgentMode(v);
            }
            await afterSave();
            return;
        }
        if (el.dataset.pc) {
            fyx.healthFix(el.dataset.id, el.dataset.pc);
            toast(el.dataset.pc === 'fix' ? 'Fyx is looking. It shows you what it would do and waits for your yes.' : 'Left alone for today.');
            setTimeout(() => {
                void load(true);
                if (page === 'pc') {
                    void loadPc();
                }
            }, 500);
            return;
        }
        if (el.dataset.job) {
            const out = await fyx.job(el.dataset.job, el.dataset.id);
            if (out?.text) {
                toast(out.text);
            }
            await afterSave();
            return;
        }
        if (el.dataset.todo) {
            await fyx.toggleTodo(el.dataset.todo);
            await afterSave();
            return;
        }
        if (el.dataset.mail) {
            fyx.openMail(Number(el.dataset.mail));
            return;
        }
        const act = el.dataset.act;
        if (act === 'allow' || act === 'allow-rest' || act === 'deny') {
            const done = await fyx.agentAct(act, el.dataset.key);
            // Said only when it happened: an ask that was already answered elsewhere says so.
            toast(done === false ? 'That was already answered.' : act === 'deny' ? 'Denied.' : 'Allowed.');
            setTimeout(() => void afterSave(), 700);
        } else if (act === 'slow' || act === 'space') {
            fyx.dashAct(act);
        } else if (act === 'bar') {
            fyx.dashAct('bar');
        } else if (act === 'today') {
            fyx.dashAct('today');
        } else if (act === 'settings' || act === 'keys') {
            fyx.dashAct('settings');
        } else if (act === 'dotall') {
            await fyx.saveLook({ writeDot: true });
            toast('The writing dot shows in every chat app again.');
            await afterSave();
        } else if (act === 'privacy') {
            fyx.openLink('privacy');
        } else if (act === 'update') {
            toast('Checking for updates…');
            toast(updateWords(await fyx.update('check')) || 'Checked for updates.');
            await afterSave();
        }
    });

    $('#askchip').onclick = () => fyx.dashAct('bar');
    // "+ New task" starts an agent task (the owner, 12 Dec 2026: it only opened the bar).
    $('#newtask').onclick = () => {
        go('agents');
        openIntake();
    };
    $('#ag-new').onclick = () => openIntake();
    fyx.onMissions?.((list) => {
        M.list = Array.isArray(list) ? list : M.list;
        drawAgents();
        if (page === 'home') {
            drawHome();
        } else if (page === 'work') {
            drawWork();
        }
    });
    $('#bell').onclick = () => fyx.dashAct('today');
    $('#moon').onclick = async () => {
        const dark = document.documentElement.dataset.theme === 'dark';
        await fyx.saveLook({ appearance: dark ? 'light' : 'dark' });
        await afterSave();
    };
    $('#replay').onclick = () => {
        obAt = 0;
        // Run again, the steps show what is set now, not the first-run defaults.
        obPick = { call: S.callMe || 'name', callCustom: S.callMeCustom, talk: S.talk ? 'yes' : 'no', rest: S.float === false ? 'off' : S.islandRest || 'island', agent: S.agentCard === 'needs' ? 'needs' : 'always' };
        obTouched = new Set();
        openOb();
    };
    $('#h-fac').onclick = () => fyx.openLink('freeagentcoder');
    $('#h-priv').onclick = () => fyx.openLink('privacy');

    // The main process can ask for a page (the tray's Settings, a notification).
    fyx.dashOnPage((p) => {
        if (p === 'setup') {
            // The tray's "Run the setup again": the same as Help's Replay setup.
            go('home');
            $('#replay').click();
        } else if (p === 'agents:new') {
            go('agents');
            openIntake('jobs');
        } else if (['home', 'agents', 'work', 'pc', 'vault', 'look', 'help', 'ctl'].includes(p)) {
            go(p);
        }
    });
    fyx.onRefresh(() => loaded && void load());

    // Kept fresh while it is in front; a window nobody looks at does nothing.
    setInterval(() => {
        if (!document.hidden && loaded && $('#ob').classList.contains('off')) {
            void load();
            if (page === 'pc') {
                void loadPc();
            }
        }
    }, 5000);
    setInterval(() => !document.hidden && ringTick(), 1000);
    document.addEventListener('visibilitychange', () => !document.hidden && loaded && void load());

    void load();
})();
