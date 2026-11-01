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
    minus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 12h12"/></svg>',
    dots: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5.5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="18.5" cy="12" r="1.9"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9.5l6 6 6-6"/></svg>',
    breath: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3.5"/><circle cx="12" cy="12" r="8" opacity=".45"/></svg>',
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 14.5l6-6 6 6"/></svg>',
    restore: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4H5a1 1 0 0 0-1 1v4M15 4h4a1 1 0 0 1 1 1v4M9 20H5a1 1 0 0 1-1-1v-4M15 20h4a1 1 0 0 0 1-1v-4"/></svg>',
};
const live = () => recorder && recorder.state === 'recording';
const THEMES = [
    { id: 'standard', label: 'Standard' },
    { id: 'mono', label: 'Mono' },
    { id: 'sunset', label: 'Sunset' },
    { id: 'glass', label: 'Liquid glass' },
    { id: 'glow', label: 'Glow' },
    { id: 'dusk', label: 'Dusk' },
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

// ---- Speaking: sentences arrive one by one and play back to back; the words appear as they are said ----
let audio;
let analyser;
let speakId = -1;
let queue = [];
let lastArrived = true;
let playing = null;
let revealTimer;
let silentTimer;

/**
 * What Fyx is saying, shown in step with the voice: each sentence's words appear over the time it takes to say them,
 * so the text never runs seconds ahead of the sound. state.live is the whole text, state.liveShown what is out so far.
 */
function setLive(text) {
    state.liveShown = text;
    content.querySelectorAll('[data-live]').forEach((el) => (el.textContent = text));
}

function reveal(text, seconds) {
    clearInterval(revealTimer);
    const before = state.liveDone ? `${state.liveDone} ` : '';
    const words = String(text).split(/\s+/).filter(Boolean);
    let i = 0;
    const tick = () => {
        i++;
        setLive(before + words.slice(0, i).join(' '));
        if (i >= words.length) {
            clearInterval(revealTimer);
        }
    };
    tick();
    revealTimer = setInterval(tick, Math.max(55, (seconds * 1000 * 0.9) / Math.max(1, words.length)));
    state.liveDone = before + text;
}

/** Speaking is over (or never started): the whole text stays up, as the caption. */
function finishLive() {
    clearInterval(revealTimer);
    clearTimeout(silentTimer);
    if (state.live) {
        state.caption = state.live;
        state.live = null;
        state.liveDone = '';
        void render();
    }
}

async function speak(text) {
    if (!text || !state.data?.talk) {
        return false;
    }
    stopSpeaking(true);
    state.live = text;
    state.liveDone = '';
    state.liveShown = '';
    const res = await window.fyx.speak(text);
    if (!res.ok) {
        finishLive();
        return false;
    }
    speakId = res.id;
    lastArrived = false;
    mood('thinking');
    // No sound after a while: the words are shown anyway.
    silentTimer = setTimeout(() => !playing && !state.liveShown && finishLive(), 7000);
    void render();
    return true;
}

/** Stops the voice; the words said so far become the whole text again, unless new words replace them (quiet). */
function stopSpeaking(quiet = false) {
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
    if (quiet) {
        clearInterval(revealTimer);
        clearTimeout(silentTimer);
    } else {
        finishLive();
    }
    if (document.body.dataset.mood === 'speaking') {
        mood('');
    }
}

const FELL = {
    terms: 'Groq’s voice needs its terms accepted once (Settings → Talk to me). Speaking with the laptop voice.',
    resting: 'The online voice is out of free lines for now. Speaking with the laptop voice.',
    failed: 'The online voice didn’t answer. Speaking with the laptop voice.',
    'no-key': 'The online voice has no key. Speaking with the laptop voice.',
};

window.fyx.onSpeech(({ id, wav, text, last, fell }) => {
    if (id !== speakId) {
        return;
    }
    if (fell && FELL[fell] && !IS_WIDGET) {
        state.toast = { text: FELL[fell], warn: true };
    }
    if (wav) {
        queue.push({ wav, text });
    }
    lastArrived = !!last;
    void playNext();
});

/** Done speaking: if Fyx asked something, it listens for the answer, the way a person would wait for one. */
function spokeAll() {
    if (document.body.dataset.mood === 'speaking') {
        mood('');
    }
    finishLive();
    if (state.followUp) {
        state.followUp = false;
        setTimeout(() => !live() && listen({ followUp: true }), 250);
    }
}

async function playNext() {
    if (playing) {
        return;
    }
    const next = queue.shift();
    if (!next) {
        if (lastArrived) {
            spokeAll();
        }
        return;
    }
    audio ??= new AudioContext();
    if (!analyser) {
        analyser = audio.createAnalyser();
        analyser.fftSize = 512;
        analyser.connect(audio.destination);
    }
    const bytes = new Uint8Array(next.wav);
    const buffer = await audio.decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(analyser);
    playing = source;
    mood('speaking');
    clearTimeout(silentTimer);
    if (next.text) {
        reveal(next.text, buffer.duration);
    }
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
        (t) => `<button class="swatch sw-${t.id} ${t.id === (current || 'standard') ? 'on' : ''}" role="radio" aria-checked="${t.id === (current || 'standard')}" data-act="theme" data-v="${t.id}"><i aria-hidden="true"></i><span>${t.label}</span></button>`,
    ).join('')}</div></div>`;
}
const time = (at) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** FreeAgentCoder's mark, the same path as media/icon.svg: two brackets round a square. */
const MARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="b1" d="M3 3h13v4H7v9H3z"/><path class="b2" d="M21 21H8v-4h9V8h4z"/><path class="c" d="M10 10h4v4h-4z"/></svg>';

/** Fyx itself: the mark on its tile with a living aura. Tap to talk; tap again while it speaks to stop it. */
function orb() {
    return `<button class="orb" data-act="orb" title="Talk to Fyx" aria-label="Talk to Fyx"><span class="aura" aria-hidden="true"></span><span class="logo">${MARK}</span></button>`;
}

/**
 * Fyx itself in the widget and the bar: a glass sphere with ribbons of light turning inside. It wakes when called,
 * swells with the voice while it listens, turns fast while it thinks and pulses while it speaks. Tap to talk.
 */
function sphere(cls = '') {
    return `<button class="sphere ${cls}" data-act="orb" title="Talk to Fyx" aria-label="Talk to Fyx"><span class="halo" aria-hidden="true"></span>
        <svg viewBox="0 0 120 120" aria-hidden="true"><defs>
          <radialGradient id="sph-body" cx="38%" cy="30%" r="78%"><stop offset="0" class="b-0"/><stop offset=".48" class="b-1"/><stop offset="1" class="b-2"/></radialGradient>
          <linearGradient id="sph-rib" x1="0" y1="0" x2="1" y2="1"><stop offset="0" class="q-0"/><stop offset=".5" class="q-1"/><stop offset="1" class="q-2"/></linearGradient>
          <linearGradient id="sph-line" x1="0" y1="0" x2="1" y2="0"><stop offset="0" class="l-0"/><stop offset=".5" class="l-1"/><stop offset="1" class="l-0"/></linearGradient>
          <clipPath id="sph-clip"><circle cx="60" cy="60" r="50"/></clipPath>
          <filter id="sph-soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.4"/></filter>
        </defs>
        <circle class="body" cx="60" cy="60" r="50"/>
        <g clip-path="url(#sph-clip)"><g class="rib k1"><path d="M-8 76 C 22 26, 60 108, 128 50"/></g><g class="rib k2"><path d="M-6 48 C 32 96, 74 14, 126 74"/></g>
          <g class="rib line k3"><path d="M6 100 C 38 58, 84 76, 118 22"/></g><g class="rib line k4"><path d="M-4 62 C 30 40, 70 92, 124 58"/></g><g class="rib line k5"><path d="M14 20 C 44 62, 66 30, 112 98"/></g></g>
        <circle class="rim" cx="60" cy="60" r="49.4"/><ellipse class="spec" cx="44" cy="33" rx="17" ry="8.5"/></svg></button>`;
}

// ---- A breather: one minute of slow breathing (in for four seconds, out for six), the sphere leading it ----
const BREATH_MS = 10_000;
const BREATHER_MS = 60_000;

function breathePhase() {
    const b = state.breathe;
    const t = (Date.now() - b.start) % BREATH_MS;
    return t < 4000 ? 'Breathe in…' : 'Breathe out…';
}

function breatheStage() {
    return `<div class="breather">${sphere('breathing')}<p class="wcap breath" id="breath">${esc(breathePhase())}</p>
        <button class="mini" data-act="breatheend">Done</button></div>`;
}

function startBreather() {
    stopSpeaking();
    state.breakOffer = false;
    state.answer = null;
    state.breathe = { start: Date.now() };
    void render();
}

function endBreather(finished) {
    state.breathe = null;
    state.caption = finished ? 'Nice. Ready when you are.' : null;
    void render();
}

/** Fyx's face, the person's choice: the sphere, FreeAgentCoder's logo on its tile, or none. */
function face(cls = '') {
    const f = state.data?.face || 'sphere';
    if (f === 'none') {
        return '';
    }
    return f === 'logo' ? orb().replace('class="orb"', `class="orb ${cls}"`) : sphere(cls);
}

const greetingWord = () => {
    const h = new Date().getHours();
    return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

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
    if (state.breathe) {
        return `<div class="now rise breathing-card">${breatheStage()}</div>`;
    }
    if (state.breakOffer) {
        return `<div class="now rise"><div class="now-label">Focus done</div><div class="now-text">Nice work. Take a minute to breathe?</div>
            <div class="now-row"><button class="btn primary small" data-act="breathe">Breathe for a minute</button><button class="mini" data-act="breatheskip">Skip</button></div></div>`;
    }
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
        return `<div class="voice live" role="status"><span class="pulse"></span><span class="vtext">${v.followUp ? 'Go ahead…' : 'Listening…'} <span class="vhint">${v.heard ? 'stops when you pause' : v.followUp ? 'I’m listening, or just type' : 'say what you need'}</span></span>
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
    // The widget says it under the sphere instead; spoken, it appears in step with the voice.
    const speaking = a.reply && state.live === a.reply;
    const reply = a.reply && !IS_WIDGET ? `<p class="reply" ${speaking ? 'data-live' : ''}>${esc(speaking ? state.liveShown || '…' : a.reply)}</p>` : '';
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

/** The tiles under the sphere: the one thing to do now (tall), today's progress, and Show it. */
function tiles(d) {
    const done = d.counts.doneToday;
    const total = d.counts.open + done;
    const f = d.focus;
    const run = f && state.focus?.id === f.id ? state.focus : null;
    const left = run ? (run.paused ? run.left : Math.max(0, run.endsAt - Date.now())) : 0;
    const now = f
        ? `<div class="tile tall now-tile ${run ? 'running' : ''}" data-row="${esc(f.id)}"><span class="tlabel"><span class="live-dot"></span>Now</span>
            <span class="ttext" title="${esc(f.text)}">${esc(f.text)}</span>${f.dueAt ? `<span class="due" data-due="${f.dueAt}">${esc(dueLabel(f.dueAt))}</span>` : ''}<span class="spacer"></span>
            ${run
                ? `<span class="ftime" id="ftime">${mmss(left)}</span><span class="trow"><button class="pill ghost" data-act="${run.paused ? 'resume' : 'pause'}">${run.paused ? 'Resume' : 'Pause'}</button><button class="pill ghost" data-act="stopfocus">Stop</button></span><div class="fbar"><i id="fbar" data-width="${(100 * (1 - left / run.total)).toFixed(1)}"></i></div>`
                : `<span class="trow"><button class="pill" data-act="focus" data-id="${esc(f.id)}">${ICONS.play}Focus</button><button class="pill ghost" data-act="toggle" data-id="${esc(f.id)}">${ICONS.check}Done</button></span>`}</div>`
        : '<div class="tile tall now-tile empty"><span class="tlabel">Now</span><span class="ttext">Nothing planned</span><span class="tsub">Say or type the first thing below.</span></div>';
    return `<div class="tiles">${now}
        <button class="tile" data-act="expand" title="Open today's card"><span class="tlabel">Today</span><span class="tday">${total ? ring(done, total) : ''}<span class="tsub">${total ? (d.counts.open ? `${d.counts.open} to go` : 'all done') : 'nothing yet'}</span></span></button>
        <button class="tile" data-act="capture" title="Show it: pick part of your screen for FreeAgentCoder (Ctrl+Alt+S)"><span class="tlabel">Show it</span><span class="tday"><span class="ticon">${ICONS.scan}</span><span class="tsub">to VS Code</span></span></button></div>`;
}

/** The small widget's one line: the thing to do now, with its tick. */
function nowLine(d) {
    const f = d.focus;
    return f
        ? `<div class="item todo nowline" data-row="${esc(f.id)}"><button class="check" data-act="toggle" data-id="${esc(f.id)}" aria-label="Mark done"></button><span class="stack"><span class="text" title="${esc(f.text)}">${esc(f.text)}</span></span>${f.dueAt ? `<span class="due" data-due="${f.dueAt}">${esc(dueLabel(f.dueAt))}</span>` : ''}</div>`
        : '';
}

/** The widget's menu: its size and corner, away for an hour, or closed. */
function widgetMenu() {
    const l = state.layout || {};
    const seg = (act, cur, opts) => `<span class="seg">${opts.map(([v, label]) => `<button class="${cur === v ? 'on' : ''}" data-act="${act}" data-v="${v}">${label}</button>`).join('')}</span>`;
    return `<div class="wmenu rise" role="menu">
        <div class="mrow"><span>Size</span>${seg('wsize', l.size, [['s', 'S'], ['m', 'M'], ['l', 'L']])}</div>
        <div class="mrow"><span>Place</span>${seg('wcorner', l.corner === 'bottom' ? 'bottom' : 'top', [['top', 'Top'], ['bottom', 'Bottom']])}</div>
        <button class="mitem" data-act="breathe" role="menuitem">${ICONS.breath}Take a 1-minute breather</button>
        <button class="mitem" data-act="whour" role="menuitem">${ICONS.clock}Hide for 1 hour</button>
        <button class="mitem danger" data-act="wclose" role="menuitem">${ICONS.close}Close the widget</button></div>`;
}

/** Minimised: a pill with the sphere, the day in a line, and the way back. */
function miniView(d) {
    const done = d.counts.doneToday;
    const total = d.counts.open + done;
    return `<div class="wmini">${face('small')}
        <button class="minfo" data-act="wrestore" title="Open the widget"><b>${total ? `${done} of ${total} done` : esc(greetingWord())}</b><span>${esc(d.focus ? d.focus.text : 'Tap to open')}</span></button>
        <button class="round" data-act="wrestore" title="Open the widget" aria-label="Open the widget">${ICONS.restore}</button></div>`;
}

/** The desktop widget: the greeting, Fyx's sphere, the day as tiles, and a line to ask, in a corner of the screen. */
function widgetView(d) {
    const size = state.layout?.size || 'm';
    if (size === 'mini') {
        return miniView(d);
    }
    const next = size === 'l' ? d.todos.filter((t) => !t.done && (!d.focus || t.id !== d.focus.id)).slice(0, 5) : [];
    const on = live();
    const stage = voiceStrip()
        || (state.live ? `<p class="wcap caption" data-live>${esc(state.liveShown || '…')}</p>`
            : state.caption ? `<p class="wcap caption">${esc(state.caption)}</p>`
                : `<p class="wcap">${d.wake ? 'Tap me or say “Hey Fyx”' : 'Tap me to talk'}${state.shortcut ? ` · ${esc(state.shortcut)}` : ''}</p>`);
    // In the widget an answer block is only for what was done; a plain reply is the caption.
    const did = state.answer && (state.answer.results?.length || state.answer.smart === false);
    return `<div class="whead"><span class="avatar" aria-hidden="true">${esc((d.name || 'Y').charAt(0).toUpperCase())}</span>
          <div class="whi"><small>${esc(greetingWord())}</small><b>${esc(d.name || 'there')}</b></div><span class="spacer"></span>
          <button class="round" data-act="wsettings" title="Settings" aria-label="Settings">${ICONS.gear}</button>
          <button class="round" data-act="wmin" title="Minimise" aria-label="Minimise">${ICONS.minus}</button>
          <button class="round ${state.wmenu ? 'on' : ''}" data-act="wmenu" title="More" aria-label="More" aria-expanded="${!!state.wmenu}">${ICONS.dots}</button></div>
        <div class="wstage">${state.breathe ? breatheStage() : `${face('big')}${stage}${state.breakOffer ? '<span class="trow"><button class="pill" data-act="breathe">Breathe for a minute</button><button class="pill ghost" data-act="breatheskip">Skip</button></span>' : ''}`}</div>
        ${did ? `<div class="wanswer">${answerBlock()}<button class="mini" data-act="clearanswer">OK</button></div>` : size === 's' ? nowLine(d) : tiles(d)}
        ${next.length ? `<div class="label">Up next</div><div class="list wlist">${next.map(taskRow).join('')}</div>` : ''}
        <div class="wbar"><div class="ask"><input id="ask" type="text" placeholder="Ask, or add a to-do…" autocomplete="off" spellcheck="false" aria-label="Ask Fyx or add a to-do">
          <button class="lens" data-act="capture" title="Show it: pick part of your screen (Ctrl+Alt+S)" aria-label="Show part of your screen">${ICONS.scan}</button>
          <button class="mic ${on ? 'on' : ''}" id="mic" title="${on ? 'Stop listening' : 'Speak'}" aria-label="${on ? 'Stop listening' : 'Speak'}">${on ? ICONS.stop : ICONS.mic}</button></div></div>
        ${state.wmenu ? widgetMenu() : ''}`;
}

function todayView(d) {
    const done = d.counts.doneToday;
    const total = d.counts.open + done;
    const rest = d.todos.filter((t) => !d.focus || t.id !== d.focus.id);
    const line = total ? (d.counts.open ? `${done} of ${total} done today` : `All ${total} done today. Nice work.`) : d.summary;
    return `${header()}
        <div class="hero"><div class="hero-text"><div class="eyebrow"><span class="live-dot"></span><span id="clock">${esc(clockText(d))}</span></div>
          <h1 class="hello">${esc(d.greeting)}</h1>${state.live ? `<p class="summary caption" data-live>${esc(state.liveShown || '…')}</p>` : `<p class="summary ${state.caption ? 'caption' : ''}">${esc(state.caption || line)}</p>`}</div>${total ? ring(done, total) : ''}</div>
        ${reconnectNote(d)}${nowCard(d)}
        ${rest.length ? `<div class="label">Today ${d.counts.open > (d.focus ? 1 : 0) ? `<span class="count">${d.counts.open - (d.focus ? 1 : 0)} more</span>` : ''}</div><div class="list">${rest.map(taskRow).join('')}</div>` : ''}
        ${codingBlock(d)}
        ${askBox('Add a to-do, or ask Fyx anything…')}${voiceStrip()}${answerBlock()}
        <div class="hint"><span><kbd>Enter</kbd> Fyx does it · <kbd>Ctrl+Enter</kbd> VS Code</span></div>${toast()}${footer()}`;
}

// ---- FreeAgentCoder's agent, while the person is in another app: every card has something to do with it ----
const sinceText = (at) => mmss(Math.max(0, Date.now() - at));
function leftText(s) {
    if (!s.estimate || !s.startedAt) {
        return '';
    }
    const left = s.estimate.high * 60_000 - (Date.now() - s.startedAt);
    return left > 0 ? `about ${Math.max(1, Math.ceil(left / 60_000))} min left` : 'taking longer than usual';
}
const durText = (s) => {
    const m = Math.round(((s.endedAt || Date.now()) - (s.startedAt || Date.now())) / 60_000);
    return m < 1 ? 'under a minute' : `${m} min`;
};
const AGENT_STATE = { working: 'Working', waiting: 'Needs your OK', done: 'Done', paused: 'Paused', stopped: 'Stopped', failed: 'Ran into a problem' };

function agentPill(a) {
    const s = a.status;
    const line = s.state === 'working'
        ? `Step ${s.steps + 1} · <span data-since="${s.startedAt}">${sinceText(s.startedAt)}</span>${s.estimate ? ` · <span data-left>${esc(leftText(s))}</span>` : ''}`
        : esc(AGENT_STATE[s.state] || '');
    return `<div class="apill">${face('small')}<div class="ainfo"><b title="${esc(s.task)}">${esc(s.task)}</b><span>${line}</span></div>
        <button class="round" data-act="agent" data-a="expand" title="Show more" aria-label="Show more">${ICONS.up}</button>
        <button class="round" data-act="agent" data-a="close" title="Close" aria-label="Close">${ICONS.close}</button></div>`;
}

function agentBody(s, a) {
    const btn = (action, label, kind = 'ghost', value = '') => `<button class="btn ${kind} small" data-act="agent" data-a="${action}" ${value ? `data-v="${esc(value)}"` : ''}>${label}</button>`;
    if (s.state === 'working') {
        const pct = s.estimate ? Math.min(96, ((Date.now() - s.startedAt) / (s.estimate.high * 60_000)) * 100) : 0;
        return `<div class="ameta">Step ${s.steps + 1} · <span data-since="${s.startedAt}">${sinceText(s.startedAt)}</span>${s.estimate ? ` · <span data-left>${esc(leftText(s))}</span>` : ''}</div>
            ${s.estimate ? `<div class="abar"><i data-width="${pct.toFixed(1)}"></i></div>` : ''}
            ${s.doing ? `<div class="adoing"><span class="spin"></span>${esc(s.doing)}</div>` : ''}
            <div class="arow"><span class="spacer"></span>${btn('stop', 'Stop')}</div>`;
    }
    if (s.state === 'waiting') {
        return `<div class="aask">${esc(s.approval?.label || 'It needs your OK to go on.')}</div>
            <div class="arow">${btn('allow', 'Allow', 'primary')}${s.approval && !s.approval.dangerous ? btn('allow-rest', 'Allow the rest') : ''}<span class="spacer"></span>${btn('deny', 'Deny')}</div>`;
    }
    const next = a.todos?.[0];
    if (s.state === 'done') {
        return `<div class="ameta">Done in ${esc(durText(s))}${s.files ? ` · ${s.files} file${s.files === 1 ? '' : 's'} changed` : ''}</div>
            <div class="arow">${s.preview ? btn('preview', 'See it', 'primary') : ''}${btn('open', 'Review in VS Code', s.preview ? 'ghost' : 'primary')}</div>
            ${next ? `<button class="anext-todo" data-act="agent" data-a="next" data-v="${esc(next.id)}"><span>Next on your list</span><b>${esc(next.text)}</b>${ICONS.play}</button>` : ''}`;
    }
    if (s.state === 'paused') {
        return `<div class="ameta">Paused after ${esc(durText(s))}: it can pick up where it stopped.</div>
            <div class="arow">${btn('continue', 'Continue', 'primary')}${btn('open', 'Look in VS Code')}</div>`;
    }
    return `<div class="ameta">${s.state === 'failed' ? 'It hit something it could not fix by itself' : 'Stopped'} after ${esc(durText(s))}.</div>
        <div class="arow">${btn('open', 'Look in VS Code', 'primary')}</div>`;
}

function agentView(d) {
    const a = state.agent;
    if (!a) {
        return '';
    }
    if (a.view === 'pill') {
        return agentPill(a);
    }
    const s = a.status;
    const working = s.state === 'working' || s.state === 'waiting';
    return `<div class="top ahead">${face('small')}<div class="whi"><small>${esc(greetingWord())}${d.name ? `, ${esc(d.name)}` : ''}</small><b>FreeAgentCoder${s.project ? ` · ${esc(s.project)}` : ''}</b></div><span class="spacer"></span>
          ${s.state === 'working' ? `<button class="round" data-act="agent" data-a="collapse" title="Make it small" aria-label="Make it small">${ICONS.chevron}</button>` : ''}
          <button class="round" data-act="agent" data-a="close" title="Close" aria-label="Close">${ICONS.close}</button></div>
        <div class="acard ${esc(s.state)}"><div class="astate"><span class="dot"></span>${esc(AGENT_STATE[s.state] || '')}</div>
          <div class="atitle">${esc(s.task)}</div>${agentBody(s, a)}</div>
        <div class="ask anext"><input id="ask" type="text" placeholder="${working ? 'Next task for it…' : 'Ask it something else…'}" autocomplete="off" spellcheck="false" aria-label="Next task for FreeAgentCoder"></div>
        ${toast()}`;
}

async function agentAct(action, value) {
    const a = state.agent;
    if (!a) {
        return;
    }
    const out = await window.fyx.agentAct(action, a.key, value);
    if (out?.text) {
        say(out.text, !out.ok);
    }
}

/** The shortcut bar: one line to ask or tell, and the day's list one click away. */
function barView(d) {
    const done = d.counts.doneToday;
    const total = d.counts.open + done;
    const on = live();
    const placeholder = d.target === 'vscode' ? 'What should FreeAgentCoder build or fix?' : 'Ask Fyx, or tell it what to do…';
    const open = d.todos.filter((t) => !t.done).slice(0, 6);
    const day = state.barToday
        ? `<div class="bday rise">${open.length ? `<div class="list">${open.map(taskRow).join('')}</div>` : '<p class="said">Nothing on today’s list yet: type it above.</p>'}<button class="mini more" data-act="today">Open the full day</button></div>`
        : '';
    return `<div class="bline">${face('small')}<div class="ask"><input id="ask" type="text" placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false" aria-label="${esc(placeholder)}">
          <button class="lens" data-act="capture" title="Show it: pick part of your screen for FreeAgentCoder (Ctrl+Alt+S)" aria-label="Show part of your screen">${ICONS.scan}</button>
          <button class="mic ${on ? 'on' : ''}" id="mic" title="${on ? 'Stop listening' : 'Speak'}" aria-label="${on ? 'Stop listening' : 'Speak'}">${on ? ICONS.stop : ICONS.mic}</button></div></div>
        ${voiceStrip()}${answerBlock()}${reconnectNote(d)}
        <div class="bfoot">${targetSwitch()}<span class="spacer"></span>
          <button class="daybtn ${state.barToday ? 'on' : ''}" data-act="bartoday" aria-expanded="${!!state.barToday}" title="Today's list">Today <b>${done}/${total}</b>${ICONS.chevron}</button>
          <button class="icon" data-act="settings" title="Settings" aria-label="Settings">${ICONS.gear}</button><button class="icon" data-act="close" title="Close (Esc)" aria-label="Close">${ICONS.close}</button></div>
        ${day}${toast()}`;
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
    const speaker = s.speaker || 'kokoro';
    const engines = [
        { id: 'kokoro', label: 'This laptop', ok: true, note: s.voiceReady ? 'Kokoro, on this computer: private, works offline.' : 'Kokoro, on this computer: about 330 MB, downloaded once.' },
        { id: 'groq', label: 'Groq', ok: s.online.groq, note: s.online.groq ? 'Orpheus on Groq, online: very natural, about 100 lines a day free with your key.' : 'Needs a Groq key (below).' },
        { id: 'gemini', label: 'Gemini', ok: s.online.gemini, note: s.online.gemini ? 'Gemini 3.8 TTS, online: the best with names and accents, free tier with your key.' : 'Needs a Gemini key in FreeAgentCoder, shared with Fyx.' },
    ];
    const list = speaker === 'groq' ? s.groqVoices : speaker === 'gemini' ? s.geminiVoices : s.voices;
    const current = speaker === 'groq' ? s.groqVoice : speaker === 'gemini' ? s.geminiVoice : s.voiceName;
    const pct = state.voiceDl ?? (s.voiceProgress >= 0 ? s.voiceProgress : null);
    const get = !s.voiceReady
        ? `<div class="keyrow"><span>${speaker === 'kokoro' ? 'Get the voice that runs on this computer.' : 'Get the laptop voice too, for when the online one can’t speak.'}</span><button class="btn primary small" data-act="getvoice" ${pct !== null ? 'disabled' : ''}>${pct !== null ? `Getting it… ${pct}%` : 'Get it'}</button></div>`
        : '';
    const terms = speaker === 'groq' && s.groqTerms
        ? `<div class="keyrow"><span>Groq asks you to accept the Orpheus voice’s terms once, signed in to Groq. Until then Fyx uses the laptop voice.</span><button class="btn ghost small" data-act="openterms">Open Groq</button></div>`
        : '';
    const name = s.name
        ? `<div class="namerow"><span>“${esc(s.name)}” sounds like</span><input id="t-name" type="text" value="${esc(s.nameSays)}" placeholder="e.g. pruh-TEEK" spellcheck="false" autocomplete="off"><button class="mini" data-act="learnname" title="Let Fyx guess again">Guess</button></div>
           <small>Syllables with hyphens, the loud one in capitals. Fyx guessed it; change it if it sounds wrong.</small>`
        : '';
    return `<div class="field"><span>Talk to me</span>
        <label class="toggle"><span>Greet me and answer out loud</span><input type="checkbox" id="t-talk" ${s.talk ? 'checked' : ''}></label>
        <div class="target engines" role="radiogroup" aria-label="Voice">${engines.map((e) => `<button role="radio" aria-checked="${speaker === e.id}" class="${speaker === e.id ? 'on' : ''}" data-act="speaker" data-v="${e.id}" ${e.ok ? '' : 'disabled'} title="${esc(e.note)}">${e.label}</button>`).join('')}</div>
        <small>${esc(engines.find((e) => e.id === speaker).note)}${speaker === 'kokoro' ? '' : ' It hears what Fyx says, your to-dos too; if it can’t speak, the laptop voice does.'}</small>
        ${get}${terms}
        <div class="pchips">${list.map((v) => `<button class="pchip ${v.id === current ? 'on' : ''}" data-act="voice" data-v="${esc(v.id)}" ${v.note ? `title="${esc(v.note)}"` : ''}>${esc(v.name)}</button>`).join('')}<button class="mini" data-act="voicetry">Hear it</button></div>
        ${name}</div>`;
}

function shortcutBlock(s) {
    const row = (which, label) => {
        const capturing = state.keyCapture === which;
        return `<div class="toggle"><span>${label}${capturing ? '<small class="state">Press the new keys now, with Ctrl, Alt or Shift. Esc to cancel.</small>' : ''}</span>
            <span class="pair">${capturing ? '<kbd class="keycap live">…</kbd>' : `<kbd class="keycap">${esc(s.shortcuts?.[which] || '')}</kbd>`}<button class="mini" data-act="${capturing ? 'keycancel' : 'setkey'}" data-v="${which}">${capturing ? 'Cancel' : 'Change'}</button></span></div>`;
    };
    return `<div class="field"><span>Shortcuts</span>${row('bar', 'Open Fyx, from any app')}${row('show', 'Show it: pick part of the screen')}</div>`;
}

function agentBlock(s) {
    const mode = s.agentCard || 'always';
    const opts = [['always', 'Always'], ['needs', 'When needed'], ['never', 'Never']];
    return `<div class="field"><span>FreeAgentCoder while you're in another app</span>
        <div class="toggle"><span>Its progress<small class="state">${mode === 'never' ? 'Never shown' : mode === 'needs' ? 'Only for an OK it waits on, or a result' : 'A slim pill for long tasks; a card for an OK or a result'}</small></span>
        <span class="target">${opts.map(([v, label]) => `<button class="${mode === v ? 'on' : ''}" data-act="agentmode" data-v="${v}">${label}</button>`).join('')}</span></div></div>`;
}

function widgetBlock(s) {
    const seg = (act, cur, opts) => `<span class="target">${opts.map(([v, label]) => `<button class="${cur === v ? 'on' : ''}" data-act="${act}" data-v="${v}">${label}</button>`).join('')}</span>`;
    return `<div class="field"><span>Desktop widget</span>
        <label class="toggle"><span>Keep Fyx on my screen${s.widgetAway ? '<small class="state">Hidden for the hour: it comes back by itself</small>' : ''}</span><input type="checkbox" id="t-widget" ${s.widget ? 'checked' : ''}></label>
        ${s.widget
            ? `<div class="toggle"><span>Place</span>${seg('wcorner', s.corner, [['top', 'Top right'], ['bottom', 'Bottom right']])}</div>
               <div class="toggle"><span>Size</span>${seg('wsize', s.widgetSize, [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']])}</div>
               <div class="toggle"><span>Look</span>${seg('wlook', s.widgetLook, [['glow', 'Glow'], ['dusk', 'Dusk'], ['card', 'As the card']])}</div>
               <div class="toggle"><span>See-through when idle<small class="state">Full again under the pointer, or when Fyx talks</small></span>${seg('wop', String(s.widgetOpacity ?? 100), [['100', 'Off'], ['85', 'A little'], ['70', 'More']])}</div>
               <small>It lives on your desktop, behind your apps, and stays when you press Win+D. Over an app, Ctrl+Alt+Space brings the popup instead.</small>`
            : ''}</div>`;
}

/** The switches take effect as they are flipped: what they say is what Fyx does. */
async function saveSwitches() {
    const s = state.settings || {};
    const on = (id, fallback) => document.getElementById(id)?.checked ?? fallback;
    await window.fyx.saveToggles({ showOnOpen: on('t-open', s.showOnOpen), startAtLogin: on('t-login', s.startAtLogin), wakeWord: s.wakeWord, widget: on('t-widget', s.widget), talk: on('t-talk', s.talk) });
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
        <div class="field"><span>Your name</span><input id="t-myname" class="namefield" type="text" value="${esc(s.myName || s.name || '')}" placeholder="What Fyx calls you" autocomplete="off" spellcheck="false"></div>
        ${themePicker(s.theme)}
        <div class="toggle"><span>Fyx's face</span><span class="target">${[['sphere', 'Sphere'], ['logo', 'Logo'], ['none', 'None']].map(([v, label]) => `<button class="${(s.face || 'sphere') === v ? 'on' : ''}" data-act="face" data-v="${v}">${label}</button>`).join('')}</span></div>
        ${shortcutBlock(s)}${agentBlock(s)}${talkBlock(s)}${widgetBlock(s)}${wakeRow(s)}${keysBlock(s)}
        <div class="right"><button class="btn ghost quit" data-act="quit" title="Stops Fyx: the widget, the shortcuts and “Hey Fyx”">Quit Fyx</button><span class="spacer"></span><button class="btn ghost" data-act="back">Back</button><button class="btn primary" data-act="save">Save</button></div>${toast()}`;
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
    } else if (state.mode === 'agent' && !IS_WIDGET) {
        content.innerHTML = agentView(d);
    } else if (IS_WIDGET) {
        document.body.style.setProperty('--wop', String((d.widgetOpacity ?? 100) / 100));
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
            // +2: at 150% scaling a rounded pixel otherwise shows a scrollbar on a card that fits.
            window.fyx.resize(content.scrollHeight + 12);
        }
        content.querySelectorAll('circle.value[data-to]').forEach((c) => c.setAttribute('stroke-dashoffset', c.dataset.to));
        window.scrollTo(0, 0);
        // On a long card, a new answer is scrolled into view rather than left below the fold.
        content.querySelector('.answer, .voice')?.scrollIntoView({ block: 'nearest' });
        // A snapshot of the end of a long card (Settings' lower half).
        if (state.scrollEnd) {
            content.scrollTop = content.scrollHeight;
        }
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
        return sent.ok && !IS_WIDGET && setTimeout(() => window.fyx.hide(), 2200);
    }
    const out = await window.fyx.ask(text, { spoken, fallback: state.mode === 'today' || IS_WIDGET ? 'todo' : 'vscode', target: 'desktop' });
    state.voice = null;
    state.answer = { said: spoken ? text : '', reply: out.reply, results: out.results, smart: out.smart };
    // A question back ("How can I help?") is answered by voice without touching anything, as with a person.
    state.followUp = !!state.data?.voice && /\?["'”)\]]*\s*$/.test(out.reply || '') && (spoken || !!state.data?.talk);
    if (out.reply && state.data?.talk) {
        state.live = out.reply;
        state.liveShown = '';
        state.liveDone = '';
    }
    if (out.refresh) {
        state.data = await window.fyx.today();
    }
    mood('');
    await render();
    // Said out loud when the person lets Fyx talk; without the voice, a question back opens the microphone at once.
    if (!(await speak(out.reply)) && state.followUp) {
        state.followUp = false;
        setTimeout(() => !live() && listen({ followUp: true }), 400);
    }
    // In the widget the answer makes way for the tiles again after a while.
    if (IS_WIDGET) {
        const shown = state.answer;
        setTimeout(() => state.answer === shown && ((state.answer = null), render()), 14000);
    }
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
    // Sent: the box is ready for the next thing.
    input.value = '';
    if (state.mode === 'agent') {
        return agentAct('queue', text);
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

let quietEnd = false;

async function listen(opts = {}) {
    if (live()) {
        recorder.stop();
        return;
    }
    quietEnd = false;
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
        if (!spoke || quietEnd) {
            state.voice = null;
            mood('');
            // Waiting for an answer that did not come is not a failure: it just stops listening.
            if (!opts.followUp && !quietEnd) {
                state.answer = { results: [{ ok: false, text: "Stopped listening: I didn't hear anything. Click the microphone and try again." }] };
            }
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
    state.voice = { step: 'listening', heard: false, followUp: !!opts.followUp };
    if (!opts.followUp) {
        state.answer = null;
    }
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
    applyTheme(IS_WIDGET ? state.data.widgetTheme : state.data.theme);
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
    document.querySelectorAll('[data-since]').forEach((el) => (el.textContent = sinceText(Number(el.dataset.since))));
    if (state.mode === 'agent' && state.agent) {
        document.querySelectorAll('[data-left]').forEach((el) => (el.textContent = leftText(state.agent.status)));
    }
    if (state.breathe) {
        if (Date.now() - state.breathe.start >= BREATHER_MS) {
            endBreather(true);
        } else {
            const words = document.getElementById('breath');
            if (words) {
                words.textContent = breathePhase();
            }
        }
    }
    const f = state.focus;
    if (f && !f.paused) {
        const left = f.endsAt - Date.now();
        if (left <= 0) {
            const todo = state.data.todos.find((t) => t.id === f.id);
            state.focus = null;
            state.breakOffer = true;
            state.caption = 'Focus done. Nice work. Take a minute to breathe?';
            window.fyx.notify('Focus time is up', `${todo ? todo.text : 'Nice focus'}. Take a minute to breathe, then tick it off or start another round.`);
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
    if (state.wmenu && !e.target.closest('.wmenu, [data-act="wmenu"]')) {
        state.wmenu = false;
        void render();
        if (!e.target.closest('[data-act]')) {
            return;
        }
    }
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
        case 'voice': {
            const speaker = state.settings?.speaker || 'kokoro';
            await window.fyx.saveVoice(speaker === 'groq' ? { groqVoice: el.dataset.v } : speaker === 'gemini' ? { geminiVoice: el.dataset.v } : { id: el.dataset.v });
            await render();
            return speak(greetWords());
        }
        case 'voicetry':
            return speak(greetWords());
        case 'wsize':
        case 'wcorner':
        case 'wlook':
            await window.fyx.widgetAction({ wsize: 'size', wcorner: 'corner', wlook: 'look' }[el.dataset.act], el.dataset.v);
            state.wmenu = false;
            return render();
        case 'quit':
            return window.fyx.quit();
        case 'wmin':
            state.wmenu = false;
            return window.fyx.widgetAction('min');
        case 'wrestore':
            return window.fyx.widgetAction('restore');
        case 'whour':
            state.wmenu = false;
            return window.fyx.widgetAction('hour');
        case 'wclose':
            return window.fyx.widgetAction('close');
        case 'wmenu':
            state.wmenu = !state.wmenu;
            return render();
        case 'wsettings':
            return window.fyx.openCard('settings');
        case 'agent':
            return agentAct(el.dataset.a, el.dataset.v);
        case 'face':
            await window.fyx.saveLook({ face: el.dataset.v });
            state.data = await window.fyx.today();
            return render();
        case 'wop':
            await window.fyx.saveLook({ widgetOpacity: Number(el.dataset.v) });
            return render();
        case 'setkey':
            state.keyCapture = el.dataset.v;
            await window.fyx.pauseKeys(true);
            return render();
        case 'keycancel':
            state.keyCapture = null;
            await window.fyx.pauseKeys(false);
            return render();
        case 'agentmode':
            await window.fyx.saveAgentMode(el.dataset.v);
            return render();
        case 'breathe':
            state.wmenu = false;
            return startBreather();
        case 'breatheend':
            return endBreather(false);
        case 'breatheskip':
            state.breakOffer = false;
            state.caption = null;
            return render();
        case 'clearanswer':
            state.answer = null;
            return render();
        case 'bartoday':
            state.barToday = !state.barToday;
            return render();
        case 'speaker':
            await window.fyx.saveVoice({ speaker: el.dataset.v });
            state.data = await window.fyx.today();
            await render();
            return speak(greetWords());
        case 'learnname': {
            el.disabled = true;
            const { says } = await window.fyx.learnName();
            await render();
            return says ? speak(greetWords()) : say('Fyx couldn’t guess it: type how it sounds, like pruh-TEEK.', true);
        }
        case 'openterms':
            await window.fyx.openTerms();
            return say('Accept the terms on Groq’s page, then press Hear it.');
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
const KEY_NAMES = { ' ': 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Enter: 'Enter', Tab: 'Tab', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', Insert: 'Insert', Delete: 'Delete' };
document.addEventListener(
    'keydown',
    async (e) => {
        if (!state.keyCapture) {
            return;
        }
        e.preventDefault();
        e.stopPropagation();
        const mods = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean);
        if (e.key === 'Escape' && !mods.length) {
            state.keyCapture = null;
            await window.fyx.pauseKeys(false);
            return render();
        }
        const key = /^[a-z0-9]$/i.test(e.key) ? e.key.toUpperCase() : /^F\d{1,2}$/.test(e.key) ? e.key : KEY_NAMES[e.key];
        // A modifier alone: wait for the rest.
        if (!key || !mods.length) {
            return;
        }
        const which = state.keyCapture;
        state.keyCapture = null;
        const out = await window.fyx.setKey(which, `${mods.join('+')}+${key}`);
        if (!out.ok) {
            await window.fyx.pauseKeys(false);
        }
        state.settings = null;
        say(out.text, !out.ok);
    },
    true,
);

document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') {
        return;
    }
    if (IS_WIDGET) {
        return state.wmenu && ((state.wmenu = false), render());
    }
    window.fyx.hide();
});

// Typing glows: the box's edge runs faster while keys are pressed.
let typingTimer;
content.addEventListener('input', (e) => {
    if (e.target.id !== 'ask') {
        return;
    }
    if (live() && state.voice?.followUp) {
        quietEnd = true;
        recorder.stop();
    }
    const box = e.target.closest('.ask');
    box?.classList.add('typing');
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => box?.classList.remove('typing'), 700);
});

// Settings switches act at once.
content.addEventListener('change', async (e) => {
    if (['t-widget', 't-talk'].includes(e.target.id)) {
        void saveSwitches();
    }
    if (e.target.id === 't-myname') {
        await window.fyx.saveLook({ myName: e.target.value });
        state.data = await window.fyx.today();
        return say('Saved. Fyx will learn how to say it.');
    }
    if (e.target.id === 't-name') {
        const saved = await window.fyx.saveName(e.target.value);
        if (saved.ok && saved.says !== e.target.value.trim()) {
            say('Use letters and hyphens, like pruh-TEEK.', true);
        } else if (saved.ok) {
            void speak(greetWords());
        }
    }
});

window.fyx.onVoiceProgress((p) => {
    state.voiceDl = p;
    const button = content.querySelector('[data-act="getvoice"]');
    if (button) {
        button.textContent = `Getting it… ${p}%`;
    }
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

function setLayout(layout) {
    state.layout = layout || state.layout || { size: 'm', corner: 'top' };
    document.body.dataset.size = state.layout.size;
}

window.fyx.onSummon(({ listen: hear, focus, greet }) => {
    mood('awake');
    state.wmenu = false;
    if (greet) {
        setTimeout(() => void speak(greet), 600);
    }
    if (hear && !live()) {
        void listen();
    } else if (focus) {
        document.getElementById('ask')?.focus();
    }
});

// The popup is up in the same corner: the widget fades out of the way until it closes.
window.fyx.onFade((on) => document.body.classList.toggle('faded', !!on));

window.fyx.onAgent((agent) => {
    if (state.mode !== 'agent') {
        return;
    }
    state.agent = agent;
    void render();
});

window.fyx.onWidgetLayout((layout) => {
    setLayout(layout);
    state.wmenu = false;
    void render();
});

window.fyx.onOpen(({ mode, auto, listen: hear, data, shortcut, demo, shot, toast: note, greet, layout, agent }) => {
    state.agent = agent || null;
    // A greeting is shown as it is said, not before.
    state.caption = null;
    // demo: a state to draw for a snapshot (an answer, the voice strip, the voice check).
    state = { ...state, mode, auto, data, shortcut, toast: note ? { text: note, warn: true } : null, answer: null, barToday: false, wmenu: false, ...(demo || {}) };
    if (IS_WIDGET) {
        setLayout(layout);
    }
    if (shot) {
        // A new picture: what to do with it and where start fresh.
        state.shot = shot;
        state.shotAsk = null;
        state.shotFolder = undefined;
    }
    applyTheme(IS_WIDGET ? data?.widgetTheme : data?.theme);
    mood(document.body.classList.contains('snap') || mode === 'agent' ? state.mood || '' : 'awake');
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
