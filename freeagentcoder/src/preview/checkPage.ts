import { placeholderTexts } from '@agentic/core';
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { stopBrowser, whenBrowserDone } from './stopBrowser';

/**
 * Loads a web page in a browser nobody sees and reports what went wrong:
 * uncaught errors, console errors, files that failed to load, and the text
 * the page ended up showing.
 *
 * A model can write a page that reads well and crashes on its first line; it
 * cannot know without running it. This is the running. It uses a Chromium
 * browser already on the computer (Chrome, Edge, Brave, Chromium) — Edge
 * ships with Windows — started headless with a throwaway profile, and needs
 * nothing installed. With no such browser the check is skipped, not failed.
 *
 * Every page is loaded twice at once, at a desktop window and at a phone's
 * width, because a page that looks right at 1280px often runs off the side of
 * a phone, which is where most visitors see it. Headless Chrome will not make
 * a window narrower than about 500px, so the phone run loads the page in a
 * 390 by 844 frame, which is the page's whole screen: media queries, svh units
 * and layout behave as on a phone.
 */

export interface PageReport {
    /** Uncaught exceptions, console.error output, and resources that failed to load. */
    errors: string[];
    warnings: string[];
    title: string;
    /** The text the page shows once its scripts have run. */
    text: string;
    /** Elements in the page body, as a rough sign that something was drawn. */
    elements: number;
    /** Content that does not fit at a desktop window: a page wider than its window, a box whose content is cut off, text past the edge. */
    layout: string[];
    /** The same at a phone's width (390px). */
    phoneLayout: string[];
    /** What a quality audit would flag: no viewport, title, description or lang; images without alt; controls with no name; no h1. */
    quality: string[];
    /** What the caller's script returned, as JSON, when one was run. */
    scriptResult?: string;
    /** Why the caller's script failed, when it threw. */
    scriptError?: string;
    /** What the app's own code threw while the script used it, with the file it came from. */
    thrown?: string[];
}

const PROBE_ID = '__fac_probe';

/**
 * Put first in every page a check loads, before the page's own scripts. The
 * check's browser never renders a frame, and IntersectionObserver reports only
 * while frames render, so every reveal-on-scroll section stayed hidden and the
 * check called a working page "71% invisible": an agent then spent fifteen
 * steps fixing nothing. This stand-in measures with getBoundingClientRect on a
 * timer instead, which does run, and fires the page's callbacks the same way.
 * Only check runs get it; the preview a person looks at never does.
 */
export const OBSERVER_SHIM = `(() => {
  if (typeof window === 'undefined' || !window.IntersectionObserver) return;
  const all = new Set();
  const margins = (text) => {
    const parts = String(text || '0px').trim().split(/\\s+/);
    const [t, r = t, b = t, l = r] = parts;
    const px = (v, size) => (String(v).endsWith('%') ? (parseFloat(v) / 100) * size : parseFloat(v) || 0);
    return () => ({ top: px(t, innerHeight), right: px(r, innerWidth), bottom: px(b, innerHeight), left: px(l, innerWidth) });
  };
  class TimedObserver {
    constructor(callback, options = {}) {
      this.callback = callback;
      this.margin = margins(options.rootMargin);
      const t = options.threshold;
      this.thresholds = (Array.isArray(t) ? t : [t === undefined ? 0 : t]).map(Number);
      this.root = null;
      this.rootMargin = options.rootMargin || '0px';
      this.targets = new Map();
      all.add(this);
    }
    observe(el) { if (!this.targets.has(el)) { this.targets.set(el, undefined); setTimeout(() => this.check(), 0); } }
    unobserve(el) { this.targets.delete(el); }
    disconnect() { this.targets.clear(); all.delete(this); }
    takeRecords() { return []; }
    check() {
      const m = this.margin();
      const view = { top: -m.top, left: -m.left, bottom: innerHeight + m.bottom, right: innerWidth + m.right };
      const entries = [];
      for (const [target, was] of this.targets) {
        const box = target.getBoundingClientRect();
        const w = Math.max(0, Math.min(box.right, view.right) - Math.max(box.left, view.left));
        const h = Math.max(0, Math.min(box.bottom, view.bottom) - Math.max(box.top, view.top));
        const touching = box.bottom >= view.top && box.top <= view.bottom && box.right >= view.left && box.left <= view.right;
        const area = box.width * box.height;
        const ratio = area ? (w * h) / area : touching ? 1 : 0;
        const level = this.thresholds.filter((x) => ratio >= x && (x > 0 || touching)).length;
        // Like the real one: a first report for every target as it starts being watched, then one on each crossing.
        if (level !== was) {
          this.targets.set(target, level);
          entries.push({ target, isIntersecting: touching && level > 0, intersectionRatio: ratio, boundingClientRect: box, intersectionRect: box, rootBounds: null, time: performance.now() });
        }
      }
      if (entries.length) this.callback(entries, this);
    }
  }
  setInterval(() => all.forEach((o) => o.check()), 60);
  window.IntersectionObserver = TimedObserver;
})();
// What scrolls the page while it opens, before anyone touches it, with where in the code. On 17 Dec an EMI page ran
// its sum on load, and the sum ended with "scroll to the results": a visitor landed 694 px down, past the page's own
// heading, and every screenshot of it was blank. The check reads this when it starts (window.__facChecking).
(() => {
  if (typeof window === 'undefined' || !window.Element) return;
  const calls = [];
  window.__facOpening = calls;
  let touched = false;
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((type) => window.addEventListener(type, () => { touched = true; }, { capture: true, once: true }));
  const where = () => {
    for (const line of String(new Error().stack || '').split('\\n').slice(3)) {
      const m = /(?:at (?:([\\w$.<>]+) \\()?)?(?:https?:\\/\\/[^\\/\\s)]+)?(\\/[^\\s?):]+)(?:\\?[^\\s):]*)?:(\\d+):\\d+/.exec(line);
      if (m && !/node_modules|\\/@vite\\/|\\/@fs\\/|\\/\\.vite\\//.test(m[2])) return (m[1] ? m[1] + ' in ' : '') + m[2].replace(/^\\//, '') + ' near line ' + m[3];
    }
    return '';
  };
  // How far down the call takes the page. A check's browser draws no frames, so a smooth scroll never moves there:
  // the distance is worked out from where the element or the asked position is.
  const far = (label, self, args) => {
    const view = window.innerHeight;
    const room = Math.max(0, document.documentElement.scrollHeight - view - window.scrollY);
    const first = args[0];
    let down = 0;
    if (label === 'scrollIntoView' || label === 'focus()') {
      if (label === 'focus()' && first && first.preventScroll) return 0;
      const box = self.getBoundingClientRect();
      if (box.top < 0 || (box.top >= 0 && box.bottom <= view)) return 0;
      const end = first === false || (first && first.block === 'end');
      const nearest = label === 'focus()' || (first && first.block === 'nearest');
      down = end ? box.bottom - view : nearest ? Math.min(box.top, box.bottom - view) : box.top;
    } else {
      const asked = first && typeof first === 'object' ? first.top || 0 : Number(args[1]) || 0;
      down = label === 'window.scrollBy' ? asked : asked - window.scrollY;
    }
    return Math.round(Math.max(0, Math.min(down, room)));
  };
  const watch = (owner, name, label) => {
    const original = owner && owner[name];
    if (typeof original !== 'function') return;
    owner[name] = function (...args) {
      if (!touched && !window.__facChecking && calls.length < 5) {
        let down = 0;
        try { down = far(label, this, args); } catch (error) { /* not measurable */ }
        const at = where();
        calls.push({ text: label + (at ? ' (' + at + ')' : ''), down });
      }
      return original.apply(this, args);
    };
  };
  watch(Element.prototype, 'scrollIntoView', 'scrollIntoView');
  watch(window, 'scrollTo', 'window.scrollTo');
  watch(window, 'scroll', 'window.scroll');
  watch(window, 'scrollBy', 'window.scrollBy');
  watch(HTMLElement.prototype, 'focus', 'focus()');
})();`;

/**
 * `page`, for a check's script: use the page like a person, by what it shows. A model's own script set
 * `input.value`, which a React form never sees, and clicked by guessing selectors; an agent that could not get past
 * a sign-in page loaded it 30 times instead. fill finds a field by its label, placeholder or name and types into it
 * the way React hears; click finds a button or link by its text; waitFor waits for text to appear; text returns what
 * the page shows. What is not found is said with what is there ("Buttons and links on the page: Sign in, Register").
 */
export const PAGE_HELPERS = String.raw`const page = (() => {
  // A person answers "Are you sure?" with OK: a hidden browser answered every confirm() with Cancel, so a recipe's
  // Delete never deleted and the agent spent steps on a bug that was not there. Alerts are read and closed.
  window.confirm = () => true;
  window.alert = () => {};
  window.prompt = (message, value) => (value == null ? '' : String(value));
  // The field filled last: fill lets go of it (blur, as a person moving on), and press('Enter') submits its form.
  let filled = null;
  const norm = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toLowerCase();
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  // The check runs the page on its own clock, which races ahead whenever the page is idle, so a wait in page time
  // alone ended before a chat's streamed answer or a slow server reply could arrive ("Demo" and nothing after it).
  // The check's server answers /__fac_wait after that many real milliseconds, and the page's clock stands still
  // while a request is out: each wait gives the page's timers their time and the network real time as well.
  const pause = (ms) => fetch('/__fac_wait?ms=' + Math.round(ms), { cache: 'no-store' }).then(() => undefined, () => undefined);
  const rest = async (ms) => { await sleep(ms); await pause(Math.min(ms, 3000)); };
  const shown = (el) => !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));
  const css = (target) => { try { return document.querySelector(target); } catch (error) { return null; } };
  const fields = () => Array.from(document.querySelectorAll('input:not([type=hidden]),textarea,select')).filter(shown);
  const names = (el) => {
    const out = [el.getAttribute('aria-label'), el.placeholder, el.name, el.id];
    for (const label of el.labels || []) out.push(label.innerText);
    return out.filter(Boolean).map(norm);
  };
  // A label not tied to its field (no for=, not wrapped round it), as models often write them: the first field after
  // it in its box. PackLight's "Trip Name *" sat above its input that way, and was not found.
  const after = (label) => {
    for (let box = label.parentElement, i = 0; box && i < 3; box = box.parentElement, i++) {
      const next = Array.from(box.querySelectorAll('input:not([type=hidden]),textarea,select')).filter(shown).find((f) => label.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING);
      if (next) return next;
    }
    return undefined;
  };
  const byLabel = (t, exact) => {
    for (const label of Array.from(document.querySelectorAll('label')).filter(shown)) {
      const text = norm(label.innerText).replace(/\s*\*$/, '');
      if (exact ? text === t : text.includes(t)) {
        const tied = label.control || after(label);
        if (tied) return tied;
      }
    }
    return undefined;
  };
  // Models write a target the way a well-known test library does: button:has-text('Add'), text=Add. A real task stopped
  // on that five times, with the button named in the error and its fix already made.
  const spoken = (target) => {
    const t = String(target).trim();
    const quoted = /:(?:has-text|text-is|text)\(\s*(['"])(.*?)\1\s*\)/.exec(t);
    if (quoted) return quoted[2];
    const written = /^text\s*=\s*(['"]?)(.*?)\1$/i.exec(t);
    return written ? written[2] : t;
  };
  const field = (given) => {
    // An element a locator found already (page.getByLabel('Email').fill(...)).
    if (given && given.nodeType === 1) return given;
    const target = spoken(given);
    const t = norm(target);
    const el = css(target);
    if (el && el.matches('input,textarea,select')) return el;
    return fields().find((f) => names(f).some((n) => n === t)) || byLabel(t, true) || fields().find((f) => names(f).some((n) => n.includes(t))) || byLabel(t, false);
  };
  const clickables = () => Array.from(document.querySelectorAll('button,a,[role=button],[role=link],[role=tab],[role=menuitem],input[type=submit],input[type=button],summary')).filter(shown);
  const label = (el) => norm(el.innerText || el.value || el.getAttribute('aria-label') || el.title);
  // Boxes that take clicks of their own (a row in a list), tried when no button or link has the name.
  const boxes = () => Array.from(document.querySelectorAll('div,li,tr,span,article,section')).filter((el) => shown(el) && !el.querySelector('a,button,input,select,textarea')
    && (el.onclick || Object.keys(el).some((k) => k.startsWith('__reactProps') && el[k] && typeof el[k].onClick === 'function')
      || (getComputedStyle(el).cursor === 'pointer' && el.parentElement && getComputedStyle(el.parentElement).cursor !== 'pointer')));
  // The form being filled first, then a button before a link of the same name: "Sign in" clicked the header's link
  // to the sign-in page, not the form's button, and a habit tracker never signed in.
  const rank = (c) => (filled && filled.form && c.form === filled.form ? 0 : c.matches('button,input[type=submit],input[type=button],[role=button]') ? 1 : 2);
  const best = (found) => found.sort((a, b) => rank(a) - rank(b))[0];
  const clickable = (given) => {
    const target = spoken(given);
    const t = norm(target);
    const el = css(target);
    if (el) return el;
    // A name that starts the label is the thing itself, before an action on it: "Rice" is the item's button, not
    // "Take Rice off the bill" above it (15 Dec: a second press on an item took it off again).
    return best(clickables().filter((c) => label(c) === t)) || best(clickables().filter((c) => label(c).startsWith(t))) || best(clickables().filter((c) => label(c).includes(t)))
      || boxes().find((c) => label(c) === t) || boxes().find((c) => label(c).includes(t));
  };
  // The app's own address: a check loads it through a helper on another port (127.0.0.1:52971), which the agent
  // never asked for, so page.url() and waitForURL speak of the app's address instead.
  const app = APP_ORIGIN || location.origin;
  const here = () => app + location.pathname + location.search + location.hash;
  const list = (els, describe) => els.slice(0, 15).map((el) => String(describe(el) || '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(', ') || 'none';
  const before = (f) => Array.from(document.querySelectorAll('label')).filter(shown).find((label) => after(label) === f);
  const fieldName = (f) => (f.labels && f.labels[0] && f.labels[0].innerText) || (before(f) && before(f).innerText) || f.placeholder || f.getAttribute('aria-label') || f.name || f.id;
  const clickName = (c) => c.innerText || c.value || c.getAttribute('aria-label') || c.title;
  // Counted in turns of a tenth of a second: the page's own clock stands still while a turn waits on the network.
  const wait = async (find, ms, fail) => {
    for (let turn = 0; ; turn++) {
      const el = find();
      if (el) return el;
      if (turn * 100 >= ms) throw new Error(fail());
      await rest(100);
    }
  };
  const body = () => norm(document.body && document.body.innerText);
  // What the app's own code throws while the script uses it. On 22 Nov pressing a jewellery desk's Complete Sale called
  // a function its parent never passed; each check said only that "2000" never appeared, eight checks running, and
  // the agent restyled the page instead. The error is the cause, so a wait that fails names it, with where it came from.
  const thrown = [];
  let doing = '';
  let cause = '';
  const appFrame = (stack) => {
    const text = String(stack || '');
    const re = /at (?:([\w$.<>]+) \()?(?:https?:\/\/[^\/\s)]+)?(\/[^\s?):]+)(?:\?[^\s):]*)?:(\d+):\d+/g;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      if (/node_modules|\/@vite\/|\/@react-refresh|\/@fs\/|\/\.vite\/|\/__/.test(m[2])) continue;
      const fn = m[1] && !/^(?:Object|HTMLUnknownElement|HTMLButtonElement|eval)(?:\.|$)/.test(m[1]) ? m[1] + ', ' : '';
      return ' (' + fn + m[2].replace(/^\//, '') + ' near line ' + m[3] + ')';
    }
    return '';
  };
  const caught = (error) => {
    const message = error && error.message ? (error.name && error.name !== 'Error' ? error.name + ': ' : '') + error.message : String(error);
    const said = message.slice(0, 200) + appFrame(error && error.stack);
    if (!thrown.includes(said)) thrown.push(said);
    if (doing) cause = doing + ' made the app throw ' + said;
  };
  window.addEventListener('error', (event) => caught(event.error || event.message));
  window.addEventListener('unhandledrejection', (event) => caught(event.reason));
  window.__facThrown = thrown;
  const because = () => (cause ? ' The reason: ' + cause + '. Fix that code (often a function the component calls that its parent never passed, or data in another shape), not the styles; then check again.' : '');
  // A page with no fields at all is the wrong page for a form: name the links that lead to one. A real run filled
  // "Email" on an app's landing page, whose Sign in and Create account are links to other pages (release check 11).
  const hrefOf = (c) => { const h = c.getAttribute && c.getAttribute('href'); return h && h.charAt(0) === '/' ? h : ''; };
  const noField = (target) => {
    const all = fields();
    // A form that opens on a button (15 Dec: the pet salon's script filled "Pet name" before pressing "Add booking").
    const openers = clickables()
      .map((c) => String(clickName(c) || '').replace(/\s+/g, ' ').trim())
      .filter((w, i, names) => /^(?:add|new|create|book)\b/i.test(w) && names.indexOf(w) === i)
      .slice(0, 3);
    if (all.length) return 'No field "' + target + '". Fields on the page: ' + list(all, fieldName) + '.' + (openers.length ? ' If its form is not open yet, click "' + openers.join('" or "') + '" first.' : '');
    const ways = clickables()
      .filter((c) => /sign ?in|log ?in|sign ?up|create (an |your )?account|register|get started/i.test(clickName(c) || ''))
      .map((c) => '"' + String(clickName(c)).replace(/\s+/g, ' ').trim() + '"' + (hrefOf(c) ? ' (' + hrefOf(c) + ')' : ''))
      .filter((w, i, all) => all.indexOf(w) === i)
      .slice(0, 4);
    return 'No field "' + target + '": this page has no fields at all.' + (ways.length ? ' The form is on another page: ' + ways.join(', ') + '. Click one first, or check that page instead.' : '');
  };
  const helpers = {
    sleep: rest,
    text: () => (document.body ? document.body.innerText : '').replace(/\n\s*\n+/g, '\n').trim().slice(0, 1800),
    url: here,
    async fill(target, value) {
      const el = await wait(() => field(target), 3000, () => noField(target) + because());
      doing = 'Filling "' + target + '"';
      if (el.type === 'checkbox' || el.type === 'radio') {
        if (el.checked !== Boolean(value)) el.click();
        return;
      }
      // A select is filled by what its options show as well as by their values ("Clothing" for value="clothing").
      let text = String(value);
      if (el instanceof HTMLSelectElement && !Array.from(el.options).some((o) => o.value === text)) {
        const option = Array.from(el.options).find((o) => norm(o.text) === norm(text)) || Array.from(el.options).find((o) => norm(o.text).includes(norm(text)));
        if (option) text = option.value;
      }
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      el.focus();
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, text);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.blur();
      filled = el;
    },
    async click(target) {
      // A list with nothing in it yet has no Edit or Cancel to press: the script has to make an item first (22 Nov: four
      // scripts pressed Edit and Cancel on an empty bookings list, each a failed check).
      const empty = () => {
        const said = /\b(?:no [a-z]+(?: [a-z]+)? (?:yet|today|found|scheduled|booked|added)|nothing (?:here|yet|to show|booked)|(?:is|are) empty)\b/i.exec(body());
        return said ? ' The page says "' + said[0] + '": make one first in this script (fill the form and press its button), then press it.' : '';
      };
      // A record's name (a student, a booking) rather than a button: each check opens a fresh browser, so what an earlier
      // check added is not there (22 Nov: a tuition check looked for "Rahul Sharma" eight times, added two checks before).
      const fresh = () => (/^(?:add|save|edit|delete|remove|cancel|submit|sign|log|book|create|new|open|close|next|back|confirm|ok|yes|no|search|filter|send|pay|mark|update)\b/i.test(String(target).trim()) ? '' : ' Each check opens a fresh browser with nothing saved from earlier checks: to use a record, add it earlier in this same script.');
      const el = await wait(() => clickable(target), 3000, () => 'Nothing to click called "' + target + '". Buttons and links on the page: ' + list(clickables(), clickName) + '.' + empty() + fresh() + because());
      doing = 'Pressing "' + target + '"';
      el.click();
      await rest(400);
    },
    async waitFor(text, ms) {
      const t = norm(text);
      await wait(() => (body().includes(t) ? document.body : null), ms || 5000, () => '"' + text + '" never appeared.' + because() + ' The page shows: ' + body().slice(0, 300));
    },
    // Another address in the same app, without reloading (a reload would end the script): the router hears it as a
    // link followed. The check starts signed out, so sign in first on the page it opened.
    async goto(address) {
      const next = new URL(String(address), here());
      if (next.origin !== app && next.origin !== location.origin) throw new Error('goto opens addresses in this app only (' + app + '); check ' + next.href + ' with its own url.');
      doing = 'Opening ' + next.pathname;
      history.pushState({}, '', next.pathname + next.search + next.hash);
      window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
      await rest(400);
    },
    async press(key) {
      const active = document.activeElement;
      const el = active && active !== document.body ? active : filled && filled.isConnected ? filled : document.body;
      doing = 'Pressing ' + key;
      let sent = true;
      for (const type of ['keydown', 'keypress', 'keyup']) sent = el.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, cancelable: true })) && sent;
      if (key === 'Enter' && sent && el.form) el.form.requestSubmit();
      await rest(400);
    },
  };
  // What models write from Playwright habit: page.waitForSelector, page.waitForURL, page.waitForTimeout, page.type.
  // Each threw "is not a function" in a real task, three checks running.
  Object.assign(helpers, {
    type: helpers.fill,
    check: (target) => helpers.fill(target, true),
    selectOption: helpers.fill,
    waitForTimeout: rest,
    waitForSelector: (target, options) => wait(() => css(target) || (body().includes(norm(target)) ? document.body : null), (options && options.timeout) || 5000, () => '"' + target + '" never appeared.' + because() + ' The page shows: ' + body().slice(0, 300)),
    waitForURL: (want, options) => wait(() => (want instanceof RegExp ? want.test(here()) : here().includes(String(want).replace(/^\*+/, '').replace(/\*+$/, ''))) ? document.body : null, (options && options.timeout) || 5000, () => 'The address never became ' + want + '; it is ' + here() + '.' + because() + ' The page shows: ' + body().slice(0, 300)),
    goBack: async () => { history.back(); await rest(400); },
    // page.keyboard.press('Enter'), as Playwright has it: threw "is not a function" twice in one task (14 Nov).
    keyboard: {
      press: (key) => helpers.press(key),
      type: async (text) => {
        const el = document.activeElement;
        if (el && 'value' in el) {
          const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')?.set;
          if (set) set.call(el, String(el.value || '') + text); else el.value = String(el.value || '') + text;
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
        await rest(200);
      },
    },
  });
  // Playwright's locators, by what a person sees. page.getByRole('button', { name: 'Add' }).click() was refused in real
  // runs ("page.getByRole is not available", release check 4), and a text= match that hit several elements failed run 9:
  // a text match here is the innermost element that says it, and .first() / .nth(i) pick among several.
  const ROLES = {
    button: 'button,[role=button],input[type=submit],input[type=button]',
    link: 'a,[role=link]',
    textbox: 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button]),textarea,[role=textbox]',
    searchbox: 'input[type=search],[role=searchbox]',
    checkbox: 'input[type=checkbox],[role=checkbox]',
    radio: 'input[type=radio],[role=radio]',
    combobox: 'select,[role=combobox]',
    heading: 'h1,h2,h3,h4,h5,h6,[role=heading]',
    tab: '[role=tab]',
    listitem: 'li,[role=listitem]',
    row: 'tr,[role=row]',
    cell: 'td,th,[role=cell]',
    dialog: 'dialog,[role=dialog]',
    img: 'img,[role=img]',
  };
  const accName = (el) => norm(el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].innerText) || el.innerText || el.value || el.placeholder || el.title || el.alt || '');
  const matches = (value, want, exact) => (want instanceof RegExp ? want.test(value) : exact ? value === norm(want) : value.includes(norm(want)));
  const saying = (text, exact) => {
    const found = Array.from(document.body ? document.body.querySelectorAll('*') : []).filter((el) => shown(el) && matches(norm(el.innerText), text, exact));
    return found.filter((el) => !found.some((other) => other !== el && el.contains(other)));
  };
  const locate = (find, describe) => {
    const all = () => find().filter(shown);
    const make = (pick) => {
      const get = () => wait(pick, 3000, () => 'Nothing on the page is ' + describe + '. Buttons and links on the page: ' + list(clickables(), clickName) + '.' + because());
      return {
        click: async () => { const el = await get(); doing = 'Pressing ' + describe; el.click(); await rest(400); },
        fill: async (value) => helpers.fill(await get(), value),
        type: async (value) => helpers.fill(await get(), value),
        check: async () => helpers.fill(await get(), true),
        selectOption: async (value) => helpers.fill(await get(), value),
        press: async (key) => { (await get()).focus(); await helpers.press(key); },
        waitFor: async () => { await get(); },
        textContent: async () => (await get()).innerText,
        innerText: async () => (await get()).innerText,
        inputValue: async () => (await get()).value,
        boundingBox: async () => { const box = (await get()).getBoundingClientRect(); return { x: box.x, y: box.y, width: box.width, height: box.height }; },
        getAttribute: async (name) => (await get()).getAttribute(name),
        isVisible: async () => !!pick(),
        count: async () => all().length,
        first: () => make(() => all()[0]),
        last: () => make(() => all()[all().length - 1]),
        nth: (i) => make(() => all()[i < 0 ? all().length + i : i]),
        filter: (options) => locate(() => all().filter((el) => !options || options.hasText == null || matches(norm(el.innerText), options.hasText, false)), describe + ' (filtered)'),
      };
    };
    return make(() => all()[0]);
  };
  Object.assign(helpers, {
    getByRole: (role, options) => {
      const name = options && options.name;
      return locate(() => Array.from(document.querySelectorAll(ROLES[role] || '[role=' + role + ']')).filter((el) => name == null || matches(accName(el), name, options.exact)), 'a ' + role + (name != null ? ' named "' + name + '"' : ''));
    },
    getByText: (text, options) => locate(() => saying(text, options && options.exact), '"' + text + '"'),
    getByLabel: (text) => locate(() => { const f = field(String(text)); return f ? [f] : []; }, 'a field labelled "' + text + '"'),
    getByPlaceholder: (text) => locate(() => fields().filter((f) => matches(norm(f.placeholder), text, false)), 'a field with the placeholder "' + text + '"'),
    getByTestId: (id) => locate(() => Array.from(document.querySelectorAll('[data-testid="' + id + '"]')), 'the test id ' + id),
    locator: (target) => locate(() => {
      try { return Array.from(document.querySelectorAll(target)); } catch (error) { const el = clickable(target) || field(target); return el ? [el] : []; }
    }, '"' + target + '"'),
    // Scripts written for other tools ask for a phone's width (14 Dec: twice in one landing run, each a failed check).
    setViewportSize: async () => 'Both widths are checked without a script: the report measures the laptop and the phone.',
    setViewport: async () => 'Both widths are checked without a script: the report measures the laptop and the phone.',
    // The script already runs in the page, which is loaded before it starts (14 Dec: both asked for, each a failed check).
    waitForLoadState: async () => {},
    evaluate: async (run, arg) => (typeof run === 'function' ? run(arg) : (0, eval)(String(run))),
  });
  const known = Object.keys(helpers).join(', ');
  return new Proxy(helpers, {
    get: (all, name) => {
      if (typeof name !== 'string' || name in all || name === 'then') return all[name];
      return () => { throw new Error('page.' + name + ' is not available in this check. page has: ' + known + ' (fill and click find things by the text a person sees).'); };
    },
  });
})();`;

/**
 * Runs inside the page once it has loaded: measures what does not fit, then
 * runs the caller's script (which may click things and wait, with `page` to
 * hand), and leaves the findings in the page for the dump to carry out.
 */
export function probeScript(script?: string, appOrigin = ''): string {
    const run = script ? `await (async () => { const APP_ORIGIN = ${JSON.stringify(appOrigin)};\n${PAGE_HELPERS}\n${script}\n })()` : 'undefined';
    return `(() => {
  const done = (data) => {
    if (window.parent !== window) {
      window.parent.postMessage({ __fac_probe: data }, '*');
      return;
    }
    const out = document.createElement('script');
    out.type = 'application/json';
    out.id = '${PROBE_ID}';
    out.textContent = JSON.stringify(data).replace(/</g, '\\\\u003c');
    document.documentElement.appendChild(out);
  };
  const name = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : el.classList.length ? '.' + el.classList[0] : '');
  // Classes no stylesheet on the page has a rule for. A designed page rewritten with names of the model's own
  // (div.hero-copy, .stat-value, .btn-outline, .num and .lbl) showed those parts unstyled, a clinic's figures ran into
  // their labels ("15+Years Serving Families"), and every check passed. An element counts when none of its classes
  // has a rule, or one is a variant of a class that has rules and has none itself (btn-outline beside btn).
  const unstyled = () => {
    const defined = new Set();
    const read = (rules) => {
      for (const rule of rules) {
        if (rule.selectorText) for (const m of rule.selectorText.matchAll(/\\.((?:\\\\.|[\\w-])+)/g)) defined.add(m[1].replace(/\\\\/g, ''));
        if (rule.cssRules) read(rule.cssRules);
      }
    };
    for (const sheet of document.styleSheets) {
      let rules;
      try { rules = sheet.cssRules; } catch (error) {
        // A font service's sheet holds only @font-face; any other sheet that cannot be read could style anything.
        if (/fonts\\.googleapis\\.com|api\\.fontshare\\.com|fonts\\.bunny\\.net|use\\.typekit\\.net/.test(sheet.href || '')) continue;
        return '';
      }
      read(rules);
    }
    if (defined.size < 5) return '';
    const hook = /^(?:js-|is-|has-|k-)|^(?:active|open|show|shown|hidden|selected|current|visible|solid|dark|light|on-dark|disabled|loading|sr-only)$/;
    const variant = (c) => {
      const parts = c.split('-');
      for (let i = parts.length - 1; i > 0; i--) if (defined.has(parts.slice(0, i).join('-'))) return true;
      return false;
    };
    const missing = new Set();
    let elements = 0, seen = 0;
    for (const el of document.querySelectorAll('body [class]')) {
      if (++seen > 3000) break;
      if (el.closest('svg') || !el.getClientRects().length) continue;
      const classes = [...el.classList].filter((c) => !hook.test(c));
      const none = classes.filter((c) => !defined.has(c));
      const lost = none.length && none.length === classes.length ? none : none.filter(variant);
      if (!lost.length) continue;
      elements++;
      lost.forEach((c) => missing.add(c));
    }
    return missing.size >= 2 && elements >= 3
      ? 'No stylesheet has a rule for the classes ' + [...missing].slice(0, 8).join(', ') + ' (on ' + elements + ' elements), so those parts show unstyled. Use the classes the stylesheets already style (a designed section keeps its own), or write rules for these.'
      : '';
  };
  const measure = () => {
    const layout = [];
    const root = document.documentElement;
    const clipped = [root, document.body].some((el) => el && /hidden|clip/.test(getComputedStyle(el).overflowX));
    if (!clipped && root.scrollWidth > window.innerWidth + 4) {
      layout.push('The page is wider than the window (' + root.scrollWidth + 'px of content in ' + window.innerWidth + 'px), so it scrolls sideways.');
    }
    // A menu left off the screen with nothing to bring it back: a real upgrade slid its sidebar away at every width and
    // hid the menu button on a desktop, so no screen could be opened, and every check passed (14 Dec).
    const onScreen = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.right > 0 && r.left < window.innerWidth && getComputedStyle(el).visibility !== 'hidden';
    };
    for (const menu of document.querySelectorAll('nav, aside')) {
      const items = [...menu.querySelectorAll('a[href]')];
      const box = menu.getBoundingClientRect();
      if (items.length < 2 || !box.width || (box.right > 1 && box.left < window.innerWidth - 1) || items.some(onScreen)) continue;
      // A closed drawer with a button to open it is meant, and so are the same links shown somewhere else.
      const opener = [...document.querySelectorAll('button, [role="button"], summary, label[for]')].some((b) => !menu.contains(b) && onScreen(b)
        && (/menu|nav|sidebar|burger|drawer|toggle/i.test([b.getAttribute('aria-label'), b.getAttribute('aria-controls'), b.className, b.textContent].join(' ')) || (!!b.closest('header') && !b.textContent.trim())));
      const hrefs = items.map((a) => a.getAttribute('href'));
      if (opener || [...document.querySelectorAll('a[href]')].some((a) => !menu.contains(a) && hrefs.includes(a.getAttribute('href')) && onScreen(a))) continue;
      layout.push('The menu (' + items.slice(0, 5).map((a) => a.textContent.trim()).join(', ') + ') is off the screen at this width and nothing opens it, so those pages cannot be reached. Show it at this width, or give it a button that is visible here.');
      break;
    }
    // Fields and buttons nobody styled keep the browser's own bevelled border.
    if (window.innerWidth > 700) {
      const bare = [...document.querySelectorAll('input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="hidden"]):not([type="file"]):not([type="color"]), select, textarea, button')]
        .filter((el) => onScreen(el) && /inset|outset/.test(getComputedStyle(el).borderTopStyle));
      // One bare button can be meant (a toy page); a bare field, or several buttons, is a screen nobody styled.
      if (bare.length > 1 || bare.some((el) => el.tagName !== 'BUTTON')) layout.push(bare.length + (bare.length === 1 ? ' field or button shows' : ' fields and buttons show') + " the browser's default look, first " + name(bare[0]) + '. Style inputs, selects and buttons like the rest of the app.');
    }
    // Two pieces of different text with no space between them: "Gold bangle pairBangles".
    for (const first of document.querySelectorAll('body span, body b, body strong, body small, body em')) {
      const next = first.nextSibling;
      if (!next || next.nodeType !== 1 || !onScreen(first) || !onScreen(next)) continue;
      const a = first.textContent || '', b = next.textContent || '';
      if (a.length < 3 || b.length < 3 || !/[a-z]$/.test(a) || !/^[A-Z]/.test(b)) continue;
      const one = getComputedStyle(first), two = getComputedStyle(next);
      if (one.display !== 'inline' || two.display !== 'inline' || one.fontSize === two.fontSize) continue;
      const left = first.getBoundingClientRect(), right = next.getBoundingClientRect();
      if (Math.abs(right.left - left.right) > 2 || right.top >= left.bottom) continue;
      layout.push('Two pieces of text run together: "' + (a.slice(-20) + b.slice(0, 20)) + '". Put a space or a line between them.');
      break;
    }
    // Said once, at the desktop width: the classes are the same on a phone.
    const lost = window.innerWidth > 700 ? unstyled() : '';
    if (lost) layout.push(lost);
    // A word cut in two at the end of a line: a headline set larger than its column broke "Sourdough," into "Sourdo"
    // and "ugh," on a real bakery page (the browser's last resort), and nothing else said so.
    let cutWords = 0;
    for (const el of document.querySelectorAll('h1, h2, h3, .display')) {
      if (cutWords >= 2) break;
      if (el.closest('[aria-hidden="true"], .k-marquee, [data-k-marquee]') || !el.getClientRects().length) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let cut = '';
      for (let node = walker.nextNode(); node && !cut; node = walker.nextNode()) {
        for (const word of node.textContent.matchAll(/[^\\s\\u2014\\u2013-]+/g)) {
          const range = document.createRange();
          range.setStart(node, word.index);
          range.setEnd(node, word.index + word[0].length);
          const rects = [...range.getClientRects()].filter((r) => r.width > 0);
          if (rects.some((r) => Math.abs(r.top - rects[0].top) > size * 0.4)) { cut = word[0]; break; }
        }
      }
      if (!cut) continue;
      cutWords++;
      layout.push(name(el) + ' breaks the word "' + cut + '" across two lines (' + Math.round(size) + 'px text in a ' + el.clientWidth + 'px column): "' + (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 60) + '". Shorten the heading or set it smaller.');
    }
    // A box that clips on purpose: a slider, a marquee, a masked headline line, an image frame, a pinned scene.
    const meantToClip = /scroll|carousel|slider|track|marquee|ticker|k-hs|k-frame|k-stack|k-line|k-pin|k-grain/i;
    // Clipping matters when it hides text someone should read, not a decorative layer (aria-hidden, or not clickable, or wordless).
    const cutsText = (el) => {
      const box = el.getBoundingClientRect();
      let seen = 0;
      for (const child of el.querySelectorAll('*')) {
        if (++seen > 300) break;
        if (child.closest('[aria-hidden="true"]') || getComputedStyle(child).pointerEvents === 'none') continue;
        if (![...child.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
        const r = child.getBoundingClientRect();
        if (r.width && (r.right > box.right + 8 || r.left < box.left - 8)) return true;
      }
      return false;
    };
    // A box that scrolls a wide table or code sideways is how tables are meant to fit a phone (overflow-x-auto around a
    // table): on 17 Dec a gym desk spent about 30 steps "fixing" one that was right all along.
    const scrollsATable = (el) => [...el.querySelectorAll('table, pre')].some((t) => t.offsetWidth >= el.scrollWidth - 16);
    // A row that snaps card by card as it scrolls (scroll-snap-type) is a swipe row on a phone, made to scroll: 7books'
    // screenshots row was reported in every run of 20 Dec, the original site's included.
    const swipeRow = (style) => !!style.scrollSnapType && style.scrollSnapType !== 'none';
    for (const el of document.querySelectorAll('body *')) {
      if (layout.length >= 4) break;
      const style = getComputedStyle(el);
      const over = el.clientWidth > 80 && el.scrollWidth > el.clientWidth + 8 && style.textOverflow !== 'ellipsis';
      if (over && (style.overflowX === 'hidden' || style.overflowX === 'clip')) {
        if (!meantToClip.test(String(el.className)) && cutsText(el)) layout.push(name(el) + ' cuts off its content: ' + el.scrollWidth + 'px wide inside ' + el.clientWidth + 'px.');
      } else if (over && (style.overflowX === 'auto' || style.overflowX === 'scroll') && !/^(PRE|CODE|TABLE|TEXTAREA)$/.test(el.tagName) && !meantToClip.test(String(el.className)) && !scrollsATable(el) && !swipeRow(style)) {
        layout.push(name(el) + ' scrolls sideways: its content is ' + el.scrollWidth + 'px wide inside ' + el.clientWidth + 'px.');
      }
    }
    // Text cut off at the top or bottom of a box that hides its overflow: a project card's title set larger than
    // the card ("[PROJECT" with its last line and the number below it gone). Line clamps and masked lines mean to.
    for (const el of document.querySelectorAll('body *')) {
      if (layout.length >= 5) break;
      if (el.clientHeight < 40 || el.scrollHeight <= el.clientHeight + 8 || meantToClip.test(String(el.className))) continue;
      const style = getComputedStyle(el);
      if (!/hidden|clip/.test(style.overflowY) || (style.webkitLineClamp && style.webkitLineClamp !== 'none') || el.closest('[aria-hidden="true"]')) continue;
      const box = el.getBoundingClientRect();
      let cut = null;
      for (const child of el.querySelectorAll('h1, h2, h3, h4, p, a, span, li, button')) {
        if (child.closest('[aria-hidden="true"]') || !(child.textContent || '').trim() || getComputedStyle(child).pointerEvents === 'none') continue;
        if (![...child.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
        const r = child.getBoundingClientRect();
        if (r.height && (r.top < box.top - 4 || r.bottom > box.bottom + 4)) { cut = child; break; }
      }
      if (cut) layout.push(name(el) + ' cuts off text at its top or bottom (' + el.scrollHeight + 'px of content in ' + el.clientHeight + 'px): "' + (cut.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 40) + '". Make the text smaller or the box taller.');
    }
    // Text past the right edge of the screen (overflow hidden on the page hides it from the check above), or wider than
    // its own box and spilling over what is beside it: a heading's box is as wide as its column, so its text is measured.
    const reported = [];
    for (const el of document.querySelectorAll('h1, h2, h3, h4, p, a, button, li, label, blockquote, figcaption, td, th, img, input')) {
      if (reported.length >= 3 || layout.length >= 6) break;
      // A moving band (the kit's marquee) runs past the edge on purpose: its quotes and names are not cut off.
      if (reported.some((other) => other.contains(el)) || el.closest('[aria-hidden="true"], [hidden], .k-marquee, [data-k-marquee]')) continue;
      const style = getComputedStyle(el);
      if (style.pointerEvents === 'none' || style.visibility === 'hidden') continue;
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      let content = box;
      if (!/^(IMG|INPUT)$/.test(el.tagName)) {
        const range = document.createRange();
        range.selectNodeContents(el);
        content = range.getBoundingClientRect();
        if (!content.width) continue;
      }
      let node = el.parentElement, inScroller = false;
      while (node && node !== document.body) {
        if (/auto|scroll/.test(getComputedStyle(node).overflowX)) { inScroller = true; break; }
        node = node.parentElement;
      }
      if (inScroller) continue;
      const text = (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 40);
      const quoted = text ? ': "' + text + '"' : '';
      // Entirely off to the side (a closed drawer, the next slide) is intended; only what starts on screen and runs off is not.
      if (content.right > window.innerWidth + 2 && content.left < window.innerWidth - 8) {
        reported.push(el);
        layout.push(name(el) + ' runs past the right edge of the screen (' + Math.round(content.right) + 'px in a ' + window.innerWidth + 'px window)' + quoted + '.');
      } else if (!/^inline/.test(style.display) && style.overflowX === 'visible' && content.right > box.right + 8) {
        reported.push(el);
        layout.push(name(el) + ' has text wider than its box (' + Math.round(content.width) + 'px in ' + Math.round(box.width) + 'px), spilling over what is beside it' + quoted + '.');
      }
    }
    const h1 = document.querySelector('h1');
    if (h1) {
      const top = h1.getBoundingClientRect().top + window.scrollY;
      if (top > window.innerHeight * 0.9) layout.push('The main heading (h1) starts ' + Math.round(top) + 'px down, below the first screen (' + window.innerHeight + 'px): a visitor first sees no title.');
    }
    if (!document.querySelector('meta[name="viewport"]')) {
      layout.push('There is no <meta name="viewport" content="width=device-width, initial-scale=1">, so phones show the desktop layout shrunk to fit.');
    }
    return layout;
  };
  // Spacing classes that do nothing. In Tailwind CSS 4, CSS outside @layer beats every utility: one
  // "* { margin: 0; padding: 0 }" reset cancelled p-6, mb-16 and px-3 on a whole portfolio, and every check
  // still passed. Without Tailwind set up at all, the classes have no CSS behind them either. A class that a
  // variant on the same element overrides at this width ("p-4 md:p-0") is meant to read 0, and is skipped.
  const deadSpacing = () => {
    const spacing = /^(p|px|py|pt|pr|pb|pl|m|mx|my|mt|mr|mb|ml)-(\\d+(?:\\.\\d+)?)$/;
    const variant = /:-?(p|m)[xytrbl]?-/;
    const sides = { p: ['Top', 'Right', 'Bottom', 'Left'], x: ['Left', 'Right'], y: ['Top', 'Bottom'], t: ['Top'], r: ['Right'], b: ['Bottom'], l: ['Left'] };
    let used = 0, dead = 0;
    const examples = [];
    for (const el of document.querySelectorAll('body [class]')) {
      if (used >= 300) break;
      const tokens = [...el.classList];
      for (const token of tokens) {
        const m = spacing.exec(token);
        if (!m || Number(m[2]) === 0) continue;
        if (tokens.some((other) => { const v = variant.exec(other); return v && v[1] === m[1][0]; })) continue;
        used++;
        const box = m[1][0] === 'p' ? 'padding' : 'margin';
        const style = getComputedStyle(el);
        if (sides[m[1].length === 1 ? 'p' : m[1][1]].every((side) => parseFloat(style[box + side]) === 0)) {
          dead++;
          if (examples.length < 5 && !examples.includes(token)) examples.push(token);
        }
      }
    }
    return used >= 4 && dead >= 3 && dead >= used * 0.5
      ? 'Spacing classes do nothing: ' + dead + ' of ' + used + ' uses (' + examples.join(', ') + ') compute to 0, so cards have no padding and blocks sit on each other. In Tailwind CSS 4, CSS outside @layer beats every utility, so a reset such as * { margin: 0; padding: 0 } or element rules in the stylesheet cancel them: delete that reset (Tailwind already has one) and put element styles inside @layer base. If Tailwind is not set up, these classes have no CSS at all.'
      : '';
  };
  // Markup printed as text: an icon kept as an SVG string and rendered with {icon} showed its whole <path d="…"> on a
  // real portfolio, where a visitor saw three columns of numbers instead of LinkedIn, GitHub and X.
  // Starter words still showing: the section library's stand-ins for what only the owner can say ("The phone number",
  // "Item name", a figure of "—") and photo frames still marked for a photo. Only on a page built from the library.
  const PLACEHOLDERS = new Set(${JSON.stringify(placeholderTexts())});
  const starterWords = () => {
    if (!document.querySelector('[data-fill], [data-photo], .s-head, .k-site-nav')) return '';
    const unquote = (t) => t.replace(/^[“"']+|[”"']+$/g, '').replace(/\\s+/g, ' ').trim();
    const seen = [];
    let count = 0;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = unquote(node.textContent || '');
      if (!text || !PLACEHOLDERS.has(text)) continue;
      const el = node.parentElement;
      if (!el || el.closest('script, style, [aria-hidden="true"]') || !el.getClientRects().length) continue;
      // A short one ("Name", "—") only where the library marked a fact; a long one is a stand-in wherever it is.
      if (text.length < 10 && !el.closest('[data-fill]')) continue;
      count++;
      if (seen.length < 5 && !seen.includes(text)) seen.push(text);
    }
    const frames = [...document.querySelectorAll('[data-photo]')].filter((el) => el.getClientRects().length).length;
    const parts = [];
    if (count) parts.push('Starter words are still on the page where the owner' + "'" + 's own belong (' + count + '): "' + seen.join('", "') + '". Put in what the user gave, or remove those elements: never invent a price, an address, a name or a quote.');
    if (frames) parts.push(frames + (frames === 1 ? ' photo frame still shows' : ' photo frames still show') + ' "Photo: …" instead of a photo (the elements marked data-photo): get one with find_image for each note and put the <img> in its frame, or remove the frame.');
    return parts.join(' ');
  };
  const rawCode = () => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent || '';
      if (!/<\\/?(?:svg|path|div|span|img|a|button)\\b|\\bviewBox=|\\bclassName=|\\bstroke-linecap=/.test(text)) continue;
      const el = node.parentElement;
      if (!el || el.closest('pre, code, textarea, script, style, [aria-hidden="true"]')) continue;
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      return 'Code shows as text on the page, in ' + name(el) + ': "' + text.trim().replace(/\\s+/g, ' ').slice(0, 60) + '…". A string of markup is printed instead of drawn (an icon kept as an SVG string and rendered with {icon}, or HTML in a text field): make each icon a small component, or render the element itself.';
    }
    return '';
  };
  // What a quality audit (Lighthouse) flags first, for search engines and screen readers.
  const audit = () => {
    const notes = [];
    if (!document.title.trim()) notes.push('No page title.');
    const description = document.querySelector('meta[name="description"]');
    if (!description || !String(description.getAttribute('content') || '').trim()) notes.push('No meta description (the text search results show under the title).');
    if (!document.documentElement.getAttribute('lang')) notes.push('No lang attribute on <html>.');
    if (!document.querySelector('h1')) notes.push('No h1: the page has no main heading for readers and search engines.');
    const noAlt = [...document.images].filter((img) => !img.hasAttribute('alt')).length;
    if (noAlt) notes.push(noAlt + (noAlt === 1 ? ' image has' : ' images have') + ' no alt text.');
    const unnamed = [...document.querySelectorAll('button, a[href]')].filter((el) => {
      if (el.closest('[aria-hidden="true"]')) return false;
      const label = (el.textContent || '').trim() || el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('aria-labelledby');
      return !label && !el.querySelector('img[alt]:not([alt=""]), svg title, [aria-label]');
    }).length;
    if (unnamed) notes.push(unnamed + (unnamed === 1 ? ' button or link has' : ' buttons or links have') + ' no name a screen reader can read (no text, aria-label or title).');
    return notes;
  };
  // A framework's error screen where the app should be. React Router's "Unexpected Application Error!" is drawn as
  // ordinary text, so a real PackLight screen that crashed on items.reduce, and a route that did not exist, both
  // read as "no errors". Read after the script, on the screen it ended on.
  const crashed = () => {
    const overlay = document.querySelector('vite-error-overlay');
    if (overlay) {
      const message = overlay.shadowRoot && overlay.shadowRoot.querySelector('.message');
      return 'Vite shows an error over the page: ' + ((message && message.textContent) || 'see the dev server output').trim().replace(/\\s+/g, ' ').slice(0, 300);
    }
    const text = document.body ? document.body.innerText : '';
    const router = /Unexpected Application Error!\\s*([^\\n]*)/.exec(text);
    if (router) {
      if (/^404\\b/.test(router[1].trim())) return 'The app shows its 404 error page at ' + location.pathname + ': no route of the app matches this address. Open one of the routes it defines.';
      const at = /\\n\\s*at (\\S+) \\((?:https?:\\/\\/[^/]+)?\\/?([^)?]+?)(?:\\?[^):]*)?:(\\d+):\\d+\\)/.exec(text);
      return 'The app crashed while drawing this screen, so React Router shows its error page instead: "' + router[1].trim().slice(0, 200) + '"' + (at ? ', in ' + at[1] + ' at ' + at[2] + ':' + at[3] : '') + '. Fix the cause (often data in another shape than the code expects), then check this screen again.';
    }
    const next = /Unhandled Runtime Error\\s*([^\\n]*)|Application error: a client-side exception has occurred[^\\n]*|Uncaught runtime errors:\\s*([^\\n]*)/.exec(text);
    if (next) return 'The app shows an error screen instead of its page: "' + next[0].replace(/\\s+/g, ' ').trim().slice(0, 240) + '".';
    return '';
  };
  // Scroll through the page as a visitor would, so scroll-triggered reveals get their chance to run. Each jump is
  // instant: with the page's scroll-behavior: smooth the browser glides instead, and the reveals never fire.
  const jump = (y) => window.scrollTo({ top: y, left: 0, behavior: 'instant' });
  const sweep = async () => {
    const root = document.documentElement;
    const before = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    const height = root.scrollHeight;
    for (let y = 0; y < height; y += Math.max(300, window.innerHeight * 0.8)) {
      jump(y);
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    jump(0);
    root.style.scrollBehavior = before;
    await new Promise((resolve) => setTimeout(resolve, 700));
  };
  // The stylesheet rule that hides an element, so the fix is one edit: "css/style.css: [data-k-reveal].animate
  // { opacity: 0 }". A weak model told only "starting at div.wrap" edited the wrong rule twice and ran out of time.
  const hiding = (style) => (style.opacity !== '' && Number(style.opacity) < 0.05) || style.visibility === 'hidden';
  const ruleFor = (rules, node, file) => {
    for (const rule of rules) {
      if (!rule.selectorText && rule.cssRules) {
        const inner = ruleFor(rule.cssRules, node, file);
        if (inner) return inner;
        continue;
      }
      if (!rule.selectorText || !rule.style || !hiding(rule.style)) continue;
      try {
        if (!node.matches(rule.selectorText)) continue;
      } catch {
        continue;
      }
      return file + ': ' + rule.selectorText + ' { ' + (rule.style.visibility === 'hidden' ? 'visibility: hidden' : 'opacity: ' + rule.style.opacity) + ' }';
    }
    return '';
  };
  const hider = (el) => {
    let node = el;
    while (node && node !== document.documentElement) {
      const style = getComputedStyle(node);
      if (Number(style.opacity) < 0.05 || style.visibility === 'hidden') break;
      node = node.parentElement;
    }
    if (!node || node === document.documentElement) return '';
    if (node.style && hiding(node.style)) return 'the style attribute on ' + name(node);
    for (const sheet of document.styleSheets) {
      let rules;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      const found = ruleFor(rules, node, sheet.href ? sheet.href.split('/').slice(-2).join('/') : 'a style block in the page');
      if (found) return found;
    }
    return '';
  };
  // Text that is laid out but never becomes visible: usually a reveal animation that never runs.
  const invisible = () => {
    let shown = 0, hidden = 0, first = '', cause = '';
    for (const el of document.querySelectorAll('h1, h2, h3, h4, p, li, a, button, td, label, figcaption, blockquote')) {
      const text = (el.textContent || '').trim();
      if (text.length < 3 || el.closest('[aria-hidden="true"], details:not([open]), [hidden]')) continue;
      const box = el.getBoundingClientRect();
      if (box.width === 0 && box.height === 0) continue; // display: none, such as a closed menu: intended
      // A closed overlay (a phone menu, a dialog, a modal) is hidden on purpose until it is opened.
      if (el.closest('dialog:not([open]), [role="dialog"], [aria-modal="true"]')) continue;
      let opacity = 1, node = el, gone = false, overlay = false;
      while (node && node !== document.documentElement) {
        const style = getComputedStyle(node);
        opacity *= Number(style.opacity);
        if (style.visibility === 'hidden') gone = true;
        if (style.position === 'fixed' && (style.visibility === 'hidden' || Number(style.opacity) < 0.05)) overlay = true;
        node = node.parentElement;
      }
      if (overlay) continue;
      if (gone || opacity < 0.05) {
        hidden += text.length;
        if (!first) {
          first = name(el.closest('section, header, main, footer, article, div') || el);
          cause = hider(el);
        }
      } else {
        shown += text.length;
      }
    }
    return hidden > 200 && hidden > (shown + hidden) * 0.3
      ? Math.round((hidden / (shown + hidden)) * 100) + '% of the page text stays invisible (opacity 0 or visibility hidden) even after scrolling through the page, starting at ' + first + (cause ? ', hidden by ' + cause : '') + '. A reveal animation probably never runs: make content visible by default and let the script only add the animation' + (cause ? ' (change or remove that rule)' : '') + '.'
      : '';
  };
  // Text drawn in nearly the colour behind it: on the page, but nobody can read it. On 17 Dec a café menu wrote every
  // dish name in its page colour (text-paper on a paper card) and its chosen tab dark on the dark header; this check
  // said "no errors" and the menu was handed over that way. The colour behind is read where the words are drawn, from
  // everything painted there, so words over a photo, a gradient or a blur are left alone: no one colour is behind them.
  const unreadable = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx || !document.body) return '';
    const known = new Map();
    // Any CSS colour (rgb, oklch, color-mix, a name) as [r, g, b, alpha], through the canvas.
    const rgba = (value) => {
      if (known.has(value)) return known.get(value);
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = 'rgba(0, 0, 0, 0)';
      ctx.fillStyle = value;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      const out = [d[0], d[1], d[2], d[3] / 255];
      known.set(value, out);
      return out;
    };
    const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
    const lum = (c) => {
      const ch = c.slice(0, 3).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : Math.pow((v / 255 + 0.055) / 1.055, 2.4)));
      return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
    };
    const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    const PICTURES = ['img', 'video', 'canvas', 'picture', 'iframe', 'svg', 'object', 'embed'];
    // The one colour painted under a point, or null when a picture, gradient, blend or blur is there.
    // Only what is under the words counts: a see-through layer over them (a finished fade-out still in the page, a grain
    // overlay) read as their background made a white table "black on black" on 17 Dec. A ::before or ::after overlay
    // (a darkening gradient on a photo) cannot be read this way, so the colour is left unknown there.
    const overlay = (node) => ['::before', '::after'].some((part) => {
      const look = getComputedStyle(node, part);
      return look.content !== 'none' && (look.position === 'absolute' || look.position === 'fixed') && (look.backgroundImage !== 'none' || rgba(look.backgroundColor)[3] > 0);
    });
    const behind = (x, y, el) => {
      const layers = [];
      const stack = document.elementsFromPoint(x, y);
      const from = stack.indexOf(el);
      if (from < 0) return null;
      for (const node of stack.slice(from)) {
        if (PICTURES.indexOf(node.tagName.toLowerCase()) >= 0) return null;
        const style = getComputedStyle(node);
        if (style.backgroundImage !== 'none' || style.mixBlendMode !== 'normal' || (style.backdropFilter && style.backdropFilter !== 'none') || overlay(node)) return null;
        const colour = rgba(style.backgroundColor);
        if (colour[3] > 0) layers.push(colour);
        if (colour[3] >= 0.99) break;
      }
      let colour = [255, 255, 255, 1];
      for (let i = layers.length - 1; i >= 0; i--) colour = over(layers[i], colour);
      return colour;
    };
    const SIZES = ['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl', '7xl', '8xl', '9xl', 'left', 'right', 'center', 'justify', 'start', 'end', 'wrap', 'nowrap', 'balance', 'pretty', 'ellipsis', 'clip'];
    const colourClass = (el) => [...el.classList].find((c) => c.indexOf('text-') === 0 && SIZES.indexOf(c.slice(5)) < 0) || '';
    const show = (c) => 'rgb(' + c.slice(0, 3).map((v) => Math.round(v)).join(', ') + ')';
    const root = document.documentElement;
    const before = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    const seen = new Set();
    const bad = [];
    let looked = 0;
    const height = Math.min(root.scrollHeight, window.innerHeight * 8);
    for (let y = 0; y < height && bad.length < 30 && looked < 600; y += window.innerHeight) {
      jump(y);
      await new Promise((resolve) => setTimeout(resolve, 60));
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let text = walker.nextNode(); text && looked < 600; text = walker.nextNode()) {
        const words = (text.textContent || '').trim();
        const el = text.parentElement;
        if (words.length < 2 || !el || seen.has(el)) continue;
        if (el.closest('[aria-hidden="true"], script, style, noscript, template, select, option, textarea, button:disabled, fieldset:disabled, [aria-disabled="true"]')) continue;
        const range = document.createRange();
        range.selectNodeContents(text);
        const box = [...range.getClientRects()].find((r) => r.width > 2 && r.height > 4 && r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth);
        if (!box) continue;
        seen.add(el);
        looked++;
        const style = getComputedStyle(el);
        if (parseFloat(style.fontSize) >= 80 || style.textShadow !== 'none' || parseFloat(style.webkitTextStrokeWidth || '0') > 0) continue;
        const ink = rgba(style.webkitTextFillColor || style.color);
        // A bar fixed or stuck to the window has the page scrolling under it, and usually changes its own colours to
        // match (a café's nav read as dark on dark half-way through its fade): what is behind it is not one thing.
        let fade = ink[3], pinned = false;
        for (let node = el; node && node !== root && !pinned; node = node.parentElement) {
          const look = getComputedStyle(node);
          fade *= Number(look.opacity);
          pinned = look.position === 'fixed' || look.position === 'sticky';
        }
        if (pinned || fade < 0.1) continue;
        const under = behind(box.left + box.width / 2, box.top + box.height / 2, el);
        if (!under) continue;
        const shown = over([ink[0], ink[1], ink[2], fade], under);
        const r = ratio(shown, under);
        if (r < 1.5) bad.push({ words: words.replace(/\\s+/g, ' ').slice(0, 40), el, ink: shown, under, r });
      }
    }
    jump(0);
    root.style.scrollBehavior = before;
    if (!bad.length) return '';
    const first = bad[0];
    const set = colourClass(first.el);
    const others = bad.slice(1, 4).map((b) => '"' + b.words + '"').join(', ');
    return (window.parent !== window ? 'On a phone, text' : 'Text') + ' nobody can read: "' + first.words + '" (' + name(first.el) + (set ? ', colour from ' + set : '') + ') is ' + show(first.ink) + ' on ' + show(first.under) + ', ' + first.r.toFixed(1) + ' to 1' +
      (bad.length > 1 ? ', and ' + (bad.length - 1) + ' more like it (' + others + (bad.length > 4 ? ', …' : '') + ')' : '') +
      '. Give that text a colour that stands out from what is behind it (4.5 to 1 or more), where its colour is set.';
  };
  // Where the page was before the check moved it: a page that scrolled itself while opening lands a visitor past its top.
  const opening = () => {
    const calls = window.__facOpening || [];
    const y = Math.max(Math.round(window.scrollY), ...calls.map((call) => call.down));
    if (y <= 40 || location.hash) return '';
    const named = calls.filter((call) => call.down > 40).map((call) => call.text);
    return (window.parent !== window ? 'On a phone, the page' : 'The page') + ' scrolls itself about ' + y + ' px down as it opens, before anyone touches it, so a visitor lands past its top' + (named.length ? ': ' + named.join(', ') : '') + '. Scroll or move the focus only after the person asks (a click or a submit), not when the page loads.';
  };
  const start = async () => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    const jumped = opening();
    window.__facChecking = true;
    await sweep();
    // Headless checks do not run transitions forward: a reveal that fades in would be read frozen at opacity 0.
    // Finish every transition and animation that can finish (an endless marquee cannot, and keeps running).
    getComputedStyle(document.body).opacity;
    for (const animation of document.getAnimations ? document.getAnimations() : []) {
      try { animation.finish(); } catch (error) { /* endless */ }
    }
    const data = { layout: measure(), hidden: invisible(), styles: deadSpacing(), code: rawCode(), quality: audit(), starter: starterWords() };
    if (jumped) data.jumped = jumped;
    try {
      data.unreadable = await unreadable();
    } catch (error) {
      /* a page the colour reading cannot handle is not called broken */
    }
    try {
      const value = ${run};
      if (${script ? 'true' : 'false'}) data.result = value === undefined ? 'undefined' : JSON.stringify(value);
    } catch (error) {
      data.error = String(error && error.message ? error.message : error);
    }
    // What the app threw while the script used it, with where: said even when the script itself got to its end.
    if (window.__facThrown && window.__facThrown.length) data.thrown = window.__facThrown.slice(0, 4);
    data.crash = crashed();
    done(data);
  };
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start);
})();`;
}

/** What the probe left in the page. */
export function readProbe(html: string): { layout: string[]; quality: string[]; hidden?: string; unreadable?: string; jumped?: string; styles?: string; code?: string; crash?: string; starter?: string; scriptResult?: string; scriptError?: string; thrown?: string[] } {
    const raw = new RegExp(`<script[^>]*id="${PROBE_ID}"[^>]*>([\\s\\S]*?)</script>`, 'i').exec(html)?.[1];
    if (!raw) {
        return { layout: [], quality: [] };
    }
    const strings = (value: unknown, limit: number) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string').slice(0, limit) : []);
    try {
        const data = JSON.parse(raw) as { layout?: unknown; quality?: unknown; hidden?: unknown; unreadable?: unknown; jumped?: unknown; styles?: unknown; code?: unknown; crash?: unknown; starter?: unknown; result?: unknown; error?: unknown; thrown?: unknown };
        const thrown = strings(data.thrown, 4).map((t) => t.slice(0, 320));
        return {
            layout: strings(data.layout, 6),
            quality: strings(data.quality, 6),
            ...(typeof data.hidden === 'string' && data.hidden ? { hidden: data.hidden.slice(0, 500) } : {}),
            ...(typeof data.unreadable === 'string' && data.unreadable ? { unreadable: data.unreadable.slice(0, 500) } : {}),
            ...(typeof data.jumped === 'string' && data.jumped ? { jumped: data.jumped.slice(0, 500) } : {}),
            ...(typeof data.styles === 'string' && data.styles ? { styles: data.styles.slice(0, 600) } : {}),
            ...(typeof data.code === 'string' && data.code ? { code: data.code.slice(0, 500) } : {}),
            ...(typeof data.crash === 'string' && data.crash ? { crash: data.crash.slice(0, 600) } : {}),
            ...(typeof data.starter === 'string' && data.starter ? { starter: data.starter.slice(0, 700) } : {}),
            scriptResult: typeof data.result === 'string' ? data.result.slice(0, 2_000) : undefined,
            scriptError: typeof data.error === 'string' ? data.error.slice(0, 700) : undefined,
            ...(thrown.length ? { thrown } : {}),
        };
    } catch {
        return { layout: [], quality: [] };
    }
}

type Exists = (file: string) => Promise<boolean>;

const onDisk: Exists = (file) =>
    fs.access(file).then(
        () => true,
        () => false,
    );

/** Where Chromium browsers live, most common first. */
export function browserCandidates(platform: NodeJS.Platform, env: NodeJS.ProcessEnv): string[] {
    if (platform === 'win32') {
        const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter((root): root is string => !!root);
        const apps = ['Google\\Chrome\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe', 'Chromium\\Application\\chrome.exe'];
        return apps.flatMap((app) => roots.map((root) => path.win32.join(root, app)));
    }
    if (platform === 'darwin') {
        return ['Google Chrome', 'Microsoft Edge', 'Brave Browser', 'Chromium'].map((name) => `/Applications/${name}.app/Contents/MacOS/${name}`);
    }
    const names = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'microsoft-edge-stable', 'brave-browser'];
    const folders = (env.PATH ?? '').split(':').filter(Boolean);
    return names.flatMap((name) => folders.map((folder) => path.posix.join(folder, name)));
}

let found: Promise<string | undefined> | undefined;

/** A Chromium browser on this computer, or undefined. Looked up once. */
export function findBrowser(platform: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env, exists: Exists = onDisk): Promise<string | undefined> {
    const search = async () => {
        for (const candidate of browserCandidates(platform, env)) {
            if (await exists(candidate)) {
                return candidate;
            }
        }
        return undefined;
    };
    if (exists !== onDisk) {
        return search();
    }
    return (found ??= search());
}

/** `[pid:tid:time:LEVEL:CONSOLE:61] "message", source: http://… (61)` — also the older `CONSOLE(61)` form. */
const CONSOLE_LINE = /:(INFO|WARNING|ERROR):CONSOLE[:(](\d+)\)?\]\s+"([\s\S]*)",\s+source:\s+(\S*)\s+\((\d+)\)\s*$/;
/** Noise that says nothing about the page: a missing favicon, the browser's own extensions. */
const IGNORED_SOURCE = /^(chrome-extension|extensions|devtools|chrome|edge):/i;

/** Console messages from the browser's log, sorted into errors and warnings, with where each came from. */
export function parseConsole(log: string, origin = ''): { errors: string[]; warnings: string[] } {
    const errors: string[] = [];
    const warnings: string[] = [];
    for (const line of log.split(/\r?\n/)) {
        const match = CONSOLE_LINE.exec(line);
        if (!match) {
            continue;
        }
        const [, level, , message, source, lineNumber] = match;
        if (IGNORED_SOURCE.test(source!) || /favicon\.ico/i.test(message!) || /favicon\.ico/i.test(source!)) {
            continue;
        }
        const where = source ? ` (${origin && source.startsWith(origin) ? source.slice(origin.length).replace(/^\//, '') : source}:${lineNumber})` : '';
        const said = message!.replace(/\\"/g, '"').trim();
        const text = `${said}${where}`;
        const isError = level === 'ERROR' || /^Uncaught\b/.test(message!) || /Failed to load|net::ERR_|is not defined|SyntaxError|blocked by CORS/i.test(message!);
        const list = isError ? errors : level === 'WARNING' ? warnings : undefined;
        // The same error again from inside a package (React throws an event handler's error a second time from its own
        // bundle): once, where the app's code threw it, is enough.
        const again = list?.some((seen) => seen === text || (seen.startsWith(`${said} (`) && /node_modules/.test(source!)));
        if (list && !again) {
            list.push(text);
        }
    }
    return { errors: errors.slice(0, 12), warnings: warnings.slice(0, 6) };
}

/** What a person would read on the page: its title and its text, without scripts, styles or tags. */
export function readDom(html: string): { title: string; text: string; elements: number } {
    const read = (raw: string): string =>
        raw
            .replace(/&nbsp;/g, ' ')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&#39;|&apos;/g, "'")
            .replace(/&quot;/g, '"')
            .replace(/&amp;/g, '&')
            .replace(/\s+/g, ' ')
            .trim();
    // Scripts first: one that builds HTML in its strings ("<body>", "<title>") was read as the page's body and title
    // (16 Dec, a script that writes a frame for a browser extension's background).
    const shown = html.replace(/<(script|style|template|noscript)\b[\s\S]*?<\/\1>/gi, ' ');
    // "Crumb &amp; Co" reported as the title read like a fault in the page.
    const title = read(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(shown)?.[1] ?? '');
    const visible = /<body[^>]*>([\s\S]*)<\/body>/i.exec(shown)?.[1] ?? shown;
    const elements = (visible.match(/<[a-z][^>]*>/gi) ?? []).length;
    const text = read(visible.replace(/<[^>]+>/g, ' '));
    return { title, text: text.slice(0, 1_200), elements };
}

export const DESKTOP = { width: 1280, height: 800 };
export const PHONE = { width: 390, height: 844 };

/** Where the servers that add the probe answer with the phone frame. */
export const PHONE_PATH = '/__fac_phone';
/** What the check's servers answer after ?ms= real milliseconds: the page's scripts wait on it (PAGE_HELPERS). */
export const WAIT_PATH = '/__fac_wait';

/** Answers a wait request once its time has passed (at most three seconds). */
export function answerWait(url: string, response: { writeHead(status: number, headers: Record<string, string>): unknown; end(): unknown }): void {
    const ms = Math.min(3000, Math.max(0, Number(new URL(url, 'http://x').searchParams.get('ms')) || 0));
    setTimeout(() => {
        response.writeHead(204, { 'cache-control': 'no-store' });
        response.end();
    }, ms);
}

/** The page that holds `target` (a path on the same server) in a phone-sized frame, and carries out what its probe found. */
export function phoneFrame(target: string): string {
    const src = target.startsWith('/') && !target.startsWith('//') ? target : '/';
    return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0}iframe{display:block;width:${PHONE.width}px;height:${PHONE.height}px;border:0}</style></head><body><iframe src="${src.replace(/"/g, '%22')}"></iframe><script>
window.addEventListener('message', (event) => {
  if (!event.data || !event.data.__fac_probe) return;
  const out = document.createElement('script');
  out.type = 'application/json';
  out.id = '${PROBE_ID}';
  out.textContent = JSON.stringify(event.data.__fac_probe).replace(/</g, '\\u003c');
  document.documentElement.appendChild(out);
});
</script></body></html>`;
}

/** The address of the phone frame for a page served by a server that adds the probe. */
export function phoneUrl(url: string): string {
    const page = new URL(url);
    return `${page.origin}${PHONE_PATH}?path=${encodeURIComponent(`${page.pathname}${page.search}`)}`;
}

/**
 * Loads `url` and reports on it; with `phone` (only for a server that adds the
 * probe and answers the phone frame), at a phone's width too, at the same time.
 * Scripts get eight seconds of the page's own time to run (timers included)
 * before the page is read.
 */
export async function checkPage(browser: string, url: string, signal?: AbortSignal, options: { phone?: boolean; budgetMs?: number } = {}): Promise<PageReport> {
    const [desktop, phone] = await Promise.all([
        loadPage(browser, url, DESKTOP, signal, options.budgetMs),
        options.phone ? loadPage(browser, phoneUrl(url), DESKTOP, signal, options.budgetMs).catch(() => undefined) : undefined,
    ]);
    // An error only the phone run hit (a script that breaks on a narrow screen) is still an error.
    // The same finding with other counts ("12 of 40 uses" against "14 of 40") is said once.
    // Unreadable text and a page that scrolls itself are said for the phone only when the desktop did not say them.
    const kind = (error: string) => error.replace(/^On a phone, (\w)/, (_, first: string) => first.toUpperCase()).slice(0, 20);
    const known = (error: string) => desktop.errors.some((seen) => seen === error || seen.slice(0, 40) === error.slice(0, 40) || (error.startsWith('On a phone, ') && kind(seen) === kind(error)));
    const errors = [...desktop.errors, ...(phone?.errors ?? []).filter((error) => !known(error))].slice(0, 12);
    return { ...desktop, errors, phoneLayout: phone?.layout ?? [] };
}

/**
 * A web page as the browser ends up drawing it, for fetch_url: a React or Vue site sends an empty shell that only its
 * scripts fill in. A fresh profile each time, so nothing of the user's own browsing (cookies, sign-ins) goes along.
 */
export async function renderPage(browser: string, url: string, signal?: AbortSignal): Promise<string | undefined> {
    const profile = await fs.mkdtemp(path.join(tmpdir(), 'fac-read-'));
    try {
        return await new Promise<string | undefined>((resolve) => {
            const child = spawn(
                browser,
                ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', `--user-data-dir=${profile}`, `--window-size=${DESKTOP.width},${DESKTOP.height}`, '--virtual-time-budget=6000', '--dump-dom', url],
                { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true },
            );
            let out = '';
            child.stdout.on('data', (chunk: Buffer) => (out = (out + chunk.toString('utf8')).slice(0, 3_000_000)));
            const stop = () => stopBrowser(child);
            const timer = setTimeout(stop, 25_000);
            signal?.addEventListener('abort', stop, { once: true });
            child.on('error', () => {
                clearTimeout(timer);
                resolve(undefined);
            });
            whenBrowserDone(child, () => {
                clearTimeout(timer);
                signal?.removeEventListener('abort', stop);
                resolve(out.trim() ? out : undefined);
            });
        });
    } finally {
        void fs.rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 }).catch(() => undefined);
    }
}

/** fetch_url's browser: the one on this computer, or none (it then reads what the server sends). */
export async function readInBrowser(url: string, signal: AbortSignal): Promise<string | undefined> {
    const browser = await findBrowser();
    return browser ? renderPage(browser, url, signal) : undefined;
}

/** Page time a plain load gets; a script that signs in and uses the app needs more (its waits run in this time). */
const LOAD_BUDGET_MS = 8_000;
export const SCRIPT_BUDGET_MS = 20_000;

async function loadPage(
    browser: string,
    url: string,
    size: { width: number; height: number },
    signal?: AbortSignal,
    budgetMs = LOAD_BUDGET_MS,
): Promise<Omit<PageReport, 'phoneLayout'>> {
    const profile = await fs.mkdtemp(path.join(tmpdir(), 'fac-page-'));
    try {
        let slow = false;
        const { stdout, stderr } = await new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
            const child = spawn(
                browser,
                [
                    '--headless=new',
                    '--disable-gpu',
                    '--no-first-run',
                    '--no-default-browser-check',
                    '--disable-extensions',
                    '--mute-audio',
                    `--user-data-dir=${profile}`,
                    '--enable-logging=stderr',
                    '--v=0',
                    `--window-size=${size.width},${size.height}`,
                    `--virtual-time-budget=${budgetMs}`,
                    '--dump-dom',
                    url,
                ],
                { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true },
            );
            let out = '';
            let err = '';
            child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString('utf8')));
            child.stderr.on('data', (chunk: Buffer) => (err = (err + chunk.toString('utf8')).slice(-400_000)));
            const stop = () => stopBrowser(child);
            const timer = setTimeout(() => {
                slow = true;
                stop();
            }, 40_000);
            signal?.addEventListener('abort', stop, { once: true });
            child.on('error', (error) => {
                clearTimeout(timer);
                reject(error);
            });
            whenBrowserDone(child, () => {
                clearTimeout(timer);
                signal?.removeEventListener('abort', stop);
                resolve({ stdout: out, stderr: err });
            });
        });
        const origin = /^https?:\/\/[^/]+/i.exec(url)?.[0] ?? '';
        const dom = readDom(stdout);
        const consoleOutput = parseConsole(stderr, origin);
        if (!stdout.trim() && !consoleOutput.errors.length) {
            consoleOutput.errors.push(
                slow
                    ? 'The page had not finished loading after 40 seconds, so the browser was stopped. Usually a file from another site (a web font, a CDN script or image) is slow or blocked, or a script never stops: give outside files a fallback and check again.'
                    : 'The page did not load: the browser returned nothing.',
            );
        }
        const { hidden, unreadable, jumped, styles, code, crash, starter, ...probe } = readProbe(stdout);
        // An error screen, content a visitor never sees or cannot read, a page that runs off from its own top, styles
        // that never apply and code printed as text are as broken as an error.
        for (const problem of [crash, styles, code, hidden, unreadable, jumped, starter]) {
            if (problem) {
                consoleOutput.errors.push(problem);
            }
        }
        return { ...consoleOutput, ...dom, ...probe };
    } finally {
        // The browser can hold its profile for a moment after it exits.
        void fs.rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 }).catch(() => undefined);
    }
}

/**
 * What a script's result says when it says nothing: undefined (no return), or {} (a page element or a promise, which
 * turn into {} here). Such a check proves nothing, so it counts as failed: run 9 showed eleven green checks while the
 * model wrote "returned undefined again" nine times.
 */
export function scriptProvedNothing(result: string | undefined): string | undefined {
    if (result === 'undefined') {
        return 'nothing (undefined: the script has no return)';
    }
    if (result === '{}') {
        return 'an empty object (a page element or an unfinished promise turns into {} here)';
    }
    return undefined;
}

/**
 * The report as the agent reads it. With the previous report of the same page, what has not changed since is said in one
 * line: on 21 Nov the same layout notes and 2K characters of page text came back 54 times, and were never acted on.
 * `seen` is how many checks in a row have brought the same notes.
 */
export function describeReport(page: string, report: PageReport, previous?: PageReport, seen = 1): string {
    const notes = (r: PageReport) => JSON.stringify([r.warnings, r.layout, r.phoneLayout, r.quality]);
    const sameNotes = previous !== undefined && notes(previous) === notes(report) && (report.warnings.length + report.layout.length + report.phoneLayout.length + report.quality.length > 0);
    const sameText = previous !== undefined && previous.text === report.text && previous.title === report.title;
    if (sameNotes || sameText) {
        report = { ...report, ...(sameNotes ? { warnings: [], layout: [], phoneLayout: [], quality: [] } : {}), ...(sameText ? { text: '' } : {}) };
    }
    const out = describeFresh(page, report);
    const said: string[] = [];
    if (sameNotes) {
        said.push(
            seen >= 3
                ? `The layout and quality notes are the same as the last ${seen - 1} checks of this page: fix them now, or leave them and say so in your reply. Checking again will not change them.`
                : 'The layout and quality notes are the same as the last check of this page.',
        );
    }
    if (sameText) {
        return `${out.replace(/\nThe page shows no text\.$/, '')}\n${[...said, 'The text on the page is the same as the last check.'].join('\n')}`;
    }
    return said.length ? `${out}\n${said.join('\n')}` : out;
}

function describeFresh(page: string, report: PageReport): string {
    const lines = [report.errors.length ? `Loaded ${page} in a browser: ${report.errors.length} error${report.errors.length === 1 ? '' : 's'}.` : `Loaded ${page} in a browser: no errors.`];
    for (const error of report.errors) {
        lines.push(`- ${error}`);
    }
    // What the script found comes before the notes on the page: a sign-in flow failing for five different reasons
    // read as one repeated mistake when every report began with the same "Quality" notes.
    const scripted = report.scriptError !== undefined || report.scriptResult !== undefined;
    // What the app threw while the script used it, when the script's own error has not already named it.
    const thrown = (report.thrown ?? []).filter((t) => !report.scriptError?.includes(t));
    if (report.scriptError !== undefined) {
        lines.push(`Your script threw: ${report.scriptError}`);
        // Each check is a fresh browser: a script that waits for something an earlier one added never finds it (16 Dec:
        // a student added in one check was searched for in the next, and the agent went reading the code for the bug).
        if (/never appeared/.test(report.scriptError)) {
            lines.push('Each check starts with empty browser storage: what an earlier script added is not there, so add it at the start of this script.');
        }
    }
    if (thrown.length) {
        lines.push(`While your script used the page, the app's own code threw: ${thrown.join(' | ')}. That is a bug in the app, not in the check: fix that code first.`);
    }
    if (report.scriptError === undefined && report.scriptResult !== undefined) {
        const empty = scriptProvedNothing(report.scriptResult);
        lines.push(
            empty
                ? `Your script returned ${empty}, so it proved nothing and this check counts as failed. End the script with return and the values that show what happened, e.g. return { message: document.querySelector('[role=alert]')?.textContent, rows: document.querySelectorAll('tr').length }.`
                : `Your script returned: ${report.scriptResult}`,
        );
    }
    if (report.warnings.length) {
        lines.push('Warnings:', ...report.warnings.map((warning) => `- ${warning}`));
    }
    if (report.layout.length) {
        lines.push(`Layout, at a ${DESKTOP.width}px window:`, ...report.layout.map((item) => `- ${item}`));
    }
    if (report.phoneLayout.length) {
        lines.push(`Layout, on a phone (${PHONE.width}px wide):`, ...report.phoneLayout.map((item) => `- ${item}`));
    }
    // The plain check already said them; a script that uses the app is about the app.
    if (report.quality.length && !scripted) {
        lines.push('Quality (fix when it is your page):', ...report.quality.map((item) => `- ${item}`));
    }
    lines.push(`Title: ${report.title || '(none)'} · ${report.elements} elements in the body.`);
    lines.push(report.text ? `Text on the page: ${report.text}` : 'The page shows no text.');
    return lines.join('\n');
}
