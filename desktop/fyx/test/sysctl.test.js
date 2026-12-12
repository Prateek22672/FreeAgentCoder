'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const sys = require('../lib/sysctl');

// Nothing here touches the real computer: every program the module would start goes to a fake runner instead.
const realPlatform = process.platform;
const setPlatform = (p) => Object.defineProperty(process, 'platform', { value: p, configurable: true });

test.beforeEach(() => {
    setPlatform('win32');
    sys._setRunner(() => Promise.reject(new Error('no runner installed')));
});
test.afterEach(() => {
    setPlatform(realPlatform);
    sys._setRunner();
});

/** Installs a fake runner; `answer({ file, args, script })` is what the program would have printed (or throws for a failure). */
function install(answer, opts) {
    const calls = [];
    sys._setRunner(async (file, args, ms) => {
        const call = { file, args, ms, script: args[args.length - 1] };
        calls.push(call);
        return answer(call);
    }, opts);
    return calls;
}

const reg = (hex) => `\r\nHKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize\r\n    AppsUseLightTheme    REG_DWORD    ${hex}\r\n\r\n`;
const hang = () => new Promise(() => undefined);

/* ---------- dark mode ---------- */

test('getDark reads the apps theme value: 0 is dark, 1 is light', async () => {
    const calls = install(() => reg('0x0'));
    assert.equal(await sys.getDark(), true);
    assert.equal(calls[0].file, 'reg.exe');
    assert.deepEqual(calls[0].args.slice(0, 1).concat(calls[0].args.slice(2)), ['query', '/v', 'AppsUseLightTheme']);
    assert.match(calls[0].args[1], /^HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize$/);
    install(() => reg('0x1'));
    assert.equal(await sys.getDark(), false);
});

test('getDark says null for output it cannot read and for a failed program', async () => {
    install(() => 'ERROR: The system was unable to find the specified registry key or value.');
    assert.equal(await sys.getDark(), null);
    install(() => '');
    assert.equal(await sys.getDark(), null);
    install(() => { throw new Error('exit 1'); });
    assert.equal(await sys.getDark(), null);
});

test('setDark(true) writes 0 to both values, then broadcasts the change', async () => {
    const calls = install(() => '');
    assert.equal(await sys.setDark(true), true);
    assert.equal(calls.length, 3);
    const writes = calls.slice(0, 2);
    assert.ok(writes.every((c) => c.file === 'reg.exe' && c.args[0] === 'add' && c.args.includes('REG_DWORD')));
    assert.deepEqual(writes.map((c) => c.args[c.args.indexOf('/v') + 1]).sort(), ['AppsUseLightTheme', 'SystemUsesLightTheme']);
    assert.ok(writes.every((c) => c.args[c.args.indexOf('/d') + 1] === '0' && c.args.includes('/f')));
    assert.equal(calls[2].file, 'powershell.exe');
    assert.deepEqual(calls[2].args.slice(0, 5), ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command']);
    assert.match(calls[2].script, /SendMessageTimeout/);
    assert.match(calls[2].script, /'ImmersiveColorSet'/);
    assert.match(calls[2].script, /0xffff/);
    assert.match(calls[2].script, /0x1A/);
});

test('setDark(false) writes 1 (light)', async () => {
    const calls = install(() => '');
    assert.equal(await sys.setDark(false), true);
    assert.ok(calls.slice(0, 2).every((c) => c.args[c.args.indexOf('/d') + 1] === '1'));
});

test('setDark refuses anything but true or false, and starts nothing', async () => {
    const calls = install(() => '');
    for (const bad of ['yes', 'true', 1, 0, null, undefined, {}, [], NaN]) {
        assert.equal(await sys.setDark(bad), false);
    }
    assert.equal(calls.length, 0);
});

test('setDark: a failed write is false and nothing is broadcast; a failed broadcast still counts as done', async () => {
    let calls = install((c) => { if (c.file === 'reg.exe') throw new Error('access denied'); return ''; });
    assert.equal(await sys.setDark(true), false);
    assert.equal(calls.some((c) => c.file === 'powershell.exe'), false);

    calls = install((c) => { if (c.file === 'powershell.exe') throw new Error('compile failed'); return ''; });
    assert.equal(await sys.setDark(true), true);

    // Only one of the two values written is not "done" either.
    install((c) => { if (c.args.includes('SystemUsesLightTheme')) throw new Error('denied'); return ''; });
    assert.equal(await sys.setDark(false), false);
});

/* ---------- brightness ---------- */

test('getBrightness parses what PowerShell prints', async () => {
    install(() => '75\r\n');
    assert.equal(await sys.getBrightness(), 75);
    install(() => 'some warning\r\n0\r\n');
    assert.equal(await sys.getBrightness(), 0);
    install(() => '100');
    assert.equal(await sys.getBrightness(), 100);
    install(() => '140\r\n');
    assert.equal(await sys.getBrightness(), 100, 'a value over 100 is held to 100');
});

test('getBrightness: no built-in screen is null and is remembered for the session', async () => {
    const calls = install(() => 'none\r\n');
    assert.equal(await sys.getBrightness(), null);
    assert.equal(await sys.getBrightness(), null);
    assert.equal(await sys.setBrightness(40), false, 'and setting it does not start a program either');
    assert.equal(calls.length, 1);
});

test('getBrightness: junk or a failure is null but is NOT remembered', async () => {
    let calls = install(() => 'banana');
    assert.equal(await sys.getBrightness(), null);
    assert.equal(await sys.getBrightness(), null);
    assert.equal(calls.length, 2);
    calls = install(() => { throw new Error('exit 1'); });
    assert.equal(await sys.getBrightness(), null);
    assert.equal(await sys.getBrightness(), null);
    assert.equal(calls.length, 2);
    // ...so a later good answer still works.
    install(() => '33');
    assert.equal(await sys.getBrightness(), 33);
});

test('setBrightness rounds to a whole percent and holds it to 0..100', async () => {
    const calls = install(() => 'ok');
    const sent = async (n) => {
        calls.length = 0;
        const ok = await sys.setBrightness(n);
        const hit = /Brightness = \[byte\](\d+) \}/.exec(calls[0].script);
        return { ok, sent: hit && Number(hit[1]) };
    };
    assert.deepEqual(await sent(-5), { ok: true, sent: 0 });
    assert.deepEqual(await sent(250), { ok: true, sent: 100 });
    assert.deepEqual(await sent(50.6), { ok: true, sent: 51 });
    assert.deepEqual(await sent(50.4), { ok: true, sent: 50 });
    assert.deepEqual(await sent(50.5), { ok: true, sent: 51 }, 'a half goes up');
    assert.deepEqual(await sent(0), { ok: true, sent: 0 });
    assert.deepEqual(await sent(100), { ok: true, sent: 100 });
    assert.deepEqual(await sent(-0.4), { ok: true, sent: 0 });
});

test('setBrightness uses the WMI method with a 1 second timeout', async () => {
    const calls = install(() => 'ok');
    await sys.setBrightness(60);
    assert.equal(calls[0].file, 'powershell.exe');
    assert.match(calls[0].script, /-ClassName WmiMonitorBrightnessMethods/);
    assert.match(calls[0].script, /-MethodName WmiSetBrightness/);
    assert.match(calls[0].script, /Timeout = \[uint32\]1; Brightness = \[byte\]60/);
});

test('setBrightness refuses anything that is not a real number, and starts nothing', async () => {
    const calls = install(() => 'ok');
    for (const bad of ['50', '50; calc', null, undefined, NaN, Infinity, -Infinity, {}, [], true, 5n]) {
        assert.equal(await sys.setBrightness(bad), false);
    }
    assert.equal(calls.length, 0);
});

test('setBrightness is false when the program fails or says it did not work', async () => {
    install(() => { throw new Error('exit 1'); });
    assert.equal(await sys.setBrightness(50), false);
    install(() => '');
    assert.equal(await sys.setBrightness(50), false);
});

/* ---------- Bluetooth and Wi-Fi ---------- */

test('getRadio reads on and off, asking for the right radio kind', async () => {
    let calls = install(() => 'on\r\n');
    assert.equal(await sys.getRadio('bluetooth'), 'on');
    assert.match(calls[0].script, /\$_\.Kind\.ToString\(\) -eq 'Bluetooth'/);
    assert.match(calls[0].script, /RequestAccessAsync/);
    assert.match(calls[0].script, /GetRadiosAsync/);
    calls = install(() => 'off\r\n');
    assert.equal(await sys.getRadio('wifi'), 'off');
    assert.match(calls[0].script, /\$_\.Kind\.ToString\(\) -eq 'WiFi'/);
});

test('getRadio: no such radio is remembered for that kind only', async () => {
    const calls = install((c) => (/'Bluetooth'/.test(c.script) ? 'none' : 'on'));
    assert.equal(await sys.getRadio('bluetooth'), 'none');
    assert.equal(await sys.getRadio('bluetooth'), 'none');
    assert.equal(await sys.setRadio('bluetooth', true), false, 'setting a missing radio starts nothing');
    assert.equal(calls.length, 1);
    assert.equal(await sys.getRadio('wifi'), 'on');
    assert.equal(calls.length, 2);
});

test('getRadio: denied, disabled, unknown, junk and failures are none but are NOT remembered', async () => {
    for (const printed of ['denied', 'disabled', 'unknown', 'banana', '']) {
        const calls = install(() => printed);
        assert.equal(await sys.getRadio('wifi'), 'none', printed);
        assert.equal(await sys.getRadio('wifi'), 'none', printed);
        assert.equal(calls.length, 2, `${printed} is asked again`);
    }
    const calls = install(() => { throw new Error('exit 1'); });
    assert.equal(await sys.getRadio('bluetooth'), 'none');
    assert.equal(await sys.getRadio('bluetooth'), 'none');
    assert.equal(calls.length, 2);
});

test('"off" is never remembered, so turning it on from elsewhere is seen', async () => {
    let printed = 'off';
    install(() => printed);
    assert.equal(await sys.getRadio('wifi'), 'off');
    printed = 'on';
    assert.equal(await sys.getRadio('wifi'), 'on');
});

test('getRadio and setRadio refuse any other kind, and start nothing', async () => {
    const calls = install(() => 'on');
    for (const bad of ['Bluetooth', 'WIFI', 'wi-fi', "bluetooth'; calc; '", '', 'cellular', 'constructor', '__proto__', null, undefined, 7, {}, ['wifi']]) {
        assert.equal(await sys.getRadio(bad), 'none');
        assert.equal(await sys.setRadio(bad, true), false);
    }
    assert.equal(calls.length, 0);
});

test('setRadio sends the right kind and the right state, and is true only when Windows allowed it', async () => {
    let calls = install(() => 'allowed\r\n');
    assert.equal(await sys.setRadio('bluetooth', false), true);
    assert.match(calls[0].script, /\$_\.Kind\.ToString\(\) -eq 'Bluetooth'/);
    assert.match(calls[0].script, /RadioState\]::Off\)/);
    assert.equal(await sys.setRadio('wifi', true), true);
    assert.match(calls[1].script, /\$_\.Kind\.ToString\(\) -eq 'WiFi'/);
    assert.match(calls[1].script, /RadioState\]::On\)/);

    for (const printed of ['denied', 'deniedbyuser', '', 'none']) {
        install(() => printed);
        assert.equal(await sys.setRadio('wifi', true), false, printed);
    }
    install(() => { throw new Error('exit 1'); });
    assert.equal(await sys.setRadio('wifi', true), false);
});

test('setRadio refuses a state that is not true or false, and starts nothing', async () => {
    const calls = install(() => 'allowed');
    for (const bad of ['on', 'off', 1, 0, null, undefined, {}]) {
        assert.equal(await sys.setRadio('wifi', bad), false);
    }
    assert.equal(calls.length, 0);
});

test('asking the same radio twice at once starts one program, and a set in between starts a fresh question', async () => {
    let release;
    const calls = install(() => new Promise((resolve) => { release = resolve; }));
    const a = sys.getRadio('wifi');
    const b = sys.getRadio('wifi');
    await new Promise((r) => setImmediate(r));
    assert.equal(calls.length, 1);
    release('on');
    assert.deepEqual(await Promise.all([a, b]), ['on', 'on']);

    // A switch flipped while a question is open: the next question must not reuse the old answer.
    const answers = [];
    install((c) => new Promise((resolve) => answers.push({ c, resolve })));
    const before = sys.getRadio('wifi');
    const flip = sys.setRadio('wifi', false);
    const after = sys.getRadio('wifi');
    await new Promise((r) => setImmediate(r));
    assert.equal(answers.length, 3, 'the get after the set asked again');
    answers[0].resolve('on');
    answers[1].resolve('allowed');
    answers[2].resolve('off');
    assert.deepEqual(await Promise.all([before, flip, after]), ['on', true, 'off']);
});

/* ---------- time limits ---------- */

test('a program that never answers ends every call quickly with the "not available" answer', async () => {
    install(hang, { timeoutMs: 60 });
    const t = Date.now();
    assert.equal(await sys.getDark(), null);
    assert.equal(await sys.setDark(true), false);
    assert.equal(await sys.getBrightness(), null);
    assert.equal(await sys.setBrightness(50), false);
    assert.equal(await sys.getRadio('bluetooth'), 'none');
    assert.equal(await sys.setRadio('wifi', true), false);
    assert.ok(Date.now() - t < 1500, `took ${Date.now() - t} ms`);
});

test('a timeout is not remembered as "no hardware"', async () => {
    let calls = install(hang, { timeoutMs: 40 });
    assert.equal(await sys.getBrightness(), null);
    assert.equal(await sys.getRadio('wifi'), 'none');
    calls = install(() => '50', { timeoutMs: 40 });
    assert.equal(await sys.getBrightness(), 50);
    assert.equal(calls.length, 1);
});

test('the programs of one call share one 4 second budget', async () => {
    const calls = install(async () => {
        await new Promise((r) => setTimeout(r, 120));
        return '';
    }, { timeoutMs: 4000 });
    assert.equal(await sys.setDark(true), true);
    assert.ok(calls.every((c) => c.ms <= 4000 && c.ms > 0));
    assert.ok(calls[2].ms < calls[0].ms, 'the broadcast gets what the writes left');
});

test('a call that runs out of time during the writes fails cleanly and starts no broadcast', async () => {
    const calls = install(async (c) => {
        if (c.file === 'reg.exe') await new Promise((r) => setTimeout(r, 90));
        return '';
    }, { timeoutMs: 70 });
    assert.equal(await sys.setDark(true), false);
    assert.equal(calls.some((c) => c.file === 'powershell.exe'), false);
});

test('the default time budget is 4 seconds', async () => {
    const calls = install(() => reg('0x0'));
    await sys.getDark();
    assert.ok(calls[0].ms <= 4000 && calls[0].ms > 3500, `budget was ${calls[0].ms}`);
});

/* ---------- not Windows ---------- */

test('on anything but Windows everything is "not available" and nothing starts', async () => {
    for (const platform of ['linux', 'darwin']) {
        setPlatform(platform);
        const calls = install(() => 'on');
        assert.equal(await sys.getDark(), null);
        assert.equal(await sys.setDark(true), false);
        assert.equal(await sys.getBrightness(), null);
        assert.equal(await sys.setBrightness(50), false);
        assert.equal(await sys.getRadio('bluetooth'), 'none');
        assert.equal(await sys.getRadio('wifi'), 'none');
        assert.equal(await sys.setRadio('bluetooth', true), false);
        assert.equal(await sys.setRadio('wifi', false), false);
        assert.equal(calls.length, 0, platform);
    }
});

/* ---------- what reaches PowerShell ---------- */

test('only fixed text and whole numbers ever reach a script, and no call ever uses a shell string', async () => {
    const calls = install((c) => (/SetStateAsync/.test(c.script) ? 'allowed' : /WmiSetBrightness/.test(c.script) ? 'ok' : '1'));
    await sys.setBrightness(42.2);
    await sys.setRadio('wifi', true);
    await sys.setRadio('bluetooth', false);
    await sys.getBrightness();
    await sys.getRadio('wifi');
    await sys.setDark(true);
    for (const c of calls) {
        assert.ok(['powershell.exe', 'reg.exe'].includes(c.file));
        assert.ok(Array.isArray(c.args) && c.args.every((a) => typeof a === 'string'));
    }
    const scripts = calls.filter((c) => c.file === 'powershell.exe').map((c) => c.script);
    // The brightness script differs from the template only in the number.
    assert.ok(scripts.some((s) => /Brightness = \[byte\]42 \}/.test(s)));
    // Each radio script names exactly one of the two known kinds and one of the two states.
    for (const s of scripts.filter((x) => /Radios\.Radio\]/.test(x))) {
        const kinds = s.match(/-eq '(\w+)' \}/g);
        assert.equal(kinds.length, 1);
        assert.match(kinds[0], /'(Bluetooth|WiFi)'/);
    }
});
