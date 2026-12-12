'use strict';

/* What the card, the widget and the floating button all draw: the icons and Fyx's own face. */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** A shortcut written for the keyboard in front of the person: a Mac has Control, Option and Command, no Ctrl, Alt or Windows key (12 Dec 2026). */
const keyHint = (text) => (/Mac/i.test(navigator.platform || navigator.userAgent || '') ? String(text).replace(/Ctrl\+(Enter|V|C)\b/g, 'Command+$1').replace(/Ctrl/g, 'Control').replace(/\bAlt\b/g, 'Option') : text);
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

/** The choices of the one `appearance` key (main.js): Windows' own light or dark, or the person's. */
const APPEARANCES = [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']];

/**
 * The Apple look (design/APPLE-LOOK.md): every page shares one set of tokens, light and dark, defined at the top of app.css.
 * What is set here is only which of the two is on (`data-appearance`: auto follows Windows) and how round the corners are.
 * The old looks (classic, studio, night, material, wallpaper), their colour accents and the wallpaper's palette are no
 * longer drawn; the arguments stay so the callers, and old settings files, keep working.
 */
function applyLook(id, accent, palette, corners, appearance, custom, seed) {
    const root = document.documentElement;
    root.dataset.theme = 'apple';
    root.dataset.corners = corners === 'regular' ? 'regular' : 'round';
    // Left alone when the caller does not say (the floating island is always black, and sets its own).
    if (appearance !== undefined) {
        root.dataset.appearance = appearance === 'light' || appearance === 'dark' ? appearance : 'auto';
    }
    // The widget's design (Fyx, Apple Glass, Material or Custom): see setLook.
    setLook(root, id, accent, custom, seed);
    return LOOKS[0];
}

/**
 * The widget's four designs (6 Dec 2026, the owner: "exact Apple glassy UI, Material UI, Fyx's own design, and the user's
 * custom design"): fyx (the default), glass, material and custom. The old names are read as the one they map to. Only the
 * widget draws them: app.css scopes every rule to `body.widget`, so the card, the island and the bar never change.
 */
const DESIGNS = [['fyx', 'Fyx'], ['glass', 'Apple Glass'], ['material', 'Material'], ['custom', 'Custom']];
const OLD_DESIGNS = { classic: 'fyx', studio: 'fyx', night: 'fyx', paper: 'fyx', wallpaper: 'glass' };
const designOf = (name) => (DESIGNS.some(([id]) => id === name) ? name : OLD_DESIGNS[name] || 'fyx');
const CUSTOM_BASES = [['dark', 'Dark'], ['light', 'Light'], ['glass', 'Glass']];
const CUSTOM_TILES = [['gradient', 'Gradient'], ['solid', 'Solid colour'], ['black', 'Black']];
/** The eight swatches of the Custom design (Apple's own system colours), and any other colour from the picker. */
const CUSTOM_ACCENTS = [['#0a84ff', 'Blue'], ['#5e5ce6', 'Indigo'], ['#bf5af2', 'Purple'], ['#ff375f', 'Pink'], ['#ff453a', 'Red'], ['#ff9f0a', 'Orange'], ['#30d158', 'Green'], ['#64d2ff', 'Teal']];
const customOf = (c) => ({
    base: CUSTOM_BASES.some(([v]) => v === c?.base) ? c.base : 'dark',
    accent: /^#[0-9a-f]{6}$/i.test(c?.accent || '') ? c.accent.toLowerCase() : '#0a84ff',
    tile: CUSTOM_TILES.some(([v]) => v === c?.tile) ? c.tile : 'gradient',
});

// ---- Colour maths: OKLab, so a tonal palette keeps one hue whatever its lightness ----
const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const fromLinear = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** [lightness, chroma, hue in degrees] of a #rrggbb colour. */
function oklchOf(hex) {
    const [r, g, b] = rgbOf(hex).map((v) => toLinear(v / 255));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return [L, Math.hypot(a, bb), ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360];
}

/** The sRGB channels (0 to 1, unclipped) of an OKLCH colour. */
function srgbOfOklch(L, C, H) {
    const a = C * Math.cos((H * Math.PI) / 180);
    const b = C * Math.sin((H * Math.PI) / 180);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}

/** A colour of this hue at a Material tone (0 black to 100 white), with as much of the chroma as the screen can show. */
function toneHex(hue, chroma, tone) {
    // CIE lightness (the tone) to OKLab lightness: a grey of that tone has equal l, m and s, so it is just the cube root of its luminance.
    const Y = tone > 8 ? ((tone + 16) / 116) ** 3 : tone / 903.3;
    return toneHexL(Math.cbrt(Y), chroma, hue);
}

/**
 * Material 3's colour roles from one seed colour (the person's accent, else the wallpaper's main colour): a primary of the
 * seed's own hue, a quiet secondary, a tertiary 60 degrees round, two neutrals, and the error and "done" hues. Each role is
 * written `light-dark(light tone, dark tone)` so the page's colour scheme picks one, the way Material does.
 */
function materialVars(seed) {
    const [, c0, hue] = oklchOf(/^#[0-9a-f]{6}$/i.test(seed || '') ? seed : '#6750a4');
    const p = Math.max(0.1, Math.min(0.16, c0));
    const both = (h, c, light, dark) => `light-dark(${toneHex(h, c, light)}, ${toneHex(h, c, dark)})`;
    const t = (h) => (h + 60) % 360;
    const v = {};
    v['--m-primary'] = both(hue, p, 40, 80);
    v['--m-on-primary'] = both(hue, p, 100, 20);
    v['--m-primary-c'] = both(hue, p, 90, 30);
    v['--m-on-primary-c'] = both(hue, p, 10, 90);
    v['--m-secondary'] = both(hue, 0.045, 40, 80);
    v['--m-on-secondary'] = both(hue, 0.045, 100, 20);
    v['--m-secondary-c'] = both(hue, 0.045, 90, 30);
    v['--m-on-secondary-c'] = both(hue, 0.045, 10, 90);
    v['--m-tertiary'] = both(t(hue), 0.07, 40, 80);
    v['--m-on-tertiary'] = both(t(hue), 0.07, 100, 20);
    v['--m-tertiary-c'] = both(t(hue), 0.07, 90, 30);
    v['--m-on-tertiary-c'] = both(t(hue), 0.07, 10, 90);
    v['--m-error'] = both(29, 0.17, 40, 80);
    v['--m-error-c'] = both(29, 0.17, 90, 30);
    v['--m-on-error-c'] = both(29, 0.17, 10, 90);
    v['--m-good'] = both(150, 0.13, 40, 80);
    v['--m-good-c'] = both(150, 0.13, 90, 30);
    v['--m-on-good-c'] = both(150, 0.13, 10, 90);
    v['--m-surface'] = both(hue, 0.008, 98, 6);
    v['--m-s-lowest'] = both(hue, 0.008, 100, 4);
    v['--m-s-low'] = both(hue, 0.008, 96, 10);
    v['--m-s'] = both(hue, 0.008, 94, 12);
    v['--m-s-high'] = both(hue, 0.008, 92, 17);
    v['--m-s-highest'] = both(hue, 0.008, 90, 22);
    v['--m-on-s'] = both(hue, 0.008, 10, 90);
    v['--m-on-s-var'] = both(hue, 0.016, 30, 80);
    v['--m-outline'] = both(hue, 0.016, 50, 60);
    v['--m-outline-var'] = both(hue, 0.016, 80, 30);
    return v;
}

/**
 * The Custom design's colours from its accent. White words are used when the accent can be deepened a little (a fifth of its
 * lightness) and still give them 4.5 to 1, as on Apple's blue, red or green; a light accent (yellow, light teal) gets
 * near-black words on itself instead. `mid` is the colour that carries the words, the gradient runs a shade lighter to a
 * shade deeper round it, and `mark` is the accent as a small mark (a dot, a ring, a numeral) on the base: a dark base wants
 * it light enough, a light base deep enough, to show 3 to 1.
 */
function customVars(custom) {
    const c = customOf(custom);
    const [L, C, H] = oklchOf(c.accent);
    const at = (l) => toneHexL(Math.max(0.1, Math.min(0.98, l)), C, H);
    let on = '#ffffff';
    let mid = c.accent;
    for (let i = 0; i < 40 && contrast(mid, '#ffffff') < 4.6; i++) {
        mid = at(oklchOf(mid)[0] - 0.01);
    }
    if (L - oklchOf(mid)[0] > 0.22) {
        on = '#111214';
        mid = c.accent;
        for (let i = 0; i < 40 && contrast(mid, on) < 7; i++) {
            mid = at(oklchOf(mid)[0] + 0.01);
        }
    }
    const ml = oklchOf(mid)[0];
    const dark = on === '#ffffff';
    const hi = at(ml + (dark ? 0.045 : 0.05));
    const lo = at(ml - (dark ? 0.08 : 0.07));
    const onDark = pickMark(c.accent, '#1c1c1e');
    const onLight = pickMark(c.accent, '#ffffff');
    return {
        '--cu-a': c.accent, '--cu-mid': mid, '--cu-hi': hi, '--cu-lo': lo, '--cu-on': on,
        '--cu-mark': `light-dark(${onLight}, ${onDark})`, '--cu-mark-dk': onDark,
    };
}

/** OKLab lightness straight to a hex colour (toneHex takes a Material tone instead). */
function toneHexL(L, C, H) {
    let lo = 0;
    let hi = C;
    const inGamut = (c) => srgbOfOklch(L, c, H).every((v) => v >= -0.0005 && v <= 1.0005);
    if (!inGamut(hi)) {
        for (let i = 0; i < 18; i++) {
            const mid = (lo + hi) / 2;
            if (inGamut(mid)) {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        hi = lo;
    }
    return hexOf(srgbOfOklch(L, hi, H).map((v) => Math.max(0, Math.min(1, fromLinear(Math.max(0, Math.min(1, v))))) * 255));
}

/** The accent, lightened or deepened only as far as it reads (3 to 1, for a mark) on the colour behind it. */
function pickMark(accent, behind) {
    const [L, C, H] = oklchOf(accent);
    const dir = luminance(behind) < 0.4 ? 0.025 : -0.025;
    let out = accent;
    for (let i = 0; i < 24 && contrast(out, behind) < 3; i++) {
        out = toneHexL(Math.max(0.1, Math.min(0.98, oklchOf(out)[0] + dir)), C, H);
    }
    return out;
}

/** The main colour of a picture, for Material's seed: the hue that stands out most, as bright as a seed should be. */
function seedOfPixels(data) {
    const bins = new Float64Array(24);
    const rgb = Array.from({ length: 24 }, () => [0, 0, 0, 0]);
    for (let i = 0; i + 3 < data.length; i += 4) {
        const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
        if (a < 200) {
            continue;
        }
        const hex = hexOf([r, g, b]);
        const [L, C, H] = oklchOf(hex);
        // Vivid, mid-light colours count; greys and near-black or near-white pixels (every photograph has them) hardly do.
        const weight = C * C * (1 - Math.abs(L - 0.65) * 1.2);
        if (weight <= 0) {
            continue;
        }
        const bin = Math.floor(H / 15) % 24;
        bins[bin] += weight;
        rgb[bin][0] += r * weight;
        rgb[bin][1] += g * weight;
        rgb[bin][2] += b * weight;
        rgb[bin][3] += weight;
    }
    let best = 0;
    bins.forEach((w, i) => {
        if (w > bins[best]) {
            best = i;
        }
    });
    if (!rgb[best][3]) {
        return undefined;
    }
    return hexOf(rgb[best].slice(0, 3).map((v) => v / rgb[best][3]));
}

/**
 * Which design is on, and what it needs. `data-look` is the design; Custom adds `data-base` and `data-tile`; Material and
 * Custom write their colours as variables on the page (read only inside body.widget). Called again when the person's accent
 * or the wallpaper changes. `seed` is the wallpaper's main colour, used by Material when no accent has been chosen.
 */
let lookVars = [];
function setLook(root, design, accent, custom, seed) {
    const look = designOf(design);
    root.dataset.look = look;
    const c = customOf(custom);
    if (look === 'custom') {
        root.dataset.base = c.base;
        root.dataset.tile = c.tile;
    } else {
        delete root.dataset.base;
        delete root.dataset.tile;
    }
    for (const name of lookVars) {
        root.style.removeProperty(name);
    }
    lookVars = [];
    // Floating pieces draw none of this, and the Control Centre draws its own previews.
    if (!document.body.classList.contains('widget')) {
        return;
    }
    const vars = look === 'material' ? materialVars(/^#[0-9a-f]{6}$/i.test(accent || '') ? accent : seed) : look === 'custom' ? customVars(c) : {};
    for (const [name, value] of Object.entries(vars)) {
        root.style.setProperty(name, value);
        lookVars.push(name);
    }
}


const ICONS = {
    spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0L14.06 8.5A2 2 0 0 0 15.5 9.94l6.14 1.58a.5.5 0 0 1 0 .96L15.5 14.06a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z"/><path d="M20 3v4M22 5h-4M4 17v2M5 18H3"/></svg>',
    keys: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M7 10h.01M11 10h.01M15 10h.01M18 10h.01M7 14h10"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
    stop: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5M12 16.2h.01"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"><path d="M8 5.5v13l11-6.5z"/></svg>',
    scan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><rect x="8.5" y="8.5" width="7" height="7" rx="1.5"/></svg>',
    expand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>',
    paused: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="7" y="5" width="3.6" height="14" rx="1.2"/><rect x="13.4" y="5" width="3.6" height="14" rx="1.2"/></svg>',
    minus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M6 12h12"/></svg>',
    dots: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5.5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="18.5" cy="12" r="1.9"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9.5l6 6 6-6"/></svg>',
    breath: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="12" cy="12" r="3.5"/><circle cx="12" cy="12" r="8" opacity=".45"/></svg>',
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 14.5l6-6 6 6"/></svg>',
    chevronLeft: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 6l-6 6 6 6"/></svg>',
    chevronRight: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 6l6 6-6 6"/></svg>',
    restore: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4H5a1 1 0 0 0-1 1v4M15 4h4a1 1 0 0 1 1 1v4M9 20H5a1 1 0 0 1-1-1v-4M15 20h4a1 1 0 0 0 1-1v-4"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="5.5" y="10.5" width="13" height="9.5" rx="2.2"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/></svg>',
    move: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="7" height="7" rx="1.6"/><rect x="13" y="13" width="7" height="7" rx="1.6"/><path d="M15 5h4v4M9 19H5v-4"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 16.5l9-9M9 7.5h7.5V15"/></svg>',
    code: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 7.5L4 12l4.5 4.5M15.5 7.5L20 12l-4.5 4.5M13.5 5l-3 14"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5.5M6 11l6-6 6 6"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7.5 2.8v5.6c0 4.6-3.1 8-7.5 9.6-4.4-1.6-7.5-5-7.5-9.6V5.8z"/><path d="M8.8 12l2.3 2.3 4.2-4.4"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M12 5.5v13M5.5 12h13"/></svg>',
    reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12a7.5 7.5 0 1 0 2.3-5.4L4.5 8.8"/><path d="M4.5 4.5v4.3h4.3"/></svg>',
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 6.5H20M9.5 12H20M9.5 17.5H20"/><path d="M4 6.5l1 1 1.7-2M4 12l1 1 1.7-2M4 17.5l1 1 1.7-2"/></svg>',
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11.5a7.5 7.5 0 0 1-11 6.6L4.5 19.5l1.4-4.3A7.5 7.5 0 1 1 20 11.5z"/></svg>',
};

// Fyx's own mark (logo 7d, 12 Dec 2026): the big F and its dot, in the logo's own proportions (build/icon.svg). The F's stem and top arm move
// together (b1), its middle arm on its own (b2) and the dot (c), so the mood animations that moved the old squares still have parts to move.
const MARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect class="b1" x="3.5" y="2" width="4.5" height="20" rx="2.25"/><rect class="b1" x="3.5" y="2" width="17" height="4.5" rx="2.25"/><rect class="b2" x="3.5" y="10" width="12" height="4.5" rx="2.25"/><circle class="c" cx="18.5" cy="19.5" r="2.75"/></svg>';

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

/**
 * A mail subject as it is shown: a leading "Reminder-", "Reminder:", "Fwd:" or "Re:" dropped, and runs of "|", "||" or a
 * spaced dash used as separators turned into " · ", with the spaces squeezed. A dash inside a word (Off-Campus) stays.
 */
function cleanSubject(text) {
    return String(text || '')
        .replace(/^\s*(?:(?:(?:re|fwd?)\s*:|reminder\s*[-:–])\s*)+/i, '')
        .replace(/\s*\|+\s*/g, ' · ')
        .replace(/\s+[-–—]+\s+/g, ' · ')
        .replace(/(?:\s*·\s*){2,}/g, ' · ')
        .replace(/^\s*·\s*|\s*·\s*$/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

const DANGLING = /(?:^|\s)(?:a|an|the|of|for|to|in|on|at|and|or|with|by|from|&|·)$/i;

/** The lines a piece of text takes where it is drawn (its line boxes, so a zoomed card measures the same). */
function linesOf(el) {
    const range = document.createRange();
    range.selectNodeContents(el);
    const tops = [];
    for (const r of range.getClientRects()) {
        if (r.width > 0 && !tops.some((t) => Math.abs(t - r.top) < 3)) {
            tops.push(r.top);
        }
    }
    return tops.length;
}

/**
 * Words are never cut and there is never an "...": a text that takes more than `maxLines` loses its last whole words until
 * it fits (a dangling "of" or "for" goes too). The full text is kept in data-full and the title, and each pass starts from
 * it. Runs once per drawing, never on a timer.
 */
function fitWords(el, maxLines) {
    const full = el.dataset.full ?? (el.dataset.full = el.textContent);
    el.textContent = full;
    if (!full.trim() || !el.getClientRects().length || linesOf(el) <= maxLines) {
        return;
    }
    const words = full.trim().split(/\s+/);
    let low = 1;
    let high = words.length - 1;
    while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        el.textContent = words.slice(0, mid).join(' ');
        if (linesOf(el) <= maxLines) {
            low = mid;
        } else {
            high = mid - 1;
        }
    }
    let text = words.slice(0, low).join(' ').replace(/[\s,;:·|-]+$/, '');
    while (DANGLING.test(text) && text.includes(' ')) {
        text = text.replace(DANGLING, '').replace(/[\s,;:·|-]+$/, '');
    }
    el.textContent = text;
    if (!el.title) {
        el.title = full;
    }
}

/** Short words that are words, not acronyms, when a subject comes all in capitals. */
const SMALL_WORDS = new Set('a an the of to in on at for and or is be by as if so no up do we us our you my me are was has had new now due get got all not but can its it per via out off how why who set see one two day few top any let use end pay fee job key run way win try own big old low log re fw fwd'.split(' '));
const MONTHS_DAYS = /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun|monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/;

/**
 * A subject written all in capitals, shown calmly: in sentence case, with acronyms (short words that are not words,
 * like HCL, AM, UPI), months and days kept right. The owner's widget (22 Nov) had a five-line shouting subject.
 */
function calmCase(text) {
    const s = cleanSubject(text);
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

/**
 * The Fyx mark on the widget's header. Pressed, it talks to Fyx; with `open` it opens the Fyx app instead, which is what the word
 * "Fyx" beside it used to do (12 Dec 2026, the owner: the logo and the word together were both too much, keep one, as the desktop app's
 * top left does).
 */
function flatMark(cls = '', open = false) {
    const press = open ? 'data-act="openapp" data-v="home" title="Open Fyx" aria-label="Open Fyx"' : 'data-act="orb" title="Talk to Fyx" aria-label="Talk to Fyx"';
    return `<button class="fmark ${cls}" ${press}>${MARK}</button>`;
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
