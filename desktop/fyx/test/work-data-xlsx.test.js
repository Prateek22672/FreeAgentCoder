'use strict';

// XLSX read and write (lib/work/data/xlsx.js). The writer's output is checked part by part: every XML part parsed with
// a strict parser, content types, relationships, styles counts, cell order. The reader is tested on a workbook
// hand-made in Excel's own shape: sparse rows and cells, shared strings with rich text and phonetic runs, inline
// strings, formulas with cached values, booleans, errors, built-in and custom date styles, a hidden sheet, a sheet
// without cell references, a prefixed-namespace sheet, an absolute relationship target, and the 1900 leap-year bug.

const test = require('node:test');
const assert = require('node:assert/strict');
const { writeZip, listZip, readZipEntry } = require('../lib/work/zip');
const { readXlsx, writeXlsx, checkXlsx, serialToText, dateToSerial, formatKind, colLetters, colIndex } = require('../lib/work/data/xlsx');
const { parseXml, kids } = require('../lib/work/data/xml');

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

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n';

/** A workbook in the shape Excel 365 saves it (the parts the reader needs, plus docProps). */
function excelShaped({ date1904 = false } = {}) {
    const files = [];
    files.push({
        name: '[Content_Types].xml',
        data: HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>',
    });
    files.push({
        name: '_rels/.rels',
        data: HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    });
    files.push({ name: 'docProps/core.xml', data: HEAD + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>HR Desk</dc:creator></cp:coreProperties>' });
    files.push({
        name: 'xl/workbook.xml',
        data: HEAD + `<workbook xmlns="${NS}" xmlns:r="${R}" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" mc:Ignorable="x15 xr xr6 xr10 xr2" xmlns:x15="http://schemas.microsoft.com/office/spreadsheetml/2010/11/main" xmlns:xr="http://schemas.microsoft.com/office/spreadsheetml/2014/revision"><fileVersion appName="xl" lastEdited="7" lowestEdited="7" rupBuild="27425"/><workbookPr${date1904 ? ' date1904="1"' : ''} defaultThemeVersion="202300"/><xr:revisionPtr revIDLastSave="0" documentId="8_{AB12}" xr6:coauthVersionLast="47" xmlns:xr6="http://schemas.microsoft.com/office/spreadsheetml/2016/revision6"/><bookViews><workbookView xWindow="-110" yWindow="-110" windowWidth="19420" windowHeight="10300" activeTab="0"/></bookViews><sheets><sheet name="Candidates" sheetId="1" r:id="rId1"/><sheet name="Old" sheetId="3" state="hidden" r:id="rId3"/><sheet name="Fees &amp; Dates" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">Candidates!$A$1:$F$7</definedName></definedNames><calcPr calcId="191029"/></workbook>`,
    });
    files.push({
        name: 'xl/_rels/workbook.xml.rels',
        data: HEAD + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId3" Type="${R}/worksheet" Target="worksheets/sheet3.xml"/><Relationship Id="rId2" Type="${R}/worksheet" Target="/xl/worksheets/sheet2.xml"/><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId6" Type="${R}/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId5" Type="${R}/styles" Target="styles.xml"/></Relationships>`,
    });
    files.push({
        name: 'xl/sharedStrings.xml',
        data:
            HEAD +
            `<sst xmlns="${NS}" count="16" uniqueCount="12">` +
            '<si><t>Name</t></si><si><t>Email</t></si><si><t>Mobile</t></si><si><t>Joined</t></si><si><t>Fees</t></si><si><t>Active</t></si>' +
            '<si><r><rPr><b/><sz val="11"/><color theme="1"/><rFont val="Calibri"/><family val="2"/><scheme val="minor"/></rPr><t>Rahul</t></r><r><rPr><sz val="11"/><color theme="1"/><rFont val="Calibri"/></rPr><t xml:space="preserve"> Sharma</t></r></si>' +
            '<si><t>प्रिया शर्मा</t></si>' +
            '<si><t>Line one_x000D_\nLine two</t></si>' +
            '<si><t>Amit &amp; Co &lt;Pune&gt;</t></si>' +
            '<si><t>日本</t><rPh sb="0" eb="2"><t>ニホン</t></rPh><phoneticPr fontId="1"/></si>' +
            '<si><t xml:space="preserve">  padded  </t></si>' +
            '</sst>',
    });
    files.push({
        name: 'xl/styles.xml',
        data:
            HEAD +
            `<styleSheet xmlns="${NS}" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" mc:Ignorable="x14ac x16r2 xr"><numFmts count="3"><numFmt numFmtId="164" formatCode="dd/mm/yyyy;@"/><numFmt numFmtId="165" formatCode="[$₹-4009]\\ #,##0.00"/><numFmt numFmtId="166" formatCode="[$-409]h:mm\\ AM/PM;@"/></numFmts>` +
            '<fonts count="1" x14ac:knownFonts="1"><font><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
            '<cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="22" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>' +
            '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="0"/><tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/></styleSheet>',
    });
    files.push({
        name: 'xl/worksheets/sheet1.xml',
        data:
            HEAD +
            `<worksheet xmlns="${NS}" xmlns:r="${R}" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" mc:Ignorable="x14ac xr xr2 xr3" xmlns:x14ac="http://schemas.microsoft.com/office/spreadsheetml/2009/9/ac" xmlns:xr="http://schemas.microsoft.com/office/spreadsheetml/2014/revision" xr:uid="{00000000-0001-0000-0000-000000000000}">` +
            '<dimension ref="A1:F7"/><sheetViews><sheetView tabSelected="1" workbookViewId="0"><selection activeCell="B3" sqref="B3"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="14.5" x14ac:dyDescent="0.35"/><cols><col min="1" max="1" width="18.81640625" customWidth="1"/></cols><sheetData>' +
            '<row r="1" spans="1:6" x14ac:dyDescent="0.35"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c><c r="E1" t="s"><v>4</v></c><c r="F1" t="s"><v>5</v></c></row>' +
            '<row r="2" spans="1:6" x14ac:dyDescent="0.35"><c r="A2" t="s"><v>6</v></c><c r="B2" t="inlineStr"><is><t>rahul@x.com</t></is></c><c r="C2"><v>9876543210</v></c><c r="D2" s="1"><v>46365</v></c><c r="E2" s="3"><v>120000.5</v></c><c r="F2" t="b"><v>1</v></c></row>' +
            '<row r="3" spans="1:6" x14ac:dyDescent="0.35"><c r="A3" t="s"><v>7</v></c><c r="C3" t="str"><f>"0"&amp;"9123456789"</f><v>09123456789</v></c><c r="D3" s="2"><v>45292</v></c><c r="F3" t="b"><v>0</v></c></row>' +
            '<row r="5" spans="1:6" x14ac:dyDescent="0.35"><c r="A5" t="s"><v>9</v></c><c r="D5" s="2"/><c r="E5"><f>SUM(E2:E3)</f><v>120000.5</v></c></row>' +
            '<row r="6" spans="1:6" x14ac:dyDescent="0.35"><c r="B6" t="e"><f>VLOOKUP(A6,Old!A:B,2,0)</f><v>#N/A</v></c><c r="D6" s="5"><v>46365.604166666664</v></c><c r="E6" s="6"><v>0.15</v></c></row>' +
            '<row r="7" spans="1:6" x14ac:dyDescent="0.35"><c r="A7" t="s"><v>8</v></c><c r="D7" s="4"><v>0.5</v></c><c r="E7"><v>0.30000000000000004</v></c></row>' +
            '</sheetData><autoFilter ref="A1:F7" xr:uid="{AB}"/><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>',
    });
    // Another tool's sheet: a prefixed namespace and the 1900 leap-year serials, a cell far right (AB).
    files.push({
        name: 'xl/worksheets/sheet2.xml',
        data:
            HEAD +
            `<x:worksheet xmlns:x="${NS}"><x:sheetData>` +
            '<x:row r="1"><x:c r="A1" t="inlineStr"><x:is><x:t>Date</x:t></x:is></x:c><x:c r="B1" t="inlineStr"><x:is><x:t>Amount</x:t></x:is></x:c></x:row>' +
            '<x:row r="2"><x:c r="A2" s="1"><x:v>1</x:v></x:c><x:c r="B2"><x:v>-12.5</x:v></x:c></x:row>' +
            '<x:row r="3"><x:c r="A3" s="1"><x:v>60</x:v></x:c></x:row>' +
            '<x:row r="4"><x:c r="A4" s="1"><x:v>61</x:v></x:c><x:c r="AB4"><x:v>7</x:v></x:c></x:row>' +
            '</x:sheetData></x:worksheet>',
    });
    // A hidden sheet written with no cell or row references at all.
    files.push({
        name: 'xl/worksheets/sheet3.xml',
        data: HEAD + `<worksheet xmlns="${NS}"><sheetData><row><c t="s"><v>10</v></c><c><v>5</v></c></row><row><c t="s"><v>11</v></c></row></sheetData></worksheet>`,
    });
    return writeZip(files);
}

test('XLSX read: an Excel-shaped workbook read back exactly', () => {
    const C = 'XLSX read (Excel shape)';
    const book = readXlsx(excelShaped());
    const [cand, old, fees] = book.sheets;
    check(C, 'sheet order and names, hidden marked', () => {
        assert.deepEqual(book.sheets.map((s) => [s.name, s.hidden]), [['Candidates', false], ['Old', true], ['Fees & Dates', false]]);
    });
    check(C, 'header from shared strings', () => assert.deepEqual(cand.rows[0], ['Name', 'Email', 'Mobile', 'Joined', 'Fees', 'Active']));
    check(C, 'rich text runs joined', () => assert.equal(cand.rows[1][0], 'Rahul Sharma'));
    check(C, 'inline string', () => assert.equal(cand.rows[1][1], 'rahul@x.com'));
    check(C, 'number stays a number', () => assert.equal(cand.rows[1][2], 9876543210));
    check(C, 'built-in date style (14)', () => assert.equal(cand.rows[1][3], '2026-12-09'));
    check(C, 'currency format is not a date', () => assert.equal(cand.rows[1][4], 120000.5));
    check(C, 'booleans', () => assert.deepEqual([cand.rows[1][5], cand.rows[2][5]], [true, false]));
    check(C, 'Hindi shared string', () => assert.equal(cand.rows[2][0], 'प्रिया शर्मा'));
    check(C, 'sparse cell left empty', () => assert.equal(cand.rows[2][1], ''));
    check(C, 'formula string result keeps leading zero', () => assert.equal(cand.rows[2][2], '09123456789'));
    check(C, 'custom date style dd/mm/yyyy', () => assert.equal(cand.rows[2][3], '2024-01-01'));
    check(C, 'missing row is an empty row', () => assert.deepEqual(cand.rows[3], []));
    check(C, 'entities in shared strings', () => assert.equal(cand.rows[4][0], 'Amit & Co <Pune>'));
    check(C, 'styled empty cell skipped', () => assert.equal(cand.rows[4][3], ''));
    check(C, 'formula cached value', () => assert.equal(cand.rows[4][4], 120000.5));
    check(C, 'error value', () => assert.equal(cand.rows[5][1], '#N/A'));
    check(C, 'date-time style (22)', () => assert.equal(cand.rows[5][3], '2026-12-09 14:30'));
    check(C, 'percent stays a fraction', () => assert.equal(cand.rows[5][4], 0.15));
    check(C, '_x000D_ escape decoded', () => assert.equal(cand.rows[6][0], 'Line one\r\nLine two'));
    check(C, 'custom time style', () => assert.equal(cand.rows[6][3], '12:00'));
    check(C, 'float noise trimmed to 15 digits', () => assert.equal(cand.rows[6][4], 0.3));
    check(C, 'phonetic run left out', () => assert.deepEqual(old.rows[0], ['日本', 5]));
    check(C, 'cells without references, spaces kept', () => assert.deepEqual(old.rows[1], ['  padded  ']));
    check(C, 'prefixed namespace + absolute target', () => assert.deepEqual(fees.rows[0], ['Date', 'Amount']));
    check(C, 'serial 1 is 1900-01-01', () => assert.equal(fees.rows[1][0], '1900-01-01'));
    check(C, 'negative number', () => assert.equal(fees.rows[1][1], -12.5));
    check(C, 'Excel 29 Feb 1900 bug', () => assert.equal(fees.rows[2][0], '1900-02-29'));
    check(C, 'serial 61 is 1900-03-01', () => assert.equal(fees.rows[3][0], '1900-03-01'));
    check(C, 'column AB', () => assert.equal(fees.rows[3][27], 7));
    check(C, '1904 date system', () => assert.equal(readXlsx(excelShaped({ date1904: true })).sheets[0].rows[2][3], '2028-01-02'));
    settle(C);
});

test('XLSX read: what it refuses is said plainly', () => {
    const C = 'XLSX refusals';
    check(C, 'old .xls (OLE file)', () => {
        const ole = Buffer.alloc(512);
        ole.writeUInt32LE(0xe011cfd0, 0);
        ole.writeUInt32LE(0xe11ab1a1, 4);
        assert.throws(() => readXlsx(ole), /old \.xls/);
    });
    check(C, 'a Word file', () => assert.throws(() => readXlsx(writeZip([{ name: 'word/document.xml', data: '<w:document/>' }])), /Word document/));
    check(C, 'not a zip', () => assert.throws(() => readXlsx(Buffer.from('Name,Email\nA,a@x.com\n'.repeat(3))), /not a zip/));
    settle(C);
});

test('XLSX write: a minimal workbook Excel opens, checked part by part', () => {
    const C = 'XLSX write validity';
    const long = 'x'.repeat(40000);
    const sheets = [
        {
            name: 'Q1/Q2 [draft]: candidates list for December',
            columns: ['Name', 'Amount', 'Joined', 'Active', 'Note', ...Array.from({ length: 25 }, (_, i) => `C${i}`)],
            rows: [
                ['राहुल शर्मा 🙏', 1200.5, new Date(2026, 11, 9), true, 'A & B <c> "d" \'e\'', ...Array.from({ length: 25 }, (_, i) => i)],
                [' leading and trailing ', -3, new Date(2026, 11, 9, 14, 30), false, 'line1\nline2'],
                ['bad\u0001char _x0041_ literal', 1e21, null, undefined, ''],
                ['', 0, '2026-12-09', '', long],
            ],
        },
        { name: 'Q1/Q2 [draft]: candidates list for December', columns: ['Only'], rows: [['dup name']] },
        { name: 'History', rows: [] },
    ];
    const buf = writeXlsx(sheets);
    const entries = listZip(buf).map((e) => e.name);
    check(C, 'the parts, and only those', () =>
        assert.deepEqual(entries, [
            '[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels',
            'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml', 'xl/worksheets/sheet3.xml', 'xl/styles.xml', 'xl/sharedStrings.xml',
        ]),
    );
    check(C, 'every XML part well-formed (strict parser)', () => {
        for (const name of entries) {
            parseXml(readZipEntry(buf, name).toString('utf8'), { strict: true });
        }
    });
    check(C, 'every part has its content type', () => {
        const types = parseXml(readZipEntry(buf, '[Content_Types].xml').toString('utf8'));
        const overrides = new Map(kids(types, 'Override').map((o) => [o.attrs.PartName, o.attrs.ContentType]));
        assert.equal(overrides.get('/xl/workbook.xml'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml');
        assert.equal(overrides.get('/xl/styles.xml'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml');
        assert.equal(overrides.get('/xl/sharedStrings.xml'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml');
        for (let i = 1; i <= 3; i++) {
            assert.equal(overrides.get(`/xl/worksheets/sheet${i}.xml`), 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml');
        }
        const defaults = new Map(kids(types, 'Default').map((d) => [d.attrs.Extension, d.attrs.ContentType]));
        assert.equal(defaults.get('rels'), 'application/vnd.openxmlformats-package.relationships+xml');
    });
    check(C, 'structural check finds nothing', () => assert.deepEqual(checkXlsx(buf), []));
    check(C, 'sheet names made valid and unique', () => {
        const names = readXlsx(buf).sheets.map((s) => s.name);
        assert.deepEqual(names, ['Q1 Q2 draft candidates list for', 'Q1 Q2 draft candidates list (2)', 'History list']);
        assert.ok(names.every((n) => n.length <= 31));
    });
    check(C, 'header bold, frozen, sized', () => {
        const ws = readZipEntry(buf, 'xl/worksheets/sheet1.xml').toString('utf8');
        assert.match(ws, /<c r="A1" s="1" t="s">/);
        assert.match(ws, /state="frozen"/);
        assert.match(ws, /<col min="1" max="1" width="[\d.]+" customWidth="1"\/>/);
        const styles = readZipEntry(buf, 'xl/styles.xml').toString('utf8');
        assert.match(styles, /<font><b\/>/);
    });
    const back = readXlsx(buf).sheets[0].rows;
    check(C, 'round trip: header', () => assert.deepEqual(back[0].slice(0, 5), ['Name', 'Amount', 'Joined', 'Active', 'Note']));
    check(C, 'round trip: Hindi + emoji, number, date, boolean, escapes', () => assert.deepEqual(back[1].slice(0, 5), ['राहुल शर्मा 🙏', 1200.5, '2026-12-09', true, 'A & B <c> "d" \'e\'']));
    check(C, 'round trip: 30 columns (past Z)', () => assert.equal(back[1][29], 24));
    check(C, 'round trip: spaces kept, date-time, false, newline', () => assert.deepEqual(back[2].slice(0, 5), [' leading and trailing ', -3, '2026-12-09 14:30', false, 'line1\nline2']));
    check(C, 'round trip: control character escaped, literal _x0041_ kept', () => assert.equal(back[3][0], 'bad\u0001char _x0041_ literal'));
    check(C, 'round trip: big number', () => assert.equal(back[3][1], 1e21));
    check(C, 'round trip: empty cells stay empty (sparse)', () => assert.deepEqual(back[3].slice(2), []));
    check(C, 'round trip: ISO date text stays text unless asked', () => assert.equal(back[4][2], '2026-12-09'));
    check(C, 'round trip: zero', () => assert.equal(back[4][1], 0));
    check(C, 'cell text capped at Excel limit (32,767)', () => assert.equal(back[4][4].length, 32767));
    check(C, 'empty sheet still valid', () => assert.deepEqual(readXlsx(buf).sheets[2].rows, []));
    check(C, 'isoDates option writes real dates', () => {
        const b = writeXlsx([{ name: 'D', columns: ['When'], rows: [['2026-12-09'], ['2026-12-09 08:05']] }], { isoDates: true });
        assert.deepEqual(checkXlsx(b), []);
        assert.match(readZipEntry(b, 'xl/worksheets/sheet1.xml').toString('utf8'), /<c r="A2" s="2"><v>46365<\/v>/);
        assert.deepEqual(readXlsx(b).sheets[0].rows.slice(1), [['2026-12-09'], ['2026-12-09 08:05']]);
    });
    check(C, 'checker catches a broken workbook', () => {
        const broken = writeZip([
            { name: '[Content_Types].xml', data: readZipEntry(buf, '[Content_Types].xml') },
            { name: '_rels/.rels', data: readZipEntry(buf, '_rels/.rels') },
            { name: 'xl/workbook.xml', data: readZipEntry(buf, 'xl/workbook.xml') },
            { name: 'xl/_rels/workbook.xml.rels', data: readZipEntry(buf, 'xl/_rels/workbook.xml.rels') },
            { name: 'xl/worksheets/sheet1.xml', data: '<worksheet><sheetData><row r="1"><c r="B1"/><c r="A1"/></row></sheetData>' },
        ]);
        const problems = checkXlsx(broken);
        assert.ok(problems.some((p) => /not well-formed/.test(p)));
        assert.ok(problems.some((p) => /not in the file/.test(p)));
    });
    settle(C);
});

test('XLSX helpers: dates, formats and column letters', () => {
    const C = 'XLSX helpers';
    check(C, 'serial 46365 is 2026-12-09', () => assert.equal(serialToText(46365, 'date'), '2026-12-09'));
    check(C, 'date to serial and back', () => {
        for (const iso of ['1900-01-01', '1900-02-28', '1900-03-01', '1999-12-31', '2026-12-09', '2100-02-28']) {
            assert.equal(serialToText(dateToSerial(iso), 'date'), iso);
        }
    });
    check(C, 'format kinds', () => {
        assert.equal(formatKind(14), 'date');
        assert.equal(formatKind(22), 'datetime');
        assert.equal(formatKind(20), 'time');
        assert.equal(formatKind(0), null);
        assert.equal(formatKind(164, 'dd/mm/yyyy;@'), 'date');
        assert.equal(formatKind(165, 'mmm-yy'), 'date');
        assert.equal(formatKind(166, '[h]:mm:ss'), 'time');
        assert.equal(formatKind(167, '[$₹-4009]\\ #,##0.00'), null);
        assert.equal(formatKind(168, '0.00" days"'), null);
        assert.equal(formatKind(169, '[Red]#,##0;[Blue]-#,##0'), null);
        assert.equal(formatKind(170, 'yyyy\\-mm\\-dd\\ hh:mm'), 'datetime');
    });
    check(C, 'column letters', () => {
        assert.deepEqual([0, 25, 26, 27, 701, 702, 16383].map(colLetters), ['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA', 'XFD']);
        assert.deepEqual(['A', 'AA', 'XFD'].map(colIndex), [0, 26, 16383]);
    });
    settle(C);
});

test('tally (xlsx)', (t) => {
    for (const [c, v] of tallies) {
        t.diagnostic(`${c}: ${v.pass}/${v.total}`);
    }
});
