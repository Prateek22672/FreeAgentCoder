'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { checkAccount, composeUrl, decodeHeader, gmailLink, mailWebUrl, htmlToText, listMail, mailProblem, parseAddress, parseMail, readMail, searchMail, validAddress, whatsappUrl } = require('../lib/mail');
const { fakeImap } = require('./fake-imap');

const account = { user: 'maya@example.com', password: 'abcd efgh ijkl mnop' };

test('the words are filled in, and nothing is sent', () => {
    const url = new URL(composeUrl({ to: 'joaquin@example.com', subject: 'Hello there', body: 'See you & thanks' }, 'maya@example.com'));
    assert.equal(url.hostname, 'mail.google.com');
    assert.equal(url.searchParams.get('view'), 'cm');
    assert.equal(url.searchParams.get('to'), 'joaquin@example.com');
    assert.equal(url.searchParams.get('su'), 'Hello there');
    assert.equal(url.searchParams.get('body'), 'See you & thanks');
    assert.equal(url.searchParams.get('authuser'), 'maya@example.com');
});

test('an address that is not one is left out, and cannot add to the link', () => {
    const url = new URL(composeUrl({ to: 'someone&bcc=x@evil.com, other', body: 'hi' }));
    assert.equal(url.searchParams.get('to'), null);
    assert.equal(url.searchParams.get('bcc'), null);
    assert.equal(validAddress('maya@example.com'), true);
    assert.equal(validAddress('maya'), false);
});

test('WhatsApp gets a number or lets the person choose', () => {
    assert.equal(whatsappUrl({ to: '+91 98765-43210', body: 'On my way' }), 'https://wa.me/919876543210?text=On+my+way');
    assert.equal(whatsappUrl({ to: 'Maya', body: 'Hi' }), 'https://wa.me/?text=Hi');
});

test('a very long message still makes a link that opens', () => {
    assert.ok(composeUrl({ body: 'x'.repeat(50_000) }).length < 8_000);
});

test('the link to a mail goes to that mail, in that account', () => {
    // ?authuser=, not /u/name%40school.in/ (a Workspace account got Gmail's "Temporary Error (404)" that way).
    assert.equal(gmailLink('1790000000000000003', 'maya@example.com'), `https://mail.google.com/mail/?authuser=maya%40example.com#all/${BigInt('1790000000000000003').toString(16)}`);
    assert.equal(gmailLink('', 'maya@example.com', '<CAF=abc@mail.gmail.com>'), 'https://mail.google.com/mail/?authuser=maya%40example.com#search/rfc822msgid%3ACAF%3Dabc%40mail.gmail.com');
    assert.ok(gmailLink('', '').endsWith('#inbox'));
});

test("a card's Open goes to that exact message on mail.google.com, in the right account, and never anywhere else", () => {
    const hex = BigInt('1790000000000000003').toString(16);
    assert.equal(mailWebUrl({ gmailId: '1790000000000000003' }, 'maya@example.com'), `https://mail.google.com/mail/?authuser=maya%40example.com#all/${hex}`);
    // account not known: the first signed-in one
    assert.equal(mailWebUrl({ gmailId: '1790000000000000003' }), `https://mail.google.com/mail/u/0/#all/${hex}`);
    assert.equal(mailWebUrl({ gmailId: 1790000000000000003n.toString() }, 'not an address'), `https://mail.google.com/mail/u/0/#all/${hex}`);
    // an address that tries to carry something into the link is encoded, so the host stays Google's
    const sneaky = mailWebUrl({ gmailId: '12' }, 'a@b.co');
    assert.ok(sneaky.startsWith('https://mail.google.com/'));
    assert.equal(new URL(mailWebUrl({ gmailId: '12' }, 'a@b.co')).host, 'mail.google.com');
});

test('a card with no Gmail id, or an odd one, has no Open address (the page hides the button)', () => {
    for (const odd of [undefined, null, {}, { gmailId: '' }, { gmailId: 'abc' }, { gmailId: '12 34' }, { gmailId: '1'.repeat(21) }, { gmailId: '../../x' }, { gmailId: 'javascript:alert(1)' }, { gmailId: '-5' }]) {
        assert.equal(mailWebUrl(odd, 'maya@example.com'), '');
    }
    assert.equal(mailWebUrl(null), '');
});

test('headers in other alphabets become words', () => {
    assert.equal(decodeHeader('=?utf-8?B?TWF5YQ==?= =?utf-8?B?IFJhbw==?='), 'Maya Rao');
    assert.equal(decodeHeader('=?iso-8859-1?Q?Caf=E9_news?='), 'Café news');
    assert.deepEqual(parseAddress('"Rao, Maya" <maya@example.com>'), { name: 'Rao, Maya', address: 'maya@example.com' });
    assert.deepEqual(parseAddress('maya@example.com'), { name: '', address: 'maya@example.com' });
});

test('a page in a mail becomes its words: nothing of it runs or loads', () => {
    const text = htmlToText('<style>p{}</style><p>Hi <img src="https://track.example/x.png"> there</p><script>alert(1)</script><a href="https://x.example">Click</a>&amp;&#33;');
    assert.ok(!/alert|track\.example|x\.example|<|style/.test(text));
    assert.ok(/Hi/.test(text) && /there/.test(text) && /Click/.test(text) && /&!/.test(text));
});

test('a mail cut off part way is still read', () => {
    const raw = ['From: a@example.com', 'Subject: Cut', 'Content-Type: multipart/mixed; boundary=b', '', '--b', 'Content-Type: text/plain', 'Content-Transfer-Encoding: base64', '', Buffer.from('hello world, this is long').toString('base64').slice(0, 21)].join('\r\n');
    assert.ok(parseMail(raw).text.startsWith('hello world'));
});

test('an attachment is not read out as the mail', () => {
    const raw = ['From: a@example.com', 'Subject: With a file', 'Content-Type: multipart/mixed; boundary=b', '', '--b', 'Content-Type: text/plain', 'Content-Disposition: attachment; filename=secret.txt', '', 'the file', '--b', 'Content-Type: text/plain', '', 'the words', '--b--'].join('\r\n');
    assert.equal(parseMail(raw).text, 'the words');
});

test('the list: newest first, who and about what, unread marked', async () => {
    const server = await fakeImap();
    const mails = await listMail(account, { connect: server.connect });
    assert.deepEqual(mails.map((m) => m.subject), ['Lunch on Friday?', 'Invoice', 'News']);
    assert.equal(mails[0].from, 'Maya Rao');
    assert.equal(mails[0].unread, true);
    assert.equal(mails[1].unread, false);
    assert.ok(mails[0].snippet.startsWith('Shall we meet at noon? Café'));
    assert.equal(mails[1].snippet, 'Hello there & welcome');
    assert.equal(mails[2].snippet, 'Café news');
    await server.close();
});

test('one mail, to read', async () => {
    const server = await fakeImap();
    const mail = await readMail(account, 13, { connect: server.connect });
    assert.equal(mail.address, 'maya@example.com');
    assert.ok(mail.text.includes('Café by the park.'));
    await assert.rejects(readMail(account, 99, { connect: server.connect }));
    await assert.rejects(readMail(account, 'x'));
    await server.close();
});

test('only reading: the inbox opened read-only, and no mail marked as read', async () => {
    const server = await fakeImap();
    await listMail(account, { connect: server.connect });
    await readMail(account, 12, { connect: server.connect });
    await searchMail(account, ['lunch'], { connect: server.connect });
    const allowed = /^(LOGIN|EXAMINE "INBOX"|LOGOUT|UID SEARCH (?:\d+:\d+ )?X-GM-RAW |(UID )?FETCH .*BODY\.PEEK\[\])/;
    for (const sent of server.commands) {
        assert.match(sent, allowed);
    }
    assert.ok(!server.commands.some((c) => /STORE|SELECT|DELETE|EXPUNGE|APPEND|COPY|MOVE/i.test(c)));
    await server.close();
});

test('searching finds mail by its words, and words cannot become a command', async () => {
    const server = await fakeImap();
    const found = await searchMail(account, ['invoice', 'nothing-here'], { connect: server.connect });
    assert.deepEqual(found.map((m) => m.subject), ['Invoice']);
    await searchMail(account, ['x" DELETE "INBOX\r\nf9 STORE'], { connect: server.connect }).catch(() => {});
    assert.ok(!server.commands.some((c) => /^(DELETE|STORE)/.test(c)));
    assert.deepEqual(await searchMail(account, ['', '"'], { connect: server.connect }), []);
    await server.close();
});

test('what Gmail marks important, and mass mailings, are told apart', async () => {
    const raw = ['From: a@example.com', 'Subject: x', 'List-Unsubscribe: <mailto:u@example.com>', '', 'hi'].join('\r\n');
    const server = await fakeImap({ mails: [{ uid: 1, flags: '', labels: '"\\\\Important"', date: '02-Nov-2026 08:05:00 +0000', id: '1', raw }] });
    const [m] = await listMail(account, { connect: server.connect });
    assert.equal(m.important, true);
    assert.equal(m.bulk, true);
    await server.close();
});

test('opening a mail finds its login details', async () => {
    const raw = ['From: exams@example.com', 'Subject: Exam', 'Content-Type: text/plain', '', 'Login ID: C-1', 'Password: Ab12', 'https://example.com/assessment/v4/'].join('\r\n');
    const server = await fakeImap({ mails: [{ uid: 5, flags: '', date: '02-Nov-2026 08:05:00 +0000', id: '1', raw }] });
    const mail = await readMail(account, 5, { connect: server.connect });
    assert.deepEqual(mail.details, { id: 'C-1', password: 'Ab12', links: ['https://example.com/assessment/v4/'] });
    await server.close();
});

test('a wrong password is said plainly, and the password is never in the words', async () => {
    const server = await fakeImap();
    const error = await checkAccount({ user: account.user, password: 'my-wrong-secret' }, { connect: server.connect }).catch((e) => e);
    assert.equal(error.code, 'login');
    assert.match(mailProblem(error), /App Password/);
    assert.ok(!mailProblem(error).includes('my-wrong-secret'));
    assert.match(mailProblem(new Error('ENOTFOUND')), /reach Gmail/);
    await server.close();
});

test('a password with quotes in it cannot become another command', async () => {
    const server = await fakeImap();
    await checkAccount({ user: account.user, password: 'x" DELETE "INBOX\r\nf9 STORE' }, { connect: server.connect }).catch(() => {});
    assert.ok(!server.commands.some((c) => /^(DELETE|STORE)/.test(c)));
    await server.close();
});

test('a server that says nothing does not hang Fyx', async () => {
    const net = require('node:net');
    const silent = net.createServer(() => {});
    await new Promise((r) => silent.listen(0, '127.0.0.1', r));
    const started = Date.now();
    await assert.rejects(checkAccount(account, { connect: () => net.connect(silent.address().port, '127.0.0.1'), timeout: 150 }));
    assert.ok(Date.now() - started < 2000);
    silent.close();
    silent.unref();
});

test('an event goes to Google Calendar filled in: an hour at its time, or the whole day', () => {
    const { calendarUrl } = require('../lib/mail');
    const at = new Date(2026, 10, 3, 15, 0).getTime();
    const timed = new URL(calendarUrl({ title: 'Exam: DBMS', at, timed: true, details: 'Hall 2' }, 'me@school.in'));
    assert.equal(timed.hostname, 'calendar.google.com');
    assert.equal(timed.searchParams.get('action'), 'TEMPLATE');
    assert.equal(timed.searchParams.get('text'), 'Exam: DBMS');
    assert.equal(timed.searchParams.get('authuser'), 'me@school.in');
    const [start, end] = timed.searchParams.get('dates').split('/');
    assert.match(start, /^\d{8}T\d{6}Z$/);
    assert.equal(Date.parse(`${end.slice(0, 4)}-${end.slice(4, 6)}-${end.slice(6, 8)}T${end.slice(9, 11)}:${end.slice(11, 13)}:00Z`) - at, 60 * 60 * 1000);
    const day = new URL(calendarUrl({ title: 'Holiday', at: new Date(2026, 10, 3).getTime(), timed: false }));
    assert.equal(day.searchParams.get('dates'), '20261103/20261104');
});

test('a reminder comes before the event, the evening before an exam, and never in the past', () => {
    const { remindAt } = require('../lib/mail');
    const now = new Date(2026, 10, 2, 9, 0).getTime();
    assert.equal(remindAt({ at: new Date(2026, 10, 3, 15, 0).getTime(), timed: true }, now), new Date(2026, 10, 3, 14, 0).getTime());
    assert.equal(remindAt({ at: new Date(2026, 10, 4).getTime(), kind: 'exam' }, now), new Date(2026, 10, 3, 19, 0).getTime());
    assert.equal(remindAt({ at: new Date(2026, 10, 4).getTime(), kind: 'deadline' }, now), new Date(2026, 10, 4, 9, 0).getTime());
    assert.equal(remindAt({ at: new Date(2026, 10, 2, 9, 30).getTime(), timed: true }, now), now + 10 * 60 * 1000);
    assert.equal(remindAt({ at: 0 }, now), 0);
});
