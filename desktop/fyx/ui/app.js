'use strict';

/* The card: today's work and to-dos, a bar to tell Fyx something, its settings, and the "Hey Fyx" check. Everything
   it shows is escaped: task names come from what the person typed or said. */

const content = document.getElementById('content');
if (new URLSearchParams(location.search).get('snapshot')) {
    document.body.classList.add('snap');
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
};
const live = () => recorder && recorder.state === 'recording';
const time = (at) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function header() {
    return `<div class="top">
        <span class="mark" aria-hidden="true"><b></b></span><span class="brand">Fyx</span>
        <span class="date">${esc(state.data?.date)}</span><span class="spacer"></span>
        <button class="icon" data-act="settings" title="Settings" aria-label="Settings">${ICONS.gear}</button>
        <button class="icon" data-act="close" title="Close (Esc)" aria-label="Close">${ICONS.close}</button>
    </div>`;
}

function askBox(placeholder) {
    const on = live();
    return `<div class="ask"><input id="ask" type="text" placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false" aria-label="${esc(placeholder)}">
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
        ? `<ul class="did">${a.results.map((r) => `<li class="${r.ok ? 'ok' : 'no'}"><span class="tick">${r.ok ? ICONS.check : ICONS.alert}</span>${esc(r.text)}</li>`).join('')}</ul>`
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

function todayView(d) {
    const pick = d.pickUp
        ? `<div class="label">Pick up where you left off</div>
           <div class="pick rise"><div class="what">${esc(d.pickUp.prompt)}</div><div class="row-end">
             <span class="meta">${esc(d.pickUp.project)} · ${esc(d.pickUp.when)}</span>
             <button class="btn primary" data-act="continue">Continue</button></div></div>`
        : '';
    const finished = d.finished.length
        ? `<div class="label">Done since yesterday</div><div class="list">${d.finished
              .map((t, i) => `<div class="item rise" data-delay="${60 + i * 35}"><span class="tick">${ICONS.check}</span><span class="text" title="${esc(t.prompt)}">${esc(t.prompt)}</span><span class="sub">${esc(t.project)}</span></div>`)
              .join('')}</div>`
        : '';
    const projects = d.projects.length
        ? `<div class="label">Projects</div><div class="list">${d.projects
              .map((p, i) => `<div class="item proj rise" data-delay="${120 + i * 35}"><span class="dot ${p.changes ? 'dirty' : ''}"></span>
                 <span class="stack"><span class="name">${esc(p.name)}</span> <span class="sub">${esc([p.branch, p.note].filter(Boolean).join(' · '))}</span></span>
                 <button class="mini" data-act="open" data-i="${i}">Open</button></div>`)
              .join('')}</div>`
        : '';
    const todos = `<div class="label">To do ${d.counts.open ? `<span class="count">${d.counts.open} open</span>` : ''}</div>
        <div class="list">${
            d.todos.length
                ? d.todos
                      .map((t, i) => `<div class="item todo rise ${t.done ? 'done' : ''}" data-delay="${180 + i * 35}">
                   <button class="check" data-act="toggle" data-id="${esc(t.id)}" aria-label="${t.done ? 'Mark not done' : 'Mark done'}"></button>
                   <span class="text" title="${esc(t.text)}">${esc(t.text)}</span>${t.dueAt && !t.done ? `<span class="sub due">${esc(time(t.dueAt))}</span>` : ''}
                   <span class="acts">${t.done ? '' : `<button class="mini" data-act="doit" data-id="${esc(t.id)}" title="Ask FreeAgentCoder to do it">Do it</button>`}<button class="mini" data-act="remove" data-id="${esc(t.id)}" aria-label="Remove">×</button></span></div>`)
                      .join('')
                : '<div class="empty">Nothing yet. Tell me what you want to get done today.</div>'
        }</div>`;
    return `${header()}<h1>${esc(d.greeting)}</h1><p class="summary">${esc(d.summary)}</p>${reconnectNote(d)}${pick}${finished}${projects}${todos}
        ${askBox('Anything to add, open or ask?')}${voiceStrip()}${answerBlock()}
        <div class="hint"><span><kbd>Enter</kbd> Fyx does it · <kbd>Ctrl+Enter</kbd> straight to VS Code</span>${state.shortcut ? `<span><kbd>${esc(state.shortcut)}</kbd></span>` : ''}</div>${toast()}`;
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
        <div class="hint"><span><kbd>Enter</kbd> to do it · <kbd>Esc</kbd> to close</span><button class="mini" data-act="today">Today's card</button></div>${toast()}`;
}

function wakeLine(s) {
    if (s.wakeState === 'listening') {
        return `Listening now, on this computer only.${s.wakeThreshold ? ` Set to your voice (${Math.round(s.wakeThreshold * 100)}%).` : ''}`;
    }
    if (s.wakeState === 'starting') {
        return 'Starting…';
    }
    if (s.wakeState === 'off' || s.wakeState === 'stopped') {
        return "Uses Windows' own speech recognizer: nothing leaves this computer until you say it.";
    }
    return `Can't listen: ${s.wakeState}`;
}

function settingsView(s) {
    return `${header()}<h1>Settings</h1>
        <label class="toggle"><span>Show when I open the laptop</span><input type="checkbox" id="t-open" ${s.showOnOpen ? 'checked' : ''}></label>
        <label class="toggle"><span>Start with my computer</span><input type="checkbox" id="t-login" ${s.startAtLogin ? 'checked' : ''}></label>
        ${
            s.windows
                ? `<label class="toggle"><span>Listen for “Hey Fyx”<small class="state">${esc(wakeLine(s))}</small></span><input type="checkbox" id="t-wake" ${s.wakeWord ? 'checked' : ''}></label>
                   ${s.wakeWord ? '<div class="right left"><button class="mini" data-act="waketest">Check it with my voice</button></div>' : ''}`
                : ''
        }
        <div class="field"><span>Voice and smarts: a free Groq key ${s.voice ? '<span class="count">· set</span>' : ''}</span>
          <input type="password" id="groq" placeholder="${s.voice ? 'Saved. Paste a new one to replace it' : 'gsk_…'}" autocomplete="off">
          <small>Turns speech into text (Whisper) and understands what you ask (an open gpt-oss model), on Groq's free tier. Kept encrypted on this computer. Get one at console.groq.com/keys.</small></div>
        <div class="right"><button class="btn ghost" data-act="back">Back</button><button class="btn primary" data-act="save">Save</button></div>${toast()}`;
}

/** The "Hey Fyx" check: the microphone's sound, each try and how sure it was, then the bar set to this voice. */
function wakeView() {
    const w = state.wake;
    const level = Math.min(100, Math.round((w.level / 60) * 100));
    const tries = w.tries
        .map((t) => `<li class="${t.ok ? 'ok' : 'near'}"><span class="tick">${t.ok ? ICONS.check : ICONS.alert}</span>${t.ok ? 'Heard it' : 'Almost'} · “${esc(t.text)}” · ${Math.round(t.confidence * 100)}%</li>`)
        .join('');
    const step = w.done
        ? `<p class="reply">Done. Fyx knows your voice now: say “Hey Fyx” any time, then what you need.</p>`
        : w.error
          ? `<p class="reply warn-text">${esc(w.error)}</p>`
          : !w.ready
            ? '<p class="summary">Starting the listener…</p>'
            : `<p class="summary">Say <b>“Hey Fyx”</b> ${3 - w.tries.length} more time${3 - w.tries.length === 1 ? '' : 's'}, like you'd say “Hey Siri”, with a short pause after each.</p>`;
    const sound = w.ready && !w.done ? `<div class="level"><span>Microphone</span><span class="bar"><i data-width="${level}"></i></span><span class="sub">${w.level > 6 ? 'I can hear you' : 'Waiting for sound…'}</span></div>` : '';
    const stuck = w.ready && !w.done && w.since && Date.now() - w.since > 20000 && !w.tries.length ? `<p class="said">${w.everHeard ? 'I hear sound but not the phrase. Try “Hey Fix”, a little slower and closer.' : "No sound reaches me. Check Windows Settings → Privacy & security → Microphone, and which microphone is the default."}</p>` : '';
    return `${header()}<h1>Let's check “Hey Fyx”</h1>${step}${sound}${tries ? `<ul class="did">${tries}</ul>` : ''}${stuck}
        <div class="right">${w.done ? '<button class="btn primary" data-act="wakedone">Finish</button>' : '<button class="btn ghost" data-act="wakeskip">Skip</button>'}</div>`;
}

async function render() {
    const d = state.data;
    if (!d) {
        return;
    }
    if (state.mode === 'settings') {
        content.innerHTML = settingsView(await window.fyx.settings());
    } else if (state.mode === 'waketest') {
        content.innerHTML = wakeView();
    } else {
        content.innerHTML = state.mode === 'bar' ? barView(d) : todayView(d);
    }
    // The page's security policy refuses inline style attributes, so sizes and delays are set here.
    content.querySelectorAll('[data-delay]').forEach((el) => (el.style.animationDelay = `${el.dataset.delay}ms`));
    content.querySelectorAll('[data-width]').forEach((el) => (el.style.width = `${el.dataset.width}%`));
    const ask = document.getElementById('ask');
    if (ask && (state.mode === 'bar' || !state.auto)) {
        // Without preventScroll, focusing the box scrolls the card before the window has grown to fit it.
        ask.focus({ preventScroll: true });
    }
    requestAnimationFrame(() => {
        // The card's whole height (its content may be scrolling inside a window still too short), plus the
        // room for its shadow and border; the window grows to it, up to the screen's height.
        window.fyx.resize(content.scrollHeight + 30);
        window.scrollTo(0, 0);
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
    await render();
    const out = await window.fyx.ask(text, { spoken, fallback: state.mode === 'today' ? 'todo' : 'vscode' });
    state.voice = null;
    state.answer = { said: spoken ? text : '', reply: out.reply, results: out.results, smart: out.smart };
    if (out.refresh) {
        state.data = await window.fyx.today();
    }
    await render();
    // Something opened elsewhere: leave the answer up long enough to read, then get out of the way.
    if (out.close) {
        setTimeout(() => window.fyx.hide(), 2600);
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
        state.voice = { step: 'thinking', text: 'Stopped listening. Writing it down…' };
        await render();
        const bytes = new Uint8Array(await new Blob(chunks, { type: 'audio/webm' }).arrayBuffer());
        const result = await window.fyx.transcribe(bytes);
        if (result.error || !result.text) {
            state.voice = null;
            state.answer = { results: [{ ok: false, text: result.error === 'no-key' ? 'Voice needs a free Groq key in Settings.' : result.error || "I couldn't make out any words. Try again a little closer to the microphone." }] };
            return render();
        }
        await ask(result.text, true);
    };
    recorder.start();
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
    state.wake = { ready: false, level: 0, tries: [], done: false, since: Date.now(), everHeard: false };
    const status = await window.fyx.wakeTest(true);
    if (status.wakeState === 'listening') {
        state.wake.ready = true;
    }
    await render();
    // Says when nothing seems to arrive.
    setTimeout(() => state.mode === 'waketest' && render(), 21000);
}

window.fyx.onWake((event) => {
    const w = state.wake;
    if (state.mode !== 'waketest' || !w || w.done) {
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
    } else if ((event.type === 'heard' || event.type === 'miss') && event.confidence >= 0.25) {
        w.tries.push({ ok: event.type === 'heard', confidence: event.confidence, text: event.text });
        if (w.tries.length >= 3) {
            w.done = true;
            void window.fyx.wakeCalibrate(w.tries.map((t) => t.confidence));
        }
    } else {
        return;
    }
    void render();
});

window.fyx.onToast((t) => say(t.text));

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
            const key = document.getElementById('groq').value.trim();
            const wakeOn = !!document.getElementById('t-wake')?.checked;
            await window.fyx.saveToggles({ showOnOpen: document.getElementById('t-open').checked, startAtLogin: document.getElementById('t-login').checked, wakeWord: wakeOn });
            if (key) {
                const saved = await window.fyx.saveVoiceKey(key);
                if (!saved.ok) {
                    return say(saved.error, true);
                }
            }
            state.data = await window.fyx.today();
            // Just switched on: check it with the person's own voice straight away.
            if (wakeOn && !before.wakeWord) {
                return startWakeCheck();
            }
            say('Saved');
            return setTimeout(() => state.mode === 'settings' && render(), 4000);
        }
        case 'waketest':
            return startWakeCheck();
        case 'wakeskip':
            await window.fyx.wakeTest(false);
            state.mode = 'settings';
            return render();
        case 'wakedone':
            state.mode = 'today';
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
        case 'toggle':
            await window.fyx.toggleTodo(el.dataset.id);
            return refresh();
        case 'remove':
            await window.fyx.removeTodo(el.dataset.id);
            return refresh();
        case 'doit': {
            const todo = d.todos.find((t) => t.id === el.dataset.id);
            const sent = await window.fyx.toVsCode(todo.text);
            state.answer = { results: [{ ok: sent.ok, text: sent.ok ? 'Sent to FreeAgentCoder in VS Code' : sent.text }] };
            return render();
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
document.addEventListener('keydown', (e) => e.key === 'Escape' && window.fyx.hide());

// Shown by itself, it leaves after a minute unless the person reaches for it.
const stay = () => clearTimeout(idleTimer);
document.addEventListener('pointerenter', stay, true);
document.addEventListener('keydown', stay, true);

window.fyx.onBlur(() => {
    if (state.mode === 'bar' && !live() && !state.voice) {
        window.fyx.hide();
    }
});

window.fyx.onOpen(({ mode, auto, listen: hear, data, shortcut, demo }) => {
    // demo: a state to draw for a snapshot (an answer, the voice strip, the voice check).
    state = { ...state, mode, auto, data, shortcut, toast: null, answer: null, ...(demo || {}) };
    clearTimeout(idleTimer);
    if (auto) {
        idleTimer = setTimeout(() => window.fyx.hide(), 60000);
    }
    // Opened by "Hey Fyx": start listening for the request at once.
    void render().then(() => hear && !live() && listen());
});
