'use strict';

// UI Automation reading, on node lists shaped exactly as Chromium 140 gave them (9 Dec 2026 probes): forms become field
// descriptors, tables become rows, a page becomes text and links. The live end-to-end runs are test/forms-harness.js.

const test = require('node:test');
const assert = require('node:assert');
const { toFields, toHandFills } = require('../lib/work/forms/uia');
const { helpers } = require('../lib/work/web/skills');

let i = 0;
const N = (p, ct, lct, name, extra = {}) => ({ i: i++, p, ct, lct, name, aid: '', help: '', en: true, r: [10, 10 + i * 20, 200, 18], id: `r.${i}`, ...extra });

test('a form read through UI Automation: labels, sections, groups, date parts, closed dropdowns', () => {
    i = 0;
    const nodes = [
        N(-1, 'Document', 'document', 'Apply'),
        N(0, 'Text', 'heading', 'Personal details'),
        N(0, 'Text', 'text', 'First Name *'),
        N(0, 'Edit', 'edit', 'First Name *', { val: '' }),
        N(0, 'Text', 'text', 'Email address'),
        N(0, 'Edit', 'edit', '', { val: '' }),
        N(0, 'Group', 'group', 'Gender'),
        N(6, 'RadioButton', 'radio button', 'Male', { sel: false }),
        N(6, 'RadioButton', 'radio button', 'Female', { sel: false }),
        N(0, 'Edit', 'date picker', 'Date of birth', { val: '' }),
        N(9, 'Spinner', 'spin button', 'Day Date of birth'),
        N(9, 'Spinner', 'spin button', 'Month Date of birth'),
        N(9, 'Spinner', 'spin button', 'Year Date of birth'),
        N(0, 'Text', 'heading', 'Address'),
        N(0, 'Text', 'text', 'City'),
        N(0, 'Edit', 'edit', '', { val: 'Pune' }),
        N(0, 'Text', 'text', 'State'),
        N(0, 'ComboBox', 'combo box', '', { val: '--Select--' }),
        N(0, 'Edit', 'edit', 'Password', { pw: true, val: '' }),
        N(0, 'Edit', 'edit', 'trap', { r: [-9999, 0, 100, 18], val: '' }),
    ];
    const { fields, members } = toFields(nodes);
    const by = (label) => fields.find((f) => f.label === label);
    assert.equal(by('First Name *').section, 'Personal details');
    assert.ok(by('Email address'), 'an unlabelled box takes the text before it');
    assert.deepEqual(by('Gender').options.map((o) => o.text), ['Male', 'Female']);
    assert.equal(members.get(by('Gender').id).length, 2);
    assert.equal(by('Date of birth').type, 'date');
    assert.deepEqual(by('Date of birth').parts.map((p) => p.part), ['d', 'm', 'y']);
    assert.equal(fields.filter((f) => /Date of birth/.test(f.label)).length, 1, 'date parts are not boxes of their own');
    assert.equal(by('City').value, 'Pune');
    assert.equal(by('State').value, '', '"--Select--" is no answer');
    assert.equal(by('State').type, 'combobox');
    assert.equal(by('Password').type, 'password');
    assert.equal(by('trap').visible, false, 'a box far off the page is a robot trap');

    const plan = [
        { id: by('Gender').id, option: { value: 'Male', text: 'Male' } },
        { id: by('Date of birth').id, value: '2002-05-12' },
        { id: by('State').id, value: 'Telangana' },
        { id: by('First Name *').id, value: 'Aarav' },
        { id: 'x', file: 'C:/cv.pdf' },
    ];
    const { fills, skipped } = toHandFills(plan, members, fields);
    assert.deepEqual(fills.map((f) => Object.keys(f).sort().join(',')), ['id,option', 'id,option', 'id,value']);
    assert.equal(fills[0].id, members.get(by('Gender').id)[0].id, 'a radio choice is a click on that radio');
    assert.equal(fills[1].option, 'Telangana', 'a closed dropdown is chosen by its words');
    assert.ok(skipped.some((s) => s.type === '12/05/2002'), 'a date is handed to the person, ready to type');
    assert.ok(skipped.some((s) => s.file === 'C:/cv.pdf'), 'an upload is handed to the person with the path');
});

test('a page read through UI Automation: tables, text and links', () => {
    i = 0;
    const nodes = [
        N(-1, 'Document', 'document', 'Results'),
        N(0, 'Text', 'heading', 'Semester results'),
        N(0, 'Table', 'table', ''),
        N(2, 'DataItem', 'row', ''),
        N(3, 'DataItem', 'column header', 'Roll No'),
        N(3, 'DataItem', 'column header', 'Name'),
        N(3, 'DataItem', 'column header', 'CGPA'),
        N(2, 'DataItem', 'row', ''),
        N(7, 'DataItem', 'item', '20J41A0501'),
        N(7, 'DataItem', 'item', 'Asha Rao'),
        N(7, 'DataItem', 'item', '8.9'),
        N(2, 'DataItem', 'row', ''),
        N(11, 'DataItem', 'item', '20J41A0502'),
        N(11, 'DataItem', 'item', ''),
        N(13, 'Text', 'text', 'Vikram S'),
        N(11, 'DataItem', 'item', '7.4'),
        N(0, 'Text', 'text', 'Contact '),
        N(0, 'Hyperlink', 'link', 'office@college.edu', { val: 'mailto:office@college.edu' }),
        N(0, 'Hyperlink', 'link', 'Notice', { val: 'https://example.org/notice.pdf' }),
    ];
    const [t] = helpers.tablesIn(nodes);
    assert.deepEqual(t.columns, ['Roll No', 'Name', 'CGPA']);
    assert.deepEqual(t.rows, [['20J41A0501', 'Asha Rao', '8.9'], ['20J41A0502', 'Vikram S', '7.4']]);
    const page = helpers.pageText(nodes);
    assert.equal(page.title, 'Results');
    assert.match(page.text, /Semester results/);
    assert.deepEqual(page.links.map((l) => l.url), ['mailto:office@college.edu', 'https://example.org/notice.pdf']);
});
