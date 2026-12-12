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

/** The resting pill's width at the 0.8.69 scale: 155 since 6 Dec (was 126). lib/notch.js REST_BASE_W and float.css --pw say the same; test/notch.test.js checks. */
const REST_PILL = 155;
/** Room kept for the rotating line beside the face, at the 0.8.69 scale (a wide face, like a name, grows the pill instead of the line). */
const REST_TEXT_MIN = 64;
/** The kinds that are notices: their pill widens to an icon and a short title, within the soft cap. */
const NOTICE_KINDS = new Set(['mail', 'moment', 'remind']);
/** Small words a short title never ends on. */
const HANGING = new Set(['a', 'an', 'the', 'at', 'in', 'on', 'to', 'of', 'for', 'and', 'or', 'by', 'with', 'is', 'are', 'you', 'your']);
/** A notice's first sentence, without its closing mark: "Your interview starts in 5 min. Good luck!" says "Your interview starts in 5 min". */
const firstSentence = (s) => {
    const t = String(s || '').trim();
    const m = /^(.{8,}?[.!?])\s/.exec(t);
    return (m ? m[1] : t).replace(/[.!?]+$/, '');
};
/** A moment's title for the pill: "Your interview starts in 12 min. Good luck!" says "Interview in 12 min"; any other is its first sentence. */
const momentShort = (title) => {
    const t = firstSentence(title);
    const m = /\b(?:your\s+)?([a-z]+)\s+(?:starts\s+|is starting\s+)?in\s+(\d+)\s*min/i.exec(t);
    return m ? `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} in ${m[2]} min` : t;
};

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

/*
 * The island's shared pieces (Apple look, 5 Dec 2026, design/APPLE-LOOK.md): every island, desktop or beside VS Code, is one
 * black capsule with the same parts. Compact: a 24 px leading element, one line of text, a trailing 20 px element (a ring,
 * a waveform, a tick). Pointed at: the card, with a header row, then its sections. Idle: a thin black capsule, nothing in it.
 */
const dyBtn = (a, label, solid = false) => `<button class="fibtn${solid ? ' solid' : ''}" data-do="${a}">${label}</button>`;
/** A 24 px icon in the leading or trailing slot, in a state colour; `fill` for the filled glyphs (play, pause). */
const dyI = (tone, svg, fill = false) => `<span class="dyi ${tone}${fill ? ' fill' : ''}">${svg}</span>`;
/** The card's 44 px tile for a thing that is not Fyx's own face. */
const dyArt = (tone, svg) => `<span class="dyico ${tone}">${svg}</span>`;
/** A notice's two answers in the hover card: "Got it" (it never comes back) and "Add to priority" (onto Fyx's own today list). Only the kind goes to main.js. */
const dyNoticeBtns = (kind, solidGot = false) => `<span class="dyctl note">${dyBtn(`n:got:${kind}`, 'Got it', solidGot)}${dyBtn(`n:prio:${kind}`, 'Add to priority')}</span>`;
/** The card's 44 px slot for Fyx's face, drawn straight on the black. */
const dyFace = (mark) => `<span class="dyico face">${mark}</span>`;
/** The compact line: a 13/600 title and, only if it fits whole, a 12/400 grey second part on the same line. */
const dyText = (t1, t2 = '', short = '') => `<span class="dyxi"><b${short && short !== t1 ? ` data-short="${esc(short)}"` : ''}>${esc(t1)}</b>${t2 ? `<span class="dyt2">${esc(t2)}</span>` : ''}</span>`;
/** A path is said as its file name ("Navbar.tsx", not "src/components/Navbar.tsx"): a word is never cut to fit. */
const baseName = (s) => String(s || '').replace(/\S*[\\/]([^\\/\s]+)/g, '$1');
/** A track's title without its brackets and its " - Remastered" tail, for the compact line when the whole does not fit. */
const shortTitle = (s) => String(s || '').replace(/\s*[(\[][^)\]]*[)\]]/g, '').replace(/\s+[-–—|]\s+.*$/, '').trim() || String(s || '');
/** The 20 px ring in the trailing slot: 2.5 px stroke; it turns only while the agent works with nothing to count. */
const dyRing = (pct, tone, spin = false) =>
    `<svg class="dyring ${tone}${spin ? ' spin' : ''}" viewBox="0 0 20 20" aria-hidden="true"><circle class="trk" cx="10" cy="10" r="8.75"/><circle class="arc" cx="10" cy="10" r="8.75" pathLength="100" stroke-dasharray="${spin ? 28 : Math.max(0, Math.min(100, Math.round(pct)))} 100"/></svg>`;
/** The expanded card's progress bar: 3 px, inside the island's padding. */
const dyBar = (pct, tone, attr = '') => `<svg class="dybar ${tone}" viewBox="0 0 100 3" preserveAspectRatio="none" aria-hidden="true"><rect class="t" width="100" height="3" rx="1.5"/><rect class="f" ${attr} width="${Math.max(0, Math.min(100, Math.round(pct)))}" height="3" rx="1.5"/></svg>`;

/**
 * One island, from its parts. `sel` is the activity (compact lead, text, trail; card head and rest); `o.opens` holds it open
 * (an OK, a mail, a pinned one); `o.menu` adds the 28 px menu button to the card's header (Fyx's own island, not VS Code's).
 */
function isleHtml(sel, o = {}) {
    const idle = !sel.live;
    // At rest with nothing live the island is never blank (the owner: like an iPhone's compact island): Fyx's face at its left
    // end and ONE glanceable thing at its right (o.glance, see dyGlance).
    const glance = idle && o.glance ? `<span class="dyc"><span class="dyl">${o.glance.lead}</span><span class="dyx"></span>${o.glance.trail ? `<span class="dyr${o.glance.rot ? ' rot' : ''}">${o.glance.trail}</span>` : ''}</span>` : '';
    const cls = `fisle dyn${o.opens ? ' open' : ' rest'}${idle ? ' idle' : ' live'}${sel.trail ? '' : ' notrail'}${glance ? ' glance' : ''}${o.pend ? ' pend' : ''}`;
    const compact = idle ? glance : `<span class="dyc"><span class="dyl">${sel.lead}</span><span class="dyx">${sel.text}</span>${sel.trail ? `<span class="dyr">${sel.trail}</span>` : ''}</span>`;
    const h = sel.head;
    const menu = o.menu ? `<button class="dymenu" data-edit="1" title="Island menu" aria-label="Island menu">${DY.grid}</button>` : '';
    const head = `<span class="dyrow">${h.art}<span class="dyt"><b>${esc(h.title)}</b>${h.sub ? `<span>${esc(h.sub)}</span>` : ''}</span>${h.end || ''}${menu}</span>`;
    const hint = o.hint ? `<span class="dyhint">${esc(o.hint)}</span>` : '';
    return `<span class="dystack"><span class="${cls}" data-tone="${sel.tone}" data-kind="${sel.id}">${compact}<span class="dye">${head}${sel.rest || ''}${o.dots || ''}${hint}</span></span></span>`;
}

/**
 * The island beside VS Code (the portable Fyx, 0.8.44): only ever FreeAgentCoder's work, never the person's day. It is always
 * a small capsule that says the task live (never the thin line), the card when pointed at or pinned, the same capsule as
 * on the desktop (Apple look, 5 Dec 2026).
 */
function companionIslandHtml(p) {
    const st = p.now.status;
    let title = 'Ready';
    let line = p.now.project ? `${p.now.project}: start a task, I follow it here` : 'Start a task in VS Code: I follow it here';
    let acts = dyBtn('vscode', 'Open VS Code', true);
    let tone = 'white';
    if (st?.state === 'working') {
        const plan = st.plan && st.plan.total ? st.plan : null;
        title = st.task;
        line = plan ? `Step ${Math.min(plan.done + 1, plan.total)} of ${plan.total}${plan.now ? ` · ${baseName(plan.now)}` : st.doing ? ` · ${baseName(st.doing)}` : ''}` : baseName(st.doing) || 'FreeAgentCoder is on it';
        acts = `${dyBtn('vscode', 'Open', true)}${dyBtn('card', 'Details')}${dyBtn('stop', 'Stop')}`;
        tone = 'green';
    } else if (st?.state === 'waiting') {
        title = st.approval?.label || 'FreeAgentCoder needs your OK';
        line = st.task;
        acts = `${dyBtn('allow', 'Allow', true)}${dyBtn('deny', 'Deny')}`;
        tone = 'orange';
    } else if (st && ['done', 'failed', 'paused', 'stopped'].includes(st.state)) {
        title = st.task;
        line = AGENT_STATE[st.state] || '';
        acts = st.preview ? `${dyBtn('preview', 'See it', true)}${dyBtn('vscode', 'Review')}${dyBtn('card', 'Details')}` : `${dyBtn('vscode', 'Open', true)}${dyBtn('card', 'Details')}`;
        tone = st.state === 'done' ? 'green' : st.state === 'paused' ? 'orange' : 'red';
    }
    // An OK opens it by itself; pointed at or pressed, it opens as the task's controls and a second press folds it.
    const opens = st?.state === 'waiting' || !!p.pinned;
    const state = st?.state || 'ready';
    const plan = state === 'working' && st.plan && st.plan.total ? st.plan : null;
    const pct = state === 'working' ? (plan ? Math.max(6, Math.round((plan.done / plan.total) * 100)) : st.estimate ? Math.max(4, Math.round(estimatePct(st))) : 0) : state === 'done' ? 100 : 0;
    const took = st?.startedAt ? Math.max(0, Math.round((Date.now() - st.startedAt) / 1000)) : 0;
    // Time left from the estimate's upper end, said short in the capsule and in words open; past it, "finishing".
    const leftMin = state === 'working' && st.estimate?.high ? Math.round((st.estimate.high * 60 - took) / 60) : undefined;
    const leftShort = leftMin === undefined ? '' : leftMin >= 1 ? `${leftMin}m` : 'soon';
    const leftWords = leftMin === undefined ? '' : leftMin >= 1 ? `about ${leftMin} min left` : 'finishing';
    const step = plan ? `${Math.min(plan.done + 1, plan.total)}/${plan.total}` : '';
    const word = state === 'working' ? 'Working' : state === 'waiting' ? 'Your OK' : state === 'ready' ? 'Start a task' : state === 'done' && st.endedAt && Date.now() - st.endedAt > 60_000 ? `Done ${Math.round((Date.now() - st.endedAt) / 60_000)}m ago` : { done: 'Done', failed: 'Failed', paused: 'Paused', stopped: 'Stopped' }[state] || 'Fyx';
    if (state === 'ready') {
        title = p.now.project || 'FreeAgentCoder';
        line = 'Start a task in VS Code: its steps and time left show here';
    }
    const trail = state === 'working' ? dyRing(pct, 'green', !pct) : state === 'done' ? dyI('green', DY.check) : state === 'failed' || state === 'stopped' ? dyI('red', DY.x) : '';
    const progress = state === 'working' || state === 'done' ? `<span class="dyprog"><span class="dytime">${esc(step || (state === 'done' ? 'Done' : 'Working'))}</span>${dyBar(pct || 8, tone)}<span class="dytime">${esc(state === 'working' ? leftWords || (took ? dyClock(took) : '') : 'Finished')}</span></span>` : '';
    const end = `${p.pinned ? `<button class="fix" data-do="pin" title="Make it small again" aria-label="Make it small again">${DY.minus}</button>` : ''}<button class="fix" data-do="quit" title="Close Fyx beside VS Code" aria-label="Close Fyx beside VS Code">${DY.x}</button>`;
    const sel = {
        id: 'comp',
        tone,
        live: true,
        lead: dySphere,
        text: dyText(word, state === 'working' ? [step, leftShort].filter(Boolean).join(' · ') : ''),
        trail,
        head: { art: dyFace(dySphere), title, sub: line, end },
        rest: `${progress}<span class="dyctl">${acts}</span>`,
    };
    return isleHtml(sel, { opens });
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
    bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 2h-14z"/><path d="M10 21a2 2 0 0 0 4 0"/></svg>',
    note: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/></svg>',
    shield: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/></svg>',
    dots: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="18" cy="12" r="1.9"/></svg>',
    stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>',
    gear: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 6l-6 6 6 6"/></svg>',
    fwd: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 6l6 6-6 6"/></svg>',
    minus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12"/></svg>',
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
    // Settings (name, weather city and the rest) and "hide for 2 hours" are the two small round buttons in the header.
    return `<div class="dyedit"><div class="dyehead"><b>Island</b><button class="dyeact" data-do="settings" title="More in Settings" aria-label="More in Settings">${DY.gear}</button><button class="dyeact" data-do="hide2h" title="Hide for 2 hours" aria-label="Hide for 2 hours"><i></i></button><button class="dyedone" data-edit="0">Done</button></div>`
        + `<div class="dyesec"><span class="dyelabel">Face</span><div class="dychips">${faces}</div></div>`
        + `<div class="dyesec"><span class="dyelabel">Show in the stack</span><div class="dyswitches">${shows}</div></div></div>`;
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
/** A hint shown in the open card: once each, in grey inside the island (never on the wallpaper); held while the pointer stays. */
let dyHint = '';
let hintHold = '';
const HINTS_KEY = 'fyx.islandHints';
const HINT_TIMES = { switch: 1, basics: 1 };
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
    const b = dyBtn;
    const out = [];
    const close = (a, label) => `<button class="fix" data-do="${a}" title="${label}" aria-label="${label}">${DY.x}</button>`;
    if (st?.state === 'waiting') {
        out.push({
            id: 'ok',
            tone: 'orange',
            live: true,
            lead: dyI('orange', DY.shield),
            text: dyText('Your OK', baseName(st.approval?.label || '')),
            head: { art: dyArt('orange', DY.shield), title: st.approval?.label || 'FreeAgentCoder needs your OK', sub: st.task || '' },
            rest: `<span class="dyctl">${b('deny', 'Deny')}${b('allow', 'Allow', true)}</span>`,
        });
    }
    const charging = !!power && power.charging && Date.now() - powerFlash < POWER_FLASH_MS;
    const lowPower = !!power && !power.charging && power.level <= 20;
    if (charging || lowPower) {
        const tone = charging ? 'green' : 'red';
        out.push({
            id: 'power',
            tone,
            live: true,
            lead: dyI(tone, dyBattery(power.level, charging)),
            text: dyText(charging ? 'Charging' : 'Battery low'),
            trail: dyRing(power.level, tone),
            head: { art: dyArt(tone, dyBattery(power.level, charging)), title: charging ? 'Charging' : 'Battery low', sub: charging ? 'Plugged in' : 'Plug in soon', end: `<span class="dybig ${tone}">${power.level}%</span>` },
        });
    }
    // Notices (6 Dec, the owner: "notifications come across and go"): a mail, a moment of the day, a reminder. Each is LIVE (the
    // pill widens to its icon and a short title) only while it is fresh, about six seconds (main.js says so, p.fresh); then the
    // island is at rest again, and the notice waits as the first card of the stack: pointing at the island opens it, with "Got it"
    // and "Add to priority". The page names only the KIND; main.js finds the notice itself and does the rest.
    const fresh = !!p.fresh;
    if (p.flash && showsCard(p, 'mail')) {
        out.push({
            id: 'mail',
            notice: true,
            tone: 'blue',
            live: fresh,
            lead: dyI('blue', DY.mail),
            text: dyText(p.flash.title),
            head: { art: dyArt('blue', DY.mail), title: p.flash.title, sub: p.flash.text || '', end: close('dy:close', 'Close') },
            rest: `<span class="dyctl">${b('flash', 'Open it', true)}</span>${dyNoticeBtns('mail')}`,
        });
    }
    if (p.moment && showsCard(p, 'moments')) {
        out.push({
            id: 'moment',
            notice: true,
            tone: 'blue',
            live: fresh,
            lead: dyI('blue', DY[p.moment.icon] || DY.cal),
            text: dyText(momentShort(p.moment.title), String(p.moment.badge || p.moment.when || '').slice(0, 10)),
            head: { art: dyArt('blue', DY[p.moment.icon] || DY.cal), title: p.moment.title, sub: p.moment.line || '', end: close('m:close', 'Not now') },
            rest: `${(p.moment.actions || []).length ? `<span class="dyctl">${p.moment.actions.slice(0, 2).map((x) => b(`m:${x.a}`, esc(x.label), x.solid)).join('')}</span>` : ''}${dyNoticeBtns('moment')}`,
        });
    }
    if (p.remind) {
        out.push({
            id: 'remind',
            notice: true,
            tone: 'orange',
            live: fresh,
            lead: dyI('orange', DY.bell),
            text: dyText(p.remind.text),
            head: { art: dyArt('orange', DY.bell), title: p.remind.text, sub: 'Reminder', end: close('dy:close', 'Close') },
            rest: dyNoticeBtns('remind', true),
        });
    }
    const ended = st && ['done', 'failed', 'paused', 'stopped'].includes(st.state);
    if (st && (st.state === 'working' || (ended && Date.now() - (st.endedAt || st.at || 0) < 120_000))) {
        const working = st.state === 'working';
        const plan = working && st.plan && st.plan.total ? st.plan : null;
        const took = st.startedAt ? (Date.now() - st.startedAt) / 1000 : 0;
        const pct = working ? (plan ? Math.max(6, Math.round((plan.done / plan.total) * 100)) : st.estimate ? Math.max(4, Math.round(estimatePct(st))) : 0) : st.state === 'done' ? 100 : 0;
        const left = working && st.estimate?.high ? Math.round((st.estimate.high * 60 - took) / 60) : undefined;
        const step = plan ? `${Math.min(plan.done + 1, plan.total)}/${plan.total}` : '';
        const tone = st.state === 'failed' || st.state === 'stopped' ? 'red' : st.state === 'paused' ? 'orange' : 'green';
        // The short name of the task, or "Working · 4/8": the whole sentence is for the card.
        const short = st.task && st.task.length <= 18 ? st.task : '';
        const word = working ? short || 'Working' : { done: 'Done', failed: 'Failed', paused: 'Paused', stopped: 'Stopped' }[st.state] || '';
        const second = working ? [step, left === undefined ? '' : left >= 1 ? `${left}m` : 'soon'].filter(Boolean).join(' · ') : short;
        // A ring only where it counts something real (a plan or an estimate); with nothing to count the face glyph carries the state
        // (green while it works, float.css), instead of a ring turning for as long as the agent runs (6 Dec: no loops, no rings at rest).
        const trail = working ? (pct ? dyRing(pct, tone) : '') : st.state === 'done' ? dyI('green', DY.check) : st.state === 'paused' ? dyI('orange', MEDIA_ICONS.pause, true) : dyI('red', DY.x);
        const now = baseName(plan?.now || st.doing || '');
        const sub = working ? [plan ? `Step ${Math.min(plan.done + 1, plan.total)} of ${plan.total}` : 'Working', now].filter(Boolean).join(' · ') : AGENT_STATE[st.state] || '';
        const meter = working || st.state === 'done' ? `<span class="dyprog"><span class="dytime" ${working && st.startedAt ? `data-since="${st.startedAt}"` : ''}>${dyClock(took)}</span>${dyBar(pct || 6, tone)}<span class="dytime">${esc(working ? (left === undefined ? step : left >= 1 ? `${left} min left` : 'finishing') : AGENT_STATE[st.state] || '')}</span></span>` : '';
        out.push({
            id: 'agent',
            tone,
            live: true,
            lead: dyMark(agentMood(st)),
            text: dyText(word, second),
            trail,
            head: { art: dyFace(dyMark(agentMood(st))), title: st.task, sub },
            rest: `${meter}<span class="dyctl">${working ? `${b('open', 'Open', true)}${b('stop', 'Stop')}` : st.preview ? `${b('preview', 'See it', true)}${b('open', 'Review')}` : b('open', 'Open', true)}</span>`,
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
                live: true,
                done: true,
                lead: dyI('orange', DY.timer),
                text: dyText('Timer done', f.task),
                trail: dyI('orange', DY.check),
                head: { art: dyArt('orange', DY.timer), title: 'Timer done', sub: f.task },
                rest: `<span class="dyctl">${b(`${go}:stop`, 'OK', true)}</span>`,
            });
        } else {
            const left = f.paused ? f.left / 1000 : (f.endsAt - Date.now()) / 1000;
            const pct = f.total ? Math.max(2, Math.round((1 - (left * 1000) / f.total) * 100)) : 0;
            const pause = `data-do="${go}:${f.paused ? 'resume' : 'pause'}" title="${f.paused ? 'Go on' : 'Pause'}" aria-label="${f.paused ? 'Go on' : 'Pause'}"`;
            const until = f.paused ? '' : `data-until="${f.endsAt}"`;
            out.push({
                id: 'timer',
                tone: 'orange',
                live: true,
                lead: dyI('orange', DY.timer),
                // The time itself, in orange, and "Timer" after it if it fits.
                text: `<span class="dyxi"><b class="orange" ${until}>${dyClock(left)}</b><span class="dyt2">Timer</span></span>`,
                trail: dyRing(pct, 'orange'),
                head: { art: dyArt('orange', DY.timer), title: f.task, sub: f.paused ? 'Paused' : f.own ? 'Timer' : 'Focus', end: `<span class="dybig orange" ${until}>${dyClock(left)}</span>` },
                // The Dynamic Island's expanded timer: three equal buttons (stop, pause or go on, more), what the timer supports.
                rest: `<span class="dyctl trio"><button class="fimb fib3" data-do="${go}:stop" title="Stop" aria-label="Stop">${DY.x}</button><button class="fimb fib3 fill" ${pause}>${f.paused ? MEDIA_ICONS.play : MEDIA_ICONS.pause}</button><button class="fimb fib3 fill" data-edit="1" title="More" aria-label="More">${DY.dots}</button></span>`,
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
        // The track's own picture when Windows gives one (album art, a video's thumbnail: 1.0.12); the note otherwise.
        const pic = typeof m.artUrl === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(m.artUrl) ? m.artUrl : '';
        const art = pic ? `<span class="dyart pic" data-app="${app}"><img src="${pic}" alt=""></span>` : `<span class="dyart" data-app="${app}">${DY.note}</span>`;
        out.push({
            id: 'media',
            tone: 'white',
            live: true,
            // At rest: the app's own tile (24 px), the title, the artist only if it fits whole, and the waveform.
            lead: art,
            text: dyText(m.title, m.artist || '', shortTitle(m.title)),
            trail: m.playing ? dyWave(true) : dyI('dim', MEDIA_ICONS.pause, true),
            head: { art, title: m.title, sub: [m.artist, m.app].filter(Boolean).join(' · '), end: dyWave(m.playing) },
            rest: `<span class="dysec">${known ? `<span class="dyprog"><span class="dytime" data-mpos>${dyClock(pos)}</span>${dyBar((pos / m.end) * 100, 'white', 'data-mbar')}<span class="dytime" data-mleft>-${dyClock(m.end - pos)}</span></span>` : ''}<span class="dyctl media"><button class="fimb" data-do="media:prev" title="Previous" aria-label="Previous">${MEDIA_ICONS.prev}</button><button class="fimb big" data-do="media:playpause" title="${m.playing ? 'Pause' : 'Play'}" aria-label="${m.playing ? 'Pause' : 'Play'}">${m.playing ? MEDIA_ICONS.pause : MEDIA_ICONS.play}</button><button class="fimb" data-do="media:next" title="Next" aria-label="Next">${MEDIA_ICONS.next}</button></span></span>${dyVolume(p)}`,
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
const DY_NAMES = { todos: 'To-dos', clock: 'Clock', ok: 'Your OK', power: 'Battery', mail: 'Mail', moment: 'Moment', remind: 'Reminder', agent: 'FreeAgentCoder', timer: 'Timer', media: 'Music', home: 'Fyx' };

/**
 * Fyx's own card, always one of the stack (0.8.55): a note, today's list and a timer, whatever else is live, so the island
 * is never only the one thing playing. Not live: at rest the island is only its thin capsule.
 */
function dyHome(p) {
    const mood = p.media?.playing ? 'music' : 'idle';
    return {
        id: 'home',
        tone: 'idle',
        live: false,
        head: { art: dyFace(dyMark(mood)), title: p.line || 'Fyx', sub: 'Ask anything, or jot a note', end: `<button class="fix" data-do="dy:close" title="Close" aria-label="Close">${DY.x}</button>` },
        rest: `<span class="dyctl">${dyBtn('ask', 'Note', true)}${dyBtn('today', 'Today')}<button class="fibtn dyhide" data-do="hide2h" title="Hide Fyx for 2 hours" aria-label="Hide Fyx for 2 hours"><i></i>Hide 2h</button></span><span class="dypresets"><span class="dyplabel">${DY.timer}Timer</span>${[1, 5, 10, 25].map((min) => `<button class="dypreset" data-do="timer:start:${min}" title="Start a ${min} minute timer">${min} min</button>`).join('')}</span>${dyVolume(p)}`,
    };
}

/** The day's open to-dos, up to four, each ticked off with one press. */
function dyTodos(p) {
    const left = Math.max(0, (p.total || 0) - (p.done || 0));
    const rows = (p.todos || [])
        .map((t) => `<span class="dytodo"><button class="dytick" data-do="todo:done:${esc(t.id)}" title="Done" aria-label="Mark done: ${esc(t.text)}"></button><span class="dytodot">${esc(t.text)}</span>${t.due ? `<span class="dytodow">${esc(new Date(t.due).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}</span>` : ''}</span>`)
        .join('');
    return {
        id: 'todos',
        tone: 'green',
        live: false,
        head: { art: dyArt('green', DY.list), title: left ? `${left} to do today` : 'Nothing left today', sub: p.total ? `${p.done} of ${p.total} done` : 'Add one with Note' },
        rest: `${rows ? `<span class="dytodos">${rows}</span>` : ''}<span class="dyctl">${dyBtn('today', 'Open today', true)}${dyBtn('ask', 'Add one')}</span>`,
    };
}

/** The time and the date, and the next to-do with a time. */
function dyClockCard(p) {
    const now = new Date();
    const time = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const next = (p.todos || []).filter((t) => t.due && t.due > Date.now()).sort((a, b) => a.due - b.due)[0];
    return {
        id: 'clock',
        tone: 'blue',
        live: false,
        head: { art: dyArt('blue', DY.clock), title: now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }), sub: next ? `Next: ${next.text}, ${new Date(next.due).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'Nothing timed for the rest of today', end: `<span class="dybig" data-dyclock>${esc(time)}</span>` },
        rest: showsCard(p, 'weather') ? dyWeather(p.weather) : '',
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

/** A weather glyph for the resting island, 12 px: sun, cloud, rain or snow, from the weather code Fyx already has. */
function dyWeatherGlyph(w) {
    const c = w.code;
    const sun = '<svg class="wx sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/></svg>';
    const cloud = '<svg class="wx cloud" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18.5h10a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7 9.6 4.5 4.5 0 0 0 7 18.5z"/></svg>';
    const rain = '<svg class="wx rain" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 14.5h10a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7 5.6 4.5 4.5 0 0 0 7 14.5zM8.5 18l-1 2.5M12.5 18l-1 2.5M16.5 18l-1 2.5"/></svg>';
    // No weather code (an older reading): go by the word, and never show rain for a clear sky.
    if (!Number.isFinite(c)) {
        const word = String(w.word || '');
        return /rain|drizzle|shower|storm|thunder/i.test(word) ? rain : /cloud|overcast|fog|mist|haze/i.test(word) ? cloud : sun;
    }
    return c === 0 ? sun : c <= 48 ? cloud : rain;
}

/**
 * What counts something real at the right end of the resting island, from data Fyx already has: a running timer (its ring counts
 * the time), music playing (the waveform). Nothing here moves except a playing waveform and a counting timer, once a second.
 * The to-dos' pink ring and the agent's indigo ring are gone (6 Dec, the owner: "it's just showing some ring with red color
 * progress, that doesn't make any sense in daily usage"): the agent's state shows on the face glyph itself.
 */
function dyGlanceReal(p) {
    const g = (inner) => `<span class="dyg">${inner}</span>`;
    const f = p.focus;
    if (f && !f.done) {
        const left = f.paused ? f.left / 1000 : (f.endsAt - Date.now()) / 1000;
        const pct = f.total ? Math.max(2, Math.round((1 - (left * 1000) / f.total) * 100)) : 0;
        return g(`${dyRing(pct, 'orange')}<b ${f.paused ? '' : `data-until="${f.endsAt}"`}>${dyClock(left)}</b>`);
    }
    if (p.media?.playing && showsCard(p, 'media')) {
        return g(dyWave(true));
    }
    return '';
}

/** Whether the resting island rotates its right end (the setting "Show time, greeting and date"; the thin bar has no room for words). */
const restRotates = (p) => p.islandRotate !== false && p.islandRest !== 'line';

/**
 * The ONE thing at the right end of the resting island: something real first (a timer, music); else, with rotation on, a single
 * empty span that float.js fills with the time, then a greeting, then the date, one line every few seconds. The span is empty in
 * the markup on purpose: the text changes in place, so the island is never redrawn or resized when the line changes. With
 * rotation off: a calendar sign when a to-do is due within two hours, or the weather's glyph.
 */
function dyGlanceTrail(p) {
    const real = dyGlanceReal(p);
    if (real) {
        return { html: real };
    }
    if (restRotates(p)) {
        return { html: '<span class="dyg dyrot"><span class="dyrt" data-rot></span></span>', rot: true };
    }
    const g = (inner) => `<span class="dyg">${inner}</span>`;
    const soon = showsCard(p, 'moments') ? (p.todos || []).filter((t) => t.due && t.due > Date.now() && t.due - Date.now() <= 120 * 60000).sort((a, b) => a.due - b.due)[0] : null;
    if (soon) {
        return { html: g(DY.cal) };
    }
    if (showsCard(p, 'weather') && p.weather && !p.weather.missing && Number.isFinite(Number(p.weather.temp))) {
        return { html: g(dyWeatherGlyph(p.weather)) };
    }
    return { html: '' };
}

/** The resting island's two ends: Fyx's face, and the one line worth a glance. */
function dyGlance(p) {
    const t = dyGlanceTrail(p);
    return { lead: dyMark('idle'), trail: t.html, rot: !!t.rot };
}

function dynIslandHtml(p) {
    // The edit panel takes the whole card and holds the island open (0.8.67).
    if (dyEdit) {
        return `<span class="dystack"><span class="fisle dyn open edit idle" data-tone="white" data-kind="edit"><span class="dye">${dyEditBody(p)}</span></span></span>`;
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
    // The one picked, else the first live thing (a fresh notice, the agent, music); with nothing live, the first card, which may be a
    // notice waiting its turn: at rest the island is its quiet self, and pointing at it opens that notice.
    const sel = acts.find((a) => a.id === dySel) || acts.find((a) => a.live) || acts[0];
    // Open by itself only for what needs the person NOW (an OK) until main folds it; pressed open, it stays. A mail, a moment and a
    // reminder no longer drop a card over the person's work (6 Dec): they widen the pill for a few seconds and wait in the stack.
    const opens = !!p.pinned || (!!sel && ((!p.folded && sel.id === 'ok') || (sel.id === 'timer' && sel.done)));
    // A notice that has gone back to rest but is still waiting in the stack: a small dot on the face says so.
    const pend = acts.some((a) => a.notice && !a.live);
    // Several live: the card's dots with arrows either side (the island has no second bubble beside it: one piece).
    const at = acts.indexOf(sel);
    const prev = acts[(at - 1 + acts.length) % acts.length];
    const next = acts[(at + 1) % acts.length];
    const dots = acts.length > 1 ? `<span class="dydots"><button class="dynav" data-sel="${prev.id}" title="Previous" aria-label="Previous">${DY.back}</button>${acts.map((a) => `<button class="dydot${a === sel ? ' on' : ''}" data-sel="${a.id}" title="${DY_NAMES[a.id] || a.id}" aria-label="Show ${DY_NAMES[a.id] || a.id}"></button>`).join('')}<button class="dynav" data-sel="${next.id}" title="Next" aria-label="Next">${DY.fwd}</button></span>` : '';
    // A first time (the owner: "tell them at first, like swipe to see the others"): one grey line inside the open card, once
    // each, never on the wallpaper. Held for as long as the pointer stays on the island, then counted.
    dyHint = hintHold || (acts.length >= 2 && hintDue('switch') ? 'switch' : hintDue('basics') ? 'basics' : '');
    const cardHint = dyHint === 'switch' ? 'Scroll on the island, or use the arrows, to see the others' : dyHint === 'basics' ? 'Move away to close it. Drag it aside if it is in the way, double-click to centre it.' : '';
    return isleHtml(sel, { opens, menu: true, dots, hint: cardHint, glance: dyGlance(p), pend });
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
    // At rest (body.calm) the face stays still: nothing moves while nothing is happening (battery, and calm).
    const calm = document.body.classList.contains('calm') && !document.body.classList.contains('over');
    if (!calm && shown?.islandFace === 'orb' && document.visibilityState === 'visible' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        document.querySelectorAll('.dyorb').forEach((o) => o.classList.add('m-swirl'));
        setTimeout(() => document.querySelectorAll('.dyorb').forEach((o) => o.classList.remove('m-swirl')), 1800);
    }
    const mood = document.querySelector('.fisle.dyn .dybot')?.dataset.mood || 'idle';
    // Only a bot that can be seen moves: at rest (thin capsule) its card is hidden, so nothing runs for nobody.
    if (!calm && botMay() && [...document.querySelectorAll('.dybot')].some((b) => getComputedStyle(b).visibility === 'visible')) {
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

/**
 * True while nothing in the island needs a tick: it is at rest with nothing live in it (body.calm, set from what is drawn) and not
 * pointed at, or the page is hidden. The once-a-second timers below then do no work at all (6 Dec, battery).
 */
const nothingToTick = () => document.visibilityState !== 'visible' || (document.body.classList.contains('calm') && !document.body.classList.contains('over'));

/** The live times in the island (a countdown, the time since a task began, a track's place) move each second in place. */
setInterval(() => {
    if (shown?.style === 'island' && nothingToTick()) {
        return;
    }
    for (const el of document.querySelectorAll('[data-until]')) {
        el.textContent = dyClock((Number(el.dataset.until) - Date.now()) / 1000);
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
    // The desktop's Dynamic Island (0.8.49); only the first question and Fyx's own answers keep a card of their own.
    if (!p.ask && !p.reply) {
        return dynIslandHtml(p);
    }
    let title;
    let line;
    let acts = '';
    if (p.ask) {
        // Asked once, the first time: how much should it tell? Never whether it exists (the owner, 23 Nov).
        title = 'I stay as a thin line up here. Point at it to open me.';
        line = 'How much should I tell you? Everything that matters, or just the agent and what is playing.';
        acts = `<span class="dyctl">${dyBtn('isle:keep', 'Keep me posted', true)}${dyBtn('isle:no', 'Just the basics')}</span>`;
    } else {
        // Fyx's answer to a moment, for a few seconds.
        title = p.reply.title;
        line = p.reply.line || '';
        // A heads-up with answers (the computer's health, 12 Dec): only Fyx's own two, "Fix it" / "Not now" / "Got it".
        const buttons = (p.reply.acts || []).filter(([a, l]) => /^pc:(fix|no)$/.test(a) && /^[A-Za-z ]{2,12}$/.test(l));
        if (buttons.length) {
            acts = `<span class="dyctl">${buttons.map(([a, l, solid]) => dyBtn(a, l, !!solid)).join('')}</span>`;
        }
    }
    const sel = {
        id: p.ask ? 'ask' : 'reply',
        tone: 'white',
        live: true,
        lead: dyMark('idle'),
        text: dyText(p.ask ? 'Fyx' : title),
        head: { art: dyFace(dyMark('idle')), title, sub: line },
        rest: acts,
    };
    return isleHtml(sel, { opens: true });
}

/**
 * The open card's long texts, in whole words (5 Dec 2026, the owner: a to-do title ran to six lines and ended with dots): the title
 * takes at most two lines and a to-do row two, cut at the last whole word that fits. No dots are drawn, and a source's own
 * trailing dots or hanging "||", ":" and "-" are dropped. The card is laid out even while hidden, so this runs after every draw.
 */
function clampWords() {
    const tail = /[\s.…,;:|\-–—]+$/u;
    const dots = /\s*(\.{2,}|…)\s*$/u;
    for (const [sel, lines] of [['.dye .dyt b', 2], ['.dye .dytodot', 2]]) {
        for (const el of fab.querySelectorAll(sel)) {
            if (el.dataset.full === undefined) {
                el.dataset.full = el.textContent;
            }
            const full = el.dataset.full.replace(dots, '').trim();
            el.textContent = full;
            const line = parseFloat(getComputedStyle(el).lineHeight) || 20;
            if (!el.clientWidth) {
                continue;
            }
            const words = full.split(' ');
            const open = (t) => (t.match(/[([]/g) || []).length > (t.match(/[)\]]/g) || []).length;
            while (el.scrollHeight > lines * line + 1 && words.length > 1) {
                words.pop();
                // A bracket left open by the cut ("(Remastered 2011) [Live") goes with the words inside it.
                while (words.length > 1 && open(words.join(' '))) {
                    words.pop();
                }
                el.textContent = words.join(' ').replace(tail, '');
            }
        }
    }
}

/**
 * Fits the compact capsule to what it says, in whole words (never cut, never "..."): its width is its content plus the 6 px
 * and 8 px margins, 160 to 300 px. If the line does not fit with its grey second part, the second part is left out; if the
 * title alone is longer, the capsule grows to take it whole (up to 420 px) rather than cut a word.
 */
function fitIsland() {
    clampWords();
    const el = fab.querySelector('.fisle.dyn.live, .fisle.dyn.glance');
    if (!el) {
        return;
    }
    const lead = el.querySelector('.dyl');
    const text = el.querySelector('.dyxi');
    const trail = el.querySelector('.dyr');
    if (el.classList.contains('glance')) {
        // The resting island with its two ends: as wide as the resting shape (155 at 0.8.69 sizes since 6 Dec, the notch 190), or as its
        // two ends need with a gap between. With the rotating line the width is fixed by the face and room for the longest line, never by
        // the line on show: the text changes in place, so the window never resizes when it does (a resize flickers).
        const kk = parseFloat(getComputedStyle(fab).getPropertyValue('--k')) || 0.7;
        const rotating = !!trail?.classList.contains('rot');
        const slot = rotating ? Math.round(REST_TEXT_MIN * kk) : Math.round(20 * kk) + (trail?.offsetWidth || 0);
        const need = Math.ceil(2 * Math.round(8 * kk) + (lead?.offsetWidth || 0) + (rotating ? Math.round(8 * kk) : 0) + slot);
        el.style.setProperty('--w', `${Math.max(Math.round((document.body.dataset.rest === 'notch' ? 190 : REST_PILL) * kk), need)}px`);
        return;
    }
    if (!lead || !text) {
        return;
    }
    text.classList.remove('lean');
    // Every size here is the 0.8.69 size times the page's one scale (--k in float.css, SCALE in lib/notch.js).
    const k = parseFloat(getComputedStyle(fab).getPropertyValue('--k')) || 0.7;
    const px = (n) => Math.round(n * k);
    const notch = document.body.dataset.rest === 'notch';
    // Every way of resting has the same live layout: inset in from the left and the right (1 px key line + padding), a gap between the parts.
    // At rest, music and the compose state show NO words and the timer only its time (float.css, "At rest the island is like a MacBook's").
    // The width must not count words that are hidden: measured while the pointer was over it (they are visible then), the
    // resting island stayed 340 px wide with an empty middle (owner, 6 Dec). It is as wide as its two ends need, at least the resting pill.
    const kind = el.dataset.kind;
    const textW = () => (kind === 'media' || kind === 'comp' ? 0 : kind === 'timer' ? text.querySelector('b')?.offsetWidth || 0 : text.offsetWidth);
    const wide = () => 2 * px(8) + lead.offsetWidth + px(8) + textW() + (trail ? px(8) + trail.offsetWidth : 0);
    // Small to medium, never long (owner, 6 Dec): the pill is 155, a line of words may take it to 220, and 280 is the most.
    // A notice (a mail, a moment, a reminder) widens the pill to an icon and a short title only: it stays within the soft cap.
    const soft = Math.round(220 * k);
    const hard = Math.round(280 * k);
    const notice = NOTICE_KINDS.has(kind);
    const limit = notice ? soft : hard;
    const title = text.querySelector('b');
    let w = wide();
    // 1) The grey second part goes first. 2) Then the title's own short form ("Song", not "Song (Remastered 2011) [Live]").
    if (w > soft && text.querySelector('.dyt2')) {
        text.classList.add('lean');
        w = wide();
    }
    if (w > soft && title?.dataset.short && title.textContent !== title.dataset.short) {
        title.textContent = title.dataset.short;
        w = wide();
    }
    // 3) Last: whole words, from the end, until it fits: a word is never cut and no dots are drawn.
    if (w > limit && title && !title.dataset.until) {
        const words = title.textContent.split(' ');
        while (w > limit && words.length > 1) {
            words.pop();
            // A notice's short title never ends on a small hanging word ("Are you joining the session at") or on a number whose unit went ("starts in 12").
            while (notice && words.length > 1 && (HANGING.has(words[words.length - 1].toLowerCase()) || /^\d+$/.test(words[words.length - 1]))) {
                words.pop();
            }
            title.textContent = words.join(' ');
            w = wide();
        }
    }
    // Not narrower than the resting shape (the notch 190, the pill 155 at 0.8.69 sizes), nor wider than the cap.
    const least = px(notch ? 190 : REST_PILL);
    el.style.setProperty('--w', `${Math.min(limit, Math.max(least, Math.ceil(w)))}px`);
}

function drawButton(p) {
    const st = p.now.status;
    if (p.style === 'island') {
        const inner = islandHtml(p);
        if (inner !== lastButton) {
            lastButton = inner;
            // The same capsule stays and only its parts change, so its size and shape move on the 0.42 s curve between one
            // thing and the next (and open and close), instead of being replaced.
            const holder = document.createElement('div');
            holder.innerHTML = inner;
            const next = holder.querySelector('.fisle');
            const cur = fab.querySelector('.fisle');
            if (cur && next) {
                cur.className = next.className;
                for (const a of ['data-tone', 'data-kind']) {
                    cur.setAttribute(a, next.getAttribute(a) || '');
                }
                cur.replaceChildren(...next.childNodes);
            } else {
                fab.replaceChildren(...holder.childNodes);
            }
            fitIsland();
            botEyes();
            // The rotating line is filled in place after every real redraw (its span is made empty on purpose), and runs or stops here.
            rotSync();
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
    // A snapshot may make up the battery (--rotate battery) so the picture shows that line; the real page only ever reads the battery's own API.
    if (document.body.classList.contains('snap') && p.snapPower) {
        power = p.snapPower;
    }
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
    // How the island rests: the floating pill (default), a notch hanging from the screen's top, or the thin bar.
    const rest = ['island', 'notch', 'line'].includes(p.islandRest) ? p.islandRest : 'island';
    // The menu bar is on: the resting island drops its outline there (an iPhone's has none).
    document.body.dataset.bar = p.bar ? '1' : '';
    const restChanged = body.dataset.rest !== rest;
    body.dataset.rest = rest;
    body.dataset.h = p.h;
    body.dataset.v = p.v;
    body.classList.toggle('open', !!p.open);
    body.style.setProperty('--fsize', `${p.size}px`);
    body.style.setProperty('--fw', `${p.style === 'bar' ? p.barWidth : p.size}px`);
    body.style.setProperty('--fop', String((p.opacity ?? 100) / 100));
    drawButton(p);
    if (restChanged && p.style === 'island') {
        fitIsland();
    }
    // Nothing live in it and not opened: its face rests (float.css, body.calm), which stops the page repainting.
    body.classList.toggle('calm', !p.open && !fab.querySelector('.fisle.live, [data-until], .dywave.on, .spin, .run'));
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
// The island is measured in whole words; measured again once the font has loaded, in case the first fit was in a fallback face.
Promise.all([document.fonts?.load('500 11px Inter'), document.fonts?.load('600 11px Inter')]).then(() => fitIsland(), () => undefined);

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
    // The first-time hint stays on for as long as the pointer does, and is counted once.
    if (over && !hintHold && dyHint && shown?.style === 'island') {
        hintHold = dyHint;
        hintSeen(dyHint);
    }
    if (!over) {
        hintHold = '';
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
    } else if (fab.querySelector('.dyn') && !dyEdit) {
        // Right-click on the island opens its menu, the same as the 28 px button in the card: the face and what shows.
        dyEdit = true;
        redrawIsland();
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
    if (shown?.style === 'island' && nothingToTick()) {
        return;
    }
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
            window.fyx.islandBox?.(r.width, r.height, fab.querySelector('.fisle')?.getBoundingClientRect().height || 44, r.top);
        }
    }).observe(fab);
}

/*
 * The resting island's rotating line (6 Dec 2026, the owner: "every 5 to 10 seconds it switches from time to hi, and hi to again time,
 * and like that to date"): ONE span (.dyrt) at the island's right end, filled in place and never redrawn, so the island is never
 * resized or repainted when the line changes. Every IslandRest.ROTATE_MS (8 s) a short opacity transition (about 200 ms in all, a CSS
 * transition on that one span, no infinite animation) swaps the text: time, greeting, date, then the next event within two hours and
 * the battery only when real (ui/rest.js). Exactly ONE timer, and only while the resting island is on screen: it stops when the island
 * is pointed at or opened (the card shows instead), when something live takes over, when the island is hidden (a full-screen app, the
 * page hidden, the window going away), and when the setting is off. While the time is up it also wakes on the minute, once.
 */
const IR = window.IslandRest;
const rot = { key: '', at: 0, timer: 0, fade: 0 };
const rotEl = () => fab.querySelector('.dyrt[data-rot]');
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The line may run only while the resting island is on screen with nothing else in its place. */
function rotCan() {
    const cls = document.body.classList;
    return !!IR && !!shown && shown.style === 'island' && !shown.companion && restRotates(shown) && !!rotEl() && document.visibilityState === 'visible' && !cls.contains('over') && !cls.contains('out');
}

/** Whether a line sits on the island at its fixed width: the room left of the right end, beside the face (measured with a hidden twin of the span). */
function rotFits(text) {
    const el = rotEl();
    const isle = el?.closest('.fisle');
    const dyc = el?.closest('.dyc');
    const lead = dyc?.querySelector('.dyl');
    if (!el || !isle || !dyc || !lead) {
        return true;
    }
    const cs = getComputedStyle(isle);
    const target = parseFloat(isle.style.getPropertyValue('--w')) || isle.clientWidth;
    const inner = target - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth);
    // (the right end keeps a little room of its own, so the line never touches the island's edge)
    const endPad = parseFloat(getComputedStyle(el.closest('.dyr') || el).paddingRight) || 0;
    const room = inner - lead.offsetWidth - (parseFloat(getComputedStyle(dyc).columnGap) || 0) - endPad;
    const probe = el.cloneNode(false);
    probe.removeAttribute('data-rot');
    probe.classList.add('probe');
    probe.textContent = text;
    el.parentElement.append(probe);
    const width = probe.getBoundingClientRect().width;
    probe.remove();
    return width <= room;
}

function rotItems() {
    return IR.restItems({ now: new Date(), hour12: shown.hour12 !== false, name: shown.you, nextUp: shown.nextUp, power }, rotFits);
}

/** The line in the span now, with no fade: a redraw has just made the span, or the island has just come back to rest. */
function rotPaint() {
    const el = rotEl();
    if (!el) {
        return;
    }
    const items = rotItems();
    const item = (shown.rotatePick && items.find((x) => x.key === shown.rotatePick)) || items.find((x) => x.key === rot.key) || items[0];
    if (rot.key !== item.key) {
        rot.key = item.key;
        rot.at = Date.now();
    }
    if (el.textContent !== item.text) {
        el.textContent = item.text;
    }
}

/** Swaps the line: out, then in, about 200 ms in all. */
function rotShow(item) {
    const el = rotEl();
    if (!el || el.textContent === item.text) {
        return;
    }
    clearTimeout(rot.fade);
    if (reducedMotion() || !el.textContent) {
        el.textContent = item.text;
        return;
    }
    el.classList.add('fade');
    rot.fade = setTimeout(() => {
        el.textContent = item.text;
        el.classList.remove('fade');
    }, IR.FADE_MS / 2);
}

function rotSchedule() {
    clearTimeout(rot.timer);
    let wait = Math.max(250, IR.ROTATE_MS - (Date.now() - rot.at));
    // While the time is up the minute turning is worth one wake-up of its own.
    if (rot.key === 'time') {
        wait = Math.min(wait, IR.msToNextMinute() + 40);
    }
    rot.timer = setTimeout(rotTick, wait);
}

function rotTick() {
    rot.timer = 0;
    if (!rotCan()) {
        rotStop();
        return;
    }
    const items = rotItems();
    const at = Math.max(0, items.findIndex((x) => x.key === rot.key));
    if (Date.now() - rot.at >= IR.ROTATE_MS - 60) {
        const next = items[(at + 1) % items.length];
        rot.key = next.key;
        rot.at = Date.now();
        rotShow(next);
    } else {
        // Woken by the minute turning: the same line, its fresh text.
        rotShow(items[at]);
    }
    rotSchedule();
}

function rotStop() {
    clearTimeout(rot.timer);
    rot.timer = 0;
    clearTimeout(rot.fade);
    rotEl()?.classList.remove('fade');
}

/** Called whenever something that decides it may have changed: a redraw, the pointer, the island showing or hiding. */
function rotSync() {
    if (!rotCan()) {
        rotStop();
        return;
    }
    if (!rot.timer) {
        rot.at = Date.now();
        rotPaint();
        // A snapshot shows one chosen line and starts nothing.
        if (!shown.rotatePick) {
            rotSchedule();
        }
    } else if (!rotEl().textContent) {
        rotPaint();
    }
}

document.addEventListener('visibilitychange', rotSync);
window.fyx.onFloatOut?.(rotStop);
window.fyx.onFloatIn?.(rotSync);
window.fyx.onFloatOver?.(() => rotSync());
