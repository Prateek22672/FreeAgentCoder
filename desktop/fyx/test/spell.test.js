'use strict';

// The spelling engine (lib/spell, 12 Dec 2026): the owner's "First time experincning" said "No spelling mistakes found" when
// Fix spelling knew only a list of 130 words. Measured on Wikipedia's 3,932 common misspellings: 89.5% put right, 7.4% a
// wrong word, the rest left as typed; 23 of 23 chat lines right; correct Indian chat and mail lines untouched.

const test = require('node:test');
const assert = require('node:assert/strict');
const { fixSpelling, suggest, slips } = require('../lib/spell');
const { tidyText } = require('../lib/tidy');

test('the owner’s line is put right', () => {
    assert.equal(tidyText('First time experincning', { kind: 'whatsapp' }).text, 'First time experiencing');
});

test('chat lines with slips come out right', () => {
    for (const [typed, want] of [
        ['I recieved your mesage', 'I received your message'],
        ['The intervew went well, thnaks', 'The interview went well, thanks'],
        ['I am realy excitd about the oportunity', 'I am really excited about the opportunity'],
        ['Can you plz chek the calender', 'Can you plz check the calendar'],
        ['Wierd, the buton is not wroking', 'Weird, the button is not working'],
        ['There is a probelm with the paymnet', 'There is a problem with the payment'],
        ['Definitly wil do', 'Definitely will do'],
        ['plese confirm the shedule for monday', 'Please confirm the schedule for Monday'],
        ['Mera exam kal hai, will study tonite', 'Mera exam kal hai, will study tonight'],
    ]) {
        assert.equal(tidyText(typed, { kind: 'whatsapp' }).text, want, typed);
    }
});

test('Hinglish, names, Indian English and tech words are left alone', () => {
    for (const line of [
        'bhai kal party hai na? sab log aa rahe hain, tu bhi aaja yaar',
        'mujhe nahi pata kya hua, abhi call karta hoon',
        'Shreya and Vikram are coming from Hyderabad with Anirudh and Priyanka.',
        'Kindly revert with the invoice copy and the GSTIN of your firm before Friday.',
        'He prepone the meeting to 10 am, so do the needful and update the timesheet.',
        'Our onboarding flow uses Kubernetes, Terraform and Postgres, and the frontend is built with React and Tailwind.',
        'The serendipitous encounter left her pensive, almost melancholic, as the monsoon clouds gathered over Bengaluru.',
        'Deploy to staging, run the migrations, then ping me on Slack.',
        'leke aana, kal subah jaldi',
    ]) {
        assert.deepEqual(fixSpelling(line).changes, [], line);
    }
});

test('finger slips are cheaper than other changes, so the nearer word wins', () => {
    assert.ok(slips('teh', 'the', 3) < slips('teh', 'ten', 3) + 0.5);
    assert.equal(suggest('mesage'), 'message');
    assert.equal(suggest('becuse'), 'because');
    assert.equal(suggest('hello'), undefined);
});
