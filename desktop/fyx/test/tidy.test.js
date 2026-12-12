'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { tidyText, lostFacts } = require('../lib/tidy');

test('fix spelling: spacing, capitals, I, apostrophes and common misspellings, nothing else', () => {
    const out = tidyText('hi sir,\ni dont think i recieved the fees reciept .can u send it again?thanks');
    assert.equal(out.text, "Hi sir,\nI don't think I received the fees receipt. Can you send it again? Thanks");
    assert.ok(out.fixes.some((f) => f.includes('recieved → received')));
    assert.ok(out.fixes.includes('capital letters'));
});

test('links, emails, numbers, times and file names are never touched', () => {
    const text = 'pls check https://example.com/teh-page and mail hr@teh-company.in by 10.30am, file report_v2.pdf , ok';
    const out = tidyText(text);
    assert.ok(out.text.includes('https://example.com/teh-page'));
    assert.ok(out.text.includes('hr@teh-company.in'));
    assert.ok(out.text.includes('10.30am'));
    assert.ok(out.text.includes('report_v2.pdf,'));
    assert.ok(out.text.startsWith('Please check'));
    assert.deepEqual(lostFacts(text, out.text), []);
});

test('a WhatsApp message keeps its own short forms; abbreviations and ellipses do not start a sentence', () => {
    assert.equal(tidyText('ok u coming tmrw?', { kind: 'whatsapp' }).text, 'Ok u coming tmrw?');
    assert.equal(tidyText('bring things e.g. pens and paper').text, 'Bring things e.g. pens and paper');
    assert.equal(tidyText('hmm... ok then').text, 'Hmm... ok then');
    assert.equal(tidyText('send the the file').text, 'Send the file');
    assert.equal(tidyText('I said that that was fine').text, 'I said that that was fine');
    assert.equal(tidyText('hi maam, i wont be in class').text, "Hi ma'am, I won't be in class");
    assert.equal(tidyText('as is the wont of kings').text, 'As is the wont of kings');
    assert.equal(tidyText('see you on monday 14 dec, or 2nd jan').text, 'See you on Monday 14 Dec, or 2nd Jan');
    assert.equal(tidyText('call 98450 may be busy, you may call later').text, 'Call 98450 may be busy, you may call later');
});

test('a draft with nothing to fix comes back exactly as it was', () => {
    const text = 'Hi Ravi,\r\n\r\nThe meeting is at 3 PM.\r\n\r\nThanks';
    assert.deepEqual(tidyText(text), { text, fixes: [] });
    assert.deepEqual(tidyText('  '), { text: '  ', fixes: [] });
});

test('a rewrite that drops a number, link or address is caught', () => {
    assert.deepEqual(lostFacts('Pay 4,500 by 14/12 at https://pay.in/x', 'Please pay by the 14th.'), ['4,500', '14/12', 'https://pay.in/x']);
    assert.deepEqual(lostFacts('Call me at 98450 12345.', 'Please call me at 98450 12345.'), []);
});
