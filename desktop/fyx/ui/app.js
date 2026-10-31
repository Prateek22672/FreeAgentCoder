'use strict';

/* The card: today's work and to-dos, a bar to tell Fyx something, and its settings. Everything it shows is escaped:
   task names come from what the person typed. */

const content = document.getElementById('content');
if (new URLSearchParams(location.search).get('snapshot')) {
    document.body.classList.add('snap');
}

let state = { mode: 'today', data: null, auto: false, shortcut: '', toast: null };
let idleTimer;
let recorder;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ICONS = {
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
    stop: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
};

function header() {
    return `<div class="top">
        <span class="mark" aria-hidden="true"><b></b></span><span class="brand">Fyx</span>
        <span class="date">${esc(state.data?.date)}</span><span class="spacer"></span>
        <button class="icon" data-act="settings" title="Settings" aria-label="Settings">${ICONS.gear}</button>
        <button class="icon" data-act="close" title="Close (Esc)" aria-label="Close">${ICONS.close}</button>
    </div>`;
}

function askBox(placeholder) {
    // Drawn from the recorder itself: the card redraws for every message, recording or not.
    const live = recorder && recorder.state === 'recording';
    return `<div class="ask"><input id="ask" type="text" placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false" aria-label="${esc(placeholder)}">
        <button class="mic ${live ? 'on' : ''}" id="mic" title="${live ? 'Stop' : 'Speak'}" aria-label="${live ? 'Stop' : 'Speak'}">${live ? ICONS.stop : ICONS.mic}</button></div>`;
}

function wakeLine(s) {
    if (s.wakeState === 'listening') {
        return 'Listening now, on this computer only.';
    }
    if (s.wakeState === 'starting') {
        return 'Starting…';
    }
    if (s.wakeState === 'off' || s.wakeState === 'stopped') {
        return "Uses Windows' own speech recognizer: nothing leaves this computer until you say it.";
    }
    return `Can't listen: ${s.wakeState}`;
}

function toast() {
    return state.toast ? `<div class="toast rise ${state.toast.warn ? 'warn' : ''}">${esc(state.toast.text)}</div>` : '';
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
              .map((t, i) => `<div class="item rise" style="animation-delay:${60 + i * 35}ms"><span class="tick">${ICONS.check}</span><span class="text" title="${esc(t.prompt)}">${esc(t.prompt)}</span><span class="sub">${esc(t.project)}</span></div>`)
              .join('')}</div>`
        : '';
    const projects = d.projects.length
        ? `<div class="label">Projects</div><div class="list">${d.projects
              .map((p, i) => `<div class="item proj rise" style="animation-delay:${120 + i * 35}ms"><span class="dot ${p.changes ? 'dirty' : ''}"></span>
                 <span class="stack"><span class="name">${esc(p.name)}</span> <span class="sub">${esc([p.branch, p.note].filter(Boolean).join(' · '))}</span></span>
                 <button class="mini" data-act="open" data-i="${i}">Open</button></div>`)
              .join('')}</div>`
        : '';
    const todos = `<div class="label">To do ${d.counts.open ? `<span class="count">${d.counts.open} open</span>` : ''}</div>
        <div class="list">${
            d.todos.length
                ? d.todos
                      .map((t, i) => `<div class="item todo rise ${t.done ? 'done' : ''}" style="animation-delay:${180 + i * 35}ms">
                   <button class="check" data-act="toggle" data-id="${esc(t.id)}" aria-label="${t.done ? 'Mark not done' : 'Mark done'}"></button>
                   <span class="text" title="${esc(t.text)}">${esc(t.text)}</span>
                   <span class="acts">${t.done ? '' : `<button class="mini" data-act="doit" data-id="${esc(t.id)}" title="Ask FreeAgentCoder to do it">Do it</button>`}<button class="mini" data-act="remove" data-id="${esc(t.id)}" aria-label="Remove">×</button></span></div>`)
                      .join('')
                : '<div class="empty">Nothing yet. Add what you want to get done today.</div>'
        }</div>`;
    return `${header()}<h1>${esc(d.greeting)}</h1><p class="summary">${esc(d.summary)}</p>${pick}${finished}${projects}${todos}
        ${askBox('Anything to add?')}
        <div class="hint"><span><kbd>Enter</kbd> add · <kbd>Ctrl+Enter</kbd> do it in VS Code</span>${state.shortcut ? `<span><kbd>${esc(state.shortcut)}</kbd></span>` : ''}</div>${toast()}`;
}

function barView(d) {
    const first = d.projects[0];
    const chips = [
        first && { label: `Run ${first.name}`, text: `run ${first.name}` },
        first && { label: `What changed in ${first.name}`, text: 'git status', folder: first.folder },
        { label: 'Add a to-do…', fill: 'Add a to-do: ' },
        { label: 'Search the web…', fill: 'Search ' },
    ].filter(Boolean);
    state.chips = chips;
    return `${header()}<h1>What should Fyx do?</h1><p class="summary">Type or speak. Small things happen here; work goes to FreeAgentCoder in VS Code.</p>
        ${askBox('Run packlight, add a to-do, search…')}
        <div class="chips">${chips.map((c, i) => `<button class="chip rise" style="animation-delay:${40 + i * 30}ms" data-act="chip" data-i="${i}">${esc(c.label)}</button>`).join('')}</div>
        <div class="hint"><span><kbd>Enter</kbd> to do it · <kbd>Esc</kbd> to close</span><button class="mini" data-act="today">Today's card</button></div>${toast()}`;
}

function settingsView(s) {
    return `${header()}<h1>Settings</h1>
        <label class="toggle"><span>Show when I open the laptop</span><input type="checkbox" id="t-open" ${s.showOnOpen ? 'checked' : ''}></label>
        <label class="toggle"><span>Start with my computer</span><input type="checkbox" id="t-login" ${s.startAtLogin ? 'checked' : ''}></label>
        ${s.windows ? `<label class="toggle"><span>Listen for “Hey Fyx”<small class="state">${esc(wakeLine(s))}</small></span><input type="checkbox" id="t-wake" ${s.wakeWord ? 'checked' : ''}></label>` : ''}
        <div class="field"><span>Voice: a free Groq key ${s.voice ? '<span class="count">· set</span>' : ''}</span>
          <input type="password" id="groq" placeholder="${s.voice ? 'Saved. Paste a new one to replace it' : 'gsk_…'}" autocomplete="off">
          <small>Speech becomes text with Groq's Whisper, about 2,000 recordings a day on the free tier. The key is kept encrypted on this computer. Without it, press Win+H to dictate.</small></div>
        <div class="right"><button class="btn ghost" data-act="back">Back</button><button class="btn primary" data-act="save">Save</button></div>${toast()}`;
}

async function render() {
    const d = state.data;
    if (!d) {
        return;
    }
    if (state.mode === 'settings') {
        content.innerHTML = settingsView(await window.fyx.settings());
    } else {
        content.innerHTML = state.mode === 'bar' ? barView(d) : todayView(d);
    }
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

async function submit(ctrl) {
    const input = document.getElementById('ask');
    const text = input?.value.trim();
    if (!text) {
        return;
    }
    if (state.mode === 'today' && !ctrl) {
        await window.fyx.addTodo(text);
        state.toast = null;
        return refresh();
    }
    if (state.mode === 'today') {
        await window.fyx.toVsCode(text);
        return say('Sent to FreeAgentCoder in VS Code');
    }
    return act(text, 'vscode');
}

/** Does what a line says; a line that is not a command becomes the fallback: a to-do, or work for FreeAgentCoder. */
async function act(text, fallback) {
    const result = await window.fyx.command(text, fallback);
    if (result.refresh) {
        state.data = await window.fyx.today();
    }
    say(result.done);
    if (result.close) {
        setTimeout(() => window.fyx.hide(), 1100);
    }
}

/**
 * Stops the recording once the person has spoken and then been quiet for a moment, so nothing needs a click: said
 * after "Hey Fyx", the whole request is hands-free. Silence from the start ends it after six seconds.
 */
function stopOnSilence(stream, stop) {
    const audio = new AudioContext();
    const analyser = audio.createAnalyser();
    analyser.fftSize = 1024;
    audio.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const started = performance.now();
    let heard = false;
    let quietSince = started;
    const tick = () => {
        if (!recorder || recorder.state !== 'recording') {
            void audio.close();
            return;
        }
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const v of samples) {
            sum += v * v;
        }
        const now = performance.now();
        if (Math.sqrt(sum / samples.length) > 0.02) {
            heard = true;
            quietSince = now;
        }
        if ((heard && now - quietSince > 1300) || (!heard && now - started > 6000)) {
            void audio.close();
            stop(heard);
            return;
        }
        setTimeout(tick, 60);
    };
    tick();
}

async function listen() {
    const mic = document.getElementById('mic');
    if (recorder && recorder.state === 'recording') {
        recorder.stop();
        return;
    }
    if (!state.data?.voice) {
        document.getElementById('ask')?.focus();
        return say('Voice needs a free Groq key: add one in Settings. Or press Win+H to dictate now.', true);
    }
    let stream;
    try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
        return say("Fyx can't use the microphone. In Windows Settings → Privacy → Microphone, let desktop apps use it.", true);
    }
    const chunks = [];
    let spoke = true;
    recorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const button = document.getElementById('mic');
        button?.classList.remove('on');
        if (button) {
            button.innerHTML = ICONS.mic;
        }
        if (!spoke) {
            return say("I didn't hear anything. Click the microphone and try again.", true);
        }
        say('Got it. Writing it down…');
        const bytes = new Uint8Array(await new Blob(chunks, { type: 'audio/webm' }).arrayBuffer());
        const result = await window.fyx.transcribe(bytes);
        if (result.error) {
            return say(result.error === 'no-key' ? 'Voice needs a free Groq key in Settings.' : result.error, true);
        }
        if (!result.text) {
            return say("I couldn't make out any words. Try again a little closer to the microphone.", true);
        }
        const input = document.getElementById('ask');
        if (input) {
            input.value = result.text;
        }
        // Said to the card, a line that is not a command is a to-do; said to the bar, it is work for FreeAgentCoder.
        await new Promise((r) => setTimeout(r, 450));
        await act(result.text, state.mode === 'today' ? 'todo' : 'vscode');
    };
    recorder.start();
    mic.classList.add('on');
    mic.innerHTML = ICONS.stop;
    say('Listening… just talk, it stops when you do.');
    stopOnSilence(stream, (heard) => {
        spoke = heard;
        if (recorder.state === 'recording') {
            recorder.stop();
        }
    });
    // A spoken request is short; stop by itself after 15 seconds whatever happens.
    setTimeout(() => recorder && recorder.state === 'recording' && recorder.stop(), 15000);
}

async function listen() {
    const mic = document.getElementById('mic');
    if (recorder && recorder.state === 'recording') {
        recorder.stop();
        return;
    }
    if (!state.data?.voice) {
        document.getElementById('ask')?.focus();
        return say('Voice needs a free Groq key: add one in Settings. Or press Win+H to dictate now.', true);
    }
    let stream;
    try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
        return say("Fyx can't use the microphone. Check the privacy settings for microphones.", true);
    }
    const chunks = [];
    recorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        mic.classList.remove('on');
        mic.innerHTML = ICONS.mic;
        const bytes = new Uint8Array(await new Blob(chunks, { type: 'audio/webm' }).arrayBuffer());
        say('Listening done. Writing it down…');
        const result = await window.fyx.transcribe(bytes);
        if (result.error) {
            return say(result.error === 'no-key' ? 'Voice needs a free Groq key in Settings.' : result.error, true);
        }
        state.toast = null;
        await render();
        const input = document.getElementById('ask');
        input.value = result.text;
        // Spoken to the bar, it acts; spoken to the card, it becomes a to-do the person can still change.
        if (state.mode === 'bar') {
            await submit(false);
        } else {
            input.focus();
        }
    };
    recorder.start();
    mic.classList.add('on');
    mic.innerHTML = ICONS.stop;
    // A spoken request is short; stop by itself after 15 seconds.
    setTimeout(() => recorder && recorder.state === 'recording' && recorder.stop(), 15000);
}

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
            return render();
        case 'save': {
            const key = document.getElementById('groq').value.trim();
            await window.fyx.saveToggles({ showOnOpen: document.getElementById('t-open').checked, startAtLogin: document.getElementById('t-login').checked, wakeWord: !!document.getElementById('t-wake')?.checked });
            if (key) {
                const saved = await window.fyx.saveVoiceKey(key);
                if (!saved.ok) {
                    return say(saved.error, true);
                }
            }
            state.data = await window.fyx.today();
            say('Saved');
            // The listener takes a few seconds to start: show where it got to.
            return setTimeout(() => state.mode === 'settings' && render(), 4000);
        }
        case 'continue':
            await window.fyx.toVsCode(`Pick up where we left off: ${d.pickUp.prompt}`, d.pickUp.folder);
            say(`Opening ${d.pickUp.project} to carry on`);
            return setTimeout(() => window.fyx.hide(), 900);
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
            await window.fyx.toVsCode(todo.text);
            return say('Sent to FreeAgentCoder in VS Code');
        }
        case 'chip': {
            const chip = state.chips[Number(el.dataset.i)];
            const input = document.getElementById('ask');
            if (chip.fill) {
                input.value = chip.fill;
                return input.focus();
            }
            if (chip.folder) {
                await window.fyx.toVsCode(chip.text, chip.folder);
                say('Sent to FreeAgentCoder in that project');
                return setTimeout(() => window.fyx.hide(), 900);
            }
            input.value = chip.text;
            return submit(false);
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
    if (state.mode === 'bar' && !(recorder && recorder.state === 'recording')) {
        window.fyx.hide();
    }
});

window.fyx.onOpen(({ mode, auto, listen: hear, data, shortcut }) => {
    state = { ...state, mode, auto, data, shortcut, toast: null };
    clearTimeout(idleTimer);
    if (auto) {
        idleTimer = setTimeout(() => window.fyx.hide(), 60000);
    }
    // Opened by "Hey Fyx": start listening for the request at once.
    void render().then(() => hear && !(recorder && recorder.state === 'recording') && listen());
});
