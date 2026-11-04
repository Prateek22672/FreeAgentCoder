'use strict';

/**
 * Where the floating button sits. It works like AssistiveTouch: dragged anywhere, it settles on the nearer side of the
 * screen at the height it was let go, and its menu opens towards the middle of the screen. A place is kept as a side and
 * a fraction of the height, so it survives a change of screen or resolution.
 */

/** Room round the button for its ring and shadow. */
const PAD = 12;
const SIZES = { s: 44, m: 52, l: 60 };
/** The bar's length, without its room. */
const BAR = 236;
const GAP = 6;
const MENU_WIDTH = 240;
/** Top and bottom of the screen, where windows keep their tabs, window buttons and status bars: it settles between them. */
const CLEAR = 0.12;

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

/** The window that holds the button: its size and shape, with the room round it. */
function buttonBox(size, style) {
    const side = SIZES[size] || SIZES.m;
    return { width: (style === 'bar' ? BAR : side) + PAD * 2, height: side + PAD * 2 };
}

/** The window's place on the screen for a saved place. */
function buttonBounds(pos, box, area) {
    const edge = pos?.edge === 'left' ? 'left' : 'right';
    const y = Number.isFinite(pos?.y) ? clamp(pos.y, 0, 1) : 0.4;
    return { x: edge === 'left' ? area.x : area.x + area.width - box.width, y: Math.round(area.y + y * (area.height - box.height)), width: box.width, height: box.height };
}

/** Let go here: the nearer side, at this height, clear of what windows keep along the top and bottom. */
function snapPlace(rect, area) {
    const middle = rect.x + rect.width / 2;
    const room = Math.max(1, area.height - rect.height);
    return { edge: middle < area.x + area.width / 2 ? 'left' : 'right', y: clamp((rect.y - area.y) / room, CLEAR, 1 - CLEAR) };
}

/**
 * The window with the menu open. The button stays exactly where it is on the screen: the window grows away from the
 * screen's edge, downwards if the menu fits and upwards if not, and the page keeps the button on that same corner.
 */
function openBounds(button, edge, menuHeight, area) {
    const width = button.width + MENU_WIDTH + GAP;
    const height = Math.min(Math.max(button.height, menuHeight + PAD * 2), area.height);
    const down = button.y + height <= area.y + area.height;
    return {
        bounds: { x: edge === 'left' ? button.x : button.x + button.width - width, y: down ? button.y : button.y + button.height - height, width, height },
        h: edge === 'left' ? 'left' : 'right',
        v: down ? 'top' : 'bottom',
    };
}

/**
 * Whether the widget should be away, from what is in front. The home screen in front always brings it back, whatever else
 * seems to be open: an odd window that counts as an app must never leave someone without their widget. It only steps away
 * for a real app in front. The taskbar, Start and Fyx's own windows say nothing, unless nothing else is left open.
 */
function awayFor({ desktop, passing, appsShowing }, was) {
    if (desktop) {
        return false;
    }
    if (passing) {
        return appsShowing() ? was : false;
    }
    return true;
}

module.exports = { awayFor, PAD, GAP, SIZES, BAR, MENU_WIDTH, CLEAR, buttonBox, buttonBounds, snapPlace, openBounds };
