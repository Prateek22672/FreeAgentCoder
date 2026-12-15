/**
 * The stylesheet of the landing sections (sections.ts), written to css/sections.css. Every rule reads the site's
 * tokens (css/style.css: colours, the three font roles, display weight, tracking and case, corner radius), so one
 * section looks native in a quiet serif direction and in a black glass one. No backticks or template placeholders:
 * it is written as it is.
 */
export const SECTIONS_CSS = String.raw`/* The landing sections. Their look comes from the tokens in style.css; edit those, not these, to restyle the site. */
/* The page's defaults in the base layer: any class wins over them, Tailwind's on an app's own screens included
   ("a { color: inherit }" outside a layer made a sign-in page's Create account button black on black). */
@layer base {
  *, *::before, *::after { box-sizing: border-box; }
  html { -webkit-text-size-adjust: 100%; scroll-behavior: smooth; }
  body { margin: 0; background: var(--bg); color: var(--ink); font-family: var(--font-body), system-ui, sans-serif; font-size: 17px; line-height: 1.6; overflow-x: clip; -webkit-font-smoothing: antialiased; }
  img { display: block; max-width: 100%; }
  a { color: inherit; }
  ::selection { background: var(--accent); color: var(--on-accent); }
  :focus-visible { outline: 2px solid var(--accent-text); outline-offset: 3px; }
}

.wrap { width: min(1200px, 100% - 2 * clamp(20px, 5vw, 56px)); margin-inline: auto; }
.s { padding-block: clamp(72px, 9vw, 128px); }
.s-tight { padding-block: clamp(36px, 5vw, 60px); }
.s-alt { background: var(--surface); }
.s-ink { background: var(--ink); color: var(--bg); --line: color-mix(in srgb, var(--bg) 14%, transparent); --line-strong: color-mix(in srgb, var(--bg) 30%, transparent); --muted: color-mix(in srgb, var(--bg) 66%, var(--ink)); --surface: color-mix(in srgb, var(--bg) 6%, var(--ink)); --surface-2: color-mix(in srgb, var(--bg) 10%, var(--ink)); }
.s-head { display: grid; gap: 18px; max-width: 760px; margin-bottom: clamp(40px, 5vw, 64px); }
.s-head.center { margin-inline: auto; text-align: center; justify-items: center; }
.s-head.split { max-width: none; grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr); align-items: end; gap: 24px 64px; }

.eyebrow { margin: 0; font-family: var(--font-mono), ui-monospace, monospace; font-size: 13px; font-weight: 500; letter-spacing: 0.16em; text-transform: uppercase; color: var(--accent-text); }
.s-ink .eyebrow, .on-dark .eyebrow { color: var(--accent); }
.h1, .h2, .h3, .display { margin: 0; font-family: var(--font-display), system-ui, sans-serif; font-weight: var(--display-weight); text-transform: var(--display-case); text-wrap: balance; }
/* Display sizes follow the face: --display-scale is below 1 for a wide one (Syne), so a long word fits a phone. */
.h1 { font-size: calc(clamp(42px, 6.4vw + 10px, 100px) * var(--display-scale, 1)); line-height: 0.98; letter-spacing: var(--display-tracking); }
.h2 { font-size: calc(clamp(30px, 4.4vw, 60px) * (0.3 + 0.7 * var(--display-scale, 1))); line-height: 1.04; letter-spacing: calc(var(--display-tracking) * 0.85); }
.h3 { font-size: clamp(20px, 1.8vw, 24px); line-height: 1.2; letter-spacing: calc(var(--display-tracking) * 0.4); }
.display { font-size: calc(clamp(48px, 12vw, 180px) * var(--display-scale, 1)); line-height: 0.9; letter-spacing: calc(var(--display-tracking) * 1.15); }
.h1 em, .h2 em, .display em { font-style: italic; color: var(--accent-text); }
.s-ink .h1 em, .s-ink .h2 em, .on-dark .h1 em, .on-dark .h2 em { color: var(--accent); }
.lead { margin: 0; max-width: 56ch; font-size: clamp(17px, 1.45vw, 20px); line-height: 1.6; color: var(--muted); }
.muted { color: var(--muted); }
.small { font-size: 14px; }
.mono { font-family: var(--font-mono), ui-monospace, monospace; font-size: 14px; letter-spacing: 0.04em; }

.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 10px; min-height: 48px; padding: 13px 24px; border: 1px solid transparent; border-radius: var(--btn-radius); font: inherit; font-size: 15px; font-weight: 600; line-height: 1; text-decoration: none; cursor: pointer; transition: transform 0.2s ease, background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease; }
.btn:active { transform: scale(0.97); }
.btn-primary { background: var(--accent); color: var(--on-accent); }
.btn-primary:hover { background: color-mix(in srgb, var(--accent) 86%, var(--ink)); }
.btn-ink { background: var(--ink); color: var(--bg); }
.btn-ink:hover { background: color-mix(in srgb, var(--ink) 82%, var(--bg)); }
.btn-ghost { border-color: var(--line-strong); color: inherit; background: transparent; }
.btn-ghost:hover { border-color: currentColor; }
.btn i { font-style: normal; transition: transform 0.2s ease; }
.btn:hover i { transform: translateX(3px); }
.link-arrow { display: inline-flex; gap: 8px; font-weight: 600; text-decoration: none; border-bottom: 1px solid var(--line-strong); padding-bottom: 2px; }
.link-arrow:hover { border-color: currentColor; }

.chip { display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px; border: 1px solid var(--line); border-radius: 999px; font-size: 14px; color: var(--muted); }
.dot { width: 8px; height: 8px; border-radius: 50%; background: var(--accent); }
.icon { width: 44px; height: 44px; display: grid; place-items: center; border-radius: var(--radius-sm); background: var(--surface-2); color: var(--accent-text); }
.icon svg { width: 22px; height: 22px; }
.stars { color: var(--accent-text); letter-spacing: 2px; font-size: 15px; }
.card { padding: clamp(24px, 2.4vw, 32px); border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); }

/* Frames: a photo, or until there is one, a panel in the site's colours that says what photo goes there. */
.ph { position: relative; overflow: hidden; border-radius: var(--radius); background: var(--surface-2); }
.ph img { width: 100%; height: 100%; object-fit: cover; }
.ph .k-frame-fallback { position: absolute; inset: 0; }
/* Which photo goes here is for the agent and the person building the site (data-photo and the frame's label), never a
   visitor: "Photo: the team or the space, welcoming" read as an unfinished page (22 Nov brief shots). */
.ph-note { display: none; }

/* The brand on one line, in the bar and in the hanging tab, on any screen. */
.k-site-brand { white-space: nowrap; }

/* Announcement strip, above the nav: the fixed bar starts below it, and moves to the top once the page scrolls. */
.strip { position: relative; z-index: 51; display: block; height: 40px; padding: 0 16px; overflow: hidden; background: var(--ink); color: var(--bg); font-size: 14px; line-height: 40px; text-align: center; white-space: nowrap; text-overflow: ellipsis; }
.strip a { font-weight: 600; text-underline-offset: 3px; }
.strip + .k-site-nav-bar { top: 40px; transition: top 0.3s ease, background 0.4s, border-color 0.4s, color 0.4s; }
.strip + .k-site-nav-bar.solid { top: 0; }

/* A hero's column is as wide as its box, never as wide as its longest word. */
.copy { grid-template-columns: minmax(0, 1fr); min-width: 0; }
/* The last resort on the narrowest phones; the kit sets a headline smaller before a word has to break. */
.h1, .display { overflow-wrap: break-word; }

/* Hero: split. */
.hero-split { padding-block: clamp(112px, 12vw, 160px) clamp(64px, 8vw, 112px); }
.hero-split .wrap { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr); align-items: center; gap: clamp(36px, 6vw, 88px); }
.hero-split .copy { display: grid; gap: 26px; justify-items: start; }
.hero-split .ph { aspect-ratio: 4 / 5; }
.hero-split .h1, .hero-card .h1 { font-size: calc(clamp(42px, 4.6vw + 20px, 84px) * var(--display-scale, 1)); line-height: 1.02; }
.trust { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 20px; font-size: 14px; color: var(--muted); }

/* Hero: centred statement. */
.hero-center { padding-block: clamp(132px, 15vw, 200px) clamp(64px, 8vw, 104px); text-align: center; }
.hero-center .copy { display: grid; gap: 26px; justify-items: center; max-width: 980px; margin-inline: auto; }
.hero-center .lead { margin-inline: auto; }
.hero-center .ph { aspect-ratio: 16 / 7; margin-top: clamp(48px, 6vw, 80px); }
/* A design whose opening sits on a panel of its own, dark or in its accent, or is centred, as in its picture. */
:is([data-opening="panel"], [data-opening="accent"]) :is(.hero-split, .hero-center) { margin: 88px clamp(8px, 1.4vw, 18px) 0; padding-block: clamp(56px, 7vw, 96px); border-radius: clamp(18px, 2vw, 28px); }
[data-opening="panel"] :is(.hero-split, .hero-center) { background: #101210; }
[data-opening="accent"] :is(.hero-split, .hero-center) { background: color-mix(in srgb, var(--accent) 52%, #06120f); }
:is([data-opening="panel"], [data-opening="accent"]) :is(.hero-split, .hero-center) > .wrap { --bg: #101210; --surface: #1c1f1d; --ink: #f5f4f0; --muted: #c3c5be; --line: rgb(255 255 255 / .18); --line-strong: rgb(255 255 255 / .38); --accent-text: color-mix(in srgb, var(--accent) 55%, #fff); color: var(--ink); }
[data-opening="accent"] :is(.hero-split, .hero-center) > .wrap { --muted: rgb(255 255 255 / .82); --accent-text: #fff; --accent: #fff; --on-accent: #0c1512; }
[data-opening="centred"] .hero-bleed { align-items: start; }
[data-opening="centred"] .hero-bleed .copy { justify-items: center; text-align: center; }
[data-opening="centred"] .hero-bleed .h1 { margin-inline: auto; max-width: 20ch; }
[data-opening="centred"] .hero-stack { text-align: center; }
[data-opening="centred"] .hero-stack .wrap { justify-items: center; }
[data-opening="centred"] .hero-stack .row { flex-direction: column; align-items: center; }
[data-opening="centred"] .hero-stack .strip-photos { width: 100%; }

/* Hero: full bleed. */
.hero-bleed { position: relative; min-height: min(100svh, 920px); display: grid; align-items: end; padding: clamp(10px, 1vw, 14px); }
.hero-bleed .ph { position: absolute; inset: clamp(10px, 1vw, 14px); }
.hero-bleed .ph::after { content: ''; position: absolute; inset: 0; z-index: 1; background: linear-gradient(to bottom, rgb(0 0 0 / 0.46), rgb(0 0 0 / 0.3) 38%, rgb(0 0 0 / 0.78)); }
.hero-bleed .copy { position: relative; z-index: 2; display: grid; gap: 24px; justify-items: start; padding: clamp(28px, 5vw, 72px); padding-top: 140px; color: #fff; --accent-text: color-mix(in srgb, var(--accent) 40%, #fff); --line-strong: rgb(255 255 255 / 0.45); --muted: rgb(255 255 255 / 0.78); }
/* Over a photo, under its shade: a light tint of the accent. A light page's accent text is dark and vanished there. */
.hero-bleed .copy .h1 em, .hero-bleed .copy .eyebrow { color: color-mix(in srgb, var(--accent) 22%, #fff); }
.hero-bleed .copy .h1 { text-shadow: 0 2px 28px rgb(0 0 0 / 0.35); }
.hero-bleed .btn-primary { background: #f5f4f0; color: #0e0e0e; }
.hero-bleed .h1 { max-width: 14ch; }
.hero-bleed .ph-note { top: 84px; bottom: auto; left: auto; right: 16px; }

/* Hero: editorial. */
.hero-editorial { padding-block: clamp(104px, 9vw, 128px) clamp(56px, 7vw, 96px); }
/* Sized by the window's height too: at full width the headline pushed the words and the button off the first screen. */
.hero-editorial .display { margin-bottom: clamp(24px, 3vw, 40px); font-size: calc(clamp(44px, min(10vw, 13vh), 150px) * var(--display-scale, 1)); }
.hero-editorial .below { display: grid; grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr); gap: clamp(28px, 5vw, 72px); align-items: start; border-top: 1px solid var(--line); padding-top: 28px; }
.hero-editorial .below .copy { display: grid; gap: 24px; justify-items: start; }
.hero-editorial .ph { aspect-ratio: 16 / 10; }

/* Hero: product mock. */
.hero-mock { padding-block: clamp(120px, 13vw, 168px) clamp(64px, 8vw, 104px); overflow: hidden; }
.hero-mock .copy { display: grid; gap: 24px; justify-items: center; text-align: center; max-width: 900px; margin-inline: auto; }
.hero-mock .lead { margin-inline: auto; }
.mock { position: relative; margin: clamp(48px, 6vw, 80px) auto 0; max-width: 1040px; border: 1px solid var(--line); border-radius: calc(var(--radius) + 6px); background: var(--surface); box-shadow: 0 40px 100px -40px color-mix(in srgb, var(--ink) 40%, transparent); overflow: hidden; }
.mock-bar { display: flex; gap: 7px; padding: 14px 16px; border-bottom: 1px solid var(--line); }
.mock-bar span { width: 11px; height: 11px; border-radius: 50%; background: var(--line-strong); }
.mock-body { display: grid; grid-template-columns: 200px minmax(0, 1fr); min-height: 360px; }
.mock-side { display: grid; align-content: start; gap: 10px; padding: 20px; border-right: 1px solid var(--line); }
.mock-side i { display: block; height: 10px; border-radius: 6px; background: var(--surface-2); }
.mock-side i:first-child { background: var(--accent); width: 70%; }
.mock-main { display: grid; gap: 16px; padding: 24px; align-content: start; }
.mock-tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
.mock-tile { padding: 16px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--bg); }
.mock-tile b { display: block; font-family: var(--font-display), sans-serif; font-size: 26px; font-weight: var(--display-weight); letter-spacing: -0.02em; }
.mock-tile small { color: var(--muted); font-size: 13px; }
.mock-chart { display: flex; align-items: end; gap: 8px; height: 150px; padding: 16px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--bg); }
.mock-chart i { flex: 1; border-radius: 4px 4px 0 0; background: color-mix(in srgb, var(--accent) 70%, var(--surface-2)); }
.mock-chart i:nth-child(odd) { background: var(--surface-2); }

/* Hero: with an info card. */
.hero-card { padding-block: clamp(112px, 12vw, 160px) clamp(64px, 8vw, 104px); }
.hero-card .wrap { display: grid; grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr); gap: clamp(32px, 5vw, 72px); align-items: center; }
.hero-card .copy { display: grid; gap: 26px; justify-items: start; }
.hero-card .visual { position: relative; }
.hero-card .ph { aspect-ratio: 5 / 6; }
.info-card { position: absolute; left: clamp(-56px, -4vw, -24px); bottom: 32px; z-index: 3; display: grid; gap: 10px; width: min(280px, 80%); padding: 22px; border-radius: var(--radius); background: var(--ink); color: var(--bg); box-shadow: 0 30px 60px -24px rgb(0 0 0 / 0.45); }
.info-card .row { display: flex; justify-content: space-between; gap: 12px; font-size: 14px; }
.info-card .row span:first-child { opacity: 0.7; }
.info-card .h3 { font-size: 20px; }

/* Proof: wordmarks, figures, rating. */
.proof-logos { border-block: 1px solid var(--line); }
.proof-logos .label { margin: 0 0 18px; text-align: center; font-size: 14px; color: var(--muted); }
.wordmark { padding-inline: clamp(20px, 3vw, 44px); font-family: var(--font-display), sans-serif; font-size: clamp(20px, 2vw, 28px); font-weight: var(--display-weight); letter-spacing: -0.02em; opacity: 0.55; white-space: nowrap; }
.proof-stats .grid { display: grid; grid-template-columns: repeat(var(--n, 3), minmax(0, 1fr)); border-top: 1px solid var(--line); }
.stat { display: grid; gap: 6px; padding: 28px 24px 0 0; }
.stat + .stat { padding-left: 24px; border-left: 1px solid var(--line); }
.stat b { font-family: var(--font-display), sans-serif; font-size: clamp(40px, 5vw, 68px); font-weight: var(--display-weight); line-height: 1; letter-spacing: var(--display-tracking); }
.stat span { color: var(--muted); font-size: 16px; }
.proof-rating .wrap { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 14px 28px; text-align: center; }
.proof-rating q { font-family: var(--font-display), serif; font-size: clamp(19px, 2vw, 24px); font-weight: var(--display-weight); quotes: '\201C' '\201D'; }

/* Features: icon grid. */
.features-grid .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; }
.features-grid .card { display: grid; gap: 14px; align-content: start; }
.features-grid .card p, .features-bento .cell p, .features-index p, .features-rows p { margin: 0; color: var(--muted); }

/* Features: bento. */
.features-bento .grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); grid-auto-rows: minmax(200px, auto); gap: 16px; }
.features-bento .cell { display: grid; align-content: end; gap: 10px; padding: clamp(24px, 2.6vw, 34px); border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); }
.features-bento .cell:nth-child(1) { grid-column: span 4; grid-row: span 2; background: var(--ink); color: var(--bg); --muted: color-mix(in srgb, var(--bg) 66%, var(--ink)); }
.features-bento .cell:nth-child(1) .h3 { font-size: clamp(26px, 2.8vw, 38px); }
.features-bento .cell:nth-child(2), .features-bento .cell:nth-child(3) { grid-column: span 2; }
.features-bento .cell:nth-child(4), .features-bento .cell:nth-child(5), .features-bento .cell:nth-child(6) { grid-column: span 2; }
.features-bento .big { font-family: var(--font-display), sans-serif; font-size: clamp(48px, 6vw, 88px); line-height: 1; color: var(--accent); font-weight: var(--display-weight); }

/* Features: alternating rows. */
.features-rows .row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: clamp(32px, 6vw, 96px); align-items: center; }
.features-rows .row + .row { margin-top: clamp(56px, 7vw, 104px); }
.features-rows .row:nth-child(even) .ph { order: 2; }
.features-rows .ph { aspect-ratio: 4 / 3; }
.features-rows .text { display: grid; gap: 16px; justify-items: start; }

/* Features: numbered index. */
.features-index .rows { border-top: 1px solid var(--line); }
.features-index .row { display: grid; grid-template-columns: 80px minmax(0, 1fr) minmax(0, 1.2fr); gap: 24px; padding: clamp(22px, 2.6vw, 34px) 0; border-bottom: 1px solid var(--line); transition: padding 0.3s ease; }
.features-index .row:hover { padding-left: 12px; }
.features-index .num { font-family: var(--font-mono), ui-monospace, monospace; font-size: 13px; color: var(--accent-text); padding-top: 6px; }

/* Steps. */
.steps-line ol { display: grid; grid-template-columns: repeat(var(--n, 3), minmax(0, 1fr)); gap: 0; margin: 0; padding: 0; list-style: none; counter-reset: step; }
.steps-line li { position: relative; display: grid; gap: 12px; align-content: start; padding: 28px 28px 0 0; border-top: 2px solid var(--line); counter-increment: step; }
.steps-line li::before { content: counter(step, decimal-leading-zero); font-family: var(--font-mono), ui-monospace, monospace; font-size: 13px; color: var(--accent-text); }
.steps-line li::after { content: ''; position: absolute; top: -2px; left: 0; width: 48px; height: 2px; background: var(--accent); }
.steps-line li p { margin: 0; color: var(--muted); }

/* Menu or price list. */
.menu-list .cols { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px clamp(32px, 6vw, 96px); }
.menu-list h3 { margin: 0 0 8px; }
.menu-item { padding: 16px 0; border-bottom: 1px solid var(--line); }
.menu-item .top { display: flex; align-items: baseline; gap: 12px; }
.menu-item .name { font-weight: 600; }
.menu-item .leader { flex: 1; border-bottom: 1px dotted var(--line-strong); transform: translateY(-4px); }
.menu-item .price { font-family: var(--font-mono), ui-monospace, monospace; font-size: 14px; }
.menu-item p { margin: 4px 0 0; color: var(--muted); font-size: 16px; }

/* Offer cards: products, services, rooms, tickets. */
.offer-cards .grid { display: grid; grid-template-columns: repeat(var(--n, 3), minmax(0, 1fr)); gap: 20px; }
.offer { display: grid; gap: 14px; align-content: start; text-decoration: none; }
.offer .ph { aspect-ratio: 4 / 5; transition: transform 0.4s ease; }
.offer:hover .ph { transform: translateY(-4px); }
.offer .top { display: flex; justify-content: space-between; gap: 12px; align-items: baseline; }
.offer p { margin: 0; color: var(--muted); font-size: 16px; }

/* Services list. */
.services-list .item { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr) auto; gap: 24px; align-items: baseline; padding: 26px 0; border-top: 1px solid var(--line); }
.services-list .item:last-child { border-bottom: 1px solid var(--line); }
.services-list .item p { margin: 0; color: var(--muted); }

/* Showcase band and gallery. */
.showcase-band .ph { aspect-ratio: 21 / 9; }
.showcase-band .caption { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 16px 40px; margin-top: 24px; }
.gallery-grid .grid { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 16px; }
.gallery-grid .ph:nth-child(1) { grid-column: span 7; aspect-ratio: 4 / 3; }
.gallery-grid .ph:nth-child(2) { grid-column: span 5; aspect-ratio: 4 / 5; }
.gallery-grid .ph:nth-child(3) { grid-column: span 4; aspect-ratio: 1; }
.gallery-grid .ph:nth-child(4) { grid-column: span 4; aspect-ratio: 1; }
.gallery-grid .ph:nth-child(5) { grid-column: span 4; aspect-ratio: 1; }

/* Testimonials. */
.quote-big blockquote { margin: 0 auto; max-width: 980px; text-align: center; }
.quote-big blockquote p { margin: 0; font-family: var(--font-display), serif; font-size: clamp(28px, 3.6vw, 48px); font-weight: var(--display-weight); line-height: 1.18; letter-spacing: calc(var(--display-tracking) * 0.6); text-wrap: balance; }
.quote-big footer { margin-top: 28px; color: var(--muted); }
.quote-cards .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; }
.quote-cards figure { display: grid; gap: 18px; align-content: space-between; margin: 0; }
.quote-cards blockquote { margin: 0; font-size: 17px; }
.quote-cards figcaption { display: flex; align-items: center; gap: 12px; font-size: 14px; }
.avatar { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; background: var(--surface-2); color: var(--accent-text); font-weight: 700; }
.quote-marquee .band { display: flex; gap: 16px; }
.quote-marquee .q, .quote-marquee .q.k-marquee-item { display: block; flex: none; width: min(420px, 80vw); margin: 0 16px 0 0; padding: 24px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); white-space: normal; }
.quote-marquee .q::after { display: none; }
.quote-marquee .q p { margin: 0 0 14px; }

/* Pricing. */
.pricing-tiers .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; align-items: stretch; }
.pricing-simple .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; max-width: 900px; margin-inline: auto; }
.plan { display: grid; gap: 20px; align-content: start; padding: clamp(26px, 2.6vw, 36px); border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); }
.plan.featured { background: var(--ink); color: var(--bg); border-color: var(--ink); --muted: color-mix(in srgb, var(--bg) 66%, var(--ink)); --line: color-mix(in srgb, var(--bg) 16%, transparent); --line-strong: color-mix(in srgb, var(--bg) 30%, transparent); }
.plan .price { font-family: var(--font-display), sans-serif; font-size: clamp(40px, 4vw, 56px); font-weight: var(--display-weight); line-height: 1; letter-spacing: -0.02em; }
.plan .price small { font-family: var(--font-body), sans-serif; font-size: 15px; color: var(--muted); letter-spacing: 0; }
.plan ul { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
.plan li { display: flex; gap: 10px; color: var(--muted); }
.plan li::before { content: '✓'; color: var(--accent-text); font-weight: 700; }
.plan.featured li::before { color: var(--accent); }
.plan .btn { width: 100%; }
.badge { justify-self: start; padding: 4px 10px; border-radius: 999px; background: var(--accent); color: var(--on-accent); font-size: 13px; font-weight: 700; }

/* FAQ. */
.faq details { border-bottom: 1px solid var(--line); }
.faq summary { display: flex; justify-content: space-between; gap: 24px; padding: 22px 0; cursor: pointer; font-weight: 600; font-size: 18px; list-style: none; }
.faq summary::-webkit-details-marker { display: none; }
.faq summary::after { content: '+'; color: var(--accent-text); font-size: 22px; line-height: 1; transition: transform 0.25s ease; }
.faq details[open] summary::after { transform: rotate(45deg); }
.faq details p { margin: 0 0 22px; max-width: 70ch; color: var(--muted); }
.faq-accordion .list { max-width: 820px; margin-inline: auto; border-top: 1px solid var(--line); }
.faq-split .wrap { display: grid; grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr); gap: clamp(32px, 6vw, 96px); }
.faq-split .list { border-top: 1px solid var(--line); }

/* Calls to action. */
.cta-band .box { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 28px 48px; align-items: center; padding: clamp(36px, 5vw, 72px); border-radius: calc(var(--radius) + 4px); background: var(--accent); color: var(--on-accent); --muted: color-mix(in srgb, var(--on-accent) 72%, var(--accent)); }
.cta-band .btn-ink { background: var(--on-accent); color: var(--accent); }
.cta-split .wrap { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 0.9fr); gap: clamp(32px, 6vw, 96px); align-items: center; }
.signup { display: flex; gap: 10px; padding: 6px; border: 1px solid var(--line-strong); border-radius: var(--btn-radius); background: var(--bg); }
.signup input { flex: 1; min-width: 0; padding: 12px 16px; border: 0; background: transparent; color: var(--ink); font: inherit; outline: none; }
.signup-note { margin: 10px 0 0; font-size: 14px; color: var(--muted); }
.cta-big { text-align: center; }
.cta-big .display { margin-bottom: 36px; }
.cta-big .actions { justify-content: center; }

/* Visit and contact. */
.visit .wrap { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: clamp(32px, 5vw, 72px); align-items: stretch; }
.visit .ph { min-height: 360px; }
.facts { display: grid; gap: 0; border-top: 1px solid var(--line); }
.fact { display: grid; grid-template-columns: 140px minmax(0, 1fr); gap: 20px; padding: 18px 0; border-bottom: 1px solid var(--line); }
.fact dt { color: var(--muted); font-size: 14px; }
.fact dd { margin: 0; }
.contact-form .wrap { display: grid; grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr); gap: clamp(32px, 6vw, 96px); }
.contact-form form { padding: clamp(24px, 3vw, 40px); border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); }

/* Footers. */
.footer { padding-block: clamp(48px, 6vw, 80px) 32px; border-top: 1px solid var(--line); font-size: 15px; }
.footer a { text-decoration: none; color: var(--muted); }
.footer a:hover { color: var(--ink); }
.footer .base { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px 24px; margin-top: 48px; padding-top: 24px; border-top: 1px solid var(--line); color: var(--muted); font-size: 14px; }
.footer-simple .row { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 20px; }
.footer-simple nav { display: flex; flex-wrap: wrap; gap: 8px 24px; }
.footer-simple .base { margin-top: 32px; }
.footer-columns .grid { display: grid; grid-template-columns: minmax(0, 1.4fr) repeat(3, minmax(0, 1fr)); gap: 32px; }
.footer-columns h4 { margin: 0 0 14px; font-size: 13px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
.footer-columns ul { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
.footer-wordmark { overflow: hidden; }
.footer-wordmark .row { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 20px; }
.footer-wordmark nav { display: flex; flex-wrap: wrap; gap: 8px 24px; }
.footer-wordmark .giant { margin: clamp(40px, 6vw, 80px) 0 0; font-family: var(--font-display), sans-serif; font-weight: var(--display-weight); font-size: calc(clamp(56px, 16vw, 260px) * var(--display-scale, 1)); line-height: 0.82; letter-spacing: calc(var(--display-tracking) * 1.2); text-transform: var(--display-case); white-space: nowrap; }
.footer-newsletter .grid { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 40px; align-items: end; }

/* Info strip: the practical facts (hours, where, how to reach them), straight under the hero of a place people visit. */
.info-strip { padding-block: 0 clamp(16px, 2vw, 28px); }
.hero-bleed + .info-strip { padding-top: clamp(12px, 1.4vw, 20px); }
.info-strip .cells { display: grid; grid-template-columns: repeat(var(--n, 3), minmax(0, 1fr)) auto; align-items: center; gap: 16px 28px; padding: 18px clamp(18px, 2.4vw, 30px); border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); }
.info-strip .cell { display: flex; align-items: center; gap: 14px; min-width: 0; }
.info-strip .k { margin: 0; color: var(--muted); font-family: var(--font-mono), ui-monospace, monospace; font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; }
.info-strip .v { margin: 2px 0 0; font-size: 16px; font-weight: 600; line-height: 1.35; overflow-wrap: anywhere; }

/* Team: the people someone visiting meets, as portraits. */
.team-grid .grid { display: grid; grid-template-columns: repeat(var(--n, 4), minmax(0, 1fr)); gap: 20px; }
.member { display: grid; gap: 12px; margin: 0; }
.member .ph { aspect-ratio: 4 / 5; }
.member figcaption { display: grid; gap: 2px; }
.member .name { font-family: var(--font-display), sans-serif; font-size: 20px; font-weight: var(--display-weight); line-height: 1.25; }

/* Hero: copy beside a collage of three photos. */
.hero-collage { padding-block: clamp(112px, 12vw, 160px) clamp(64px, 8vw, 104px); }
.hero-collage .wrap { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: clamp(36px, 6vw, 80px); align-items: center; }
.hero-collage .copy { display: grid; gap: 24px; justify-items: start; }
.hero-collage .h1 { font-size: calc(clamp(42px, 4.6vw + 20px, 84px) * var(--display-scale, 1)); line-height: 1.02; }
.collage { display: grid; grid-template-columns: 1.2fr 1fr; grid-template-rows: auto auto; gap: 14px; }
.collage .a { grid-row: span 2; aspect-ratio: 3 / 4; }
.collage .b, .collage .c { aspect-ratio: 1; }
.collage .c { margin-left: -18%; z-index: 1; box-shadow: 0 24px 48px -24px rgb(0 0 0 / 0.4); }

/* Hero: a headline across the page, then a row of photos. */
.hero-stack { padding-block: clamp(120px, 13vw, 168px) clamp(56px, 7vw, 96px); }
.hero-stack .wrap { display: grid; gap: 26px; }
.hero-stack .row { display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: 24px; }
.strip-photos { display: grid; grid-template-columns: 1.4fr 1fr 1fr; gap: 14px; margin-top: 18px; }
.strip-photos .ph { aspect-ratio: 4 / 3; }

/* Hero: copy beside a booking card. */
.hero-booking { padding-block: clamp(112px, 12vw, 160px) clamp(64px, 8vw, 104px); }
.hero-booking .wrap { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr); gap: clamp(36px, 6vw, 80px); align-items: center; }
.hero-booking .copy { display: grid; gap: 24px; justify-items: start; }
.hero-booking .h1 { font-size: calc(clamp(42px, 4.6vw + 20px, 84px) * var(--display-scale, 1)); line-height: 1.02; }
.booking { display: grid; gap: 14px; padding: clamp(24px, 2.6vw, 34px); border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); box-shadow: 0 30px 60px -36px rgb(0 0 0 / 0.35); }
.booking .h3 { margin-bottom: 4px; }

/* Hero: an event's statement and its ticket strip. */
.hero-ticket { padding-block: clamp(128px, 14vw, 184px) clamp(64px, 8vw, 104px); }
.hero-ticket .wrap { display: grid; gap: 26px; }
.hero-ticket .lead { max-width: 52ch; }
.ticket { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)) auto; align-items: center; gap: 18px 28px; margin-top: 18px; padding: 20px 24px; border: 1px dashed var(--line-strong); border-radius: var(--radius); }
.ticket div { display: grid; gap: 4px; }
.ticket b { font-weight: 600; }

/* Hero: a product on a stage, with its price. */
.hero-showcase { padding-block: clamp(112px, 12vw, 160px) clamp(64px, 8vw, 104px); }
.hero-showcase .wrap { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: clamp(36px, 6vw, 80px); align-items: center; }
.hero-showcase .copy { display: grid; gap: 24px; justify-items: start; }
.hero-showcase .h1 { font-size: calc(clamp(42px, 4.6vw + 20px, 84px) * var(--display-scale, 1)); line-height: 1.02; }
.stage { position: relative; }
.stage .ph { aspect-ratio: 1; }
.price-tag { position: absolute; right: 18px; bottom: 18px; z-index: 3; padding: 10px 16px; border-radius: 999px; background: var(--accent); color: var(--on-accent); font-weight: 700; }

/* Proof: key points in one strip; figures on a dark band; a grid of names. */
.proof-points { border-block: 1px solid var(--line); }
.proof-points .points { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 18px; }
.proof-points .point { display: flex; align-items: center; gap: 12px; font-weight: 600; }
.stats-band .grid { display: grid; grid-template-columns: repeat(var(--n, 3), minmax(0, 1fr)); gap: 24px; text-align: center; }
.big-stat { display: grid; gap: 8px; }
.big-stat b { font-family: var(--font-display), sans-serif; font-size: calc(clamp(48px, 7vw, 96px) * var(--display-scale, 1)); font-weight: var(--display-weight); line-height: 1; letter-spacing: var(--display-tracking); color: var(--accent); }
.big-stat span { color: var(--muted); }
.logo-grid .label { margin: 0 0 22px; text-align: center; color: var(--muted); font-size: 14px; }
.logo-grid .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 1px; border: 1px solid var(--line); border-radius: var(--radius); overflow: hidden; background: var(--line); }
.logo-grid .wordmark { display: grid; place-items: center; padding: 28px 12px; background: var(--bg); opacity: 0.7; }

/* Features: a photo beside a list; a checklist; cards with photos; one large card and three small; a comparison. */
.features-split .wrap { display: grid; grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr); gap: clamp(32px, 5vw, 72px); align-items: center; }
.features-split .ph { aspect-ratio: 4 / 5; }
.features-split .list { display: grid; gap: 22px; }
.features-split .item { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 16px; }
.features-split .item p, .features-cards-photo .card p, .features-highlight p, .steps-cards p, .steps-photo p, .services-cards p, .team-feature p, .faq-columns p, .story-timeline p, .news-cards p, .events-list p, .contact-cards p, .features-checklist p { margin: 6px 0 0; color: var(--muted); }
.checks { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px 40px; margin: 0; padding: 0; list-style: none; }
.checks li { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 14px; }
.tick { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--accent); color: var(--on-accent); font-size: 14px; font-weight: 700; }
.features-cards-photo .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; }
.features-cards-photo .card { display: grid; gap: 12px; align-content: start; padding: 14px 14px 24px; }
.features-cards-photo .card .ph { aspect-ratio: 4 / 3; border-radius: max(0px, calc(var(--radius) - 6px)); }
.features-cards-photo .card .h3, .features-cards-photo .card p { padding-inline: 10px; }
.features-highlight .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }
.features-highlight .lead-card { grid-column: 1 / -1; display: grid; gap: 14px; padding: clamp(28px, 3vw, 44px); border-radius: var(--radius); background: var(--ink); color: var(--bg); --muted: color-mix(in srgb, var(--bg) 70%, var(--ink)); }
.features-highlight .card { display: grid; gap: 12px; align-content: start; }
.compare { display: grid; max-width: 820px; margin-inline: auto; border: 1px solid var(--line); border-radius: var(--radius); overflow: hidden; background: var(--bg); }
.crow { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr) minmax(0, 1fr); align-items: center; gap: 12px; padding: 16px 22px; border-top: 1px solid var(--line); }
.crow.head { border-top: 0; background: var(--surface-2); font-weight: 700; }
.crow span:not(:first-child) { text-align: center; }
.crow .yes { color: var(--accent-text); font-weight: 700; }
.crow .no { color: var(--muted); }

/* Steps: numbered cards; a list beside a photo. */
.steps-cards .grid { display: grid; grid-template-columns: repeat(var(--n, 3), minmax(0, 1fr)); gap: 18px; margin: 0; padding: 0; list-style: none; }
.steps-cards .card { display: grid; gap: 10px; align-content: start; }
.steps-cards .num { font-family: var(--font-display), sans-serif; font-size: 40px; font-weight: var(--display-weight); line-height: 1; color: var(--accent-text); }
.steps-photo .wrap { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr); gap: clamp(32px, 5vw, 72px); align-items: center; }
.steps-photo .ph { aspect-ratio: 4 / 5; }
.steps-photo .list { display: grid; gap: 22px; margin: 0; padding: 0; list-style: none; }
.steps-photo li { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 18px; }
.steps-photo .num { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; border: 1px solid var(--line-strong); font-weight: 700; }

/* Offers: one featured beside smaller ones; a sideways row; service cards; a menu with a photo per group. */
.offer-featured .layout { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 24px; }
.offer-featured .main { display: grid; gap: 14px; align-content: start; text-decoration: none; }
.offer-featured .main .ph { aspect-ratio: 4 / 3; }
.offer-featured .main .top, .offer-track .top { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; flex-wrap: wrap; }
.offer-featured .side { display: grid; gap: 16px; align-content: start; }
.offer-featured .mini { display: grid; grid-template-columns: 120px minmax(0, 1fr); gap: 16px; align-items: center; text-decoration: none; }
.offer-featured .mini .ph { aspect-ratio: 1; }
.offer-featured .mini p { margin: 4px 0; color: var(--muted); font-size: 15px; }
/* A frame too small for its note keeps it for the agent (data-photo) and shows none. */
.offer-featured .mini .ph-note, .person .ph-note { display: none; }
.offer-track .track { display: grid; grid-auto-flow: column; grid-auto-columns: clamp(240px, 26vw, 320px); gap: 18px; overflow-x: auto; padding: 4px max(20px, calc((100vw - 1200px) / 2)) 18px; scroll-snap-type: x mandatory; scrollbar-width: thin; }
.offer-track .offer { scroll-snap-align: start; }
.services-cards .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 18px; }
.services-cards .card { display: grid; gap: 12px; align-content: start; }
.services-cards .mono { color: var(--accent-text); }
.menu-photos .groups { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: clamp(28px, 4vw, 56px); }
.menu-photos .group { display: grid; gap: 14px; align-content: start; }
.menu-photos .group .ph { aspect-ratio: 16 / 9; }

/* Gallery: columns of mixed shapes; a moving band; a photo beside its story and figures; before and after. */
.gallery-masonry .cols { columns: 3 240px; column-gap: 14px; }
.gallery-masonry .ph { margin-bottom: 14px; break-inside: avoid; aspect-ratio: 4 / 5; }
.gallery-masonry .ph:nth-child(3n + 2) { aspect-ratio: 1; }
.gallery-masonry .ph:nth-child(3n) { aspect-ratio: 3 / 4; }
.gallery-band .shot { width: clamp(220px, 24vw, 320px); margin-right: 14px; aspect-ratio: 4 / 5; }
/* A photo in the moving strip is a frame, not a line of words: the strip's padding and dot left a gap beside each. */
.gallery-band .shot.k-marquee-item { display: block; flex: none; padding: 0; }
.gallery-band .shot::after { content: none; }
.showcase-split .wrap { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 0.8fr); gap: clamp(32px, 5vw, 72px); align-items: center; }
.showcase-split .ph { aspect-ratio: 4 / 3; }
.mini-stats { display: grid; gap: 16px; margin: 24px 0 0; }
.mini-stats div { display: flex; justify-content: space-between; gap: 16px; padding-bottom: 12px; border-bottom: 1px solid var(--line); }
.mini-stats dt { color: var(--muted); }
.mini-stats dd { margin: 0; font-weight: 700; }
.before-after .pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.before-after figure { display: grid; gap: 10px; margin: 0; }
.before-after .ph { aspect-ratio: 4 / 3; }

/* Team: round portraits; one person featured. */
.team-circles .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 28px; justify-items: center; }
.person { display: grid; gap: 12px; justify-items: center; margin: 0; text-align: center; }
.person .ph { width: 150px; aspect-ratio: 1; border-radius: 50%; }
.person figcaption { display: grid; gap: 2px; }
.team-feature .wrap { display: grid; grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr); gap: clamp(32px, 5vw, 72px); align-items: center; }
.team-feature .ph { aspect-ratio: 4 / 5; }
.team-feature .text { display: grid; gap: 16px; }

/* Quotes: beside a photo; a wall of short ones under the rating. */
.quote-photo .wrap { display: grid; grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr); gap: clamp(32px, 5vw, 72px); align-items: center; }
.quote-photo .ph { aspect-ratio: 1; }
.quote-photo blockquote { display: grid; gap: 18px; margin: 0; }
.quote-photo blockquote p { margin: 0; font-family: var(--font-display), serif; font-size: clamp(24px, 2.8vw, 38px); font-weight: var(--display-weight); line-height: 1.2; text-wrap: balance; }
.quote-photo footer { color: var(--muted); }
.quote-wall .summary { display: flex; align-items: center; justify-content: center; gap: 18px; margin-bottom: 36px; }
.quote-wall .score { font-family: var(--font-display), sans-serif; font-size: 64px; font-weight: var(--display-weight); line-height: 1; }
.quote-wall .summary p { margin: 4px 0 0; }
.quote-wall .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }
.quote-wall .card { display: grid; gap: 16px; align-content: space-between; margin: 0; }
.quote-wall blockquote { margin: 0; }
.quote-wall figcaption { display: flex; align-items: center; gap: 12px; font-size: 14px; }

/* Pricing: plans side by side as a table; one plan on its own. */
.ptable { display: grid; border: 1px solid var(--line); border-radius: var(--radius); overflow: hidden; }
.prow { display: grid; grid-template-columns: minmax(0, 1.4fr) repeat(auto-fit, minmax(0, 1fr)); align-items: center; gap: 12px; padding: 14px 22px; border-top: 1px solid var(--line); }
.prow.head { border-top: 0; background: var(--surface-2); align-items: end; }
.prow.head span { display: grid; gap: 4px; }
.prow span:not(:first-child) { text-align: center; justify-items: center; }
.prow .price { font-family: var(--font-display), sans-serif; font-size: 24px; font-weight: var(--display-weight); }
.prow .yes { color: var(--accent-text); font-weight: 700; }
.prow .no { color: var(--muted); }
.prow.foot { background: var(--surface); }
.plan-card { display: grid; gap: 14px; max-width: 520px; margin-inline: auto; padding: clamp(28px, 3vw, 44px); border: 1px solid var(--line-strong); border-radius: var(--radius); background: var(--bg); text-align: center; justify-items: center; }
.plan-card .price { margin: 0; font-family: var(--font-display), sans-serif; font-size: clamp(48px, 6vw, 72px); font-weight: var(--display-weight); line-height: 1; }
.plan-card .price small { margin-left: 6px; font-family: var(--font-body), sans-serif; font-size: 16px; color: var(--muted); }
.plan-card ul { display: grid; gap: 10px; margin: 8px 0 12px; padding: 0; list-style: none; }
.plan-card li::before { content: '✓  '; color: var(--accent-text); font-weight: 700; }

/* Questions in two open columns. */
.faq-columns .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 28px 48px; }
.qa { padding-top: 18px; border-top: 1px solid var(--line); }

/* Calls to action: over a photo; with a booking form; in a card. */
.cta-photo { position: relative; display: grid; align-items: end; min-height: min(80svh, 680px); padding: clamp(10px, 1vw, 14px); }
.cta-photo .ph { position: absolute; inset: clamp(10px, 1vw, 14px); }
.cta-photo .ph::after { content: ''; position: absolute; inset: 0; z-index: 1; background: linear-gradient(to bottom, rgb(0 0 0 / 0.1), rgb(0 0 0 / 0.72)); }
.cta-photo .wrap { position: relative; z-index: 2; display: grid; gap: 22px; justify-items: start; padding-block: clamp(40px, 6vw, 80px); color: #fff; --line-strong: rgb(255 255 255 / 0.45); --muted: rgb(255 255 255 / 0.8); }
.cta-photo .display { max-width: 14ch; }
.cta-booking .wrap { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: clamp(28px, 5vw, 64px); align-items: center; }
.cta-booking form { display: grid; gap: 14px; }
.cta-booking .fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.cta-card .box { display: grid; gap: 18px; justify-items: center; max-width: 760px; margin-inline: auto; padding: clamp(32px, 4vw, 56px); border-radius: var(--radius); background: var(--surface); border: 1px solid var(--line); text-align: center; }

/* Visit: opening hours beside a photo; a map with the facts; ways to get in touch. */
.visit-hours .wrap { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: clamp(32px, 5vw, 72px); align-items: stretch; }
.visit-hours .ph { min-height: 360px; }
.hours { width: 100%; margin: 24px 0; border-collapse: collapse; }
.hours th, .hours td { padding: 12px 0; border-bottom: 1px solid var(--line); text-align: left; font-weight: 500; }
.hours td { text-align: right; color: var(--muted); }
.visit-map .map { aspect-ratio: 21 / 8; }
.visit-map .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-top: 20px; }
.visit-map .card { display: grid; gap: 6px; align-content: start; }
.visit-map .k { margin: 6px 0 0; color: var(--muted); font-size: 13px; text-transform: uppercase; letter-spacing: 0.1em; }
.visit-map .v { margin: 0; font-weight: 600; }
.contact-cards .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }
.contact-cards .card { display: grid; gap: 10px; justify-items: start; }

/* Story: the owner's words beside a photo; years on a line. */
.story-split .wrap { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr); gap: clamp(32px, 5vw, 72px); align-items: center; }
.story-split .text { display: grid; gap: 18px; }
.story-split .ph { aspect-ratio: 4 / 5; }
.sign { margin: 0; font-family: var(--font-display), serif; font-style: italic; font-size: 26px; color: var(--accent-text); }
.years { display: grid; gap: 0; max-width: 820px; margin: 0 auto; padding: 0; list-style: none; }
.years li { display: grid; grid-template-columns: 160px minmax(0, 1fr); gap: 24px; padding: 24px 0; border-top: 1px solid var(--line); }
.year { font-family: var(--font-display), sans-serif; font-size: 22px; font-weight: var(--display-weight); color: var(--accent-text); }

/* News and dates. */
.news-cards .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; }
.post { display: grid; gap: 10px; align-content: start; }
.post .ph { aspect-ratio: 16 / 10; }
.post .mono { color: var(--muted); }
.events-list .list { display: grid; margin: 0; padding: 0; list-style: none; }
.events-list li { display: grid; grid-template-columns: 180px minmax(0, 1fr) auto; align-items: center; gap: 24px; padding: 22px 0; border-top: 1px solid var(--line); }
.when { font-family: var(--font-mono), ui-monospace, monospace; font-size: 14px; color: var(--accent-text); }

/* Footers: a last call above the columns; one line. */
.footer-cta .call { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 24px; padding-bottom: 40px; margin-bottom: 40px; border-bottom: 1px solid var(--line); }
.footer-cta .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 28px; }
.footer-cta h4 { margin: 0 0 14px; font-size: 13px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
.footer-cta .grid a { display: block; padding: 4px 0; color: var(--muted); text-decoration: none; }
.footer-minimal .wrap { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px 28px; }
.footer-minimal nav { display: flex; flex-wrap: wrap; gap: 8px 22px; }
.footer-minimal nav a { color: var(--muted); text-decoration: none; }
.footer-minimal .k-site-brand { font-weight: 700; text-decoration: none; }

/* The signature: touches of this site's own on top of its direction, switched on by the attributes on <body>. */
[data-frame="arch"] :is(.hero-split, .hero-card, .features-rows, .visit, .offer, .member, .features-split, .steps-photo, .team-feature, .story-split, .hero-booking, .visit-hours) .ph { border-radius: 50% 50% var(--radius) var(--radius) / 30% 30% var(--radius) var(--radius); }
[data-frame="arch"] .strip-photos .ph { border-radius: 999px 999px var(--radius) var(--radius); }
[data-frame="offset"] :is(.hero-split, .hero-card, .hero-editorial, .features-rows, .visit, .showcase-band) .ph { box-shadow: clamp(8px, 1vw, 14px) clamp(8px, 1vw, 14px) 0 var(--accent); }
[data-frame="inset"] .ph::before { content: ''; position: absolute; inset: clamp(8px, 1vw, 12px); z-index: 2; border: 1px solid rgb(255 255 255 / 0.55); border-radius: max(0px, calc(var(--radius) - 8px)); pointer-events: none; }
[data-words="mark"] :is(.h1, .h2, .display) em { font-style: normal; color: inherit; padding-inline: 0.04em; margin-inline: -0.02em; background: linear-gradient(transparent 56%, color-mix(in srgb, var(--accent) 48%, transparent) 56% 90%, transparent 90%); -webkit-box-decoration-break: clone; box-decoration-break: clone; }
[data-words="underline"] :is(.h1, .h2, .display) em { font-style: normal; color: inherit; text-decoration: underline; text-decoration-color: var(--accent); text-decoration-thickness: 0.06em; text-underline-offset: 0.1em; }
[data-label="rule"] .eyebrow, [data-label="dot"] .eyebrow { display: inline-flex; align-items: center; gap: 12px; width: fit-content; }
[data-label="rule"] .eyebrow::before { content: ''; width: 28px; height: 1px; background: currentColor; }
[data-label="dot"] .eyebrow::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--accent); }
[data-label="pill"] .eyebrow { width: fit-content; padding: 7px 13px; border-radius: 999px; background: color-mix(in srgb, var(--accent) 18%, transparent); letter-spacing: 0.1em; }
/* From the portfolio study: section labels numbered in order ("01 / Menu"), and hairlines between sections instead of boxes. */
[data-label="number"] { counter-reset: label; }
[data-label="number"] .s-head .eyebrow::before { counter-increment: label; content: counter(label, decimal-leading-zero) " / "; font-family: var(--font-mono); color: var(--muted); }
[data-texture="lines"] section + section { border-top: 1px solid var(--line); }
[data-texture="grain"]::after { content: ''; position: fixed; inset: 0; z-index: 90; pointer-events: none; opacity: 0.06; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E"); }
[data-texture="dots"] :is(.hero-split, .hero-center, .hero-mock, .hero-card, .hero-editorial) { position: relative; isolation: isolate; }
[data-texture="dots"] :is(.hero-split, .hero-center, .hero-mock, .hero-card, .hero-editorial)::before { content: ''; position: absolute; inset: 0; z-index: -1; pointer-events: none; background-image: radial-gradient(color-mix(in srgb, var(--ink) 16%, transparent) 1px, transparent 1.5px); background-size: 22px 22px; -webkit-mask-image: linear-gradient(to bottom, #000 35%, transparent); mask-image: linear-gradient(to bottom, #000 35%, transparent); }
[data-button="circle"] .btn-primary i { display: inline-grid; place-items: center; width: 28px; height: 28px; margin: -6px -12px -6px 2px; border-radius: 50%; background: var(--on-accent); color: var(--accent); font-size: 14px; }

/* Narrower screens. */
@media (max-width: 900px) {
  .hero-collage .wrap, .hero-booking .wrap, .hero-showcase .wrap, .features-split .wrap, .steps-photo .wrap, .offer-featured .layout, .showcase-split .wrap, .team-feature .wrap, .quote-photo .wrap, .cta-booking .wrap, .visit-hours .wrap, .story-split .wrap { grid-template-columns: minmax(0, 1fr); }
  .proof-points .points, .features-cards-photo .grid, .features-highlight .grid, .quote-wall .grid, .news-cards .grid, .contact-cards .grid, .steps-cards .grid, .ticket { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .strip-photos { grid-template-columns: 1fr 1fr; }
  .strip-photos .ph:first-child { grid-column: 1 / -1; }
  .info-strip .cells { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .info-strip .btn { grid-column: 1 / -1; justify-self: start; }
  .team-grid .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .hero-split .wrap, .hero-card .wrap, .hero-editorial .below, .features-rows .row, .cta-split .wrap, .visit .wrap, .contact-form .wrap, .faq-split .wrap, .footer-newsletter .grid, .s-head.split { grid-template-columns: minmax(0, 1fr); }
  .features-rows .row:nth-child(even) .ph { order: 0; }
  .features-grid .grid, .quote-cards .grid, .pricing-tiers .grid, .offer-cards .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .features-bento .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .features-bento .cell:nth-child(n) { grid-column: span 1; grid-row: auto; }
  .features-bento .cell:nth-child(1) { grid-column: span 2; }
  .steps-line ol { grid-template-columns: repeat(2, minmax(0, 1fr)); row-gap: 32px; }
  .footer-columns .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .info-card { left: 16px; }
  .mock-body { grid-template-columns: minmax(0, 1fr); }
  .mock-side { display: none; }
  .gallery-grid .ph:nth-child(n) { grid-column: span 6; aspect-ratio: 1; }
  .gallery-grid .ph:nth-child(1) { grid-column: span 12; aspect-ratio: 16 / 10; }
}
@media (max-width: 600px) {
  body { font-size: 16px; }
  .proof-points .points, .features-cards-photo .grid, .features-highlight .grid, .quote-wall .grid, .news-cards .grid, .contact-cards .grid, .steps-cards .grid, .checks, .faq-columns .grid, .before-after .pair, .menu-photos .groups, .cta-booking .fields, .ticket { grid-template-columns: minmax(0, 1fr); }
  .events-list li, .years li { grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .crow { grid-template-columns: minmax(0, 1.2fr) 64px 64px; padding: 14px; }
  .prow { gap: 6px; padding: 12px 10px; font-size: 14px; }
  .prow .price { font-size: 17px; }
  .prow .btn { padding: 10px 12px; min-height: 40px; font-size: 13px; }
  .collage .c { margin-left: 0; }
  .offer-featured .mini { grid-template-columns: 90px minmax(0, 1fr); }
  .hero-stack .row { display: grid; }
  .info-strip .cells { grid-template-columns: minmax(0, 1fr); }
  .offer .ph { aspect-ratio: 4 / 3; }
  .strip { font-size: 13px; }
  .features-grid .grid, .quote-cards .grid, .pricing-tiers .grid, .pricing-simple .grid, .offer-cards .grid, .menu-list .cols, .proof-stats .grid, .steps-line ol, .footer-columns .grid { grid-template-columns: minmax(0, 1fr); }
  .stat + .stat { padding-left: 0; border-left: 0; }
  .stat { padding-right: 0; border-bottom: 1px solid var(--line); padding-bottom: 20px; }
  .features-bento .grid { grid-template-columns: minmax(0, 1fr); }
  .features-bento .cell:nth-child(1) { grid-column: span 1; }
  .features-index .row { grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .services-list .item { grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .cta-band .box { grid-template-columns: minmax(0, 1fr); }
  .fact { grid-template-columns: minmax(0, 1fr); gap: 4px; }
  .mock-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .mock-tile:nth-child(3) { display: none; }
  .signup { flex-direction: column; border-radius: var(--radius); }
  .signup .btn { width: 100%; }
  .info-card { position: relative; left: 0; bottom: 0; width: 100%; margin-top: -48px; }
  .hero-bleed { min-height: 640px; }
  .gallery-grid .ph:nth-child(n) { grid-column: span 12; }
}
@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto; }
  .btn, .offer .ph, .features-index .row, .faq summary::after { transition: none; }
}
`;
