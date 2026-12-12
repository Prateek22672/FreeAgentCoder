'use strict';

/**
 * The island at rest, and how the menu bar makes room for it (5 Dec 2026). Plain logic with no Electron, so it is tested
 * without a window.
 *
 * Setting `islandRest`: 'island' (default; a missing or wrong value means this: the iPhone-style floating pill), 'notch' (hangs
 * from the very top like a MacBook's, over the bar) or 'line' (the thin 120 x 8 capsule).
 *
 * The owner, 5 Dec, with a photo of a real MacBook bar: the black island sits INSIDE the translucent bar, centred, about 85% of
 * its height (pill 29 in a 34 bar), fully rounded, with a glyph at each end. The bar keeps a gap in its middle for it.
 */

const REST_MODES = ['island', 'notch', 'line'];
const restMode = (v) => (REST_MODES.includes(v) ? v : 'island');

/**
 * Size numbers, each a fraction of the 0.8.69 sizes:
 * - SCALE, the menu bar (90%: 25 alone, 34 with the pill; `--k` in ui/menubar.css).
 * - ISLAND_SCALE, the resting and live island (90%, "medium"; `--k` in ui/float.css).
 * - OPEN_SCALE, the open island panel (100%, the 0.8.69 reference look; `--ko` in ui/float.css).
 * test/notch.test.js checks the CSS numbers equal these.
 */
const SCALE = 0.9;
const ISLAND_SCALE = 0.9;
const OPEN_SCALE = 1;
const sz = (n) => Math.round(n * SCALE);
const isz = (n) => Math.round(n * ISLAND_SCALE);

/** The notch at rest (0.8.69: 190 x 32). */
const NOTCH_W = isz(190);
const NOTCH_H = isz(32);
/**
 * The floating pill at rest, and the thin line (not scaled). The line's live capsule is PILL_H tall too.
 * 6 Dec 2026, the owner: "a little horizontal larger, not drastically", so there is room at its right end for the time, a greeting
 * and the date. 126 (0.8.69) became 155 (+23%): 140 DIP at the 90% scale. ui/float.css --pw and ui/float.js read the same 155.
 */
const REST_BASE_W = 155;
const PILL_W = isz(REST_BASE_W);
const PILL_H = isz(32);
const LINE_W = 120;
/** The bar with the island off (0.8.69: 28) and with the pill in it (0.8.69: 38): 25 and 34, so the 29 pill has 2.5 px above and below. */
const BAR_PLAIN = sz(28);
const BAR_PILL = sz(38);
/** Room the bar keeps free either side of the notch (0.8.69: 16). */
const NOTCH_MARGIN = sz(16);
/** The gap the bar keeps in its middle: the resting shape plus the margin each side. */
const centreGap = (restWidth = NOTCH_W) => restWidth + NOTCH_MARGIN * 2;
/** The gap for each way of resting: the resting shape plus the margin each side. */
const gapFor = (mode) => centreGap({ island: PILL_W, notch: NOTCH_W, line: LINE_W }[restMode(mode)]);
/** The menu bar's height with the island on: the notch's own height (flush), or the pill's with a hair of bar above and below. */
const barHeightFor = (mode) => (restMode(mode) === 'notch' ? NOTCH_H : BAR_PILL);
/** The top of a centred shape of `h` in a bar of `bar` (whole DIP; the odd half goes below it). */
const centredTop = (bar, h) => Math.floor((bar - h) / 2);
/** The pill's distance from the top of the display with no bar: where it would sit in the bar, so it never moves when the bar goes. */
const TOP_GAP = centredTop(BAR_PILL, PILL_H);
/** Where the island's shape starts, from the display's top, with a bar of `bar` DIP on (0 = no bar): the notch is flush with the top. */
const islandTopFor = (mode, bar) => (restMode(mode) === 'notch' ? 0 : bar > 0 ? centredTop(bar, PILL_H) : TOP_GAP);

/**
 * A MacBook with a camera housing (12 Dec 2026, the Mac tester): the housing cuts into the middle of the screen's top, and the
 * menu bar there is 37-38 DIP tall where a plain Mac's is 24-25. A pill centred in that bar would have its middle cut away, so on
 * such a display the resting pill hangs just under the bar. The notch stays flush: it grows out of the housing itself, black on
 * black. The line is already under the bar (it starts at the usable area). Electron has no safe-area call, so the bar's own
 * height tells: the usable area (`workArea`) begins that far below the display's top.
 */
const HOUSING_BAR = 30;
/** The menu bar's height on a display: how far below the display's top its usable area begins (0 where nothing is at the top). */
const barOf = (display) => Math.max(0, (display?.workArea?.y ?? 0) - (display?.bounds?.y ?? 0));
const hasHousing = (display, platform) => platform === 'darwin' && barOf(display) >= HOUSING_BAR;
/** Where the resting pill's window starts from the display's top on a Mac with a housing, else null (the usual place applies). */
const housingTopFor = (display, mode, platform) => (hasHousing(display, platform) && restMode(mode) === 'island' ? barOf(display) + TOP_GAP : null);

/**
 * Which right-hand items stay when the room beside the notch is short. `items` are ids in the bar's order, `widths` the
 * px each takes, `room` the px free on that side, `priority` ids from the one dropped first to the one kept longest.
 * Items are dropped whole, lowest priority first; nothing is ever cut. Order is kept.
 */
function dropToFit(items, widths, room, priority = []) {
    const keep = items.slice();
    const total = () => keep.reduce((n, id) => n + (widths[id] || 0), 0);
    const rank = (id) => {
        const i = priority.indexOf(id);
        return i < 0 ? -1 : i;
    };
    while (keep.length && total() > room) {
        let at = 0;
        for (let i = 1; i < keep.length; i++) {
            if (rank(keep[i]) < rank(keep[at])) {
                at = i;
            }
        }
        keep.splice(at, 1);
    }
    return keep;
}

module.exports = { HOUSING_BAR, barOf, hasHousing, housingTopFor, REST_MODES, restMode, SCALE, ISLAND_SCALE, OPEN_SCALE, REST_BASE_W, sz, isz, NOTCH_W, NOTCH_H, PILL_W, PILL_H, LINE_W, TOP_GAP, BAR_PLAIN, BAR_PILL, NOTCH_MARGIN, centreGap, gapFor, barHeightFor, centredTop, islandTopFor, dropToFit };
