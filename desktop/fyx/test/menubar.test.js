'use strict';

// The menu bar's logic (lib/menubar.js). Nothing here touches the computer: Sleep, Restart, Shut Down, Lock and Sign Out
// are only checked as descriptions of what would run.
const test = require('node:test');
const assert = require('node:assert/strict');
const mb = require('../lib/menubar');

test('an old settings file with no menu bar keys loads as off with the default items', () => {
    const s = mb.readSettings({ widget: true, theme: 'classic' });
    assert.equal(s.menubar, false);
    assert.equal(s.menubarLook, 'auto');
    assert.equal(s.menubarSolid, false);
    assert.equal(s.menubarSeconds, false);
    assert.equal(s.menubarAutoHide, false);
    assert.deepEqual(s.menubarItems, ['fyx', 'media', 'wifi', 'battery', 'volume', 'control', 'clock']);
});

test('items keep the saved order, drop unknown and repeated ones, and an empty list stays empty', () => {
    assert.deepEqual(mb.visibleItems({ menubarItems: ['clock', 'wifi', 'nope', 'clock', 'fyx'] }), ['clock', 'wifi', 'fyx']);
    assert.deepEqual(mb.visibleItems({ menubarItems: [] }), []);
    assert.deepEqual(mb.visibleItems({ menubarItems: 'junk' }), mb.DEFAULTS.menubarItems);
});

test('the customise list shows the ones on first, in order, then the ones off', () => {
    const list = mb.itemList({ menubarItems: ['clock', 'battery'] });
    assert.deepEqual(list.slice(0, 2).map((i) => [i.id, i.on]), [['clock', true], ['battery', true]]);
    assert.ok(list.slice(2).every((i) => !i.on));
    assert.equal(list.length, mb.ITEMS.length);
    assert.ok(list.every((i) => typeof i.label === 'string' && i.label.length));
});

test('switching an item on adds it at the end, off removes it, moving puts it where it was dropped', () => {
    const s = { menubarItems: ['fyx', 'wifi', 'clock'] };
    assert.deepEqual(mb.toggleItem(s, 'focus', true), ['fyx', 'wifi', 'clock', 'focus']);
    assert.deepEqual(mb.toggleItem(s, 'wifi', false), ['fyx', 'clock']);
    assert.deepEqual(mb.toggleItem(s, 'bogus', true), ['fyx', 'wifi', 'clock']);
    assert.deepEqual(mb.moveItem(s, 'clock', 0), ['clock', 'fyx', 'wifi']);
    assert.deepEqual(mb.moveItem(s, 'fyx', 9), ['wifi', 'clock', 'fyx']);
    assert.deepEqual(mb.moveItem(s, 'battery', 0), ['fyx', 'wifi', 'clock']);
});

test('a page can only save the six menu bar keys, with valid values', () => {
    assert.deepEqual(mb.cleanPatch({ menubar: true, menubarLook: 'dark', menubarSolid: true, menubarSeconds: true, menubarAutoHide: true }), { menubar: true, menubarLook: 'dark', menubarSolid: true, menubarSeconds: true, menubarAutoHide: true });
    assert.deepEqual(mb.cleanPatch({ menubarLook: 'neon', menubar: 'yes', captureHide: false, groqKey: 'x' }), {});
    assert.deepEqual(mb.cleanPatch({ menubarItems: ['wifi', 'x', 'wifi'] }), { menubarItems: ['wifi'] });
});

test('the four looks use the Apple colours and the bar colours of the brief', () => {
    const lightSolid = mb.palette('light', true, true);
    assert.equal(lightSolid.bar, '#F6F6F6');
    assert.equal(lightSolid.ink, '#000000');
    assert.equal(lightSolid.green, '#34C759');
    const darkSolid = mb.palette('dark', true, false);
    assert.equal(darkSolid.bar, '#1E1E1E');
    assert.equal(darkSolid.ink, '#FFFFFF');
    assert.equal(darkSolid.green, '#30D158');
    assert.equal(mb.palette('light', false, true).bar, 'rgba(246,246,246,.82)');
    assert.equal(mb.palette('dark', false, false).bar, 'rgba(30,30,30,.82)');
    assert.equal(mb.palette('dark', false, false).menu, 'rgba(36,36,36,.82)');
});

test('auto follows Windows, light and dark do not', () => {
    assert.equal(mb.palette('auto', false, true).dark, true);
    assert.equal(mb.palette('auto', false, false).dark, false);
    assert.equal(mb.palette('light', false, true).dark, false);
    assert.equal(mb.palette('dark', false, false).dark, true);
});

test('the bar is 25 tall alone, 29 with the notch (its own height) and 34 with the pill in it', () => {
    assert.equal(mb.barHeight(false), 25);
    assert.equal(mb.barHeight(true, 'notch'), 29);
    assert.equal(mb.barHeight(true, 'island'), 34);
    assert.equal(mb.barHeight(true, 'line'), 34);
    assert.equal(mb.barHeight(true), 34);
});

test('the reserved strip is full width and flush with the top at every scaling', () => {
    // [scale, display width, display height] in real pixels, with the strip height in device-independent pixels.
    for (const [scale, w, h] of [[1, 1920, 1080], [1.25, 1920, 1080], [1.5, 2560, 1440], [2, 3840, 2160], [1.75, 2880, 1800]]) {
        for (const dip of [25, 29, 34]) {
            const px = mb.stripPx(dip, scale);
            assert.equal(px, Math.round(dip * scale));
            const r = mb.stripRect({ x: 0, y: 0, width: w, height: h }, px);
            assert.deepEqual(r, { left: 0, top: 0, right: w, bottom: px });
        }
    }
});

test('the strip follows a main display that does not start at 0,0', () => {
    const r = mb.stripRect({ x: -1920, y: 0, width: 1920, height: 1080 }, mb.stripPx(28, 1));
    assert.deepEqual(r, { left: -1920, top: 0, right: 0, bottom: 28 });
    const lower = mb.stripRect({ x: 0, y: 40, width: 1366, height: 768 }, 28);
    assert.equal(lower.bottom - lower.top, 28);
});

test('a strip Windows moved down keeps its height; a bad scale falls back to 1', () => {
    assert.deepEqual(mb.fitGranted({ left: 0, top: 40, right: 1920, bottom: 999 }, 35), { left: 0, top: 40, right: 1920, bottom: 75 });
    assert.equal(mb.stripPx(28, 0), 28);
    assert.equal(mb.stripPx(28, NaN), 28);
});

test('known apps get the names people know', () => {
    assert.equal(mb.appName({ exe: 'C:\\Users\\a\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe' }), 'Visual Studio Code');
    assert.equal(mb.appName({ exe: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' }), 'Google Chrome');
    assert.equal(mb.appName({ exe: 'C:\\Windows\\explorer.exe', cls: 'CabinetWClass' }), 'File Explorer');
    assert.equal(mb.appName({ exe: 'C:\\Windows\\explorer.exe', cls: 'Progman' }), 'Desktop');
    assert.equal(mb.appName({ exe: 'C:\\Windows\\explorer.exe', cls: 'Shell_TrayWnd' }), 'Desktop');
});

test('an unknown program gets its file name cleaned up', () => {
    assert.equal(mb.appName({ exe: 'C:\\Apps\\my_cool-app.exe' }), 'My Cool App');
    assert.equal(mb.appName({ exe: 'blender.exe' }), 'Blender');
    assert.equal(mb.appName({}), 'Desktop');
});

test('apps hosted by Windows use their window title', () => {
    assert.equal(mb.appName({ exe: 'C:\\Windows\\System32\\ApplicationFrameHost.exe', title: 'Calculator' }), 'Calculator');
    assert.equal(mb.appName({ exe: 'ApplicationFrameHost.exe', title: '' }), 'Windows app');
});

test('every menu command maps to a description, and nothing here runs anything', () => {
    assert.deepEqual(mb.commandFor('about'), { type: 'url', url: 'ms-settings:about' });
    assert.deepEqual(mb.commandFor('settings'), { type: 'url', url: 'ms-settings:' });
    assert.deepEqual(mb.commandFor('store'), { type: 'url', url: 'ms-windows-store:' });
    assert.deepEqual(mb.commandFor('wifi-settings'), { type: 'url', url: 'ms-settings:network-wifi' });
    assert.deepEqual(mb.commandFor('battery-settings'), { type: 'url', url: 'ms-settings:batterysaver' });
    assert.deepEqual(mb.commandFor('sound-settings'), { type: 'url', url: 'ms-settings:sound' });
    assert.deepEqual(mb.commandFor('forcequit'), { type: 'run', file: 'taskmgr.exe', args: [] });
    assert.deepEqual(mb.commandFor('lock'), { type: 'run', file: 'rundll32.exe', args: ['user32.dll,LockWorkStation'] });
    assert.deepEqual(mb.commandFor('restart'), { type: 'run', file: 'shutdown.exe', args: ['/r', '/t', '0'] });
    assert.deepEqual(mb.commandFor('shutdown'), { type: 'run', file: 'shutdown.exe', args: ['/s', '/t', '0'] });
    assert.deepEqual(mb.commandFor('signout'), { type: 'run', file: 'shutdown.exe', args: ['/l'] });
    assert.deepEqual(mb.commandFor('recent:3'), { type: 'recent', index: 3 });
    assert.deepEqual(mb.commandFor('media:playpause'), { type: 'media', what: 'playpause' });
    assert.deepEqual(mb.commandFor('toggle:seconds'), { type: 'toggle', key: 'menubarSeconds' });
});

test('Sleep suspends, never hibernates, even where hibernation is on', () => {
    const c = mb.commandFor('sleep');
    assert.equal(c.file, 'powershell.exe');
    const script = c.args[c.args.length - 1];
    assert.match(script, /SetSuspendState\('Suspend', \$false, \$false\)/);
    assert.doesNotMatch(script, /Hibernate/);
});

test('only Restart, Shut Down and Sign Out ask "Are you sure?" first', () => {
    for (const cmd of ['restart', 'shutdown', 'signout']) {
        assert.equal(mb.needsConfirm(cmd), true, cmd);
    }
    for (const cmd of ['sleep', 'lock', 'forcequit', 'settings', 'about']) {
        assert.equal(mb.needsConfirm(cmd), false, cmd);
    }
    const menu = mb.fyxMenu();
    for (const id of ['restart', 'shutdown', 'signout']) {
        assert.ok(menu.find((e) => e.id === id).sure, `${id} carries its question`);
    }
});

test('an unknown or odd command does nothing, so a page cannot invent one', () => {
    for (const bad of ['', 'rm -rf', 'url:https://x.test', 'recent:999', 'recent:-1', undefined, null]) {
        assert.deepEqual(mb.commandFor(bad), { type: 'none' }, String(bad));
    }
});

test('the Fyx menu lists the rows of the brief in order, with Recent Items as a submenu', () => {
    const menu = mb.fyxMenu(['a.txt', 'b.txt']);
    assert.deepEqual(menu.filter((e) => !e.sep).map((e) => e.label), ['About This PC', 'Settings…', 'Microsoft Store…', 'Recent Items', 'Force Quit…', 'Sleep', 'Restart…', 'Shut Down…', 'Lock Screen', 'Sign Out…']);
    assert.deepEqual(menu.find((e) => e.id === 'recent').sub, [{ id: 'recent:0', label: 'a.txt' }, { id: 'recent:1', label: 'b.txt' }]);
});

test('Recent Items are the newest eight shortcuts, without ".lnk"', () => {
    const files = [{ name: 'desktop.ini', mtime: 99 }, { name: 'notes.txt', mtime: 1 }];
    for (let i = 0; i < 12; i++) {
        files.push({ name: `doc${i}.docx.lnk`, mtime: 100 + i });
    }
    const out = mb.recentFrom(files, 8);
    assert.equal(out.length, 8);
    assert.equal(out[0].name, 'doc11.docx');
    assert.equal(out[7].name, 'doc4.docx');
    assert.ok(out.every((r) => r.file.endsWith('.lnk')));
});

test('the date and time read "Sat 5 Dec 9:34 PM" in 12 hours and 21:34 in 24', () => {
    const d = new Date(2026, 11, 5, 21, 34, 7);
    assert.equal(mb.clockText(d), 'Sat 5 Dec 9:34 PM');
    assert.equal(mb.clockText(d, { hour12: false }), 'Sat 5 Dec 21:34');
    assert.equal(mb.clockText(d, { seconds: true }), 'Sat 5 Dec 9:34:07 PM');
    assert.equal(mb.clockText(new Date(2026, 11, 5, 0, 5), {}), 'Sat 5 Dec 12:05 AM');
    assert.equal(mb.clockText(new Date(2026, 11, 5, 12, 0), {}), 'Sat 5 Dec 12:00 PM');
});

test("Windows' time pattern says 12 or 24 hours", () => {
    assert.equal(mb.hour12From('h:mm tt'), true);
    assert.equal(mb.hour12From('hh:mm tt'), true);
    assert.equal(mb.hour12From('HH:mm'), false);
    assert.equal(mb.hour12From(''), true);
});

test('netsh output gives the network, its signal and whether it is connected', () => {
    const on = '    Name                   : Wi-Fi\n    State                  : connected\n    SSID                   : Home Net\n    BSSID                  : aa:bb\n    Signal                 : 91%\n';
    assert.deepEqual(mb.parseWlan(on), { state: 'on', name: 'Home Net', signal: 91 });
    assert.deepEqual(mb.parseWlan('    State                  : disconnected\n'), { state: 'off', name: '', signal: 0 });
    assert.equal(mb.parseWlan('There is no wireless interface on the system.').state, 'none');
    assert.equal(mb.parseWlan('').state, 'none');
});

test('signal words, arcs and time left', () => {
    assert.equal(mb.signalWord(90), 'Excellent');
    assert.equal(mb.signalWord(10), 'Weak');
    assert.equal(mb.signalArcs(80), 3);
    assert.equal(mb.signalArcs(40), 2);
    assert.equal(mb.signalArcs(5), 1);
    assert.equal(mb.timeLeft(4800), '1 h 20 min');
    assert.equal(mb.timeLeft(1500), '25 min');
    assert.equal(mb.timeLeft(Infinity), '');
});

test('the battery is red at 20% and below unless it is charging', () => {
    assert.equal(mb.batteryTone(0.2, false), 'red');
    assert.equal(mb.batteryTone(0.21, false), 'green');
    assert.equal(mb.batteryTone(0.1, true), 'green');
});

// ---- The bar's top-left mark (menubarIcon, 6 Dec 2026) ----

test('the bar wears the FreeAgentCoder mark unless one of the five marks is chosen', () => {
    assert.equal(mb.readSettings({}).menubarIcon, 'fac');
    assert.equal(mb.readSettings({ menubarIcon: 'apple' }).menubarIcon, 'apple');
    for (const id of ['fac', 'apple', 'google', 'sphere', 'spark']) {
        assert.equal(mb.readSettings({ menubarIcon: id }).menubarIcon, id);
        assert.equal(mb.cleanMark(id), id);
    }
    // Anything else, saved by hand or by an older or newer Fyx, is the default.
    for (const bad of ['', 'Apple', 'windows', '<svg>', 7, null, undefined, ['apple']]) {
        assert.equal(mb.readSettings({ menubarIcon: bad }).menubarIcon, 'fac', String(bad));
    }
    assert.deepEqual(mb.MARKS.map(([id]) => id), ['fac', 'apple', 'google', 'sphere', 'spark']);
    assert.equal(mb.MARKS[0][0], 'fac');
});

test('a page can save only a known mark, and nothing else rides along with it', () => {
    assert.deepEqual(mb.cleanPatch({ menubarIcon: 'google' }), { menubarIcon: 'google' });
    assert.deepEqual(mb.cleanPatch({ menubarIcon: 'https://x.test/a.svg' }), {});
    assert.deepEqual(mb.cleanPatch({ menubarIcon: { id: 'apple' } }), {});
    assert.deepEqual(mb.cleanPatch({ menubarIcon: 'sphere', menubarApps: [{ path: 'C:\\x.exe' }], islandRest: 'notch' }), { menubarIcon: 'sphere' });
});

// ---- The Control Centre's commands (6 Dec 2026): ids only, a state asked for by name, a number checked ----

test('the Control Centre commands are described, never run, and name the state they want', () => {
    assert.deepEqual(mb.commandFor('radio:wifi:on'), { type: 'radio', kind: 'wifi', on: true });
    assert.deepEqual(mb.commandFor('radio:wifi:off'), { type: 'radio', kind: 'wifi', on: false });
    assert.deepEqual(mb.commandFor('radio:bluetooth:on'), { type: 'radio', kind: 'bluetooth', on: true });
    assert.deepEqual(mb.commandFor('radio:bluetooth:off'), { type: 'radio', kind: 'bluetooth', on: false });
    assert.deepEqual(mb.commandFor('dark:on'), { type: 'dark', on: true });
    assert.deepEqual(mb.commandFor('dark:off'), { type: 'dark', on: false });
    assert.deepEqual(mb.commandFor('focus:start'), { type: 'focus', what: 'start' });
    assert.deepEqual(mb.commandFor('focus:stop'), { type: 'focus', what: 'stop' });
    assert.deepEqual(mb.commandFor('toggle:island'), { type: 'toggle', key: 'island' });
    assert.deepEqual(mb.commandFor('toggle:widget'), { type: 'toggle', key: 'widget' });
    assert.deepEqual(mb.commandFor('toggle:autohide'), { type: 'toggle', key: 'menubarAutoHide' });
});

test('brightness is a whole number from 0 to 100 and nothing else', () => {
    assert.deepEqual(mb.commandFor('brightness:0'), { type: 'brightness', level: 0 });
    assert.deepEqual(mb.commandFor('brightness:55'), { type: 'brightness', level: 55 });
    assert.deepEqual(mb.commandFor('brightness:100'), { type: 'brightness', level: 100 });
    for (const bad of ['brightness:101', 'brightness:999', 'brightness:1000', 'brightness:-1', 'brightness:5.5', 'brightness: 5', 'brightness:', 'brightness:abc', 'brightness:5;calc', 'brightness']) {
        assert.deepEqual(mb.commandFor(bad), { type: 'none' }, bad);
    }
});

test('a page cannot make the Control Centre switch anything it was not shown', () => {
    for (const bad of ['radio:wifi:toggle', 'radio:vpn:on', 'radio:wifi', 'radio:wifi:on:now', 'radio:Wifi:on', 'dark:maybe', 'dark', 'focus:pause', 'focus:start:5', 'toggle:menubar', 'toggle:float', 'toggle:__proto__']) {
        assert.deepEqual(mb.commandFor(bad), { type: 'none' }, bad);
    }
});

test('the Control Centre opens its pages and programs from fixed lists', () => {
    assert.deepEqual(mb.commandFor('bluetooth-settings'), { type: 'url', url: 'ms-settings:bluetooth' });
    assert.deepEqual(mb.commandFor('nearby-settings'), { type: 'url', url: 'ms-settings:crossdevice' });
    assert.deepEqual(mb.commandFor('display-settings'), { type: 'url', url: 'ms-settings:display' });
    assert.deepEqual(mb.commandFor('screenshot'), { type: 'url', url: 'ms-screenclip:' });
    assert.deepEqual(mb.commandFor('calculator'), { type: 'run', file: 'calc.exe', args: [] });
    assert.deepEqual(mb.commandFor('fyx-settings'), { type: 'card', mode: 'settings' });
    assert.deepEqual(mb.commandFor('customise'), { type: 'customise' });
    assert.deepEqual(mb.commandFor('mute'), { type: 'mute' });
    assert.deepEqual(mb.commandFor('media:prev'), { type: 'media', what: 'prev' });
    assert.deepEqual(mb.commandFor('media:next'), { type: 'media', what: 'next' });
});

// ---- What the Control Centre draws (lib/menubar.js ccView) ----

test('a radio answer is on, off or none, whatever the system module calls it', () => {
    assert.equal(mb.radioState('on'), 'on');
    assert.equal(mb.radioState(true), 'on');
    assert.equal(mb.radioState('off'), 'off');
    assert.equal(mb.radioState(false), 'off');
    for (const odd of ['none', null, undefined, '', 'ON', 3]) {
        assert.equal(mb.radioState(odd), 'none', String(odd));
    }
});

test('before the system has answered, its modules wait, dimmed and without a value', () => {
    const cc = mb.ccView({ read: false, wifi: { state: 'off' } });
    assert.deepEqual(cc.bluetooth, { show: true, on: false, wait: true, sub: '' });
    assert.deepEqual(cc.darkMode, { show: true, on: false, wait: true, sub: '' });
    assert.deepEqual(cc.wifi, { show: true, on: false, wait: true, sub: '' });
    assert.equal(cc.brightness, null);
});

test('what the system could not read is not shown, and nothing is made up for it', () => {
    const cc = mb.ccView({ read: true, wifi: { state: 'none' }, wifiRadio: 'none', bluetooth: 'none', dark: null, brightness: null, volume: null, media: null });
    assert.equal(cc.wifi.show, false);
    assert.equal(cc.bluetooth.show, false);
    assert.equal(cc.darkMode.show, false);
    assert.equal(cc.brightness, null);
    assert.equal(cc.volume, null);
    assert.equal(cc.media, null);
});

test('Wi-Fi says Off, the network, or Not connected, and the radio wins over a stale connection check', () => {
    const on = { state: 'on', name: 'Home Net', signal: 90 };
    const off = { state: 'off', name: '', signal: 0 };
    assert.deepEqual(mb.ccView({ read: true, wifi: on, wifiRadio: 'on' }).wifi, { show: true, on: true, wait: false, sub: 'Home Net' });
    assert.deepEqual(mb.ccView({ read: true, wifi: off, wifiRadio: 'on' }).wifi, { show: true, on: true, wait: false, sub: 'Not connected' });
    assert.deepEqual(mb.ccView({ read: true, wifi: off, wifiRadio: 'off' }).wifi, { show: true, on: false, wait: false, sub: 'Off' });
    // Just switched off: the once-a-minute connection check still says connected.
    assert.deepEqual(mb.ccView({ read: true, wifi: on, wifiRadio: 'off' }).wifi, { show: true, on: false, wait: false, sub: 'Off' });
    // The system module could not tell, but the connection check sees a network: it is shown as connected.
    assert.equal(mb.ccView({ read: true, wifi: on, wifiRadio: 'none' }).wifi.sub, 'Home Net');
});

test('Bluetooth, dark mode, brightness and sound come through as they were read', () => {
    const cc = mb.ccView({ read: true, wifi: { state: 'none' }, wifiRadio: 'none', bluetooth: 'on', dark: true, brightness: 71.6, volume: { level: 40.4, muted: true }, media: { title: 'Song', artist: 'Band', playing: false } });
    assert.deepEqual(cc.bluetooth, { show: true, on: true, wait: false, sub: 'On' });
    assert.deepEqual(cc.darkMode, { show: true, on: true, wait: false, sub: 'On' });
    assert.equal(cc.brightness, 72);
    assert.deepEqual(cc.volume, { level: 40, muted: true });
    assert.deepEqual(cc.media, { title: 'Song', artist: 'Band', playing: false });
    assert.equal(mb.ccView({ read: true, bluetooth: 'off', dark: false, brightness: 140 }).brightness, 100);
    assert.equal(mb.ccView({ read: true, bluetooth: 'off', dark: false }).darkMode.sub, 'Off');
});

test('Focus says how long is left, in minutes rounded up', () => {
    const now = 1_000_000;
    assert.equal(mb.focusSub(null, now), '');
    assert.equal(mb.focusSub({ endsAt: now + 18 * 60_000 - 1000 }, now), '18 min left');
    assert.equal(mb.focusSub({ endsAt: now + 25 * 60_000 }, now), '25 min left');
    assert.equal(mb.focusSub({ endsAt: now + 65 * 60_000 }, now), '1 h 05 min left');
    assert.equal(mb.focusSub({ endsAt: now + 20_000 }, now), '1 min left');
    assert.equal(mb.focusSub({ endsAt: now - 5 }, now), 'under a minute left');
    assert.equal(mb.focusSub({ paused: true, left: 12 * 60_000, endsAt: 0 }, now), 'Paused · 12 min');
    const cc = mb.ccView({ read: true, focus: { endsAt: now + 18 * 60_000 }, now });
    assert.deepEqual(cc.focus, { on: true, sub: '18 min left' });
    assert.deepEqual(mb.ccView({ read: true, now }).focus, { on: false, sub: '' });
});
