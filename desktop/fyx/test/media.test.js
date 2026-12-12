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

test('the track\'s picture: only the reader\'s own file is taken, and it is cut to the middle square (1.0.12)', () => {
    const { parseMedia, squareArt, isArtFile } = require('../lib/media');
    const line = (art) => JSON.stringify({ status: 'Playing', app: 'Chrome', title: 'Song', art });
    assert.equal(parseMedia(line('C:/Users/x/AppData/Roaming/Fyx/fyx-media-art-3.png')).art, 'C:/Users/x/AppData/Roaming/Fyx/fyx-media-art-3.png');
    assert.equal(parseMedia(line('C:/Windows/System32/secret.png')).art, undefined);
    assert.equal(parseMedia(line('C:/x/fyx-media-art-1.exe')).art, undefined);
    assert.equal(isArtFile(undefined), false);
    // A 16:9 video thumbnail (150 x 83, as Chrome gives YouTube's) is cut to its middle 83 x 83 and made 96 px.
    const calls = [];
    const fake = (w, h) => ({
        isEmpty: () => false,
        getSize: () => ({ width: w, height: h }),
        crop: (r) => { calls.push(['crop', r]); return fake(r.width, r.height); },
        resize: (o) => { calls.push(['resize', o.width, o.height]); return { toDataURL: () => 'data:image/png;base64,AAAA' }; },
    });
    assert.equal(squareArt(fake(150, 83)), 'data:image/png;base64,AAAA');
    assert.deepEqual(calls, [['crop', { x: 33, y: 0, width: 83, height: 83 }], ['resize', 96, 96]]);
    assert.equal(squareArt({ isEmpty: () => true }), undefined);
    assert.equal(squareArt(fake(4, 4)), undefined);
});
