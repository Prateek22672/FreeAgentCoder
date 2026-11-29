'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseMedia, appName } = require('../lib/media');

test('what is playing, read from the reader\'s line, with a friendly app name', () => {
    const m = parseMedia('{"status":"Playing","app":"Chrome","title":"Accenture Game Based Assessment 2027","artist":"OnlineStudy4u","muted":false}');
    assert.deepEqual(m, { playing: true, paused: false, title: 'Accenture Game Based Assessment 2027', artist: 'OnlineStudy4u', app: 'Chrome', muted: false });
    assert.equal(parseMedia('{"status":"Paused","app":"Spotify.exe","title":"Song"}').paused, true);
    assert.equal(parseMedia('{"status":"none"}').playing, false);
    assert.equal(parseMedia('not json'), null);
    assert.equal(appName('SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify'), 'Spotify');
    assert.equal(appName('MSEdge'), 'Edge');
});

test('the reader gives the volume as a whole percent, when it has one (0.8.56)', () => {
    const { parseMedia } = require('../lib/media');
    assert.equal(parseMedia('{"status":"none","muted":false,"volume":28}').volume, 28);
    assert.equal(parseMedia('{"status":"none","volume":140}').volume, 100);
    assert.equal(parseMedia('{"status":"none"}').volume, undefined);
});
