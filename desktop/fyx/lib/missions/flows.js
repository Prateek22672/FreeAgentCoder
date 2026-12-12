'use strict';

/**
 * Agent tasks beyond jobs (12 Dec 2026, the owner: "jobs is an example ... it should be able to take or understand different
 * other tasks ... a wizard form of inputs ... not like a google form scroll ... asking prior permissions and telling the
 * boundaries ... if you want you can give me more access with your own risks ... plan and connect the task visually and show
 * it like n8n: this is the working plan").
 *
 * A task is a plan of steps of a few known kinds, each with the access it needs. Fyx plans it from the person's answers (or
 * their own words), shows it as connected boxes with what it may and may never do, and runs it only after Start. Looking,
 * opening and telling are always allowed; the AI reading pages, typing and pressing buttons are the person's choice; paying,
 * passwords and codes, deleting, bulk messages, "I agree" boxes and sending without them are never done. A step whose access
 * was not given becomes the person's own step: Fyx says exactly what to do and waits.
 *
 * Everything here is plain logic; the browser, the model and the files come in through deps (main.js), so it is all tested.
 */

const { siteFor } = require('../sites');

// ---- what a step may do --------------------------------------------------------------------------------------------------

/** Access a step needs. `ask: true` ones are off until the person turns them on. */
const ACCESS = {
    look: { label: 'Looks', say: 'Opens and reads web pages. Changes nothing.' },
    open: { label: 'Opens', say: 'Opens apps, sites and folders on this computer.' },
    tell: { label: 'Tells you', say: 'A notification and the corner card.' },
    save: { label: 'Saves', say: 'Saves a file in Documents\\Fyx. Never changes or deletes yours.' },
    you: { label: 'You', say: 'Your step: Fyx waits.' },
    ai: { label: 'AI reads', ask: true, say: 'Sends the page or chat text to the AI model so it can write for you. Never passwords, codes or card numbers.', risk: 'The text leaves this computer for the AI model, like pasting it into ChatGPT.' },
    type: { label: 'Types', ask: true, say: 'Types into boxes on the page from your saved details or a draft you see first.', risk: 'A wrong guess can go into a box. You check every box before anything is sent.' },
    click: { label: 'Clicks', ask: true, say: 'Presses buttons like Next, Search or a chat’s name. Never Pay, Send, Submit or Delete.', risk: 'A page can change under it and the press can land on the wrong thing. You can stop it at any step.' },
};

const KINDS = {
    open: { access: 'look', icon: 'web' },
    search: { access: 'look', icon: 'web' },
    read: { access: 'look', icon: 'doc' },
    check: { access: 'look', icon: 'bolt' },
    wait: { access: 'look', icon: 'clock' },
    fill: { access: 'type', icon: 'form' },
    type: { access: 'type', icon: 'form' },
    click: { access: 'click', icon: 'bolt' },
    write: { access: 'ai', icon: 'life' },
    save: { access: 'save', icon: 'file' },
    tell: { access: 'tell', icon: 'bell' },
    app: { access: 'open', icon: 'sys' },
    site: { access: 'open', icon: 'web' },
    folder: { access: 'open', icon: 'file' },
    you: { access: 'you', icon: 'todo' },
};

/** Never done, whatever is turned on. Each is also checked in the steps themselves, not only shown. */
const NEVER = [
    { id: 'pay', say: 'Pay, or type card, UPI or bank details', re: /\b(?:pay|payment|upi|card number|cvv|checkout|buy now|place (?:the )?order|net ?banking|transfer money)\b/i },
    { id: 'secret', say: 'Type passwords or one-time codes', re: /\b(?:password|passcode|otp|one[- ]time code|pin code|mpin)\b/i },
    { id: 'delete', say: 'Delete anything', re: /\b(?:delete|erase|wipe|remove (?:my )?account|deactivate)\b/i },
    { id: 'bulk', say: 'Message many people at once', re: /\b(?:everyone|all (?:my )?contacts|broadcast|bulk|mass message|every group)\b/i },
    { id: 'agree', say: 'Tick “I agree” or legal boxes for you', re: /\b(?:i agree|accept (?:the )?terms|terms (?:and|&) conditions|consent)\b/i },
    { id: 'send', say: 'Send, submit or post anything without you', re: /\b(?:send|submit|post|publish|apply now|confirm order)\b/i },
];

const clean = (s, max = 200) => String(s ?? '').replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
/** Cut at a whole word with "…", never mid-word ("…with cash priz"). */
const cutWords = (s, max) => {
    const t = clean(s, 400);
    if (t.length <= max) {
        return t;
    }
    const cut = t.slice(0, max - 1);
    return `${cut.slice(0, cut.lastIndexOf(' ') > max / 2 ? cut.lastIndexOf(' ') : cut.length).replace(/[\s,;:-]+$/, '')}…`;
};
const splitList = (s) => String(s || '').split(/[,;\n]+|\band\b/).map((x) => clean(x, 60)).filter(Boolean);
const num = (s) => {
    const m = /(\d[\d,]*(?:\.\d+)?)\s*(k|l|lakh|lac)?\b/i.exec(String(s || '').replace(/₹|rs\.?|inr/gi, ''));
    if (!m) {
        return NaN;
    }
    const n = Number(m[1].replace(/,/g, ''));
    return /^k$/i.test(m[2] || '') ? n * 1000 : /^l|lakh|lac/i.test(m[2] || '') ? n * 100000 : n;
};
const host = (url) => {
    try {
        return new URL(url).hostname.replace(/^www\./, '');
    } catch {
        return 'the page';
    }
};

/** A web address for what the person gave: a link, a domain, or a known site's name. Only https. */
function pageUrl(said) {
    const s = clean(said, 400);
    if (/^https:\/\/[^\s"'<>]+$/i.test(s)) {
        return s;
    }
    if (/^http:\/\/[^\s"'<>]+$/i.test(s)) {
        return s.replace(/^http:/i, 'https:');
    }
    const site = siteFor(`open ${s}`, { inIndia: true });
    return site && /^https:\/\//.test(site.url) ? site.url : '';
}

/** True for a site's front page (no path, no search): fine to watch for words, wrong for one product's price. */
function siteRoot(url) {
    try {
        const u = new URL(url);
        return (u.pathname === '/' || u.pathname === '') && !u.search;
    } catch {
        return false;
    }
}

// ---- the tasks a person can pick ---------------------------------------------------------------------------------------

const EVERY = [['15', 'Every 15 minutes'], ['60', 'Every hour'], ['180', 'Every 3 hours'], ['1440', 'Once a day']];
const everyLabel = (m) => (EVERY.find(([v]) => v === String(m)) || [0, `Every ${m} minutes`])[1].toLowerCase();

/**
 * Each task: the questions (one per screen in the app), and the plan its answers make. `show` hides a question that does
 * not apply. Steps carry only what the runner needs; labels are what the boxes say.
 */
const TEMPLATES = [
    {
        id: 'watch',
        title: 'Tell me when something changes',
        blurb: 'A result, a price, seats, a registration opening. I keep looking at the page and tell you the moment it happens.',
        tone: 'p-b',
        questions: [
            { key: 'what', ask: 'What should I keep an eye on?', hint: 'A result, a price, seats, a form opening.', type: 'text', ph: 'GATE 2027 result' },
            { key: 'page', ask: 'Which page shows it?', hint: 'Paste the link, or a site’s name. For a price, the product’s own page.', type: 'url', ph: 'https://…', productFor: ['when', 'below'] },
            { key: 'when', ask: 'Tell you when the page…', type: 'choice', options: [['words', 'Says certain words', 'like “Result declared”'], ['below', 'Shows a price below a number', 'for a price drop'], ['changes', 'Changes at all', 'any new text']] },
            { key: 'words', ask: 'Which words should I look for?', hint: 'Any one of them counts. Separate with commas.', type: 'text', ph: 'Result declared, Scorecard', show: ['when', 'words'] },
            { key: 'limit', ask: 'Below what price?', hint: 'In rupees.', type: 'number', ph: '55000', show: ['when', 'below'] },
            { key: 'every', ask: 'How often should I look?', type: 'choice', options: EVERY.map(([v, l]) => [v, l]) },
        ],
        build(a) {
            const url = pageUrl(a.page);
            const when = a.when === 'below' ? { below: num(a.limit) } : a.when === 'words' ? { words: splitList(a.words) } : { changes: true };
            const what = clean(a.what, 60) || 'it';
            // "NEET 2027 admit card": the words count only beside 2027, not on last year's "Download of Admit cards" link.
            const year = (/\b(20\d\d)\b/.exec(a.what || '') || [])[1];
            if (year && when.words) {
                when.year = year;
            }
            const checkSay =when.below ? `Is the price below ₹${Number(when.below).toLocaleString('en-IN')}?` : when.words ? `Does it say “${when.words.slice(0, 3).join('” or “')}”?` : 'Has anything changed?';
            return {
                title: `Watching: ${what}`,
                line: `${host(url)}, ${everyLabel(a.every || 60)}`,
                steps: [
                    { kind: 'read', label: `Look at ${host(url)}`, url },
                    { kind: 'check', label: checkSay, ...when, yes: 3, no: 2 },
                    { kind: 'wait', label: `Look again ${everyLabel(a.every || 60)}`, every: Number(a.every) || 60, back: 0, days: 14 },
                    { kind: 'tell', label: `Tell you: ${what}`, text: when.below ? `${what} is below ₹${Number(when.below).toLocaleString('en-IN')} on ${host(url)} now.` : when.changes ? `${what}: the page on ${host(url)} changed.` : `${what}: it’s on ${host(url)} now.`, url },
                ],
            };
        },
    },
    {
        id: 'compare',
        title: 'Research and compare',
        blurb: 'Phones, laptops, courses, colleges, plans. I read the top pages and make you a side-by-side table, with the links.',
        tone: 'p-g',
        questions: [
            { key: 'what', ask: 'What should I compare?', hint: 'Say the budget or the use if it matters.', type: 'text', ph: 'Laptops under ₹60,000 for coding' },
            { key: 'matters', ask: 'What matters most to you?', hint: 'Optional. These become the table’s columns.', type: 'text', ph: 'battery, weight, RAM, price', optional: true },
            { key: 'where', ask: 'Where should I look?', type: 'choice', options: [['web', 'The whole web', 'reviews and shops'], ['amazon', 'Amazon', 'amazon.in'], ['flipkart', 'Flipkart', 'flipkart.com'], ['site', 'A site I name', '']] },
            { key: 'site', ask: 'Which site?', type: 'url', ph: 'smartprix.com', show: ['where', 'site'] },
            { key: 'count', ask: 'How many pages should I read?', type: 'choice', options: [['3', '3', 'quick'], ['5', '5', 'better'], ['8', '8', 'thorough']] },
        ],
        build(a) {
            const what = clean(a.what, 120);
            const site = a.where === 'amazon' ? 'amazon.in' : a.where === 'flipkart' ? 'flipkart.com' : a.where === 'site' ? host(pageUrl(a.site)) : '';
            const count = Math.min(8, Math.max(2, Number(a.count) || 5));
            return {
                title: `Comparing: ${cutWords(what, 60)}`,
                line: `${count} pages${site ? ` on ${site}` : ' from the web'}${a.matters ? `, by ${clean(a.matters, 60)}` : ''}`,
                steps: [
                    { kind: 'search', label: `Search${site ? ` ${site}` : ' the web'} for “${clean(what, 40)}”`, query: `${what}${site && site !== 'the page' ? ` site:${site}` : ''}`, take: count },
                    { kind: 'read', label: `Read the top ${count} pages`, from: 'search', take: count },
                    { kind: 'write', label: 'Make a comparison table', what: 'compare', ask: what, matters: clean(a.matters, 120) },
                    { kind: 'save', label: 'Save it in Documents\\Fyx', name: what },
                    { kind: 'tell', label: 'Open it for you', open: true },
                ],
            };
        },
    },
    {
        id: 'form',
        title: 'Fill a form on a website',
        blurb: 'A registration, an application, a college or exam form. I fill what I know from your details; you check it and submit.',
        tone: 'p-y',
        questions: [
            { key: 'page', ask: 'Which form? Paste its link.', hint: 'The page with the form on it.', type: 'url', ph: 'https://forms.gle/…' },
            { key: 'extra', ask: 'Anything I should know for this form?', hint: 'Optional.', type: 'text', ph: 'Use my college email', optional: true },
        ],
        build(a) {
            const url = pageUrl(a.page);
            return {
                title: `Filling a form on ${host(url)}`,
                line: host(url),
                steps: [
                    { kind: 'open', label: `Open ${host(url)}`, url },
                    { kind: 'read', label: 'Find the form’s questions' },
                    { kind: 'fill', label: 'Fill it from your saved details', note: clean(a.extra, 120) },
                    { kind: 'you', label: 'You check it and submit it yourself', line: 'I filled what I could and marked it on the page. Check every answer, fill the rest, and press Submit yourself. Then press Continue.' },
                ],
            };
        },
    },
    {
        id: 'whatsapp',
        title: 'Help me reply on WhatsApp',
        blurb: 'I open the chats you name, read the last messages and write a reply in the box. You read it and press Send.',
        tone: 'p-g',
        never: ['Press Send in WhatsApp. WhatsApp bans numbers that send automated messages, so you always press it.'],
        questions: [
            { key: 'who', ask: 'Whose chats?', hint: 'Names as they appear in WhatsApp. Up to 5.', type: 'text', ph: 'Mom, Rahul, Project group' },
            { key: 'how', ask: 'How should the replies sound?', type: 'choice', options: [['me', 'Like me, casual', 'short and friendly'], ['polite', 'Polite', 'for seniors and work'], ['short', 'Very short', 'one line']] },
            { key: 'say', ask: 'Anything the replies should say?', hint: 'Optional.', type: 'text', ph: 'I’m in a meeting, will call at 6', optional: true },
        ],
        build(a) {
            const who = splitList(a.who).slice(0, 5);
            return {
                title: `WhatsApp replies: ${who.join(', ')}`,
                line: `${who.length} chat${who.length === 1 ? '' : 's'}, ${{ me: 'casual', polite: 'polite', short: 'very short' }[a.how] || 'casual'}`,
                steps: [
                    { kind: 'open', label: 'Open WhatsApp Web', url: 'https://web.whatsapp.com/' },
                    { kind: 'you', label: 'You sign in, if it asks', line: 'If WhatsApp shows a code, scan it with your phone (WhatsApp → Linked devices). Wait for your chats to show, then press Continue.', signin: true },
                    ...who.flatMap((name) => [
                        { kind: 'click', label: `Open the chat with ${name}`, chat: name },
                        { kind: 'read', label: `Read ${name}’s last messages`, chatRead: true },
                        { kind: 'write', label: `Write a reply to ${name}`, what: 'reply', to: name, tone: a.how || 'me', say: clean(a.say, 160) },
                        { kind: 'type', label: 'Put it in the message box', from: 'draft' },
                        { kind: 'you', label: 'You read it and press Send', line: `The reply to ${name} is in the box. Change anything you like, press Send in WhatsApp yourself, then press Continue.` },
                    ]),
                ],
            };
        },
    },
    {
        id: 'setup',
        title: 'Open my work setup',
        blurb: 'Your apps, sites and folder for a study session or a work day, all opened in one go.',
        tone: 'p-y',
        questions: [
            { key: 'apps', ask: 'Which apps?', hint: 'Optional. Separate with commas.', type: 'text', ph: 'VS Code, Spotify', optional: true },
            { key: 'sites', ask: 'Which sites?', hint: 'Optional. Names or links.', type: 'text', ph: 'gmail, github, leetcode', optional: true },
            { key: 'folder', ask: 'Which folder?', hint: 'Optional.', type: 'choice', optional: true, options: [['', 'No folder', ''], ['documents', 'Documents', ''], ['downloads', 'Downloads', ''], ['desktop', 'Desktop', '']] },
        ],
        build(a) {
            const apps = splitList(a.apps).slice(0, 6);
            const sites = splitList(a.sites).slice(0, 6).map((s) => ({ s, url: pageUrl(s) })).filter((x) => x.url);
            return {
                title: 'Opening your work setup',
                line: [...apps, ...sites.map((x) => host(x.url))].join(', ') || 'nothing chosen',
                steps: [
                    ...apps.map((name) => ({ kind: 'app', label: `Open ${name}`, name })),
                    ...sites.map((x) => ({ kind: 'site', label: `Open ${host(x.url)}`, url: x.url })),
                    ...(a.folder ? [{ kind: 'folder', label: `Open your ${a.folder}`, place: a.folder }] : []),
                    { kind: 'tell', label: 'Tell you it’s ready', text: 'Your setup is open.' },
                ],
            };
        },
    },
];

const CUSTOM = { id: 'custom', title: 'Something else', blurb: 'Tell me in your own words. I turn it into a plan you can see before anything starts.', tone: 'p-b', questions: [{ key: 'ask', ask: 'What should I do for you?', hint: 'Say what, where and when. For example: “tell me when the TCS NQT registration opens”.', type: 'long', ph: 'Compare the top 3 phones under ₹25,000 for camera' }] };

const template = (id) => TEMPLATES.find((t) => t.id === id) || (id === 'custom' ? CUSTOM : undefined);

/** The questions still to show for these answers, in order. */
function questionsFor(id, answers = {}) {
    const t = template(id);
    return t ? t.questions.filter((q) => !q.show || answers[q.show[0]] === q.show[1]) : [];
}

/** The tasks as the app's picker and questions need them: words and choices only. */
const forScreen = () => [...TEMPLATES, CUSTOM].map((t) => ({ id: t.id, title: t.title, blurb: t.blurb, tone: t.tone, never: t.never || [], questions: t.questions }));

/** A problem with one answer, said plainly, or ''. */
function answerProblem(q, value, answers = {}) {
    const v = clean(value, 400);
    if (!v) {
        return q.optional ? '' : q.type === 'choice' ? 'Pick one.' : 'I need this one.';
    }
    if (q.type === 'url' && !pageUrl(v)) {
        return 'Paste the full link (starting with https://), or a site I know, like Flipkart or Naukri.';
    }
    // A price on a shop's home page is any price on it: a price watch needs the product's own page.
    if (q.productFor && answers[q.productFor[0]] === q.productFor[1] && siteRoot(pageUrl(v))) {
        return `That is ${host(pageUrl(v))}’s home page, where any cheaper item would count. Open the product there and paste its link.`;
    }
    if (q.type === 'number' && !(num(v) > 0)) {
        return 'A number, like 55000.';
    }
    if (q.type === 'choice' && !q.options.some(([o]) => o === v)) {
        return 'Pick one.';
    }
    return '';
}

// ---- checking a plan ---------------------------------------------------------------------------------------------------

const MAX_STEPS = 30;
/** Steps that press, type or open nothing on a page. */
const LOOKS_ONLY = new Set(['read', 'check', 'wait', 'search', 'save', 'tell', 'write']);

/**
 * The plan as it will run with these grants: every step's kind known, addresses https only, nothing on the never list, and
 * each step whose access was not given turned into the person's own step. Returns { steps, needs, blocked }.
 * @param {object[]} steps
 * @param {{ ai?: boolean, type?: boolean, click?: boolean }} grants
 */
function checkPlan(steps, grants = {}) {
    const out = [];
    const blocked = [];
    const needs = new Set();
    for (const raw of (Array.isArray(steps) ? steps : []).slice(0, MAX_STEPS)) {
        const kind = KINDS[raw && raw.kind];
        if (!kind) {
            continue;
        }
        const step = { ...raw, label: clean(raw.label, 90) || raw.kind };
        for (const key of ['url']) {
            if (step[key] !== undefined && !/^https:\/\/[^\s"'<>]+$/i.test(String(step[key]))) {
                delete step[key];
            }
        }
        if (['open', 'site'].includes(step.kind) && !step.url) {
            blocked.push({ label: step.label, why: 'no safe web address' });
            continue;
        }
        if (step.kind === 'read' && step.url === undefined && raw.url) {
            blocked.push({ label: step.label, why: 'no safe web address' });
            continue;
        }
        // What a step would press or type is checked against the never list, not only its label. A step that only looks (reads
        // a page, checks its words, waits, searches, saves or tells you) presses nothing: the words it looks for ("apply now",
        // "register now") are not an action (12 Dec showcase: a registration watch was handed to the person for that).
        const said = [step.label, step.chat, step.name, step.text, step.button].filter(Boolean).join(' ');
        const never = LOOKS_ONLY.has(step.kind) ? undefined : NEVER.find((n) => n.re.test(said) && !(n.id === 'send' && ['you', 'type'].includes(step.kind)));
        if (never && step.kind !== 'you') {
            blocked.push({ label: step.label, why: never.say });
            out.push({ kind: 'you', label: `You: ${step.label}`, line: `This step is yours: ${step.label}. Fyx never does it (${never.say.toLowerCase()}). Press Continue when done, or Skip.`, was: step.kind, access: 'you' });
            continue;
        }
        const access = kind.access;
        if (ACCESS[access].ask && !grants[access]) {
            out.push({ ...step, access: 'you', asYou: true, was: step.kind });
            continue;
        }
        needs.add(access);
        out.push({ ...step, access });
    }
    return { steps: out, needs: [...needs], blocked };
}

/** The opt-in access a plan would use, so the boundaries screen asks only about those. */
const wants = (steps) => [...new Set((steps || []).map((s) => KINDS[s.kind]?.access).filter((a) => ACCESS[a]?.ask))];

// ---- planning from the person's own words -------------------------------------------------------------------------------

/**
 * A task from a line, with what it already says filled in; undefined when no task fits (then the model may plan, on the
 * person's press). The rest of the questions are asked one by one.
 */
function planFromWords(text) {
    const t = clean(text, 400);
    const low = t.toLowerCase();
    if (!t) {
        return undefined;
    }
    if (/\b(?:apply|applying)\b.*\b(?:jobs?|internships?)\b|\bjob (?:hunt|search)\b|\bfind (?:me )?(?:a )?(?:job|internship)s?\b/.test(low)) {
        return { id: 'jobs', answers: {} };
    }
    if (/\bwhats ?app\b/.test(low) && /\b(?:repl\w*|answer|respond|message|chat)/.test(low)) {
        const who = /\b(?:to|for|from)\s+([a-z][\w ,&]+?)(?:'s)?(?:\s+(?:chat|chats|messages?|on whats ?app)\b|$)/i.exec(t);
        // "Mom and Rahul" are two chats, not one called "Mom and Rahul".
        return { id: 'whatsapp', answers: who ? { who: who[1].replace(/\b(?:my|the)\b/gi, '').replace(/\s+(?:and|&)\s+/gi, ', ').replace(/\s+/g, ' ').trim() } : {} };
    }
    const url = (/(https:\/\/[^\s"'<>]+)/i.exec(t) || [])[1];
    if (/\b(?:tell|notify|alert|ping|let|remind) me (?:know )?(?:when|if|once|the moment)\b|\b(?:watch|track|monitor|keep (?:an )?eye on)\b|\bprice drops?\b|\b(?:when|once) .+ (?:is|are|gets?) (?:out|open|released|declared|available|live|announced)\b/.test(low)) {
        const answers = {};
        const below = /\b(?:below|under|less than|drops? (?:to|below))\s*(?:₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d+)?\s*(?:k|lakh|l)?)/i.exec(t);
        if (below) {
            answers.when = 'below';
            answers.limit = String(num(below[1]));
        } else if (/\b(?:result|results|declared|released|out|open|opens|live|announced|available|admit card|hall ticket|registration)\b/.test(low)) {
            answers.when = 'words';
        } else if (/\b(?:anything|something)\s+(?:changes|is new|new)\b|\bchanges?\b|\bupdated?\b|\bnew (?:post|notice|update|item)s?\b/.test(low)) {
            answers.when = 'changes';
        }
        // "…when it says…" names nothing: then the thing watched is the one after "watch".
        const what = [/\b(?:when|if|once|the moment)\s+(?:the\s+)?(.+?)\s+(?:is|are|gets?|goes|comes?|drops?|falls?|reaches|hits|crosses|changes|says|shows|opens?|starts?|begins?)\b/i, /\b(?:watch|track|monitor|keep (?:an )?eye on)\s+(?:the\s+)?(.+?)(?:\s+(?:page|website|site))?(?:\s+(?:on|at|for|and|every)\b|,|$)/i]
            .map((re) => re.exec(t)).find((m) => m && !/^(?:it|this|that|they|there|its|anything|something)$/i.test(m[1].trim()));
        if (what) {
            // "the iPhone 16 price on flipkart" → "iPhone 16 price": the site is its own answer; "this iphone" → "iphone".
            answers.what = clean(what[1].replace(/\s+(?:on|at|from)\s+\S+$/i, '').replace(/^(?:this|that|my|the)\s+/i, '').replace(/^(?:the\s+)?price\s+(?:of|for)\s+/i, ''), 60);
        }
        const every = everyFrom(low);
        if (every) {
            answers.every = every;
        }
        const opens = /\b(?:registration|form|applications?)\b.*\b(?:open|opens|start|starts)\b|\b(?:open|opens)\b.*\b(?:registration|form)\b/.test(low);
        if (answers.when === 'words') {
            answers.words = /\bresult/.test(low) ? 'result declared, results declared, scorecard, result is out' : opens ? 'registration open, apply now, register now, registrations open, application form, apply online, online application' : /\badmit card|hall ticket/.test(low) ? 'admit card, hall ticket, download admit card' : '';
            if (!answers.words) {
                delete answers.words;
            }
        }
        const site = url || (/\bon\s+([a-z][\w.]+(?:\.[a-z]{2,})?)\b/i.exec(t) || [])[1];
        // A shop's home page is not filled in for a price watch: the question asks for the product's own page.
        if (site && pageUrl(site) && !(answers.when === 'below' && siteRoot(pageUrl(site)))) {
            answers.page = pageUrl(site);
        }
        if (!answers.what && answers.when === 'changes' && answers.page) {
            answers.what = `Updates on ${host(answers.page)}`;
        }
        return { id: 'watch', answers };
    }
    // Several things to open at once ("open vs code, github and my downloads") is the work setup, before "vs" reads as a comparison.
    const opens = /^(?:please\s+)?(?:open|start|launch)\s+(?:up\s+)?(.+)$/i.exec(t);
    if (opens && /,|\band\b/.test(opens[1]) && !/\b(?:compare|which|better|price|cheapest|table)\b/.test(low)) {
        // "…and leetcode for my study session": what it is for is not one of the things to open.
        return { id: 'setup', answers: setupFrom(opens[1].replace(/\s+(?:for|to)\s+(?:my|the|a|today'?s?|some)?\s*(?:work|study|studying|coding|office|session|study session|work day|day|exam prep|practice)\b.*$/i, '')) };
    }
    if (/\b(?:compare|comparison|research|which is (?:the )?better|best\s+\w+\s+(?:under|below|for)|top \d+|shortlist|(?:in|into|as) a table|side by side)\b|\bvs\.?(?!\s*code)\b|\bfind\s+(?:me\s+)?(?:the\s+)?(?:\d+|some|a few)\s+.+\b(?:table|list|links|compare)\b|^(?:please\s+)?(?:list|look up)\s+\w/.test(low)) {
        const what = t.replace(/^(?:please\s+)?(?:can you\s+)?(?:compare|research|find(?: me)?|show me|tell me|get(?: me)?|give me|list|look up|shortlist|which is (?:the )?better(?: of)?:?)\s+(?:the\s+)?/i, '').replace(/\s+(?:and\s+)?(?:put|make|give|show)\s+(?:them|it|me)?\s*(?:in|into|as)?\s*a\s+(?:table|list)\b.*$/i, '')
            .replace(/[\s,]+(?:(?:in|into|as) a (?:table|list)|side by side|(?:and\s+)?(?:tell me\s+)?which (?:one )?is (?:the )?(?:better|best)\??)$/i, '').replace(/\s+(?:for me|please)$/i, '');
        const where = /\bamazon\b/.test(low) ? 'amazon' : /\bflipkart\b/.test(low) ? 'flipkart' : undefined;
        return { id: 'compare', answers: { what: clean(what, 120), ...(where ? { where } : {}) } };
    }
    if (/\b(?:fill|complete)\b.*\bform\b|\bform\b.*\b(?:fill|for me)\b|\bregister me\b/.test(low)) {
        return { id: 'form', answers: url ? { page: url } : {} };
    }
    if (/\b(?:open|start|set ?up)\b.*\b(?:work|study|office|coding)\s+(?:setup|session|apps|things)\b|\bmy (?:work|study) setup\b/.test(low)) {
        return { id: 'setup', answers: {} };
    }
    return undefined;
}

/** "every hour", "every 30 minutes", "daily" → the nearest of the watch's own choices (minutes, as text). */
function everyFrom(low) {
    let m;
    const n = /\bevery\s+(\d+)\s*(min|mins|minutes?|hours?|hrs?|h)\b/.exec(low);
    if (n) {
        m = Number(n[1]) * (/^h/.test(n[2]) ? 60 : 1);
    } else if (/\b(?:every|each)\s+hour\b|\bhourly\b/.test(low)) {
        m = 60;
    } else if (/\b(?:every|each)\s+(?:day|morning|evening|night)\b|\bdaily\b|\bonce a day\b/.test(low)) {
        m = 1440;
    } else if (/\bevery\s+few\s+hours\b/.test(low)) {
        m = 180;
    }
    if (!m) {
        return undefined;
    }
    return EVERY.map(([v]) => v).reduce((best, v) => (Math.abs(Number(v) - m) < Math.abs(Number(best) - m) ? v : best));
}

// Names people say for sites in a work setup (anything with a dot is a site too); the rest are apps.
const SETUP_SITES = /^(?:gmail|mail|github|leetcode|youtube|yt|linkedin|notion|chatgpt|claude|gemini|calendar|google calendar|drive|google drive|docs|google docs|sheets|figma|canva|jira|slack web|whatsapp web|stack ?overflow|geeksforgeeks|gfg|hackerrank|codeforces|coursera|udemy|swayam|unstop|internshala)$/i;
const SETUP_FOLDER = /\b(documents|downloads|desktop)\b(?:\s+folder)?/i;
function setupFrom(list) {
    const apps = [];
    const sites = [];
    let folder;
    for (const raw of String(list).split(/\s*,\s*|\s+and\s+/i)) {
        const item = raw.replace(/^(?:my|the)\s+/i, '').replace(/\s+(?:app|website|site)$/i, '').trim();
        if (!item) {
            continue;
        }
        const f = SETUP_FOLDER.exec(item);
        if (f && /\bfolder\b|^(?:documents|downloads|desktop)$/i.test(item)) {
            folder = f[1].toLowerCase();
        } else if (/\bfolder\b/i.test(item)) {
            continue;
        } else if (SETUP_SITES.test(item) || /\.[a-z]{2,}(?:\/|$)/i.test(item)) {
            sites.push(item);
        } else {
            apps.push(item);
        }
    }
    return { ...(apps.length ? { apps: apps.join(', ') } : {}), ...(sites.length ? { sites: sites.join(', ') } : {}), ...(folder ? { folder } : {}) };
}

/** What the model is told when the person's words fit no task (only after they press "Plan it"). */
const PLAN_SYSTEM = `You plan small computer tasks for Fyx, a desktop assistant in India. Reply with JSON only: {"title": "...", "steps": [...]}.
Each step is one of:
{"kind":"open","label":"...","url":"https://..."} open a page in Fyx's own browser window
{"kind":"search","label":"...","query":"...","take":5} web search, keeps the top links
{"kind":"read","label":"..."} read the page that is open (or {"from":"search","take":5} to read the links found)
{"kind":"check","label":"...","words":["..."]} or {"below":12345} or {"changes":true} a yes/no test on what was read
{"kind":"wait","label":"...","every":60,"back":0} look again every N minutes from step number back
{"kind":"fill","label":"..."} fill the form on the page from the person's saved details
{"kind":"type","label":"...","text":"..."} type text into the box in focus
{"kind":"click","label":"...","button":"..."} press a button by its name
{"kind":"write","label":"...","what":"summary"|"compare"|"reply","ask":"..."} the AI writes from what was read
{"kind":"save","label":"...","name":"..."} save what was written as a file
{"kind":"tell","label":"...","text":"..."} tell the person
{"kind":"app","label":"...","name":"..."} open an app; {"kind":"site","label":"...","url":"https://..."} open a site in their browser
{"kind":"you","label":"...","line":"..."} a step only the person can do (sign in, decide, pay, submit)
Rules: at most 10 steps; labels under 8 words, plain English; https addresses only, and only ones you are sure exist (prefer search);
never pay, type passwords or codes, delete, message many people, tick legal boxes, or send/submit/post: make those a "you" step.
If the request is not a computer task, reply {"title":"","steps":[]}.`;

/** The model's plan, kept only if it is a plan: known kinds, at most 10 steps, short labels. */
function parseModelPlan(text) {
    const raw = String(text || '');
    const json = raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1);
    let got;
    try {
        got = JSON.parse(json);
    } catch {
        return undefined;
    }
    const steps = (Array.isArray(got && got.steps) ? got.steps : []).slice(0, 10).filter((s) => s && KINDS[s.kind]).map((s) => {
        const step = { kind: s.kind, label: clean(s.label, 80) || s.kind };
        for (const k of ['url', 'query', 'text', 'button', 'name', 'what', 'ask', 'line', 'from']) {
            if (typeof s[k] === 'string') {
                step[k] = clean(s[k], k === 'text' || k === 'line' ? 300 : 160);
            }
        }
        for (const k of ['take', 'every', 'back', 'below']) {
            if (Number.isFinite(Number(s[k])) && s[k] !== '' && s[k] !== null && s[k] !== undefined) {
                step[k] = Number(s[k]);
            }
        }
        if (Array.isArray(s.words)) {
            step.words = s.words.map((w) => clean(w, 40)).filter(Boolean).slice(0, 6);
        }
        if (s.changes) {
            step.changes = true;
        }
        return step;
    });
    if (!steps.length) {
        return undefined;
    }
    // A wait must point back to an earlier step, and a check needs something to test.
    for (const s of steps) {
        if (s.kind === 'wait') {
            s.every = Math.min(1440, Math.max(5, s.every || 60));
            s.back = Math.min(steps.indexOf(s), Math.max(0, s.back || 0));
        }
        if (s.kind === 'check' && !s.words && !(s.below > 0) && !s.changes) {
            s.changes = true;
        }
    }
    // What was written reaches the person: a plan that writes something but never saves or shows it gets those two steps
    // (12 Dec showcase: an RBI summary was written and then nobody saw it).
    const lastWrite = steps.map((s) => s.kind).lastIndexOf('write');
    if (lastWrite >= 0 && !steps.slice(lastWrite + 1).some((s) => s.kind === 'save')) {
        steps.splice(lastWrite + 1, 0, { kind: 'save', label: 'Save it in Documents\\Fyx', name: clean(got.title, 60) || 'Your task' });
        if (!steps.slice(lastWrite + 2).some((s) => s.kind === 'tell')) {
            steps.push({ kind: 'tell', label: 'Open it for you', open: true });
        }
    }
    return { title: clean(got.title, 60) || 'Your task', steps };
}

// ---- what the steps work with --------------------------------------------------------------------------------------------

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…', rupee: '₹' };

/** A page's words from its HTML: no scripts, no styles, no tags. */
function htmlText(html) {
    return String(html || '')
        .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<(?:br|\/p|\/div|\/li|\/h\d|\/tr)\b[^>]*>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITIES[e.toLowerCase()] ?? m))
        .replace(/[ \t\r\f\v]+/g, ' ')
        .replace(/ *\n */g, '\n')
        .replace(/\n\s*\n+/g, '\n')
        .trim();
}

/** Result links from DuckDuckGo's plain HTML results page. Only https pages, no ads, no repeats. */
function searchLinks(html, take = 5) {
    const out = [];
    const seen = new Set();
    const re = /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(String(html || ''))) && out.length < take) {
        let href = m[1].replace(/&amp;/g, '&');
        const uddg = /[?&]uddg=([^&]+)/.exec(href);
        if (uddg) {
            href = decodeURIComponent(uddg[1]);
        }
        if (href.startsWith('//')) {
            href = `https:${href}`;
        }
        if (!/^https:\/\//i.test(href) || /duckduckgo\.com\/y\.js|[?&]ad_provider=/.test(href)) {
            continue;
        }
        const key = href.replace(/[#?].*$/, '');
        if (seen.has(key)) {
            continue;
        }
        seen.add(key);
        out.push({ url: href, title: htmlText(m[2]).slice(0, 140) });
    }
    return out;
}

/** The yes or no of a check step on what was read. `before` is the last look's words, for "changes". */
/**
 * The page's own price: the first ₹ amount that is not an EMI, a saving, an offer or a cashback. Not the lowest one on the
 * page: a phone's page also says "₹2,999/month" and "Save ₹5,000", which would ring a price drop that never happened.
 */
function mainPrice(text) {
    const t = String(text || '');
    // "Rs" and "INR" as words only: "4.1 out of 5 stars 11,161" is a review count, not ₹11,161.
    for (const m of t.matchAll(/(?:₹|\brs\.?|\binr)\s*([\d,]{3,}(?:\.\d+)?)/gi)) {
        const n = Number(m[1].replace(/,/g, ''));
        const before = t.slice(Math.max(0, m.index - 24), m.index).toLowerCase();
        const after = t.slice(m.index + m[0].length, m.index + m[0].length + 18).toLowerCase();
        // "Under ₹500" is a shop's menu link, not this product's price.
        if (n < 10 || /(?:emi|save|saving|off|cashback|discount|extra|up ?to|offer|exchange|coupon|bank|m\.?r\.?p\.?|was|under|below|above|over|less than|more than|within)\W*$/.test(before) || /^\s*(?:\/|per\s*)(?:month|mo)|^\s*(?:off|cashback|emi|discount)/.test(after)) {
            continue;
        }
        return n;
    }
    return NaN;
}

/**
 * The product's own price from the page's code, which shops fill for search engines: the Product's offer (JSON-LD), the
 * price meta tags, or Amazon's "price to pay" box. A page's words also carry menu links ("Under ₹500") and sponsored items,
 * which the first ₹ amount in the text would take for the price (12 Dec, on a real Amazon and Flipkart page).
 */
function pagePrice(html) {
    const h = String(html || '');
    const ok = (v) => {
        const n = Number(String(v ?? '').replace(/[₹,\s]|rs\.?|inr/gi, ''));
        return n >= 10 && n < 1e8 ? n : NaN;
    };
    const offerPrice = (o) => {
        for (const x of [].concat(o || [])) {
            if (x && typeof x === 'object' && (!x.priceCurrency || /inr/i.test(x.priceCurrency))) {
                const n = ok(x.price ?? x.lowPrice ?? (x.priceSpecification && [].concat(x.priceSpecification)[0]?.price));
                if (n > 0) {
                    return n;
                }
            }
        }
        return NaN;
    };
    for (const m of h.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
        let data;
        try {
            data = JSON.parse(m[1].trim());
        } catch {
            continue;
        }
        const todo = [data];
        for (let k = 0; todo.length && k < 400; k++) {
            const x = todo.shift();
            if (Array.isArray(x)) {
                todo.push(...x);
            } else if (x && typeof x === 'object') {
                const types = [].concat(x['@type'] || []).join(' ');
                if (/\b(?:Product|ProductGroup|Offer|AggregateOffer)\b/.test(types)) {
                    const n = /Offer/.test(types) ? offerPrice(x) : offerPrice(x.offers);
                    if (n > 0) {
                        return n;
                    }
                }
                todo.push(...Object.values(x).filter((v) => v && typeof v === 'object'));
            }
        }
    }
    const meta = /<meta[^>]+(?:property|name|itemprop)="(?:product:price:amount|og:price:amount|price)"[^>]+content="([^"]+)"/i.exec(h) || /<meta[^>]+content="([^"]+)"[^>]+(?:property|name|itemprop)="(?:product:price:amount|og:price:amount|price)"/i.exec(h);
    if (meta && ok(meta[1]) > 0) {
        return ok(meta[1]);
    }
    const core = h.search(/id="(?:corePriceDisplay_desktop_feature_div|corePrice_feature_div|corePrice_desktop|apex_desktop)"/);
    if (core >= 0) {
        const whole = /class="a-price-whole">([\d,]+)/.exec(h.slice(core, core + 20000));
        if (whole && ok(whole[1]) > 0) {
            return ok(whole[1]);
        }
    }
    return NaN;
}

/** What a robot check, a sign-in wall or a page that never loaded says in place of the page. */
const WALL = /not a robot|captcha|verify (?:that )?you are (?:a )?human|are you (?:a )?human|enter the characters you see|unusual traffic|access denied|403 forbidden|checking your browser|enable javascript|please (?:sign|log) ?in to continue|sign in to continue|^loading\W*$|^please wait\W*$/i;

/**
 * "The latest RBI policy", "today's news": the search carries this month and year, or it finds last year's pages (12 Dec
 * showcase: the "latest" RBI statement summarised was from December 2024).
 */
function freshQuery(query, said = '', now = new Date()) {
    const q = String(query || '');
    if (/\b20\d\d\b/.test(q) || !/\b(?:latest|today|today[’']?s|todays|current|recent|newest|this (?:week|month|year)|right now|new)\b/i.test(`${q} ${said}`)) {
        return q;
    }
    return `${q} ${now.toLocaleString('en-IN', { month: 'long' })} ${now.getFullYear()}`;
}

/** A page that is a robot check or a wall, by its title or (short) words. */
const walled = (p) => /^(?:just a moment|attention required|access denied|are you a robot|security check|captcha)/i.test(String(p.title || '').trim()) || (String(p.text || '').length < 1500 && WALL.test(String(p.text || '').replace(/\s+/g, ' ')));

function checkText(step, text, before, price) {
    const t = String(text || '');
    // A page that gave nothing, or a robot check / sign-in wall instead of the page, is not "not yet": it could not be read.
    // A short real page ("Results will be announced soon") is read as it is.
    const flat = t.replace(/\s+/g, ' ').trim();
    const unreadable = flat.length < 8 || (flat.length < 1500 && WALL.test(flat));
    if (step.below > 0) {
        // The price the page's own product data gives, when the reader found one; the words only when it did not.
        // No price in the product data and the page says it cannot be bought: that is the answer, and the watch keeps looking.
        if (!(price > 0) && /\b(?:currently unavailable|out of stock|sold out|coming soon|notify me when available)\b/i.test(t) && !unreadable) {
            return { yes: false, saw: 'out of stock right now' };
        }
        const p = price > 0 ? price : mainPrice(t);
        if (!(p > 0)) {
            return { yes: false, saw: unreadable ? 'the page could not be read' : 'no price on the page', unreadable: true };
        }
        return { yes: p < step.below, saw: `price ₹${p.toLocaleString('en-IN')}` };
    }
    if (unreadable) {
        return { yes: false, saw: 'the page could not be read', unreadable: true };
    }
    if (step.words && step.words.length) {
        const low = t.toLowerCase();
        let other = '';
        for (const w of step.words) {
            const lw = String(w).toLowerCase();
            for (let at = lw ? low.indexOf(lw) : -1; at >= 0; at = low.indexOf(lw, at + 1)) {
                if (!step.year) {
                    return { yes: true, saw: `it says “${w}”` };
                }
                const near = low.slice(Math.max(0, at - 150), at + lw.length + 150);
                if (near.includes(String(step.year))) {
                    return { yes: true, saw: `it says “${w}” for ${step.year}` };
                }
                other = other || (/\b20\d\d\b/.exec(near) || [])[0] || 'another year';
            }
        }
        return { yes: false, saw: other ? `not yet (the page has it only for ${other})` : 'not yet' };
    }
    if (before === undefined) {
        return { yes: false, saw: 'first look, kept to compare' };
    }
    const norm = (s) => String(s || '').replace(/\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?|\d+\s*(?:seconds?|minutes?|mins?|hours?)\s*ago/gi, '').replace(/\s+/g, ' ').trim();
    const changed = norm(t) !== norm(before);
    return { yes: changed, saw: changed ? 'the page changed' : 'no change' };
}

const safe = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** What the AI is asked for a comparison, with the pages read. It answers JSON so the table is built here, safely. */
function compareAsk(step, pages) {
    const cols = step.matters ? `Columns to include: ${step.matters}.` : 'Pick the 4-6 columns that matter most for this.';
    // The parts of each page about what was asked, not its first lines: a review site's first 2,500 characters are its menus,
    // and the phones' battery and the hackathons' dates came back "?" (12 Dec showcase).
    const sources = pages.map((p, i) => `[${i + 1}] ${p.title} (${p.url})\n${pageExcerpt(p.text, `${step.ask} ${step.matters || ''}`, 4500)}`).join('\n\n');
    return [
        { role: 'system', content: 'You compare options for a person in India from web pages they gave you. Each row is one option (a product, a bank, a course, an internship, an event). Use only facts in the pages, and look through all of each page: the facts can be anywhere in it. Write "?" only when no page says it. Never fill a price with the budget the person gave. Exact numbers and dates; keep every amount in the currency the page uses. Leave out options that do not fit what was asked (another country, other dates, over the budget). A link column holds the page address the row came from when the page gives no better one. Reply with JSON only: {"columns":["Option", ...],"rows":[["name", ...]],"pick":"one or two plain sentences: which to choose for what the person asked, and why, from the table\'s facts; empty when there is nothing to choose (a list of news)","sources":[the number of the page each row came from, in row order]}' },
        { role: 'user', content: `Compare: ${step.ask}\n${cols}\nAt most 8 rows.\n\nPages:\n${sources}` },
    ];
}

const EXCERPT_SKIP = new Set(['the', 'and', 'for', 'with', 'under', 'below', 'top', 'best', 'compare', 'list', 'find', 'india', 'from', 'what', 'which', 'that', 'this', 'are', 'how', 'more', 'than']);
/**
 * The lines of a page about these words, in the page's own order, with the lines beside them (a table row or a spec list
 * runs over several), up to `budget` characters. A short page is given whole.
 */
function pageExcerpt(text, words, budget = 4500) {
    const t = String(text || '');
    if (t.length <= budget) {
        return t;
    }
    const keys = [...new Set(String(words || '').toLowerCase().match(/[\p{L}\p{N}₹]{3,}/gu) || [])].filter((w) => !EXCERPT_SKIP.has(w));
    const lines = t.split('\n').map((s) => s.trim()).filter((s) => s.length > 1);
    const scored = lines.map((s, i) => {
        const low = s.toLowerCase();
        let n = keys.reduce((sum, k) => sum + (low.includes(k) ? 2 : 0), 0);
        // A number that means something (a price, a size, a rate, a date), not a menu's "item 12".
        if (/₹|\brs\.?\s?\d|\d\s*%|\d\s*(?:gb|tb|mp|mah|hz|inch|"|months?|weeks?|days?|years?|lpa|k\b|lakh|l\b)|\b\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\s+\d{1,2}\b/i.test(s)) {
            n += 1;
        }
        if (s.length < 20 && !/\d/.test(s)) {
            n -= 1;
        }
        return { i, n };
    });
    const keep = new Set();
    let used = 0;
    for (const x of [...scored].sort((a, b) => b.n - a.n || a.i - b.i)) {
        if (x.n <= 0 || used >= budget) {
            break;
        }
        for (const j of [x.i, x.i + 1, x.i - 1, x.i + 2]) {
            if (j >= 0 && j < lines.length && !keep.has(j) && used + lines[j].length + 1 <= budget) {
                keep.add(j);
                used += lines[j].length + 1;
            }
        }
    }
    return keep.size ? [...keep].sort((a, b) => a - b).map((j) => lines[j]).join('\n') : t.slice(0, budget);
}

/** The comparison as a page: a table, the pick, and the links it came from. Every word from the model is escaped. */
function compareHtml(title, answer, pages, when = new Date()) {
    let got;
    try {
        const raw = String(answer || '');
        got = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
    } catch {
        got = undefined;
    }
    const columns = Array.isArray(got?.columns) ? got.columns.slice(0, 8).map((c) => clean(c, 40)) : [];
    // A row the pages said nothing about ("?" in every box after its name) is not an option. Each row keeps the page it came
    // from, shown as a link, so a number can be checked where it was read (12 Dec showcase: two runs gave SBI two 1-year rates).
    const from = Array.isArray(got?.sources) ? got.sources : [];
    const rows = Array.isArray(got?.rows)
        ? got.rows.slice(0, 8).map((r, k) => ({ r, src: Number(from[k]) })).filter((x) => Array.isArray(x.r)).map((x) => ({ cells: x.r.slice(0, columns.length || 8).map((c) => cutWords(c, 220)), page: pages[x.src - 1] })).filter((x) => x.cells.slice(1).some((c) => c && c !== '?') && x.cells[0] && x.cells[0] !== '?')
        : [];
    const withFrom = rows.some((x) => x.page);
    const fromCell = (p) => (p ? `<td><a href="${safe(p.url)}">${safe(host(p.url))}</a></td>` : '<td>?</td>');
    const table = columns.length && rows.length
        ? `<table><thead><tr>${columns.map((c) => `<th>${safe(c)}</th>`).join('')}${withFrom ? '<th>From</th>' : ''}</tr></thead><tbody>${rows.map((x) => `<tr>${x.cells.map((c) => `<td>${safe(c)}</td>`).join('')}${withFrom ? fromCell(x.page) : ''}</tr>`).join('')}</tbody></table>`
        : '<p>I could not build a table from these pages. The links I read are below.</p>';
    const pick = got && got.pick ? `<p class="pick"><b>My pick:</b> ${safe(clean(got.pick, 400))}</p>` : '';
    const links = `<ol>${pages.map((p) => `<li><a href="${safe(p.url)}">${safe(p.title || p.url)}</a></li>`).join('')}</ol>`;
    return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${safe(title)}</title><style>
body{font:15px/1.5 "Segoe UI",system-ui,sans-serif;max-width:1000px;margin:40px auto;padding:0 20px;color:#1c1c1e;background:#faf8f3}
h1{font-size:26px;margin:0 0 4px}small{color:#6e6a60}table{border-collapse:collapse;width:100%;margin:22px 0;background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 2px 10px rgba(0,0,0,.06)}
th,td{padding:10px 12px;text-align:left;border-bottom:1px solid #eee;vertical-align:top}th{background:#f2efe6;font-weight:600}.pick{background:#fff6d6;padding:12px 16px;border-radius:12px}a{color:#0a64d8}</style></head>
<body><h1>${safe(title)}</h1><small>Made by Fyx on ${safe(when.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }))} from the pages below. Check the details on each site before you decide.</small>${table}${pick}<h3>Pages I read</h3>${links}</body></html>`;
}

/** What the AI is asked for a reply: the last messages, who it is for, how it should sound. */
function replyAsk(step, chat) {
    const tone = { me: 'casual and friendly, like a young Indian person texting (Hinglish is fine if they use it)', polite: 'polite and respectful', short: 'one short line' }[step.tone] || 'casual and friendly';
    return [
        { role: 'system', content: 'You write one WhatsApp reply for the person, in their voice, to the last messages of a chat. Reply with the message text only: no quotes, no explanation. Never promise money, share codes or passwords, or agree to anything legal.' },
        { role: 'user', content: `Chat with ${step.to}. Their last messages (newest last):\n"""\n${String(chat || '').slice(-2500)}\n"""\nTone: ${tone}.${step.say ? `\nThe reply should say: ${step.say}` : ''}` },
    ];
}

/** A file name from the task's words: letters, digits and dashes, with the date. */
function fileName(name, when = new Date(), ext = 'html') {
    const base = String(name || 'fyx').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'fyx';
    const d = `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, '0')}-${String(when.getDate()).padStart(2, '0')}`;
    return `${base}-${d}.${ext}`;
}

// ---- running a plan -----------------------------------------------------------------------------------------------------

/**
 * Runs a flow's steps in order, with jumps for a check and a wait. `h` comes from the runner (lib/missions/index.js):
 * gate (pause/stop between steps), need (wait for the person), store, sleep. `deps.flow` does the outside work.
 */
async function runFlow(m, h) {
    const { store, gate, need, sleep } = h;
    const io = h.deps.flow;
    const steps = m.brief.steps;
    // What was read and written stays in memory only: the task kept on disk has labels, states and times, never page words.
    const vars = h.vars;
    let i = Math.max(0, m.items.findIndex((it) => it.state !== 'sent' && it.state !== 'skipped'));
    if (i < 0) {
        i = 0;
    }
    let guard = 0;
    while (i < steps.length && guard++ < 5000) {
        await gate(m);
        const s = steps[i];
        const it = m.items[i];
        store.item(m, it, 'working');
        store.set(m, { now: s.label });
        let next = i + 1;
        if (s.asYou || s.kind === 'you') {
            const line = s.kind === 'you' ? s.line || s.label : yourStep(s, vars);
            if (s.asYou && s.was === 'type' && vars.draft) {
                await io.clip(vars.draft);
            }
            if (s.signin || s.kind === 'you' || s.asYou) {
                await io.front();
            }
            const a = await need(m, { kind: 'you', line, job: s.label, buttons: ['continue', 'skip'] });
            store.item(m, it, a === 'skip' ? 'skipped' : 'sent', a === 'skip' ? 'you skipped it' : 'you did it');
            i = next;
            continue;
        }
        let why = '';
        switch (s.kind) {
            case 'open': {
                const ok = await io.open(s.url, m.title);
                if (!ok) {
                    store.item(m, it, 'failed', 'the page did not open');
                    store.set(m, { state: 'failed', now: `Could not open ${host(s.url)}.` });
                    return;
                }
                vars.url = s.url;
                break;
            }
            case 'search': {
                const links = await io.search(freshQuery(s.query, m.line), s.take || 5);
                vars.links = links;
                why = `${links.length} link${links.length === 1 ? '' : 's'}`;
                if (!links.length) {
                    store.item(m, it, 'failed', 'nothing found');
                    store.set(m, { state: 'failed', now: 'The search found nothing. Try other words.' });
                    return;
                }
                break;
            }
            case 'read': {
                if (s.from === 'search') {
                    vars.pages = [];
                    for (const l of (vars.links || []).slice(0, s.take || 5)) {
                        await gate(m);
                        store.set(m, { now: `Reading ${host(l.url)}` });
                        const p = await io.read(l.url);
                        // A robot check ("Just a moment…") is not a page read (12 Dec showcase: one was listed as a source).
                        if (p && p.text && p.text.length > 200 && !walled(p)) {
                            vars.pages.push({ url: l.url, title: p.title || l.title, text: p.text });
                        }
                    }
                    why = `${vars.pages.length} page${vars.pages.length === 1 ? '' : 's'}`;
                } else if (s.chatRead) {
                    vars.text = await io.readChat();
                    why = vars.text ? 'read' : 'no messages';
                } else if (s.url) {
                    const p = await io.read(s.url);
                    vars.before = vars.text;
                    vars.text = p ? p.text : '';
                    vars.price = p ? p.price : undefined;
                } else {
                    const p = await io.look();
                    vars.text = p ? p.text : '';
                    if (p && (p.password || p.captcha)) {
                        await io.front();
                        const a = await need(m, { kind: p.password ? 'login' : 'captcha', line: p.password ? 'The page wants you to sign in. Sign in on the page (Fyx never sees your password), then press Continue.' : 'The page wants to check you are a person. Do the check, then press Continue.', job: m.title, buttons: ['continue', 'skip'] });
                        if (a === 'skip') {
                            store.item(m, it, 'skipped', 'you skipped it');
                            i = next;
                            continue;
                        }
                    }
                }
                break;
            }
            case 'check': {
                const r = checkText(s, vars.text, vars.seen, vars.price);
                vars.seen = vars.text;
                vars.looks = (vars.looks || 0) + 1;
                store.log(m, `Look ${vars.looks}: ${r.saw}.`);
                vars.saw = r.saw;
                why = r.saw;
                // The very first look found nothing it can check: say so now, rather than look for 14 days at a wall.
                if (r.unreadable && vars.looks === 1) {
                    store.item(m, it, 'failed', r.saw);
                    store.set(m, { state: 'done', now: s.below > 0 ? `I could not find a price on that page (${r.saw}), so I stopped. Paste the product’s own page link, or watch for words instead.` : 'I could not read that page (it may need a sign-in or turn robots away), so I stopped. Try the page’s exact link.' });
                    return;
                }
                next = r.yes ? (Number.isInteger(s.yes) ? s.yes : i + 1) : Number.isInteger(s.no) ? s.no : steps.length;
                if (!r.yes && !Number.isInteger(s.no)) {
                    store.item(m, it, 'sent', why);
                    store.set(m, { state: 'done', now: `Checked: ${r.saw}.` });
                    return;
                }
                break;
            }
            case 'wait': {
                const until = (m.made || Date.now()) + (s.days || 14) * 86_400_000;
                const at = Date.now() + (s.every || 60) * 60_000;
                if (at > until) {
                    store.item(m, it, 'sent', 'stopped looking');
                    store.set(m, { state: 'done', now: `Stopped looking after ${s.days || 14} days. Start it again if you still need it.` });
                    return;
                }
                store.item(m, it, 'waiting', `next look ${new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`);
                store.set(m, { now: `Next look at ${new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` });
                while (Date.now() < at) {
                    await gate(m);
                    await sleep(Math.min(1000, Math.max(0, at - Date.now())));
                }
                // The steps it loops over are done again: shown as waiting their turn.
                for (let k = s.back || 0; k <= i; k++) {
                    m.items[k].state = 'queued';
                }
                i = s.back || 0;
                continue;
            }
            case 'fill': {
                const r = await io.fill(s.note);
                why = r && r.filled ? `${r.filled} box${r.filled === 1 ? '' : 'es'} filled` : 'nothing I knew';
                break;
            }
            case 'click': {
                const ok = s.chat ? await io.openChat(s.chat) : await io.press(s.button || s.label);
                if (!ok) {
                    await io.front();
                    const a = await need(m, { kind: 'you', line: s.chat ? `I could not find the chat “${s.chat}”. Open it yourself, then press Continue (or Skip).` : `I could not find “${s.button || s.label}”. Press it yourself, then press Continue.`, job: s.label, buttons: ['continue', 'skip'] });
                    if (a === 'skip') {
                        // The rest of this chat's steps go too: there is no chat to reply in.
                        store.item(m, it, 'skipped', 'not found');
                        if (s.chat) {
                            let k = i + 1;
                            while (k < steps.length && steps[k].kind !== 'click') {
                                store.item(m, m.items[k], 'skipped', 'chat skipped');
                                k++;
                            }
                            i = k;
                        } else {
                            i = next;
                        }
                        continue;
                    }
                }
                break;
            }
            case 'type': {
                const text = s.from === 'draft' ? vars.draft : s.text;
                if (!text) {
                    why = 'nothing to type';
                    break;
                }
                const ok = await io.type(text);
                if (!ok) {
                    await io.clip(text);
                    why = 'copied instead; paste it';
                }
                break;
            }
            case 'write': {
                if (s.what === 'compare') {
                    if (!(vars.pages || []).length) {
                        store.item(m, it, 'failed', 'no pages to compare');
                        store.set(m, { state: 'failed', now: 'None of the pages could be read.' });
                        return;
                    }
                    vars.answer = await io.ask(compareAsk(s, vars.pages));
                    vars.html = compareHtml(m.title.replace(/^Comparing:\s*/, 'Compared: '), vars.answer, vars.pages);
                    why = vars.answer ? 'table made' : 'the AI did not answer; links only';
                } else if (s.what === 'reply') {
                    vars.draft = clean(await io.ask(replyAsk(s, vars.text)), 1200).replace(/^["“]|["”]$/g, '');
                    why = vars.draft ? `“${clean(vars.draft, 50)}${vars.draft.length > 50 ? '…' : ''}”` : 'the AI did not answer';
                    if (!vars.draft) {
                        store.item(m, it, 'failed', why);
                        i = next;
                        continue;
                    }
                } else {
                    // The parts of each page about the ask, not the first 6,000 characters of them all (12 Dec showcase: an RBI
                    // summary came back "the text doesn't contain the details": it had been given the first page's menus).
                    const about = `${s.ask || s.label} ${m.title}`;
                    const given = vars.text ? pageExcerpt(vars.text, about, 12000) : (vars.pages || []).map((p, k) => `[${k + 1}] ${p.title} (${p.url})\n${pageExcerpt(p.text, about, 3500)}`).join('\n\n');
                    const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
                    vars.draft = clean(await io.ask([{ role: 'system', content: `Today is ${today}. Write what the person asked from the text given, in plain words and short. Use only facts in the text, keep every amount in the currency the text uses, and say which page a fact came from as [1], [2]. Start with the date the facts are from; if they are older than what was asked for ("latest", "today"), say so plainly in that first line. If the text truly does not have it, say in one line what the pages did have instead.` }, { role: 'user', content: `${s.ask || s.label}\n\nText:\n${given}` }]), 4000);
                    const refused = /^(?:i[’']?m sorry|sorry|i cannot|i can[’']?t|unfortunately|i am unable|i'm unable)\b/i.test(vars.draft);
                    const read = (vars.pages || []).map((p, k) => `<li>[${k + 1}] <a href="${safe(p.url)}">${safe(p.title || p.url)}</a></li>`).join('');
                    vars.html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${safe(m.title)}</title></head><body style="font:15px/1.6 Segoe UI,sans-serif;max-width:900px;margin:40px auto;padding:0 20px;color:#1c1c1e;background:#faf8f3"><h1 style="font-size:24px">${safe(m.title)}</h1><div style="white-space:pre-wrap">${safe(vars.draft)}</div>${read ? `<h3>Pages I read</h3><ol style="list-style:none;padding:0">${read}</ol>` : ''}</body></html>`;
                    why = !vars.draft ? 'the AI did not answer' : refused ? 'the pages did not have it' : 'written';
                    if (!vars.draft || refused) {
                        store.item(m, it, 'failed', why);
                        i = next;
                        continue;
                    }
                }
                break;
            }
            case 'save': {
                const html = vars.html || compareHtml(m.title, '', vars.pages || []);
                vars.file = await io.save(fileName(s.name || m.title), html);
                why = vars.file ? 'saved' : 'could not save';
                if (vars.file) {
                    store.set(m, { file: vars.file });
                }
                break;
            }
            case 'tell': {
                await io.tell(s.text || m.title, { file: s.open ? vars.file : undefined, url: s.url });
                vars.told = s.text;
                break;
            }
            case 'app': {
                const r = await io.app(s.name);
                why = r && r.ok ? 'opened' : (r && r.text) || 'not found';
                break;
            }
            case 'site': {
                await io.site(s.url);
                break;
            }
            case 'folder': {
                await io.folder(s.place);
                break;
            }
            default:
                break;
        }
        store.item(m, it, 'sent', why);
        i = next;
    }
    // A step the plan jumped past (the wait, once the check said yes) was not needed.
    for (const it of m.items) {
        if (it.state === 'queued') {
            it.state = 'skipped';
            it.why = 'not needed';
        }
    }
    const c = store.counts(m);
    const failed = c.failed ? `, ${c.failed} did not work` : '';
    // What it found, in the list, not only that it finished: "JEE Main 2027 registration: it's on jeemain.nta.nic.in now (it
    // says "application form" for 2027)."
    const found = vars.told && vars.saw ? `${String(vars.told).replace(/\.$/, '')} (${vars.saw}).` : vars.told;
    store.set(m, { state: 'done', now: found && !c.failed ? found : `Finished: ${c.sent} step${c.sent === 1 ? '' : 's'} done${failed}.` });
}

/** The person's own step for one whose access was not given: what exactly to do. */
function yourStep(s, vars) {
    switch (s.was) {
        case 'type':
            return vars.draft ? 'You did not let me type, so the reply is copied: paste it in the box (Ctrl+V), then press Continue.' : `Type this yourself, then press Continue: ${s.text || s.label}`;
        case 'fill':
            return 'You did not let me type, so fill the form yourself (your saved details are on the Fyx app’s You page). Press Continue when done.';
        case 'click':
            return s.chat ? `Open the chat with ${s.chat} yourself, then press Continue.` : `Press “${s.button || s.label}” yourself, then press Continue.`;
        case 'write':
            return 'You did not let the AI read the page, so this step is yours. Press Continue when done, or Skip.';
        default:
            return `${s.label}. Press Continue when done.`;
    }
}

/** A flow as the store keeps it: the brief holds the checked steps; one item per step. */
function flowItems(steps) {
    return steps.map((s, i) => ({ key: `s${i}`, company: ACCESS[s.access]?.label || 'Step', title: s.label, place: '', state: 'queued', why: '', at: Date.now() }));
}

module.exports = {
    ACCESS, KINDS, NEVER, TEMPLATES, CUSTOM, template, questionsFor, forScreen, answerProblem, checkPlan, wants, planFromWords, PLAN_SYSTEM,
    parseModelPlan, htmlText, searchLinks, checkText, mainPrice, pagePrice, freshQuery, pageExcerpt, compareAsk, compareHtml, replyAsk, fileName, runFlow, flowItems, pageUrl, num, splitList,
};
