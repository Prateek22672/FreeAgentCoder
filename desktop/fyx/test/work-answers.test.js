'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createWork } = require('../lib/work');
const { createVault } = require('../lib/work/forms/vault');

function setup() {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'fyx-ans-'));
    const documents = path.join(home, 'Documents');
    fs.mkdirSync(documents);
    const write = (name, lines) => fs.writeFileSync(path.join(documents, name), lines.join('\n'));
    write('Asha_Resume.txt', ['Asha Rao', 'Education', 'B.Tech Computer Science', 'CGPA: 8.4', 'Projects', 'Library management portal in React and Node', 'Skills', 'Java, SQL, React']);
    write('car insurance.txt', ['Policy number 8841', 'Premium payable: Rs 12,400', 'Valid till: 12 May 2027']);
    write('recipe.txt', ['Lemon rice', 'Two cups of rice, one lemon']);
    let text;
    const vault = createVault({ load: () => text, save: (t) => { text = t; } });
    const work = createWork({ ctx: { fs: fs.promises, path, os, home, dirs: { documents }, now: () => Date.now(), vault, log: () => {} } });
    return { work, vault, home };
}

test('answers from the words inside their own files, naming the file', async (t) => {
    const { work, home } = setup();
    t.after(() => fs.rmSync(home, { recursive: true, force: true }));
    for (const [question, file, says] of [
        ['what is my cgpa', 'Asha_Resume.txt', /8\.4/],
        ['when does my insurance expire', 'car insurance.txt', /12 May 2027/],
        ['what projects are in my resume', 'Asha_Resume.txt', /Library management/],
        ['how much is my insurance premium', 'car insurance.txt', /12,400/],
    ]) {
        const out = await work.route(question);
        assert.equal(out && out.id, 'answer-from-files', question);
        assert.equal(out.choices[0].title, file, question);
        assert.match(out.reply, says, question);
    }
});

test('a saved detail is answered first; nothing found is passed on; other questions are left alone', async (t) => {
    const { work, vault, home } = setup();
    t.after(() => fs.rmSync(home, { recursive: true, force: true }));
    vault.set('phone', '9000000000');
    const out = await work.route('what is my mobile number');
    assert.match(out.reply, /9000000000/);
    assert.equal(await work.route('what is my blood group'), undefined);
    for (const other of ['what is the capital of france', 'what is in my mail', 'why is my laptop slow', 'what do i have today', 'is my build done', 'what is my wifi password']) {
        const hit = await work.route(other);
        assert.notEqual(hit && hit.id, 'answer-from-files', other);
    }
});

const { createMeaning } = require('../lib/work/admin/meaning/model');
const MODELS = path.join(__dirname, '..', 'models');

test('by meaning: a question worded unlike the file still finds it', { skip: !createMeaning({ dir: MODELS }).available() }, async (t) => {
    const { home } = setup();
    const meaning = createMeaning({ dir: MODELS });
    t.after(async () => {
        await meaning.close();
        fs.rmSync(home, { recursive: true, force: true });
    });
    const work = createWork({ ctx: { fs: fs.promises, path, os, home, dirs: { documents: path.join(home, 'Documents') }, vault: createVault({ load: () => undefined, save: () => {} }), meaning, log: () => {} } });
    const out = await work.route('when do i have to renew my car cover');
    assert.equal(out.choices[0].title, 'car insurance.txt');
    assert.equal(await work.route('how much is my home loan emi'), undefined);
});
