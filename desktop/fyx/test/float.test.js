'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { awayFor, PAD, SIZES, BAR, MENU_WIDTH, GAP, CLEAR, buttonBox, buttonBounds, snapPlace, openBounds } = require('../lib/float');

const area = { x: 0, y: 0, width: 1280, height: 672 };

test('the button is as big as the person chose, and the bar longer', () => {
    assert.deepEqual(buttonBox('s', 'icon'), { width: SIZES.s + PAD * 2, height: SIZES.s + PAD * 2 });
    assert.deepEqual(buttonBox('l', 'bar'), { width: BAR + PAD * 2, height: SIZES.l + PAD * 2 });
    assert.deepEqual(buttonBox('nonsense', 'icon'), buttonBox('m', 'icon'));
});

test('let go, it goes to the nearer side at the height it was dropped', () => {
    assert.equal(snapPlace({ x: 100, y: 200, width: 76, height: 76 }, area).edge, 'left');
    assert.equal(snapPlace({ x: 900, y: 200, width: 76, height: 76 }, area).edge, 'right');
    assert.ok(Math.abs(snapPlace({ x: 900, y: 298, width: 76, height: 76 }, area).y - 0.5) < 0.001);
    // Dragged past the top or bottom, it stays on the screen.
    assert.equal(snapPlace({ x: 900, y: -80, width: 76, height: 76 }, area).y, CLEAR);
    assert.equal(snapPlace({ x: 900, y: 9000, width: 76, height: 76 }, area).y, 1 - CLEAR);
});

test('a saved place stays on the screen, on any screen', () => {
    const box = buttonBox('m', 'icon');
    assert.deepEqual(buttonBounds({ edge: 'left', y: 0 }, box, area), { x: 0, y: 0, ...box });
    assert.deepEqual(buttonBounds({ edge: 'right', y: 1 }, box, area), { x: 1280 - box.width, y: 672 - box.height, ...box });
    const second = { x: 1280, y: 40, width: 1920, height: 1040 };
    const there = buttonBounds({ edge: 'right', y: 0.5 }, box, second);
    assert.equal(there.x + there.width, 3200);
    assert.ok(there.y >= 40 && there.y + there.height <= 1080);
    // Nothing saved, or something odd: on the right, a little above the middle.
    assert.equal(buttonBounds(undefined, box, area).x, 1280 - box.width);
    assert.equal(buttonBounds({ edge: 'up', y: 'x' }, box, area).x, 1280 - box.width);
});

test('the menu opens towards the screen, and the button does not move', () => {
    const box = buttonBox('m', 'icon');
    const onRight = buttonBounds({ edge: 'right', y: 0.2 }, box, area);
    const right = openBounds(onRight, 'right', 240, area);
    assert.equal(right.h, 'right');
    assert.equal(right.v, 'top');
    assert.equal(right.bounds.x + right.bounds.width, onRight.x + onRight.width);
    assert.equal(right.bounds.y, onRight.y);
    assert.equal(right.bounds.width, box.width + MENU_WIDTH + GAP);

    const onLeft = buttonBounds({ edge: 'left', y: 0.2 }, box, area);
    const left = openBounds(onLeft, 'left', 240, area);
    assert.equal(left.h, 'left');
    assert.equal(left.bounds.x, onLeft.x);

    // Low on the screen it opens upwards, the button's bottom edge staying put.
    const low = buttonBounds({ edge: 'right', y: 1 }, box, area);
    const up = openBounds(low, 'right', 240, area);
    assert.equal(up.v, 'bottom');
    assert.equal(up.bounds.y + up.bounds.height, low.y + low.height);
    assert.ok(up.bounds.y >= 0);
});

test('the home screen in front always brings the widget back, whatever seems open', () => {
    assert.equal(awayFor({ desktop: true, appsShowing: () => true }, true), false);
    assert.equal(awayFor({ desktop: true, appsShowing: () => false }, true), false);
});

test('a real app in front sends it away', () => {
    assert.equal(awayFor({ desktop: false, passing: false, appsShowing: () => true }, false), true);
});

test('the taskbar, Start and its own windows change nothing while apps are open', () => {
    assert.equal(awayFor({ desktop: false, passing: true, appsShowing: () => true }, true), true);
    assert.equal(awayFor({ desktop: false, passing: true, appsShowing: () => true }, false), false);
});

test('with the last app minimised from the taskbar, it comes back', () => {
    assert.equal(awayFor({ desktop: false, passing: true, appsShowing: () => false }, true), false);
});
