'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const J = require('../lib/missions/jobs');
const { createMissions, createRunner } = require('../lib/missions');

const NOW = Date.parse('2026-12-12T10:00:00Z');

test('each job board is read into the same plain job cards, with safe links only', () => {
    const gh = J.normalize('greenhouse', 'stripe', { jobs: [{ id: 7, title: 'Frontend Engineer', location: { name: 'Bengaluru, India' }, absolute_url: 'https://stripe.com/jobs/7', updated_at: '2026-12-10T00:00:00Z' }] });
    assert.equal(gh[0].apply, 'https://job-boards.greenhouse.io/stripe/jobs/7');
    assert.equal(gh[0].company, 'Stripe');
    const lv = J.normalize('lever', 'cred', [{ id: 'a1', text: 'Backend Engineer', hostedUrl: 'https://jobs.lever.co/cred/a1', categories: { location: 'Bangalore' }, workplaceType: 'onsite', createdAt: NOW }]);
    assert.equal(lv[0].apply, 'https://jobs.lever.co/cred/a1/apply');
    assert.equal(lv[0].company, 'CRED');
    const ab = J.normalize('ashby', 'posthog', { jobs: [{ id: 'x', title: 'Product Engineer', location: 'Remote', isRemote: true, jobUrl: 'https://jobs.ashbyhq.com/posthog/x', publishedAt: '2026-12-01' }, { id: 'y', title: 'Hidden', isListed: false, jobUrl: 'https://jobs.ashbyhq.com/posthog/y' }] });
    assert.equal(ab.length, 1);
    assert.equal(ab[0].apply, 'https://jobs.ashbyhq.com/posthog/x/application');
    assert.equal(J.normalize('lever', 'x', [{ id: 'b', text: 'Bad', hostedUrl: 'javascript:alert(1)' }]).length, 0, 'a link that is not https is dropped');
});

test('a broken board is counted, not waited on, and the rest still come back', async () => {
    const getJson = async (url) => {
        if (url.includes('cred')) {
            throw new Error('down');
        }
        return url.includes('lever') ? [] : { jobs: [] };
    };
    const out = await J.findJobs(getJson, { boards: { lever: ['cred', 'zeta'], greenhouse: ['stripe'] } });
    assert.equal(out.boards, 3);
    assert.deepEqual(out.failed, ['cred']);
});

test('jobs match the roles, level and places asked for, and nothing else', () => {
    const b = J.briefOf({ roles: 'frontend developer, react', places: 'Bangalore', remote: true, level: 'entry', cap: 10 });
    const job = (title, place, extra = {}) => ({ src: 'greenhouse', board: 'acme', id: title + place, company: 'Acme', title, place, at: NOW, ...extra });
    assert.ok(J.scoreJob(b, job('Front-End Engineer', 'Bengaluru, India'), NOW) > 0, 'front-end is frontend; Bangalore is Bengaluru');
    assert.ok(J.scoreJob(b, job('React Developer', 'Remote - India'), NOW) > 0);
    assert.equal(J.scoreJob(b, job('Senior Frontend Engineer', 'Bengaluru'), NOW), 0, 'entry level leaves senior out');
    assert.equal(J.scoreJob(b, job('Frontend Engineer', 'Remote - US'), NOW), 0, 'remote abroad is not for them');
    assert.equal(J.scoreJob(b, job('Frontend Engineer', 'London, UK'), NOW), 0);
    assert.equal(J.scoreJob(b, job('Account Executive', 'Bengaluru'), NOW), 0, 'another role');
    assert.equal(J.scoreJob(J.briefOf({ roles: 'software engineer', level: 'intern' }), job('Software Engineer', 'India'), NOW), 0, 'interns get internships only');
    assert.ok(J.scoreJob(J.briefOf({ roles: 'software engineer', level: 'intern' }), job('Software Engineer Intern', 'Bengaluru, India'), NOW) > 0);
    assert.ok(J.scoreJob(J.briefOf({ roles: 'developer' }), job('Backend Developer', 'Pune, India'), NOW) > 0, 'a bare "developer" takes any developer job in India');
});

test('audit 12 (12 Dec, live boards): languages, SDE, testing and two-word roles match what they mean', () => {
    const job = (title, place) => ({ src: 'greenhouse', board: 'acme', id: title + place, company: 'Acme', title, place, at: NOW });
    const java = J.briefOf({ roles: 'Java developer', places: 'Bengaluru', level: 'entry' });
    const named = J.scoreJob(java, job('Backend Engineer (Java)', 'Bengaluru, India'), NOW);
    const plain = J.scoreJob(java, job('Software Engineer, Payments', 'Bangalore'), NOW);
    assert.ok(plain > 0, 'titles rarely name the language: a software role fits a Java developer');
    assert.ok(named > plain, 'and one that names Java comes first');
    assert.equal(J.scoreJob(java, job('Site Reliability Engineer', 'Bengaluru, India'), NOW), 0, 'SRE is not a Java developer job');
    const sde = J.briefOf({ roles: 'SDE', places: 'Bangalore', level: 'entry' });
    assert.equal(J.scoreJob(sde, job('Solutions Engineer', 'Bengaluru, India'), NOW), 0, 'a sales role is not SDE');
    assert.equal(J.scoreJob(sde, job('Demo Engineering Developer', 'Bengaluru, India'), NOW), 0);
    assert.ok(J.scoreJob(sde, job('Software Development Engineer', 'Bengaluru, India'), NOW) > 0);
    const qa = J.briefOf({ roles: 'Testing', level: 'any' });
    assert.ok(J.scoreJob(qa, job('SDET II', 'Bangalore, Karnataka, India'), NOW) > 0, 'testing is QA is SDET');
    assert.ok(J.scoreJob(qa, job('Quality Assurance Engineer', 'Bangalore, India'), NOW) > 0);
    const pm = J.briefOf({ roles: 'Product manager', level: 'any' });
    assert.ok(J.scoreJob(pm, job('Product Manager II', 'Bengaluru, India'), NOW) > 0);
    assert.equal(J.scoreJob(pm, job('Product Marketing Manager', 'Bengaluru, India'), NOW), 0, 'a two-word role is said together');
    const fe = J.briefOf({ roles: 'Frontend developer', level: 'any' });
    assert.equal(J.scoreJob(fe, job('Web Graphic Designer', 'Noida, India'), NOW), 0, 'a developer role needs a title that builds');
    const py = J.briefOf({ roles: 'Python developer', level: 'intern' });
    assert.ok(J.scoreJob(py, job('Software Engineer (UI) - Winter Intern', 'Bangalore'), NOW) > 0, 'a city alone is in India');
    assert.equal(J.scoreJob(java, job('Software Engineer, Observability (Japan, Singapore)', 'Remote, APAC'), NOW), 0, 'a title naming other countries is not remote for India');
});

test('picks are best first, at most two a company, never one already applied to', () => {
    const b = J.briefOf({ roles: 'engineer', places: 'Bengaluru', cap: 5 });
    const jobs = [['a', 'Software Engineer'], ['b', 'Software Engineer, Payments'], ['c', 'Software Engineer, Search'], ['d', 'Software Engineer']].map(([id, title]) => ({ src: 'lever', board: 'one', id, company: 'One', title, place: 'Bengaluru', at: NOW }))
        .concat({ src: 'lever', board: 'two', id: 'z', company: 'Two', title: 'Software Engineer', place: 'Bengaluru', at: NOW });
    const done = new Set(['lever:two:z']);
    const out = J.pickJobs(b, jobs, done, NOW);
    assert.equal(out.matched, 4, 'the same opening posted twice (a and d) is one job');
    assert.equal(out.already, 1);
    assert.equal(out.picked.length, 2, 'two from One; Two was already applied to');
    assert.ok(out.picked.every((j) => j.board === 'one'));
});

test('sites that ban bots are only opened, with the search filled in', () => {
    const links = J.assistLinks(J.briefOf({ roles: 'Frontend Developer', places: 'Bengaluru', level: 'intern', assist: ['linkedin', 'naukri', 'internshala', 'evil'] }));
    assert.deepEqual(links.map((l) => l.name), ['LinkedIn', 'Naukri', 'Internshala']);
    assert.match(links[0].url, /^https:\/\/www\.linkedin\.com\/jobs\/search\/\?keywords=Frontend%20Developer&location=Bengaluru&f_E=1$/);
    assert.equal(links[1].url, 'https://www.naukri.com/frontend-developer-jobs-in-bengaluru');
    assert.equal(links[2].url, 'https://internshala.com/internships/frontend-developer-internship');
});

test('the page is read for a sent application, a closed job and a person’s step', () => {
    assert.equal(J.pageState({ text: 'Thank you for applying to Stripe! We will be in touch.' }), 'sent');
    assert.equal(J.pageState({ text: 'Thank you for applying', fields: 12 }), '', 'a form that thanks you in advance is not sent');
    assert.equal(J.pageState({ text: 'Apply', captcha: true }), 'captcha');
    assert.equal(J.pageState({ text: 'Please sign in to continue', password: true }), 'login');
    assert.equal(J.pageState({ text: 'Enter the verification code we sent to your email' }), 'code');
    assert.equal(J.pageState({ text: 'This job is no longer accepting applications.' }), 'closed');
    assert.equal(J.pageState({ text: 'First name Last name Email Resume', fields: 8 }), '');
    assert.ok(J.ONLY_YOU.test('I agree to the Terms and the Privacy Policy'));
    assert.ok(J.ONLY_YOU.test('Please review our AI policy for applications'));
    assert.ok(J.ONLY_YOU.test('Gender'));
    assert.ok(J.ONLY_YOU.test('Why do you want to join Stripe?'));
    assert.ok(!J.ONLY_YOU.test('LinkedIn profile'));
});

// ---- the runner, with a pretend browser ------------------------------------------------------------------------

function rig(pages, brief = {}, extra = {}) {
    const saved = [];
    const store = createMissions({ load: () => undefined, save: () => {}, now: () => NOW });
    const calls = [];
    let page = 0;
    const browser = {
        open: async (url) => {
            calls.push(['open', url]);
            page = 0;
            return { ok: true };
        },
        look: async () => (typeof pages.look === 'function' ? pages.look(page, calls) : pages.look[Math.min(page, pages.look.length - 1)]),
        form: async () => pages.form(page),
        apply: async (fills) => {
            calls.push(['apply', fills]);
            page = Math.max(page, 1);
            return fills.map((f) => ({ id: f.id, ok: true }));
        },
        submit: async () => {
            calls.push(['submit']);
            page = 2;
            return { ok: true };
        },
        clickApply: async () => calls.push(['clickApply']),
        mark: async (ids) => calls.push(['mark', ids]),
        front: async () => calls.push(['front']),
        close: async () => calls.push(['close']),
    };
    const vault = { answerFor: () => undefined, addAnswer: (q, a) => saved.push([q, a]), get: (k) => (extra.facts || {})[k] };
    const planFill = (fields) => ({ fills: fields.filter((f) => f.fyx || f.fyxFile).map((f) => (f.fyxFile ? { id: f.id, label: f.label, file: f.fyxFile, kind: 'resume_file' } : { id: f.id, label: f.label, value: f.fyx })), ask: [] });
    const alreadyAnswered = (f) => !!String(f.value || '').trim() || !!f.checked;
    const job = { src: 'lever', board: 'one', id: '1', company: 'One', title: 'Software Engineer', place: 'Bengaluru', at: NOW, apply: 'https://jobs.lever.co/one/1/apply', view: 'https://jobs.lever.co/one/1' };
    const getJson = async () => [{ id: '1', text: job.title, hostedUrl: job.view, categories: { location: 'Bengaluru' } }];
    const readFile = extra.readFile || (async () => undefined);
    const runner = createRunner({ store, getJson, boards: { lever: ['one'] }, browser, vault, planFill, alreadyAnswered, readFile, openOutside: (u) => calls.push(['outside', u]), sleep: () => Promise.resolve() });
    const m = store.make('jobs', J.briefOf({ roles: 'software engineer', places: 'Bengaluru', cap: 5, ...brief }));
    return { store, runner, m, calls, saved, boards: { lever: ['one'] } };
}

const formFields = (filled) => [
    { id: 'f1', label: 'Full name', fyx: 'Asha Rao', value: filled ? 'Asha Rao' : '', required: true },
    { id: 'f2', label: 'Email', fyx: 'asha@example.com', value: filled ? 'asha@example.com' : '', required: true },
    { id: 'f3', label: 'Resume', type: 'file', value: filled ? 'cv.pdf' : '', required: false },
];

async function until(fn, ms = 2000) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
        if (fn()) {
            return;
        }
        await new Promise((r) => setTimeout(r, 5));
    }
    throw new Error('timed out');
}

test('it fills, waits for the yes, sends, and counts it applied only after the thank-you page', async () => {
    const r = rig({ look: [{ text: 'Apply for this job' }, { text: 'Apply', fields: 3 }, { text: 'Thank you for applying!' }], form: (p) => ({ host: 'jobs.lever.co', fields: formFields(p >= 1) }) });
    const running = r.runner.run(r.m);
    await until(() => r.m.ask && r.m.ask.kind === 'send');
    assert.ok(!r.calls.some((c) => c[0] === 'submit'), 'nothing is sent before the yes');
    assert.equal(r.m.state, 'waiting');
    assert.ok(r.runner.act(r.m.id, 'send'));
    await running;
    assert.equal(r.m.state, 'done');
    assert.equal(r.store.counts(r.m).sent, 1);
    assert.equal(r.m.items[0].state, 'sent');
    assert.ok(r.calls.some((c) => c[0] === 'close'), 'its window closes at the end');
});

test('a question only the person can answer is outlined on the page and kept for next time', async () => {
    const fields = (p) => [
        ...formFields(p >= 1),
        { id: 'q1', label: 'Are you authorised to work in India?', tag: 'select', options: [{ value: '', text: 'Select' }, { value: 'y', text: 'Yes' }], value: p >= 3 ? 'y' : '', required: true },
        { id: 'q2', label: 'I agree to the privacy policy', type: 'checkbox', checked: p >= 3, required: true },
    ];
    let p = 0;
    const r = rig({ look: [{ text: 'Apply' }, { text: 'Apply', fields: 5 }, { text: 'Thank you for applying!' }], form: (x) => ({ host: 'h', fields: fields(Math.max(x, p)) }) }, { submit: 'auto' });
    const running = r.runner.run(r.m);
    await until(() => r.m.ask && r.m.ask.kind === 'questions');
    const mark = r.calls.find((c) => c[0] === 'mark');
    assert.deepEqual(mark[1], ['q1', 'q2']);
    p = 3;
    r.runner.act(r.m.id, 'continue');
    await running;
    assert.deepEqual(r.saved, [['Are you authorised to work in India?', 'Yes']], 'the work question is kept; the privacy tick never is');
    assert.equal(r.store.counts(r.m).sent, 1);
});

test('a login stops it for the person; Skip moves on; Stop ends it with honest counts', async () => {
    const r = rig({ look: [{ text: 'Please sign in to continue', password: true }], form: () => ({ host: 'h', fields: [] }) });
    const running = r.runner.run(r.m);
    await until(() => r.m.ask && r.m.ask.kind === 'login');
    assert.ok(r.calls.some((c) => c[0] === 'front'), 'the page is brought forward for them');
    r.runner.act(r.m.id, 'stop');
    await running;
    assert.equal(r.m.state, 'stopped');
    assert.equal(r.m.items[0].state, 'queued', 'a job it did not finish is not counted as failed');
    assert.equal(r.store.counts(r.m).sent, 0);
});

test('no thank-you page means it asks, and "no" counts as not gone through', async () => {
    const r = rig({ look: [{ text: 'Apply' }, { text: 'Apply', fields: 3 }, { text: 'Please fix the errors below', fields: 3 }], form: (p) => ({ host: 'h', fields: formFields(p >= 1) }) }, { submit: 'auto' });
    const running = r.runner.run(r.m);
    await until(() => r.m.ask && r.m.ask.kind === 'confirm', 8000);
    r.runner.act(r.m.id, 'sent-no');
    await running;
    assert.equal(r.m.items[0].state, 'failed');
    assert.equal(r.store.counts(r.m).failed, 1);
});

test('"years of experience" asked as ranges gets the range the saved years fall in, and nothing that does not fit', () => {
    const o = (...t) => t.map((text, i) => ({ value: String(i), text }));
    assert.equal(J.yearsChoice(o('0-1 years', '2 - 4 years', '5+ years'), '2').text, '2 - 4 years');
    assert.equal(J.yearsChoice(o('0-1 years', '2 - 4 years', '5+ years'), '7 years').text, '5+ years');
    assert.equal(J.yearsChoice(o('Less than 1 year', '1 to 3 years', 'More than 3 years'), '3').text, '1 to 3 years');
    assert.equal(J.yearsChoice(o('Less than 1 year', '1 to 3 years', 'More than 3 years'), '0').text, 'Less than 1 year');
    assert.equal(J.yearsChoice(o('Fresher', '1', '2', '3+'), '0').text, 'Fresher');
    assert.equal(J.yearsChoice(o('Fresher', '1', '2', '3+'), '2').text, '2');
    assert.equal(J.yearsChoice(o('Yes', 'No'), '2'), undefined, 'a list that is not about years is left alone');
    assert.equal(J.yearsChoice(o('0-1 years', '2-4 years'), ''), undefined, 'no saved years, no answer');
    assert.ok(J.YEARS_ASKED.test('Please indicate your experience in number of years'));
    assert.ok(J.YEARS_ASKED.test('What is your total years of experience?'));
    assert.ok(!J.YEARS_ASKED.test('Years at your current company'));
});

test('the resume goes first and the page gets to finish reading it; an "autofill" upload is never used; an emptied box is typed again', async () => {
    let busyLooks = 0;
    const fields = () => {
        const applies = r.calls.filter((c) => c[0] === 'apply').length;
        return [
        { id: 'auto', label: 'Autofill from resume', type: 'file', fyxFile: 'C:/cv.pdf', value: '' },
        { id: 'cv', label: 'Resume', type: 'file', fyxFile: 'C:/cv.pdf', value: applies >= 1 ? 'cv.pdf' : '', required: true },
        // The page empties the name when it finishes reading the resume; Fyx types it again.
        { id: 'f1', label: 'Full name', fyx: 'Asha Rao', value: applies >= 3 ? 'Asha Rao' : '', required: true },
        { id: 'yrs', label: 'Please indicate your experience in number of years', type: 'radio', options: [{ value: 'a', text: '0-1' }, { value: 'b', text: '2-4' }, { value: 'c', text: '5+' }], value: applies >= 2 ? 'b' : '', required: true },
        ];
    };
    const r = rig({
        look: (page, calls) => {
            const applies = calls.filter((c) => c[0] === 'apply').length;
            if (calls.some((c) => c[0] === 'submit')) {
                return { text: 'Thank you for applying!' };
            }
            if (applies === 1 && busyLooks < 2) {
                busyLooks++;
                return { text: 'Analyzing resume...', busy: true, fields: 4 };
            }
            return { text: 'Apply', fields: 4 };
        },
        form: () => ({ host: 'jobs.lever.co', fields: fields() }),
    }, { submit: 'auto' }, { facts: { experience_years: '2' }, readFile: async (p) => ({ data: 'JVBER', name: 'cv.pdf', mime: 'application/pdf', p }) });
    await r.runner.run(r.m);
    const sets = r.calls.filter((c) => c[0] === 'apply').map((c) => c[1]);
    assert.deepEqual(sets[0].map((f) => f.id), ['cv'], 'only the resume first, never the autofill box');
    assert.equal(busyLooks, 2, 'it waited while the page was still reading the resume');
    assert.deepEqual(sets[1].map((f) => f.id).sort(), ['f1', 'yrs']);
    assert.equal(sets[1].find((f) => f.id === 'yrs').option.text, '2-4', 'two years falls in 2-4');
    assert.deepEqual(sets[2].map((f) => f.id), ['f1'], 'the emptied name is typed once more');
    assert.equal(r.m.items[0].state, 'sent');
});

test('a page that refuses the send with "required" marks gets the answers from the person, and is sent again only on their Send', async () => {
    let fixed = false;
    const r = rig({
        look: (page, calls) => {
            const sends = calls.filter((c) => c[0] === 'submit').length;
            if (sends === 0) {
                return { text: 'Apply', fields: 3 };
            }
            return sends === 1 || !fixed ? { text: 'This field is required', fields: 3, invalid: 2 } : { text: 'Thank you for applying!' };
        },
        form: (p) => ({ host: 'h', fields: formFields(p >= 1) }),
    }, { submit: 'auto' });
    const running = r.runner.run(r.m);
    await until(() => r.m.ask && r.m.ask.kind === 'fix', 4000);
    assert.deepEqual(r.m.ask.buttons, ['send', 'skip']);
    assert.equal(r.calls.filter((c) => c[0] === 'submit').length, 1, 'not sent again on its own');
    assert.equal(r.runner.act(r.m.id, 'continue'), false, 'only Send or Skip answers it');
    fixed = true;
    assert.ok(r.runner.act(r.m.id, 'send'));
    await running;
    assert.equal(r.calls.filter((c) => c[0] === 'submit').length, 2);
    assert.equal(r.m.items[0].state, 'sent');
});

test('a task that was running when Fyx closed comes back paused, its half-done job back in line', () => {
    const text = JSON.stringify({ list: [{ id: 'm1', kind: 'jobs', state: 'waiting', items: [{ key: 'k', state: 'waiting' }], log: [] }], sent: [] });
    const store = createMissions({ load: () => text, save: () => {} });
    assert.equal(store.get('m1').state, 'paused');
    assert.equal(store.get('m1').items[0].state, 'queued');
    assert.equal(store.running(), undefined);
    assert.equal(store.live().id, 'm1');
});

// ---- the monitor card ----------------------------------------------------------------------------------------

const MON = require('../lib/missions/monitor');

test('the monitor card has no script, shows the counts, and its buttons are read back', () => {
    const v = { title: 'Applying to jobs', state: 'waiting', now: '', counts: { found: 37, picked: 10, done: 3, sent: 2, skipped: 1, failed: 0, closed: 0 }, ask: { kind: 'send', job: 'Frontend Engineer · Stripe', line: 'Ready to send.', buttons: ['send', 'skip'] } };
    const html = MON.monitorHtml(v, false);
    assert.ok(!/<script/i.test(html), 'no script');
    assert.match(html, /<b>37<\/b><small>Found<\/small>/);
    assert.match(html, /<b>2<\/b><small>Applied<\/small>/);
    assert.match(html, /Send it/);
    assert.match(html, /Needs you/);
    assert.equal(MON.monitorTapped(`${MON.ADDRESS}send`), 'send');
    assert.equal(MON.monitorTapped('https://evil.example/send'), undefined);
    assert.ok(MON.monitorHtml({ ...v, title: '<img src=x onerror=alert(1)>' }, false).includes('&lt;img'), 'words are escaped');
    const pill = MON.monitorHtml({ ...v, ask: null, state: 'running' }, true);
    assert.match(pill, /Applying to jobs · 3\/10/);
    const place = MON.monitorPlace({ x: 0, y: 0, width: 1920, height: 1040 }, { width: 342, height: 260 });
    assert.deepEqual(place, { x: 1564, y: 766, width: 342, height: 260 });
});

test('real-world titles: "Sr." is senior, a UI engineer is frontend, a bare "Remote" abroad is not India', () => {
    const job = (title, place) => ({ src: 'greenhouse', board: 'x', id: title, company: 'X', title, place, at: NOW });
    const mid = J.briefOf({ roles: 'software engineer', places: 'Bengaluru', level: 'mid' });
    assert.equal(J.scoreJob(mid, job('Sr.Staff Software Engineer- Network Platform', 'Bengaluru, India'), NOW), 0);
    assert.equal(J.scoreJob(mid, job('Sr. Software Development Engineer', 'Bangalore, IND'), NOW), 0);
    const fe = J.briefOf({ roles: 'frontend developer', places: 'Bengaluru', level: 'entry' });
    assert.ok(J.scoreJob(fe, job('Software Engineer (UI)', 'Bangalore'), NOW) > 0);
    assert.equal(J.scoreJob(fe, job('Frontend Engineer', 'Remote'), NOW), 0, 'remote with no country from a board abroad');
    assert.ok(J.scoreJob(fe, job('Frontend Engineer', 'Remote - India'), NOW) > 0);
    assert.equal(J.normalize('greenhouse', 'rubrik', { jobs: [{ id: 1, title: ' QA ', company_name: 'Rubrik Job Board', location: { name: 'Bangalore' } }] })[0].company, 'Rubrik');
});
