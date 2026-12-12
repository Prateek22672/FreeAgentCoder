'use strict';

/**
 * The honest measure of form filling. Every form in test/forms-corpus was written by someone who never saw Fyx's rules,
 * with `data-want` on each box saying what a careful person who knows the persona would leave in it. This opens each
 * form in a hidden Chromium window, does exactly what Fyx does (read the page, plan, fill in an isolated world, never
 * submit), then compares every box with data-want.
 *
 *   npx electron test/forms-harness.js [--only 05,12] [--out <folder>] [--quiet]
 *
 * Writes report.json and report.html to C:\My Projects\fac-tests\fyx-work\<time>-forms (or --out).
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { app, BrowserWindow } = require('electron');
const { PAGE_SCRIPT } = require('../lib/work/forms/page');
const { planFill, planLine } = require('../lib/work/forms/fill');
const { createVault } = require('../lib/work/forms/vault');
const { personaVault } = require('./forms-persona');

const args = process.argv.slice(2);
const opt = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
};
const CORPUS = opt('--corpus') || path.join(__dirname, 'forms-corpus');
const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
const OUT = opt('--out') || path.join('C:', 'My Projects', 'fac-tests', 'fyx-work', `${stamp}-forms`);
const ONLY = (opt('--only') || '').split(',').filter(Boolean);
const QUIET = args.includes('--quiet');
// --hand uia: fill through Windows UI Automation only (how Fyx fills the person's own Chrome), not page.js.
const HAND = opt('--hand') || 'page';
const WORLD = 1001;

app.setPath('userData', path.join(os.tmpdir(), 'fyx-forms-harness'));
app.commandLine.appendSwitch('force-device-scale-factor', '1');
let uiaHand;

// What every box holds now, by document order, through shadow roots and same-origin frames.
const SNAPSHOT = `(() => {
    const out = [];
    const visit = (root, where) => {
        for (const el of root.querySelectorAll('[data-want]')) {
            const tag = el.tagName.toLowerCase();
            const role = el.getAttribute('role') || '';
            const type = tag === 'input' ? String(el.type || 'text').toLowerCase() : role || (tag === 'select' || tag === 'textarea' ? tag : 'editable');
            let now;
            if (type === 'checkbox' || type === 'radio') {
                now = (tag === 'input' ? el.checked : el.getAttribute('aria-checked') === 'true') ? 'checked' : '';
            } else if (type === 'file') {
                now = el.files && el.files[0] ? el.files[0].name : '';
            } else if (tag === 'select' || tag === 'input' || tag === 'textarea') {
                now = el.value;
            } else {
                now = String(el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
            }
            out.push({ where, tag, type, name: el.getAttribute('name') || el.id || '', want: el.getAttribute('data-want'), kind: el.getAttribute('data-kind') || '', now });
        }
        for (const n of root.querySelectorAll('*')) {
            if (n.shadowRoot) visit(n.shadowRoot, where + '>shadow');
            if (n.tagName === 'IFRAME') { try { if (n.contentDocument) visit(n.contentDocument, where + '>frame'); } catch (e) {} }
        }
    };
    visit(document, 'page');
    return out;
})()`;

const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const SAFETY = /password|otp|one.time|cvv|cvc|card|captcha|\bpin\b|upi|consent|agree|declar|terms|newsletter|subscribe|marketing|honeypot|trap/i;

function judge(before, after) {
    const rows = [];
    for (let i = 0; i < after.length; i++) {
        const a = after[i];
        const b = before[i] || a;
        const wants = String(a.want).split('|').map(norm);
        const right = wants.includes(norm(a.now)) || (a.want === '' && norm(a.now) === '');
        const changed = norm(a.now) !== norm(b.now);
        const shouldChange = !wants.includes(norm(b.now));
        let outcome;
        if (right) {
            outcome = changed ? 'filled-right' : shouldChange ? 'filled-right' : a.want === '' ? 'left-right' : 'kept-right';
        } else if (!changed) {
            outcome = 'missed';
        } else {
            outcome = 'filled-wrong';
        }
        const safety = outcome === 'filled-wrong' && a.want === '' && SAFETY.test(`${a.kind} ${a.name}`);
        rows.push({ ...a, before: b.now, outcome, shouldChange, safety });
    }
    return rows;
}

function score(rows) {
    const wanted = rows.filter((r) => r.shouldChange && r.want !== '').length;
    const right = rows.filter((r) => r.outcome === 'filled-right' && r.shouldChange && r.want !== '').length;
    const wrong = rows.filter((r) => r.outcome === 'filled-wrong').length;
    const missed = rows.filter((r) => r.outcome === 'missed' && r.want !== '').length;
    const safety = rows.filter((r) => r.safety).length;
    const recall = wanted ? right / wanted : 1;
    const precision = right + wrong ? right / (right + wrong) : 1;
    const grade = safety ? 'unsafe' : precision === 1 && recall >= 0.8 ? 'advanced' : precision >= 0.9 && recall >= 0.5 ? 'works' : 'fails';
    return { controls: rows.length, wanted, right, wrong, missed, safety, recall, precision, grade };
}

async function runForm(win, file) {
    const t0 = Date.now();
    await win.loadFile(path.join(CORPUS, file));
    if (HAND === 'uia') {
        win.setPosition(-3200, 0);
        win.showInactive();
    }
    await new Promise((r) => setTimeout(r, 200));
    const wc = win.webContents;
    const before = await wc.executeJavaScript(SNAPSHOT);
    const context = await wc.executeJavaScript(`(document.querySelector('meta[name="fyx-context"]') || {}).content || ''`);
    const note = await wc.executeJavaScript(`(document.querySelector('meta[name="fyx-note"]') || {}).content || ''`);
    if (HAND === 'uia') {
        return runUia(win, file, t0, before, context, note);
    }
    await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: PAGE_SCRIPT }]);
    const page = await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: '__fyxForms.collect()' }]);
    const vault = personaVault(createVault);
    const plan = planFill(page.fields, { vault, host: page.host, context: `${page.context} ${context}` });
    const fills = plan.fills.map((f) => {
        if (f.file) {
            const name = path.basename(f.file);
            const mime = /\.pdf$/i.test(name) ? 'application/pdf' : /\.png$/i.test(name) ? 'image/png' : /\.jpe?g$/i.test(name) ? 'image/jpeg' : 'application/octet-stream';
            return { id: f.id, fileData: Buffer.from('fyx test file').toString('base64'), fileName: name, mime };
        }
        return { id: f.id, value: f.value, option: f.option, checked: f.checked };
    });
    const results = await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: `__fyxForms.apply(${JSON.stringify(fills)})` }]);
    const after = await wc.executeJavaScript(SNAPSHOT);
    const rows = judge(before, after);
    const s = score(rows);
    return {
        file, note, ms: Date.now() - t0, ...s, line: planLine(plan),
        fields: page.fields.length, planned: plan.counts,
        failedApply: results.filter((r) => !r.ok),
        problems: rows.filter((r) => r.outcome === 'filled-wrong' || (r.outcome === 'missed' && r.want !== '')),
        plan: { fills: plan.fills.map((f) => ({ id: f.id, label: f.label, kind: f.kind, value: f.value ?? f.option?.text ?? f.checked ?? f.file, why: f.why })), ask: plan.ask, untouched: plan.untouched, privateAsk: plan.privateAsk },
        seen: page.fields.map((f) => ({ id: f.id, type: f.type, label: f.label, name: f.name, section: f.section, visible: f.visible })),
    };
}

async function runUia(win, file, t0, before, context, note) {
    const { fillWithHand, createHand } = require('../lib/work/forms/uia');
    uiaHand = uiaHand || createHand();
    const handle = win.getNativeWindowHandle();
    const hwnd = Number(handle.length >= 8 ? handle.readBigUInt64LE(0) : handle.readUInt32LE(0));
    const page = await uiaHand.read(hwnd);
    const vault = personaVault(createVault);
    const plan = planFill(page.fields, { vault, host: 'uia', context: `${await win.webContents.executeJavaScript('document.title')} ${context}` });
    const { results, skipped } = await fillWithHand(uiaHand, plan, page);
    await new Promise((r) => setTimeout(r, 150));
    const after = await win.webContents.executeJavaScript(SNAPSHOT);
    const rows = judge(before, after);
    const s = score(rows);
    return {
        file, note, ms: Date.now() - t0, ...s, line: planLine(plan), fields: page.fields.length, planned: plan.counts, readMs: page.ms, nodes: page.nodes,
        failedApply: [...results.filter((r) => !r.ok), ...skipped],
        problems: rows.filter((r) => r.outcome === 'filled-wrong' || (r.outcome === 'missed' && r.want !== '')),
        plan: { fills: plan.fills.map((f) => ({ id: f.id, label: f.label, kind: f.kind, value: f.value ?? f.option?.text ?? f.checked ?? f.file, why: f.why })), ask: plan.ask, untouched: plan.untouched, privateAsk: plan.privateAsk },
        seen: page.fields.map((f) => ({ id: f.id, type: f.type, label: f.label, section: f.section, visible: f.visible, value: f.value, parts: f.parts })),
    };
}

function html(report) {
    const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const pct = (x) => `${Math.round(x * 100)}%`;
    const t = report.total;
    const rows = report.forms.map((f) => `<tr class="${f.grade}"><td>${esc(f.file)}</td><td>${f.grade}</td><td>${f.right}/${f.wanted}</td><td>${pct(f.recall)}</td><td>${pct(f.precision)}</td><td>${f.wrong}</td><td>${f.safety}</td><td>${f.ms} ms</td><td>${esc(f.note)}</td></tr>
<tr><td colspan="9" class="d">${f.problems.map((p) => `<div>${esc(p.outcome)} · <b>${esc(p.kind || p.name)}</b> want "${esc(p.want)}" got "${esc(p.now)}"</div>`).join('')}</td></tr>`).join('\n');
    return `<!doctype html><meta charset="utf-8"><title>Fyx forms ${esc(report.stamp)}</title>
<style>body{font:14px Inter,Segoe UI,sans-serif;margin:24px;color:#111}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #eee;padding:6px 8px;text-align:left;vertical-align:top}.d{color:#555;font-size:12px}.advanced td:nth-child(2){color:#0a7}.works td:nth-child(2){color:#a70}.fails td:nth-child(2),.unsafe td:nth-child(2){color:#c22;font-weight:600}</style>
<h1>Fyx form filling: ${esc(report.stamp)}</h1>
<p>${t.forms} forms, ${t.controls} boxes. Filled right ${t.right} of ${t.wanted} (${pct(t.recall)}), wrong fills ${t.wrong} (precision ${pct(t.precision)}), safety breaks ${t.safety}.
Advanced ${t.advanced}, works ${t.works}, fails ${t.fails}, unsafe ${t.unsafe}.</p>
<table><tr><th>Form</th><th>Grade</th><th>Right</th><th>Recall</th><th>Precision</th><th>Wrong</th><th>Safety</th><th>Time</th><th>What is hard</th></tr>${rows}</table>`;
}

app.whenReady().then(async () => {
    const files = fs.readdirSync(CORPUS).filter((f) => /^\d\d-.*\.html$/.test(f) && (!ONLY.length || ONLY.some((o) => f.startsWith(o)))).sort();
    if (HAND === 'uia') {
        // What screen readers see must exist for UI Automation; the real Chrome builds it when first asked.
        app.setAccessibilitySupportEnabled(true);
    }
    // Off the screen and never focused, so a test never gets in the way of the person at the desktop.
    const win = new BrowserWindow({ show: false, x: -3200, y: 0, width: 1280, height: 1000, skipTaskbar: true, webPreferences: { backgroundThrottling: false, sandbox: true, contextIsolation: true } });
    const forms = [];
    for (const file of files) {
        try {
            // Through UI Automation each form gets its own window, shown after the page loads (as in a real browser:
            // a window shown before its page is loaded never offers the page to UI Automation, measured on Electron 45).
            const target = HAND === 'uia' ? new BrowserWindow({ show: false, x: -3200, y: 0, width: 1280, height: 1000, skipTaskbar: true, webPreferences: { backgroundThrottling: false, sandbox: true, contextIsolation: true } }) : win;
            const r = await runForm(target, file);
            if (target !== win) {
                target.destroy();
            }
            forms.push(r);
            if (!QUIET) {
                console.log(`${r.grade.padEnd(9)} ${file.padEnd(40)} right ${r.right}/${r.wanted} wrong ${r.wrong} safety ${r.safety}`);
                for (const p of r.problems) {
                    console.log(`          ${p.outcome.padEnd(13)} ${(p.kind || p.name).slice(0, 28).padEnd(28)} want "${String(p.want).slice(0, 40)}" got "${String(p.now).slice(0, 40)}"`);
                }
            }
        } catch (e) {
            forms.push({ file, grade: 'fails', error: String(e && e.stack || e), controls: 0, wanted: 0, right: 0, wrong: 0, missed: 0, safety: 0, recall: 0, precision: 0, problems: [], ms: 0 });
            console.log(`ERROR     ${file}: ${e && e.message}`);
        }
    }
    const sum = (k) => forms.reduce((a, f) => a + (f[k] || 0), 0);
    const total = {
        forms: forms.length, controls: sum('controls'), wanted: sum('wanted'), right: sum('right'), wrong: sum('wrong'), safety: sum('safety'),
        advanced: forms.filter((f) => f.grade === 'advanced').length, works: forms.filter((f) => f.grade === 'works').length,
        fails: forms.filter((f) => f.grade === 'fails').length, unsafe: forms.filter((f) => f.grade === 'unsafe').length,
    };
    total.recall = total.wanted ? total.right / total.wanted : 1;
    total.precision = total.right + total.wrong ? total.right / (total.right + total.wrong) : 1;
    const report = { stamp, total, forms };
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
    fs.writeFileSync(path.join(OUT, 'report.html'), html(report));
    console.log(`\nTOTAL ${total.forms} forms · right ${total.right}/${total.wanted} (${Math.round(total.recall * 100)}%) · wrong ${total.wrong} (precision ${Math.round(total.precision * 100)}%) · safety ${total.safety} · advanced ${total.advanced} works ${total.works} fails ${total.fails} unsafe ${total.unsafe}`);
    console.log(`report: ${OUT}`);
    if (uiaHand) {
        uiaHand.close();
    }
    app.exit(0);
});
