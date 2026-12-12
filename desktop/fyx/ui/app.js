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

// The font arrives a moment after the first drawing and takes more room: the card is measured again, or its end is cut off.
document.fonts?.addEventListener('loadingdone', () => {
    if (!IS_WIDGET && state.data) {
        window.fyx.resize(content.scrollHeight + 12);
    }
});

let state = { mode: 'today', data: null, auto: false, shortcut: '', toast: null, answer: null, voice: null, wake: null };
let idleTimer;
let recorder;

const live = () => recorder && recorder.state === 'recording';
/** The chosen design, on the whole page, with the person's accent. */
function applyTheme(theme) {
    applyLook(theme, state.data?.accent, state.data?.wallPalette, state.data?.corners, state.data?.appearance, state.data?.widgetCustom, wallSeed);
    // Whether Windows is dark now, as main saw it (auto follows it in CSS; this is only for reading it back).
    document.documentElement.dataset.system = state.data?.systemDark ? 'dark' : 'light';
    // Apple Glass (and Custom on a glass base) draw the wallpaper; Material takes its colour from it when no accent is chosen.
    if (IS_WIDGET && wallNeeded()) {
        void loadWall();
    }
}

/** Whether the design on now needs the desktop's picture: the glass ones, and Material while the person has chosen no colour. */
function wallNeeded() {
    const d = document.documentElement.dataset;
    return d.layout === 'glance' || d.look === 'glass' || (d.look === 'custom' && d.base === 'glass') || (d.look === 'material' && !/^#[0-9a-f]{6}$/i.test(state.data?.accent || ''));
}

// ---- Liquid glass: the real wallpaper behind the card, blurred, lined up with where the window sits ----
const wallEl = document.getElementById('wall');
let wall; // undefined: not asked yet. null: there is no picture. Otherwise { url, light, width, height }.
let wallSeed; // The picture's main colour, for Material.
let wallAsking;
let geometry = { x: 0, y: 0 };

/** The picture's main colour (for Material) and how light it is overall (for the glass's scrim), from a small copy drawn once. */
function wallColourOf(url) {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            try {
                const canvas = document.createElement('canvas');
                canvas.width = 64;
                canvas.height = 36;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                ctx.drawImage(img, 0, 0, 64, 36);
                const data = ctx.getImageData(0, 0, 64, 36).data;
                let sum = 0;
                for (let i = 0; i + 3 < data.length; i += 4) {
                    sum += luminance(hexOf([data[i], data[i + 1], data[i + 2]]));
                }
                resolve({ seed: seedOfPixels(data), lum: sum / (data.length / 4) });
            } catch {
                resolve(undefined);
            }
        };
        img.onerror = () => resolve(undefined);
        img.src = url;
    });
}

/** Fetches the desktop's picture once (again when `fresh`, after the wallpaper changed) and lays it behind the card. */
async function loadWall(fresh) {
    if (fresh) {
        wall = undefined;
    }
    if (wall === undefined) {
        wallAsking ??= (async () => {
            wall = (await window.fyx.wallpaper()) || null;
            const before = wallSeed;
            if (wall) {
                wallEl.style.backgroundImage = `url("${wall.url}")`;
                wallEl.style.backgroundSize = `${wall.width}px ${wall.height}px`;
                document.documentElement.dataset.wall = wall.light ? 'light' : 'dark';
                const found = await wallColourOf(wall.url);
                wallSeed = found?.seed;
                // A vivid orange is bright to the eye even where its grey average is not: the picture's own luminance decides.
                if (found) {
                    document.documentElement.dataset.wall = found.lum > 0.2 ? 'light' : 'dark';
                }
            } else {
                wallEl.style.backgroundImage = '';
                delete document.documentElement.dataset.wall;
                wallSeed = undefined;
            }
            wallAsking = undefined;
            // Material's colours come from the picture: drawn again once it is known.
            if (wallSeed !== before && state.data) {
                applyTheme(IS_WIDGET ? state.data.widgetTheme : state.data.theme);
            }
        })();
        await wallAsking;
    }
    placeWall();
}

// The wallpaper changed while Fyx is open (main tells the widget): the glass picture and Material's colour follow it.
window.fyx.onWallChanged?.(() => {
    if (IS_WIDGET && wallNeeded()) {
        void loadWall(true);
    } else {
        wall = undefined;
    }
});

function placeWall() {
    // The card sits 5px into its window (the frame and its edge); the layer reaches 40px past the card for the blur.
    wallEl.style.backgroundPosition = `${-(geometry.x + 5) + 40}px ${-(geometry.y + 5) + 40}px`;
    // Glance's cards each draw their own piece of it (ui/layouts.js).
    if (typeof placeTileWalls === 'function') {
        placeTileWalls();
    }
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
    // Never left looking busy: thinking that has gone on this long is not thinking.
    if (m === 'thinking') {
        moodTimer = setTimeout(() => document.body.dataset.mood === 'thinking' && mood(''), 30_000);
    }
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
    if (document.body.dataset.mood === 'thinking') {
        mood('');
    }
    if (state.live) {
        state.caption = state.live;
        state.live = null;
        state.liveDone = '';
        void render();
    }
}

async function speak(text, opts) {
    if (!text || !state.data?.talk) {
        return false;
    }
    stopSpeaking(true);
    state.live = text;
    state.liveDone = '';
    state.liveShown = '';
    const res = await window.fyx.speak(text, opts);
    if (!res.ok) {
        return speakWithWindows(text);
    }
    speakId = res.id;
    lastArrived = false;
    mood('thinking');
    // No sound after a while: the words are shown anyway.
    silentTimer = setTimeout(() => !playing && !state.liveShown && finishLive(), 7000);
    void render();
    return true;
}

/** The voice Windows already has: at once, with nothing to download, until the natural one has been fetched. */
function speakWithWindows(text) {
    const synth = window.speechSynthesis;
    if (!synth?.getVoices().length) {
        finishLive();
        return false;
    }
    const line = new SpeechSynthesisUtterance(text);
    const words = text.split(/\s+/);
    let said = 0;
    line.onstart = () => mood('speaking');
    line.onboundary = (e) => {
        if (e.name === 'word') {
            said++;
            setLive(words.slice(0, said).join(' '));
        }
    };
    line.onend = () => {
        setLive(text);
        spokeAll();
    };
    line.onerror = () => finishLive();
    speakId = -2;
    synth.speak(line);
    return true;
}

/** Stops the voice; the words said so far become the whole text again, unless new words replace them (quiet). */
function stopSpeaking(quiet = false) {
    window.fyx.stopSpeech();
    window.speechSynthesis?.cancel();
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

const time = (at) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** FreeAgentCoder's mark, the same path as media/icon.svg: two brackets round a square. */
// ---- A breather: one minute of slow breathing (in for four seconds, out for six), the sphere leading it ----
const BREATH_MS = 10_000;
const BREATHER_MS = 60_000;

function breathePhase() {
    const b = state.breathe;
    const t = (Date.now() - b.start) % BREATH_MS;
    return t < 4000 ? 'Breathe in' : 'Breathe out';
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

/** Auto: Material's tile on the Material look, the sphere on the others (the owner, 22 Nov: a Material face). */
const faceShown = (f, look) => (f === 'auto' || !f ? (look === 'material' ? 'material' : 'sphere') : f);

/** Fyx's face, the person's choice: the sphere, Material's tile, FreeAgentCoder's logo on its tile, or none. */
function face(cls = '') {
    const f = faceShown(state.data?.face, document.documentElement.dataset.look);
    if (f === 'none') {
        return '';
    }
    if (f === 'material') {
        return orb().replace('class="orb"', `class="orb mface ${cls}"`);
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
const clockText = (d) => `${d.date} · ${time(Date.now())}`;

/** When a to-do is due, said the way a person would, and kept current while the card is open. */
function dueLabel(at) {
    const left = at - Date.now();
    if (left < -60000) {
        return 'overdue';
    }
    // A deadline with only a date: the day, not "11:59 PM".
    if (wholeDay(at)) {
        return `due ${dayText(at)}`;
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
    const also = (t.copies || []).join(',');
    const alsoAttr = also ? ` data-also="${esc(also)}"` : '';
    const times = t.copies?.length ? `<span class="times" title="On your list ${t.copies.length + 1} times">×${t.copies.length + 1}</span>` : '';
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
        <button class="check" data-act="toggle" data-id="${esc(t.id)}"${alsoAttr} aria-label="${t.done ? 'Mark not done' : 'Mark done'}"></button>
        <span class="stack"><span class="text" title="${esc(t.text)}">${esc(t.text)}</span>${agent || due || times ? `<span class="meta">${times}${agent}${due}</span>` : ''}</span>
        <span class="acts">${acts}<button class="mini" data-act="remove" data-id="${esc(t.id)}"${alsoAttr} aria-label="Remove">×</button></span></div>`;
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
// The box only goes to VS Code when asked to, by New task: an old choice saved here sent everything there.
const toAgent = () => !!state.toAgent || (state.mode !== 'bar' && state.data?.target === 'vscode');

function targetSwitch() {
    const t = toAgent() ? 'vscode' : 'desktop';
    return `<div class="target" role="radiogroup" aria-label="Where it goes">
        <button role="radio" aria-checked="${t === 'desktop'}" class="${t === 'desktop' ? 'on' : ''}" data-act="target" data-v="desktop" title="Fyx does it on this computer">Desktop</button>
        <button role="radio" aria-checked="${t === 'vscode'}" class="${t === 'vscode' ? 'on' : ''}" data-act="target" data-v="vscode" title="Goes straight to FreeAgentCoder in VS Code">VS Code</button></div>`;
}

function askBox(placeholder) {
    const on = live() || state.voice?.step === 'thinking';
    if (toAgent()) {
        placeholder = 'What should FreeAgentCoder build or fix?';
    }
    return `${targetSwitch()}<div class="ask"><input id="ask" type="text" placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false" aria-label="${esc(placeholder)}">
        <button class="lens" data-act="capture" title="Show it: pick part of your screen for FreeAgentCoder (${keyHint('Ctrl+Alt+S')})" aria-label="Show part of your screen">${ICONS.scan}</button>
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
    // Spoken, it appears in step with the voice; with no voice it is simply there. What a mail says is there at once.
    const speaking = a.reply && state.live === a.reply && !a.mail;
    const reply = a.reply ? `<p class="reply" ${speaking ? 'data-live' : ''}>${esc(speaking ? state.liveShown || '…' : a.reply)}</p>` : '';
    const did = a.results?.length
        ? `<ul class="did">${a.results
              .map((r, i) => `<li class="${r.ok ? 'ok' : 'no'}"><span class="tick">${r.ok ? ICONS.check : ICONS.alert}</span><span>${esc(r.text)}${r.suggest ? ` <button class="mini send" data-act="suggest" data-i="${i}">Send to VS Code</button>` : ''}${r.offer === 'freeagentcoder' ? ` <button class="mini send" data-act="openlink" data-v="freeagentcoder">Get FreeAgentCoder</button>` : ''}</span></li>`)
              .join('')}</ul>`
        : '';
    // A plan with steps is done or not done ("Do it" / "Not now"); a plain question stays Yes / No.
    const planned = a.details?.length > 0;
    const yesNo = a.confirm ? `<span class="trow ayesno">${bbtn('planyes', planned ? 'Do it' : 'Yes', 'on-tile', `data-v="${esc(a.confirm)}"`)}${bbtn('planno', planned ? 'Not now' : 'No', 'ghost', `data-v="${esc(a.confirm)}"`)}</span>` : '';
    // Work Fyx does (lib/work): what it would change, before the yes. 12 Dec 2026, the owner: agentic work needs "more visual
    // clarity and understanding of what they are doing", not a small text list. A plan card: each thing Fyx will do as a row
    // (what, then the value), what is left for the person marked as theirs, all of it (it scrolls), and the line that nothing
    // happens before Do it.
    const row = (d) => {
        const at = d.indexOf(': ');
        const yours = /\b(yours?|yourself|you type|pick it|you pick|for you)\b/i.test(d);
        const [what, value] = at > 0 && at < 40 ? [d.slice(0, at), d.slice(at + 2)] : ['', d];
        // An address or a file name breaks after its @ or dot, never in the middle of a word.
        return `<li class="${yours ? 'you' : 'do'}"><i aria-hidden="true">${yours ? '!' : ICONS.check}</i><span>${what ? `<small>${esc(what)}</small>` : ''}<b>${esc(value).replace(/([@.\/_-])(?=\S)/g, '$1<wbr>')}</b></span>${yours ? '<em>You</em>' : ''}</li>`;
    };
    const details = a.details?.length
        ? `<div class="plancard"><div class="pc-top"><span class="pc-badge">Plan</span><span class="pc-n">${a.details.length} step${a.details.length === 1 ? '' : 's'}</span></div><ol class="pc-steps">${a.details.slice(0, 30).map(row).join('')}</ol>${a.confirm ? '<small class="pc-safe">Nothing happens until you press Do it.</small>' : ''}</div>`
        : '';
    const workAfter = a.workUndo || a.file ? `<span class="trow">${a.file ? bbtn('workshow', 'Show file', 'on-tile', `data-v="${esc(a.file)}"`) : ''}${a.workUndo ? bbtn('workundo', 'Undo', 'ghost', `data-v="${esc(a.workUndo)}"`) : ''}</span>` : '';
    // Things to pick between, as cards: one tap, nothing to type.
    const choices = a.choices?.length ? `<div class="wpick">${a.choices.map((c) => `<div class="wcard"><button class="wmain" data-act="planyes" data-v="${esc(c.key)}"><b>${esc(c.title)}</b>${c.sub ? `<small>${esc(c.sub)}</small>` : ''}${c.preview ? `<em>${esc(c.preview)}</em>` : ''}</button>${c.file ? `<button class="wopen" data-act="workshow" data-v="${esc(c.file)}" title="Show the file">Show</button>` : ''}</div>`).join('')}</div>` : '';
    // A model's answer can be reported (Store policy 11.16): small and quiet, never in the way of the answer itself.
    const report = a.ai && a.reply && a.asked ? `<button class="areport" data-act="report" data-t="answer" title="Report this answer: wrong, harmful or offensive">Report</button>` : '';
    return `<div class="answer rise">${said}${reply}${report}${details}${choices}${yesNo}${workAfter}${a.mail ? mailPoint(a.mail) : ''}${did}${a.retry ? `<span class="trow">${bbtn('retry', 'Try again', 'on-tile', `data-v="${esc(a.retry)}"`)}</span>` : ''}${a.undoMail ? `<span class="trow">${bbtn('mailundo', 'Undo', 'ghost', `data-v="${a.undoMail}"`)}</span>` : ''}${a.smart === false ? smartNote() : ''}${a.limit ? voiceOutNote(a.down) : ''}${state.askTalk ? askTalkNote() : ''}${voiceDlLine()}</div>`;
}

/** A voice download under way, wherever the person is: how far, of how much, and a way to stop it (Store policy 10.1.2.10). */
function voiceDlLine() {
    const p = state.voiceDl;
    if (typeof p !== 'number' || p < 0) {
        return '';
    }
    return `<div class="smartnote vdl"><span data-voicepct>Getting the laptop voice: ${p}% of ${state.data?.voiceMb || 156} MB</span><span class="trow"><button class="bbtn ghost" data-act="voicecancel">Cancel</button></span></div>`;
}

/** The main point of a mail, worked out on this computer, with the whole mail one press away. */
function mailPoint(m) {
    const point = m.point ? `<p class="mpoint">${esc(m.point)}</p>` : '';
    const rest = (m.items || []).slice(1, 3).map((x) => `<button class="mnextone" data-key="mnext-${x.uid}" data-act="mailmore" data-v="${x.uid}"><span class="blabel">${esc(x.label)}${x.when && x.when !== 'over' ? ` · ${esc(x.when)}` : ''}</span><b>${esc(x.what)}</b><small>${esc(x.from)}</small></button>`).join('');
    const read = m.uid ? bbtn('mailmore', m.hasLogin ? 'Read more · login inside' : 'Read more', 'on-tile', `data-v="${m.uid}"`) : '';
    return `<div class="mailpoint">${point}<span class="trow">${read}${bbtn('mailall', 'All mail', 'ghost')}</span>${rest ? `<div class="mnextlist">${rest}</div>` : ''}</div>`;
}

/** The ways to more voice and understanding: the keys the person already has, or a free one. */
function keyButtons() {
    const d = state.data;
    const there = d?.keysThere?.total || 0;
    const shared = (d?.keysHere?.groq || 0) + (d?.keysHere?.gemini || 0);
    return `<span class="trow">${there && !shared ? `<button class="bbtn on-tile" data-act="sharekeys">Use my ${there} FreeAgentCoder key${there === 1 ? '' : 's'}</button>` : ''}<button class="bbtn ${there && !shared ? 'ghost' : 'on-tile'}" data-act="getkey">Get a free Groq key</button></span>`;
}

/** Fyx answered with its plain rules: it says why, and the way to fix it is one click away. */
function smartNote() {
    return `<div class="smartnote"><span>I understand much more with an AI key.</span>${keyButtons()}</div>`;
}

/** Today's free voice is used up (or out of reach): said plainly, with the way on right there. */
function voiceOutNote(down) {
    const limit = state.data?.voiceFree?.limit || 20;
    return `<div class="smartnote first"><span>${down ? 'Free voice isn’t available right now. A free key of your own gets you talking in about a minute.' : `That’s today’s ${limit} free voice requests. With your own key there’s no daily limit, and it’s free.`} You can still type to me.</span>${keyButtons()}</div>`;
}

/** Asked once, after the first spoken question: not everyone wants a computer talking out loud. Its size is said first. */
function askTalkNote() {
    return `<div class="smartnote"><span>Want me to say my answers out loud? My natural voice is a one-time ${state.data?.voiceMb || 156} MB download, and you can stop it.</span><span class="trow"><button class="bbtn on-tile" data-act="talkyes">Yes, talk</button><button class="bbtn ghost" data-act="talkno">No, just text</button></span></div>`;
}

function toast() {
    return state.toast ? `<div class="toast rise ${state.toast.warn ? 'warn' : ''}">${esc(state.toast.text)}</div>` : '';
}

/**
 * FreeAgentCoder offered, never demanded: only when the person points the bar at VS Code and it is not there yet. Fyx
 * works without it (a Store reviewer's clean PC has no VS Code), so the bar no longer warns everyone who opens it.
 */
function reconnectNote(d) {
    return d.linked === false && toAgent()
        ? `<div class="smartnote rise"><span>Code with FreeAgentCoder in VS Code: a free extension. Once VS Code is open with it, Fyx sends it work and shows your projects.</span><span class="trow"><button class="bbtn ghost" data-act="openlink" data-v="freeagentcoder">Get FreeAgentCoder</button></span></div>`
        : '';
}

/** Said once, where the bar is empty: what answers are made of (Store policy 11.16). */
function aiNote() {
    return '<p class="ainote">Answers come from AI models and can be wrong.</p>';
}

// ---- The desktop widget: a bento of what is real right now. No tile ever shows a number that is not true. ----
/** How corners look: a soft phone-like curve, or the small one Windows windows have. */
function cornersPicker(current) {
    const mine = current === 'regular' ? 'regular' : 'round';
    return `<span class="seg" role="radiogroup" aria-label="Corners">${[['round', 'Rounded'], ['regular', 'Windows']].map(([v, label]) => `<button class="${mine === v ? 'on' : ''}" data-act="wcorners" data-v="${v}">${label}</button>`).join('')}</span>`;
}

/** The design: Classic is the standard, and Wallpaper takes its colours from the desktop. */
function lookPicker() {
    // Apple look (5 Dec 2026): one choice, Auto (Windows' own), Light or Dark. An old look name is read as the one it maps to.
    const saved = state.data?.appearance;
    const mine = saved === 'light' || saved === 'dark' ? saved : 'auto';
    return `<span class="seg" role="radiogroup" aria-label="Appearance">${APPEARANCES.map(([v, label]) => `<button class="${mine === v ? 'on' : ''}" role="radio" aria-checked="${mine === v}" data-act="wlook" data-v="${v}">${label}</button>`).join('')}</span>`;
}

/** And a colour of the person's own for the main tile: any of these, or any at all. */
function accentPicker(current) {
    // The Apple look has no colour of its own to pick: state is shown by one small dot, in the state's colour.
    return '';
    const mine = /^#[0-9a-f]{6}$/i.test(current || '') ? current.toLowerCase() : 'auto';
    const known = ACCENTS.some(([hex]) => hex === mine);
    return `<div class="accents" role="radiogroup" aria-label="Accent colour"><button class="adot auto ${mine === 'auto' ? 'on' : ''}" data-act="waccent" data-v="auto" title="The look's own colour" aria-label="The look's own colour">A</button>
        ${ACCENTS.map(([hex, name]) => `<button class="adot ${mine === hex ? 'on' : ''}" data-act="waccent" data-v="${hex}" title="${name}" aria-label="${name}"><i data-dot="${hex}"></i></button>`).join('')}
        <label class="adot custom ${mine !== 'auto' && !known ? 'on' : ''}" title="Any colour you like"><input type="color" id="t-accent" value="${mine === 'auto' ? '#d97757' : mine}" aria-label="Any colour you like"></label></div>`;
}

const FOCUS_CHOICES = [25, 45, 15];
function focusMinutes() {
    try {
        const saved = Number(localStorage.getItem('fyx-focus'));
        return FOCUS_CHOICES.includes(saved) ? saved : 25;
    } catch {
        return 25;
    }
}

const agentNow = (d) => d.agentNow || { connected: false, status: null, key: '' };
const stepLine = (s) => `Step ${s.steps + 1} · <span data-since="${s.startedAt}">${sinceText(s.startedAt)}</span>`;

const bbtn = (act, label, kind = '', attrs = '') => `<button class="bbtn ${kind}" data-act="${act}" ${attrs}>${label}</button>`;
const agentBtn = (a, label, kind = '') => bbtn('agent', label, kind, `data-a="${a}"`);

/** "Editing src/components/Navbar.tsx" is "Editing Navbar.tsx": a path shows as its file name, so it never breaks mid-word. */
const fileOnly = (text) => String(text ?? '').replace(/(?:[A-Za-z]:)?(?:[\w.@~-]+[\\/])+([\w.@-]+)/g, '$1');

/** The first whole words of a line that fit in `max` letters: nothing is cut mid-word and there is no "…". */
const shortWords = (text, max) => {
    const out = [];
    let length = 0;
    for (const word of String(text ?? '').split(/\s+/).filter(Boolean)) {
        if (out.length && length + 1 + word.length > max) {
            break;
        }
        out.push(word);
        length += (out.length > 1 ? 1 : 0) + word.length;
    }
    return out.join(' ');
};

const hreply = (text) => (text ? `<div class="hreply" title="${esc(text)}">${esc(text)}</div>` : '');
const openCorner = () => `<button class="barrow" data-act="vscode" title="Open in VS Code" aria-label="Open in VS Code">${ICONS.arrow}</button>`;

/** The main tile: the OK the agent waits on, the task it is on, what it just did; else what is next. */
function heroTile(d) {
    const s = agentNow(d).status;
    if (s) {
        const body = {
            working: () => `${s.doing ? `<div class="hdoing" title="${esc(s.doing)}">${esc(fileOnly(s.doing))}</div>` : ''}${s.estimate ? `<div class="hbar"><i id="hbar" data-width="${estimatePct(s).toFixed(1)}"></i></div>` : ''}
                <div class="hmeta"><span>${stepLine(s)}</span></div>
                <div class="hrow">${agentBtn('stop', 'Stop')}</div>`,
            waiting: () => `<div class="hask" title="${esc(s.approval?.label || '')}">${esc(s.approval?.label || 'It needs your OK to go on.')}</div>
                <div class="hrow">${agentBtn('allow', 'Allow', 'solid')}${s.approval && !s.approval.dangerous ? agentBtn('allow-rest', 'Allow all') : ''}${agentBtn('deny', 'Deny')}</div>`,
            done: () => `${hreply(s.reply)}<div class="hmeta"><span>In ${esc(durText(s))}${s.files ? ` · ${s.files} file${s.files === 1 ? '' : 's'} changed` : ''}</span></div>
                <div class="hrow">${s.preview ? agentBtn('preview', 'See it', 'solid') : ''}${agentBtn('open', 'Review', s.preview ? '' : 'solid')}</div>`,
            paused: () => `${hreply(s.reply)}<div class="hmeta"><span>After ${esc(durText(s))}: it can pick up where it stopped</span></div>
                <div class="hrow">${agentBtn('continue', 'Continue', 'solid')}${agentBtn('open', 'Look')}</div>`,
        }[s.state] || (() => `${hreply(s.reply)}<div class="hmeta"><span>After ${esc(durText(s))}</span></div><div class="hrow">${agentBtn('open', 'Look in VS Code', 'solid')}</div>`);
        return `<div class="bt hero ${esc(s.state)}" id="hero" data-slot="hero"><div class="htop"><span class="hbadge"><i></i>${esc(AGENT_STATE[s.state] || '')}</span>${openCorner()}</div>
            <div class="htitle" title="${esc(s.task)}">${esc(s.task)}</div><span class="spacer"></span>${body()}</div>`;
    }
    const idle = (label, title, sub, buttons) => `<div class="bt hero idle" id="hero" data-slot="hero"><div class="htop"><span class="blabel">${esc(label)}</span>${openCorner()}</div>
        <div class="htitle" title="${esc(title)}">${esc(title)}</div>${sub ? `<div class="hmeta"><span>${esc(sub)}</span></div>` : ''}<span class="spacer"></span><div class="hrow">${buttons}</div></div>`;
    // What was just done, and what it said: the first thing to see, for half an hour.
    const last = agentNow(d).recent?.[0];
    if (last && Date.now() - last.at < 30 * 60_000) {
        return recentTile(last);
    }
    if (d.focus) {
        const f = d.focus;
        return idle('Next up', f.text, f.dueAt ? dueLabel(f.dueAt) : '', `${bbtn('doit', 'Do it', 'solid', `data-id="${esc(f.id)}" title="Hand it to FreeAgentCoder"`)}${bbtn('toggle', 'Done', '', `data-id="${esc(f.id)}"`)}`);
    }
    if (d.pickUp) {
        return idle('Pick up', d.pickUp.prompt, `Paused in ${d.pickUp.project}`, bbtn('continue', 'Continue', 'solid'));
    }
    if (d.linked === false) {
        return idle('Not connected yet', 'Open VS Code', 'With FreeAgentCoder there, they connect by themselves.', bbtn('vscode', 'Open VS Code', 'solid'));
    }
    if (last) {
        return recentTile(last);
    }
    if (d.finished?.[0]) {
        return recentTile({ task: d.finished[0].prompt, state: 'done', when: d.finished[0].when, project: d.finished[0].project });
    }
    const n = agentNow(d);
    const project = d.projects.find((x) => x.name === n.project) || (n.project ? { name: n.project } : d.projects.find((x) => x.changes) || d.projects[0]);
    return idle(project ? [project.name, project.branch].filter(Boolean).join(' · ') : 'Ready', 'Build, fix or explain anything', project?.note || '', bbtn('newtask', 'New task', 'solid'));
}

const RECENT_WORD = { answered: 'Answered', done: 'Done', paused: 'Paused', stopped: 'Stopped', failed: 'Ran into a problem' };

function agoText(at) {
    const minutes = Math.round((Date.now() - at) / 60_000);
    return minutes < 1 ? 'just now' : minutes < 60 ? `${minutes} min ago` : `${Math.round(minutes / 60)} h ago`;
}

/** The last thing done: what was asked, how it ended, and the start of what the agent said. */
function recentTile(r) {
    const preview = r.preview ? bbtn('agent', 'See it', 'solid', `data-a="preview" data-v="${esc(r.preview)}"`) : '';
    return `<div class="bt hero idle recent" id="hero" data-slot="hero"><div class="htop"><span class="blabel">${esc(r.at ? agoText(r.at) : r.when || 'Last task')}</span><span class="rstate ${esc(r.state)}"><i></i>${esc(RECENT_WORD[r.state] || '')}</span></div>
        <div class="htitle" title="${esc(r.task)}">${esc(r.task)}</div>${hreply(r.reply)}${r.files ? `<div class="hmeta"><span>${r.files} file${r.files === 1 ? '' : 's'} changed</span></div>` : ''}
        <span class="spacer"></span><div class="hrow">${preview}${bbtn('vscode', 'Open', preview ? '' : 'solid')}${bbtn('newtask', 'New task')}</div></div>`;
}

/** The top: connected to what, a hello, and in a line where things stand and what could come next. */
// The small widget has no room for the date beside "Connected · project": it keeps only the time.
const nowLine = (now = new Date()) => {
    const clock = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return clock;
};

// Where a text is allowed this many lines at most (fitWords drops whole trailing words, no dots). Only elements that hold plain text.
const FIT_LINES = [['.htitle', 3], ['.otitle', 3], ['.hask', 3], ['.hreply', 2], ['.opoint', 2], ['.hdoing', 2], ['.otick span', 2], ['.oagenda span', 2], ['.omailrow b', 2], ['.onextrow span', 2], ['.oprojrow b', 2], ['.oprojrow small', 1], ['.ojob b', 2], ['.ojob small', 2], ['.minfo span', 1], ['.msubj', 2], ['.mrowmail small', 2], ['.item .text', 2], ['.pickup .text', 2], ['.yday .text', 1]];

/** Once per drawing: every long text fits its lines by whole words. */
function fitText() {
    for (const [selector, lines] of FIT_LINES) {
        document.querySelectorAll(selector).forEach((el) => fitWords(el, lines));
    }
    // The new layouts' texts say how many lines they may take.
    document.querySelectorAll('.lgrid [data-fit]').forEach((el) => fitWords(el, Number(el.dataset.fit) || 2));
    if (typeof fitTiles === 'function') {
        fitTiles();
    }
}
document.fonts?.ready.then(() => fitCards());

/** Every word on the cards stays whole, whatever the size of the widget. */
function fitCards() {
    fitText();
    if (!IS_WIDGET || state.mode !== 'widget') {
        return;
    }
    let left = 0;
    document.querySelectorAll('.ocard > .bt').forEach((box) => {
        // The little strip of time is one size. The list beside the big stack does not grow past its neighbour.
        if (box.closest('.s-time')) {
            return;
        }
        // Apple look: type keeps its designed size. A card only shrinks (to 0.92 at most) when its words do not fit; it never grows.
        const out = FyxOS.fit(box, 1);
        if (box.parentElement.dataset.d === '0') {
            left += out;
        }
    });
    helloFit();
    const d = state.data;
    const wish = { tight: left > 0, things: (d?.mailCards?.length || 0) + (d?.counts?.open || 0) };
    if (wish.tight !== lastFit.tight || wish.things !== lastFit.things) {
        lastFit = wish;
        window.fyx.widgetFit(wish);
    }
    if (d && document.body.classList.contains('away')) {
        pillRefresh(d);
    }
}
let lastFit = {};

/** The greeting stays on its lines: a long one gets smaller, and only then takes another line. */
function helloFit() {
    for (const line of document.querySelectorAll('.bhello .hl')) {
        line.classList.remove('s1', 's2', 'wrap');
        const over = () => line.scrollWidth > line.clientWidth + 1;
        if (over()) {
            line.classList.add('s1');
            if (over()) {
                line.classList.replace('s1', 's2');
                if (over()) {
                    line.classList.add('wrap');
                }
            }
        }
    }
}

const clockLine = () => {
    const now = new Date();
    return `${now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · ${now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}`;
};

// ---- The folded pill: a small stack of its own ----
const PILL_STAYS = 5000;
const PILL_URGENT_STAYS = 8000;
const PILL_LEAVES = 320;
const pill = { items: [], at: 0, known: new Set(), timer: 0, held: false, wheelAt: 0 };

function pillFacts(d) {
    const s = agentNow(d).status;
    return {
        status: s ? { state: s.state, word: AGENT_STATE[s.state] || '', task: s.task, label: s.approval?.label, left: s.state === 'working' ? leftText(s) : '' } : null,
        mails: d.mailCards || [],
        todos: (d.todos || []).filter((t) => !t.done).map((t) => ({ id: t.id, text: t.text, when: t.dueAt ? dueLabel(t.dueAt) : '' })),
        done: d.counts?.doneToday || 0,
        open: d.counts?.open || 0,
        focusLeft: state.focus && !state.focus.paused ? mmss(state.focus.endsAt - Date.now()) : '',
    };
}

/** Today's list, ending each round on something new from the kit. */
function pillList(d) {
    const ask = pill.items.find((i) => i.key === 'kit');
    return [...pillItems(pillFacts(d)), ask || { key: 'kit', kind: 'ask', text: helloNew('ask', d).bold }];
}

/** Makes the pill as wide as its words need, then as tall, so none are cut. The size moves with the fold's own easing. */
function pillSize(text) {
    const card = document.getElementById('card');
    const el = document.getElementById('awaypill');
    let probe = document.getElementById('awayprobe');
    if (!probe) {
        probe = document.createElement('div');
        probe.id = 'awayprobe';
        probe.className = 'awaypill probe';
        probe.setAttribute('aria-hidden', 'true');
        card.append(probe);
    }
    const dots = pill.items.length > 1 ? '<span class="apdots"><i></i></span>' : '';
    probe.innerHTML = `<span class="apface">${MARK}</span><span class="apt"><b>${esc(clockLine())}</b><span class="apslot"><small>${esc(text)}</small></span></span>${dots}`;
    probe.classList.remove('wrap');
    probe.style.width = 'max-content';
    const width = Math.min(probe.offsetWidth + 1, card.clientWidth);
    probe.classList.add('wrap');
    probe.style.width = `${width}px`;
    const height = Math.max(60, probe.offsetHeight);
    card.style.setProperty('--pill-w', `${width}px`);
    card.style.setProperty('--pill-h', `${height}px`);
    el.style.width = `${width}px`;
    el.style.height = `${height}px`;
    window.fyx.pillBox({ width, height });
}

/** Shows the item it is on: the old words go up, the new ones come up from below. */
function pillShow(slide = true) {
    const el = document.getElementById('awaypill');
    const slot = document.getElementById('apslot');
    const item = pill.items[pill.at];
    if (!slot || !item) {
        return;
    }
    const moving = slide && !STILL_MOTION && !document.hidden;
    for (const old of [...slot.children]) {
        if (moving) {
            old.classList.remove('enter');
            old.classList.add('leave');
            setTimeout(() => old.remove(), PILL_LEAVES);
        } else {
            old.remove();
        }
    }
    const line = document.createElement('small');
    line.textContent = item.text;
    if (moving) {
        line.classList.add('enter');
    }
    slot.append(line);
    const dots = document.getElementById('apdots');
    if (dots) {
        dots.innerHTML = pill.items.length > 1 ? pill.items.map((_, i) => `<i class="${i === pill.at ? 'on' : ''}"></i>`).join('') : '';
    }
    el.classList.toggle('urgent', !!item.urgent);
    pillSize(item.text);
}

function pillPlan() {
    clearTimeout(pill.timer);
    if (pill.held || isAsleep() || !document.body.classList.contains('away')) {
        return;
    }
    pill.timer = setTimeout(() => pillStep(1), pill.items[pill.at]?.urgent ? PILL_URGENT_STAYS : PILL_STAYS);
}

function pillStep(by) {
    const d = state.data;
    if (!d || !pill.items.length) {
        return;
    }
    let next = pill.at + by;
    // Round again: what is true now, with a new line from the kit at the end.
    if (next >= pill.items.length) {
        pill.items = pill.items.filter((i) => i.key !== 'kit');
        pill.items = pillList(d);
        next = 0;
    } else if (next < 0) {
        next = pill.items.length - 1;
    }
    pill.at = next;
    pillShow();
    pillPlan();
}

/** Something new and pressing comes straight to the front, and the pill gives a little jump to say so. */
function pillRefresh(d) {
    const showing = pill.items[pill.at]?.key;
    const shownText = pill.items[pill.at]?.text;
    const items = pillList(d);
    const fresh = items.find((i) => !pill.known.has(i.key) && (i.urgent || i.fresh));
    items.forEach((i) => pill.known.add(i.key));
    pill.items = items;
    const el = document.getElementById('awaypill');
    if (fresh) {
        pill.at = items.indexOf(fresh);
        pillShow();
        el?.classList.remove('nudge');
        void el?.offsetWidth;
        el?.classList.add('nudge');
        pillPlan();
        return;
    }
    const still = items.findIndex((i) => i.key === showing);
    pill.at = still >= 0 ? still : 0;
    if (still < 0 || items[pill.at].text !== shownText) {
        pillShow(still < 0);
        pillPlan();
    }
}

function pillOpen(d) {
    const el = document.getElementById('awaypill');
    if (!el || !d) {
        return;
    }
    el.innerHTML = `<span class="apface">${MARK}</span><span class="apt"><b data-clock>${esc(clockLine())}</b><span class="apslot" id="apslot"></span></span><span class="apdots" id="apdots"></span>`;
    pill.items = [];
    pill.items = pillList(d);
    pill.known = new Set(pill.items.map((i) => i.key));
    pill.at = 0;
    pill.held = false;
    pillShow(false);
    pillPlan();
}

if (IS_WIDGET) {
    const el = document.getElementById('awaypill');
    el.addEventListener('click', () => {
        const item = pill.items[pill.at];
        window.fyx.pillAct({ kind: item?.kind, uid: item?.uid });
    });
    el.addEventListener('wheel', (e) => {
        e.preventDefault();
        if (Date.now() - pill.wheelAt > 260) {
            pill.wheelAt = Date.now();
            pillStep(Math.sign(e.deltaY) || 1);
        }
    }, { passive: false });
    // Under the mouse it holds still, so it can be read and pressed.
    window.fyx.onPillOver((over) => {
        pill.held = !!over;
        el.classList.toggle('over', !!over);
        if (over) {
            clearTimeout(pill.timer);
        } else {
            pillPlan();
        }
    });
}

/** The main point right now: what Fyx decided, otherwise what the agent is doing. */
function mainMoment(d) {
    const n = agentNow(d);
    const s = n.status;
    const last = n.recent?.[0];
    const fresh = last && Date.now() - last.at < 30 * 60_000;
    const said = d.decision?.line;
    const of = (plain, bold, left = false) => ({ main: true, plain: plain ? `${plain} ` : '', bold, left });
    return said ? of(said.plain, said.bold)
        : s?.state === 'working' ? of('Working on it,', leftText(s) || `step ${s.steps + 1}`, true)
        : s?.state === 'waiting' ? of('It needs', 'your OK')
            : s?.state === 'done' ? of('All done.', 'What’s next?')
                : s?.state === 'paused' ? of('Paused.', 'Carry on?')
                    : s?.state === 'failed' ? of('It hit a problem.', 'Take a look?')
                        : s?.state === 'stopped' ? of('Stopped.', 'What’s next?')
                            : fresh && last.state === 'answered' ? of('Answered.', 'What’s next?')
                                : fresh ? of(`${RECENT_WORD[last.state] || 'Done'}.`, 'What’s next?')
                                    : d.linked === false ? of('Let’s get you', 'connected')
                                        : of('', 'What shall we do today?');
}

// ---- The greeting, typed live ----
// Each time someone comes back it says hello a new way, and then goes between what matters and asking something it can do.
const HELLO_TYPES_EVERY = 26;
const HELLO_MAIN_STAYS = 15000;
const HELLO_ASK_STAYS = 9000;
const STILL_MOTION = matchMedia('(prefers-reduced-motion: reduce)').matches;
let helloTimer = 0;

/** What was said lately, on this computer, so nothing comes round again until the rest have had their turn. */
function helloSeen() {
    try {
        return JSON.parse(localStorage.getItem(HELLO_SEEN_KEY)) || [];
    } catch {
        return [];
    }
}

/** The next line from the kit, for this moment. */
function helloNew(kind, d) {
    const seen = helloSeen();
    const next = d.todos?.find((t) => !t.done)?.id;
    const line = helloPick(kind, { name: d.name, now: Date.now(), open: d.counts?.open, done: d.counts?.doneToday, newMail: (d.mailCards || []).filter((m) => m.isNew).length, nextTodo: next }, seen);
    try {
        localStorage.setItem(HELLO_SEEN_KEY, JSON.stringify(seen));
    } catch {
        // It only means a line may come round sooner.
    }
    return line;
}

function helloSet(first, m, typeFirst) {
    const plain = m.plain || '';
    // A window nobody can see gets its timers once a second: typed there, the greeting would sit half empty.
    // Apple look: the greeting is never typed out, no letter by letter and no caret; it is there whole.
    const still = true;
    state.hello = { first, plain, bold: m.bold, main: !!m.main, left: !!m.left, act: m.act, id: m.id, min: m.min, n1: typeFirst && !still ? 0 : first.length, n2: still ? plain.length : 0, n3: still ? m.bold.length : 0 };
    clearTimeout(helloTimer);
    helloTimer = setTimeout(helloTick, 60);
}

function helloPaint() {
    const h = state.hello;
    const put = (id, text) => {
        const el = document.getElementById(id);
        if (el && el.textContent !== text) {
            el.textContent = text;
        }
    };
    put('hi1', h.first.slice(0, h.n1));
    put('hi1r', h.first.slice(h.n1));
    put('hi2', h.plain.slice(0, h.n2));
    put('hi2r', h.plain.slice(h.n2));
    put('hi3', h.bold.slice(0, h.n3));
    put('hi3r', h.bold.slice(h.n3));
    const typing = h.n1 < h.first.length ? 'hi1' : h.n2 < h.plain.length ? 'hi2' : h.n3 < h.bold.length ? 'hi3' : '';
    for (const id of ['hi1', 'hi2', 'hi3']) {
        document.getElementById(id)?.classList.toggle('on', id === typing);
    }
}

function helloTick() {
    const h = state.hello;
    if (!h) {
        return;
    }
    if (isAsleep()) {
        // Covered by apps: nothing is typed out; it is all there, and the next line comes once the desktop shows again.
        h.n1 = h.first.length;
        h.n2 = h.plain.length;
        h.n3 = h.bold.length;
        helloPaint();
        return;
    }
    if (h.n1 < h.first.length) {
        h.n1++;
    } else if (h.n2 < h.plain.length) {
        h.n2++;
    } else if (h.n3 < h.bold.length) {
        h.n3++;
    } else {
        helloPaint();
        helloTimer = setTimeout(helloNext, h.main ? HELLO_MAIN_STAYS : HELLO_ASK_STAYS);
        return;
    }
    helloPaint();
    helloTimer = setTimeout(helloTick, HELLO_TYPES_EVERY);
}

/** On to the next thing to say, unless they are busy with it, away, or in a call. */
function helloNext() {
    const d = state.data;
    const h = state.hello;
    if (!d || !h || state.mode !== 'widget' || document.body.classList.contains('away') || document.querySelector('.asheet')) {
        helloTimer = setTimeout(helloNext, 3000);
        return;
    }
    if (d.decision?.quiet) {
        helloTimer = setTimeout(helloNext, HELLO_MAIN_STAYS);
        return;
    }
    helloSet(h.first, h.main ? helloNew('ask', d) : mainMoment(d), false);
    const el = content.querySelector('[data-slot="hello"]');
    if (el) {
        el.outerHTML = helloBlock(d);
        helloFit();
        // Glance's greeting is a glass card: the new one gets its glass and its piece of the desktop again.
        if (typeof glassHosts === 'function' && document.documentElement.dataset.layout === 'glance') {
            glassHosts();
            placeTileWalls();
        }
    }
}

/** "Connected · project" in the header's own line, and the date and time at its right. Redrawn by itself when the agent connects. */
/**
 * What the header says (12 Dec 2026, the owner: "Connected · agentic" meant nothing to a person). Fyx's own state, most
 * pressing first: the agent waiting on them, the agent at work, urgent or new mail, then "Ready". VS Code's link is the dock's
 * green dot; it is only in the tooltip here.
 */
function headStatus(d) {
    const n = agentNow(d);
    const mails = d?.mailCards || [];
    const fresh = mails.filter((m) => m.isNew).length;
    if (n.status?.state === 'waiting') {
        return { tone: 'orange', text: 'Needs your OK', act: 'expand' };
    }
    // An agent task (lib/missions): its progress on the header, and a press opens it in the Fyx app.
    const job = d?.mission;
    if (job?.waiting) {
        return { tone: 'orange', text: 'Agent needs you', act: 'openapp', v: 'agents' };
    }
    if (job && ['finding', 'running'].includes(job.state)) {
        return { tone: 'indigo', text: job.picked ? `Applying ${job.done}/${job.picked}` : 'Agent working', live: true, act: 'openapp', v: 'agents' };
    }
    if (job?.state === 'paused') {
        return { tone: 'orange', text: 'Agent paused', act: 'openapp', v: 'agents' };
    }
    if (n.status) {
        return { tone: 'indigo', text: 'Working', live: true, act: 'expand' };
    }
    // Red is for what is urgent, and it says how many (12 Dec 2026, the owner's redesign: "Urgent mail" for ever was the loudest mark on the screen).
    const urgent = mails.filter((m) => m.urgent).length;
    if (urgent) {
        return { tone: 'red', text: `${urgent} urgent mail${urgent === 1 ? '' : 's'}`, act: 'openmail' };
    }
    if (fresh) {
        return { tone: 'blue', text: `${fresh} new mail${fresh === 1 ? '' : 's'}`, act: 'openmail' };
    }
    return { tone: 'green', text: 'Ready' };
}

function connLine(d) {
    const n = agentNow(d);
    const st = headStatus(d);
    const vs = n.connected ? `VS Code connected${n.project ? ` (${n.project})` : ''}` : 'VS Code is not open';
    const tag = st.act ? 'button' : 'small';
    const chip = `<${tag} class="bstat t-${st.tone} ${st.live ? 'live' : ''}" ${st.act ? `data-act="${st.act}"` : ''}${st.v ? ` data-v="${esc(st.v)}"` : ''}><i></i><span>${esc(st.text)}</span></${tag}>`;
    // No name here: the mark beside it is the name, and it opens the Fyx app (12 Dec 2026, the owner: "icon and text both no need, keep only either").
    return `<div class="bline" data-slot="conn" title="${esc(`${st.text}. ${vs}.`)}">${chip}<small class="bnow" id="wnow">${esc(nowLine())}</small></div>`;
}

function helloBlock(d) {
    const main = mainMoment(d);
    if (!state.hello) {
        helloSet(helloNew('first', d), main, true);
    }
    const h = state.hello;
    // What matters changed, or a countdown moved: it says so straight away.
    if (h.main && (h.plain !== main.plain || h.bold !== main.bold)) {
        const typed = h.n2 >= h.plain.length && h.n3 >= h.bold.length;
        Object.assign(h, { plain: main.plain, bold: main.bold, left: main.left });
        h.n2 = typed ? h.plain.length : Math.min(h.n2, h.plain.length);
        h.n3 = typed ? h.bold.length : Math.min(h.n3, h.bold.length);
    }
    const press = h.act ? `data-act="${esc(h.act)}" ${h.id ? `data-id="${esc(h.id)}"` : ''} ${h.min ? `data-min="${h.min}"` : ''} title="${esc(h.bold)}"` : '';
    const bit = (id, text, at, tag, more = '') => `<${tag} id="${id}" ${more}>${esc(text.slice(0, at))}</${tag}><${tag} id="${id}r" class="hrest">${esc(text.slice(at))}</${tag}>`;
    // The card's colour follows Fyx's state (the agent at work, something that needs the person), once; calm otherwise.
    const tone = headStatus(d).tone;
    const mood = tone === 'orange' ? 'needs' : tone === 'indigo' ? 'work' : 'calm';
    return `<div class="bhello" data-drag data-slot="hello" data-mood="${mood}" title="${esc(d.date)}">
        <h2 class="${h.act ? 'can' : ''}" ${press}><span class="hl">${bit('hi1', h.first, h.n1, 'span')}</span><span class="hl">${bit('hi2', h.plain, h.n2, 'span')}${bit('hi3', h.bold, h.n3, 'b', h.left ? 'data-left' : '')}</span></h2>${helloClock()}</div>`;
}

/**
 * Glance's greeting card has the time at its right, and every 15 s the date takes its place (6 Dec 2026, the owner: "no greet,
 * no date or time swap"). The other layouts keep the time in the head line, so this is shown only in Glance (layouts.css).
 * ui/stack.js's 15 s tick swaps it; nothing else is drawn for it.
 */
let helloClockDate = false;
const clockDay = (now) => now.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
const helloClock = (now = new Date()) => `<span class="bclock ${helloClockDate ? 'show-date' : ''}" id="hclock" aria-hidden="true"><b class="ck-t">${esc(now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}</b><b class="ck-d">${esc(clockDay(now))}</b></span>`;

function focusTile(d) {
    const f = state.focus;
    const total = f ? f.total : focusMinutes() * 60_000;
    const left = f ? (f.paused ? f.left : Math.max(0, f.endsAt - Date.now())) : total;
    const c = 2 * Math.PI * 34;
    const name = f ? d.todos.find((t) => t.id === f.id)?.text : '';
    return `<div class="bt bfocus ${f ? 'on' : ''}"><div class="fdial"><svg viewBox="0 0 84 84" aria-hidden="true"><circle class="track" cx="42" cy="42" r="34"/><circle class="value" id="fring" cx="42" cy="42" r="34" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - left / total)).toFixed(1)}"/></svg>
          ${f ? `<span class="ftext" id="ftime">${mmss(left)}</span>` : `<button class="ftext" data-act="focuslen" title="Change how long" id="ftime">${mmss(left)}</button>`}</div>
        <div class="fside"><span class="blabel" title="${esc(name || 'A timer for one thing at a time')}">Focus</span><div class="ftools">${f
            ? `<button class="fbtn main" data-act="${f.paused ? 'resume' : 'pause'}" title="${f.paused ? 'Resume' : 'Pause'}" aria-label="${f.paused ? 'Resume' : 'Pause'}">${f.paused ? ICONS.play : ICONS.paused}</button><button class="fbtn" data-act="stopfocus" title="Start over" aria-label="Start over">${ICONS.reset}</button>`
            : `<button class="fbtn main" data-act="focus" data-id="${esc(d.focus?.id || 'free')}" title="Start" aria-label="Start focus">${ICONS.play}</button>`}</div></div></div>`;
}

function todayTile(d) {
    const done = d.counts.doneToday;
    const total = d.counts.open + done;
    if (!total) {
        return `<button class="bt btoday" data-act="addtodo" title="Add your first to-do"><span class="blabel">Today</span><b>Add a to-do</b><small>Say it or type it above</small></button>`;
    }
    const shown = Math.min(total, 8);
    const filled = Math.round((done / total) * shown);
    return `<button class="bt btoday" data-act="expand" title="Open today's list"><span class="blabel">Today</span><b>${done} of ${total} done</b>
        <span class="bsegs" aria-hidden="true">${Array.from({ length: shown }, (_, i) => `<i class="${i < filled ? 'on' : ''}"></i>`).join('')}</span></button>`;
}

function vscodeButton(d) {
    const n = agentNow(d);
    const project = d.projects.find((p) => p.name === n.project) || d.projects.find((p) => p.name === n.status?.project) || d.projects[0];
    const line = project ? [project.name, project.branch, project.note].filter(Boolean).join(' · ') : '';
    // The dot says whether VS Code is connected, and so does the tooltip (12 Dec 2026, the owner's redesign: "the green dot says nothing").
    const status = n.connected ? 'VS Code is connected' : 'VS Code is not open';
    const tip = `${status}${line ? ` · ${line}` : ''}. Press to ${n.connected ? 'open FreeAgentCoder in it' : 'open it'}`;
    return `<button class="bn" data-slot="vsc" data-act="vscode" title="${esc(tip)}" aria-label="${esc(tip)}">${ICONS.code}<i class="bdot ${n.connected ? 'on' : ''}" aria-hidden="true"></i><small>VS Code</small></button>`;
}

/** The floating pill: VS Code, talking in the middle (the same box: type it or say it), and a new task for FreeAgentCoder. */
function navPill(d) {
    return `<div class="bnav">${vscodeButton(d)}
        <button class="bn main" data-act="askopen" title="Talk to Fyx: say it or type it" aria-label="Talk to Fyx">${ICONS.mic}<small>Talk</small></button>
        <button class="bn" data-act="newtask" title="Give FreeAgentCoder a new task">${ICONS.plus}<small>New task</small></button></div>`;
}

/** What Fyx has to say on the widget itself, such as a focus finishing. Asking happens in the box. */
function askSheet() {
    const said = widgetSheet();
    return said ? `<div class="asheet" data-key="asheet">${said}</div>` : '';
}

/** Ask, New task, the sphere, a line pressed in the greeting: all the same box. */
function openAsk({ agent = false, todo = false, say } = {}) {
    window.fyx.askOpen({ agent, todo, say });
}

/** What changes with the agent, redrawn by itself so typing in the box is never disturbed. */
const WIDGET_SLOTS = { conn: connLine, hello: helloBlock, hero: heroTile, vsc: vscodeButton };

function patchWidget() {
    const d = state.data;
    if (!d || state.mode !== 'widget' || state.layout?.size === 'mini') {
        return false;
    }
    for (const [slot, draw] of Object.entries(WIDGET_SLOTS)) {
        const el = content.querySelector(`[data-slot="${slot}"]`);
        if (el) {
            el.outerHTML = draw(d);
        }
    }
    // A new layout's tiles (ui/layouts.js): drawn again only when something in them really changed.
    const grid = content.querySelector('[data-slot="ltgrid"]');
    if (grid && typeof layoutGrid === 'function') {
        const html = layoutGrid(d);
        if (gridKey(html) !== state.gridKey) {
            state.gridKey = gridKey(html);
            grid.outerHTML = html;
            afterGrid();
            fitText();
            noteGridBox();
        }
    }
    content.querySelectorAll('[data-width]').forEach((el) => (el.style.width = `${el.dataset.width}%`));
    showBusy();
    return true;
}

/** Fyx moves only while something is really happening: a still sphere says all is well. */
function showBusy() {
    const s = IS_WIDGET ? state.data?.agentNow?.status : state.mode === 'agent' ? state.agent?.status : null;
    document.body.classList.toggle('busy', s?.state === 'working');
}

/** What Fyx hears, says and did, over the tiles under the box: nothing moves, and it goes when it is over. */
function widgetSheet() {
    const a = state.answer;
    const voice = voiceStrip();
    const offer = state.breakOffer ? `<p class="reply">${esc(state.caption || 'Focus done.')}</p><span class="trow">${state.focusTodo ? bbtn('focusdone', 'Mark it done', 'on-tile', `data-id="${esc(state.focusTodo)}"`) : ''}${bbtn('breathe', 'Breathe for a minute', state.focusTodo ? 'ghost' : 'on-tile')}${bbtn('breatheskip', 'Skip', 'ghost')}</span>` : '';
    const spoken = !a?.reply && state.live ? `<p class="reply" data-live>${esc(state.liveShown || '…')}</p>` : !a && !offer && state.caption ? `<p class="reply">${esc(state.caption)}</p>` : '';
    const note = state.toast ? `<p class="said ${state.toast.warn ? 'warn' : ''}">${esc(state.toast.text)}</p>` : '';
    const body = `${voice}${a ? answerBlock() : ''}${offer}${spoken}${note}`;
    if (!body.trim()) {
        return '';
    }
    return `<div class="bsheet rise">${body}${voice ? '' : `<button class="sheetx" data-act="clearanswer" title="Close" aria-label="Close">${ICONS.close}</button>`}</div>`;
}

/** The widget's menu: its look and size, where it sits, the floating button, a breather, away for an hour, or closed. */
function widgetMenu(d) {
    const l = state.layout || {};
    const seg = (act, cur, opts) => `<span class="seg">${opts.map(([v, label]) => `<button class="${cur === v ? 'on' : ''}" data-act="${act}" data-v="${v}">${label}</button>`).join('')}</span>`;
    return `<div class="wmenu" role="menu"><div class="mtop"><b>Your widget</b><button class="icon" data-act="close" title="Close" aria-label="Close">${ICONS.close}</button></div>
        <div class="mrow"><span>Appearance</span>${lookPicker()}</div>
        <div class="mrow"><span>Corners</span>${cornersPicker(d.corners)}</div>
        <div class="mrow"><span>Size</span>${seg('wsize', l.auto ? 'auto' : l.size, [['auto', 'Auto'], ['s', 'S'], ['m', 'M'], ['l', 'L']])}</div>
        <div class="mrow"><span>Fold in apps</span>${seg('wfold', d.widgetFolds === false ? 'off' : 'on', [['on', 'On'], ['off', 'Off']])}</div>
        <div class="mrow"><span>Minimise to</span>${seg('wminstyle', d.widgetMinStyle === 'pill' ? 'pill' : 'island', [['island', 'Island'], ['pill', 'Pill']])}</div>
        <div class="mrow"><span>Floating button</span>${seg('floatset', d.float ? 'on' : 'off', [['on', 'On'], ['off', 'Off']])}</div>
        <button class="mitem" data-act="wedit" role="menuitem">${ICONS.plus}Edit widgets</button>
        <button class="mitem" data-act="wlock" role="menuitem">${ICONS.lock}${l.locked ? 'Unlock its position' : 'Lock its position'}</button>
        <button class="mitem" data-act="wfree" role="menuitem">${ICONS.move}Find a free spot</button>
        <button class="mitem" data-act="openmail" role="menuitem" title="Reads Gmail if you connect it. What a mail says stays on this computer">${ICONS.chat}Mail and messages</button>
        <button class="mitem" data-act="breathe" role="menuitem">${ICONS.breath}Take a 1-minute breather</button>
        <button class="mitem" data-act="whour" role="menuitem">${ICONS.clock}Hide for 1 hour</button>
        <button class="mitem danger" data-act="wclose" role="menuitem">${ICONS.close}Close the widget</button></div>`;
}

/** Minimised: a pill with the face, the one line that matters, and the way back. */
function miniView(d) {
    const s = agentNow(d).status;
    const done = d.counts.doneToday;
    const total = d.counts.open + done;
    // One short line each: the state and its step, then the file or the next thing, whole words only (it never cuts one).
    const title = s ? (s.state === 'working' ? `Working · step ${s.steps + 1}` : AGENT_STATE[s.state] || '') : total ? `${done} of ${total} done` : greetingWord();
    const line = s ? (s.doing ? fileOnly(s.doing) : 'Tap to open') : d.focus ? shortWords(d.focus.text, 26) : 'Tap to open';
    return `<div class="wmini" data-drag>${flatMark('mini')}
        <button class="minfo" data-act="wrestore" title="Open the widget"><b>${esc(title)}</b><span>${esc(line)}</span></button>
        <button class="round" data-act="wrestore" title="Open the widget" aria-label="Open the widget">${ICONS.restore}</button></div>`;
}

/**
 * Minimised as an island at the top of the desktop (0.8.26, the owner: "the minimise pill is not a good one, plan a
 * dynamic island"): the one live thing in a line, the agent at work, a reply waiting, the next thing on today, or the
 * day's count, and pointed at it opens up with what to do about it.
 */
function islandView(d) {
    const s = agentNow(d).status;
    const reply = (d.jobs || []).find((j) => j.state === 'ready');
    // The next event, never one the person said is not theirs; one from a mail sent to a whole list is asked about before
    // it is counted down to (the owner, 23 Nov: "that interview is not for me but it is showing").
    const rsvp = d.rsvp || {};
    const next = (d.mailCards || []).filter((m) => m.timed && m.at > Date.now() && rsvp[`${m.uid}:${m.at}`] !== 'out').sort((a, b) => a.at - b.at)[0];
    const done = d.counts.doneToday;
    const total = d.counts.open + done;
    const btn = (attrs, label, solid = false) => `<button class="ibtn${solid ? ' solid' : ''}" ${attrs}>${label}</button>`;
    let title;
    let line;
    let chip = '';
    let act = '';
    if (s && (s.state === 'working' || s.state === 'waiting')) {
        const pct = s.state === 'working' && s.estimate ? Math.max(4, Math.round(estimatePct(s))) : 0;
        // Compact, it says the state and the step; the task's own words are the line that opens with it, never cut.
        title = s.state === 'waiting' ? 'Needs your OK' : `Working · step ${s.steps + 1}`;
        line = s.state === 'waiting' ? s.approval?.label || 'It needs your OK to go on' : [s.task, s.doing ? fileOnly(s.doing) : ''].filter(Boolean).join(' · ');
        chip = s.state === 'waiting'
            ? '<i class="idot warn" aria-hidden="true"></i>'
            : `<svg class="iring${pct ? '' : ' spin'}" viewBox="0 0 36 36" aria-hidden="true"><circle class="trk" cx="18" cy="18" r="15"/><circle class="arc" cx="18" cy="18" r="15" pathLength="100" stroke-dasharray="${pct || 26} 100"/></svg>`;
        act = btn('data-act="agent" data-a="open"', 'Open in VS Code', true);
    } else if (reply) {
        title = 'Reply ready';
        line = `${reply.title}: written for you to check and send`;
        chip = '<span class="ichip">Ready</span>';
        act = btn(`data-act="job" data-a="draft" data-v="${esc(reply.id)}"`, 'Review', true);
    } else if (next) {
        const said = rsvp[`${next.uid}:${next.at}`];
        const say = (answer, label, solid = false) => btn(`data-act="eventsay" data-uid="${next.uid}" data-at="${next.at}" data-v="${answer}"`, label, solid);
        title = `${next.label} ${next.when}`;
        line = calmCase(next.subject);
        if (said === 'in' || !next.bulk) {
            chip = `<span class="ichip" data-until="${next.at}">${esc(untilText(next.at - Date.now()))}</span>`;
            act = btn(`data-act="mailtop" data-v="${next.uid}"`, next.hasLogin ? 'Login details' : 'Open it', true) + (said ? '' : say('out', 'Not for me'));
        } else {
            title = `${next.label} ${next.when}: yours?`;
            chip = '<span class="ichip ask">Yours?</span>';
            act = say('in', "It's mine", true) + say('out', 'Not for me') + btn(`data-act="mailtop" data-v="${next.uid}"`, 'Open it');
        }
    } else {
        title = total ? `${done} of ${total} done` : greetingWord();
        line = d.focus?.text || d.todos.find((t) => !t.done)?.text || 'Nothing is waiting on you';
    }
    // A snapshot with --open draws it opened up, as pointing at it does.
    const opened = new URLSearchParams(location.search).get('open') ? ' open' : '';
    // Pointing at it shows more; a click on it opens the full widget (opening on a pass of the mouse would keep popping it open).
    return `<div class="island${opened}" tabindex="0"><div class="icap" data-act="wrestore" title="Open the widget"><span class="iface">${MARK}</span><span class="itext"><b>${esc(title)}</b><span>${esc(line)}</span></span>${chip}</div>
        ${act ? `<div class="iacts">${act}</div>` : ''}</div>`;
}

/** The desktop widget. Small: the task. Medium: the day too. Large: what comes next as well. Dragged by its top. */
function widgetView(d) {
    const size = state.layout?.size || 'm';
    if (size === 'island') {
        return islandView(d);
    }
    if (size === 'mini') {
        return miniView(d);
    }
    const on = live() || state.voice?.step === 'thinking';
    const agentTarget = toAgent();
    const locked = !!state.layout?.locked;
    const placeholder = state.addingTodo ? 'Call Maya tomorrow 5pm' : agentTarget ? 'What should FreeAgentCoder do?' : 'Ask Fyx, or give a task';
    const head = `<div class="bhead" data-drag title="${locked ? 'Its position is locked' : 'Drag to move it'}">${flatMark('mark', true)}${connLine(d)}
          <div class="bctl">${locked ? `<span class="blocked" title="Its position is locked" aria-label="Position locked">${ICONS.lock}</span>` : ''}
          <button class="round" data-act="wsettings" title="Settings" aria-label="Settings">${ICONS.gear}</button>
          <button class="round" data-act="wmin" title="Minimise" aria-label="Minimise">${ICONS.minus}</button>
          <button class="round keep" data-act="wmenu" title="More" aria-label="More">${ICONS.dots}</button></div></div>`;
    // Small has no pill below, so the microphone stays in the box.
    const micInBox = size === 's' ? `<button class="lens ${on ? 'on' : ''}" id="mic" title="${on ? 'Stop listening' : 'Speak'}" aria-label="${on ? 'Stop listening' : 'Speak'}">${on ? ICONS.stop : ICONS.mic}</button>` : '';
    const box = `<div class="bask"><div class="ask">${agentTarget ? `<button class="bto" data-act="notoagent" title="Back to asking Fyx">VS Code${ICONS.close}</button>` : ''}<input id="ask" type="text" placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false" aria-label="${esc(placeholder)}">
          <button class="lens" data-act="capture" title="Show it: pick part of your screen" aria-label="Show part of your screen">${ICONS.scan}</button>${micInBox}
          <button class="bsend" data-act="send" title="Send (Enter)" aria-label="Send">${ICONS.arrow}</button></div>${widgetSheet()}</div>`;
    if (state.editing) {
        return `${head}${editView(d)}`;
    }
    let tiles = size === 's' ? `<div class="bgrid one">${stackHtml(d)}</div>` : `<div class="bgrid">${stackHtml(d)}${sideStacks(d)}</div>${navPill(d)}`;
    if (typeof inLayout === 'function' && inLayout(d)) {
        const grid = layoutGrid(d);
        state.gridKey = gridKey(grid);
        tiles = `${grid}${size === 's' ? '' : navPill(d)}`;
    }
    const breath = state.breathe ? `<div class="bbreath rise">${breatheStage()}</div>` : '';
    // Small has no room for a sheet, so its box stays where it is. The others have one way in: Ask.
    return size === 's' ? `${head}${helloBlock(d)}${box}${tiles}${breath}` : `${head}${helloBlock(d)}${tiles}${breath}${askSheet()}`;
}

/** On the Today card: what Fyx did today and what waits for the person, as on the widget. */
function jobsBlock(d) {
    if (!d.jobs?.length) {
        return '';
    }
    const hour = new Date().getHours();
    const title = hour < 12 ? 'Morning brief' : hour >= 18 ? 'Evening wrap' : 'Fyx today';
    return `<div class="label">${title}${d.fyxDid ? ` <span class="count">Fyx did ${d.fyxDid}</span>` : ''}</div><div class="ojobrows onday">${d.jobs.map(jobRow).join('')}</div>`;
}

/**
 * Today's list, stacked (the owner, 23 Nov: "stacking better"): the same to-do on the list more than once is one row
 * with ×N, ticked or removed together; what is overdue folds into one stack showing two, opened with "Show N more".
 */
function todayList(todos) {
    const key = (t) => String(t.text || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const rows = [];
    const seen = new Map();
    for (const t of todos) {
        const k = key(t);
        const first = seen.get(k);
        if (first && !t.done && !first.done) {
            first.copies.push(t.id);
            continue;
        }
        const row = { ...t, copies: [] };
        seen.set(k, row);
        rows.push(row);
    }
    if (!rows.length) {
        return '';
    }
    const now = Date.now();
    const late = rows.filter((t) => !t.done && t.dueAt && t.dueAt < now - 60_000);
    const onTime = rows.filter((t) => !late.includes(t));
    const open = onTime.filter((t) => !t.done).length;
    const shownLate = state.lateOpen ? late : late.slice(0, 2);
    const lateBlock = late.length
        ? `<div class="label late">Overdue <span class="count">${late.length}</span></div><div class="list stacked${state.lateOpen || late.length <= 2 ? '' : ' folded'}">${shownLate.map(taskRow).join('')}</div>${late.length > 2 ? `<button class="more" data-act="lateopen">${state.lateOpen ? 'Show fewer' : `Show ${late.length - 2} more`}</button>` : ''}`
        : '';
    return `${onTime.length ? `<div class="label">Today ${open ? `<span class="count">${open} to do</span>` : ''}</div><div class="list">${onTime.map(taskRow).join('')}</div>` : ''}${lateBlock}`;
}

/**
 * The Today card (12 Dec 2026, the owner: "looks so shitty and for reading, redesign is needed"). Read top to bottom like a
 * page: who and when, then what needs the person (important mail), then the one next thing with its real date, then what Fyx
 * did, then the list. No 0/8 ring; counts are words. Titles that came in capitals are calmed. Every row keeps its buttons on
 * one line beside it, and the box to ask stays at the bottom.
 */
function todayView(d) {
    const done = d.counts.doneToday;
    const open = d.counts.open;
    const mails = d.mailCards || [];
    const rest = d.todos.filter((t) => !d.focus || t.id !== d.focus.id);
    const bits = [open ? `${open} to do` : done ? 'List clear' : '', done ? `${done} done` : '', mails.length ? `${mails.length} important mail${mails.length === 1 ? '' : 's'}` : ''].filter(Boolean);
    const line = state.live ? `<p class="tv-sub caption" data-live>${esc(state.liveShown || '…')}</p>`
        : state.caption ? `<p class="tv-sub caption">${esc(state.caption)}</p>`
            : `<p class="tv-sub">${bits.length ? bits.map((b) => `<span>${esc(b)}</span>`).join('') : esc(d.summary || 'Nothing planned yet')}</p>`;
    return `${header()}
        <div class="tv-hello"><div class="tv-date" id="clock">${esc(clockText(d))}</div><h1>${esc(d.greeting)}</h1>${line}</div>
        ${reconnectNote(d)}${tvMail(mails)}${tvNext(d)}${tvJobs(d)}
        ${todayList(rest)}
        ${codingBlock(d)}
        ${answerBlock()}${toast()}${footer()}
        <div class="askdock">${askBox('Add a to-do, or ask Fyx anything')}${voiceStrip()}
        <div class="hint"><span><kbd>Enter</kbd> Fyx does it · <kbd>${keyHint('Ctrl+Enter')}</kbd> VS Code</span></div></div>`;
}

/** When something is, in full: "Today, 5:30 PM", "Tomorrow, 9:00 AM", "Mon 14 Dec, 12:00 PM", with how far off it is. */
function whenFull(at) {
    const now = new Date();
    const day = (ms) => new Date(ms).setHours(0, 0, 0, 0);
    const apart = Math.round((day(at) - day(now)) / 86_400_000);
    const clock = wholeDay(at) ? '' : time(at);
    const name = apart === 0 ? 'Today' : apart === 1 ? 'Tomorrow' : apart === -1 ? 'Yesterday' : new Date(at).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
    const left = at - Date.now();
    const off = left < -60_000 ? 'overdue' : left < 60 * 60_000 ? `in ${Math.max(1, Math.round(left / 60_000))} min` : apart >= 2 ? `in ${apart} days` : '';
    return { text: [name, clock].filter(Boolean).join(', '), off, late: left < -60_000, soon: left >= -60_000 && left < 60 * 60_000 };
}

/** Important mail first: the same list as the widget's, each row opens the mail, its ✕ puts it away. */
function tvMail(mails) {
    if (!mails.length) {
        return '';
    }
    const rows = mails.slice(0, 4).map((m) => {
        const when = m.when && m.when !== 'over' ? m.when : '';
        const sub = [m.label, when, m.from].filter(Boolean).join(' · ');
        return `<div class="tv-mrow ${m.urgent ? 'hot' : m.isNew ? 'new' : ''}"><i class="tv-bar" aria-hidden="true"></i><button class="tv-mopen" data-act="tvmailopen" data-v="${m.uid}" title="${esc(m.subject)}"><b>${esc(calmCase(m.subject))}</b><small>${esc(sub)}</small></button>${m.isNew ? '<em class="tv-new">New</em>' : ''}<button class="tv-x" data-act="mailgot" data-v="${m.uid}" title="Put it away: it does not come back" aria-label="Put this mail away">${ICONS.close}</button></div>`;
    }).join('');
    const more = mails.length > 4 ? `<button class="tv-more" data-act="openmail">See all ${mails.length}</button>` : '';
    return `<section class="tv-sec"><h2 class="tv-h">Important mail ${more}</h2><div class="tv-mail">${rows}</div></section>`;
}

/** A to-do that is work on the computer can go to FreeAgentCoder; an exam or a call cannot. */
const AGENT_WORK = /\b(build|fix|code|deploy|refactor|debug|implement|website|web ?site|app|api|bug|feature|script|landing|repo|component|page)\b/i;

/** The one next thing: its words calmed, its real date and time, and Done, Focus and (for computer work) Do it on one line. */
function tvNext(d) {
    if (state.breathe || state.breakOffer) {
        return nowCard(d);
    }
    const f = d.focus;
    if (!f) {
        return '';
    }
    const run = state.focus && state.focus.id === f.id ? state.focus : null;
    const left = run ? (run.paused ? run.left : Math.max(0, run.endsAt - Date.now())) : 0;
    const w = f.dueAt ? whenFull(f.dueAt) : null;
    const now = f.pinned || (w && (w.late || w.soon));
    const label = `${now ? 'Now' : 'Next'}${f.pinned ? ' · your pick' : ''}`;
    const timer = run
        ? `<span class="ftime" id="ftime">${mmss(left)}</span><button class="tv-btn" data-act="${run.paused ? 'resume' : 'pause'}">${run.paused ? 'Resume' : 'Pause'}</button><button class="tv-btn" data-act="stopfocus">Stop</button>`
        : `<button class="tv-btn" data-act="focus" data-id="${esc(f.id)}">${ICONS.play}Focus 25 min</button>`;
    const doIt = f.agent !== 'working' && AGENT_WORK.test(f.text) ? `<button class="tv-btn" data-act="doit" data-id="${esc(f.id)}" title="Hand it to FreeAgentCoder in VS Code">Do it in VS Code</button>` : '';
    return `<section class="tv-next ${now ? 'now' : ''} ${w?.late ? 'late' : ''} ${run ? 'running' : ''}">
        <div class="tv-lab"><i></i>${label}</div>
        <div class="tv-title" title="${esc(f.text)}">${esc(calmCase(f.text))}</div>
        ${w ? `<div class="tv-when" data-due="${f.dueAt}"><b>${esc(w.text)}</b>${w.off ? `<span>${esc(w.off)}</span>` : ''}</div>` : ''}
        <div class="tv-acts"><button class="tv-btn solid" data-act="toggle" data-id="${esc(f.id)}">${ICONS.check}Done</button>${timer}${doIt}</div>
        ${run ? `<div class="fbar"><i id="fbar" data-width="${(100 * (1 - left / run.total)).toFixed(1)}"></i></div>` : ''}
    </section>`;
}

/** What Fyx did for the day: one row each, its words and one line under them, its own press and Got it side by side. */
function tvJobs(d) {
    if (!d.jobs?.length) {
        return '';
    }
    const row = (j) => {
        let sub = `Added to your list${j.at ? `, due ${dayText(j.at)}` : ''}`;
        let press = { a: 'undo', label: 'Undo' };
        let ic = ICONS.check;
        if (j.kind === 'reply') {
            sub = 'A short starting draft: edit it, then send';
            press = { a: 'draft', label: 'Review', solid: true };
            ic = ICONS.chat;
        } else if (j.kind === 'prep') {
            const p = j.pack || {};
            const has = [p.links?.length ? 'the link' : '', p.hasLogin ? 'the login' : ''].filter(Boolean).join(' and ');
            sub = `Ready${p.when ? ` for ${p.when}` : ''}${has ? `, ${has} at hand` : ''}`;
            press = { a: 'open', label: 'Open' };
        }
        return `<div class="tv-job ${j.state === 'ready' ? 'ready' : ''}"><i class="tv-jic" aria-hidden="true">${ic}</i><span class="tv-jt"><b title="${esc(j.title)}">${esc(calmCase(j.title))}</b><small>${esc(sub)}</small></span>
            <span class="tv-jacts"><button class="tv-btn ${press.solid ? 'solid' : ''}" data-act="job" data-a="${press.a}" data-v="${esc(j.id)}">${press.label}</button><button class="tv-x" data-act="briefgot" data-v="${esc(j.id)}" title="Got it: it does not come back" aria-label="Got it">${ICONS.close}</button></span></div>`;
    };
    const hour = new Date().getHours();
    const title = hour < 12 ? 'Fyx this morning' : hour >= 18 ? 'Fyx this evening' : 'Fyx did today';
    return `<section class="tv-sec"><h2 class="tv-h">${title} <span class="tv-count">${d.jobs.length}</span></h2><div class="tv-jobs">${d.jobs.slice(0, 4).map(row).join('')}</div></section>`;
}

// ---- FreeAgentCoder's agent, while the person is in another app: every card has something to do with it ----

function agentPill(a) {
    const s = a.status;
    // A moment of the person's day (lib/moments.js): what it is, the line, and the next step as buttons.
    if (s.state === 'moment') {
        const acts = (s.moment?.actions || []).map((x) => `<button class="mbtn${x.solid ? ' solid' : ''}" data-act="agent" data-a="moment" data-v="${esc(x.a)}">${esc(x.label)}</button>`).join('');
        return `<div class="apill moment">${pillRing(0, false)}<div class="ainfo"><b>${esc(s.task)}</b><span>${esc(s.line || '')}</span><div class="macts">${acts}</div></div>
            <button class="round" data-act="agent" data-a="close" title="Not now" aria-label="Not now">${ICONS.close}</button></div>`;
    }
    // Fyx beside VS Code saying it is there, in its first seconds: nothing to expand, only a way to close it.
    if (s.state === 'hello') {
        return `<div class="apill hello">${pillRing(0, false)}<div class="ainfo"><b>${esc(s.task)} <span class="beta-chip">Dev exclusive</span></b><span>${esc(s.line)}</span>
            <button class="aget" data-act="agent" data-a="get-fyx">Get Fyx for desktop ${ICONS.chevronRight || '→'}</button></div>
        <button class="round" data-act="agent" data-a="close" title="Close" aria-label="Close">${ICONS.close}</button></div>`;
    }
    // A task at work: the ring fills towards its estimate (spins when there is none), what it is doing now, and the time.
    const working = s.state === 'working';
    const pct = working && s.estimate ? estimatePct(s) : 0;
    const meta = working
        ? `Step ${s.steps + 1} · <span data-since="${s.startedAt}">${sinceText(s.startedAt)}</span>${s.estimate ? ` · <span data-left>${esc(leftText(s))}</span>` : ''}`
        : esc(AGENT_STATE[s.state] || '');
    return `<div class="apill${working ? ' live' : ''}">${pillRing(pct, working)}<div class="ainfo"><b title="${esc(s.task)}">${esc(s.task)}</b>
            ${working ? `<div class="alive"><i></i><span>${esc(s.doing || 'Working on it')}</span></div>` : ''}
            <div class="ameta-row"><span>${meta}</span>${pct ? `<span class="abar-mini"><i data-width="${pct.toFixed(1)}"></i></span>` : ''}</div></div>
        <div class="acts">${working ? `<button class="round" data-act="agent" data-a="stop" title="Stop the task" aria-label="Stop the task">${ICONS.stop}</button>` : ''}
        <button class="round" data-act="agent" data-a="expand" title="Show more" aria-label="Show more">${ICONS.up}</button>
        <button class="round" data-act="agent" data-a="close" title="Close" aria-label="Close">${ICONS.close}</button></div></div>`;
}

/** Fyx's face inside a ring that fills as the task goes (estimate known), or spins while it works without one. */
/**
 * The agent pill's ring (Fyx's face in a ring that fills, or spins with no estimate). Its own name: as a second
 * `ring` it replaced the Today card's progress ring, which then span round the logo (the owner, 23 Nov).
 */
function pillRing(pct, working) {
    const spin = working && !pct;
    // Material (Fyx beside VS Code): the mark on a tonal rounded square, its progress a line round that square's edge,
    // the same as the floating button the pill comes out of.
    if (document.documentElement.dataset.theme === 'material') {
        const dash = spin ? '22 78' : `${Math.max(0, Math.round(pct))} 100`;
        return `<span class="aring m${spin ? ' spin' : ''}${working ? ' working' : ' still'}" aria-hidden="true"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path class="track" d="${EDGE}"/><path class="arc" d="${EDGE}" pathLength="100" stroke-dasharray="${dash}"/></svg><span class="mtile">${MARK}</span></span>`;
    }
    return `<span class="aring${spin ? ' spin' : ''}${working ? '' : ' still'}" aria-hidden="true"><svg viewBox="0 0 44 44"><circle class="track" cx="22" cy="22" r="20"/><circle class="arc" cx="22" cy="22" r="20" pathLength="100" stroke-dasharray="${spin ? 26 : Math.max(0, Math.round(pct))} 100"/></svg>${face('small')}</span>`;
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
            ${a.companion ? `<button class="aget wide" data-act="agent" data-a="get-fyx"><span class="beta-chip">Dev exclusive</span>Get Fyx for your desktop: widgets, voice, your OK from anywhere →</button>` : ''}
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
    const a = state.agent || state.data?.agentNow;
    if (!a) {
        return;
    }
    const out = await window.fyx.agentAct(action, a.key, value);
    if (out?.text) {
        say(out.text, !out.ok);
    }
}

/** The shortcut bar: one line to ask or tell, and the day's list one click away. */
/** How long a chat counts as still going, so it shows by itself when the box opens. */
const CHAT_SHOWS = 6 * 60 * 60 * 1000;

/** The chat so far, kept on this computer, so a follow-up has somewhere to follow from. The newest is already the answer. */
function savedChatView() {
    const all = state.thread || [];
    const earlier = state.answer ? all.slice(0, -1) : all;
    if (!earlier.length) {
        return '';
    }
    const list = state.threadAll ? earlier : earlier.filter((t) => Date.now() - t.at < CHAT_SHOWS).slice(-3);
    const more = earlier.length > list.length ? `<button data-act="threadall">See all ${earlier.length}</button>` : '';
    const head = `<div class="sthead"><span class="ssafe">${ICONS.lock}Saved on this computer</span><span class="spacer"></span>${more}<button data-act="threadclear">Clear</button></div>`;
    const rows = list.map((t) => `<p class="me">${esc(t.said)}</p><p class="fy">${esc(t.reply)}${t.ai ? ` <button class="areport" data-act="report" data-t="thread" data-at="${Number(t.at)}" title="Report this answer: wrong, harmful or offensive">Report</button>` : ''}</p>`).join('');
    return `<div class="sthread" data-key="sthread">${head}${rows ? `<div class="strows" id="strows">${rows}</div>` : ''}</div>`;
}

function boxPlaceholder() {
    const thinking = state.voice?.step === 'thinking';
    return state.addingTodo ? 'What should I note? Call Maya tomorrow 5pm'
        : toAgent() ? 'What should FreeAgentCoder build or fix?'
            : thinking ? state.voice.text
                : live() ? 'Listening…'
                    : passiveBox ? 'Just type, or press the mic…'
                        : state.canType ? 'Click to type, or press the mic…' : 'Press the mic to talk…';
}

/** The one box, like Siri: it rises from the bottom of the screen, and what Fyx says floats above it. */
function barView(d) {
    const hearing = live();
    const thinking = state.voice?.step === 'thinking';
    const placeholder = boxPlaceholder();
    const said = `${answerBlock()}${reconnectNote(d)}${toast()}`;
    const chat = savedChatView();
    return `<div class="siri">${chat}${said.trim() ? `<div class="sbubble" data-key="sbubble">${said}</div>` : chat ? '' : aiNote()}
        <div class="spill ${hearing ? 'hearing' : ''} ${thinking ? 'thinking' : ''}" data-key="spill"><span class="sglow" aria-hidden="true"></span>
          ${face('small')}${toAgent() ? `<button class="bto" data-act="notoagent" title="Back to asking Fyx">VS Code${ICONS.close}</button>` : ''}
          <input id="ask" type="text" placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false" aria-label="${esc(placeholder)}" ${state.canType ? '' : 'readonly tabindex="-1"'}>
          <button class="boxbtn" data-act="capture" title="Show it: pick part of your screen (${keyHint('Ctrl+Alt+S')})" aria-label="Show part of your screen">${ICONS.scan}</button>
          <button class="boxbtn ${hearing ? 'on' : ''}" id="mic" title="${hearing ? 'Stop listening' : 'Talk'}" aria-label="${hearing ? 'Stop listening' : 'Talk'}">${hearing ? ICONS.stop : ICONS.mic}</button>
          <button class="boxbtn send" data-act="send" title="Send (Enter)" aria-label="Send">${ICONS.arrow}</button></div>
        <span class="sline" aria-hidden="true"></span></div>`;
}

function keysBlock(s) {
    const k = s.keys || {};
    const shared = [k.groq && `${k.groq} Groq`, k.gemini && `${k.gemini} Gemini`].filter(Boolean).join(' · ');
    const free = s.voiceFree || { left: 0, limit: 20 };
    const there = s.keysThere?.total || 0;
    const mode = s.voiceMode || 'auto';
    const modes = [['auto', 'Auto'], ['keys', 'My keys'], ['free', 'Free only']];
    const from = shared
        ? `<div class="keyrow ok"><span class="tick">${ICONS.check}</span><span>Your FreeAgentCoder keys are here: <b>${esc(shared)}</b>. Kept encrypted.</span></div>
           <div class="toggle"><span>Use<small class="state">${mode === 'keys' ? 'Always your keys, no daily limit' : mode === 'free' ? `Only the free ${free.limit} a day` : `The free ${free.limit} a day, then your keys`}</small></span><span class="target">${modes.map(([v, label]) => `<button class="${mode === v ? 'on' : ''}" data-act="voicemode" data-v="${v}">${label}</button>`).join('')}</span></div>`
        : `<div class="keyrow"><span>${there ? `You have ${there} key${there === 1 ? '' : 's'} in FreeAgentCoder. Use them here? VS Code asks you once, then Fyx keeps them encrypted.` : 'Have keys in FreeAgentCoder? Fyx can use them: VS Code asks you once.'}</span><button class="btn ghost" data-act="sharekeys">Use my keys</button></div>`;
    const own = k.own
        ? `<div class="keyrow"><span>Your own Groq key here: ····${esc(k.own)}</span><button class="mini" data-act="removekey">Remove</button></div>`
        : `<details class="ownkey" ${state.keyOpen ? 'open' : ''}><summary>Or paste a Groq key just for Fyx</summary><div class="keypaste"><input type="password" id="groq" placeholder="gsk_…" autocomplete="off"><button class="btn ghost" data-act="getkey">Get one free</button></div></details>`;
    return `<div class="field"><span>Voice and understanding</span>
        <div class="keyrow"><span><b>${free.left} of ${free.limit}</b> free voice requests left today. No key needed.</span></div>${from}${own}
        <small>Your words go to Groq or Gemini to be understood: through your own key, or FreeAgentCoder’s free allowance, which keeps only a count.</small></div>`;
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
        { id: 'kokoro', label: 'This laptop', ok: true, note: s.voiceReady ? 'Runs on this computer: what it says never leaves it, and it works offline.' : `Runs on this computer, so what it says never leaves it, and it works offline. About ${s.voiceMb || 156} MB, downloaded once.` },
        { id: 'groq', label: 'Groq', ok: s.online.groq, note: s.online.groq ? 'Orpheus on Groq, online: very natural, about 100 lines a day free with your key.' : 'Needs a Groq key (below).' },
        { id: 'gemini', label: 'Gemini', ok: s.online.gemini, note: s.online.gemini ? 'Gemini 3.8 TTS, online: the best with names and accents, free tier with your key.' : 'Needs a Gemini key in FreeAgentCoder, shared with Fyx.' },
    ];
    const list = speaker === 'groq' ? s.groqVoices : speaker === 'gemini' ? s.geminiVoices : s.voices;
    const current = speaker === 'groq' ? s.groqVoice : speaker === 'gemini' ? s.geminiVoice : s.voiceName;
    // Its size is said before it starts, how far it is while it runs, and Cancel stops it with nothing half kept (Store policy 10.1.2.10).
    const mb = s.voiceMb || 156;
    const dl = typeof state.voiceDl === 'number' && state.voiceDl >= 0 ? state.voiceDl : s.voiceProgress >= 0 ? s.voiceProgress : null;
    const get = !s.voiceReady
        ? `<div class="keyrow"><span data-voicepct>${dl !== null ? `Getting the voice: ${dl}% of ${mb} MB` : speaker === 'kokoro' ? `Get the voice that runs on this computer: a one-time ${mb} MB download.` : `Get the laptop voice too (${mb} MB), for when the online one can’t speak.`}</span>${dl !== null ? '<button class="btn ghost small" data-act="voicecancel">Cancel</button>' : '<button class="btn primary small" data-act="getvoice">Get it</button>'}</div>`
        : '';
    const terms = speaker === 'groq' && s.groqTerms
        ? `<div class="keyrow"><span>Groq asks you to accept the Orpheus voice’s terms once, signed in to Groq. Until then Fyx uses the laptop voice.</span><button class="btn ghost small" data-act="openterms">Open Groq</button></div>`
        : '';
    const name = s.name
        ? `<div class="namerow"><span>“${esc(s.name)}” sounds like</span><input id="t-name" type="text" value="${esc(s.nameSays)}" placeholder="e.g. shih-VAWN" spellcheck="false" autocomplete="off"><button class="mini" data-act="learnname" title="Let Fyx guess again">Guess</button></div>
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

/** Said where people look at the app's size, and only what is true: asking goes to an AI; keeping and speaking do not. */
/** Fyx's version, and getting a newer one: nothing to remove, nothing to download by hand. */
function updateBlock(s) {
    const u = state.update && state.update.version ? state.update : s.update || {};
    const mb = u.size ? ` · ${u.size < 1048576 ? '1' : Math.round(u.size / 1048576)} MB` : '';
    const ago = u.checkedAt ? `checked ${new Date(u.checkedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : '';
    const stages = {
        store: ['The Microsoft Store keeps it up to date', ''],
        source: ['Running from its source, so updates come from there', ''],
        idle: ['', `<button class="btn ghost small" data-act="updcheck">Check for updates</button>`],
        checking: ['Looking…', `<button class="btn ghost small" disabled>Checking</button>`],
        latest: [`You have the latest${ago ? `, ${ago}` : ''}`, `<button class="btn ghost small" data-act="updcheck">Check again</button>`],
        available: [`${esc(u.to)} is here${mb}${u.notes ? `. ${esc(u.notes)}` : ''}`, `<button class="btn primary small" data-act="updgo">Update</button>`],
        downloading: [`Getting ${esc(u.to)}${mb}…`, `<button class="btn ghost small" disabled>${u.percent || 0}%</button>`],
        ready: [`${esc(u.to)} is ready. Your to-dos, mail and settings stay as they are`, `<button class="btn primary small" data-act="updrestart">Restart Fyx</button>`],
        error: [esc(u.problem || 'That did not work.'), `<button class="btn ghost small" data-act="updcheck">Try again</button>`],
        mac: ['On a Mac, new versions come from the testers’ page for now', ''],
    };
    const [note, action] = stages[u.stage] || stages.idle;
    const auto = !['store', 'source', 'mac'].includes(u.stage);
    return `<div class="field first"><span>Updates</span>
        <div class="toggle"><span>Fyx ${esc(u.version || '')}${note ? `<small class="state">${note}</small>` : ''}</span>${action}</div>
        ${auto ? `<label class="toggle"><span>Get small updates by itself<small class="state">They are ready the next time Fyx starts</small></span><input type="checkbox" id="t-updauto" ${s.updateAuto ? 'checked' : ''}></label>` : ''}</div>`;
}

const WHY_LARGER = '<small class="mfine">Why Fyx is larger than most apps: your to-dos and mail stay on this computer and its voice runs here too, where other assistants keep all this in their cloud. What you ask or say goes only to the AI you choose, to get an answer.</small>';

function shortcutBlock(s) {
    const row = (which, label) => {
        const capturing = state.keyCapture === which;
        return `<div class="toggle"><span>${label}${capturing ? `<small class="state">Press the new keys now, with ${keyHint('Ctrl, Alt or Shift')}. Esc to cancel.</small>` : ''}</span>
            <span class="pair">${capturing ? '<kbd class="keycap live">…</kbd>' : `<kbd class="keycap">${esc(s.shortcuts?.[which] || '')}</kbd>`}<button class="mini" data-act="${capturing ? 'keycancel' : 'setkey'}" data-v="${which}">${capturing ? 'Cancel' : 'Change'}</button></span></div>`;
    };
    return `<div class="field"><span>Shortcuts</span>${row('bar', 'Open Fyx, from any app')}${row('show', 'Show it: pick part of the screen')}</div>`;
}

function noticeBlock(s) {
    return `<div class="field"><span>What Fyx notices</span>
        <label class="toggle"><span>Which kind of app I am in<small class="state">So it stays quiet in a call and can suggest a break. Only the kind of app is used, and it stays on this computer</small></span><input type="checkbox" id="t-noticeapp" ${s.noticeApp ? 'checked' : ''}></label></div>`;
}

function boxBlock(s) {
    if (s.isMac) {
        return '';
    }
    const forms = s.windows
        ? `<label class="toggle"><span>Offer to fill forms<small class="state">When a form is on screen in your browser, the island offers to fill it, and keeps new details you type there for next time. Never passwords, codes or card numbers. Everything stays on this computer.</small></span><input type="checkbox" id="t-formwatch" ${s.formWatch ? 'checked' : ''}></label>`
        : '';
    return `<div class="field"><span>The ask bar</span>${forms}
        <label class="toggle"><span>Ready to type when called<small class="state">On: the bar opens with the cursor in it, so you can start typing at once; the app you were in gets the keyboard back when it closes. Off: the bar never takes the focus.</small></span><input type="checkbox" id="t-barready" ${s.barReady !== false ? 'checked' : ''}></label>
        <label class="toggle"><span>Let me type in the bar<small class="state">Off: the bar never takes focus from the app you are in — no blur. You talk to it by pressing the mic, and click its buttons. On: you can type in it too — in VS Code its own box opens ready to type, with no blur; anywhere else, click into the bar to type, which takes the keyboard only while you type. Opening the bar never takes the focus, and voice starts only when you press the mic.</small></span><input type="checkbox" id="t-boxtyping" ${s.boxTyping ? 'checked' : ''}></label></div>`;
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
    return `<label class="toggle"><span>Widget on my desktop${s.widgetAway ? '<small class="state">Hidden for the hour: it comes back by itself</small>' : '<small class="state">Behind your apps, and it stays when you press Win+D</small>'}</span><input type="checkbox" id="t-widget" ${s.widget ? 'checked' : ''}></label>
        ${s.widget
            ? `<div class="toggle"><span>Its size</span>${seg('wsize', s.widgetSize, [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']])}</div>
               <div class="toggle"><span>Its place<small class="state">${s.locked ? 'Locked where it is' : 'Drag it by the top: it keeps clear of your icons'}</small></span><span class="pair"><button class="mini" data-act="wfree">Find a free spot</button><button class="mini" data-act="wlock">${s.locked ? 'Unlock' : 'Lock'}</button></span></div>`
            : ''}`;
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


const floatSeg = (key, cur, opts) => `<span class="target">${opts.map(([v, label]) => `<button class="${String(cur) === v ? 'on' : ''}" data-act="floatlook" data-k="${key}" data-v="${v}">${label}</button>`).join('')}</span>`;

function floatBlock(s) {
    return `<label class="toggle"><span>Floating button over my apps${s.floatAway ? '<small class="state">Hidden for the hour: it comes back by itself</small>' : '<small class="state">Tap it for everything. Drag it to either side</small>'}</span><input type="checkbox" id="t-float" ${s.float ? 'checked' : ''}></label>
        ${s.float
            ? `<div class="toggle"><span>Its shape</span>${floatSeg('floatStyle', s.floatStyle, [['icon', 'Round'], ['bar', 'Pill'], ['island', 'Island']])}</div>
               ${s.floatStyle === 'island' ? `<div class="toggle"><span>Island face<small class="state">Fyx's dot, or a little bot that blinks, waves and looks where you point</small></span>${floatSeg('islandFace', ['square', 'orb', 'name', 'robot', 'soft'].includes(s.islandFace) ? s.islandFace : 'dot', [['dot', 'Dot'], ['square', 'Square'], ['orb', 'Orb'], ['name', 'Name'], ['soft', 'Fyxie'], ['robot', 'Fyx Bot']])}</div>${s.islandFace === 'name' ? `<div class="field"><span>Its name<small class="state">A few letters, shown on the island</small></span><input id="t-islandname" class="namefield" type="text" maxlength="12" value="${esc(s.islandName || 'Fyx')}" autocomplete="off" spellcheck="false"></div>` : ''}<div class="field"><span>Weather for<small class="state">Your city, for the weather on the island's clock. Nothing is looked up until you add one</small></span><input id="t-wcity" class="namefield" type="text" maxlength="60" value="${esc(s.weatherCity || '')}" placeholder="e.g. Hyderabad" autocomplete="off" spellcheck="false"></div>` : ''}
               <div class="toggle"><span>Tuck into the edge when idle<small class="state">Out of the way of your work. Rest the pointer on the edge to bring it back</small></span>${floatSeg('floatTuck', s.floatTuck === false ? 'off' : 'on', [['on', 'On'], ['off', 'Off']])}</div>`
            : ''}`;
}

/**
 * Kept out of screenshots, recordings and screen sharing while still on the screen (0.8.42). The status is what Windows
 * itself holds for Fyx's windows (main.js captureNow), so a failure never reads as working.
 */
function captureBlock(s) {
    if (!s.windows) {
        return '';
    }
    const c = s.capture || {};
    const status = c.state === 'on' ? 'Protection enabled' : c.state === 'off' ? 'Protection disabled' : `Protection unavailable${c.why ? `: ${c.why}` : ''}`;
    const dot = c.state === 'on' ? 'on' : c.state === 'off' ? '' : 'warn';
    return `<label class="toggle"><span>Exclude Fyx from screenshots and screen recordings<small class="state">Keep Fyx visible on your desktop while preventing it from appearing in supported screenshots, recordings, and screen sharing.</small><small class="state capstate"><i class="capdot ${dot}" aria-hidden="true"></i>${esc(status)}</small></span><input type="checkbox" id="t-capture" ${s.captureHide ? 'checked' : ''}></label>`;
}

/** How the widget and the button look: the second tab, so that the first stays short. */
function lookBlock(s) {
    const seg = (act, cur, opts) => `<span class="target">${opts.map(([v, label]) => `<button class="${cur === v ? 'on' : ''}" data-act="${act}" data-v="${v}">${label}</button>`).join('')}</span>`;
    return `<div class="toggle"><span>Appearance<small class="state">Auto follows Windows' light and dark setting</small></span>${lookPicker()}</div>
        <div class="toggle"><span>Corners<small class="state">Rounded, or the small curve Windows windows have</small></span>${cornersPicker(state.data?.corners)}</div>
        <div class="toggle"><span>Fyx's face</span><span class="target">${[['sphere', 'Sphere'], ['material', 'Material'], ['logo', 'Logo'], ['none', 'None']].map(([v, label]) => `<button class="${faceShown(s.face, s.widgetLook) === v ? 'on' : ''}" data-act="face" data-v="${v}">${label}</button>`).join('')}</span></div>
        ${s.widget ? `<div class="toggle"><span>Widget opacity when idle<small class="state">100% is solid. It is always solid under the pointer</small></span><span class="oslider"><input type="range" id="t-wop" min="30" max="100" step="5" value="${esc(String(s.widgetOpacity ?? 100))}" aria-label="Widget opacity when idle"><output id="o-wop">${esc(String(s.widgetOpacity ?? 100))}%</output></span></div>` : ''}
        ${s.float
            ? `<div class="toggle"><span>Button size</span>${floatSeg('floatSize', s.floatSize, [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']])}</div>
               <div class="toggle stacked"><span>Button icon<small class="state">The sphere, Material's button, or the logo in a colour</small></span>${floatSeg('floatColor', s.floatColor, [['material', 'Material'], ['orb', 'Sphere + logo'], ['fyx', 'Sphere'], ['accent', 'Logo, your colour'], ['black', 'Logo, black'], ['white', 'Logo, white']])}</div>
               <div class="toggle"><span>Button see-through when idle</span>${floatSeg('floatOpacity', s.floatOpacity, [['100', 'Off'], ['70', 'A little'], ['45', 'More']])}</div>`
            : ''}`;
}

function wakeRow(s) {
    if (!s.windows) {
        return '';
    }
    const on = s.wakeWord && s.wakeState === 'listening';
    const status = s.wakeWord ? (on ? `On · listening on this computer only${s.wakeThreshold ? ` · set to your voice` : ''}` : s.wakeState === 'starting' ? 'Starting…' : s.wakeState === 'off' || s.wakeState === 'stopped' ? 'On, but the listener stopped: set it up again' : `On, but it can't listen: ${s.wakeState}`) : 'Off · say it, and Fyx opens listening, from anywhere';
    return `<div class="toggle wake"><span>“Hey Fyx”<small class="state">${esc(status)}</small></span>
        ${s.wakeWord ? '<span class="pair"><button class="mini" data-act="waketest">Set up again</button><button class="mini" data-act="wakeoff">Turn off</button></span>' : '<button class="btn primary small" data-act="waketest">Set up</button>'}</div>`;
}

// ---- Mail: what it says is shown as plain text, and goes nowhere else ----
function mailWhen(at) {
    if (!at) {
        return '';
    }
    const d = new Date(at);
    return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

function mailNote() {
    const note = state.mail?.note;
    return note ? `<p class="said ${note.warn ? 'warn' : ''}">${esc(note.text)}</p>` : '';
}

function mailConnectView() {
    const m = state.mail;
    return `<h1>Read your Gmail here</h1>
        <p class="slead">Google asks for an App Password: a separate password just for Fyx, which you can cancel any time.</p>
        <ol class="msteps"><li>Turn on 2-Step Verification, if it isn’t already.<button class="btn ghost small" data-act="mailtwostep">Check it on Google</button></li><li>Make an App Password, and name it Fyx. Copy it, then come back here: I’ll pick it up.<button class="btn ghost small" data-act="mailpasswords">Open Google’s page</button></li><li>Fill these in:</li></ol>
        <div class="mform"><input id="m-user" type="email" placeholder="you@gmail.com" autocomplete="off" spellcheck="false" aria-label="Your Gmail address" value="${esc(m.user || '')}">
          <input id="m-pass" type="password" placeholder="The 16-letter App Password" autocomplete="off" aria-label="The App Password"></div>
        ${mailNote()}
        <div class="right mwrite"><button class="btn primary" data-act="mailconnect" ${m.busy ? 'disabled' : ''}>${m.busy ? 'Checking…' : 'Connect'}</button></div>
        <small class="mfine">Kept encrypted on this computer and sent only to Google. Fyx can only read: it can’t send, delete or change anything, and reading here doesn’t mark mail as read. What a mail says is never sent to any AI.</small>
        <div class="right left mwrite"><button class="mini" data-act="maildraft" data-v="mail">Just write an email</button></div>`;
}

/**
 * Connecting Gmail (12 Dec 2026, the owner: the process "is little time taking and new for anyone", so guide it): the App Password
 * just copied on Google's page fills itself in when Fyx is back on screen. Main only answers with text shaped like one.
 */
async function pickUpCode() {
    if (state.mode !== 'mail' || state.mail?.view !== 'connect' || document.getElementById('m-pass')?.value) {
        return;
    }
    const out = await window.fyx.mail('clipcode');
    const box = document.getElementById('m-pass');
    if (!out?.ok || !box || box.value || state.mail?.view !== 'connect') {
        return;
    }
    const user = document.getElementById('m-user')?.value || state.mail.user || '';
    state.mail = { ...state.mail, user, note: { text: user ? 'Got the App Password you copied. Press Connect.' : 'Got the App Password you copied. Add your Gmail address and press Connect.' } };
    await render();
    const again = document.getElementById('m-pass');
    if (again) {
        again.value = out.code;
    }
}
window.addEventListener('focus', () => void pickUpCode());

function mailListView() {
    const m = state.mail;
    const searching = !!m.words?.length;
    const important = (m.mails || []).filter((x) => x.sense?.important);
    const regular = (m.mails || []).filter((x) => !x.sense?.important);
    // Where nothing matters, the tab with something in it is the one shown.
    const tab = searching ? 'all' : m.tab || (important.length || !regular.length ? 'important' : 'regular');
    const shown = tab === 'all' ? m.mails || [] : tab === 'important' ? important : regular;
    const tabs = searching || !m.mails?.length ? '' : `<div class="mtabs" role="tablist">
        <button class="mtab ${tab === 'important' ? 'on' : ''}" role="tab" data-act="mailtab" data-v="important">Important<i>${important.length}</i></button>
        <button class="mtab ${tab === 'regular' ? 'on' : ''}" role="tab" data-act="mailtab" data-v="regular">Regular<i>${regular.length}</i></button></div>`;
    // Close to important, and not an advert: asked once rather than guessed (14 Nov).
    const unsure = searching || tab !== 'important' ? [] : regular.filter((x) => x.sense?.unsure).slice(0, 3);
    const ask = unsure.length
        ? `<div class="munsure"><p>Not sure about ${unsure.length === 1 ? 'this one' : `these ${unsure.length}`}. Tell me once and I’ll remember mail like it.</p>${unsure
              .map((x) => `<div class="maskrow"><button class="mrowmail" data-act="mailopen" data-v="${x.uid}"><span class="mfrom"><i></i><b>${esc(x.from)}</b><time>${esc(mailWhen(x.at))}</time></span><span class="msubj">${esc(calmCase(x.subject))}</span></button><div class="mask"><button class="mini" data-act="mailjudge" data-uid="${x.uid}" data-v="1">Important</button><button class="mini" data-act="mailjudge" data-uid="${x.uid}" data-v="-1">Not important</button></div></div>`)
              .join('')}</div>`
        : '';
    const rows = shown.map((x) => `<button class="mrowmail ${x.unread ? 'unread' : ''} ${x.sense?.urgent ? 'urgent' : ''}" data-act="mailopen" data-v="${x.uid}"><span class="mfrom"><i></i><b>${esc(x.from)}</b><time>${esc(mailWhen(x.at))}</time></span>${x.sense?.headline ? `<span class="mwhy">${esc(x.sense.headline)}${x.sense.hasLogin ? ' · login details inside' : ''}</span>` : ''}<span class="msubj">${esc(calmCase(x.subject))}</span>${x.snippet ? `<small>${esc(x.snippet)}</small>` : ''}</button>`).join('');
    return `<h1>${m.words?.length ? 'Found in your mail' : 'Your mail'}</h1><div class="msub">${m.words?.length ? `Looked for ${esc(m.words.join(', '))}` : esc(m.user || '')}</div>
        <div class="right left mwrite"><button class="btn primary small" data-act="maildraft" data-v="mail">New email</button><button class="btn ghost small" data-act="maildraft" data-v="whatsapp">WhatsApp</button><span class="spacer"></span><button class="mini" data-act="mailrefresh">Refresh</button></div>
        ${mailNote()}${tabs}${ask}
        ${m.busy && !m.mails ? '<p class="said">Looking…</p>' : rows ? `<div class="mlist">${rows}</div>` : m.note ? '' : `<p class="said">${searching ? 'Nothing in your mail has those words.' : m.mails?.length ? (tab === 'important' ? 'Nothing here needs you right now.' : 'Nothing else came in.') : 'Your inbox is empty.'}</p>`}`;
}

function mailReadView() {
    const m = state.mail;
    const x = m.open;
    return `<button class="mini mback" data-act="mailback">${ICONS.arrow}Back</button>
        <h1 class="msubject">${esc(calmCase(x.subject))}</h1><div class="msub">${esc(x.from)}${x.address && x.address !== x.from ? ` · ${esc(x.address)}` : ''} · ${esc(mailWhen(x.at))}</div>
        ${mailFactsBlock(x.facts)}${mailNote()}
        ${mailDetails(x.details, m.showSecret)}
        <div class="mbody">${esc((x.details?.password && !m.showSecret ? x.text?.split(x.details.password).join('••••••••') : x.text) || 'This mail has no text to show. Open it in Gmail to see it.')}</div>
        ${x.cut ? '<small class="mfine">It’s long, so this is the first part. Gmail has the rest.</small>' : ''}
        <div class="right left mwrite"><button class="btn primary small" data-act="mailreply">Reply</button><button class="btn ghost small" data-act="mailremind">Remind me</button>${x.facts?.at ? '<button class="btn ghost small" data-act="mailcal">Add to Calendar</button>' : ''}<button class="btn ghost small" data-act="mailgmail">Open in Gmail</button></div>`;
}

/** What the mail is called on a to-do or in the calendar: its label and subject, without "Fwd: IMP:". */
function mailTitle(x) {
    const about = String(x.subject || '').replace(/^(?:\s*(?:re|fwd?)\s*:)*\s*(?:[[(*]*(?:imp|important|urgent|attention)[\])*]*\s*[:!\-–|]\s*)?/i, '').trim() || 'Mail';
    const label = x.facts?.label && x.facts.label !== 'Important' && !about.toLowerCase().includes(x.facts.label.toLowerCase()) ? `${x.facts.label}: ` : '';
    return `${label}${about}`;
}

function mailDraftView() {
    const d = state.mail.draft;
    const isMail = d.kind === 'mail';
    return `<h1>${isMail ? 'Write an email' : 'Write a WhatsApp message'}</h1>
        <div class="mform"><input id="m-to" type="text" placeholder="${isMail ? 'To: an email address' : 'To: a phone number with its country code, or leave it empty'}" autocomplete="off" spellcheck="false" aria-label="To" value="${esc(d.to || '')}">
          ${isMail ? `<input id="m-subject" type="text" placeholder="Subject" autocomplete="off" aria-label="Subject" value="${esc(d.subject || '')}">` : ''}
          <textarea id="m-body" rows="7" placeholder="What it says" aria-label="What it says">${esc(d.body || '')}</textarea></div>
        <div class="mhelp" role="group" aria-label="Help with the words">
          <button class="hpill" data-act="drafttidy" title="Spelling, capitals and spacing, fixed on this PC. No AI, nothing is sent.">Fix spelling</button>
          <button class="hpill" data-act="draftpolish" title="Sends only this draft to Fyx's model, when you press it. Names, numbers and links are checked afterwards.">Polish</button>
          <button class="hpill out" data-act="draftask" data-v="chatgpt" title="Opens ChatGPT with the request already written; it's copied too">ChatGPT</button>
          <button class="hpill out" data-act="draftask" data-v="claude" title="Opens Claude with the request already written; it's copied too">Claude</button>
        </div>
        ${state.mail.note ? `<p class="said mnote ${state.mail.note.warn ? 'warn' : ''}">${esc(state.mail.note.text)}${d.before !== undefined ? ' <button class="mini" data-act="draftundo">Undo</button>' : ''}</p>` : ''}
        <div class="right left mwrite"><button class="btn primary" data-act="mailsend">${isMail ? 'Open in Gmail' : 'Open in WhatsApp'}</button>${state.mail.mails || state.mail.user ? '<button class="mini" data-act="mailback">Back</button>' : ''}</div>
        <small class="mfine">It opens with all this filled in, and you press Send there. Fyx never sends anything by itself.</small>`;
}

function mailView() {
    const m = state.mail || (state.mail = { view: 'list' });
    // A mail being written holds the box open: a click outside must not lose it.
    window.fyx.holdOpen?.(m.view === 'draft');
    const page = { connect: mailConnectView, list: mailListView, read: mailReadView, draft: mailDraftView }[m.view] || mailListView;
    return `<div class="mail">${header()}${page()}</div>`;
}

/** Straight to one mail, from the widget or a notification. */
async function openMailNow(uid) {
    const status = await window.fyx.mail('status');
    if (!status.connected) {
        state.mail = { view: 'connect' };
        await render();
        return pickUpCode();
    }
    state.mail = { view: 'read', user: status.user, open: { uid, subject: 'Opening…', from: '', text: 'Opening…' } };
    await render();
    const out = await window.fyx.mail('read', { uid });
    if (state.mail.view !== 'read' || state.mail.open?.uid !== uid) {
        return undefined;
    }
    state.mail = out.ok ? { ...state.mail, open: out.mail } : { view: 'list', user: status.user, note: { text: out.error, warn: true } };
    return render();
}

async function loadMail() {
    const m = (state.mail = { ...state.mail, view: 'list', busy: true, note: null });
    await render();
    const status = await window.fyx.mail('status');
    if (state.mail !== m) {
        return;
    }
    if (!status.connected) {
        state.mail = { ...m, view: 'connect', busy: false };
        await render();
        return pickUpCode();
    }
    const out = m.words?.length ? await window.fyx.mail('search', { words: m.words }) : await window.fyx.mail('list');
    if (state.mail !== m || state.mode !== 'mail') {
        return;
    }
    state.mail = { ...m, user: status.user, busy: false, mails: out.mails || m.mails, view: out.connect ? 'connect' : 'list', note: out.ok || out.connect ? null : { text: out.error, warn: true } };
    return render();
}

/** What is typed in a draft is kept when the card is drawn again. */
function keepDraft() {
    const d = state.mail?.draft;
    if (d) {
        d.to = document.getElementById('m-to')?.value ?? d.to;
        d.subject = document.getElementById('m-subject')?.value ?? d.subject;
        d.body = document.getElementById('m-body')?.value ?? d.body;
    }
}

/** The brief at the top of a mail: where it landed and why that can be changed, in the mail's own words. */
function mailFactsBlock(f) {
    if (!f) {
        return '';
    }
    const important = f.tier === 'important';
    const chip = [important ? 'Important' : 'Regular', important && f.label && f.label !== 'Important' ? f.label : '', f.when].filter(Boolean).join(' · ');
    // A leaning from other mails is not an answer about this one: it can still be answered.
    const teach = Math.abs(f.taught || 0) >= 1
        ? `<button class="mini" data-act="mailteach" data-v="0">Undo</button>`
        : `<button class="mini" data-act="mailteach" data-v="${important ? -1 : 1}">${important ? 'Not important' : 'Mark as important'}</button>`;
    return `<div class="mbrief ${important ? 'imp' : ''}"><div class="mbrieftop"><span class="mchip">${esc(chip)}</span>${teach}</div>${f.point ? `<p>${esc(f.point)}</p>` : ''}</div>`;
}

/** What the mail holds: the password hidden until asked for, nothing kept, and the address always shown before it opens. */
function mailDetails(details, shown) {
    if (!details || (!details.id && !details.password && !details.links?.length)) {
        return '';
    }
    const row = (label, value, secret) => `<div class="mdetail"><span>${label}</span><code>${esc(secret && !shown ? '••••••••' : value)}</code>
        ${secret ? `<button class="mini" data-act="mailreveal">${shown ? 'Hide' : 'Show'}</button>` : ''}<button class="mini" data-act="mailcopy" data-v="${esc(value)}">Copy</button></div>`;
    const hostOf = (url) => {
        try {
            return new URL(url).host;
        } catch {
            return url;
        }
    };
    return `<div class="mfound"><b>Found in this mail</b>${details.id ? row('ID', details.id, false) : ''}${details.password ? row('Password', details.password, true) : ''}
        ${(details.links || []).map((url) => `<div class="mdetail"><span>Link</span><code title="${esc(url)}">${esc(hostOf(url))}</code><button class="mini" data-act="maillink" data-v="${esc(url)}" title="${esc(url)}">Open</button></div>`).join('')}
        <small class="mfine">Read from the mail on this computer. Check it is from who you expect before you sign in.</small></div>`;
}

const SETTINGS_TABS = [['basics', 'Basics'], ['look', 'Design'], ['voice', 'Voice'], ['more', 'More']];

function mailBlock(s) {
    return `<div class="field first"><span>Mail and messages</span>
        <div class="toggle"><span>${s.mailUser ? `Gmail: ${esc(s.mailUser)}<small class="state">Fyx can only read it, and what a mail says is never sent to any AI</small>` : 'Gmail<small class="state">Read your mail here, by asking or from this card</small>'}</span>
        ${s.mailUser ? '<span class="pair"><button class="mini" data-act="openmail">Open</button><button class="mini" data-act="mailoff">Disconnect</button></span>' : '<button class="btn ghost small" data-act="openmail">Connect</button>'}</div></div>`;
}

/**
 * Starting with the computer. From the Microsoft Store only Windows can change it once the person (or a policy) has, and
 * Fyx may not be able to read it at all: then it says where to change it and opens that page, rather than showing a
 * switch that would do nothing (lib/startupTask.js). The switch it does show is what Windows says now.
 */
function loginRow(s) {
    if (s.store && !s.startup?.canToggle) {
        return `<div class="toggle"><span>Start with my computer<small class="state">${s.startup?.known ? `${s.startup.on ? 'On' : 'Off'}. ` : ''}${esc(s.startup?.why || '')} Turn this on or off in Settings &gt; Apps &gt; Startup.</small></span><button class="mini" data-act="openlink" data-v="startup">Open</button></div>`;
    }
    const on = s.store ? !!s.startup.on : s.startAtLogin;
    return `<label class="toggle"><span>Start with my computer</span><input type="checkbox" id="t-login" ${on ? 'checked' : ''}></label>`;
}

/**
 * "Report this answer" (Store policy 11.16): what was asked and answered, why it is wrong, an optional note, and Send.
 * Nothing leaves before Send, and then only these and Fyx's version (lib/report.js).
 */
const REPORT_REASONS = [['wrong', 'Wrong'], ['harmful', 'Harmful'], ['offensive', 'Offensive'], ['other', 'Other']];

function reportView() {
    const r = state.report || {};
    if (r.sent) {
        return `${header()}<h1>Report this answer</h1><p class="said">${esc(r.sent)}</p><div class="right"><button class="btn primary" data-act="rdone">Done</button></div>`;
    }
    return `${header()}<h1>Report this answer</h1>
        <div class="field first"><span>You asked</span><p class="rquote">${esc(r.question || '')}</p></div>
        <div class="field"><span>Fyx answered</span><p class="rquote">${esc(r.answer || '')}</p></div>
        <div class="field"><span>What is wrong with it?</span><span class="target">${REPORT_REASONS.map(([v, label]) => `<button class="${r.reason === v ? 'on' : ''}" data-act="rreason" data-v="${v}">${label}</button>`).join('')}</span></div>
        <div class="field"><span>Anything to add?<small class="state">Optional</small></span><textarea id="r-note" rows="3" maxlength="1000" placeholder="What should it have said?" aria-label="A note, optional">${esc(r.note || '')}</textarea></div>
        <small class="mfine">Only this question, this answer, the reason, your note and Fyx’s version are sent, and only when you press Send.</small>
        ${r.problem ? `<p class="said warn">${esc(r.problem)}</p>` : ''}
        <div class="right"><button class="btn ghost" data-act="rcancel">Cancel</button><button class="btn primary" data-act="rsend" ${r.reason && !r.sending ? '' : 'disabled'}>${r.sending ? 'Sending…' : 'Send'}</button></div>`;
}

/** What the answers are, and the privacy policy, where people look for the app's details. */
function aboutBlock() {
    return `<div class="field"><span>About</span>
        <div class="toggle"><span>Answers come from AI models and can be wrong<small class="state">Check anything that matters. Report under an answer tells us when one is wrong or harmful</small></span><button class="mini" data-act="openlink" data-v="privacy">Privacy policy</button></div></div>`;
}

/** Four short pages rather than one long one: the first has all a new person needs, and everything saves as it is changed. */
function settingsView(s) {
    // The Control Centre (ui/control.js, design/APPLE-LOOK.md section 7) draws Settings; the pages below are the fallback.
    if (window.FyxControl) {
        return window.FyxControl.view(s);
    }
    // The menu bar's own screen (ui/menubar.js): a live preview and six choices, opened from the "Menu bar ›" row.
    if (state.mbScreen && window.FyxMenubar && s.menubarView) {
        window.FyxMenubar.setView(s.menubarView);
        return `${header()}<h1><button class="mini" data-act="mbback">‹ Settings</button> Menu bar</h1><div class="spage">${window.FyxMenubar.customiseHtml(s.menubarView)}</div>${toast()}`;
    }
    const tab = SETTINGS_TABS.some(([id]) => id === state.settingsTab) ? state.settingsTab : 'basics';
    const pages = {
        basics: () => `<div class="field first"><span>Your name<small class="state">From your Git settings. Change it to anything you like</small></span><input id="t-myname" class="namefield" type="text" value="${esc(s.myName || s.name || '')}" placeholder="What Fyx calls you" autocomplete="off" spellcheck="false"></div>
            ${widgetBlock(s)}${floatBlock(s)}${window.FyxMenubar && s.menubarView ? window.FyxMenubar.entryRow(s.menubarView) : ''}${captureBlock(s)}
            <label class="toggle"><span>Show when I open the laptop</span><input type="checkbox" id="t-open" ${s.showOnOpen ? 'checked' : ''}></label>
            ${loginRow(s)}`,
        look: () => lookBlock(s),
        voice: () => `${keysBlock(s)}${talkBlock(s)}${wakeRow(s)}`,
        more: () => `${updateBlock(s)}${mailBlock(s)}${noticeBlock(s)}${boxBlock(s)}${shortcutBlock(s)}${agentBlock(s)}${aboutBlock()}${WHY_LARGER}
            <div class="right left smore"><button class="mini" data-act="setupagain">Run the setup again</button><button class="mini quit" data-act="quit" title="Stops Fyx: the widget, the shortcuts and “Hey Fyx”">Quit Fyx</button></div>`,
    };
    return `${header()}<h1>Settings <span class="ver">Fyx ${esc(s.version)}</span></h1>
        <div class="stabs" role="tablist">${SETTINGS_TABS.map(([id, label]) => `<button role="tab" aria-selected="${tab === id}" class="${tab === id ? 'on' : ''}" data-act="stab" data-v="${id}">${label}</button>`).join('')}</div>
        <div class="spage">${pages[tab]()}</div>${toast()}`;
}

// ---- The short setup: a few plain questions, one at a time, and the widget arrives when it gets to it ----
function setupDots(step) {
    return `<div class="sdots" aria-hidden="true">${[0, 1, 2, 3, 4, 5].map((i) => `<i class="${i === step ? 'on' : i < step ? 'done' : ''}"></i>`).join('')}</div>`;
}

const setupBtn = (a, label, kind = 'ghost', v = '') => `<button class="btn ${kind} sbtn" data-act="setup" data-a="${a}" ${v ? `data-v="${esc(v)}"` : ''}>${label}</button>`;

function setupView(d) {
    const step = state.setup?.step ?? 0;
    const free = d.voiceFree?.limit || 20;
    const there = d.keysThere?.total || 0;
    const shared = (d.keysHere?.groq || 0) + (d.keysHere?.gemini || 0);
    const close = `<button class="icon sclose" data-act="setup" data-a="skip" title="Skip the setup" aria-label="Skip the setup">${ICONS.close}</button>`;
    // Said on the first page, whoever it is: what the answers are made of, and where the privacy policy is (Store 11.16).
    const aiLine = `<p class="snote">Answers come from AI models and can be wrong. <button class="linkbtn" data-act="openlink" data-v="privacy">Privacy policy</button></p>`;
    // With FreeAgentCoder there, Fyx is its sidekick. Without it (no VS Code, as on a Store reviewer's clean PC) Fyx
    // stands on its own, and FreeAgentCoder is offered as an option, never needed for the rest.
    const hello = d.linked !== false
        ? `<p class="slead">Your coding agent, out of VS Code and on your desktop.</p>${d.name ? '<p class="snote">I took your name from your Git settings on this computer. You can change it in Settings.</p>' : ''}
            <ul class="sdoes"><li>${ICONS.clock}<span>See how a task is going, from any app</span></li><li>${ICONS.shield}<span>Allow or Deny without going back to VS Code</span></li><li>${ICONS.scan}<span>Show it a problem on screen, and it gets fixed</span></li></ul>`
        : `<p class="slead">Your sidekick on the desktop: ask anything, keep reminders, and see your day at a glance.</p>
            <ul class="sdoes"><li>${ICONS.mic}<span>Ask by typing or talking, from any app</span></li><li>${ICONS.check}<span>Reminders and to-dos that come to you</span></li><li>${ICONS.clock}<span>Your day on a desktop widget and an island at the top</span></li></ul>
            <p class="snote">Code with FreeAgentCoder in VS Code, if you like: optional and free. <button class="linkbtn" data-act="openlink" data-v="freeagentcoder">Get FreeAgentCoder</button></p>`;
    const pages = [
        () => `${sphere('big setupface')}<h1>Hi${d.name ? ` ${esc(d.name)}` : ''}, I’m Fyx</h1>${hello}${aiLine}
            <div class="srow">${setupBtn('next', 'Set me up · 30 seconds', 'primary')}</div>`,
        () => `<h1>Should I talk out loud?</h1><p class="slead">I always show the words. Not everyone wants a computer talking, so it’s your call, and you can change it any time.</p>
            <p class="snote">My natural voice runs on this computer: a one-time ${d.voiceMb || 156} MB download, with its progress shown and a Cancel.</p>
            <div class="srow col">${setupBtn('talk', 'Yes, talk to me', 'primary', 'yes')}${setupBtn('talk', 'No, text only', 'ghost', 'no')}</div>`,
        () => (shared
            ? `<h1>Your keys are ready</h1><p class="slead">I’ll use your FreeAgentCoder keys for voice and for understanding you.</p><div class="srow col">${setupBtn('next', 'Great', 'primary')}</div>`
            : there
              ? `<h1>You already have ${there} key${there === 1 ? '' : 's'}</h1><p class="slead">They’re in FreeAgentCoder. I can use them for voice and for understanding you, or start on the free ${free} a day. VS Code asks you once.</p>
                <div class="srow col">${setupBtn('keys', 'Use my keys', 'primary', 'keys')}${setupBtn('keys', `Auto: the free ${free} first, then my keys`, 'ghost', 'auto')}${setupBtn('keys', `Just the free ${free} a day`, 'ghost', 'free')}</div>`
              : `<h1>Talk to me for free</h1><p class="slead">You get ${free} free voice requests a day, with nothing to set up. Your own free Groq key removes the limit, and takes about a minute.</p>
                <div class="srow col">${setupBtn('next', `Start with the free ${free}`, 'primary')}${setupBtn('groq', 'Get a free Groq key', 'ghost')}</div>`),
        () => {
            const f = state.setup?.found;
            const size = state.setup?.size;
            const where = !f ? 'It sits on your desktop, behind your apps.' : f.under ? `Your desktop is full, so I went ${size === 'mini' ? 'as small as I can' : 'small'}, where I cover the fewest icons.` : `I found a clear spot beside your ${f.icons || ''} icon${f.icons === 1 ? '' : 's'}, and I’ll keep clear of them.`;
            return `<h1>Your widget</h1><p class="slead">${esc(where)} Drag its top to move it. It lines up with your icons, and <b>⋯</b> locks it in place.</p>
                <div class="toggle sopt"><span>Appearance</span>${lookPicker()}</div>
                <div class="toggle sopt"><span>Floating button<small class="state">Over any app. Tap it for everything; drag it anywhere.</small></span><span class="target">${[['on', 'On'], ['off', 'Off']].map(([v, label]) => `<button class="${(d.float ? 'on' : 'off') === v ? 'on' : ''}" data-act="setup" data-a="float" data-v="${v}">${label}</button>`).join('')}</span></div>
                <div class="srow">${setupBtn('next', 'Looks good', 'primary')}</div>`;
        },
        // The island, in three lines anyone can use at once (0.8.60, the owner, 30 Nov: "a clear, practical tutorial, simple
        // and skippable, not big paragraphs").
        () => `<h1>Your island, at the top</h1><p class="slead">It shows what is on right now: your task, a timer, your music.</p>
            <ul class="sdoes"><li>${ICONS.arrow}<span>Point at it to open it; move away to close</span></li><li>${ICONS.move}<span>Scroll on it to switch between what is on</span></li><li>${ICONS.clock}<span>Say “5 min timer”, “pause the music” or “how far is my task?”</span></li></ul>
            <div class="toggle sopt"><span>Its face<small class="state">Change it any time in Settings</small></span>${floatSeg('islandFace', ['square', 'orb', 'name', 'robot', 'soft'].includes(d.islandFace) ? d.islandFace : 'dot', [['dot', 'Dot'], ['orb', 'Orb'], ['soft', 'Fyxie'], ['name', 'Name']])}</div>
            <div class="srow">${setupBtn('next', 'Got it', 'primary')}</div>`,
        () => `<h1>That’s it</h1><p class="slead">Three things worth remembering:</p>
            <ul class="skeys"><li><kbd class="keycap">${esc(state.shortcut || keyHint('Ctrl+Space'))}</kbd><span>Ask me anything, from any app</span></li><li><kbd class="keycap">${esc(d.showKeys || keyHint('Ctrl+Alt+S'))}</kbd><span>Show me part of the screen</span></li><li>${sphere('small')}<span>Tap me to talk, in the widget or the bar</span></li></ul>
            <div class="srow">${setupBtn('done', 'Done', 'primary')}</div>`,
    ];
    return `<div class="setup rise" data-step="${step}">${close}${setupDots(step)}${pages[step]()}${voiceDlLine()}${state.toast ? `<p class="said ${state.toast.warn ? 'warn' : ''} stoast">${esc(state.toast.text)}</p>` : ''}</div>`;
}

async function setupAct(action, value) {
    const next = async () => {
        state.setup = { ...state.setup, step: (state.setup?.step ?? 0) + 1 };
        state.toast = null;
        // The widget arrives at its own step, not before.
        if (state.setup.step === 3) {
            const placed = await window.fyx.setupAct('widget');
            state.setup = { ...state.setup, ...(placed || {}) };
        }
        state.data = await window.fyx.today();
        return render();
    };
    if (action === 'next') {
        return next();
    }
    if (action === 'talk') {
        await window.fyx.setupAct('talk', value);
        // The natural voice comes in the background; Windows' own speaks meanwhile.
        if (value === 'yes') {
            void window.fyx.getVoice();
        }
        return next();
    }
    if (action === 'keys') {
        await window.fyx.setVoiceMode(value);
        if (value !== 'free') {
            const asked = await window.fyx.shareKeys();
            if (!asked.ok) {
                state.toast = { text: asked.text, warn: true };
                return render();
            }
        }
        return next();
    }
    if (action === 'groq') {
        await window.fyx.openKeysPage();
        state.toast = { text: 'Groq is open in your browser. Paste your key in Settings whenever you like.' };
        return render();
    }
    if (action === 'float') {
        await window.fyx.setupAct('float', value);
        state.data = await window.fyx.today();
        return render();
    }
    if (action === 'skip' || action === 'done') {
        await window.fyx.setupAct('done');
        state.setup = null;
    }
    return undefined;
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

/** The focus timer as the island shows it, told to main only when it changed (0.8.49). */
let focusTold = '';
function tellFocus() {
    const f = state.focus;
    const todo = f ? state.data?.todos?.find((t) => t.id === f.id) : null;
    const now = f ? { endsAt: f.endsAt, total: f.total, paused: !!f.paused, left: f.left ?? 0, task: todo?.text || 'Focus' } : null;
    const said = JSON.stringify(now && { ...now, left: now.paused ? now.left : 0 });
    if (said !== focusTold) {
        focusTold = said;
        window.fyx.focusState?.(now);
    }
}

async function render() {
    tellFocus();
    const d = state.data;
    if (!d) {
        return;
    }
    const box = document.getElementById('ask');
    const typing = box ? { value: box.value, focused: document.activeElement === box } : null;
    let html;
    if (state.mode === 'settings') {
        state.settings = await window.fyx.settings();
        html = settingsView(state.settings);
    } else if (state.mode === 'setup') {
        html = setupView(d);
    } else if (state.mode === 'wmenu') {
        html = widgetMenu(d);
    } else if (state.mode === 'mail') {
        html = mailView();
    } else if (state.mode === 'report' && !IS_WIDGET) {
        html = reportView();
    } else if (state.mode === 'waketest') {
        html = wakeView();
    } else if (state.mode === 'show' && state.shot) {
        html = showView(d);
    } else if (state.mode === 'agent' && !IS_WIDGET) {
        html = agentView(d);
    } else if (IS_WIDGET) {
        // A solid body reads clean over any wallpaper: 85 (the old default) and above is drawn fully solid; a person who sets it lower still gets the see-through they asked for.
        document.body.style.setProperty('--wop', String((d.widgetOpacity ?? 100) >= 85 ? 1 : d.widgetOpacity / 100));
        stackRaise(d);
        if (typeof syncLayout === 'function') {
            syncLayout(d);
        }
        html = widgetView(d);
    } else {
        html = state.mode === 'bar' ? barView(d) : todayView(d);
    }
    // The same screen changes in place. Another screen is carried over into it.
    const screen = IS_WIDGET ? `widget:${state.editing ? 'edit' : state.layout?.size === 'mini' ? 'mini' : 'home'}` : `${state.mode}:${state.mode === 'mail' ? state.mail?.view : ''}`;
    if (screen !== drawnScreen && drawnScreen) {
        FyxOS.change(content, html);
    } else {
        FyxOS.draw(content, html);
    }
    drawnScreen = screen;
    // The page's security policy refuses inline style attributes, so sizes and delays are set here.
    content.querySelectorAll('[data-delay]').forEach((el) => (el.style.animationDelay = `${el.dataset.delay}ms`));
    content.querySelectorAll('[data-width]').forEach((el) => (el.style.width = `${el.dataset.width}%`));
    content.querySelectorAll('[data-dot]').forEach((el) => (el.style.background = el.dataset.dot));
    if (IS_WIDGET && typeof afterGrid === 'function') {
        afterGrid();
    }
    // Colours that travel as data (the Control Centre's design pictures), set here because the page allows no inline style.
    content.querySelectorAll('[data-vars]').forEach((el) => {
        try {
            for (const [name, value] of Object.entries(JSON.parse(el.dataset.vars))) {
                el.style.setProperty(name, value);
            }
        } catch {
            // Not colours: nothing to set.
        }
    });
    showBusy();
    const ask = document.getElementById('ask');
    if (ask && typing) {
        ask.value = typing.value;
    }
    if (ask && IS_WIDGET && typing?.focused) {
        ask.focus({ preventScroll: true });
    }
    if (ask && !IS_WIDGET && !state.noFocus && (state.mode === 'bar' || !state.auto || typing?.focused)) {
        // Without preventScroll, focusing the box scrolls the card before the window has grown to fit it.
        ask.focus({ preventScroll: true });
    }
    fitCards();
    drawPassiveCaret();
    document.getElementById('strows')?.scrollTo(0, 999999);
    const afterDraw = document.hidden ? (fn) => setTimeout(fn, 0) : requestAnimationFrame;
    afterDraw(() => {
        // The card's whole height (its content may be scrolling inside a window still too short), plus the
        // room for its shadow and border; the window grows to it, up to the screen's height.
        if (!IS_WIDGET) {
            // +2: at 150% scaling a rounded pixel otherwise shows a scrollbar on a card that fits.
            window.fyx.resize(content.scrollHeight + (document.body.classList.contains('issiri') ? 44 : 12));
            window.fyx.drawn();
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

let drawnScreen = '';

/** Asks Fyx: the model (or the plain rules) decides, the actions run, and the answer shows what happened. */
async function ask(text, spoken) {
    state.voice = { step: 'thinking', text: spoken ? 'Stopped listening. Understanding…' : 'Understanding…' };
    state.answer = null;
    state.toast = null;
    mood('thinking');
    await render();
    // Even with work going to VS Code, a question about the mail is for Fyx: FreeAgentCoder cannot see it.
    const aboutMail = await window.fyx.isMailQuestion(text);
    if (aboutMail) {
        state.toAgent = false;
    }
    if (toAgent() && !aboutMail) {
        const sent = await window.fyx.toVsCode(text);
        state.voice = null;
        state.toAgent = false;
        mood('');
        const shown = { said: spoken ? text : '', results: [{ ok: sent.ok, text: sent.ok ? 'Sent to FreeAgentCoder in VS Code' : sent.text }] };
        state.answer = shown;
        await render();
        if (IS_WIDGET) {
            return setTimeout(() => state.answer === shown && ((state.answer = null), render()), 6000);
        }
        return sent.ok && setTimeout(() => window.fyx.hide(), 2200);
    }
    let out;
    const turn = ++askTurn;
    setTimeout(() => {
        if (turn === askTurn && state.voice?.step === 'thinking') {
            state.voice = { ...state.voice, text: 'Still on it, one moment…' };
            void render();
        }
    }, 4000);
    try {
        out = await window.fyx.ask(text, { spoken, fallback: state.mode === 'today' || IS_WIDGET ? 'todo' : 'vscode', target: 'desktop' });
        // Stopped while it was thinking: what it worked out is dropped.
        if (turn !== askTurn) {
            return undefined;
        }
    } catch {
        state.voice = null;
        mood('');
        state.answer = { results: [{ ok: false, text: 'That did not go through. Try again.' }] };
        return render();
    }
    state.voice = null;
    // Nothing to say and nothing done here: "read more" opened the mail. No empty box is left behind.
    // asked and ai: kept so "Report" can send exactly this question and the model's answer to it.
    state.answer = out.reply || out.results?.length ? { said: spoken ? text : '', asked: text, ai: !!out.ai, reply: out.reply, results: out.results, smart: out.smart, mail: out.mail, retry: out.retry, undoMail: out.undoMail, confirm: out.confirm, choices: out.choices, details: out.details, at: Date.now() } : null;
    // It listens again only when it has just asked something back. Never after doing something, or by itself in a loop.
    state.followUp = !!state.data?.voice && shouldListenAgain({ spoken, reply: out.reply, results: out.results, confirm: out.confirm, times: listenedAgain });
    listenedAgain = state.followUp ? listenedAgain + 1 : 0;
    // The first spoken question: it asks whether to answer out loud, rather than deciding for everyone.
    state.askTalk = !!spoken && !state.data?.talkAsked;
    if (state.askTalk) {
        state.followUp = false;
    }
    // Typed, it stays silent: only what was said out loud is answered out loud.
    if (spoken && out.reply && state.data?.talk) {
        state.live = out.reply;
        state.liveShown = '';
        state.liveDone = '';
    }
    if (out.refresh) {
        state.data = await window.fyx.today();
    }
    if (state.mode === 'bar') {
        state.thread = await window.fyx.chatSaved();
    }
    mood('');
    await render();
    // Said out loud when the person lets Fyx talk; without the voice, a question back opens the microphone at once.
    if (!(spoken && (await speak(out.reply, { local: !!out.mail }))) && state.followUp) {
        state.followUp = false;
        setTimeout(() => !live() && listen({ followUp: true }), 400);
    }
    // A job done: it says so for a moment and is gone, and whatever they were doing was never disturbed.
    if (!IS_WIDGET && state.mode === 'bar' && out.results?.length && out.results.every((r) => r.ok) && !out.confirm && !out.mail) {
        const shown = state.answer;
        setTimeout(() => state.answer === shown && state.mode === 'bar' && (document.getElementById('ask')?.value || '') === '' && window.fyx.hide(), 2600);
    }
    // In the widget the answer makes way for the tiles again after a while, unless it asks for something.
    if (IS_WIDGET && out.smart !== false && !state.askTalk && !out.confirm) {
        const shown = state.answer;
        // The main point of a mail has a button to press, so it stays longer.
        setTimeout(() => state.answer === shown && ((state.answer = null), render()), out.mail ? 60000 : 14000);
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
    // Pressed Add on the list: it goes on the list, with no model asked.
    if (state.addingTodo) {
        state.addingTodo = false;
        await window.fyx.addTodoNow(text);
        state.data = await window.fyx.today();
        state.answer = { reply: 'Noted!', smart: true };
        await render();
        return setTimeout(() => state.mode === 'bar' && window.fyx.hide(), 1400);
    }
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
// How long a sound has to last to be someone speaking, in milliseconds.
const SPEECH_LASTS = 220;
/** The same rule as lib/agent.js: only after asking something, nothing waiting, and not over and over. */
const shouldListenAgain = ({ spoken, reply, results = [], confirm, times = 0 }) => !!spoken && !confirm && !results.length && /\?\s*$/.test(reply || '') && times < 2;
let stoppedByHand = false;
let listenedAgain = 0;
let askTurn = 0;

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
    let loudFor = 0;
    let lastTick = started;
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
        const step = now - lastTick;
        lastTick = now;
        if (elapsed >= 350 && rms > threshold) {
            loudFor += step;
            if (!heard && loudFor >= SPEECH_LASTS) {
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
        if ((heard && now - quietSince > 850) || (!heard && elapsed > 5000) || elapsed > 15000) {
            void audio.close();
            stop(heard);
            return;
        }
        setTimeout(tick, 50);
    };
    tick();
}

let quietEnd = false;

// No tones (the owner: Fyx never makes a sound). The listening and heard cues are the sphere's mood alone; a tone on every
// "Hey Fyx" woke the room when the wake was a false one.

async function listen(opts = {}) {
    if (live()) {
        // Pressed to stop: it stops, and does not start again by itself.
        state.followUp = false;
        stoppedByHand = true;
        recorder.stop();
        return;
    }
    // Still working out what was said: pressing it again drops that, and nothing happens.
    if (state.voice?.step === 'thinking') {
        askTurn++;
        state.voice = null;
        state.followUp = false;
        mood('');
        return render();
    }
    if (!opts.followUp) {
        listenedAgain = 0;
    }
    stoppedByHand = false;
    quietEnd = false;
    if (!state.data?.voice) {
        document.getElementById('ask')?.focus({ preventScroll: true });
        state.answer = { limit: true };
        return render();
    }
    let stream;
    try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
        return say("Fyx can't use the microphone. In Windows Settings → Privacy & security → Microphone, let desktop apps use it.", true);
    }
    const chunks = [];
    recorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        // Only what the microphone really picked up counts. Silence is never sent to be turned into words.
        const spoke = !!state.voice?.heard;
        if (!spoke || quietEnd) {
            state.voice = null;
            state.followUp = false;
            mood('');
            // Woken by "Hey Fyx" and nobody asked anything: most likely nobody said it. The bar goes again, quietly, with
            // no message left behind, and main counts it (two such wakes close together make the next one harder).
            if (opts.woke && !quietEnd && !stoppedByHand) {
                window.fyx.wakeEmpty(true);
                window.fyx.hide();
                return undefined;
            }
            // Waiting for an answer that did not come is not a failure, and neither is pressing stop: it just stops.
            if (!opts.followUp && !quietEnd && !stoppedByHand) {
                state.answer = { results: [{ ok: false, text: "Stopped listening: I didn't hear anything. Click the microphone and try again." }] };
            }
            return render();
        }
        mood('thinking');
        state.voice = { step: 'thinking', text: 'Got it…' };
        await render();
        const bytes = new Uint8Array(await new Blob(chunks, { type: 'audio/webm' }).arrayBuffer());
        const turn = ++askTurn;
        const result = await window.fyx.transcribe(bytes);
        if (turn !== askTurn) {
            return undefined;
        }
        // It came back as nothing: nobody asked for anything, so nothing is done and it does not listen again.
        if (result.nothing) {
            state.voice = null;
            state.followUp = false;
            mood('');
            if (opts.woke) {
                window.fyx.wakeEmpty(true);
                window.fyx.hide();
                return undefined;
            }
            state.answer = { results: [{ ok: false, text: "I didn't catch anything. Click the microphone when you are ready." }] };
            return render();
        }
        if (result.error || !result.text) {
            state.voice = null;
            state.answer = result.error === 'limit' || result.error === 'free-down' ? { limit: true, down: result.error === 'free-down' } : { results: [{ ok: false, text: result.error || "I couldn't make out any words. Try again a little closer to the microphone." }] };
            return render();
        }
        if (opts.woke) {
            // Words came after the wake: it was meant.
            window.fyx.wakeEmpty(false);
        }
        if (state.mode === 'show') {
            state.voice = null;
            await render();
            const box = document.getElementById('ask');
            if (box) {
                box.value = result.text;
            }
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
    followVoice(stream, () => {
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
function liveTick() {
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
    const following = state.mode === 'agent' ? state.agent?.status : IS_WIDGET ? state.data?.agentNow?.status : null;
    if (following) {
        document.querySelectorAll('[data-left]').forEach((el) => (el.textContent = leftText(following) || el.textContent));
        const hbar = document.getElementById('hbar');
        if (hbar && following.estimate) {
            hbar.style.width = `${estimatePct(following).toFixed(1)}%`;
        }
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
            addFocusToday(Math.round(f.total / 60_000));
            state.focusTodo = todo && !todo.done ? todo.id : null;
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
        const dial = document.getElementById('fring');
        if (dial) {
            dial.setAttribute('stroke-dashoffset', ((2 * Math.PI * 34) * (1 - left / f.total)).toFixed(1));
        }
    }
}

/**
 * Idle power (0.8.67). The widget page sleeps while apps cover it (main tells it, 'fyx:covered'): every CSS animation is
 * paused (app.css, body.asleep) and its timers do nothing, and it catches up in one go the moment the desktop shows. Awake,
 * the clock moves once a minute, aligned to the minute (15 s slices, so a focus or an agent starting is never missed for
 * long), and every second only while a focus countdown or a breather is on screen. The card page keeps its second-by-second
 * tick, but a hidden card with no countdown does nothing in it.
 */
const isAsleep = () => document.body.classList.contains('asleep');
function liveLoop() {
    const counting = !!(state.focus || state.breathe);
    // The hidden card sleeps too (5 Dec), but a focus countdown in it still ticks, so its end is told on time.
    if (!((isAsleep() && (IS_WIDGET || !counting)) || (!IS_WIDGET && document.hidden && !counting))) {
        liveTick();
    }
    const wait = !IS_WIDGET || counting ? 1000 : Math.min(15_000, 60_000 - (Date.now() % 60_000) + 50);
    setTimeout(liveLoop, wait);
}
setTimeout(liveLoop, 1000);
window.fyx.onCovered?.((on) => {
    // The card (Today, the bar, settings) is told when it hides and shows: it only pauses its animations.
    if (!IS_WIDGET) {
        document.body.classList.toggle('asleep', on);
        return;
    }
    document.body.classList.toggle('asleep', on);
    if (!on) {
        liveTick();
        if (state.hello && state.mode === 'widget' && !document.body.classList.contains('away')) {
            clearTimeout(helloTimer);
            helloTimer = setTimeout(helloTick, 60);
        }
        if (document.body.classList.contains('away')) {
            pillPlan();
        }
    }
});

// The island's pause, resume and stop for the focus timer: the same as the card's own buttons (0.8.49).
window.fyx.onFocusCmd?.((cmd) => {
    const f = state.focus;
    if (!f) {
        return;
    }
    if (cmd === 'pause' && !f.paused) {
        f.left = Math.max(0, f.endsAt - Date.now());
        f.paused = true;
    } else if (cmd === 'resume' && f.paused) {
        f.endsAt = Date.now() + f.left;
        f.paused = false;
    } else if (cmd === 'stop') {
        state.focus = null;
    }
    void render();
});

content.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) {
        if (e.target.closest('#mic')) {
            void listen();
        } else if (!IS_WIDGET && state.mode === 'bar' && !state.canType && e.target.closest('.spill')) {
            // Typing is off in the bar: tapping the pill talks instead of trying to type.
            void listen();
        }
        return;
    }
    // Only which button, for the local log: never anything typed.
    window.fyx.pressed(el.dataset.act);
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
        case 'openmail':
            return window.fyx.openCard('mail');
        case 'openapp':
            // The Fyx app, on the page the press names (an agent task opens its own page there).
            return window.fyx.openApp?.(el.dataset.v || 'home');
        case 'mailpasswords':
            state.mail = { ...state.mail, waitingCode: true };
            return window.fyx.mail('passwords');
        case 'mailtwostep':
            return window.fyx.mail('twostep');
        case 'mailconnect': {
            const user = document.getElementById('m-user').value;
            const password = document.getElementById('m-pass').value;
            state.mail = { ...state.mail, user, busy: true, note: null };
            await render();
            document.getElementById('m-pass').value = password;
            const out = await window.fyx.mail('connect', { user, password });
            if (!out.ok) {
                state.mail = { ...state.mail, busy: false, note: { text: out.error, warn: true } };
                return render();
            }
            return loadMail();
        }
        case 'mailoff':
            await window.fyx.mail('disconnect');
            state.mail = { view: 'list' };
            return render();
        case 'mailrefresh':
            return loadMail();
        case 'planyes':
        case 'planno': {
            const out = await window.fyx.answerPlan(el.dataset.v, el.dataset.act === 'planyes');
            state.answer = { reply: out.reply, results: out.results, smart: true, workUndo: out.workUndo, file: out.file, choices: out.choices, at: Date.now() };
            if (out.refresh) {
                state.data = await window.fyx.today();
            }
            await render();
            const shown = state.answer;
            // With an Undo or a file to show, it stays long enough to use them.
            setTimeout(() => state.answer === shown && ((state.answer = null), render()), out.workUndo || out.file ? 30000 : 5000);
            return undefined;
        }
        case 'workundo': {
            const out = await window.fyx.workUndo(el.dataset.v);
            state.answer = { reply: out.reply, results: [], smart: true };
            await render();
            const shown = state.answer;
            setTimeout(() => state.answer === shown && ((state.answer = null), render()), 5000);
            return undefined;
        }
        case 'workshow':
            return window.fyx.workShow(el.dataset.v);
        case 'tomorrow':
            await window.fyx.moveToTomorrow();
            state.data = await window.fyx.today();
            return render();
        case 'focusdone':
            state.focusTodo = null;
            state.breakOffer = false;
            state.caption = null;
            await window.fyx.toggleTodo(el.dataset.id);
            state.data = await window.fyx.today();
            return render();
        case 'retry':
            state.answer = null;
            return ask(el.dataset.v);
        case 'mailundo':
            await window.fyx.mail('undone', { uid: Number(el.dataset.v) });
            state.answer = null;
            state.data = await window.fyx.today();
            return render();
        case 'hellomail':
            return openAsk({ say: 'check my mail' });
        case 'helloday': {
            const hour = new Date().getHours();
            return openAsk({ say: hour >= 20 || hour < 5 ? 'what do i have tomorrow' : 'what do i have today' });
        }
        // A notice card's answers (mail, the brief's jobs and thoughts): only the kind, the card's number and the press go to Fyx,
        // which looks the notice up itself. "Got it" never shows it again; "Add to priority" puts it first on today's list.
        case 'routine': {
            // Routines (lib/routines.js): make a shortcut, no thanks, run it, not today.
            const out = await window.fyx.routine(el.dataset.a, el.dataset.v);
            state.data = await window.fyx.today();
            await render();
            const said = out?.text || out?.reply || '';
            if (said) {
                say(said, out.ok === false);
                setTimeout(() => state.toast?.text === said && say(null), 4200);
            }
            return undefined;
        }
        case 'mailgot':
        case 'mailprio':
        case 'briefgot':
        case 'briefprio': {
            const priority = el.dataset.act.endsWith('prio');
            const out = await window.fyx.notice(el.dataset.act.startsWith('mail') ? 'mail' : 'brief', el.dataset.v, priority ? 'priority' : 'got');
            state.data = await window.fyx.today();
            await render();
            const said = out?.ok && priority ? 'Added to your priorities. It is first on today\'s list.' : out?.ok === false && out.text ? out.text : '';
            if (said) {
                say(said, out.ok === false);
                setTimeout(() => state.toast?.text === said && say(null), 3200);
            }
            return undefined;
        }
        case 'tvmailopen':
            // The Today card's mail row: the mail opens in Fyx's reader (login details, the text, Open in Gmail).
            return window.fyx.openMail(Number(el.dataset.v));
        case 'mailweb':
            // "Open": that exact message in Gmail. The address is made by Fyx from the card's number.
            return window.fyx.mail('web', { uid: Number(el.dataset.v) });
        case 'sstackto':
            return typeof stackTo === 'function' ? stackTo(el.dataset.v) : undefined;
        case 'noteforget':
            // A note the person does not want: gone for good, and never written again.
            await window.fyx.note('forget', el.dataset.v);
            state.data = await window.fyx.today();
            return render();
        case 'hintskip':
            await window.fyx.skipHint(el.dataset.v);
            state.data = await window.fyx.today();
            return render();
        case 'stackto':
            return stackGoTo(el.dataset.s || 'main', el.dataset.v);
        case 'wedit':
            return window.fyx.editWidgets();
        case 'wdone':
            state.editing = false;
            return render();
        case 'wadd':
            return saveWidgetChoice([...stackCards(state.data), el.dataset.v]);
        case 'wremove':
            return saveWidgetChoice(stackCards(state.data).filter((id) => id !== el.dataset.v));
        case 'mailtab':
            state.mail = { ...state.mail, tab: el.dataset.v };
            return render();
        case 'mailteach': {
            const open = state.mail?.open;
            if (!open) {
                return undefined;
            }
            const value = Number(el.dataset.v);
            await window.fyx.mail('teach', { address: open.address, subject: open.subject, value });
            const tier = value > 0 ? 'important' : value < 0 ? 'regular' : open.facts?.tier;
            state.mail = { ...state.mail, open: { ...open, facts: { ...open.facts, tier, taught: value } }, note: value ? { text: value > 0 ? `Mail like this from ${open.from} now counts as important.` : `Mail like this from ${open.from} now goes to Regular.` } : null, mails: null };
            return render();
        }
        case 'mailjudge': {
            // Answered from the list: "Not sure about these".
            const uid = Number(el.dataset.uid);
            const value = Number(el.dataset.v);
            const x = (state.mail?.mails || []).find((m) => m.uid === uid);
            if (!x) {
                return undefined;
            }
            await window.fyx.mail('teach', { address: x.address, subject: x.subject, value });
            const mails = state.mail.mails.map((m) => (m.uid === uid ? { ...m, sense: { ...m.sense, important: value > 0, unsure: false, taught: value, headline: value > 0 ? m.sense.headline || 'Important' : '' } } : m));
            state.mail = { ...state.mail, mails, note: { text: value > 0 ? `Got it: mail like this from ${x.from} is important.` : `Got it: mail like this from ${x.from} goes to Regular.` } };
            return render();
        }
        case 'updcheck':
            state.update = await window.fyx.update('check');
            return render();
        case 'updgo':
            state.update = await window.fyx.update('install');
            return render();
        case 'updrestart':
            return window.fyx.update('restart');
        case 'mailmore':
            // From the box too: a card needs its own place, not the box's.
            if (IS_WIDGET || state.mode === 'bar') {
                return window.fyx.openMail(Number(el.dataset.v));
            }
            state.answer = null;
            return openMailNow(Number(el.dataset.v));
        case 'mailall':
            if (IS_WIDGET || state.mode === 'bar') {
                return window.fyx.openMail(0);
            }
            state.answer = null;
            state.mode = 'mail';
            return loadMail();
        case 'fyxsay':
            return openAsk(el.dataset.v ? { say: el.dataset.v } : {});
        case 'nstackto':
            return nextTo(el.dataset.v);
        case 'inboxto': {
            // The mail card's arrows: the next or the previous important mail (12 Dec 2026). The stack is not turned away from while it is read.
            const n = (state.data?.mailCards || []).length;
            const here = Math.min(Math.max(0, Number(state.inboxAt) || 0), Math.max(0, n - 1));
            state.inboxAt = n ? (here + (el.dataset.v === 'prev' ? n - 1 : 1)) % n : 0;
            if (state.sstack) {
                state.sstack = { ...state.sstack, touched: Date.now() };
            }
            return render();
        }
        case 'mailtop':
            // From the widget, the card opens on this mail; on the card it just opens.
            if (IS_WIDGET) {
                return window.fyx.openMail(Number(el.dataset.v));
            }
            return undefined;
        case 'mailreveal':
            state.mail = { ...state.mail, showSecret: !state.mail.showSecret };
            return render();
        case 'mailcopy':
            await window.fyx.mail('copy', { text: el.dataset.v });
            state.mail = { ...state.mail, note: null };
            return say('Copied');
        case 'maillink':
            return window.fyx.mail('link', { url: el.dataset.v });
        case 'mailopen': {
            const uid = Number(el.dataset.v);
            const row = (state.mail.mails || []).find((x) => x.uid === uid);
            state.mail = { ...state.mail, view: 'read', open: { ...row, text: 'Opening…' }, note: null };
            await render();
            const out = await window.fyx.mail('read', { uid });
            if (state.mail.view !== 'read' || state.mail.open?.uid !== uid) {
                return undefined;
            }
            state.mail = out.ok ? { ...state.mail, open: out.mail } : { ...state.mail, view: 'list', note: { text: out.error, warn: true } };
            return render();
        }
        case 'mailback':
            keepDraft();
            state.mail = { ...state.mail, view: state.mail.view === 'draft' && !state.mail.mails && !state.mail.user ? 'connect' : state.mail.fromRead ? 'read' : 'list', fromRead: false, note: null };
            return state.mail.view === 'list' && !state.mail.mails ? loadMail() : render();
        case 'maildraft':
            state.mail = { ...state.mail, view: 'draft', draft: { kind: el.dataset.v === 'whatsapp' ? 'whatsapp' : 'mail', to: '', subject: '', body: '' }, fromRead: false, note: null };
            return render();
        case 'mailreply': {
            const x = state.mail.open;
            state.mail = { ...state.mail, view: 'draft', fromRead: true, draft: { kind: 'mail', to: x.address, subject: /^re:/i.test(x.subject) ? x.subject : `Re: ${x.subject}`, body: '' }, note: null };
            return render();
        }
        case 'mailgmail':
            return window.fyx.mail('gmail', { gmailId: state.mail.open?.gmailId });
        case 'mailremind': {
            const x = state.mail.open;
            if (!x) {
                return undefined;
            }
            const out = await window.fyx.mail('remind', { uid: x.uid, title: mailTitle(x), at: x.facts?.at || 0, timed: !!x.facts?.timed, kind: x.facts?.kind || '' });
            const when = out?.dueAt ? new Date(out.dueAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '';
            state.mail = { ...state.mail, note: { text: when ? `Added to your to-dos. I’ll remind you ${when}.` : 'Added to your to-dos.' } };
            return render();
        }
        case 'mailcal': {
            const x = state.mail.open;
            if (!x?.facts?.at) {
                return undefined;
            }
            await window.fyx.mail('calendar', { title: mailTitle(x), at: x.facts.at, timed: !!x.facts.timed, details: [x.facts.point, `From ${x.from}`].filter(Boolean).join('\n\n') });
            state.mail = { ...state.mail, note: { text: 'Opened Google Calendar with it filled in. Press Save there.' } };
            return render();
        }
        case 'drafttidy':
        case 'draftpolish': {
            keepDraft();
            const d = state.mail.draft;
            const polish = el.dataset.act === 'draftpolish';
            if (!String(d.body || '').trim()) {
                state.mail = { ...state.mail, note: { text: 'Write a line or two first.', warn: true } };
                return render();
            }
            if (polish) {
                state.mail = { ...state.mail, note: { text: 'Polishing… only this draft is sent.' } };
                await render();
            }
            const sent = d.body;
            const out = await window.fyx.mail(polish ? 'polish' : 'tidy', { text: sent, kind: d.kind });
            if (state.mail.draft !== d) {
                return undefined;
            }
            keepDraft();
            if (d.body !== sent) {
                // Typed on while it was away: their newer words win.
                state.mail = { ...state.mail, note: { text: 'You changed it meanwhile, so I left it. Press again when ready.' } };
            } else if (!out.ok) {
                state.mail = { ...state.mail, note: { text: out.error, warn: true } };
            } else if (out.text === d.body) {
                state.mail = { ...state.mail, note: { text: polish ? 'It already reads well. Nothing to change.' : 'No spelling or spacing to fix.' } };
            } else {
                d.before = d.body;
                d.body = out.text;
                state.mail = { ...state.mail, note: { text: polish ? 'Polished. Every name, number and link is kept. Read it once before you send.' : `Fixed ${out.fixes.join(', ')}.` } };
            }
            return render();
        }
        case 'draftundo': {
            const d = state.mail.draft;
            if (d && d.before !== undefined) {
                d.body = d.before;
                delete d.before;
                state.mail = { ...state.mail, note: { text: 'Back to what you wrote.' } };
            }
            return render();
        }
        case 'draftask': {
            keepDraft();
            const d = state.mail.draft;
            const x = state.mail.fromRead ? state.mail.open : null;
            const replyText = x ? (x.details?.password ? String(x.text || '').split(x.details.password).join('[hidden]') : String(x.text || '')) : '';
            const out = await window.fyx.mail('askai', { who: el.dataset.v, kind: d.kind, to: d.to, subject: d.subject, body: d.body, replyTo: x ? { from: x.from, text: replyText } : undefined });
            state.mail = { ...state.mail, note: out.ok ? { text: `Opened ${out.name} with your ${x && !String(d.body || '').trim() ? 'mail' : 'draft'}. The request is copied too: if the page is empty, paste it (${keyHint('Ctrl+V')}). Copy the answer back here.` } : { text: out.error, warn: true } };
            return render();
        }
        case 'mailsend': {
            keepDraft();
            const draft = state.mail.draft;
            await window.fyx.mail(draft.kind === 'mail' ? 'compose' : 'whatsapp', { to: draft.to, subject: draft.subject, body: draft.body });
            state.mail = { ...state.mail, note: { text: draft.kind === 'mail' ? 'Opened in Gmail. Press Send there when it looks right.' : 'Opened in WhatsApp. Choose who if you need to, and press Send there.' } };
            return render();
        }
        case 'mbopen':
        case 'mbback':
            state.mbScreen = el.dataset.act === 'mbopen';
            return render();
        case 'stab':
            state.settingsTab = el.dataset.v;
            state.toast = null;
            return render();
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
        case 'target':
            state.toAgent = false;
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
        case 'getkey':
            await window.fyx.openKeysPage();
            state.keyOpen = true;
            if (!IS_WIDGET && state.mode === 'settings') {
                return render();
            }
            return window.fyx.openCard('settings');
        case 'voicemode':
            await window.fyx.setVoiceMode(el.dataset.v);
            state.data = await window.fyx.today();
            return render();
        case 'talkyes':
        case 'talkno': {
            const yes = el.dataset.act === 'talkyes';
            await window.fyx.saveVoice({ talk: yes });
            state.askTalk = false;
            state.data = await window.fyx.today();
            await render();
            // The natural voice comes in the background; Windows' own speaks meanwhile.
            if (yes) {
                void window.fyx.getVoice();
                if (state.answer?.reply) {
                    void speak(state.answer.reply, { local: !!state.answer.mail });
                }
            }
            return undefined;
        }
        case 'setupagain':
            return window.fyx.openCard('setup');
        case 'setup':
            return setupAct(el.dataset.a, el.dataset.v);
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
            if (el.closest('.otick, .lt-tick, .np')) {
                el.closest('.otick, .lt-tick, .np').classList.add('ticked');
            }
            // Up next's ring stays filled a moment longer, so the person sees it was done before the next task slides up.
            await new Promise((r) => setTimeout(r, el.closest('.np') && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 720 : 340));
            if (state.focus?.id === el.dataset.id) {
                state.focus = null;
            }
            await window.fyx.toggleTodo(el.dataset.id);
            // The same to-do on the list more than once is one row: its copies are ticked with it.
            for (const id of (el.dataset.also || '').split(',').filter(Boolean)) {
                await window.fyx.toggleTodo(id);
            }
            state.data = await window.fyx.today();
            if (wasOpen > 0 && state.data.counts.open === 0 && state.data.counts.doneToday > 0) {
                state.toast = { text: 'Everything on today’s list is done. Nice work.' };
            }
            return render();
        }
        case 'orb':
            // Tap to talk; tap while Fyx speaks to stop it. On the widget it opens the box, as Ask does.
            if (playing || speakId !== -1) {
                return stopSpeaking();
            }
            return IS_WIDGET ? openAsk() : listen();
        case 'expand':
            return window.fyx.openCard();
        case 'getvoice': {
            state.voiceDl = 0;
            await render();
            const got = await window.fyx.getVoice();
            state.voiceDl = null;
            state.data = await window.fyx.today();
            if (!got.ok) {
                // Cancelled is the person's own choice, said calmly; only a failure is a warning.
                return say(got.text, !got.cancelled);
            }
            await render();
            return speak(greetWords());
        }
        case 'voicecancel':
            await window.fyx.cancelVoice();
            return undefined;
        case 'openlink':
            return window.fyx.openLink(el.dataset.v);
        case 'report': {
            // The card opens with exactly what was asked and answered; nothing is sent from here.
            const turn = el.dataset.t === 'thread' ? (state.thread || []).find((t) => t.at === Number(el.dataset.at)) : null;
            const question = turn ? turn.said : state.answer?.asked;
            const answer = turn ? turn.reply : state.answer?.reply;
            if (question && answer) {
                window.fyx.openReport(question, answer);
            }
            return undefined;
        }
        case 'rreason':
            state.report = { ...state.report, reason: el.dataset.v, note: document.getElementById('r-note')?.value ?? state.report?.note ?? '', problem: '' };
            return render();
        case 'rsend': {
            const note = document.getElementById('r-note')?.value ?? state.report?.note ?? '';
            state.report = { ...state.report, note, sending: true, problem: '' };
            await render();
            const sent = await window.fyx.sendReport(state.report.reason, note);
            state.report = sent.ok ? { ...state.report, sending: false, sent: sent.text } : { ...state.report, sending: false, problem: sent.text };
            return render();
        }
        case 'rcancel':
        case 'rdone':
            state.report = null;
            return window.fyx.hide();
        case 'voice': {
            const speaker = state.settings?.speaker || 'kokoro';
            await window.fyx.saveVoice(speaker === 'groq' ? { groqVoice: el.dataset.v } : speaker === 'gemini' ? { geminiVoice: el.dataset.v } : { id: el.dataset.v });
            await render();
            return speak(greetWords());
        }
        case 'voicetry':
            return speak(greetWords());
        case 'wsize':
            await window.fyx.widgetAction('size', el.dataset.v);
            state.layout = el.dataset.v === 'auto' ? { ...state.layout, auto: true } : { ...state.layout, size: el.dataset.v, auto: false };
            return render();
        case 'wfold':
            await window.fyx.widgetAction('fold', el.dataset.v);
            state.data.widgetFolds = el.dataset.v !== 'off';
            return render();
        case 'eventsay': {
            // It's mine / Not for me, from the island.
            const out = await window.fyx.eventSay(el.dataset.uid, el.dataset.at, el.dataset.v);
            if (out?.text) {
                state.toast = { text: out.text };
            }
            state.data = await window.fyx.today();
            return render();
        }
        case 'wminstyle':
            await window.fyx.widgetAction('minstyle', el.dataset.v);
            state.data.widgetMinStyle = el.dataset.v === 'pill' ? 'pill' : 'island';
            return render();
        case 'wcorners':
            state.data.corners = el.dataset.v;
            applyTheme(IS_WIDGET ? state.data.widgetTheme : state.data.theme);
            await window.fyx.saveLook({ corners: el.dataset.v });
            return render();
        case 'wlook':
        case 'waccent':
            // Auto, light or dark shows at once, with the menu left open to try another. It is saved behind the scenes.
            if (el.dataset.act === 'wlook') {
                state.data.appearance = el.dataset.v;
            } else {
                state.data.accent = el.dataset.v;
            }
            applyTheme(state.data.widgetTheme);
            await render();
            await window.fyx.widgetAction(el.dataset.act === 'wlook' ? 'look' : 'accent', el.dataset.v);
            return undefined;
        case 'quit':
            return window.fyx.quit();
        case 'wmin':
            return window.fyx.widgetAction('min');
        case 'wrestore':
            return window.fyx.widgetAction('restore');
        case 'whour':
            window.fyx.hide();
            return window.fyx.widgetAction('hour');
        case 'wclose':
            window.fyx.hide();
            return window.fyx.widgetAction('close');
        case 'wmenu':
            return window.fyx.widgetMenu();
        case 'wsettings':
            return window.fyx.openCard('settings');
        case 'agent':
            return agentAct(el.dataset.a, el.dataset.v);
        case 'job': {
            // Fyx's jobs: Review a reply, Open what was got ready, Undo a to-do it added. Then the card shows what is left.
            const out = await window.fyx.job(el.dataset.a, el.dataset.v);
            if (out?.text) {
                state.toast = { text: out.text, at: Date.now() };
            }
            state.data = await window.fyx.today();
            return render();
        }
        case 'face':
            await window.fyx.saveLook({ face: el.dataset.v });
            state.data = await window.fyx.today();
            return render();
        case 'wop':
            await window.fyx.saveLook({ widgetOpacity: Number(el.dataset.v) });
            return render();
        case 'floatlook':
            await window.fyx.floatSet({ [el.dataset.k]: el.dataset.v });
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
            if (state.mode === 'wmenu') {
                return window.fyx.widgetAction('breathe');
            }
            return startBreather();
        case 'breatheend':
            return endBreather(false);
        case 'breatheskip':
            state.breakOffer = false;
            state.caption = null;
            return render();
        case 'clearanswer':
            state.answer = null;
            state.caption = null;
            state.toast = null;
            state.breakOffer = false;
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
            return says ? speak(greetWords()) : say('Fyx couldn’t guess it: type how it sounds, like shih-VAWN.', true);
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
        case 'focus': {
            const length = Number(el.dataset.min) * 60_000 || (IS_WIDGET ? focusMinutes() * 60_000 : FOCUS_MS);
            state.focus = { id: el.dataset.id, endsAt: Date.now() + length, total: length, paused: false };
            return render();
        }
        case 'focuslen': {
            const at = FOCUS_CHOICES.indexOf(focusMinutes());
            try {
                localStorage.setItem('fyx-focus', String(FOCUS_CHOICES[(at + 1) % FOCUS_CHOICES.length]));
            } catch {
                // It simply stays at 25 minutes.
            }
            return render();
        }
        case 'vscode':
            return window.fyx.agentAct('open', agentNow(d).key);
        case 'addtodo':
            return openAsk({ todo: true });
        case 'askopen':
            return openAsk();
        case 'threadall':
            state.threadAll = true;
            return render();
        case 'threadclear':
            await window.fyx.chatClear();
            state.thread = [];
            state.threadAll = false;
            return render();
        case 'wlock':
            await window.fyx.widgetAction('lock');
            state.layout = { ...state.layout, locked: !state.layout?.locked };
            return render();
        case 'wfree':
            await window.fyx.widgetAction('freespot');
            return render();
        case 'newtask':
            return openAsk({ agent: true });
        case 'notoagent':
            state.toAgent = false;
            if (d.target === 'vscode') {
                d.target = 'desktop';
                await window.fyx.saveTarget('desktop');
            }
            await render();
            if (IS_WIDGET) {
                window.fyx.widgetKeyboard(true);
            }
            return document.getElementById('ask')?.focus({ preventScroll: true });
        case 'send':
            return submit(false);
        case 'floatset':
            await window.fyx.floatSet({ float: el.dataset.v === 'on' });
            state.data = await window.fyx.today();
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
            for (const id of (el.dataset.also || '').split(',').filter(Boolean)) {
                await window.fyx.removeTodo(id);
            }
            return refresh();
        case 'lateopen':
            state.lateOpen = !state.lateOpen;
            return render();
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
            // The box may not be on this view (a minimised widget): then the chip is asked straight away rather than filled in.
            if (chip.fill && input) {
                input.value = chip.fill;
                return input.focus();
            }
            return ask(chip.text || chip.fill, false);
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
        return undefined;
    }
    window.fyx.hide();
});

// Typing glows: the box's edge runs faster while keys are pressed.
let typingTimer;
content.addEventListener('input', (e) => {
    if (e.target.id === 't-wop') {
        document.getElementById('o-wop').textContent = `${e.target.value}%`;
        void window.fyx.saveLook({ widgetOpacity: Number(e.target.value) });
        return;
    }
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

// ---- Passive typing (0.8.41): keys reach the bar's box from main (lib/passive.js) while your app keeps the focus ----
// The box is the same #ask, sent by the same submit(); main never focuses the window, so the box draws no cursor of its
// own and this one is drawn instead. passiveBox is { text, caret, all, undo } while it is on, null otherwise.
let passiveBox = null;
let passiveRuler;

/** The box, with passiveBox caught up with anything that changed its text another way (voice, Send, a new answer). */
function passiveInput() {
    const input = document.getElementById('ask');
    if (passiveBox && input && input.value !== passiveBox.text) {
        passiveBox = { text: input.value, caret: input.value.length, all: false, undo: passiveBox.undo || [] };
    }
    return input;
}

/** How wide a piece of the box's text is drawn, in its own font. */
function passiveWidth(input, text) {
    passiveRuler ||= document.createElement('canvas').getContext('2d');
    const cs = getComputedStyle(input);
    passiveRuler.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    return passiveRuler.measureText(text).width;
}

/** The cursor (and the highlight when everything is selected) where passiveBox says, the text scrolled to show it. */
function drawPassiveCaret() {
    const input = document.getElementById('ask');
    const pill = input?.closest('.spill');
    if (!passiveBox || !pill || state.mode !== 'bar') {
        document.querySelectorAll('.pcaret, .psel').forEach((el) => el.remove());
        return;
    }
    passiveInput();
    let caret = pill.querySelector('.pcaret');
    let sel = pill.querySelector('.psel');
    if (!caret) {
        caret = Object.assign(document.createElement('span'), { className: 'pcaret' });
        sel = Object.assign(document.createElement('span'), { className: 'psel' });
        caret.setAttribute('aria-hidden', 'true');
        sel.setAttribute('aria-hidden', 'true');
        pill.append(sel, caret);
    }
    const pad = parseFloat(getComputedStyle(input).paddingLeft) || 0;
    const room = input.clientWidth - pad;
    const at = passiveWidth(input, passiveBox.text.slice(0, passiveBox.caret));
    if (at - input.scrollLeft > room - 2) {
        input.scrollLeft = at - room + 2;
    } else if (at < input.scrollLeft) {
        input.scrollLeft = at;
    }
    const start = input.offsetLeft + pad - input.scrollLeft;
    caret.style.left = `${Math.round(start + at)}px`;
    // Shown solid right after a key, then blinking, as a real cursor does.
    caret.classList.remove('blink');
    void caret.offsetWidth;
    caret.classList.add('blink');
    sel.hidden = !passiveBox.all;
    if (passiveBox.all) {
        sel.style.left = `${Math.round(Math.max(start, input.offsetLeft))}px`;
        sel.style.width = `${Math.round(Math.min(passiveWidth(input, passiveBox.text), room))}px`;
    }
}

/** Where in the text a click at clientX falls: the nearest gap between two characters. */
function passiveCaretAt(input, clientX) {
    const pad = parseFloat(getComputedStyle(input).paddingLeft) || 0;
    const x = clientX - input.getBoundingClientRect().left - pad + input.scrollLeft;
    const text = passiveBox.text;
    let best = 0;
    let gap = Math.abs(x);
    for (let i = 1; i <= text.length; i++) {
        const d = Math.abs(passiveWidth(input, text.slice(0, i)) - x);
        if (d > gap) {
            break;
        }
        best = i;
        gap = d;
    }
    // Never between an emoji's two halves.
    return charBack(text, charForward(text, best));
}

window.fyx.onPassive(({ on, why }) => {
    if (IS_WIDGET) {
        return;
    }
    const input = document.getElementById('ask');
    passiveBox = on ? { text: input?.value || '', caret: (input?.value || '').length, all: false, undo: [] } : null;
    // Where the hook cannot be used (an input method composing the text, or it failed), a click into the box takes the
    // keyboard the old way, as the "Click to type" hint says.
    if (!on && why) {
        state.canType = true;
    }
    if (input) {
        input.placeholder = boxPlaceholder();
        input.setAttribute('aria-label', input.placeholder);
    }
    drawPassiveCaret();
});

window.fyx.onPassiveKey(async (edit) => {
    const input = passiveInput();
    if (!passiveBox || !input) {
        return;
    }
    const next = applyEdit(passiveBox, edit);
    const { effect, copied } = next;
    passiveBox = { text: next.text, caret: next.caret, all: !!next.all, undo: next.undo || passiveBox.undo };
    if (input.value !== passiveBox.text) {
        input.value = passiveBox.text;
        // The box's own listeners: typing glows, and a reply being listened for stops.
        input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    drawPassiveCaret();
    if (effect === 'copy' || effect === 'cut') {
        if (copied) {
            window.fyx.passiveCopy(copied);
        }
    } else if (effect === 'submit' || effect === 'submitCtrl') {
        await submit(effect === 'submitCtrl');
        passiveInput();
        drawPassiveCaret();
    }
});

// The press's own default (focusing the field) is not wanted either.
content.addEventListener('mousedown', (e) => {
    if (!IS_WIDGET && passiveBox && e.target.id === 'ask') {
        e.preventDefault();
    }
});

// A double click in the box selects all of it (a pointer press carries no click count; this event does).
content.addEventListener('dblclick', (e) => {
    if (!IS_WIDGET && passiveBox && e.target.id === 'ask') {
        e.preventDefault();
        passiveInput();
        passiveBox = { ...passiveBox, caret: passiveBox.text.length, all: passiveBox.text.length > 0 };
        drawPassiveCaret();
    }
});

let widgetPress = null;
content.addEventListener('pointerdown', (e) => {
    // Typing passively: a click in the box only moves the cursor (a double click selects it all). It never takes the
    // keyboard, so the app in front keeps the focus.
    if (!IS_WIDGET && passiveBox && e.target.id === 'ask') {
        e.preventDefault();
        const input = passiveInput();
        passiveBox = { ...passiveBox, caret: passiveCaretAt(input, e.clientX), all: false };
        drawPassiveCaret();
        return;
    }
    // Opened without the focus (the box, or a card Fyx raised): pressing into a field is you asking to type, and only then
    // does it take the keyboard. Opening alone never does, so your app is never blurred just by the box appearing. The box
    // only allows this when the "Let me type in the bar" setting is on (state.canType); otherwise it stays voice-and-click.
    if (!IS_WIDGET && state.noFocus && (state.mode !== 'bar' || state.canType) && e.target.closest('input, textarea, select')) {
        state.noFocus = false;
        window.fyx.cardKeyboard();
        setTimeout(() => e.target.focus?.(), 40);
        return;
    }
    // Pressing into the box is asking to type: only then does the widget take the keyboard.
    if (IS_WIDGET && e.target.closest('#ask')) {
        window.fyx.widgetKeyboard(true);
        setTimeout(() => document.getElementById('ask')?.focus({ preventScroll: true }), 30);
        return;
    }
    if (!IS_WIDGET || e.button !== 0 || state.layout?.locked || !e.target.closest('[data-drag]') || e.target.closest('button, input')) {
        return;
    }
    widgetPress = { x: e.screenX, y: e.screenY, moved: false };
});
window.addEventListener('pointermove', (e) => {
    if (widgetPress && !widgetPress.moved && Math.hypot(e.screenX - widgetPress.x, e.screenY - widgetPress.y) > 4) {
        widgetPress.moved = true;
        document.body.classList.add('moving');
        window.fyx.widgetDrag('start');
    }
});
window.addEventListener('pointerup', () => {
    if (widgetPress?.moved) {
        document.body.classList.remove('moving');
        window.fyx.widgetDrag('end');
    }
    widgetPress = null;
});

// Settings switches act at once.
content.addEventListener('change', async (e) => {
    if (e.target.id === 't-noticeapp') {
        await window.fyx.saveLook({ noticeApp: e.target.checked });
        return;
    }
    if (e.target.id === 't-formwatch') {
        await window.fyx.saveLook({ formWatch: e.target.checked });
        return;
    }
    if (e.target.id === 't-boxtyping') {
        await window.fyx.saveLook({ boxTyping: e.target.checked });
        return;
    }
    if (e.target.id === 't-barready') {
        await window.fyx.saveLook({ barReady: e.target.checked });
        return;
    }
    if (e.target.id === 't-capture') {
        await window.fyx.saveLook({ captureHide: e.target.checked });
        // The status line says what Windows now holds, read again.
        state.settings = null;
        await render();
        return;
    }
    if (e.target.id === 't-updauto') {
        await window.fyx.update(e.target.checked ? 'auto-on' : 'auto-off');
        return;
    }
    if (['t-widget', 't-talk', 't-open', 't-login'].includes(e.target.id)) {
        void saveSwitches();
    }
    if (e.target.id === 'groq' && e.target.value.trim()) {
        const saved = await window.fyx.saveVoiceKey(e.target.value.trim());
        if (!saved.ok) {
            return say(saved.error, true);
        }
        state.data = await window.fyx.today();
        return say('Saved. Your key is kept encrypted.');
    }
    if (e.target.id === 't-accent') {
        state.data.accent = e.target.value;
        applyTheme(state.data.widgetTheme);
        await render();
        return window.fyx.widgetAction('accent', e.target.value);
    }
    if (e.target.id === 't-float') {
        await window.fyx.floatSet({ float: e.target.checked });
        return render();
    }
    if (e.target.id === 't-islandname') {
        await window.fyx.floatSet({ islandName: e.target.value });
    }
    if (e.target.id === 't-wcity') {
        await window.fyx.floatSet({ weatherCity: e.target.value });
    }
    if (e.target.id === 't-myname') {
        await window.fyx.saveLook({ myName: e.target.value });
        state.data = await window.fyx.today();
        return say('Saved. Fyx will learn how to say it.');
    }
    if (e.target.id === 't-name') {
        const saved = await window.fyx.saveName(e.target.value);
        if (saved.ok && saved.says !== e.target.value.trim()) {
            say('Use letters and hyphens, like shih-VAWN.', true);
        } else if (saved.ok) {
            void speak(greetWords());
        }
    }
});

window.fyx.onVoiceProgress((p) => {
    const was = typeof state.voiceDl === 'number' && state.voiceDl >= 0;
    state.voiceDl = p >= 0 ? p : null;
    // Started or ended: its line appears or goes. Under way: only the words change, so nothing else is redrawn.
    if (!was || p < 0) {
        void render();
        return;
    }
    const mb = state.data?.voiceMb || state.settings?.voiceMb || 156;
    content.querySelectorAll('[data-voicepct]').forEach((el) => {
        el.textContent = `${el.closest('.vdl') ? 'Getting the laptop voice' : 'Getting the voice'}: ${p}% of ${mb} MB`;
    });
});

// Shown by itself, it leaves after a minute unless the person reaches for it.
const stay = () => clearTimeout(idleTimer);
document.addEventListener('pointerenter', stay, true);
document.addEventListener('keydown', stay, true);

window.fyx.onBlur(() => {
    // The bar, and the panels opened from it (Settings, the mail box, Today), go when you go back to your app. A mail being
    // written stays, so nothing typed is lost.
    const panel = ['settings', 'mail', 'today', 'report'].includes(state.mode) && !(state.mode === 'mail' && state.mail?.view === 'draft');
    if (!IS_WIDGET && (state.mode === 'bar' || panel) && !live() && !state.voice) {
        window.fyx.hide();
    }
});

function setLayout(layout) {
    state.layout = layout || state.layout || { size: 'm', corner: 'top' };
    document.body.dataset.size = state.layout.size;
}

window.fyx.onSummon(({ listen: hear, focus, greet }) => {
    mood('awake');
    if (greet) {
        setTimeout(() => void speak(greet), 600);
    }
    if (state.layout?.size !== 's' && (hear || focus)) {
        void openAsk({ hear: hear && !live() });
    } else if (hear && !live()) {
        void listen();
    } else if (focus) {
        document.getElementById('ask')?.focus({ preventScroll: true });
    }
});

// In an app it folds down where it is, and opens again from there on the home screen.
if (IS_WIDGET) {
    document.body.classList.add('iswidget');
    window.addEventListener('resize', () => fitCards());
    setInterval(() => {
        if (document.body.classList.contains('away') && !isAsleep()) {
            document.querySelectorAll('#awaypill [data-clock]').forEach((el) => (el.textContent = clockLine()));
        }
    }, 15000);
}
window.fyx.onAway(({ on }) => {
    if (on) {
        pillOpen(state.data);
        clearTimeout(helloTimer);
    } else {
        clearTimeout(pill.timer);
        state.hello = null;
        patchWidget();
    }
    document.body.classList.toggle('away', on);
    if (on) {
        pillPlan();
    }
});

// Opening the box takes no focus (your app keeps it). Clicking away from it, or Escape, closes it. It takes the keyboard
// only when you click into its field to type; pressing the mic to talk never does.

// The popup is up in the same corner: the widget fades out of the way until it closes.
window.fyx.onFade((on) => document.body.classList.toggle('faded', !!on));

// Changing size: what is on the card fades while the card itself grows or shrinks.
window.fyx.onMorph((on) => document.body.classList.toggle('morphing', !!on));
window.fyx.onEditWidgets(() => {
    state.editing = true;
    void render();
});
// Going away, and coming back: the card leaves and arrives, rather than blinking.
window.fyx.onLeave(() => {
    // Gone means gone: nothing goes on listening, or answers, behind it.
    if (state.mode === 'bar' || !IS_WIDGET) {
        if (live()) {
            stoppedByHand = true;
            recorder.stop();
        } else if (state.voice?.step === 'thinking') {
            askTurn++;
            state.voice = null;
            mood('');
        }
    }
    const card = document.getElementById('card');
    card.classList.remove('arrive');
    card.classList.add('leaving');
});
window.fyx.onArrive(() => {
    const card = document.getElementById('card');
    card.classList.remove('leaving', 'arrive');
    void card.offsetWidth;
    card.classList.add('arrive');
});
window.fyx.onUpdate((update) => {
    state.update = update;
    if (state.mode === 'settings') {
        void render();
    }
});
window.fyx.onBreathe(() => void startBreather());

window.fyx.onAgent((agent) => {
    if (state.mode !== 'agent') {
        return;
    }
    state.agent = agent;
    void render();
});

// What the agent is on, every couple of seconds: only the tiles that show it are drawn again.
window.fyx.onAgentNow((now) => {
    if (state.data) {
        state.data.agentNow = now;
        if (IS_WIDGET && !patchWidget()) {
            void render();
        }
    }
});

window.fyx.onWidgetLayout((layout) => {
    setLayout(layout);
    void render();
});

window.fyx.onOpen(({ mode, auto, listen: hear, woke, data, shortcut, demo, shot, toast: note, greet, layout, agent, newTask, mail, addTodo, say: sayNow, thread, noFocus, canType, report }) => {
    // "Report this answer": a fresh form for the answer it was opened with.
    if (mode === 'report') {
        state.report = { question: report?.question || '', answer: report?.answer || '', reason: '', note: '' };
    }
    document.getElementById('card').classList.remove('leaving');
    document.body.dataset.mode = mode;
    // Settings opens on its first page; the menu bar's screen only when asked for (demo.mbScreen, below).
    state.mbScreen = false;
    state.ccPage = undefined;
    // Fyx beside VS Code: Material, dark or light with Windows, arriving out of its button in 3D.
    document.documentElement.toggleAttribute('data-companion', !!agent?.companion);
    state.agent = agent || null;
    state.toAgent = !!newTask;
    // A greeting is shown as it is said, not before.
    state.caption = null;
    // A "Yes / No" still waiting is not lost by looking at the form and calling Fyx again.
    const waiting = (state.answer?.confirm || state.answer?.choices) && Date.now() - (state.answer.at || 0) < 3 * 60 * 1000 ? state.answer : null;
    // demo: a state to draw for a snapshot (an answer, the voice strip, the voice check).
    state = { ...state, mode, auto, data, shortcut, toast: note ? { text: note, warn: true } : null, answer: waiting, barToday: false, ...(demo || {}) };
    if (IS_WIDGET) {
        setLayout(layout);
    } else if (mode === 'wmenu') {
        state.layout = layout;
    }
    if (mode === 'mail') {
        state.mail = mail || { view: 'list' };
        if (state.mail.view === 'list') {
            void loadMail();
        } else if (state.mail.view === 'opening') {
            void openMailNow(state.mail.uid);
        }
    }
    if (shot) {
        // A new picture: what to do with it and where start fresh.
        state.shot = shot;
        state.shotAsk = null;
        state.shotFolder = undefined;
    }
    applyTheme(IS_WIDGET ? data?.widgetTheme : data?.theme);
    // The widget just being there is no reason to move: it wakes when it is called.
    mood(document.body.classList.contains('snap') || mode === 'agent' ? state.mood || '' : IS_WIDGET || mode === 'wmenu' ? '' : 'awake');
    document.body.classList.toggle('inmenu', mode === 'wmenu');
    document.body.classList.toggle('issiri', mode === 'bar');
    state.noFocus = !!noFocus;
    state.canType = !!canType;
    state.addingTodo = !!addTodo;
    state.thread = thread || [];
    state.threadAll = false;
    if (greet) {
        setTimeout(() => void speak(greet), 700);
    }
    clearTimeout(idleTimer);
    if (auto) {
        idleTimer = setTimeout(() => window.fyx.hide(), 60000);
    }
    // Opened by "Hey Fyx": start listening for the request at once.
    void render().then(() => {
        if (sayNow) {
            return ask(sayNow, false);
        }
        return hear && !live() && listen({ woke: !!woke });
    });
});

// The widget's island opens to the full widget when the pointer rests on it about half a second (the owner, 23 Nov:
// "when hovered it should open to normal"); passing over it does nothing.
let islandHover = 0;
document.addEventListener('pointerover', (e) => {
    if (!IS_WIDGET || state.layout?.size !== 'island' || !e.target.closest?.('.island')) {
        return;
    }
    clearTimeout(islandHover);
    islandHover = setTimeout(() => void window.fyx.widgetAction('restore'), 450);
});
document.addEventListener('pointerout', (e) => {
    if (e.target.closest?.('.island') && !e.relatedTarget?.closest?.('.island')) {
        clearTimeout(islandHover);
    }
});
