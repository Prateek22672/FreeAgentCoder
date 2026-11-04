'use strict';

/**
 * Where the widget goes on the desktop: on the same grid as the icons, and clear of them. All sizes are in the same
 * units as the area and the icons (Electron's). Nothing here touches a window, so it can be tested.
 */

/** Space kept from the edges of the screen. */
const EDGE = 10;

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
const touches = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** How many icons this box would sit on. */
function iconsUnder(box, icons, cell) {
    return icons.filter((p) => touches(box, { x: p.x, y: p.y, width: cell.width, height: cell.height })).length;
}

/** The places a box could go on the icon grid, right-hand side first, top first: where icons are least likely to be. */
function gridSpots(area, size, cell, icons = []) {
    const right = area.x + area.width - size.width - EDGE;
    const bottom = area.y + area.height - size.height - EDGE;
    const xs = [];
    for (let x = right; x >= area.x + EDGE; x -= cell.width) {
        xs.push(x);
    }
    if (xs[xs.length - 1] !== area.x + EDGE) {
        xs.push(area.x + EDGE);
    }
    // Right beside a column of icons, as an icon would sit, rather than wherever the grid happens to land.
    for (const x of new Set(icons.flatMap((p) => [p.x + cell.width + EDGE / 2, p.x - size.width - EDGE / 2]))) {
        if (x >= area.x + EDGE && x <= right && !xs.includes(x)) {
            xs.push(x);
        }
    }
    const ys = [];
    for (let y = area.y + EDGE; y <= bottom; y += cell.height) {
        ys.push(y);
    }
    // The box's own far edge is a place too: flush with the bottom and the left of the screen.
    if (bottom >= area.y + EDGE && ys[ys.length - 1] !== bottom) {
        ys.push(bottom);
    }
    const out = [];
    for (const x of xs) {
        for (const y of ys) {
            out.push({ x, y });
        }
    }
    return out;
}

/** The spot with the fewest icons under it, nearest `near` when given. */
function bestSpot(area, size, icons, cell, near) {
    const distance = (s) => (near ? Math.hypot(s.x - near.x, s.y - near.y) : 0);
    let best;
    for (const spot of gridSpots(area, size, cell, icons)) {
        const under = iconsUnder({ ...spot, ...size }, icons, cell);
        const d = distance(spot);
        if (!best || under < best.under || (under === best.under && d < best.d)) {
            best = { ...spot, under, d };
        }
    }
    return best ? { x: best.x, y: best.y, under: best.under } : { x: area.x + EDGE, y: area.y + EDGE, under: 0 };
}

/**
 * The first place for the widget: the largest of the sizes (largest first) that fits clear of the icons, or on a crowded
 * desktop the smallest, where it covers the fewest. @returns {{ size: string, x: number, y: number, under: number }}
 */
function firstPlace(area, sizes, icons, cell) {
    let last;
    for (const [name, size] of sizes) {
        const spot = bestSpot(area, size, icons, cell);
        last = { size: name, ...spot };
        if (spot.under === 0) {
            return last;
        }
    }
    return last;
}

/** Let go here: lines up with the icon grid, and flush with an edge of the screen when it is close to one. */
function snap(box, area, cell) {
    const near = (v, grid, origin) => origin + Math.round((v - origin) / grid) * grid;
    const left = area.x + EDGE;
    const right = area.x + area.width - box.width - EDGE;
    const top = area.y + EDGE;
    const bottom = area.y + area.height - box.height - EDGE;
    let x = near(box.x, cell.width, left);
    let y = near(box.y, cell.height, top);
    if (Math.abs(box.x - right) < cell.width / 2) {
        x = right;
    }
    if (Math.abs(box.y - bottom) < cell.height / 2) {
        y = bottom;
    }
    return { x: clamp(x, left, right), y: clamp(y, top, bottom) };
}

/** Let go on top of icons: the nearest clear spot, if one is close by; otherwise it stays where the person put it. */
function settle(box, area, icons, cell, reach = 260) {
    const placed = snap(box, area, cell);
    if (iconsUnder({ ...box, ...placed }, icons, cell) === 0) {
        return placed;
    }
    const clear = bestSpot(area, { width: box.width, height: box.height }, icons, cell, placed);
    return clear.under === 0 && Math.hypot(clear.x - placed.x, clear.y - placed.y) <= reach ? { x: clear.x, y: clear.y } : placed;
}

/** A saved place, kept on the screen it is on now (the screen may have changed since). */
function keepOnScreen(pos, size, area) {
    return {
        x: clamp(pos.x, area.x, area.x + area.width - size.width),
        y: clamp(pos.y, area.y, area.y + area.height - size.height),
    };
}

module.exports = { EDGE, iconsUnder, bestSpot, firstPlace, snap, settle, keepOnScreen };
