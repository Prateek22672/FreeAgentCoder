'use strict';

// Agent tasks beyond jobs (lib/missions/flows.js, 12 Dec 2026): plans from answers or words, the boundaries enforced in code,
// and the runner going through real-shaped steps with a fake browser and model.

const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../lib/missions/flows');
const { createMissions, createRunner } = require('../lib/missions');

function rig(io = {}) {
    let saved = '';
    const store = createMissions({ load: () => undefined, save: (t) => (saved = t) });
    const calls = [];
    const flow = {
        open: async (url) => (calls.push(['open', url]), true),
        read: async (url) => (calls.push(['read', url]), { url, title: 'Page', text: 'x'.repeat(300) }),
        look: async () => ({ text: 'a form' }),
        search: async (q) => (calls.push(['search', q]), [{ url: 'https://a.example/1', title: 'A' }, { url: 'https://b.example/2', title: 'B' }]),
        front: async () => calls.push(['front']),
        fill: async () => (calls.push(['fill']), { filled: 6 }),
        openChat: async (n) => (calls.push(['chat', n]), true),
        readChat: async () => 'Them: are you coming tonight?',
        type: async (t) => (calls.push(['type', t]), true),
        press: async (n) => (calls.push(['press', n]), true),
        ask: async () => '{"columns":["Option","Price"],"rows":[["A","₹50,000"],["B","₹55,000"]],"pick":"A, it is cheaper."}',
        save: async (name) => (calls.push(['save', name]), `C:\\Users\\x\\Documents\\Fyx\\${name}`),
        tell: async (t, o) => calls.push(['tell', t, o && o.file]),
        app: async (n) => (calls.push(['app', n]), { ok: true }),
        site: async (u) => calls.push(['site', u]),
        folder: async (p) => calls.push(['folder', p]),
        clip: async (t) => calls.push(['clip', t]),
        ...io,
    };
    const runner = createRunner({ store, flow, browser: { close: async () => {} }, sleep: async () => {} });
    return { store, runner, calls, saved: () => saved };
}

/** Answers every ask with Continue (or what `answer` says), as the person pressing the button. */
async function runAnswering(r, m, answer = () => 'continue') {
    const done = r.runner.run(m);
    for (let i = 0; i < 200; i++) {
        await new Promise((res) => setImmediate(res));
        if (m.ask) {
            r.runner.act(m.id, answer(m.ask));
        }
        if (!r.runner.busy(m.id)) {
            break;
        }
    }
    await done;
}

test('watch: looks, waits, looks again, and tells the moment the words show', async () => {
    let looks = 0;
    const r = rig({ read: async () => ({ text: ++looks < 3 ? 'Results will be announced soon' : 'GATE 2027 Result declared. Download scorecard.' }) });
    const { plan } = { plan: F.TEMPLATES.find((t) => t.id === 'watch').build({ what: 'GATE result', page: 'https://gate2027.iitr.ac.in', when: 'words', words: 'result declared, scorecard', every: '15' }) };
    assert.deepEqual(plan.steps.map((s) => s.kind), ['read', 'check', 'wait', 'tell']);
    const checked = F.checkPlan(plan.steps, {});
    const m = r.store.make('flow', { ...plan, steps: checked.steps });
    // The wait is real time: shorten it for the test.
    m.brief.steps[2].every = 0.00001;
    await runAnswering(r, m);
    assert.equal(looks, 3);
    assert.equal(m.state, 'done');
    assert.ok(r.calls.some((c) => c[0] === 'tell' && /GATE result/.test(c[1])));
    assert.match(m.log.map((l) => l.text).join('\n'), /Look 3: it says “result declared”/);
    // The list says what it found, not only "Finished".
    assert.equal(m.now, 'GATE result: it’s on gate2027.iitr.ac.in now (it says “result declared”).');
    // What the page said is never kept on disk.
    assert.doesNotMatch(r.saved(), /announced soon|scorecard\./i);
});

test('compare: searches, reads, makes a safe table file, saves it and opens it', async () => {
    const r = rig();
    const plan = F.template('compare').build({ what: 'Laptops under ₹60,000 for coding', matters: 'battery, RAM', where: 'flipkart', count: '3' });
    assert.match(plan.steps[0].query, /site:flipkart\.com$/);
    const checked = F.checkPlan(plan.steps, { ai: true });
    assert.equal(checked.steps.filter((s) => s.asYou).length, 0);
    const m = r.store.make('flow', { ...plan, steps: checked.steps });
    await runAnswering(r, m);
    assert.equal(m.state, 'done');
    const save = r.calls.find((c) => c[0] === 'save');
    assert.match(save[1], /^laptops-under-60-000-for-coding-\d{4}-\d{2}-\d{2}\.html$/);
    assert.ok(r.calls.some((c) => c[0] === 'tell' && c[2]));
    assert.match(m.file, /Documents\\Fyx\\laptops/);
});

test('the table is built here: what the model writes is escaped', () => {
    const html = F.compareHtml('T', '{"columns":["Option","Note"],"rows":[["<img src=x onerror=alert(1)>","ok"]],"pick":"<script>x</script>"}', [{ url: 'https://a.example/"><b>', title: 'A' }]);
    assert.doesNotMatch(html, /<img|<script>x/);
    assert.match(html, /&lt;img src=x/);
    assert.match(html, /default-src 'none'/);
    // Each row links to the page it came from, so a number can be checked there (12 Dec showcase).
    const src = F.compareHtml('T', '{"columns":["Bank","1 year"],"rows":[["SBI","6.40%"],["HDFC","6.60%"]],"sources":[2,1]}', [{ url: 'https://hdfcbank.com/fd', title: 'HDFC' }, { url: 'https://sbi.co.in/fd', title: 'SBI' }]);
    assert.match(src, /<th>From<\/th>/);
    assert.match(src, /SBI<\/td><td>6\.40%<\/td><td><a href="https:\/\/sbi\.co\.in\/fd">sbi\.co\.in<\/a>/);
});

test('"latest" and "today" searches carry this month and year; others are left as said (12 Dec showcase)', () => {
    const dec = new Date(2026, 11, 12);
    assert.equal(F.freshQuery('RBI monetary policy statement', 'Read the latest RBI monetary policy statement', dec), 'RBI monetary policy statement December 2026');
    assert.equal(F.freshQuery('phones under 25000 for camera', 'compare phones', dec), 'phones under 25000 for camera');
    assert.equal(F.freshQuery('JEE 2027 news', 'latest', dec), 'JEE 2027 news');
});

test('a summary the pages could not give is said as not done, not "written" (12 Dec showcase: the RBI summary)', async () => {
    const r = rig({ ask: async () => 'I’m sorry, but the provided text doesn’t contain the details, so I can’t produce a summary.' });
    const plan = F.parseModelPlan(JSON.stringify({ title: 'RBI policy summary', steps: [{ kind: 'search', label: 'Find it', query: 'rbi policy' }, { kind: 'read', label: 'Read', from: 'search', take: 2 }, { kind: 'write', label: 'Summarise', ask: '5 points' }] }));
    const m = r.store.make('flow', { ...plan, steps: F.checkPlan(plan.steps, { ai: true }).steps });
    await runAnswering(r, m);
    const v = r.store.view(m);
    assert.equal(v.items[2].state, 'failed');
    assert.equal(v.items[2].why, 'the pages did not have it');
    assert.match(m.now, /1 did not work/);
});

test('without the AI, typing and clicks allowed, those steps become the person\u2019s, said exactly', async () => {
    const r = rig();
    const plan = F.template('whatsapp').build({ who: 'Mom, Rahul', how: 'me' });
    const checked = F.checkPlan(plan.steps, {});
    const kinds = checked.steps.map((s) => (s.asYou ? `you:${s.was}` : s.kind));
    assert.deepEqual(kinds.slice(0, 7), ['open', 'you', 'you:click', 'read', 'you:write', 'you:type', 'you']);
    assert.deepEqual(F.wants(plan.steps).sort(), ['ai', 'click', 'type']);
    const m = r.store.make('flow', { ...plan, steps: checked.steps });
    const lines = [];
    await runAnswering(r, m, (ask) => (lines.push(ask.line), 'continue'));
    assert.ok(!r.calls.some((c) => c[0] === 'type' || c[0] === 'chat' || c[0] === 'press'));
    assert.ok(lines.some((l) => /Open the chat with Mom yourself/.test(l)));
    assert.equal(m.state, 'done');
});

test('with access given, WhatsApp replies are typed in the box and Send is left to the person', async () => {
    const r = rig({ ask: async () => 'Haan, 8 baje tak aa jaunga!' });
    const plan = F.template('whatsapp').build({ who: 'Rahul', how: 'me' });
    const checked = F.checkPlan(plan.steps, { ai: true, type: true, click: true });
    const m = r.store.make('flow', { ...plan, steps: checked.steps });
    const lines = [];
    await runAnswering(r, m, (ask) => (lines.push(ask.line), 'continue'));
    assert.deepEqual(r.calls.find((c) => c[0] === 'chat'), ['chat', 'Rahul']);
    assert.deepEqual(r.calls.find((c) => c[0] === 'type'), ['type', 'Haan, 8 baje tak aa jaunga!']);
    assert.ok(!r.calls.some((c) => c[0] === 'press'));
    assert.ok(lines.some((l) => /press Send in WhatsApp yourself/.test(l)));
});

test('the never list is checked in the steps, not only shown', () => {
    const steps = [
        { kind: 'open', label: 'Open the shop', url: 'https://shop.example' },
        { kind: 'click', label: 'Press Buy now', button: 'Buy now' },
        { kind: 'type', label: 'Type the OTP', text: '123456' },
        { kind: 'click', label: 'Delete old mails', button: 'Delete' },
        { kind: 'click', label: 'Press Submit', button: 'Submit' },
        { kind: 'open', label: 'Open a script', url: 'javascript:alert(1)' },
        { kind: 'launch_missiles', label: 'x' },
    ];
    const out = F.checkPlan(steps, { ai: true, type: true, click: true });
    assert.deepEqual(out.steps.map((s) => s.kind), ['open', 'you', 'you', 'you', 'you']);
    assert.equal(out.blocked.length, 5);
    assert.ok(out.steps.slice(1).every((s) => /Fyx never does it/.test(s.line)));
    // 12 Dec showcase: a step that only looks for "apply now" or "register now" on a page presses nothing, so it stays Fyx's.
    const watch = F.TEMPLATES.find((x) => x.id === 'watch').build({ what: 'JEE Main 2027 registration', page: 'jeemain.nta.nic.in', when: 'words', words: 'registration open, apply now, register now', every: '1440' });
    const checked = F.checkPlan(watch.steps, {});
    assert.deepEqual(checked.steps.map((s) => s.kind), ['read', 'check', 'wait', 'tell']);
    assert.equal(checked.blocked.length, 0);
    // An AI plan that writes something always ends by saving it and showing it (the RBI summary was written, then never seen).
    const ai = F.parseModelPlan(JSON.stringify({ title: 'RBI policy summary', steps: [{ kind: 'search', label: 'Find it', query: 'rbi policy' }, { kind: 'read', label: 'Read', from: 'search', take: 3 }, { kind: 'write', label: 'Summarise', ask: '5 points' }] }));
    assert.deepEqual(ai.steps.map((s) => s.kind), ['search', 'read', 'write', 'save', 'tell']);
    // A step that acts is still held to it, whatever the words.
    assert.equal(F.checkPlan([{ kind: 'click', label: 'Press Apply now', button: 'Apply now' }], { click: true }).steps[0].kind, 'you');
});

test('the person\u2019s own words pick the task and fill what they already said', () => {
    assert.deepEqual(F.planFromWords('tell me when the GATE 2027 result is out'), { id: 'watch', answers: { when: 'words', what: 'GATE 2027 result', words: 'result declared, results declared, scorecard, result is out' } });
    const price = F.planFromWords('let me know when iPhone 16 price drops below 55k on flipkart');
    assert.equal(price.id, 'watch');
    assert.equal(price.answers.when, 'below');
    assert.equal(price.answers.limit, '55000');
    // A shop's home page is not filled in for a price: the page question asks for the product's own link.
    assert.equal(price.answers.page, undefined);
    assert.deepEqual(F.planFromWords('compare the top 3 phones under 25000 for camera'), { id: 'compare', answers: { what: 'top 3 phones under 25000 for camera' } });
    assert.equal(F.planFromWords('fill this form for me https://forms.gle/abc').answers.page, 'https://forms.gle/abc');
    assert.deepEqual(F.planFromWords('reply to Rahul on whatsapp'), { id: 'whatsapp', answers: { who: 'Rahul' } });
    assert.equal(F.planFromWords('apply to jobs for me').id, 'jobs');
    assert.equal(F.planFromWords('open my work setup').id, 'setup');
    assert.equal(F.planFromWords('write a poem about rain'), undefined);
    // 12 Dec wizard check: the thing watched, how often, "vs code" is an app, a list in a table is research.
    assert.deepEqual(F.planFromWords('tell me when the iPhone 16 price on flipkart drops below 60000, check every hour').answers, { when: 'below', limit: '60000', what: 'iPhone 16 price', every: '60' });
    // 12 Dec showcase run: two chats, a purpose that is not an app, "remind me when … starts", "list …", "anything changes", end words.
    assert.deepEqual(F.planFromWords('help me reply to Mom and Rahul on whatsapp').answers, { who: 'Mom, Rahul' });
    assert.deepEqual(F.planFromWords('open vs code, spotify and leetcode for my study session').answers, { apps: 'vs code, spotify', sites: 'leetcode' });
    assert.deepEqual(F.planFromWords('remind me when NEET UG 2027 registration starts on neet.nta.nic.in').answers, { when: 'words', what: 'NEET UG 2027 registration', words: 'registration open, apply now, register now, registrations open, application form, apply online, online application', page: 'https://neet.nta.nic.in' });
    // A year in what is watched: the words count only beside that year (the real NEET page lists 2026's admit cards).
    const neet = F.TEMPLATES.find((x) => x.id === 'watch').build({ what: 'NEET UG 2027 admit card', page: 'neet.nta.nic.in', when: 'words', words: 'admit card', every: '1440' });
    const neetCheck = neet.steps.find((s) => s.kind === 'check');
    assert.equal(neetCheck.year, '2027');
    const neetPage = 'NTA NEET (UG) 2026- Examination on 21st June 2026- Download of Admit cards NTA Fully Prepared for Smooth and Secure Conduct of NEET';
    assert.deepEqual(F.checkText(neetCheck, neetPage), { yes: false, saw: 'not yet (the page has it only for 2026)' });
    assert.deepEqual(F.checkText(neetCheck, `${neetPage}. Latest: NEET (UG) 2027 admit card released, download now.`), { yes: true, saw: 'it says “admit card” for 2027' });
    assert.deepEqual(F.planFromWords('list hackathons in India in January 2027 with cash prizes'), { id: 'compare', answers: { what: 'hackathons in India in January 2027 with cash prizes' } });
    assert.deepEqual(F.planFromWords('let me know if anything changes on https://www.isro.gov.in/').answers, { when: 'changes', page: 'https://www.isro.gov.in/', what: 'Updates on isro.gov.in' });
    assert.equal(F.planFromWords('compare SBI, HDFC and ICICI fixed deposit rates in a table').answers.what, 'SBI, HDFC and ICICI fixed deposit rates');
    assert.equal(F.planFromWords('best laptops under 60000 for coding vs gaming which is better').answers.what, 'best laptops under 60000 for coding vs gaming');
    assert.equal(F.planFromWords('track the price of boAt Airdopes 141 on amazon below 1000').answers.what, 'boAt Airdopes 141');
    assert.equal(F.planFromWords('watch the GATE result page and tell me when it says result declared').answers.what, 'GATE result');
    assert.equal(F.planFromWords('let me know when the JEE main admit card is out, check daily').answers.every, '1440');
    assert.deepEqual(F.planFromWords('open vs code, github and my downloads'), { id: 'setup', answers: { apps: 'vs code', sites: 'github', folder: 'downloads' } });
    assert.deepEqual(F.planFromWords('find 5 good python internships in pune and put them in a table with links'), { id: 'compare', answers: { what: '5 good python internships in pune' } });
    assert.equal(F.planFromWords('which is better macbook air m3 or dell xps 13').answers.what, 'macbook air m3 or dell xps 13');
    assert.equal(F.planFromWords('vs code settings sync'), undefined);
    // A product page's own price, not its EMI or saving; a page that gave nothing is "could not be read", never "not yet".
    const page = 'Apple iPhone 16 (128 GB) - Black ₹69,900 M.R.P. ₹79,900 Save ₹10,000 (13% off) No cost EMI from ₹3,107/month. Bank offer: ₹4,000 cashback on HDFC cards. ' + 'Free delivery by Tuesday. '.repeat(8);
    assert.deepEqual(F.checkText({ below: 60000 }, page), { yes: false, saw: 'price ₹69,900' });
    assert.equal(F.checkText({ below: 70000 }, page).yes, true);
    assert.equal(F.checkText({ below: 60000 }, 'Enter the characters you see below').unreadable, true);
    // 12 Dec, real shop pages: the product data's price, never a menu link, a sponsored item or a review count.
    const ld = '<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"iPhone 16","offers":[{"@type":"AggregateOffer","lowPrice":89900.00,"priceCurrency":"INR"}]}</script>';
    assert.equal(F.pagePrice(ld), 89900);
    assert.equal(F.pagePrice('<script type="application/ld+json">[{"@graph":[{"@type":"Product","offers":{"@type":"Offer","price":"1299","priceCurrency":"INR"}}]}]</script>'), 1299);
    assert.equal(F.pagePrice('<div id="corePriceDisplay_desktop_feature_div"><span class="a-price-whole">1,399<span class="a-price-decimal">.</span></span></div>'), 1399);
    assert.equal(F.pagePrice('<meta property="product:price:amount" content="2499.00">'), 2499);
    assert.ok(Number.isNaN(F.pagePrice('<p>₹999</p>')));
    const shop = 'Toys & Games Under ₹500 Video Games Search Amazon.in boAt Airdopes 141 4.1 out of 5 stars 11,161 ratings ' + 'Free delivery. '.repeat(10);
    assert.deepEqual(F.checkText({ below: 1350 }, shop, undefined, 1399), { yes: false, saw: 'price ₹1,399' });
    assert.ok(Number.isNaN(F.mainPrice(shop)));
    assert.deepEqual(F.checkText({ below: 1350 }, `${shop} Currently unavailable. We don't know when or if this item will be back in stock.`), { yes: false, saw: 'out of stock right now' });
    // The table is made from the parts of each page about the ask, not its menus; rows with nothing known are dropped.
    const long = Array.from({ length: 900 }, (_, i) => (i < 400 ? `Home Mobiles Laptops TV Menu item ${i}` : i % 50 === 0 ? 'Moto G96 5G Price Rs 22,999 Battery 5500 mAh Display 6.67 inch Camera 50 MP' : `Some other paragraph ${i}`)).join('\n');
    const asked = F.compareAsk({ ask: 'top 3 phones under 25000 for camera', matters: 'camera, battery, display, price' }, [{ title: 'x', url: 'https://x', text: long }])[1].content;
    assert.equal((asked.match(/Moto G96/g) || []).length, 10);
    assert.ok(asked.length < 6000);
    const table = F.compareHtml('Compared: phones', JSON.stringify({ columns: ['Option', 'Camera', 'Battery'], rows: [['Moto G96', '50 MP', '5500 mAh'], ['?', '?', '?'], ['Some phone', '?', '?']] }), []);
    assert.match(table, /Moto G96/);
    assert.doesNotMatch(table, /Some phone/);
    assert.match(table, /Check the details on each site before you decide/);
    assert.equal(F.checkText({ words: ['admit card'] }, 'Sorry, we just need to make sure you are not a robot.').saw, 'the page could not be read');
    // A short real page is read as it is, not taken for a wall.
    assert.deepEqual(F.checkText({ words: ['admit card'] }, 'Hall tickets will be out soon.'), { yes: false, saw: 'not yet' });
    assert.equal(F.checkText({ words: ['admit card'] }, '').unreadable, true);
    // A price watch on a shop's home page is refused (any cheaper item would count); words on a home page are fine.
    const pageQ = F.questionsFor('watch', { when: 'below' }).find((q) => q.key === 'page');
    assert.match(F.answerProblem(pageQ, 'flipkart', { when: 'below' }), /home page/);
    assert.equal(F.answerProblem(pageQ, 'https://www.flipkart.com/apple-iphone-16/p/itm123', { when: 'below' }), '');
    assert.equal(F.answerProblem(pageQ, 'https://gate2027.iitr.ac.in', { when: 'words' }), '');
});

test('a model\u2019s plan is kept only as known steps, at most 10, with safe addresses', () => {
    const plan = F.parseModelPlan('Sure! {"title":"Hackathons","steps":[{"kind":"search","label":"Search hackathons in December","query":"hackathons India December 2026","take":"5"},{"kind":"read","label":"Read them","from":"search","take":5},{"kind":"write","label":"List them","what":"summary","ask":"List hackathons with dates and prizes"},{"kind":"save","label":"Save the list","name":"hackathons"},{"kind":"rm_rf","label":"x"},{"kind":"wait","label":"Again","every":1,"back":9}]}');
    assert.equal(plan.title, 'Hackathons');
    assert.deepEqual(plan.steps.map((s) => s.kind), ['search', 'read', 'write', 'save', 'wait']);
    assert.equal(plan.steps[0].take, 5);
    assert.equal(plan.steps[4].every, 5);
    assert.equal(plan.steps[4].back, 4);
    assert.equal(F.parseModelPlan('no json here'), undefined);
    assert.equal(F.parseModelPlan('{"title":"","steps":[]}'), undefined);
});

test('search results, page words and price checks are read right', () => {
    const html = '<div><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.smartprix.com%2Flaptops&amp;rut=x">Best <b>laptops</b> under 60000</a></div><a class="result__a" href="https://duckduckgo.com/y.js?ad_provider=x">Ad</a><a class="result__a" href="https://www.flipkart.com/laptops">Flipkart</a><a class="result__a" href="http://insecure.example">old</a>';
    assert.deepEqual(F.searchLinks(html, 5), [{ url: 'https://www.smartprix.com/laptops', title: 'Best laptops under 60000' }, { url: 'https://www.flipkart.com/laptops', title: 'Flipkart' }]);
    assert.equal(F.htmlText('<p>Hi&nbsp;there</p><script>x()</script><style>a{}</style><p>&#8377;5,000 &amp; more</p>'), 'Hi there\n₹5,000 & more');
    assert.deepEqual(F.checkText({ below: 55000 }, 'Price ₹59,999 was ₹64,999'), { yes: false, saw: 'price ₹59,999' });
    assert.equal(F.checkText({ below: 55000 }, 'Deal price: Rs. 54,499').yes, true);
    assert.equal(F.checkText({ changes: true }, 'Updated 5 minutes ago. Seats: 10', 'Updated 2 minutes ago. Seats: 10').yes, false);
    assert.equal(F.checkText({ changes: true }, 'Seats: 9', 'Seats: 10').yes, true);
});

test('each question is checked plainly, and only the ones that apply are asked', () => {
    assert.deepEqual(F.questionsFor('watch', { when: 'below' }).map((q) => q.key), ['what', 'page', 'when', 'limit', 'every']);
    const page = F.template('watch').questions[1];
    assert.equal(F.answerProblem(page, 'flipkart'), '');
    assert.match(F.answerProblem(page, 'my college site'), /full link/);
    assert.equal(F.answerProblem(page, 'https://results.example.ac.in'), '');
    assert.equal(F.answerProblem(F.template('compare').questions[1], ''), '');
});
