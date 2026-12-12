'use strict';

// Parsers for copied and exported data (lib/work/data): CSV per RFC 4180 and as Excel / Google Sheets export it, TSV as
// Excel copies it, HTML tables as Chrome copies them, markdown tables, Key: value blocks, JSON, and header detection.
// Every case is counted per condition; the last test prints the counts.

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCsv, writeCsv, sniffDelimiter } = require('../lib/work/data/csv');
const { toTable } = require('../lib/work/data/table');
const { parseCopied, keyValueRows } = require('../lib/work/data/formats');
const { bestHtmlTable, htmlTables, htmlToText } = require('../lib/work/data/html');
const { decodeText } = require('../lib/work/data/io');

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

test('CSV: RFC 4180 quoting, line breaks in cells, BOM, CRLF/LF mix', () => {
    const C = 'CSV RFC 4180';
    check(C, 'quoted comma', () => assert.deepEqual(parseCsv('a,"b,c",d\r\n').rows, [['a', 'b,c', 'd']]));
    check(C, 'doubled quote', () => assert.deepEqual(parseCsv('"say ""hi""",x').rows, [['say "hi"', 'x']]));
    check(C, 'newline inside quotes', () => assert.deepEqual(parseCsv('n,addr\r\nRahul,"12 MG Road\r\nPune 411001"\r\n').rows, [['n', 'addr'], ['Rahul', '12 MG Road\nPune 411001']]));
    check(C, 'BOM dropped', () => assert.deepEqual(parseCsv('﻿Name,Age\nA,1').rows[0], ['Name', 'Age']));
    check(C, 'CRLF and LF mixed', () => assert.deepEqual(parseCsv('a,b\r\n1,2\n3,4\r5,6').rows, [['a', 'b'], ['1', '2'], ['3', '4'], ['5', '6']]));
    check(C, 'empty fields kept', () => assert.deepEqual(parseCsv('a,,c\n,,\n').rows, [['a', '', 'c'], ['', '', '']]));
    check(C, 'no final newline', () => assert.deepEqual(parseCsv('x,y\n1,2').rows, [['x', 'y'], ['1', '2']]));
    check(C, 'quoted empty', () => assert.deepEqual(parseCsv('"",a\n').rows, [['', 'a']]));
    check(C, 'space before quote', () => assert.deepEqual(parseCsv('a, "b, c"\n1, 2').rows[0], ['a', 'b, c']));
    check(C, 'unclosed quote does not swallow the file', () => {
        const rows = parseCsv('name,note\n"Raju bhai,ok\nPriya,fine\nAmit,good\n').rows;
        assert.equal(rows.length, 4);
        assert.deepEqual(rows[2], ['Priya', 'fine']);
    });
    check(C, 'Hindi and emoji', () => assert.deepEqual(parseCsv('नाम,शहर\nप्रिया शर्मा,दिल्ली 🙏\n').rows[1], ['प्रिया शर्मा', 'दिल्ली 🙏']));
    check(C, 'write then read back', () => {
        const rows = [['Name', 'Note'], ['Sharma, Rahul', 'said "ok"\nthen left'], [' lead space', '=SUM(A1)'], ['+91 98765 43210', '-5']];
        const text = writeCsv(rows);
        assert.ok(text.startsWith('﻿'));
        assert.ok(text.includes('\r\n'));
        const back = parseCsv(text).rows;
        assert.deepEqual(back[1], rows[1]);
        assert.equal(back[2][0], ' lead space');
        assert.equal(back[2][1], "'=SUM(A1)"); // a formula is kept as text, never run by Excel
        assert.equal(back[3][0], '+91 98765 43210'); // a phone number is not a formula
        assert.equal(back[3][1], '-5');
    });
    settle(C);
});

test('CSV: delimiters as Excel and Sheets export them (; , tab |, sep= line)', () => {
    const C = 'CSV delimiter detection';
    check(C, 'semicolon with decimal commas', () => {
        const r = parseCsv('Name;Amount;City\nRahul;1,50;Pune\nPriya;2,75;Delhi\n');
        assert.equal(r.delimiter, ';');
        assert.deepEqual(r.rows[1], ['Rahul', '1,50', 'Pune']);
    });
    check(C, 'comma with quoted semicolons', () => assert.equal(parseCsv('a,b\n"x;y",z\n"p;q",r\n').delimiter, ','));
    check(C, 'tab', () => assert.equal(sniffDelimiter('a\tb\tc\n1\t2\t3\n').delimiter, '\t'));
    check(C, 'pipe', () => assert.equal(sniffDelimiter('a|b|c\n1|2|3\n4|5|6').delimiter, '|'));
    check(C, 'sep=; directive', () => {
        const r = parseCsv('sep=;\r\nName;Phone\r\nA;1\r\n');
        assert.equal(r.delimiter, ';');
        assert.deepEqual(r.rows[0], ['Name', 'Phone']);
    });
    check(C, 'title line does not fool it', () => assert.equal(parseCsv('Student marks - Class 10\nName,Maths,Science\nA,90,80\nB,70,60\n').delimiter, ','));
    check(C, 'commas inside quoted cells only', () => assert.equal(parseCsv('"Sharma, Rahul";"Pune, MH"\n"Gupta, Neha";"Delhi, DL"').delimiter, ';'));
    settle(C);
});

test('CSV: tables as people make them (title rows, blank rows, merged-looking headers, Google Sheets export)', () => {
    const C = 'Header and title detection';
    check(C, 'title row above header', () => {
        const t = toTable(parseCsv('Candidate list - December 2026,,,\n,,,\nName,Email,Phone,City\nRahul,r@x.com,98765 43210,Pune\n').rows);
        assert.deepEqual(t.columns, ['Name', 'Email', 'Phone', 'City']);
        assert.equal(t.rows.length, 1);
        assert.equal(t.notes.title, 'Candidate list - December 2026');
    });
    check(C, 'group row above header', () => {
        const t = toTable(parseCsv('Personal details,,,Contact,\nName,Age,City,Email,Mobile\nRahul,25,Pune,r@x.com,9876543210\nPriya,24,Delhi,p@y.in,9123456789\n').rows);
        assert.deepEqual(t.columns, ['Name', 'Age', 'City', 'Email', 'Mobile']);
        assert.equal(t.rows.length, 2);
    });
    check(C, 'two-row header from merged cells', () => {
        const t = toTable(parseCsv('Name,Contact,,City\n,Email,Phone,\nRahul,r@x.com,98765 43210,Pune\nPriya,p@y.in,91234 56789,Delhi\n').rows);
        assert.deepEqual(t.columns, ['Name', 'Email', 'Phone', 'City']);
        assert.equal(t.rows.length, 2);
    });
    check(C, 'blank rows inside data', () => {
        const t = toTable(parseCsv('Name,Marks\nA,90\n\n,\nB,80\n\n').rows);
        assert.equal(t.rows.length, 2);
        assert.equal(t.notes.blankRows, 3);
    });
    check(C, 'repeated header (pasted pages)', () => {
        const t = toTable(parseCsv('Name,Marks\nA,90\nName,Marks\nB,80').rows);
        assert.equal(t.rows.length, 2);
        assert.equal(t.notes.repeatedHeaders, 1);
    });
    check(C, 'no header: numbers in first row', () => {
        const t = toTable(parseCsv('Rahul,9876543210,Pune\nPriya,9123456789,Delhi').rows);
        assert.equal(t.notes.headerless, true);
        assert.equal(t.rows.length, 2);
    });
    check(C, 'single column of emails without header', () => {
        const t = toTable([['a@x.com'], ['b@y.com']]);
        assert.equal(t.notes.headerless, true);
        assert.equal(t.rows.length, 2);
    });
    check(C, 'duplicate and empty header names', () => {
        const t = toTable([['Name', '', 'Name'], ['a', 'b', 'c']]);
        assert.deepEqual(t.columns, ['Name', 'Column 2', 'Name (2)']);
    });
    check(C, 'ragged rows padded', () => {
        const t = toTable([['A', 'B', 'C'], ['1'], ['1', '2', '3', '4']]);
        assert.equal(t.columns.length, 4);
        assert.ok(t.rows.every((r) => r.length === 4));
    });
    check(C, 'Google Sheets export (no BOM, LF, Hindi names, trailing commas)', () => {
        const csv = 'Timestamp,Full name,Email address,Phone number,,\n12/9/2026 10:15:02,अमित कुमार,amit.k@gmail.com,+919876543210,,\n12/9/2026 10:17:45,Sneha Iyer,sneha@outlook.com,09123456789,,\n';
        const t = toTable(parseCsv(csv).rows);
        assert.deepEqual(t.columns, ['Timestamp', 'Full name', 'Email address', 'Phone number']);
        assert.equal(t.rows[0][1], 'अमित कुमार');
    });
    check(C, 'Excel export in ANSI (Windows-1252) decoded', () => {
        const bytes = Buffer.from([0x4e, 0x61, 0x6d, 0x65, 0x0d, 0x0a, 0x4a, 0x6f, 0x73, 0xe9, 0x0d, 0x0a]);
        assert.equal(decodeText(bytes), 'Name\r\nJosé\r\n');
    });
    check(C, 'UTF-16 "Unicode text" export decoded', () => {
        const text = 'नाम\tशहर\r\nप्रिया\tपुणे\r\n';
        const bytes = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]);
        assert.equal(decodeText(bytes), text);
    });
    settle(C);
});

test('TSV: cells copied from Excel and Google Sheets', () => {
    const C = 'TSV as Excel copies it';
    check(C, 'plain block with trailing CRLF', () => {
        const r = parseCopied('Name\tCity\tFees\r\nRahul\tPune\t12000\r\nPriya\tDelhi\t15000\r\n');
        assert.equal(r.format, 'tsv');
        assert.deepEqual(r.rows, [['Rahul', 'Pune', '12000'], ['Priya', 'Delhi', '15000']]);
    });
    check(C, 'cell with a line break is quoted', () => {
        const r = parseCopied('Name\tAddress\r\nRahul\t"12 MG Road\nPune"\r\n');
        assert.equal(r.rows[0][1], '12 MG Road\nPune');
    });
    check(C, 'cell with a quote inside', () => {
        const r = parseCopied('Item\tSize\r\nPipe\t"3"" wide"\r\n');
        assert.equal(r.rows[0][1], '3" wide');
    });
    check(C, 'empty cells in the middle', () => {
        const r = parseCopied('A\tB\tC\r\n1\t\t3\r\n\t2\t\r\n');
        assert.deepEqual(r.rows, [['1', '', '3'], ['', '2', '']]);
    });
    check(C, 'single row copied', () => {
        const r = parseCopied('Rahul Sharma\trahul@x.com\t98765 43210');
        assert.equal(r.format, 'tsv');
        assert.equal(r.rows.length + (r.notes.headerless ? 0 : 1) >= 1, true);
    });
    settle(C);
});

const CHROME_TABLE = [
    'Version:0.9\r\nStartHTML:0000000199\r\nEndHTML:0000001542\r\nStartFragment:0000000233\r\nEndFragment:0000001506\r\nSourceURL:https://example.org/results\r\n',
    '<html>\r\n<body>\r\n<!--StartFragment--><meta charset="utf-8"><table class="wikitable" style="color: rgb(32, 33, 34); font-family: sans-serif;">',
    '<thead><tr><th rowspan="2" style="text-align:left">Name</th><th colspan="2">Contact</th><th rowspan="2">Fees&nbsp;(₹)</th></tr>',
    '<tr><th>Email</th><th>Phone</th></tr></thead>',
    '<tbody><tr><td><a href="/wiki/Rahul" title="Rahul &amp; Co">Rahul</a> <b>Sharma</b></td><td><a href="mailto:rahul@x.com">rahul@x.com</a></td><td>98765&nbsp;43210</td><td style="text-align:right">1,20,000</td></tr>',
    '<tr><td>प्रिया<br>(Priya)</td><td>priya@y.in</td><td rowspan="2">011-2345 6789</td><td>95,000</td></tr>',
    '<tr><td>Amit &lt;Jr&gt;</td><td></td><td>80,000</td></tr>',
    '<tr><td colspan="3"><i>Total</i></td><td>2,95,000</td></tr></tbody></table><!--EndFragment-->\r\n</body>\r\n</html>',
].join('');

test('HTML: a table copied from Chrome (header, colspan, rowspan, entities, links, <br>)', () => {
    const C = 'HTML tables (Chrome copy)';
    const r = parseCopied('Rahul Sharma\trahul@x.com...', CHROME_TABLE);
    check(C, 'read as HTML', () => assert.equal(r.format, 'html'));
    check(C, 'two header rows joined', () => assert.deepEqual(r.columns, ['Name', 'Contact Email', 'Contact Phone', 'Fees (₹)']));
    check(C, 'nested markup and entities', () => assert.equal(r.rows[0][0], 'Rahul Sharma'));
    check(C, 'nbsp inside a cell', () => assert.equal(r.rows[0][2], '98765 43210'));
    check(C, '<br> as a line break', () => assert.equal(r.rows[1][0], 'प्रिया\n(Priya)'));
    check(C, 'rowspan value fills down', () => assert.equal(r.rows[2][2], '011-2345 6789'));
    check(C, '&lt; &gt; decoded', () => assert.equal(r.rows[2][0], 'Amit <Jr>'));
    check(C, 'empty cell kept empty', () => assert.equal(r.rows[2][1], ''));
    check(C, 'colspan data cell fills its first slot only', () => assert.deepEqual(r.rows[3], ['Total', '', '', '2,95,000']));
    check(C, 'four data rows', () => assert.equal(r.rows.length, 4));
    check(C, 'layout table holding the data table', () => {
        const html = '<table><tr><td>Menu</td><td><table><tr><th>City</th><th>Pop</th></tr><tr><td>Pune</td><td>7</td></tr><tr><td>Agra</td><td>2</td></tr></table></td></tr></table>';
        const best = bestHtmlTable(html);
        assert.deepEqual(best.rows[0], ['City', 'Pop']);
        assert.equal(htmlTables(html).length, 2);
    });
    check(C, 'table without th uses the first row', () => {
        const t = parseCopied('', '<table><tr><td>Name</td><td>Marks</td></tr><tr><td>A</td><td>90</td></tr></table>');
        assert.deepEqual(t.columns, ['Name', 'Marks']);
    });
    check(C, 'Excel-copied HTML (fragment markers inside the table)', () => {
        const html = '<html><body><table border=0 cellpadding=0><!--StartFragment--><tr height=20><td height=20 class=xl65>Name</td><td>City</td></tr><tr><td>Rahul</td><td>Pune</td></tr><!--EndFragment--></table></body></html>';
        const t = parseCopied('Name\tCity\r\nRahul\tPune\r\n', html);
        assert.deepEqual(t.columns, ['Name', 'City']);
        assert.deepEqual(t.rows, [['Rahul', 'Pune']]);
    });
    check(C, 'HTML with no table falls back to text', () => {
        assert.equal(htmlToText('<p>Hello <b>there</b></p><p>Line two</p>'), 'Hello there\nLine two');
    });
    settle(C);
});

test('Copied text in other shapes: markdown, Key: value, JSON, aligned columns, a plain list', () => {
    const C = 'Other copied formats';
    check(C, 'markdown table with alignment and inline markdown', () => {
        const r = parseCopied('Here you go:\n\n| Name | Score | Link |\n|:-----|------:|:---:|\n| **Rahul** | 90 | [site](https://x.com) |\n| Priya \\| P | 85 | `n/a` |\n\nThanks');
        assert.equal(r.format, 'markdown');
        assert.deepEqual(r.columns, ['Name', 'Score', 'Link']);
        assert.deepEqual(r.rows, [['Rahul', '90', 'site'], ['Priya | P', '85', 'n/a']]);
    });
    check(C, 'Key: value blocks', () => {
        const r = parseCopied('Name: Rahul Sharma\nEmail: rahul@x.com\nPhone: +91 98765 43210\n\nName: Priya Iyer\nEmail: priya@y.in\nAddress: 12 MG Road\nBengaluru 560001\n');
        assert.equal(r.format, 'keyvalue');
        assert.deepEqual(r.columns, ['Name', 'Email', 'Phone', 'Address']);
        assert.equal(r.rows[1][3], '12 MG Road\nBengaluru 560001');
    });
    check(C, 'Key: value records without blank lines', () => {
        const rows = keyValueRows('Name: A\nCity: Pune\nName: B\nCity: Agra');
        assert.deepEqual(rows, [['Name', 'City'], ['A', 'Pune'], ['B', 'Agra']]);
    });
    check(C, 'a link is not a key', () => assert.notEqual(parseCopied('https://a.com\nhttps://b.com').format, 'keyvalue'));
    check(C, 'JSON array with nesting', () => {
        const r = parseCopied('[{"name":"A","address":{"city":"Pune","pin":411001},"tags":["x","y"]},{"name":"B","active":true}]');
        assert.equal(r.format, 'json');
        assert.deepEqual(r.columns, ['name', 'address.city', 'address.pin', 'tags', 'active']);
        assert.deepEqual(r.rows[0], ['A', 'Pune', 411001, 'x; y', '']);
    });
    check(C, 'JSON object holding the array', () => assert.equal(parseCopied('{"data":[{"a":1},{"a":2}],"page":1}').rows.length, 2));
    check(C, 'NDJSON', () => assert.equal(parseCopied('{"a":1}\n{"a":2}\n{"a":3}').rows.length, 3));
    check(C, 'JSON array of arrays', () => assert.deepEqual(parseCopied('[["Name","Age"],["A",3]]').rows, [['A', 3]]));
    check(C, 'columns lined up with spaces (from a PDF)', () => {
        const r = parseCopied('Name            City        Fees\nRahul Sharma    Pune        12000\nPriya Iyer      Chennai     15000');
        assert.equal(r.format, 'aligned');
        assert.deepEqual(r.rows[1], ['Priya Iyer', 'Chennai', '15000']);
    });
    check(C, 'a bulleted list becomes one column', () => {
        const r = parseCopied('• Infosys\n• TCS\n• Wipro\n');
        assert.equal(r.format, 'lines');
        assert.deepEqual(r.rows.map((x) => x[0]), ['Infosys', 'TCS', 'Wipro']);
    });
    check(C, 'CSV pasted as text', () => {
        const r = parseCopied('name,email\nA,a@x.com\nB,b@y.com');
        assert.equal(r.format, 'csv');
        assert.equal(r.rows.length, 2);
    });
    check(C, 'nothing copied', () => assert.equal(parseCopied('   \n  '), null));
    settle(C);
});

test('tally (parsers)', (t) => {
    for (const [c, v] of tallies) {
        t.diagnostic(`${c}: ${v.pass}/${v.total}`);
    }
});
