'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const wall = require('../lib/wall');

const REG = '\r\nHKEY_CURRENT_USER\\Control Panel\\Desktop\r\n    WallPaper    REG_SZ    C:\\Users\\Someone\\OneDrive\\Pictures\\my photo.jpg\r\n\r\n';
const APPDATA = 'C:\\Users\\Someone\\AppData\\Roaming';
const TRANSCODED = path.join(APPDATA, 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper');

test('the registry answer gives the picture path, spaces kept, and nothing when there is none', () => {
    assert.equal(wall.registryPicture(REG), 'C:\\Users\\Someone\\OneDrive\\Pictures\\my photo.jpg');
    assert.equal(wall.registryPicture(''), '');
    assert.equal(wall.registryPicture(undefined), '');
    assert.equal(wall.registryPicture('    WallPaper    REG_SZ    \r\n'), '');
});

test('places to look: the registry file, then Windows own copy, each once', () => {
    assert.deepEqual(wall.candidates('C:\\a.jpg', APPDATA), ['C:\\a.jpg', TRANSCODED]);
    assert.deepEqual(wall.candidates('', APPDATA), [TRANSCODED]);
    assert.deepEqual(wall.candidates(TRANSCODED, APPDATA), [TRANSCODED]);
    assert.deepEqual(wall.candidates('C:\\a.jpg', ''), ['C:\\a.jpg']);
    assert.deepEqual(wall.candidates('', ''), []);
});

test('the picture the registry names is used when it is there', () => {
    const asked = [];
    const got = wall.pick(wall.candidates(wall.registryPicture(REG), APPDATA), (file) => {
        asked.push(file);
        return { pixels: 1 };
    });
    assert.equal(got.kind, 'picture');
    assert.equal(got.file, 'C:\\Users\\Someone\\OneDrive\\Pictures\\my photo.jpg');
    assert.equal(asked.length, 1, 'once it has a picture it looks no further');
});

test('picture missing -> TranscodedWallpaper -> plain glass: never throws, never retries, never paints black', () => {
    const moved = wall.candidates(wall.registryPicture(REG), APPDATA);
    // 1. The registry's file was moved (the 5 Dec case): Windows' own copy is used.
    const asked = [];
    const second = wall.pick(moved, (file) => {
        asked.push(file);
        if (file !== TRANSCODED) {
            throw Object.assign(new Error('ENOENT: no such file'), { code: 'ENOENT' });
        }
        return { pixels: 1 };
    });
    assert.equal(second.kind, 'picture');
    assert.equal(second.file, TRANSCODED);
    assert.deepEqual(asked, moved, 'each place was tried once, in order');
    // 2. Windows' copy is unreadable too (or empty): plain neutral glass.
    const tried = [];
    const none = wall.pick(moved, (file) => {
        tried.push(file);
        if (file === TRANSCODED) {
            return undefined;
        }
        throw new Error('EPERM');
    });
    assert.deepEqual(none, { kind: 'plain' });
    assert.deepEqual(tried, moved, 'one attempt a place, no loop');
    // 3. No registry answer and no APPDATA at all: plain, nothing read.
    let reads = 0;
    assert.deepEqual(wall.pick(wall.candidates('', ''), () => (reads += 1)), { kind: 'plain' });
    assert.equal(reads, 0);
});

test('brightness of the strip: black text on light and on bright orange, white text on dark; an empty strip counts as dark', () => {
    const solid = (b, g, r, n) => Buffer.from(Array.from({ length: n }, () => [b, g, r, 255]).flat());
    const lum = (b, g, r) => wall.luminanceOf(solid(b, g, r, 10), 10);
    assert.equal(lum(0, 0, 0), 0);
    assert.ok(Math.abs(lum(255, 255, 255) - 1) < 1e-9);
    assert.equal(wall.luminanceOf(Buffer.alloc(0), 10), 0);
    assert.equal(wall.isLight(wall.luminanceOf(Buffer.alloc(0), 10)), false);
    // Bright orange (R 255, G 120-140, B 0-20): white would not read on it, so black text, as on a light strip.
    assert.equal(wall.isLight(lum(20, 140, 255)), true);
    assert.equal(wall.isLight(lum(0, 120, 255)), true);
    assert.equal(wall.isLight(lum(250, 238, 226)), true, 'a pale sky');
    // Dark: deep blue-black, a dark violet, a mid-dark red: white text.
    assert.equal(wall.isLight(lum(40, 30, 20)), false);
    assert.equal(wall.isLight(lum(140, 40, 60)), false);
    assert.equal(wall.isLight(lum(255, 0, 0)), false, 'pure blue');
    // The two contrasts are equal at the line: black is the better choice just above it, white just below.
    const contrast = (L, M) => (Math.max(L, M) + 0.05) / (Math.min(L, M) + 0.05);
    assert.ok(Math.abs(contrast(wall.LIGHT_ABOVE, 0) - contrast(wall.LIGHT_ABOVE, 1)) < 0.01);
    // Only the pixels asked for count.
    const half = Buffer.concat([solid(255, 255, 255, 2), solid(0, 0, 0, 2)]);
    assert.ok(Math.abs(wall.luminanceOf(half, 2) - 1) < 1e-9);
});

test('the part of the picture under the bar: cover crops the middle, stretch keeps the width, always inside the picture', () => {
    // A 4000 x 2000 picture on a 1920 x 1080 screen: scaled to height (0.54), the sides are cut.
    const r = wall.coverRegion({ width: 4000, height: 2000 }, 1920, 1080, 100, '10');
    assert.equal(r.y, 0);
    assert.ok(r.x > 0 && r.x + r.width <= 4000);
    assert.equal(r.width, Math.round(1920 / 0.54));
    // A tall picture on a wide screen: the middle rows, the top of the cut is the screen's top.
    const t = wall.coverRegion({ width: 1000, height: 3000 }, 1920, 1080, 100, '10');
    assert.equal(t.x, 0);
    assert.ok(t.y > 0 && t.y + t.height <= 3000);
    // Stretch: the whole width, the top rows in proportion.
    const s = wall.coverRegion({ width: 2000, height: 1000 }, 1920, 1080, 108, '2');
    assert.deepEqual(s, { x: 0, y: 0, width: 2000, height: 100 });
    // Tiny or odd sizes stay inside.
    const tiny = wall.coverRegion({ width: 3, height: 2 }, 1920, 1080, 110, '10');
    assert.ok(tiny.width >= 1 && tiny.height >= 1 && tiny.x + tiny.width <= 3 && tiny.y + tiny.height <= 2);
});

test('Fyx only ever reads the wallpaper: no setting, broadcasting, writing or desktop-colour painting in the code that touches it', () => {
    const root = path.join(__dirname, '..');
    const files = ['main.js', 'preload.js', 'lib/wall.js', 'lib/wallColors.js', 'lib/menubar-host.js', 'ui/menubar.js'];
    const forbidden = [
        [/SystemParametersInfo/i, 'SystemParametersInfo'],
        [/0x0?52c/i, 'the 0x052C message to Progman'],
        [/\breg['"]\s*,\s*\[\s*['"](add|delete|import|copy|save|restore|load|unload)/i, 'a registry write'],
        [/(writeFile|writeFileSync|copyFile|copyFileSync|unlink|unlinkSync|rename|renameSync|rmSync|appendFile\w*|createWriteStream)\([^)]*(Wallpaper|Themes)/i, 'a write to the wallpaper or the Themes folder'],
        [/Control Panel\\\\Colors/, 'the desktop colour (black on many desktops) used to paint with'],
        [/SendMessage\w*\([^)]*(Progman|WorkerW)/i, 'a message to Progman or WorkerW']
    ];
    for (const rel of files) {
        const text = fs.readFileSync(path.join(root, rel), 'utf8');
        // Comments may talk about what is never done.
        const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
        for (const [pattern, what] of forbidden) {
            assert.equal(pattern.test(code), false, `${rel} must not contain ${what}`);
        }
    }
});

test('a snapshot window sits far off the screen, still speaks in the screen numbers, and never takes the keyboard', () => {
    const { keepOffscreen } = require('../lib/snapwin');
    const calls = [];
    let rect = { x: 100, y: 100, width: 300, height: 200 };
    const fake = {
        getBounds: () => ({ ...rect }),
        setBounds: (b) => {
            calls.push(['setBounds', b]);
            rect = { ...rect, ...b };
        },
        setPosition: (x, y) => {
            calls.push(['setPosition', x, y]);
            rect = { ...rect, x, y };
        },
        showInactive: () => calls.push(['showInactive']),
        show: () => calls.push(['show']),
        focus: () => calls.push(['focus']),
        center: () => calls.push(['center'])
    };
    keepOffscreen(fake, -4000);
    assert.deepEqual(calls.shift(), ['setPosition', -4000, -4000], 'moved away as soon as it exists');
    // What the layout code sees is the screen's own numbers: the window is "at" 0,0.
    assert.deepEqual(fake.getBounds(), { x: 0, y: 0, width: 300, height: 200 });
    fake.setBounds({ x: 120, y: 30, width: 760, height: 460 });
    assert.deepEqual(calls.shift(), ['setBounds', { x: -3880, y: -3970, width: 760, height: 460 }], 'the real window is 4000 px up and left');
    assert.deepEqual(fake.getBounds(), { x: 120, y: 30, width: 760, height: 460 });
    fake.setBounds({ width: 500, height: 300 });
    assert.deepEqual(calls.shift(), ['setBounds', { x: -3880, y: -3970, width: 500, height: 300 }], 'a size alone keeps the place');
    fake.setPosition(10, 20);
    assert.deepEqual(calls.shift(), ['setPosition', -3990, -3980]);
    assert.deepEqual(fake.getPosition(), [10, 20]);
    // Never on the person's desktop, never the keyboard.
    fake.show();
    fake.focus();
    fake.center();
    assert.deepEqual(calls, [['showInactive']]);
});
