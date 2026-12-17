// The "glow" look for a Marketplace picture (17 Dec demo, after the owner's reference: a launch poster's soft colour
// field, light large type and few words). Same scenes and the same live panel as make.mjs; only the frame around
// them changes: a blurred warm-to-violet field with fine grain, white light type, the window on a glass rim, and a
// real VS Code chrome (menu, command centre, activity icons, window buttons) instead of grey placeholder blocks.

const NOISE = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.55 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>")`;

// Line icons for the activity bar, drawn like VS Code's own (1.6 px strokes on a 24 px box).
const line = (d) => `<svg viewBox="0 0 24 24" width="27" height="27" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONS = {
  files: line('<path d="M14 3H7a2 2 0 0 0-2 2v12"/><path d="M9 7h8l3 3v9a2 2 0 0 1-2 2H11a2 2 0 0 1-2-2z"/><path d="M17 7v3h3"/>'),
  search: line('<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5.5 5.5"/>'),
  git: line('<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="8" r="2"/><path d="M6 7v10"/><path d="M18 10c0 4-6 3-11.5 7.5"/>'),
  run: line('<path d="M8 5.5v13l10-6.5z"/>'),
  extensions: line('<rect x="4" y="10" width="6" height="6" rx="1"/><rect x="10" y="10" width="6" height="6" rx="1"/><rect x="4" y="16" width="6" height="4" rx="1"/><rect x="14" y="3.5" width="6" height="6" rx="1" transform="rotate(12 17 6.5)"/>'),
  account: line('<circle cx="12" cy="9" r="3.5"/><path d="M5 20c1.4-3.6 4-5 7-5s5.6 1.4 7 5"/>'),
  gear: line('<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>'),
};

// Three moods of one family, so the gallery reads as a set while two pictures side by side never match: ember (the
// brand's orange into pink and violet), dusk (rose into violet and indigo, calmer, for trust) and sunrise (deep orange
// into coral and pink, the warmest). Each: the base sweep, then six glows laid over it, left to right.
const PALETTES = {
  ember: { base: '#ff6b2e 0%, #f5546a 30%, #d34fcf 58%, #8a49ea 82%, #6c40e3 100%', glows: ['#ff8a3d', '#ff5a7e', '#f07ad8', '#6a38e8', '#ffbe98', '#ffa05a'], shade: 0.12 },
  dusk: { base: '#f2586e 0%, #cc4cc4 30%, #8146e6 60%, #4e40d8 84%, #3b37b8 100%', glows: ['#ff7867', '#e15aa9', '#b46cf0', '#4a3ae0', '#f4a6cf', '#ff8d6e'], shade: 0.1 },
  sunrise: { base: '#ff7424 0%, #ff5c47 28%, #f04e7c 56%, #cf55c6 80%, #9c58e4 100%', glows: ['#ff8f3a', '#ff6455', '#ff7fb4', '#b658e6', '#ffc79a', '#ffa45c'], shade: 0.16 },
};
// Neighbours on the page (the README shows them two by two) never share a mood.
const MOOD = { hero: 'ember', verified: 'dusk', away: 'ember', running: 'sunrise', 'free-keys': 'dusk', 'crocs-security': 'ember', learns: 'sunrise', 'get-started': 'dusk', tour: 'ember' };

/** The title as large as its longest line allows in the left column (Switzer light is about half an em a letter). */
function titleSize(title) {
  const longest = Math.max(...title.split('<br>').map((l) => l.replace(/<[^>]+>/g, '').length));
  return Math.min(112, Math.floor(1640 / longest));
}

export function glowComposition(id, scene, { MARK, PANEL_SCALE, SLOT }) {
  const mark = (size, colour) => MARK.replace('width="28" height="28"', `width="${size}" height="${size}"`).replace('fill="#fff"', `fill="${colour}"`);
  const mood = PALETTES[MOOD[id] ?? 'ember'];
  const vars = `--base: linear-gradient(112deg, ${mood.base}); ${mood.glows.map((g, i) => `--g${i + 1}: ${g};`).join(' ')} --shade: ${mood.shade}; --title: ${titleSize(scene.title)}px;`;
  const tick = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" opacity="0.55"/><path d="m7.5 12.3 3 3 6-6.3"/></svg>';
  const bullets = scene.bullets
    .map((b, i) => `<li>${scene.numbered ? `<span class="num">${i + 1}</span>` : tick}<span>${b}</span></li>`)
    .join('');
  const window = scene.video
    ? `<div class="slot"></div>`
    : scene.capture
    ? `<div class="frame capture" style="background-image:url('${scene.capture}')"></div>`
    : `<div class="frame">
  <div class="titlebar">
    <span class="menu">File&nbsp;&nbsp; Edit&nbsp;&nbsp; Selection&nbsp;&nbsp; View&nbsp;&nbsp; …</span>
    <span class="command">${line('<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5.5 5.5"/>')}FreeAgentCoder</span>
    <span class="controls"><i class="min"></i><i class="max"></i><i class="close"></i></span>
  </div>
  <div class="body">
    <div class="activity">
      <span>${ICONS.files}</span><span>${ICONS.search}</span><span>${ICONS.git}</span><span>${ICONS.run}</span><span>${ICONS.extensions}</span>
      <span class="on">${mark(25, '#e8825c')}</span>
      <span class="bottom">${ICONS.account}</span><span>${ICONS.gear}</span>
    </div>
    <div class="viewport"><iframe src="${id}-panel.html" scrolling="no"></iframe></div>
  </div>
</div>`;
  const toast = scene.toast
    ? `<div class="toast"><div class="toast-app"><span class="ps">&gt;_</span> Windows PowerShell</div><div class="toast-title">${scene.toast.title}</div><div class="toast-body">${scene.toast.body}</div></div>`
    : '';
  return `<!doctype html><html><head><meta charset="utf-8"><style>
:root { ${vars} }
@font-face { font-family: "Switzer"; src: url("Switzer-Variable.woff2") format("woff2"); font-weight: 100 900; }
html, body { margin: 0; width: 1920px; height: 1200px; overflow: hidden; }
body { position: relative; background: var(--base); color: #fff; font-family: "Switzer", "Segoe UI", system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
/* The colour field: bright warm light on the left where the words are, pink through the middle, violet behind the
   window, and a peach haze low down; blurred so the colours melt into each other. */
.aura { position: absolute; inset: -240px; filter: blur(100px) saturate(1.1); }
.aura i { position: absolute; border-radius: 50%; }
.aura i:nth-child(1) { left: -4%; top: 4%; width: 58%; height: 70%; background: radial-gradient(closest-side, var(--g1), transparent); }
.aura i:nth-child(2) { left: 20%; top: 36%; width: 46%; height: 62%; background: radial-gradient(closest-side, var(--g2), transparent); }
.aura i:nth-child(3) { left: 38%; top: -8%; width: 52%; height: 64%; background: radial-gradient(closest-side, var(--g3), transparent); opacity: 0.9; }
.aura i:nth-child(4) { left: 64%; top: 4%; width: 54%; height: 76%; background: radial-gradient(closest-side, var(--g4), transparent); }
.aura i:nth-child(5) { left: 46%; top: 64%; width: 60%; height: 50%; background: radial-gradient(closest-side, var(--g5), transparent); opacity: 0.9; }
.aura i:nth-child(6) { left: -8%; top: 70%; width: 46%; height: 46%; background: radial-gradient(closest-side, var(--g6), transparent); opacity: 0.85; }
/* Two soft streaks of light across the field, the way light falls through silk. */
.streak { position: absolute; border-radius: 50%; filter: blur(46px); pointer-events: none; }
.streak.one { left: 22%; top: 18%; width: 1300px; height: 150px; transform: rotate(-24deg); background: radial-gradient(closest-side, rgba(255,236,240,0.42), rgba(255,236,240,0)); }
.streak.two { left: 4%; top: 72%; width: 1100px; height: 120px; transform: rotate(-18deg); background: radial-gradient(closest-side, rgba(255,226,214,0.34), rgba(255,226,214,0)); }
/* Fine grain, so the colour reads as print rather than a flat screen fill, and the lightest shade behind the words. */
.grain { position: absolute; inset: 0; background-image: ${NOISE}; opacity: 0.14; mix-blend-mode: overlay; }
.shade { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(110,24,30,var(--shade)), rgba(110,24,30,0) 55%); }

.logo { position: absolute; left: 100px; top: 92px; display: flex; align-items: center; gap: 16px; font-size: 29px; font-weight: 450; letter-spacing: -0.01em; }
.left { position: absolute; left: 100px; top: 0; bottom: 0; width: 860px; display: flex; flex-direction: column; justify-content: center; }
.eyebrow { align-self: flex-start; padding: 9px 20px; border-radius: 999px; background: rgba(255,255,255,0.14); border: 1px solid rgba(255,255,255,0.32); font-size: 21px; font-weight: 500; letter-spacing: 0.01em; backdrop-filter: blur(8px); }
h1 { text-wrap: balance; margin: 34px 0 0; font-size: var(--title); line-height: 1.02; font-weight: 330; letter-spacing: -0.035em; }
h1 em { font-style: normal; font-weight: 520; }
.sub { text-wrap: pretty; margin: 32px 0 0; max-width: 780px; font-size: 32px; line-height: 1.42; font-weight: 380; color: rgba(255,255,255,0.9); }
ul { list-style: none; margin: 46px 0 0; padding: 0; display: grid; gap: 18px; }
li { text-wrap: pretty; display: flex; align-items: flex-start; gap: 16px; font-size: 26px; line-height: 1.35; font-weight: 380; color: rgba(255,255,255,0.88); }
li svg { flex: none; margin-top: 2px; }
.num { flex: none; display: grid; place-items: center; width: 30px; height: 30px; margin-top: 1px; border-radius: 50%; border: 1.5px solid rgba(255,255,255,0.6); font-size: 16px; font-weight: 560; }
/* The tour card: the short plays in this slot, on the same glass rim as the windows. */
.slot { width: ${SLOT.width}px; height: ${SLOT.height}px; border-radius: ${SLOT.radius}px; background: #0b0b0b; }
.glass.for-video { left: ${SLOT.left - 10}px; top: ${SLOT.top - 10}px; border-radius: ${SLOT.radius + 10}px; }
li b { color: #fff; font-weight: 560; }
.foot { position: absolute; left: 100px; bottom: 82px; font-size: 21px; font-weight: 420; color: rgba(255,255,255,0.72); letter-spacing: 0.01em; }

/* The window on a glass rim. */
.glass { position: absolute; left: 1034px; top: 76px; padding: 9px; border-radius: 26px; background: rgba(255,255,255,0.15); border: 1px solid rgba(255,255,255,0.34); box-shadow: 0 50px 130px rgba(48,8,64,0.5), inset 0 1px 0 rgba(255,255,255,0.45); backdrop-filter: blur(24px); }
.frame { position: relative; width: 778px; height: 1030px; border-radius: 17px; overflow: hidden; background: #181818; box-shadow: 0 0 0 1px rgba(0,0,0,0.5); }
.frame.capture { background-repeat: no-repeat; background-position: -1045px -85px; }
.titlebar { position: relative; height: 50px; display: flex; align-items: center; padding: 0 0 0 20px; background: #1f1f1f; border-bottom: 1px solid #2b2b2b; color: #bbb; font: 15px "Segoe UI", system-ui, sans-serif; }
.menu { color: #a9a9a9; }
.command { position: absolute; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 8px; width: 250px; height: 28px; justify-content: center; border-radius: 7px; background: #2a2a2a; border: 1px solid #383838; color: #b8b8b8; font-size: 14px; }
.command svg { width: 15px; height: 15px; }
.controls { margin-left: auto; display: flex; height: 100%; }
.controls i { position: relative; width: 56px; height: 100%; }
.controls .min::after { content: ""; position: absolute; left: 22px; top: 25px; width: 12px; height: 1px; background: #bbb; }
.controls .max::after { content: ""; position: absolute; left: 22px; top: 19px; width: 10px; height: 10px; border: 1px solid #bbb; }
.controls .close::before, .controls .close::after { content: ""; position: absolute; left: 21px; top: 24px; width: 14px; height: 1px; background: #bbb; transform: rotate(45deg); }
.controls .close::after { transform: rotate(-45deg); }
.body { display: flex; height: 980px; }
.activity { width: 66px; flex: none; display: flex; flex-direction: column; align-items: center; gap: 12px; padding-top: 14px; background: #1b1b1b; border-right: 1px solid #262626; color: #858585; }
.activity span { position: relative; display: grid; place-items: center; width: 66px; height: 46px; }
.activity span.on::before { content: ""; position: absolute; left: 0; top: 6px; bottom: 6px; width: 2px; background: #e8825c; }
.activity span.bottom { margin-top: auto; }
.activity span:last-child { margin-bottom: 14px; }
.viewport { width: 712px; height: 980px; overflow: hidden; }
iframe { width: ${712 / PANEL_SCALE}px; height: ${980 / PANEL_SCALE}px; border: 0; transform: scale(${PANEL_SCALE}); transform-origin: 0 0; }

/* A Windows 11 notification, in its own acrylic. */
.toast { position: absolute; right: 58px; bottom: 54px; width: 470px; padding: 18px 22px; border-radius: 14px; background: rgba(36,32,40,0.86); border: 1px solid rgba(255,255,255,0.14); box-shadow: 0 24px 70px rgba(30,6,40,0.55); backdrop-filter: blur(30px); font-family: "Segoe UI", system-ui, sans-serif; }
.toast-app { display: flex; align-items: center; gap: 8px; color: #c4bcc6; font-size: 15px; }
.ps { width: 18px; height: 18px; border-radius: 3px; background: #2671be; color: #fff; display: grid; place-items: center; font: 700 10px Consolas, monospace; }
.toast-title { margin-top: 10px; color: #fff; font-size: 19px; font-weight: 600; }
.toast-body { margin-top: 4px; color: #d6cfd8; font-size: 16px; font-family: Consolas, monospace; }
</style></head><body>
<div class="aura"><i></i><i></i><i></i><i></i><i></i><i></i></div>
<div class="streak one"></div><div class="streak two"></div>
<div class="shade"></div>
<div class="grain"></div>
<div class="logo">${mark(44, '#ffffff')}FreeAgentCoder</div>
<div class="left">
  <div class="eyebrow">${scene.chip}</div>
  <h1>${scene.title}</h1>
  <p class="sub">${scene.sub}</p>
  <ul>${bullets}</ul>
</div>
<div class="foot">${scene.footer ?? 'Free · Private: keys and chats stay on your device · No subscription'}</div>
<div class="glass${scene.video ? ' for-video' : ''}">${window}</div>
${toast}
</body></html>`;
}
