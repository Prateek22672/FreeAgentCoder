'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const notch = require('../lib/notch');
const { shortcutText } = require('../lib/keytext');

/** What Electron says of a display: its bounds, and the usable area below any menu bar. */
const display = (bar) => ({ bounds: { x: 0, y: 0, width: 1512, height: 982 }, workArea: { x: 0, y: bar, width: 1512, height: 982 - bar } });

test('a MacBook with a camera housing is told by its tall menu bar, and only on a Mac', () => {
    assert.equal(notch.barOf(display(24)), 24);
    assert.equal(notch.barOf(display(38)), 38);
    assert.equal(notch.barOf(undefined), 0);
    assert.equal(notch.hasHousing(display(38), 'darwin'), true);
    assert.equal(notch.hasHousing(display(37), 'darwin'), true);
    assert.equal(notch.hasHousing(display(24), 'darwin'), false);
    assert.equal(notch.hasHousing(display(25), 'darwin'), false);
    // A Windows taskbar at the top is not a camera housing.
    assert.equal(notch.hasHousing(display(40), 'win32'), false);
    assert.equal(notch.hasHousing(display(40), 'linux'), false);
});

test('with a housing the resting pill hangs just under the bar; the notch and the line stay where they are, a plain Mac or Windows is untouched', () => {
    assert.equal(notch.housingTopFor(display(38), 'island', 'darwin'), 38 + notch.TOP_GAP);
    assert.equal(notch.housingTopFor(display(38), undefined, 'darwin'), 38 + notch.TOP_GAP, 'a missing mode is the island');
    assert.equal(notch.housingTopFor(display(38), 'notch', 'darwin'), null, 'the notch grows out of the housing itself');
    assert.equal(notch.housingTopFor(display(38), 'line', 'darwin'), null, 'the line already starts under the bar');
    assert.equal(notch.housingTopFor(display(24), 'island', 'darwin'), null);
    assert.equal(notch.housingTopFor(display(38), 'island', 'win32'), null);
});

test('shortcuts read the way the keyboard in front of the person is marked', () => {
    // Windows and Linux: what it always said.
    assert.equal(shortcutText('Control+Alt+Space', 'win32'), 'Ctrl+Alt+Space');
    assert.equal(shortcutText('Control+Space', 'win32'), 'Ctrl+Space');
    assert.equal(shortcutText('Control+Alt+S', 'linux'), 'Ctrl+Alt+S');
    assert.equal(shortcutText('Super+Shift+F', 'win32'), 'Win+Shift+F');
    assert.equal(shortcutText('CommandOrControl+Shift+K', 'win32'), 'Ctrl+Shift+K');
    // A Mac has Control, Option and Command, no Alt and no Windows key.
    assert.equal(shortcutText('Control+Alt+Space', 'darwin'), 'Control+Option+Space');
    assert.equal(shortcutText('Control+Space', 'darwin'), 'Control+Space');
    assert.equal(shortcutText('Control+Alt+S', 'darwin'), 'Control+Option+S');
    assert.equal(shortcutText('Super+Shift+F', 'darwin'), 'Command+Shift+F');
    assert.equal(shortcutText('Meta+K', 'darwin'), 'Command+K');
    assert.equal(shortcutText('CommandOrControl+Shift+K', 'darwin'), 'Command+Shift+K');
    assert.equal(shortcutText('Command+Alt+I', 'darwin'), 'Command+Option+I');
    assert.equal(shortcutText(undefined, 'darwin'), '');
    assert.equal(shortcutText('', 'win32'), '');
});

test('the Mac app icon is a full 1024 px picture with the room Apple gives an icon, not the 512 one stretched', () => {
    const png = fs.readFileSync(path.join(__dirname, '..', 'build', 'icon-mac.png'));
    assert.equal(png.readUInt32BE(16), 1024, 'wide');
    assert.equal(png.readUInt32BE(20), 1024, 'high');
    const make = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'make-icon.js'), 'utf8');
    assert.match(make, /MAC_TILE = 824/, 'the tile is 824 of 1024');
    const flow = fs.readFileSync(path.join(__dirname, '..', '..', '..', '.github', 'workflows', 'fyx-mac.yml'), 'utf8');
    assert.match(flow, /\[ -f build\/icon-mac\.png \] \|\| sips/, 'the build keeps the drawn icon and only stretches the plain one when it is missing');
});

test('the Mac island window may sit over the menu bar and follows the person to every desktop', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
    assert.match(main, /\.\.\.\(IS_MAC \? \{ enableLargerThanScreen: true \} : \{\}\)/);
    assert.match(main, /if \(IS_MAC\) \{\s*\/\/[^\n]*\n\s*floater\.setVisibleOnAllWorkspaces\(true, \{ skipTransformProcessType: true \}\);/);
    assert.match(main, /notchLib\.housingTopFor\(display, rest, process\.platform\)/);
});

test('the Mac build takes a picture of the widget and of the island (open, at rest as a pill, at rest as the notch), not only of the box', () => {
    const flow = fs.readFileSync(path.join(__dirname, '..', '..', '..', '.github', 'workflows', 'fyx-mac.yml'), 'utf8');
    for (const spec of ['widget-idle --mail --layout glance', 'float-island', 'float-island --still', 'float-island --still --notch']) {
        assert.ok(flow.includes(`"${spec}"`), `${spec} is in the Mac picture list`);
    }
});
