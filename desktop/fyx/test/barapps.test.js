'use strict';

// Apps on the bar: which saved apps are valid, the order, the picker's list, and how an open window is matched to an app.
// Nothing here touches the disk or launches anything.
const test = require('node:test');
const assert = require('node:assert/strict');
const mb = require('../lib/menubar');

const A = (name, path) => ({ name, path });

test('only absolute .lnk or .exe paths are kept, once each, in the order given', () => {
    const list = mb.cleanApps([
        A('Chrome', 'C:\\Users\\a\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Google Chrome.lnk'),
        A('Notes', 'notes.lnk'),
        A('Script', 'C:\\tools\\run.bat'),
        A('Doc', 'C:\\docs\\readme.txt'),
        A('Code', 'C:\\Program Files\\Microsoft VS Code\\Code.exe'),
        A('Chrome again', 'c:/users/a/appdata/roaming/microsoft/windows/start menu/programs/google chrome.lnk'),
        A('Share', '\\\\server\\apps\\tool.exe'),
        { name: 'No path' },
        null,
        'C:\\x\\y.exe',
    ]);
    assert.deepEqual(list.map((a) => a.name), ['Chrome', 'Code', 'Share']);
    assert.equal(list[0].path.endsWith('Google Chrome.lnk'), true);
});

test('at most eight apps are kept, the first eight', () => {
    const many = Array.from({ length: 12 }, (_, i) => A(`App ${i}`, `C:\\apps\\app${i}.exe`));
    const kept = mb.cleanApps(many);
    assert.equal(kept.length, 8);
    assert.equal(mb.MAX_APPS, 8);
    assert.deepEqual(kept.map((a) => a.name), many.slice(0, 8).map((a) => a.name));
});

test('a path that is not there is dropped when the host says what exists, and not otherwise', () => {
    const list = [A('Here', 'C:\\a\\here.exe'), A('Gone', 'C:\\a\\gone.exe'), A('Also here', 'C:\\a\\also.lnk')];
    const real = new Set(['c:\\a\\here.exe', 'c:\\a\\also.lnk']);
    assert.deepEqual(mb.cleanApps(list, { exists: (p) => real.has(p.toLowerCase()) }).map((a) => a.name), ['Here', 'Also here']);
    assert.equal(mb.cleanApps(list).length, 3);
});

test('an app with no usable name is named from its file, and a long or odd name is trimmed', () => {
    const [a, b, c] = mb.cleanApps([
        A('', 'C:\\Users\\a\\Start Menu\\Spotify.lnk'),
        A('  x'.repeat(40), 'C:\\apps\\long.exe'),
        A('Line\u0001 break\n', 'C:\\apps\\lines.lnk'),
    ]);
    assert.equal(a.name, 'Spotify');
    assert.ok(b.name.length <= 60);
    assert.equal(c.name.includes('\u0001'), false);
    assert.equal(c.name.includes('\n'), false);
});

test('anything that is not a list gives an empty list', () => {
    for (const bad of [undefined, null, 'C:\\a.exe', 5, { 0: A('x', 'C:\\x.exe') }]) {
        assert.deepEqual(mb.cleanApps(bad), []);
    }
});

test('moving an app swaps it with its neighbour, and an end or a bad index changes nothing', () => {
    const list = [A('a', 'C:\\a.exe'), A('b', 'C:\\b.exe'), A('c', 'C:\\c.exe')];
    assert.deepEqual(mb.moveApp(list, 1, -1).map((x) => x.name), ['b', 'a', 'c']);
    assert.deepEqual(mb.moveApp(list, 1, 1).map((x) => x.name), ['a', 'c', 'b']);
    assert.deepEqual(mb.moveApp(list, 0, -1).map((x) => x.name), ['a', 'b', 'c']);
    assert.deepEqual(mb.moveApp(list, 2, 1).map((x) => x.name), ['a', 'b', 'c']);
    assert.deepEqual(mb.moveApp(list, 9, 1).map((x) => x.name), ['a', 'b', 'c']);
    assert.deepEqual(mb.moveApp(list, 1.5, 1).map((x) => x.name), ['a', 'b', 'c']);
    assert.equal(list[0].name, 'a', 'the original list is not changed');
    assert.deepEqual(mb.moveApp(null, 0, 1), []);
});

test('the Start-menu picker skips uninstallers, help, readme and website links, and lists each name once, A to Z', () => {
    const files = [
        A('Spotify.lnk', 'C:\\u\\Spotify.lnk'),
        A('Uninstall Spotify.lnk', 'C:\\u\\Uninstall Spotify.lnk'),
        A('Google Chrome.lnk', 'C:\\p\\Google Chrome.lnk'),
        A('Chrome Help.lnk', 'C:\\p\\Chrome Help.lnk'),
        A('Readme.lnk', 'C:\\p\\Readme.lnk'),
        A('Read me first.lnk', 'C:\\p\\Read me first.lnk'),
        A('Release Notes.lnk', 'C:\\p\\Release Notes.lnk'),
        A('Visit our Website.lnk', 'C:\\p\\Visit our Website.lnk'),
        A('google chrome.lnk', 'C:\\other\\google chrome.lnk'),
        A('Notepad++.lnk', 'C:\\p\\Notepad++.lnk'),
        A('Tool.exe', 'C:\\p\\Tool.exe'),
        A('', 'C:\\p\\.lnk'),
        null,
    ];
    const list = mb.startMenuList(files);
    assert.deepEqual(list.map((a) => a.name), ['Google Chrome', 'Notepad++', 'Spotify']);
    assert.equal(list[0].path, 'C:\\p\\Google Chrome.lnk', 'the first one found (the person\'s own folder) wins');
    assert.deepEqual(mb.startMenuList(undefined), []);
});

test('skipShortcut catches the usual non-apps and leaves real ones alone', () => {
    for (const bad of ['Uninstall Foo', 'Foo Help', 'Foo README', 'Foo Documentation', 'Foo User Manual', 'Foo License', 'Foo Support']) {
        assert.equal(mb.skipShortcut(bad), true, bad);
    }
    for (const ok of ['Google Chrome', 'Visual Studio Code', 'Spotify', 'Helper Tools Pro', 'Windows Terminal', 'Xbox']) {
        assert.equal(mb.skipShortcut(ok), false, ok);
    }
});

test('an app is known by its program, its file name, and the name an updater is asked to start', () => {
    assert.deepEqual(mb.appKeys('C:/Program Files/Google/Chrome/Application/chrome.exe'), { exe: 'c:\\program files\\google\\chrome\\application\\chrome.exe', names: ['chrome.exe'] });
    const slack = mb.appKeys('C:\\Users\\a\\AppData\\Local\\slack\\Update.exe', '--processStart "slack.exe"');
    assert.equal(slack.exe.endsWith('\\update.exe'), true);
    assert.deepEqual(slack.names, ['slack.exe'], 'Update.exe is too common to tell apps apart');
    assert.deepEqual(mb.appKeys('C:\\x\\launcher.exe').names, []);
    assert.deepEqual(mb.appKeys('', ''), { exe: '', names: [] });
    assert.deepEqual(mb.appKeys('C:\\x\\Thing.lnk'), { exe: '', names: [] });
});

test('an app has a window when a window belongs to its program, by path or by file name', () => {
    const chrome = mb.appKeys('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
    assert.equal(mb.hasWindow(chrome, ['C:\\Windows\\explorer.exe', 'c:\\program files\\google\\chrome\\application\\chrome.exe']), true);
    assert.equal(mb.hasWindow(chrome, ['D:\\portable\\Chrome.EXE']), true, 'same file name elsewhere');
    assert.equal(mb.hasWindow(chrome, ['C:\\Windows\\explorer.exe']), false);
    assert.equal(mb.hasWindow(chrome, []), false);
    assert.equal(mb.hasWindow(chrome, undefined), false);
    assert.equal(mb.hasWindow(null, ['C:\\a.exe']), false);
    assert.equal(mb.hasWindow({ exe: '', names: [] }, ['C:\\a.exe']), false);
    const generic = mb.appKeys('C:\\Windows\\explorer.exe');
    assert.equal(mb.hasWindow(generic, ['D:\\other\\explorer.exe']), false, 'a generic program matches by full path only');
    assert.equal(mb.hasWindow(generic, ['C:\\Windows\\Explorer.exe']), true);
    const slack = mb.appKeys('C:\\Users\\a\\AppData\\Local\\slack\\Update.exe', '--processStart slack.exe');
    assert.equal(mb.hasWindow(slack, ['C:\\Users\\a\\AppData\\Local\\slack\\app-4.0\\slack.exe']), true);
});

test('runningApps answers for each app in the saved order from one list of windows', () => {
    const keys = [mb.appKeys('C:\\a\\one.exe'), mb.appKeys('C:\\a\\two.exe'), mb.appKeys('C:\\a\\three.exe')];
    assert.deepEqual(mb.runningApps(keys, ['C:\\a\\three.exe', 'C:\\a\\one.exe']), [true, false, true]);
    assert.deepEqual(mb.runningApps([], ['C:\\a\\one.exe']), []);
    assert.deepEqual(mb.runningApps(undefined, undefined), []);
});

test('when room is short apps are dropped from the end, whole, until what is left fits', () => {
    const w = [24, 24, 24, 24];
    assert.equal(mb.appsThatFit(w, 100, 1000), 4);
    assert.equal(mb.appsThatFit(w, 100, 196), 4);
    assert.equal(mb.appsThatFit(w, 100, 195), 3);
    assert.equal(mb.appsThatFit(w, 100, 150), 2);
    assert.equal(mb.appsThatFit(w, 100, 100), 0);
    assert.equal(mb.appsThatFit(w, 100, 10), 0, 'the mark and the name stay even then');
    assert.equal(mb.appsThatFit([], 100, 10), 0);
});

test('the made-up apps for the pictures are four, one with an open window, each with a drawn icon and no path', () => {
    const fake = mb.fakeApps();
    assert.equal(fake.length, 4);
    assert.deepEqual(fake.map((a) => a.i), [0, 1, 2, 3]);
    assert.equal(fake.filter((a) => a.running).length, 1);
    assert.ok(fake.every((a) => a.name && a.icon.startsWith('data:image/svg+xml') && !('path' in a)));
});

test('saved apps load with the settings but a page cannot save or launch a path through the settings patch', () => {
    const saved = [A('Chrome', 'C:\\a\\chrome.exe'), A('Bad', 'bad.lnk')];
    assert.deepEqual(mb.readSettings({ menubarApps: saved }).menubarApps, [saved[0]]);
    assert.deepEqual(mb.readSettings({}).menubarApps, []);
    assert.deepEqual(mb.DEFAULTS.menubarApps, []);
    assert.deepEqual(mb.cleanPatch({ menubarApps: saved }), {});
    assert.deepEqual(mb.cleanPatch({ menubarLook: 'dark', menubarApps: saved }), { menubarLook: 'dark' });
});

test('the bar menu for an app takes only its place in the list: new window or remove', () => {
    assert.deepEqual(mb.commandFor('app-new:0'), { type: 'appnew', index: 0 });
    assert.deepEqual(mb.commandFor('app-new:7'), { type: 'appnew', index: 7 });
    assert.deepEqual(mb.commandFor('app-remove:3'), { type: 'appremove', index: 3 });
    for (const bad of ['app-new:8', 'app-new:-1', 'app-new:', 'app-new:1x', 'app-remove:10', 'app-open:C:\\evil.exe', 'app-new:C:\\evil.exe']) {
        assert.deepEqual(mb.commandFor(bad), { type: 'none' }, bad);
    }
});
