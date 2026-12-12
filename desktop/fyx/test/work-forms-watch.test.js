'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createFormWatch } = require('../lib/work/forms/watch');
const { createVault } = require('../lib/work/forms/vault');

const CHROME = 'Job application - Google Chrome';
const box = (id, label, value = '', type = 'text') => ({ id, label, value, type, tag: 'input', visible: true });
const emptyForm = () => [box('1', 'Full name'), box('2', 'Email', '', 'email'), box('3', 'Mobile number', '', 'tel'), box('4', 'Password', '', 'password')];

function setup(fields, buttons = { upload: false, submit: true }) {
    let text;
    const vault = createVault({ load: () => text, save: (t) => { text = t; } });
    const page = { fields };
    const saved = [];
    let clock = 0;
    const watch = createFormWatch({ read: async () => ({ fields: page.fields.map((f) => ({ ...f })) }), page: async () => buttons, vault: () => vault, saved: (n) => saved.push(n), now: () => clock });
    const look = async (ms = 6000, title = CHROME) => {
        clock += ms;
        return watch.tick({ hwnd: 7 }, title);
    };
    return { vault, page, saved, watch, look };
}

test('with nothing saved: says so, then keeps what is typed once it stays the same', async () => {
    const { vault, page, saved, look } = setup(emptyForm());
    assert.equal(await look(), null);
    const offer = await look();
    assert.deepEqual(offer.items, [{ a: 'fillresume', label: 'Fill from resume' }]);

    page.fields[1].value = 'asha.r@gma';
    await look();
    await look();
    assert.deepEqual(saved, [], 'half an address is not kept');

    page.fields[1].value = 'asha.r@gmail.com';
    page.fields[0].value = 'Asha Rao';
    page.fields[3].value = 'hunter22secret';
    await look();
    await look();
    assert.equal(vault.get('email'), 'asha.r@gmail.com');
    assert.equal(vault.get('full_name'), 'Asha Rao');
    assert.ok(!JSON.stringify(vault.facts()).includes('hunter22secret'), 'a password is never kept');
});

test('what the site had already put in the boxes is not saved, and saved details are not overwritten', async () => {
    const fields = emptyForm();
    fields[0].value = 'Someone Else';
    const { vault, page, look } = setup(fields);
    vault.set('mobile', '9000000000');
    vault.set('phone', '9000000000');
    await look();
    await look();
    page.fields[2].value = '9111111111';
    await look();
    await look();
    assert.equal(vault.get('full_name'), undefined);
    assert.ok(JSON.stringify(vault.facts()).includes('9000000000'));
    assert.ok(!JSON.stringify(vault.facts()).includes('9111111111'));
});

test('offers to fill what it knows; hidden away from the form; "Not now" ends it', async () => {
    const { vault, watch, look } = setup(emptyForm());
    vault.set('full_name', 'Asha Rao');
    vault.set('email', 'asha.r@gmail.com');
    await look();
    const offer = await look();
    assert.deepEqual(offer.items, [{ a: 'fillform', label: 'Fill 2' }]);
    assert.equal(await watch.tick({ hwnd: 9 }, 'main.js - Visual Studio Code'), null);
    assert.ok(await look(500), 'back on the form, the button is there again');
    assert.deepEqual([offer.hwnd, offer.title], [7, CHROME]);
    assert.equal(watch.answer(offer.id, 'fillform').say, 'fill this form');
    assert.ok(await look(), 'after filling it stays: there may be a file to attach');
    assert.equal(watch.answer(offer.id, 'close'), null);
    assert.equal(await look(), null);
});

test('a form already filled in, with an upload box, still gets the button', async () => {
    const filled = [box('1', 'Experience', 'No', 'radio'), box('2', 'Notice period', 'x', 'radio')];
    const { watch, look } = setup(filled, { upload: true, submit: true });
    await look();
    const offer = await look();
    assert.deepEqual(offer.items, [{ a: 'attach', label: 'Attach resume' }]);
    assert.equal(watch.answer(offer.id, 'attach').say, 'upload my resume here');
});

test('a search box or a login is not a form', async () => {
    const { look } = setup([box('1', 'Search'), box('2', 'Email', '', 'email'), box('3', 'Password', '', 'password')]);
    await look();
    assert.equal(await look(), null);
});

// 12 Dec 2026, the owner: the button "is coming everywhere it sees the text field". Pages that are NOT forms, and ones that are.
const { isForm } = require('../lib/work/forms/watch');
const { planFill } = require('../lib/work/forms/fill');

function verdict(fields, buttons, title, saved = {}) {
    let text;
    const vault = createVault({ load: () => text, save: (t) => { text = t; } });
    Object.entries(saved).forEach(([k, v]) => vault.set(k, v));
    return isForm(fields, planFill(fields, { vault, host: '' }), buttons, title);
}

test('WhatsApp Web, a message box and an Attach button, is not a form', () => {
    const fields = [box('1', 'Search or start a new chat'), box('2', 'Type a message')];
    assert.equal(verdict(fields, { upload: true, submit: false }, 'WhatsApp - Google Chrome'), false);
    assert.equal(verdict(fields, { upload: true, submit: false }, '(3) Prateek - Google Chrome'), false, 'even with a title that does not say so');
});

test('a Microsoft "Enter your code" page, a code box and a tick, is not a form', () => {
    const fields = [box('1', 'Code'), { ...box('2', "Don't ask again on this device", '', 'checkbox'), checked: false }];
    assert.equal(verdict(fields, { upload: false, submit: true }, 'Sign in to your account - Microsoft Edge'), false);
    assert.equal(verdict([box('1', 'Enter the code we sent to your phone')], { upload: false, submit: true }, 'Verify - Google Chrome'), false);
});

test('a login, a search, a chat with an AI and a mail compose are not forms', () => {
    assert.equal(verdict([box('1', 'Email', '', 'email'), box('2', 'Password', '', 'password')], { submit: true }, 'Sign in - Google Chrome'), false);
    assert.equal(verdict([box('1', 'Search Google or type a URL')], {}, 'New Tab - Google Chrome'), false);
    assert.equal(verdict([box('1', 'Ask anything')], { upload: true }, 'ChatGPT - Google Chrome'), false);
    const mail = [box('1', 'To', '', 'email'), box('2', 'Subject'), box('3', 'Message Body')];
    assert.equal(verdict(mail, { upload: true, submit: false }, 'Inbox (4) - asha@gmail.com - Gmail - Google Chrome', { full_name: 'Asha Rao', email: 'asha@gmail.com' }), false);
});

test('real forms still are: a Google Form, a job application, an admission form, a contact form', () => {
    const google = [box('1', 'Your name'), box('2', 'Email', '', 'email'), box('3', 'Why do you want to join?'), box('4', 'What did you build last?')];
    assert.equal(verdict(google, { upload: false, submit: true }, 'Volunteer sign-up - Google Forms - Google Chrome'), true);
    const job = [box('1', 'Full name'), box('2', 'Email', '', 'email'), box('3', 'Mobile number', '', 'tel')];
    assert.equal(verdict(job, { upload: true, submit: true }, 'Software engineer - Careers - Microsoft Edge'), true);
    const admission = [box('1', 'Candidate name'), box('2', 'Date of birth'), box('3', "Father's name"), box('4', 'Mobile number', '', 'tel'), box('5', 'Email', '', 'email')];
    assert.equal(verdict(admission, { upload: false, submit: true }, 'Online admission 2027 - Google Chrome'), true);
    const contact = [box('1', 'Name'), box('2', 'Email', '', 'email'), box('3', 'Message')];
    assert.equal(verdict(contact, { upload: false, submit: true }, 'Contact us - Google Chrome'), true);
});

test('one box and a Submit, or an upload button by itself, is not enough', () => {
    assert.equal(verdict([box('1', 'Enter your email', '', 'email')], { submit: true }, 'Newsletter - Google Chrome'), false);
    assert.equal(verdict([], { upload: true, submit: false }, 'Photos - Google Chrome'), false);
});

test('nothing to fill and nothing typed: no button at all; once something is saved it says what, with See', async () => {
    // The owner's review page (12 Dec 2026): every box already filled, and only "Saving what you type" on it.
    const fields = [box('1', 'Full name', 'Asha Rao'), box('2', 'Email', 'asha.r@gmail.com', 'email'), box('3', 'Mobile number', '9000000000', 'tel')];
    const { page, watch, look } = setup(fields);
    await look();
    assert.equal(await look(), null, 'no button that only says it is saving');
    page.fields[2].value = '9111111111';
    await look();
    const offer = await look();
    assert.equal(offer.note, 'Saved your phone number for next time');
    assert.deepEqual(offer.items, [{ a: 'seesaved', label: 'See' }]);
    assert.ok(!offer.note.includes('9111111111'), 'the value itself is never on the button');
    assert.deepEqual(watch.answer(offer.id, 'seesaved'), { open: 'vault' });
    assert.equal(await look(), null, 'after See it goes');
});

test('the saved note names details, not values, and goes after a while', async () => {
    const { savedWords } = require('../lib/work/forms/watch');
    assert.equal(savedWords([{ kind: 'email' }, { kind: 'phone' }], []), 'your email and phone number');
    assert.equal(savedWords([{ kind: 'full_name' }, { kind: 'email' }], [{}, {}]), 'your name, email and 2 answers');
    assert.equal(savedWords([], [{}]), 'an answer');
    const fields = [box('1', 'Full name', 'Asha Rao'), box('2', 'Email', 'asha.r@gmail.com', 'email'), box('3', 'Mobile number', '9000000000', 'tel')];
    const { page, look } = setup(fields);
    await look();
    await look();
    page.fields[2].value = '9111111111';
    await look();
    assert.ok((await look()).note);
    assert.equal(await look(13000), null);
});

// 12 Dec 2026, the owner's screenshot: "Attach resume" on a ChatGPT page, and "fill this form" there ending in "Nothing here Fyx knows yet".
// A ChatGPT tab is named after the conversation, so the title cannot say it is a chat; the page's own small print does.
const { toFields, isChatPage } = require('../lib/work/forms/uia');

test('an AI chat is known by its small print or its New chat link, whatever its tab is called', () => {
    const text = (name, ct = 'Text') => ({ i: 0, p: -1, ct, lct: ct, name, aid: '', help: '', en: true, r: [0, 0, 10, 10], pw: false, req: false, id: 'x' });
    assert.equal(isChatPage([text('ChatGPT can make mistakes. Check important info.')]), true);
    assert.equal(isChatPage([text('Claude can make mistakes. Please double-check responses.')]), true);
    assert.equal(isChatPage([text('Gemini can make mistakes, including about people, so double-check it.')]), true);
    assert.equal(isChatPage([text('New chat', 'Hyperlink')]), true, 'the sidebar link, read early on a long chat');
    assert.equal(isChatPage([text('Contact us'), text('We reply within two days')]), false);
    assert.equal(isChatPage([text('Large language models can make mistakes, which is why this long paragraph about them in an article is not the small print of a chat page and goes on and on.')]), false, 'a paragraph in an article');
    assert.equal(toFields([text('ChatGPT can make mistakes. Check important info.')]).chat, true);
    assert.equal(toFields([text('Full name')]).chat, false);
});

test('a chat page gets no form button, even with several boxes, an upload button and a Send; the same boxes on a real page do', async () => {
    const fields = [box('1', 'Edit message'), box('2', 'Name this chat'), box('3', 'Feedback')];
    const run = async (chat) => {
        let text;
        let clock = 0;
        const watch = createFormWatch({ read: async () => ({ fields: fields.map((f) => ({ ...f })), chat }), page: async () => ({ upload: true, submit: true }), vault: () => createVault({ load: () => text, save: (t) => { text = t; } }), now: () => clock });
        await watch.tick({ hwnd: 5 }, 'Select Design Settings - Google Chrome');
        clock += 6000;
        return watch.tick({ hwnd: 5 }, 'Select Design Settings - Google Chrome');
    };
    assert.equal(await run(true), null, 'a chat: no button, and no "Attach resume"');
    assert.ok(await run(false), 'the same boxes on a page that is not a chat are a form');
});

test('"fill this form" on a chat says it is a chat; on a page with only a search box it says there is no form', async () => {
    const fillForm = require('../lib/work/forms/skills').find((s) => s.id === 'fill-form');
    const vault = createVault({ load: () => undefined, save: () => {} });
    vault.set('full_name', 'Asha Rao');
    vault.set('email', 'asha.r@gmail.com');
    vault.set('phone', '9000000000');
    const ctx = (read) => ({ target: { hwnd: 5, title: 'Select Design Settings - Google Chrome' }, hand: { read: async () => ({ members: new Map(), ...read }) }, vault });
    await assert.rejects(fillForm.plan({ hint: [] }, ctx({ fields: [box('1', 'Ask anything')], chat: true })), /chat.*not a form/);
    const none = await fillForm.plan({ hint: [] }, ctx({ fields: [box('1', 'Search')], chat: false }));
    assert.equal(none.needsOk, false);
    assert.match(none.summary, /can.t see a form/);
    assert.ok(!/Nothing here Fyx knows/.test(none.summary));
    const real = await fillForm.plan({ hint: [] }, ctx({ fields: [box('1', 'Full name'), box('2', 'Email', '', 'email')], chat: false }));
    assert.equal(real.needsOk, true, 'a real form is still filled');
});
