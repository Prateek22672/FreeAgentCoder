'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readInvoice, invoiceName, parseAmount, formatAmount, datesIn, gstinValid } = require('../lib/work/files/invoice');
const { nameFor, resumePerson, examOf } = require('../lib/work/files/names');

const ymd = (d) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : undefined);

// Texts shaped like what pdf.js gets out of real invoices and receipts.
const INVOICES = [
    {
        label: 'Amazon tax invoice (dd.mm.yyyy, Rs., GSTIN, sold-by line)',
        text: `Tax Invoice/Bill of Supply/Cash Memo
(Original for Recipient)
Sold By :
Cloudtail India Private Limited
Plot 12, Bengaluru, Karnataka
PAN No: AAQCS4259Q
GST Registration No: 27AAPFU0939F1ZV
Amazon.in
Billing Address :
Ananya Sharma
Order Number: 408-1234567-1234567
Invoice Number : KA-BLR1-1034
Invoice Date : 14.11.2026
Sl. No Description Unit Price Qty Net Amount
1 boAt Airdopes 141 | B0B1234 ₹1,100.85 1 ₹1,100.85
TOTAL: ₹198.15 ₹1,299.00
Amount in Words: One Thousand Two Hundred Ninety-nine only`,
        want: { number: 'KA-BLR1-1034', date: '2026-11-14', vendor: 'Amazon', total: 1299, currency: 'INR', gstin: '27AAPFU0939F1ZV', name: '2026-11-14 Amazon KA-BLR1-1034 ₹1,299.pdf' },
    },
    {
        label: 'Flipkart (dd-Mon-yyyy, Grand Total on the next line)',
        text: `Tax Invoice
Flipkart Internet Private Limited
Invoice No: FAG2X3K4L5
Invoice Date: 02-Nov-2026
Order ID: OD12345678901234
Product Title Qty Gross Amount
Realme Buds 1 2,499.00
Grand Total
₹ 2,499.00`,
        want: { number: 'FAG2X3K4L5', date: '2026-11-02', vendor: 'Flipkart', total: 2499, currency: 'INR' },
    },
    {
        label: 'Swiggy receipt (Rs, order id only, "Paid")',
        text: `Order Receipt
Swiggy
Order ID: 167234598712
Order placed: 20 November 2026, 9:14 PM
Item Total Rs 410.00
Delivery fee Rs 25.00
Taxes Rs 20.50
Amount Paid Rs 455.50`,
        want: { number: '167234598712', date: '2026-11-20', vendor: 'Swiggy', total: 455.5, currency: 'INR', name: '2026-11-20 Swiggy 167234598712 ₹455.50.pdf' },
    },
    {
        label: 'local shop bill (company line, 1,23,456 grouping, dd/mm/yy, INR after amount)',
        text: `Sharma Electronics Pvt. Ltd.
12 MG Road, Pune
GSTIN: 27AAPFU0939F1ZV
TAX INVOICE
Bill No.: SE/2026/0891
Date: 05/10/26
Bill To: Rahul Verma
LG Refrigerator 260L 1 1,23,456.00
Sub Total 1,04,623.73
CGST 9% 9,416.14
SGST 9% 9,416.14
Total Amount Payable 1,23,456.00 INR`,
        want: { number: 'SE/2026/0891', date: '2026-10-05', vendor: 'Sharma Electronics', total: 123456, currency: 'INR', name: '2026-10-05 Sharma Electronics SE-2026-0891 ₹1,23,456.pdf' },
    },
    {
        label: 'US software receipt ($, "Nov 3, 2026", mm/dd style)',
        text: `Receipt from GitHub, Inc.
Receipt #2026-1103-9981
Date paid Nov 3, 2026
GitHub Copilot Individual $10.00
Total $10.00
Amount paid $10.00`,
        want: { date: '2026-11-03', vendor: 'GitHub', total: 10, currency: 'USD', number: '2026-1103-9981' },
    },
    {
        label: 'electricity bill (Bill No, Amount Payable, Rs.)',
        text: `BESCOM
Bangalore Electricity Supply Company Limited
Electricity Bill
Bill No: 7700123456
Bill Date: 01/12/2026
Due Date: 15/12/2026
Units consumed 212
Net Amount Payable Rs. 1,834.00`,
        want: { number: '7700123456', date: '2026-12-01', total: 1834, currency: 'INR' },
    },
];

test('invoice: number, date, vendor, total, currency and GSTIN from real-shaped invoices', (t) => {
    let fields = 0;
    let right = 0;
    for (const c of INVOICES) {
        const r = readInvoice(c.text, 'invoice.pdf');
        assert.equal(r.invoice, true, `${c.label}: should read as an invoice`);
        for (const [k, v] of Object.entries(c.want)) {
            fields++;
            const got = k === 'date' ? ymd(r.date) : k === 'name' ? invoiceName(r, '.pdf') : r[k];
            if (got === v) {
                right++;
            } else {
                assert.fail(`${c.label}: ${k} = ${JSON.stringify(got)}, wanted ${JSON.stringify(v)}`);
            }
        }
    }
    t.diagnostic(`invoice fields: ${right}/${fields} right over ${INVOICES.length} invoices`);
});

test('invoice: things that are not invoices are not called invoices', () => {
    const notInvoices = [
        'Ananya Sharma\nResume\nExperience: 3 years\nSkills: SQL\nTotal experience 3 years',
        'The total number of students in the class is 45. Bill Gates spoke at the event on 12/11/2026.',
        'Offer Letter\nWe are pleased to offer you the position. CTC Rs. 12,00,000 per annum. Date of joining 01-Jan-2027.',
        '',
    ];
    for (const text of notInvoices) {
        assert.equal(readInvoice(text, 'document.pdf').invoice, false, text.slice(0, 40));
    }
    // An invoice missing its vendor is an invoice, but not sure enough to rename.
    const noVendor = readInvoice('TAX INVOICE\nInvoice No: 991\nDate: 03/11/2026\nGrand Total ₹ 500.00', 'scan.pdf');
    assert.equal(noVendor.invoice, true);
    assert.equal(noVendor.confident, false);
    assert.equal(invoiceName(noVendor, '.pdf'), undefined);
});

test('invoice: Indian amounts, dates and the GSTIN check digit', () => {
    assert.equal(parseAmount('1,23,456.00'), 123456);
    assert.equal(parseAmount('1.234,50'), 1234.5);
    assert.ok(Number.isNaN(parseAmount('12a')));
    assert.equal(formatAmount(123456, 'INR'), '1,23,456');
    assert.equal(formatAmount(12345678.5, 'INR'), '1,23,45,678.50');
    assert.equal(formatAmount(1234567, 'USD'), '1,234,567');
    const ds = datesIn('14-Nov-2026, 3/4/2026, 25/12/26, 2026-01-02, 5th March 2025, Nov 3, 2026').map((d) => ymd(d.date));
    assert.deepEqual(ds, ['2026-11-14', '2026-04-03', '2026-12-25', '2026-01-02', '2025-03-05', '2026-11-03']);
    assert.equal(datesIn('31/02/2026').length, 0);
    assert.equal(gstinValid('27AAPFU0939F1ZV'), true);
    assert.equal(gstinValid('27AAPFU0939F1ZW'), false);
    assert.equal(gstinValid('27AAPFU0939F1Z'), false);
});

test('names: resumes, marksheets and certificates are named only when sure', () => {
    const resume = 'ANANYA SHARMA\nananya@example.com | +91 98765 43210\nCareer Objective\nEducation\nB.Tech, 2024\nSkills\nSQL, Python\nProjects';
    assert.equal(resumePerson(resume), 'Ananya Sharma');
    assert.equal(nameFor('resume', resume, { ext: '.pdf', fileTime: new Date(2026, 10, 2).getTime() }).name, 'Resume - Ananya Sharma (2026-11).pdf');
    assert.equal(resumePerson('Name: rahul kumar verma\nExperience'), 'Rahul Kumar Verma');
    assert.ok(nameFor('resume', 'Curriculum Vitae\nExperience\n5 years in sales\nSkills', { ext: '.pdf' }).why);

    const marks = 'JAWAHARLAL NEHRU TECHNOLOGICAL UNIVERSITY\nGRADE CARD\nSemester IV Examination held in May 2023\nRoll No 19A31A0501\nSGPA 8.4';
    assert.equal(examOf(marks), 'Semester 4');
    assert.equal(nameFor('marksheet', marks, { ext: '.pdf', now: new Date(2026, 11, 9).getTime() }).name, 'Marksheet - Semester 4 (2023).pdf');
    assert.equal(nameFor('marksheet', 'CBSE Class XII Marks Statement 2021 Roll No 123', { ext: '.pdf', now: Date.now() }).name, 'Marksheet - Class 12 (2021).pdf');
    assert.match(nameFor('marksheet', 'Statement of marks, no exam named', { ext: '.pdf' }).why, /which exam/);

    const cert = 'Coursera\nCERTIFICATE OF COMPLETION\nThis is to certify that Ananya Sharma has successfully completed Machine Learning Specialization\nan online non-credit course authorized by Stanford\n12 March 2025';
    assert.equal(nameFor('certificate', cert, { ext: '.pdf' }).name, 'Certificate - Machine Learning Specialization - Coursera (2025-03).pdf');
    assert.ok(nameFor('certificate', 'Certificate\nThis is to certify that\nwith thanks', { ext: '.pdf' }).why);
});
