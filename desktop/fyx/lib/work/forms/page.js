'use strict';

/**
 * The part of form filling that runs inside a web page (injected by Fyx's hidden browser, or by the Fyx browser helper
 * in the person's own Chrome). It reads every box the way a person sees it, fills the plan from fill.js the way the
 * page's own scripts expect (React and Vue keep their own copy of a box's value, so the browser's native setter is used
 * and the input/change events a person's typing would fire are sent), and reads back what really landed.
 *
 * It never submits, never presses Enter, never clicks a button, and never fills a box that is not visible (hidden
 * "honeypot" boxes exist to catch robots).
 *
 *   __fyxForms.collect()        → { host, title, context, fields: [descriptor…] }   (fields.js reads the descriptors)
 *   __fyxForms.apply(fills)     → Promise<[{ id, ok, now, note }]>
 *   __fyxForms.read()           → the same as collect().fields, with the values as they are now
 */
function fyxFormsPage() {
    if (window.__fyxForms) {
        return;
    }
    const byId = new Map();
    let counter = 0;

    const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
    const CONTROL = 'input, select, textarea, [contenteditable=""], [contenteditable="true"], [role="textbox"], [role="radio"], [role="checkbox"], [role="combobox"]';
    const SKIP_TYPES = /^(hidden|submit|button|reset|image|search)$/;
    const HEADING = 'h1, h2, h3, h4, h5, h6, legend, [role="heading"], th[colspan], td[colspan]';

    // Class names sites give their section titles: "panel-heading", "card-header", "section-title", "fb-sec", "step-title".
    const HEAD_CLASS = /(^|[\s_-])(sec|section|panel-heading|card-header|heading|header|title|subtitle|subhead|subheading|caption|legend|group-title|step-title|block-title)([\s_-]|$)/i;
    const BLOCKS = 'div, p, li, ul, ol, table, section, fieldset, form, br';

    /**
     * The text of an element that reads as a section title though it is not an h1-h6: a short line on its own, bold or
     * classed as a heading, with no box inside. '' when it is not one. Cheap checks come first: this runs on every element.
     */
    function looksLikeHeading(n) {
        if (!/^(DIV|P|SPAN|STRONG|B|DT|LI|HEADER|TD)$/.test(n.tagName) || n.childElementCount > 4) {
            return '';
        }
        // A grid's column titles and row names are read as the boxes' labels (tableLabel), not as sections; a cell alone in
        // its row ("Permanent Address" across a layout table) is a heading.
        const cell = n.closest('td, th');
        if (cell && (cell.tagName === 'TH' || (cell.parentElement && cell.parentElement.cells && cell.parentElement.cells.length > 1))) {
            return '';
        }
        const raw = n.textContent || '';
        if (raw.length < 3 || raw.length > 120 || n.querySelector(CONTROL) || n.querySelector(BLOCKS)) {
            return '';
        }
        const t = clean(raw);
        if (t.length < 3 || t.length > 60 || /\*\s*$/.test(t) || !/[a-zऀ-෿]/i.test(t)) {
            return '';
        }
        const st = n.ownerDocument.defaultView.getComputedStyle(n);
        if (st.display === 'none' || st.visibility === 'hidden') {
            return '';
        }
        const inline = /^inline/.test(st.display);
        // An inline bold word counts only when it is the whole line ("<p><b>Referee 1</b></p>").
        if (inline && !(n.parentElement && clean(n.parentElement.textContent) === t)) {
            return '';
        }
        const cls = `${typeof n.className === 'string' ? n.className : ''} ${n.id || ''}`;
        const bold = Number(st.fontWeight) >= 600;
        return HEAD_CLASS.test(cls) || bold ? t : '';
    }

    function rootOf(el) {
        const r = el.getRootNode();
        return r && r.getElementById ? r : el.ownerDocument;
    }

    /** Text inside a node, leaving out a control's own subtree, options, scripts and hidden parts. */
    function textExcept(node, skip) {
        if (!node) {
            return '';
        }
        const out = [];
        const doc = node.ownerDocument || document;
        const walker = doc.createTreeWalker(node, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
            acceptNode(n) {
                if (n.nodeType === 1) {
                    if (skip && skip.some((s) => s === n)) {
                        return NodeFilter.FILTER_REJECT;
                    }
                    if (/^(SCRIPT|STYLE|OPTION|SELECT|TEXTAREA|NOSCRIPT|TEMPLATE)$/.test(n.tagName)) {
                        return NodeFilter.FILTER_REJECT;
                    }
                    const st = n.ownerDocument.defaultView.getComputedStyle(n);
                    if (st.display === 'none' || st.visibility === 'hidden') {
                        return NodeFilter.FILTER_REJECT;
                    }
                    return NodeFilter.FILTER_SKIP;
                }
                return NodeFilter.FILTER_ACCEPT;
            },
        });
        let n;
        while ((n = walker.nextNode())) {
            out.push(n.nodeValue);
        }
        return clean(out.join(' '));
    }

    function byIds(el, attr) {
        const ids = clean(el.getAttribute(attr)).split(' ').filter(Boolean);
        const root = rootOf(el);
        return clean(ids.map((id) => {
            const t = root.getElementById(id) || el.ownerDocument.getElementById(id);
            return t ? textExcept(t, [el]) : '';
        }).join(' '));
    }

    function shown(el) {
        for (let n = el; n && n.nodeType === 1; n = n.parentElement || (n.getRootNode() && n.getRootNode().host)) {
            if (n.hidden) {
                return false;
            }
            const st = n.ownerDocument.defaultView.getComputedStyle(n);
            if (st.display === 'none' || st.visibility === 'hidden') {
                return false;
            }
        }
        return true;
    }

    /** Visible to a person: shown, with some size, and on the page (off-screen boxes are robot traps). */
    function visible(el, type) {
        if (!shown(el)) {
            return false;
        }
        const look = (n) => {
            const r = n.getBoundingClientRect();
            const win = n.ownerDocument.defaultView;
            const sx = win.scrollX;
            const sy = win.scrollY;
            return r.width >= 2 && r.height >= 2 && r.right + sx > 0 && r.bottom + sy > 0;
        };
        if (/^(radio|checkbox|file)$/.test(type)) {
            // Styled radios, checkboxes and upload buttons hide the real box and show a label instead.
            if (look(el)) {
                return true;
            }
            const labels = el.labels ? [...el.labels] : [];
            return labels.some((l) => shown(l) && look(l)) || (el.parentElement && shown(el.parentElement) && look(el.parentElement));
        }
        return look(el);
    }

    /** The smallest box around a control that holds no other control: its text is what a person reads as the label. */
    function ownBox(el, controls) {
        let box = el;
        for (let up = el.parentElement, i = 0; up && i < 5; up = up.parentElement, i++) {
            if (/^(FORM|BODY|FIELDSET|TABLE|TBODY|TR)$/.test(up.tagName)) {
                break;
            }
            const inside = controls.filter((c) => c !== el && up.contains(c) && !(c.type === 'radio' && c.name && c.name === el.name));
            if (inside.length) {
                break;
            }
            box = up;
        }
        return box === el ? undefined : box;
    }

    /** The heading of a cell's column in a grid ("Board", "Year of passing"), from the table's header row. */
    function columnHeader(cell) {
        const table = cell.closest('table');
        const row = cell.parentElement;
        if (!table || !row || !table.rows || table.rows.length < 2) {
            return '';
        }
        const headRow = table.tHead && table.tHead.rows.length ? table.tHead.rows[table.tHead.rows.length - 1] : table.rows[0];
        if (!headRow || headRow === row || headRow.cells.length < 3 || [...headRow.cells].some((c) => c.querySelector(CONTROL))) {
            return '';
        }
        // The column by position, counting cells that span several columns.
        let col = 0;
        for (const c of row.cells) {
            if (c === cell) {
                break;
            }
            col += c.colSpan || 1;
        }
        let at = 0;
        for (const h of headRow.cells) {
            if (col >= at && col < at + (h.colSpan || 1)) {
                return textExcept(h);
            }
            at += h.colSpan || 1;
        }
        return '';
    }

    function tableLabel(el) {
        const cell = el.closest('td, th');
        if (!cell) {
            return '';
        }
        let rowText = '';
        let prev = cell.previousElementSibling;
        while (prev) {
            const t = textExcept(prev);
            if (t && t !== ':' && t !== '*') {
                rowText = t;
                break;
            }
            prev = prev.previousElementSibling;
        }
        // A grid ("10th / 12th / Graduation" rows under "Board / Year / %" columns): both say what the box is.
        const column = columnHeader(cell);
        if (column && rowText && column !== rowText) {
            return `${rowText} ${column}`;
        }
        return rowText || column;
    }

    /** The text just before a control in reading order, within a few steps. */
    function before(el) {
        for (let n = el, depth = 0; n && depth < 4; n = n.parentElement, depth++) {
            let prev = n.previousElementSibling;
            let hops = 0;
            while (prev && hops < 3) {
                if (!prev.matches(CONTROL) && !prev.querySelector(CONTROL)) {
                    const t = textExcept(prev);
                    if (t) {
                        return t.length > 120 ? t.slice(-120) : t;
                    }
                } else {
                    return '';
                }
                prev = prev.previousElementSibling;
                hops++;
            }
            const textBefore = n.previousSibling && n.previousSibling.nodeType === 3 ? clean(n.previousSibling.nodeValue) : '';
            if (textBefore) {
                return textBefore;
            }
        }
        return '';
    }

    function labelOf(el, controls) {
        // A choice drawn as a plain element ("<div role=radio>Male</div>") carries its label as its own text.
        if (!/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) && /^(radio|checkbox)$/.test(el.getAttribute('role') || '') && !el.getAttribute('aria-labelledby')) {
            const t = el.getAttribute('aria-label') || clean(el.textContent);
            if (t) {
                return { label: t, nearby: before(el) };
            }
        }
        const own = el.getAttribute('aria-labelledby') ? byIds(el, 'aria-labelledby') : '';
        const tagged = !own && el.labels && el.labels.length ? clean([...el.labels].map((l) => textExcept(l, [el])).join(' ')) : '';
        const table = !own && !tagged ? tableLabel(el) : '';
        const box = !own && !tagged && !table ? ownBox(el, controls) : undefined;
        const boxText = box ? textExcept(box, [el]) : '';
        const prev = before(el);
        let label = own || tagged || table || (boxText && boxText.length <= 140 ? boxText : '') || (prev && prev.length <= 80 ? prev : '');
        return { label: clean(label), nearby: prev && prev !== label ? prev : '' };
    }

    function optionsOf(select) {
        return [...select.options].map((o) => ({ value: o.value, text: clean(o.text) }));
    }

    /** The question over a group of tick boxes ("Which of these have you worked with?"), less the boxes' own labels. */
    function checkboxQuestion(el, controls) {
        const isBox = (c) => c.matches('input[type="checkbox"], [role="checkbox"]');
        let box = el.parentElement;
        for (let i = 0; box && i < 5; i++, box = box.parentElement) {
            const inside = controls.filter((c) => box.contains(c));
            if (inside.length >= 2 && inside.every(isBox)) {
                const skip = [...inside, ...inside.flatMap((c) => (c.labels ? [...c.labels] : []))];
                const own = new Set(inside.map((c) => clean(c.labels && c.labels[0] ? textExcept(c.labels[0], [c]) : c.getAttribute('aria-label') || '')));
                const t = textExcept(box, skip).split(/\s{2,}/).join(' ');
                const rest = [...own].reduce((s, w) => (w ? s.replace(w, ' ') : s), t).replace(/\s+/g, ' ').trim();
                return rest ? rest.slice(0, 140) : before(box).slice(0, 140);
            }
            if (inside.some((c) => !isBox(c))) {
                break;
            }
        }
        return '';
    }

    function describe(el, controls, section) {
        const tag = el.tagName.toLowerCase();
        const role = el.getAttribute('role') || '';
        let type = tag === 'input' ? String(el.type || 'text').toLowerCase() : tag === 'select' ? 'select' : tag === 'textarea' ? 'textarea' : '';
        if (!type) {
            type = role === 'radio' ? 'radio' : role === 'checkbox' ? 'checkbox' : role === 'combobox' ? 'combobox' : 'textarea';
        }
        if (tag === 'input' && role === 'combobox') {
            type = 'combobox';
        }
        const { label, nearby } = labelOf(el, controls);
        const d = {
            tag: tag === 'input' || tag === 'select' || tag === 'textarea' ? tag : 'div',
            type,
            name: el.getAttribute('name') || '',
            idAttr: el.id || '',
            autocomplete: el.getAttribute('autocomplete') || '',
            label,
            aria: el.getAttribute('aria-label') || '',
            placeholder: el.getAttribute('placeholder') || el.getAttribute('data-placeholder') || '',
            title: el.getAttribute('title') || '',
            nearby,
            section: section && section !== label ? section : '',
            required: !!el.required || el.getAttribute('aria-required') === 'true' || /\*\s*$/.test(label),
            disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true',
            readonly: !!el.readOnly || el.getAttribute('aria-readonly') === 'true',
            visible: visible(el, type),
            maxLength: el.maxLength > 0 ? el.maxLength : undefined,
            pattern: el.getAttribute('pattern') || '',
            min: el.getAttribute('min') ?? undefined,
            max: el.getAttribute('max') ?? undefined,
            accept: el.getAttribute('accept') || '',
        };
        if (tag === 'select') {
            d.options = optionsOf(el);
            d.value = el.value;
            // A select with no label often says what it asks in its first, empty choice ("Willing to relocate?").
            const first = el.options[0];
            if (!d.placeholder && first && first.value === '' && clean(first.text) && !/^[-\s]*(select|choose|pick)?[-\s.]*$/i.test(clean(first.text))) {
                d.placeholder = clean(first.text);
            }
        } else if (type === 'checkbox') {
            d.checked = tag === 'input' ? el.checked : el.getAttribute('aria-checked') === 'true';
            d.question = checkboxQuestion(el, controls);
        } else if (type === 'file') {
            d.value = el.files && el.files.length ? el.files[0].name : '';
        } else if (tag === 'input' || tag === 'textarea') {
            d.value = el.value;
        } else {
            d.value = clean(el.innerText || el.textContent);
        }
        return d;
    }

    /** Every control in the page, its shadow roots and same-origin frames, in reading order, with the heading above it. */
    function gather() {
        const found = [];
        const visit = (root) => {
            const doc = root.ownerDocument || root;
            const walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
            const scope = {};
            let hard = '';
            let hardSeq = 0;
            let pending = [];
            let n = walker.currentNode.nodeType === 1 ? walker.currentNode : walker.nextNode();
            while (n) {
                if (n.matches(HEADING) && !n.querySelector(CONTROL)) {
                    const t = textExcept(n);
                    if (t && t.length <= 80) {
                        hard = t;
                        hardSeq++;
                        pending = [];
                    }
                } else {
                    // A styled heading ("panel-heading", a bold line of its own) is only a candidate: collectFields keeps it
                    // unless it turns out to be the next box's own label.
                    const t = looksLikeHeading(n);
                    if (t) {
                        pending.push(t);
                    }
                }
                const isEditableRoot = n.isContentEditable && !(n.parentElement && n.parentElement.isContentEditable);
                if (n.matches(CONTROL) && (!n.isContentEditable || isEditableRoot) && !(n.tagName === 'INPUT' && SKIP_TYPES.test(String(n.type).toLowerCase()))) {
                    found.push({ el: n, scope, hard, hardSeq, pending });
                    pending = [];
                }
                if (n.shadowRoot) {
                    visit(n.shadowRoot);
                }
                if (n.tagName === 'IFRAME') {
                    try {
                        if (n.contentDocument && n.contentDocument.body) {
                            visit(n.contentDocument.body);
                        }
                    } catch {
                        // Another site's frame: not ours to read.
                    }
                }
                n = walker.nextNode();
            }
        };
        visit(document.body);
        return found;
    }

    function idFor(el) {
        if (!el.__fyxId) {
            el.__fyxId = `f${++counter}`;
        }
        byId.set(el.__fyxId, el);
        return el.__fyxId;
    }

    function collectFields() {
        const found = gather();
        const controls = found.map((f) => f.el);
        const fields = [];
        const groups = new Map();
        const same = (a, b) => clean(a).replace(/[*:]\s*$/, '').toLowerCase() === clean(b).replace(/[*:]\s*$/, '').toLowerCase();
        for (const item of found) {
            const { el, scope } = item;
            // The part of the form this box is in: the last heading, or a styled one confirmed by not being this box's label.
            if (scope.seq !== item.hardSeq) {
                scope.seq = item.hardSeq;
                scope.section = item.hard;
            }
            let d = describe(el, controls, scope.section || '');
            const candidates = item.pending.slice();
            if (candidates.length && same(d.label, candidates[candidates.length - 1])) {
                candidates.pop();
            }
            if (candidates.length) {
                scope.section = candidates[candidates.length - 1];
                d = describe(el, controls, scope.section);
            }
            if (d.type === 'radio') {
                // A radio group is one question: its choices are the options.
                const holder = el.closest('[role="radiogroup"]');
                const key = el.tagName === 'INPUT' && el.name ? `n:${rootOf(el) === document ? '' : 'x'}${el.form ? el.form.id || 'f' : ''}:${el.name}` : holder ? holder : el;
                let g = groups.get(key);
                if (!g) {
                    const fieldset = el.closest('fieldset');
                    const legend = fieldset && fieldset.querySelector('legend');
                    let question = holder ? (holder.getAttribute('aria-labelledby') ? byIds(holder, 'aria-labelledby') : holder.getAttribute('aria-label') || '') : '';
                    if (!question && legend) {
                        question = textExcept(legend);
                    }
                    g = { members: [], question, section: d.section, holder: holder || fieldset };
                    groups.set(key, g);
                    fields.push({ group: g });
                }
                g.members.push({ el, d });
                continue;
            }
            fields.push({ el, d });
        }
        const out = [];
        for (const item of fields) {
            if (item.group) {
                const g = item.group;
                const els = g.members.map((m) => m.el);
                let question = g.question;
                if (!question) {
                    // The text around the whole group, less the choices' own labels.
                    let box = els[0].parentElement;
                    for (let i = 0; box && i < 6 && !els.every((e) => box.contains(e)); i++) {
                        box = box.parentElement;
                    }
                    for (let i = 0; box && i < 3; i++) {
                        const others = controls.filter((c) => !els.includes(c) && box.contains(c));
                        if (others.length) {
                            break;
                        }
                        const skip = [...els, ...els.flatMap((e) => (e.labels ? [...e.labels] : []))];
                        const t = textExcept(box, skip);
                        if (t) {
                            question = t.length > 140 ? t.slice(0, 140) : t;
                            break;
                        }
                        box = box.parentElement;
                    }
                }
                if (!question) {
                    question = before(els[0]);
                }
                // The same id every time the page is read, so what the person typed later matches what Fyx filled.
                const id = els[0].__fyxGroup || (els[0].__fyxGroup = `g${++counter}`);
                byId.set(id, els);
                const checked = g.members.find((m) => (m.el.tagName === 'INPUT' ? m.el.checked : m.el.getAttribute('aria-checked') === 'true'));
                const valueOf = (m) => (m.el.tagName === 'INPUT' ? m.el.value : m.el.getAttribute('data-value') || m.el.getAttribute('aria-label') || m.d.label);
                out.push({
                    id, tag: 'input', type: 'radio', name: g.members[0].d.name, idAttr: '', autocomplete: '',
                    label: clean(question), aria: '', placeholder: '', title: '', nearby: '', section: g.section,
                    options: g.members.map((m) => ({ value: valueOf(m), text: m.d.label || m.d.aria || valueOf(m) })),
                    value: checked ? valueOf(checked) : '', checked: !!checked,
                    required: g.members.some((m) => m.d.required), disabled: g.members.every((m) => m.d.disabled),
                    readonly: false, visible: g.members.some((m) => m.d.visible),
                });
                continue;
            }
            out.push({ id: idFor(item.el), ...item.d });
        }
        return out;
    }

    function pageContext() {
        const bits = [document.title];
        for (const sel of ['h1', 'h2', 'meta[property="og:title"]', 'meta[name="description"]']) {
            const n = document.querySelector(sel);
            if (n) {
                bits.push(n.content || textExcept(n));
            }
        }
        const job = document.querySelector('[class*="job-description" i], [id*="job-description" i], [class*="description" i] , [data-automation-id*="jobPostingDescription" i]');
        if (job) {
            bits.push(textExcept(job).slice(0, 1500));
        }
        return clean(bits.join(' · ')).slice(0, 2000);
    }

    // --- filling ------------------------------------------------------------------------------------------------

    const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));

    function setNative(el, value) {
        const proto = Object.getPrototypeOf(el);
        const desc = Object.getOwnPropertyDescriptor(proto, 'value') || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(proto), 'value');
        try {
            el.focus({ preventScroll: true });
        } catch {
            // Not focusable: the value still goes in.
        }
        if (desc && desc.set) {
            desc.set.call(el, value);
        } else {
            el.value = value;
        }
        fire(el, 'input');
        fire(el, 'change');
        try {
            el.blur();
        } catch {
            // Nothing to leave.
        }
    }

    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const same = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();

    async function fillOne(fill) {
        const target = byId.get(fill.id);
        if (!target) {
            return { id: fill.id, ok: false, note: 'the box is gone (the page changed)' };
        }
        if (Array.isArray(target)) {
            const want = fill.option ? String(fill.option.value) : String(fill.value || '');
            const pick = target.find((el) => (el.tagName === 'INPUT' ? el.value === want : (el.getAttribute('data-value') || el.getAttribute('aria-label') || clean(el.textContent)) === want))
                || target.find((el) => same(el.labels && el.labels[0] ? textExcept(el.labels[0]) : el.getAttribute('aria-label') || el.textContent, fill.option ? fill.option.text : want));
            if (!pick) {
                return { id: fill.id, ok: false, note: 'that choice is not here' };
            }
            const isOn = () => (pick.tagName === 'INPUT' ? pick.checked : pick.getAttribute('aria-checked') === 'true');
            if (!isOn()) {
                pick.click();
                await wait(0);
            }
            return { id: fill.id, ok: isOn(), now: want };
        }
        const el = target;
        const tag = el.tagName;
        const type = tag === 'INPUT' ? String(el.type).toLowerCase() : '';
        if (fill.fileData !== undefined) {
            if (type !== 'file') {
                return { id: fill.id, ok: false, note: 'not an upload box' };
            }
            const bytes = Uint8Array.from(atob(fill.fileData), (c) => c.charCodeAt(0));
            const dt = new DataTransfer();
            dt.items.add(new File([bytes], fill.fileName, { type: fill.mime || 'application/octet-stream' }));
            el.files = dt.files;
            fire(el, 'input');
            fire(el, 'change');
            return { id: fill.id, ok: !!(el.files.length && el.files[0].name === fill.fileName), now: fill.fileName };
        }
        if (fill.checked !== undefined) {
            const isOn = () => (tag === 'INPUT' ? el.checked : el.getAttribute('aria-checked') === 'true');
            if (isOn() !== fill.checked) {
                el.click();
                await wait(0);
            }
            return { id: fill.id, ok: isOn() === fill.checked, now: isOn() ? 'checked' : '' };
        }
        if (tag === 'SELECT') {
            const want = String(fill.option ? fill.option.value : fill.value);
            if (![...el.options].some((o) => o.value === want)) {
                return { id: fill.id, ok: false, note: 'that choice is not here' };
            }
            setNative(el, want);
            return { id: fill.id, ok: el.value === want, now: el.value };
        }
        const value = String(fill.value ?? '');
        if (tag === 'INPUT' || tag === 'TEXTAREA') {
            const combo = el.getAttribute('role') === 'combobox' || el.getAttribute('aria-autocomplete') === 'list';
            setNative(el, value);
            if (combo) {
                // A typed dropdown: the typed text opens a list; the matching choice is clicked. A list that opens with no
                // match means the box takes only its own choices, so it is cleared; a box that never shows a list takes
                // free text ("City you live in" with suggestions), so what was typed stays.
                const doc = el.ownerDocument;
                let options = [];
                for (let waited = 0; waited < 900 && !options.length; waited += 150) {
                    await wait(150);
                    const list = el.getAttribute('aria-controls') ? rootOf(el).getElementById(el.getAttribute('aria-controls')) : null;
                    options = [...(list || doc).querySelectorAll('[role="option"]')].filter((o) => shown(o));
                }
                const hit = options.find((o) => same(o.textContent, value)) || (options.length === 1 && options[0].textContent.toLowerCase().includes(value.toLowerCase()) ? options[0] : null);
                if (hit) {
                    hit.click();
                    await wait(50);
                    return { id: fill.id, ok: true, now: el.value || clean(hit.textContent) };
                }
                if (!options.length && el.value === value) {
                    return { id: fill.id, ok: true, now: el.value, note: 'no list opened; kept as typed' };
                }
                setNative(el, '');
                return { id: fill.id, ok: false, note: 'no matching choice in its list' };
            }
            const ok = el.value === value;
            const valid = el.validity ? el.validity.valid : true;
            return { id: fill.id, ok: ok && valid, now: el.value, note: !ok ? 'the page changed what was typed' : !valid ? el.validationMessage : undefined };
        }
        if (el.isContentEditable) {
            el.focus();
            const sel = el.ownerDocument.getSelection();
            sel.selectAllChildren(el);
            const done = el.ownerDocument.execCommand('insertText', false, value);
            if (!done) {
                el.textContent = value;
                fire(el, 'input');
            }
            el.blur();
            return { id: fill.id, ok: same(el.innerText, value), now: clean(el.innerText) };
        }
        return { id: fill.id, ok: false, note: 'not a box Fyx can type in' };
    }

    window.__fyxForms = {
        collect() {
            return { host: location.host, title: document.title, context: pageContext(), fields: collectFields() };
        },
        async apply(fills) {
            const results = [];
            for (const fill of fills) {
                try {
                    results.push(await fillOne(fill));
                } catch (e) {
                    results.push({ id: fill.id, ok: false, note: String((e && e.message) || e) });
                }
            }
            return results;
        },
        read() {
            return collectFields();
        },
    };
}

const PAGE_SCRIPT = `(${fyxFormsPage.toString()})();`;

module.exports = { PAGE_SCRIPT, fyxFormsPage };
