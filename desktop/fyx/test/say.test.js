'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { phonemes, sounds, cleanRespelling, chunks } = require('../lib/say');
const { findAudio, withHeader } = require('../lib/cloud-voice');

test('a name spelled the way it sounds becomes its sounds, stressed where the capitals are', async () => {
    assert.equal(await sounds('wah-KEEN'), 'wɑːkˈiːn');
    assert.equal(await sounds('RAH-hool'), 'ɹˈɑːhuːl');
    // No capitals: read as one word.
    assert.equal(await sounds('Joaquin'), 'dʒˈoʊkwɪn');
    assert.equal(await sounds(''), '');
});

test('the name is said the person way, and everything else exactly as before', async () => {
    const lexicon = [{ word: 'Joaquin', ipa: 'wɑːkˈiːn' }];
    const fixed = await phonemes("Good evening, Joaquin. Joaquin's list.", lexicon);
    assert.match(fixed, /wɑːkˈiːn\./);
    assert.match(fixed, /wɑːkˈiːnz lˈɪst/);
    assert.doesNotMatch(fixed, /dʒˈoʊkwɪn/);
    // Without the list, Kokoro's own reading, the wrong one.
    assert.match(await phonemes('Good evening, Joaquin.'), /dʒˈoʊkwɪn/);
    assert.equal(await phonemes('Good evening, Ravi.', lexicon), await phonemes('Good evening, Ravi.'));
});

test('only a plain respelling is kept', () => {
    assert.equal(cleanRespelling(' wah-KEEN '), 'wah-KEEN');
    assert.equal(cleanRespelling('<b>x</b>'), '');
    assert.equal(cleanRespelling('a'.repeat(41)), '');
});

test('online voices get whole sentences, never more than they take at once', () => {
    const parts = chunks('Good evening, Joaquin. How was your day? You have done one thing already. Two to go, starting with reply to the Marketplace reviews, then record the fifteen second demo for the launch post and the video.', 190);
    assert.equal(parts.length, 2);
    assert.ok(parts.every((p) => p.length <= 190));
    assert.equal(parts[0], 'Good evening, Joaquin. How was your day? You have done one thing already.');
    const long = chunks(`${'word '.repeat(60)}end.`, 100);
    assert.ok(long.length >= 3 && long.every((p) => p.length <= 100));
});

test("Gemini's audio is found in either reply shape, and raw sound gets a WAV header", () => {
    const data = Buffer.alloc(200, 1).toString('base64');
    assert.equal(findAudio({ steps: [{ type: 'model_output', content: [{ type: 'text', text: 'x' }, { type: 'audio', data }] }] }), data);
    assert.equal(findAudio({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;rate=24000', data } }] } }] }), data);
    assert.equal(findAudio({ steps: [] }), undefined);
    const wav = withHeader(Buffer.alloc(480));
    assert.equal(wav.subarray(0, 4).toString(), 'RIFF');
    assert.equal(wav.readUInt32LE(24), 24000);
    assert.equal(wav.length, 44 + 480);
});
