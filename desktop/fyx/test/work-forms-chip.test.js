'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { chipHtml, chipPlace, tapped } = require('../lib/formchip');

test('the page button: its taps are read from the link, and words from a page cannot become markup', () => {
    const html = chipHtml({ note: '', items: [{ a: 'fillform', label: 'Fill <b>' }, { a: 'attach', label: 'Attach resume' }] });
    assert.ok(html.includes('Fill &lt;b&gt;'));
    assert.equal(tapped('https://chip.fyx.invalid/attach'), 'attach');
    assert.equal(tapped('https://chip.fyx.invalid/close'), 'close');
    assert.equal(tapped('https://example.com/attach'), undefined);
});

test('it sits inside the window at the bottom left (not on the page\'s Submit), and on the screen when maximised', () => {
    const area = { x: 0, y: 0, width: 1536, height: 816 };
    const at = chipPlace({ x: -6, y: -6, width: 1548, height: 828 }, area, { width: 240, height: 56 });
    assert.deepEqual(at, { x: 20, y: 746, width: 240, height: 56 });
});

test('the form button wears the real Fyx mark (not the old blue sphere), as a picture with no script', () => {
    const html = chipHtml({ note: '', items: [{ a: 'fillform', label: 'Fill' }] });
    assert.ok(html.includes('<svg') && html.includes('#d97757'), 'the logo: white tile, orange F and its dot');
    assert.ok(!/radial-gradient|#0a6cff/.test(html), 'no blue sphere');
    assert.ok(!/<script/i.test(html));
});
