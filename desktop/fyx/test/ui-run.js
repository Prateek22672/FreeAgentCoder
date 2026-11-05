'use strict';

/**
 * `npm run test:ui`: the real app, in a folder of its own, with every button in every state pressed. Nothing leaves the
 * test: links, the network, the microphone and the screen grab are replaced, and the person's own settings and to-dos are
 * never touched. After each press it asks: does the page still answer, did any error show, did the keyboard focus go to
 * the desktop, did the widget rise over an app, and do the other buttons still work?
 */

const { BrowserWindow, ipcMain, screen, shell } = require('electron');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = async function uiTest(m) {
    const problems = new Map();
    const opened = [];
    const openedWhole = [];
    const counts = { pressed: 0, views: 0, covered: [] };
    const problem = (where, what) => {
        const key = `${what} (${where})`;
        problems.set(key, (problems.get(key) || 0) + 1);
    };

    shell.openExternal = async (url) => {
        opened.push(String(url).split('?')[0]);
        openedWhole.push(String(url));
    };
    global.fetch = async () => {
        throw new Error('no network in the test');
    };
    for (const [name, answer] of [['fyx:capture', true], ['fyx:getVoice', { ok: true }], ['fyx:wakeTest', { wakeState: 'off' }], ['fyx:wakeOff', true], ['fyx:transcribe', { text: 'hi' }], ['fyx:speak', { ok: false }]]) {
        ipcMain.removeHandler(name);
        ipcMain.handle(name, () => answer);
    }
    ipcMain.removeAllListeners('fyx:quit');
    ipcMain.on('fyx:quit', () => opened.push('quit pressed'));

    const watched = new WeakSet();
    const watch = (wc, name) => {
        if (watched.has(wc)) {
            return;
        }
        watched.add(wc);
        wc.on('console-message', (e, level, message) => {
            const kind = typeof e?.level === 'string' ? e.level : level;
            if (kind === 'error' || kind === 3) {
                problem(name, `page error: ${String(e?.message ?? message).slice(0, 160)}`);
            }
        });
        wc.on('render-process-gone', (_e, d) => problem(name, `page crashed: ${d.reason}`));
        wc.on('unresponsive', () => problem(name, 'page stopped responding'));
    };
    const js = (wc, code, ms = 3000) => Promise.race([wc.executeJavaScript(code), wait(ms).then(() => { throw new Error('no answer'); })]);
    const prepare = (wc) => js(wc, `(() => {
        window.addEventListener('error', (e) => console.error('uncaught ' + e.message));
        window.addEventListener('unhandledrejection', (e) => console.error('unhandled ' + (e.reason && e.reason.message || e.reason)));
        navigator.mediaDevices.getUserMedia = async () => { throw new Error('no microphone in the test'); };
        return true; })()`);

    /** What can be pressed in this page now, and whether a press at its middle would really reach it. */
    // A card waiting behind the top of the stack cannot be pressed, and is not meant to be.
    const buttonsIn = (wc, scope = 'body') => js(wc, `[...document.querySelectorAll(${JSON.stringify(`${scope} button`)})].filter((b) => !b.closest('[inert]')).map((b, i) => {
        const r = b.getBoundingClientRect();
        const x = r.x + r.width / 2, y = r.y + r.height / 2;
        const at = document.elementFromPoint(x, y);
        return { i, x, y, seen: r.width > 0 && r.height > 0, reached: !!at && (at === b || b.contains(at) || at.contains(b)), disabled: b.disabled, act: b.dataset.act || b.dataset.do || b.id || b.className, a: b.dataset.a || '', v: b.dataset.v || '', text: (b.title || b.textContent || '').trim().slice(0, 28) };
    })`);
    const press = async (wc, x, y) => {
        counts.pressed++;
        wc.sendInputEvent({ type: 'mouseMove', x: Math.round(x), y: Math.round(y) });
        wc.sendInputEvent({ type: 'mouseDown', x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 });
        wc.sendInputEvent({ type: 'mouseUp', x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 });
    };

    // A stand-in for the app the person is working in: over the widget, and in front.
    let appWin;
    const openApp = async () => {
        const b = m.widget ? m.widget.getBounds() : { x: 900, y: 40 };
        appWin = new BrowserWindow({ x: b.x - 80, y: b.y + 70, width: 300, height: 240, frame: false, title: 'Fyx UI test', backgroundColor: '#334455' });
        await appWin.loadURL('data:text/html,<body style="margin:0;background:#334455;color:#fff;font:13px sans-serif">The app in front (test)</body>');
        appWin.focus();
        await wait(250);
    };
    /** Back in the app, for sure: Windows takes a moment, and the checks read which window has the keyboard. */
    const appInFront = async () => {
        for (let i = 0; i < 8 && desk.foreground()?.hwnd !== desk.handleOf(appWin); i++) {
            appWin.focus();
            await wait(100);
        }
    };

    /** The checks after every press. */
    const check = async (where, wc, { keyboard = false, before } = {}) => {
        const started = Date.now();
        for (const [name, w] of [['widget', m.widget], ['card', m.win], ['button', m.floater]]) {
            if (w && !desk.pressable(w)) {
                await wait(300);
                if (!desk.pressable(w)) {
                    problem(where, `the ${name} cannot take the mouse: it looks fine and no press reaches it`);
                }
            }
        }
        await new Promise((r) => setImmediate(r));
        if (Date.now() - started > 600) {
            problem(where, 'the app froze for a moment');
        }
        if (!wc.isDestroyed()) {
            await js(wc, '1 + 1').catch(() => problem(where, 'page stopped answering'));
        }
        const front = desk.foreground();
        // Only if the press is what moved it: another window taking the focus meanwhile says nothing about Fyx.
        const ownFocus = before === undefined || before === desk.handleOf(appWin);
        if (before !== undefined && !ownFocus) {
            counts.notOurs = (counts.notOurs || 0) + 1;
        }
        if (ownFocus && front?.desktop) {
            problem(where, 'keyboard focus went to the desktop');
        }
        // Nothing going on, nothing moving: the fast logo and the racing border were this.
        if (!wc.isDestroyed()) {
            const look = await js(wc, "({ mood: document.body.dataset.mood, voice: !!state.voice, busy: document.body.classList.contains('busy'), rib: (() => { const r = document.querySelector('.sphere .rib'); return r ? getComputedStyle(r).animationPlayState : 'none'; })() })").catch(() => null);
            if (look && look.mood === 'thinking' && !look.voice) {
                problem(where, 'it looks busy with nothing happening');
            }
            if (look && !look.mood && !look.busy && look.rib === 'running') {
                problem(where, 'the sphere spins with nothing happening');
            }
        }
        if (ownFocus && !keyboard && m.widget && !m.widget.isDestroyed() && front?.hwnd === desk.handleOf(m.widget)) {
            problem(where, 'the widget took the keyboard without being asked');
        }
        if (m.widget && !m.widget.isDestroyed() && m.widget.isVisible() && desk.depth(desk.handleOf(m.widget)) < desk.depth(desk.handleOf(appWin))) {
            problem(where, 'the widget rose over the app');
        }
    };
    const { desk } = m;

    const NOW = () => Date.now();
    const LIVE_ID = '11111111-2222-4333-8444-555555555555';
    const setLive = (status) => {
        fs.mkdirSync(m.FILES.live, { recursive: true });
        const file = path.join(m.FILES.live, `${LIVE_ID}.json`);
        if (!status) {
            fs.rmSync(file, { force: true });
        } else {
            fs.writeFileSync(file, JSON.stringify({ v: 1, window: LIVE_ID, at: NOW(), focused: true, focusedAt: NOW(), task: 'Build the navbar and routing', project: 'bakery', folder: 'C:\\Work\\bakery', startedAt: NOW() - 200_000, steps: 6, ...status }));
        }
    };
    const TODOS = [{ id: 't1', text: 'Reply to the reviews', done: false, at: NOW() - 3000 }, { id: 't2', text: 'Record the demo', done: false, at: NOW() - 2000, dueAt: NOW() + 25 * 60_000 }, { id: 't3', text: 'Fix the login error', done: false, at: NOW() - 1000 }, { id: 't4', text: 'Send the invoice', done: true, at: NOW() - 9000, doneAt: NOW() - 500 }];
    const setTodos = (list) => fs.writeFileSync(m.FILES.todos, JSON.stringify(list));

    const VIEWS = [
        { name: 'nothing yet', live: null, todos: [] },
        { name: 'to-dos, no task', live: null, todos: TODOS },
        { name: 'working', live: { state: 'working', doing: 'Editing Navbar.tsx', estimate: { low: 3, high: 7 } }, todos: TODOS },
        { name: 'waiting for an OK', live: { state: 'waiting', approval: { id: 'a1', label: 'Run npm install', dangerous: false } }, todos: TODOS },
        { name: 'done', live: { state: 'done', endedAt: NOW() - 30_000, files: 4, preview: 'http://localhost:5173/' }, todos: TODOS },
        { name: 'paused', live: { state: 'paused', endedAt: NOW() - 30_000 }, todos: [] },
        { name: 'failed', live: { state: 'failed', endedAt: NOW() - 30_000 }, todos: [] },
        { name: 'small', size: 's', live: { state: 'working', doing: 'Editing Navbar.tsx' }, todos: TODOS },
        { name: 'large', size: 'l', live: { state: 'working', doing: 'Editing Navbar.tsx', estimate: { low: 3, high: 7 } }, todos: TODOS },
        { name: 'minimised', mini: true, live: null, todos: TODOS },
    ];

    const resetWidget = async (view) => {
        m.hide();
        m.saveSettings({ widget: true, widgetHiddenUntil: 0, widgetMin: !!view.mini, widgetSize: view.size || 'm', widgetLocked: false });
        setTodos(view.todos);
        setLive(view.live);
        let fresh = false;
        if (!m.widget || m.widget.isDestroyed()) {
            m.createWidget();
            fresh = true;
            for (let i = 0; i < 40 && !m.widgetReady; i++) {
                await wait(100);
            }
        } else if (!m.widget.isVisible()) {
            m.createWidget();
        }
        m.placeWidget();
        const wc = m.widget.webContents;
        watch(wc, 'widget');
        if (fresh) {
            await prepare(wc);
        }
        m.tellNow();
        wc.send('fyx:open', { mode: 'widget', auto: false, data: await m.today(), layout: m.widgetLayout(), shortcut: 'Ctrl+Alt+Space' });
        await js(wc, 'state.focus = null; state.breathe = null; state.breakOffer = false; state.caption = null; state.toast = null; state.toAgent = false; state.askTalk = false; true');
        await wait(160);
        await appInFront();
        return wc;
    };

    /** The symptom reported: after a press, the other buttons no longer did anything. */
    const othersStillWork = async (where, wc, view) => {
        if (view.mini || wc.isDestroyed() || !m.widget?.isVisible()) {
            return;
        }
        // Inside a breather the screen is the breather, with its own Done.
        if (await js(wc, 'state.breathe ? 1 : 0').catch(() => 0)) {
            return;
        }
        const dots = await js(wc, `(() => { const b = document.querySelector('[data-act="wmenu"]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`).catch(() => null);
        if (!dots) {
            return;
        }
        const before = m.winMode === 'wmenu';
        await press(wc, dots.x, dots.y);
        await wait(220);
        if ((m.winMode === 'wmenu') === before) {
            problem(where, 'the other buttons stopped working');
        }
        if (m.winMode === 'wmenu') {
            m.hide();
            await wait(120);
        }
    };

    /** The real window, as Windows has it: did it draw anything at all? */
    const drewSomething = async (where) => {
        const image = await m.widget.webContents.capturePage();
        const data = image.toBitmap();
        let least = 255;
        let most = 0;
        for (let i = 0; i < data.length; i += 41) {
            least = Math.min(least, data[i]);
            most = Math.max(most, data[i]);
        }
        if (!data.length || most - least < 40) {
            problem(where, 'the widget drew nothing');
        }
        const parts = await js(m.widget.webContents, "document.getElementById('content').querySelectorAll('button').length");
        if (!parts) {
            problem(where, 'the widget has no buttons');
        }
    };

    const KEYBOARD = new Set(['newtask', 'addtodo', 'notoagent', 'wrestore']);
    const testWidget = async () => {
        for (const view of VIEWS) {
            counts.views++;
            let wc = await resetWidget(view);
            await wait(250);
            await drewSomething(view.name);
            // What the main tile has to say fits in it, at every size and in every state.
            if (!view.mini) {
                const tile = await js(wc, "(() => { const t = document.querySelector('.bt.hero'); return t ? { need: t.scrollHeight, has: t.clientHeight, what: [...t.querySelectorAll('button')].filter((b) => b.getBoundingClientRect().bottom > t.getBoundingClientRect().bottom + 1).map((b) => b.textContent.trim()) } : null; })()");
                if (tile && (tile.need > tile.has + 1 || tile.what.length)) {
                    problem(view.name, `the main tile is cut off: needs ${tile.need}, has ${tile.has}${tile.what.length ? `, and hides ${tile.what.join(', ')}` : ''}`);
                }
            }
            const list = await buttonsIn(wc);
            for (const b of list) {
                if (!b.seen) {
                    continue;
                }
                wc = await resetWidget(view);
                // Named from what is on the page now: a message left over would shift the list made before it went.
                const now = (await buttonsIn(wc))[b.i];
                if (!now?.seen) {
                    continue;
                }
                const where = `${view.name}: ${now.act}${now.a ? `/${now.a}` : ''}`;
                if (!now.reached) {
                    counts.covered.push(where);
                }
                const before = desk.foreground()?.hwnd;
                await press(wc, now.x, now.y);
                await wait(260);
                await check(where, wc, { keyboard: KEYBOARD.has(now.act), before });
                await othersStillWork(where, wc, view);
                await appInFront();
            }
        }
    };

    const testMenu = async () => {
        counts.views++;
        // The widget's smallest size: the menu is the same size whatever the widget's is, and all of it is there.
        const view = VIEWS.find((v) => v.size === 's') || VIEWS[2];
        let wc = await resetWidget(view);
        const open = async () => {
            wc = await resetWidget(view);
            await wait(150);
            if (m.winMode !== 'wmenu') {
                await m.toggleWidgetMenu();
            }
            await wait(280);
            return m.win.webContents;
        };
        const page = await open();
        watch(page, 'the widget menu');
        const list = await buttonsIn(page, '.wmenu');
        const whole = await js(page, "(() => { const c = document.getElementById('content'); return { full: c.scrollHeight, shown: c.clientHeight, width: innerWidth }; })()");
        if (!list.length) {
            problem('the widget menu', 'nothing to press in it');
        }
        if (whole.full > whole.shown + 1) {
            problem('the widget menu', `cut off: ${whole.full} tall in ${whole.shown}`);
        }
        for (const b of list) {
            if (!b.reached) {
                problem('the widget menu', `cannot be pressed: ${b.act} ${b.v || b.text}`);
            }
        }
        for (const b of list) {
            const inMenu = await open();
            const now = (await buttonsIn(inMenu, '.wmenu'))[b.i];
            if (!now?.seen) {
                continue;
            }
            const where = `menu: ${b.act} ${b.v || b.text}`;
            const before = desk.foreground()?.hwnd;
            await press(inMenu, now.x, now.y);
            await wait(900);
            await check(where, wc, { before });
            if (m.winMode !== 'wmenu') {
                await othersStillWork(where, wc, view);
            }
            await appInFront();
        }
        if (m.winMode === 'wmenu') {
            m.hide();
        }
        await testResize();
    };

    /** Every change of size takes its time and passes through sizes in between, and ends exactly right. */
    const testResize = async () => {
        const view = VIEWS.find((v) => v.size === 'm') || VIEWS[0];
        const wc = await resetWidget(view);
        for (const [action, value, name] of [['size', 'l', 'to large'], ['size', 's', 'to small'], ['min', '', 'minimised'], ['restore', '', 'back'], ['size', 'm', 'to medium']]) {
            const start = m.widget.getBounds();
            const seen = new Set();
            let hidden = false;
            const began = Date.now();
            await m.widgetAction(action, value);
            while (Date.now() - began < 1050) {
                const b = m.widget.getBounds();
                seen.add(`${b.width}x${b.height}`);
                hidden = hidden || (await js(wc, "document.body.classList.contains('morphing')").catch(() => false));
                await wait(25);
            }
            const end = m.widget.getBounds();
            const want = m.widgetBounds();
            // A pixel either way is the screen's own rounding at 150%.
            if (Math.abs(end.width - want.width) > 1 || Math.abs(end.height - want.height) > 1 || Math.abs(end.x - want.x) > 1 || Math.abs(end.y - want.y) > 1) {
                problem(`size ${name}`, `ended at ${JSON.stringify(end)}, not ${JSON.stringify(want)}`);
            }
            if (start.width !== end.width && seen.size < 5) {
                problem(`size ${name}`, `jumped: only ${seen.size} sizes on the way`);
            }
            if (!hidden) {
                problem(`size ${name}`, 'nothing faded on the way');
            }
            if (await js(wc, "document.body.classList.contains('morphing')")) {
                problem(`size ${name}`, 'it stayed faded');
            }
            await check(`size ${name}`, wc);
        }
    };

    /** The flow as reported: New task, type, send; then everything else still has to work. */
    const testNewTask = async () => {
        counts.views++;
        const view = VIEWS[1];
        const wc = await resetWidget(view);
        const tile = (await buttonsIn(wc)).find((b) => b.act === 'newtask');
        await press(wc, tile.x, tile.y);
        await wait(350);
        await check('new task', wc, { keyboard: true });
        const box = await js(wc, "({ focused: document.activeElement && document.activeElement.id, place: document.getElementById('ask').placeholder, chip: !!document.querySelector('.bto') })");
        if (box.focused !== 'ask') {
            problem('new task', 'the cursor is not in the box');
        }
        if (!box.chip) {
            problem('new task', 'it does not show the task goes to VS Code');
        }
        const inboxFiles = () => (fs.existsSync(m.FILES.inbox) ? fs.readdirSync(m.FILES.inbox) : []);
        for (const f of inboxFiles()) {
            fs.rmSync(path.join(m.FILES.inbox, f), { force: true });
        }
        // VS Code open with the project: to that window, at once.
        setLive({ state: 'idle', task: undefined });
        await js(wc, "document.getElementById('ask').value = 'build a pricing page'; true");
        const send = (await buttonsIn(wc)).find((b) => b.act === 'send');
        await press(wc, send.x, send.y);
        await wait(500);
        await check('new task sent', wc, { keyboard: true });
        const sent = inboxFiles();
        if (sent.length !== 1 || !sent[0].startsWith(LIVE_ID)) {
            problem('new task', `the task did not reach the window: ${sent.join(',') || 'nothing sent'}`);
        } else {
            const command = JSON.parse(fs.readFileSync(path.join(m.FILES.inbox, sent[0]), 'utf8'));
            const secret = fs.readFileSync(m.FILES.key, 'utf8').trim();
            if (command.action !== 'queue' || command.text !== 'build a pricing page' || command.sig !== require('../lib/inbox').signCommand(command, secret)) {
                problem('new task', 'the task was not sent properly signed');
            }
        }
        fs.rmSync(path.join(m.FILES.inbox, sent[0] || 'none'), { force: true });
        // VS Code closed: left for the window that opens, and VS Code started.
        setLive(null);
        const startedBefore = m.started.length;
        await js(wc, "state.toAgent = true; render(); document.getElementById('ask').value = 'build it later'; true");
        await wait(150);
        const send2 = (await buttonsIn(wc)).find((b) => b.act === 'send');
        await press(wc, send2.x, send2.y);
        await wait(500);
        if (!inboxFiles().some((f) => f.startsWith('any.'))) {
            problem('new task', 'with VS Code closed the task was lost');
        }
        if (m.started.length === startedBefore) {
            problem('new task', 'with VS Code closed it was not started');
        }
        for (const f of inboxFiles()) {
            fs.rmSync(path.join(m.FILES.inbox, f), { force: true });
        }
        await othersStillWork('after a new task', wc, view);
        // Back in the app: the keyboard goes back too, and nothing is left behind.
        await appInFront();
        await wait(200);
        await check('back in the app', wc);
    };

    /** What the agent did and said shows by itself, with where it is connected. */
    const testResults = async () => {
        counts.views++;
        const view = { ...VIEWS[0], live: { state: 'idle', task: undefined, project: 'pack2', folder: 'C:\\Work\\pack2', recent: [{ task: 'hi', state: 'answered', reply: 'Hi! What should we work on in pack2?', at: NOW() - 60_000 }] } };
        const wc = await resetWidget(view);
        await wait(300);
        const shown = await js(wc, "({ conn: document.querySelector('.bconn')?.textContent || '', title: document.querySelector('.recent .htitle')?.textContent || '', reply: document.querySelector('.recent .hreply')?.textContent || '', state: document.querySelector('.rstate')?.textContent || '' })");
        if (!/Connected · pack2/.test(shown.conn)) {
            problem('results', `the connection does not say the project: ${shown.conn}`);
        }
        if (shown.title !== 'hi' || !/What should we work on/.test(shown.reply) || !/Answered/.test(shown.state)) {
            problem('results', `the last task did not show: ${JSON.stringify(shown)}`);
        }
        // And it changes by itself as the agent goes, without touching the box being typed in.
        await js(wc, "document.getElementById('ask').value = 'half typed'; true");
        setLive({ state: 'working', doing: 'Editing App.tsx', project: 'pack2', folder: 'C:\\Work\\pack2' });
        await wait(2400);
        const during = await js(wc, "({ working: !!document.querySelector('.hero.working'), busy: document.body.classList.contains('busy'), rib: getComputedStyle(document.querySelector('.sphere .rib')).animationPlayState, kept: document.getElementById('ask').value })");
        if (!during.working || !during.busy || during.rib !== 'running' || during.kept !== 'half typed') {
            problem('results', `a running task did not show by itself: ${JSON.stringify(during)}`);
        }
        setLive({ state: 'idle', task: undefined, project: 'pack2', folder: 'C:\\Work\\pack2', recent: [{ task: 'Build the page', state: 'done', reply: 'Added the page.', files: 3, preview: 'http://localhost:5173/', at: NOW() }] });
        await wait(2400);
        const after = await js(wc, "({ busy: document.body.classList.contains('busy'), rib: getComputedStyle(document.querySelector('.sphere .rib')).animationPlayState, title: document.querySelector('.recent .htitle')?.textContent, see: !!document.querySelector('[data-a=\"preview\"]') })");
        if (after.busy || after.rib !== 'paused' || after.title !== 'Build the page' || !after.see) {
            problem('results', `the finished task did not show: ${JSON.stringify(after)}`);
        }
        const see = (await buttonsIn(wc)).find((b) => b.a === 'preview');
        const before = opened.length;
        await press(wc, see.x, see.y);
        await wait(300);
        if (!opened.slice(before).includes('http://localhost:5173/')) {
            problem('results', 'See it did not open the page');
        }
    };

    /** Typing an answerable question: the reply shows with no voice and no key, and asking for a key opens the page. */
    const testAsking = async () => {
        counts.views++;
        const view = VIEWS[1];
        const wc = await resetWidget(view);
        const ask = async (text) => {
            await js(wc, `document.getElementById('ask').value = ${JSON.stringify(text)}; true`);
            const send = (await buttonsIn(wc)).find((b) => b.act === 'send');
            await press(wc, send.x, send.y);
            await wait(500);
        };
        await ask('hi');
        const reply = await js(wc, "document.querySelector('.bsheet .reply')?.textContent || ''");
        if (!reply) {
            problem('asking', 'the reply did not show');
        }
        const before = opened.length;
        await ask('get a groq key');
        if (!opened.slice(before).some((u) => u.includes('console.groq.com/keys'))) {
            problem('asking', 'asking for a key did not open the page');
        }
        await check('asking', wc);
    };

    const testCard = async (mode, extra = {}) => {
        counts.views++;
        const open = async () => {
            setTodos(TODOS);
            await m.show(mode, false, false, extra);
            await wait(260);
        };
        await open();
        const wc = m.win.webContents;
        watch(wc, `${mode} card`);
        const list = await buttonsIn(wc);
        for (const b of list) {
            await open();
            const now = (await buttonsIn(wc))[b.i];
            if (!now?.seen || now.disabled) {
                continue;
            }
            const where = `${mode} card: ${b.act}${b.v ? ` ${b.v}` : ''}`;
            await press(wc, now.x, now.y);
            await wait(240);
            await js(wc, '1 + 1').catch(() => problem(where, 'page stopped answering'));
            if (desk.foreground()?.desktop) {
                problem(where, 'keyboard focus went to the desktop');
            }
        }
        m.hide();
        await wait(120);
    };

    /** Mail that matters, as it would really arrive: an exam today with its login, a holiday tomorrow, and an offer. */
    const smartInbox = () => {
        const stamp = (ms) => new Date(ms).toUTCString().replace(/^\w+, (\d+) (\w+) (\d+) ([\d:]+) GMT$/, (_m, d, mo, y, t) => `${String(d).padStart(2, '0')}-${mo}-${y} ${t} +0000`);
        const sent = stamp(Date.now() - 30 * 60 * 1000);
        const raw = (from, subject, body, extra = []) => [`From: ${from}`, `Subject: ${subject}`, ...extra, 'Content-Type: text/plain; charset=utf-8', '', ...body].join('\r\n');
        return [
            { uid: 21, flags: '\\Seen', date: sent, id: '1790000000000000021', raw: raw('Shop <offers@shop.example>', '50% off today only', ['Sale ends today. Unsubscribe here.'], ['List-Unsubscribe: <mailto:u@shop.example>']) },
            { uid: 22, flags: '', date: sent, id: '1790000000000000022', raw: raw('College Office <office@college.example>', 'Notice for students', ['Tomorrow is a holiday, the college will be closed.']) },
            { uid: 23, flags: '', labels: '"\\\\Important"', date: sent, id: '1790000000000000023', raw: raw('Exam Cell <exams@mhtechin.example>', 'Your online assessment', ['Your assessment is today at 11:59 PM.', 'Login ID: CAND-7781', 'Password: Xy7!pq42', 'Start here: https://www.mhtechin.example/assessment/v4/']) },
            { uid: 24, flags: '\\Seen', date: sent, id: '1790000000000000024', raw: raw('Maya Rao <maya@example.com>', 'Lunch?', ['Shall we eat on Friday?']) },
        ];
    };

    /** The stack: going through it by wheel, by hand and by its dots; choosing its widgets; and that drawing keeps things in place. */
    const testStack = async () => {
        const where = 'stack';
        counts.views++;
        m.saveSettings({ widgets: undefined });
        let wc = await resetWidget({ name: 'stack', size: 'm', live: null, todos: TODOS });
        await js(wc, "state.stackTop = ''; state.editing = false; state.answer = null; render()");
        await wait(200);
        const top = () => js(wc, "document.querySelector('.ocard[data-d=\"0\"]')?.dataset.card || ''");
        const cards = () => js(wc, "[...document.querySelectorAll('.ocard')].map((c) => c.dataset.card)");
        const box = () => js(wc, "(() => { const r = document.getElementById('ostack')?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2, h: r.height } : null; })()");
        const shown = await cards();
        if (JSON.stringify(shown) !== JSON.stringify(['now', 'mail', 'next', 'projects'])) {
            problem(where, `not the widgets it starts with: ${shown}`);
        }
        if (await top() !== 'now') {
            problem(where, 'what is happening now is not on top');
        }
        if ((await js(wc, "document.querySelectorAll('.ocard:not([data-d=\"0\"])').length")) !== await js(wc, "document.querySelectorAll('.ocard[inert]').length")) {
            problem(where, 'a card behind the top one can still be pressed');
        }
        if (!/linear\(/.test(await js(wc, "getComputedStyle(document.querySelector('.ocard')).transitionTimingFunction"))) {
            problem(where, 'the cards do not move on the spring');
        }
        // Drawing again changes what changed, and nothing else.
        const same = await js(wc, "(async () => { const stack = document.getElementById('ostack'); const input = document.getElementById('ask'); input.value = 'half a thought'; await render(); return { stack: stack === document.getElementById('ostack'), input: input === document.getElementById('ask'), typed: document.getElementById('ask').value }; })()");
        if (!same.stack || !same.input || same.typed !== 'half a thought') {
            problem(where, `drawing again threw things away: ${JSON.stringify(same)}`);
        }
        await js(wc, "document.getElementById('ask').value = ''");
        const at = await box();
        // By the wheel, one card for each turn however fast it spins.
        wc.sendInputEvent({ type: 'mouseWheel', x: Math.round(at.x), y: Math.round(at.y), deltaX: 0, deltaY: -120 });
        wc.sendInputEvent({ type: 'mouseWheel', x: Math.round(at.x), y: Math.round(at.y), deltaX: 0, deltaY: -120 });
        await wait(450);
        const afterWheel = await top();
        if (afterWheel === 'now') {
            problem(where, 'the wheel did not move the stack');
        }
        // By its dots.
        const dot = (await buttonsIn(wc)).find((b) => b.act === 'stackto' && b.v === 'next');
        if (!dot?.reached) {
            problem(where, `the dot for a card cannot be pressed: ${JSON.stringify(dot)}`);
        } else {
            await press(wc, dot.x, dot.y);
            await wait(300);
            if (await top() !== 'next') {
                problem(where, `its dot did not bring the card up: ${await top()}`);
            }
        }
        // By hand: dragged up far enough it goes on, and what was under the finger is not pressed.
        const dragFrom = await box();
        const drag = async (by) => {
            const x = Math.round(dragFrom.x);
            const y = Math.round(dragFrom.y);
            wc.sendInputEvent({ type: 'mouseMove', x, y });
            wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
            for (let i = 1; i <= 6; i++) {
                wc.sendInputEvent({ type: 'mouseMove', x, y: y + Math.round((by * i) / 6), button: 'left', modifiers: ['leftButtonDown'] });
                await wait(16);
            }
            wc.sendInputEvent({ type: 'mouseUp', x, y: y + by, button: 'left', clickCount: 1 });
            await wait(350);
        };
        await drag(-80);
        if (await top() !== 'projects') {
            problem(where, `dragging up did not go to the next card: ${await top()}`);
        }
        await drag(70);
        if (await top() !== 'next') {
            problem(where, `dragging down did not go back: ${await top()}`);
        }
        await drag(-8);
        if (await top() !== 'next') {
            problem(where, 'a small nudge moved the stack');
        }
        if ((m.settings().todos || []).some?.((t) => t.done)) {
            problem(where, 'a drag pressed what was under it');
        }
        // Every card, on top, at every size: what it offers can be pressed.
        for (const size of ['s', 'm', 'l']) {
            wc = await resetWidget({ name: 'stack', size, live: null, todos: TODOS });
            for (const id of shown) {
                await js(wc, `state.stackTop = ${JSON.stringify(id)}; render()`);
                await wait(120);
                const inside = await js(wc, "[...document.querySelectorAll('.ocard[data-d=\"0\"] button')].map((b) => { const r = b.getBoundingClientRect(); const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { act: b.dataset.act, ok: !!at && (at === b || b.contains(at) || at.closest('button') === b), bottom: r.bottom }; })");
                for (const b of inside) {
                    if (!b.ok && b.bottom < (await js(wc, 'innerHeight')) - 50) {
                        problem(where, `at size ${size}, ${id}: ${b.act} cannot be pressed`);
                    }
                }
            }
            if (process.env.FYX_SHOT) {
                await js(wc, "state.stackTop = 'next'; render()");
                await wait(800);
                fs.writeFileSync(path.join(process.env.FYX_SHOT, `stack-${size}.png`), (await wc.capturePage()).toPNG());
            }
        }
        // Held: the widgets to choose from.
        wc = await resetWidget({ name: 'stack', size: 'm', live: null, todos: TODOS });
        const held = await box();
        wc.sendInputEvent({ type: 'mouseMove', x: Math.round(held.x), y: Math.round(held.y) });
        wc.sendInputEvent({ type: 'mouseDown', x: Math.round(held.x), y: Math.round(held.y), button: 'left', clickCount: 1 });
        await wait(750);
        wc.sendInputEvent({ type: 'mouseUp', x: Math.round(held.x), y: Math.round(held.y), button: 'left', clickCount: 1 });
        await wait(500);
        if (!(await js(wc, "!!document.querySelector('.oedit')"))) {
            problem(where, 'holding the stack did not open its widgets');
        }
        if (process.env.FYX_SHOT) {
            fs.writeFileSync(path.join(process.env.FYX_SHOT, 'stack-edit.png'), (await wc.capturePage()).toPNG());
        }
        const act = async (name, v) => {
            await js(wc, `document.querySelector('.oedit [data-act=${JSON.stringify(name)}]${v ? `[data-v=${JSON.stringify(v)}]` : ''}')?.scrollIntoView({ block: 'center' })`);
            await wait(120);
            const b = (await buttonsIn(wc, '.oedit')).find((x) => x.act === name && (v === undefined || x.v === v));
            if (!b?.reached) {
                problem(where, `cannot press ${name} ${v}: ${JSON.stringify(b)}`);
                return;
            }
            await press(wc, b.x, b.y);
            await wait(350);
        };
        await act('wadd', 'clock');
        if (!m.settings().widgets?.includes('clock')) {
            problem(where, `adding a widget was not kept: ${m.settings().widgets}`);
        }
        await act('wremove', 'projects');
        if (m.settings().widgets?.includes('projects')) {
            problem(where, 'removing a widget was not kept');
        }
        // Dragged by its grip, a row changes place.
        const before = [...m.settings().widgets];
        const grip = await js(wc, "(() => { const r = document.querySelector('[data-grip=\"now\"]').getBoundingClientRect(); const row = document.querySelector('[data-row=\"now\"]').offsetHeight; return { x: r.x + r.width / 2, y: r.y + r.height / 2, row }; })()");
        wc.sendInputEvent({ type: 'mouseMove', x: Math.round(grip.x), y: Math.round(grip.y) });
        wc.sendInputEvent({ type: 'mouseDown', x: Math.round(grip.x), y: Math.round(grip.y), button: 'left', clickCount: 1 });
        for (let i = 1; i <= 5; i++) {
            wc.sendInputEvent({ type: 'mouseMove', x: Math.round(grip.x), y: Math.round(grip.y + ((grip.row + 8) * i) / 5), button: 'left', modifiers: ['leftButtonDown'] });
            await wait(20);
        }
        wc.sendInputEvent({ type: 'mouseUp', x: Math.round(grip.x), y: Math.round(grip.y + grip.row + 8), button: 'left', clickCount: 1 });
        await wait(400);
        if (m.settings().widgets?.[1] !== 'now' || m.settings().widgets?.[0] !== before[1]) {
            problem(where, `dragging by the grip did not change the order: ${before} -> ${m.settings().widgets}`);
        }
        await act('wdone', undefined);
        if (await js(wc, "!!document.querySelector('.oedit')")) {
            problem(where, 'Done did not close it');
        }
        if (!(await cards()).includes('clock')) {
            problem(where, 'the widget added is not in the stack');
        }
        // A widget in the stack is not also beside it, and with a single card nothing shows behind it.
        if (await js(wc, "document.querySelectorAll('.oclock').length") !== 1) {
            problem(where, 'the clock is on it twice');
        }
        m.saveSettings({ widgets: ['now'] });
        await m.refreshSoon?.();
        wc = await resetWidget({ name: 'stack', size: 'm', live: null, todos: TODOS });
        if (await js(wc, "document.querySelectorAll('.odot').length")) {
            problem(where, 'dots with only one card');
        }
        m.saveSettings({ widgets: undefined });
    };

    /** Updates in Settings, against a little server: offered, fetched, ready, and refused when not signed. */
    const testUpdates = async () => {
        const crypto = require('node:crypto');
        const http = require('node:http');
        const os = require('node:os');
        const zlib = require('node:zlib');
        const where = 'updates';
        counts.views++;
        const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
        const code = Buffer.from('new code');
        const packed = zlib.brotliCompressSync(code);
        const sha = (x) => crypto.createHash('sha256').update(x).digest('hex');
        // Electron treats a file called .asar as a folder, except through this.
        const plainFs = require('original-fs');
        const resources = fs.mkdtempSync(path.join(os.tmpdir(), 'fyx-res-'));
        const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fyx-upd-'));
        plainFs.writeFileSync(path.join(resources, 'app.asar'), 'old code');
        const { partsPrint } = require('../lib/update');
        const parts = partsPrint(path.join(resources, 'app.asar.unpacked'));
        let feedBody = '';
        const server = http.createServer((req, res) => {
            res.end(req.url === '/feed' ? feedBody : packed);
        });
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        const base = `http://127.0.0.1:${server.address().port}`;
        const sign = (manifest, key = privateKey) => {
            const payload = JSON.stringify(manifest);
            return JSON.stringify({ payload, signature: crypto.sign(null, Buffer.from(payload), key).toString('base64') });
        };
        const quits = [];
        // These tests have no network, on purpose. This reaches the little server here and nothing else.
        const fetcher = (url) => new Promise((resolve, reject) => {
            http.get(url, (res) => {
                const parts = [];
                res.on('data', (part) => parts.push(part));
                res.on('end', () => resolve(new Response(Buffer.concat(parts), { status: res.statusCode })));
            }).on('error', reject);
        });
        m.startUpdater({ how: 'installed', version: '0.8.0', electron: 'test', resources, folder, feed: `${base}/feed`, key: publicKey.export({ type: 'spki', format: 'pem' }), fetcher, run: () => ({ unref() {} }), onQuit: () => quits.push(1) });
        try {
            await m.show('settings');
            await wait(400);
            const card = m.win.webContents;
            watch(card, 'settings card');
            await js(card, "state.settingsTab = 'more'; render()");
            await wait(400);
            const text = () => js(card, "document.querySelector('.field')?.textContent || ''");
            const pressIt = async (name) => {
                const b = (await buttonsIn(card)).find((x) => x.act === name);
                if (!b?.reached) {
                    problem(where, `cannot press ${name}: ${JSON.stringify(b)} in ${await text()}`);
                    return false;
                }
                await press(card, b.x, b.y);
                await wait(700);
                return true;
            };
            feedBody = sign({ version: '0.8.0', full: { url: `${base}/x`, size: 1, sha256: 'x' } });
            await pressIt('updcheck');
            if (!/You have the latest/.test(await text())) {
                problem(where, `nothing newer was not said: ${await text()} because ${m.updater.now().why}`);
            }
            const other = crypto.generateKeyPairSync('ed25519').privateKey;
            feedBody = sign({ version: '9.0.0', full: { url: `${base}/x`, size: 1, sha256: 'x' } }, other);
            await pressIt('updcheck');
            if (!/not signed/.test(await text())) {
                problem(where, `an unsigned update was not refused: ${await text()}`);
            }
            feedBody = sign({ version: '0.9.0', notes: 'Better things', patch: { url: `${base}/p`, size: packed.length, sha256: sha(packed), unpackedSha256: sha(code), electron: 'test', parts }, full: { url: `${base}/x`, size: 1, sha256: 'x' } });
            await pressIt('updcheck');
            if (!/0\.9\.0 is here/.test(await text()) || !/Better things/.test(await text())) {
                problem(where, `a new version was not offered: ${await text()}`);
            }
            if (process.env.FYX_SHOT) {
                fs.writeFileSync(path.join(process.env.FYX_SHOT, 'update-offer.png'), (await m.win.webContents.capturePage()).toPNG());
            }
            await pressIt('updgo');
            if (!/is ready/.test(await text())) {
                problem(where, `it did not get ready: ${await text()}`);
            }
            if (plainFs.readFileSync(path.join(resources, 'app.asar'), 'utf8') !== 'old code' || fs.readFileSync(path.join(resources, 'app.asar.next'), 'utf8') !== 'new code') {
                problem(where, 'the code was changed before the restart, or the new code is wrong');
            }
            await pressIt('updrestart');
            if (!quits.length) {
                problem(where, 'Restart did not close Fyx');
            }
        } finally {
            server.close();
            fs.rmSync(resources, { recursive: true, force: true });
            fs.rmSync(folder, { recursive: true, force: true });
            m.startUpdater();
            m.hide();
            await wait(250);
        }
    };

    const testSmartMail = async () => {
        const { fakeImap } = require('./fake-imap');
        const where = 'smart mail';
        const server = await fakeImap({ user: 'maya@example.com', password: 'abcdefghijklmnop', mails: smartInbox() });
        process.env.FYX_TEST_IMAP = String(server.port);
        counts.views++;
        try {
            const page = m.win.webContents;
            const connected = await page.executeJavaScript("window.fyx.mail('connect', { user: 'maya@example.com', password: 'abcdefghijklmnop' })");
            if (!connected.ok) {
                problem(where, `could not connect: ${connected.error}`);
            }
            await m.checkMail();
            await wait(300);
            const top = m.mailTop();
            if (top[0]?.kind !== 'exam' || !top[0].urgent || !/^Exam today at 11:59 PM$/.test(top[0].headline)) {
                problem(where, `the exam is not on top: ${JSON.stringify(top[0]).slice(0, 200)}`);
            }
            if (!top.some((t) => t.kind === 'holiday' && /tomorrow/.test(t.headline))) {
                problem(where, 'the holiday tomorrow was not noticed');
            }
            if (top.some((t) => /50% off/.test(t.subject)) || top.some((t) => t.subject === 'Lunch?')) {
                problem(where, 'an offer or an ordinary mail was pushed forward');
            }
            // The exam and the holiday; never the offer or the lunch.
            const told = [...(m.settings().mailTold || [])].sort();
            if (JSON.stringify(told) !== JSON.stringify([22, 23])) {
                problem(where, `told about the wrong mails: ${JSON.stringify(told)}`);
            }

            // Asked about it: the main point first, with the mail one press away. Nothing opens by itself.
            let wc = await resetWidget({ name: 'mail', size: 'm', live: null, todos: TODOS });
            await js(wc, "state.toAgent = false; ask('any new mails today?', false)");
            await wait(400);
            const told2 = await js(wc, "({ reply: document.querySelector('.bsheet .reply')?.textContent || '', point: document.querySelector('.mpoint')?.textContent || '', buttons: [...document.querySelectorAll('.mailpoint .bbtn')].map((b) => b.textContent), box: (() => { const r = document.querySelector('.bsheet')?.getBoundingClientRect(); return r ? [r.top, r.bottom, innerHeight] : []; })() })");
            if (!/new today\. First: Exam today at 11:59 PM, from Exam Cell/.test(told2.reply)) {
                problem(where, `the answer is not the main point: ${told2.reply} ${await js(wc, "document.querySelector('.bsheet')?.textContent || ''")}`);
            }
            if (!/assessment/.test(told2.point) || /Xy7!pq42|CAND-7781/.test(JSON.stringify(told2))) {
                problem(where, `the main point is wrong, or shows the login: ${JSON.stringify(told2).slice(0, 240)}`);
            }
            if (!/^Read more/.test(told2.buttons[0] || '') || told2.buttons[1] !== 'All mail') {
                problem(where, `no way to the mail under the point: ${JSON.stringify(told2.buttons)}`);
            }
            if (m.winMode === 'mail') {
                problem(where, 'asking about the mail opened it by itself');
            }
            if (process.env.FYX_SHOT) {
                fs.writeFileSync(path.join(process.env.FYX_SHOT, 'mail-answer.png'), (await wc.capturePage()).toPNG());
            }
            // At every size the widget can ask at, the button under the point can be pressed.
            for (const size of ['s', 'm', 'l']) {
                const sized = await resetWidget({ name: 'mail', size, live: null, todos: TODOS });
                await js(sized, "ask('any new mails today?', false)");
                await wait(1600);
                const more = (await buttonsIn(sized)).find((b) => b.act === 'mailmore' && /^Read more/.test(b.text));
                const box = await js(sized, "(() => { const r = document.querySelector('.bsheet')?.getBoundingClientRect(); return r ? [Math.round(r.top), Math.round(r.bottom), innerHeight] : []; })()");
                if (!more?.reached || more.y > box[2] || box[1] > box[2]) {
                    problem(where, `Read more cannot be pressed at size ${size}: ${JSON.stringify({ more, box })}`);
                }
                if (process.env.FYX_SHOT) {
                    fs.writeFileSync(path.join(process.env.FYX_SHOT, `mail-answer-${size}.png`), (await sized.capturePage()).toPNG());
                }
            }
            wc = await resetWidget({ name: 'mail', size: 'm', live: null, todos: TODOS });
            await js(wc, "ask('any new mails today?', false)");
            await wait(400);
            // With work set to go to VS Code, the question is still for Fyx.
            await js(wc, "state.toAgent = true; ask('any new mails today?', false)");
            await wait(600);
            if (!(await js(wc, "!!document.querySelector('.mailpoint')"))) {
                problem(where, `a question about the mail went to VS Code: ${await js(wc, "document.querySelector('.bsheet')?.textContent || ''")}`);
            }
            // None of it is in what a model would be told next.
            const told3 = JSON.stringify(m.context().history);
            if (/assessment|Exam Cell|11:59|Xy7!pq42/.test(told3)) {
                problem(where, `what a mail says is in the conversation a model sees: ${told3.slice(0, 240)}`);
            }
            const pressMore = (await buttonsIn(wc)).find((b) => b.act === 'mailmore' && /^Read more/.test(b.text));
            if (!pressMore) {
                problem(where, 'no Read more button to press');
            } else {
                await press(wc, pressMore.x, pressMore.y);
                await wait(700);
                if (m.winMode !== 'mail') {
                    problem(where, `Read more did not open the mail: ${m.winMode}`);
                }
                const opened = await js(m.win.webContents, "document.querySelector('.mail')?.textContent || ''");
                if (!/assessment/i.test(opened)) {
                    problem(where, `Read more opened something else: ${opened.slice(0, 160)}`);
                }
                await m.show('bar', false);
                await wait(200);
            }
            // "Read more", said or typed, means that mail too.
            await m.win.webContents.executeJavaScript("window.fyx.ask('read more', {})");
            await wait(700);
            if (m.winMode !== 'mail') {
                problem(where, `"read more" did not open the mail: ${m.winMode}`);
            }
            await m.show('bar', false);
            await wait(200);

            // Nothing running: the exam is the main thing to see, and the holiday sits beside it.
            wc = await resetWidget({ name: 'mail', size: 'm', live: null, todos: TODOS });
            await wait(200);
            const seen = await js(wc, "({ hero: document.querySelector('.bt.hero')?.textContent || '', mail: !!document.querySelector('.mailhero'), side: [...document.querySelectorAll('.bmail')].map((b) => b.textContent), hello: document.querySelector('.bhello h2')?.textContent || '' })");
            if (!seen.mail || !/Your online assessment/.test(seen.hero)) {
                problem(where, `not the main tile with nothing running: ${seen.hero.slice(0, 120)}`);
            }
            if (!/Exam today at 11:59 PM/.test(seen.hello)) {
                problem(where, `not said at the top: ${seen.hello}`);
            }
            if (!seen.side.some((t) => /Notice for students/.test(t))) {
                problem(where, 'the holiday is not beside it');
            }

            // Working in VS Code: both show, the task and the exam.
            wc = await resetWidget({ name: 'mail', size: 'm', live: { state: 'working', doing: 'Editing Navbar.tsx' }, todos: TODOS });
            await wait(200);
            const both = await js(wc, "({ working: !!document.querySelector('.bt.hero.working'), exam: [...document.querySelectorAll('.bmail.urgent')].some((b) => /assessment/.test(b.textContent)) })");
            if (!both.working || !both.exam) {
                problem(where, `the task and the exam do not both show: ${JSON.stringify(both)}`);
            }

            // Small, with a task running: a line above the one tile.
            wc = await resetWidget({ name: 'mail', size: 's', live: { state: 'working', doing: 'Editing Navbar.tsx' }, todos: TODOS });
            await wait(200);
            if (!(await js(wc, "!!document.querySelector('.bstrip') && /Exam today/.test(document.querySelector('.bstrip').textContent)"))) {
                problem(where, 'small size does not say it');
            }
            const small = await js(wc, "(() => { const t = document.querySelector('.bt.hero'); const c = document.getElementById('content'); const s = document.querySelector('.bstrip'); return { need: t.scrollHeight, has: t.clientHeight, page: c.scrollHeight, shown: c.clientHeight, strip: s.scrollHeight, stripHas: s.clientHeight }; })()");
            if (small.need > small.has + 1 || small.page > small.shown + 1 || small.strip > small.stripHas + 1) {
                problem(where, `small size is cut off: ${JSON.stringify(small)}`);
            }

            // Pressed: the card opens on that mail with the login, the password hidden.
            wc = await resetWidget({ name: 'mail', size: 'm', live: null, todos: TODOS });
            await wait(200);
            const button = (await buttonsIn(wc)).find((b) => b.act === 'mailtop');
            await press(wc, button.x, button.y);
            await wait(900);
            if (m.winMode !== 'mail') {
                problem(where, `pressing it did not open the mail: ${m.winMode}`);
            }
            const card = m.win.webContents;
            watch(card, 'mail card');
            const details = await js(card, "[...document.querySelectorAll('.mdetail code')].map((c) => c.textContent)");
            if (!details.includes('CAND-7781') || details.includes('Xy7!pq42') || !details.includes('••••••••')) {
                problem(where, `the login is not shown as it should be: ${JSON.stringify(details)}`);
            }
            if (/Xy7!pq42/.test(await js(card, "document.querySelector('.mail').textContent"))) {
                problem(where, 'the password shows in the mail text while it is hidden');
            }
            const reveal = (await buttonsIn(card, '.mail')).find((b) => b.act === 'mailreveal');
            await press(card, reveal.x, reveal.y);
            await wait(200);
            if (!(await js(card, "[...document.querySelectorAll('.mdetail code')].map((c) => c.textContent)")).includes('Xy7!pq42')) {
                problem(where, 'Show does not show the password');
            }
            const before = openedWhole.length;
            const link = (await buttonsIn(card, '.mail')).find((b) => b.act === 'maillink');
            await press(card, link.x, link.y);
            await wait(200);
            if (!openedWhole.slice(before).includes('https://www.mhtechin.example/assessment/v4/')) {
                problem(where, `the link did not open: ${openedWhole.slice(before)}`);
            }
            if ((await card.executeJavaScript("window.fyx.mail('link', { url: 'https://evil.example/' })")).ok) {
                problem(where, 'a link that was not in the mail could be opened');
            }

            // Asked for: looked for by the words and the site.
            await m.show('mail', false, false, { mail: { view: 'list', words: ['mhtechin', 'exam'] } });
            await wait(1400);
            const rows = await js(card, "[...document.querySelectorAll('.mrowmail')].map((r) => r.textContent)");
            if (rows.some((r) => /Xy7!pq42/.test(r))) {
                problem(where, 'the password shows in the list');
            }
            if (rows.length !== 1 || !/assessment/.test(rows[0])) {
                problem(where, `looking for it found the wrong mail: ${JSON.stringify(rows).slice(0, 200)}`);
            }

            // Nothing of a mail is kept: not the password, not its words.
            await wait(700);
            const kept = `${JSON.stringify(m.settings())}${fs.readFileSync(path.join(process.env.FYX_TEST_HOME, 'fyx-log.txt'), 'utf8')}`;
            if (/Xy7!pq42|CAND-7781|online assessment|abcdefghijklmnop/.test(kept)) {
                problem(where, 'something from a mail was kept in the settings or the log');
            }
            // A second look says nothing new.
            await m.checkMail();
            if ((m.settings().mailTold || []).length !== told.length) {
                problem(where, 'told about the same mail twice');
            }
        } finally {
            m.hide();
            m.saveSettings({ mail: null, mailTold: [] });
            await m.checkMail();
            delete process.env.FYX_TEST_IMAP;
            await server.close().catch(() => {});
        }
    };

    /** Mail from start to end against a server that answers like Gmail: connecting, the list, a mail, writing, and every button. */
    const testMail = async () => {
        const { fakeImap } = require('./fake-imap');
        const server = await fakeImap({ user: 'maya@example.com', password: 'abcdefghijklmnop' });
        process.env.FYX_TEST_IMAP = String(server.port);
        const where = 'mail';
        const pressAct = async (wc, act, v) => {
            const b = (await buttonsIn(wc, '.mail')).find((x) => x.act === act && (v === undefined || x.v === String(v)));
            if (!b?.seen) {
                problem(where, `no button for ${act}`);
                return false;
            }
            if (!b.reached) {
                problem(where, `cannot be pressed: ${act}`);
            }
            await press(wc, b.x, b.y);
            return true;
        };
        const everyButton = async (wc, reopen) => {
            const list = await buttonsIn(wc, '.mail');
            for (const b of list) {
                await reopen();
                const now = (await buttonsIn(wc, '.mail'))[b.i];
                if (!now?.seen || now.disabled || ['mailconnect', 'mailoff'].includes(now.act)) {
                    continue;
                }
                await press(wc, now.x, now.y);
                await wait(320);
                await js(wc, '1 + 1').catch(() => problem(`mail: ${b.act}`, 'page stopped answering'));
            }
        };
        try {
            counts.views++;
            m.saveSettings({ mail: null });
            await m.show('mail', false, false, { mail: { view: 'list' } });
            const wc = m.win.webContents;
            watch(wc, 'mail card');
            await wait(500);
            if (!(await js(wc, "!!document.getElementById('m-pass')"))) {
                problem(where, 'with nothing connected it does not ask to connect');
            }
            await js(wc, "document.getElementById('m-user').value = 'maya@example.com'; document.getElementById('m-pass').value = 'wrong-password-here'; true");
            await pressAct(wc, 'mailconnect');
            await wait(700);
            if (!/App Password/.test(await js(wc, "document.querySelector('.said.warn')?.textContent || ''"))) {
                problem(where, 'a wrong password did not say what to do');
            }
            if (m.settings().mail) {
                problem(where, 'a wrong password was kept');
            }
            await everyButton(wc, async () => {
                await m.show('mail', false, false, { mail: { view: 'connect' } });
                await wait(160);
            });
            await m.show('mail', false, false, { mail: { view: 'connect' } });
            await wait(200);
            await js(wc, "document.getElementById('m-user').value = 'maya@example.com'; document.getElementById('m-pass').value = 'abcd efgh ijkl mnop'; true");
            await pressAct(wc, 'mailconnect');
            await wait(1000);
            const kept = JSON.stringify(m.settings().mail || {});
            if (!m.settings().mail?.secret || kept.includes('abcdefghijklmnop')) {
                problem(where, 'the App Password was not kept encrypted');
            }
            // The mail is in two tabs: what matters, and the rest, with nothing lost between them.
            const tabRows = async (tab) => {
                await pressAct(wc, 'mailtab', tab);
                await wait(300);
                return js(wc, "[...document.querySelectorAll('.mrowmail')].map((r) => r.textContent.trim())");
            };
            const importantRows = await tabRows('important');
            const rows = [...importantRows, ...(await tabRows('regular'))];
            if (rows.length !== 3 || !rows.some((r) => /Maya Rao/.test(r) && /Lunch on Friday/.test(r))) {
                problem(where, `the list is wrong: ${JSON.stringify(rows).slice(0, 200)}`);
            }
            if (!(await js(wc, "[...document.querySelectorAll('.mrowmail')].some((r) => r.classList.contains('unread') && /Lunch on Friday/.test(r.textContent))"))) {
                problem(where, 'an unread mail is not marked');
            }
            await tabRows(importantRows.some((r) => /Invoice/.test(r)) ? 'important' : 'regular');
            await pressAct(wc, 'mailopen', 12);
            await wait(700);
            const body = await js(wc, "document.querySelector('.mbody')?.textContent || ''");
            if (!/Hello there & welcome/.test(body) || /alert|<p>/.test(body)) {
                problem(where, `the mail reads wrong: ${body.slice(0, 120)}`);
            }
            if (await js(wc, "!!document.querySelector('.mbody script, .mbody img, .mbody a, .mbody b')")) {
                problem(where, 'a mail put something of its own on the page');
            }
            await pressAct(wc, 'mailgmail');
            await wait(120);
            await pressAct(wc, 'mailreply');
            await wait(200);
            if ((await js(wc, "document.getElementById('m-subject').value")) !== 'Re: Invoice') {
                problem(where, 'a reply has the wrong subject');
            }
            await js(wc, "document.getElementById('m-body').value = 'Thanks & see you'; true");
            const before = openedWhole.length;
            await pressAct(wc, 'mailsend');
            await wait(250);
            const link = openedWhole.slice(before).find((x) => x.includes('mail.google.com'));
            if (!link || new URL(link).searchParams.get('to') !== 'joaquin@example.com' || new URL(link).searchParams.get('body') !== 'Thanks & see you') {
                problem(where, `the email did not open filled in: ${link}`);
            }
            for (const kind of ['mail', 'whatsapp']) {
                await everyButton(wc, async () => {
                    await m.show('mail', false, false, { mail: { view: 'draft', user: 'maya@example.com', draft: { kind, to: '', subject: '', body: 'Hello' } } });
                    await wait(160);
                });
            }
            await everyButton(wc, async () => {
                await m.show('mail', false, false, { mail: { view: 'list' } });
                await wait(500);
            });
            const sent = server.commands.filter((c) => !/^(LOGIN|EXAMINE "INBOX"|LOGOUT|UID SEARCH \d+:\d+ X-GM-RAW "category:|(UID )?FETCH .*BODY\.PEEK\[\])/.test(c));
            if (sent.length) {
                problem(where, `sent something other than reading: ${sent[0]}`);
            }
            await wait(700);
            const logged = fs.readFileSync(path.join(process.env.FYX_TEST_HOME, 'fyx-log.txt'), 'utf8');
            if (/abcdefghijklmnop|abcd efgh|Lunch on Friday|Hello there/.test(logged)) {
                problem(where, 'a password or a mail reached the log');
            }
            // Settings says who is connected, and never holds what is secret.
            const seen = JSON.stringify(await wc.executeJavaScript('window.fyx.settings()'));
            if (!seen.includes('maya@example.com') || seen.includes(m.settings().mail.secret)) {
                problem(where, 'settings show the wrong thing about the account');
            }
        } finally {
            m.hide();
            m.saveSettings({ mail: null });
            delete process.env.FYX_TEST_IMAP;
            await server.close().catch(() => {});
        }
    };

    const testFloat = async () => {
        counts.views++;
        m.saveSettings({ float: true, floatHiddenUntil: 0 });
        setLive({ state: 'waiting', approval: { id: 'a1', label: 'Run npm install', dangerous: false } });
        m.tellNow();
        if (!m.floater) {
            m.createFloat();
            await wait(900);
        }
        const wc = m.floater.webContents;
        watch(wc, 'floating button');
        const open = async () => {
            m.hide();
            m.saveSettings({ float: true, floatHiddenUntil: 0 });
            if (!m.floater || m.floater.isDestroyed()) {
                m.createFloat();
                await wait(900);
            }
            m.closeFloatMenu();
            m.openFloatMenu();
            await wait(260);
        };
        await open();
        const list = await buttonsIn(m.floater.webContents, '#fmenu');
        for (const b of list) {
            await open();
            const cw = m.floater.webContents;
            const now = (await buttonsIn(cw, '#fmenu'))[b.i];
            if (!now?.seen) {
                continue;
            }
            const where = `floating menu: ${b.act}`;
            await press(cw, now.x, now.y);
            await wait(420);
            if (!cw.isDestroyed()) {
                await js(cw, '1 + 1').catch(() => problem(where, 'page stopped answering'));
            }
            if (desk.foreground()?.desktop) {
                problem(where, 'keyboard focus went to the desktop');
            }
        }
        m.hide();
    };

    /**
     * Every look with every colour, and colours nobody would choose: the text on the accent, the accent on the tiles and the
     * words on the tiles all have to stay readable. Then the pickers themselves.
     */
    const testColours = async () => {
        counts.views++;
        const view = VIEWS[2];
        const wc = await resetWidget(view);
        const bad = await js(wc, `(() => {
            const out = [];
            const strange = ['#ffff00', '#000000', '#ffffff', '#808080', '#00ff00', '#ff0000', '#0000ff', '#3a3a3a', '#c8c8c8'];
            let tried = 0;
            for (const look of LOOKS) {
                for (const hex of [...ACCENTS.map(([h]) => h), ...strange]) {
                    tried++;
                    const tile = heroColour(hex, look);
                    if (contrast(tile, textOn(tile)) < 4.5) out.push(look.id + ' ' + hex + ' words on the main tile ' + contrast(tile, textOn(tile)).toFixed(2));
                }
                document.documentElement.dataset.theme = look.id;
                document.documentElement.style.removeProperty('--h');
                document.documentElement.style.removeProperty('--h-ink');
                const css = getComputedStyle(document.documentElement);
                for (const [name, back, ink, least] of [['words on the card', '--panel', '--ink', 7], ['the main tile', '--h', '--h-ink', 4.5], ['the focus tile', '--f', '--f-ink', 4.5], ['the day tile', '--d', '--d-ink', 4.5], ['buttons', '--a', '--a-ink', 4.5], ['waiting', '--wait', '--wait-ink', 4.5], ['done', '--done', '--done-ink', 4.5], ['failed', '--fail', '--fail-ink', 4.5]]) {
                    const b = css.getPropertyValue(back).trim();
                    const i = css.getPropertyValue(ink).trim();
                    if (!/^#[0-9a-f]{6}$/i.test(b) || !/^#[0-9a-f]{6}$/i.test(i)) out.push(look.id + ' ' + name + ' tokens missing: ' + b + ' ' + i);
                    else if (contrast(b, i) < least) out.push(look.id + ' ' + name + ' ' + contrast(b, i).toFixed(2));
                }
                // The fonts really load.
                document.documentElement.dataset.theme = look.id;
            }
            return { out, tried };
        })()`);
        counts.colours = bad.tried;
        bad.out.slice(0, 12).forEach((b) => problem('colours', b));
        await js(wc, 'applyTheme(state.data.widgetTheme); render(); true');
        if (m.winMode !== 'wmenu') {
            await m.toggleWidgetMenu();
        }
        await wait(300);
        const menuPage = m.win.webContents;
        // Every swatch and dot does what it says, and comes back on the page after a press.
        const dots = (await buttonsIn(menuPage, '.accents')).filter((b) => b.seen);
        const before = await js(wc, "getComputedStyle(document.documentElement).getPropertyValue('--h').trim()");
        const pink = dots.find((b) => b.v === '#ec4899');
        await press(menuPage, pink.x, pink.y);
        await wait(700);
        const after = await js(wc, "getComputedStyle(document.documentElement).getPropertyValue('--h').trim()");
        const fonts = await js(wc, "document.fonts.ready.then(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family))");
        if (!fonts.some((f) => /Outfit/.test(f))) {
            problem('colours', `the font did not load: ${fonts.join(', ')}`);
        }
        if (after === before) {
            problem('colours', 'choosing a colour changed nothing');
        }
        if (m.settings().accent !== '#ec4899') {
            problem('colours', 'the colour was not kept');
        }
        if (m.winMode !== 'wmenu') {
            problem('colours', 'choosing a colour closed the menu, so another cannot be tried');
            await m.toggleWidgetMenu();
            await wait(300);
        }
        await js(menuPage, "(() => { const i = document.getElementById('t-accent'); i.value = '#12ab34'; i.dispatchEvent(new Event('change', { bubbles: true })); return true; })()");
        await wait(350);
        m.hide();
        if (m.settings().accent !== '#12ab34') {
            problem('colours', 'a colour of the person\'s own was not kept');
        }
        for (const look of ['studio', 'night', 'classic']) {
            m.saveSettings({ widgetLook: look, accent: 'auto' });
            await resetWidget(view);
            await js(m.widget.webContents, `applyTheme('${look}'); render(); true`);
            await wait(350);
            await drewSomething(`the ${look} look`);
            const font = await js(m.widget.webContents, "getComputedStyle(document.querySelector('.bhello h2')).fontFamily");
            if (!(look === 'studio' ? /Bricolage/ : /Outfit/).test(font)) {
                problem('colours', `the ${look} look has the wrong font: ${font}`);
            }
        }
        const opacity = await js(wc, "getComputedStyle(document.body).getPropertyValue('--wop').trim()");
        if (Number(opacity) >= 1) {
            problem('colours', 'it is not slightly see-through by default');
        }
        m.saveSettings({ accent: 'auto' });
    };

    /** Every step of the first-run setup, the way a new person walks it. */
    const testSetup = async () => {
        counts.views++;
        fs.writeFileSync(m.FILES.today, JSON.stringify({ version: 1, updatedAt: NOW(), tasks: [], projects: [{ name: 'bakery', folder: 'C:\\Work\\bakery', lastAt: NOW() }], keys: { total: 10, groq: 3, gemini: 2 } }));
        if (!m.win.isVisible() || m.winMode !== 'setup') {
            problem('setup', 'a new person did not get the setup first');
            await m.show('setup');
        }
        await wait(300);
        const wc = m.win.webContents;
        watch(wc, 'setup');
        if (m.widget && m.widget.isVisible()) {
            problem('setup', 'the widget showed before the setup reached it');
        }
        // Someone who already has keys is asked about them; the test picks the choice that asks VS Code nothing.
        for (const step of ['next', 'talk', 'keys', 'next', 'done']) {
            await wait(200);
            const list = await buttonsIn(wc, '.setup');
            // Every button of the step in the window, not cut off below it.
            for (const x of list.filter((y) => y.seen && !y.reached)) {
                problem('setup', `a button is cut off on the step with ${step}: ${x.text}`);
            }
            const b = list.find((x) => x.a === step && x.seen && (step !== 'keys' || x.v === 'free'));
            if (!b) {
                problem('setup', `no ${step} button on this step`);
                break;
            }
            await press(wc, b.x, b.y);
            await wait(450);
            await js(wc, '1 + 1').catch(() => problem('setup', 'page stopped answering'));
        }
        if (!m.settings().setupDone) {
            problem('setup', 'finishing did not finish it');
        }
        for (let i = 0; i < 40 && !m.widgetReady; i++) {
            await wait(100);
        }
        if (!m.widget?.isVisible()) {
            problem('setup', 'no widget after the setup');
        }
    };

    /**
     * A real pointer on the real widget: only on Show Desktop, where it is really what is under the pointer, and nothing
     * is clicked unless Windows says so. The person's windows are put back as they were at the end.
     */
    const testReal = async () => {
        const koffi = require('koffi');
        const lib = koffi.load('user32.dll');
        const dwm = koffi.load('dwmapi.dll');
        koffi.struct('UI_POINT', { x: 'long', y: 'long' });
        const u = {
            at: lib.func('intptr_t __stdcall WindowFromPoint(UI_POINT p)'),
            root: lib.func('intptr_t __stdcall GetAncestor(intptr_t hwnd, uint32_t flags)'),
            getPos: lib.func('bool __stdcall GetCursorPos(_Out_ UI_POINT *p)'),
            setPos: lib.func('bool __stdcall SetCursorPos(int x, int y)'),
            mouse: lib.func('void __stdcall mouse_event(uint32_t flags, uint32_t dx, uint32_t dy, uint32_t data, uintptr_t extra)'),
            key: lib.func('void __stdcall keybd_event(uint8_t vk, uint8_t scan, uint32_t flags, uintptr_t extra)'),
            front: lib.func('intptr_t __stdcall GetForegroundWindow()'),
            setFront: lib.func('bool __stdcall SetForegroundWindow(intptr_t hwnd)'),
            show: lib.func('bool __stdcall ShowWindow(intptr_t hwnd, int cmd)'),
            iconic: lib.func('bool __stdcall IsIconic(intptr_t hwnd)'),
            visible: lib.func('bool __stdcall IsWindowVisible(intptr_t hwnd)'),
            top: lib.func('intptr_t __stdcall GetTopWindow(intptr_t hwnd)'),
            next: lib.func('intptr_t __stdcall GetWindow(intptr_t hwnd, uint32_t cmd)'),
            len: lib.func('int __stdcall GetWindowTextLengthW(intptr_t hwnd)'),
            ex: lib.func('intptr_t __stdcall GetWindowLongPtrW(intptr_t hwnd, int index)'),
            cloaked: dwm.func('int __stdcall DwmGetWindowAttribute(intptr_t hwnd, uint32_t attr, _Out_ int *value, uint32_t size)'),
        };
        const toggle = () => new Promise((r) => execFile('powershell', ['-NoProfile', '-Command', '(New-Object -ComObject Shell.Application).ToggleDesktop()'], () => r()));
        const ours = () => [appWin, m.widget, m.win, m.floater].filter((w) => w && !w.isDestroyed()).map((w) => desk.handleOf(w));
        const showing = () => {
            const list = [];
            for (let h = u.top(0); h; h = u.next(h, 2)) {
                const cloak = [0];
                u.cloaked(h, 14, cloak, 4);
                if (u.visible(h) && !u.iconic(h) && !cloak[0] && u.len(h) > 0 && !(Number(u.ex(h, -20)) & 0x80) && !desk.className(h).match(/Progman|WorkerW|Shell_/) && !ours().includes(h)) {
                    list.push(h);
                }
            }
            return list;
        };
        const report = {};
        const view = VIEWS[1];
        // Clear of a Fyx the person may have running, whose widget would otherwise answer for this one.
        const area = screen.getPrimaryDisplay().workArea;
        m.saveSettings({ widgetPos: { x: area.x + area.width - 480, y: area.y + 150 } });
        const wc = await resetWidget(view);
        await js(wc, "window.__keys = []; addEventListener('keydown', (e) => window.__keys.push(e.keyCode)); true");
        const theirs = showing();
        const theirFront = u.front();
        const was = {};
        u.getPos(was);
        const me = desk.handleOf(m.widget);
        const rectOf = (selector) => js(wc, `(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`);
        const pointOf = (rect) => {
            const b = m.widget.getBounds();
            const p = screen.dipToScreenPoint({ x: b.x + rect.x, y: b.y + rect.y });
            return { x: Math.round(p.x), y: Math.round(p.y) };
        };
        const realClick = async (selector) => {
            const rect = await rectOf(selector);
            if (!rect) {
                return 'not on screen';
            }
            const point = pointOf(rect);
            if (u.root(u.at(point), 2) !== me) {
                return 'something else is there';
            }
            u.setPos(point.x, point.y);
            await wait(120);
            u.mouse(0x2, 0, 0, 0, 0);
            u.mouse(0x4, 0, 0, 0, 0);
            await wait(450);
            return 'clicked';
        };
        const whereFocus = () => {
            const h = u.front();
            return h === me ? 'widget' : desk.className(h);
        };
        try {
            await toggle();
            await wait(1700);
            const centre = pointOf({ x: m.widget.getBounds().width / 2, y: 40 });
            report.onShowDesktop = u.root(u.at(centre), 2) === me;
            if (!report.onShowDesktop) {
                problem('show desktop', 'the widget is not visible on Show Desktop');
            } else if (!process.argv.includes('--real-toggle')) {
                report.newTask = await realClick('[data-act="newtask"]');
                report.afterNewTask = { focus: whereFocus(), box: await js(wc, 'document.activeElement && document.activeElement.id'), chip: await js(wc, "!!document.querySelector('.bto')") };
                u.key(0x7c, 0, 0, 0);
                u.key(0x7c, 0, 2, 0);
                await wait(250);
                report.keyReached = await js(wc, 'window.__keys.length > 0');
                report.menuOpen = [await realClick('[data-act="wmenu"]'), (await wait(280), m.winMode === 'wmenu')];
                report.menuClosed = [await realClick('[data-act="wmenu"]'), (await wait(280), m.winMode === 'wmenu')];
                // Inside the menu, a real press works and leaves it open; a press anywhere else closes it. The keyboard stays put.
                await wait(700);
                await realClick('[data-act="wmenu"]');
                await wait(450);
                const inMenu = await js(m.win.webContents, "(() => { const b = document.querySelector('[data-act=\"wsize\"][data-v=\"l\"]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()").catch(() => null);
                if (inMenu) {
                    const mb = m.win.getBounds();
                    const dip = screen.dipToScreenPoint({ x: mb.x + inMenu.x, y: mb.y + inMenu.y });
                    const point = { x: Math.round(dip.x), y: Math.round(dip.y) };
                    if (u.root(u.at(point), 2) === desk.handleOf(m.win)) {
                        u.setPos(point.x, point.y);
                        await wait(160);
                        u.mouse(0x2, 0, 0, 0, 0);
                        await wait(90);
                        u.mouse(0x4, 0, 0, 0, 0);
                        await wait(1200);
                        report.menuPress = { size: m.settings().widgetSize, stillOpen: m.winMode === 'wmenu', appStayedBack: !theirs.includes(u.root(u.front(), 2)), widget: m.widget.getBounds() };
                    } else {
                        report.menuPress = 'something else is there';
                    }
                }
                report.menuOutside = [await realClick('.bhello'), (await wait(280), m.winMode === 'wmenu')];
                for (const [name, ok] of [['a press in the menu did nothing', report.menuPress?.size === 'l'], ['a press in the menu closed it', report.menuPress?.stillOpen], ['an app came forward from behind the menu', report.menuPress?.appStayedBack], ['a press elsewhere did not close the menu', report.menuOutside[1] === false]]) {
                    if (!ok) {
                        problem('the widget menu, real pointer', name);
                    }
                }
                if (m.winMode === 'wmenu') {
                    m.hide();
                }
                m.saveSettings({ widgetSize: view.size || 'm' });
                m.placeWidget();
                await wait(300);
                const before = m.started.length;
                report.vscode = [await realClick('[data-act="vscode"]'), m.started.length > before];
                report.focus = [await realClick('[data-act="focus"]'), await js(wc, '!!state.focus')];
                report.stillAlive = await js(wc, '1 + 1').catch(() => 'no answer');
                for (const [name, ok] of [['the key did not reach the box', report.keyReached], ['the menu did not open after New task', report.menuOpen[1]], ['the menu did not close', !report.menuClosed[1]], ['VS Code did not open after New task', report.vscode[1]], ['Focus did not start after New task', report.focus[1]]]) {
                    if (!ok) {
                        problem('real pointer', name);
                    }
                }
            }
        } finally {
            u.setPos(was.x, was.y);
            await toggle();
            await wait(1600);
            // Win+D pressed twice, with nothing done in between, has to bring the apps back by itself.
            report.downByThemselves = theirs.filter((h) => u.iconic(h)).length;
            if (process.argv.includes('--real-toggle') && report.downByThemselves) {
                problem('Show Desktop twice', 'the apps did not come back by themselves');
            }
            // Whatever is still minimised goes back; the window that was in front goes back in front.
            for (const h of theirs.slice().reverse()) {
                if (u.iconic(h)) {
                    u.show(h, 4);
                }
            }
            await wait(500);
            u.setFront(theirFront);
            await wait(400);
            report.theirWindows = { before: theirs.length, stillDown: theirs.filter((h) => u.iconic(h)).length };
            if (theirs.length) {
                const widgetDepth = desk.depth(me);
                const topApp = Math.min(...theirs.map((h) => desk.depth(h)));
                report.widgetBehindApps = widgetDepth > topApp;
                if (widgetDepth < topApp) {
                    problem('after Show Desktop', 'the widget stayed over the apps');
                }
            }
            console.log('UI-REAL', JSON.stringify(report));
        }
    };

    /**
     * As reported, with a screenshot: the widget in sight over an app that has the focus, and New task pressed with a real
     * pointer. No Show Desktop here. Nothing is clicked unless Windows says the widget is really what is under the pointer.
     */
    const testRealOverApp = async () => {
        const koffi = require('koffi');
        const lib = koffi.load('user32.dll');
        koffi.struct('OV_POINT', { x: 'long', y: 'long' });
        const u = {
            at: lib.func('intptr_t __stdcall WindowFromPoint(OV_POINT p)'),
            root: lib.func('intptr_t __stdcall GetAncestor(intptr_t hwnd, uint32_t flags)'),
            getPos: lib.func('bool __stdcall GetCursorPos(_Out_ OV_POINT *p)'),
            setPos: lib.func('bool __stdcall SetCursorPos(int x, int y)'),
            mouse: lib.func('void __stdcall mouse_event(uint32_t flags, uint32_t dx, uint32_t dy, uint32_t data, uintptr_t extra)'),
            front: lib.func('intptr_t __stdcall GetForegroundWindow()'),
            key: lib.func('void __stdcall keybd_event(uint8_t vk, uint8_t scan, uint32_t flags, uintptr_t extra)'),
        };
        const report = {};
        const view = VIEWS[1];
        const wc = await resetWidget(view);
        const me = desk.handleOf(m.widget);
        const was = {};
        u.getPos(was);
        // Into the state in the screenshot: the widget over the app, the app with the focus.
        m.pauseDesk(true);
        m.widget.unhookWindowMessage(0x46);
        m.widget.moveTop();
        await appInFront();
        m.widget.moveTop();
        m.widget.hookWindowMessage(0x46, () => {});
        await wait(300);
        const pointOf = (rect) => {
            const b = m.widget.getBounds();
            const p = screen.dipToScreenPoint({ x: b.x + rect.x, y: b.y + rect.y });
            return { x: Math.round(p.x), y: Math.round(p.y) };
        };
        const realClick = async (selector) => {
            const rect = await js(wc, `(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`);
            if (!rect) {
                return 'not on screen';
            }
            const point = pointOf(rect);
            if (u.root(u.at(point), 2) !== me) {
                return 'something else is there';
            }
            u.setPos(point.x, point.y);
            await wait(120);
            // Held for as long as a hand holds it: a page redrawn in between loses the click.
            await js(wc, 'window.__clicks = 0; true');
            const t = Date.now();
            u.mouse(0x2, 0, 0, 0, 0);
            await wait(110);
            u.mouse(0x4, 0, 0, 0, 0);
            await wait(420);
            report.slowest = Math.max(report.slowest || 0, Date.now() - t - 530);
            return (await js(wc, 'window.__clicks')) > 0 ? 'clicked' : 'pressed, but no click came of it';
        };
        const whereFocus = () => {
            const h = u.front();
            return h === me ? 'widget' : h === desk.handleOf(appWin) ? 'app' : desk.className(h);
        };
        await js(wc, `window.__clicks = 0; window.__keys = []; window.__draws = 0;
            addEventListener('click', () => window.__clicks++, true);
            addEventListener('keydown', (e) => window.__keys.push(e.keyCode), true);
            new MutationObserver(() => window.__draws++).observe(document.getElementById('content'), { childList: true });
            true`);
        const draws = async (ms) => {
            await js(wc, 'window.__draws = 0; true');
            await wait(ms);
            return js(wc, 'window.__draws');
        };
        const tapKey = async () => {
            await js(wc, 'window.__keys = []; true');
            u.key(0x7c, 0, 0, 0);
            u.key(0x7c, 0, 2, 0);
            await wait(250);
            return (await js(wc, 'window.__keys.length')) > 0;
        };
        try {
            report.start = whereFocus();
            report.drawsWhenIdle = await draws(3000);
            report.newTask = await realClick('[data-act="newtask"]');
            report.drawsAfterNewTask = await draws(3000);
            report.keyAfterFirst = await tapKey();
            report.newTaskAgain = await realClick('[data-act="newtask"]');
            await wait(400);
            report.afterAgain = { focus: whereFocus(), box: await js(wc, 'document.activeElement && document.activeElement.id').catch(() => 'no answer') };
            report.keyAfterSecond = await tapKey();
            report.afterNewTask = { focus: whereFocus(), box: await js(wc, 'document.activeElement && document.activeElement.id').catch(() => 'no answer'), chip: await js(wc, "!!document.querySelector('.bto')").catch(() => 'no answer') };
            report.menuOpen = [await realClick('[data-act="wmenu"]'), (await wait(280), m.winMode === 'wmenu')];
            report.menuClosed = [await realClick('[data-act="wmenu"]'), (await wait(280), m.winMode === 'wmenu')];
            const before = m.started.length;
            report.vscode = [await realClick('[data-act="vscode"]'), m.started.length > before];
            await wait(200);
            report.afterVsCode = whereFocus();
            report.focusTimer = [await realClick('[data-act="focus"]'), await js(wc, '!!state.focus').catch(() => 'no answer')];
            m.pauseDesk(false);
            appWin.focus();
            await wait(500);
            report.backInApp = whereFocus();
            report.stillAlive = await js(wc, '1 + 1').catch(() => 'no answer');
            for (const [name, ok] of [['the page keeps redrawing, so clicks get lost', report.drawsWhenIdle <= 1 && report.drawsAfterNewTask <= 1], ['a press did not become a click', report.newTask === 'clicked' && report.menuOpen[0] === 'clicked'], ['typing does not reach the box after New task', report.keyAfterFirst], ['typing does not reach the box after a second New task', report.keyAfterSecond], ['the cursor did not reach the box', report.afterNewTask.box === 'ask'], ['the menu did not open', report.menuOpen[1] === true], ['the menu did not close', report.menuClosed[1] === false], ['VS Code did not open', report.vscode[1]], ['Focus did not start', report.focusTimer[1] === true], ['the app did not get its focus back', report.backInApp === 'app']]) {
                if (!ok) {
                    problem('over an app, real pointer', name);
                }
            }
        } finally {
            u.setPos(was.x, was.y);
            console.log('UI-OVER', JSON.stringify(report));
        }
    };

    /**
     * The same with a real other program in front, as VS Code is: Windows is far stricter about focus between programs. A
     * small window of its own in a PowerShell of its own, closed at the end. Everything clicked is checked first.
     */
    const testRealOtherProgram = async () => {
        const { spawn } = require('node:child_process');
        const koffi = require('koffi');
        const lib = koffi.load('user32.dll');
        koffi.struct('OP_POINT', { x: 'long', y: 'long' });
        koffi.struct('OP_RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' });
        const u = {
            at: lib.func('intptr_t __stdcall WindowFromPoint(OP_POINT p)'),
            root: lib.func('intptr_t __stdcall GetAncestor(intptr_t hwnd, uint32_t flags)'),
            getPos: lib.func('bool __stdcall GetCursorPos(_Out_ OP_POINT *p)'),
            setPos: lib.func('bool __stdcall SetCursorPos(int x, int y)'),
            mouse: lib.func('void __stdcall mouse_event(uint32_t flags, uint32_t dx, uint32_t dy, uint32_t data, uintptr_t extra)'),
            front: lib.func('intptr_t __stdcall GetForegroundWindow()'),
            key: lib.func('void __stdcall keybd_event(uint8_t vk, uint8_t scan, uint32_t flags, uintptr_t extra)'),
            find: lib.func('intptr_t __stdcall FindWindowW(str16 cls, str16 title)'),
            rect: lib.func('bool __stdcall GetWindowRect(intptr_t hwnd, _Out_ OP_RECT *r)'),
        };
        const report = {};
        const title = 'Fyx UI test program';
        const b0 = m.widget.getBounds();
        const form = `Add-Type -AssemblyName System.Windows.Forms; $f = New-Object Windows.Forms.Form; $f.Text = '${title}'; $f.StartPosition = 'Manual'; $f.Left = ${b0.x - 300}; $f.Top = ${b0.y + 40}; $f.Width = 600; $f.Height = 370; $t = New-Object Windows.Forms.TextBox; $t.Multiline = $true; $t.Dock = 'Fill'; $f.Controls.Add($t); [Windows.Forms.Application]::Run($f)`;
        const program = spawn('powershell.exe', ['-NoProfile', '-Command', form], { stdio: 'ignore' });
        let other = 0;
        for (let i = 0; i < 40 && !other; i++) {
            await wait(250);
            other = u.find(null, title);
        }
        appWin?.destroy();
        appWin = null;
        const view = VIEWS[1];
        m.hide();
        m.saveSettings({ widget: true, widgetHiddenUntil: 0, widgetMin: false, widgetSize: 'm', widgetLocked: false });
        setTodos(view.todos);
        setLive(null);
        m.tellNow();
        const wc = m.widget.webContents;
        wc.send('fyx:open', { mode: 'widget', auto: false, data: await m.today(), layout: m.widgetLayout(), shortcut: 'Ctrl+Alt+Space' });
        await wait(200);
        const me = desk.handleOf(m.widget);
        const was = {};
        u.getPos(was);
        await js(wc, `window.__clicks = 0; window.__keys = [];
            addEventListener('click', () => window.__clicks++, true);
            addEventListener('keydown', (e) => window.__keys.push(e.keyCode), true);
            true`);
        const hold = async (point) => {
            u.setPos(point.x, point.y);
            await wait(140);
            u.mouse(0x2, 0, 0, 0, 0);
            await wait(110);
            u.mouse(0x4, 0, 0, 0, 0);
            await wait(420);
        };
        const r = {};
        u.rect(other, r);
        // A spot on the program that the widget does not cover: its far left side.
        const onProgram = { x: r.left + 90, y: r.top + 300 };
        const clickProgram = async () => {
            const there = u.root(u.at(onProgram), 2);
            if (there !== other) {
                return `something else is there: ${there === me ? 'the widget' : desk.className(there)}, program at ${desk.depth(other)}, it at ${desk.depth(there)}, widget at ${desk.depth(me)}`;
            }
            await hold(onProgram);
            return 'clicked';
        };
        const pointOf = (rect) => {
            const b = m.widget.getBounds();
            const p = screen.dipToScreenPoint({ x: b.x + rect.x, y: b.y + rect.y });
            return { x: Math.round(p.x), y: Math.round(p.y) };
        };
        const clickWidget = async (selector) => {
            const rect = await js(wc, `(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`, 5000).catch(() => null);
            if (!rect) {
                return 'not on screen, or the page did not answer';
            }
            const point = pointOf(rect);
            if (u.root(u.at(point), 2) !== me) {
                return 'something else is there';
            }
            await js(wc, 'window.__clicks = 0; true').catch(() => 0);
            await hold(point);
            return (await js(wc, 'window.__clicks').catch(() => 0)) > 0 ? 'clicked' : 'pressed, but no click came of it';
        };
        const whereFocus = () => {
            const h = u.front();
            return h === me ? 'widget' : u.root(h, 2) === other ? 'program' : desk.className(h);
        };
        const tapKey = async () => {
            await js(wc, 'window.__keys = []; true').catch(() => 0);
            u.key(0x7c, 0, 0, 0);
            u.key(0x7c, 0, 2, 0);
            await wait(250);
            return (await js(wc, 'window.__keys.length').catch(() => 0)) > 0;
        };
        try {
            report.clickedProgram = await clickProgram();
            report.start = whereFocus();
            // In sight over the program, the program with the focus, to be able to press it for real. Normally it can't be:
            // this holds it there for the test, and the check at the end shows it goes back by itself.
            m.pauseDesk(true);
            desk.lift(m.widget);
            await wait(100);
            m.widget.unhookWindowMessage(0x46);
            m.widget.setAlwaysOnTop(true);
            m.widget.setAlwaysOnTop(false);
            m.widget.hookWindowMessage(0x46, () => {});
            await wait(300);
            report.overProgram = u.root(u.at(pointOf({ x: 60, y: 200 })), 2) === me;
            report.startAgain = whereFocus();
            report.newTask = await clickWidget('[data-act="newtask"]');
            report.afterNewTask = { focus: whereFocus(), box: await js(wc, 'document.activeElement && document.activeElement.id').catch(() => 'no answer') };
            report.typing = await tapKey();
            report.menuOpen = [await clickWidget('[data-act="wmenu"]'), (await wait(280), m.winMode === 'wmenu')];
            report.menuClosed = [await clickWidget('[data-act="wmenu"]'), (await wait(280), m.winMode === 'wmenu')];
            report.programAgain = await clickProgram();
            await wait(250);
            report.menuAgain = [await clickWidget('[data-act="wmenu"]'), (await wait(400), m.winMode === 'wmenu')];
            report.keyboardWithMenuOpen = whereFocus();
            const pressInMenu = async (selector) => {
                const r = await js(m.win.webContents, `(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`).catch(() => null);
                if (!r) {
                    return 'not on screen';
                }
                const b = m.win.getBounds();
                const dip = screen.dipToScreenPoint({ x: b.x + r.x, y: b.y + r.y });
                const point = { x: Math.round(dip.x), y: Math.round(dip.y) };
                if (u.root(u.at(point), 2) !== desk.handleOf(m.win)) {
                    return 'something else is there';
                }
                await hold(point);
                return 'pressed';
            };
            report.inMenu = await pressInMenu('[data-act="wlook"][data-v="classic"]');
            await wait(300);
            report.menuStillOpen = m.winMode === 'wmenu';
            report.menuX = await pressInMenu('[data-act="close"]');
            await wait(400);
            report.afterMenu = { open: m.winMode === 'wmenu', focus: whereFocus(), card: u.front() === desk.handleOf(m.win) };
            for (const [name, ok] of [['a press in the menu did not reach it', report.inMenu === 'pressed'], ['a press in the menu closed it', report.menuStillOpen], ['its close button did not close it', report.afterMenu.open === false], ['the keyboard did not go back to where it was', report.afterMenu.focus === report.keyboardWithMenuOpen]]) {
                if (!ok) {
                    problem('the widget menu, real pointer', name);
                }
            }
            report.focusTimer = [await clickWidget('[data-act="focus"]'), await js(wc, '!!state.focus').catch(() => 'no answer')];
            m.pauseDesk(false);
            report.backClick = await clickProgram();
            await wait(500);
            report.backInProgram = whereFocus();
            report.widgetAfter = u.root(u.at(pointOf({ x: 60, y: 200 })), 2) === me ? 'still over the program' : 'behind the program';
            report.stillAlive = await js(wc, '1 + 1').catch(() => 'no answer');
            for (const [name, ok] of [['a press did not become a click', report.newTask === 'clicked' && report.menuOpen[0] === 'clicked'], ['the cursor is not in the box', report.afterNewTask.box === 'ask'], ['typing does not reach the box', report.typing], ['the menu did not open', report.menuOpen[1] === true], ['the menu did not close', report.menuClosed[1] === false], ['Focus did not start', report.focusTimer[1] === true], ['the program lost the focus after being clicked', report.backInProgram === 'program'], ['the widget stayed over the program', report.widgetAfter === 'behind the program']]) {
                if (!ok) {
                    problem('over another program, real pointer', name);
                }
            }
        } finally {
            u.setPos(was.x, was.y);
            program.kill();
            console.log('UI-PROGRAM', JSON.stringify(report));
        }
    };

    /**
     * The floating button as a hand uses it: pressed and released over and over, with another program in front, as round and
     * as a bar. A window of its own lies under it, and nothing is pressed unless Windows says one of the two is really there.
     */
    const testRealFloat = async () => {
        const { spawn } = require('node:child_process');
        const koffi = require('koffi');
        const lib = koffi.load('user32.dll');
        koffi.struct('RF_POINT', { x: 'long', y: 'long' });
        koffi.struct('RF_RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' });
        const u = {
            at: lib.func('intptr_t __stdcall WindowFromPoint(RF_POINT p)'),
            root: lib.func('intptr_t __stdcall GetAncestor(intptr_t hwnd, uint32_t flags)'),
            getPos: lib.func('bool __stdcall GetCursorPos(_Out_ RF_POINT *p)'),
            setPos: lib.func('bool __stdcall SetCursorPos(int x, int y)'),
            mouse: lib.func('void __stdcall mouse_event(uint32_t flags, uint32_t dx, uint32_t dy, uint32_t data, uintptr_t extra)'),
            front: lib.func('intptr_t __stdcall GetForegroundWindow()'),
            find: lib.func('intptr_t __stdcall FindWindowW(str16 cls, str16 title)'),
            rect: lib.func('bool __stdcall GetWindowRect(intptr_t hwnd, _Out_ RF_RECT *r)'),
        };
        const title = 'Fyx UI test program';
        const form = `Add-Type -AssemblyName System.Windows.Forms; $f = New-Object Windows.Forms.Form; $f.Text = '${title}'; $f.StartPosition = 'Manual'; $f.Left = 200; $f.Top = 120; $f.Width = 500; $f.Height = 300; [Windows.Forms.Application]::Run($f)`;
        const program = spawn('powershell.exe', ['-NoProfile', '-Command', form], { stdio: 'ignore' });
        let other = 0;
        for (let i = 0; i < 40 && !other; i++) {
            await wait(250);
            other = u.find(null, title);
        }
        appWin?.destroy();
        appWin = null;
        const was = {};
        u.getPos(was);
        const log = [];
        const hold = async (point) => {
            // Moved there in steps and held for as long as a hand holds it.
            for (let i = 4; i >= 0; i--) {
                u.setPos(point.x - i * 4, point.y);
                await wait(40);
            }
            // Long enough for the tooltip to come up first, as it does for someone looking at the button.
            await wait(1600);
            u.mouse(0x2, 0, 0, 0, 0);
            await wait(110);
            u.mouse(0x4, 0, 0, 0, 0);
            await wait(500);
        };
        const r = {};
        u.rect(other, r);
        const onProgram = { x: r.left + 200, y: r.top + 200 };
        const clickProgram = async () => {
            if (u.root(u.at(onProgram), 2) !== other) {
                return false;
            }
            await hold(onProgram);
            return true;
        };
        let blocker;
        const place = async (style) => {
            blocker?.destroy();
            m.saveSettings({ float: true, floatHiddenUntil: 0, floatPos: { edge: 'right', y: 0.72 } });
            m.floatSet({ floatStyle: style, float: true });
            if (!m.floater || m.floater.isDestroyed()) {
                m.createFloat();
            }
            await wait(900);
            const home = m.floatHome();
            m.floater.setBounds(home);
            m.floater.showInactive();
            blocker = new BrowserWindow({ x: home.x - 340, y: home.y - 200, width: 340 + home.width, height: 420, frame: false, skipTaskbar: true, alwaysOnTop: true, show: false, focusable: false, backgroundColor: '#223344' });
            blocker.setAlwaysOnTop(true, 'floating');
            await blocker.loadURL('data:text/html,<body style="margin:0;background:#223344"></body>');
            blocker.showInactive();
            m.floater.moveTop();
            await wait(400);
            watch(m.floater.webContents, 'floating button');
            return home;
        };
        const tap = async (home, label) => {
            const p = screen.dipToScreenPoint({ x: home.x + 30, y: home.y + home.height / 2 });
            const point = { x: Math.round(p.x), y: Math.round(p.y) };
            const there = u.root(u.at(point), 2);
            if (there !== desk.handleOf(m.floater) && there !== desk.handleOf(blocker)) {
                log.push(`${label}: something else there`);
                return;
            }
            const before = m.floatOpen;
            await hold(point);
            const after = m.floatOpen;
            const shown = await js(m.floater.webContents, "!document.getElementById('fmenu').hidden").catch(() => 'no answer');
            log.push(`${label}: ${before ? 'open' : 'closed'} -> ${after ? 'open' : 'closed'} (menu on screen ${shown})`);
            if (after === before) {
                problem('floating button, real pointer', `${label}: the press did nothing`);
            }
        };
        try {
            for (const style of ['icon', 'bar']) {
                const home = await place(style);
                await clickProgram();
                log.push(`${style}: the program has the focus ${u.root(u.front(), 2) === other}`);
                for (let i = 1; i <= 3; i++) {
                    await tap(home, `${style} press ${i} to open`);
                    if (i % 2) {
                        const closedBy = await clickProgram();
                        await wait(300);
                        log.push(`${style} click on the program (${closedBy}): ${m.floatOpen ? 'still open' : 'closed'}`);
                        if (m.floatOpen) {
                            problem('floating button, real pointer', 'a click elsewhere did not close the menu');
                        }
                    } else {
                        await tap(home, `${style} press ${i} to close`);
                    }
                }
            }
        } finally {
            u.setPos(was.x, was.y);
            program.kill();
            blocker?.destroy();
            console.log('UI-FLOAT', JSON.stringify(log));
        }
    };

    /**
     * The floating button as a hand uses it, through Windows, with a real other program in front and nothing switched first.
     * The presses in every other test are given to the page directly, so they cannot see a press Windows never delivers;
     * that is how this button passed every test and did nothing on a real desktop. Nothing is pressed unless Windows says
     * the button is under the pointer.
     */
    const testButtonAsItIs = async () => {
        const { spawn } = require('node:child_process');
        const koffi = require('koffi');
        const lib = koffi.load('user32.dll');
        koffi.struct('BI_POINT', { x: 'long', y: 'long' });
        const u = {
            at: lib.func('intptr_t __stdcall WindowFromPoint(BI_POINT p)'),
            root: lib.func('intptr_t __stdcall GetAncestor(intptr_t hwnd, uint32_t flags)'),
            getPos: lib.func('bool __stdcall GetCursorPos(_Out_ BI_POINT *p)'),
            setPos: lib.func('bool __stdcall SetCursorPos(int x, int y)'),
            mouse: lib.func('void __stdcall mouse_event(uint32_t flags, uint32_t dx, uint32_t dy, uint32_t data, uintptr_t extra)'),
            front: lib.func('intptr_t __stdcall GetForegroundWindow()'),
            find: lib.func('intptr_t __stdcall FindWindowW(str16 cls, str16 title)'),
        };
        const title = 'Fyx UI test program';
        const form = `Add-Type -AssemblyName System.Windows.Forms; $f = New-Object Windows.Forms.Form; $f.Text = '${title}'; $f.StartPosition = 'Manual'; $f.Left = 200; $f.Top = 120; $f.Width = 500; $f.Height = 300; [Windows.Forms.Application]::Run($f)`;
        const program = spawn('powershell.exe', ['-NoProfile', '-Command', form], { stdio: 'ignore' });
        let other = 0;
        for (let i = 0; i < 40 && !other; i++) {
            await wait(250);
            other = u.find(null, title);
        }
        const was = {};
        u.getPos(was);
        const log = [];
        const where = 'the floating button as it is';
        const pointIn = (x, y) => {
            const p = screen.dipToScreenPoint({ x, y });
            return { x: Math.round(p.x), y: Math.round(p.y) };
        };
        const programAt = pointIn(350, 240);
        const hand = async (point, rest = 500) => {
            for (let i = 5; i >= 0; i--) {
                u.setPos(point.x - i * 4, point.y);
                await wait(40);
            }
            await wait(rest);
            u.mouse(0x2, 0, 0, 0, 0);
            await wait(110);
            u.mouse(0x4, 0, 0, 0, 0);
            await wait(550);
        };
        const clickProgram = async () => {
            if (u.root(u.at(programAt), 2) === other) {
                await hand(programAt, 200);
                await wait(200);
            }
            return !m.floatOpen;
        };
        /** Presses what the selector finds on the button's page, if Windows says the page's window is there. */
        const tap = async (selector) => {
            const r = await js(m.floater.webContents, `(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
            const b = m.floater.getBounds();
            const at = pointIn(b.x + r.x, b.y + r.y);
            for (let i = 5; i >= 0; i--) {
                u.setPos(at.x - i * 4, at.y);
                await wait(40);
            }
            await wait(300);
            if (u.root(u.at(at), 2) !== desk.handleOf(m.floater)) {
                return false;
            }
            await hand(at);
            return true;
        };
        const opens = async (label) => {
            const pressed = await tap('#fab');
            log.push(`${label}: ${!pressed ? 'NOT UNDER THE POINTER' : m.floatOpen ? 'opened' : 'NOTHING HAPPENED'}`);
            if (!pressed || !m.floatOpen) {
                problem(where, `${label}: ${pressed ? 'the press did nothing' : 'not under the pointer'}`);
            }
            return m.floatOpen;
        };
        const closedBy = (label, closed) => {
            log.push(`${label}: ${closed ? 'closed' : 'STILL OPEN'}`);
            if (!closed) {
                problem(where, `${label}: the menu stayed open`);
            }
        };
        try {
            await hand(programAt, 300);
            log.push(`the program has the focus: ${u.root(u.front(), 2) === other}`);
            for (const style of ['icon', 'bar']) {
                if (style === 'bar') {
                    // The way a person changes it: in Settings, the button out of the way meanwhile.
                    m.show('settings');
                    await wait(900);
                    m.floatSet({ floatStyle: 'bar' });
                    m.hide();
                    await wait(1200);
                    await hand(programAt, 200);
                }
                if (await opens(`${style}, first press`)) {
                    closedBy(`${style}, a click on the program`, await clickProgram());
                }
                if (await opens(`${style}, second press`)) {
                    await tap('#fab');
                    closedBy(`${style}, pressed again`, !m.floatOpen);
                }
                if (await opens(`${style}, third press`)) {
                    await tap('[data-do="today"]');
                    await wait(400);
                    const card = m.win.isVisible() && m.winMode === 'today';
                    log.push(`${style}, a press on Today: ${card ? 'the card opened' : 'NOTHING HAPPENED'}`);
                    if (!card) {
                        problem(where, `${style}: a press on a tile did nothing`);
                    }
                    m.hide();
                    await wait(1200);
                    await hand(programAt, 200);
                }
                // The button hid for the card and came back: this is where it used to stop answering, for good.
                for (const n of [1, 2, 3]) {
                    if (await opens(`${style}, after the card ${n}`)) {
                        closedBy(`${style}, a click on the program ${n}`, await clickProgram());
                    }
                }
                if (u.root(u.front(), 2) !== other) {
                    problem(where, `${style}: the program lost the focus`);
                }
            }
            // Left alone it tucks into the edge, and clicks there reach the app; the pointer resting on the edge brings it back.
            m.floatSet({ floatStyle: 'icon', floatTuck: 'on' });
            await wait(800);
            await hand(programAt, 100);
            await wait(7600);
            log.push(`left alone: ${m.floatTucked ? 'tucked' : 'NOT TUCKED'}`);
            if (!m.floatTucked) {
                problem(where, 'left alone, it did not tuck away');
            }
            const home = m.floater.getBounds();
            const sliver = pointIn(home.x + home.width - 6, home.y + home.height / 2);
            u.setPos(sliver.x, sliver.y - 400);
            await wait(120);
            const clickThrough = u.root(u.at(sliver), 2) !== desk.handleOf(m.floater);
            log.push(`tucked, a click at the edge would reach: ${clickThrough ? 'what is behind it' : 'THE BUTTON'}`);
            if (!clickThrough) {
                problem(where, 'tucked, it still takes clicks at the edge');
            }
            u.setPos(sliver.x, sliver.y);
            await wait(120);
            const passing = m.floatTucked;
            await wait(500);
            log.push(`the pointer resting on the edge: ${m.floatTucked ? 'STILL TUCKED' : 'it came out'}${passing ? '' : ' (too soon)'}`);
            if (m.floatTucked) {
                problem(where, 'the pointer on the edge did not bring it back');
            }
            await opens('after tucking');
        } finally {
            u.setPos(was.x, was.y);
            program.kill();
            console.log('UI-BUTTON', JSON.stringify(log));
        }
    };

    /** Pictures of the real windows, to look at: the widget at each size, on its way between two, and the menu. */
    const takePictures = async (folder) => {
        fs.mkdirSync(folder, { recursive: true });
        const shot = async (w, name) => fs.writeFileSync(path.join(folder, `${name}.png`), (await w.webContents.capturePage()).toPNG());
        const view = VIEWS.find((v) => v.name === 'small') || VIEWS[0];
        for (const size of ['s', 'm', 'l']) {
            await resetWidget({ ...view, size });
            await wait(700);
            await shot(m.widget, `widget-${size}`);
        }
        await resetWidget({ ...view, size: 'm' });
        await wait(500);
        m.widgetAction('size', 'l');
        for (const after of [80, 200, 320, 440, 560, 700]) {
            await wait(after === 80 ? 80 : 120);
            await shot(m.widget, `morph-${after}`);
        }
        await wait(500);
        await resetWidget({ ...view, size: 's' });
        await wait(400);
        await m.toggleWidgetMenu();
        await wait(600);
        await shot(m.win, 'menu');
        for (const tab of ['basics', 'look', 'voice', 'more']) {
            await m.show('settings', false, false, { demo: { settingsTab: tab } });
            await wait(700);
            await shot(m.win, `settings-${tab}`);
        }
        const { fakeImap } = require('./fake-imap');
        const server = await fakeImap({ user: 'maya@example.com', password: 'abcdefghijklmnop' });
        process.env.FYX_TEST_IMAP = String(server.port);
        await m.show('mail', false, false, { mail: { view: 'connect' } });
        await wait(600);
        await shot(m.win, 'mail-connect');
        await m.win.webContents.executeJavaScript("window.fyx.mail('connect', { user: 'maya@example.com', password: 'abcdefghijklmnop' })");
        await m.show('mail', false, false, { mail: { view: 'list' } });
        await wait(1100);
        await shot(m.win, 'mail-list');
        await js(m.win.webContents, "document.querySelector('[data-act=\"mailopen\"]').click(); true");
        await wait(800);
        await shot(m.win, 'mail-read');
        await m.show('mail', false, false, { mail: { view: 'draft', user: 'maya@example.com', draft: { kind: 'mail', to: 'joaquin@example.com', subject: 'The invoice', body: 'Hi Joaquin,\n\nThanks for sending it over. I will look at it today.\n\nMaya' } } });
        await wait(600);
        await shot(m.win, 'mail-draft');
        m.hide();
        const smart = await fakeImap({ user: 'maya@example.com', password: 'abcdefghijklmnop', mails: smartInbox() });
        process.env.FYX_TEST_IMAP = String(smart.port);
        await m.checkMail();
        for (const [name, size, live] of [['smart-m', 'm', null], ['smart-both', 'm', { state: 'working', doing: 'Editing Navbar.tsx' }], ['smart-s', 's', { state: 'working', doing: 'Editing Navbar.tsx' }], ['smart-l', 'l', null]]) {
            await resetWidget({ name: 'pic', size, live, todos: TODOS });
            await wait(600);
            await shot(m.widget, name);
        }
        await m.show('mail', false, false, { mail: { view: 'opening', uid: 23 } });
        await wait(900);
        await shot(m.win, 'smart-read');
        await m.show('mail', false, false, { mail: { view: 'list' } });
        await wait(900);
        await shot(m.win, 'smart-list');
        m.hide();
        m.saveSettings({ mail: null });
        await m.checkMail();
        delete process.env.FYX_TEST_IMAP;
        void server.close();
        void smart.close();
        m.hide();
        await wait(300);
        await m.toggleWidgetMenu();
        await wait(500);
        console.log('UI-PICS', JSON.stringify({ widget: m.widget.getBounds(), menu: m.win.getBounds() }));
        m.hide();
        await wait(300);
        await resetWidget({ ...view, size: 'm', mini: true });
        await wait(300);
        m.widgetAction('min');
        await wait(900);
        await shot(m.widget, 'mini');
    };

    m.saveSettings({ floatTuck: false });
    try {
        if (process.argv.includes('--pictures')) {
            await testSetup();
            await prepare(m.widget.webContents);
            await openApp();
            await takePictures(process.argv[process.argv.indexOf('--pictures') + 1]);
            console.log('UI-TEST', JSON.stringify({ ...counts, opened: [...new Set(opened)], problems: [...problems.entries()].map(([what, times]) => `${times}x ${what}`) }));
            m.quit();
            return;
        }
        if (process.argv.includes('--real-button')) {
            // Clear of a Fyx the person may have running.
            m.saveSettings({ floatPos: { edge: 'right', y: 0.72 }, floatTuck: false });
        }
        if (process.argv.includes('--cards')) {
            await testSetup();
            await prepare(m.widget.webContents);
            await openApp();
            await prepare(m.win.webContents);
            const { fakeImap } = require('./fake-imap');
            const server = await fakeImap({ user: 'maya@example.com', password: 'abcdefghijklmnop', mails: smartInbox() });
            process.env.FYX_TEST_IMAP = String(server.port);
            await m.win.webContents.executeJavaScript("window.fyx.mail('connect', { user: 'maya@example.com', password: 'abcdefghijklmnop' })");
            await m.checkMail();
            const seen = {};
            const LONG = [...TODOS, { id: 't9', text: 'TCS CodeVita Season 14 (Application deadline extended for all final year students of the campus)', done: false, at: NOW() - 1000 }];
            for (const size of ['m', 'l', 's']) {
                const wc = await resetWidget({ name: 'cards', size, live: null, todos: LONG });
                await js(wc, "(async () => { state.stackTouched = 0; state.stackDecided = ''; state.deckHeld = null; state.data = await window.fyx.today(); await render(); })()");
                await wait(900);
                // Every card, on top or waiting: nothing runs off it, and no word is cut.
                seen[`cut-${size}`] = await js(wc, "[...document.querySelectorAll('.ocard > .bt')].filter((b) => !b.closest('.s-time')).flatMap((b) => { const out = []; if (b.scrollHeight > b.clientHeight + 1) out.push(['over', b.parentElement.dataset.card, b.scrollHeight, b.clientHeight]); for (const el of b.querySelectorAll('*')) { const c = getComputedStyle(el); if (c.display !== 'none' && c.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1 && el.children.length === 0) out.push(['ellipsis', b.parentElement.dataset.card, el.textContent.slice(0, 40)]); } return out; })");
                seen[size] = await js(wc, "({ order: [...document.querySelectorAll('.ocard')].map((c) => c.dataset.card), top: document.querySelector('.ocard[data-d=\"0\"]')?.dataset.card, line: document.querySelector('.bhello h2')?.textContent, side: [...document.querySelectorAll('.bgrid > .bt')].map((t) => t.className), navOnTop: (() => { const n = document.querySelector('.bnav'); if (!n) return null; const r = n.getBoundingClientRect(); const at = document.elementFromPoint(r.x + r.width / 2, r.y + 6); return !!at && n.contains(at); })() })");
                if (process.env.FYX_SHOT) {
                    fs.writeFileSync(path.join(process.env.FYX_SHOT, `cards-${size}.png`), (await wc.capturePage()).toPNG());
                }
            }
            const menuAt = Date.now();
            await m.toggleWidgetMenu();
            seen.menuOpensIn = Date.now() - menuAt;
            await wait(700);
            seen.menu = { win: m.win.getBounds(), widget: m.widget.getBounds() };
            if (process.env.FYX_SHOT) {
                fs.writeFileSync(path.join(process.env.FYX_SHOT, 'cards-menu.png'), (await m.win.webContents.capturePage()).toPNG());
            }
            m.hide();
            await wait(300);
            // Ask, and stepping away from the home screen.
            const ww = m.widget.webContents;
            await resetWidget({ name: 'cards', size: 'm', live: null, todos: TODOS });
            await wait(500);
            if (process.env.FYX_SHOT) {
                fs.writeFileSync(path.join(process.env.FYX_SHOT, 'home-m.png'), (await ww.capturePage()).toPNG());
            }
            await js(ww, "state.hello && (state.hello.n1 = state.hello.first.length, state.hello.n2 = state.hello.plain.length, state.hello.n3 = state.hello.bold.length); helloNext()");
            await wait(1400);
            seen.hello = await js(ww, "({ first: document.getElementById('hi1')?.textContent, said: document.getElementById('hi3')?.textContent, can: document.querySelector('.bhello h2')?.dataset.act, seen: helloSeen().length })");
            if (process.env.FYX_SHOT) {
                fs.writeFileSync(path.join(process.env.FYX_SHOT, 'hello-asks.png'), (await ww.capturePage()).toPNG());
            }
            // The same test the person ran: a page logging its own focus and keys, with the box opened and typed in over it.
            const { BrowserWindow: PageWindow } = require('electron');
            const { execFile } = require('node:child_process');
            const press = (keys) => new Promise((resolve) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(New-Object -ComObject WScript.Shell).SendKeys('${keys}')`], { timeout: 15000 }, () => resolve()));
            const page = new PageWindow({ width: 360, height: 220, x: 40, y: 40, show: true, webPreferences: { sandbox: true } });
            await page.loadURL('data:text/html,<body><script>window.log=[];addEventListener("focus",()=>log.push("FOCUS"));addEventListener("blur",()=>log.push("BLUR"));addEventListener("keydown",(e)=>log.push("KEY "+e.key));</script>focus test</body>');
            page.focus();
            await wait(500);
            const logged = async () => page.webContents.executeJavaScript('window.log.splice(0)');
            await logged();
            const frontBefore = m.desk.foreground().hwnd;
            await m.shortcutPressed();
            await wait(900);
            const shape = m.win.getBounds();
            const display = m.screen.getDisplayMatching(shape);
            seen.quiet = { log: await logged(), sameFront: m.desk.foreground().hwnd === frontBefore, focused: m.win.isFocused(), listening: await js(m.win.webContents, 'live()'), keysHeld: m.boxKeysHeld.length, placeholder: await js(m.win.webContents, "document.querySelector('.sph')?.textContent") };
            seen.clearOfTaskbar = { windowBottom: shape.y + shape.height, displayBottom: display.bounds.y + display.bounds.height, workBottom: display.workArea.y + display.workArea.height, taskbar: m.desk.taskbarHeight() / display.scaleFactor };
            if (process.env.FYX_SHOT) {
                fs.writeFileSync(path.join(process.env.FYX_SHOT, 'box-quiet.png'), (await m.win.webContents.capturePage()).toPNG());
            }
            // Real key presses, only if it really holds them: otherwise they would land wherever the person is working.
            if (['H', 'Shift+H', 'I', 'T', 'E', 'R', 'Space'].every((k) => m.boxKeysHeld.includes(k))) {
                await press('Hi there');
                await wait(600);
                seen.typed = { text: await js(m.win.webContents, 'state.boxText'), log: await logged(), focused: m.win.isFocused(), sameFront: m.desk.foreground().hwnd === frontBefore };
                if (process.env.FYX_SHOT) {
                    fs.writeFileSync(path.join(process.env.FYX_SHOT, 'box-typing.png'), (await m.win.webContents.capturePage()).toPNG());
                }
                await press('{ENTER}');
                await wait(1200);
                seen.sent = { reply: await js(m.win.webContents, "document.querySelector('.sbubble .reply')?.innerText"), left: await js(m.win.webContents, 'state.boxText'), log: await logged(), focused: m.win.isFocused() };
                if (process.env.FYX_SHOT) {
                    fs.writeFileSync(path.join(process.env.FYX_SHOT, 'box-reply.png'), (await m.win.webContents.capturePage()).toPNG());
                }
            } else {
                seen.typed = 'some keys were not held, so none were pressed';
            }
            await m.shortcutPressed();
            await wait(500);
            seen.closed = { log: await logged(), visible: m.win.isVisible(), keysHeld: m.boxKeysHeld.length, boxQuiet: m.boxQuiet };
            // What the person asked to be sure of: real to-dos typed over their work, done silently, with nothing disturbed.
            page.focus();
            await wait(1500);
            await logged();
            const tasksFront = m.desk.foreground().hwnd;
            await m.shortcutPressed();
            await wait(700);
            if (['A', 'D', 'O', '-', '5', 'P', 'M', 'Return'].every((k) => m.boxKeysHeld.includes(k))) {
                await press('add a to-do call Maya tomorrow 5pm{ENTER}');
                await wait(900);
                const todoNow = await js(m.win.webContents, "window.fyx.today().then((d) => d.todos.find((t) => /call maya/i.test(t.text)))");
                seen.todoDone = { log: await logged(), focused: m.win.isFocused(), sameFront: m.desk.foreground().hwnd === tasksFront, text: todoNow?.text, hasTime: !!todoNow?.dueAt, spoke: await js(m.win.webContents, 'playing || speakId !== -1') };
                await wait(3000);
                seen.todoGone = { log: await logged(), visible: m.win.isVisible(), keysHeld: m.boxKeysHeld.length };
                await m.shortcutPressed();
                await wait(700);
                await press('remind me to stretch{ENTER}');
                await wait(900);
                seen.remindDone = { log: await logged(), focused: m.win.isFocused(), found: await js(m.win.webContents, "window.fyx.today().then((d) => !!d.todos.find((t) => /stretch/i.test(t.text)))") };
                await wait(3000);
            }
            m.hide();
            await wait(400);
            // A reminder coming due over their work.
            page.focus();
            await wait(1500);
            await logged();
            const dueNow = JSON.parse(fs.readFileSync(m.FILES.todos, 'utf8'));
            fs.writeFileSync(m.FILES.todos, JSON.stringify([...dueNow, { id: 'due1', text: 'Stand up', done: false, at: Date.now(), dueAt: Date.now() - 1000 }]));
            m.checkReminders();
            await wait(1200);
            seen.reminder = { log: await logged(), focused: m.win.isFocused(), cardUp: m.win.isVisible(), sameFront: m.desk.foreground().hwnd === tasksFront };
            m.hide();
            await wait(400);
            page.focus();
            await wait(1500);
            await logged();
            // Ask on the widget opens the same box.
            await js(ww, "document.querySelector('[data-act=askopen]').click()");
            await wait(900);
            seen.ask = await js(m.win.webContents, "({ mode: state.mode, pill: !!document.querySelector('.spill'), box: !!document.querySelector('.spill #ask'), mic: !!document.querySelector('.spill #mic'), listening: live() })");
            seen.widgetSheet = await js(ww, "!!document.querySelector('.asheet')");
            seen.askFocus = { log: await logged(), focused: m.win.isFocused() };
            // The question from the person's screenshot, answered from the mail here.
            await js(m.win.webContents, "document.getElementById('ask').value = 'Which exam I am having today?'; submit(false)");
            await wait(1500);
            seen.examAnswer = await js(m.win.webContents, "({ reply: document.querySelector('.sbubble .reply')?.innerText, read: !!document.querySelector('.sbubble [data-act=mailmore]'), saved: document.querySelector('.sthead')?.innerText, rows: document.querySelectorAll('.strows p').length })");
            if (process.env.FYX_SHOT) {
                fs.writeFileSync(path.join(process.env.FYX_SHOT, 'box-answer.png'), (await m.win.webContents.capturePage()).toPNG());
            }
            // Read more, pressed in the box: the mail opens, and the work below still has the focus.
            await logged();
            await js(m.win.webContents, "document.querySelector('[data-act=mailmore]').click()");
            await wait(1000);
            seen.readMore = { log: await logged(), focused: m.win.isFocused(), mode: await js(m.win.webContents, 'state.mode'), width: m.win.getBounds().width };
            m.hide();
            await wait(400);
            page.destroy();
            m.setWidgetAway(true);
            await wait(500);
            seen.away = await js(ww, "({ away: document.body.classList.contains('away'), clip: getComputedStyle(document.querySelector('.card')).clipPath, pill: document.getElementById('awaypill').innerText })");
            if (process.env.FYX_SHOT) {
                fs.writeFileSync(path.join(process.env.FYX_SHOT, 'away.png'), (await ww.capturePage()).toPNG());
            }
            // The pill goes through its stack, and its size follows the words.
            seen.pill = [];
            for (let i = 0; i < 3; i++) {
                seen.pill.push(await js(ww, "({ at: pill.at, of: pill.items.length, keys: pill.items.map((x) => x.key), text: document.querySelector('#apslot small:last-child')?.textContent, w: document.getElementById('card').style.getPropertyValue('--pill-w'), h: document.getElementById('card').style.getPropertyValue('--pill-h') })"));
                if (process.env.FYX_SHOT) {
                    fs.writeFileSync(path.join(process.env.FYX_SHOT, `pill-${i}.png`), (await ww.capturePage()).toPNG());
                }
                await js(ww, 'pillStep(1)');
                await wait(800);
            }
            m.setWidgetAway(false);
            await wait(900);
            seen.back = await js(ww, "({ away: document.body.classList.contains('away'), clip: getComputedStyle(document.querySelector('.card')).clipPath })");
            await m.show('settings');
            await wait(400);
            await js(m.win.webContents, "state.settingsTab = 'look'; render()");
            await wait(600);
            if (process.env.FYX_SHOT) {
                fs.writeFileSync(path.join(process.env.FYX_SHOT, 'cards-settings.png'), (await m.win.webContents.capturePage()).toPNG());
            }
            console.log('UI-TEST', JSON.stringify({ ...counts, seen, opened: [], problems: [...problems.entries()].map(([what, times]) => `${times}x ${what}`) }));
            m.saveSettings({ mail: null });
            appWin?.destroy();
            m.quit();
            return;
        }
        if (process.argv.includes('--design')) {
            await testSetup();
            await prepare(m.widget.webContents);
            await openApp();
            const where = 'design';
            const wc = await resetWidget({ name: 'design', size: 'm', live: null, todos: TODOS });
            const shot = async (name) => {
                if (process.env.FYX_SHOT) {
                    await wait(700);
                    fs.writeFileSync(path.join(process.env.FYX_SHOT, `${name}.png`), (await wc.capturePage()).toPNG());
                }
            };
            const read = () => js(wc, "({ theme: document.documentElement.dataset.theme, corners: document.documentElement.dataset.corners, glass: getComputedStyle(document.documentElement).getPropertyValue('--glass').trim(), radius: getComputedStyle(document.querySelector('.card')).borderTopLeftRadius, tile: getComputedStyle(document.querySelector('.bt')).borderTopLeftRadius })");
            const pick = async (look, corners) => {
                m.saveSettings({ widgetLook: look, corners });
                await m.wallColors();
                m.refreshSoon?.();
                await js(wc, "(async () => { state.data = await window.fyx.today(); applyTheme(state.data.widgetTheme); await render(); })()");
                await wait(300);
                return read();
            };
            const studio = await pick('studio', 'round');
            if (parseFloat(studio.tile) < 14) {
                problem(where, `Studio is still blunt: ${JSON.stringify(studio)}`);
            }
            await shot('design-studio-round');
            const windows = await pick('studio', 'regular');
            if (parseFloat(windows.radius) > 9 || parseFloat(windows.tile) !== 8) {
                problem(where, `Windows corners are not 8: ${JSON.stringify(windows)}`);
            }
            await shot('design-studio-windows');
            const classicGlass = (await pick('classic', 'round')).glass;
            const wall = await pick('wallpaper', 'round');
            const palette = await m.wallColors();
            if (wall.theme !== 'wallpaper' || (palette && wall.glass !== palette.tokens['--glass'])) {
                problem(where, `the wallpaper's colours did not reach the page: ${JSON.stringify({ wall, glass: palette?.tokens['--glass'] })}`);
            }
            await shot('design-wallpaper');
            // Going back takes every wallpaper colour off again.
            const back = await pick('classic', 'round');
            if (back.glass !== classicGlass) {
                problem(where, `a wallpaper colour stayed behind: ${back.glass} not ${classicGlass}`);
            }
            console.log('UI-TEST', JSON.stringify({ ...counts, opened: [...new Set(opened)], palette: palette && { dark: palette.dark, swatch: palette.swatch }, problems: [...problems.entries()].map(([what, times]) => `${times}x ${what}`) }));
            appWin?.destroy();
            m.quit();
            return;
        }
        if (process.argv.includes('--stack')) {
            await testSetup();
            await prepare(m.widget.webContents);
            await openApp();
            await prepare(m.win.webContents);
            await testStack();
            await testUpdates();
            console.log('UI-TEST', JSON.stringify({ ...counts, opened: [...new Set(opened)], problems: [...problems.entries()].map(([what, times]) => `${times}x ${what}`) }));
            appWin?.destroy();
            m.quit();
            return;
        }
        if (process.argv.includes('--mail')) {
            await testSetup();
            await prepare(m.widget.webContents);
            await openApp();
            await prepare(m.win.webContents);
            await testMail();
            await testSmartMail();
            console.log('UI-TEST', JSON.stringify({ ...counts, opened: [...new Set(opened)], problems: [...problems.entries()].map(([what, times]) => `${times}x ${what}`) }));
            appWin?.destroy();
            m.quit();
            return;
        }
        await testSetup();
        await prepare(m.widget.webContents);
        if (process.argv.includes('--real-button')) {
            for (let i = 0; i < 30 && !(m.floater && m.floater.isVisible()); i++) {
                await wait(200);
            }
            m.hide();
            await wait(800);
            await testButtonAsItIs();
            console.log('UI-TEST', JSON.stringify({ ...counts, opened: [...new Set(opened)], problems: [...problems.entries()].map(([what, times]) => `${times}x ${what}`) }));
            m.quit();
            return;
        }
        await openApp();
        if (process.argv.includes('--real-float')) {
            await testRealFloat();
            console.log('UI-TEST', JSON.stringify({ ...counts, opened: [...new Set(opened)], problems: [...problems.entries()].map(([what, times]) => `${times}x ${what}`) }));
            m.quit();
            return;
        }
        if (process.argv.includes('--real-program')) {
            await testRealOtherProgram();
            console.log('UI-TEST', JSON.stringify({ ...counts, opened: [...new Set(opened)], problems: [...problems.entries()].map(([what, times]) => `${times}x ${what}`) }));
            m.quit();
            return;
        }
        if (process.argv.includes('--real-over')) {
            await testRealOverApp();
            console.log('UI-TEST', JSON.stringify({ ...counts, opened: [...new Set(opened)], problems: [...problems.entries()].map(([what, times]) => `${times}x ${what}`) }));
            appWin?.destroy();
            m.quit();
            return;
        }
        if (process.argv.includes('--real')) {
            await testReal();
            await appInFront();
        }
        if (process.argv.includes('--real-only') || process.argv.includes('--real-toggle')) {
            await testReal();
            console.log('UI-TEST', JSON.stringify({ ...counts, opened: [...new Set(opened)], problems: [...problems.entries()].map(([what, times]) => `${times}x ${what}`) }));
            appWin?.destroy();
            m.quit();
            return;
        }
        await testColours();
        await testResults();
        await testNewTask();
        await testAsking();
        await testWidget();
        await testStack();
        await testUpdates();
        await testMenu();
        await testFloat();
        await prepare(m.win.webContents);
        for (const mode of ['today', 'bar', 'settings']) {
            await testCard(mode);
        }
        for (const tab of ['look', 'voice', 'more']) {
            await testCard('settings', { demo: { settingsTab: tab } });
        }
        await testMail();
        await testSmartMail();
    } catch (error) {
        problem('the test itself', error.stack || error.message);
    }
    if (opened.some((u) => u.startsWith('vscode://'))) {
        problem('permission', `a vscode:// link was opened, and VS Code would ask permission: ${[...new Set(opened.filter((u) => u.startsWith('vscode://')))].join(' ')}`);
    }
    console.log('UI-TEST', JSON.stringify({ ...counts, covered: [...new Set(counts.covered)].slice(0, 30), opened: [...new Set(opened)], problems: [...problems.entries()].map(([what, times]) => `${times}x ${what}`) }));
    appWin?.destroy();
    m.quit();
};
