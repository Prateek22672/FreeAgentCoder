'use strict';
/*
 * A form in front of the person (10 Dec 2026, the owner: "whenever it sees an input box ... show a small button or an active
 * notice ... else say no info is available and that it is saving what you enter, and record every time you enter data").
 * A small button then sits on that page (lib/formchip.js), and what the person types into it is kept on this computer.
 * main.js calls tick() every few seconds with the window in front; everything it touches is given to it, so it is tested alone.
 */

const { planFill } = require('./fill');
const { learnFromForm, keepAccepted } = require('./learn');

const BROWSER_TITLE = /(Google Chrome|Microsoft\W*Edge|Brave|Mozilla Firefox)$/;

/** A pause in the middle of typing must not be saved as the answer. */
const finished = (f) => {
    if (/email/.test(f.kind)) {
        return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(f.value);
    }
    if (/phone|mobile|whatsapp/.test(f.kind)) {
        return String(f.value).replace(/\D/g, '').length >= 10;
    }
    return String(f.value).trim().length >= 2;
};

// What is NOT a form box (12 Dec 2026, the owner: the button "is coming everywhere it sees the text field": a WhatsApp message
// box, a Microsoft "Enter your code" page, a search box). A message composer, a one-time code and a search are one box that
// is typed into and sent, not a form to fill.
const COMPOSER = /\b(type|write|send|enter) (a |your )?(message|reply|comment)\b|\bmessage (box|body)\b|search or start|type here|ask (me )?anything|what.?s on your mind|add a comment|write something|say something|\bcompose\b|\bchat\b/i;
const CODE_BOX = /\b(verification|security|confirmation|one.?time|authenticat\w*|sms|login|sign.?in) (code|pin)\b|\b(enter|type) (the |your )?(code|pin|otp)\b|\botp\b|\bpasscode\b|^\s*(code|pin)\s*$/i;
// Apps where the person talks and replies: mail, messengers, AI chats. A form is never what they are doing there.
const TALKING = /\b(whatsapp|telegram|messenger|discord|slack|signal|gmail|outlook|inbox|chatgpt|claude|gemini|copilot|perplexity|instagram|youtube)\b/i;
// A page that says it is a form.
const FORMISH = /\b(forms?|application|apply|registration|register|enrol+ment|admission|survey|questionnaire|careers?|jobs?|candidate|onboarding|sign ?up)\b/i;

const textOf = (f) => `${f.label || ''} ${f.aria || ''} ${f.placeholder || ''} ${f.nearby || ''}`;

/** How long "Saved your phone for next time" stays on the button. */
const SAVED_SHOWN_MS = 12_000;

/** Names for what a form detail is, as a person says them. */
const KIND_WORDS = { full_name: 'name', first_name: 'first name', last_name: 'last name', middle_name: 'middle name', email: 'email', email_confirm: 'email', phone: 'phone number', phone_confirm: 'phone number', alt_phone: 'second phone number', whatsapp: 'WhatsApp number', dob: 'date of birth', address_full: 'address', address_line1: 'address', address_line2: 'address', pincode: 'PIN code', linkedin: 'LinkedIn', github: 'GitHub', current_company: 'company', current_title: 'job title', company_or_college: 'college or company' };

/** "your phone number and email", "your name, email and 2 answers": what was kept, never the values themselves. */
function savedWords(facts, answers) {
    const names = [...new Set(facts.map((f) => KIND_WORDS[f.kind] || String(f.kind).replace(/_/g, ' ')))];
    if (answers.length) {
        names.push(answers.length === 1 ? 'an answer' : `${answers.length} answers`);
    }
    const list = names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
    return facts.length ? `your ${list}` : list;
}

/** The boxes of a page that a form would ask for: not a password, a code, a search, a message box or a lone tick. */
function formBoxes(fields) {
    return fields.filter((f) => f.visible !== false && !f.disabled
        && !['checkbox', 'password', 'file', 'hidden'].includes(f.type)
        && !/search/i.test(`${f.type} ${textOf(f)}`)
        && !COMPOSER.test(textOf(f))
        && !CODE_BOX.test(textOf(f)));
}

/**
 * A form, filled in or not. Counted in points so that one thing alone never makes a form: at least two real boxes, and then
 * what Fyx recognises in them, how many there are, a Submit/Next beside them, an upload button, and the page saying it is a form.
 * A search, a login, a message box, a one-time code page or a chat/mail app is not one. A Google Form, a job or admission
 * application, a sign-up with several details are.
 * (The owner's own form, part filled, was missed when only empty boxes Fyx knew were counted.)
 * @param {object[]} fields
 * @param {{fills: object[], ask: object[]}} plan
 * @param {{upload?: boolean, submit?: boolean, chat?: boolean}} page the page's buttons, and whether it is an AI chat
 * @param {string} [title] the window's title
 */
function isForm(fields, plan, page, title = '') {
    const all = fields.filter((f) => f.visible !== false);
    // An AI chat whose tab is named after the conversation (12 Dec 2026, the owner: "Attach resume" on a ChatGPT page).
    if (page.chat) {
        return false;
    }
    if (TALKING.test(title) && !/\b(forms?|application)\b/i.test(title.replace(TALKING, ''))) {
        return false;
    }
    if (all.some((f) => f.type === 'password') && all.filter((f) => f.type !== 'checkbox').length <= 3) {
        return false;
    }
    const boxes = formBoxes(fields);
    if (boxes.length < 2) {
        return false;
    }
    const known = plan.fills.length + plan.ask.filter((x) => x.kind).length;
    let points = known >= 2 ? 2 : known;
    points += boxes.length >= 3 ? 1 : 0;
    points += boxes.length >= 5 ? 1 : 0;
    points += page.submit ? 1 : 0;
    points += page.upload ? 1 : 0;
    points += FORMISH.test(title) ? 2 : 0;
    return points >= 3;
}

const empty = (f) => !f.checked && !String(f.value || '').trim() && !['radio', 'checkbox', 'file', 'password'].includes(f.type);

/**
 * @param {{ read: (hwnd: number) => Promise<{fields: object[]}>, page?: (hwnd: number) => Promise<{upload: boolean, submit: boolean}>,
 *   vault: () => object, filled?: (hwnd: number) => Map, saved?: (count: number) => void, now?: () => number }} deps
 */
function createFormWatch({ read, page: look = async () => ({ upload: false, submit: false }), vault, filled = () => undefined, saved = () => {}, now = Date.now }) {
    let page = { key: '' };
    let busy = false;
    const answered = new Set();

    /** What was typed since the page was first looked at, once it has stayed the same between two looks. */
    const keepTyped = (fields, store, hwnd) => {
        const found = learnFromForm(fields, { vault: store, host: '', fyxFilled: filled(hwnd) || new Map() });
        const seen = new Map([...found.facts.map((f) => [`f:${f.kind}`, f.value]), ...found.answers.map((a) => [`a:${a.question}`, a.answer])]);
        const last = page.last;
        page.last = seen;
        if (!last) {
            // What the site had already put in the boxes is not something the person typed.
            page.before = seen;
            return;
        }
        const typed = (key, value) => last.get(key) === value && page.before.get(key) !== value;
        // Nothing saved earlier is overwritten, except what this watcher itself saved from this page.
        const facts = found.facts.filter((f) => typed(`f:${f.kind}`, f.value) && finished(f) && (!f.change || page.mine.has(f.kind)));
        const answers = found.answers.filter((a) => typed(`a:${a.question}`, a.answer));
        if (!facts.length && !answers.length) {
            return;
        }
        const kept = keepAccepted(store, { facts, answers });
        facts.forEach((f) => page.mine.add(f.kind));
        if (kept) {
            // What was kept, by name, so the button can say it (12 Dec 2026, the owner: "i dont understand what it is saving").
            page.savedAt = now();
            page.savedWhat = savedWords(facts, answers);
            saved(kept);
        }
    };

    /**
     * The small button for the page in front: what can be done there, in a tap. Nothing to do and nothing just saved: no
     * button at all (12 Dec 2026, the owner, on a review page that only said "Saving what you type": "i cant understand ...
     * is it really working or not"). Saving goes on quietly; when something is saved the button says what, for a while.
     */
    const offer = () => {
        if (!page.form || answered.has(page.key)) {
            return null;
        }
        const items = [];
        if (page.can) {
            items.push({ a: 'fillform', label: `Fill ${page.can}` });
        } else if (page.empty) {
            items.push(page.known ? { a: 'fillform', label: 'Fill' } : { a: 'fillresume', label: 'Fill from resume' });
        }
        if (page.upload) {
            items.push({ a: 'attach', label: 'Attach resume' });
        }
        const justSaved = page.savedAt && now() - page.savedAt < SAVED_SHOWN_MS;
        if (!items.length && !justSaved) {
            return null;
        }
        if (justSaved) {
            items.push({ a: 'seesaved', label: 'See' });
        }
        const at = page.key.indexOf('|');
        return {
            id: `form:${page.key}`,
            hwnd: Number(page.key.slice(0, at)),
            title: page.key.slice(at + 1),
            note: justSaved ? `Saved ${page.savedWhat} for next time` : '',
            items,
        };
    };

    return {
        /** The button to show now; null when no form is in front. */
        async tick(front, title) {
            if (!front || !front.hwnd || !BROWSER_TITLE.test(title || '')) {
                return null;
            }
            const hwnd = Number(front.hwnd);
            const key = `${hwnd}|${title}`;
            if (key !== page.key) {
                page = { key, since: now(), mine: new Set(), looks: 0 };
                return null;
            }
            const first = !page.looked && now() - page.since >= 2000;
            const again = page.looked && page.form && now() - page.read >= 5500 && now() - page.since < 10 * 60 * 1000;
            if (busy || (!first && !again)) {
                return offer();
            }
            busy = true;
            const at = page;
            try {
                const got = await read(hwnd);
                // The buttons are looked for the first time, and now and then after (a form's next step may add one).
                const buttons = at.looks++ % 5 === 0 ? await look(hwnd) : at.buttons;
                if (at !== page) {
                    return null;
                }
                page.looked = true;
                page.read = now();
                page.buttons = buttons;
                const store = vault();
                const plan = planFill(got.fields, { vault: store, host: '' });
                page.can = plan.fills.length;
                page.empty = got.fields.some(empty);
                page.known = store.has('full_name') || store.has('email');
                page.upload = !!buttons.upload;
                // Once a page has been seen to be a chat it stays one: a long chat can hide its small print on a later look.
                page.chat = page.chat || !!got.chat;
                page.form = !page.chat && (page.form || isForm(got.fields, plan, { ...(buttons || {}), chat: page.chat }, title));
                if (page.form) {
                    keepTyped(got.fields, store, hwnd);
                }
            } finally {
                busy = false;
            }
            return offer();
        },

        /** Fyx has just done something on the page: look at its boxes and buttons again at the next turn. */
        relook() {
            page.looks = 0;
            page.read = 0;
        },

        /** The person's tap: what to ask Fyx, a page of Fyx to open, or null when they closed it (not shown on that page again). */
        answer(id, what) {
            if (what === 'seesaved') {
                page.savedAt = 0;
                return { open: 'vault' };
            }
            const say = { fillform: 'fill this form', fillresume: 'fill this form from my resume', attach: 'upload my resume here' }[what];
            if (!say) {
                answered.add(id.slice('form:'.length));
                return null;
            }
            return { say };
        },
    };
}

module.exports = { createFormWatch, isForm, formBoxes, savedWords, BROWSER_TITLE };
