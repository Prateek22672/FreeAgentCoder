'use strict';

/* The floating button, like AssistiveTouch: over any app, dragged anywhere (main.js settles it on the nearer side), a
   ring saying what the agent is doing, and one tap to a small menu. What it shows comes from the agent's own status. */

const fab = document.getElementById('fab');
const menu = document.getElementById('fmenu');
const params = new URLSearchParams(location.search);
if (params.get('snapshot')) {
    document.body.classList.add('snap');
}
// A snapshot of the island's open card (0.8.67): --over holds it open without a real pointer.
if (params.get('over')) {
    document.body.classList.add('over');
}

/**
 * Tucked away, it is a slim handle at the screen's edge instead of a 14 px slice of the button, which read as a glitch
 * rather than Fyx (the owner, 23 Nov). The handle shows the task: it fills as it goes, green when done, red if it failed.
 */
const handle = document.createElement('div');
handle.className = 'fhandle';
handle.setAttribute('aria-hidden', 'true');
handle.innerHTML = '<i></i>';
document.body.append(handle);
function fillHandle(st) {
    const pct = st?.state === 'working' ? (st.estimate ? estimatePct(st) : 0) : st ? 100 : 0;
    handle.style.setProperty('--fill', `${Math.round(pct)}%`);
    handle.classList.toggle('run', st?.state === 'working' && !st.estimate);
}

let shown = null;
let press = null;
let lastHeight = 0;
let lastButton = '';

function ringFor(st, material = false) {
    if (!st) {
        return '';
    }
    const c = 100;
    const value = st.state === 'working' && st.estimate ? estimatePct(st) : st.state === 'working' ? 26 : 100;
    if (material) {
        // Only while it works: done, failed or waiting, the button's colour says it (a full ring round it was heavy).
        if (st.state !== 'working') {
            return '';
        }
        // Working with no estimate: a short line running round the edge, like Material's indeterminate indicator.
        const running = !st.estimate;
        return `<svg class="medge ${running ? 'run' : ''}" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="trk" d="${EDGE}" pathLength="${c}"/><path class="arc" d="${EDGE}" pathLength="${c}" stroke-dasharray="${running ? '22 78' : `${value.toFixed(1)} ${c}`}"/></svg>`;
    }
    return `<svg class="fring ${st.state === 'working' && !st.estimate ? 'spin' : ''}" viewBox="0 0 100 100" aria-hidden="true"><circle class="trk" cx="50" cy="50" r="47"/><circle class="arc" cx="50" cy="50" r="47" pathLength="${c}" stroke-dasharray="${value.toFixed(1)} ${c}"/></svg>`;
}

const DONE_ICON = '<svg class="tick" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" pathLength="24"/></svg>';
const FAILED_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 6.5v7"/><path d="M12 17.6v.1"/></svg>';

/**
 * The button's face: Fyx's sphere, the mark on the person's colour, or Material 3's floating action button (Fyx beside
 * VS Code, and a choice in Settings): a rounded square in a tonal colour that says the agent's state, with its icon.
 */
function faceFor(p) {
    if (p.color === 'material') {
        const state = p.now.status?.state;
        const icon = state === 'done' ? DONE_ICON : state === 'failed' ? FAILED_ICON : MARK;
        // The layer holds the state colour and the ripple; the icon sits above it, so it can float in the 3D tilt.
        return `<span class="mfab" aria-hidden="true"><span class="mlayer"></span>${icon}</span>`;
    }
    // Sphere + logo (0.8.26, the owner: "a mix of the sphere and the current one"): the glass sphere with the mark set in it.
    if (p.color === 'orb') {
        return `<span class="morb" aria-hidden="true">${sphere('small')}<span class="morb-mark">${MARK}</span></span>`;
    }
    return p.color === 'fyx' ? sphere('small') : `<span class="disc" aria-hidden="true">${MARK}</span>`;
}

const clockNow = () => {
    const now = new Date();
    return `${now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · ${now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}`;
};

/** The pill's two lines: the time and date, then what matters now: what the agent is on, else what Fyx picked for today. */
function barLines(p) {
    // An important mail just in: what it is, then its subject.
    if (p.flash) {
        return [esc(p.flash.title), esc(p.flash.text)];
    }
    const st = p.now.status;
    if (!st) {
        return [clockNow(), esc(p.line || (p.total ? `${p.done} of ${p.total} done today` : 'Tap to ask'))];
    }
    if (st.state === 'working') {
        return [clockNow(), esc(st.task)];
    }
    return [clockNow(), `${esc(AGENT_STATE[st.state] || '')}: ${esc(st.state === 'waiting' ? st.approval?.label || st.task : st.task)}`];
}

/**
 * The floating island (0.8.33, the owner: "a floating one with minimal opacity, an immediate way to cancel or turn it off,
 * working with you, like a memo"): at the top middle of the screen over any app, half see-through until pointed at. It
 * says what the agent is on with its ring, takes an OK right there, and opened up offers a note (the bar, ready to
 * type), Today and VS Code; its × hides it for two hours and "Turn off" puts it away.
 */
/** The mini controls' icons: previous, play, pause, next, and sound on or muted. */
const MEDIA_ICONS = {
    prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 6h2v12H7zM20 6v12l-9-6z"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>',
    next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6h2v12h-2zM4 6v12l9-6z"/></svg>',
    sound: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9zM16 8.5a5 5 0 0 1 0 7l-1.2-1.2a3.3 3.3 0 0 0 0-4.6z"/></svg>',
    muted: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9zM16.3 9.3l1.4-1.4 2 2 2-2 1.4 1.4-2 2 2 2-1.4 1.4-2-2-2 2-1.4-1.4 2-2z"/></svg>',
};

/** What is playing, as the island's mini control centre: previous, play or pause, next, and mute. */
function mediaControls(m) {
    const i = (a, icon, label) => `<button class="fimb" data-do="media:${a}" title="${label}" aria-label="${label}">${icon}</button>`;
    return `${i('prev', MEDIA_ICONS.prev, 'Previous')}${i('playpause', m.playing ? MEDIA_ICONS.pause : MEDIA_ICONS.play, m.playing ? 'Pause' : 'Play')}${i('next', MEDIA_ICONS.next, 'Next')}${i('mute', m.muted ? MEDIA_ICONS.muted : MEDIA_ICONS.sound, m.muted ? 'Sound on' : 'Mute')}`;
}

/**
 * The island beside VS Code (the portable Fyx, 0.8.44): only ever FreeAgentCoder's work, never the person's day or old
 * notes (the owner, 28 Nov: it showed a to-do from before Fyx was uninstalled, not the task). Since 0.8.45 a phone-sized
 * Dynamic Island at rest, the full island when pointed at or pressed (it stays open, pinned, until pressed again).
 */
function companionIslandHtml(p) {
    const st = p.now.status;
    const b = (a, label, solid = false) => `<button class="fibtn${solid ? ' solid' : ''}" data-do="${a}">${label}</button>`;
    let title = 'Ready';
    let line = p.now.project ? `${p.now.project}: start a task, I follow it here` : 'Start a task in VS Code: I follow it here';
    let chip = '';
    let acts = b('vscode', 'Open VS Code', true);
    let signal = '';
    if (st?.state === 'working') {
        const plan = st.plan && st.plan.total ? st.plan : null;
        title = st.task;
        line = plan ? `Step ${Math.min(plan.done + 1, plan.total)} of ${plan.total}${plan.now ? ` · ${plan.now}` : st.doing ? ` · ${st.doing}` : ''}` : st.doing || 'FreeAgentCoder is on it';
        const pct = plan ? Math.max(6, Math.round((plan.done / plan.total) * 100)) : st.estimate ? Math.max(4, Math.round(estimatePct(st))) : 0;
        chip = `<svg class="firing${pct ? '' : ' spin'}" viewBox="0 0 36 36" aria-hidden="true"><circle class="trk" cx="18" cy="18" r="15"/><circle class="arc" cx="18" cy="18" r="15" pathLength="100" stroke-dasharray="${pct || 26} 100"/></svg>`;
        acts = `${b('vscode', 'Open', true)}${b('card', 'Details')}${b('stop', 'Stop')}`;
        signal = 'work';
    } else if (st?.state === 'waiting') {
        title = st.approval?.label || 'FreeAgentCoder needs your OK';
        line = st.task;
        chip = '<span class="fichip warn">Your OK</span>';
        acts = `${b('allow', 'Allow', true)}${b('deny', 'Deny')}`;
        signal = 'ok';
    } else if (st && ['done', 'failed', 'paused', 'stopped'].includes(st.state)) {
        title = st.task;
        line = AGENT_STATE[st.state] || '';
        chip = `<span class="fichip${st.state === 'done' ? ' ok' : ''}">${esc(AGENT_STATE[st.state] || '')}</span>`;
        acts = st.preview ? `${b('preview', 'See it', true)}${b('vscode', 'Review')}${b('card', 'Details')}` : `${b('vscode', 'Open', true)}${b('card', 'Details')}`;
    }
    // Shaped like a phone's Dynamic Island (0.8.45, the owner, 28 Nov, with pictures: "exactly like the dynamic island
    // size ... the big one only when hovered"). At rest a small black pill: the orb, one short word ("Ready", "2/4",
    // "Done") and the plan's progress round its border. Pointed at or pressed, it grows into the island: the task, the step
    // it is on, a progress bar with the count and the time, and its controls inside. An OK opens it by itself.
    const opens = st?.state === 'waiting' || !!p.pinned;
    const state = st?.state || 'ready';
    const plan = state === 'working' && st.plan && st.plan.total ? st.plan : null;
    const pct = state === 'working' ? (plan ? Math.max(6, Math.round((plan.done / plan.total) * 100)) : st.estimate ? Math.max(4, Math.round(estimatePct(st))) : 0) : state === 'done' ? 100 : 0;
    const took = st?.startedAt ? Math.max(0, Math.round((Date.now() - st.startedAt) / 1000)) : 0;
    const time = took ? `${Math.floor(took / 60)}:${String(took % 60).padStart(2, '0')}` : '';
    // Time left from the estimate's upper end, said short in the pill and in words open; past it, "finishing".
    const leftMin = state === 'working' && st.estimate?.high ? Math.round((st.estimate.high * 60 - took) / 60) : undefined;
    const leftShort = leftMin === undefined ? '' : leftMin >= 1 ? `${leftMin}m` : 'soon';
    const leftWords = leftMin === undefined ? '' : leftMin >= 1 ? `about ${leftMin} min left` : 'finishing';
    const step = plan ? `${Math.min(plan.done + 1, plan.total)}/${plan.total}` : '';
    const word = state === 'working' ? [step || 'Working', leftShort].filter(Boolean).join(' · ') : state === 'waiting' ? 'Your OK' : state === 'ready' ? 'Start a task' : state === 'done' && st.endedAt && Date.now() - st.endedAt > 60_000 ? `Done ${Math.round((Date.now() - st.endedAt) / 60_000)}m ago` : AGENT_STATE[state] || 'Fyx';
    if (state === 'ready') {
        title = p.now.project || 'FreeAgentCoder';
        line = 'Start a task in VS Code: its steps and time left show here';
    }
    const arc = pct ? `<rect class="arc" x="1" y="1" width="130" height="26" rx="13" pathLength="100" stroke-dasharray="${pct} 100"/>` : state === 'working' ? '<rect class="arc spin" x="1" y="1" width="130" height="26" rx="13" pathLength="100" stroke-dasharray="18 82"/>' : '';
    const border = `<svg class="fiborder" viewBox="0 0 132 28" aria-hidden="true"><rect class="trk" x="1" y="1" width="130" height="26" rx="13"/>${arc}</svg>`;
    const compact = `<span class="ficompact">${border}<span class="fimini">${esc(word)}</span></span>`;
    const progress = state === 'working' || state === 'done' ? `<span class="fiprog"><svg class="fibar" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true"><rect class="t" width="100" height="4" rx="2"/><rect class="f" width="${pct || 8}" height="4" rx="2"/></svg><span class="fimeta">${esc([plan ? `${Math.min(plan.done + 1, plan.total)} of ${plan.total}` : '', time, state === 'working' ? leftWords : 'done'].filter(Boolean).join(' · '))}</span></span>` : '';
    // The ring is the compact pill's; open, the bar shows the progress.
    const corner = state === 'waiting' ? chip : `${state === 'working' ? '' : chip}${p.pinned ? '<button class="fimin" data-do="pin" title="Make it small again" aria-label="Make it small again">–</button>' : ''}<button class="fix" data-do="quit" title="Close Fyx beside VS Code" aria-label="Close Fyx beside VS Code">×</button>`;
    const expanded = `<span class="fiexpand"><span class="fitop"><span class="fitext"><b>${esc(title)}</b><span>${esc(line)}</span></span>${corner}</span>${progress}${acts ? `<span class="fictl">${acts}</span>` : ''}</span>`;
    // One orb for both shapes: two copies would share the sphere's gradient ids, and the hidden one's draw nothing.
    return `<span class="fisle comp${opens ? ' open' : ' rest'}" data-signal="${signal}" data-state="${state}" title="${opens ? '' : esc(`${title} · ${line}`)}"><span class="fiface">${sphere('small')}</span>${compact}${expanded}</span>`;
}

/*
 * Fyx's Dynamic Island on the desktop (0.8.49, the owner, 29 Nov, with pictures of a phone's): every live thing is an
 * activity with its own pill and its own card. At rest a black pill, an icon on the left and a live sign on the right in
 * the activity's colour; a second live thing waits as a small bubble beside it, pressed to bring it forward. Pointed at or
 * pressed, the card: the agent's task with its step, bar and time left; an OK like an incoming call (red no, green yes);
 * what is playing with its time and controls; the focus timer large; a mail; a moment of the day. Dots switch between them.
 */
const DY = {
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    timer: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 3h6"/></svg>',
    list: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/></svg>',
    clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    grid: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2"/></svg>',
    mail: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 7.5l8.5 6 8.5-6"/></svg>',
    cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>',
    note: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/></svg>',
    shield: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/></svg>',
    stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>',
    gear: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 3v2.2M12 18.8V21M4.2 7.5l1.9 1.1M17.9 15.4l1.9 1.1M4.2 16.5l1.9-1.1M17.9 8.6l1.9-1.1"/></svg>',
};

/** The faces the island can wear, and what shows in its stack: both chosen from the edit panel inside the island (0.8.67). */
const ISLE_FACES = [['dot', 'Dot'], ['square', 'Square'], ['orb', 'Orb'], ['name', 'Name'], ['soft', 'Fyxie'], ['robot', 'Fyx Bot']];
const ISLE_SHOW = [['media', 'Now playing'], ['todos', 'To‑dos'], ['clock', 'Clock & date'], ['weather', 'Weather'], ['mail', 'Mail'], ['moments', 'Day moments']];
/** A card is shown unless the person has turned it off; the essentials (Fyx, the agent, an OK, a timer) are never toggled. */
const showsCard = (p, key) => !p.show || p.show[key] !== false;

/**
 * The edit panel inside the island (0.8.67): the face it wears and what rides in its stack, all changed with a tap, right
 * here. Name and weather city need typing, which the island does not take, so those stay a tap away in Settings.
 */
function dyEditBody(p) {
    const face = ISLE_FACES.some(([v]) => v === p.islandFace) ? p.islandFace : 'dot';
    const faces = ISLE_FACES.map(([v, label]) => `<button class="dychip${v === face ? ' on' : ''}" data-do="isle:face:${v}" aria-pressed="${v === face}">${label}</button>`).join('');
    const shows = ISLE_SHOW.map(([k, label]) => {
        const on = showsCard(p, k);
        return `<button class="dyswrow${on ? ' on' : ''}" data-do="isle:show:${k}:${on ? 'off' : 'on'}" role="switch" aria-checked="${on}"><span>${label}</span><span class="dysw"><i></i></span></button>`;
    }).join('');
    return `<div class="dyedit"><div class="dyehead"><b>Island</b><button class="dyedone" data-edit="0">Done</button></div>`
        + `<div class="dyesec"><span class="dyelabel">Face</span><div class="dychips">${faces}</div></div>`
        + `<div class="dyesec"><span class="dyelabel">Show in the stack</span><div class="dyswitches">${shows}</div></div>`
        + `<button class="dyeall" data-do="settings">${DY.gear}<span>Name, weather & more in Settings</span></button></div>`;
}
const dySphere = '<span class="dysph" aria-hidden="true"></span>';
/**
 * The little robot (0.8.57, Island face: Robot): a white body with dot eyes, a hand, a ball that floats beside it, and a
 * soft glow in the colour of what it is doing. Drawn in CSS, any size, its mood following the agent.
 */
const dyBot = (mood = 'idle') =>
    `<span class="dybot" data-mood="${mood}" aria-hidden="true"><i class="bglow"></i><span class="bhead"><i class="bant"></i><i class="borb"></i><i class="barc"></i><i class="bphone l"></i><i class="bphone r"></i><span class="bbody"><span class="bvisor"><span class="beyes"><i class="beye"></i><i class="beye"></i></span><span class="bglass"><i></i><i></i><i></i></span><i class="bmouth"></i></span></span></span><i class="bhand l"></i><i class="bhand r"></i></span>`;
/** Fyx's mark on the island: its dot, or the robot when that is the face chosen. */
/**
 * Fyx's mark on the island: its dot, the bot with a face screen, or the soft bot (0.8.61, the owner's pick): a plain white
 * body with black dot eyes, still Fyx's own by its orb on an antenna.
 */
const dyMark = (mood) => {
    switch (shown?.islandFace) {
        case 'robot':
            return dyBot(mood);
        case 'soft':
            return dyBot(mood).replace('class="dybot"', 'class="dybot soft"');
        // More faces (0.8.63, the owner): a solid square, a blue and white orb whose shine turns now and then, or a name.
        case 'square':
            return '<span class="dysq" aria-hidden="true"></span>';
        case 'orb':
            return '<span class="dyorb" aria-hidden="true"><i></i></span>';
        case 'name':
            return `<span class="dyname">${esc(shown?.islandName || 'Fyx')}</span>`;
        default:
            return dySphere;
    }
};
/**
 * The bot's mood from the agent (0.8.58): thinking at the start, typing with its glasses on through the middle, finishing
 * near the end; a raised hand for an OK, a laugh when done, sad when it failed.
 */
function agentMood(st) {
    if (!st) {
        return 'idle';
    }
    if (st.state === 'working') {
        const mins = st.startedAt ? (Date.now() - st.startedAt) / 60000 : 0;
        const frac = st.plan && st.plan.total ? st.plan.done / st.plan.total : st.estimate?.high ? mins / st.estimate.high : null;
        if (frac === null) {
            return mins < 1.5 ? 'think' : 'work';
        }
        return frac < 0.2 ? 'think' : frac < 0.8 ? 'work' : 'finish';
    }
    return { waiting: 'wait', done: 'done', failed: 'sad', stopped: 'sad' }[st.state] || 'idle';
}
const dyWave = (on) => `<span class="dywave${on ? ' on' : ''}" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>`;
const dyClock = (s) => {
    const t = Math.max(0, Math.round(s));
    return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};
/** The selected activity, kept between draws; a new OK takes it over once. */
let dySel = '';
let dyIds = '';
let dyTimerDone = false;
let dyPausedSeen = 0;
/** The edit panel is open inside the island (0.8.67, the owner: "change the face, icons, stacks and what shows from the island
 * itself, not from the desktop settings"). While it is open the island stays open; leaving the island closes it. A snapshot
 * may open it from the first draw with --edit. */
let dyEdit = params.get('edit') === '1';
/** The card's ×: it closes the card (not Fyx) until the pointer leaves the island (0.8.56, the owner's ask). */
let dyShut = false;
/** The battery, when there is one: { level, charging }. Charging shows a few seconds; low stays until plugged in. */
let power = null;
let powerFlash = 0;
let powerLowSeen = 0;
const POWER_FLASH_MS = 6000;
/** A hint shown in the open card, counted once each time the card opens; and the hint under the pill, with when it began. */
let dyHint = '';
let dyRestHintAt = 0;
let dyStackSize = 0;
const HINTS_KEY = 'fyx.islandHints';
const HINT_TIMES = { switch: 3, basics: 2, rest: 3 };
function hintsSeen() {
    try {
        return JSON.parse(localStorage.getItem(HINTS_KEY) || '{}') || {};
    } catch {
        return {};
    }
}
function hintSeen(name) {
    try {
        const h = hintsSeen();
        h[name] = (h[name] || 0) + 1;
        localStorage.setItem(HINTS_KEY, JSON.stringify(h));
    } catch {
        // No storage: the hint shows again, which does no harm.
    }
}
const hintDue = (name) => (hintsSeen()[name] || 0) < HINT_TIMES[name];
/** A battery drawn to its level, with a bolt while charging. */
const dyBattery = (level, charging) =>
    `<svg class="dybatt" viewBox="0 0 30 16" aria-hidden="true"><rect class="o" x="1" y="1" width="24" height="14" rx="4"/><rect class="n" x="26.5" y="5.5" width="2.5" height="5" rx="1"/><rect class="l" x="3" y="3" width="${Math.max(1, Math.round((20 * level) / 100))}" height="10" rx="2.2"/>${charging ? '<path class="bolt" d="M14.5 2.6 9.6 8.7h3.7l-1.7 4.7 5.2-6.4h-3.8z"/>' : ''}</svg>`;
/**
 * The computer's own strip (0.8.56): the volume (mute, a bar to press or drag, the level) and the battery beside it, as a
 * phone's control centre shows them; the top row keeps its words whole.
 */
function dyVolume(p) {
    const snd = p.sound;
    const battery = power ? `<span class="dypower${power.charging ? ' green' : power.level <= 20 ? ' red' : ''}" title="Battery">${dyBattery(power.level, power.charging)}${power.level}%</span>` : '';
    if (!snd) {
        return battery ? `<span class="dyvol only">${battery}</span>` : '';
    }
    const level = snd.muted ? 0 : snd.volume;
    return `<span class="dyvol"><button class="dyvolb" data-do="vol:mute" title="${snd.muted ? 'Sound on' : 'Mute'}" aria-label="${snd.muted ? 'Sound on' : 'Mute'}">${snd.muted ? MEDIA_ICONS.muted : MEDIA_ICONS.sound}</button><span class="dyvolhit" data-vol role="slider" aria-label="Volume" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${level}"><svg class="dyvolbar" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect class="t" width="100" height="6" rx="3"/><rect class="f" data-volfill width="${level}" height="6" rx="3"/></svg></span><span class="dyvoln" data-voln>${level}%</span>${battery}</span>`;
}
if (navigator.getBattery) {
    navigator
        .getBattery()
        .then((b) => {
            const read = (fresh) => {
                const was = power;
                power = { level: Math.round(b.level * 100), charging: !!b.charging };
                // Plugged in: "Charging" comes forward for a few seconds, as on a phone.
                if (!fresh && power.charging && !was?.charging) {
                    powerFlash = Date.now();
                    dySel = 'power';
                    setTimeout(() => shown && redrawIsland(), POWER_FLASH_MS + 60);
                }
                // Low: comes forward once at 20% and once at 10%, and stays in the stack until plugged in.
                const low = !power.charging && power.level <= 10 ? 10 : !power.charging && power.level <= 20 ? 20 : 0;
                if (low && low !== powerLowSeen) {
                    powerLowSeen = low;
                    dySel = 'power';
                }
                if (power.charging) {
                    powerLowSeen = 0;
                }
                if (shown) {
                    redrawIsland();
                }
            };
            read(true);
            b.addEventListener('chargingchange', () => read(false));
            b.addEventListener('levelchange', () => read(false));
        })
        .catch(() => undefined);
}
function redrawIsland() {
    lastButton = '';
    drawButton(shown);
}

function dyActivities(p) {
    const st = p.now.status;
    const b = (a, label, solid = false) => `<button class="fibtn${solid ? ' solid' : ''}" data-do="${a}">${label}</button>`;
    const out = [];
    if (st?.state === 'waiting') {
        out.push({
            id: 'ok',
            tone: 'amber',
            lead: `<span class="dyi amber">${DY.shield}</span>`,
            trail: '<span class="dyw amber">Your OK</span>',
            body: `<span class="dyrow"><span class="dyico amber">${DY.shield}</span><span class="dyt"><b>${esc(st.approval?.label || 'FreeAgentCoder needs your OK')}</b><span>${esc(st.task || '')}</span></span><button class="dyround no" data-do="deny" title="Deny" aria-label="Deny">${DY.x}</button><button class="dyround yes" data-do="allow" title="Allow" aria-label="Allow">${DY.check}</button></span>`,
        });
    }
    const charging = !!power && power.charging && Date.now() - powerFlash < POWER_FLASH_MS;
    const lowPower = !!power && !power.charging && power.level <= 20;
    if (charging || lowPower) {
        const tone = charging ? 'green' : 'red';
        out.push({
            id: 'power',
            tone,
            ring: power.level,
            lead: `<span class="dyi ${tone}">${dyBattery(power.level, charging)}</span>`,
            trail: `<span class="dyw ${tone}">${power.level}%</span>`,
            body: `<span class="dyrow"><span class="dyico ${tone}">${dyBattery(power.level, charging)}</span><span class="dyt"><b>${charging ? 'Charging' : 'Battery low'}</b><span>${charging ? 'Plugged in' : 'Plug in soon'}</span></span><span class="dybig ${tone}">${power.level}%</span></span>`,
        });
    }
    if (p.flash && showsCard(p, 'mail')) {
        out.push({
            id: 'mail',
            tone: 'blue',
            lead: `<span class="dyi blue">${DY.mail}</span>`,
            trail: '<span class="dyw blue">New</span>',
            // At rest the sender, as a phone shows who joined (0.8.52).
            wide: true,
            mid: `<span class="dymid"><b>${esc(p.flash.title)}</b></span>`,
            body: `<span class="dyrow"><span class="dyico blue">${DY.mail}</span><span class="dyt"><b>${esc(p.flash.title)}</b><span>${esc(p.flash.text || '')}</span></span><button class="fix" data-do="dy:close" title="Close" aria-label="Close">×</button></span><span class="dyctl">${b('flash', 'Open it', true)}</span>`,
        });
    }
    if (p.moment && showsCard(p, 'moments')) {
        out.push({
            id: 'moment',
            tone: 'green',
            lead: `<span class="dyi green">${DY.cal}</span>`,
            trail: `<span class="dyw green">${esc(String(p.moment.badge || p.moment.when || 'Now').slice(0, 10))}</span>`,
            body: `<span class="dyrow"><span class="dyico green">${DY.cal}</span><span class="dyt"><b>${esc(p.moment.title)}</b><span>${esc(p.moment.line || '')}</span></span><button class="fix" data-do="m:close" title="Not now" aria-label="Not now">×</button></span>${(p.moment.actions || []).length ? `<span class="dyctl">${p.moment.actions.slice(0, 2).map((x) => b(`m:${x.a}`, esc(x.label), x.solid)).join('')}</span>` : ''}`,
        });
    }
    const ended = st && ['done', 'failed', 'paused', 'stopped'].includes(st.state);
    if (st && (st.state === 'working' || (ended && Date.now() - (st.endedAt || st.at || 0) < 120_000))) {
        const plan = st.state === 'working' && st.plan && st.plan.total ? st.plan : null;
        const took = st.startedAt ? (Date.now() - st.startedAt) / 1000 : 0;
        const pct = st.state === 'working' ? (plan ? Math.max(6, Math.round((plan.done / plan.total) * 100)) : st.estimate ? Math.max(4, Math.round(estimatePct(st))) : 0) : st.state === 'done' ? 100 : 0;
        const left = st.state === 'working' && st.estimate?.high ? Math.round((st.estimate.high * 60 - took) / 60) : undefined;
        const step = plan ? `${Math.min(plan.done + 1, plan.total)}/${plan.total}` : '';
        const tone = st.state === 'failed' || st.state === 'stopped' ? 'red' : 'green';
        out.push({
            id: 'agent',
            tone,
            ring: pct,
            spin: st.state === 'working' && !pct,
            lead: dyMark(agentMood(st)),
            trail: `<span class="dyw ${tone}">${esc(st.state === 'working' ? [step || 'Working', left === undefined ? '' : left >= 1 ? `${left}m` : 'soon'].filter(Boolean).join(' · ') : AGENT_STATE[st.state] || '')}</span>`,
            body: `<span class="dyrow"><span class="dyico">${dyMark(agentMood(st))}</span><span class="dyt"><b>${esc(st.task)}</b><span>${esc(st.state === 'working' ? [plan ? `Step ${Math.min(plan.done + 1, plan.total)} of ${plan.total}` : 'Working', plan?.now || st.doing].filter(Boolean).join(' · ') : AGENT_STATE[st.state] || '')}</span></span></span><span class="dyprog"><span class="dytime" ${st.state === 'working' && st.startedAt ? `data-since="${st.startedAt}"` : ''}>${dyClock(took)}</span><svg class="dybar" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true"><rect class="t" width="100" height="4" rx="2"/><rect class="f ${tone}" width="${pct || 6}" height="4" rx="2"/></svg><span class="dytime">${esc(st.state === 'working' ? (left === undefined ? step : left >= 1 ? `${left} min left` : 'finishing') : AGENT_STATE[st.state] || '')}</span></span><span class="dyctl">${st.state === 'working' ? `${b('open', 'Open', true)}${b('stop', 'Stop')}` : st.preview ? `${b('preview', 'See it', true)}${b('open', 'Review')}` : b('open', 'Open', true)}</span>`,
        });
    }
    if (p.focus) {
        const f = p.focus;
        // The island's own timer (0.8.54) is paused and stopped here; the card's focus timer in the card.
        const go = f.own ? 'timer' : 'focus';
        if (f.done) {
            // Ended: "Timer done", quietly, with OK (0.8.54).
            out.push({
                id: 'timer',
                tone: 'orange',
                ring: 100,
                done: true,
                lead: `<span class="dyi orange">${DY.timer}</span>`,
                trail: '<span class="dyw orange">Done</span>',
                body: `<span class="dyrow"><span class="dyico orange">${DY.timer}</span><span class="dyt"><b>Timer done</b><span>${esc(f.task)}</span></span><button class="dyround orange dyok" data-do="${go}:stop" title="OK" aria-label="OK">${DY.check}</button></span>`,
            });
        } else {
            const left = f.paused ? f.left / 1000 : (f.endsAt - Date.now()) / 1000;
            const pct = f.total ? Math.max(2, Math.round((1 - (left * 1000) / f.total) * 100)) : 0;
            const pause = `data-do="${go}:${f.paused ? 'resume' : 'pause'}" title="${f.paused ? 'Go on' : 'Pause'}" aria-label="${f.paused ? 'Go on' : 'Pause'}"`;
            out.push({
                id: 'timer',
                tone: 'orange',
                ring: pct,
                // At rest its pause and stop at hand, and "Timer 18:24" in orange, as on a phone (0.8.52).
                wide: true,
                lead: `<span class="dypair-sm"><button class="dyround sm orange" ${pause}>${f.paused ? MEDIA_ICONS.play : MEDIA_ICONS.pause}</button><button class="dyround sm grey" data-do="${go}:stop" title="Stop" aria-label="Stop">${DY.x}</button></span>`,
                bubbleLead: `<span class="dyi orange">${DY.timer}</span>`,
                trail: `<span class="dyw orange"><small>Timer </small><span ${f.paused ? '' : `data-until="${f.endsAt}"`}>${dyClock(left)}</span></span>`,
                body: `${dyRuler(f, pct)}<span class="dyrow dytimer"><span class="dyt"><b class="orange">${esc(f.task)}</b><span>${f.paused ? 'Paused' : f.own ? 'Timer' : 'Focus'}</span></span><span class="dypair-sm"><button class="dyround orange" ${pause}>${f.paused ? MEDIA_ICONS.play : MEDIA_ICONS.pause}</button><button class="dyround grey" data-do="${go}:stop" title="Stop" aria-label="Stop">${DY.stop}</button></span><span class="dybig orange" ${f.paused ? '' : `data-until="${f.endsAt}"`}>${dyClock(left)}</span></span>`,
            });
        }
    }
    const m = p.media;
    const home = dyHome(p);
    const showMedia = showsCard(p, 'media');
    // Paused a while: the music steps back behind Fyx's own card, still in the stack to switch to (0.8.55, the owner:
    // "I paused the video and was doing other work, and it still showed only the video").
    const pausedLong = showMedia && !!m && !m.playing && !!m.paused && (!m.pausedSince || Date.now() - m.pausedSince > PAUSED_BACK_MS);
    if (pausedLong) {
        out.push(home);
    }
    if (showMedia && m && (m.playing || m.paused) && m.title) {
        const known = m.end > 0;
        const pos = known ? Math.min(m.end, m.position + (m.playing && m.at ? (Date.now() - m.at) / 1000 : 0)) : 0;
        const app = esc((m.app || '').toLowerCase());
        out.push({
            id: 'media',
            tone: 'white',
            // At rest the track itself: its tile, title and artist, and the waveform, as a phone shows it (0.8.52).
            wide: true,
            lead: `<span class="dyart sm" data-app="${app}">${DY.note}</span>`,
            bubbleLead: `<span class="dyart sm" data-app="${app}">${DY.note}</span>`,
            mid: `<span class="dymid"><b>${esc([m.title, m.artist].filter(Boolean).join(' · '))}</b></span>`,
            trail: m.playing ? dyWave(true) : `<span class="dyi">${MEDIA_ICONS.pause}</span>`,
            body: `<span class="dyrow"><span class="dyart" data-app="${app}">${DY.note}</span><span class="dyt"><b>${esc(m.title)}</b><span>${esc([m.artist, m.app].filter(Boolean).join(' · '))}</span></span>${dyWave(m.playing)}</span>${known ? `<span class="dyprog"><span class="dytime" data-mpos>${dyClock(pos)}</span><svg class="dybar" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true"><rect class="t" width="100" height="4" rx="2"/><rect class="f white" data-mbar width="${Math.round((pos / m.end) * 100)}" height="4" rx="2"/></svg><span class="dytime" data-mleft>-${dyClock(m.end - pos)}</span></span>` : ''}<span class="dyctl media"><button class="fimb" data-do="media:prev" title="Previous" aria-label="Previous">${MEDIA_ICONS.prev}</button><button class="fimb big" data-do="media:playpause" title="${m.playing ? 'Pause' : 'Play'}" aria-label="${m.playing ? 'Pause' : 'Play'}">${m.playing ? MEDIA_ICONS.pause : MEDIA_ICONS.play}</button><button class="fimb" data-do="media:next" title="Next" aria-label="Next">${MEDIA_ICONS.next}</button></span>${dyVolume(p)}`,
        });
    }
    // Fyx's card comes after what is live, so the live thing shows first; music paused a while goes after it.
    if (!pausedLong) {
        out.push(home);
    }
    // Two more to swipe to (0.8.62, the owner: "3-4 different stacks they can swipe"): the day's to-dos, ticked off right
    // here, and the clock with what is next. Either can be turned off in the island's edit panel (0.8.67).
    if (showsCard(p, 'todos')) {
        out.push(dyTodos(p));
    }
    if (showsCard(p, 'clock')) {
        out.push(dyClockCard(p));
    }
    return out;
}

/** How long music may sit paused before Fyx's own card comes forward in its place. */
const PAUSED_BACK_MS = 8000;
/** The names the stack's dots and arrows read out. */
const DY_NAMES = { todos: 'To-dos', clock: 'Clock', ok: 'Your OK', power: 'Battery', mail: 'Mail', moment: 'Moment', agent: 'FreeAgentCoder', timer: 'Timer', media: 'Music', home: 'Fyx' };

/**
 * Fyx's own card, always one of the stack (0.8.55): a note, today's list and a timer, whatever else is live, so the island
 * is never only the one thing playing.
 */
function dyHome(p) {
    const b = (a, label, solid = false) => `<button class="fibtn${solid ? ' solid' : ''}" data-do="${a}">${label}</button>`;
    // A hello at rest (0.8.62, the owner: "instead of 0/17, a better greeting"); the day's count is the To-dos card's.
    const word = p.hi || 'Fyx';
    return {
        id: 'home',
        tone: 'idle',
        lead: dyMark(p.media?.playing ? 'music' : 'idle'),
        // Beside the agent's sphere a second sphere read as two Fyxes (the owner: one sphere on screen): Fyx's things instead.
        bubbleLead: `<span class="dyi white">${DY.grid}</span>`,
        trail: `<span class="dyw dyrot" data-rotate>${esc(homeLine(p))}</span>`,
        body: `<span class="dyrow"><span class="dyico">${dyMark(p.media?.playing ? 'music' : 'idle')}</span><span class="dyt"><b>${esc(p.line || 'Fyx')}</b><span>Ask anything, or jot a note</span></span><button class="dyicobtn" data-edit="1" title="Edit the island" aria-label="Edit the island">${DY.gear}</button><button class="dyhide" data-do="hide2h" title="Hide Fyx for 2 hours" aria-label="Hide Fyx for 2 hours"><i></i><span>Hide 2h</span></button><button class="fix" data-do="dy:close" title="Close" aria-label="Close">×</button></span><span class="dyctl">${b('ask', 'Note', true)}${b('today', 'Today')}</span><span class="dypresets"><span class="dyplabel">${DY.timer}Timer</span>${[1, 5, 10, 25].map((min) => `<button class="dypreset" data-do="timer:start:${min}" title="Start a ${min} minute timer">${min} min</button>`).join('')}</span>${dyVolume(p)}`,
    };
}

/**
 * What the resting pill says in turn (0.8.65, the owner: "time is important, show it longest; then a greeting, a
 * different one each time; the date last and shortest"): the time 10 s, a greeting 6 s, the time 10 s, the weather 5 s
 * when a city is set, the date 4 s.
 */
let homeAt = 0;
let homeTick = 0;
let greetTurn = 0;
const GREETS = {
    morning: ['Good morning', 'Morning', 'Hola', 'Hey'],
    afternoon: ['Good afternoon', 'Hello', 'Hola', 'Hey'],
    evening: ['Good evening', 'Evening', 'Hola', 'Hey'],
    night: ['Hi', 'Hola', 'Hey', 'Still up?'],
};
function homeSteps(p) {
    const steps = [{ kind: 'time', secs: 10 }, { kind: 'greet', secs: 6 }, { kind: 'time', secs: 10 }];
    if (p.weather && !p.weather.missing) {
        steps.push({ kind: 'weather', secs: 5 });
    }
    steps.push({ kind: 'date', secs: 4 });
    return steps;
}
/** The words for the step it is on; `fresh` moves the greeting on to the next one. */
function homeLine(p, fresh = false) {
    const now = new Date();
    const kind = homeSteps(p)[homeAt % homeSteps(p).length].kind;
    if (kind === 'greet') {
        const h = now.getHours();
        const list = GREETS[h < 5 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 22 ? 'evening' : 'night'];
        const g = list[(fresh ? greetTurn++ : greetTurn) % list.length];
        const named = p.you && !g.endsWith('?') ? `${g}, ${p.you}` : g;
        return named.length <= 18 ? named : g;
    }
    if (kind === 'weather') {
        const w = `${p.weather.temp}° ${p.weather.place || ''}`.trim();
        return w.length <= 18 ? w : `${p.weather.temp}°`;
    }
    if (kind === 'date') {
        return now.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
    }
    return now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** The day's open to-dos, up to four, each ticked off with one press; the count at rest. */
function dyTodos(p) {
    const b = (a, label, solid = false) => `<button class="fibtn${solid ? ' solid' : ''}" data-do="${a}">${label}</button>`;
    const left = Math.max(0, (p.total || 0) - (p.done || 0));
    const rows = (p.todos || [])
        .map((t) => `<span class="dytodo"><button class="dytick" data-do="todo:done:${esc(t.id)}" title="Done" aria-label="Mark done: ${esc(t.text)}"></button><span class="dytodot">${esc(t.text)}</span>${t.due ? `<span class="dytodow">${esc(new Date(t.due).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}</span>` : ''}</span>`)
        .join('');
    return {
        id: 'todos',
        tone: 'green',
        ring: p.total ? Math.round(((p.done || 0) / p.total) * 100) : undefined,
        lead: `<span class="dyi green">${DY.list}</span>`,
        bubbleLead: `<span class="dyi green">${DY.list}</span>`,
        trail: `<span class="dyw">${left ? `${left} to do` : 'All done'}</span>`,
        body: `<span class="dyrow"><span class="dyico green">${DY.list}</span><span class="dyt"><b>${left ? `${left} to do today` : 'Nothing left today'}</b><span>${p.total ? `${p.done} of ${p.total} done` : 'Add one with Note'}</span></span></span>${rows ? `<span class="dytodos">${rows}</span>` : ''}<span class="dyctl">${b('today', 'Open today', true)}${b('ask', 'Add one')}</span>`,
    };
}

/** The time and the date, and the next to-do with a time; the time at rest, kept current each second. */
function dyClockCard(p) {
    const now = new Date();
    const time = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const next = (p.todos || []).filter((t) => t.due && t.due > Date.now()).sort((a, b) => a.due - b.due)[0];
    return {
        id: 'clock',
        tone: 'blue',
        lead: `<span class="dyi blue">${DY.clock}</span>`,
        bubbleLead: `<span class="dyi blue">${DY.clock}</span>`,
        trail: `<span class="dyw"><span data-dyclock>${esc(time)}</span>${showsCard(p, 'weather') && p.weather && !p.weather.missing ? ` · ${esc(p.weather.temp)}°` : ''}</span>`,
        body: `<span class="dyrow"><span class="dyico blue">${DY.clock}</span><span class="dyt"><b>${esc(now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }))}</b><span>${next ? `Next: ${esc(next.text)}, ${esc(new Date(next.due).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}` : 'Nothing timed for the rest of today'}</span></span><span class="dybig blue" data-dyclock>${esc(time)}</span></span>${showsCard(p, 'weather') ? dyWeather(p.weather) : ''}`,
    };
}

/** The weather line on the clock card: what it is like now, in a word, and where; or how to turn it on. */
function dyWeather(w) {
    if (!w) {
        return '<span class="dywx dim">Weather: add your city in Fyx Settings, Floating button</span>';
    }
    if (w.missing) {
        return `<span class="dywx dim">No weather found for “${esc(w.place)}”: check the city in Settings</span>`;
    }
    const c = w.code;
    const sky = c === 0 ? (w.day ? 'Clear' : 'Clear night') : c <= 2 ? 'Partly cloudy' : c === 3 ? 'Cloudy' : c <= 48 ? 'Fog' : c <= 57 ? 'Drizzle' : c <= 67 ? 'Rain' : c <= 77 ? 'Snow' : c <= 82 ? 'Showers' : c <= 86 ? 'Snow showers' : 'Thunderstorm';
    return `<span class="dywx"><b>${esc(w.temp)}°</b> ${esc(sky)} · ${esc(w.place)}</span>`;
}

/** The timer's ruler: ticks that fill orange as the time goes, longer every fifth and tenth (0.8.56). */
const RULER_TICKS = 41;
function dyRuler(f, pct) {
    const on = Math.round(((RULER_TICKS - 1) * pct) / 100);
    return `<span class="dyruler" data-ruler data-ends="${f.endsAt}" data-total="${f.total}"${f.paused ? ` data-left="${f.left}"` : ''}>${Array.from({ length: RULER_TICKS }, (_, i) => `<i class="${i % 10 === 0 ? 'big' : i % 5 === 0 ? 'mid' : ''}${i <= on ? ' on' : ''}"></i>`).join('')}</span>`;
}

function dynIslandHtml(p) {
    const b = (a, label, solid = false) => `<button class="fibtn${solid ? ' solid' : ''}" data-do="${a}">${label}</button>`;
    // The edit panel takes the whole card and holds the island open (0.8.67): a resting pill behind it, the panel in front.
    if (dyEdit) {
        return `<span class="dystack"><span class="fisle dyn open edit" data-tone="white" data-kind="edit"><span class="dyc"><span class="dyl"><span class="dyi">${DY.gear}</span></span><span class="dyr"><span class="dyw">Island</span></span></span><span class="dye">${dyEditBody(p)}</span></span></span>`;
    }
    const acts = dyActivities(p);
    const ids = acts.map((a) => a.id).join(',');
    // A new OK comes forward once; otherwise the one picked stays picked while it is there.
    if (ids !== dyIds) {
        if (acts.some((a) => a.id === 'ok') && !dyIds.split(',').includes('ok')) {
            dySel = 'ok';
        }
        dyIds = ids;
    }
    // A timer that ends comes forward once, as a new OK does (its id stays 'timer', so the set above does not change).
    const timerDone = acts.some((a) => a.id === 'timer' && a.done);
    if (timerDone && !dyTimerDone) {
        dySel = 'timer';
    }
    dyTimerDone = timerDone;
    // Music picked and then paused a while: once, Fyx's card takes its place (not while the pointer is on the island, so a
    // pause pressed there does not jump away). Picked again after that, it stays.
    const m = p.media;
    if (m?.paused && !m.playing && m.pausedSince && Date.now() - m.pausedSince > PAUSED_BACK_MS && dyPausedSeen !== m.pausedSince && !document.body.classList.contains('over')) {
        dyPausedSeen = m.pausedSince;
        if (dySel === 'media') {
            dySel = '';
        }
    }
    const sel = acts.find((a) => a.id === dySel) || acts[0];
    const other = acts.find((a) => a !== sel);
    // Open by itself for what needs the person (an OK, a mail, a moment) until main folds it; pressed open, it stays.
    const opens = !!p.pinned || (!!sel && ((!p.folded && ['ok', 'mail', 'moment'].includes(sel.id)) || (sel.id === 'timer' && sel.done)));
    // The progress round the border, drawn to the pill's own size; while there is nothing to count it breathes (0.8.52: a
    // running dash drew streaks across the pill on Windows, "a windmill").
    // The pill keeps the island's small size (the owner, 29 Nov: "bring it to the older size"); a wide one only wider.
    const [w, hgt] = sel.wide ? [208, 32] : [156, 32];
    const ring = typeof sel.ring === 'number' || sel.spin ? `<svg class="dyring${sel.spin ? ' dybreathe' : ''}" viewBox="0 0 ${w} ${hgt}" aria-hidden="true"><rect class="trk" x="1" y="1" width="${w - 2}" height="${hgt - 2}" rx="${hgt / 2 - 1}" pathLength="100"/><rect class="arc ${sel.tone}" x="1" y="1" width="${w - 2}" height="${hgt - 2}" rx="${hgt / 2 - 1}" pathLength="100" stroke-dasharray="${sel.spin ? '100 0' : `${sel.ring || 0} 100`}"/></svg>` : '';
    // Several live: the card's dots with arrows either side; the bubble beside the pill, open or not (0.8.52: it hid
    // as the pointer reached it, so nothing could be switched).
    const at = acts.indexOf(sel);
    const prev = acts[(at - 1 + acts.length) % acts.length];
    const next = acts[(at + 1) % acts.length];
    const dots = acts.length > 1 ? `<span class="dydots"><button class="dynav" data-sel="${prev.id}" title="Previous" aria-label="Previous">‹</button>${acts.map((a) => `<button class="dydot${a === sel ? ' on' : ''}" data-sel="${a.id}" title="${DY_NAMES[a.id] || a.id}" aria-label="Show ${DY_NAMES[a.id] || a.id}"></button>`).join('')}<button class="dynav" data-sel="${next.id}" title="Next" aria-label="Next">›</button></span>` : '';
    // First times (the owner: "tell them at first, like swipe to see the others"): a line in the open card, and a line under
    // the pill when a second thing first joins it. Each shows a few times, then never again.
    if (acts.length >= 2 && dyStackSize < 2 && hintDue('rest')) {
        dyRestHintAt = Date.now();
        hintSeen('rest');
        setTimeout(() => shown && redrawIsland(), 6100);
    }
    dyStackSize = acts.length;
    dyHint = acts.length >= 2 && hintDue('switch') ? 'switch' : hintDue('basics') ? 'basics' : '';
    const cardHint = dyHint === 'switch' ? 'Scroll on the island, or use ‹ ›, to see the others' : dyHint === 'basics' ? 'Move away to close it. Drag it aside if it is in the way, double‑click to centre it.' : '';
    const restHint = acts.length >= 2 && Date.now() - dyRestHintAt < 6000 ? '<span class="dyhint rest">Scroll here, or tap the bubble, to switch</span>' : '';
    const bubble = other ? `<span class="dyb" data-sel="${other.id}" data-tone="${other.tone}" title="${DY_NAMES[other.id] || 'Switch'}" role="button" aria-label="Show ${DY_NAMES[other.id] || 'the other one'}">${other.bubbleLead || other.lead}</span>` : '';
    return `<span class="dystack"><span class="fisle dyn${sel.wide ? ' wide' : ''}${opens ? ' open' : ' rest'}" data-tone="${sel.tone}" data-kind="${sel.id}">${ring}<span class="dyc"><span class="dyl">${sel.lead}</span>${sel.mid || ''}<span class="dyr">${sel.trail}</span></span><span class="dye">${sel.body}${dots}${cardHint ? `<span class="dyhint">${cardHint}</span>` : ''}</span></span>${bubble}${restHint}</span>`;
}

/**
 * The robot's life (0.8.57): still most of the time, glowing; every few seconds one short move (a blink, a look round, a
 * wave, a hop) of about a second, then still again. Nothing is drawn in between, so it costs next to no battery; none at all
 * while the island is hidden, see-through under the pointer, or the person has asked for less motion.
 */
const BOT_MOVES = { blink: 420, look: 1400, wave: 1300, hop: 720, lookup: 1500, type: 1300, laugh: 1200, cheer: 1000, nod: 1600, poke: 650, dizzy: 1500 };
/** Where the pointer is, from main.js: the bot's eyes look that way while it is near (0.8.59). */
let botEyesAt = null;
function botEyes() {
    for (const eyes of document.querySelectorAll('.dybot .beyes')) {
        eyes.style.translate = botEyesAt && botMay() ? `${(botEyesAt[0] * 0.05).toFixed(3)}em ${(botEyesAt[1] * 0.035).toFixed(3)}em` : '';
    }
}
window.fyx.onFloatLook?.((look) => {
    botEyesAt = look;
    botEyes();
});
/** A poke on the bot: it squints and shakes; three quick pokes and it is dizzy (0.8.59). */
let botPokes = [];
function botPoke() {
    const now = Date.now();
    botPokes = [...botPokes.filter((t) => now - t < 2500), now];
    botMove(botPokes.length >= 3 ? 'dizzy' : 'poke');
    if (botPokes.length >= 3) {
        botPokes = [];
    }
}
/** What each mood does now and then: a thinker looks up, a worker types, a happy one laughs, a listener nods. */
const BOT_PLAN = { idle: ['blink', 'blink', 'look', 'wave', 'hop'], think: ['lookup', 'lookup', 'blink'], work: ['type', 'type', 'blink'], finish: ['type', 'hop', 'type'], wait: ['wave', 'blink'], done: ['laugh', 'cheer', 'laugh'], sad: ['blink', 'look'], music: ['nod', 'nod', 'blink'] };
const BOT_BUSY = new Set(['think', 'work', 'finish', 'music', 'done']);
let botTimer = 0;
function botMove(move) {
    const bots = document.querySelectorAll('.dybot');
    bots.forEach((b) => b.classList.add(`m-${move}`));
    setTimeout(() => document.querySelectorAll('.dybot').forEach((b) => b.classList.remove(`m-${move}`)), BOT_MOVES[move]);
}
const botMay = () => ['robot', 'soft'].includes(shown?.islandFace) && document.visibilityState === 'visible' && !document.body.classList.contains('ghost') && !matchMedia('(prefers-reduced-motion: reduce)').matches;
function botLife() {
    clearTimeout(botTimer);
    if (shown?.islandFace === 'orb' && document.visibilityState === 'visible' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        document.querySelectorAll('.dyorb').forEach((o) => o.classList.add('m-swirl'));
        setTimeout(() => document.querySelectorAll('.dyorb').forEach((o) => o.classList.remove('m-swirl')), 1800);
    }
    const mood = document.querySelector('.fisle.dyn .dybot')?.dataset.mood || 'idle';
    if (botMay() && document.querySelector('.dybot')) {
        const plan = BOT_PLAN[mood] || BOT_PLAN.idle;
        botMove(plan[Math.floor(Math.random() * plan.length)]);
    }
    botTimer = setTimeout(botLife, BOT_BUSY.has(mood) ? 2400 + Math.random() * 1600 : 4500 + Math.random() * 4500);
}
botTimer = setTimeout(botLife, 3000);

/** Scrolling over the island switches between its live things, as swiping does on a phone (0.8.52). */
let dyWheelAt = 0;
fab.addEventListener(
    'wheel',
    (e) => {
        if (shown?.style !== 'island' || !fab.querySelector('.dyn') || Date.now() - dyWheelAt < 350) {
            return;
        }
        const acts = dyActivities(shown);
        if (acts.length < 2) {
            return;
        }
        const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (Math.abs(d) < 8) {
            return;
        }
        e.preventDefault();
        dyWheelAt = Date.now();
        const at = Math.max(0, acts.findIndex((a) => a.id === dySel));
        dySel = acts[(at + (d > 0 ? 1 : acts.length - 1)) % acts.length].id;
        lastButton = '';
        drawButton(shown);
    },
    { passive: false },
);

/** The live times in the island (a countdown, the time since a task began, a track's place) move each second in place. */
setInterval(() => {
    for (const el of document.querySelectorAll('[data-until]')) {
        el.textContent = dyClock((Number(el.dataset.until) - Date.now()) / 1000);
    }
    // The resting pill's words turn every six seconds (0.8.64, the owner: "weather, date or time switching, not a static
    // hi"): a soft fade, words swapped while hidden, never cut.
    const rot = document.querySelector('[data-rotate]');
    if (rot && shown) {
        const step = homeSteps(shown)[homeAt % homeSteps(shown).length];
        if (++homeTick >= step.secs) {
            homeTick = 0;
            homeAt = (homeAt + 1) % homeSteps(shown).length;
            const text = homeLine(shown, true);
            rot.classList.add('swap');
            setTimeout(() => {
                rot.textContent = text;
                rot.classList.remove('swap');
            }, 220);
        } else if (step.kind === 'time') {
            // The time stays right while it shows.
            const t = homeLine(shown);
            if (rot.textContent !== t && !rot.classList.contains('swap')) {
                rot.textContent = t;
            }
        }
    }
    const clock = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    for (const el of document.querySelectorAll('[data-dyclock]')) {
        if (el.textContent !== clock) {
            el.textContent = clock;
        }
    }
    for (const el of document.querySelectorAll('[data-ruler]')) {
        const total = Number(el.dataset.total) || 1;
        const left = el.dataset.left !== undefined ? Number(el.dataset.left) : Number(el.dataset.ends) - Date.now();
        const on = Math.round((RULER_TICKS - 1) * Math.max(0, Math.min(1, 1 - left / total)));
        el.querySelectorAll('i').forEach((t, i) => t.classList.toggle('on', i <= on));
    }
    for (const el of document.querySelectorAll('[data-since]')) {
        el.textContent = dyClock((Date.now() - Number(el.dataset.since)) / 1000);
    }
    const m = shown?.media;
    // Music paused a while steps back now, not at the next report from main.
    if (shown?.style === 'island' && !shown.companion && m?.paused && !m.playing && m.pausedSince && Date.now() - m.pausedSince > PAUSED_BACK_MS && dyPausedSeen !== m.pausedSince && !document.body.classList.contains('over')) {
        lastButton = '';
        drawButton(shown);
    }
    if (m && m.playing && m.end > 0 && m.at) {
        const pos = Math.min(m.end, m.position + (Date.now() - m.at) / 1000);
        document.querySelectorAll('[data-mpos]').forEach((el) => (el.textContent = dyClock(pos)));
        document.querySelectorAll('[data-mleft]').forEach((el) => (el.textContent = `-${dyClock(m.end - pos)}`));
        document.querySelectorAll('[data-mbar]').forEach((el) => el.setAttribute('width', String(Math.round((pos / m.end) * 100))));
    }
}, 1000);

function islandHtml(p) {
    if (p.companion) {
        return companionIslandHtml(p);
    }
    // The desktop's Dynamic Island (0.8.49); the first question and Fyx's own answers keep their card.
    if (!p.ask && !p.reply) {
        return dynIslandHtml(p);
    }
    const st = p.now.status;
    const b = (a, label, solid = false) => `<button class="fibtn${solid ? ' solid' : ''}" data-do="${a}">${label}</button>`;
    // At rest it says what is next (Fyx's line, else the day's count), not just its name.
    let title = p.line || (p.total ? `${p.done} of ${p.total} done today` : 'Fyx');
    let line = 'Click to ask, or jot a note';
    let chip = '';
    // At rest: a note (the bar, ready to type) and the day. Nothing else asks for a press until something needs one.
    let acts = `${b('ask', 'Note', true)}${b('today', 'Today')}`;
    let opens = false;
    if (p.ask) {
        // Asked once, the first time: is this wanted at all? No need clears it.
        title = 'I stay as a thin line up here. Point at it to open me.';
        line = 'How much should I tell you? Everything that matters, or just the agent and what is playing.';
        acts = `${b('isle:keep', 'Keep me posted', true)}${b('isle:no', 'Just the basics')}`;
        opens = true;
    } else if (p.reply) {
        // Fyx's answer to a moment, for a few seconds.
        title = p.reply.title;
        line = p.reply.line || '';
        acts = '';
        opens = true;
    } else if (p.flash) {
        // An important mail, in the island instead of a strip of its own.
        title = p.flash.title;
        line = p.flash.text;
        chip = '<span class="fichip">New</span>';
        acts = b('flash', 'Open it', true);
        opens = true;
    } else if (p.moment) {
        // A moment of the day: its line and at most two answers; the × is "not now".
        title = p.moment.title;
        line = p.moment.line || '';
        acts = (p.moment.actions || []).slice(0, 2).map((x) => b(`m:${x.a}`, esc(x.label), x.solid)).join('');
        opens = true;
    } else if (p.media?.playing && st?.state !== 'working') {
        // Playing: what and from where, its play/pause at hand, and the full controls when pointed at.
        title = p.media.title;
        line = [p.media.artist, p.media.app].filter(Boolean).join(' · ');
        chip = `<button class="fimb small" data-do="media:playpause" title="Pause" aria-label="Pause">${MEDIA_ICONS.pause}</button>`;
        acts = mediaControls(p.media);
    } else if (st?.state === 'working') {
        title = st.task;
        line = st.doing || 'FreeAgentCoder is on it';
        const pct = st.estimate ? Math.max(4, Math.round(estimatePct(st))) : 0;
        chip = `<svg class="firing${pct ? '' : ' spin'}" viewBox="0 0 36 36" aria-hidden="true"><circle class="trk" cx="18" cy="18" r="15"/><circle class="arc" cx="18" cy="18" r="15" pathLength="100" stroke-dasharray="${pct || 26} 100"/></svg>`;
        acts = `${b('open', 'Open', true)}${b('stop', 'Stop')}`;
    } else if (st?.state === 'waiting') {
        title = st.approval?.label || 'FreeAgentCoder needs your OK';
        line = st.task;
        chip = '<span class="fichip warn">Your OK</span>';
        acts = `${b('allow', 'Allow', true)}${b('deny', 'Deny')}`;
        opens = true;
    } else if (st && ['done', 'failed', 'paused', 'stopped'].includes(st.state)) {
        title = st.task;
        line = AGENT_STATE[st.state] || '';
        chip = `<span class="fichip${st.state === 'done' ? ' ok' : ''}">${esc(AGENT_STATE[st.state] || '')}</span>`;
        acts = st.preview ? `${b('preview', 'See it', true)}${b('open', 'Review')}` : b('open', 'Open', true);
    }
    // Paused with nothing else on: what was playing, ready to go on.
    if (!opens && !st && p.media?.paused && !chip) {
        title = p.media.title;
        line = [p.media.artist, p.media.app].filter(Boolean).join(' · ');
        chip = `<button class="fimb small" data-do="media:playpause" title="Play" aria-label="Play">${MEDIA_ICONS.play}</button>`;
        acts = mediaControls(p.media);
    }
    // Said it, then folded (main.js, after six seconds): small again with a badge that something waits; pointed at, it
    // opens with its buttons. The first question stays open until answered.
    if (p.folded && opens && !p.ask && !p.reply) {
        opens = false;
        if (!chip) {
            chip = `<span class="fichip${st?.state === 'waiting' && !p.moment && !p.flash ? ' warn' : ''}">${p.flash ? 'New' : st?.state === 'waiting' && !p.moment ? 'Your OK' : '1'}</span>`;
        }
    }
    // The ×: "not now" on a moment, else hide the island for two hours. Never while an OK is waiting.
    const hide = st?.state === 'waiting' && !p.moment ? '' : `<button class="fix" data-do="${p.moment ? 'm:close' : 'hide2h'}" title="${p.moment ? 'Not now' : 'Hide for 2 hours'}" aria-label="${p.moment ? 'Not now' : 'Hide for 2 hours'}">×</button>`;
    // At rest it is a thin line at the top (0.8.40): its colour says what waits; it grows into the island when pointed at or
    // when something arrives (the owner, 23 Nov: a capsule sitting on the tabs felt like an obstacle to anyone new).
    const signal = p.flash || p.moment ? 'new' : st?.state === 'waiting' ? 'ok' : st?.state === 'working' ? 'work' : p.media?.playing ? 'play' : '';
    return `<span class="fisle${opens ? ' open' : ' rest'}" data-signal="${signal}"><span class="fiface">${sphere('small')}</span><span class="fitext"><b>${esc(title)}</b><span>${esc(line)}</span></span>${chip}${hide}</span>${acts ? `<span class="fiacts${opens ? ' open' : ''}">${acts}</span>` : ''}`;
}

function drawButton(p) {
    const st = p.now.status;
    if (p.style === 'island') {
        const inner = islandHtml(p);
        if (inner !== lastButton) {
            lastButton = inner;
            fab.innerHTML = inner;
            botEyes();
        }
        fab.setAttribute('aria-label', st ? `Fyx: ${AGENT_STATE[st.state] || ''}` : 'Fyx');
        // No tooltip on the island: it covered the tabs under it (23 Nov).
        fab.removeAttribute('title');
        return;
    }
    // A × on hover hides it for two hours (the owner, 14 Nov: no way to close or hide it was found; the menu's choices were
    // a right-click away). Not while the agent waits for an OK: that must stay in sight.
    // Beside VS Code the × closes Fyx: it stays until the person closes it, and comes back when VS Code starts again.
    const hide = st?.state === 'waiting' ? '' : p.companion
        ? '<button class="fhide" type="button" tabindex="-1" title="Close Fyx (back when VS Code starts again)" aria-label="Close Fyx">×</button>'
        : '<button class="fhide" type="button" tabindex="-1" title="Hide for 2 hours (right-click for more)" aria-label="Hide the Fyx button for 2 hours">×</button>';
    let inner = `<span class="fface">${faceFor(p)}${ringFor(st, p.color === 'material')}${st?.state === 'waiting' ? '<span class="fbadge">1</span>' : ''}${hide}</span>`;
    if (p.style === 'bar') {
        const [title, line] = barLines(p);
        // The flash's title is already safe; the clock's is the time.
        inner += `<span class="ftxt${p.flash ? ' fflash' : ''}"><b ${p.flash ? '' : 'data-clock'}>${p.flash ? title : esc(title)}</b><span title="${esc(line.replace(/<[^>]*>/g, ''))}">${line}</span></span>`;
    }
    // Drawn again only when it looks different: opening the menu does not restart its ripple, turn or tick.
    if (inner !== lastButton) {
        lastButton = inner;
        fab.innerHTML = inner;
    }
    fab.setAttribute('aria-label', st ? `Fyx: ${AGENT_STATE[st.state] || ''}` : 'Fyx');
    fab.title = st ? st.task : `Fyx${p.barKeys ? ` · ${p.barKeys}` : ''}`;
}

const action = (a, label, kind = '') => `<button class="bbtn ${kind}" data-do="${a}">${label}</button>`;

function statusTile(st) {
    const rows = {
        working: () => `<div class="hmeta"><span>Step ${st.steps + 1} · <span data-since="${st.startedAt}">${sinceText(st.startedAt)}</span></span>${st.estimate ? `<span data-left>${esc(leftText(st))}</span>` : ''}</div>${st.doing ? `<div class="hmeta"><span class="fdoing">${esc(st.doing)}</span></div>` : ''}<div class="hrow">${action('open', 'Open', 'solid')}${action('stop', 'Stop')}</div>`,
        waiting: () => `<div class="hmeta hask">${esc(st.approval?.label || 'It needs your OK to go on.')}</div><div class="hrow">${action('allow', 'Allow', 'solid')}${st.approval && !st.approval.dangerous ? action('allow-rest', 'Allow all') : ''}${action('deny', 'Deny')}</div>`,
        done: () => `<div class="hmeta"><span>In ${esc(durText(st))}${st.files ? ` · ${st.files} file${st.files === 1 ? '' : 's'} changed` : ''}</span></div><div class="hrow">${st.preview ? action('preview', 'See it', 'solid') : ''}${action('open', 'Review', st.preview ? '' : 'solid')}</div>`,
        paused: () => `<div class="hmeta"><span>After ${esc(durText(st))}</span></div><div class="hrow">${action('continue', 'Continue', 'solid')}${action('open', 'Look')}</div>`,
    }[st.state] || (() => `<div class="hmeta"><span>After ${esc(durText(st))}</span></div><div class="hrow">${action('open', 'Look in VS Code', 'solid')}</div>`);
    return `<div class="bt hero ${esc(st.state)}"><div class="htop"><span class="hbadge"><i></i>${esc(AGENT_STATE[st.state] || '')}</span>${st.project ? `<span class="hproj">${esc(st.project)}</span>` : ''}</div><div class="htitle" title="${esc(st.task)}">${esc(st.task)}</div>${rows()}</div>`;
}

function drawMenu(p) {
    const st = p.now.status;
    const tile = (a, icon, label, sub = '') => `<button class="ft" data-do="${a}" role="menuitem"><span class="fti">${icon}</span><b>${label}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</button>`;
    // Fyx beside VS Code: the task, VS Code and the full Fyx, and Close (it comes back when VS Code starts again).
    if (p.companion) {
        menu.innerHTML = `${st ? statusTile(st) : `<div class="bt hero idle"><div class="htop"><span class="hbadge"><i></i>Dev exclusive</span></div><div class="htitle">Fyx is beside VS Code</div><div class="hmeta"><span>It follows your task over any app.</span></div></div>`}
        <div class="fgrid two">${tile('vscode', ICONS.code, 'VS Code')}${tile('getfyx', ICONS.plus, 'Get Fyx', 'for desktop')}</div>
        <div class="ffoot"><button data-do="quit">Close Fyx</button></div>`;
        return;
    }
    menu.innerHTML = `${st ? statusTile(st) : ''}
        <div class="fask"><button class="fsay" data-do="talk" role="menuitem">${ICONS.mic}Talk</button><button class="fsay soft" data-do="ask" role="menuitem">${ICONS.keys}Type</button></div>
        <div class="fgrid">${tile('mail', ICONS.chat, 'Mail')}${tile('show', ICONS.scan, 'Show it')}${tile('today', ICONS.list, 'Today', p.total ? `${p.done}/${p.total}` : '')}
          ${tile('vscode', ICONS.code, 'VS Code')}${tile('newtask', ICONS.plus, 'New task')}${tile('settings', ICONS.gear, 'Settings')}</div>
        <div class="ffoot"><button data-do="hide2h">Hide for 2 hours</button><button data-do="tomorrow">Until tomorrow</button><button data-do="off">Turn off</button></div>`;
}

function apply(p) {
    shown = p;
    applyLook(p.theme, p.accent, p.palette, p.corners);
    // Material's button in the person's own colour when they chose one (Settings, Your colour), else Material's purple.
    if (/^#[0-9a-f]{6}$/i.test(p.accent || '')) {
        document.body.style.setProperty('--fab-accent', p.accent);
    } else {
        document.body.style.removeProperty('--fab-accent');
    }
    const body = document.body;
    body.dataset.state = p.now.status?.state || 'idle';
    body.dataset.color = p.color;
    body.dataset.style = p.style;
    body.dataset.h = p.h;
    body.dataset.v = p.v;
    body.classList.toggle('open', !!p.open);
    body.style.setProperty('--fsize', `${p.size}px`);
    body.style.setProperty('--fw', `${p.style === 'bar' ? p.barWidth : p.size}px`);
    body.style.setProperty('--fop', String((p.opacity ?? 100) / 100));
    drawButton(p);
    fillHandle(p.now.status);
    menu.hidden = !p.open;
    if (p.open) {
        drawMenu(p);
        const height = menu.offsetHeight;
        if (height !== lastHeight) {
            lastHeight = height;
            window.fyx.floatHeight(height);
        }
    }
    requestAnimationFrame(() => window.fyx.painted());
}

window.fyx.onFloat(apply);

// Only the button itself takes the mouse while closed: round it, clicks reach the app underneath (main.js watches).
window.fyx.onFloatOver((over) => {
    if (!over) {
        dyShut = false;
    }
    document.body.classList.toggle('over', !!over && !dyShut);
    // Opened up, the robot says hello.
    if (over && !dyShut && botMay()) {
        const mood = document.querySelector('.fisle.dyn .dybot')?.dataset.mood;
        botMove(mood === 'done' ? 'laugh' : mood === 'work' || mood === 'finish' ? 'type' : mood === 'music' ? 'nod' : 'wave');
    }
    if (over && dyHint && shown?.style === 'island') {
        hintSeen(dyHint);
    }
    if (!over) {
        tiltTo(0, 0);
    }
});

/**
 * Material's button in 3D (the owner, 22 Nov: "a 3D kind of feel"): it tilts a little towards where the pointer is, its
 * icon floating above it, sinks in where it is pressed with Material's ripple from that point, and springs back.
 */
let tiltFrame = 0;
function tiltTo(x, y) {
    cancelAnimationFrame(tiltFrame);
    tiltFrame = requestAnimationFrame(() => {
        fab.style.setProperty('--tx', x.toFixed(3));
        fab.style.setProperty('--ty', y.toFixed(3));
    });
}
function pointerAt(e) {
    const r = (fab.querySelector('.mfab') || fab).getBoundingClientRect();
    const clamp = (v) => Math.max(-1, Math.min(1, v));
    return { x: clamp(((e.clientX - r.left) / r.width) * 2 - 1), y: clamp(((e.clientY - r.top) / r.height) * 2 - 1), r };
}
fab.addEventListener('pointermove', (e) => {
    if (shown?.color === 'material' && !shown.open && !press?.moved) {
        const { x, y } = pointerAt(e);
        tiltTo(x, y);
    }
});
fab.addEventListener('pointerleave', () => tiltTo(0, 0));
function ripple(e) {
    const layer = fab.querySelector('.mlayer');
    if (!layer) {
        return;
    }
    const r = layer.getBoundingClientRect();
    const size = Math.max(r.width, r.height) * 2.4;
    const dot = document.createElement('span');
    dot.className = 'mripple';
    dot.style.setProperty('width', `${size}px`);
    dot.style.setProperty('height', `${size}px`);
    dot.style.setProperty('left', `${e.clientX - r.left - size / 2}px`);
    dot.style.setProperty('top', `${e.clientY - r.top - size / 2}px`);
    layer.append(dot);
    setTimeout(() => dot.remove(), 650);
}
fab.addEventListener('pointerdown', (e) => {
    if (e.button === 0 && shown?.color === 'material' && !e.target.closest('.fhide')) {
        const { x, y } = pointerAt(e);
        tiltTo(x, y);
        ripple(e);
    }
});

// Going as the pill comes out of the same place: it shrinks into its spot rather than blinking out.
window.fyx.onFloatOut?.(() => {
    document.body.classList.remove('in');
    document.body.classList.add('out');
    // Left the island with the edit panel open: it closes, so the island never stays stuck open (0.8.67).
    if (dyEdit) {
        dyEdit = false;
        redrawIsland();
    }
});

// Not in use, it slides out past the edge of its own window, which is the edge of the screen: no window moves.
window.fyx.onFloatTuck((on) => document.body.classList.toggle('tucked', !!on));

// Coming out: it arrives, rather than just being there.
window.fyx.onFloatIn(() => {
    document.body.classList.remove('in', 'out');
    void document.body.offsetWidth;
    document.body.classList.add('in');
});

fab.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) {
        return;
    }
    // The island: its buttons do their one thing; a press on the rest of it opens the bar, ready to type. It is not dragged.
    if (shown?.style === 'island') {
        e.stopPropagation();
        // The stack: a press on the bubble or a dot brings that activity forward, here, without a trip to main (0.8.49).
        const pick = e.target.closest('[data-sel]');
        if (pick) {
            dySel = pick.dataset.sel;
            lastButton = '';
            drawButton(shown);
            return;
        }
        // The edit panel: the gear opens it, Done closes it, both here without a trip to main (0.8.67).
        const ed = e.target.closest('[data-edit]');
        if (ed) {
            dyEdit = ed.dataset.edit === '1';
            lastButton = '';
            drawButton(shown);
            return;
        }
        const vol = e.target.closest('[data-vol]');
        if (vol) {
            volPress = { rect: vol.getBoundingClientRect(), id: e.pointerId };
            fab.setPointerCapture(e.pointerId);
            setVolume(volumeAt(e.clientX), true);
            return;
        }
        const button = e.target.closest('[data-do]');
        if (button?.dataset.do === 'dy:close') {
            dyShut = true;
            document.body.classList.remove('over');
            redrawIsland();
            return;
        }
        if (!button && fab.querySelector('.dyn')) {
            islandPress = { x: e.screenX, moved: false, onBot: !!e.target.closest('.dybot') };
            fab.setPointerCapture(e.pointerId);
            return;
        }
        // A press on the island opens (or folds) its card, beside VS Code and on the desktop alike (0.8.49); the card's
        // Note button opens the bar, ready to type.
        // On the desktop a press does nothing more than pointing does (0.8.54, the owner, 29 Nov: "clicking keeps it big, we
        // do not need that"): the card is there while pointed at, and its buttons do their thing.
        if (!button && fab.querySelector('.dyn')) {
            return;
        }
        void window.fyx.floatAct(button ? button.dataset.do : shown?.companion ? 'pin' : shown?.flash ? 'flash' : 'ask');
        return;
    }
    if (e.target.closest('.fhide')) {
        e.stopPropagation();
        void window.fyx.floatAct(shown?.companion ? 'quit' : 'hide2h');
        return;
    }
    window.fyx.pressed('button down');
    fab.setPointerCapture(e.pointerId);
    press = { x: e.screenX, y: e.screenY, moved: false };
    document.body.classList.add('pressed');
});
/** The volume bar under the pointer, and the island being slid along the top (0.8.56). */
let volPress = null;
let volSentAt = 0;
let islandPress = null;
const volumeAt = (x) => (volPress ? Math.round(Math.max(0, Math.min(1, (x - volPress.rect.left) / volPress.rect.width)) * 100) : 0);
function setVolume(level, now = false) {
    document.querySelectorAll('[data-volfill]').forEach((r) => r.setAttribute('width', String(level)));
    document.querySelectorAll('[data-voln]').forEach((n) => (n.textContent = `${level}%`));
    if (now || Date.now() - volSentAt > 90) {
        volSentAt = Date.now();
        void window.fyx.floatAct(`vol:set:${level}`);
    }
}
fab.addEventListener('pointermove', (e) => {
    if (volPress) {
        setVolume(volumeAt(e.clientX));
        return;
    }
    if (islandPress && !islandPress.moved && Math.abs(e.screenX - islandPress.x) > 6) {
        islandPress.moved = true;
        document.body.classList.add('dragging');
        window.fyx.floatDrag('island-start');
    }
});
const islandLetGo = (e) => {
    if (volPress) {
        setVolume(volumeAt(e.clientX), true);
        volPress = null;
    }
    if (islandPress) {
        if (islandPress.moved) {
            document.body.classList.remove('dragging');
            window.fyx.floatDrag('island-end');
        } else if (islandPress.onBot && botMay()) {
            botPoke();
        }
        islandPress = null;
    }
};
fab.addEventListener('pointerup', islandLetGo);
// Slid aside and wanted back: a double-click on the island puts it in the middle again (0.8.57).
fab.addEventListener('dblclick', (e) => {
    if (shown?.style === 'island' && fab.querySelector('.dyn') && !e.target.closest('[data-do], [data-sel], [data-vol]')) {
        void window.fyx.floatAct('island:center');
    }
});
fab.addEventListener('pointercancel', islandLetGo);
fab.addEventListener('pointermove', (e) => {
    if (!press || press.moved || shown?.open || Math.hypot(e.screenX - press.x, e.screenY - press.y) < 5) {
        return;
    }
    press.moved = true;
    document.body.classList.add('dragging');
    window.fyx.floatDrag('start');
});
const letGo = (cancelled) => {
    if (!press) {
        return;
    }
    const { moved } = press;
    press = null;
    window.fyx.pressed(moved ? 'button dragged' : cancelled ? 'button press cancelled' : 'button up');
    document.body.classList.remove('pressed', 'dragging');
    if (moved) {
        window.fyx.floatDrag('end');
    } else if (!cancelled) {
        // Material's button: the mark gives a quarter turn as it opens.
        const face = fab.querySelector('.mfab');
        if (face) {
            face.classList.remove('turn');
            void face.offsetWidth;
            face.classList.add('turn');
            setTimeout(() => face.classList.remove('turn'), 720);
        }
        // A press goes straight to asking. The menu is a right-click away. Beside VS Code there is no asking: a press opens it.
        void window.fyx.floatAct(shown?.flash ? 'flash' : shown?.open || shown?.companion ? 'toggle' : 'siri');
    }
};
fab.addEventListener('pointerup', () => letGo(false));
fab.addEventListener('pointercancel', () => letGo(true));
fab.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (shown?.style !== 'island') {
        void window.fyx.floatAct('toggle');
    }
});
fab.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        void window.fyx.floatAct('toggle');
    }
});
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        void window.fyx.floatAct('close');
    }
});
menu.addEventListener('click', (e) => {
    const el = e.target.closest('[data-do]');
    if (el) {
        void window.fyx.floatAct(el.dataset.do);
    }
});

setInterval(() => {
    document.querySelectorAll('[data-clock]').forEach((el) => {
        const text = clockNow();
        if (el.textContent !== text) {
            el.textContent = text;
        }
    });
    const st = shown?.now.status;
    if (st?.state !== 'working') {
        return;
    }
    document.querySelectorAll('[data-since]').forEach((el) => (el.textContent = sinceText(Number(el.dataset.since))));
    document.querySelectorAll('[data-left]').forEach((el) => (el.textContent = leftText(st) || el.textContent));
    if (st.estimate) {
        fab.querySelector('.arc')?.setAttribute('stroke-dasharray', `${estimatePct(st).toFixed(1)} 100`);
        fillHandle(st);
    }
}, 1000);

// Passing over the island: it fades almost away so what is under it can be seen and clicked (main.js decides).
window.fyx.onFloatGhost?.((on) => document.body.classList.toggle('ghost', on));

// What is behind it (main.js reads the screen round it): it stands out from that, light on dark, dark on light, a strong
// colour of its own on a strong colour (0.8.43).
window.fyx.onFloatContrast?.((pick) => {
    if (!pick || !/^#[0-9a-f]{6}$/i.test(pick.line || '') || !/^#[0-9a-f]{6}$/i.test(pick.edge || '')) {
        return;
    }
    document.body.dataset.bg = ['dark', 'light', 'color'].includes(pick.mode) ? pick.mode : 'light';
    document.body.style.setProperty('--fc-line', pick.line);
    document.body.style.setProperty('--fc-edge', pick.edge);
});

// The island tells main.js its real size, so only the island itself takes the mouse (the window is wider than it).
if (window.ResizeObserver) {
    new ResizeObserver(() => {
        if (shown?.style === 'island') {
            const r = fab.getBoundingClientRect();
            // The capsule's own height too: its upper half is left to the tabs under it.
            window.fyx.islandBox?.(r.width, r.height, fab.querySelector('.fisle')?.getBoundingClientRect().height || 44);
        }
    }).observe(fab);
}
