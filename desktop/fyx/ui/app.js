'use strict';

/* The card: today's work and to-dos, a bar to tell Fyx something, its settings, and the "Hey Fyx" check. Everything
   it shows is escaped: task names come from what the person typed or said. */

const content = document.getElementById('content');
if (new URLSearchParams(location.search).get('snapshot')) {
    document.body.classList.add('snap');
}
/** The desktop widget runs this same page, laid out small and always there. */
const IS_WIDGET = new URLSearchParams(location.search).get('widget') === '1';
if (IS_WIDGET) {
    document.body.classList.add('widget');
}

let state = { mode: 'today', data: null, auto: false, shortcut: '', toast: null, answer: null, voice: null, wake: null };
let idleTimer;
let recorder;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ICONS = {
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
    stop: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 7v6M12 17h.01"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>',
    scan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><rect x="8.5" y="8.5" width="7" height="7" rx="1.5"/></svg>',
    expand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>',
    paused: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="7" y="5" width="3.6" height="14" rx="1.2"/><rect x="13.4" y="5" width="3.6" height="14" rx="1.2"/></svg>',
};
const live = () => recorder && recorder.state === 'recording';
const THEMES = [
    { id: 'standard', label: 'Standard' },
    { id: 'mono', label: 'Mono' },
    { id: 'sunset', label: 'Sunset' },
    { id: 'glass', label: 'Liquid glass' },
];

/** The chosen look, on the whole page: standard needs no attribute. */
function applyTheme(theme) {
    if (theme && theme !== 'standard') {
        document.documentElement.dataset.theme = theme;
    } else {
        delete document.documentElement.dataset.theme;
    }
    if (theme === 'glass') {
        void loadWall();
    }
}

// ---- Liquid glass: the real wallpaper behind the card, blurred, lined up with where the window sits ----
const wallEl = document.getElementById('wall');
let wall;
let geometry = { x: 0, y: 0 };

async function loadWall() {
    if (!wall) {
        wall = (await window.fyx.wallpaper()) || null;
        if (wall) {
            wallEl.style.backgroundImage = `url("${wall.url}")`;
            wallEl.style.backgroundSize = `${wall.width}px ${wall.height}px`;
            document.documentElement.dataset.wall = wall.light ? 'light' : 'dark';
        }
    }
    placeWall();
}

function placeWall() {
    // The card sits 5px into its window (the frame and its edge); the layer reaches 40px past the card for the blur.
    wallEl.style.backgroundPosition = `${-(geometry.x + 5) + 40}px ${-(geometry.y + 5) + 40}px`;
}

window.fyx.onGeometry((g) => {
    geometry = g;
    placeWall();
});

// ---- Fyx's moods: awake when called, listening, thinking, speaking; the orb and the edge follow them ----
let moodTimer;
function mood(m) {
    clearTimeout(moodTimer);
    document.body.dataset.mood = m || '';
    if (m === 'awake') {
        moodTimer = setTimeout(() => document.body.dataset.mood === 'awake' && mood(''), 1500);
    }
}
const setLevel = (v) => document.body.style.setProperty('--lvl', Math.max(0, Math.min(1, v)).toFixed(3));

// ---- Speaking: sentences arrive one by one and play back to back; the orb moves with the voice ----
let audio;
let analyser;
let speakId = -1;
let queue = [];
let lastArrived = true;
let playing = null;

async function speak(text) {
    if (!text || !state.data?.talk) {
        return;
    }
    stopSpeaking();
    const res = await window.fyx.speak(text);
    if (!res.ok) {
        return;
    }
    speakId = res.id;
    lastArrived = false;
    state.caption = text;
    mood('thinking');
}

function stopSpeaking() {
    window.fyx.stopSpeech();
    speakId = -1;
    queue = [];
    lastArrived = true;
    try {
        playing?.stop();
    } catch {
        // Already ended.
    }
    playing = null;
    if (document.body.dataset.mood === 'speaking') {
        mood('');
    }
}

window.fyx.onSpeech(({ id, wav, last }) => {
    if (id !== speakId) {
        return;
    }
    if (wav) {
        queue.push(wav);
    }
    lastArrived = !!last;
    void playNext();
});

async function playNext() {
    if (playing) {
        return;
    }
    const next = queue.shift();
    if (!next) {
        if (lastArrived && document.body.dataset.mood === 'speaking') {
            mood('');
        }
        return;
    }
    audio ??= new AudioContext();
    if (!analyser) {
        analyser = audio.createAnalyser();
        analyser.fftSize = 512;
        analyser.connect(audio.destination);
    }
    const bytes = new Uint8Array(next);
    const buffer = await audio.decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(analyser);
    playing = source;
    mood('speaking');
    source.onended = () => {
        playing = null;
        void playNext();
    };
    source.start();
    const samples = new Float32Array(analyser.fftSize);
    const follow = () => {
        if (playing !== source) {
            setLevel(0);
            return;
        }
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const v of samples) {
            sum += v * v;
        }
        setLevel(Math.sqrt(sum / samples.length) * 4);
        requestAnimationFrame(follow);
    };
    follow();
}

function themePicker(current) {
    return `<div class="field"><span>Look</span><div class="themes" role="radiogroup" aria-label="Look">${THEMES.map(
        (t) => `<button class="swatch ${t.id} ${t.id === (current || 'standard') ? 'on' : ''}" role="radio" aria-checked="${t.id === (current || 'standard')}" data-act="theme" data-v="${t.id}"><i aria-hidden="true"></i><span>${t.label}</span></button>`,
    ).join('')}</div></div>`;
}
const time = (at) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** FreeAgentCoder's mark, the same path as media/icon.svg: two brackets round a square. */
const MARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="b1" d="M3 3h13v4H7v9H3z"/><path class="b2" d="M21 21H8v-4h9V8h4z"/><path class="c" d="M10 10h4v4h-4z"/></svg>';

/** Fyx itself: the mark on its tile with a living aura. Tap to talk; tap again while it speaks to stop it. */
function orb() {
    return `<button class="orb" data-act="orb" title="Talk to Fyx" aria-label="Talk to Fyx"><span class="aura" aria-hidden="true"></span><span class="logo">${MARK}</span></button>`;
}

function header() {
    return `<div class="top">
        ${orb()}
        <span class="spacer"></span>
        <button class="icon" data-act="settings" title="Settings" aria-label="Settings">${ICONS.gear}</button>
        <button class="icon" data-act="close" title="Close (Esc)" aria-label="Close">${ICONS.close}</button>
    </div>`;
}

function footer() {
    return `<div class="foot">by FreeAgentCoder${state.shortcut ? ` · ${esc(state.shortcut)} from anywhere` : ''}</div>`;
}

const FOCUS_MS = 25 * 60 * 1000;
const mmss = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
const clockText = (d) => `${d.date} · ${time(Date.now())}`;

/** When a to-do is due, said the way a person would, and kept current while the card is open. */
function dueLabel(at) {
    const left = at - Date.now();
    if (left < -60000) {
        return 'overdue';
    }
    if (left < 60 * 60 * 1000) {
        return `in ${Math.max(1, Math.round(left / 60000))} min`;
    }
    return time(at);
}

/** Today's progress as a ring: it fills from where it was, so a tick is seen to count. */
function ring(done, total) {
    const c = 2 * Math.PI * 17;
    const to = c * (1 - (total ? done / total : 0));
    const from = state.ringAt ?? c;
    state.ringAt = to;
    return `<div class="progress ${total && done === total ? 'all' : ''}" title="${done} of ${total} done today">
        <svg viewBox="0 0 44 44" aria-hidden="true"><circle class="track" cx="22" cy="22" r="17"/><circle class="value" cx="22" cy="22" r="17" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${from.toFixed(1)}" data-to="${to.toFixed(1)}"/></svg>
        <span><b>${done}</b>/${total}</span></div>`;
}

/** The one thing to do now, with a focus timer: start it and the card counts down with you. */
function nowCard(d) {
    const f = d.focus;
    if (!f) {
        return `<div class="now empty rise"><div class="now-label">Now</div><div class="now-text">Nothing planned yet</div>
            <p class="said">Add the first thing below, or say it. Fyx turns it into a plan.</p></div>`;
    }
    const run = state.focus && state.focus.id === f.id ? state.focus : null;
    const left = run ? (run.paused ? run.left : Math.max(0, run.endsAt - Date.now())) : 0;
    const timer = run
        ? `<span class="ftime" id="ftime">${mmss(left)}</span>
           <button class="mini" data-act="${run.paused ? 'resume' : 'pause'}">${run.paused ? 'Resume' : 'Pause'}</button><button class="mini" data-act="stopfocus">Stop</button>`
        : `<button class="btn primary small" data-act="focus" data-id="${esc(f.id)}">${ICONS.play}Focus 25 min</button>`;
    return `<div class="now rise ${run ? (run.paused ? 'running paused' : 'running') : ''}">
        <div class="now-label"><span class="live-dot"></span>Now${f.pinned ? ' · your pick' : ''}</div>
        <div class="now-text">${esc(f.text)}</div>
        ${f.dueAt ? `<div class="due" data-due="${f.dueAt}">${esc(dueLabel(f.dueAt))}</div>` : ''}
        <div class="now-row">${timer}<span class="spacer"></span>
          ${f.agent === 'working' ? '' : `<button class="mini" data-act="doit" data-id="${esc(f.id)}" title="Hand it to FreeAgentCoder">Do it</button>`}
          <button class="btn ghost small" data-act="toggle" data-id="${esc(f.id)}">${ICONS.check}Done</button></div>
        ${run ? `<div class="fbar"><i id="fbar" data-width="${(100 * (1 - left / run.total)).toFixed(1)}"></i></div>` : ''}
    </div>`;
}

function taskRow(t, i) {
    const agent =
        t.agent === 'working'
            ? '<span class="agent working"><span class="spin"></span>FreeAgentCoder is on it</span>'
            : t.agent === 'done'
              ? '<span class="agent done">done by FreeAgentCoder</span>'
              : t.agent === 'stopped'
                ? '<span class="agent stopped">stopped · see VS Code</span>'
                : '';
    const due = t.dueAt && !t.done ? `<span class="due" data-due="${t.dueAt}">${esc(dueLabel(t.dueAt))}</span>` : '';
    const acts = t.done ? '' : `<button class="mini" data-act="pin" data-id="${esc(t.id)}" title="Make it the one to do now">Now</button>${t.agent === 'working' ? '' : `<button class="mini" data-act="doit" data-id="${esc(t.id)}" title="Hand it to FreeAgentCoder">Do it</button>`}`;
    return `<div class="item todo rise ${t.done ? 'done' : ''} ${t.agent === 'working' ? 'busy' : ''}" data-delay="${140 + i * 35}" data-row="${esc(t.id)}">
        <button class="check" data-act="toggle" data-id="${esc(t.id)}" aria-label="${t.done ? 'Mark not done' : 'Mark done'}"></button>
        <span class="stack"><span class="text" title="${esc(t.text)}">${esc(t.text)}</span>${agent || due ? `<span class="meta">${agent}${due}</span>` : ''}</span>
        <span class="acts">${acts}<button class="mini" data-act="remove" data-id="${esc(t.id)}" aria-label="Remove">×</button></span></div>`;
}

/** The coding side of the day, kept small: a paused task, what was finished, the projects as chips. */
function codingBlock(d) {
    if (!d.pickUp && !d.finished.length && !d.projects.length) {
        return '';
    }
    const pick = d.pickUp
        ? `<div class="pickup rise"><span class="stack"><span class="text" title="${esc(d.pickUp.prompt)}">${esc(d.pickUp.prompt)}</span><span class="meta">Paused in ${esc(d.pickUp.project)} · ${esc(d.pickUp.when)}</span></span>
           <button class="btn primary small" data-act="continue">Continue</button></div>`
        : '';
    const yday = d.finished.length
        ? `<div class="yday"><span class="tick">${ICONS.check}</span><span class="text" title="${esc(d.finished[0].prompt)}">${esc(d.finished[0].prompt)}</span><span class="sub">${d.finished.length > 1 ? `+${d.finished.length - 1} more` : esc(d.finished[0].project)}</span></div>`
        : '';
    const chips = d.projects.length
        ? `<div class="pchips">${d.projects
              .map((p, i) => `<button class="pchip" data-act="open" data-i="${i}" title="${esc([p.branch, p.note].filter(Boolean).join(' · ') || 'Open in VS Code')}"><span class="dot ${p.changes ? 'dirty' : ''}"></span>${esc(p.name)}${p.changes ? `<span class="badge">${p.changes}</span>` : ''}</button>`)
              .join('')}</div>`
        : '';
    return `<div class="label">Coding</div>${pick}${yday}${chips}`;
}

/** Desktop: Fyx does it on this computer and offers coding work as a button. VS Code: straight to FreeAgentCoder. */
function targetSwitch() {
    const t = state.data?.target === 'vscode' ? 'vscode' : 'desktop';
    return `<div class="target" role="radiogroup" aria-label="Where it goes">
        <button role="radio" aria-checked="${t === 'desktop'}" class="${t === 'desktop' ? 'on' : ''}" data-act="target" data-v="desktop" title="Fyx does it on this computer">Desktop</button>
        <button role="radio" aria-checked="${t === 'vscode'}" class="${t === 'vscode' ? 'on' : ''}" data-act="target" data-v="vscode" title="Goes straight to FreeAgentCoder in VS Code">VS Code</button></div>`;
}

function askBox(placeholder) {
    const on = live();
    if (state.data?.target === 'vscode') {
        placeholder = 'What should FreeAgentCoder build or fix?';
    }
    return `${targetSwitch()}<div class="ask"><input id="ask" type="text" placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false" aria-label="${esc(placeholder)}">
        <button class="lens" data-act="capture" title="Show it: pick part of your screen for FreeAgentCoder (Ctrl+Alt+S)" aria-label="Show part of your screen">${ICONS.scan}</button>
        <button class="mic ${on ? 'on' : ''}" id="mic" title="${on ? 'Stop listening' : 'Speak'}" aria-label="${on ? 'Stop listening' : 'Speak'}">${on ? ICONS.stop : ICONS.mic}</button></div>`;
}

/** What the voice is doing, always said: listening (with the sound it hears and the time), stopped, understanding. */
function voiceStrip() {
    const v = state.voice;
    if (!v) {
        return '';
    }
    if (v.step === 'listening') {
        return `<div class="voice live" role="status"><span class="pulse"></span><span class="vtext">Listening… <span class="vhint">${v.heard ? 'stops when you pause' : 'say what you need'}</span></span>
            <span class="meter" aria-hidden="true">${'<i></i>'.repeat(5)}</span><span class="vtime" id="vtime">0:00</span></div>`;
    }
    return `<div class="voice" role="status"><span class="spin"></span><span class="vtext">${esc(v.text)}</span></div>`;
}

function answerBlock() {
    const a = state.answer;
    if (!a) {
        return '';
    }
    const said = a.said ? `<div class="said">You said “${esc(a.said)}”</div>` : '';
    const reply = a.reply ? `<p class="reply">${esc(a.reply)}</p>` : '';
    const did = a.results?.length
        ? `<ul class="did">${a.results
              .map((r, i) => `<li class="${r.ok ? 'ok' : 'no'}"><span class="tick">${r.ok ? ICONS.check : ICONS.alert}</span><span>${esc(r.text)}${r.suggest ? ` <button class="mini send" data-act="suggest" data-i="${i}">Send to VS Code</button>` : ''}</span></li>`)
              .join('')}</ul>`
        : '';
    return `<div class="answer rise">${said}${reply}${did}${a.smart === false ? '<div class="said">Add a free Groq key in Settings and I understand much more.</div>' : ''}</div>`;
}

function toast() {
    return state.toast ? `<div class="toast rise ${state.toast.warn ? 'warn' : ''}">${esc(state.toast.text)}</div>` : '';
}

function reconnectNote(d) {
    return d.linked === false
        ? '<div class="toast warn rise">VS Code is not connected yet. In VS Code press <b>Ctrl+Shift+P</b> and run <b>Developer: Reload Window</b> once, so Fyx can send it work and show your projects.</div>'
        : '';
}

/** The desktop widget: the time, today's progress, the one thing to do now, what is next, and a line to ask. */
function widgetView(d) {
    const done = d.counts.doneToday;
    const total = d.counts.open + done;
    const next = d.todos.filter((t) => !t.done && (!d.focus || t.id !== d.focus.id)).slice(0, 4);
    const on = live();
    return `<div class="wtop">${orb()}<div class="wclock"><b id="wclock">${esc(time(Date.now()))}</b><span>${esc(d.date)}</span></div>
          <span class="spacer"></span>${total ? ring(done, total) : ''}</div>
        ${state.caption ? `<p class="summary caption">${esc(state.caption)}</p>` : ''}
        ${nowCard(d)}
        ${next.length ? `<div class="list wlist">${next.map(taskRow).join('')}</div>` : '<div class="wlist"></div>'}
        ${voiceStrip()}${answerBlock()}
        <div class="wbar"><button class="lens" data-act="capture" title="Show it: pick part of your screen (Ctrl+Alt+S)" aria-label="Show part of your screen">${ICONS.scan}</button>
          <div class="ask"><input id="ask" type="text" placeholder="Ask or add…" autocomplete="off" spellcheck="false" aria-label="Ask Fyx or add a to-do">
          <button class="mic ${on ? 'on' : ''}" id="mic" title="${on ? 'Stop listening' : 'Speak'}" aria-label="${on ? 'Stop listening' : 'Speak'}">${on ? ICONS.stop : ICONS.mic}</button></div>
          <button class="icon" data-act="expand" title="Open the full card" aria-label="Open the full card">${ICONS.expand}</button></div>
        <div class="grip" id="grip" title="Drag to resize"></div>`;
}

function todayView(d) {
    const done = d.counts.doneToday;
    const total = d.counts.open + done;
    const rest = d.todos.filter((t) => !d.focus || t.id !== d.focus.id);
    const line = total ? (d.counts.open ? `${done} of ${total} done today` : `All ${total} done today. Nice work.`) : d.summary;
    return `${header()}
        <div class="hero"><div class="hero-text"><div class="eyebrow"><span class="live-dot"></span><span id="clock">${esc(clockText(d))}</span></div>
          <h1 class="hello">${esc(d.greeting)}</h1><p class="summary ${state.caption ? 'caption' : ''}">${esc(state.caption || line)}</p></div>${total ? ring(done, total) : ''}</div>
        ${reconnectNote(d)}${nowCard(d)}
        ${rest.length ? `<div class="label">Today ${d.counts.open > (d.focus ? 1 : 0) ? `<span class="count">${d.counts.open - (d.focus ? 1 : 0)} more</span>` : ''}</div><div class="list">${rest.map(taskRow).join('')}</div>` : ''}
        ${codingBlock(d)}
        ${askBox('Add a to-do, or ask Fyx anything…')}${voiceStrip()}${answerBlock()}
        <div class="hint"><span><kbd>Enter</kbd> Fyx does it · <kbd>Ctrl+Enter</kbd> VS Code</span></div>${toast()}${footer()}`;
}

function barView(d) {
    const first = d.projects[0];
    const chips = [
        first && { label: `Run ${first.name}`, text: `run ${first.name}` },
        { label: 'Open File Explorer', text: 'open file explorer' },
        { label: 'Remind me in 30 min…', fill: 'Remind me in 30 minutes to ' },
        { label: 'Search the web…', fill: 'Search ' },
    ].filter(Boolean);
    state.chips = chips;
    return `${header()}<h1>What should Fyx do?</h1><p class="summary">Open apps and folders, look things up, remember things, or send work to FreeAgentCoder. Type or speak.</p>
        ${reconnectNote(d)}${askBox('Open Spotify, remind me at 5 to call…, run packlight')}${voiceStrip()}${answerBlock()}
        <div class="chips">${chips.map((c, i) => `<button class="chip rise" data-delay="${40 + i * 30}" data-act="chip" data-i="${i}">${esc(c.label)}</button>`).join('')}</div>
        <div class="hint"><span><kbd>Enter</kbd> to do it · <kbd>Esc</kbd> to close</span><button class="mini" data-act="today">Today's card</button></div>${toast()}${footer()}`;
}

function keysBlock(s) {
    const k = s.keys || {};
    const shared = [k.groq && `${k.groq} Groq`, k.gemini && `${k.gemini} Gemini`].filter(Boolean).join(' · ');
    const from = shared
        ? `<div class="keyrow ok"><span class="tick">${ICONS.check}</span><span>Using your FreeAgentCoder keys: <b>${esc(shared)}</b>. Kept encrypted; they follow your keys in VS Code.</span></div>`
        : `<div class="keyrow"><span>Use the keys you already added to FreeAgentCoder: VS Code asks you once, then Fyx keeps them encrypted.</span><button class="btn ghost" data-act="sharekeys">Use my keys</button></div>`;
    const own = k.own
        ? `<div class="keyrow"><span>Your own Groq key here: ····${esc(k.own)}</span><button class="mini" data-act="removekey">Remove</button></div>`
        : `<details class="ownkey"><summary>Or paste a Groq key just for Fyx</summary><input type="password" id="groq" placeholder="gsk_…" autocomplete="off"></details>`;
    return `<div class="field"><span>Voice and smarts</span>${from}${own}
        <small>Speech becomes text with Whisper and requests are understood by an open model (gpt-oss), on Groq's free tier; Gemini helps when Groq is busy.</small></div>`;
}

const SHOT_ASKS = ['Fix this error', 'Build this', 'Make it look like this', 'Explain this'];

/** What was picked on screen, shown before anything leaves: what to do with it, and in which project. */
function showView(d) {
    const s = state.shot;
    const folder = state.shotFolder ?? d.projects[0]?.folder ?? '';
    return `${header()}<h1>What should FreeAgentCoder do with this?</h1>
        <div class="shot rise"><img src="${esc(s.preview)}" alt="The part of your screen you picked"></div>
        ${s.from ? `<div class="said from">Seen in ${esc(s.from)}</div>` : ''}
        <div class="chips">${SHOT_ASKS.map((q) => `<button class="chip ${state.shotAsk === q ? 'on' : ''}" data-act="shotask" data-v="${esc(q)}">${esc(q)}</button>`).join('')}</div>
        <div class="ask"><input id="ask" type="text" placeholder="Or say exactly what you want…" autocomplete="off" spellcheck="false" aria-label="What should FreeAgentCoder do?">
          <button class="mic ${live() ? 'on' : ''}" id="mic" title="Speak" aria-label="Speak">${live() ? ICONS.stop : ICONS.mic}</button></div>${voiceStrip()}
        ${d.projects.length ? `<div class="label">In which project</div><div class="pchips">${d.projects.map((p) => `<button class="pchip ${p.folder === folder ? 'on' : ''}" data-act="shotproject" data-f="${esc(p.folder)}">${esc(p.name)}</button>`).join('')}<button class="pchip ${folder === '' ? 'on' : ''}" data-act="shotproject" data-f="">The open window</button></div>` : ''}
        ${answerBlock()}
        <div class="right"><button class="btn ghost" data-act="retake">Take again</button><button class="btn primary" data-act="sendshot">Send to FreeAgentCoder</button></div>${toast()}${footer()}`;
}

function talkBlock(s) {
    if (!s.voiceReady) {
        const pct = state.voiceDl ?? (s.voiceProgress >= 0 ? s.voiceProgress : null);
        return `<div class="field"><span>Talk to me</span><div class="keyrow"><span>Fyx greets you when the laptop opens and answers out loud, in a natural voice that runs on this computer (about 330 MB, once).</span>
            <button class="btn primary small" data-act="getvoice" ${pct !== null ? 'disabled' : ''}>${pct !== null ? `Getting it… ${pct}%` : 'Get the voice'}</button></div></div>`;
    }
    return `<div class="field"><span>Talk to me</span>
        <label class="toggle"><span>Greet me and answer out loud</span><input type="checkbox" id="t-talk" ${s.talk ? 'checked' : ''}></label>
        <div class="pchips">${s.voices.map((v) => `<button class="pchip ${v.id === s.voiceName ? 'on' : ''}" data-act="voice" data-v="${esc(v.id)}" title="${esc(v.note)}">${esc(v.name)}</button>`).join('')}<button class="mini" data-act="voicetry">Hear it</button></div></div>`;
}

function widgetBlock(s) {
    const sizes = { s: 'Small', m: 'Medium', l: 'Large' };
    return `<div class="field"><span>Desktop widget</span>
        <label class="toggle"><span>Keep Fyx on my desktop</span><input type="checkbox" id="t-widget" ${s.widget ? 'checked' : ''}></label>
        ${s.widget ? `<div class="toggle"><span>Size <small class="state">or drag its corner</small></span><span class="target">${Object.entries(sizes).map(([k, label]) => `<button class="${s.widgetSize === k ? 'on' : ''}" data-act="wsize" data-v="${k}">${label}</button>`).join('')}</span></div>
          <label class="toggle"><span>Always on top</span><input type="checkbox" id="t-wtop" ${s.widgetOnTop ? 'checked' : ''}></label>` : ''}</div>`;
}

/** The switches take effect as they are flipped: what they say is what Fyx does. */
async function saveSwitches() {
    const s = state.settings || {};
    const on = (id, fallback) => document.getElementById(id)?.checked ?? fallback;
    await window.fyx.saveToggles({ showOnOpen: on('t-open', s.showOnOpen), startAtLogin: on('t-login', s.startAtLogin), wakeWord: s.wakeWord, widget: on('t-widget', s.widget), widgetOnTop: on('t-wtop', s.widgetOnTop), talk: on('t-talk', s.talk) });
    state.data = await window.fyx.today();
    await render();
}

const greetWords = () => (state.data?.name ? `Hi ${state.data.name}, this is how I sound.` : 'Hi, this is how I sound.') + ' How was your day?';

function wakeRow(s) {
    if (!s.windows) {
        return '';
    }
    const on = s.wakeWord && s.wakeState === 'listening';
    const status = s.wakeWord ? (on ? `On · listening on this computer only${s.wakeThreshold ? ` · set to your voice` : ''}` : s.wakeState === 'starting' ? 'Starting…' : s.wakeState === 'off' || s.wakeState === 'stopped' ? 'On, but the listener stopped: set it up again' : `On, but it can't listen: ${s.wakeState}`) : 'Off · say it, and Fyx opens listening, from anywhere';
    return `<div class="toggle wake"><span>“Hey Fyx”<small class="state">${esc(status)}</small></span>
        ${s.wakeWord ? '<span class="pair"><button class="mini" data-act="waketest">Set up again</button><button class="mini" data-act="wakeoff">Turn off</button></span>' : '<button class="btn primary small" data-act="waketest">Set up</button>'}</div>`;
}

function settingsView(s) {
    return `${header()}<h1>Settings <span class="ver">Fyx ${esc(s.version)}</span></h1>
        <label class="toggle"><span>Show when I open the laptop</span><input type="checkbox" id="t-open" ${s.showOnOpen ? 'checked' : ''}></label>
        <label class="toggle"><span>Start with my computer</span><input type="checkbox" id="t-login" ${s.startAtLogin ? 'checked' : ''}></label>
        ${themePicker(s.theme)}${talkBlock(s)}${widgetBlock(s)}${wakeRow(s)}${keysBlock(s)}
        <div class="right"><button class="btn ghost" data-act="back">Back</button><button class="btn primary" data-act="save">Save</button></div>${toast()}`;
}

/** "Hey Fyx" set up the way Siri does it: what it is, the person's voice three times, then a real try. */
function wakeView() {
    const w = state.wake;
    const level = Math.min(100, Math.round((w.level / 60) * 100));
    const sound = `<div class="level"><span>Microphone</span><span class="bar"><i data-width="${level}"></i></span><span class="sub">${w.level > 6 ? 'I can hear you' : 'Waiting for sound…'}</span></div>`;
    if (w.step === 'intro') {
        return `${header()}<div class="setup"><div class="sorb" aria-hidden="true"><span></span></div>
            <h1>Set up “Hey Fyx”</h1>
            <p class="summary">Say “Hey Fyx” from anywhere and Fyx opens, already listening, so you can ask without touching anything. Like Siri, it learns your voice first: you'll say it three times.</p>
            <p class="said">It listens on this computer only, for that phrase only. Nothing is recorded or sent until you say it.</p>
            ${w.ready ? sound : '<p class="said">Starting the listener…</p>'}
            ${w.error ? `<p class="reply warn-text">${esc(w.error)}</p>` : ''}
            <div class="right"><button class="btn ghost" data-act="wakeskip">Not now</button><button class="btn primary" data-act="wakebegin" ${w.ready ? '' : 'disabled'}>Continue</button></div></div>`;
    }
    if (w.step === 'done') {
        return `${header()}<div class="setup"><div class="sorb done" aria-hidden="true"><span>${ICONS.check}</span></div>
            <h1>“Hey Fyx” is ready</h1>
            <p class="summary">Try it now: say <b>“Hey Fyx”</b>, wait for the card, then <b>“open file explorer”</b>.</p>
            <div class="right"><button class="btn primary" data-act="wakedone">Done</button></div></div>`;
    }
    const n = w.tries.length;
    const last = w.tries[n - 1];
    const prompts = ['Say “Hey Fyx”', 'Again: “Hey Fyx”', 'Once more: “Hey Fyx”'];
    const stuck = w.since && Date.now() - w.since > 15000 && !n
        ? `<p class="said">${w.everHeard ? 'I hear you, but not the phrase yet. Try “Hey Fix”, a little slower and closer to the microphone.' : 'No sound reaches me. Check Windows Settings → Privacy & security → Microphone, and which microphone is the default.'}</p>`
        : '';
    return `${header()}<div class="setup"><div class="sorb live" aria-hidden="true"><span></span></div>
        <div class="steps">${[0, 1, 2].map((i) => `<i class="${i < n ? 'done' : i === n ? 'now' : ''}"></i>`).join('')}</div>
        <h1>${prompts[Math.min(n, 2)]}</h1>
        <p class="summary">${last ? (last.ok ? `Got it (${Math.round(last.confidence * 100)}% sure).` : `Close (${Math.round(last.confidence * 100)}%): I'll learn from that.`) : 'Speak normally, as you would to a person across the desk.'}</p>
        ${sound}${stuck}
        <div class="right"><button class="btn ghost" data-act="wakeskip">Cancel</button></div></div>`;
}

async function render() {
    const d = state.data;
    if (!d) {
        return;
    }
    const box = document.getElementById('ask');
    const typing = box ? { value: box.value, focused: document.activeElement === box } : null;
    if (state.mode === 'settings') {
        state.settings = await window.fyx.settings();
        content.innerHTML = settingsView(state.settings);
    } else if (state.mode === 'waketest') {
        content.innerHTML = wakeView();
    } else if (state.mode === 'show' && state.shot) {
        content.innerHTML = showView(d);
    } else if (IS_WIDGET) {
        content.innerHTML = widgetView(d);
    } else {
        content.innerHTML = state.mode === 'bar' ? barView(d) : todayView(d);
    }
    // The page's security policy refuses inline style attributes, so sizes and delays are set here.
    content.querySelectorAll('[data-delay]').forEach((el) => (el.style.animationDelay = `${el.dataset.delay}ms`));
    content.querySelectorAll('[data-width]').forEach((el) => (el.style.width = `${el.dataset.width}%`));
    const ask = document.getElementById('ask');
    if (ask && typing) {
        ask.value = typing.value;
    }
    if (ask && !IS_WIDGET && (state.mode === 'bar' || !state.auto || typing?.focused)) {
        // Without preventScroll, focusing the box scrolls the card before the window has grown to fit it.
        ask.focus({ preventScroll: true });
    }
    requestAnimationFrame(() => {
        // The card's whole height (its content may be scrolling inside a window still too short), plus the
        // room for its shadow and border; the window grows to it, up to the screen's height.
        if (!IS_WIDGET) {
            window.fyx.resize(content.scrollHeight + 10);
        }
        content.querySelectorAll('circle.value[data-to]').forEach((c) => c.setAttribute('stroke-dashoffset', c.dataset.to));
        window.scrollTo(0, 0);
        // On a long card, a new answer is scrolled into view rather than left below the fold.
        content.querySelector('.answer, .voice')?.scrollIntoView({ block: 'nearest' });
        window.fyx.painted();
    });
}

function say(text, warn = false) {
    state.toast = text ? { text, warn } : null;
    void render();
}

async function refresh() {
    state.data = await window.fyx.today();
    await render();
}

/** Asks Fyx: the model (or the plain rules) decides, the actions run, and the answer shows what happened. */
async function ask(text, spoken) {
    state.voice = { step: 'thinking', text: spoken ? 'Stopped listening. Understanding…' : 'Understanding…' };
    state.answer = null;
    state.toast = null;
    mood('thinking');
    await render();
    if (state.data?.target === 'vscode') {
        const sent = await window.fyx.toVsCode(text);
        state.voice = null;
        state.answer = { said: spoken ? text : '', results: [{ ok: sent.ok, text: sent.ok ? 'Sent to FreeAgentCoder in VS Code' : sent.text }] };
        await render();
        return sent.ok && setTimeout(() => window.fyx.hide(), 2200);
    }
    const out = await window.fyx.ask(text, { spoken, fallback: state.mode === 'today' || IS_WIDGET ? 'todo' : 'vscode', target: 'desktop' });
    state.voice = null;
    state.answer = { said: spoken ? text : '', reply: out.reply, results: out.results, smart: out.smart };
    if (out.refresh) {
        state.data = await window.fyx.today();
    }
    mood('');
    await render();
    // Said out loud when the person lets Fyx talk.
    void speak(out.reply);
    // Something opened elsewhere: leave the answer up long enough to read, then get out of the way.
    if (out.close && !IS_WIDGET) {
        setTimeout(() => window.fyx.hide(), state.data?.talk ? 6000 : 2600);
    }
}

async function submit(ctrl) {
    const input = document.getElementById('ask');
    const text = input?.value.trim();
    if (!text) {
        return;
    }
    if (ctrl) {
        const sent = await window.fyx.toVsCode(text);
        state.answer = { results: [{ ok: sent.ok, text: sent.ok ? 'Sent to FreeAgentCoder in VS Code' : sent.text }] };
        return render();
    }
    return ask(text, false);
}

/**
 * Follows the microphone: the meter and the clock while it records, and the moment to stop. The room's own noise is
 * measured first, so a fan or traffic does not count as talking (it did: listening never ended). It stops once the
 * person has spoken and paused, after five seconds of nothing, or at ten seconds whatever happens.
 */
function followVoice(stream, stop) {
    const audio = new AudioContext();
    const analyser = audio.createAnalyser();
    analyser.fftSize = 1024;
    audio.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const started = performance.now();
    const room = [];
    let floor = 0.01;
    let heard = false;
    let quietSince = started;
    const tick = () => {
        if (!live()) {
            void audio.close();
            return;
        }
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const v of samples) {
            sum += v * v;
        }
        const rms = Math.sqrt(sum / samples.length);
        const now = performance.now();
        const elapsed = now - started;
        if (elapsed < 350) {
            room.push(rms);
            floor = room.slice().sort((a, b) => a - b)[Math.floor(room.length / 2)] || floor;
        }
        const threshold = Math.max(0.012, floor * 2.4 + 0.006);
        if (elapsed >= 350 && rms > threshold) {
            if (!heard) {
                heard = true;
                state.voice.heard = true;
                const hint = document.querySelector('.vhint');
                if (hint) {
                    hint.textContent = 'stops when you pause';
                }
            }
            quietSince = now;
        }
        const bars = document.querySelectorAll('.meter i');
        const loud = Math.min(1, rms / (threshold * 3));
        setLevel(loud);
        bars.forEach((bar, i) => (bar.style.transform = `scaleY(${Math.max(0.18, Math.min(1, loud * (1.2 - Math.abs(2 - i) * 0.22)))})`));
        const clock = document.getElementById('vtime');
        if (clock) {
            clock.textContent = `0:${String(Math.floor(elapsed / 1000)).padStart(2, '0')}`;
        }
        if ((heard && now - quietSince > 1200) || (!heard && elapsed > 5000) || elapsed > 10000) {
            void audio.close();
            stop(heard);
            return;
        }
        setTimeout(tick, 50);
    };
    tick();
}

async function listen() {
    if (live()) {
        recorder.stop();
        return;
    }
    if (!state.data?.voice) {
        document.getElementById('ask')?.focus();
        return say('Voice needs a free Groq key: add one in Settings. Or press Win+H to dictate now.', true);
    }
    let stream;
    try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
        return say("Fyx can't use the microphone. In Windows Settings → Privacy & security → Microphone, let desktop apps use it.", true);
    }
    const chunks = [];
    let spoke = true;
    recorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (!spoke) {
            state.voice = null;
            state.answer = { results: [{ ok: false, text: "Stopped listening: I didn't hear anything. Click the microphone and try again." }] };
            return render();
        }
        mood('thinking');
        state.voice = { step: 'thinking', text: 'Stopped listening. Writing it down…' };
        await render();
        const bytes = new Uint8Array(await new Blob(chunks, { type: 'audio/webm' }).arrayBuffer());
        const result = await window.fyx.transcribe(bytes);
        if (result.error || !result.text) {
            state.voice = null;
            state.answer = { results: [{ ok: false, text: result.error === 'no-key' ? 'Voice needs a free Groq key in Settings.' : result.error || "I couldn't make out any words. Try again a little closer to the microphone." }] };
            return render();
        }
        if (state.mode === 'show') {
            state.voice = null;
            await render();
            document.getElementById('ask').value = result.text;
            return;
        }
        await ask(result.text, true);
    };
    recorder.start();
    stopSpeaking();
    mood('listening');
    state.voice = { step: 'listening', heard: false };
    state.answer = null;
    state.toast = null;
    await render();
    followVoice(stream, (heard) => {
        spoke = heard;
        if (live()) {
            recorder.stop();
        }
    });
}

async function startWakeCheck() {
    state.mode = 'waketest';
    state.wake = { step: 'intro', ready: false, level: 0, tries: [], since: 0, everHeard: false };
    await render();
    const status = await window.fyx.wakeTest(true);
    if (status.wakeState === 'listening') {
        state.wake.ready = true;
        await render();
    }
}

window.fyx.onWake((event) => {
    const w = state.wake;
    if (state.mode !== 'waketest' || !w || w.step === 'done') {
        return;
    }
    if (event.type === 'ready') {
        w.ready = true;
    } else if (event.type === 'error') {
        w.error = `The listener could not start: ${event.text}`;
    } else if (event.type === 'level') {
        w.level = event.level;
        w.everHeard ||= event.level > 6;
        // Only the meter moves: a full redraw on every level would flicker.
        const bar = document.querySelector('.level .bar i');
        const sub = document.querySelector('.level .sub');
        if (bar && sub) {
            bar.style.width = `${Math.min(100, Math.round((event.level / 60) * 100))}%`;
            sub.textContent = event.level > 6 ? 'I can hear you' : 'Waiting for sound…';
            return;
        }
    } else if ((event.type === 'heard' || event.type === 'miss') && event.confidence >= 0.25 && w.step === 'listen') {
        w.tries.push({ ok: event.type === 'heard', confidence: event.confidence, text: event.text });
        if (w.tries.length >= 3) {
            w.step = 'done';
            void window.fyx.wakeCalibrate(w.tries.map((t) => t.confidence));
        }
    } else {
        return;
    }
    void render();
});

window.fyx.onToast((t) => say(t.text));
// FreeAgentCoder finished something it was on: the card updates by itself.
window.fyx.onRefresh(async () => {
    state.data = await window.fyx.today();
    await render();
});

// The live parts, without redrawing the card: the clock, due times, and the focus countdown.
setInterval(() => {
    if (!state.data) {
        return;
    }
    const clock = document.getElementById('clock');
    if (clock) {
        clock.textContent = clockText(state.data);
    }
    const wclock = document.getElementById('wclock');
    if (wclock) {
        wclock.textContent = time(Date.now());
    }
    document.querySelectorAll('[data-due]').forEach((el) => (el.textContent = dueLabel(Number(el.dataset.due))));
    const f = state.focus;
    if (f && !f.paused) {
        const left = f.endsAt - Date.now();
        if (left <= 0) {
            const todo = state.data.todos.find((t) => t.id === f.id);
            state.focus = null;
            window.fyx.notify('Focus time is up', `${todo ? todo.text : 'Nice focus'}. Take five minutes, then tick it off or start another round.`);
            void render();
            return;
        }
        const clockEl = document.getElementById('ftime');
        if (clockEl) {
            clockEl.textContent = mmss(left);
        }
        const bar = document.getElementById('fbar');
        if (bar) {
            bar.style.width = `${(100 * (1 - left / f.total)).toFixed(1)}%`;
        }
    }
}, 1000);

content.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) {
        if (e.target.closest('#mic')) {
            void listen();
        }
        return;
    }
    const d = state.data;
    switch (el.dataset.act) {
        case 'close':
            return window.fyx.hide();
        case 'settings':
            state.mode = 'settings';
            state.toast = null;
            return render();
        case 'back':
        case 'today':
            state.mode = 'today';
            state.toast = null;
            state.answer = null;
            return render();
        case 'save': {
            const before = await window.fyx.settings();
            const key = document.getElementById('groq')?.value.trim();
            await window.fyx.saveToggles({ showOnOpen: document.getElementById('t-open').checked, startAtLogin: document.getElementById('t-login').checked, wakeWord: before.wakeWord });
            if (key) {
                const saved = await window.fyx.saveVoiceKey(key);
                if (!saved.ok) {
                    return say(saved.error, true);
                }
            }
            state.data = await window.fyx.today();
            return say('Saved');
        }
        case 'waketest':
            return startWakeCheck();
        case 'wakebegin':
            state.wake.step = 'listen';
            state.wake.since = Date.now();
            await render();
            // Says what to check when nothing seems to arrive.
            return setTimeout(() => state.mode === 'waketest' && state.wake.step === 'listen' && render(), 15500);
        case 'wakeskip':
            await window.fyx.wakeTest(false);
            state.mode = 'settings';
            return render();
        case 'wakeoff':
            await window.fyx.wakeOff();
            return render();
        case 'wakedone':
            state.mode = 'today';
            return render();
        case 'theme':
            applyTheme(el.dataset.v);
            state.data.theme = el.dataset.v;
            await window.fyx.saveTheme(el.dataset.v);
            return render();
        case 'target':
            state.data.target = el.dataset.v === 'vscode' ? 'vscode' : 'desktop';
            await window.fyx.saveTarget(state.data.target);
            state.answer = null;
            return render();
        case 'suggest': {
            const s = state.answer.results[Number(el.dataset.i)].suggest;
            const sent = await window.fyx.toVsCode(s.text, s.folder);
            state.answer = { results: [{ ok: sent.ok, text: sent.ok ? 'Sent to FreeAgentCoder in VS Code' : sent.text }] };
            return render();
        }
        case 'sharekeys': {
            const asked = await window.fyx.shareKeys();
            say(asked.ok ? 'VS Code is asking you now: click Allow there, then come back.' : asked.text, !asked.ok);
            // The keys arrive when the person allows it in VS Code; show them as soon as they do.
            return setTimeout(() => state.mode === 'settings' && render(), 8000);
        }
        case 'removekey':
            await window.fyx.removeOwnKey();
            state.data = await window.fyx.today();
            return render();
        case 'continue': {
            const sent = await window.fyx.toVsCode(`Pick up where we left off: ${d.pickUp.prompt}`, d.pickUp.folder);
            state.answer = { results: [{ ok: sent.ok, text: sent.ok ? `Opening ${d.pickUp.project} to carry on` : sent.text }] };
            await render();
            return sent.ok && setTimeout(() => window.fyx.hide(), 1500);
        }
        case 'open':
            await window.fyx.openFolder(d.projects[Number(el.dataset.i)].folder);
            return window.fyx.hide();
        case 'toggle': {
            const row = content.querySelector(`[data-row="${CSS.escape(el.dataset.id)}"]`) || el.closest('.now');
            const wasOpen = d.counts.open;
            row?.classList.add('ticking');
            await new Promise((r) => setTimeout(r, 340));
            if (state.focus?.id === el.dataset.id) {
                state.focus = null;
            }
            await window.fyx.toggleTodo(el.dataset.id);
            state.data = await window.fyx.today();
            if (wasOpen > 0 && state.data.counts.open === 0 && state.data.counts.doneToday > 0) {
                state.toast = { text: 'Everything on today’s list is done. Nice work.' };
            }
            return render();
        }
        case 'orb':
            // Tap to talk; tap while Fyx speaks to stop it.
            if (playing || speakId !== -1) {
                return stopSpeaking();
            }
            return listen();
        case 'expand':
            return window.fyx.openCard();
        case 'getvoice': {
            state.voiceDl = 0;
            await render();
            const got = await window.fyx.getVoice();
            state.voiceDl = null;
            state.data = await window.fyx.today();
            if (!got.ok) {
                return say(got.text, true);
            }
            await render();
            return speak(greetWords());
        }
        case 'voice':
            await window.fyx.saveVoice({ id: el.dataset.v });
            await render();
            return speak(greetWords());
        case 'voicetry':
            return speak(greetWords());
        case 'wsize':
            await window.fyx.widgetSize(el.dataset.v);
            return render();
        case 'capture':
            return window.fyx.capture();
        case 'retake':
            return window.fyx.capture();
        case 'shotask':
            state.shotAsk = state.shotAsk === el.dataset.v ? null : el.dataset.v;
            return render();
        case 'shotproject':
            state.shotFolder = el.dataset.f;
            return render();
        case 'sendshot': {
            const typed = document.getElementById('ask')?.value.trim();
            const folder = state.shotFolder ?? d.projects[0]?.folder ?? '';
            const sent = await window.fyx.sendShot({ id: state.shot.id, text: typed || state.shotAsk || 'Fix what this shows', folder, from: state.shot.from });
            state.answer = { results: [{ ok: sent.ok, text: sent.text }] };
            if (!sent.ok) {
                return render();
            }
            state.data = await window.fyx.today();
            state.mode = 'today';
            state.shot = null;
            await render();
            return setTimeout(() => window.fyx.hide(), 2200);
        }
        case 'focus':
            state.focus = { id: el.dataset.id, endsAt: Date.now() + FOCUS_MS, total: FOCUS_MS, paused: false };
            return render();
        case 'pause':
            state.focus.left = Math.max(0, state.focus.endsAt - Date.now());
            state.focus.paused = true;
            return render();
        case 'resume':
            state.focus.endsAt = Date.now() + state.focus.left;
            state.focus.paused = false;
            return render();
        case 'stopfocus':
            state.focus = null;
            return render();
        case 'pin':
            await window.fyx.pinTodo(el.dataset.id);
            return refresh();
        case 'remove':
            await window.fyx.removeTodo(el.dataset.id);
            return refresh();
        case 'doit': {
            // The to-do stays on the card, marked as with FreeAgentCoder, and ticks itself off when the agent finishes.
            const sent = await window.fyx.doTodo(el.dataset.id);
            if (!sent.ok) {
                state.answer = { results: [{ ok: false, text: sent.text }] };
                return render();
            }
            return refresh();
        }
        case 'chip': {
            const chip = state.chips[Number(el.dataset.i)];
            const input = document.getElementById('ask');
            if (chip.fill) {
                input.value = chip.fill;
                return input.focus();
            }
            return ask(chip.text, false);
        }
    }
});

content.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id === 'ask') {
        e.preventDefault();
        void submit(e.ctrlKey || e.metaKey);
    }
});
document.addEventListener('keydown', (e) => e.key === 'Escape' && !IS_WIDGET && window.fyx.hide());

// Typing glows: the box's edge runs faster while keys are pressed.
let typingTimer;
content.addEventListener('input', (e) => {
    if (e.target.id !== 'ask') {
        return;
    }
    const box = e.target.closest('.ask');
    box?.classList.add('typing');
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => box?.classList.remove('typing'), 700);
});

// Settings switches act at once.
content.addEventListener('change', (e) => {
    if (['t-widget', 't-wtop', 't-talk'].includes(e.target.id)) {
        void saveSwitches();
    }
});

window.fyx.onVoiceProgress((p) => {
    state.voiceDl = p;
    const button = content.querySelector('[data-act="getvoice"]');
    if (button) {
        button.textContent = `Getting it… ${p}%`;
    }
});

// The widget is resized from its corner: the window follows the pointer.
content.addEventListener('pointerdown', (e) => {
    if (!IS_WIDGET || e.target.id !== 'grip') {
        return;
    }
    const start = { x: e.screenX, y: e.screenY, w: window.innerWidth, h: window.innerHeight };
    let frame = 0;
    e.target.setPointerCapture(e.pointerId);
    const move = (m) => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => window.fyx.widgetResize({ width: start.w + m.screenX - start.x, height: start.h + m.screenY - start.y }));
    };
    const up = () => {
        e.target.removeEventListener('pointermove', move);
        e.target.removeEventListener('pointerup', up);
    };
    e.target.addEventListener('pointermove', move);
    e.target.addEventListener('pointerup', up);
});

// Shown by itself, it leaves after a minute unless the person reaches for it.
const stay = () => clearTimeout(idleTimer);
document.addEventListener('pointerenter', stay, true);
document.addEventListener('keydown', stay, true);

window.fyx.onBlur(() => {
    if (!IS_WIDGET && state.mode === 'bar' && !live() && !state.voice) {
        window.fyx.hide();
    }
});

window.fyx.onOpen(({ mode, auto, listen: hear, data, shortcut, demo, shot, toast: note, greet }) => {
    state.caption = greet || null;
    // demo: a state to draw for a snapshot (an answer, the voice strip, the voice check).
    state = { ...state, mode, auto, data, shortcut, toast: note ? { text: note, warn: true } : null, answer: null, ...(demo || {}) };
    if (shot) {
        // A new picture: what to do with it and where start fresh.
        state.shot = shot;
        state.shotAsk = null;
        state.shotFolder = undefined;
    }
    applyTheme(data?.theme);
    mood(document.body.classList.contains('snap') ? state.mood || '' : 'awake');
    if (greet) {
        setTimeout(() => void speak(greet), 700);
    }
    clearTimeout(idleTimer);
    if (auto) {
        idleTimer = setTimeout(() => window.fyx.hide(), 60000);
    }
    // Opened by "Hey Fyx": start listening for the request at once.
    void render().then(() => hear && !live() && listen());
});
