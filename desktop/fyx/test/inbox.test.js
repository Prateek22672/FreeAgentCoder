'use strict';

// A whole inbox a person could really have, each mail with the answer a careful person would give. A rule is only kept
// if the whole inbox still comes out right, so fixing one mail cannot quietly break another. Names are made up; the
// shapes are taken from real inboxes, including the group footers and letterheads that fooled earlier rules.
const test = require('node:test');
const assert = require('node:assert/strict');
const { senseMail, mainPoint, mailBrief } = require('../lib/mailSense');

const now = new Date(2026, 10, 3, 18, 0).getTime();
const hours = (n) => now - n * 60 * 60 * 1000;
const FOOTER = '\n\n--\nYou received this message because you are subscribed to the Google Groups "2027 passing out" group.\nTo unsubscribe from this group and stop receiving emails from it, send an email to 2027+unsubscribe@college.example.';

const I = 'important';
const R = 'regular';
const m = (want, from, address, subject, text, over = {}) => ({ want, from, address, subject, text, at: hours(2), unread: true, ...over });

const INBOX = [
    // Placement mail through a college's groups: the one that matters most to a student.
    m(I, 'cgc_office@college.example', 'cgc_office@college.example', 'Portal ||SK-VCS270070|| Acme Labs || 2027 Batch || Registration', 'CAREER GUIDANCE CENTER, COLLEGE CAMPUS\nDear Students,\nAcme Labs is visiting for 2027 batch. Eligible students must register on the portal before 5 PM on 5 Nov.\nRegards,\nCGC', { group: true }),
    m(I, "'CGC Office' via 2027 passing out", '2027@college.example', 'IMP: KPMG in India Capture the flag, 2026 - Candidates to register', `Dear Students,\nAll eligible candidates must complete registration by 6 Nov 2026.${FOOTER}`, { group: true }),
    m(I, 'cgc_office@college.example', 'cgc_office@college.example', 'Portal ||SK-VCS270069|| Globex International || 2027 Batch', `CAREER GUIDANCE CENTER\nGlobex International is hiring from the 2027 batch. Please apply before 4 Nov.${FOOTER}`, { group: true }),
    m(I, 'Noreply Broadcast', 'noreply@college.example', 'Opening of Sessional-II Feedback Portal (Available till 7 Nov)', '*Dear Student,* What can you do to improve the learning experience? Please fill the feedback before the portal closes.'),
    m(I, 'Exam Cell', 'exams@assess.example', 'Your online assessment', 'Your assessment is tomorrow at 10 AM.\nLogin ID: CAND-7781\nPassword: Xy7!pq42\nAll the best.'),
    m(I, 'HR', 'hr@acme.example', 'Interview schedule for Monday', 'You are shortlisted. Your interview is on Monday at 11 AM. Please confirm.'),
    m(I, 'Accounts', 'accounts@college.example', 'Fee payment due on 6 Nov', 'Your fee payment is due on 6 Nov. Please pay before the due date to avoid a fine.'),
    m(I, 'Google', 'no-reply@accounts.google.com', 'Security alert', 'A new sign-in on your account was noticed just now. If this was not you, check your account.', { at: hours(0.2) }),
    m(I, 'Project Guide', 'guide@college.example', 'Capstone review on Friday', 'Please bring your report. The review is on Friday at 2 PM. You must attend.'),
    m(I, 'Maya Rao', 'maya@example.com', 'Can you look at this today?', 'I need your answer on the report before the call.', { important: true }),
    m(I, 'Bank', 'alerts@bank.example', 'EMI overdue', 'Your EMI is overdue. Please pay today to avoid charges.'),

    // Things that sound important and are not.
    m(R, "'Student Life' via VSP STUDENTS", 'students@college.example', '🎥 Lights, Camera, Quiz! | Film Night', `Come join us for a movie quiz this Friday at 6 PM in the auditorium!${FOOTER}`, { group: true }),
    m(R, 'Culture Club', 'club@college.example', 'Cultural fest registrations are open', 'Register before 8 Nov for the fest. Fun games and prizes await.'),
    m(R, 'ExamPrep', 'hello@examprep.example', 'Crack your exam with 50% off', 'Limited time deal on our exam course. Sale ends today. Unsubscribe here.', { bulk: true }),
    m(R, 'LearnFast', 'offers@learnfast.example', 'Your interview prep course', 'Master every interview. Flat 40% off this week. View in browser.', { bulk: true, tab: 'promotions' }),
    m(R, 'Jobs Weekly', 'newsletter@jobs.example', '10 jobs you may like', 'New jobs near you. Unsubscribe any time.', { bulk: true }),
    m(R, 'LinkedIn', 'notifications@linkedin.example', 'You appeared in 5 searches', 'See who is looking at your profile this week.', { tab: 'social' }),
    m(R, 'Shop', 'offers@shop.example', 'URGENT: 50% off ends today', 'Sale ends today. Unsubscribe here.', { bulk: true, tab: 'promotions' }),
    m(R, 'Webinar Team', 'events@saas.example', 'Join our webinar on AI', 'Reserve your seat for our free webinar next week. Unsubscribe here.', { bulk: true }),
    m(R, 'Maya Rao', 'maya@example.com', 'Lunch?', 'Shall we eat on Friday?'),
    m(R, 'Newsletter', 'editor@news.example', 'This week in tech', 'The final exam of a chess champion, and other stories from this week.', { group: false, bulk: true }),
    m(R, 'Store', 'orders@store.example', 'Your order has shipped', 'It is arriving on Friday.'),
    m(R, 'A friend', 'joaquin@example.com', 'Photos from the trip', 'I remember you had a meeting that day, here are the pictures anyway.'),
    m(R, 'Alumni', 'alumni@college.example', 'Happy Diwali from the alumni team', 'Wishes to you and your family.'),
    m(R, 'Old exam', 'exams@assess.example', 'Your online assessment', 'Your assessment was today at 9 AM.', { at: hours(30), unread: false }),
];

test('every mail in the inbox lands where a careful person would put it', () => {
    const wrong = INBOX.filter((mail) => (senseMail(mail, now).important ? I : R) !== mail.want).map((mail) => `${mail.want === I ? 'missed' : 'false alarm'}: ${mail.subject} (${senseMail(mail, now).score})`);
    assert.deepEqual(wrong, []);
});

test('it never calls a fun quiz an exam, or an advert anything', () => {
    assert.notEqual(senseMail(INBOX.find((x) => /Lights/.test(x.subject)), now).kind, 'exam');
    for (const mail of INBOX.filter((x) => x.bulk || x.tab === 'promotions')) {
        assert.equal(senseMail(mail, now).urgent, false, mail.subject);
    }
});

test('the point of a mail skips letterheads, greetings and group footers, and is the mail\'s own words', () => {
    const first = INBOX[0];
    assert.equal(mainPoint(first, now), 'Eligible students must register on the portal before 5 PM on 5 Nov.');
    assert.equal(mainPoint(INBOX[1], now), 'All eligible candidates must complete registration by 6 Nov 2026.');
    for (const mail of INBOX) {
        const point = mainPoint(mail, now);
        assert.doesNotMatch(point, /unsubscribe|You received this|Xy7!pq42|CAND-7781|^Dear|^\*/i, mail.subject);
        const body = mail.text.replace(/[*_]{1,3}/g, '').replace(/\s+/g, ' ');
        assert.ok(body.includes(point.replace(/…$/, '')), `not its own words: ${point}`);
    }
});

test('the brief counts important and regular, and never lifts an ordinary mail up to fill the silence', () => {
    const brief = mailBrief(INBOX, now);
    const important = INBOX.filter((x) => x.want === I && x.unread).length;
    const regular = INBOX.filter((x) => x.want === R && x.unread).length;
    assert.ok(brief.say.startsWith(`${important} important and ${regular} regular new today. First: `), brief.say);
    const quiet = mailBrief(INBOX.filter((x) => x.subject === 'Lunch?'), now);
    assert.equal(quiet.say, '1 regular new today, nothing that needs you. The latest is from Maya Rao: Lunch?');
    assert.equal(quiet.items.length, 0);
});

test('a name to say leaves out the group it came through', () => {
    const brief = mailBrief([INBOX[1]], now);
    assert.match(brief.say, /from CGC Office\.$/);
    assert.doesNotMatch(brief.say, /IMP:|via/);
});

test('what the person taught about a sender wins, both ways', () => {
    const lunch = INBOX.find((x) => x.subject === 'Lunch?');
    assert.equal(senseMail(lunch, now, 1).important, true);
    assert.equal(senseMail(INBOX[0], now, -1).important, false);
    assert.equal(senseMail(INBOX[0], now, -1).urgent, false);
});
