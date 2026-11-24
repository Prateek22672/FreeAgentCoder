'use strict';

/**
 * `node scripts/passive-test.js [results.json]`: the acceptance test of passive typing (0.8.41) on this computer's real
 * desktop. It waits until nobody has touched the keyboard or mouse for 20 seconds (it gives up after 15 minutes), then:
 *   - opens two stand-in apps (test/passive-target.ps1) and runs the real app from source in a folder of its own, three
 *     times: the main cases (test/passive-run.js), the window destroyed while typing, and the process killed while typing;
 *   - after each run ends with the keyboard hook in place, presses a key into the stand-in to show keys reach apps again;
 *   - closes the stand-ins, puts back in front the window that was in front before, and writes every result.
 * The person's own settings, to-dos and the installed Fyx are never touched.
 */

const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const electron = require('electron');
const koffi = require('koffi');
const { startHelper, keysFor } = require('../test/passive-helper');

const { parseMedia } = require('../lib/media');

const APP = path.join(__dirname, '..');
/** ffmpeg, for the capture part's screenshots and recordings (GDI, Desktop Duplication, Windows Graphics Capture). */
const FFMPEG = (() => {
    try {
        return process.env.FYX_FFMPEG || execFileSync('where', ['ffmpeg'], { encoding: 'utf8' }).split(/\r?\n/)[0].trim();
    } catch {
        return '';
    }
})();
const OUT = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'fyx-passive-results.json'));
// Which parts: main, ends, kill (the acceptance cases), focus and paste (the owner's two reports, 23 Nov).
const PARTS = (process.argv[3] || 'focus,paste,main,ends,kill').split(',');
// The owner may ask for it at once: FYX_PASSIVE_IDLE_MS shortens the wait, FYX_PASSIVE_IGNORE_MEDIA skips the media check.
const IDLE_NEEDED = Number(process.env.FYX_PASSIVE_IDLE_MS) || 30_000;
const WAIT_AT_MOST = 30 * 60_000;

const user32 = koffi.load('user32.dll');
const kernel32 = koffi.load('kernel32.dll');
koffi.struct('FYX_LASTINPUT', { cbSize: 'uint32_t', dwTime: 'uint32_t' });
const GetLastInputInfo = user32.func('bool __stdcall GetLastInputInfo(_Inout_ FYX_LASTINPUT *info)');
const GetTickCount = kernel32.func('uint32_t __stdcall GetTickCount()');
const GetForegroundWindow = user32.func('intptr_t __stdcall GetForegroundWindow()');
const GetTopWindow = user32.func('intptr_t __stdcall GetTopWindow(intptr_t h)');
const GetWindow = user32.func('intptr_t __stdcall GetWindow(intptr_t h, uint32_t cmd)');
const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(intptr_t h)');
const IsWindow = user32.func('bool __stdcall IsWindow(intptr_t h)');
const GetWindowTextW = user32.func('int __stdcall GetWindowTextW(intptr_t h, void *buf, int n)');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (line) => console.log(`[${new Date().toLocaleTimeString()}] ${line}`);

function idleFor() {
    const info = { cbSize: 8, dwTime: 0 };
    GetLastInputInfo(info);
    return (GetTickCount() - info.dwTime) >>> 0;
}

/** Whether something is playing (a video being watched counts as someone at the computer), from Windows' "now playing". */
function playing() {
    return new Promise((resolve) => {
        const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(APP, 'lib', 'media-reader.ps1')], { windowsHide: true });
        let buffer = '';
        const done = (value) => {
            clearTimeout(timer);
            child.kill();
            resolve(value);
        };
        const timer = setTimeout(() => done(false), 12_000);
        child.stdout.setEncoding('utf8');
        child.stdout.on('data', (chunk) => {
            buffer += chunk;
            const line = buffer.split(/\r?\n/)[0];
            if (buffer.includes('\n')) {
                done(!!parseMedia(line)?.playing);
            }
        });
        child.on('error', () => done(false));
    });
}

function windows() {
    const list = [];
    const buf = Buffer.alloc(1024);
    for (let h = GetTopWindow(0); h; h = GetWindow(h, 2)) {
        if (IsWindowVisible(h)) {
            const n = GetWindowTextW(h, buf, 512);
            if (n > 0) {
                list.push({ hwnd: Number(h), title: buf.toString('utf16le', 0, n * 2) });
            }
        }
    }
    return list;
}

const readJson = (file) => {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
    } catch {
        return null;
    }
};

async function untilFile(file, ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
        const v = readJson(file);
        if (v) {
            return v;
        }
        await wait(150);
    }
    return null;
}

async function main() {
    say(`Waiting for ${IDLE_NEEDED / 1000} s with no keyboard or mouse use and nothing playing (up to ${WAIT_AT_MOST / 60_000} min)…`);
    const started = Date.now();
    for (;;) {
        if (Date.now() - started > WAIT_AT_MOST) {
            say('Not run: the computer was in use the whole time.');
            fs.writeFileSync(OUT, JSON.stringify({ ran: false, why: 'the computer was in use' }, null, 2));
            return;
        }
        if (idleFor() < IDLE_NEEDED) {
            await wait(1000);
            continue;
        }
        if (!process.env.FYX_PASSIVE_IGNORE_MEDIA && (await playing())) {
            say('Something is playing: waiting.');
            await wait(30_000);
            continue;
        }
        if (idleFor() >= IDLE_NEEDED) {
            break;
        }
    }
    const original = Number(GetForegroundWindow());
    const all = windows();
    const vscode = all.find((w) => /Visual Studio Code$/.test(w.title))?.hwnd || 0;
    const chrome = all.find((w) => / - Google Chrome$/.test(w.title))?.hwnd || 0;
    say(`Idle. In front: ${original}. VS Code: ${vscode || 'none'}. Chrome: ${chrome || 'none'}.`);

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fyx-passive-'));
    const home = path.join(dir, 'home');
    fs.mkdirSync(home);
    fs.writeFileSync(path.join(home, 'desktop.json'), JSON.stringify({ settingsVersion: 11, setupDone: true, widget: false, float: true, floatStyle: 'icon', floatTuck: false, showOnOpen: false, startAtLogin: false, wakeWord: false, talk: false, talkAsked: true }));
    const stop = path.join(dir, 'stop.flag');
    const stand = (name, title, left) => spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(APP, 'test', 'passive-target.ps1'), '-Title', title, '-Out', path.join(dir, `${name}.json`), '-Stop', stop, '-Left', String(left), '-Top', '70'], { windowsHide: false, stdio: 'ignore' });
    stand('other', 'Fyx passive test - other app', 660);
    await wait(700);
    stand('target', 'Fyx passive test - app', 80);
    const target = (await untilFile(path.join(dir, 'target.json'), 25_000))?.hwnd || 0;
    const other = (await untilFile(path.join(dir, 'other.json'), 25_000))?.hwnd || 0;
    const report = { ran: true, at: new Date().toISOString(), foregroundBefore: original, windows: { target, other, vscode, chrome }, parts: {}, results: [] };
    const helper = startHelper();
    await helper.ready();
    const appText = () => readJson(path.join(dir, 'target.json'))?.text || '';
    /** A key pressed into the stand-in once Fyx is gone: it must arrive. */
    const keyReaches = async (letter) => {
        await helper.ask(`front ${target}`);
        await wait(300);
        await helper.ask(`guard ${target}`);
        const before = appText();
        const r = await helper.ask(keysFor(letter)[0]);
        await wait(500);
        const after = appText();
        return { pressed: r, before, after, arrived: after === `${before}${letter}` };
    };

    const run = (part, onStart) => new Promise((resolve) => {
        const env = { ...process.env, FYX_FFMPEG: FFMPEG, FYX_TEST_HOME: home, FYX_TEST_FEED: 'http://127.0.0.1:9/feed', FYX_PASSIVE_DIR: dir, FYX_PASSIVE_PART: part, FYX_PASSIVE_TARGET: String(target), FYX_PASSIVE_OTHER: String(other), FYX_PASSIVE_VSCODE: String(vscode), FYX_PASSIVE_CHROME: String(chrome) };
        delete env.ELECTRON_RUN_AS_NODE;
        const child = spawn(electron, [APP, '--passive-test'], { env, stdio: 'ignore', windowsHide: false });
        const timer = setTimeout(() => child.kill(), 180_000);
        child.on('exit', (code, signal) => {
            clearTimeout(timer);
            resolve({ code, signal });
        });
        onStart?.(child);
    });

    const simple = async (part) => {
        say(`Part ${part}…`);
        report.parts[part] = await run(part);
        const got = readJson(path.join(dir, `results-${part}.json`));
        report.results.push(...(got?.results || [{ id: part, name: `${part} part`, ok: false, detail: 'it wrote no results' }]));
        if (got?.notes) {
            report.notes = { ...(report.notes || {}), [part]: got.notes };
        }
    };
    if (target && other) {
        for (const part of PARTS.filter((p) => !['main', 'ends', 'kill'].includes(p))) {
            await simple(part);
        }
    }
    if (target && other && PARTS.includes('main')) {
        say('Part main: the main cases…');
        report.parts.main = await run('main');
        const main = readJson(path.join(dir, 'results-main.json'));
        report.results.push(...(main?.results || [{ id: 'main', name: 'main part', ok: false, detail: 'it wrote no results' }]));
        const quit = readJson(path.join(dir, 'quit-main.json'));
        const after = await keyReaches('j');
        report.results.push({ id: '12c', name: 'Fyx quits with the bar open and taking typing: the hook is gone at quitting and keys reach the app after', ok: main?.notes?.hookedAtQuitRequest === true && quit?.hookedAtQuit === false && after.arrived, detail: { hookedWhenQuitWasAsked: main?.notes?.hookedAtQuitRequest, hookedAtQuit: quit?.hookedAtQuit, hooksAtQuit: quit?.counts, keyAfterQuit: after } });

    }
    if (target && other && PARTS.includes('ends')) {
        say('Part ends: the window destroyed while typing…');
        report.parts.ends = await run('ends');
        report.results.push(...(readJson(path.join(dir, 'results-ends.json'))?.results || [{ id: '12b', name: 'window destroyed', ok: false, detail: 'it wrote no results' }]));

    }
    if (target && other && PARTS.includes('kill')) {
        say('Part kill: the process killed while typing…');
        let killed = null;
        report.parts.kill = await run('kill', async (child) => {
            const ready = await untilFile(path.join(dir, 'kill-ready.json'), 60_000);
            killed = { ready };
            try {
                execFileSync('taskkill', ['/F', '/T', '/PID', String(child.pid)], { stdio: 'ignore' });
                killed.taskkill = 'ok';
            } catch (error) {
                killed.taskkill = error.message;
            }
        });
        const afterKill = await keyReaches('k');
        report.results.push({ id: '12d', name: 'Fyx is killed (taskkill /F) with the hook in place: Windows drops the hook with the process and keys reach the app', ok: killed?.ready?.hooked === true && afterKill.arrived, detail: { ...killed, keyAfterKill: afterKill } });
    }
    if (!target || !other) {
        report.results.push({ id: 'setup', name: 'stand-in apps opened', ok: false, detail: { target, other } });
    }

    fs.writeFileSync(stop, '1');
    await wait(800);
    if (original && IsWindow(original)) {
        report.foregroundRestored = await helper.ask(`front ${original}`);
    }
    helper.stop();
    const evidence = fs.readdirSync(dir).filter((f) => /^evidence-.*[.]png$/.test(f));
    if (evidence.length) {
        const keep = path.join(path.dirname(OUT), 'fyx-capture-evidence');
        fs.mkdirSync(keep, { recursive: true });
        for (const f of evidence) {
            fs.copyFileSync(path.join(dir, f), path.join(keep, f));
        }
        report.evidence = keep;
    }
    const picture = path.join(dir, 'bar-typing.png');
    if (fs.existsSync(picture)) {
        const keep = path.join(path.dirname(OUT), 'fyx-passive-bar-typing.png');
        fs.copyFileSync(picture, keep);
        report.picture = keep;
    }
    report.log = (fs.existsSync(path.join(home, 'fyx-log.txt')) ? fs.readFileSync(path.join(home, 'fyx-log.txt'), 'utf8') : '').split('\n').filter((l) => /passive|error/i.test(l)).slice(-60);
    fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
    await wait(500);
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    for (const r of report.results) {
        say(`${r.interrupted ? 'INTERRUPTED' : r.ok === null ? 'NOT RUN    ' : r.ok ? 'PASS       ' : 'FAIL       '} ${r.id}  ${r.name}`);
    }
    say(`Written to ${OUT}`);
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
