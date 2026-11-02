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
    const counts = { pressed: 0, views: 0, covered: [] };
    const problem = (where, what) => {
        const key = `${what} (${where})`;
        problems.set(key, (problems.get(key) || 0) + 1);
    };

    shell.openExternal = async (url) => {
        opened.push(String(url).split('?')[0]);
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
    const buttonsIn = (wc, scope = 'body') => js(wc, `[...document.querySelectorAll(${JSON.stringify(`${scope} button`)})].map((b, i) => {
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
        const before = await js(wc, "!!document.querySelector('.wmenu')").catch(() => false);
        await press(wc, dots.x, dots.y);
        await wait(140);
        const after = await js(wc, "!!document.querySelector('.wmenu')").catch(() => before);
        if (after === before) {
            problem(where, 'the other buttons stopped working');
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
        const view = VIEWS[2];
        let wc = await resetWidget(view);
        const open = async () => {
            wc = await resetWidget(view);
            await js(wc, 'state.wmenu = true; render(); true');
            await wait(120);
        };
        await open();
        const list = await buttonsIn(wc, '.wmenu');
        for (const b of list) {
            await open();
            const now = (await buttonsIn(wc, '.wmenu'))[b.i];
            if (!now?.seen) {
                continue;
            }
            const where = `menu: ${b.act} ${b.v || b.text}`;
            const before = desk.foreground()?.hwnd;
            await press(wc, now.x, now.y);
            await wait(320);
            await check(where, wc, { before });
            await othersStillWork(where, wc, view);
            await appInFront();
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
        await js(wc, "applyTheme(state.data.widgetTheme); state.wmenu = true; render(); true");
        await wait(150);
        // Every swatch and dot does what it says, and comes back on the page after a press.
        const dots = (await buttonsIn(wc, '.accents')).filter((b) => b.seen);
        const before = await js(wc, "getComputedStyle(document.documentElement).getPropertyValue('--h').trim()");
        const pink = dots.find((b) => b.v === '#ec4899');
        await press(wc, pink.x, pink.y);
        await wait(350);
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
        if (!(await js(wc, "!!document.querySelector('.wmenu')"))) {
            problem('colours', 'choosing a colour closed the menu, so another cannot be tried');
            await js(wc, 'state.wmenu = true; render(); true');
            await wait(120);
        }
        await js(wc, "(() => { const i = document.getElementById('t-accent'); i.value = '#12ab34'; i.dispatchEvent(new Event('change', { bubbles: true })); return true; })()");
        await wait(350);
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
                report.menuOpen = [await realClick('[data-act="wmenu"]'), await js(wc, "!!document.querySelector('.wmenu')")];
                report.menuClosed = [await realClick('[data-act="wmenu"]'), await js(wc, "!!document.querySelector('.wmenu')")];
                const before = opened.length;
                report.vscode = [await realClick('[data-act="vscode"]'), opened.length > before];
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
            report.menuOpen = [await realClick('[data-act="wmenu"]'), await js(wc, "!!document.querySelector('.wmenu')").catch(() => 'no answer')];
            report.menuClosed = [await realClick('[data-act="wmenu"]'), await js(wc, "!!document.querySelector('.wmenu')").catch(() => 'no answer')];
            const before = opened.length;
            report.vscode = [await realClick('[data-act="vscode"]'), opened.length > before];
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
            report.menuOpen = [await clickWidget('[data-act="wmenu"]'), await js(wc, "!!document.querySelector('.wmenu')").catch(() => 'no answer')];
            report.menuClosed = [await clickWidget('[data-act="wmenu"]'), await js(wc, "!!document.querySelector('.wmenu')").catch(() => 'no answer')];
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

    try {
        await testSetup();
        await prepare(m.widget.webContents);
        await openApp();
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
        await testMenu();
        await testFloat();
        await prepare(m.win.webContents);
        for (const mode of ['today', 'bar', 'settings']) {
            await testCard(mode);
        }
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
