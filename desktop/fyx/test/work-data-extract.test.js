'use strict';

// Pulling emails, Indian phone numbers, links, dates and money out of copied text; cleaning copied text; contacts to
// .vcf. True positives must be found in their clean form, and look-alikes (Aadhaar, dates, PIN codes, order IDs,
// "meet me at office dot com") must NOT be taken.

const test = require('node:test');
const assert = require('node:assert/strict');
const { findEmails, findPhones, findLinks, findDates, findMoney, extractAll } = require('../lib/work/data/extract');
const { clean, describe } = require('../lib/work/data/clean');
const { contactsFrom, toVcf, readVcf, fold } = require('../lib/work/data/vcard');

const tallies = new Map();
function check(condition, label, fn) {
    const t = tallies.get(condition) || { pass: 0, total: 0, failed: [] };
    t.total++;
    try {
        fn();
        t.pass++;
    } catch (error) {
        t.failed.push(`${label}: ${error.message.split('\n')[0]}`);
    }
    tallies.set(condition, t);
}
function settle(condition) {
    const t = tallies.get(condition);
    assert.deepEqual(t.failed, [], `${condition}: ${t.failed.join(' | ')}`);
}
const shown = (items) => items.map((i) => i.display);

test('Emails: plain, obfuscated, de-duplicated, and not invented', () => {
    const C = 'Emails';
    const cases = [
        ['Mail rahul.sharma@gmail.com or RAHUL.SHARMA@GMAIL.COM.', ['rahul.sharma@gmail.com']],
        ['mailto:hr@acme.co.in?subject=Job', ['hr@acme.co.in']],
        ['priya [at] iitb [dot] ac [dot] in', ['priya@iitb.ac.in']],
        ['amit(at)yahoo(dot)com', ['amit@yahoo.com']],
        ['write to neha at gmail dot com. Thanks', ['neha@gmail.com']],
        ['sales{at}shop{dot}in', ['sales@shop.in']],
        ['Meet me at office dot com tomorrow', []],
        ['We are at home dot in the evening', []],
        ['<a href="x">info@startup.io</a>, support@startup.io; info@startup.io', ['info@startup.io', 'support@startup.io']],
        ['first.last+jobs@sub.domain.org,', ['first.last+jobs@sub.domain.org']],
        ['not an email: rahul@localhost or @handle or a@b', []],
    ];
    for (const [text, want] of cases) {
        check(C, text, () => assert.deepEqual(shown(findEmails(text)), want));
    }
    settle(C);
});

test('Phone numbers: Indian mobiles, STD landlines, toll-free, E.164; look-alikes left out', () => {
    const C = 'Phone numbers (true)';
    const yes = [
        ['+91 98765 43210', '+919876543210'],
        ['+91-98765-43210', '+919876543210'],
        ['+919876543210', '+919876543210'],
        ['(+91) 98765 43210', '+919876543210'],
        ['098765 43210', '+919876543210'],
        ['9876543210', '+919876543210'],
        ['98765-43210', '+919876543210'],
        ['919876543210', '+919876543210'],
        ['0091 98765 43210', '+919876543210'],
        ['Mob:-9876543210', '+919876543210'],
        ['Ph.98765 43210', '+919876543210'],
        ['011-2345 6789', '+911123456789'],
        ['(0484) 2345678', '+914842345678'],
        ['0120-4567890', '+911204567890'],
        ['+91 22 2345 6789', '+912223456789'],
        ['1800-123-4567', '18001234567'],
        ['+1 (415) 555-2671', '+14155552671'],
        ['+44 20 7946 0958', '+442079460958'],
        ['+971 50 123 4567', '+971501234567'],
    ];
    for (const [text, want] of yes) {
        check(C, text, () => assert.deepEqual(findPhones(`Call ${text} today`).map((p) => p.value), [want]));
    }
    check(C, 'two numbers with only a space between', () => assert.deepEqual(findPhones('98765 43210 91234 56789').map((p) => p.value), ['+919876543210', '+919123456789']));
    check(C, 'same number written 3 ways → once', () => assert.equal(findPhones('9876543210, +91 98765 43210 / 098765-43210').length, 1));
    check(C, 'display form', () => assert.deepEqual(shown(findPhones('9876543210 and 011-23456789')), ['+91 98765 43210', '+91 11 23456789']));
    settle(C);

    const N = 'Phone look-alikes (must not match)';
    const no = [
        'Aadhaar 1234 5678 9012',
        'Aadhaar 9876 5432 1012',
        'on 09-12-2026',
        'on 2026-12-09',
        'PIN 411001',
        'Order INV-9876543210',
        'ID #9876543210',
        'ref9876543210x',
        'Card 4111 1111 1111 1111',
        'Amount 1,23,456.00',
        'IP 192.168.10.254',
        'years 2019-2023',
        'version 10.0.26300',
        'https://site.com/p/9876543210',
        'rahul9876543210@gmail.com',
        'time 10:30-11:30',
        '12345',
    ];
    for (const text of no) {
        check(N, text, () => assert.deepEqual(shown(extractAll(text, ['phones']).phones), []));
    }
    settle(N);
});

test('Links, dates and money', () => {
    const C = 'Links';
    const links = [
        ['See https://acme.co.in/careers. Apply soon', ['https://acme.co.in/careers']],
        ['(read https://en.wikipedia.org/wiki/Pune_(city)) ok', ['https://en.wikipedia.org/wiki/Pune_(city)']],
        ['www.example.com, http://www.example.com/ and example.com', ['www.example.com']],
        ['mail hr@acme.co.in only', []],
        ['site: shop.example.in/offers?x=1&y=2!', ['shop.example.in/offers?x=1&y=2']],
        ['**https://x.io/a**', ['https://x.io/a']],
        ['version 1.2.in and Node.js', []],
    ];
    for (const [text, want] of links) {
        check(C, text, () => assert.deepEqual(shown(findLinks(text)), want));
    }
    settle(C);

    const D = 'Dates';
    const dates = [
        ['09/12/2026', '2026-12-09'],
        ['9-12-26', '2026-12-09'],
        ['2026-12-09', '2026-12-09'],
        ['9th December 2026', '2026-12-09'],
        ['Dec 9, 2026', '2026-12-09'],
        ['09-Dec-26', '2026-12-09'],
        ['12/25/2026', '2026-12-25'],
        ['31.01.2027', '2027-01-31'],
        ['Sept 3 2026', '2026-09-03'],
    ];
    for (const [text, want] of dates) {
        check(D, text, () => assert.deepEqual(shown(findDates(`on ${text}.`, 2026)), [want]));
    }
    check(D, 'impossible date left out', () => assert.deepEqual(findDates('31/02/2026 and 2026-13-01'), []));
    check(D, 'mixed separators left out', () => assert.deepEqual(findDates('09-12/2026'), []));
    settle(D);

    const M = 'Money';
    const money = [
        ['₹1,23,456.00', 'INR', 123456],
        ['Rs. 500', 'INR', 500],
        ['Rs 2,50,000', 'INR', 250000],
        ['INR 2,500.50', 'INR', 2500.5],
        ['1,500/-', 'INR', 1500],
        ['500 rupees', 'INR', 500],
        ['₹5 lakh', 'INR', 500000],
        ['₹2.5 Cr', 'INR', 25000000],
        ['$1,234.56', 'USD', 1234.56],
        ['USD 50', 'USD', 50],
        ['€20', 'EUR', 20],
        ['£15.5', 'GBP', 15.5],
    ];
    for (const [text, cur, amount] of money) {
        check(M, text, () => {
            const m = findMoney(`costs ${text} only`);
            assert.equal(m.length, 1);
            assert.equal(m[0].currency, cur);
            assert.equal(m[0].amount, amount);
        });
    }
    check(M, 'Indian display', () => assert.equal(findMoney('₹1,23,456.50')[0].display, '₹1,23,456.50'));
    check(M, 'bad grouping is not money', () => assert.deepEqual(findMoney('Rs 1,2,3'), []));
    check(M, 'plain numbers are not money', () => assert.deepEqual(findMoney('room 404, 1,500 people'), []));
    settle(M);
});

test('Clean up copied text', () => {
    const C = 'Text clean-up';
    const run = (s, o) => clean(s, o).text;
    check(C, 'extra spaces and space before punctuation', () => assert.equal(run('Hello   world ,  how  are you ?'), 'Hello world, how are you?'));
    check(C, 'non-breaking and thin spaces', () => assert.equal(run('Total ₹ 500'), 'Total ₹ 500'));
    check(C, 'curly quotes', () => assert.equal(run('“Hello,” she said. It’s ‘fine’.'), '"Hello," she said. It\'s \'fine\'.'));
    check(C, 'zero-width characters', () => assert.equal(run('pass​word﻿ and e­mail'), 'password and email'));
    check(C, 'zero-width joiner kept in Hindi and emoji', () => {
        const s = 'क्‍ष and 👩‍💻';
        assert.equal(run(s), s);
    });
    check(C, 'Word / PDF bullets', () => assert.equal(run('• one\n two\n▪ three\no\tfour'), '- one\n- two\n- three\n- four'));
    check(C, 'bullets dropped when asked', () => assert.equal(run('• one\n• two', { bullets: 'drop' }), 'one\ntwo'));
    check(C, 'markdown made plain', () => assert.equal(run('## Plan\n**Bold** and _it_ and `code` and [link](https://x.com)\n> quoted\n---\n* item'), 'Plan\nBold and it and code and link\nquoted\n\n- item'));
    check(C, 'broken hyphenation', () => assert.equal(run('This is impor-\ntant infor-\nmation, well-\nknown.'), 'This is important information, well-known.'));
    const pdf = [
        'The quarterly report shows that revenue from the southern region grew',
        'steadily through the year, while costs in the northern offices stayed',
        'flat because of the new procurement rules introduced in April.',
        '',
        'Rahul Sharma',
        '12 MG Road',
        'Pune 411001',
    ].join('\n');
    check(C, 'PDF-wrapped lines joined, an address kept', () =>
        assert.equal(
            run(pdf),
            'The quarterly report shows that revenue from the southern region grew steadily through the year, while costs in the northern offices stayed flat because of the new procurement rules introduced in April.\n\nRahul Sharma\n12 MG Road\nPune 411001',
        ),
    );
    check(C, 'line breaks kept when asked', () => assert.equal(run(pdf, { joinLines: false }).split('\n').length, 7));
    check(C, 'blank lines squeezed, ends trimmed', () => assert.equal(run('\n\n\nA\n\n\n\nB\n\n'), 'A\n\nB'));
    check(C, 'CRLF', () => assert.equal(run('a  b\r\nc'), 'a b\nc'));
    check(C, 'already clean says so', () => assert.equal(clean('Already fine.\nTwo lines.').changed, false));
    check(C, 'summary line', () => assert.match(describe(clean('a  b “c”').changes), /extra spaces.*curly quotes/));
    check(C, 'numbered list kept', () => assert.equal(run('1. First step is to open the application and sign in with the account you made\n2. Then pick the file'), '1. First step is to open the application and sign in with the account you made\n2. Then pick the file'));
    settle(C);
});

test('Contacts (.vcf) from copied blocks', () => {
    const C = 'Contacts to vCard';
    const blocks = [
        'Rahul Sharma',
        'Senior Manager, Talent',
        'Acme Technologies Pvt Ltd',
        'Mob: +91 98765 43210 | Off: 020-2612 3456',
        'rahul.sharma@acme.co.in',
        '',
        'Dr. Priya Iyer',
        'priya [at] apollo [dot] com',
        '098401 23456',
        '',
        'Office closed on Sundays',
        '',
        'Name: Mohd. Irfan Khan',
        'Company: Khan Traders',
        'Mobile: 9123456789',
        'Address: Shop 4, Main Road, Lucknow 226001',
    ].join('\n');
    const { contacts, skipped } = contactsFrom(blocks);
    check(C, 'three contacts, a note block left out', () => {
        assert.equal(contacts.length, 3);
        assert.deepEqual(skipped, ['Office closed on Sundays']);
    });
    check(C, 'name, title, company', () => {
        assert.equal(contacts[0].name, 'Rahul Sharma');
        assert.equal(contacts[0].title, 'Senior Manager, Talent');
        assert.equal(contacts[0].org, 'Acme Technologies Pvt Ltd');
    });
    check(C, 'mobile and office numbers', () => assert.deepEqual(contacts[0].phones.map((p) => p.value), ['+919876543210', '+912026123456']));
    check(C, 'obfuscated email and honorific', () => {
        assert.equal(contacts[1].name, 'Dr. Priya Iyer');
        assert.deepEqual(contacts[1].emails.map((e) => e.display), ['priya@apollo.com']);
    });
    check(C, 'Key: value block', () => {
        assert.equal(contacts[2].name, 'Mohd. Irfan Khan');
        assert.equal(contacts[2].org, 'Khan Traders');
        assert.match(contacts[2].address, /Lucknow 226001/);
    });
    const vcf = toVcf(contacts);
    check(C, 'vCard 3.0 with CRLF', () => {
        assert.match(vcf, /^BEGIN:VCARD\r\nVERSION:3\.0\r\n/);
        assert.equal(vcf.split('BEGIN:VCARD').length - 1, 3);
        assert.ok(!/[^\r]\n/.test(vcf));
    });
    check(C, 'structured name and types', () => {
        assert.match(vcf, /\r\nN:Sharma;Rahul;;;\r\n/);
        assert.match(vcf, /\r\nN:Iyer;Priya;;Dr\.;\r\n/);
        assert.match(vcf, /TEL;TYPE=CELL:\+919876543210/);
        assert.match(vcf, /TEL;TYPE=WORK:\+912026123456/);
        assert.match(vcf, /TITLE:Senior Manager\\, Talent/);
    });
    check(C, 'reads back', () => {
        const cards = readVcf(vcf);
        assert.deepEqual(cards.map((c) => c.fn), ['Rahul Sharma', 'Dr. Priya Iyer', 'Mohd. Irfan Khan']);
        assert.deepEqual(cards[2].tel, ['+919123456789']);
    });
    check(C, 'one contact a line', () => {
        const r = contactsFrom('Rahul Sharma - 98765 43210\nPriya Iyer: priya@x.com, 91234 56789\nअमित कुमार 99887 76655');
        assert.deepEqual(r.contacts.map((c) => c.name), ['Rahul Sharma', 'Priya Iyer', 'अमित कुमार']);
    });
    check(C, 'a copied table of contacts', () => {
        const r = contactsFrom('Full name\tMobile no.\tE-mail ID\r\nSneha Rao\t98450 12345\tsneha@x.in\r\nKaran Mehta\t\tkaran@y.com\r\nNo Contact\t\t\r\n');
        assert.deepEqual(r.contacts.map((c) => c.name), ['Sneha Rao', 'Karan Mehta']);
        assert.equal(r.skipped.length, 1);
    });
    check(C, 'name guessed from the email when missing', () => {
        const r = contactsFrom('neha.verma92@gmail.com\n98765 11111');
        assert.equal(r.contacts[0].name, 'Neha Verma');
        assert.equal(r.contacts[0].guessedName, true);
    });
    check(C, 'non-ASCII marked UTF-8, long lines folded within a character', () => {
        const v = toVcf([{ name: 'प्रिया शर्मा', org: 'बहुत लंबा संगठन नाम जो पचहत्तर बाइट से ज़्यादा है ताकि मोड़ना पड़े', title: '', phones: [], emails: [], urls: [], address: '', note: '' }]);
        assert.match(v, /FN;CHARSET=UTF-8:प्रिया शर्मा/);
        for (const line of v.split('\r\n')) {
            assert.ok(Buffer.byteLength(line, 'utf8') <= 75, line);
        }
        assert.equal(readVcf(v)[0].org, 'बहुत लंबा संगठन नाम जो पचहत्तर बाइट से ज़्यादा है ताकि मोड़ना पड़े');
        assert.equal(fold('short'), 'short');
    });
    check(C, 'escapes ; , \\ and newlines', () => {
        const v = toVcf([{ name: 'A; B', org: 'X, Y\\Z', title: '', phones: [], emails: [], urls: [], address: 'L1\nL2', note: '' }]);
        assert.match(v, /ORG:X\\, Y\\\\Z/);
        assert.match(v, /ADR;TYPE=WORK:;;L1\\nL2;;;;/);
    });
    settle(C);
});

test('tally (extract, clean, contacts)', (t) => {
    for (const [c, v] of tallies) {
        t.diagnostic(`${c}: ${v.pass}/${v.total}`);
    }
});
