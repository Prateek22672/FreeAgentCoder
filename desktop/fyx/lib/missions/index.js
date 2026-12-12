'use strict';

/**
 * Agent tasks (12 Dec 2026, the owner: "the agent should take the access and start performing ... pausing for the
 * user's auth ... should not type or send messages without confirmation ... a designed popup or agent monitor to see
 * the progress and how many it did in total, and the full list in the main app").
 *
 * A task is a list of items worked through one at a time, with honest counts and a short log. It runs only after the
 * person confirmed what it will do. It stops and waits, never guesses, when a person's step comes: a login, a "are you
 * human" check, a question only they can answer, and (unless they chose otherwise) every send. Pause and Stop work at
 * every step. Kept on this computer, without any answer's words: titles, companies, states and times only.
 */

const jobs = require('./jobs');

const KEEP = 20;
const ITEMS = 60;
const LOG = 80;

/** What each item state is called, and whether it counts as finished. */
const ITEM = {
    queued: 'Waiting its turn',
    working: 'Filling in',
    waiting: 'Needs you',
    sent: 'Applied',
    skipped: 'Skipped',
    failed: 'Did not go through',
    closed: 'No longer open',
};
/** The same states for a flow's steps (lib/missions/flows.js). */
const STEP = { queued: 'Waiting its turn', working: 'Doing it', waiting: 'Waiting', sent: 'Done', skipped: 'Skipped', failed: 'Did not work', closed: 'Did not work' };
const labelOf = (m, state) => (m.kind === 'flow' ? STEP : ITEM)[state];

/**
 * @param {{ load: () => string|undefined, save: (text: string) => void, now?: () => number, changed?: (m: object) => void }} io
 */
function createMissions(io) {
    const now = io.now || Date.now;
    let data = { list: [], sent: [] };
    try {
        const text = io.load();
        if (text) {
            const got = JSON.parse(text);
            data = { list: Array.isArray(got.list) ? got.list : [], sent: Array.isArray(got.sent) ? got.sent : [] };
        }
    } catch {
        data = { list: [], sent: [] };
    }
    // A task that was running when Fyx closed is not running now: it waits for the person to carry on.
    for (const m of data.list) {
        if (['finding', 'running', 'waiting'].includes(m.state)) {
            m.state = 'paused';
            m.now = 'Paused when Fyx closed. Press Continue to carry on.';
            m.ask = null;
            for (const it of m.items) {
                if (it.state === 'working' || it.state === 'waiting') {
                    it.state = 'queued';
                }
            }
        }
    }

    let saveTimer;
    const persist = () => {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
            try {
                io.save(JSON.stringify(data));
            } catch {
                // Kept in memory; the next change tries again.
            }
        }, 400);
    };
    const changed = (m) => {
        persist();
        if (io.changed) {
            io.changed(m);
        }
    };

    const counts = (m) => {
        const c = { found: m.found || 0, picked: m.items.length, sent: 0, skipped: 0, failed: 0, closed: 0, waiting: 0, left: 0 };
        for (const it of m.items) {
            if (it.state === 'sent') c.sent++;
            else if (it.state === 'skipped') c.skipped++;
            else if (it.state === 'failed') c.failed++;
            else if (it.state === 'closed') c.closed++;
            else if (it.state === 'waiting') c.waiting++;
            else c.left++;
        }
        c.done = c.sent + c.skipped + c.failed + c.closed;
        return c;
    };

    const api = {
        ITEM,
        all: () => data.list,
        get: (id) => data.list.find((m) => m.id === id),
        running: () => data.list.find((m) => ['finding', 'running', 'waiting'].includes(m.state)),
        live: () => data.list.find((m) => ['finding', 'running', 'waiting', 'paused'].includes(m.state)),
        counts,
        sentKeys: () => new Set(data.sent),

        make(kind, brief) {
            const flow = kind === 'flow';
            const m = {
                id: `m${now().toString(36)}`, kind, brief, title: kind === 'jobs' ? 'Applying to jobs' : flow ? String(brief.title || 'Agent task').slice(0, 80) : 'Agent task',
                line: kind === 'jobs' ? jobs.briefLine(brief) : flow ? String(brief.line || '').slice(0, 160) : '', state: flow ? 'running' : 'finding', made: now(), at: now(), found: 0,
                items: flow ? require('./flows').flowItems(brief.steps || []) : [], log: [], now: 'Starting', ask: null, opened: [],
            };
            data.list.unshift(m);
            data.list = data.list.slice(0, KEEP);
            api.log(m, 'Started.');
            changed(m);
            return m;
        },
        set(m, patch) {
            Object.assign(m, patch, { at: now() });
            changed(m);
        },
        log(m, text) {
            m.log.unshift({ at: now(), text: String(text).slice(0, 200) });
            m.log = m.log.slice(0, LOG);
        },
        item(m, it, state, why = '') {
            it.state = state;
            it.why = why;
            it.at = now();
            if (state === 'sent' && !data.sent.includes(it.key)) {
                data.sent.push(it.key);
                data.sent = data.sent.slice(-500);
            }
            if (m.kind !== 'flow' || state !== 'working') {
                api.log(m, `${m.kind === 'flow' ? '' : `${it.company} · `}${it.title}: ${labelOf(m, state)}${why ? ` (${why})` : ''}`);
            }
            changed(m);
        },
        remove(id) {
            data.list = data.list.filter((m) => m.id !== id || ['finding', 'running', 'waiting'].includes(m.state));
            persist();
        },
        /** A task as the screens show it: no answers, no field values, nothing from the job posts but title and place. */
        view(m) {
            if (!m) {
                return null;
            }
            const c = counts(m);
            return {
                id: m.id, kind: m.kind, title: m.title, line: m.line, state: m.state, made: m.made, at: m.at, now: m.now, ask: m.ask,
                counts: c, opened: m.opened || [], offer: (m.offer || []).map((o) => ({ id: o.id, name: o.name })), submit: m.brief && m.brief.submit,
                // A flow's plan, for the boxes: kinds, labels and access only (never what was read or written).
                steps: m.kind === 'flow' ? (m.brief.steps || []).map((s) => ({ kind: s.kind, label: s.label, access: s.access, was: s.was, back: s.back, yes: s.yes, no: s.no })) : undefined,
                file: m.kind === 'flow' ? m.file : undefined,
                items: m.items.map((it) => ({ key: it.key, company: it.company, title: it.title, place: it.place, state: it.state, label: labelOf(m, it.state), why: it.why, at: it.at, view: it.view })),
                log: m.log.slice(0, 30),
            };
        },
        flush() {
            clearTimeout(saveTimer);
            try {
                io.save(JSON.stringify(data));
            } catch {
                // Nothing more to do.
            }
        },
    };
    return api;
}

// ---- running a job hunt ------------------------------------------------------------------------------------------

const STOP = Symbol('stop');
const SEND_WAIT = 20_000;

/**
 * Works through a job hunt. Every outside thing comes in through deps, so the steps can be tested without a browser.
 * @param {object} deps
 *  store       the missions store
 *  getJson     (url) => Promise<any>
 *  browser     { open(url), look(), form(), apply(fills), submit(), clickApply(), mark(ids), front(), close() }
 *  vault, planFill, alreadyAnswered
 *  readFile    (path) => Promise<{ data: string, name: string, mime: string }|undefined>
 *  openOutside (url) => void           the person's own browser, for sites Fyx only opens
 *  sleep       (ms) => Promise<void>
 */
function createRunner(deps) {
    const { store } = deps;
    const waits = new Map();
    const flags = new Map();
    const sleep = deps.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));

    const flag = (m) => flags.get(m.id) || flags.set(m.id, { pause: false, stop: false }).get(m.id);

    /** Between every step: a stop ends here, a pause waits here. */
    async function gate(m) {
        const f = flag(m);
        if (f.stop) {
            throw STOP;
        }
        if (f.pause) {
            const before = m.state;
            store.set(m, { state: 'paused', now: 'Paused. Nothing happens until you press Continue.' });
            while (f.pause && !f.stop) {
                await sleep(300);
            }
            if (f.stop) {
                throw STOP;
            }
            store.set(m, { state: before === 'paused' ? 'running' : before });
        }
    }

    /** Stops and waits for the person: the monitor and the app show the line and the buttons. */
    function need(m, ask) {
        return new Promise((resolve) => {
            waits.set(m.id, resolve);
            store.set(m, { state: 'waiting', ask: { ...ask, since: Date.now() }, now: ask.line });
        }).then((answer) => {
            store.set(m, { state: 'running', ask: null });
            if (answer === 'stop') {
                throw STOP;
            }
            return answer;
        });
    }

    /** A step that needs the person in the page (a login, a check, a code): Fyx brings the page forward and waits. */
    async function personStep(m, it, st) {
        const what = {
            login: 'This site wants you to sign in. Sign in on the page (Fyx never sees your password), then press Continue.',
            captcha: 'The page wants to check you are a person. Do the check on the page, then press Continue.',
            code: 'The site sent you a code. Type it on the page, then press Continue.',
        }[st];
        await deps.browser.front();
        store.item(m, it, 'waiting', st === 'login' ? 'sign in' : st === 'code' ? 'a code' : 'a check');
        return need(m, { kind: st, line: what, job: `${it.title} · ${it.company}`, buttons: ['continue', 'skip'] });
    }

    const look = async () => {
        try {
            return (await deps.browser.look()) || { text: '' };
        } catch {
            return { text: '' };
        }
    };

    async function fillJob(m, it) {
        const b = deps.browser;
        store.item(m, it, 'working');
        store.set(m, { now: `Opening ${it.title} at ${it.company}` });
        const opened = await b.open(it.apply, `${it.title} · ${it.company}`);
        if (!opened || !opened.ok) {
            return store.item(m, it, 'failed', 'the page did not open');
        }
        await gate(m);

        // A person's step before the form: as many as the site asks, each with Continue or Skip. A check that often
        // passes by itself (Cloudflare's) gets a few seconds first, so the person is not called for nothing.
        let waited = false;
        for (let i = 0; i < 5; i++) {
            const p = await look();
            const st = jobs.pageState(p);
            if (st === 'captcha' && !waited) {
                waited = true;
                await sleep(3500);
                continue;
            }
            if (st === 'closed') {
                return store.item(m, it, 'closed');
            }
            if (st === 'sent') {
                return store.item(m, it, 'sent', 'already applied');
            }
            if (!['login', 'captcha', 'code'].includes(st)) {
                break;
            }
            if ((await personStep(m, it, st)) === 'skip') {
                return store.item(m, it, 'skipped', 'you skipped it');
            }
            store.item(m, it, 'working');
        }

        store.set(m, { now: `Filling ${it.title} at ${it.company}` });
        let form = await b.form();
        const visible = (f) => f && f.visible !== false && !f.disabled;
        if ((form?.fields || []).filter(visible).length < 3) {
            await b.clickApply();
            await sleep(2500);
            form = await b.form();
        }
        if ((form?.fields || []).filter(visible).length < 3) {
            await b.front();
            store.item(m, it, 'waiting', 'no form found');
            const a = await need(m, { kind: 'form', line: 'I can’t find the application form on this page. Open it on the page, then press Continue, or Skip this one.', job: `${it.title} · ${it.company}`, buttons: ['continue', 'skip'] });
            if (a === 'skip') {
                return store.item(m, it, 'skipped', 'you skipped it');
            }
            form = await b.form();
            if ((form?.fields || []).filter(visible).length < 3) {
                return store.item(m, it, 'failed', 'no form on the page');
            }
            store.item(m, it, 'working');
        }
        await gate(m);

        const fields = form.fields;
        const plan = deps.planFill(fields, { vault: deps.vault, host: form.host, context: `${it.company} ${it.title} ${form.context || ''}` });
        // Never Fyx's to answer, whatever is saved: legal ticks, AI policies, the voluntary questions, essays. Nor an
        // "autofill from resume" upload: the page would read the file and write over the boxes Fyx fills.
        const mine = plan.fills.filter((f) => !jobs.ONLY_YOU.test(f.label || '') && !(f.file && /auto-?fill|autocomplete|parse/i.test(f.label || '')));
        // A choice list nothing recognised, asked before and answered by the person: the same answer again.
        for (const a of plan.ask) {
            const f = fields.find((x) => x.id === a.id);
            const saved = f && Array.isArray(f.options) && f.options.length && !jobs.ONLY_YOU.test(a.label || '') && deps.vault.answerFor(a.label || '');
            if (saved) {
                mine.push({ id: a.id, label: a.label, value: saved.answer });
            }
        }
        // "Years of experience" asked as ranges: the range the saved years fall in.
        const years = deps.vault.get?.('experience_years');
        for (const f of fields) {
            const label = String(f.label || '');
            if (years !== undefined && !mine.some((x) => x.id === f.id) && Array.isArray(f.options) && f.options.length && jobs.YEARS_ASKED.test(label) && !deps.alreadyAnswered(f)) {
                const option = jobs.yearsChoice(f.options, years);
                if (option) {
                    mine.push({ id: f.id, label, option });
                }
            }
        }
        const fills = [];
        for (const f of mine) {
            if (f.file) {
                const file = await deps.readFile(f.kind === 'resume_file' && m.brief.resumePath ? m.brief.resumePath : f.file);
                if (file) {
                    fills.push({ id: f.id, fileData: file.data, fileName: file.name, mime: file.mime });
                }
            } else {
                fills.push({ id: f.id, value: f.value, option: f.option, checked: f.checked });
            }
        }
        // Files first: some pages read the resume and fill boxes from it, so the rest waits until they are done.
        const files = fills.filter((f) => f.fileData);
        const rest = fills.filter((f) => !f.fileData);
        if (files.length) {
            await b.apply(files);
            await sleep(1200);
            for (let s = 0; s < 12 && (await look()).busy; s++) {
                await sleep(1000);
            }
        }
        if (rest.length) {
            await b.apply(rest);
            await sleep(600);
        }
        await gate(m);

        // What is still empty and required is the person's: shown on the page, answered there.
        let after = (await b.form())?.fields || fields;
        // A box the page emptied after Fyx typed in it (a late resume read, a re-drawn form): typed once more.
        const emptied = rest.filter((fl) => typeof fl.value === 'string' && fl.value && !fl.option && fl.checked === undefined && after.some((f) => f.id === fl.id && visible(f) && !deps.alreadyAnswered(f)));
        if (emptied.length) {
            await b.apply(emptied);
            await sleep(600);
            after = (await b.form())?.fields || after;
        }
        const left = after.filter((f) => visible(f) && f.required && !deps.alreadyAnswered(f) && String(f.type).toLowerCase() !== 'hidden');
        if (left.length) {
            await b.mark(left.map((f) => f.id));
            await b.front();
            // A box with no words of its own (the inner box of a styled list) is outlined but not counted or named.
            const named = left.filter((f) => String(f.label || f.placeholder || '').trim());
            const count = named.length || left.length;
            const short = (s) => {
                const t = String(s).replace(/\s*[✱*]+\s*$/, '').replace(/\s+/g, ' ').trim();
                return t.length <= 44 ? t : `${t.slice(0, 44).replace(/\s+\S*$/, '')}…`;
            };
            const names = named.slice(0, 3).map((f) => `“${short(f.label || f.placeholder)}”`).join(', ');
            store.item(m, it, 'waiting', `${count} question${count === 1 ? '' : 's'} for you`);
            const a = await need(m, { kind: 'questions', line: `${count === 1 ? 'One question only you can answer' : `${count} questions only you can answer`}${names ? `: ${names}${named.length > 3 ? ' and more' : ''}` : ''}. They are outlined on the page. Answer them there, then press Continue.`, job: `${it.title} · ${it.company}`, buttons: ['continue', 'skip'] });
            if (a === 'skip') {
                return store.item(m, it, 'skipped', 'you skipped it');
            }
            // Kept for the next form that asks the same (never the legal or the voluntary ones).
            const now = (await b.form())?.fields || [];
            for (const f of now) {
                const was = left.find((x) => x.id === f.id);
                const label = String(f.label || '').trim();
                if (was && deps.alreadyAnswered(f) && label.length >= 8 && !jobs.ONLY_YOU.test(label) && !/file|password|hidden/i.test(String(f.type))) {
                    const chosen = Array.isArray(f.options) ? f.options.find((o) => String(o.value) === String(f.value)) : undefined;
                    deps.vault.addAnswer(label, chosen ? chosen.text : f.value);
                }
            }
            store.item(m, it, 'working');
        }
        await gate(m);
        return send(m, it);
    }

    async function send(m, it) {
        const b = deps.browser;
        if (m.brief.submit !== 'auto') {
            await b.front();
            store.item(m, it, 'waiting', 'ready to send');
            const a = await need(m, { kind: 'send', line: `Ready to send your application for ${it.title} at ${it.company}. Look it over on the page and answer anything still empty (Yes/No buttons and ticks are yours), then press Send.`, job: `${it.title} · ${it.company}`, buttons: ['send', 'skip'] });
            if (a === 'skip') {
                return store.item(m, it, 'skipped', 'you chose not to send');
            }
            store.item(m, it, 'working');
        }
        store.set(m, { now: `Sending ${it.title} at ${it.company}` });
        const pressed = await b.submit();
        if (!pressed || !pressed.ok) {
            await b.front();
            store.item(m, it, 'waiting', 'send it yourself');
            const a = await need(m, { kind: 'confirm', line: 'I can’t find the Send button. Press it on the page yourself, then tell me if it went through.', job: `${it.title} · ${it.company}`, buttons: ['sent-yes', 'sent-no'] });
            return store.item(m, it, a === 'sent-yes' ? 'sent' : 'failed', a === 'sent-yes' ? 'you sent it' : 'not sent');
        }
        // Applied only once the employer's own "thank you" is on the page. A check or a code hands over to the person;
        // a page that marks answers as missing gets them from the person, and is sent again only on their Send.
        let steps = 0;
        for (let s = 0; s < (SEND_WAIT / 1000) * 3; s++) {
            await sleep(1000);
            const p = await look();
            const st = jobs.pageState(p);
            if (st === 'sent') {
                return store.item(m, it, 'sent');
            }
            if ((st === 'captcha' || st === 'code') && steps < 4) {
                steps++;
                if ((await personStep(m, it, st)) === 'skip') {
                    return store.item(m, it, 'skipped', 'you skipped it');
                }
                store.item(m, it, 'working');
                s = 0;
                continue;
            }
            if (p.invalid > 0 && s >= 1 && steps < 4) {
                steps++;
                await b.front();
                store.item(m, it, 'waiting', 'the page wants changes');
                const a = await need(m, { kind: 'fix', line: 'The page says some answers are missing or need a change. They are marked on the page. Fix them there, then press Send and I’ll send it again.', job: `${it.title} · ${it.company}`, buttons: ['send', 'skip'] });
                if (a === 'skip') {
                    return store.item(m, it, 'skipped', 'you chose not to send');
                }
                store.item(m, it, 'working');
                store.set(m, { now: `Sending ${it.title} at ${it.company}` });
                await b.submit();
                s = 0;
            }
        }
        await b.front();
        store.item(m, it, 'waiting', 'no thank-you page');
        const a = await need(m, { kind: 'confirm', line: 'I pressed Send but saw no thank-you page. The page may want a change. Check it, and tell me if it went through.', job: `${it.title} · ${it.company}`, buttons: ['sent-yes', 'sent-no'] });
        return store.item(m, it, a === 'sent-yes' ? 'sent' : 'failed', a === 'sent-yes' ? 'you checked it' : 'the page did not take it');
    }

    /** A flow (lib/missions/flows.js): its own steps, the same pause, stop and asks. */
    async function runFlowTask(m) {
        try {
            store.set(m, { state: 'running', ask: null });
            await require('./flows').runFlow(m, { store, gate, need, sleep, deps, vars: {} });
            // Ended early (a check said stop, a page could not be read): the steps after it were not needed.
            if (m.state === 'done' && m.items.some((it) => it.state === 'queued')) {
                for (const it of m.items) {
                    if (it.state === 'queued') {
                        it.state = 'skipped';
                        it.why = 'not needed';
                    }
                }
                store.set(m, {});
            }
        } catch (e) {
            if (e === STOP) {
                for (const it of m.items) {
                    if (it.state === 'working' || it.state === 'waiting') {
                        it.state = 'queued';
                    }
                }
                const c = store.counts(m);
                store.set(m, { state: 'stopped', ask: null, now: `Stopped. ${c.sent} of ${c.picked} steps done.` });
            } else {
                store.set(m, { state: 'failed', ask: null, now: `Something went wrong: ${String(e && e.message || e).slice(0, 80)}` });
            }
        } finally {
            flags.delete(m.id);
            waits.delete(m.id);
            try {
                await deps.browser.close();
            } catch {
                // Already closed.
            }
        }
    }

    async function run(m) {
        flags.set(m.id, { pause: false, stop: false });
        if (m.kind === 'flow') {
            return runFlowTask(m);
        }
        try {
            if (!m.items.length) {
                store.set(m, { state: 'finding', now: 'Looking through company job boards' });
                const found = await jobs.findJobs(deps.getJson, { boards: deps.boards, onBoard: (n, total) => n % 4 === 0 && store.set(m, { now: `Looked at ${n} of ${total} company job boards` }) });
                const pick = jobs.pickJobs(m.brief, found.jobs, store.sentKeys());
                m.found = pick.matched;
                m.items = pick.picked.slice(0, ITEMS).map((j) => ({ key: j.key, company: j.company, title: j.title, place: j.place, view: j.view, apply: j.apply, state: 'queued', why: '', at: Date.now() }));
                store.log(m, `Found ${pick.matched} matching job${pick.matched === 1 ? '' : 's'} on ${found.boards - found.failed.length} job boards${pick.already ? `, ${pick.already} you already applied to` : ''}.`);
                // The sites that ban bots: opened for the person once, in their own browser.
                const links = jobs.assistLinks(m.brief);
                for (const l of links) {
                    deps.openOutside(l.url);
                }
                m.opened = links.map((l) => ({ name: l.name, url: l.url }));
                if (links.length) {
                    store.log(m, `Opened ${links.map((l) => l.name).join(', ')} in your browser for you to apply there yourself.`);
                }
                store.set(m, { state: 'running' });
                if (!m.items.length) {
                    // Nothing here: say plainly what was searched, and offer the big sites' own search (opened only on a press).
                    const offer = links.length ? [] : jobs.assistLinks({ ...m.brief, assist: Object.keys(jobs.ASSIST) }).map((l) => ({ id: l.id, name: l.name, url: l.url }));
                    const boards = found.boards - found.failed.length;
                    const none = `None of the ${boards} company job boards Fyx can apply on has a matching job right now.`;
                    const more = offer.length ? ' LinkedIn, Naukri, Indeed and Internshala have many more: open their search below and apply there yourself.' : ' Try wider roles or places.';
                    store.set(m, { state: 'done', offer, now: pick.matched ? 'Every match was one you already applied to.' : `${none}${more}` });
                    return;
                }
            } else {
                store.set(m, { state: 'running' });
            }
            let sentBefore = 0;
            for (const it of m.items) {
                if (it.state !== 'queued') {
                    continue;
                }
                await gate(m);
                // Unhurried when it sends on its own: one application every half a minute or more, like a person.
                if (m.brief.submit === 'auto' && sentBefore) {
                    store.set(m, { now: 'Taking a short pause before the next one' });
                    await sleep(20_000 + Math.floor(Math.random() * 25_000));
                    await gate(m);
                }
                try {
                    await fillJob(m, it);
                } catch (e) {
                    if (e === STOP) {
                        throw e;
                    }
                    store.item(m, it, 'failed', 'the page stopped working');
                }
                if (it.state === 'sent') {
                    sentBefore++;
                }
            }
            const c = store.counts(m);
            store.set(m, { state: 'done', now: `Finished: applied to ${c.sent} of ${c.picked}.` });
        } catch (e) {
            if (e === STOP) {
                for (const it of m.items) {
                    if (it.state === 'working' || it.state === 'waiting') {
                        store.item(m, it, 'queued');
                    }
                }
                const c = store.counts(m);
                store.set(m, { state: 'stopped', ask: null, now: `Stopped. Applied to ${c.sent}; ${c.left} not tried.` });
            } else {
                store.set(m, { state: 'failed', ask: null, now: `Something went wrong: ${String(e && e.message || e).slice(0, 80)}` });
            }
        } finally {
            flags.delete(m.id);
            waits.delete(m.id);
            try {
                await deps.browser.close();
            } catch {
                // Already closed.
            }
        }
    }

    return {
        run,
        /** A press in the monitor or the app. */
        act(id, what) {
            const m = store.get(id);
            if (!m) {
                return false;
            }
            const f = flags.get(id);
            if (what === 'pause' && f) {
                f.pause = true;
                return true;
            }
            if (what === 'resume' && f) {
                f.pause = false;
                return true;
            }
            if (what === 'stop' && f) {
                f.stop = true;
                f.pause = false;
                const w = waits.get(id);
                if (w) {
                    waits.delete(id);
                    w('stop');
                }
                return true;
            }
            const w = waits.get(id);
            if (w && m.ask && (m.ask.buttons || []).includes(what)) {
                waits.delete(id);
                w(what);
                return true;
            }
            return false;
        },
        busy: (id) => flags.has(id),
    };
}

module.exports = { createMissions, createRunner, ITEM };
