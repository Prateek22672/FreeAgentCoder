'use strict';

/**
 * The agent monitor (12 Dec 2026, the owner: "a designed popup or exclusive agent monitor to see the progress of the
 * work, how many it did in total ... so the user can relax until the boring task is done").
 *
 * A small card in the corner, over every window, while an agent task runs: what it is doing, the counts, and the one
 * press it needs when it needs one. It never takes the keyboard (its window cannot be focused) and runs no script: each
 * button is a link to an address that does not exist, which the main process catches. Folded, it is one small pill.
 */

const ADDRESS = 'https://agent.fyx.invalid/';
const W = 330;
const PILL_W = 236;

const safe = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const STYLE = `html,body{margin:0;overflow:hidden;background:transparent;user-select:none;font:500 13px/1.35 "Segoe UI Variable","Segoe UI",system-ui,sans-serif;color:#f2f2f7}
a{color:inherit;text-decoration:none;cursor:pointer}
.card{margin:6px;padding:12px;border-radius:18px;background:#1c1c1e;border:1px solid rgba(255,255,255,.12);box-shadow:0 12px 36px rgba(0,0,0,.5)}
.top{display:flex;align-items:center;gap:8px}
.mk{flex:none;display:grid;place-items:center;width:22px;height:22px;border-radius:7px;background:#fff;font:800 12px/1 "Segoe UI Variable","Segoe UI",sans-serif;color:#e8572a}
.top b{flex:1;font-weight:650;color:#fff;font-size:13.5px}
.st{flex:none;padding:3px 8px;border-radius:99px;font-size:11px;font-weight:650;background:#2c2c2e;color:#aeaeb2}
.st.run{background:rgba(94,92,230,.22);color:#b6b4ff}.st.need{background:rgba(255,159,10,.2);color:#ffb340}.st.done{background:rgba(48,209,88,.18);color:#5ee07f}.st.stop{background:rgba(255,69,58,.18);color:#ff7a70}
.x{flex:none;width:24px;height:24px;display:grid;place-items:center;border-radius:50%;color:#8e8e93;font-size:13px}.x:hover{background:#2c2c2e;color:#fff}
.bar{height:6px;margin:11px 0 10px;border-radius:9px;background:#2c2c2e;overflow:hidden}.bar i{display:block;height:100%;border-radius:9px;background:#5e5ce6}
.nums{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.nums div{padding:7px 4px 6px;border-radius:11px;background:#2c2c2e;text-align:center}
.nums b{display:block;font-size:17px;font-weight:700;color:#fff;line-height:1.1}.nums small{font-size:10.5px;color:#8e8e93}
.nums .ok b{color:#5ee07f}.nums .bad b{color:#ff7a70}
.now{margin:10px 2px 0;color:#aeaeb2;font-size:12px}
.ask{margin:10px 0 0;padding:10px;border-radius:12px;background:rgba(255,159,10,.12);border:1px solid rgba(255,159,10,.35)}
.ask .job{display:block;font-weight:650;color:#fff;margin:0 0 3px}.ask p{margin:0;color:#e5e5ea;font-size:12.5px}
.row{display:flex;gap:6px;margin:10px 0 0}.row .b{flex:1}
.b{display:flex;align-items:center;justify-content:center;min-height:32px;padding:0 10px;border-radius:10px;background:#2c2c2e;font-weight:600;white-space:nowrap}
.b:hover{background:#3a3a3c}.b.main{background:#0a84ff;color:#fff}.b.main:hover{background:#3a9bff}.b.warn{color:#ff7a70}
.pill{position:fixed;inset:4px;display:flex;align-items:center;gap:8px;padding:0 12px 0 6px;border-radius:99px;background:#1c1c1e;border:1px solid rgba(255,255,255,.14);box-shadow:0 6px 20px rgba(0,0,0,.45)}
.pill b{flex:1;font-weight:600;white-space:nowrap;overflow:hidden}.pill .dot{width:8px;height:8px;border-radius:50%;background:#5e5ce6}.pill .dot.need{background:#ff9f0a}.pill .dot.done{background:#30d158}`;

const BUTTON = {
    continue: ['Continue', 'b main'],
    skip: ['Skip this one', 'b'],
    send: ['Send it', 'b main'],
    'sent-yes': ['It went through', 'b main'],
    'sent-no': ['It didn’t', 'b'],
};

/** The state word and its tone for a task's state. */
function stateOf(v) {
    return {
        finding: ['Looking', 'run'], running: ['Working', 'run'], waiting: ['Needs you', 'need'], paused: ['Paused', ''],
        done: ['Finished', 'done'], stopped: ['Stopped', 'stop'], failed: ['Stopped', 'stop'],
    }[v.state] || ['', ''];
}

/**
 * The page for a task as the store shows it (lib/missions view()), folded or open.
 * @param {object} v the task view
 * @param {boolean} folded
 */
function monitorHtml(v, folded) {
    const link = (a, label, cls = 'b') => `<a class="${cls}" href="${ADDRESS}${encodeURIComponent(a)}" draggable="false">${label}</a>`;
    const [word, tone] = stateOf(v);
    const c = v.counts || {};
    const flow = v.kind === 'flow';
    if (folded) {
        const say = v.state === 'waiting' ? 'Needs you' : v.state === 'done' ? (flow ? 'Finished' : `Applied to ${c.sent}`) : `${safe(v.title)} · ${c.done || 0}/${c.picked || 0}`;
        return `<!doctype html><meta charset="utf-8"><style>${STYLE}</style><a class="pill" href="${ADDRESS}open" draggable="false"><i class="mk">F</i><b>${say}</b><i class="dot ${tone}"></i></a>`;
    }
    const pct = c.picked ? Math.round(((c.done || 0) / c.picked) * 100) : v.state === 'finding' ? 8 : 0;
    const nums = flow
        ? `<div class="nums"><div><b>${c.picked || 0}</b><small>Steps</small></div><div class="ok"><b>${c.sent || 0}</b><small>Done</small></div><div><b>${c.skipped || 0}</b><small>Skipped</small></div><div class="bad"><b>${(c.failed || 0) + (c.closed || 0)}</b><small>Didn’t work</small></div></div>`
        : `<div class="nums"><div><b>${c.found || 0}</b><small>Found</small></div><div class="ok"><b>${c.sent || 0}</b><small>Applied</small></div><div><b>${c.skipped || 0}</b><small>Skipped</small></div><div class="bad"><b>${(c.failed || 0) + (c.closed || 0)}</b><small>Not sent</small></div></div>`;
    let middle = `<p class="now">${safe(v.now || '')}</p>`;
    if (v.ask) {
        const buttons = (v.ask.buttons || []).filter((b) => BUTTON[b]).map((b) => link(b, BUTTON[b][0], BUTTON[b][1])).join('');
        middle = `<div class="ask">${v.ask.job ? `<span class="job">${safe(v.ask.job)}</span>` : ''}<p>${safe(v.ask.line)}</p><div class="row">${buttons}</div></div>`;
    }
    const live = ['finding', 'running', 'waiting', 'paused'].includes(v.state);
    const controls = live
        ? `<div class="row">${v.state === 'paused' ? link('resume', 'Continue') : link('pause', 'Pause')}${link('stop', 'Stop', 'b warn')}${link('app', 'Open in Fyx')}</div>`
        : `<div class="row">${link('app', 'See the list', 'b main')}${link('close', 'Close')}</div>`;
    return `<!doctype html><meta charset="utf-8"><style>${STYLE}</style><div class="card"><div class="top"><i class="mk">F</i><b>${safe(v.title)}</b><span class="st ${tone}">${word}</span>${link('fold', '&#x2013;', 'x')}</div><div class="bar"><i style="width:${Math.max(2, Math.min(100, pct))}%"></i></div>${nums}${middle}${controls}</div>`;
}

/** What was pressed, from the link's address; undefined for any other address. */
const monitorTapped = (url) => (String(url).startsWith(ADDRESS) ? decodeURIComponent(String(url).slice(ADDRESS.length)) : undefined);

/** Bottom right of the work area, clear of the taskbar. */
function monitorPlace(area, size) {
    return { x: Math.round(area.x + area.width - size.width - 14), y: Math.round(area.y + area.height - size.height - 14), width: size.width, height: size.height };
}

module.exports = { monitorHtml, monitorTapped, monitorPlace, ADDRESS, W, PILL_W, BUTTON };
