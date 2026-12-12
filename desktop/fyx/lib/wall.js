'use strict';

/**
 * The desktop picture, READ ONLY (5 Dec 2026). Fyx never sets, moves, writes or locks a wallpaper, never sends a settings
 * broadcast, never talks to Progman or WorkerW. These helpers only decide where to look and what a strip of it means for the
 * menu bar's glass. They take the file reader as an argument so the "picture is gone" case can be tested without a screen.
 *
 * Order of places to look: the file named in the registry (HKCU\Control Panel\Desktop, WallPaper), then Windows' own copy,
 * TranscodedWallpaper. If neither gives a picture the answer is { kind: 'plain' }: the bar draws a neutral glass. Nothing
 * throws, nothing is retried, and the desktop colour (often black) is never used to paint with.
 */

const path = require('node:path');

/** The path the registry output names, or ''. The output is what `reg query ... /v WallPaper` printed. */
function registryPicture(output) {
    const m = /WallPaper\s+REG_SZ\s+(.+)/i.exec(String(output || ''));
    return m ? m[1].trim() : '';
}

/** Places a picture may be, in order, each once. */
function candidates(registryFile, appData) {
    const list = [];
    if (registryFile) {
        list.push(registryFile);
    }
    if (appData) {
        list.push(path.join(appData, 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper'));
    }
    return list.filter((file, i) => list.indexOf(file) === i);
}

/**
 * The first place that gives a picture. `load(file)` returns the picture (anything truthy) or nothing, or throws; each place is
 * tried once, in order. `{ kind: 'picture', file, image }` or `{ kind: 'plain' }`.
 */
function pick(places, load) {
    for (const file of places) {
        try {
            const image = load(file);
            if (image) {
                return { kind: 'picture', file, image };
            }
        } catch {
            // This place has no readable picture: the next one.
        }
    }
    return { kind: 'plain' };
}

const LINEAR = Array.from({ length: 256 }, (_, v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

/** Relative luminance (0 to 1, in linear light, as WCAG counts it) of the first `pixels` pixels of BGRA bytes, averaged. */
function luminanceOf(bgra, pixels) {
    const n = Math.min(pixels, Math.floor(bgra.length / 4));
    if (n <= 0) {
        return 0;
    }
    let sum = 0;
    for (let i = 0; i < n * 4; i += 4) {
        sum += 0.0722 * LINEAR[bgra[i]] + 0.7152 * LINEAR[bgra[i + 1]] + 0.2126 * LINEAR[bgra[i + 2]];
    }
    return sum / n;
}

/** Relative luminance (0 to 1, WCAG) of one colour given as 0..255 red, green, blue: the same sum as luminanceOf, for a single colour. */
function luminanceRgb(r, g, b) {
    const v = (n) => LINEAR[Math.max(0, Math.min(255, Math.round(Number(n) || 0)))];
    return 0.2126 * v(r) + 0.7152 * v(g) + 0.0722 * v(b);
}

/**
 * Black text on a strip when black reads better than white on it: the luminance where the two contrasts are equal is 0.179 (so a
 * bright saturated orange gets black text, which white would not read on, and a deep blue or a photo's shadows get white).
 */
const LIGHT_ABOVE = 0.179;
function isLight(luminance) {
    return luminance > LIGHT_ABOVE;
}

/**
 * The part of the picture that sits under the top `rows` rows of a W x H screen, the way Windows fills it: style '2' stretches
 * the whole picture, anything else covers the screen and crops the middle. A rectangle in the picture's own pixels, kept inside it.
 */
function coverRegion(src, W, H, rows, style) {
    let region;
    if (String(style) === '2') {
        region = { x: 0, y: 0, width: src.width, height: Math.round((src.height * rows) / H) };
    } else {
        const s = Math.max(W / src.width, H / src.height);
        region = {
            x: Math.round((src.width * s - W) / 2 / s),
            y: Math.round((src.height * s - H) / 2 / s),
            width: Math.round(W / s),
            height: Math.round(rows / s)
        };
    }
    region.x = Math.max(0, Math.min(region.x, src.width - 1));
    region.y = Math.max(0, Math.min(region.y, src.height - 1));
    region.width = Math.max(1, Math.min(region.width, src.width - region.x));
    region.height = Math.max(1, Math.min(region.height, src.height - region.y));
    return region;
}

module.exports = { registryPicture, candidates, pick, luminanceOf, luminanceRgb, isLight, coverRegion, LIGHT_ABOVE };
