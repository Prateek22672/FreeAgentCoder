'use strict';

// Spreadsheet work on realistic lists (lib/work/data/ops.js, fuzzy.js): name matching (true matches, near-misses that
// must only ever be "maybe", true non-matches), merging lists with different headings, removing duplicates written
// differently, comparing an applicants list with a hand-typed shortlist, missing entries, sorting, totals.

const test = require('node:test');
const assert = require('node:assert/strict');
const { nameScore, SAME, MAYBE } = require('../lib/work/data/fuzzy');
const { parseCsv } = require('../lib/work/data/csv');
const { toTable } = require('../lib/work/data/table');
const { mergeTables, dedupe, compareTables, findMissing, sortTable, summarize, parseNumber } = require('../lib/work/data/ops');
const { canonicalField } = require('../lib/work/data/headers');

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
const table = (name, csv) => ({ name, ...toTable(parseCsv(csv).rows) });

// An applicants list exported from Excel (BOM, CRLF, quoted Indian amounts, a Hindi name and city).
const APPLICANTS = table(
    'Applicants.csv',
    '﻿Name,E-mail ID,Mobile No.,City,Experience (yrs),Expected CTC\r\n' +
        'Rahul Sharma,rahul.sharma@gmail.com,98765 43210,Pune,3,"6,50,000"\r\n' +
        'Priya Singh,priya.singh@yahoo.com,+91 91234 56789,Delhi,5,"9,00,000"\r\n' +
        'Mohd. Irfan Khan,irfan.k@outlook.com,099887 76655,Lucknow,2,"4,80,000"\r\n' +
        'Shaikh Abdul Rahman,,9812345678,Mumbai,7,"14,00,000"\r\n' +
        'R K Verma,rk.verma@gmail.com,,Indore,10,"20,00,000"\r\n' +
        'अमित कुमार,amit.k@rediffmail.com,9001122334,पटना,1,"3,00,000"\r\n' +
        'Deepak Chaudhary,deepak.c@gmail.com,9876501234,Jaipur,4,"7,20,000"\r\n' +
        'Sanjay Patel,sanjay.patel@gmail.com,9811122233,Ahmedabad,6,"11,00,000"\r\n' +
        'Sanjay Patil,sanjay.patil@gmail.com,9822233344,Nagpur,6,"10,50,000"\r\n' +
        'Sneha Iyer,sneha.iyer@gmail.com,9845012345,Chennai,3,"6,00,000"\r\n' +
        'Rohit Sharma,rohit.s@gmail.com,9876598765,Mumbai,5,"9,50,000"\r\n' +
        'Amit Kumar,amitkumar@gmail.com,9123123123,Patna,2,"4,00,000"\r\n' +
        'Pooja Reddy,pooja.reddy@gmail.com,9848012345,Hyderabad,3,"6,20,000"\r\n' +
        'Vikram Singh Rathore,vikram.r@gmail.com,9414012345,Jodhpur,8,"15,00,000"\r\n' +
        'Anjali Mehta,anjali.m@gmail.com,9824012345,Surat,2,"5,00,000"\r\n' +
        'Neha Gupta,neha.gupta@gmail.com,9910012345,Noida,4,"8,00,000"\r\n' +
        'Priya Sinha,priya.sinha@gmail.com,9431012345,Ranchi,3,"6,00,000"\r\n',
);
// A shortlist typed by hand: other headings, names written differently, mostly no emails.
const SHORTLIST = table(
    'Shortlist.xlsx',
    'Candidate name,Mail id,Contact no.,Location\n' +
        'rahul  sharma,,9876543210,Pune\n' +
        'Singh Priya,,,Delhi\n' +
        'Mohammed Irfan Khan,,,Lucknow\n' +
        'Sk Abdul Rahman,,,Mumbai\n' +
        'R.K. Verma,,,Indore\n' +
        'अमित  कुमार,,,पटना\n' +
        'Deepak Choudhary,,,Jaipur\n' +
        'Sanjay Patel,,,Ahmedabad\n' +
        'Sneha I.,SNEHA.IYER@GMAIL.COM,9845099999,Chennai\n' +
        'Sumit Kumar,,,Patna\n' +
        'Puja Reddy,,,Hyderabad\n' +
        'Vikram Rathore,,,Jodhpur\n' +
        'A. Mehta,,,Surat\n' +
        'Neha Gupte,,,Noida\n' +
        'Karan Malhotra,karan.m@gmail.com,,Gurgaon\n',
);

test('Names: the same person written differently, near-misses, and different people', () => {
    const SAMEC = 'Names: same person (must match)';
    for (const [a, b] of [
        ['Rahul Sharma', 'rahul  sharma'], ['Priya Singh', 'Singh Priya'], ['Mohd. Irfan Khan', 'Mohammed Irfan Khan'], ['Md Asif', 'Mohammad Asif'],
        ['Shaikh Abdul Rahman', 'Sk Abdul Rahman'], ['R K Verma', 'R.K. Verma'], ['A. P. J. Abdul Kalam', 'APJ Abdul Kalam'], ['अमित कुमार', 'अमित  कुमार'],
        ['Deepak Chaudhary', 'Deepak Choudhary'], ['Abdul Rahman', 'Abdulrahman'], ['Dr. Neha Agarwal', 'Neha Aggarwal'], ['Ramesh Kr. Yadav', 'Ramesh Kumar Yadav'],
        ['Syed Ali', 'Sayed Ali'], ['José Fernandes', 'Jose Fernandes'],
    ]) {
        check(SAMEC, `${a} = ${b}`, () => assert.ok(nameScore(a, b).score >= SAME, `${nameScore(a, b).score}`));
    }
    settle(SAMEC);
    const MAYBEC = 'Names: near-misses (maybe, never matched)';
    for (const [a, b] of [
        ['Pooja Reddy', 'Puja Reddy'], ['Vikram Singh Rathore', 'Vikram Rathore'], ['Anjali Mehta', 'A. Mehta'], ['Neha Gupta', 'Neha Gupte'],
        ['Priyanka Chopra', 'Priyanaka Chopra'], ['Sanjay Patel', 'Sanjay Patil'], ['Ritu Jain', 'Ritu Jain Agarwal'], ['Shweta Nair', 'Sweta Nair'],
    ]) {
        check(MAYBEC, `${a} ~ ${b}`, () => {
            const s = nameScore(a, b).score;
            assert.ok(s >= MAYBE && s < SAME, `${s}`);
        });
    }
    settle(MAYBEC);
    const NO = 'Names: different people (never matched)';
    for (const [a, b] of [
        ['Amit Kumar', 'Sumit Kumar'], ['Rahul Sharma', 'Rohit Sharma'], ['Ravi Kumar', 'Ravi Kiran'], ['Anil Mehta', 'Sunil Mehta'], ['Rakesh Gupta', 'Mukesh Gupta'],
        ['Kavya Nair', 'Kavya Rao'], ['S. Ramesh', 'Suresh R'], ['Priya Singh', 'Priya Sinha'], ['Arjun Reddy', 'Arjun Kapoor'], ['Mohd Irfan', 'Mohd Imran'],
    ]) {
        check(NO, `${a} ≠ ${b}`, () => assert.ok(nameScore(a, b).score < SAME, `${nameScore(a, b).score}`));
    }
    settle(NO);
});

test('Headings matched by meaning', () => {
    const C = 'Header synonyms';
    const cases = [
        ['Name', 'name'], ['Full name', 'name'], ['Candidate Name', 'name'], ['Name of the Candidate', 'name'], ['नाम', 'name'],
        ['Email', 'email'], ['E-mail ID', 'email'], ['Mail id', 'email'], ['Email Address ', 'email'], ['Official E-mail', 'email'],
        ['Phone', 'phone'], ['Mobile No.', 'phone'], ['Contact no.', 'phone'], ['WhatsApp Number', 'phone'], ['Mob. No', 'phone'],
        ['Location', 'city'], ['Company Name', 'company'], ['First Name', 'first_name'], ['Surname', 'last_name'],
        ["Father's Name", null], ['Remarks', 'notes'],
    ];
    for (const [h, want] of cases) {
        check(C, h, () => assert.equal(canonicalField(h), want));
    }
    settle(C);
});

test('Merge: two lists with different headings, and First + Last names', () => {
    const C = 'Merge';
    const merged = mergeTables([APPLICANTS, SHORTLIST]);
    check(C, 'columns lined up, source added', () => assert.deepEqual(merged.columns, ['Name', 'E-mail ID', 'Mobile No.', 'City', 'Experience (yrs)', 'Expected CTC', 'Source']));
    check(C, 'all rows', () => assert.equal(merged.rows.length, 32));
    check(C, 'shortlist row under the right columns', () => assert.deepEqual(merged.rows[25], ['Sneha I.', 'SNEHA.IYER@GMAIL.COM', '9845099999', 'Chennai', '', '', 'Shortlist.xlsx']));
    check(C, 'what was lined up is said', () => assert.deepEqual(merged.mapping.map((m) => `${m.from}>${m.to}`), ['Candidate name>Name', 'Mail id>E-mail ID', 'Contact no.>Mobile No.', 'Location>City']));
    check(C, 'First + Last fill Name', () => {
        const third = table('Walkins.csv', 'First Name,Last Name,Email,Skills\nKaran,Malhotra,karan.m@gmail.com,Java\nAisha,,aisha@x.in,SQL\n');
        const m = mergeTables([APPLICANTS, third]);
        const karan = m.rows.find((r) => r[1] === 'karan.m@gmail.com');
        assert.equal(karan[0], 'Karan Malhotra');
        assert.ok(m.columns.includes('Skills'));
        assert.equal(m.rows.find((r) => r[1] === 'aisha@x.in')[0], 'Aisha');
    });
    settle(C);
});

const MESSY = table(
    'Leads.csv',
    'Name,Email,Phone,City\n' +
        'Rahul Sharma,rahul@x.com,98765 43210,Pune\n' +
        'rahul  sharma ,RAHUL@X.COM,+91 98765 43210,pune\n' +
        'Priya Singh,priya@y.in,9123456789,Delhi\n' +
        'Priya Singh,,09123456789,Delhi\n' +
        'Mohd Irfan,irfan@z.com,,Lucknow\n' +
        'Mohammed Irfan,irfan@z.com,9988776655,Lucknow\n' +
        'Rahul Sharma,rahul.s2@x.com,9000000001,Delhi\n' +
        'Neha Gupta,neha@x.com,9811111111,Noida\n' +
        'Neha Gupte,neha.g@x.com,9822222222,Noida\n' +
        'अमित कुमार,amit@x.com,9001122334,पटना\n' +
        'अमित कुमार,amit@x.com,9001122334,पटना\n' +
        ',,,\n' +
        'Kavya Rao,,,Mysuru\n' +
        'kavya rao,,,mysuru\n',
);

test('Duplicates: exact, by email or phone written differently, by name; near names kept as maybe', () => {
    const C = 'Remove duplicates';
    const r = dedupe(MESSY);
    const reasons = r.dropped.map((d) => `${d.row}:${d.why}`);
    check(C, 'blank row already gone', () => assert.equal(MESSY.rows.length, 13));
    check(C, 'five dropped', () => assert.equal(r.dropped.length, 5, reasons.join(', ')));
    check(C, 'case, spaces and +91 make no difference', () => assert.ok(reasons.includes('1:the same row again')));
    check(C, 'same phone written differently', () => assert.ok(reasons.includes('3:same Phone')));
    check(C, 'same email, Mohd = Mohammed', () => assert.ok(reasons.includes('5:same Email')));
    check(C, 'Hindi duplicate', () => assert.ok(reasons.includes('10:the same row again')));
    check(C, 'name-only list: same name and city', () => assert.ok(reasons.some((x) => x.startsWith('12:'))));
    check(C, 'blank filled from the duplicate', () => {
        assert.equal(r.filled, 1);
        assert.equal(r.rows.find((row) => row[1] === 'irfan@z.com')[2], '9988776655');
    });
    check(C, 'same name, different email: kept, listed as maybe', () => {
        assert.ok(r.rows.some((row) => row[1] === 'rahul.s2@x.com'));
        assert.ok(r.maybe.some((m) => m.a === 0 && m.b === 6 && /other details differ/.test(m.why)));
    });
    check(C, 'near name kept, listed as maybe', () => assert.ok(r.maybe.some((m) => m.a === 7 && m.b === 8)));
    check(C, 'first of each group kept, order kept', () => assert.deepEqual(r.rows.map((row) => row[0]), ['Rahul Sharma', 'Priya Singh', 'Mohd Irfan', 'Rahul Sharma', 'Neha Gupta', 'Neha Gupte', 'अमित कुमार', 'Kavya Rao']));
    check(C, 'by name when the person says so', () => {
        const byName = dedupe(MESSY, { keys: ['name'] });
        assert.ok(byName.dropped.some((d) => d.row === 6));
        assert.ok(!byName.dropped.some((d) => d.row === 8)); // Gupte is still only a maybe
    });
    check(C, 'by a column named in other words', () => assert.deepEqual(dedupe(MESSY, { keys: ['mobile'] }).keys, ['Phone']));
    settle(C);
});

test('Compare: an applicants list with a hand-typed shortlist', () => {
    const C = 'Compare two lists';
    const r = compareTables(APPLICANTS, SHORTLIST);
    const nameA = (i) => APPLICANTS.rows[i][0];
    const nameB = (j) => SHORTLIST.rows[j][0];
    check(C, 'nine matched', () => assert.equal(r.matched.length, 9, r.matched.map((m) => `${nameA(m.a)}=${nameB(m.b)}`).join(', ')));
    check(C, 'matched by phone first (Rahul), then email (Sneha), then names', () => {
        assert.deepEqual(r.matchedBy, ['E-mail ID', 'Mobile No.', 'Name']);
        assert.equal(r.matched.find((m) => m.a === 0).by, 'Mobile No.');
        assert.equal(r.matched.find((m) => m.a === 9).by, 'E-mail ID');
    });
    check(C, 'the variants matched', () => {
        const pairs = r.matched.map((m) => `${nameA(m.a)}=${nameB(m.b)}`);
        for (const p of ['Priya Singh=Singh Priya', 'Mohd. Irfan Khan=Mohammed Irfan Khan', 'Shaikh Abdul Rahman=Sk Abdul Rahman', 'R K Verma=R.K. Verma', 'अमित कुमार=अमित कुमार', 'Deepak Chaudhary=Deepak Choudhary', 'Sanjay Patel=Sanjay Patel']) {
            assert.ok(pairs.includes(p), p);
        }
    });
    check(C, 'true non-matches never matched', () => {
        const pairs = r.matched.map((m) => `${nameA(m.a)}=${nameB(m.b)}`);
        for (const bad of ['Amit Kumar=Sumit Kumar', 'Priya Sinha=Singh Priya', 'Sanjay Patil=Sanjay Patel', 'Rohit Sharma=rahul sharma', 'Pooja Reddy=Puja Reddy', 'Neha Gupta=Neha Gupte']) {
            assert.ok(!pairs.includes(bad), bad);
        }
    });
    check(C, 'missing from the shortlist', () =>
        assert.deepEqual(r.onlyA.map(nameA), ['Sanjay Patil', 'Rohit Sharma', 'Amit Kumar', 'Pooja Reddy', 'Vikram Singh Rathore', 'Anjali Mehta', 'Neha Gupta', 'Priya Sinha']),
    );
    check(C, 'in the shortlist only', () => assert.deepEqual(r.onlyB.map(nameB), ['Sumit Kumar', 'Puja Reddy', 'Vikram Rathore', 'A. Mehta', 'Neha Gupte', 'Karan Malhotra']));
    check(C, 'maybe pairs listed, Amit/Sumit not among them', () => {
        const pairs = r.maybe.map((m) => `${nameA(m.a)}~${nameB(m.b)}`).sort();
        assert.deepEqual(pairs, ['Anjali Mehta~A. Mehta', 'Neha Gupta~Neha Gupte', 'Pooja Reddy~Puja Reddy', 'Vikram Singh Rathore~Vikram Rathore']);
    });
    check(C, 'details that differ (blanks are not differences)', () =>
        assert.deepEqual(r.differ.map((d) => `${nameA(d.a)}:${d.column}`), ['Sneha Iyer:Name', 'Sneha Iyer:Mobile No.']),
    );
    check(C, 'the other way round', () => {
        const back = compareTables(SHORTLIST, APPLICANTS);
        assert.equal(back.onlyA.length, 6);
        assert.equal(back.onlyB.length, 8);
    });
    check(C, 'match by a chosen column', () => {
        const byCity = compareTables(APPLICANTS, SHORTLIST, { key: 'city' });
        assert.ok(byCity.matched.length >= 13);
        assert.deepEqual(byCity.matchedBy, ['City']);
    });
    check(C, 'same name, different email: maybe, not a match', () => {
        const x = table('A.csv', 'Name,Email\nRahul Sharma,rahul1@x.com\n');
        const y = table('B.csv', 'Name,Email\nRahul Sharma,rahul2@x.com\n');
        const c = compareTables(x, y);
        assert.equal(c.matched.length, 0);
        assert.equal(c.maybe.length, 1);
        assert.match(c.maybe[0].why, /emails differ/);
    });
    settle(C);
});

test('Missing entries, sorting, totals', () => {
    const C = 'Missing entries';
    const m = findMissing(APPLICANTS);
    check(C, 'default: name, email, phone', () => assert.deepEqual(m.required, ['Name', 'E-mail ID', 'Mobile No.']));
    check(C, 'two rows found', () => assert.deepEqual(m.problems.map((p) => `${p.row}:${p.issues.map((x) => `${x.column} ${x.what}`).join(';')}`), ['3:E-mail ID empty', '4:Mobile No. empty']));
    const odd = table('Odd.csv', 'Name,Email,Phone,City\nA,NA,9876543210,Pune\nB,b@x,-,\nC,c@x.com,12345,Agra\nD,d@x.com,98765 43210,N/A\n');
    const r = findMissing(odd);
    check(C, 'placeholders and invalid values', () =>
        assert.deepEqual(r.problems.map((p) => p.issues.map((x) => `${x.column} ${x.what}`).join(';')), ['Email says "NA"', 'Email not a valid email;Phone says "-"', 'Phone not a valid phone number']),
    );
    check(C, 'a column the person names', () => assert.deepEqual(findMissing(odd, { required: ['city'] }).problems.map((p) => p.row), [1, 3]));
    settle(C);

    const S = 'Sort';
    check(S, 'Indian amounts high to low', () => {
        const s = sortTable(APPLICANTS, { by: [{ column: 'expected ctc', desc: true }] });
        assert.equal(s.keys[0].kind, 'number');
        assert.deepEqual(s.rows.slice(0, 3).map((r) => r[0]), ['R K Verma', 'Vikram Singh Rathore', 'Shaikh Abdul Rahman']);
    });
    check(S, 'two keys: experience then name', () => {
        const s = sortTable(APPLICANTS, { by: [{ column: 'experience' }, { column: 'name' }] });
        assert.deepEqual(s.rows.slice(0, 4).map((r) => r[0]), ['अमित कुमार', 'Amit Kumar', 'Anjali Mehta', 'Mohd. Irfan Khan']);
    });
    check(S, 'text A to Z, case-insensitive, numbers inside understood', () => {
        const t = table('T.csv', 'Item\nfile10\nFile2\napple\nBanana\n');
        assert.deepEqual(sortTable(t, { by: [{ column: 'item' }] }).rows.map((r) => r[0]), ['apple', 'Banana', 'File2', 'file10']);
    });
    check(S, 'dates day-first, blanks last', () => {
        const t = table('D.csv', 'Event,Date\nB,03/02/2026\nA,25/12/2025\nC,\nD,2026-01-15\n');
        assert.deepEqual(sortTable(t, { by: [{ column: 'date' }] }).rows.map((r) => r[0]), ['A', 'D', 'B', 'C']);
    });
    check(S, 'blanks last even high to low', () => {
        const t = table('M.csv', 'Name,Marks\nA,50\nB,\nC,90\nD,NA\n');
        assert.deepEqual(sortTable(t, { by: [{ column: 'marks', desc: true }] }).rows.map((r) => r[0]), ['C', 'A', 'B', 'D']);
    });
    check(S, 'an unknown column changes nothing', () => assert.equal(sortTable(APPLICANTS, { by: [{ column: 'salary grade' }] }).keys.length, 0));
    settle(S);

    const T = 'Totals and group-by';
    const fees = table('Fees.csv', 'Name,City,Fees,Roll No\nA,Pune,"12,000",101\nB,Delhi,15000,102\nC,pune,"₹3,000",103\nD,,Rs. 500,104\nE,Delhi,(200),105\n');
    check(T, 'numbers in every shape', () => assert.deepEqual(['12,000', '₹3,000', 'Rs. 500', '(200)', '1,23,456.50', '1.5 lakh', '12%', 'abc', '9876 543'].map(parseNumber), [12000, 3000, 500, -200, 123456.5, 150000, 12, NaN, NaN]));
    check(T, 'grouped, case-insensitive, blank group, total row', () => {
        const s = summarize(fees, { groupBy: 'city' });
        assert.deepEqual(s.columns, ['City', 'Count', 'Total Fees']);
        assert.deepEqual(s.rows, [['Pune', 2, 15000], ['Delhi', 2, 14800], ['(blank)', 1, 500], ['Total', 5, 30300]]);
    });
    check(T, 'roll numbers are not added up', () => assert.deepEqual(summarize(fees, {}).rows.map((r) => r[0]), ['Fees']));
    check(T, 'overall totals', () => assert.deepEqual(summarize(fees, {}).rows[0], ['Fees', 5, 30300, 6060, -200, 15000]));
    check(T, 'with averages', () => assert.deepEqual(summarize(fees, { groupBy: 'city', average: true }).rows[0], ['Pune', 2, 15000, 7500]));
    check(T, 'count only', () => assert.deepEqual(summarize(APPLICANTS, { groupBy: 'city', values: ['city'] }).rows[0].slice(0, 2), ['Mumbai', 2]));
    check(T, 'unknown group column said plainly', () => assert.match(summarize(fees, { groupBy: 'state' }).error, /no "state" column/));
    settle(T);
});

test('tally (sheets)', (t) => {
    for (const [c, v] of tallies) {
        t.diagnostic(`${c}: ${v.pass}/${v.total}`);
    }
});
