'use strict';

/**
 * The passive-typing acceptance test (0.8.41), run inside the real app by scripts/passive-test.js. The app runs in a
 * folder of its own and opens only its bar, over stand-in apps (test/passive-target.ps1) and over VS Code and Chrome when
 * they are open. Keys are pressed only while a stand-in is in front, by another process (test/passive-keys.ps1), and
 * never over VS Code or Chrome. "Which window is in front" is always asked of Windows (GetForegroundWindow), never read
 * from whether Fyx is visible. Each part writes what it found to results-<part>.json in FYX_PASSIVE_DIR.
 */

const { app, ipcMain } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const koffi = require('koffi');
const { startHelper, keysFor } = require('./passive-helper');
const { usesInputMethod } = require('../lib/passive');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Counts what a person does with the keyboard and mouse during the test (input the test sends itself is marked by Windows
 * as injected and not counted). A case a person touched means nothing, so it is marked interrupted, not failed. The
 * test's own hooks only count; every key and movement goes on unchanged. Taken away when the test ends.
 */
function watchPeople() {
    const user32 = koffi.load('user32.dll');
    koffi.struct('FYX_TEST_KBD', { vk: 'uint32_t', scan: 'uint32_t', flags: 'uint32_t', time: 'uint32_t', extra: 'uintptr_t' });
    koffi.struct('FYX_TEST_MOUSE', { x: 'int32_t', y: 'int32_t', data: 'uint32_t', flags: 'uint32_t', time: 'uint32_t', extra: 'uintptr_t' });
    koffi.proto('intptr_t __stdcall FYX_TEST_LL(int code, uintptr_t w, void *l)');
    const SetWindowsHookExW = user32.func('intptr_t __stdcall SetWindowsHookExW(int id, FYX_TEST_LL *fn, intptr_t mod, uint32_t thread)');
    const UnhookWindowsHookEx = user32.func('bool __stdcall UnhookWindowsHookEx(intptr_t hook)');
    const CallNextHookEx = user32.func('intptr_t __stdcall CallNextHookEx(intptr_t hook, int code, uintptr_t w, void *l)');
    const GetModuleHandleW = koffi.load('kernel32.dll').func('intptr_t __stdcall GetModuleHandleW(str16 name)');
    const seen = { keys: 0, mouse: 0 };
    const make = (struct, injectedBit, field) => koffi.register((code, w, l) => {
        try {
            if (code >= 0 && (koffi.decode(l, struct).flags & injectedBit) === 0) {
                seen[field]++;
            }
        } catch {
            // Only counting.
        }
        return CallNextHookEx(0, code, w, l);
    }, koffi.pointer('FYX_TEST_LL'));
    const kcb = make('FYX_TEST_KBD', 0x10, 'keys');
    const mcb = make('FYX_TEST_MOUSE', 0x1, 'mouse');
    const kh = SetWindowsHookExW(13, kcb, GetModuleHandleW(null), 0);
    const mh = SetWindowsHookExW(14, mcb, GetModuleHandleW(null), 0);
    return {
        ok: !!kh && !!mh,
        seen: () => ({ ...seen }),
        total: () => seen.keys + seen.mouse,
        stop: () => {
            if (kh) {
                UnhookWindowsHookEx(kh);
            }
            if (mh) {
                UnhookWindowsHookEx(mh);
            }
        },
    };
}

/** Every window Windows brings to the front, Fyx's own included, with the time: brief ones too. */
function watchFronts() {
    const user32 = koffi.load('user32.dll');
    koffi.proto('void __stdcall FYX_TEST_WINEVENT(intptr_t hook, uint32_t event, intptr_t hwnd, int32_t obj, int32_t child, uint32_t thread, uint32_t time)');
    const SetWinEventHook = user32.func('intptr_t __stdcall SetWinEventHook(uint32_t min, uint32_t max, intptr_t mod, FYX_TEST_WINEVENT *fn, uint32_t pid, uint32_t tid, uint32_t flags)');
    const UnhookWinEvent = user32.func('bool __stdcall UnhookWinEvent(intptr_t hook)');
    const seen = [];
    const cb = koffi.register((_hook, _event, hwnd) => {
        seen.push({ at: Date.now(), hwnd: Number(hwnd) });
    }, koffi.pointer('FYX_TEST_WINEVENT'));
    const handle = SetWinEventHook(3, 3, 0, cb, 0, 0, 0);
    return { since: (t) => seen.filter((e) => e.at >= t), stop: () => handle && UnhookWinEvent(handle) };
}

/** A window's place on the screen in real pixels. */
function windowRect(hwnd) {
    const user32 = koffi.load('user32.dll');
    koffi.struct('FYX_TEST_RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' });
    const GetWindowRect = user32.func('bool __stdcall GetWindowRect(intptr_t hwnd, _Out_ FYX_TEST_RECT *rect)');
    const r = {};
    GetWindowRect(hwnd, r);
    return r;
}

module.exports = async function passiveRun(m) {
    const dir = process.env.FYX_PASSIVE_DIR;
    const part = process.env.FYX_PASSIVE_PART || 'main';
    const TARGET = Number(process.env.FYX_PASSIVE_TARGET || 0);
    const OTHER = Number(process.env.FYX_PASSIVE_OTHER || 0);
    const VSCODE = Number(process.env.FYX_PASSIVE_VSCODE || 0);
    const CHROME = Number(process.env.FYX_PASSIVE_CHROME || 0);
    const results = [];
    const notes = {};
    if (part.startsWith('quit-')) {
        // How Fyx ends: with no hook ever set (quit-plain), quitting with the bar open and its hooks on (quit-hooked), and
        // quitting after the bar was opened and closed (quit-closed). The launcher reads the exit code; no key or click.
        const settle = async (fn, ms) => {
            const end = Date.now() + ms;
            while (Date.now() < end && !fn()) {
                await wait(50);
            }
            return fn();
        };
        if (part !== 'quit-plain') {
            m.shortcutPressed();
            notes.opened = await settle(() => m.passiveOn, 5000);
            await wait(1500);
            if (part === 'quit-closed') {
                m.hide();
                notes.closed = await settle(() => !m.desk.keyboardHooked() && !m.desk.mouseHooked(), 3000);
                await wait(1000);
            }
        } else {
            await wait(1500);
        }
        notes.hookedWhenQuitting = m.desk.keyboardHooked() || m.desk.mouseHooked();
        notes.counts = m.desk.hookCounts();
        fs.writeFileSync(path.join(dir, `results-${part}.json`), JSON.stringify({ part, results: [], notes }));
        m.quit();
        return undefined;
    }
    const people = watchPeople();
    notes.personWatch = people.ok;
    let touchedBefore = 0;
    const record = (id, name, ok, detail) => {
        const now = people.total();
        const touched = now - touchedBefore;
        touchedBefore = now;
        if (touched > 0 && ok !== true && ok !== null) {
            results.push({ id, name, ok: null, interrupted: true, detail: { ...detail, personInputDuringCase: touched, result: 'interrupted: someone used the keyboard or mouse during this case' } });
            return;
        }
        results.push({ id, name, ok: ok === null ? null : !!ok, detail: touched > 0 ? { ...detail, personInputDuringCase: touched } : detail });
    };
    const write = () => fs.writeFileSync(path.join(dir, `results-${part}.json`), JSON.stringify({ part, results, notes: { ...notes, personInput: people.seen(), passiveSeen: { ...m.passiveSeen } }, counts: m.desk.hookCounts() }, null, 2));
    // Nothing leaves the test.
    global.fetch = async () => {
        throw new Error('no network in the test');
    };
    // Quitting: what main's own will-quit left behind (it runs first, as it was added first).
    app.on('will-quit', () => {
        try {
            fs.writeFileSync(path.join(dir, `quit-${part}.json`), JSON.stringify({ hookedAtQuit: m.desk.keyboardHooked(), counts: m.desk.hookCounts() }));
        } catch {
            // The launcher reports it missing.
        }
    });

    const helper = startHelper();
    const finish = () => {
        write();
        people.stop();
        helper.stop();
        setTimeout(() => m.quit(), 300);
    };
    if (!(await helper.ready())) {
        record('setup', 'key helper started', false, 'it did not start');
        return finish();
    }
    // A part that goes wrong in the test itself still ends, with what it found so far, well before the stand-ins close.
    if (part !== 'kill') {
        setTimeout(() => {
            record('timeout', `the ${part} part did not finish in 2 minutes`, false, 'stopped by the test');
            finish();
        }, 120_000).unref?.();
    }
    const fg = () => m.desk.foreground()?.hwnd || 0;
    const fyx = () => (m.win && !m.win.isDestroyed() ? m.desk.handleOf(m.win) : 0);
    const js = (code) => m.win.webContents.executeJavaScript(code);
    const page = async () => JSON.parse(await js(`JSON.stringify({
        value: document.getElementById('ask')?.value ?? null,
        box: typeof passiveBox === 'undefined' ? 'missing' : passiveBox,
        caret: document.querySelector('.pcaret')?.style.left || '',
        sel: !!document.querySelector('.psel:not([hidden])'),
        placeholder: document.getElementById('ask')?.placeholder || '',
        focused: document.activeElement?.id || document.activeElement?.tagName || '',
        hasFocus: document.hasFocus(),
        answer: !!state.answer,
        reply: String(state.answer?.reply || state.answer?.results?.[0]?.text || '').slice(0, 140),
    })`));
    const stand = (name) => {
        try {
            return JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), 'utf8').replace(/^﻿/, ''));
        } catch {
            return { text: '', keys: [] };
        }
    };
    const until = async (fn, ms = 3000) => {
        const end = Date.now() + ms;
        while (Date.now() < end) {
            if (await fn()) {
                return true;
            }
            await wait(50);
        }
        return !!(await fn());
    };
    const open = async () => {
        m.shortcutPressed();
        return until(() => m.winMode === 'bar' && m.win.isVisible() && m.passiveOn, 5000);
    };
    const close = async () => {
        m.hide();
        return until(() => !m.win.isVisible() && !anyHook(), 3000);
    };
    const key = (line) => helper.ask(line);
    const type = async (text) => {
        for (const line of keysFor(text)) {
            const r = await key(line);
            if (!r.startsWith('ok')) {
                return r;
            }
        }
        return 'ok';
    };
    const front = async (hwnd) => {
        await key(`front ${hwnd}`);
        await wait(300);
        return fg() === hwnd;
    };
    const balanced = () => {
        const c = m.desk.hookCounts();
        return c.installed === c.removed && c.mouseInstalled === c.mouseRemoved;
    };
    const anyHook = () => m.desk.keyboardHooked() || m.desk.mouseHooked();
    const askPoint = async (where) => {
        const r = JSON.parse(await js(`JSON.stringify(document.getElementById('ask').getBoundingClientRect())`));
        const b = m.win.getContentBounds();
        const x = b.x + r.left + (where === 'start' ? 2 : Math.min(r.width - 10, 80));
        return m.screen.dipToScreenPoint({ x: Math.round(x), y: Math.round(b.y + r.top + r.height / 2) });
    };
    const click = async (guard, where, times = 1) => {
        await key(`guard ${guard}`);
        const p = await askPoint(where);
        return key(`click ${p.x} ${p.y} ${fyx()} ${times}`);
    };

    /** 1 and 2: the bar over a real app; no key is pressed there, only a click into the bar. */
    const overApp = async (id, name, hwnd, label) => {
        if (!hwnd) {
            record(id, name, null, `not run: ${label} was not open`);
            return;
        }
        if (!(await front(hwnd))) {
            record(id, name, false, `could not bring ${label} to the front (front: ${fg()})`);
            return;
        }
        const opened = await open();
        await wait(400);
        const afterOpen = fg();
        const clicked = await click(hwnd, 'middle');
        await wait(450);
        const afterClick = fg();
        const p = await page();
        await close();
        await wait(250);
        const afterClose = fg();
        record(id, name, opened && afterOpen === hwnd && clicked.startsWith('ok') && afterClick === hwnd && afterClose === hwnd && balanced(), { app: label, hwnd, opened, foregroundAfterOpen: afterOpen, click: clicked, foregroundAfterClick: afterClick, foregroundAfterClose: afterClose, pageHasFocus: p.hasFocus, hooks: m.desk.hookCounts() });
    };

    if (part === 'main') {
        notes.fyxWindow = fyx();
        await overApp('1', 'Open Fyx over Chrome: Chrome stays the foreground window, also after a click in the bar', CHROME, 'Chrome');
        await overApp('2', 'Open Fyx over VS Code: VS Code stays the foreground window, also after a click in the bar', VSCODE, 'VS Code');

        if (!(await front(TARGET))) {
            record('setup', 'stand-in app in front', false, `front: ${fg()}`);
            return finish();
        }
        await key(`guard ${TARGET}`);

        // What the stand-in already held (an earlier part may have pasted into it): every check below is against this.
        const base = stand('target');
        const baseKeys = (base.keys || []).length;
        const appNew = () => String(stand('target').text || '').slice(String(base.text || '').length);
        const keysNew = () => (stand('target').keys || []).slice(baseKeys);
        // 3. Type at once.
        const opened = await open();
        const typed = await type('hello Fyx');
        await wait(350);
        let p = await page();
        try {
            fs.writeFileSync(path.join(dir, 'bar-typing.png'), (await m.win.webContents.capturePage()).toPNG());
        } catch {
            // A picture is a bonus.
        }
        record('3', 'Type at once after opening: the text appears in the bar and none of it reaches the app', opened && typed === 'ok' && p.value === 'hello Fyx' && appNew() === '' && fg() === TARGET && !!p.caret, { opened, typed, barText: p.value, newAppText: appNew(), foreground: fg(), drawnCursorAt: p.caret, placeholder: p.placeholder, pageHasFocus: p.hasFocus });

        // 4. Clicks in the box.
        const c1 = await click(TARGET, 'start');
        await wait(350);
        p = await page();
        const caretAtStart = p.box?.caret === 0;
        const afterClick = fg();
        const t4 = await type('Oh ');
        await wait(300);
        const p4 = await page();
        const dbl = await click(TARGET, 'middle', 2);
        await wait(400);
        const pd = await page();
        record('4', 'Click the box (once to place the cursor, twice to select all): Fyx never becomes the foreground window', c1.startsWith('ok') && caretAtStart && afterClick === TARGET && t4 === 'ok' && p4.value === 'Oh hello Fyx' && dbl.startsWith('ok') && pd.box?.all === true && pd.sel && fg() === TARGET, { click: c1, cursorAfterClick: p.box?.caret, foregroundAfterClick: afterClick, textAfterTyping: p4.value, doubleClick: dbl, allSelected: pd.box?.all, highlightShown: pd.sel, foreground: fg(), pageHasFocus: pd.hasFocus });

        // 5. Editing.
        const smile = String.fromCodePoint(0x1f600);
        const steps = [];
        const look = async () => {
            await wait(150);
            steps.push((await page()).value);
        };
        await key('tap 39');
        await key('tap 8');
        await key('tap 8');
        await key('tap 8');
        await look();
        await type('there');
        await key('tap 8 ctrl');
        await look();
        await key('tap 36');
        await key('tap 46');
        await key('tap 46');
        await key('tap 46');
        await look();
        await key('tap 65 ctrl');
        await type('x');
        await look();
        await key('tap 90 ctrl');
        await look();
        await key('tap 35');
        await key('uni 00e9');
        await key('uni d83d de00');
        await look();
        await key('tap 8');
        await look();
        await key('tap 116');
        await wait(450);
        const expected = ['Oh hello ', 'Oh hello ', 'hello ', 'x', 'hello ', `hello é${smile}`, 'hello é'];
        const appState = { text: appNew(), keys: keysNew() };
        const leaked = appState.keys.filter((k) => (k >= 65 && k <= 90) || [8, 13, 27, 32, 35, 36, 37, 39, 46].includes(k));
        record('5', 'Edit: Backspace, Delete, Home, End, arrows, Ctrl+Backspace, Ctrl+A, Ctrl+Z, an accented letter and an emoji; a key Fyx does not use (F5) still reaches the app', JSON.stringify(steps) === JSON.stringify(expected) && appState.text === '' && leaked.length === 0 && appState.keys.includes(116) && fg() === TARGET, { steps, expected, appText: appState.text, keysTheAppGot: appState.keys, editingKeysThatLeaked: leaked });

        // 6. Submit.
        await key('tap 65 ctrl');
        await type('what time is it');
        await wait(200);
        const asked = (await page()).value;
        await key('tap 13');
        const answered = await until(async () => {
            const q = await page();
            return q.value === '' && q.answer;
        }, 9000);
        p = await page();
        record('6', 'Submit with Enter: sent by the existing submit(), answered, the box emptied; Enter never reaches the app', asked === 'what time is it' && answered && fg() === TARGET && !stand('target').keys.includes(13), { asked, boxAfter: p.value, answered, reply: p.reply, foreground: fg() });

        // 7. Close, and the keyboard is the app's again at once.
        if (!m.win.isVisible() || !m.passiveOn) {
            await close();
            await open();
        }
        const wasOn = m.passiveOn;
        await key('tap 27');
        const closed = await until(() => !m.win.isVisible() && !anyHook(), 3000);
        const t7 = await type('q');
        await wait(450);
        const app7 = stand('target');
        record('7', 'Close Fyx (Escape): the hook goes at once and the very next key reaches the app', wasOn && closed && balanced() && t7 === 'ok' && appNew() === 'q' && fg() === TARGET && !keysNew().includes(27), { typingWasOn: wasOn, closed, hooks: m.desk.hookCounts(), newAppText: appNew(), foreground: fg() });

        // 7b. Another app comes to the front (as Alt+Tab would): typing ends, and the bar goes.
        await open();
        const watched = m.desk.foregroundWatched();
        const switchedAt = Date.now();
        const toOther = await front(OTHER);
        const ended = await until(() => !m.passiveOn && !anyHook(), 2500);
        const endedAfter = Date.now() - switchedAt;
        const gone = await until(() => !m.win.isVisible(), 2500);
        const events = m.desk.frontEvents().filter((e) => e.at >= switchedAt - 50).map((e) => ({ afterMs: e.at - switchedAt, hwnd: e.hwnd }));
        record('7b', 'Another app comes to the front: passive typing ends (told by Windows, no timer) and the bar closes', watched && toOther && ended && gone && balanced(), { foregroundWatchOn: watched, otherInFront: toOther, ended, endedWithinMs: endedAfter, barClosed: gone, windowsEvents: events, hooks: m.desk.hookCounts() });
        const backToTarget = await front(TARGET);
        await key(`guard ${TARGET}`);
        notes.backToTargetAfter7b = backToTarget;

        // 8. Reopen: one hook, one handler, one character a key.
        const o8 = await open();
        const c8 = m.desk.hookCounts();
        const v0 = (await page()).value;
        await type('k');
        await wait(300);
        const v1 = (await page()).value;
        record('8', 'Reopen: exactly one hook (installed minus removed is 1), one copy handler, and one key gives one character', o8 && c8.installed - c8.removed === 1 && ipcMain.listenerCount('fyx:passiveCopy') === 1 && v1 === `${v0}k` && fg() === TARGET, { opened: o8, hooks: c8, copyHandlers: ipcMain.listenerCount('fyx:passiveCopy'), before: v0, after: v1 });

        // 9. Open and close again and again, then fast presses.
        await close();
        let steady = true;
        const trail = [];
        for (let i = 0; i < 10; i++) {
            const o = await open();
            const on = m.desk.keyboardHooked();
            await wait(80);
            const c = await close();
            const row = { opened: o, hookedWhileOpen: on, closed: c, hookedAfter: m.desk.keyboardHooked(), foreground: fg() };
            trail.push(row);
            steady = steady && o && on && c && !row.hookedAfter && row.foreground === TARGET;
        }
        for (let i = 0; i < 6; i++) {
            m.shortcutPressed();
            await wait(60);
        }
        await wait(1500);
        const c9 = m.desk.hookCounts();
        const consistent = m.desk.keyboardHooked() === (m.win.isVisible() && m.winMode === 'bar' && m.passiveOn);
        await close();
        record('9', 'Open and close 10 times, then 6 presses 60 ms apart: the hook is there exactly while the bar is open, never two', steady && consistent && c9.installed - c9.removed <= 1 && balanced() && fg() === TARGET, { rounds: trail, afterFastPresses: { hooks: c9, consistent }, hooksAtEnd: m.desk.hookCounts() });

        // 10. The bar's other parts.
        await open();
        const parts = JSON.parse(await js(`JSON.stringify({ mic: !!document.getElementById('mic'), send: !!document.querySelector('.spill [data-act="send"]'), capture: !!document.querySelector('.spill [data-act="capture"]') })`));
        await close();
        record('10a', 'The bar keeps its mic, Send and Show-it buttons (the answering path itself is case 6)', parts.mic && parts.send && parts.capture, parts);
        record('10b', 'Voice input', null, 'not run: speaking needs a person at the microphone; the test does not open the microphone');

        // 11. Keyboard layouts on this computer.
        try {
            const user32 = koffi.load('user32.dll');
            const GetKeyboardLayoutList = user32.func('int __stdcall GetKeyboardLayoutList(int n, void *list)');
            const n = GetKeyboardLayoutList(0, null);
            const buf = Buffer.alloc(Math.max(1, n) * 8);
            GetKeyboardLayoutList(n, buf);
            const layouts = [];
            for (let i = 0; i < n; i++) {
                const hkl = buf.readBigInt64LE(i * 8);
                const types = {};
                for (const [name, vk] of [['A', 0x41], ['1', 0x31], ['OEM_1', 0xba], ['OEM_7', 0xde], ['OEM_4', 0xdb]]) {
                    types[name] = m.desk.keyText(vk, 0, hkl);
                }
                layouts.push({ id: BigInt.asUintN(32, hkl).toString(16), inputMethod: usesInputMethod(hkl), types });
            }
            const inFront = BigInt.asUintN(32, BigInt(m.desk.layoutOf(TARGET))).toString(16);
            const plain = layouts.every((l) => l.inputMethod || (l.types.A.text && l.types['1'].text));
            const dead = layouts.some((l) => Object.values(l.types).some((t) => t.dead));
            const ime = layouts.some((l) => l.inputMethod);
            record('11', 'Keyboard layouts: every installed layout types through Windows (ToUnicodeEx)', plain, { layoutInFront: inFront, layouts, deadKeyLayoutInstalled: dead, inputMethodLayoutInstalled: ime, notRunLive: [dead ? null : 'dead keys (no dead-key layout installed; I did not add one)', ime ? null : 'IME composing (no Chinese, Japanese or Korean input installed)'].filter(Boolean) });
        } catch (error) {
            record('11', 'Keyboard layouts', false, `error: ${error.message}`);
        }

        // 12a. The page crashes while typing.
        await open();
        const onBefore = m.desk.keyboardHooked();
        m.win.webContents.forcefullyCrashRenderer();
        const released = await until(() => !m.desk.keyboardHooked(), 3000);
        await wait(250);
        const before12 = stand('target').text;
        const t12 = await type('w');
        await wait(450);
        const after12 = stand('target').text;
        record('12a', 'The page crashes while typing: the hook is released and keys reach the app again', onBefore && released && balanced() && t12 === 'ok' && after12 === `${before12}w`, { hookedBefore: onBefore, released, hooks: m.desk.hookCounts(), appTextBefore: before12, appTextAfter: after12 });
        await close();
        m.win.webContents.reload();
        await until(() => !m.win.webContents.isLoading(), 10000);
        await wait(1500);
        const back = await open();
        await type('z');
        await wait(350);
        const zv = back ? (await page()).value : '';
        record('12a+', 'After the crash the page comes back, and the bar opens and takes typing again', back && zv === 'z', { opened: back, barText: zv });

        // 12c is finished by the launcher: Fyx quits with the bar open and taking typing.
        if (!m.passiveOn) {
            await close();
            await open();
        }
        notes.hookedAtQuitRequest = m.desk.keyboardHooked();
        return finish();
    }

    if (part === 'focus') {
        // Issue 1 (the owner, 23 Nov): clicking the bar showed FOCUS/BLUR on a focus test page. Every activation, Fyx's
        // own included and however brief, is logged here against what the stand-in app itself saw.
        const fronts = watchFronts();
        const fyxFocus = [];
        m.win.on('focus', () => fyxFocus.push({ what: 'fyx focus', at: Date.now() }));
        m.win.on('blur', () => fyxFocus.push({ what: 'fyx blur', at: Date.now() }));
        if (!(await front(TARGET))) {
            record('setup', 'stand-in app in front', false, `front: ${fg()}`);
            fronts.stop();
            return finish();
        }
        await key(`guard ${TARGET}`);
        await wait(400);
        const t0 = Date.now();
        const marks = [];
        const mark = (what) => marks.push({ what, ms: Date.now() - t0 });
        const appEventsAtStart = (stand('target').events || []).length;
        const GetWindowLongPtrW = koffi.load('user32.dll').func('intptr_t __stdcall GetWindowLongPtrW(intptr_t hwnd, int index)');
        const styles = [];
        const style = (when) => styles.push({ when, noActivate: (Number(GetWindowLongPtrW(fyx(), -20)) & 0x08000000) !== 0, canBeFocused: m.win.isFocusable() });
        await open();
        mark('bar opened');
        style('opened');
        await wait(900);
        mark('click in the box');
        const c1 = await click(TARGET, 'start');
        await wait(1200);
        style('after a click');
        const caretAfterClick = (await page()).box?.caret;
        mark('typing ab');
        await type('ab');
        await wait(600);
        style('after typing');
        const typedText = (await page()).value;
        mark('click in the box again');
        const c2 = await click(TARGET, 'start');
        await wait(1200);
        mark('double click in the box');
        const c3 = await click(TARGET, 'start', 2);
        await wait(1200);
        style('after a double click');
        const selectedAll = (await page()).box?.all;
        mark('typing c over the selection');
        await type('c');
        await wait(500);
        const replaced = (await page()).value;
        mark('Escape');
        await key('tap 27');
        await wait(900);
        const rel = (at) => at - t0;
        const others = fronts.since(t0).map((e) => ({ ms: rel(e.at), hwnd: e.hwnd, who: e.hwnd === TARGET ? 'app' : e.hwnd === fyx() ? 'FYX' : 'other' }));
        const appEvents = (stand('target').events || []).slice(appEventsAtStart).map((s) => ({ ms: rel(Number(s.split(' ')[1])), what: s.split(' ')[0] }));
        const fyxSide = fyxFocus.filter((e) => e.at >= t0).map((e) => ({ ms: rel(e.at), what: e.what }));
        fronts.stop();
        const appBlurred = appEvents.some((e) => e.what === 'BLUR' || e.what === 'box-blur');
        const fyxFront = others.some((e) => e.who !== 'app');
        const styleKept = styles.every((st) => st.noActivate && !st.canBeFocused);
        record('F1', 'Clicking and double-clicking the bar and typing: the app is never deactivated (no BLUR), no other window ever comes to the front, Fyx gets no focus', !appBlurred && !fyxFront && fyxSide.length === 0 && [c1, c2, c3].every((c) => c.startsWith('ok')), { clicks: [c1, c2, c3], steps: marks, foregroundChanges: others, appSaw: appEvents, fyxWindowSaw: fyxSide });
        record('F2', 'While the bar takes typing its window keeps WS_EX_NOACTIVATE and cannot be activated, after opening, clicks and typing; the clicks still work (cursor placed, text typed, a double click selects it all and typing replaces it)', styleKept && caretAfterClick === 0 && typedText === 'ab' && selectedAll === true && replaced === 'c', { styles, cursorAfterClick: caretAfterClick, typedText, selectedAllAfterDoubleClick: selectedAll, textAfterTypingOverSelection: replaced });
        return finish();
    }

    if (part === 'paste') {
        // Issue 2 (the owner, 23 Nov): pasting into other apps failed after using Fyx. The person's clipboard is kept and
        // put back; the test does not run with an image or files on it, which it could not put back.
        // This Electron's clipboard reads and writes text only, so the person's clipboard is kept as text; with a picture or
        // copied files on it (asked of Windows itself) the cases are not run rather than lose them.
        const { clipboard } = require('electron');
        let unsafe = '';
        try {
            const IsClipboardFormatAvailable = koffi.load('user32.dll').func('bool __stdcall IsClipboardFormatAvailable(uint32_t format)');
            if ([2, 8, 17, 14].some((f) => IsClipboardFormatAvailable(f))) {
                unsafe = 'a picture';
            } else if (IsClipboardFormatAvailable(15)) {
                unsafe = 'copied files';
            }
        } catch (error) {
            unsafe = `something it could not check (${error.message})`;
        }
        if (unsafe) {
            record('P', 'Clipboard cases', null, `not run: the clipboard holds ${unsafe}, which the test could not put back`);
            return finish();
        }
        // Electron 45's clipboard is asynchronous: every call is awaited. Nothing is changed unless the person's text was
        // read back as text first.
        let saved;
        try {
            const text = await clipboard.readText();
            saved = typeof text === 'string' ? { text } : null;
        } catch {
            saved = null;
        }
        if (!saved) {
            record('P', 'Clipboard cases', null, 'not run: the clipboard could not be read first, so the test would not change it');
            return finish();
        }
        const MARK = `FYXPASTE${Date.now() % 100000}`;
        const count = (s) => (String(s || '').match(new RegExp(MARK, 'g')) || []).length;
        try {
            await clipboard.writeText(MARK);
            if (!(await front(TARGET))) {
                record('setup', 'stand-in app in front', false, `front: ${fg()}`);
                return finish();
            }
            await key(`guard ${TARGET}`);

            // P1: Ctrl+V while the bar takes typing puts the clipboard in the bar, and nothing in the app.
            await open();
            await key('tap 86 ctrl');
            await wait(450);
            const p1 = await page();
            record('P1', 'Ctrl+V while Fyx takes typing pastes the clipboard into the bar (and nothing into the app)', p1.value === MARK && count(stand('target').text) === 0, { barText: p1.value, appText: stand('target').text });

            // P2: a quick click into the app while the bar is open ends the capture at once; Ctrl+V then pastes in the app.
            const r = windowRect(TARGET);
            const x = Math.round(r.left + (r.right - r.left) * 0.5);
            const y = Math.round(r.top + (r.bottom - r.top) * 0.65);
            const clickedAt = Date.now();
            const c = await key(`click ${x} ${y} ${TARGET} 1`);
            const released = await until(() => !m.passiveOn && !anyHook(), 1500);
            const releasedMs = Date.now() - clickedAt;
            const pastedAt = Date.now();
            await key('tap 86 ctrl');
            // How long the paste takes to show in the app (its own state is written every 150 ms), up to 3 s.
            const arrived = await until(() => count(stand('target').text) === 1, 3000);
            const pasteMs = Date.now() - pastedAt;
            const appAfter = stand('target').text;
            record('P2', 'A quick click into the app while the bar is open releases the keyboard at once; Ctrl+V then pastes in the app', c.startsWith('ok') && released && arrived && count(appAfter) === 1 && fg() === TARGET, { click: c, released, releasedWithinMs: releasedMs, barStillOpen: m.win.isVisible(), pasteArrived: arrived, pasteShownWithinMs: pasteMs, appText: appAfter, foreground: fg() });

            // P3: another app comes to the front (as with Alt+Tab): Ctrl+V pastes there.
            await front(TARGET);
            await key(`guard ${TARGET}`);
            await open();
            const toOther = await front(OTHER);
            await key(`guard ${OTHER}`);
            await wait(200);
            await key('tap 86 ctrl');
            await wait(450);
            const otherText = stand('other').text;
            record('P3', 'Another app comes to the front while the bar is open: Ctrl+V pastes in that app', toOther && count(otherText) === 1 && !anyHook(), { otherInFront: toOther, otherText, hooked: anyHook() });

            // P4: closed with Escape: Ctrl+V pastes in the app again.
            await front(TARGET);
            await key(`guard ${TARGET}`);
            await open();
            await key('tap 27');
            await until(() => !anyHook(), 1500);
            await wait(150);
            const before = count(stand('target').text);
            await key('tap 86 ctrl');
            await wait(450);
            const after = count(stand('target').text);
            record('P4', 'After Escape closes Fyx, Ctrl+V pastes in the app', after === before + 1 && !anyHook(), { before, after, hooked: anyHook() });
        } catch (error) {
            record('P', 'Clipboard cases', false, `the test itself failed: ${error.message}`);
        } finally {
            try {
                if (saved.text) {
                    await clipboard.writeText(saved.text);
                } else {
                    await clipboard.clear();
                }
                notes.clipboardPutBack = (await clipboard.readText()) === saved.text;
            } catch (error) {
                notes.clipboardPutBack = `failed: ${error.message}`;
            }
            // Never leave the person with the test's text, whatever happened above.
            try {
                if ((await clipboard.readText()) === MARK) {
                    await clipboard.clear();
                }
            } catch {
                // Reported above.
            }
        }
        return finish();
    }

    if (part === 'ends') {
        // 12b. Fyx's window is closed unexpectedly while it takes typing.
        if (!(await front(TARGET))) {
            record('setup', 'stand-in app in front', false, `front: ${fg()}`);
            return finish();
        }
        await key(`guard ${TARGET}`);
        const o = await open();
        const on = m.desk.keyboardHooked();
        m.win.destroy();
        const released = await until(() => !m.desk.keyboardHooked(), 3000);
        await wait(250);
        const before = stand('target').text;
        const t = await type('e');
        await wait(450);
        const after = stand('target').text;
        record('12b', 'Fyx\'s window is destroyed while typing: the hook is released and keys reach the app', o && on && released && balanced() && t === 'ok' && after === `${before}e` && fg() === TARGET, { opened: o, hookedBefore: on, released, hooks: m.desk.hookCounts(), appTextBefore: before, appTextAfter: after });
        await wait(700);
        return finish();
    }

    if (part === 'kill') {
        // 12d. The process is killed while it takes typing: the launcher kills it once this is written.
        if (!(await front(TARGET))) {
            record('setup', 'stand-in app in front', false, `front: ${fg()}`);
            return finish();
        }
        const o = await open();
        fs.writeFileSync(path.join(dir, 'kill-ready.json'), JSON.stringify({ opened: o, hooked: m.desk.keyboardHooked(), pid: process.pid }));
        helper.stop();
    }
    return undefined;
};
