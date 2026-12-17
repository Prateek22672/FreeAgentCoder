// Builds docs/research/design_references/index.html: every reference picture beside what was extracted from it (palette,
// fonts, type scale, shape, layout, parts, charts, what to keep and avoid). Usage: node docs/research/design_references/build-gallery.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
// Every batch, in the order they were collected (the same list as to-themes.mjs).
const sources = ['references-2026-11-30.json', 'references-2026-12-12.json', 'references-landings-2026-12-14.json', 'references-2026-12-15.json'];
const refs = sources.flatMap((source) => JSON.parse(readFileSync(join(here, source), 'utf8')));
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// The Fontshare families, from the font library the generator uses (the rest are Google Fonts).
const library = readFileSync(join(here, '..', '..', '..', 'packages', 'core', 'src', 'design', 'fontLibrary.ts'), 'utf8');
const FONTSHARE = new Set([...library.matchAll(/^\s*\["([^"]+)", 'fontshare'/gm)].map((m) => m[1]));
const fonts = new Set(refs.flatMap((r) => [r.fonts?.heading, r.fonts?.body, r.fonts?.numbers]).filter(Boolean));
const google = [...fonts].filter((f) => !FONTSHARE.has(f));
const share = [...fonts].filter((f) => FONTSHARE.has(f));
const googleLink = google.length ? `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${google.map((f) => `family=${encodeURIComponent(f).replace(/%20/g, '+')}:wght@400;500;600;700`).join('&')}&display=swap">` : '';
const shareLink = share.length ? `<link rel="stylesheet" href="https://api.fontshare.com/v2/css?${share.map((f) => `f[]=${f.toLowerCase().replace(/ /g, '-')}@400,500,600,700`).join('&')}&display=swap">` : '';

const ROLES = ['page', 'surface', 'surface2', 'line', 'ink', 'muted', 'accent', 'onAccent', 'detail', 'sidebar', 'positive', 'negative', 'warning'];
const swatch = (role, hex, estimated) =>
    hex ? `<div class="sw"><i style="background:${esc(hex)}"></i><b>${esc(role)}${estimated ? '<em title="estimated, too small to measure">~</em>' : ''}</b><code>${esc(hex)}</code></div>` : '';

const card = (r, i) => {
    const p = r.palette || {};
    const est = new Set(r.estimated || []);
    const type = Object.entries(r.type || {}).filter(([, v]) => v);
    const list = (items) => (items || []).map((x) => `<li>${esc(x)}</li>`).join('');
    return `<article class="ref" id="${esc(r.id)}" data-kind="${esc(r.kind)}" data-family="${esc(r.family)}">
  <header><span class="n">${String(i + 1).padStart(2, '0')}</span><div><h2>${esc(r.name)}</h2><p><span class="tag">${esc(r.kind)}</span><span class="tag">${esc(r.family)}</span><span class="tag">${esc(r.mode)}</span><code>${esc(r.id)}</code></p></div></header>
  <div class="cols">
    <figure><a href="${esc(r.file)}" target="_blank"><img src="${esc(r.file)}" alt="${esc(r.name)}" loading="lazy"></a><figcaption>${esc(r.file)}</figcaption></figure>
    <div class="spec">
      <p class="fits"><b>Fits:</b> ${esc(r.fits)}</p>
      ${r.label ? `<p class="fits"><b>Picked for:</b> ${esc(r.label.domains.join(', '))} · <b>feels:</b> ${esc(r.label.moods.join(', '))}</p>` : ''}
      <div class="pal">${ROLES.map((role) => swatch(role, p[role], est.has(role))).join('')}</div>
      ${(p.chart || []).length ? `<div class="chart"><b>Chart series</b>${p.chart.map((c) => `<i style="background:${esc(c)}" title="${esc(c)}"></i>`).join('')}<code>${p.chart.map(esc).join(' ')}</code></div>` : ''}
      <div class="fonts">
        <div style="font-family:'${esc(r.fonts?.heading)}'"><small>Heading</small><span>${esc(r.fonts?.heading)}</span></div>
        <div style="font-family:'${esc(r.fonts?.body)}'"><small>Body</small><span>${esc(r.fonts?.body)}</span></div>
        <div style="font-family:'${esc(r.fonts?.numbers)}';font-variant-numeric:tabular-nums"><small>Numbers</small><span>${esc(r.fonts?.numbers)} 12,485.00</span></div>
      </div>
      <p class="why">${esc(r.fonts?.why)}</p>
      <table class="type">${type.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>
      <p class="shape"><b>Corners</b> card ${esc(r.radius?.card)}px · control ${esc(r.radius?.control)}px · chip ${esc(r.radius?.chip)}${typeof r.radius?.chip === 'number' ? 'px' : ''} &nbsp; <b>Spacing</b> gap ${esc(r.spacing?.gap)}px · padding ${esc(r.spacing?.cardPadding)}px · ${esc(r.spacing?.density)} &nbsp; <b>Shadow</b> <code>${esc(r.shadow)}</code></p>
    </div>
  </div>
  <div class="text">
    <p><b>Layout.</b> ${esc(r.layout)}</p>
    <p class="sig"><b>Signature.</b> ${esc(r.signature)}</p>
    <details open><summary>Parts</summary><ul>${list(r.parts)}</ul></details>
    ${(r.charts || []).length ? `<details><summary>Charts</summary><ul>${list(r.charts)}</ul></details>` : ''}
    <details><summary>Avoid</summary><ul>${list(r.avoid)}</ul></details>
    ${r.solidNote ? `<p class="solid"><b>Solid colours only:</b> ${esc(r.solidNote)}</p>` : ''}
  </div>
</article>`;
};

const families = [...new Set(refs.map((r) => r.family))].sort();
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Design references</title>
${googleLink}
${shareLink}
<style>
  :root { --page: #f5f5f3; --card: #fff; --ink: #18181b; --muted: #6b6b73; --line: #e6e6e2; --accent: #1f5bff; }
  @media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --page: #101012; --card: #18181b; --ink: #f2f2f3; --muted: #9a9aa3; --line: #2a2a2e; } }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--page); color: var(--ink); font: 14px/1.55 system-ui, sans-serif; }
  .top { position: sticky; top: 0; z-index: 10; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 14px 24px; background: var(--page); border-bottom: 1px solid var(--line); }
  .top h1 { margin: 0 16px 0 0; font-size: 17px; }
  .top button { padding: 6px 12px; border: 1px solid var(--line); border-radius: 999px; background: var(--card); color: var(--ink); font: inherit; font-size: 12.5px; cursor: pointer; }
  .top button.on { background: var(--ink); color: var(--page); border-color: var(--ink); }
  main { max-width: 1400px; margin: 0 auto; padding: 24px; display: grid; gap: 22px; }
  .intro { color: var(--muted); max-width: 900px; margin: 0; }
  .ref { background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 20px; }
  .ref header { display: flex; gap: 14px; align-items: flex-start; margin-bottom: 14px; }
  .ref .n { font: 600 13px ui-monospace, monospace; color: var(--muted); padding-top: 4px; }
  .ref h2 { margin: 0; font-size: 18px; }
  .ref header p { margin: 4px 0 0; display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
  .tag { padding: 2px 8px; border-radius: 999px; background: var(--page); border: 1px solid var(--line); font-size: 11.5px; color: var(--muted); }
  code { font: 12px ui-monospace, monospace; color: var(--muted); }
  .cols { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 20px; }
  @media (max-width: 900px) { .cols { grid-template-columns: 1fr; } }
  figure { margin: 0; }
  figure img { width: 100%; border-radius: 10px; border: 1px solid var(--line); display: block; }
  figcaption { margin-top: 6px; font: 11.5px ui-monospace, monospace; color: var(--muted); word-break: break-all; }
  .fits { margin: 0 0 10px; }
  .pal { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 6px; }
  .sw { display: grid; grid-template-columns: 26px 1fr; grid-template-rows: auto auto; column-gap: 8px; align-items: center; padding: 6px; border: 1px solid var(--line); border-radius: 9px; }
  .sw i { grid-row: span 2; width: 26px; height: 26px; border-radius: 7px; border: 1px solid rgb(127 127 127 / .35); }
  .sw b { font-size: 11.5px; } .sw em { color: #d97706; font-style: normal; margin-left: 2px; }
  .chart { display: flex; align-items: center; gap: 6px; margin: 10px 0; flex-wrap: wrap; } .chart b { font-size: 12px; margin-right: 4px; }
  .chart i { width: 22px; height: 22px; border-radius: 6px; display: inline-block; }
  .fonts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin-top: 10px; }
  .fonts div { border: 1px solid var(--line); border-radius: 9px; padding: 8px; } .fonts small { display: block; font: 11px system-ui; color: var(--muted); } .fonts span { font-size: 17px; }
  .why { color: var(--muted); font-size: 12.5px; margin: 6px 0; }
  .type { width: 100%; border-collapse: collapse; font-size: 12.5px; } .type th { text-align: left; width: 110px; color: var(--muted); font-weight: 500; padding: 3px 0; vertical-align: top; } .type td { padding: 3px 0; }
  .shape { font-size: 12.5px; margin: 8px 0 0; }
  .text { margin-top: 14px; border-top: 1px solid var(--line); padding-top: 12px; }
  .text p { margin: 0 0 8px; } .sig { color: var(--accent); }
  details { margin: 6px 0; } summary { cursor: pointer; font-weight: 600; } details ul { margin: 6px 0 0; padding-left: 20px; } details li { margin: 3px 0; }
  .solid { color: #b45309; font-size: 13px; }
</style>
</head>
<body>
<div class="top"><h1>Design references, ${refs.length} (30 Nov to 15 Dec 2026)</h1>
  <button class="on" data-f="all">All</button><button data-f="kind:dashboard">Dashboards</button><button data-f="kind:landing">Landing pages</button>
  ${families.map((f) => `<button data-f="family:${esc(f)}">${esc(f)}</button>`).join('')}
</div>
<main>
<p class="intro">Each picture the owner chose, beside what was extracted from it: colours measured from the picture's pixels (marked ~ where a colour was too small to measure), fonts matched to free Google Fonts or Fontshare families, a type scale at 1440 px wide, corners, spacing, the layout, the parts, the charts, what makes it recognisable and what would break it. The same data is in the references-*.json files here and in packages/core/src/design/referenceThemes.ts, which the app generator builds from.</p>
${refs.map(card).join('\n')}
</main>
<script>
  for (const b of document.querySelectorAll('.top button')) b.addEventListener('click', () => {
    document.querySelectorAll('.top button').forEach((x) => x.classList.toggle('on', x === b));
    const [k, v] = b.dataset.f.split(':');
    for (const r of document.querySelectorAll('.ref')) r.hidden = k !== 'all' && r.dataset[k] !== v;
  });
</script>
</body>
</html>`;
writeFileSync(join(here, 'index.html'), html);
console.log(`index.html: ${refs.length} references`);
