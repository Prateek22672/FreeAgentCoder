'use strict';

/* What the card, the widget and the floating button all draw: the icons and Fyx's own face. */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const mmss = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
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
const estimatePct = (s) => Math.min(96, ((Date.now() - s.startedAt) / (s.estimate.high * 60_000)) * 100);

/**
 * Classic is the standard: warm paper and soft pastel tiles. Studio is its bold opposite, colour blocks and heavy type. Night
 * is Classic after dark. `hero` is the main tile; a colour of the person's own tints it, kept readable.
 */
const LOOKS = [
    { id: 'classic', label: 'Classic', dark: false, panel: '#ffffff', mixWith: '#ffffff', strength: 0.42 },
    { id: 'studio', label: 'Studio', dark: false, panel: '#fbf5e4', strength: 1 },
    { id: 'night', label: 'Night', dark: true, panel: '#1f1f23', mixWith: '#1f1f23', strength: 0.36 },
    // Material 3 (the owner, 22 Nov): a person's own colour becomes its main colour and the window's tint too.
    { id: 'material', label: 'Material', dark: false, panel: '#fffbfe', mixWith: '#fffbfe', strength: 0.34, tonal: true },
    { id: 'wallpaper', label: 'Wallpaper', dark: false, panel: '#ffffff', mixWith: '#ffffff', strength: 0.42 },
];
const ACCENTS = [['#5b6ee1', 'Periwinkle'], ['#7c5cf6', 'Violet'], ['#ec4899', 'Pink'], ['#d97757', 'Terracotta'], ['#e0b400', 'Butter'], ['#2f9e6e', 'Sage'], ['#0ea5b7', 'Teal']];

const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hexOf = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
function luminance(hex) {
    const [r, g, b] = rgbOf(hex).map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

/** Text on the accent: white or near-black, whichever reads better. */
const textOn = (hex) => (contrast(hex, '#ffffff') >= contrast(hex, '#111214') ? '#ffffff' : '#111214');

/** The main tile in the person's colour, softened for the look, and moved only as far as its words need to read. */
function heroColour(hex, look) {
    const moved = (from, to, t) => hexOf(rgbOf(from).map((v, i) => v + (rgbOf(to)[i] - v) * t));
    let out = look.mixWith ? moved(look.mixWith, hex, look.strength) : hex;
    for (let i = 0; contrast(out, textOn(out)) < 4.5 && i < 12; i++) {
        out = moved(out, textOn(out) === '#ffffff' ? '#000000' : '#ffffff', 0.05);
    }
    return out;
}

let paletteKeys = [];
/** What the Material look set from the person's colour, taken off before the next look is put on. */
let tonalKeys = [];

/** The design on this page: the tokens are in app.css; the wallpaper's colours and the person's own are set here. */
function applyLook(id, accent, palette, corners) {
    const look = LOOKS.find((l) => l.id === id) || LOOKS[0];
    const root = document.documentElement;
    root.dataset.theme = look.id;
    root.dataset.corners = corners === 'regular' ? 'regular' : 'round';
    for (const key of paletteKeys) {
        root.style.removeProperty(key);
    }
    root.style.removeProperty('color-scheme');
    paletteKeys = [];
    if (look.id === 'wallpaper' && palette?.tokens) {
        for (const [key, value] of Object.entries(palette.tokens)) {
            root.style.setProperty(key, value);
            paletteKeys.push(key);
        }
        root.style.setProperty('color-scheme', palette.dark ? 'dark' : 'light');
    }
    if (/^#[0-9a-f]{6}$/i.test(accent || '')) {
        const hero = heroColour(accent, look);
        root.style.setProperty('--h', hero);
        root.style.setProperty('--h-ink', textOn(hero));
    } else if (!paletteKeys.length) {
        root.style.removeProperty('--h');
        root.style.removeProperty('--h-ink');
    }
    // Material: the main colour is the person's own, deepened until white words read on it, and the window takes a
    // faint tint of it. Without a colour of their own, the look's tokens stand.
    for (const key of tonalKeys.filter((k) => !paletteKeys.includes(k))) {
        root.style.removeProperty(key);
    }
    tonalKeys = [];
    if (look.tonal && /^#[0-9a-f]{6}$/i.test(accent || '')) {
        tonalKeys = ['--a', '--a-ink', '--glass', '--row', '--row-hover'];
        const moved = (from, to, t) => hexOf(rgbOf(from).map((v, i) => v + (rgbOf(to)[i] - v) * t));
        let primary = accent;
        for (let i = 0; contrast(primary, '#ffffff') < 4.5 && i < 16; i++) {
            primary = moved(primary, '#000000', 0.06);
        }
        const [r, g, b] = rgbOf(primary);
        root.style.setProperty('--a', primary);
        root.style.setProperty('--a-ink', '#ffffff');
        root.style.setProperty('--glass', moved('#fffbfe', accent, 0.1));
        root.style.setProperty('--row', `rgba(${r}, ${g}, ${b}, .07)`);
        root.style.setProperty('--row-hover', `rgba(${r}, ${g}, ${b}, .13)`);
    }
    return look;
}

const ICONS = {
    spark: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5c.6 4.9 3.1 7.4 8 8-4.9.6-7.4 3.1-8 8-.6-4.9-3.1-7.4-8-8 4.9-.6 7.4-3.1 8-8Z"/><path d="M19 15.5c.2 1.8 1.2 2.8 3 3-1.8.2-2.8 1.2-3 3-.2-1.8-1.2-2.8-3-3 1.8-.2 2.8-1.2 3-3Z"/></svg>',
    keys: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M7 10h.01M11 10h.01M15 10h.01M18 10h.01M7 14h10"/></svg>',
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
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="5.5" y="10.5" width="13" height="9.5" rx="2.2"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/></svg>',
    move: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="7" height="7" rx="1.6"/><rect x="13" y="13" width="7" height="7" rx="1.6"/><path d="M15 5h4v4M9 19H5v-4"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 16.5l9-9M9 7.5h7.5V15"/></svg>',
    code: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 7.5L4 12l4.5 4.5M15.5 7.5L20 12l-4.5 4.5M13.5 5l-3 14"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5.5M6 11l6-6 6 6"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7.5 2.8v5.6c0 4.6-3.1 8-7.5 9.6-4.4-1.6-7.5-5-7.5-9.6V5.8z"/><path d="M8.8 12l2.3 2.3 4.2-4.4"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5.5v13M5.5 12h13"/></svg>',
    reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12a7.5 7.5 0 1 0 2.3-5.4L4.5 8.8"/><path d="M4.5 4.5v4.3h4.3"/></svg>',
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 6.5H20M9.5 12H20M9.5 17.5H20"/><path d="M4 6.5l1 1 1.7-2M4 12l1 1 1.7-2M4 17.5l1 1 1.7-2"/></svg>',
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11.5a7.5 7.5 0 0 1-11 6.6L4.5 19.5l1.4-4.3A7.5 7.5 0 1 1 20 11.5z"/></svg>',
};

const MARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="b1" d="M3 3h13v4H7v9H3z"/><path class="b2" d="M21 21H8v-4h9V8h4z"/><path class="c" d="M10 10h4v4h-4z"/></svg>';

/**
 * Material's rounded square, as a path from its top middle going round clockwise (in a 100 by 100 box): a task's
 * progress line follows the button's own edge instead of a circle round it (the floating button and the pill).
 */
const EDGE = 'M50 1.5H66.5A32 32 0 0 1 98.5 33.5V66.5A32 32 0 0 1 66.5 98.5H33.5A32 32 0 0 1 1.5 66.5V33.5A32 32 0 0 1 33.5 1.5Z';

/** A day in words: "today", "tomorrow", or "Sat 28 Nov". */
function dayText(at) {
    const start = (ms) => new Date(ms).setHours(0, 0, 0, 0);
    const days = Math.round((start(at) - start(Date.now())) / 86_400_000);
    if (days === 0) {
        return 'today';
    }
    if (days === 1) {
        return 'tomorrow';
    }
    return new Date(at).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
}

/** A due time at 11:59 PM is a whole day (a deadline with a date and no time, from lib/jobs.js). */
const wholeDay = (at) => {
    const d = new Date(at);
    return d.getHours() === 23 && d.getMinutes() === 59;
};

/** Short words that are words, not acronyms, when a subject comes all in capitals. */
const SMALL_WORDS = new Set('a an the of to in on at for and or is be by as if so no up do we us our you my me are was has had new now due get got all not but can its it per via out off how why who set see one two day few top any let use end pay fee job key run way win try own big old low log re fw fwd'.split(' '));
const MONTHS_DAYS = /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun|monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/;

/**
 * A subject written all in capitals, shown calmly: in sentence case, with acronyms (short words that are not words,
 * like HCL, AM, UPI), months and days kept right. The owner's widget (22 Nov) had a five-line shouting subject.
 */
function calmCase(text) {
    const s = String(text || '');
    const letters = s.replace(/[^A-Za-z]/g, '');
    if (letters.length < 12 || letters.replace(/[^A-Z]/g, '').length / letters.length < 0.8) {
        return s;
    }
    let first = true;
    return s.replace(/[A-Za-z][A-Za-z']*/g, (word) => {
        const lower = word.toLowerCase();
        let out;
        if (MONTHS_DAYS.test(lower)) {
            out = lower[0].toUpperCase() + lower.slice(1);
        } else if (word.length <= 3 && !SMALL_WORDS.has(lower)) {
            out = word.toUpperCase();
        } else {
            out = first ? lower[0].toUpperCase() + lower.slice(1) : lower;
        }
        first = false;
        return out;
    });
}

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
