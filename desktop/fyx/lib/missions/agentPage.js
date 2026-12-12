'use strict';

/**
 * What the job agent runs on an application page, in Fyx's own isolated world there (nothing of the page runs in Fyx).
 * Written as plain functions and sent as their source, so the same code is tested and shipped.
 */

/** What the page is now: its words, whether an "are you human" check or a password box shows, and how many boxes. */
function look() {
    const seen = (el, w = 20, h = 10) => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width >= w && r.height >= h && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.1;
    };
    const src = (f) => String(f.src || '');
    const captcha = [...document.querySelectorAll('iframe')].some((f) => seen(f, 60, 40) && (
        (/recaptcha\/(api2|enterprise)\/anchor/.test(src(f)) && !/size=invisible/.test(src(f))) ||
        (/recaptcha\/(api2|enterprise)\/bframe/.test(src(f)) && f.getBoundingClientRect().height > 150) ||
        /hcaptcha\.com.*frame=(checkbox|challenge)/.test(src(f)) ||
        /challenges\.cloudflare\.com/.test(src(f))));
    const boxes = [...document.querySelectorAll('input, select, textarea')].filter((el) => !/^(hidden|submit|button|image|reset)$/i.test(el.type || '') && seen(el));
    const password = boxes.some((el) => String(el.type || '').toLowerCase() === 'password');
    const text = ((document.body && document.body.innerText) || '').slice(0, 20000);
    // Still reading the uploaded resume: boxes filled now could be written over when it finishes.
    const busy = /analy[sz]ing (your )?(resume|cv)|parsing (your )?(resume|cv)|reading your (resume|cv)|uploading(\.\.\.|…)/i.test(text);
    // What the page itself marks as missing or wrong (after a send it refused).
    const invalid = [...document.querySelectorAll('[aria-invalid="true"]')].filter((el) => seen(el, 4, 4)).length
        + [...document.querySelectorAll('[role="alert"], [class*="error" i], [id*="error" i]')].filter((el) => seen(el, 4, 4) && el.children.length < 4
            && /required|can.?t be (blank|empty)|please (enter|select|fill|choose|provide|answer|complete|upload)|is invalid|missing/i.test(String(el.innerText || '').slice(0, 200))).length;
    return { url: location.href, title: document.title, text, captcha, password, fields: boxes.length, busy, invalid };
}

/** The application's own send button: "Submit application" and the like, never a plain "Apply" (that opens the form). */
function sendButton(press) {
    const seen = (el) => {
        const r = el.getBoundingClientRect();
        return r.width > 10 && r.height > 10;
    };
    const say = (el) => String(el.innerText || el.value || el.getAttribute('aria-label') || '').trim().toLowerCase();
    const all = [...document.querySelectorAll('button, input[type=submit], [role=button]')].filter((el) => seen(el) && !el.disabled);
    const pick = all.find((el) => /^(submit( your| my)? application|submit|send application|submit & apply|finish application)$/.test(say(el)))
        || all.find((el) => String(el.type || '').toLowerCase() === 'submit' && /submit|apply|send/.test(say(el)));
    if (!pick) {
        return { ok: false };
    }
    if (press) {
        pick.scrollIntoView({ block: 'center' });
        pick.click();
    }
    return { ok: true, label: say(pick).slice(0, 40) };
}

/** A job page that shows the post first: its "Apply" opens the form. */
function openForm() {
    const say = (el) => String(el.innerText || el.value || '').trim().toLowerCase();
    const pick = [...document.querySelectorAll('a, button, [role=button]')].find((el) => /^(apply( for this (job|position|role))?( now)?|i.?m interested|start (your )?application)$/.test(say(el)) && el.getBoundingClientRect().width > 10);
    if (pick) {
        pick.scrollIntoView({ block: 'center' });
        pick.click();
    }
    return { ok: !!pick };
}

/** The boxes only the person can answer, outlined in orange, the first one scrolled into view. */
function mark(ids) {
    const want = new Set(ids);
    let first;
    for (const el of document.querySelectorAll('input, select, textarea, [contenteditable], [role]')) {
        if (want.has(el.__fyxId) || want.has(el.__fyxGroup)) {
            const box = want.has(el.__fyxGroup) ? el.closest('fieldset, [role=radiogroup], [role=group]') || el.parentElement || el : el;
            box.style.outline = '3px solid #ff9f0a';
            box.style.outlineOffset = '3px';
            first = first || box;
        }
    }
    if (first) {
        first.scrollIntoView({ block: 'center' });
    }
    return !!first;
}

const LOOK = `(${look.toString()})()`;
const SUBMIT = `(${sendButton.toString()})(true)`;
const FIND_SUBMIT = `(${sendButton.toString()})(false)`;
const OPEN_FORM = `(${openForm.toString()})()`;
const markCode = (ids) => `(${mark.toString()})(${JSON.stringify(ids.map(String))})`;

module.exports = { LOOK, SUBMIT, FIND_SUBMIT, OPEN_FORM, markCode };
