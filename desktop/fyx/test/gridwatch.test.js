'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

/**
 * 6 Dec 2026 (1.0.6): the widget drew its grid again 35 times a second and kept a core busy. After a drawing, the size the
 * grid is known by was taken BEFORE the words were fitted; fitting changed the height, so the size watcher saw a "new" size,
 * drew again, and so on for ever. These checks read the code (the page cannot run here) and hold the two rules that prevent it:
 * the size is noted after fitting, and a size that will not settle is given up on after a few tries.
 */
const layouts = fs.readFileSync(path.join(__dirname, '..', 'ui', 'layouts.js'), 'utf8');
const app = fs.readFileSync(path.join(__dirname, '..', 'ui', 'app.js'), 'utf8');

const watchBody = (() => {
    const start = layouts.indexOf('function watchGrid()');
    assert.ok(start > 0, 'watchGrid exists');
    return layouts.slice(start, layouts.indexOf('/** Glance: the head pill', start));
})();

test('the grid size is noted after the words are fitted, never before', () => {
    const redraw = watchBody.indexOf('now.outerHTML = layoutGrid(state.data)');
    const fit = watchBody.indexOf('fitText()', redraw);
    const note = watchBody.indexOf('noteGridBox()', fit);
    assert.ok(redraw > 0 && fit > redraw && note > fit, 'outerHTML, then fitText, then noteGridBox');
});

test('a size that does not settle stops the watching after a few drawings in a second', () => {
    assert.match(watchBody, /redraws\.n > 4/);
    assert.match(watchBody, /gridWatch\.disconnect\(\);\s*return;/);
});

test('the notice answers are fitted inside their card: three sizes of the last button, picked after drawing, never cut', () => {
    // 6 Dec 2026: "Move to tomorrow" + "Got it" + "Add to priority" was wider than the card and the third button hung out of it.
    const css = fs.readFileSync(path.join(__dirname, '..', 'ui', 'layouts.css'), 'utf8');
    assert.match(layouts, /function fitActs\(tile\)/);
    assert.match(layouts, /function fitTiles\(\) \{\s*for \(const tile of document\.querySelectorAll\('\.lgrid \.lt, \.lgrid \.llist'\)\) \{\s*fitActs\(tile\);/);
    assert.match(layouts, /class="pl">Add to priority<\/span><span class="ps">Priority<\/span>/);
    assert.match(css, /\.prio\.tight \.pl \{ display: none; \}/);
    assert.match(css, /\.prio\.tiny \{ width: 28px; padding: 0; \}/);
    assert.doesNotMatch(css, /@container \(max-width: 236px\)/, 'no fixed width guess: the page measures the real room');
});

test('Glance holds only the cards that earn a page, and a recap is not put on the priority list', () => {
    const glance = layouts.slice(layouts.indexOf('function glanceGrid('), layouts.indexOf('/** The Stocks-style list'));
    assert.match(glance, /window\.TileOrder\.stackPages\(/);
    assert.match(layouts, /ltNoticeActs\('brief', hintId, main \? \[main\] : \[\], true, false\)/);
});

test('the page that draws the grid from new data also notes the final size', () => {
    const at = app.indexOf('grid.outerHTML = html;');
    assert.ok(at > 0);
    const block = app.slice(at, at + 200);
    assert.ok(block.indexOf('fitText()') > 0 && block.indexOf('noteGridBox()') > block.indexOf('fitText()'));
});

// ---- 6 Dec 2026, 1.0.11: the greeting card, the stack that turns by itself, and the new pages ----

const css = fs.readFileSync(path.join(__dirname, '..', 'ui', 'layouts.css'), 'utf8');
const stack = fs.readFileSync(path.join(__dirname, '..', 'ui', 'stack.js'), 'utf8');

test('the greeting clock has an id of its own: the older wclock line writes plain text over whatever has that id', () => {
    assert.match(app, /class="bclock[^"]*"[^>]*id="hclock"/);
    assert.doesNotMatch(app, /class="bclock[^"]*"[^>]*id="wclock"/);
    assert.match(stack, /getElementById\('hclock'\)/);
});

test('in Glance the greeting is never squeezed by a full grid, and the grid takes only the room that is left', () => {
    assert.match(css, /& \.bhello \{ flex: none;/);
    assert.match(css, /& \.lgrid \{ flex: 1 1 0; \}/);
    assert.match(css, /& \.bhello h2 \.hl \{ white-space: normal; overflow: visible; \}/);
});

test('the stack turns by itself only when no one is using it, and never in a snapshot', () => {
    const turn = layouts.slice(layouts.indexOf('function stackAutoTurn()'), layouts.indexOf("document.addEventListener('scroll'"));
    for (const guard of ['document.hidden', "contains('away')", "contains('asleep')", ":hover')", 'STACK_HANDS_OFF', '.asheet']) {
        assert.ok(turn.includes(guard), `missing guard: ${guard}`);
    }
    assert.match(layouts, /const STACK_STILL = !!new URLSearchParams\(location\.search\)\.get\('snapshot'\)/);
    assert.match(layouts, /window\.TileOrder\.stackDwell\(s\.top, layoutFacts\(state\.data\)\)/);
    // its own glide is not taken for a hand on the stack
    assert.match(layouts, /Date\.now\(\) - stackAutoAt < 1500/);
});

test('Glance pages: important mail first as one list, Fyx today second, notes last; the cards carry their page id', () => {
    const glance = layouts.slice(layouts.indexOf('function glanceGrid('), layouts.indexOf('/** The Stocks-style list'));
    // 12 Dec 2026 (the owner: important mail was left at the bottom): one mail list page, first, and on top unless the
    // agent is waiting on the person. It replaced the three single-mail pages.
    assert.match(glance, /html\.mail = asPage\('mail', ltInbox\(d\)\);/);
    assert.match(glance, /ids = \['mail', \.\.\.ids\.filter\(\(id\) => id !== 'mail'\)\];/);
    assert.match(glance, /if \(order\.reason !== 'state'\) \{\s*order = \{ \.\.\.order, hero: 'mail' \};/);
    // 12 Dec 2026: a routine card ("learn") and, without mail, "Connect Gmail" ("link") come second too.
    assert.match(glance, /\[\['learn', 1\], \['link', 1\], \['fyx', 1\], \['notes', 99\], \['can', 2\], \['mine', 3\]\]/);
    assert.match(layouts, /const asPage = \(id, card\) =>/);
    assert.match(layouts, /const pageOf = \(el\) => el\?\.dataset\.page \|\| el\?\.dataset\.tile/);
});

test('notes keep both kinds while they can when room is short', () => {
    assert.match(layouts, /\.filter\(\(s\) => s\.querySelectorAll\('\.nt-row'\)\.length > 1\)\.pop\(\)/);
});
