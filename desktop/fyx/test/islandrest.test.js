'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const rest = require('../ui/rest');

const at = (h, m = 0, day = new Date(2026, 11, 6, 12, 0)) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
// Sunday 6 Dec 2026 is a Sunday; the 7th is a Monday.
const SUNDAY = new Date(2026, 11, 6, 21, 41);

test('the rest line goes time, then greeting, then date; the date is "Sun 6 Dec"', () => {
    const items = rest.restItems({ now: SUNDAY, hour12: true, name: '' });
    assert.deepEqual(items.map((i) => i.key), ['time', 'greet', 'date']);
    assert.equal(items[0].text, '9:41 PM');
    assert.equal(items[1].text, 'Good evening');
    assert.equal(items[2].text, 'Sun 6 Dec');
});

test('the time follows Windows: 12 hour with AM/PM, or 24 hour', () => {
    assert.equal(rest.timeText(at(0, 5), true), '12:05 AM');
    assert.equal(rest.timeText(at(12, 0), true), '12:00 PM');
    assert.equal(rest.timeText(at(15, 7), true), '3:07 PM');
    assert.equal(rest.timeText(at(15, 7), false), '15:07');
    assert.equal(rest.timeText(at(0, 5), false), '00:05');
    assert.equal(rest.shortTime(at(15, 0), true), '3:00');
    assert.equal(rest.shortTime(at(15, 0), false), '15:00');
});

test('the greeting: the first name when it is short, else the part of the day; never "Good night"', () => {
    assert.equal(rest.greetChoices(at(9), 'Prateek Kumar')[0], 'Hi Prateek');
    // A name too long for the island is left out.
    assert.equal(rest.greetChoices(at(9), 'Maximilianus')[0], 'Good morning');
    assert.equal(rest.greetChoices(at(14), '')[0], 'Good afternoon');
    assert.equal(rest.greetChoices(at(19), '')[0], 'Good evening');
    // From 10 pm to 5 am nothing says "night": it falls back to a plain hi.
    assert.deepEqual(rest.greetChoices(at(23), ''), ['Hi there', 'Hi']);
    assert.deepEqual(rest.greetChoices(at(3), ''), ['Hi there', 'Hi']);
    // Every list ends in something short, so the line is shortened rather than the island grown.
    assert.equal(rest.greetChoices(at(9), '').at(-1), 'Hi');
});

test('a line that does not fit is shortened, never cut mid-word, and a line that cannot fit at all is left out', () => {
    const fits = (text) => text.length <= 9;
    const items = rest.restItems({ now: SUNDAY, hour12: true, name: 'Prateek' }, fits);
    // "Hi Prateek" (10) and "Good evening" (12) do not fit nine characters, so the next shorter way is used.
    assert.equal(items.find((i) => i.key === 'greet').text, 'Evening');
    assert.equal(items.find((i) => i.key === 'date').text, 'Sun 6 Dec');
    for (const item of items) {
        assert.ok(item.text.length <= 9, `${item.key}: ${item.text}`);
    }
    // With no room for the long date the short one is used, and with room for nothing only the time is left.
    const tight = rest.restItems({ now: SUNDAY }, (t) => t.length <= 5);
    assert.equal(tight.find((i) => i.key === 'date').text, '6 Dec');
    const none = rest.restItems({ now: SUNDAY }, () => false);
    assert.deepEqual(none.map((i) => i.key), ['time']);
});

test('the next thing shows only when it is real: ahead, within two hours, and with words', () => {
    const now = SUNDAY.getTime();
    const soon = { title: 'Team standup', at: now + 25 * 60_000 };
    assert.deepEqual(rest.nextEvent(soon, now), soon);
    assert.equal(rest.nextEvent({ title: 'Standup', at: now - 1000 }, now), null, 'already past');
    assert.equal(rest.nextEvent({ title: 'Standup', at: now + 3 * 60 * 60_000 }, now), null, 'more than two hours away');
    assert.equal(rest.nextEvent({ title: '  ', at: now + 60_000 }, now), null, 'no words');
    assert.equal(rest.nextEvent({ title: 'Standup' }, now), null, 'no time');
    assert.equal(rest.nextEvent(null, now), null);
    assert.equal(rest.nextEvent(undefined, now), null);
    const items = rest.restItems({ now: SUNDAY, hour12: true, nextUp: soon });
    const event = items.find((i) => i.key === 'event');
    assert.ok(event, 'the event is a line');
    assert.match(event.text, /^Team standup \d{1,2}:\d{2}$/);
    assert.equal(rest.restItems({ now: SUNDAY }).some((i) => i.key === 'event'), false, 'nothing made up without one');
});

test('a long event title is cut at whole words so the time still shows', () => {
    const event = { title: 'Quarterly planning review with the whole department', at: SUNDAY.getTime() + 30 * 60_000 };
    const text = rest.eventText(event, true, (t) => t.length <= 20);
    assert.ok(text && text.length <= 20, text);
    assert.match(text, /\d{1,2}:\d{2}$/);
    // Whole words only: what is left of the title is the start of the title, word for word.
    const title = text.replace(/ \d{1,2}:\d{2}$/, '');
    assert.ok(event.title.startsWith(title));
    assert.ok(event.title.slice(title.length, title.length + 1) === ' ');
    assert.equal(rest.eventText({ ...event, title: 'Supercalifragilistic' }, true, () => false), null);
});

test('the battery shows only while charging, or under 20% unplugged', () => {
    assert.deepEqual(rest.powerChoices({ level: 78, charging: true }), ['Charging 78%', '78%']);
    assert.deepEqual(rest.powerChoices({ level: 18, charging: false }), ['Battery 18%', '18%']);
    assert.deepEqual(rest.powerChoices({ level: 20, charging: false }), [], '20% and over is not worth a line');
    assert.deepEqual(rest.powerChoices({ level: 64, charging: false }), []);
    assert.deepEqual(rest.powerChoices(null), []);
    assert.deepEqual(rest.powerChoices({ level: NaN, charging: true }), []);
    assert.equal(rest.restItems({ now: SUNDAY, power: { level: 78, charging: true } }).at(-1).key, 'battery');
    assert.equal(rest.restItems({ now: SUNDAY, power: { level: 64, charging: false } }).some((i) => i.key === 'battery'), false);
});

test('one line every eight seconds, a crossfade of at most 200 ms, and a wake-up for the minute turning', () => {
    assert.equal(rest.ROTATE_MS, 8000);
    assert.ok(rest.FADE_MS <= 200);
    assert.equal(rest.msToNextMinute(new Date(2026, 11, 6, 9, 41, 0, 0)), 60_000);
    assert.equal(rest.msToNextMinute(new Date(2026, 11, 6, 9, 41, 59, 500)), 500);
});

test('the page wiring: rest.js is loaded before float.js, and the page rotates with one timer that stops when hidden', () => {
    const ui = path.join(__dirname, '..', 'ui');
    const html = fs.readFileSync(path.join(ui, 'float.html'), 'utf8');
    assert.ok(html.indexOf('rest.js') > -1 && html.indexOf('rest.js') < html.indexOf('float.js'));
    const js = fs.readFileSync(path.join(ui, 'float.js'), 'utf8');
    // No interval drives the rotation: a single setTimeout chain, stopped on hide, hover, takeover and a hidden page.
    assert.match(js, /function rotSchedule/);
    assert.match(js, /rot\.timer = setTimeout\(rotTick/);
    assert.match(js, /function rotStop/);
    assert.match(js, /onFloatOut\?\.\(rotStop\)/);
    assert.match(js, /document\.addEventListener\('visibilitychange', rotSync\)/);
    assert.doesNotMatch(js.slice(js.indexOf('function rotSchedule'), js.indexOf('function rotSchedule') + 600), /setInterval/);
});

test('the resting island carries no looping animation and no red ring: the rotating line fades once, on a transition', () => {
    const css = fs.readFileSync(path.join(__dirname, '..', 'ui', 'float.css'), 'utf8');
    const block = css.slice(css.indexOf('.dyrt'));
    assert.match(block, /transition:\s*opacity/);
    assert.doesNotMatch(css.slice(css.indexOf('.dyr.rot')), /\.dyrt[^{]*\{[^}]*animation/);
});
