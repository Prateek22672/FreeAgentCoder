'use strict';

/**
 * Forms in any window through Windows UI Automation (uia.ps1): the person's own Chrome or Edge, where outside tools are
 * no longer let in through a debugging port (Chrome 136+), and desktop apps. The nodes the helper reads are turned into
 * the same field descriptors page.js makes, so fields.js, fill.js and learn.js work the same for both.
 *
 * What UI Automation cannot do, said plainly: it sees a box's label but not its HTML name or autocomplete hint, cannot
 * attach files (Fyx copies the file's path so the person pastes it into the upload window), and some custom dropdowns
 * built from plain page elements do not answer it.
 */

const path = require('path');
const { spawn } = require('child_process');

// Installed, the code sits inside app.asar, which PowerShell cannot read: the script is unpacked beside it.
const SCRIPT = path.join(__dirname, 'uia.ps1').replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked');
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/**
 * An AI chat page (ChatGPT, Claude, Gemini, Copilot...) says so in its own small print under the box, whatever its tab is called
 * (a ChatGPT tab is named after the conversation, so the title cannot tell). 12 Dec 2026, the owner: Fyx "is trying to fill the form
 * in ChatGPT" and said "Nothing here Fyx knows yet", because a chat box and its buttons were read as a form.
 */
const CHAT_PRINT = /\b(can|may) make mistakes\b|\bcheck important info\b|\bdouble-check (its |the )?(responses|answers)\b/i;

/** The "New chat" link every AI chat keeps at the top of its sidebar: read early in a page, so a long conversation does not hide it. */
const NEW_CHAT = /^new chat$/i;

/** Whether the window's page is an AI chat: one short line of small print is enough, a long paragraph about AI is not. */
function isChatPage(nodes) {
    return nodes.some((n) => {
        const name = clean(n.name);
        return (n.ct === 'Text' && name.length <= 120 && CHAT_PRINT.test(name)) || ((n.ct === 'Hyperlink' || n.ct === 'Text') && NEW_CHAT.test(name));
    });
}

/**
 * Field descriptors from the helper's flat node list (reading order, each with its parent's index).
 * @returns {{ fields: object[], members: Map<string, {id: string, name: string}[]>, chat: boolean }}
 */
function toFields(nodes) {
    const fields = [];
    const members = new Map();
    const groups = new Map();
    const docRect = (nodes.find((n) => n.ct === 'Document') || nodes[0] || { r: [0, 0, 0, 0] }).r;
    let section = '';
    let lastText = '';
    let lastTextAt = -1;
    const isInside = (n, ct) => {
        for (let p = n.p; p >= 0; p = nodes[p].p) {
            if (ct.includes(nodes[p].ct)) {
                return nodes[p];
            }
        }
        return undefined;
    };
    // A fieldset's legend or a named group ("Referee 1", "Emergency contact"): whose boxes these are.
    const groupName = (n) => {
        for (let p = n.p; p >= 0; p = nodes[p].p) {
            if (nodes[p].ct === 'Group' && !/heading/i.test(nodes[p].lct) && clean(nodes[p].name) && clean(nodes[p].name).length <= 80) {
                return clean(nodes[p].name);
            }
        }
        return '';
    };
    // A floating label sits on top of its own box: that text is its label, not the one read before it (Flipkart).
    const texts = nodes.filter((m) => m.ct === 'Text' && clean(m.name));
    const labelOn = (n) => {
        const [x, y, w, h] = n.r;
        const on = texts.find((m) => {
            const cx = m.r[0] + m.r[2] / 2;
            const cy = m.r[1] + m.r[3] / 2;
            return cx > x && cx < x + w && cy > y && cy < y + h;
        });
        return on ? clean(on.name) : '';
    };
    // A browser's own boxes (the address bar) are not the form: where there is a web page, only what is in it counts.
    const inPage = (n) => {
        for (let p = n.p; p >= 0; p = nodes[p].p) {
            if (nodes[p].ct === 'Document') {
                return true;
            }
        }
        return false;
    };
    const browserBar = nodes.some((m) => /^address and search bar$/i.test(clean(m.name)));
    const hasPage = browserBar || nodes.some((m) => ['Edit', 'ComboBox', 'CheckBox', 'RadioButton', 'Spinner'].includes(m.ct) && inPage(m));
    const visible = (n) => n.r[2] > 1 && n.r[3] > 1 && n.r[0] + n.r[2] > docRect[0] - 400;

    for (const n of nodes) {
        if (n.ct === 'Text' || n.ct === 'HeaderItem' || n.ct === 'Header') {
            // Text inside a control (an option, a button's caption) is not a label for what follows.
            if (isInside(n, ['ComboBox', 'List', 'Edit', 'CheckBox', 'RadioButton'])) {
                continue;
            }
            const t = clean(n.name);
            if (!t) {
                continue;
            }
            if (/heading/i.test(n.lct) && t.length <= 80) {
                section = t;
            }
            lastText = t;
            lastTextAt = n.i;
            continue;
        }
        if (n.ct === 'Group' && n.name && clean(n.name).length <= 80 && !/heading/i.test(n.lct)) {
            // A fieldset's legend or a radiogroup's name.
            continue;
        }
        if (!['Edit', 'ComboBox', 'CheckBox', 'RadioButton', 'Spinner'].includes(n.ct)) {
            continue;
        }
        if (hasPage && !inPage(n)) {
            continue;
        }
        if (n.ct === 'Edit' && isInside(n, ['ComboBox'])) {
            // The typing part of an editable dropdown: the dropdown itself is the field.
            continue;
        }
        if (n.ct === 'Spinner') {
            // Chrome draws a date box as day, month and year parts inside it: one date field, filled part by part.
            const holder = isInside(n, ['Edit', 'Group']);
            const field = holder && fields.find((f) => f.id === holder.id);
            const part = /\bday\b|\bdd\b/i.test(n.name) ? 'd' : /\bmonth\b|\bmm\b/i.test(n.name) ? 'm' : /\byear\b|\byyyy\b/i.test(n.name) ? 'y' : '';
            if (field && part) {
                field.type = 'date';
                field.parts = [...(field.parts || []), { id: n.id, part }];
                continue;
            }
        }
        const name = clean(n.name);
        const help = clean(n.help);
        const on = n.ct === 'Edit' && !name ? labelOn(n) : '';
        const nearby = on || (lastTextAt >= 0 && n.i - lastTextAt <= 6 ? lastText : '');
        const placeholder = help && help !== name ? help : '';
        const base = {
            idAttr: n.aid || '',
            name: '',
            autocomplete: '',
            label: name || nearby,
            aria: '',
            placeholder,
            title: '',
            nearby: name ? nearby : '',
            section: groupName(n) || (section !== name ? section : ''),
            required: !!n.req,
            disabled: !n.en,
            readonly: !!n.ro,
            visible: visible(n),
        };
        if (n.ct === 'RadioButton') {
            const parent = n.p >= 0 ? nodes[n.p] : undefined;
            const key = parent ? parent.id : 'loose';
            let g = groups.get(key);
            if (!g) {
                const question = parent && parent.ct === 'Group' && clean(parent.name) ? clean(parent.name) : nearby;
                g = { id: `g:${key}`, tag: 'input', type: 'radio', ...base, label: question, nearby: '', options: [], value: '', checked: false };
                groups.set(key, g);
                members.set(g.id, []);
                fields.push(g);
            }
            g.options.push({ value: name, text: name });
            members.get(g.id).push({ id: n.id, name });
            if (n.sel) {
                g.value = name;
                g.checked = true;
            }
            g.visible = g.visible || base.visible;
            continue;
        }
        if (n.ct === 'CheckBox') {
            fields.push({ id: n.id, tag: 'input', type: 'checkbox', ...base, label: name || nearby, checked: n.tog === 1 });
            continue;
        }
        if (n.ct === 'ComboBox') {
            const options = nodes.filter((m) => m.ct === 'ListItem' && isInside(m, ['ComboBox']) === n).map((m) => ({ value: clean(m.name), text: clean(m.name) }));
            // "--Select--" showing in a closed dropdown is no answer.
            const shownValue = /^[-\s]*(select|choose|please|pick|--)/i.test(clean(n.val)) ? '' : clean(n.val);
            if (options.length) {
                fields.push({ id: n.id, tag: 'select', type: 'select', ...base, options, value: shownValue });
            } else {
                fields.push({ id: n.id, tag: 'input', type: 'combobox', ...base, value: shownValue });
            }
            continue;
        }
        const type = n.pw ? 'password' : n.ct === 'Spinner' ? 'number' : 'text';
        fields.push({ id: n.id, tag: 'input', type, ...base, value: n.val || '' });
    }
    return { fields, members, chat: isChatPage(nodes) };
}

/**
 * The plan's fills in the helper's terms: a radio choice becomes a click on that one radio, a date its three parts, a
 * dropdown whose choices Chrome keeps hidden until it opens a choice by its words.
 * @param {object[]} planFills fill.js plan.fills
 * @param {Map} members radio group members from toFields
 * @param {object[]} [fields] the fields from toFields (for date parts and dropdowns)
 */
function toHandFills(planFills, members, fields = []) {
    const out = [];
    const skipped = [];
    const byId = new Map(fields.map((f) => [f.id, f]));
    for (const f of planFills) {
        if (f.file) {
            skipped.push({ id: f.id, file: f.file, note: 'upload it yourself; the path is ready to paste' });
            continue;
        }
        const field = byId.get(f.id);
        if (field && field.type === 'date' && field.parts) {
            const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(f.value || ''));
            if (!m) {
                skipped.push({ id: f.id, note: 'not a date' });
                continue;
            }
            // Chrome's date box takes no date through UI Automation, whole or part by part (measured 9 Dec on Chromium
            // 140: SetValue and RangeValue both leave it empty). The person types it; Fyx shows it ready.
            const shown = field.parts.map((p) => (p.part === 'y' ? m[1] : p.part === 'm' ? m[2] : m[3])).join('/');
            skipped.push({ id: f.id, type: shown, note: `type ${shown} in "${field.label}"` });
            continue;
        }
        if (field && field.type === 'combobox' && f.value !== undefined && !f.option) {
            out.push({ id: f.id, option: String(f.value) });
            continue;
        }
        if (f.id.startsWith('g:')) {
            const want = f.option ? f.option.text : f.value;
            const pick = (members.get(f.id) || []).find((m) => m.name === want);
            if (pick) {
                out.push({ id: pick.id, option: pick.name });
            } else {
                skipped.push({ id: f.id, note: 'that choice is not here' });
            }
            continue;
        }
        if (f.option) {
            out.push({ id: f.id, option: f.option.text });
        } else if (f.checked !== undefined) {
            out.push({ id: f.id, checked: f.checked });
        } else {
            out.push({ id: f.id, value: String(f.value ?? '') });
        }
    }
    return { fills: out, skipped };
}

/**
 * Carry a plan out in a window and say how it went. A dropdown that did not have the words as Fyx keeps them sends back
 * its choices; the one that means the same ("Bachelor of Technology" for "B.Tech") is picked, or the box is left.
 * @returns {Promise<{ results: object[], skipped: object[] }>}
 */
async function fillWithHand(hand, plan, read) {
    const { pickOption } = require('./values');
    const { fills, skipped } = toHandFills(plan.fills, read.members, read.fields);
    if (!fills.length) {
        return { results: [], skipped };
    }
    const results = await hand.fill(fills);
    const again = [];
    for (const r of results) {
        if (r.ok || !r.choices) {
            continue;
        }
        const planned = plan.fills.find((f) => f.id === r.id);
        const choices = r.choices.split('\u001f').filter(Boolean).map((t) => ({ value: t, text: t }));
        const want = planned && (planned.option ? planned.option.text : planned.value);
        const pick = want && pickOption(choices, want, planned.kind);
        if (pick) {
            again.push({ id: r.id, option: pick.text });
        }
    }
    if (again.length) {
        const second = await hand.fill(again);
        for (const s of second) {
            const i = results.findIndex((r) => r.id === s.id);
            results[i] = { ...s, note: s.ok ? `picked "${again.find((a) => a.id === s.id).option}"` : s.note };
        }
    }
    return { results, skipped };
}

/**
 * The helper process: started on first use, kept while forms are being filled, closed after a quiet minute. It does one
 * command at a time, so a command's time limit starts when its turn comes, not when it is asked: a look at the page that
 * waited behind a file being attached "took too long" and killed the helper half way through it (10 Dec 2026).
 */
function createHand(opts = {}) {
    const run = opts.spawn || spawn;
    let helper;
    let idle;

    /** The first command in line is the one being done: its clock runs. With none in line, the quiet minute starts. */
    const turn = (h) => {
        clearTimeout(idle);
        const next = h.waiting[0];
        if (!next) {
            idle = setTimeout(() => hand.close(), opts.idleMs || 60000);
        } else if (!next.timer) {
            next.timer = setTimeout(() => {
                h.waiting.shift();
                next.reject(new Error('the form helper took too long'));
                hand.close();
            }, next.ms);
        }
    };

    const start = () => {
        const child = run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
        const h = { child, waiting: [] };
        let buffer = '';
        child.stdout.setEncoding('utf8');
        child.stderr.setEncoding('utf8');
        child.stderr.on('data', (chunk) => {
            hand.lastError = `${hand.lastError || ''}${chunk}`.slice(-2000);
        });
        child.stdout.on('data', (chunk) => {
            buffer += chunk;
            let nl;
            while ((nl = buffer.indexOf('\n')) >= 0) {
                const line = buffer.slice(0, nl).trim();
                buffer = buffer.slice(nl + 1);
                const next = line && h.waiting.shift();
                if (next) {
                    clearTimeout(next.timer);
                    try {
                        next.resolve(JSON.parse(line));
                    } catch (e) {
                        next.reject(e);
                    }
                    if (helper === h) {
                        turn(h);
                    }
                }
            }
        });
        // Only this helper's own commands: a new one may have been started since this one was closed.
        child.on('exit', () => {
            if (helper === h) {
                helper = undefined;
            }
            for (const w of h.waiting.splice(0)) {
                clearTimeout(w.timer);
                w.reject(new Error(`the form helper stopped${hand.lastError ? `: ${hand.lastError.trim().split('\n').slice(-3).join(' ')}` : ''}`));
            }
        });
        return h;
    };

    const ask = (cmd, timeoutMs = 20000) => new Promise((resolve, reject) => {
        helper = helper || start();
        helper.waiting.push({ resolve, reject, ms: timeoutMs });
        turn(helper);
        helper.child.stdin.write(`${JSON.stringify(cmd)}\n`);
    });

    const hand = {
        /** The window's form. Chrome builds what screen readers see only when first asked: an empty first look is retried. */
        async read(hwnd) {
            const raw = await hand.readRaw(hwnd, (nodes) => toFields(nodes).fields.length > 0);
            return { ...toFields(raw.nodes), ms: raw.ms, nodes: raw.nodes.length };
        },
        /** Everything the window shows (text, tables, links), for reading a page. `ready` says when a look is enough. */
        async readRaw(hwnd, ready = (nodes) => nodes.some((n) => n.ct === 'Document') && nodes.length > 12) {
            let answer = await ask({ op: 'read', hwnd });
            // Measured on Chromium 140: the page appears about a second after the first question.
            for (const ms of [500, 1000, 1500]) {
                if (!answer.ok || ready(answer.nodes)) {
                    break;
                }
                await new Promise((r) => setTimeout(r, ms));
                answer = await ask({ op: 'read', hwnd });
            }
            if (!answer.ok) {
                throw new Error(answer.error || 'could not read the window');
            }
            return { nodes: answer.nodes, ms: answer.ms };
        },
        async fill(fills) {
            const answer = await ask({ op: 'fill', fills }, 30000);
            if (!answer.ok) {
                throw new Error(answer.error || 'could not fill');
            }
            return answer.results;
        },
        /** Whether the page has a button that opens a file box, and one that sends or moves on. */
        async page(hwnd) {
            const answer = await ask({ op: 'uploadbox', hwnd });
            return { upload: !!(answer.ok && answer.found), submit: !!(answer.ok && answer.submit) };
        },
        async uploadBox(hwnd) {
            return (await hand.page(hwnd)).upload;
        },
        /**
         * The autopilot's one press: a skip button on the page in front. `mode` is "ad" (YouTube's Skip) or "intro" (Skip Intro, Skip
         * Recap on a streaming site); the helper holds the only names it may press. Returns the button's name, or '' when there was none.
         */
        async skip(hwnd, mode) {
            const answer = await ask({ op: 'skip', hwnd, mode: mode === 'intro' ? 'intro' : 'ad' }, 8000);
            return answer.ok ? String(answer.pressed || '') : '';
        },
        /**
         * The writing dot: the box that has the keyboard (its kind, place and whether one can type there), never its words.
         * @returns {Promise<{ found: boolean, editable?: boolean, pw?: boolean, ct?: string, name?: string, r?: number[], rid?: string }>}
         */
        async focusBox() {
            const answer = await ask({ op: 'focusbox' }, 4000);
            return answer.ok ? answer : { found: false };
        },
        /** The words in that box, read only after the person pressed the dot. */
        async boxText() {
            const answer = await ask({ op: 'boxtext' }, 6000);
            if (!answer.ok) {
                throw new Error(answer.error || 'could not read the box');
            }
            return { text: String(answer.text || ''), rid: String(answer.rid || '') };
        },
        /** Presses the upload button, gives the file box this path and opens it. Never Submit. */
        async attach(hwnd, file) {
            const answer = await ask({ op: 'attach', hwnd, path: file }, 60000);
            if (!answer.ok) {
                throw new Error(answer.error || 'could not attach');
            }
            return { done: !!answer.done, step: answer.step, shown: !!answer.shown };
        },
        close() {
            clearTimeout(idle);
            if (helper) {
                const { child } = helper;
                helper = undefined;
                try {
                    child.stdin.end();
                    child.kill();
                } catch {
                    // Already gone.
                }
            }
        },
    };
    return hand;
}

module.exports = { toFields, toHandFills, fillWithHand, createHand, isChatPage, SCRIPT };
