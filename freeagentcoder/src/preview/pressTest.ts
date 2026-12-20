import { BrowserPipe, type BrowserEvent } from './browserPipe';

/**
 * The agentic test: every button and link in an app on this computer is pressed in a real browser, and what happened
 * is recorded. Code does the pressing and judging, so it costs no model tokens; the agent reads a few lines at the end.
 * A press goes through the browser's own input and hit testing, so a control covered by something else is found too.
 */

export type PressOutcome = 'worked' | 'dead' | 'error' | 'covered' | 'needs-input' | 'at-limit';
/** A control that lowers a number: "-", "−1", "Decrease", "Remove one", "Minus". */
const LOWERS = /^(?:[-−–]\s*\d*|decrease\b.*|reduce\b.*|minus\b.*|remove one\b.*|less)$/i;
/** Clears or resets what is chosen: doing nothing is right while nothing is chosen yet (the desk upgrade's "Clear Filters", 8 Dec). */
const CLEARS = /^(?:clear|reset)(?:\s+(?:all|filters?|search|selection|form))?$/i;

export interface PressResult {
    page: string;
    role: string;
    label: string;
    outcome: PressOutcome;
    detail?: string;
}

export interface PressProgress {
    state: 'running' | 'done' | 'stopped';
    /** Controls dealt with, and all those known so far: new pages and open menus can raise the total. */
    done: number;
    total: number;
    now?: string;
    page?: string;
    pages: number;
    problems: { where: string; what: string }[];
}

export interface PressReport {
    results: PressResult[];
    pages: string[];
    /** Not pressed, because a press could do real harm. */
    risky: { page: string; label: string }[];
    /** Not pressed, because they leave the app. */
    leaving: { page: string; label: string }[];
    /** Problems on arriving at a page, before anything was pressed. */
    pageErrors: { page: string; what: string }[];
    /** Why it stopped early, if it did. */
    cut?: string;
    /** Signed in through the app's own form first (as the session's test account), and where that led. */
    signedIn?: { path: string };
}

export interface PressOptions {
    /** A real window, with a pointer the person can watch. */
    watch?: boolean;
    signal?: AbortSignal;
    onProgress?: (progress: PressProgress) => void;
    maxPages?: number;
    maxControls?: number;
    maxMs?: number;
    /**
     * Sign in first, through the app's own form (signInScript, an async function body that returns its stage), so the
     * pages behind sign-in are pressed too, then each of these pages. Run 11's app had 8 presses on 3 public pages and
     * none behind sign-in, where the delete buttons and the side panel are.
     */
    signIn?: { script: string; pages?: string[] };
}

interface Control {
    key: string;
    role: string;
    label: string;
    href?: string;
    download?: boolean;
    target?: string;
}

interface Aim {
    x: number;
    y: number;
    hit: boolean;
    disabled: boolean;
    invalidForm: boolean;
    /** Says it is the one already chosen (a filter or tab that is on). */
    chosen: boolean;
}

/** Words that mean a press could lose or send something real. They are reported as not pressed, never pressed. */
const RISKY = /\b(?:delete|remove|destroy|erase|wipe|clear\s+all|reset|drop|pay|payment|checkout|check\s*out|purchase|buy|order|subscribe|unsubscribe|send|publish|transfer|withdraw|deactivate|close\s+account|cancel\s+(?:account|subscription|plan|order)|log\s*out|sign\s*out)\b/i;

export function looksRisky(label: string): boolean {
    return RISKY.test(label);
}

/** Runs in the page: counts changes, lists what can be pressed, finds one thing to press, and draws the pointer. */
const IN_PAGE = String.raw`(() => {
  if (window.__facTest) return;
  let changes = 0;
  // A button that opens a phone call, WhatsApp or another site through window.open works, though the page stays as it
  // was: counted here, and nothing is really opened. On 28 Nov a tuition app's "Call" and "WhatsApp" buttons
  // (window.open of tel: and wa.me) read as 20 dead buttons, and the agent spent a Continue arguing with the test.
  const opened = [];
  try {
    window.open = function (url) { opened.push(String(url == null ? '' : url)); return null; };
  } catch (e) {}
  // Print opens the browser's print window, which a test browser never shows: counted the same way, and nothing is
  // printed. On 16 Dec a shop's invoice "Print" read as dead on every screen, a fault the agent would have hunted.
  try {
    window.print = function () { opened.push('print'); };
  } catch (e) {}
  // A file made in the page and saved through a link the code clicks ("Export CSV": a blob URL on an <a download>):
  // counted the same way, and not saved. On 8 Dec the desk upgrade's Export CSV read as dead three times over.
  try {
    const click = HTMLAnchorElement.prototype.click;
    const saves = (a) => a.hasAttribute('download') || /^(?:blob|data):/i.test(a.getAttribute('href') || '');
    HTMLAnchorElement.prototype.click = function () { if (saves(this)) { opened.push(this.getAttribute('href') || 'download'); return; } return click.call(this); };
    const send = HTMLAnchorElement.prototype.dispatchEvent;
    HTMLAnchorElement.prototype.dispatchEvent = function (event) { if (event && event.type === 'click' && saves(this)) { opened.push(this.getAttribute('href') || 'download'); return false; } return send.call(this, event); };
  } catch (e) {}
  const ours = (node) => { const el = node && node.nodeType === 1 ? node : node && node.parentElement; return !!(el && el.closest && el.closest('[data-fac-test]')); };
  const watch = () => new MutationObserver((list) => {
    for (const m of list) {
      if (!ours(m.target) && ![...m.addedNodes, ...m.removedNodes].some(ours)) { changes++; return; }
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
  if (document.documentElement) watch(); else document.addEventListener('readystatechange', watch, { once: true });
  // A site with smooth scrolling is still moving when the pointer aims, so the press lands on empty space: a kit-built
  // page's "Our Story" link read as dead, though it works, and the agent spent 515K tokens hunting a bug that was not there.
  // By a sheet of the test's own, never a style on <html>: that attribute, there before React hydrated a server-rendered
  // page, read as "A tree hydrated but some attributes… didn't match" on every page of a Next.js blog, which then chased
  // its own layout for 1.3M tokens (17 Dec).
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('html, body { scroll-behavior: auto !important; }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  } catch (e) {}
  const SELECTOR = 'button, a[href], summary, [role=button], [role=link], [role=tab], [role=menuitem], [role=switch], [role=checkbox], [role=option], input[type=button], input[type=submit], input[type=reset], input[type=image], [onclick]';
  const text = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const labelOf = (el) => text(el.getAttribute('aria-label')) || text(el.innerText) || text(el.value) || text(el.title) || text(el.getAttribute('alt')) || text(el.querySelector && el.querySelector('img[alt]') && el.querySelector('img[alt]').alt) || text(el.querySelector && el.querySelector('svg title') && el.querySelector('svg title').textContent) || text(el.id) || '(no name)';
  const roleOf = (el) => el.getAttribute('role') || (el.tagName === 'A' ? 'link' : el.tagName === 'SUMMARY' ? 'summary' : 'button');
  const seen = (el) => {
    if (ours(el)) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) <= 0.01) return false;
    // A drawer slid off the side of the screen is not there for a person.
    if (r.right <= 0 || r.left >= innerWidth) return false;
    // A closed modal faded out with opacity 0 (opacity is not inherited), made inert or hidden from readers: its
    // buttons are not there either. On 21 Nov "Close dialog", "Keep Booking", "Yes, Cancel" and "Done" read as covered
    // in a closed dialog, and the agent chased four problems that were not there.
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (p.inert || p.getAttribute('aria-hidden') === 'true') return false;
      if (Number(getComputedStyle(p).opacity) <= 0.01) return false;
    }
    return true;
  };
  const all = () => [...document.querySelectorAll(SELECTOR)].filter(seen).filter((el) => !(el.parentElement && el.parentElement.closest(SELECTOR) && el.getAttribute('onclick') !== null && el.tagName !== 'BUTTON'));
  const keyOf = (el) => roleOf(el) + '|' + labelOf(el).slice(0, 80);
  const blank = (el) => el.tagName === 'A' && (el.getAttribute('target') || '').toLowerCase() === '_blank';
  const dot = () => {
    let p = document.querySelector('[data-fac-test=pointer]');
    if (!p && document.body) {
      p = document.createElement('div');
      p.setAttribute('data-fac-test', 'pointer');
      p.style.cssText = 'position:fixed;left:0;top:0;width:22px;height:22px;z-index:2147483647;pointer-events:none;transition:transform .42s cubic-bezier(.3,.8,.3,1);';
      p.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" style="filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))"><path d="M4 2l15 11.5-6.6.9 3.7 7.3-3.2 1.6-3.7-7.4L4 20z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>';
      document.body.appendChild(p);
    }
    return p;
  };
  window.__facTest = {
    changes: () => changes,
    opened: () => opened.length,
    lastOpened: () => opened[opened.length - 1] || '',
    list: () => {
      const out = new Map();
      for (const el of all()) {
        const key = keyOf(el);
        if (!out.has(key)) out.set(key, { key, role: roleOf(el), label: labelOf(el).slice(0, 80), href: el.tagName === 'A' ? el.href : undefined, download: el.hasAttribute('download'), target: blank(el) ? '_blank' : undefined });
      }
      return [...out.values()];
    },
    // The empty fields of the form a button sends, filled with sample values by their kind, as a person trying the app
    // would: the agents wrote browser scripts for this, guessing labels and date formats (28 Nov: about 30 steps of a
    // pet salon build). Only a button that saves (Save, Add, Create, Book, Submit) in a form or a dialog; values go in
    // through the element's own setter and input and change events, so React sees them. Says how many it filled.
    fill: (key) => {
      const el = all().find((candidate) => keyOf(candidate) === key);
      if (!el) return 0;
      // Never a sign-in, join or search form: made-up details there are refused, which would read as a fault.
      if (!/^(save|add|create|book|submit|confirm|update|done|record)\b/i.test(labelOf(el))) return 0;
      const scope = el.form || (el.closest && el.closest('form, [role=dialog], dialog'));
      if (!scope) return 0;
      // Nor a sign-up form whose button starts with a saving word: "Create account" made the account, then found it
      // there and reported a fault (16 Dec, about thirty steps spent on it).
      if (/account|register|sign ?up|log ?in|join/i.test(labelOf(el)) && scope.querySelector('input[type=password]')) return 0;
      const pad = (n) => String(n).padStart(2, '0');
      const now = new Date();
      const day = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
      const nameOf = (input) => ((input.labels && input.labels[0] && input.labels[0].innerText) || input.getAttribute('aria-label') || input.placeholder || input.name || '').toLowerCase();
      const sample = (input) => {
        const kind = (input.type || 'text').toLowerCase();
        const name = nameOf(input);
        if (kind === 'email' || /e-?mail/.test(name)) return 'test@example.com';
        if (kind === 'tel' || /phone|mobile|whatsapp/.test(name)) return '9876543210';
        if (kind === 'number' || kind === 'range') return String(Math.max(Number(input.min) || 0, 1));
        if (kind === 'date') return day;
        if (kind === 'time') return '10:00';
        if (kind === 'month') return day.slice(0, 7);
        if (kind === 'datetime-local') return day + 'T10:00';
        if (kind === 'url' || /website|url|link/.test(name)) return 'https://example.com';
        if (kind === 'password') return 'Test-pass-123';
        if (kind === 'color') return '#336699';
        if (/price|amount|fee|cost|rate|qty|quantity/.test(name)) return '100';
        if (/name/.test(name)) return 'Test Name';
        return 'Test ' + (name.split(/\s+/)[0] || 'entry');
      };
      let filled = 0;
      for (const input of scope.querySelectorAll('input, select, textarea')) {
        if (input.disabled || input.readOnly || !seen(input) || input.value) continue;
        const kind = (input.type || '').toLowerCase();
        if (['hidden', 'checkbox', 'radio', 'file', 'submit', 'button', 'reset', 'image', 'search'].includes(kind)) continue;
        let value;
        if (input.tagName === 'SELECT') {
          const option = [...input.options].find((o) => o.value && !o.disabled);
          if (!option) continue;
          value = option.value;
        } else {
          value = sample(input);
        }
        const proto = input.tagName === 'SELECT' ? HTMLSelectElement.prototype : input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value');
        if (setter && setter.set) setter.set.call(input, value); else input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        filled++;
      }
      return filled;
    },
    aim: (key) => {
      const el = all().find((candidate) => keyOf(candidate) === key);
      if (!el) return null;
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const at = document.elementFromPoint(x, y);
      const hit = !!at && (at === el || el.contains(at) || at.contains(el));
      const form = el.form || (el.closest && el.closest('form'));
      const submits = el.tagName === 'BUTTON' ? (el.getAttribute('type') || 'submit') === 'submit' : el.type === 'submit';
      return { x, y, hit, disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true', chosen: el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-checked') === 'true' || !!(el.getAttribute('aria-current') && el.getAttribute('aria-current') !== 'false'), invalidForm: !!(form && submits && form.checkValidity && !form.checkValidity()) };
    },
    // One of two to six buttons side by side that looks different from it: perhaps a tab group with no aria marks, where
    // the one already chosen does nothing when pressed (20 Dec: 7books' "Log in" beside "Register").
    twin: (key) => {
      const el = all().find((candidate) => keyOf(candidate) === key);
      if (!el || !el.parentElement) return null;
      const group = [...el.parentElement.children].filter((c) => c.tagName === el.tagName && c.matches(SELECTOR) && seen(c));
      if (group.length < 2 || group.length > 6 || !group.includes(el)) return null;
      const look = (c) => { const s = getComputedStyle(c); return [s.backgroundColor, s.color, s.fontWeight, s.boxShadow, s.borderColor].join('|'); };
      const mine = look(el);
      const other = group.find((c) => c !== el && look(c) !== mine);
      return other ? keyOf(other) : null;
    },
    pointer: (x, y, pressed) => {
      const p = dot();
      if (!p) return;
      p.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + (pressed ? 0.8 : 1) + ')';
      if (pressed) {
        const ring = document.createElement('div');
        ring.setAttribute('data-fac-test', 'ring');
        ring.style.cssText = 'position:fixed;left:' + (x - 16) + 'px;top:' + (y - 16) + 'px;width:32px;height:32px;border:2px solid #7c5cff;border-radius:50%;z-index:2147483646;pointer-events:none;transition:all .5s ease-out;';
        document.body.appendChild(ring);
        requestAnimationFrame(() => { ring.style.transform = 'scale(1.8)'; ring.style.opacity = '0'; });
        setTimeout(() => ring.remove(), 600);
      }
    },
    banner: (line) => {
      let b = document.querySelector('[data-fac-test=banner]');
      if (!b && document.body) {
        b = document.createElement('div');
        b.setAttribute('data-fac-test', 'banner');
        b.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483647;pointer-events:none;padding:8px 16px;border-radius:999px;background:#17151f;color:#fff;font:600 13px system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.35);white-space:nowrap;';
        document.body.appendChild(b);
      }
      if (b) b.textContent = line;
    },
  };
})()`;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A short name for a page: its path. */
export function pageName(url: string): string {
    try {
        const u = new URL(url);
        return `${u.pathname}${u.search}` || '/';
    } catch {
        return url;
    }
}

/** The page's identity for not visiting it twice: its address without what is after the #. */
/** A link's address is the page given, with no #place (a place on the page is judged by whether it exists). */
function pointsHere(href: string | undefined, page: string): boolean {
    return !!href && !href.includes('#') && /^https?:/i.test(href) && pageKey(href) === pageKey(page);
}

function pageKey(url: string): string {
    try {
        const u = new URL(url);
        return `${u.origin}${u.pathname}${u.search}`;
    } catch {
        return url;
    }
}

const sameOrigin = (a: string, b: string) => {
    try {
        return new URL(a).origin === new URL(b).origin;
    } catch {
        return false;
    }
};

/** What was seen happening in the browser, kept apart for each press. */
class Watcher {
    requests = 0;
    inFlight = new Set<string>();
    navigated = false;
    dialog = false;
    popup = false;
    errors: string[] = [];

    reset(): void {
        this.requests = 0;
        this.navigated = false;
        this.dialog = false;
        this.popup = false;
        this.errors = [];
    }

    take(event: BrowserEvent, mainFrame: () => string | undefined): void {
        const p = event.params as Record<string, any>;
        switch (event.method) {
            case 'Network.requestWillBeSent':
                if (!/favicon/i.test(p.request?.url ?? '')) {
                    this.requests++;
                    this.inFlight.add(p.requestId);
                }
                break;
            case 'Network.loadingFinished':
                this.inFlight.delete(p.requestId);
                break;
            case 'Network.loadingFailed':
                this.inFlight.delete(p.requestId);
                if (!p.canceled && !/ERR_ABORTED/.test(p.errorText ?? '')) {
                    this.errors.push(`a request failed: ${p.errorText}`);
                }
                break;
            case 'Network.responseReceived':
                if (p.response?.status >= 400 && ['XHR', 'Fetch', 'Document'].includes(p.type) && !/favicon/i.test(p.response?.url ?? '')) {
                    this.errors.push(`${pageName(p.response.url)} answered ${p.response.status}`);
                }
                break;
            case 'Runtime.exceptionThrown': {
                const d = p.exceptionDetails ?? {};
                const where = d.url ? ` (${pageName(d.url)}:${(d.lineNumber ?? 0) + 1})` : '';
                this.errors.push(`${d.exception?.description?.split('\n')[0] ?? d.text ?? 'an error'}${where}`);
                break;
            }
            case 'Runtime.consoleAPICalled':
                if (p.type === 'error') {
                    const text = (p.args ?? []).map((a: any) => a.value ?? a.description ?? '').join(' ').slice(0, 200);
                    if (text) {
                        this.errors.push(`console error: ${text}`);
                    }
                }
                break;
            case 'Page.frameNavigated':
                if (p.frame?.id === mainFrame()) {
                    this.navigated = true;
                }
                break;
            case 'Page.navigatedWithinDocument':
                this.navigated = true;
                break;
            case 'Page.javascriptDialogOpening':
                this.dialog = true;
                break;
        }
    }
}

/** Presses everything it can reach, starting at this address. Only for an app on this computer. */
export async function pressEverything(browserPath: string, startUrl: string, options: PressOptions = {}): Promise<PressReport> {
    const maxPages = options.maxPages ?? (options.signIn ? 10 : 8);
    const maxControls = options.maxControls ?? 60;
    const deadline = Date.now() + (options.maxMs ?? 150_000);
    const report: PressReport = { results: [], pages: [], risky: [], leaving: [], pageErrors: [] };
    const problems: PressProgress['problems'] = [];
    const browser = await BrowserPipe.open(browserPath, { visible: options.watch });
    const stopOnAbort = () => void browser.close();
    options.signal?.addEventListener('abort', stopOnAbort, { once: true });

    let known = 0;
    let done = 0;
    const tell = (state: PressProgress['state'], now?: string, page?: string) => options.onProgress?.({ state, done, total: Math.max(known, done), now, page, pages: report.pages.length, problems: [...problems] });

    try {
        const { targetInfos } = await browser.send<{ targetInfos: { targetId: string; type: string }[] }>('Target.getTargets');
        let targetId = targetInfos.find((t) => t.type === 'page')?.targetId;
        if (!targetId) {
            targetId = (await browser.send<{ targetId: string }>('Target.createTarget', { url: 'about:blank' })).targetId;
        }
        const { sessionId } = await browser.send<{ sessionId: string }>('Target.attachToTarget', { targetId, flatten: true });
        const send = <T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}, timeoutMs?: number) => browser.send<T>(method, params, sessionId, timeoutMs);
        const seenWatcher = new Watcher();
        let frameId: string | undefined;
        let loaded: (() => void) | undefined;
        browser.on((event) => {
            if (event.method === 'Target.targetCreated') {
                const info = (event.params as any).targetInfo;
                if (info?.type === 'page' && info.targetId !== targetId) {
                    seenWatcher.popup = true;
                    void browser.send('Target.closeTarget', { targetId: info.targetId }).catch(() => undefined);
                }
                return;
            }
            if (event.sessionId !== sessionId) {
                return;
            }
            seenWatcher.take(event, () => frameId);
            if (event.method === 'Page.loadEventFired') {
                loaded?.();
            }
            if (event.method === 'Page.javascriptDialogOpening') {
                void send('Page.handleJavaScriptDialog', { accept: false }).catch(() => undefined);
            }
            if (event.method === 'Target.detachedFromTarget') {
                void browser.close();
            }
        });
        await browser.send('Target.setDiscoverTargets', { discover: true });
        for (const domain of ['Page', 'Runtime', 'Network', 'Log']) {
            await send(`${domain}.enable`);
        }
        await send('Page.addScriptToEvaluateOnNewDocument', { source: IN_PAGE });
        frameId = (await send<{ frameTree: { frame: { id: string } } }>('Page.getFrameTree')).frameTree.frame.id;

        const evaluate = async <T>(expression: string): Promise<T> => {
            const out = await send<{ result?: { value?: T }; exceptionDetails?: unknown }>('Runtime.evaluate', { expression, returnByValue: true });
            return out.result?.value as T;
        };
        const settle = async (least: number, most: number) => {
            const start = Date.now();
            await wait(least);
            while (seenWatcher.inFlight.size > 0 && Date.now() - start < most) {
                await wait(60);
            }
            await wait(60);
        };
        const open = async (url: string) => {
            seenWatcher.inFlight.clear();
            const arrived = new Promise<void>((resolve) => {
                loaded = resolve;
                setTimeout(resolve, 12_000);
            });
            await send('Page.navigate', { url });
            await arrived;
            await settle(250, 2500);
            await evaluate(IN_PAGE);
        };

        const queue: string[] = [startUrl];
        if (options.signIn) {
            // The browser keeps the session (a cookie, or the app's own storage) for every page opened after this.
            const script = options.signIn.script;
            const signInHere = async () => {
                try {
                    const out = await send<{ result?: { value?: { stage?: string; path?: string } } }>(
                        'Runtime.evaluate',
                        { expression: `(async () => {\n${script}\n})()`, awaitPromise: true, returnByValue: true },
                        20_000,
                    );
                    return out.result?.value;
                } catch {
                    return undefined;
                }
            };
            try {
                await open(startUrl);
                let result = await signInHere();
                // A plain link to the sign-in page loads a new page, which ends the script on the old one: once more there.
                if (!result) {
                    await settle(400, 4000);
                    await evaluate(IN_PAGE).catch(() => undefined);
                    result = await signInHere();
                }
                if (result?.stage === 'signed-in') {
                    const origin = new URL(startUrl).origin;
                    const where = result.path || '/';
                    report.signedIn = { path: where };
                    // A sign-in or sign-up page is for people signed out: pressed signed in, its links lead back to the
                    // signed-in app or to itself, and read as doing nothing (16 Dec: three such "problems" on a chatbot).
                    const forSignedOut = /\/(?:log[-_]?in|sign[-_]?(?:in|up)|register|auth)\b/i.test(new URL(startUrl).pathname);
                    queue.splice(0, queue.length, ...[where, ...(options.signIn.pages ?? [])].map((p) => origin + p), ...(forSignedOut ? [] : [startUrl]));
                }
            } catch {
                // Not signed in: the public pages are pressed as before.
            }
        }
        const visited = new Set<string>();
        const pressed = new Set<string>();
        let cut: string | undefined;

        while (queue.length && !cut) {
            const url = queue.shift()!;
            if (visited.has(pageKey(url))) {
                continue;
            }
            if (visited.size >= maxPages) {
                cut = `stopped after ${maxPages} pages`;
                break;
            }
            visited.add(pageKey(url));
            const page = pageName(url);
            seenWatcher.reset();
            await open(url);
            report.pages.push(page);
            for (const error of new Set(seenWatcher.errors)) {
                report.pageErrors.push({ page, what: error });
                problems.push({ where: page, what: error });
            }

            const pending: Control[] = [];
            /** The names of the links on this page that point to this same page (no #place). */
            const linksHere = new Set<string>();
            const addControls = async (first: boolean) => {
                const list = (await evaluate<Control[]>('window.__facTest ? window.__facTest.list() : []')) ?? [];
                const fresh: Control[] = [];
                for (const control of list) {
                    if (pointsHere(control.href, url)) {
                        linksHere.add(control.label);
                    }
                    if (pressed.has(control.key) || pending.some((p) => p.key === control.key)) {
                        continue;
                    }
                    if (looksRisky(control.label)) {
                        pressed.add(control.key);
                        report.risky.push({ page, label: control.label });
                        continue;
                    }
                    if (control.href && !/^https?:/i.test(control.href)) {
                        if (!/^javascript:/i.test(control.href)) {
                            pressed.add(control.key);
                            report.leaving.push({ page, label: control.label });
                            continue;
                        }
                    }
                    if (control.download || (control.href && /^https?:/i.test(control.href) && !sameOrigin(control.href, startUrl))) {
                        pressed.add(control.key);
                        report.leaving.push({ page, label: control.label });
                        continue;
                    }
                    fresh.push(control);
                    known++;
                }
                // What a press has just opened comes next, while it is still open.
                if (first) {
                    pending.push(...fresh);
                } else {
                    pending.unshift(...fresh);
                }
            };
            await addControls(true);
            tell('running', undefined, page);

            /**
             * A button that did nothing, beside one in its small group that looks different: that one is pressed, then it
             * again. Doing something then, it was the one already chosen (20 Dec: 7books' "Log in" tab, chosen with no aria
             * mark, read as dead, and the agent chased it for 15 steps).
             */
            const chosenInGroup = async (key: string): Promise<boolean> => {
                const twin = await evaluate<string | null>(`window.__facTest.twin(${JSON.stringify(key)})`).catch(() => null);
                if (!twin || looksRisky(twin.slice(twin.indexOf('|') + 1))) {
                    return false;
                }
                const press = async (target: string) => {
                    const at = await evaluate<Aim | null>(`window.__facTest.aim(${JSON.stringify(target)})`).catch(() => null);
                    if (!at?.hit || at.disabled) {
                        return false;
                    }
                    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', clickCount: 1 });
                    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'left', clickCount: 1 });
                    await settle(320, 2500);
                    return true;
                };
                const before = await evaluate<string>('location.href').catch(() => '');
                if (!(await press(twin))) {
                    return false;
                }
                if ((await evaluate<string>('location.href').catch(() => '')) !== before) {
                    await open(url);
                    return false;
                }
                const changes = await evaluate<number>('window.__facTest.changes()').catch(() => 0);
                seenWatcher.reset();
                if (!(await press(key))) {
                    return false;
                }
                const after = await evaluate<number>('window.__facTest ? window.__facTest.changes() : 0').catch(() => changes);
                return seenWatcher.errors.length === 0 && (after !== changes || seenWatcher.requests > 0);
            };

            let fresh = true;
            while (pending.length) {
                if (options.signal?.aborted || browser.isClosed) {
                    cut = 'stopped';
                    break;
                }
                if (Date.now() > deadline) {
                    cut = 'stopped at the time limit';
                    break;
                }
                if (report.results.length >= maxControls) {
                    cut = `stopped after ${maxControls} presses`;
                    break;
                }
                const control = pending.shift()!;
                pressed.add(control.key);
                const name = `${control.role} "${control.label}"`;
                tell('running', control.label, page);

                const aimAt = `window.__facTest ? window.__facTest.aim(${JSON.stringify(control.key)}) : null`;
                let aim = await evaluate<Aim | null>(aimAt);
                // Covered or gone, perhaps by what the last press opened: a clean start of the page decides.
                if ((!aim || !aim.hit) && !fresh) {
                    await open(url);
                    fresh = true;
                    aim = await evaluate<Aim | null>(aimAt);
                }
                if (!aim) {
                    // It was only there while something was open.
                    known = Math.max(0, known - 1);
                    tell('running', undefined, page);
                    continue;
                }
                const record = (outcome: PressOutcome, detail?: string) => {
                    report.results.push({ page, role: control.role, label: control.label, outcome, detail });
                    done++;
                    if (outcome === 'dead' || outcome === 'error' || outcome === 'covered') {
                        problems.push({ where: `${page} · ${control.label}`, what: detail ?? outcome });
                    }
                    tell('running', undefined, page);
                };
                if (aim.disabled) {
                    known = Math.max(0, known - 1);
                    continue;
                }
                if (!aim.hit) {
                    record('covered', `something sits on top of ${name}, so a person cannot press it`);
                    continue;
                }
                // A button that saves a form: its empty fields filled with sample values first, then pressed as a person would.
                const filled = await evaluate<number>(`window.__facTest.fill(${JSON.stringify(control.key)})`).catch(() => 0);
                if (filled) {
                    await settle(200, 1200);
                    aim = (await evaluate<Aim | null>(aimAt)) ?? aim;
                }
                if (aim.invalidForm) {
                    record('needs-input', filled ? `a form that still needs filling in after ${filled} field${filled === 1 ? ' was' : 's were'} filled with sample values` : 'a form that needs filling in first');
                    continue;
                }

                if (options.watch) {
                    await evaluate(`window.__facTest.banner(${JSON.stringify(`FreeAgentCoder is testing · ${done + 1} of ${Math.max(known, done + 1)} · ${control.label.slice(0, 40)}`)})`);
                    await evaluate(`window.__facTest.pointer(${aim.x}, ${aim.y}, false)`);
                    await wait(450);
                }
                await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: aim.x, y: aim.y });
                await wait(70);
                const urlBefore = await evaluate<string>('location.href');
                const scrollBefore = await evaluate<number>('scrollY');
                const changesBefore = await evaluate<number>('window.__facTest.changes()');
                const openedBefore = await evaluate<number>('window.__facTest.opened ? window.__facTest.opened() : 0').catch(() => 0);
                seenWatcher.reset();
                if (options.watch) {
                    await evaluate(`window.__facTest.pointer(${aim.x}, ${aim.y}, true)`);
                }
                await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: aim.x, y: aim.y, button: 'left', clickCount: 1 });
                await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: aim.x, y: aim.y, button: 'left', clickCount: 1 });
                await settle(options.watch ? 500 : 320, 2500);
                fresh = false;

                const urlAfter = await evaluate<string>('location.href').catch(() => urlBefore);
                const changesAfter = await evaluate<number>('window.__facTest ? window.__facTest.changes() : 0').catch(() => changesBefore);
                const scrollAfter = await evaluate<number>('scrollY').catch(() => scrollBefore);
                const openedAfter = await evaluate<number>('window.__facTest && window.__facTest.opened ? window.__facTest.opened() : 0').catch(() => openedBefore);
                const moved = pageKey(urlAfter) !== pageKey(urlBefore);
                const did = moved || urlAfter !== urlBefore || seenWatcher.navigated || seenWatcher.popup || seenWatcher.dialog || seenWatcher.requests > 0 || changesAfter !== changesBefore || scrollAfter !== scrollBefore || openedAfter > openedBefore;
                const errors = [...new Set(seenWatcher.errors)];
                // A link to a place on this page: whether that place exists settles it. Already being there is not a fault.
                const place = control.href ? /^[^#]*#([\w-]+)$/.exec(control.href)?.[1] : undefined;
                const placeThere = place !== undefined && pageKey(control.href!) === pageKey(urlBefore) ? await evaluate<boolean>(`!!(document.getElementById(${JSON.stringify(place)}) || document.getElementsByName(${JSON.stringify(place)}).length)`).catch(() => undefined) : undefined;
                // Only the address changed, to a place that is not there. A router or script acting on it changes the page too.
                const nowhere = placeThere === false && changesAfter === changesBefore && seenWatcher.requests === 0 && !seenWatcher.popup && !seenWatcher.dialog;
                // A link to the page it is on. The app's name or "Home" pressed there is being there already, not a
                // fault: on 22 Nov the name in the header was reported as doing nothing on "/". Three or more names all
                // pointing here have lost their own addresses (nav items written with "href" where Layout reads "to"
                // all pointed back to "/").
                const toHere = pointsHere(control.href, urlBefore);
                if (errors.length) {
                    record('error', errors[0]);
                } else if (nowhere) {
                    record('dead', `it points to #${place}, and nothing on this page has that id`);
                } else if (did || placeThere === true || (toHere && linksHere.size < 3)) {
                    record('worked');
                } else if (toHere) {
                    const others = [...linksHere].filter((label) => label !== control.label).slice(0, 3).map((label) => `"${label}"`);
                    record('dead', `it links to the page it is on, as ${others.join(', ')} ${others.length > 1 ? 'do' : 'does'}, so it opens nothing: their own addresses are missing (look at how the links are made, e.g. the nav items' keys)`);
                } else if (aim.chosen) {
                    record('at-limit', 'it is already the one chosen, so pressing it again changes nothing');
                } else if (LOWERS.test(control.label.trim())) {
                    // A minus that does nothing is right at the lowest number (stock at 0, one item left): the desk upgrade
                    // (28 Nov) was told its "-1" was dead four times and kept changing a button that worked.
                    record('at-limit', 'it lowers a number and did nothing, which is right when the number is already at its lowest');
                } else if (CLEARS.test(control.label.trim())) {
                    record('at-limit', 'it clears or resets and did nothing, which is right while nothing is chosen yet');
                } else if (await chosenInGroup(control.key)) {
                    record('at-limit', 'it is the one already chosen in its group: after another one was pressed, pressing it worked');
                } else {
                    record('dead', 'pressing it did nothing: the page did not change and no request was sent');
                }
                if (moved) {
                    if (sameOrigin(urlAfter, startUrl) && !visited.has(pageKey(urlAfter))) {
                        queue.push(urlAfter);
                    }
                    await open(url);
                    fresh = true;
                } else if (did) {
                    await addControls(false);
                }
            }
            if (report.results.length >= maxControls && pending.length) {
                cut ??= `stopped after ${maxControls} presses`;
            }
        }
        report.cut = cut;
        tell(cut === 'stopped' ? 'stopped' : 'done');
        return report;
    } catch (error) {
        if (options.signal?.aborted || browser.isClosed) {
            report.cut = 'stopped';
            tell('stopped');
            return report;
        }
        throw error;
    } finally {
        options.signal?.removeEventListener('abort', stopOnAbort);
        await browser.close();
    }
}

export function pressProblems(report: PressReport): PressResult[] {
    return report.results.filter((r) => r.outcome === 'dead' || r.outcome === 'error' || r.outcome === 'covered');
}

/** The test as the agent reads it: the problems, and what was left out and why. */
export function describePressReport(report: PressReport): string {
    const problems = pressProblems(report);
    const lines = [
        `Pressed ${report.results.length} button${report.results.length === 1 ? '' : 's'} and link${report.results.length === 1 ? '' : 's'} on ${report.pages.length} page${report.pages.length === 1 ? '' : 's'} (${report.pages.join(', ') || 'none'})${report.signedIn ? ', signed in as the test account first' : ''}: ${problems.length + report.pageErrors.length ? `${problems.length + report.pageErrors.length} problem${problems.length + report.pageErrors.length === 1 ? '' : 's'}` : 'no problems'}.`,
    ];
    for (const p of report.pageErrors.slice(0, 10)) {
        lines.push(`- ${p.page}, on loading: ${p.what}`);
    }
    for (const p of problems.slice(0, 20)) {
        lines.push(`- ${p.page}, ${p.role} "${p.label}": ${p.detail}`);
    }
    const inputs = report.results.filter((r) => r.outcome === 'needs-input');
    if (inputs.length) {
        lines.push(`Not judged, as they need a form filled in first (use check_page with a script for these): ${names(inputs.map((r) => r.label))}.`);
    }
    const lowest = report.results.filter((r) => r.outcome === 'at-limit');
    if (lowest.length) {
        lines.push(`Not counted as problems: ${names(lowest.map((r) => `${r.label} on ${r.page}`))} lowered or cleared nothing, as is right when the number is already at its lowest or nothing is chosen yet. Only if it should still have changed something there, look at that button's code.`);
    }
    if (report.risky.length) {
        lines.push(`Not pressed, as a press could do real harm: ${names(report.risky.map((r) => r.label))}.`);
    }
    if (report.leaving.length) {
        lines.push(`Not pressed, as they leave the app: ${names(report.leaving.map((r) => r.label))}.`);
    }
    if (report.cut) {
        lines.push(`The test ${report.cut}, so some were not reached.`);
    }
    return lines.join('\n');
}

function names(list: string[]): string {
    const unique = [...new Set(list)];
    return `${unique.slice(0, 8).join(', ')}${unique.length > 8 ? ` and ${unique.length - 8} more` : ''}`;
}
