'use strict';

/**
 * The menu bar's pages (5 Dec 2026). One script, three jobs, told apart by ?role=:
 *   bar    the strip along the top of the screen;
 *   panel  the one menu that is open under it;
 *   (none) Fyx's settings card, which only borrows window.FyxMenubar to draw its "Menu bar" customise screen and the live
 *          preview, and to handle that screen's switches and dragging.
 * It draws what main.js sends and sends back named actions. Nothing here loops: the clock waits for the next minute, the
 * battery and network speak when they change, and the waveform moves only while something plays.
 */
(() => {
    const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const query = new URLSearchParams(location.search);
    const snapMode = query.get('snapshot') === '1' && (query.get('mode') || '').startsWith('menubar') ? query.get('mode') : '';
    const role = snapMode ? 'snap' : query.get('role') || '';

    // ---- Symbols: outline, 24 grid, 1.5 stroke (the stroke is in the CSS), drawn at 16 px ----
    const svg = (body, cls = '', vb = '0 0 24 24') => `<svg class="${cls}" viewBox="${vb}" aria-hidden="true">${body}</svg>`;
    // ---- The mark at the bar's top left (menubarIcon, 6 Dec 2026): Fyx's own F (the default; the saved id stays 'fac'), the Apple logo, the Google G,
    // a small glossy Fyx sphere, and a four-point spark. Apple's and Google's are the single-path glyphs of Simple Icons (CC0), drawn in the
    // bar's own text colour like every other icon; the sphere keeps its own blue because it is a picture, not a symbol.
    let sphereN = 0;
    const MARK_SVG = {
        fac: () => svg('<rect class="solid" x="3.5" y="2" width="4.5" height="20" rx="2.25"/><rect class="solid" x="3.5" y="2" width="17" height="4.5" rx="2.25"/><rect class="solid" x="3.5" y="10" width="12" height="4.5" rx="2.25"/><circle class="solid" cx="18.5" cy="19.5" r="2.75"/>', 'mb-markic'),
        apple: () => svg('<path class="solid" d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/>', 'mb-markic'),
        google: () => svg('<path class="solid" d="M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z"/>', 'mb-markic'),
        // The sphere: a deep-blue ball, lit from the top left, with a rim and a small highlight, so it reads at 16 px on a light bar and a dark one.
        sphere: () => {
            const id = `fxs${++sphereN}`;
            return svg(`<defs><radialGradient id="${id}" cx="34%" cy="28%" r="80%"><stop offset="0" stop-color="#A9D8FF"/><stop offset=".38" stop-color="#2F86FF"/><stop offset="1" stop-color="#0A2C9C"/></radialGradient></defs><circle cx="12" cy="12" r="11" fill="url(#${id})" stroke="rgba(150,185,255,.55)" stroke-width="1"/><ellipse cx="8.6" cy="7.4" rx="3.3" ry="2" fill="#FFFFFF" fill-opacity=".6" stroke="none" transform="rotate(-30 8.6 7.4)"/>`, 'mb-markic sph');
        },
        spark: () => svg('<path class="solid" d="M12 1.8c.9 5.6 4.6 9.3 10.2 10.2-5.6.9-9.3 4.6-10.2 10.2-.9-5.6-4.6-9.3-10.2-10.2C7.4 11.1 11.1 7.4 12 1.8z"/>', 'mb-markic'),
    };
    const markFor = (id) => (MARK_SVG[id] || MARK_SVG.fac)();
    // The Customise screen's choices when the host did not send them (the host's list, lib/menubar.js MARKS, is the one that counts).
    const MARKS_FALLBACK = [{ id: 'fac', label: 'Fyx' }, { id: 'apple', label: 'Apple' }, { id: 'google', label: 'Google' }, { id: 'sphere', label: 'Fyx sphere' }, { id: 'spark', label: 'Spark' }];
    // The status icons are drawn on a grid of real pixels (viewBox = size in px), so strokes land crisp: after SF Symbols "wifi",
    // "speaker.wave.2" and "switch.2", and a battery of 24 x 11.6 with a small cap. The level dims what is not there.
    const wifiIcon = (arcs, online) => svg(`<path class="${arcs >= 3 ? '' : 'off'}" d="M2.86 4.67A8 8 0 0 1 13.14 4.67"/><path class="${arcs >= 2 ? '' : 'off'}" d="M4.59 6.74A5.3 5.3 0 0 1 11.41 6.74"/><path class="wedge" d="M8 10.8 6.39 8.88A2.5 2.5 0 0 1 9.61 8.88Z"/>${online ? '' : '<path d="M2 1.5 14 11"/>'}`, 'mb-wifi px', '0 0 16 12');
    const speaker = (level, muted) => svg(`<path class="solid" d="M1.4 5.2h2.5l3.5-3c.5-.4 1.2-.1 1.2.6v8.4c0 .7-.7 1-1.2.6l-3.5-3H1.4a.9.9 0 0 1-.9-.9V6.1c0-.5.4-.9.9-.9z"/>${muted ? '<path d="M10.6 5l4 4M14.6 5l-4 4"/>' : `${level > 0 ? '<path d="M10.5 4.8a3.3 3.3 0 0 1 0 4.4"/>' : ''}${level > 50 ? '<path d="M12.1 2.9a6 6 0 0 1 0 8.2"/>' : ''}`}`, 'mb-spk px', '0 0 16 14');
    const control = svg('<rect x="1.2" y="1.6" width="13.6" height="4.8" rx="2.4"/><circle class="solid" cx="12.4" cy="4" r="1.5"/><rect x="1.2" y="7.8" width="13.6" height="4.8" rx="2.4"/><circle class="solid" cx="3.6" cy="10.2" r="1.5"/>', 'mb-ctlic px', '0 0 16 14');
    const clockIcon = svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>');
    const prevIcon = svg('<path class="solid" d="M18 6.5v11L9.5 12zM6 6v12"/>');
    const nextIcon = svg('<path class="solid" d="M6 6.5v11L14.5 12zM18 6v12"/>');
    const playIcon = svg('<path class="solid" d="M8 5.5v13l11-6.5z"/>');
    const pauseIcon = svg('<rect class="solid" x="7" y="5" width="3.6" height="14" rx="1.2"/><rect class="solid" x="13.4" y="5" width="3.6" height="14" rx="1.2"/>');

    /** A battery 24 x 11.6 (r 3.2) with a small cap; the fill is its level, and a bolt shows while it charges. Fill width is an attribute, never inline style. */
    function batteryIcon(level, charging) {
        const w = Math.max(2, Math.round(19 * Math.max(0, Math.min(1, level)) * 10) / 10);
        const tone = !charging && level <= 0.2 ? ' red' : '';
        return svg(`<rect class="shell" x="0.6" y="0.6" width="22.8" height="10.4" rx="3.2" fill="none"/><rect class="nub" x="24.9" y="3.9" width="1.8" height="3.8" rx=".9"/><rect class="fill" x="2.5" y="2.5" width="${w}" height="6.6" rx="1.9"/>${charging ? '<path class="bolt" d="M13.4 2.5 8.9 6.5h3l-.9 2.7 4.6-4.1h-3.1z"/>' : ''}`, `mb-batt px${tone}${charging ? ' chg' : ''}`, '0 0 27 11.6');
    }

    // ---- The bar ----
    const clockOf = (st, now) => {
        const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][now.getDay()];
        const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][now.getMonth()];
        const mm = String(now.getMinutes()).padStart(2, '0');
        const ss = st.seconds ? `:${String(now.getSeconds()).padStart(2, '0')}` : '';
        const hh = st.hour12 === false ? String(now.getHours()).padStart(2, '0') : String(now.getHours() % 12 || 12);
        return `${day} ${now.getDate()} ${month} ${hh}:${mm}${ss}${st.hour12 === false ? '' : now.getHours() < 12 ? ' AM' : ' PM'}`;
    };
    let fixedNow = null;
    const nowDate = () => fixedNow || new Date();
    const focusText = (f) => {
        const left = f.paused ? f.left : Math.max(0, f.endsAt - Date.now());
        const m = Math.ceil(left / 60000);
        return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
    };

    /** One item on the right of the bar. `sys` is the battery and network as the page knows them. */
    function itemHtml(id, st, sys) {
        switch (id) {
            case 'fyx': {
                const kind = st.agent === 'working' ? 'work' : st.agent === 'waiting' ? 'wait' : '';
                const word = kind === 'work' ? 'FreeAgentCoder is working' : kind === 'wait' ? 'FreeAgentCoder needs your OK' : 'Fyx';
                // Nothing to say: no empty ring (the owner, 5 Dec: "the small circle looks odd"). It shows only while the agent works or waits.
                if (!kind) {
                    return '';
                }
                return `<button class="mb-i" data-item="fyx" title="${word}" aria-label="${word}"><i class="mb-dot ${kind}"></i></button>`;
            }
            case 'media':
                return st.media ? `<button class="mb-i" data-item="media" data-open="media" title="${h(st.media.title)}" aria-label="Now playing"><span class="mb-wave ${st.media.playing ? 'play' : ''}"><i></i><i></i><i></i><i></i></span></button>` : '';
            case 'focus':
                return st.focus ? `<button class="mb-i" data-item="focus" title="Focus timer" aria-label="Focus timer">${clockIcon}<span data-focus>${focusText(st.focus)}</span></button>` : '';
            case 'wifi': {
                const online = sys.online !== false;
                const arcs = st.wifi?.state === 'on' ? (st.wifi.signal >= 67 ? 3 : st.wifi.signal >= 34 ? 2 : 1) : 3;
                return `<button class="mb-i" data-item="wifi" data-open="wifi" title="Wi-Fi" aria-label="Wi-Fi">${wifiIcon(arcs, online)}</button>`;
            }
            case 'battery': {
                const b = sys.battery;
                const level = b ? b.level : 1;
                return `<button class="mb-i" data-item="battery" data-open="battery" title="Battery" aria-label="Battery"><span class="mb-pct">${Math.round(level * 100)}%</span>${batteryIcon(level, !!b?.charging)}</button>`;
            }
            case 'volume':
                return `<button class="mb-i" data-item="volume" data-open="volume" title="Sound" aria-label="Sound">${speaker(st.volume ? st.volume.level : 60, !!st.volume?.muted)}</button>`;
            case 'control':
                return `<button class="mb-i" data-item="control" data-open="control" title="Control Centre" aria-label="Control Centre">${control}</button>`;
            case 'clock':
                return `<button class="mb-i" data-item="clock" data-open="clock" aria-label="Date and time"><span data-clock>${clockOf(st, nowDate())}</span></button>`;
            default:
                return '';
        }
    }

    /** Which right-hand item goes first when the room beside the notch runs short (the clock is kept longest). Same as lib/notch.js. */
    const DROP_ORDER = ['media', 'focus', 'fyx', 'wifi', 'volume', 'battery', 'control', 'clock'];

    /**
     * The bar. With the island resting as a notch (st.notch) the bar is three columns, left | the notch's gap | right, so the
     * items never go under the notch: the gap is the resting notch plus 16 px each side (st.gap, from lib/notch.js).
     * st.standin draws the notch itself, for the pictures (the real one is the island's own window).
     */
    function barHtml(st, sys = {}) {
        // Chameleon (look 'match'): once a colour is known the bar is that colour (data-match; paintMatch sets it), else the glass.
        const matched = st.look === 'match' && /^#[0-9a-f]{6}$/i.test(st.match || '');
        const cls = `mb-bar ${st.dark ? 'dark' : 'light'} ${st.solid ? 'solid' : ''} ${st.tall ? 'tall' : ''} ${st.notch ? 'notch' : ''} ${st.shape && st.shape !== 'notch' ? 'pillbar' : ''} ${matched ? 'chameleon' : ''}`;
        const gap = st.notch ? `<span class="mb-notchgap" aria-hidden="true"></span>` : '';
        const stand = st.standin && st.notch ? `<i class="mb-island ${st.shape === 'notch' ? '' : 'pill'}" aria-hidden="true"></i>` : '';
        const apps = (st.apps || []).map(appHtml).join('');
        return `<div class="${cls}" id="mb-bar" data-gap="${Number(st.gap) || 110}" ${matched ? `data-match="${h(st.match)}"` : ''}><div class="mb-left"><button class="mb-i mb-mark" data-open="fyxmenu" title="Fyx" aria-label="Fyx menu">${markFor(st.icon)}</button><span class="mb-app">${h(st.app || 'Desktop')}</span>${apps}</div>${gap}
            <div class="mb-right">${(st.items || []).map((id) => itemHtml(id, st, sys)).join('')}</div>${stand}</div>`;
    }

    /**
     * One app on the bar's left: its own icon (a monogram until the icon is found), the hover pill, its name as the tooltip, and a small dot
     * under it while it has a window open. `data-app` is its place in the saved list: all a click ever sends. `data-open` is what the bar
     * highlights while its small menu (right-click) is the one open.
     */
    function appHtml(a) {
        const pic = a.icon ? `<img class="mb-aic" src="${h(a.icon)}" alt="" draggable="false">` : `<span class="mb-mono">${h(String(a.name || '?').trim().slice(0, 1).toUpperCase())}</span>`;
        return `<button class="mb-i mb-ai" data-app="${Number(a.i)}" data-open="app:${Number(a.i)}" title="${h(a.name)}" aria-label="${h(a.name)}">${pic}${a.running ? '<i class="mb-run"></i>' : ''}</button>`;
    }

    // ---- Chameleon: the bar's colour is a CSS variable set through the style object (the page's rules forbid inline style attributes) ----
    function paintMatch(bar) {
        if (!bar) {
            return;
        }
        const m = /^#([0-9a-f]{6})$/i.exec(bar.dataset.match || '');
        if (m) {
            const rgb = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
            bar.style.setProperty('--match-bg', `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, .94)`);
            bar.style.setProperty('--match-hex', `#${m[1]}`);
        } else {
            bar.style.removeProperty('--match-bg');
            bar.style.removeProperty('--match-hex');
        }
    }
    function paintMatchAll(root = document) {
        root.querySelectorAll('.mb-bar[data-match]').forEach(paintMatch);
    }
    /** The host read a new colour: the bar moves to it (250 ms), the text and icons flip to black or white with it. No new bar is drawn. */
    function applyMatch(msg) {
        if (!barState || barState.look !== 'match' || !/^#[0-9a-f]{6}$/i.test(msg.color)) {
            return;
        }
        barState = { ...barState, match: msg.color, dark: msg.dark };
        const bar = document.getElementById('mb-bar');
        if (!bar) {
            return;
        }
        const first = !bar.classList.contains('chameleon');
        if (first) {
            // From the glass: at once, so the bar is never see-through for a moment in between.
            bar.classList.add('instant');
        }
        bar.dataset.match = msg.color;
        bar.classList.add('chameleon');
        bar.classList.toggle('dark', !!msg.dark);
        bar.classList.toggle('light', !msg.dark);
        paintMatch(bar);
        if (first) {
            void bar.offsetWidth;
            requestAnimationFrame(() => bar.classList.remove('instant'));
        }
    }

    /**
     * Keeps the right-hand items out from under the notch: when they are wider than the room beside it, the lowest priority
     * go first, whole, never cut (the same maths as dropToFit in lib/notch.js). The app's name on the left is never cut; if it
     * is longer than its room it is left whole and the right side gives way.
     */
    function fitBar(root = document) {
        for (const bar of root.querySelectorAll('.mb-bar')) {
            const left = bar.querySelector('.mb-left');
            const right = bar.querySelector('.mb-right');
            const gap = bar.querySelector('.mb-notchgap');
            if (!left || !right) {
                continue;
            }
            // The page's style rules forbid inline style attributes, so the gap is set through the style object.
            if (gap) {
                bar.style.setProperty('--gap', `${Number(bar.dataset.gap) || 110}px`);
            }
            right.querySelectorAll('.mb-i').forEach((el) => (el.style.display = ''));
            left.querySelectorAll('.mb-ai').forEach((el) => (el.style.display = ''));
            // The apps on the left give way first, from the last, whole; only then the right-hand items, lowest priority first. The mark and
            // the front app's name are never cut. With the island's gap each side is a column of (the bar's width - the gap - its 8 px
            // padding either side) / 2; without it the two sides share the bar's width less the padding and a small gap.
            const fixed = left.querySelector('.mb-mark').offsetWidth + left.querySelector('.mb-app').offsetWidth;
            const apps = [...left.querySelectorAll('.mb-ai')];
            const els = [...right.querySelectorAll('.mb-i')].filter((el) => el.offsetWidth > 0);
            const widths = Object.fromEntries(els.map((el) => [el.dataset.item, el.offsetWidth]));
            let rightRoom;
            let appsRoom;
            if (gap) {
                rightRoom = (bar.clientWidth - gap.offsetWidth - 16) / 2;
                appsRoom = rightRoom;
            } else {
                const total = bar.clientWidth - 16 - 12;
                const rightWidth = els.reduce((n, el) => n + el.offsetWidth, 0);
                appsRoom = total - rightWidth;
                rightRoom = total - fixed;
            }
            const stay = appsThatFit(apps.map((el) => el.offsetWidth), fixed, appsRoom);
            apps.forEach((el, i) => (el.style.display = i < stay ? '' : 'none'));
            const keep = new Set(dropToFit(els.map((el) => el.dataset.item), widths, rightRoom - (gap ? 0 : apps.slice(0, stay).reduce((n, el) => n + el.offsetWidth, 0)), DROP_ORDER));
            els.forEach((el) => (el.style.display = keep.has(el.dataset.item) ? '' : 'none'));
        }
    }
    /** How many apps stay on the left when the room is short: dropped from the end, whole (the same maths as appsThatFit in lib/menubar.js). */
    function appsThatFit(widths, fixed, room) {
        let n = widths.length;
        let total = fixed + widths.reduce((s, w) => s + w, 0);
        while (n > 0 && total > room) {
            n -= 1;
            total -= widths[n];
        }
        return n;
    }
    function dropToFit(items, widths, room, priority) {
        const keep = items.slice();
        const total = () => keep.reduce((n, id) => n + (widths[id] || 0), 0);
        const rank = (id) => priority.indexOf(id);
        while (keep.length && total() > room) {
            let at = 0;
            for (let i = 1; i < keep.length; i++) {
                if (rank(keep[i]) < rank(keep[at])) {
                    at = i;
                }
            }
            keep.splice(at, 1);
        }
        return keep;
    }

    // ---- The clock: on the minute, or on the second when asked; nothing otherwise ----
    let clockTimer = 0;
    let clockState = null;
    function tickClock() {
        clearTimeout(clockTimer);
        const spots = document.querySelectorAll('[data-clock]');
        const focus = document.querySelectorAll('[data-focus]');
        if (!clockState || (!spots.length && !focus.length)) {
            return;
        }
        spots.forEach((el) => (el.textContent = clockOf(clockState, nowDate())));
        if (clockState.focus) {
            focus.forEach((el) => (el.textContent = focusText(clockState.focus)));
        }
        if (fixedNow) {
            return;
        }
        const ms = clockState.seconds ? 1000 - (Date.now() % 1000) : 60000 - (Date.now() % 60000);
        clockTimer = setTimeout(tickClock, ms + 15);
    }
    function startClock(st) {
        clockState = st;
        tickClock();
    }

    // ---- The glass: the wallpaper's own top strip, blurred, behind the bar (5 Dec 2026) ----
    // main.js sends the strip at a quarter of its size, already fitted to the screen. It is drawn once into a canvas with its edges
    // carried outward (so the blur has picture to take from at the screen's edges), blurred and made richer by the CSS (30 px,
    // saturate 1.6), and tinted by the bar's own colour on top. Nothing redraws until the wallpaper or the screen changes.
    let glass = null;
    function glassEl() {
        if (!glass) {
            const wrap = document.createElement('span');
            wrap.className = 'mb-glass';
            wrap.setAttribute('aria-hidden', 'true');
            const canvas = document.createElement('canvas');
            wrap.append(canvas);
            glass = { wrap, canvas, ready: false };
        }
        return glass;
    }
    /** Puts the glass first inside the bar (a new bar is drawn on every change of state), and says whether there is one. */
    function attachGlass(bar) {
        if (!bar) {
            return;
        }
        const g = glassEl();
        bar.prepend(g.wrap);
        bar.classList.toggle('glass', g.ready);
    }
    function paintGlass(msg) {
        const g = glassEl();
        const done = () => {
            document.getElementById('mb-bar')?.classList.toggle('glass', g.ready);
        };
        if (!msg || (!msg.url && !msg.color)) {
            g.ready = false;
            done();
            return Promise.resolve();
        }
        if (!msg.url) {
            // No picture to read: the desktop's own colour, flat.
            g.canvas.style.display = 'none';
            g.wrap.style.background = msg.color;
            g.ready = true;
            done();
            return Promise.resolve();
        }
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                const pad = 24;
                const w = img.naturalWidth;
                const hh = img.naturalHeight;
                const c = g.canvas;
                c.width = w + pad * 2;
                c.height = hh + pad;
                const ctx = c.getContext('2d');
                ctx.drawImage(img, pad, pad);
                ctx.drawImage(img, 0, 0, 1, hh, 0, pad, pad, hh);
                ctx.drawImage(img, w - 1, 0, 1, hh, pad + w, pad, pad, hh);
                ctx.drawImage(c, 0, pad, c.width, 1, 0, 0, c.width, pad);
                const k = (msg.W || w * 4) / w;
                // The page's style rules forbid inline style attributes, so the sizes go through the style object.
                g.wrap.style.background = '';
                c.style.display = '';
                c.style.width = `${c.width * k}px`;
                c.style.height = `${c.height * k}px`;
                c.style.left = `${-pad * k}px`;
                c.style.top = `${-pad * k}px`;
                g.ready = true;
                done();
                resolve();
            };
            img.onerror = () => {
                g.ready = false;
                done();
                resolve();
            };
            img.src = msg.url;
        });
    }

    // ---- The bar page ----
    const sysNow = { online: navigator.onLine, battery: null };
    let barState = null;

    function renderBar() {
        const root = document.getElementById('mb-root');
        if (!root || !barState) {
            return;
        }
        root.innerHTML = barHtml(barState, sysNow);
        paintMatch(document.getElementById('mb-bar'));
        attachGlass(document.getElementById('mb-bar'));
        fitBar(root);
        document.getElementById('mb-bar').classList.toggle('away', hidden);
        startClock(barState);
        markOpen();
    }
    let hidden = false;
    // The item whose menu is open right now, as the host last said ('' = none).
    let openId = '';
    function markOpen() {
        if (role === 'snap') {
            return;
        }
        for (const el of document.querySelectorAll('#mb-root [data-open]')) {
            el.classList.toggle('open', !!openId && el.dataset.open === openId);
        }
    }
    window.addEventListener('resize', () => fitBar());

    function sendSys() {
        window.fyx.mb.sys({ online: sysNow.online, battery: sysNow.battery });
    }

    function startBar() {
        document.getElementById('mb-root').addEventListener('click', (e) => {
            // An app on the bar: only its place in the saved list is sent (the host finds its window or opens it).
            const appEl = e.target.closest('[data-app]');
            if (appEl) {
                window.fyx.mb.app(Number(appEl.dataset.app));
                return;
            }
            const open = e.target.closest('[data-open]');
            if (open) {
                // The host answers with the menu that is really open (mb:openId); only that item is highlighted.
                const r = open.getBoundingClientRect();
                window.fyx.mb.open(open.dataset.open, { x: Math.round(r.left), w: Math.round(r.width) });
            } else if (e.target.closest('[data-item="fyx"]')) {
                window.fyx.mb.agent();
            } else if (e.target.closest('[data-item="focus"]')) {
                window.fyx.mb.agent();
            } else if (openId) {
                // A press anywhere else on the bar closes the open menu, as on a Mac.
                window.fyx.mb.closePanel();
            }
        });
        // Right-click on an app: its small menu (New Window, Remove from Bar), opened like any other menu, so it is the one that is highlighted.
        document.getElementById('mb-root').addEventListener('contextmenu', (e) => {
            const appEl = e.target.closest('[data-app]');
            e.preventDefault();
            if (appEl) {
                const r = appEl.getBoundingClientRect();
                window.fyx.mb.open(appEl.dataset.open, { x: Math.round(r.left), w: Math.round(r.width) });
            }
        });
        window.fyx.mb.onOpenId((id) => {
            openId = id;
            markOpen();
        });
        window.fyx.mb.onMatch(applyMatch);
        document.documentElement.addEventListener('mouseenter', () => window.fyx.mb.hover(true));
        document.documentElement.addEventListener('mouseleave', () => window.fyx.mb.hover(false));
        window.fyx.mb.onState((st) => {
            barState = st;
            renderBar();
        });
        window.fyx.mb.onWall((msg) => void paintGlass(msg));
        window.fyx.mb.wallNow().then((msg) => paintGlass(msg), () => undefined);
        window.fyx.mb.onReveal((on) => {
            hidden = !on;
            document.getElementById('mb-bar')?.classList.toggle('away', hidden);
        });
        // Battery and network arrive as events: nothing is polled.
        window.addEventListener('online', () => ((sysNow.online = true), renderBar(), sendSys()));
        window.addEventListener('offline', () => ((sysNow.online = false), renderBar(), sendSys()));
        if (navigator.getBattery) {
            navigator.getBattery().then((b) => {
                const take = () => {
                    sysNow.battery = { level: b.level, charging: b.charging, chargingTime: b.chargingTime, dischargingTime: b.dischargingTime };
                    renderBar();
                    sendSys();
                };
                for (const ev of ['levelchange', 'chargingchange', 'chargingtimechange', 'dischargingtimechange']) {
                    b.addEventListener(ev, take);
                }
                take();
            }).catch(() => sendSys());
        } else {
            sendSys();
        }
        window.fyx.mb.state().then((st) => {
            barState = st;
            renderBar();
        });
    }

    // ---- The Control Centre (6 Dec 2026): rounded modules on a two-column grid, as macOS draws it, with Fyx's own switches among them ----
    // The host sends `cc` (lib/menubar.js ccView): what each module shows, from what is known. A module with nothing to show is not drawn;
    // one still waiting for the system's answer is dimmed. Switches change at once and go back if the host says it did not work; the page is
    // patched in place (no redraw), so a focus ring, a hover or a slider in the hand is never lost.
    const cci = (body, cls = '') => svg(body, `cc-i ${cls}`);
    const SUN = '<circle cx="12" cy="12" r="4"/><path d="M12 2.2v2.1M12 19.7v2.1M4.9 4.9l1.5 1.5M17.6 17.6l1.5 1.5M2.2 12h2.1M19.7 12h2.1M4.9 19.1l1.5-1.5M17.6 6.4l1.5-1.5"/>';
    const SPK = '<path class="solid" d="M4 9.6h3l4.2-3.6c.5-.4 1.3 0 1.3.6v10.8c0 .6-.8 1-1.3.6L7 14.4H4a1 1 0 0 1-1-1v-3.8a1 1 0 0 1 1-1z"/>';
    const CC = {
        wifi: cci('<path d="M2 8.8a15 15 0 0 1 20 0"/><path d="M5 12.9a10 10 0 0 1 14 0"/><path d="M8.5 16.4a5 5 0 0 1 7 0"/><circle class="solid" cx="12" cy="19.8" r="1.3"/>'),
        bluetooth: cci('<path d="m7 7 10 10-5 5V2l5 5L7 17"/>'),
        nearby: cci('<path d="M7.6 15.6A5.7 5.7 0 1 1 16.4 15.6"/><path d="M4.4 18A9.6 9.6 0 1 1 19.6 18"/><circle class="solid" cx="12" cy="12" r="1.6"/>'),
        island: cci('<rect x="3" y="4.5" width="18" height="15" rx="4"/><rect class="solid" x="8.4" y="7.4" width="7.2" height="2.6" rx="1.3"/>'),
        widget: cci('<rect x="3.5" y="3.5" width="7.5" height="7.5" rx="2.2"/><rect x="13" y="3.5" width="7.5" height="7.5" rx="2.2"/><rect x="3.5" y="13" width="7.5" height="7.5" rx="2.2"/><rect x="13" y="13" width="7.5" height="7.5" rx="2.2"/>'),
        dark: cci('<circle cx="12" cy="12" r="8.6"/><path class="solid" d="M12 3.4a8.6 8.6 0 0 1 0 17.2z"/>'),
        moon: cci('<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>'),
        timer: cci('<path d="M10 2.6h4"/><path d="m12 14 3-3"/><circle cx="12" cy="14" r="8"/>'),
        hide: cci('<rect x="3" y="4.5" width="18" height="15" rx="3.6"/><path d="M3 9.5h18"/><path d="m9.4 16.2 2.6-2.6 2.6 2.6"/>'),
        sun: cci(SUN),
        spkLow: cci(SPK),
        spkOn: cci(`${SPK}<path d="M15.8 9.3a4.2 4.2 0 0 1 0 5.4"/><path d="M18.5 6.7a8 8 0 0 1 0 10.6"/>`),
        spkOff: cci(`${SPK}<path d="m15.8 9.8 5 4.4M20.8 9.8l-5 4.4"/>`),
        calc: cci('<rect x="4.5" y="2.5" width="15" height="19" rx="3"/><path d="M8 7h8"/><circle class="solid" cx="8.4" cy="11.6" r=".95"/><circle class="solid" cx="12" cy="11.6" r=".95"/><circle class="solid" cx="15.6" cy="11.6" r=".95"/><circle class="solid" cx="8.4" cy="15" r=".95"/><circle class="solid" cx="12" cy="15" r=".95"/><circle class="solid" cx="15.6" cy="15" r=".95"/><circle class="solid" cx="8.4" cy="18.2" r=".95"/><circle class="solid" cx="12" cy="18.2" r=".95"/><circle class="solid" cx="15.6" cy="18.2" r=".95"/>'),
        scan: cci('<path d="M3 8V6a3 3 0 0 1 3-3h2"/><path d="M16 3h2a3 3 0 0 1 3 3v2"/><path d="M21 16v2a3 3 0 0 1-3 3h-2"/><path d="M8 21H6a3 3 0 0 1-3-3v-2"/><circle cx="12" cy="12" r="3.2"/>'),
        gear: cci('<path d="M12.2 2h-.4a2 2 0 0 0-2 2v.2a2 2 0 0 1-1 1.7l-.4.3a2 2 0 0 1-2 0l-.2-.1a2 2 0 0 0-2.7.7l-.2.4a2 2 0 0 0 .7 2.7l.2.1a2 2 0 0 1 1 1.7v.5a2 2 0 0 1-1 1.7l-.2.1a2 2 0 0 0-.7 2.7l.2.4a2 2 0 0 0 2.7.7l.2-.1a2 2 0 0 1 2 0l.4.3a2 2 0 0 1 1 1.7v.2a2 2 0 0 0 2 2h.4a2 2 0 0 0 2-2v-.2a2 2 0 0 1 1-1.7l.4-.3a2 2 0 0 1 2 0l.2.1a2 2 0 0 0 2.7-.7l.2-.4a2 2 0 0 0-.7-2.7l-.2-.1a2 2 0 0 1-1-1.7v-.5a2 2 0 0 1 1-1.7l.2-.1a2 2 0 0 0 .7-2.7l-.2-.4a2 2 0 0 0-2.7-.7l-.2.1a2 2 0 0 1-2 0l-.4-.3a2 2 0 0 1-1-1.7V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>'),
        note: cci('<path d="M9 18V5.5l11-2V16"/><circle cx="6.2" cy="18" r="2.8"/><circle cx="17.2" cy="16" r="2.8"/>'),
        prev: cci('<path class="solidr" d="M11 6.5v11L3.6 12zM20.4 6.5v11L13 12z"/>'),
        next: cci('<path class="solidr" d="M13 6.5v11l7.4-5.5zM3.6 6.5v11L11 12z"/>'),
        play: cci('<path class="solidr" d="M7.6 5.4v13.2L18.6 12z"/>'),
        pause: cci('<rect class="solidr" x="6.6" y="5.2" width="3.6" height="13.6" rx="1.2"/><rect class="solidr" x="13.8" y="5.2" width="3.6" height="13.6" rx="1.2"/>'),
    };
    const dis = (m) => (m.wait ? 'disabled' : '');
    const sub = (m) => (m.sub ? `<small>${h(m.sub)}</small>` : '');

    /** The modules, in order, each with a key (data-m) the patching goes by. A module the host says is not there is not drawn. */
    function ccModules(c) {
        const out = [];
        // Wi-Fi and Bluetooth: the circle switches the radio; the words open its Settings page.
        const split = (key, icon, title, m, cmd) => `<div class="cc-m cc-pill${m.on ? ' cc-on' : ''}${m.wait ? ' wait' : ''}" data-m="${key}"><button class="cc-ic" data-cc-tog="${key}" role="switch" aria-checked="${!!m.on}" aria-label="${title}" ${dis(m)}>${icon}</button><button class="cc-tx" data-cmd="${cmd}" aria-label="${title} settings"><b>${title}</b>${sub(m)}</button></div>`;
        // A module that is one switch all over (Dark Mode, Focus, and Fyx's own).
        const whole = (key, icon, title, m, tone = 'cc-on') => `<button class="cc-m cc-pill cc-whole${m.on ? ` ${tone}` : ''}${m.wait ? ' wait' : ''}" data-m="${key}" data-cc-tog="${key}" role="switch" aria-checked="${!!m.on}" ${dis(m)}><span class="cc-ic">${icon}</span><span class="cc-tx"><b>${title}</b>${sub(m)}</span></button>`;
        if (c.wifi && c.wifi.show) {
            out.push(split('wifi', CC.wifi, 'Wi-Fi', c.wifi, 'wifi-settings'));
        }
        if (c.bluetooth && c.bluetooth.show) {
            out.push(split('bluetooth', CC.bluetooth, 'Bluetooth', c.bluetooth, 'bluetooth-settings'));
        }
        const m = c.media;
        const no = m ? '' : 'disabled';
        out.push(`<div class="cc-m cc-now${m ? '' : ' idle'}" data-m="media"><div class="cc-art">${CC.note}</div><div class="cc-nt"><b>${h(m ? m.title : 'Not Playing')}</b>${m && m.artist ? `<small>${h(m.artist)}</small>` : ''}</div><div class="cc-mc"><button data-cmd="media:prev" aria-label="Previous" ${no}>${CC.prev}</button><button class="cc-pp" data-cmd="media:playpause" aria-label="${m && m.playing ? 'Pause' : 'Play'}" ${no}>${m && m.playing ? CC.pause : CC.play}</button><button data-cmd="media:next" aria-label="Next" ${no}>${CC.next}</button></div></div>`);
        out.push(`<button class="cc-m cc-pill cc-whole" data-m="nearby" data-cmd="nearby-settings"><span class="cc-ic">${CC.nearby}</span><span class="cc-tx"><b>Nearby Sharing</b></span></button>`);
        const small = (key, icon, title, on) => `<button class="cc-m cc-small${on ? ' cc-on' : ''}" data-m="${key}" data-cc-tog="${key}" role="switch" aria-checked="${!!on}" title="${title}" aria-label="${title}">${icon}<small>${title}</small></button>`;
        out.push(`<div class="cc-pair" data-m="pair">${small('island', CC.island, 'Island', c.island)}${small('widget', CC.widget, 'Widget', c.widget)}</div>`);
        if (c.darkMode && c.darkMode.show) {
            out.push(whole('darkMode', CC.dark, 'Dark Mode', c.darkMode, 'cc-white'));
        }
        out.push(whole('focus', CC.moon, 'Focus', c.focus));
        if (Number.isFinite(c.brightness)) {
            out.push(`<div class="cc-m cc-slider" data-m="display"><button class="cc-st" data-cmd="display-settings" aria-label="Display settings">Display</button><div class="cc-sr">${cci(SUN, 'sm')}<input class="cc-range" type="range" min="0" max="100" value="${c.brightness}" data-cc-range="brightness" aria-label="Display brightness">${CC.sun}</div></div>`);
        }
        if (c.volume) {
            const v = c.volume;
            out.push(`<div class="cc-m cc-slider${v.muted ? ' muted' : ''}" data-m="sound"><button class="cc-st" data-cmd="sound-settings" aria-label="Sound settings">Sound</button><div class="cc-sr">${CC.spkLow}<input class="cc-range" type="range" min="0" max="100" value="${v.level}" data-cc-range="volume" aria-label="Volume"><button class="cc-mute${v.muted ? ' on' : ''}" data-cc-tog="mute" aria-pressed="${!!v.muted}" aria-label="${v.muted ? 'Unmute' : 'Mute'}" title="${v.muted ? 'Unmute' : 'Mute'}">${v.muted ? CC.spkOff : CC.spkOn}</button></div></div>`);
        }
        out.push(whole('seconds', CC.timer, 'Show Seconds', { on: c.seconds, sub: '' }));
        out.push(whole('autohide', CC.hide, 'Hide Automatically', { on: c.autohide, sub: '' }));
        out.push(`<div class="cc-dock" data-m="dock"><button class="cc-rb" data-cmd="calculator" title="Calculator" aria-label="Calculator">${CC.calc}</button><button class="cc-rb" data-cmd="screenshot" title="Screenshot" aria-label="Screenshot">${CC.scan}</button><button class="cc-rb" data-cmd="fyx-settings" title="Fyx Settings" aria-label="Fyx Settings">${CC.gear}</button></div>`);
        out.push('<div class="cc-foot" data-m="foot"><button class="cc-edit" data-cmd="customise">Edit Controls</button></div>');
        return out.join('');
    }
    const ccHtml = (c) => `<div class="cc-grid" id="cc-grid">${ccModules(c)}</div>`;

    // The slider's fill is set through the style object (the page's rules forbid inline style attributes): 0..1 of the way along.
    function ccPaintRanges(root = document) {
        root.querySelectorAll('.cc-range').forEach((r) => r.style.setProperty('--f', String((Number(r.value) || 0) / 100)));
    }

    /** What is on screen: the host's last word (ccHost), with a switch that is still being answered kept as the person set it (ccState). */
    let ccHost = null;
    let ccState = null;
    const ccPending = new Set();
    const ccRangeAt = {};
    function ccTake(next) {
        const keep = ccState;
        ccHost = next;
        ccState = { ...next };
        for (const k of ccPending) {
            if (keep && k in keep) {
                ccState[k] = keep[k];
            }
        }
    }

    /**
     * Makes `live` look like `fresh` without replacing what has not changed (so focus, hover and a moving transition stay): the same tag
     * gets its attributes and children matched, a different one is swapped. A slider is left where the hand is (or was within 1.2 s).
     */
    function morph(live, fresh) {
        if (live.nodeType !== fresh.nodeType || live.nodeName !== fresh.nodeName) {
            live.replaceWith(fresh);
            return;
        }
        if (live.nodeType === 3) {
            if (live.data !== fresh.data) {
                live.data = fresh.data;
            }
            return;
        }
        for (const a of [...live.attributes]) {
            if (!fresh.hasAttribute(a.name) && !(a.name === 'style')) {
                live.removeAttribute(a.name);
            }
        }
        for (const a of [...fresh.attributes]) {
            if (a.name !== 'value' && live.getAttribute(a.name) !== a.value) {
                live.setAttribute(a.name, a.value);
            }
        }
        if (live.nodeName === 'INPUT' && live.type === 'range') {
            const recent = Date.now() - (ccRangeAt[live.dataset.ccRange] || 0) < 1200;
            if (!dragging && !recent && live.value !== fresh.getAttribute('value')) {
                live.value = fresh.getAttribute('value');
            }
            return;
        }
        const have = [...live.childNodes];
        const want = [...fresh.childNodes];
        want.forEach((n, i) => (have[i] ? morph(have[i], n) : live.append(n)));
        for (let i = have.length - 1; i >= want.length; i--) {
            have[i].remove();
        }
    }

    /** Draws ccState into the grid that is already there: modules matched by key, new ones put in their place, gone ones removed. */
    function ccRender() {
        const grid = document.getElementById('cc-grid');
        if (!grid || !ccState) {
            return;
        }
        const tpl = document.createElement('template');
        tpl.innerHTML = ccModules(ccState);
        const want = [...tpl.content.children];
        const have = new Map([...grid.children].map((el) => [el.dataset.m, el]));
        let anchor = null;
        for (let i = want.length - 1; i >= 0; i--) {
            const old = have.get(want[i].dataset.m);
            if (old) {
                morph(old, want[i]);
                have.delete(want[i].dataset.m);
                anchor = old;
            } else {
                grid.insertBefore(want[i], anchor);
                anchor = want[i];
            }
        }
        have.forEach((el) => el.remove());
        ccPaintRanges(grid);
        reportSize();
    }

    /** A switch pressed: it changes at once, the host is asked by its command id, and if the host says no it goes back. */
    async function ccToggle(key) {
        const sk = key === 'mute' ? 'volume' : key;
        if (!ccState || ccPending.has(sk) || (sk === 'volume' && !ccState.volume)) {
            return;
        }
        const was = ccState[sk];
        let cmd = '';
        const flip = (on, extra = {}) => ({ ...(ccState[sk] || {}), on, wait: false, ...extra });
        if (key === 'wifi') {
            const on = !was.on;
            ccState.wifi = flip(on, { sub: on ? 'Turning on' : 'Off' });
            cmd = `radio:wifi:${on ? 'on' : 'off'}`;
        } else if (key === 'bluetooth') {
            const on = !was.on;
            ccState.bluetooth = flip(on, { sub: on ? 'On' : 'Off' });
            cmd = `radio:bluetooth:${on ? 'on' : 'off'}`;
        } else if (key === 'darkMode') {
            const on = !was.on;
            ccState.darkMode = flip(on, { sub: on ? 'On' : 'Off' });
            cmd = `dark:${on ? 'on' : 'off'}`;
        } else if (key === 'focus') {
            const on = !was.on;
            ccState.focus = { on, sub: on ? '25 min left' : '' };
            cmd = on ? 'focus:start' : 'focus:stop';
        } else if (key === 'mute') {
            ccState.volume = { ...was, muted: !was.muted };
            cmd = 'mute';
        } else if (['island', 'widget', 'seconds', 'autohide'].includes(key)) {
            ccState[key] = !was;
            cmd = `toggle:${key}`;
        } else {
            return;
        }
        ccPending.add(sk);
        ccRender();
        let ok = false;
        try {
            const r = await window.fyx.mb.run(cmd, false);
            ok = !r || r.ok !== false;
        } catch {
            ok = false;
        }
        ccPending.delete(sk);
        // Went wrong: back to what it was. Went right: what the host now says (it sent it while this was still being answered).
        ccState[sk] = ok && ccHost ? ccHost[sk] : was;
        ccRender();
    }

    /** At most one send every `ms` while a slider is dragged; the last value always goes (on release, at once). */
    const sendAt = {};
    function ccSend(slot, ms, send, now = false) {
        const s = (sendAt[slot] = sendAt[slot] || { last: 0, timer: 0 });
        clearTimeout(s.timer);
        const wait = now ? 0 : Math.max(0, s.last + ms - Date.now());
        if (!wait) {
            s.last = Date.now();
            send();
        } else {
            s.timer = setTimeout(() => ((s.last = Date.now()), send()), wait);
        }
    }
    function ccSlide(range, now) {
        const v = Math.max(0, Math.min(100, Math.round(Number(range.value) || 0)));
        const key = range.dataset.ccRange;
        range.style.setProperty('--f', String(v / 100));
        ccRangeAt[key] = Date.now();
        if (key === 'brightness') {
            ccState.brightness = v;
            ccSend('b', 150, () => void window.fyx.mb.run(`brightness:${v}`, false), now);
        } else if (key === 'volume' && ccState.volume) {
            ccState.volume = { ...ccState.volume, level: v };
            ccSend('v', 100, () => window.fyx.mb.volume(v), now);
        }
    }

    function bindControlCentre(root) {
        root.addEventListener('input', (e) => {
            const r = e.target.closest?.('.cc-range');
            if (r) {
                ccSlide(r, false);
            }
        });
        root.addEventListener('change', (e) => {
            const r = e.target.closest?.('.cc-range');
            if (r) {
                ccSlide(r, true);
            }
        });
        root.addEventListener('pointerdown', (e) => {
            if (e.target.closest?.('.cc-range')) {
                dragging = true;
            }
        });
        const up = () => (dragging = false);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
        window.addEventListener('blur', up);
    }

    // ---- Menus ----
    const rowHtml = (it) => {
        if (it.kind === 'sep') {
            return '<div class="mb-sepline"></div>';
        }
        if (it.kind === 'row') {
            return `<div class="mb-kv"><span>${h(it.label)}</span><span class="mb-val">${h(it.value)}</span></div>`;
        }
        if (it.kind === 'switch') {
            return `<button class="mb-switch ${it.on ? 'on' : ''}" data-cmd="${h(it.cmd)}" role="switch" aria-checked="${!!it.on}"><span>${h(it.label)}</span><span class="mb-tog"></span></button>`;
        }
        if (it.kind === 'slider') {
            return `<div class="mb-sl"><input class="mb-range" type="range" min="0" max="100" value="${Number(it.value) || 0}" ${it.muted ? 'data-muted="1"' : ''} aria-label="Volume"></div>`;
        }
        if (it.kind === 'now') {
            return `<div class="mb-now"><b>${h(it.title)}</b><span>${h(it.artist)}</span></div>
                <div class="mb-ctl"><button class="mb-circ" data-cmd="media:prev" aria-label="Previous">${prevIcon}</button><button class="mb-circ main" data-cmd="media:playpause" aria-label="${it.playing ? 'Pause' : 'Play'}">${it.playing ? pauseIcon : playIcon}</button><button class="mb-circ" data-cmd="media:next" aria-label="Next">${nextIcon}</button></div>`;
        }
        if (it.sub) {
            const list = it.sub.length ? it.sub.map((s) => `<button class="mb-row" data-cmd="${h(s.id)}"><span>${h(s.label)}</span></button>`).join('') : `<div class="mb-empty">${h(it.empty || 'Nothing here')}</div>`;
            return `<div class="mb-subhost"><button class="mb-row" data-sub="${h(it.cmd)}"><span>${h(it.label)}</span><span class="mb-chev">›</span></button><div class="mb-menu mb-fly" data-fly="${h(it.cmd)}">${list}</div></div>`;
        }
        return `<button class="mb-row" data-cmd="${h(it.cmd)}" ${it.sure ? `data-sure="${h(it.sure.title)}" data-go="${h(it.sure.button)}"` : ''}><span>${h(it.label)}</span>${it.shortcut ? `<span class="mb-sc">${h(it.shortcut)}</span>` : ''}</button>`;
    };

    const wrapClass = (p) => `mb-wrap ${p.dark ? 'dark' : 'light'} ${p.solid ? 'solid' : ''}${p.cc ? ' cc-wrap' : ''}`;
    function panelHtml(p) {
        // The Control Centre is its own kind of panel: a group of modules, not a list of rows.
        if (p.cc) {
            return `<div class="${wrapClass(p)}" id="mb-wrap"><div class="mb-menu cc" id="mb-menu" role="group" aria-label="Control Centre">${ccHtml(p.cc)}</div></div>`;
        }
        return `<div class="${wrapClass(p)}" id="mb-wrap"><div class="mb-menu" id="mb-menu">${(p.items || []).map(rowHtml).join('')}</div></div>`;
    }

    /** Tells main how big the menu is (with a flyout, wider), so its window fits it exactly. */
    function reportSize() {
        const menu = document.getElementById('mb-menu');
        if (!menu) {
            return;
        }
        const r = menu.getBoundingClientRect();
        const fly = document.querySelector('.mb-fly.show');
        const right = fly ? fly.getBoundingClientRect().right : r.right;
        const bottom = fly ? Math.max(r.bottom, fly.getBoundingClientRect().bottom) : r.bottom;
        // From the top of the page, not of the menu: the Control Centre hangs a few px below the bar (its wrap has top padding); every other menu starts at 0.
        window.fyx.mb.panelSize(Math.ceil(right - r.left), Math.ceil(bottom));
    }

    function bindMenu(root, live) {
        const range = root.querySelector('.mb-range');
        if (range) {
            const paint = () => range.style.setProperty('--v', `${range.value}%`);
            paint();
            range.addEventListener('input', () => {
                paint();
                if (live) {
                    window.fyx.mb.volume(Number(range.value));
                }
            });
            range.addEventListener('pointerdown', () => (dragging = true));
            window.addEventListener('pointerup', () => (dragging = false));
        }
        root.querySelectorAll('[data-sub]').forEach((row) => {
            const fly = root.querySelector(`[data-fly="${row.dataset.sub}"]`);
            const show = () => {
                fly.classList.add('show');
                row.classList.add('sel');
                live && reportSize();
            };
            row.addEventListener('mouseenter', show);
            row.addEventListener('click', show);
            // Any other row closes the flyout.
            root.querySelectorAll('#mb-menu > .mb-row, #mb-menu > .mb-kv, #mb-menu > .mb-sepline').forEach((other) =>
                other.addEventListener('mouseenter', () => {
                    fly.classList.remove('show');
                    row.classList.remove('sel');
                    live && reportSize();
                }));
        });
    }
    let dragging = false;

    /** "Are you sure?" in place of the menu: Restart, Shut Down and Sign Out never run on one click. */
    function sureHtml(title, button, cmd, p) {
        return `<div class="mb-wrap ${p.dark ? 'dark' : 'light'} ${p.solid ? 'solid' : ''}" id="mb-wrap"><div class="mb-menu" id="mb-menu"><div class="mb-title">${h(title)}</div>
            <div class="mb-note">Are you sure? Anything unsaved in your open apps can be lost.</div>
            <div class="mb-btns"><button class="mb-btn" data-back="1">Cancel</button><button class="mb-btn go" data-sure-go="${h(cmd)}">${h(button)}</button></div></div></div>`;
    }

    let lastPanel = null;
    function showPanel(p) {
        const root = document.getElementById('mb-root');
        // The Control Centre, told again how things are: matched in place (a slider in the hand is left alone), never drawn afresh.
        if (p.cc && p.update && lastPanel?.cc && document.getElementById('cc-grid')) {
            lastPanel = p;
            document.getElementById('mb-wrap').className = wrapClass(p);
            ccTake(p.cc);
            ccRender();
            return;
        }
        // A refresh of the same menu (the volume moved) must not undo what the pointer is doing.
        if (p.update && dragging) {
            return;
        }
        lastPanel = p;
        if (p.cc) {
            ccPending.clear();
            ccTake(p.cc);
        }
        root.innerHTML = panelHtml(p);
        bindMenu(root, true);
        if (p.cc) {
            ccPaintRanges(root);
        }
        document.getElementById('mb-menu').style.width = `${p.width}px`;
        document.querySelectorAll('.mb-fly').forEach((f) => (f.style.width = '260px'));
        // Measured now, not on the next frame: a menu that was hidden gets no frames until it is shown, and it is shown only once it has
        // been measured (a second opening of any menu used to stay invisible).
        reportSize();
        requestAnimationFrame(reportSize);
    }

    function startPanel() {
        const root = document.getElementById('mb-root');
        window.fyx.mb.onPanel(showPanel);
        bindControlCentre(root);
        root.addEventListener('click', async (e) => {
            // A Control Centre switch: changes at once, the host is asked by command id, and it goes back if the host says no.
            const tog = e.target.closest('[data-cc-tog]');
            if (tog) {
                if (!tog.disabled) {
                    void ccToggle(tog.dataset.ccTog);
                }
                return;
            }
            const back = e.target.closest('[data-back]');
            if (back) {
                showPanel({ ...lastPanel, update: false });
                return;
            }
            const go = e.target.closest('[data-sure-go]');
            if (go) {
                await window.fyx.mb.run(go.dataset.sureGo, true);
                return;
            }
            const row = e.target.closest('[data-cmd]');
            if (row) {
                if (row.dataset.sure) {
                    root.innerHTML = sureHtml(row.dataset.sure, row.dataset.go, row.dataset.cmd, lastPanel);
                    document.getElementById('mb-menu').style.width = `${lastPanel.width}px`;
                    // Measured now, not on the next frame: a menu that was hidden gets no frames until it is shown, and it is shown only once it has
        // been measured (a second opening of any menu used to stay invisible).
        reportSize();
        requestAnimationFrame(reportSize);
                    return;
                }
                await window.fyx.mb.run(row.dataset.cmd, false);
                return;
            }
            // The empty margin around the menu: a click there is a click outside it.
            if (!e.target.closest('.mb-menu')) {
                window.fyx.mb.closePanel();
            }
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                window.fyx.mb.closePanel();
            } else if (document.getElementById('cc-grid') && ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
                // The Control Centre: the arrows walk the modules in reading order; a slider keeps its own arrows (they change its value).
                if (e.target.matches?.('input[type="range"]')) {
                    return;
                }
                const stops = [...document.querySelectorAll('#cc-grid button:not([disabled]), #cc-grid input[type="range"]')];
                const at = stops.indexOf(document.activeElement);
                const fwd = e.key === 'ArrowDown' || e.key === 'ArrowRight';
                stops[at < 0 ? (fwd ? 0 : stops.length - 1) : (at + (fwd ? 1 : stops.length - 1)) % stops.length]?.focus();
                e.preventDefault();
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                const rows = [...document.querySelectorAll('#mb-menu > .mb-row, #mb-menu > .mb-subhost > .mb-row, #mb-menu > .mb-switch, #mb-menu .mb-btn')];
                const at = rows.indexOf(document.activeElement);
                const next = e.key === 'ArrowDown' ? (at + 1) % rows.length : (at - 1 + rows.length) % rows.length;
                rows[next]?.focus();
                e.preventDefault();
            }
        });
    }

    // ---- Snapshot: the bar and one menu together, over a made-up wallpaper, with demo data ----
    async function startSnap() {
        // The wallpaper comes the way the real bar gets it (main.js wallStrip; --wall <file> picks the picture for a snapshot).
        const wallMsg = await window.fyx.mb.wallNow().catch(() => null);
        // What the host says about the Chameleon colour and the apps (made up by --match and --fake-apps in a snapshot; never read from the screen).
        const hs = await window.fyx.mb.state().catch(() => null);
        const matched = hs && hs.look === 'match' && /^#[0-9a-f]{6}$/i.test(hs.match || '');
        // -auto: the text follows the wallpaper as it does live; -light / -dark force a look. With a Chameleon colour the text follows that.
        const dark = matched ? !!hs.dark : snapMode.includes('auto') ? !wallMsg?.light : !snapMode.includes('light');
        const solid = snapMode.includes('solid');
        // How the island rests in the picture: the pill (default), or -notch, or -line in the mode's name.
        const shape = snapMode.includes('-notch') ? 'notch' : snapMode.includes('-line') ? 'line' : 'island';
        const st = {
            dark, solid, tall: !snapMode.includes('short'), notch: !snapMode.includes('short'), shape, standin: true, gap: shape === 'notch' ? 199 : shape === 'line' ? 148 : 168, app: query.get('front') || 'Visual Studio Code', agent: 'working', items: ['fyx', 'media', 'wifi', 'battery', 'volume', 'control', 'clock'],
            media: { title: 'Midnight City', artist: 'M83', playing: true }, volume: { level: 55, muted: false }, focus: null, wifi: { state: 'on', name: 'Home Wi-Fi', signal: 82 }, hour12: true, seconds: false,
            look: matched ? 'match' : 'auto', match: matched ? hs.match : '', apps: hs?.apps || [],
            // The top-left mark: the one in the test home's settings, or the one a mode's name asks for (-icon-apple, -icon-google, ...).
            icon: /-icon-([a-z]+)/.exec(snapMode)?.[1] || hs?.icon || 'fac',
        };
        const sys = { online: true, battery: { level: 0.82, charging: snapMode.includes('charging'), chargingTime: 2400, dischargingTime: 17400 } };
        fixedNow = new Date(2026, 11, 5, 21, 34, 0);
        document.documentElement.classList.add('mb-snap');
        const root = document.getElementById('mb-root');
        root.innerHTML = `<div class="mb-wall" id="mb-wall"></div>${snapMode.includes('-window') ? '<div class="mb-fakewin" id="mb-fakewin"><i class="fw-title"></i><i class="fw-body"></i></div>' : ''}${barHtml(st, sys)}<div id="mb-slot"></div>`;
        // The Chameleon colour is set before anything is awaited, as renderBar does, so no frame is ever drawn with the class and no colour.
        paintMatch(document.getElementById('mb-bar'));
        await paintGlass(wallMsg);
        attachGlass(document.getElementById('mb-bar'));
        fitBar(root);
        // -window: a made-up app window under the bar whose title bar is the colour the bar took (a picture cannot show a real app).
        const fakeWin = document.getElementById('mb-fakewin');
        if (fakeWin) {
            fakeWin.style.top = `${document.getElementById('mb-bar').offsetHeight}px`;
            fakeWin.style.setProperty('--fw', matched ? hs.match : '#1F1F1F');
            fakeWin.style.setProperty('--fwb', dark ? '#181818' : '#FFFFFF');
        }
        const wall = document.getElementById('mb-wall');
        wall.style.cssText = wallMsg?.full ? 'position:fixed;inset:0;background-size:cover;background-position:center' : 'position:fixed;inset:0;background:linear-gradient(135deg,#0091FF 0%,#FF9230 60%,#30D158 100%);opacity:.9';
        if (wallMsg?.full) {
            wall.style.backgroundImage = `url("${wallMsg.full}")`;
        }
        const bar = document.getElementById('mb-bar');
        bar.style.position = 'relative';
        const slot = document.getElementById('mb-slot');
        slot.style.cssText = 'position:absolute;top:' + (st.tall ? (shape === 'notch' ? 29 : 34) : 25) + 'px;left:0';
        const open = (item, p, fly) => {
            const el = bar.querySelector(`[data-open="${item}"]`);
            el.classList.add('open');
            // Kept on the screen, as the real window is (lib/menubar-host.js sizePanel).
            slot.style.left = `${Math.max(0, Math.min(Math.round(el.getBoundingClientRect().left) - 19, innerWidth - p.width - 28))}px`;
            slot.innerHTML = panelHtml({ ...p, dark, solid });
            bindMenu(slot, false);
            document.getElementById('mb-menu').style.width = `${p.width}px`;
            document.querySelectorAll('.mb-fly').forEach((f) => (f.style.width = '260px'));
            if (fly) {
                document.querySelector(`[data-sub="${fly}"]`).classList.add('sel');
                document.querySelector(`[data-fly="${fly}"]`).classList.add('show');
            }
        };
        const FYX = [
            { kind: 'action', cmd: 'about', label: 'About This PC' }, { kind: 'sep' },
            { kind: 'action', cmd: 'settings', label: 'Settings…', shortcut: 'Win I' }, { kind: 'action', cmd: 'store', label: 'Microsoft Store…' },
            { kind: 'action', cmd: 'recent', label: 'Recent Items', sub: ['Quarterly plan.docx', 'invoice-1042.pdf', 'index.html', 'Holiday photos', 'notes.txt'].map((l, i) => ({ id: `recent:${i}`, label: l })) }, { kind: 'sep' },
            { kind: 'action', cmd: 'forcequit', label: 'Force Quit…', shortcut: 'Ctrl Shift Esc' }, { kind: 'sep' },
            { kind: 'action', cmd: 'sleep', label: 'Sleep' }, { kind: 'action', cmd: 'restart', label: 'Restart…', sure: { title: 'Restart your PC?', button: 'Restart' } }, { kind: 'action', cmd: 'shutdown', label: 'Shut Down…', sure: { title: 'Shut down your PC?', button: 'Shut Down' } }, { kind: 'sep' },
            { kind: 'action', cmd: 'lock', label: 'Lock Screen', shortcut: 'Win L' }, { kind: 'action', cmd: 'signout', label: 'Sign Out…', sure: { title: 'Sign out of Windows?', button: 'Sign Out' } },
        ];
        if (snapMode.includes('-menu')) {
            slot.style.left = '0px';
            bar.querySelector('[data-open="fyxmenu"]').classList.add('open');
            open('fyxmenu', { width: 240, items: FYX }, 'recent');
            slot.style.left = '0px';
        } else if (snapMode.includes('-battery')) {
            open('battery', { width: 260, items: [{ kind: 'row', label: 'Battery', value: '82%' }, { kind: 'row', label: 'Power Source', value: sys.battery.charging ? 'Power Adapter' : 'Battery' }, { kind: 'row', label: sys.battery.charging ? 'Time to Full' : 'Time Left', value: sys.battery.charging ? '40 min' : '4 h 50 min' }, { kind: 'sep' }, { kind: 'action', cmd: 'battery-settings', label: 'Battery Settings…' }] });
        } else if (snapMode.includes('-media')) {
            open('media', { width: 280, items: [{ kind: 'now', title: 'Midnight City', artist: 'M83', playing: true }] });
        } else if (snapMode.includes('-appmenu') && st.apps[1]) {
            // The small menu of the second app on the bar (right-click on it); only that app is highlighted.
            open(`app:${st.apps[1].i}`, { width: 180, items: [{ kind: 'action', cmd: 'app-new:1', label: 'New Window' }, { kind: 'sep' }, { kind: 'action', cmd: 'app-remove:1', label: 'Remove from Bar' }] });
        } else if (snapMode.includes('-control')) {
            // The Control Centre, drawn from made-up values (a picture never reads or sets anything on the computer). Modes: -sparse (no Bluetooth,
            // no brightness, nothing playing), -idle (nothing playing), -focus (a timer running), -off (Wi-Fi and Bluetooth off, dark mode the other way).
            const sparse = snapMode.includes('-sparse');
            const off = snapMode.includes('-off');
            open('control', {
                width: 340,
                cc: {
                    wifi: { show: true, on: !off, wait: false, sub: off ? 'Off' : 'Home Wi-Fi' },
                    bluetooth: { show: !sparse, on: !off, wait: false, sub: off ? 'Off' : 'On' },
                    darkMode: { show: true, on: off ? !dark : dark, wait: false, sub: (off ? !dark : dark) ? 'On' : 'Off' },
                    brightness: sparse ? null : 72,
                    volume: { level: 55, muted: snapMode.includes('-muted') },
                    media: sparse || snapMode.includes('-idle') ? null : { title: 'Midnight City', artist: 'M83', playing: true },
                    island: true, widget: !off, seconds: false, autohide: false,
                    focus: snapMode.includes('-focus') ? { on: true, sub: '18 min left' } : { on: false, sub: '' },
                },
            });
            ccPaintRanges(slot);
        }
        // A picture is only taken once the wallpaper is decoded and the Chameleon colour has no transition left to run (a snapshot has no motion).
        if (wallMsg?.full) {
            await new Promise((done) => {
                const img = new Image();
                img.onload = img.onerror = done;
                img.src = wallMsg.full;
            });
        }
        bar.classList.add('instant');
        requestAnimationFrame(() => requestAnimationFrame(() => window.fyx.mb.painted()));
    }

    // ---- The customise screen (inside Fyx's settings) ----
    // Glass is the wallpaper's own blur (saved as 'auto', the default); Chameleon ('match') takes the colour of what is under the bar.
    const LOOKS = [['auto', 'Glass'], ['match', 'Chameleon'], ['light', 'Light'], ['dark', 'Dark']];
    const LOOK_HELP = { auto: 'Blurs the wallpaper behind the bar', match: 'Takes the colour of the app or wallpaper under the bar', light: 'Always light', dark: 'Always dark' };

    /** The picture of the bar at the top of the screen, drawn by the same code as the real one. */
    function previewHtml(v) {
        const st = { ...v.preview, dark: v.dark, solid: v.menubarSolid, items: v.menubarItems, seconds: v.menubarSeconds, app: v.preview?.app || 'Fyx', tall: !!v.preview?.tall, notch: !!v.preview?.notch, shape: v.preview?.shape, gap: v.preview?.gap, standin: true };
        return `<div class="mb-prev ${st.tall ? '' : 'noisland'} ${v.menubar ? '' : 'idle'}">${barHtml(st, v.preview?.sys || {})}</div>`;
    }

    /** One row per item, as Apple's lists are: a handle at the left, the name left-aligned, an iOS switch at the right. */
    const GRIP = '<svg class="mb-gripsvg" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6.5" r="1.4"/><circle cx="15" cy="6.5" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="17.5" r="1.4"/><circle cx="15" cy="17.5" r="1.4"/></svg>';
    function listHtml(v) {
        return `<ul class="mb-list" id="mb-list">${v.list.map((it) => `<li class="mb-li ${it.on ? '' : 'offrow'}" ${it.on ? 'draggable="true"' : ''} data-id="${it.id}"><span class="mb-grip" aria-hidden="true">${GRIP}</span><span class="mb-lab">${h(it.label)}</span><input type="checkbox" class="cc-sw" role="switch" data-mb="item" data-id="${it.id}" ${it.on ? 'checked' : ''} aria-label="${h(it.label)}"></li>`).join('')}</ul>`;
    }

    const crow = (label, sub, control) => `<div class="cc-row"><span class="cc-lab">${label}${sub ? `<small>${sub}</small>` : ''}</span>${control}</div>`;
    const cseg = (key, current, options) => `<span class="cc-seg" role="radiogroup" aria-label="${key}">${options.map(([v, label]) => `<button type="button" role="radio" aria-checked="${String(current) === String(v)}" class="${String(current) === String(v) ? 'on' : ''}" data-mb="${key}" data-v="${v}">${label}</button>`).join('')}</span>`;

    /**
     * The Menu bar's Customise page: a live preview, then five choices: Look, Transparency, the items (switch on, drag to
     * order), Show seconds and Hide automatically. The bar's own on/off switch is the tile on the Control Centre, not here.
     * Redrawn in place by save(), so it is always what main says is true.
     */
    // ---- Apps on the bar (Customise): a row each, with the icon, move up and down, remove; two ways to add ----
    const AI_UP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 14.5 12 9l5.5 5.5"/></svg>';
    const AI_DOWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 9.5 12 15l5.5-5.5"/></svg>';
    const AI_X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>';
    // The picker: the Start menu's shortcuts (names only; the icons are asked for the rows in sight), the search words, and what the last add said.
    const picker = { open: false, q: '', all: [], icons: {} };
    let appsNote = '';

    function pickRows(v) {
        const q = picker.q.trim().toLowerCase();
        const full = (v.apps || []).length >= (v.maxApps || 8);
        const shown = picker.all.filter((a) => !q || a.name.toLowerCase().includes(q)).slice(0, 40);
        if (!shown.length) {
            return `<div class="mb-pickno">${picker.all.length ? 'No app by that name.' : 'Looking…'}</div>`;
        }
        return shown.map((a) => `<button type="button" class="mb-pr ${a.added ? 'added' : ''}" data-mba="add" data-id="${h(a.id)}" ${a.added || full ? 'disabled' : ''}><span class="mb-arowic"><img alt="" data-pid="${h(a.id)}" ${picker.icons[a.id] ? `src="${h(picker.icons[a.id])}"` : ''}></span><span class="mb-prn">${h(a.name)}</span><span class="mb-pra">${a.added ? 'On the bar' : 'Add'}</span></button>`).join('');
    }

    function appsHtml(v) {
        const apps = v.apps || [];
        const max = v.maxApps || 8;
        const rows = apps.length
            ? apps.map((a, i) => `<div class="mb-arow"><span class="mb-arowic"><img alt="" data-aic="${a.index}" ${a.icon ? `src="${h(a.icon)}"` : ''}></span><span class="cc-lab">${h(a.name)}${a.missing ? '<small>Not found on this PC</small>' : ''}</span><span class="mb-abtns"><button type="button" class="mb-ab" data-mba="up" data-i="${a.index}" aria-label="Move ${h(a.name)} up" ${i === 0 ? 'disabled' : ''}>${AI_UP}</button><button type="button" class="mb-ab" data-mba="down" data-i="${a.index}" aria-label="Move ${h(a.name)} down" ${i === apps.length - 1 ? 'disabled' : ''}>${AI_DOWN}</button><button type="button" class="mb-ab" data-mba="remove" data-i="${a.index}" aria-label="Remove ${h(a.name)} from the bar">${AI_X}</button></span></div>`).join('')
            : '<div class="mb-arow none"><span class="cc-lab"><small>None yet. Add the apps you open most.</small></span></div>';
        const pick = picker.open
            ? `<div class="mb-pick" id="mb-pick"><input type="text" id="mb-pick-q" placeholder="Search apps" value="${h(picker.q)}" aria-label="Search apps" autocomplete="off" spellcheck="false"><div class="mb-pickl" id="mb-pickl">${pickRows(v)}</div></div>`
            : '';
        return `<div class="cc-cap">Apps on the bar<small>Click one to open it or switch to it; right-click for more. Up to ${max}.</small></div>
            <div class="cc-list mb-apps">${rows}
              <div class="cc-row"><span class="cc-lab">Add my taskbar apps<small>The ones pinned to your taskbar (only read, never changed)</small></span><button type="button" class="mini" data-mba="pinned">Add</button></div>
              <div class="cc-row"><span class="cc-lab">Add app…<small>${h(appsNote || 'Pick from your Start menu')}</small></span><button type="button" class="mini" data-mba="${picker.open ? 'close' : 'pick'}">${picker.open ? 'Done' : 'Choose'}</button></div>${pick}
            </div>`;
    }

    /** A row of the bar's possible top-left marks, one chosen. The ids are the host's (lib/menubar.js MARKS); a click sends only the id. */
    function marksHtml(v) {
        const list = v.marks && v.marks.length ? v.marks : MARKS_FALLBACK;
        const now = list.some((m) => m.id === v.menubarIcon) ? v.menubarIcon : 'fac';
        return list.map((m) => `<button type="button" role="radio" aria-checked="${now === m.id}" class="mb-icb ${now === m.id ? 'on' : ''}" data-mb="menubarIcon" data-v="${h(m.id)}" title="${h(m.label)}" aria-label="${h(m.label)}">${markFor(m.id)}</button>`).join('');
    }

    function customiseHtml(v) {
        return `<div class="mbc" id="mbc"><div id="mb-prev-slot">${previewHtml(v)}</div>
            <div class="cc-list"><div class="cc-row stack"><span class="cc-lab">Look<small>${h(LOOK_HELP[v.menubarLook] || LOOK_HELP.auto)}</small></span>${cseg('menubarLook', v.menubarLook, LOOKS)}</div>${crow('Transparency', '', cseg('menubarSolid', v.menubarSolid ? 'true' : 'false', [['false', 'See-through'], ['true', 'Solid']]))}</div>
            <div class="cc-cap">Menu bar icon<small>The mark at the top left of the bar.</small></div>
            <div class="cc-list"><div class="cc-row stack"><span class="mb-icrow" role="radiogroup" aria-label="Menu bar icon">${marksHtml(v)}</span></div></div>
            <div class="cc-cap">Items<small>Switch on what you want. Drag to put them in order.</small></div>
            <div class="cc-list">${listHtml(v)}</div>
            ${appsHtml(v)}
            <div class="cc-list">
              <label class="cc-row"><span class="cc-lab">Show seconds</span><input type="checkbox" class="cc-sw" role="switch" data-mb="menubarSeconds" ${v.menubarSeconds ? 'checked' : ''} aria-label="Show seconds"></label>
              <label class="cc-row"><span class="cc-lab">Hide automatically<small>Slides away; touch the top edge to bring it back</small></span><input type="checkbox" class="cc-sw" role="switch" data-mb="menubarAutoHide" ${v.menubarAutoHide ? 'checked' : ''} aria-label="Hide automatically"></label></div></div>`;
    }

    /** The Menu bar tile on the Control Centre: its switch, a thin bar drawn in CSS, and the way to its Customise page. */
    function entryRow(v) {
        return `<div class="cc-tile ${v?.menubar ? '' : 'off'}">
            <div class="cc-th"><span class="cc-tt">Menu bar</span><input type="checkbox" class="cc-sw" role="switch" data-cc-sw="menubar" ${v?.menubar ? 'checked' : ''} aria-label="Menu bar"></div>
            <div class="cc-pv"><i class="pv-bar"><i class="pv-bi"></i><i class="pv-bs"></i><i class="pv-bs"></i><i class="pv-bt"></i></i></div>
            <button type="button" class="cc-cust" data-cc-go="menubar">Customise <svg class="cc-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5.5l6.5 6.5L9 18.5"/></svg></button></div>`;
    }

    let view = null;

    /** The page's colours and icons that cannot be written into the HTML: the preview's Chameleon colour, and the icons the host had not found when the view was made. */
    const iconAsked = new Set();
    function afterDraw() {
        paintMatchAll();
        const rows = [...document.querySelectorAll('#mbc img[data-aic]')].filter((img) => !img.getAttribute('src') && !iconAsked.has(`a${img.dataset.aic}`));
        if (rows.length) {
            rows.forEach((img) => iconAsked.add(`a${img.dataset.aic}`));
            void window.fyx.mb.apps({ op: 'icons', indices: rows.map((img) => Number(img.dataset.aic)) }).then((r) => {
                for (const img of document.querySelectorAll('#mbc img[data-aic]')) {
                    const url = r?.icons?.[`a${img.dataset.aic}`];
                    if (url) {
                        img.src = url;
                        const a = view?.apps?.find((x) => String(x.index) === img.dataset.aic);
                        if (a) {
                            a.icon = url;
                        }
                    }
                }
            }, () => undefined);
        }
        fillPickIcons();
    }
    /** The picker's rows in sight ask for their icons (once each); a row without one shows nothing until it arrives. */
    function fillPickIcons() {
        const need = [...document.querySelectorAll('#mb-pickl img[data-pid]')].filter((img) => !img.getAttribute('src') && !(img.dataset.pid in picker.icons));
        if (!need.length) {
            return;
        }
        need.forEach((img) => (picker.icons[img.dataset.pid] = ''));
        void window.fyx.mb.apps({ op: 'icons', ids: need.map((img) => img.dataset.pid) }).then((r) => {
            for (const [id, url] of Object.entries(r?.icons || {})) {
                picker.icons[id] = url || '';
            }
            for (const img of document.querySelectorAll('#mb-pickl img[data-pid]')) {
                if (picker.icons[img.dataset.pid]) {
                    img.src = picker.icons[img.dataset.pid];
                }
            }
        }, () => undefined);
    }
    /** The page is drawn again in place from `view`, keeping the picker's search box where the person was typing. */
    function redraw() {
        const box = document.getElementById('mbc');
        if (!box) {
            return;
        }
        const typing = document.activeElement?.id === 'mb-pick-q' ? document.activeElement.selectionStart : -1;
        const keep = box.closest('.content')?.scrollTop ?? box.parentElement?.scrollTop ?? 0;
        const wrap = document.createElement('div');
        wrap.innerHTML = customiseHtml(view);
        box.replaceWith(wrap.firstElementChild);
        startClock({ ...view.preview, seconds: view.menubarSeconds });
        afterDraw();
        const q = document.getElementById('mb-pick-q');
        if (q && typing >= 0) {
            q.focus();
            q.setSelectionRange(typing, typing);
        }
        const scroller = document.getElementById('mbc')?.closest('.content');
        if (scroller && keep) {
            scroller.scrollTop = keep;
        }
    }
    async function save(patch) {
        view = await window.fyx.mb.set(patch);
        // Redrawn in place from what main says it saved, so the screen is always what is true.
        redraw();
    }
    /** An apps action (named, with a place or an id the host gave): the host does it and answers with the page's view again. */
    async function appsDo(op, extra = {}) {
        const r = await window.fyx.mb.apps({ op, ...extra });
        if (r?.view) {
            view = r.view;
        }
        appsNote = r?.note || '';
        iconAsked.clear();
        if (op === 'find' && r?.items) {
            picker.all = r.items;
        } else if (picker.open && op !== 'find') {
            // What is "on the bar" in the picker follows the list.
            const have = new Set((view?.apps || []).map((a) => a.name));
            picker.all = picker.all.map((a) => ({ ...a, added: have.has(a.name) }));
        }
        redraw();
        return r;
    }

    function wireCustomise() {
        // The picture of the bar is drawn into the settings card by other code: when one appears, fit its items round the notch.
        let queued = false;
        new MutationObserver(() => {
            if (!queued && (document.querySelector('.mb-prev .mb-bar') || document.getElementById('mbc'))) {
                queued = true;
                requestAnimationFrame(() => ((queued = false), fitBar(), afterDraw()));
            }
        }).observe(document.body, { childList: true, subtree: true });
        // Apps on the bar: the buttons of its section and the picker's search.
        document.addEventListener('click', async (e) => {
            const el = e.target.closest?.('button[data-mba]');
            if (!el || !view || el.disabled) {
                return;
            }
            const op = el.dataset.mba;
            if (op === 'pick') {
                picker.open = true;
                picker.q = '';
                picker.all = [];
                await appsDo('find');
                document.getElementById('mb-pick-q')?.focus();
            } else if (op === 'close') {
                picker.open = false;
                appsNote = '';
                redraw();
            } else if (op === 'add') {
                await appsDo('add', { id: el.dataset.id });
            } else if (op === 'pinned') {
                await appsDo('pinned');
            } else if (op === 'up' || op === 'down' || op === 'remove') {
                await appsDo(op, { index: Number(el.dataset.i) });
            }
        });
        document.addEventListener('input', (e) => {
            if (e.target.id === 'mb-pick-q' && view) {
                picker.q = e.target.value;
                const list = document.getElementById('mb-pickl');
                if (list) {
                    list.innerHTML = pickRows(view);
                    fillPickIcons();
                }
            }
        });
        document.addEventListener('change', (e) => {
            const el = e.target.closest?.('[data-mb]');
            if (!el || el.tagName !== 'INPUT' || !view) {
                return;
            }
            const key = el.dataset.mb;
            if (key === 'item') {
                const on = view.menubarItems.filter((i) => i !== el.dataset.id);
                void save({ menubarItems: el.checked ? [...on, el.dataset.id] : on });
            } else {
                void save({ [key]: el.checked });
            }
        });
        document.addEventListener('click', (e) => {
            const el = e.target.closest?.('button[data-mb]');
            if (!el || !view) {
                return;
            }
            const key = el.dataset.mb;
            void save({ [key]: key === 'menubarSolid' ? el.dataset.v === 'true' : el.dataset.v });
        });
        // Drag to reorder: the row dropped on takes the dragged one's place.
        let from = '';
        document.addEventListener('dragstart', (e) => {
            const li = e.target.closest?.('.mb-li');
            if (li) {
                from = li.dataset.id;
                li.classList.add('drag');
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', from);
            }
        });
        document.addEventListener('dragover', (e) => {
            const li = e.target.closest?.('.mb-li');
            if (li && from) {
                e.preventDefault();
                document.querySelectorAll('.mb-li.drop').forEach((x) => x.classList.remove('drop'));
                if (!li.classList.contains('offrow')) {
                    li.classList.add('drop');
                }
            }
        });
        document.addEventListener('dragend', () => {
            from = '';
            document.querySelectorAll('.mb-li.drag, .mb-li.drop').forEach((x) => x.classList.remove('drag', 'drop'));
        });
        document.addEventListener('drop', (e) => {
            const li = e.target.closest?.('.mb-li');
            if (!li || !from || !view || li.classList.contains('offrow')) {
                return;
            }
            e.preventDefault();
            const order = view.menubarItems.filter((i) => i !== from);
            order.splice(order.indexOf(li.dataset.id), 0, from);
            from = '';
            void save({ menubarItems: order });
        });
    }

    /** Called by the settings card with what main says the bar is, before it draws the screen. */
    function setView(v) {
        view = v;
        startClock({ ...v.preview, seconds: v.menubarSeconds });
    }

    window.FyxMenubar = { customiseHtml, entryRow, setView, barHtml };

    if (role === 'bar') {
        document.documentElement.dataset.role = 'bar';
        startBar();
    } else if (role === 'panel') {
        document.documentElement.dataset.role = 'panel';
        startPanel();
    } else if (role === 'snap') {
        // Drawn once the window has its snapshot size (main.js sets it after the page loads), so the menu lines up with its item.
        let begun = false;
        const begin = () => {
            if (!begun && innerWidth >= 700) {
                begun = true;
                startSnap();
            }
        };
        window.addEventListener('resize', begin);
        begin();
    } else {
        wireCustomise();
    }
})();
