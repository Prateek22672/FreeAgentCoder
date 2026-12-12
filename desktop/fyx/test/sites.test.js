'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { siteFor } = require('../lib/sites');

const url = (text, opts) => siteFor(text, opts)?.url;

test('open a known site in one ask', () => {
    assert.equal(url('open youtube'), 'https://www.youtube.com/');
    assert.equal(url('Open YouTube.'), 'https://www.youtube.com/');
    assert.equal(url('go to my gmail'), 'https://mail.google.com/');
    assert.equal(url('open the github website'), 'https://github.com/');
    assert.equal(url('open chatgpt please'), 'https://chatgpt.com/');
    assert.equal(url('open whatsapp web'), 'https://web.whatsapp.com/');
    assert.equal(url('youtube'), 'https://www.youtube.com/', 'a bare site name');
});

test('searching on a site opens that site\'s own search with the words encoded', () => {
    assert.equal(url('play lofi beats on youtube'), 'https://www.youtube.com/results?search_query=lofi%20beats');
    assert.equal(url('search running shoes on flipkart'), 'https://www.flipkart.com/search?q=running%20shoes');
    assert.equal(url('find wireless mouse on amazon', { inIndia: true }), 'https://www.amazon.in/s?k=wireless%20mouse');
    assert.equal(url('find wireless mouse on amazon', { inIndia: false }), 'https://www.amazon.com/s?k=wireless%20mouse');
    assert.equal(url('react hooks on stack overflow'), 'https://stackoverflow.com/search?q=react%20hooks');
    assert.equal(url('pizza near me on maps'), 'https://www.google.com/maps/search/pizza%20near%20me');
    assert.equal(siteFor('watch arijit singh on youtube').search, 'arijit singh');
});

test('a typed web address opens over https, and nothing else is ever opened', () => {
    assert.equal(url('open example.com'), 'https://example.com');
    assert.equal(url('go to www.packlight.in/pricing'), 'https://www.packlight.in/pricing');
    assert.equal(url('open javascript:alert(1)'), undefined);
    assert.equal(url('open file:///c:/windows/system32'), undefined);
    assert.equal(url('open c:\\windows\\system32'), undefined);
    assert.equal(url('open evil.com" --some-flag'), undefined);
    assert.equal(url('open http://localhost:3000'), undefined, 'localhost is a project, not the web');
});

test('lines that are not about a website are left for Fyx\'s other rules', () => {
    for (const line of ['open the login page', 'add a dark mode toggle', 'what is the weather', 'open my downloads', 'play some music', 'search for a hotel', 'x', 'map', 'open settings', 'fill this form', 'search lofi on mars']) {
        assert.equal(siteFor(line), undefined, line);
    }
});
