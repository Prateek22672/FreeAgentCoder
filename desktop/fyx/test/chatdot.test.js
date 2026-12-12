'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { chatAppOf, isMessageBox, dotPlace, dotHtml, dotTapped, chatPrompt, ADDRESS } = require('../lib/chatdot');

test('chat apps are known by their window, other windows are not', () => {
    assert.equal(chatAppOf('WhatsApp'), 'WhatsApp');
    assert.equal(chatAppOf('(3) WhatsApp - Google Chrome'), 'WhatsApp');
    assert.equal(chatAppOf('Telegram'), 'Telegram');
    assert.equal(chatAppOf('general (Channel) - Acme - Slack'), 'Slack');
    assert.equal(chatAppOf('#dev | Builders - Discord'), 'Discord');
    assert.equal(chatAppOf('Chat | Riya | Microsoft Teams'), 'Teams');
    assert.equal(chatAppOf('Messaging | LinkedIn - Google Chrome'), 'LinkedIn');
    assert.equal(chatAppOf('Inbox - you@gmail.com - Gmail - Google Chrome'), '');
    assert.equal(chatAppOf('main.js - agentic - Visual Studio Code'), '');
    assert.equal(chatAppOf('Fyx'), '');
    assert.equal(chatAppOf(''), '');
});

test('only a message box at the bottom of the window gets the dot', () => {
    const win = { x: 0, y: 0, width: 1200, height: 800 };
    const box = { found: true, editable: true, pw: false, name: 'Type a message', r: [400, 730, 600, 40] };
    assert.equal(isMessageBox(box, win), true);
    assert.equal(isMessageBox({ ...box, r: [60, 120, 300, 36] }, win), false, 'the search box at the top');
    assert.equal(isMessageBox({ ...box, name: 'Search or start a new chat' }, win), false, 'named search');
    assert.equal(isMessageBox({ ...box, pw: true }, win), false, 'a password box');
    assert.equal(isMessageBox({ ...box, editable: false }, win), false, 'read-only text');
    assert.equal(isMessageBox({ ...box, r: [400, 730, 60, 40] }, win), false, 'too narrow to be a message box');
    assert.equal(isMessageBox({ found: false }, win), false);
});

test('the dot sits inside the box at its right; the menu above it, on the screen', () => {
    const area = { x: 0, y: 0, width: 1920, height: 1040 };
    const box = { x: 400, y: 960, width: 800, height: 40 };
    const dot = dotPlace(box, area, { width: 36, height: 36 }, false);
    assert.equal(dot.x, 1200 - 36 - 4);
    assert.ok(dot.y >= box.y && dot.y + dot.height <= box.y + box.height + 1);
    const menu = dotPlace(box, area, { width: 300, height: 220 }, true);
    assert.ok(menu.y + menu.height <= box.y, 'above the box');
    assert.ok(menu.x >= 0 && menu.x + menu.width <= 1920);
    const top = dotPlace({ x: 10, y: 20, width: 500, height: 40 }, area, { width: 300, height: 220 }, true);
    assert.ok(top.y >= 60, 'below the box when there is no room above');
});

test('the dot page has no script and its links are read back', () => {
    for (const view of ['dot', 'menu', 'busy', 'result', 'done']) {
        const html = dotHtml({ view, app: 'WhatsApp', text: '<b>hi</b>', note: 'x', undo: true });
        assert.ok(!/<script/i.test(html), view);
        assert.ok(!html.includes('<b>hi</b>'), 'words are escaped');
    }
    assert.equal(dotTapped(`${ADDRESS}replace`), 'replace');
    assert.equal(dotTapped('https://example.com/replace'), undefined);
});

test('the request for ChatGPT or Claude keeps facts and asks for only the message', () => {
    const p = chatPrompt('meet at 5pm on 14 dec, room 204', 'shorter');
    assert.match(p, /shorter/);
    assert.match(p, /only the new message/);
    assert.ok(p.endsWith('meet at 5pm on 14 dec, room 204'));
});

test('the dot is the real logo at 18 px, 40% smaller than the 30 px letters it was (12 Dec 2026, the owner)', () => {
    const { DOT } = require('../lib/chatdot');
    assert.equal(DOT, 18);
    assert.ok(DOT <= 30 * 0.6, 'at least 40% smaller');
    const dot = dotHtml({ view: 'dot' });
    assert.ok(dot.includes('<svg') && dot.includes('#d97757'), 'the logo itself, not the text "F."');
    assert.ok(!/<b>F/.test(dot), 'no letters in a system font');
    assert.ok(dotHtml({ view: 'menu', app: 'WhatsApp' }).includes('<svg'), 'the menu header wears it too');
});
