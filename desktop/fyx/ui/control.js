'use strict';

/**
 * Fyx's settings as one Control Centre (5 Dec 2026, design/APPLE-LOOK.md section 7).
 *
 * Top level: three tiles (Island, Widget, Menu bar), four rows (Hey Fyx, Start with Windows, Appearance, the Ask shortcut)
 * and "More". Island, Widget and Menu bar each have one Customise page: a live preview and at most six choices. "More"
 * holds everything else, one level down. app.js asks FyxControl.view(settings) for the markup of the settings card and
 * draws it; the clicks on the data-cc-* controls are handled here, and everything else reuses the card's own data-act
 * buttons and id'd switches, so a setting is saved by exactly the code that saved it before.
 *
 * The page keeps in state.ccPage: top (the default), more, island, widget or menubar. Colours come from control.css.
 */
(() => {
    const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const have = (name) => typeof globalThis[name] === 'function';

    // ---- Pieces ----
    const CHEV = '<svg class="cc-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5.5l6.5 6.5L9 18.5"/></svg>';
    const BACK = '<svg class="cc-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5.5L8.5 12l6.5 6.5"/></svg>';
    const CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>';
    const GRIP = '<svg class="mb-gripsvg" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6.5" r="1.4"/><circle cx="15" cy="6.5" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="17.5" r="1.4"/><circle cx="15" cy="17.5" r="1.4"/></svg>';

    /** An iOS switch: a checkbox the stylesheet draws as a 40 by 24 track. `attrs` carries its id or data-cc-sw. */
    const sw = (attrs, on, label) => `<input type="checkbox" class="cc-sw" role="switch" aria-label="${h(label)}" ${attrs} ${on ? 'checked' : ''}>`;

    /** One row: its words on the left (a caption under them if there is one), its control on the right. */
    const row = (label, sub, control, cls = '') => `<div class="cc-row ${cls}"><span class="cc-lab">${label}${sub ? `<small>${sub}</small>` : ''}</span>${control || ''}</div>`;

    /** A segmented control: `attrs(value)` is the data attributes a button carries. */
    const seg = (options, cur, attrs, label) => `<span class="cc-seg" role="radiogroup" aria-label="${h(label || '')}">${options.map(([v, text]) => `<button type="button" role="radio" aria-checked="${String(cur) === String(v)}" class="${String(cur) === String(v) ? 'on' : ''}" ${attrs(v)}>${text}</button>`).join('')}</span>`;

    const list = (inner) => `<div class="cc-list">${inner}</div>`;
    const cap = (text) => `<div class="cc-cap">${text}</div>`;
    const go = (page, label) => `<button type="button" class="cc-row cc-link" data-cc-go="${page}"><span class="cc-lab">${label}</span>${CHEV}</button>`;

    // ---- The three previews on the tiles: drawn in CSS, static ----
    const tilePreview = {
        island: '<div class="cc-pv"><i class="pv-isle"><i class="pv-dot"></i><i class="pv-line"></i></i></div>',
        widget: '<div class="cc-pv"><i class="pv-wid"><i class="pv-hd"></i><span class="pv-t"><i></i><i></i></span></i></div>',
        menubar: '<div class="cc-pv"><i class="pv-bar"><i class="pv-bi"></i><i class="pv-bs"></i><i class="pv-bs"></i><i class="pv-bt"></i></i></div>',
    };

    const tile = (page, name, on, sw1, pv) => `<div class="cc-tile ${on ? '' : 'off'}">
        <div class="cc-th"><span class="cc-tt">${name}</span>${sw1}</div>${pv}
        <button type="button" class="cc-cust" data-cc-go="${page}">Customise ${CHEV}</button></div>`;

    // ---- Shared rows ----
    const keyRow = (s, which, label) => {
        const capturing = state.keyCapture === which;
        return row(label, capturing ? 'Press the new keys now, with Ctrl, Alt or Shift. Esc to cancel.' : '',
            `<span class="pair">${capturing ? '<kbd class="keycap live">Press keys</kbd>' : `<kbd class="keycap">${h(s.shortcuts?.[which] || '')}</kbd>`}<button class="mini" data-act="${capturing ? 'keycancel' : 'setkey'}" data-v="${which}">${capturing ? 'Cancel' : 'Change'}</button></span>`);
    };

    function wakeStatus(s) {
        if (!s.wakeWord) {
            return 'Say it, and Fyx opens listening, from anywhere';
        }
        if (s.wakeState === 'listening') {
            return `Listening on this computer only${s.wakeThreshold ? ', set to your voice' : ''}`;
        }
        return s.wakeState === 'starting' ? 'Starting' : s.wakeState === 'off' || s.wakeState === 'stopped' ? 'The listener stopped: set it up again' : `It can’t listen: ${s.wakeState}`;
    }

    function startRow(s) {
        if (s.store && !s.startup?.canToggle) {
            return have('loginRow') ? loginRow(s) : '';
        }
        const on = s.store ? !!s.startup?.on : s.startAtLogin;
        return `<label class="cc-row"><span class="cc-lab">${s.isMac ? 'Start with my Mac' : 'Start with Windows'}</span>${sw('id="t-login"', on, 'Start with Windows')}</label>`;
    }

    const apOf = (s) => (['light', 'dark', 'auto'].includes(s.appearance) ? s.appearance : 'auto');

    // ---- The top ----
    function topPage(s) {
        const mb = s.menubarView;
        const isleOn = !!s.float;
        const widOn = !!s.widget;
        const mbTile = mb && window.FyxMenubar ? window.FyxMenubar.entryRow(mb) : '';
        const hey = s.windows
            ? `<div class="cc-row"><span class="cc-lab">Hey Fyx<small>${h(wakeStatus(s))}</small></span><span class="pair"><button class="mini" data-act="waketest">${s.wakeWord ? 'Set up again' : 'Set up'}</button>${sw(`data-act="${s.wakeWord ? 'wakeoff' : 'waketest'}"`, !!s.wakeWord, 'Hey Fyx')}</span></div>`
            : '';
        return `<div class="cc-tiles">
            ${tile('island', 'Island', isleOn, sw('data-cc-sw="island"', isleOn, 'Island'), tilePreview.island)}
            ${tile('widget', 'Widget', widOn, sw('id="t-widget"', widOn, 'Widget'), tilePreview.widget)}
            ${mbTile}</div>
            ${list(`${hey}${startRow(s)}
                ${row('Appearance', '', seg([['light', 'Light'], ['dark', 'Dark'], ['auto', 'Auto']], apOf(s), (v) => `data-cc-ap="${v}"`, 'Appearance'))}
                ${keyRow(s, 'bar', 'Ask Fyx shortcut')}`)}
            ${list(go('more', 'More'))}`;
    }

    // ---- Island ----
    const FACES = [['dot', 'Dot'], ['square', 'Square'], ['orb', 'Orb'], ['name', 'Name'], ['soft', 'Fyxie'], ['robot', 'Fyx Bot']];
    const ISLE_CARDS = [['media', 'Music'], ['todos', 'To-dos'], ['clock', 'Clock'], ['weather', 'Weather'], ['mail', 'Mail'], ['moments', 'Moments']];

    function chip(attrs, on, label) {
        return `<button type="button" role="switch" aria-checked="${on}" class="cc-chip ${on ? 'on' : ''}" ${attrs}>${label}</button>`;
    }

    function islandPage(s) {
        const face = FACES.some(([v]) => v === s.islandFace) ? s.islandFace : 'dot';
        const rest = ['island', 'notch', 'line'].includes(s.islandRest) ? s.islandRest : 'island';
        const size = ['s', 'm', 'l'].includes(s.floatSize) ? s.floatSize : 'm';
        const shown = s.islandShow || {};
        const count = ISLE_CARDS.filter(([k]) => shown[k] !== false).length;
        const preview = `<div class="cc-prev ${s.float ? '' : 'off'} ${rest === 'notch' ? 'rest-notch' : ''}"><span class="pv-capsule sz-${size} ${rest === 'notch' ? 'notch' : ''}"><i class="pv-face f-${face}"></i><b>${face === 'name' ? h(s.islandName || 'Fyx') : 'Fyx'}</b><i class="pv-wave"></i></span><small>${s.float ? `${count} of 6 cards on` : 'Island is off'}</small></div>`;
        const away = s.floatAway;
        return `${preview}${list(`
            <div class="cc-row stack"><span class="cc-lab">What it shows</span><span class="cc-chips">${ISLE_CARDS.map(([k, label]) => chip(`data-cc-isle="${k}"`, shown[k] !== false, label)).join('')}</span></div>
            <div class="cc-row stack"><span class="cc-lab">Face</span>${seg(FACES, face, (v) => `data-act="floatlook" data-k="islandFace" data-v="${v}"`, 'Face')}</div>
            ${row('At rest', 'Floating like an iPhone’s, hanging like a MacBook’s notch, or a thin line', seg([['island', 'Island'], ['notch', 'Notch'], ['line', 'Thin bar']], rest, (v) => `data-act="floatlook" data-k="islandRest" data-v="${v}"`, 'At rest'))}
            ${row('Size', '', seg([['s', 'Small'], ['m', 'Medium'], ['l', 'Large']], size, (v) => `data-act="floatlook" data-k="floatSize" data-v="${v}"`, 'Size'))}
            <label class="cc-row"><span class="cc-lab">Show time, greeting and date<small>${rest === 'line' ? 'The thin bar has no room for words' : 'One short line at the right end at rest, changing every few seconds'}</small></span>${sw('data-cc-sw="rotate"', s.islandRotate !== false, 'Show time, greeting and date')}</label>
            <label class="cc-row"><span class="cc-lab">Tuck into the edge<small>Out of the way when idle. Rest the pointer on the edge to bring it back</small></span>${sw('data-cc-sw="tuck"', s.floatTuck !== false, 'Tuck into the edge')}</label>
            ${row('Hide for an hour', away ? 'Hidden: it comes back by itself' : '', away ? '<button class="btn ghost small" data-cc-isle-back>Show now</button>' : '<button class="btn ghost small" data-cc-hour>Hide</button>')}`)}`;
    }

    // ---- Widget: the four designs (6 Dec 2026) ----
    // The desktop's picture, asked for once, for the Apple Glass previews and Material's colour. The previews draw it small.
    let ccWall;
    async function askWall() {
        if (ccWall !== undefined || typeof window.fyx.wallpaper !== 'function') {
            return;
        }
        ccWall = null;
        const w = await window.fyx.wallpaper();
        if (w?.url?.startsWith('data:image/')) {
            ccWall = { url: w.url, seed: have('wallColourOf') ? (await wallColourOf(w.url))?.seed : undefined };
            if (document.querySelector('.cc[data-page="widget"]')) {
                await render();
            }
        }
    }

    const HEX = /^#[0-9a-f]{6}$/i;

    /** One design's small picture: the widget as a body and three tiles, drawn in the design's own colours. */
    function designPreview(id, s, wallSeed, inner) {
        const c = customOf(s.widgetCustom);
        // The page's security policy has no inline styles: a picture's colours travel as data and are set after drawing (app.js).
        let vars = {};
        let cls = `lk-pv lk-${id}`;
        if (id === 'material') {
            vars = materialVars(HEX.test(s.accent || '') ? s.accent : wallSeed);
        } else if (id === 'custom') {
            vars = customVars(c);
            cls += ` base-${c.base} tile-${c.tile}`;
        }
        const wall = id === 'glass' || (id === 'custom' && c.base === 'glass') ? '<i class="lk-wall"></i>' : '';
        return `<span class="${cls}" data-vars="${h(JSON.stringify(vars))}">${wall}${inner || '<span class="lk-b"><i class="lk-h"><u></u><u></u></i><i class="lk-t a"><u></u><u></u></i><i class="lk-t b"><u></u></i><i class="lk-t c"><u></u></i></span>'}</span>`;
    }

    function designPicker(s) {
        if (typeof designOf !== 'function' || typeof materialVars !== 'function') {
            return '';
        }
        void askWall();
        const mine = designOf(s.widgetLook);
        const wallVars = ccWall?.url ? { '--lk-wall': `url("${ccWall.url}")` } : {};
        const cards = DESIGNS.map(([id, name]) => `<button type="button" class="lk ${mine === id ? 'on' : ''}" role="radio" aria-checked="${mine === id}" data-cc-look="${id}">${designPreview(id, s, ccWall?.seed)}<span class="lk-n">${h(name)}</span></button>`).join('');
        return `<div class="lk-grid" role="radiogroup" aria-label="Widget design" data-vars="${h(JSON.stringify(wallVars))}">${cards}</div>`;
    }

    /** The widget's layout (7 Dec 2026): four small pictures in the colours of the design chosen above, one of them ticked. */
    function layoutPicker(s) {
        if (typeof LAYOUT_CHOICES === 'undefined' || typeof layoutPreview !== 'function' || !window.TileOrder) {
            return '';
        }
        const mine = window.TileOrder.layoutOf(s.widgetLayout);
        const look = typeof designOf === 'function' ? designOf(s.widgetLook) : 'fyx';
        const cards = LAYOUT_CHOICES.map(([id, name, note]) => `<button type="button" class="lk ${mine === id ? 'on' : ''}" role="radio" aria-checked="${mine === id}" data-cc-layout="${id}">${designPreview(look, s, ccWall?.seed, layoutPreview(id))}<span class="lk-n">${h(name)}</span><small class="lk-s">${h(note)}</small></button>`).join('');
        return `<div class="lk-grid" role="radiogroup" aria-label="Widget layout">${cards}</div>`;
    }

    /** Material's one colour: the wallpaper's, or any of these. It builds the rest of its palette from it. */
    function materialRows(s) {
        const mine = HEX.test(s.accent || '') ? s.accent.toLowerCase() : 'auto';
        const known = CUSTOM_ACCENTS.some(([hex]) => hex === mine);
        const swatches = `<span class="lk-sws" role="radiogroup" aria-label="Material colour"><button type="button" class="lk-pill ${mine === 'auto' ? 'on' : ''}" role="radio" aria-checked="${mine === 'auto'}" data-cc-acc="auto">Wallpaper</button>${CUSTOM_ACCENTS.map(([hex, name]) => `<button type="button" class="lk-sw ${mine === hex ? 'on' : ''}" role="radio" aria-checked="${mine === hex}" data-cc-acc="${hex}" title="${h(name)}" aria-label="${h(name)}" data-dot="${hex}"></button>`).join('')}<label class="lk-sw lk-pick ${mine === 'auto' || known ? '' : 'on'}" title="Any colour you like"><input type="color" data-cc-accc value="${mine === 'auto' ? '#6750a4' : mine}" aria-label="Any colour you like"></label></span>`;
        return `<div class="cc-row stack"><span class="cc-lab">Colour<small>Material builds its palette from one colour: your wallpaper's, or one you pick</small></span>${swatches}</div>`;
    }

    /** The Custom design's three choices: its base, one accent colour, and how the tiles are filled. */
    function customRows(s) {
        const c = customOf(s.widgetCustom);
        const known = CUSTOM_ACCENTS.some(([hex]) => hex === c.accent);
        const swatches = `<span class="lk-sws" role="radiogroup" aria-label="Accent colour">${CUSTOM_ACCENTS.map(([hex, name]) => `<button type="button" class="lk-sw ${c.accent === hex ? 'on' : ''}" role="radio" aria-checked="${c.accent === hex}" data-cc-cu="accent" data-v="${hex}" title="${h(name)}" aria-label="${h(name)}" data-dot="${hex}"></button>`).join('')}<label class="lk-sw lk-pick ${known ? '' : 'on'}" title="Any colour you like"><input type="color" data-cc-cuc value="${c.accent}" aria-label="Any colour you like"></label></span>`;
        return `${row('Base', '', seg(CUSTOM_BASES, c.base, (v) => `data-cc-cu="base" data-v="${v}"`, 'Base'))}
            <div class="cc-row stack"><span class="cc-lab">Accent colour</span>${swatches}</div>
            ${row('Tiles', '', seg(CUSTOM_TILES, c.tile, (v) => `data-cc-cu="tile" data-v="${v}"`, 'Tiles'))}`;
    }

    // ---- Widget ----
    function tilesRow(s) {
        if (typeof WIDGETS === 'undefined' || typeof stackCards !== 'function') {
            return '';
        }
        const mine = stackCards(state.data || {});
        const chips = WIDGETS.filter((w) => !w.hidden).map((w) => chip(`data-cc-tile="${w.id}"`, mine.includes(w.id), h(w.name))).join('');
        return `<div class="cc-row stack"><span class="cc-lab">Which tiles</span><span class="cc-chips">${chips}</span></div>`;
    }

    function widgetPage(s) {
        const size = ['s', 'm', 'l'].includes(s.widgetSize) ? s.widgetSize : 'm';
        const op = Number(s.widgetOpacity ?? 100);
        const preview = `<div class="cc-prev ${s.widget ? '' : 'off'}"><span class="pv-widget sz-${size}" data-op="${Math.max(30, Math.min(100, Math.round(op / 5) * 5))}"><i class="pv-wh"></i><span class="pv-wt"><i></i><i></i></span><span class="pv-wt"><i></i><i></i></span></span><small>${s.widget ? (s.locked ? 'Locked where it is' : 'Drag it by the top to move it') : 'Widget is off'}</small></div>`;
        const design = typeof designOf === 'function' ? designOf(s.widgetLook) : 'fyx';
        const corners = have('cornersPicker') ? `<div class="toggle"><span>Corners<small class="state">Rounded, or the small curve Windows windows have</small></span>${cornersPicker(state.data?.corners)}</div>` : '';
        const layout = layoutPicker(s);
        const adapt = layout ? list(row('Adapt to how I use it', 'Stays on this computer', sw('data-cc-sw="adapt"', s.widgetAdapt !== false, 'Adapt to how I use it'))) : '';
        return `${cap('Design')}${designPicker(s)}${design === 'custom' ? list(customRows(s)) : design === 'material' ? list(materialRows(s)) : ''}${layout ? cap('Layout') : ''}${layout}${adapt}${preview}${list(`
            ${row('Size', '', seg([['s', 'Small'], ['m', 'Medium'], ['l', 'Large']], size, (v) => `data-act="wsize" data-v="${v}"`, 'Size'))}
            ${tilesRow(s)}${corners}
            ${row('Opacity when idle', '100% is solid. It is always solid under the pointer', `<span class="oslider"><input type="range" id="t-wop" min="30" max="100" step="5" value="${h(String(op))}" aria-label="Widget opacity when idle"><output id="o-wop">${h(String(op))}%</output></span>`)}
            <div class="cc-row"><span class="cc-lab">Lock position<small>${s.locked ? 'Locked where it is' : 'It keeps clear of your icons'}</small></span><span class="pair"><button class="mini" data-act="wfree">Find a free spot</button>${sw('data-act="wlock"', !!s.locked, 'Lock position')}</span></div>`)}`;
    }

    // ---- More ----
    function looksBlock(s) {
        const seg2 = (key, cur, opts) => seg(opts, cur, (v) => `data-act="floatlook" data-k="${key}" data-v="${v}"`, key);
        const parts = [];
        // The five widget designs are replaced by the Appearance row on the top page (the widgetLook key is still read).
        if (have('cornersPicker')) {
            parts.push(`<div class="toggle"><span>Corners<small class="state">Rounded, or the small curve Windows windows have</small></span>${cornersPicker(state.data?.corners)}</div>`);
        }
        // Its own colour for the main tile: drawn only while the card's picker draws one (the Apple look has none).
        const accent = have('accentPicker') ? accentPicker(s.accent) : '';
        if (accent) {
            parts.push(`<div class="field"><span>Your colour<small class="state">For the main tile. Fyx keeps the words readable on it</small></span>${accent}</div>`);
        }
        if (typeof faceShown === 'function') {
            parts.push(`<div class="toggle"><span>Fyx's face</span><span class="target">${[['sphere', 'Sphere'], ['material', 'Material'], ['logo', 'Logo'], ['none', 'None']].map(([v, label]) => `<button class="${faceShown(s.face, s.widgetLook) === v ? 'on' : ''}" data-act="face" data-v="${v}">${label}</button>`).join('')}</span></div>`);
        }
        parts.push(row('Floating button shape', 'Round, a pill, or the island', seg2('floatStyle', s.floatStyle, [['icon', 'Round'], ['bar', 'Pill'], ['island', 'Island']])));
        parts.push(row('Button icon', 'The sphere, Material’s button, or the logo in a colour', seg2('floatColor', s.floatColor, [['material', 'Material'], ['orb', 'Sphere + logo'], ['fyx', 'Sphere'], ['accent', 'Logo, your colour'], ['black', 'Logo, black'], ['white', 'Logo, white']]), 'stack'));
        parts.push(row('Button see-through when idle', '', seg2('floatOpacity', s.floatOpacity, [['100', 'Off'], ['70', 'A little'], ['45', 'More']])));
        if (s.islandFace === 'name') {
            parts.push(`<div class="field"><span>Island name<small class="state">A few letters, shown on the island</small></span><input id="t-islandname" class="namefield" type="text" maxlength="12" value="${h(s.islandName || 'Fyx')}" autocomplete="off" spellcheck="false"></div>`);
        }
        parts.push(`<div class="field"><span>Weather for<small class="state">Your city, for the weather on the island's clock. Nothing is looked up until you add one</small></span><input id="t-wcity" class="namefield" type="text" maxlength="60" value="${h(s.weatherCity || '')}" placeholder="e.g. Hyderabad" autocomplete="off" spellcheck="false"></div>`);
        return parts.join('');
    }

    const sec = (title, inner) => (inner ? `<section class="cc-sec">${cap(title)}${list(inner)}</section>` : '');

    function morePage(s) {
        const you = `<div class="field"><span>Your name<small class="state">From your Git settings. Change it to anything you like</small></span><input id="t-myname" class="namefield" type="text" value="${h(s.myName || s.name || '')}" placeholder="What Fyx calls you" autocomplete="off" spellcheck="false"></div>
            <label class="cc-row"><span class="cc-lab">Show when I open the laptop</span>${sw('id="t-open"', !!s.showOnOpen, 'Show when I open the laptop')}</label>`;
        const keys = `${have('keysBlock') ? keysBlock(s) : ''}${have('agentBlock') ? agentBlock(s) : ''}${keyRow(s, 'show', 'Show it: pick part of the screen')}`;
        const privacy = `${have('captureBlock') ? captureBlock(s) : ''}${have('noticeBlock') ? noticeBlock(s) : ''}${have('boxBlock') ? boxBlock(s) : ''}${have('aboutBlock') ? aboutBlock() : ''}`;
        const about = `${have('updateBlock') ? updateBlock(s) : ''}
            <div class="cc-row"><span class="cc-lab">Run the setup again</span><button class="mini" data-act="setupagain">Run</button></div>
            <div class="cc-row"><span class="cc-lab">Quit Fyx<small>Stops the widget, the shortcuts and “Hey Fyx”</small></span><button class="mini quit" data-act="quit">Quit</button></div>`;
        return `${sec('You', you)}${sec('Looks', looksBlock(s))}${sec('Mail', have('mailBlock') ? mailBlock(s) : '')}${sec('Voice', have('talkBlock') ? talkBlock(s) : '')}
            ${sec('Keys and FreeAgentCoder', keys)}${sec('Privacy and report', privacy)}${sec('About and updates', about)}
            ${typeof WHY_LARGER === 'string' ? WHY_LARGER : ''}`;
    }

    // ---- The Menu bar page is the menu bar's own (ui/menubar.js) ----
    function menubarPage(s) {
        window.FyxMenubar.setView(s.menubarView);
        return window.FyxMenubar.customiseHtml(s.menubarView);
    }

    const TITLES = { island: 'Island', widget: 'Widget', menubar: 'Menu bar', more: 'More' };

    /** The whole settings card. `s` is what main.js sends for settings(). */
    function view(s) {
        // The card wears the colours of the chosen appearance (control.css reads this attribute).
        const card = document.getElementById('card');
        if (card) {
            card.dataset.cc = apOf(s);
        }
        if (s.menubarView && window.FyxMenubar) {
            window.FyxMenubar.setView(s.menubarView);
        }
        let page = state.ccPage || (state.mbScreen ? 'menubar' : state.settingsTab === 'more' ? 'more' : 'top');
        if (page === 'menubar' && !(s.menubarView && window.FyxMenubar)) {
            page = 'top';
        }
        const top = page === 'top';
        const body = { top: topPage, more: morePage, island: islandPage, widget: widgetPage, menubar: menubarPage }[page] || topPage;
        const head = top
            ? `<div class="cc-top"><h1 class="cc-title">Control Centre</h1><span class="cc-ver">Fyx ${h(s.version)}</span><button class="cc-x" data-act="close" title="Close (Esc)" aria-label="Close">${CLOSE}</button></div>`
            : `<div class="cc-top"><button type="button" class="cc-back" data-cc-go="top">${BACK}Control Centre</button><button class="cc-x" data-act="close" title="Close (Esc)" aria-label="Close">${CLOSE}</button></div><h1 class="cc-title">${TITLES[page]}</h1>`;
        return `<div class="cc" data-page="${page}">${head}<div class="cc-body">${body(s)}</div>${toast()}</div>`;
    }

    // ---- Clicks on the Control Centre's own controls ----
    const redraw = async () => {
        state.data = await window.fyx.today();
        await render();
    };

    document.addEventListener('click', async (e) => {
        const el = e.target.closest?.('[data-cc-go],[data-cc-ap],[data-cc-tile],[data-cc-isle],[data-cc-hour],[data-cc-isle-back],[data-cc-look],[data-cc-layout],[data-cc-cu],[data-cc-acc]');
        if (!el || !document.querySelector('.cc')) {
            return;
        }
        if (el.dataset.ccGo) {
            state.ccPage = el.dataset.ccGo;
            state.mbScreen = false;
            state.toast = null;
            await render();
            document.getElementById('content')?.scrollTo(0, 0);
            return;
        }
        if (el.dataset.ccAp) {
            await window.fyx.saveLook({ appearance: el.dataset.ccAp });
            return render();
        }
        // The widget's design, and the Custom design's base, accent and tiles: saved, and the widget shows it at once.
        if (el.dataset.ccLook) {
            await window.fyx.saveLook({ widgetLook: el.dataset.ccLook });
            return render();
        }
        if (el.dataset.ccLayout) {
            await window.fyx.saveLook({ widgetLayout: el.dataset.ccLayout });
            return render();
        }
        if (el.dataset.ccCu) {
            await window.fyx.saveLook({ widgetCustom: { [el.dataset.ccCu]: el.dataset.v } });
            return render();
        }
        if (el.dataset.ccAcc) {
            await window.fyx.widgetAction('accent', el.dataset.ccAcc);
            return render();
        }
        if (el.dataset.ccTile) {
            const mine = stackCards(state.data || {});
            const id = el.dataset.ccTile;
            const next = mine.includes(id) ? mine.filter((x) => x !== id) : [...mine, id];
            if (!next.length) {
                return undefined;
            }
            state.data.widgets = next;
            await window.fyx.saveWidgets(next);
            return redraw();
        }
        if (el.dataset.ccIsle) {
            const on = !(state.settings?.islandShow?.[el.dataset.ccIsle] !== false);
            await window.fyx.floatAct(`isle:show:${el.dataset.ccIsle}:${on ? 'on' : 'off'}`);
            return render();
        }
        if ('ccHour' in el.dataset) {
            await window.fyx.floatAct('hour');
            return render();
        }
        if ('ccIsleBack' in el.dataset) {
            await window.fyx.floatSet({ float: true });
            return render();
        }
        return undefined;
    });

    // Any colour from the picker: the widget follows while it is dragged (saved a moment after each move, the small picture
    // beside it too), and the page is drawn again only when the picker closes, so it is not pulled away from under the pointer.
    let pickTimer;
    document.addEventListener('input', (e) => {
        const el = e.target;
        if (el?.dataset && 'ccAccc' in el.dataset && /^#[0-9a-f]{6}$/i.test(el.value)) {
            clearTimeout(pickTimer);
            pickTimer = setTimeout(() => void window.fyx.widgetAction('accent', el.value), 80);
            return;
        }
        if (!el?.dataset || !('ccCuc' in el.dataset) || !/^#[0-9a-f]{6}$/i.test(el.value)) {
            return;
        }
        const pv = document.querySelector('.lk-pv.lk-custom');
        if (pv && typeof customVars === 'function') {
            for (const [k, v] of Object.entries(customVars({ ...(state.settings?.widgetCustom || {}), accent: el.value }))) {
                pv.style.setProperty(k, v);
            }
        }
        clearTimeout(pickTimer);
        pickTimer = setTimeout(() => void window.fyx.saveLook({ widgetCustom: { accent: el.value } }), 80);
    });

    document.addEventListener('change', async (e) => {
        const el = e.target;
        if (el?.dataset && 'ccCuc' in el.dataset && /^#[0-9a-f]{6}$/i.test(el.value)) {
            clearTimeout(pickTimer);
            await window.fyx.saveLook({ widgetCustom: { accent: el.value } });
            await render();
            return;
        }
        if (el?.dataset && 'ccAccc' in el.dataset && /^#[0-9a-f]{6}$/i.test(el.value)) {
            clearTimeout(pickTimer);
            await window.fyx.widgetAction('accent', el.value);
            await render();
            return;
        }
        if (!el?.dataset || !('ccSw' in el.dataset) || !document.querySelector('.cc')) {
            return;
        }
        const key = el.dataset.ccSw;
        if (key === 'island') {
            await window.fyx.floatSet({ float: el.checked, ...(el.checked ? { floatStyle: 'island' } : {}) });
        } else if (key === 'rotate') {
            await window.fyx.floatSet({ islandRotate: el.checked });
        } else if (key === 'tuck') {
            await window.fyx.floatSet({ floatTuck: el.checked ? 'on' : 'off' });
        } else if (key === 'adapt') {
            await window.fyx.saveLook({ widgetAdapt: el.checked });
        } else if (key === 'menubar') {
            await window.fyx.mb.set({ menubar: el.checked });
        }
        await render();
    });

    window.FyxControl = { view };
})();
