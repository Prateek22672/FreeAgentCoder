'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { draftPrompt, askUrl, URL_PROMPT_MAX } = require('../lib/askai');

test('a draft becomes a prompt that asks for the finished text only, with every fact kept', () => {
    const p = draftPrompt({ kind: 'mail', to: 'hr@college.in', subject: 'leave for exam', body: 'i need leave on 14 dec for the JTP test' });
    assert.match(p, /^Please improve my email\./);
    assert.match(p, /Keep my meaning and every fact/);
    assert.match(p, /Reply with only the final email, with a "Subject:" line first/);
    assert.match(p, /To: hr@college\.in\nSubject: leave for exam/);
    assert.match(p, /My draft:\n"""\ni need leave on 14 dec for the JTP test\n"""/);
});

test('an empty reply asks for a reply to the mail; nothing typed and nothing to reply to asks nothing', () => {
    const p = draftPrompt({ kind: 'mail', subject: 'Re: Interview', replyTo: { from: 'HCL Careers', text: 'Please confirm your slot for Monday 10 AM.' } });
    assert.match(p, /^Please write a short, polite email reply/);
    assert.match(p, /\(from HCL Careers\):\n"""\nPlease confirm your slot for Monday 10 AM\.\n"""/);
    assert.doesNotMatch(p, /"Subject:" line first/);
    assert.equal(draftPrompt({ kind: 'whatsapp', body: '  ' }), '');
});

test('the sites open with the prompt filled in, and a long prompt is shortened in the address only', () => {
    assert.equal(askUrl('chatgpt', 'fix: a & b'), 'https://chatgpt.com/?q=fix%3A%20a%20%26%20b');
    assert.equal(askUrl('claude', 'hi'), 'https://claude.ai/new?q=hi');
    assert.equal(askUrl('bard', 'hi'), '');
    const long = askUrl('claude', 'word '.repeat(3000));
    assert.ok(decodeURIComponent(long.split('?q=')[1]).length <= URL_PROMPT_MAX + 2);
});
