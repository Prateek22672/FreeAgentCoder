'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { findDetails, mailBrief, mainPoint, rankMails, senseMail, whenText } = require('../lib/mailSense');

// A Monday morning.
const now = new Date(2026, 10, 2, 9, 0).getTime();
const hours = (n) => now - n * 60 * 60 * 1000;
const mail = (over) => ({ subject: '', text: '', address: 'maya@example.com', at: hours(1), unread: true, ...over });

test('audit 5 (12 Dec): card statements, tickets, a large debit not done by you and a person’s ask matter; digests do not', () => {
    const is = (over) => senseMail(mail(over), now);
    const card = is({ address: 'credit_cards@icicibank.com', bulk: true, subject: 'Your ICICI Bank Credit Card Statement for Oct 2026', text: 'Total Amount Due: Rs 18,540.00. Minimum Amount Due: Rs 930.00. Payment Due Date: 20/11/2026. To unsubscribe click here.' });
    assert.equal(card.kind, 'bill', 'a statement with an amount due is a bill, unsubscribe line or not');
    assert.ok(card.important);
    const train = is({ address: 'ticketadmin@irctc.co.in', subject: 'Booking Confirmation on IRCTC, Train: 12728, 03-Nov-2026, SC - VSKP', text: 'PNR No: 4521367890. Date of Journey: 03-Nov-2026. Departure 17:40.' });
    assert.equal(train.kind, 'travel');
    assert.equal(train.headline, 'Travel tomorrow at 5:40 PM');
    const fraud = is({ address: 'donotreply.sbiatm@alerts.sbi.co.in', subject: 'Transaction alert: Rs 49,999 debited', text: 'Your A/c XX4321 is debited for Rs.49,999.00 on 02-Nov-26 by transfer to ABC TRADERS. If not done by you, call 1800 1234 immediately to block.' });
    assert.equal(fraud.kind, 'money');
    assert.ok(fraud.urgent);
    const upi = is({ address: 'alerts@hdfcbank.net', subject: 'You have done a UPI txn. Check details!', text: 'Rs.450.00 has been debited from account **1234 to VPA swiggy@icici. If you did not authorize this transaction, please report it immediately.' });
    assert.equal(upi.important, false, 'a small payment they made is routine');
    const boss = is({ from: 'Priya Sharma', address: 'priya.sharma@infosys.com', subject: 'Need the client deck by EOD', text: 'Hi Rahul, can you send me the updated client deck by EOD today? Thanks, Priya' });
    assert.ok(boss.important, 'a person asking for something today');
    const digest = is({ address: 'jobalerts@naukri.com', bulk: true, subject: '25 new jobs for you: Java Developer, interview in 2 days', text: 'Jobs matching your profile. Walk-in interview drive at TCS on 5 Nov. Apply now. Unsubscribe.' });
    assert.equal(digest.important, false, 'a job digest is not an interview');
});

test('an exam today, with its time, goes on top', () => {
    const s = senseMail(mail({ subject: 'Your online assessment', text: 'Your assessment is today at 3 PM. All the best.' }), now);
    assert.equal(s.kind, 'exam');
    assert.equal(s.headline, 'Exam today at 3 PM');
    assert.equal(s.urgent, true);
});

test('"tomorrow" in a mail sent yesterday means today', () => {
    const s = senseMail(mail({ subject: 'Interview schedule', text: 'Your interview is tomorrow at 11:30 am.', at: hours(20) }), now);
    assert.equal(s.headline, 'Interview today at 11:30 AM');
    assert.equal(s.urgent, true);
});

test('tomorrow is a holiday is said as that', () => {
    const s = senseMail(mail({ subject: 'Notice', text: 'Tomorrow is a holiday, the college will be closed.' }), now);
    assert.equal(s.kind, 'holiday');
    assert.equal(s.headline, 'Holiday tomorrow');
    assert.ok(s.score >= 40);
});

test('dates are understood however they are written', () => {
    for (const [text, want] of [
        ['The exam is on 5th November 2026.', 'Thursday'],
        ['The exam is on Nov 5.', 'Thursday'],
        ['The exam is on 2026-11-05.', 'Thursday'],
        ['The exam is on 05/11/2026.', 'Thursday'],
        ['The exam is on Thursday.', 'Thursday'],
        ['The exam is next Tuesday.', '10 Nov'],
        ['The exam is on 20 December.', '20 Dec'],
    ]) {
        assert.equal(senseMail(mail({ subject: 'Exam', text }), now).when, want, text);
    }
});

test('the date beside what the mail is about wins over another one in it', () => {
    const s = senseMail(mail({ subject: 'Update', text: 'Sent on Monday. Fees were due long ago, and your exam is on Friday at 10 am.' }), now);
    assert.equal(s.when, 'Friday at 10 AM');
});

test('it goes when it is over', () => {
    const later = new Date(2026, 10, 2, 19, 0).getTime();
    const m = mail({ subject: 'Exam', text: 'Your exam is today at 3 PM.' });
    assert.equal(senseMail(m, now).urgent, true);
    const s = senseMail(m, later);
    assert.equal(s.when, 'over');
    assert.equal(s.urgent, false);
    assert.equal(rankMails([m], later).length, 0);
    assert.equal(rankMails([mail({ subject: 'Exam', text: 'The exam was on 1 November.' })], now).length, 0);
});

test('offers and newsletters do not push in front', () => {
    const offer = senseMail(mail({ subject: '50% off today only', text: 'Sale ends today. Unsubscribe here.', address: 'offers@shop.example', bulk: true }), now);
    assert.ok(offer.score < 40);
    const prep = senseMail(mail({ subject: 'Exam prep course', text: 'Newsletter: unsubscribe', address: 'news@x.example', bulk: true, unread: false }), now);
    assert.equal(prep.urgent, false);
});

test('a code stops mattering in minutes', () => {
    const fresh = senseMail(mail({ subject: 'Your verification code', text: 'Code 123456', at: hours(0.1) }), now);
    const old = senseMail(mail({ subject: 'Your verification code', text: 'Code 123456', at: hours(5), unread: false }), now);
    assert.ok(fresh.score > old.score);
    assert.ok(old.score < 40);
});

test('what Gmail marks important counts', () => {
    const plain = senseMail(mail({ subject: 'Project meeting', text: 'on Friday' }), now);
    const marked = senseMail(mail({ subject: 'Project meeting', text: 'on Friday', important: true }), now);
    assert.ok(marked.score > plain.score);
    assert.ok(marked.why.includes('Gmail marks it important'));
});

test('ordinary mail is left out, and the most pressing comes first', () => {
    const ranked = rankMails([
        mail({ uid: 1, subject: 'Lunch?', text: 'Shall we eat?' }),
        mail({ uid: 2, subject: 'Holiday', text: 'Tomorrow is a holiday.' }),
        mail({ uid: 3, subject: 'Exam', text: 'Exam today at 3 PM.' }),
    ], now);
    assert.deepEqual(ranked.map((m) => m.mail.uid), [3, 2]);
});

test('login details and links are found, written either way', () => {
    assert.deepEqual(findDetails('Your Login ID: CAND-77 and Password: Xy7!pq. Go to https://exam.example.com/assessment/v4/.'), { id: 'CAND-77', password: 'Xy7!pq', links: ['https://exam.example.com/assessment/v4/'] });
    assert.equal(findDetails('Username is maya@example.com, password is hunter2').id, 'maya@example.com');
    const table = findDetails('Candidate ID 90817 Password Ab12cd');
    assert.equal(table.id, '90817');
    assert.equal(table.password, 'Ab12cd');
});

test('words that only sound like details are left alone', () => {
    const found = findDetails('To reset your password reset link, use the login page.');
    assert.equal(found.password, undefined);
    assert.equal(found.id, undefined);
});

test('the link to use comes before the rest, and never an unsubscribe', () => {
    const { links } = findDetails('See https://example.com/about or https://example.com/assessment/start. https://example.com/unsubscribe?x=1');
    assert.deepEqual(links, ['https://example.com/assessment/start', 'https://example.com/about']);
});

test('a mail with an exam says it holds login details', () => {
    assert.equal(senseMail(mail({ subject: 'Exam', text: 'Exam today. Login ID: A1 Password: B2c3' }), now).hasLogin, true);
    assert.equal(senseMail(mail({ subject: 'Exam', text: 'Exam today.' }), now).hasLogin, false);
});

test('when is said in plain words', () => {
    assert.equal(whenText({ at: new Date(2026, 10, 2, 15, 30).getTime(), hasTime: true }, now), 'today at 3:30 PM');
    assert.equal(whenText({ at: new Date(2026, 10, 3).getTime(), hasTime: false }, now), 'tomorrow');
});

test('a placement drive, and what is only marked important, reach the top', () => {
    const drive = senseMail(mail({ subject: 'Campus placement drive by Acme', text: 'Eligible students must register before 5 PM tomorrow.', address: 'cdc@college.example' }), now);
    assert.equal(drive.kind, 'placement');
    assert.equal(drive.urgent, true);
    const marked = senseMail(mail({ subject: 'IMP: fee receipts', text: 'Collect yours from the office.' }), now);
    assert.equal(marked.kind, 'important');
    assert.equal(marked.urgent, true);
    assert.equal(senseMail(mail({ subject: 'Important: fee receipts', text: 'Collect yours.', unread: false }), now).urgent, false);
    assert.ok(senseMail(mail({ subject: 'Lunch?', text: 'Friday?', important: true }), now).score >= 40);
    assert.equal(senseMail(mail({ subject: 'Lunch?', text: 'Friday?' }), now).score < 40, true);
});

test('a portal open until a date is a deadline, and the date is found', () => {
    const s = senseMail(mail({ subject: 'IMP: portal details', text: 'The portal is available till 3 Nov 2026. Update your profile.' }), now);
    assert.equal(s.kind, 'deadline');
    assert.equal(s.headline, 'Deadline tomorrow');
});

test('shouting in an offer is still an offer', () => {
    const s = senseMail(mail({ subject: 'URGENT: 50% off today', text: 'Sale ends today. Unsubscribe here.', address: 'offers@shop.example' }), now);
    assert.equal(s.score < 40, true);
});

test('the main point is what the mail asks for, not its greeting, and never its login', () => {
    const text = 'Dear student,\nGreetings from the placement cell.\nAcme is visiting the campus for a placement drive.\nEligible students must register on the portal before 5 PM on 3 Nov.\nLogin ID: CAND-7781\nPassword: Xy7!pq42\nRegards,\nThe Office';
    const m = mail({ subject: 'Placement drive', text });
    assert.equal(mainPoint(m, now), 'Eligible students must register on the portal before 5 PM on 3 Nov.');
    const onlyLogin = mail({ subject: 'Your online test', text: 'Hi,\nLogin ID: CAND-7781\nPassword: Xy7!pq42\nRegards' });
    assert.equal(mainPoint(onlyLogin, now), '');
    const code = mail({ subject: 'Verification code', text: 'Your verification code is 482913.\nA new sign-in was noticed on your account today.' });
    assert.equal(mainPoint(code, now), 'A new sign-in was noticed on your account today.');
});

test('a long sentence is cut at a word', () => {
    const point = mainPoint(mail({ subject: 'x', text: `Please register ${'for the drive '.repeat(30)}now.` }), now);
    assert.ok(point.length <= 171);
    assert.match(point, /drive…$/);
});

test('"any new mail?" says how many came and the one that matters', () => {
    const exam = mail({ uid: 7, from: 'Exam Cell', subject: 'Your online assessment', text: 'Your assessment is today at 3 PM. Please join on time.' });
    const lunch = mail({ uid: 8, from: 'Maya Rao', subject: 'Lunch?', text: 'Shall we eat on Friday?' });
    const brief = mailBrief([lunch, exam], now);
    assert.equal(brief.say, '1 important and 1 regular new today. First: Exam today at 3 PM, from Exam Cell.');
    assert.equal(brief.uid, 7);
    assert.equal(brief.point, 'Your assessment is today at 3 PM.');
});

test('with nothing pressing it says so, and the latest is still one press away', () => {
    const brief = mailBrief([mail({ uid: 8, from: 'Maya Rao', subject: 'Lunch?', text: 'Shall we eat on Friday?' })], now);
    assert.equal(brief.say, '1 regular new today, nothing that needs you. The latest is from Maya Rao: Lunch?');
    assert.equal(brief.uid, 8);
});

test('what is only noise when said aloud is left out', () => {
    const marked = mail({ uid: 5, from: 'The Office', subject: 'Fwd: IMP: fee receipts.', text: 'Collect yours from the office.' });
    assert.equal(mailBrief([marked], now).say, '1 important new today. First: fee receipts, from The Office.');
});

test('nothing new, and something still waiting, are told apart', () => {
    assert.equal(mailBrief([], now).say, 'Nothing new today, and nothing waiting on you.');
    assert.equal(mailBrief([], now).uid, 0);
    const old = mail({ uid: 9, from: 'Exam Cell', subject: 'Your exam', text: 'The exam is tomorrow at 10 AM.', at: hours(14), unread: false });
    assert.equal(mailBrief([old], now).say, 'Nothing new today. Still waiting on you: Exam today at 10 AM, from Exam Cell.');
});
