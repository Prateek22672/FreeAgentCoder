'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { classify } = require('../lib/work/forms/fields');
const { createVault, parseDate } = require('../lib/work/forms/vault');
const { shape, pickOption, dateFormatOf } = require('../lib/work/forms/values');
const { planFill, planLine } = require('../lib/work/forms/fill');
const { learnFromForm, factsFromWords, keepLabels } = require('../lib/work/forms/learn');

const memoryVault = (seed = {}) => {
    let text;
    const v = createVault({ load: () => text, save: (t) => { text = t; }, now: () => 1_700_000_000_000 });
    for (const [k, val] of Object.entries(seed)) {
        v.set(k, val);
    }
    return v;
};

const ME = {
    full_name: 'Prateek Kumar Sharma', email: 'prateek@example.com', phone: '+91 98765 43210', dob: '2002-05-12',
    gender: 'Male', city: 'Hyderabad', state: 'Telangana', pincode: '500081', country: 'India', college: 'JNTU Hyderabad',
    degree: 'B.Tech', branch: 'Computer Science', cgpa: '8.4', grad_year: '2024', tenth_percent: '92', twelfth_percent: '89.5',
    linkedin: 'https://linkedin.com/in/prateek', github: 'https://github.com/prateek', father_name: 'Ramesh Sharma',
    address_full: 'Flat 4B, Sunrise Apartments, Madhapur', notice_period: '30 days', aadhaar: '1234 5678 9012',
};

test('fields: labels, names and context say what a box asks for', () => {
    const k = (f) => classify(f).kind;
    assert.equal(k({ label: 'First Name *' }), 'first_name');
    assert.equal(k({ name: 'applicant_lastName' }), 'last_name');
    assert.equal(k({ label: "Father's Name" }), 'father_name');
    assert.equal(k({ label: 'Name', section: 'Father / Guardian details' }), 'father_name');
    assert.equal(k({ label: 'Company name' }), 'current_company');
    assert.equal(k({ type: 'email', label: 'Email' }), 'email');
    assert.equal(k({ label: 'Confirm Email Address' }), 'email_confirm');
    assert.equal(k({ label: 'Mobile No.' }), 'phone');
    assert.equal(k({ label: "Father's Mobile" }), undefined);
    assert.equal(k({ label: '10th Percentage' }), 'tenth_percent');
    assert.equal(k({ label: 'Class XII marks (%)' }), 'twelfth_percent');
    assert.equal(k({ label: 'CGPA' }), 'cgpa');
    assert.equal(k({ label: 'Pin Code' }), 'pincode');
    assert.equal(k({ label: 'Address', section: 'Permanent Address' }), 'permanent:address_full');
    assert.equal(k({ label: 'मोबाइल नंबर' }), 'phone');
    assert.equal(k({ autocomplete: 'postal-code', name: 'q7' }), 'pincode');
    assert.equal(k({ tag: 'select', label: 'Choose one', options: [{ value: 'm', text: 'Male' }, { value: 'f', text: 'Female' }, { value: 'o', text: 'Other' }] }), 'gender');
    assert.equal(k({ type: 'file', label: 'Upload Resume/CV' }), 'resume_file');
    assert.equal(k({ label: 'Day', section: 'Date of Birth' }), 'dob_day');
});

test('fields: never-touch boxes are recognised however they are labelled', () => {
    for (const f of [{ type: 'password', label: 'x' }, { label: 'Enter OTP' }, { label: 'CVV' }, { label: 'Card Number' }, { autocomplete: 'one-time-code' }, { label: 'Type the characters (captcha)' }, { label: 'UPI PIN' }]) {
        assert.equal(classify(f).sensitive, true, JSON.stringify(f));
    }
    assert.notEqual(classify({ label: 'PAN Card Number' }).sensitive, true);
});

test('vault: keeps details, makes the rest from them, refuses secrets', () => {
    const v = memoryVault(ME);
    assert.equal(v.get('first_name'), 'Prateek');
    assert.equal(v.get('last_name'), 'Sharma');
    assert.equal(v.get('email_confirm'), 'prateek@example.com');
    assert.equal(v.get('dob_year'), '2002');
    assert.equal(v.set('password', 'hunter2'), false);
    assert.equal(v.set('otp', '123456'), false);
    assert.deepEqual(parseDate('12/05/2002'), { y: 2002, m: 5, d: 12 });
    assert.deepEqual(parseDate('12-May-2002'), { y: 2002, m: 5, d: 12 });
});

test('values: shaped to the box, or left when it does not fit', () => {
    assert.deepEqual(shape({ type: 'date' }, 'dob', '12/05/2002'), { value: '2002-05-12' });
    assert.deepEqual(shape({ type: 'text', placeholder: 'DD/MM/YYYY' }, 'dob', '2002-05-12'), { value: '12/05/2002' });
    assert.deepEqual(shape({ type: 'text', placeholder: 'mm-dd-yyyy' }, 'dob', '2002-05-12'), { value: '05-12-2002' });
    assert.deepEqual(shape({ type: 'tel', maxLength: 10 }, 'phone', '+91 98765 43210'), { value: '9876543210' });
    assert.deepEqual(shape({ type: 'tel', placeholder: '+91 XXXXX XXXXX' }, 'phone', '9876543210'), { value: '+91 9876543210' });
    const degrees = [{ value: '', text: '-- Select --' }, { value: '1', text: 'Bachelor of Technology' }, { value: '2', text: 'Bachelor of Science' }];
    assert.equal(pickOption(degrees, 'B.Tech').value, '1');
    const states = [{ value: 'AP', text: 'Andhra Pradesh' }, { value: 'TS', text: 'Telangana' }];
    assert.equal(pickOption(states, 'TS').text, 'Telangana');
    assert.equal(pickOption([{ value: 'a', text: 'Alpha' }, { value: 'b', text: 'Beta' }], 'Gamma'), undefined);
    assert.equal(shape({ type: 'text', maxLength: 5 }, 'college', 'JNTU Hyderabad'), undefined);
    assert.equal(dateFormatOf({ placeholder: 'yyyy-mm-dd' }), 'yyyy-mm-dd');
});

test('fill: a job form is planned, secrets and consent left alone, unknowns named', () => {
    const v = memoryVault(ME);
    v.addDoc({ kind: 'resume_file', path: 'C:/cv/frontend.pdf', name: 'frontend.pdf', tags: ['frontend', 'react'] });
    v.addDoc({ kind: 'resume_file', path: 'C:/cv/data.pdf', name: 'data.pdf', tags: ['data', 'analyst', 'sql'] });
    const form = [
        { id: 'a', label: 'Full Name', type: 'text', required: true },
        { id: 'b', label: 'Email', type: 'email', required: true },
        { id: 'c', label: 'Phone', type: 'tel', maxLength: 10 },
        { id: 'd', label: 'Password', type: 'password' },
        { id: 'e', label: 'Upload resume', type: 'file' },
        { id: 'f', label: 'I agree to the terms and privacy policy', type: 'checkbox' },
        { id: 'g', label: 'Expected CTC', type: 'text', required: true },
        { id: 'h', label: 'Degree', tag: 'select', options: [{ value: '', text: 'Select' }, { value: 'bt', text: 'Bachelor of Technology' }, { value: 'bs', text: 'B.Sc' }], value: '' },
        { id: 'i', label: 'Aadhaar Number', type: 'text' },
        { id: 'j', label: 'City', type: 'text', value: 'Pune' },
    ];
    const plan = planFill(form, { vault: v, context: 'Senior React Developer - frontend team' });
    const by = Object.fromEntries(plan.fills.map((x) => [x.id, x]));
    assert.equal(by.a.value, 'Prateek Kumar Sharma');
    assert.equal(by.b.value, 'prateek@example.com');
    assert.equal(by.c.value, '9876543210');
    assert.equal(by.e.file, 'C:/cv/frontend.pdf');
    assert.equal(by.h.option.value, 'bt');
    assert.ok(!by.d && !by.f && !by.i && !by.j);
    assert.ok(plan.untouched.some((u) => u.id === 'd'));
    assert.ok(plan.untouched.some((u) => u.id === 'f'));
    assert.ok(plan.untouched.some((u) => u.id === 'j' && /already/.test(u.reason)));
    assert.ok(plan.privateAsk.some((p) => p.id === 'i'));
    assert.ok(plan.ask.some((p) => p.id === 'g' && p.required));
    assert.match(planLine(plan), /^Fill 5 of 6 boxes\? 1 is yours to type \(1 needed\): Expected CTC\.$/);
    const withYes = planFill(form, { vault: v, context: 'data analyst', allowPrivate: true });
    assert.equal(withYes.fills.find((x) => x.id === 'i').value, '1234 5678 9012');
    assert.equal(withYes.fills.find((x) => x.id === 'e').file, 'C:/cv/data.pdf');
});

test('learn: new details proposed, odd labels learned from known values, corrections caught', () => {
    const v = memoryVault({ full_name: 'Prateek Sharma', college: 'JNTU Hyderabad', phone: '9876543210' });
    const finished = [
        { id: 'a', label: 'Name', value: 'Prateek Sharma' },
        { id: 'b', label: 'Name of your varsity', value: 'JNTU Hyderabad' },
        { id: 'c', label: 'Pin Code', value: '500081' },
        { id: 'd', label: 'Password', type: 'password', value: 'secret!' },
        { id: 'e', label: 'Why do you want to join Acme?', tag: 'textarea', value: 'I want to build tools that millions of small shops use every day.' },
        { id: 'f', label: 'Mobile', value: '9123456789' },
    ];
    const found = learnFromForm(finished, { vault: v, host: 'jobs.acme.in', fyxFilled: new Map([['a', { kind: 'full_name', value: 'Prateek Sharma' }], ['f', { kind: 'phone', value: '9876543210' }]]) });
    assert.deepEqual(found.labels.map((l) => [l.label, l.kind]), [['Name of your varsity', 'college']]);
    assert.ok(found.facts.some((f) => f.kind === 'pincode' && f.value === '500081' && !f.change));
    assert.ok(found.facts.some((f) => f.kind === 'phone' && f.change && f.value === '9123456789'));
    assert.ok(!found.facts.some((f) => f.kind === 'password'));
    assert.equal(found.answers.length, 1);
    keepLabels(v, found.labels);
    const next = planFill([{ id: 'x', label: 'Name of your varsity' }], { vault: v, host: 'jobs.acme.in' });
    assert.equal(next.fills[0].value, 'JNTU Hyderabad');
});

test('learn: details from what the person says', () => {
    const got = factsFromWords("Remember my PAN is ABCDE1234F. I was born on 12 May 2002; my father's name is Ramesh Sharma. Reach me at prateek@example.com");
    const by = Object.fromEntries(got.map((f) => [f.kind, f.value]));
    assert.equal(by.pan, 'ABCDE1234F');
    assert.equal(by.dob, '12 May 2002');
    assert.equal(by.father_name, 'Ramesh Sharma');
    assert.equal(by.email, 'prateek@example.com');
    assert.deepEqual(factsFromWords('my otp is 445566'), []);
});
