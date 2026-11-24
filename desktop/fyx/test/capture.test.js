'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { captureSupport, captureStatus, floatHidden, WDA_NONE, WDA_MONITOR, WDA_EXCLUDEFROMCAPTURE } = require('../lib/capture');

test('capture exclusion needs Windows 10 version 2004 (build 19041) or later, and Windows', () => {
    assert.equal(captureSupport('win32', '10.0.26300').ok, true);
    assert.equal(captureSupport('win32', '10.0.19041').ok, true);
    assert.equal(captureSupport('win32', '10.0.18363').ok, false, 'Windows 10 1909 would black it out');
    assert.equal(captureSupport('win32', '6.1.7601').ok, false, 'Windows 7');
    assert.equal(captureSupport('darwin', '24.0.0').ok, false);
    assert.equal(captureSupport('win32', '').ok, false);
});

test('the status says what Windows holds, never just what was asked', () => {
    const ok = { ok: true, why: '' };
    assert.equal(captureStatus({ wanted: true, support: ok, affinities: [WDA_EXCLUDEFROMCAPTURE, WDA_EXCLUDEFROMCAPTURE] }).state, 'on');
    assert.equal(captureStatus({ wanted: false, support: ok, affinities: [WDA_NONE] }).state, 'off');
    assert.equal(captureStatus({ wanted: true, support: ok, affinities: [WDA_EXCLUDEFROMCAPTURE, WDA_NONE] }).state, 'unavailable', 'one window left in');
    assert.equal(captureStatus({ wanted: true, support: ok, affinities: [null] }).state, 'unavailable', 'could not be read');
    assert.match(captureStatus({ wanted: true, support: ok, affinities: [WDA_MONITOR] }).why, /black/);
    assert.equal(captureStatus({ wanted: true, support: { ok: false, why: 'needs Windows 10 version 2004 or later' }, affinities: [] }).state, 'unavailable');
    // No Fyx window on the screen: Chromium applies it as each one is shown.
    assert.equal(captureStatus({ wanted: true, support: ok, affinities: [] }).state, 'on');
    // Chromium leaves the exclusion off over Remote Desktop: said, not claimed.
    const remote = captureStatus({ wanted: true, support: ok, affinities: [WDA_NONE], remote: true });
    assert.equal(remote.state, 'unavailable');
    assert.match(remote.why, /Remote Desktop/);
    assert.equal(captureStatus({ wanted: false, support: ok, affinities: [WDA_NONE], remote: true }).state, 'off');
});

test('the floating button is put away now, for a while, or until switched on, and comes back after a while', () => {
    const now = 1_000_000;
    assert.equal(floatHidden({ float: true, floatHiddenUntil: 0 }, now), null);
    assert.deepEqual(floatHidden({ float: true, floatHiddenUntil: 0 }, now, true), { how: 'now' });
    assert.deepEqual(floatHidden({ float: true, floatHiddenUntil: now + 7_200_000 }, now), { how: 'until', until: now + 7_200_000 });
    // The two hours are over: back, also after a restart (the time is kept on disk, not in memory).
    assert.equal(floatHidden({ float: true, floatHiddenUntil: now - 1 }, now), null);
    assert.deepEqual(floatHidden({ float: false, floatHiddenUntil: 0 }, now), { how: 'off' });
    // Switched off wins over a time that has not run out.
    assert.deepEqual(floatHidden({ float: false, floatHiddenUntil: now + 10 }, now), { how: 'off' });
});
