'use strict';

// 12 Dec 2026 quality audit (design/QUALITY-AUDIT.md): the everyday lines that set off the wrong thing, each checked both ways.

const test = require('node:test');
const assert = require('node:assert/strict');
const { mailAsk, askAbout } = require('../lib/notForMe');
const { wantsJobHunt } = require('../lib/missions/jobs');
const { asksAboutTask, asksAboutAgents } = require('../lib/agent');
const { skipAsk, ruleOf } = require('../lib/autopilot');

const infosys = { uid: 11, subject: 'Infosys shortlist: candidates for the final round', from: 'Infosys Careers', label: 'Placement', headline: 'Shortlisted' };
const icici = { uid: 12, subject: 'Your ICICI credit card bank statement is ready', from: 'ICICI Bank', label: 'Bill', headline: 'Bill due' };
const accenture = { uid: 13, subject: 'Accenture interview: Associate Software Engineer', from: 'Accenture', label: 'Interview', headline: 'Interview Monday' };
const cards = [infosys, icici, accenture];

test('finding 3: file and app asks never take a mail off', () => {
    for (const line of ['remove duplicates from the candidates list', 'ignore the software update', 'remove the bank statement pdfs from downloads', 'hide the desktop icons', 'skip this song']) {
        assert.equal(mailAsk(line, cards), undefined, line);
    }
});

test('finding 3: naming the mail, or saying it is not yours, is sure; a bare shared word is asked first', () => {
    assert.deepEqual(mailAsk('remove the infosys mail', cards), { card: infosys, sure: true });
    assert.deepEqual(mailAsk('i did not apply to accenture', cards), { card: accenture, sure: true });
    assert.deepEqual(mailAsk('hide infosys', cards), { card: infosys, sure: false });
    assert.match(askAbout(infosys), /^Take the “Infosys shortlist: candidates for the final round” mail off your list\?$/);
    assert.match(askAbout({ subject: 'x'.repeat(30) + ' ' + 'y'.repeat(40) }), /…” mail/);
});

test('finding 6: only a request to hunt starts the job hunt', () => {
    for (const line of ['apply to jobs for me', 'find me a job', 'start my job hunt', 'apply for 5 internships in Bangalore', 'help me find a data analyst job', 'look for jobs in Pune']) {
        assert.equal(wantsJobHunt(line), true, line);
    }
    for (const line of ['remind me to apply for the TCS job tomorrow at 7pm', 'add a todo: apply to 3 internships on internshala', 'open naukri, I want to apply for jobs', 'how is my job hunt going?', 'note to apply for jobs later']) {
        assert.equal(wantsJobHunt(line), false, line);
    }
});

test('finding 11: job questions go to the agents, not the coding task', () => {
    for (const line of ['how is my job hunt going?', 'any update on my job applications?', 'is my job application done?']) {
        assert.equal(asksAboutTask(line), false, line);
        assert.equal(asksAboutAgents(line), true, line);
    }
    assert.equal(asksAboutTask('how far is the build?'), true);
    assert.equal(asksAboutAgents('how far is the build?'), false);
    assert.equal(asksAboutAgents('apply to jobs for me'), false);
});

test('finding 8: the "no" has to be on the skipping', () => {
    for (const line of ['I don’t like ads, skip them for me', "I don't like ads, skip them for me", 'never make me watch ads again, skip them', 'stop showing me ads, just skip', 'skip my yt ads']) {
        assert.equal(skipAsk(line)?.on, true, line);
    }
    for (const line of ['stop skipping ads', "don't skip my ads", 'turn off ad skip', 'no more skipping ads', 'skip ads off']) {
        assert.equal(skipAsk(line)?.on, false, line);
    }
});

test('findings 19 and 21: Indian sites open in one ask, and an everyday word alone opens nothing', () => {
    const { siteFor } = require('../lib/sites');
    for (const [line, label] of [['open swiggy', 'Swiggy'], ['open irctc', 'IRCTC'], ['open sbi', 'SBI Online'], ['open digilocker', 'DigiLocker'], ['open internshala', 'Internshala'], ['open jiocinema', 'JioHotstar'], ['swiggy', 'Swiggy']]) {
        assert.equal(siteFor(line, { inIndia: true })?.label, label, line);
    }
    assert.equal(siteFor('find biryani on swiggy', { inIndia: true })?.url, 'https://www.swiggy.com/search?query=biryani');
    for (const line of ['indeed', 'drive', 'translate']) {
        assert.equal(siteFor(line, { inIndia: true }), undefined, line);
    }
    assert.equal(siteFor('open google drive', { inIndia: true })?.label, 'Google Drive');
});

test('finding 18: Edge with several tabs open is still YouTube', () => {
    assert.equal(ruleOf('Kesariya - YouTube and 4 more pages - Personal - Microsoft​ Edge')?.id, 'youtube');
    assert.equal(ruleOf('Kesariya - YouTube - Google Chrome')?.id, 'youtube');
    assert.equal(ruleOf('Kesariya - YouTube - Opera')?.id, 'youtube');
    assert.equal(ruleOf('Inbox - Gmail - Google Chrome'), null);
});

test('finding 9: a rewrite that drops a name or a "not" is caught', () => {
    const { lostFacts } = require('../lib/tidy');
    assert.deepEqual(lostFacts("I can't come tomorrow, please tell Ravi sir", 'I can come tomorrow, please tell sir.'), ['Ravi', 'a “not”']);
    assert.deepEqual(lostFacts('Please do NOT share the file with Priya', 'Please share the file with Priya.'), ['a “not”']);
    assert.deepEqual(lostFacts('hi ravi, meeting at 4pm with Ankit and the TCS team', 'Hi Ravi, the meeting with Ankit and the TCS team is at 4pm.'), []);
    assert.deepEqual(lostFacts('Please tell Ravi I will not be coming', 'Please let Ravi know I won’t be coming.'), []);
    assert.deepEqual(lostFacts('I dont think we can make it by Friday', "I don't think we can make it by Friday."), []);
});

test('finding 15: only real apps get the app fix', () => {
    const skill = Object.values(require('../lib/work/system/skills-fixes.js')).flat().find((s) => s && s.id === 'app-not-opening');
    for (const line of ['excel formula not working', 'mic is not working in zoom', 'printer not working', 'youtube is not loading']) {
        assert.equal(skill.match(line), null, line);
    }
    for (const [line, app] of [['chrome is not opening', 'chrome'], ['vs code froze', 'vs code'], ['whatsapp khul nahi raha', 'whatsapp']]) {
        assert.equal(skill.match(line)?.params.app, app, line);
    }
});

test('finding 16: a detail is kept only when the value fits, and only the person\u2019s own', () => {
    const { factsFromWords } = require('../lib/work/forms/learn');
    assert.deepEqual(factsFromWords('my phone is not charging'), []);
    assert.deepEqual(factsFromWords("my mom's birthday is on 20 Dec"), []);
    assert.deepEqual(factsFromWords('my laptop is slow'), []);
    assert.deepEqual(factsFromWords('my phone number is 98765 43210'), [{ kind: 'phone', value: '98765 43210' }]);
    assert.deepEqual(factsFromWords("my father's name is Ramesh Kumar"), [{ kind: 'father_name', value: 'Ramesh Kumar' }]);
    assert.deepEqual(factsFromWords('i was born on 12 May 2002'), [{ kind: 'dob', value: '12 May 2002' }]);
});

test('finding 13: Hinglish requests, typed or in Devanagari, become the English ones the rules know', () => {
    const { toEnglish } = require('../lib/hinglish');
    for (const [said, english] of [
        ['youtube kholo', 'open youtube'], ['spotify chalao', 'open spotify'], ['volume badha do', 'volume up'], ['awaaz kam karo', 'volume down'],
        ['5 minute ka timer lagao', 'set a timer for 5 minutes'], ['paanch minute ka timer lagao', 'set a timer for 5 minutes'],
        ['kal mera exam hai kya', 'do I have an exam tomorrow?'], ['time kya hua hai', 'what time is it'], ['gaana band karo', 'pause'],
        ['kesariya youtube pe chalao', 'play kesariya on youtube'], ['yaar zara whatsapp khol do', 'open whatsapp'], ['agla gaana', 'next song'],
        ['यूट्यूब खोलो', 'open youtube'], ['आवाज़ कम करो', 'volume down'], ['पाँच मिनट का टाइमर लगाओ', 'set a timer for 5 minutes'],
        ['meri mummy ko call karna yaad dilana', 'remind me to meri mummy ko call karna'],
    ]) {
        assert.equal(toEnglish(said), english, said);
    }
    for (const said of ['what is kholo', 'I am going to do it', 'hello', 'open youtube', 'mujhe kal ke baare mein batao']) {
        assert.equal(toEnglish(said), said, said);
    }
});
