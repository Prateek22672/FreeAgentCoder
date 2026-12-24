/**
 * The starter for a page people use rather than read (usedNotRead): a calculator, converter or estimator, a weather
 * page, a menu ordered from at the table. On 17 Dec these got only a placeholder nav and hero, and the model wrote
 * 390 lines of HTML and 730 of CSS by hand for an EMI page: boxes in boxes, pale labels, an edge-to-edge black button,
 * a page that scrolled itself on open. Here the layout, the parts and their states come finished and tested; the model
 * changes the fields, the sums or the dishes, in js/app.js and index.html, and the look through the tokens.
 */
import { usedAtTheTable, usedNotRead } from './sections';
import { lookFor, type Look } from './starters';

export type ToolKind = 'calculator' | 'weather' | 'menu';

/** The looks made for tools (TOOL_DIRECTIONS in index.ts). */
const TOOL_LOOKS = ['editorial-light', 'warm-catalog', 'mono-app'];

/** Which tool page a request is, or undefined for any other page. */
export function toolKind(text: string): ToolKind | undefined {
  if (!usedNotRead(text)) return undefined;
  if (usedAtTheTable(text)) return 'menu';
  if (/\b(?:weather|forecast)\b/i.test(text)) return 'weather';
  return 'calculator';
}

function hash(text: string): number {
  let h = 0;
  for (const ch of text.trim().toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

/** The direction a tool page wears: the one asked for when it is a tool look, else one of them by its name. */
export function toolDirection(name: string, asked?: string): string {
  return asked && TOOL_LOOKS.includes(asked) ? asked : TOOL_LOOKS[hash(name) % TOOL_LOOKS.length]!;
}

/** The currency the request names; rupees when it names none (most people asking are in India). */
export function toolCurrency(text: string): string {
  if (/\$|\b(?:usd|dollars?)\b/i.test(text)) return 'USD';
  if (/£|\b(?:gbp|pounds? sterling)\b/i.test(text)) return 'GBP';
  if (/€|\b(?:eur|euros?)\b/i.test(text)) return 'EUR';
  return 'INR';
}

/** A place the request names ("weather in Manali"), to open on; else a large city everyone can check against. */
export function toolPlace(text: string): string {
  const named = /\b(?:in|for|at|of|near|around)\s+((?:[A-Z][\p{L}'-]+)(?:\s+[A-Z][\p{L}'-]+){0,2})/u.exec(text)?.[1];
  const skip = /^(?:Open|Meteo|Open-Meteo|English|Celsius|Fahrenheit|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|The|My|A)\b/;
  return named && !skip.test(named) ? named : 'New Delhi';
}

const esc = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const jsString = (text: string) => JSON.stringify(text);

function head(look: Look, name: string, description: string): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="${look.theme}" />
    <title>${esc(name)}</title>
    <meta name="description" content="${esc(description)}" />
    <link rel="icon" type="image/svg+xml" href="favicon.svg" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link rel="stylesheet" href="${esc(look.fonts)}" />${look.fontsMore ? `\n    <link rel="stylesheet" href="${esc(look.fontsMore)}" />` : ''}
    <link rel="stylesheet" href="css/style.css" />
    <link rel="stylesheet" href="css/tool.css" />
    <script src="js/tool.js" defer></script>
    <script src="js/app.js" defer></script>
  </head>`;
}

// ------------------------------------------------------------------- the parts

/** The parts every tool page uses. Read-only: a page restyles through the tokens in style.css. */
export const TOOL_CSS = `/* The tool kit: the layout and parts of a page people use. It reads the tokens in style.css (colours, fonts,
   radius); restyle there, or below them, never here. Nothing here moves or scrolls the page by itself. */
*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 400 16px/1.55 var(--font-body), system-ui, sans-serif; -webkit-font-smoothing: antialiased; overflow-x: clip; }
img, svg { display: block; max-width: 100%; }
button, input, select, textarea { font: inherit; color: inherit; }
button { cursor: pointer; }
[hidden] { display: none !important; }
:focus-visible { outline: 2px solid var(--accent-text); outline-offset: 2px; }

/* The page */
.t-page { width: 100%; max-width: 1120px; margin: 0 auto; padding: clamp(20px, 4vw, 48px) clamp(16px, 4vw, 32px) 72px; }
.t-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 12px 24px; margin-bottom: clamp(20px, 3vw, 32px); }
.t-title { margin: 0; font-family: var(--font-display); font-weight: min(var(--display-weight), 600); letter-spacing: var(--display-tracking); font-size: clamp(28px, 4vw, 40px); line-height: 1.1; }
.t-lead { margin: 8px 0 0; max-width: 62ch; color: var(--muted); font-size: 16px; }
.t-grid { display: grid; gap: clamp(16px, 2.4vw, 24px); grid-template-columns: minmax(0, 1fr); }
@media (min-width: 880px) {
  .t-grid { grid-template-columns: minmax(0, 5fr) minmax(0, 4fr); align-items: start; }
  .t-grid > .t-sticky { position: sticky; top: 24px; }
}

/* A panel: one level, never a box inside a box */
.t-panel { min-width: 0; padding: clamp(18px, 2.6vw, 28px); background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); }
.t-panel-title { margin: 0 0 16px; color: var(--muted); font-size: 14px; font-weight: 500; }

/* Fields */
.t-fields { display: grid; gap: 20px; }
.t-field { display: grid; gap: 8px; min-width: 0; }
.t-label { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 4px 12px; color: var(--ink); font-size: 15px; font-weight: 500; }
.t-hint { color: var(--muted); font-size: 13px; font-weight: 400; }
.t-input { display: flex; align-items: center; min-height: 48px; padding: 0 14px; background: var(--bg); border: 1px solid var(--line-strong); border-radius: var(--radius-sm); transition: border-color 0.15s, box-shadow 0.15s; }
.t-input:focus-within { border-color: var(--accent-text); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent-text) 18%, transparent); }
.t-input input, .t-input select { flex: 1; width: 100%; min-width: 0; height: 46px; padding: 0; border: 0; background: transparent; outline: none; font-size: 17px; font-variant-numeric: tabular-nums; }
.t-affix { flex: none; color: var(--muted); font-size: 15px; white-space: nowrap; }
.t-affix:first-child { margin-right: 8px; }
.t-affix:last-child { margin-left: 8px; }
.t-range { width: 100%; height: 22px; margin: 0; accent-color: var(--accent-text); }
.t-seg { display: inline-flex; flex-wrap: wrap; gap: 3px; padding: 3px; background: var(--surface-2); border-radius: calc(var(--radius-sm) + 3px); }
.t-seg button { min-height: 36px; padding: 0 14px; border: 0; border-radius: var(--radius-sm); background: transparent; color: var(--muted); font-size: 14px; font-weight: 500; }
.t-seg button[aria-pressed='true'] { background: var(--bg); color: var(--ink); box-shadow: 0 1px 2px color-mix(in srgb, var(--ink) 14%, transparent); }
.t-pair { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 12px; }
.t-problem { margin: 16px 0 0; padding: 10px 12px; border: 1px solid color-mix(in srgb, #d92d20 35%, var(--line)); border-radius: var(--radius-sm); background: color-mix(in srgb, #d92d20 7%, var(--surface)); color: var(--ink); font-size: 14px; }

/* Results */
.t-figure { display: grid; gap: 6px; }
.t-figure-value { color: var(--ink); font-family: var(--font-display); font-size: clamp(30px, 3.6vw, 36px); font-weight: 600; line-height: 1.05; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.t-figure-label { color: var(--muted); font-size: 14px; }
.t-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(112px, 1fr)); gap: 16px; margin: 20px 0 0; padding: 20px 0 0; border-top: 1px solid var(--line); }
.t-stat { display: grid; gap: 2px; min-width: 0; }
.t-stat dt { color: var(--muted); font-size: 13px; }
.t-stat dd { margin: 0; font-size: 18px; font-weight: 600; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.t-split { display: flex; height: 10px; margin-top: 20px; overflow: hidden; border-radius: 999px; background: var(--surface-2); }
.t-split > i { display: block; height: 100%; background: var(--accent-text); transition: width 0.25s; }
.t-split > i + i { background: color-mix(in srgb, var(--accent-text) 32%, var(--surface-2)); }
.t-legend { display: flex; flex-wrap: wrap; gap: 6px 16px; margin-top: 10px; color: var(--muted); font-size: 13px; }
.t-legend span::before { content: ''; display: inline-block; width: 8px; height: 8px; margin-right: 6px; border-radius: 2px; background: var(--accent-text); }
.t-legend span + span::before { background: color-mix(in srgb, var(--accent-text) 32%, var(--surface-2)); }
.t-saving { margin: 20px 0 0; padding-top: 16px; border-top: 1px solid var(--line); color: var(--ink); font-size: 15px; }
.t-saving strong { color: var(--accent-text); font-weight: 600; font-variant-numeric: tabular-nums; }

/* Buttons: as wide as their words, never the width of the screen */
.t-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; padding: 0 20px; border: 1px solid transparent; border-radius: var(--btn-radius); background: var(--accent); color: var(--on-accent); font-size: 15px; font-weight: 600; text-decoration: none; white-space: nowrap; }
.t-btn:hover { filter: brightness(1.05); }
.t-btn-quiet { border-color: var(--line-strong); background: transparent; color: var(--ink); }
.t-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 20px; }

/* A section under the tool, and its table */
.t-section { margin-top: clamp(28px, 4vw, 48px); }
.t-section-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 6px 16px; margin-bottom: 14px; }
.t-section-title { margin: 0; font-family: var(--font-display); font-size: 20px; font-weight: 600; line-height: 1.25; }
.t-scroll { overflow-x: auto; border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); }
.t-table { width: 100%; border-collapse: collapse; font-size: 14px; font-variant-numeric: tabular-nums; }
.t-table th { padding: 10px 14px; background: var(--surface-2); color: var(--muted); font-size: 13px; font-weight: 500; text-align: left; white-space: nowrap; }
.t-table td { padding: 10px 14px; border-top: 1px solid var(--line); white-space: nowrap; }
.t-table td small { display: block; color: var(--muted); font-size: 12px; }
@media (max-width: 560px) {
  .t-table th, .t-table td { padding: 9px 10px; }
}
.t-nowrap { white-space: nowrap; }
@media (min-width: 880px) {
  .t-grid.t-even { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
}
.t-page.t-narrow { max-width: 760px; }
.t-table .num { text-align: right; }
.t-table tr.on td { background: color-mix(in srgb, var(--accent) 14%, transparent); }
.t-note { max-width: 70ch; margin: 12px 0 0; color: var(--muted); font-size: 13px; }

/* Rows: a forecast, a menu */
.t-list { display: grid; margin: 0; padding: 0; list-style: none; }
.t-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 4px 16px; padding: 14px 0; border-top: 1px solid var(--line); }
.t-row:first-child { border-top: 0; }
.t-row-title { display: flex; align-items: center; gap: 8px; min-width: 0; font-weight: 600; }
.t-row-sub { grid-column: 1; color: var(--muted); font-size: 14px; }
.t-row-end { grid-column: 2; grid-row: 1 / span 2; display: flex; align-items: center; gap: 12px; font-variant-numeric: tabular-nums; }

/* States */
.t-state { display: grid; place-items: center; gap: 8px; min-height: 160px; padding: 24px; color: var(--muted); font-size: 15px; text-align: center; }
.t-skeleton { border-radius: var(--radius-sm); background: linear-gradient(90deg, var(--surface-2), var(--surface), var(--surface-2)); background-size: 200% 100%; animation: t-shine 1.4s linear infinite; }
@keyframes t-shine { to { background-position: -200% 0; } }

/* A row meant to scroll sideways (its class says so, so page checks leave it be) */
.t-hscroll { overscroll-behavior-x: contain; }

/* Weather */
.t-search { display: flex; gap: 10px; flex-wrap: wrap; }
.t-search .t-input { flex: 1 1 220px; }
.t-places { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }
.t-now { display: grid; gap: 18px; }
.t-now-top { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.t-place { margin: 0; font-size: 18px; font-weight: 600; }
.t-temp { font-family: var(--font-display); font-size: clamp(52px, 7vw, 72px); font-weight: 500; line-height: 1; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
.t-icon { width: 56px; height: 56px; flex: none; color: var(--accent-text); }
.t-icon-sm { width: 26px; height: 26px; color: var(--accent-text); }
.t-hours { display: grid; grid-auto-flow: column; grid-auto-columns: 72px; gap: 8px; overflow-x: auto; padding-bottom: 4px; scrollbar-width: thin; }
.t-hour { display: grid; justify-items: center; gap: 6px; padding: 12px 6px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--surface); font-size: 14px; font-variant-numeric: tabular-nums; }
.t-hour b { font-weight: 600; }
.t-hour small { color: var(--muted); font-size: 12px; }
.t-range-bar { position: relative; width: clamp(48px, 9vw, 96px); height: 6px; border-radius: 999px; background: var(--surface-2); }
.t-range-bar > i { position: absolute; top: 0; bottom: 0; border-radius: 999px; background: var(--accent-text); }

/* Menu at the table */
.t-chips { position: sticky; top: 0; z-index: 5; display: flex; gap: 8px; margin: 0 calc(-1 * clamp(16px, 4vw, 32px)) 8px; padding: 10px clamp(16px, 4vw, 32px); overflow-x: auto; background: var(--bg); border-bottom: 1px solid var(--line); scrollbar-width: none; }
.t-chips::-webkit-scrollbar { display: none; }
.t-chip { flex: none; min-height: 38px; padding: 0 16px; border: 1px solid var(--line-strong); border-radius: 999px; background: var(--bg); color: var(--ink); font-size: 14px; font-weight: 500; }
.t-chip[aria-current='true'] { border-color: var(--ink); background: var(--ink); color: var(--bg); }
.t-tag { display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; border-radius: 999px; background: var(--surface-2); font-size: 14px; font-weight: 500; white-space: nowrap; }
.t-menu-section { scroll-margin-top: 72px; padding-top: 12px; }
.t-menu-section h2 { margin: 12px 0 4px; font-family: var(--font-display); font-size: 20px; font-weight: 600; }
.t-veg { display: inline-grid; place-items: center; flex: none; width: 15px; height: 15px; border: 1.5px solid #188038; border-radius: 3px; }
.t-veg::after { content: ''; width: 7px; height: 7px; border-radius: 50%; background: #188038; }
.t-veg.non { border-color: #b3261e; }
.t-veg.non::after { background: #b3261e; }
.t-price { font-weight: 600; font-variant-numeric: tabular-nums; }
.t-add { min-width: 76px; min-height: 36px; padding: 0 16px; border: 1px solid var(--accent-text); border-radius: 999px; background: transparent; color: var(--accent-text); font-size: 14px; font-weight: 600; }
.t-stepper { display: inline-flex; align-items: center; min-width: 76px; border: 1px solid var(--accent-text); border-radius: 999px; overflow: hidden; }
.t-stepper button { width: 34px; height: 34px; border: 0; background: transparent; color: var(--accent-text); font-size: 18px; line-height: 1; }
.t-stepper output { min-width: 18px; text-align: center; font-weight: 600; font-variant-numeric: tabular-nums; }
.t-bar { position: sticky; bottom: 12px; z-index: 6; display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 24px; padding: 10px 10px 10px 18px; border-radius: calc(var(--radius-sm) + 10px); background: var(--ink); color: var(--bg); box-shadow: 0 14px 32px -14px color-mix(in srgb, var(--ink) 60%, transparent); }
.t-bar strong { font-variant-numeric: tabular-nums; }
.t-bar .t-btn { background: var(--bg); color: var(--ink); }
.t-sheet { width: min(520px, 100% - 24px); max-height: min(86vh, 720px); padding: 0; border: 1px solid var(--line); border-radius: calc(var(--radius-sm) + 10px); background: var(--bg); color: var(--ink); }
.t-sheet::backdrop { background: rgb(0 0 0 / 0.45); }
.t-sheet-body { display: grid; gap: 14px; padding: 20px; }
.t-sheet-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.t-sheet-head h2 { margin: 0; font-size: 18px; font-weight: 600; }
.t-total { display: flex; justify-content: space-between; padding-top: 12px; border-top: 1px solid var(--line); font-size: 17px; font-weight: 600; font-variant-numeric: tabular-nums; }
.t-sheet textarea { width: 100%; min-height: 72px; padding: 10px 12px; border: 1px solid var(--line-strong); border-radius: var(--radius-sm); background: var(--bg); resize: vertical; }
@media (max-width: 560px) {
  .t-sheet { width: 100%; max-width: none; margin: auto 0 0; border-radius: calc(var(--radius-sm) + 10px) calc(var(--radius-sm) + 10px) 0 0; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
`;

/** The helpers every tool page uses, as window.Tool. Read-only. */
export const TOOL_JS = `/* The tool kit's helpers, as window.Tool. Read-only: this page's own logic is in js/app.js. Nothing here scrolls
   or focuses anything by itself, so the page opens where it starts. */
(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  /** An element with its class, text, attributes and children: no HTML strings, so data never becomes markup. */
  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key === 'html') node.innerHTML = value; // only for the page's own fixed markup, such as an icon
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? '' : value);
    }
    node.append(...children.flat().filter((child) => child !== undefined && child !== null && child !== false));
    return node;
  }

  const LOCALES = { INR: 'en-IN', USD: 'en-US', GBP: 'en-GB', EUR: 'de-DE' };
  /** 8678.23 -> "₹8,678" (rupees group in lakhs and crores). */
  function money(value, currency = 'INR', digits = 0) {
    if (!Number.isFinite(value)) return '—';
    return new Intl.NumberFormat(LOCALES[currency] || 'en-US', { style: 'currency', currency, maximumFractionDigits: digits, minimumFractionDigits: digits }).format(value);
  }
  /** 2500000 -> "25,00,000" with the currency's grouping; up to two decimals. */
  function number(value, currency = 'INR', digits = 2) {
    if (!Number.isFinite(value)) return '—';
    return new Intl.NumberFormat(LOCALES[currency] || 'en-US', { maximumFractionDigits: digits }).format(value);
  }
  /** What a box holds as a number: "25,00,000" -> 2500000; NaN when it holds none. */
  function readNumber(input) {
    const text = String(input?.value ?? '').replace(/[^0-9.\\-]/g, '');
    return text === '' || text === '-' || text === '.' ? NaN : Number(text);
  }

  /** Each range with data-pair="id" moves with the box of that id, both ways; the box shows its grouping once left. */
  function pairRanges(root = document, currency = 'INR') {
    for (const range of $$('input[type=range][data-pair]', root)) {
      const box = document.getElementById(range.dataset.pair);
      if (!box) continue;
      range.addEventListener('input', () => {
        box.value = number(Number(range.value), currency);
        box.dispatchEvent(new Event('input', { bubbles: true }));
      });
      box.addEventListener('input', () => {
        const value = readNumber(box);
        if (Number.isFinite(value)) range.value = String(value);
      });
      box.addEventListener('blur', () => {
        const value = readNumber(box);
        if (Number.isFinite(value)) box.value = number(value, currency);
      });
    }
  }

  /** Runs fn now and after every change inside root, once a frame at most. */
  function onChange(root, fn) {
    let queued = false;
    const run = () => {
      queued = false;
      fn();
    };
    const later = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(run);
    };
    root.addEventListener('input', later);
    root.addEventListener('change', later);
    root.addEventListener('submit', (event) => event.preventDefault());
    fn();
  }

  /** Buttons in a .t-seg group: one pressed at a time; fn gets the pressed button's data-value. */
  function segmented(group, fn) {
    const buttons = $$('button', group);
    for (const button of buttons) {
      button.type = 'button';
      button.addEventListener('click', () => {
        for (const other of buttons) other.setAttribute('aria-pressed', String(other === button));
        fn(button.dataset.value);
      });
    }
  }

  /** JSON from a URL, given up after timeout ms, with an error that can be shown as it is. */
  async function fetchJson(url, { timeout = 9000 } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error('The service answered with an error (' + response.status + '). Try again in a moment.');
      return await response.json();
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('The service took too long to answer. Check the connection and try again.');
      if (error instanceof TypeError) throw new Error('Could not reach the service. Check the connection and try again.');
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  /** A value kept in this browser under key, or fallback. */
  function remember(key, value) {
    try {
      if (value === undefined) {
        const kept = localStorage.getItem(key);
        return kept === null ? undefined : JSON.parse(kept);
      }
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      return undefined;
    }
    return value;
  }

  window.Tool = { $, $$, el, money, number, readNumber, pairRanges, onChange, segmented, fetchJson, remember };
})();
`;

// ------------------------------------------------------------------- calculator

export interface LoanStart {
  amount: number;
  rate: number;
  years: number;
}

/** The loan a request opens on ("10 lakh rupees at 8.5% for 20 years"); a usual home loan where it names none. */
export function loanStart(text: string, currency: string): LoanStart {
  const start: LoanStart = currency === 'INR' ? { amount: 3_000_000, rate: 8.5, years: 20 } : { amount: 300_000, rate: 6.5, years: 30 };
  const lakh = /(\d+(?:\.\d+)?)\s*(lakhs?|lacs?|crores?|cr)\b/i.exec(text);
  const figure = /(?:₹|rs\.?|inr|\$|£|€)\s*(\d[\d,]*(?:\.\d+)?)\s*(k|m|million|thousand)?\b/i.exec(text);
  if (lakh) start.amount = Number(lakh[1]) * (/^c/i.test(lakh[2]!) ? 10_000_000 : 100_000);
  else if (figure) start.amount = Number(figure[1]!.replace(/,/g, '')) * (/^k|^thousand/i.test(figure[2] ?? '') ? 1_000 : /^m/i.test(figure[2] ?? '') ? 1_000_000 : 1);
  const rate = /(\d{1,2}(?:\.\d+)?)\s*(?:%|per\s*cent|percent)/i.exec(text);
  if (rate && Number(rate[1]) > 0 && Number(rate[1]) <= 30) start.rate = Number(rate[1]);
  const years = /(\d{1,2})\s*(?:years?|yrs?)\b/i.exec(text);
  if (years && Number(years[1]) >= 1 && Number(years[1]) <= 40) start.years = Number(years[1]);
  if (!(start.amount > 0)) start.amount = currency === 'INR' ? 3_000_000 : 300_000;
  return start;
}

/** A lump sum paid early is asked about. */
const PREPAY = /\b(?:pre-?pay(?:s|ing|ment|ments)?|part[\s-]?pay(?:ment)?|lump[\s-]?sum|extra payments?|pay (?:it )?off early)\b/i;

const LOCALE: Record<string, string> = { INR: 'en-IN', USD: 'en-US', GBP: 'en-GB', EUR: 'de-DE' };
const grouped = (value: number, currency: string) => new Intl.NumberFormat(LOCALE[currency] ?? 'en-US', { maximumFractionDigits: 2 }).format(value);

function calculatorHtml(look: Look, name: string, description: string, currency: string, loan: LoanStart, prepay: boolean): string {
  const sign = { INR: '₹', USD: '$', GBP: '£', EUR: '€' }[currency] ?? '';
  const most = Math.max(currency === 'INR' ? 20_000_000 : 2_000_000, loan.amount * 2);
  const least = currency === 'INR' ? 100_000 : 10_000;
  const step = currency === 'INR' ? 50_000 : 5_000;
  return `${head(look, name, description)}
  <body>
    <main class="t-page">
      <header class="t-head">
        <div>
          <h1 class="t-title">${esc(name)}</h1>
          <p class="t-lead">${esc(description)}</p>
        </div>
      </header>

      <!-- SAMPLE fields of a loan EMI calculator: put this page's own fields here, one .t-field each. A slider is
           optional: an input[type=range] with data-pair="<the box's id>" moves with its box. -->
      <div class="t-grid">
        <form class="t-panel" id="inputs" novalidate>
          <h2 class="t-panel-title">Your loan</h2>
          <div class="t-fields">
            <div class="t-field">
              <label class="t-label" for="amount">Loan amount</label>
              <div class="t-input"><span class="t-affix">${sign}</span><input id="amount" name="amount" inputmode="decimal" autocomplete="off" value="${grouped(loan.amount, currency)}" /></div>
              <input class="t-range" type="range" min="${least}" max="${most}" step="${step}" value="${loan.amount}" data-pair="amount" aria-label="Loan amount" />
            </div>
            <div class="t-field">
              <label class="t-label" for="rate">Interest rate <span class="t-hint">a year</span></label>
              <div class="t-input"><input id="rate" name="rate" inputmode="decimal" autocomplete="off" value="${loan.rate}" /><span class="t-affix">%</span></div>
              <input class="t-range" type="range" min="1" max="20" step="0.05" value="${loan.rate}" data-pair="rate" aria-label="Interest rate" />
            </div>
            <div class="t-field">
              <label class="t-label" for="years">Loan term</label>
              <div class="t-input"><input id="years" name="years" inputmode="numeric" autocomplete="off" value="${loan.years}" /><span class="t-affix">years</span></div>
              <input class="t-range" type="range" min="1" max="30" step="1" value="${loan.years}" data-pair="years" aria-label="Loan term" />
            </div>${
              prepay
                ? `
            <div class="t-pair">
              <div class="t-field">
                <label class="t-label" for="lump">Prepayment <span class="t-hint">one lump sum</span></label>
                <div class="t-input"><span class="t-affix">${sign}</span><input id="lump" name="lump" inputmode="decimal" autocomplete="off" value="0" /></div>
              </div>
              <div class="t-field">
                <label class="t-label" for="lump-year">Paid in</label>
                <div class="t-input"><span class="t-affix">Year</span><input id="lump-year" name="lump-year" inputmode="numeric" autocomplete="off" value="5" /></div>
              </div>
            </div>`
                : ''
            }
          </div>
          <p class="t-problem" id="problem" role="alert" hidden>Enter an amount, a rate and a term above zero.</p>
        </form>

        <section class="t-panel t-sticky" aria-live="polite" aria-label="Result">
          <h2 class="t-panel-title">Monthly EMI</h2>
          <div class="t-figure">
            <span class="t-figure-value" id="emi">—</span>
            <span class="t-figure-label" id="emi-note"></span>
          </div>
          <dl class="t-stats">
            <div class="t-stat"><dt>Principal</dt><dd id="principal">—</dd></div>
            <div class="t-stat"><dt>Total interest</dt><dd id="interest">—</dd></div>
            <div class="t-stat"><dt>Total to pay</dt><dd id="total">—</dd></div>
          </dl>
          <div class="t-split" aria-hidden="true"><i id="share-principal"></i><i id="share-interest"></i></div>
          <div class="t-legend" aria-hidden="true"><span>Principal</span><span>Interest</span></div>${prepay ? '\n          <p class="t-saving" id="saving"></p>' : ''}
        </section>
      </div>

      <section class="t-section" aria-labelledby="details-title">
        <div class="t-section-head">
          <h2 class="t-section-title" id="details-title">Year by year</h2>
          <span class="t-hint">What each year's payments go to</span>
        </div>
        <div class="t-scroll">
          <table class="t-table">
            <thead><tr><th>Year</th><th class="num">Principal paid</th><th class="num">Interest paid</th><th class="num">Balance left</th></tr></thead>
            <tbody id="rows"></tbody>
          </table>
        </div>
        <p class="t-note">These figures are estimates for planning. A lender's own figures can differ slightly.</p>
      </section>
    </main>
  </body>
</html>
`;
}

function calculatorJs(currency: string): string {
  return `/* This page's own logic: read the boxes, work it out, show it. SAMPLE: a loan EMI calculator. Replace read(),
   work() and show() with this page's own sums, and the fields in index.html with its own; keep the pattern. */
const { $, el, money, readNumber, pairRanges, onChange } = Tool;
const CURRENCY = ${jsString(currency)};

/** The boxes as numbers. A box the page does not have reads as nothing. */
function read() {
  const lump = readNumber($('#lump'));
  const lumpYear = readNumber($('#lump-year'));
  return { amount: readNumber($('#amount')), rate: readNumber($('#rate')), years: readNumber($('#years')), lump: lump > 0 ? lump : 0, lumpYear: lumpYear > 0 ? Math.round(lumpYear) : 0 };
}

/** The sums, with no page in them: easy to check by hand. A prepayment keeps the EMI and ends the loan sooner. */
function work({ amount, rate, years, lump = 0, lumpYear = 0 }) {
  const months = Math.round(years * 12);
  const monthly = rate / 12 / 100;
  const emi = monthly === 0 ? amount / months : (amount * monthly * (1 + monthly) ** months) / ((1 + monthly) ** months - 1);
  const rows = [];
  let balance = amount;
  let paidMonths = 0;
  for (let year = 1; balance > 0.005 && year <= 100; year++) {
    let principal = 0;
    let interest = 0;
    let extra = 0;
    for (let month = 0; month < 12 && balance > 0.005; month++) {
      const due = balance * monthly;
      const paid = Math.min(emi - due, balance);
      interest += due;
      principal += paid;
      balance -= paid;
      paidMonths++;
    }
    if (lump > 0 && year === lumpYear && balance > 0.005) {
      extra = Math.min(lump, balance);
      balance -= extra;
      principal += extra;
    }
    rows.push({ year, principal, interest, extra, balance: Math.max(balance, 0) });
  }
  const interest = rows.reduce((sum, row) => sum + row.interest, 0);
  return { emi, months, paidMonths, amount, interest, total: amount + interest, rows };
}

function show(result, before) {
  $('#emi').textContent = money(result.emi, CURRENCY);
  $('#emi-note').textContent = 'every month for ' + result.paidMonths + ' months';
  $('#principal').textContent = money(result.amount, CURRENCY);
  $('#interest').textContent = money(result.interest, CURRENCY);
  $('#total').textContent = money(result.total, CURRENCY);
  const share = result.total > 0 ? (result.amount / result.total) * 100 : 0;
  $('#share-principal').style.width = share + '%';
  $('#share-interest').style.width = 100 - share + '%';
  const saving = $('#saving');
  if (saving) {
    const saved = before.interest - result.interest;
    const sooner = before.paidMonths - result.paidMonths;
    saving.replaceChildren(
      ...(saved > 0.5
        ? ['With the prepayment you save ', el('strong', { text: money(saved, CURRENCY) }), ' in interest and finish ', el('strong', { text: sooner + (sooner === 1 ? ' month' : ' months') }), ' sooner.']
        : ['Add a lump sum and the year you pay it to see what it saves.']),
    );
  }
  $('#rows').replaceChildren(
    ...result.rows.map((row) =>
      el('tr', { class: row.extra > 0 ? 'on' : undefined },
        el('td', {}, 'Year ' + row.year, row.extra > 0 ? el('small', { text: 'prepaid ' + money(row.extra, CURRENCY) }) : null),
        el('td', { class: 'num', text: money(row.principal, CURRENCY) }),
        el('td', { class: 'num', text: money(row.interest, CURRENCY) }),
        el('td', { class: 'num', text: money(row.balance, CURRENCY) }),
      ),
    ),
  );
}

pairRanges(document, CURRENCY);
onChange($('#inputs'), () => {
  const values = read();
  const fine = values.amount > 0 && values.rate >= 0 && values.years > 0 && values.years <= 50;
  $('#problem').hidden = fine;
  if (fine) show(work(values), work({ ...values, lump: 0 }));
});
`;
}

// ------------------------------------------------------------------- weather

function weatherHtml(look: Look, name: string, description: string): string {
  return `${head(look, name, description)}
  <body>
    <main class="t-page">
      <header class="t-head">
        <div>
          <h1 class="t-title">${esc(name)}</h1>
          <p class="t-lead">${esc(description)}</p>
        </div>
      </header>

      <form class="t-search" id="search" role="search">
        <label class="t-input" for="place-box"><span class="sr-only">A place</span><input id="place-box" name="place" placeholder="Search a city, town or trek" autocomplete="off" enterkeyhint="search" /></label>
        <button class="t-btn" type="submit">Show weather</button>
      </form>
      <div class="t-places" id="places" aria-label="Places with that name" hidden></div>
      <div class="t-places" id="recent" aria-label="Your recent places" hidden></div>
      <p class="t-problem" id="problem" role="alert" hidden></p>

      <div class="t-grid t-even t-section" id="weather">
        <section class="t-panel t-now" aria-live="polite" aria-label="Now">
          <div class="t-now-top">
            <div>
              <p class="t-place" id="place">Loading…</p>
              <span class="t-figure-label" id="updated"></span>
            </div>
            <span id="now-icon"></span>
          </div>
          <div>
            <div class="t-temp" id="now-temp">—</div>
            <span class="t-figure-label" id="now-text"></span>
          </div>
          <dl class="t-stats">
            <div class="t-stat"><dt>Feels like</dt><dd id="feels">—</dd></div>
            <div class="t-stat"><dt>Humidity</dt><dd id="humidity">—</dd></div>
            <div class="t-stat"><dt>Wind</dt><dd id="wind">—</dd></div>
            <div class="t-stat"><dt>Rain now</dt><dd id="rain">—</dd></div>
          </dl>
        </section>

        <section class="t-panel" aria-labelledby="week-title">
          <h2 class="t-panel-title" id="week-title">Next 7 days</h2>
          <ul class="t-list" id="days"></ul>
        </section>
      </div>

      <section class="t-section" aria-labelledby="hours-title">
        <div class="t-section-head">
          <h2 class="t-section-title" id="hours-title">Next 24 hours</h2>
          <span class="t-hint">Temperature and chance of rain</span>
        </div>
        <div class="t-hours t-hscroll" id="hours"></div>
      </section>

      <p class="t-note">Forecast from <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>, free and with no key. Mountain weather changes fast: check again before you set out.</p>
    </main>
  </body>
</html>
`;
}

function weatherJs(place: string): string {
  return `/* This page's own logic: find a place, fetch its forecast from Open-Meteo (free, no key), show it. Change what
   is shown here; the place it opens on is START_PLACE (its state or country after a comma picks the right one:
   "Manali, Himachal Pradesh"), and the last KEEP places are kept in this browser. */
const { $, el, fetchJson, remember } = Tool;
const START_PLACE = ${jsString(place)};
const KEEP = 5;

/** Open-Meteo's weather codes, in words, with the icon for each. */
const CODES = {
  0: ['Clear sky', 'sun'], 1: ['Mainly clear', 'sun'], 2: ['Partly cloudy', 'partly'], 3: ['Overcast', 'cloud'],
  45: ['Fog', 'fog'], 48: ['Freezing fog', 'fog'],
  51: ['Light drizzle', 'rain'], 53: ['Drizzle', 'rain'], 55: ['Heavy drizzle', 'rain'], 56: ['Freezing drizzle', 'rain'], 57: ['Freezing drizzle', 'rain'],
  61: ['Light rain', 'rain'], 63: ['Rain', 'rain'], 65: ['Heavy rain', 'rain'], 66: ['Freezing rain', 'rain'], 67: ['Freezing rain', 'rain'],
  71: ['Light snow', 'snow'], 73: ['Snow', 'snow'], 75: ['Heavy snow', 'snow'], 77: ['Snow grains', 'snow'],
  80: ['Light showers', 'rain'], 81: ['Showers', 'rain'], 82: ['Heavy showers', 'rain'], 85: ['Snow showers', 'snow'], 86: ['Heavy snow showers', 'snow'],
  95: ['Thunderstorm', 'storm'], 96: ['Thunderstorm with hail', 'storm'], 99: ['Thunderstorm with hail', 'storm'],
};
const ICONS = {
  sun: '<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>',
  partly: '<path d="M8 3.5v1.5M3.5 8H5M4.8 4.8l1 1M11.2 4.8l-1 1"/><circle cx="8" cy="8" r="2.8"/><path d="M8.5 20h9a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.4A2.8 2.8 0 0 0 8.5 20Z"/>',
  cloud: '<path d="M7 19h10.5a4 4 0 0 0 .5-8 6 6 0 0 0-11.6 1.6A3.2 3.2 0 0 0 7 19Z"/>',
  fog: '<path d="M7 13h10.5a4 4 0 0 0 .4-8 6 6 0 0 0-11.5 1.6A3.2 3.2 0 0 0 7 13ZM4 17h16M6 21h12"/>',
  rain: '<path d="M7 15h10.5a4 4 0 0 0 .5-8 6 6 0 0 0-11.6 1.6A3.2 3.2 0 0 0 7 15ZM8 18l-1 3M12 18l-1 3M16 18l-1 3"/>',
  snow: '<path d="M7 15h10.5a4 4 0 0 0 .5-8 6 6 0 0 0-11.6 1.6A3.2 3.2 0 0 0 7 15Z"/><circle cx="8" cy="19" r=".6"/><circle cx="12" cy="20" r=".6"/><circle cx="16" cy="19" r=".6"/>',
  storm: '<path d="M7 14h10.5a4 4 0 0 0 .5-8 6 6 0 0 0-11.6 1.6A3.2 3.2 0 0 0 7 14ZM12.5 14l-2 4h3l-2 4"/>',
};
const said = (code) => CODES[code] || ['Unsettled', 'cloud'];
const icon = (code, small) => el('span', { class: small ? 't-icon-sm' : 't-icon', 'aria-hidden': 'true', html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + ICONS[said(code)[1]] + '</svg>' });
const degrees = (value) => Math.round(value) + '°';
const day = (iso, index) => (index === 0 ? 'Today' : new Date(iso + 'T12:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }));
const hour = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric' });

function problem(text) {
  $('#problem').textContent = text || '';
  $('#problem').hidden = !text;
}

/** Places with that name. "Manali, Himachal Pradesh" keeps those in that state or country: there is a Manali in Chennai too. */
async function find(text) {
  const [name, ...rest] = text.split(',').map((part) => part.trim());
  const within = rest.join(' ').toLowerCase();
  const data = await fetchJson('https://geocoding-api.open-meteo.com/v1/search?count=10&language=en&format=json&name=' + encodeURIComponent(name));
  const places = (data.results || []).map((r) => ({ name: r.name, where: [r.admin1, r.country].filter(Boolean).join(', '), latitude: r.latitude, longitude: r.longitude }));
  const kept = within ? places.filter((place) => place.where.toLowerCase().includes(within)) : places;
  return (kept.length ? kept : places).slice(0, 5);
}

async function forecast(place) {
  const query = new URLSearchParams({
    latitude: place.latitude, longitude: place.longitude, timezone: 'auto', forecast_days: '7',
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m',
    hourly: 'temperature_2m,precipitation_probability,weather_code',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max',
  });
  return fetchJson('https://api.open-meteo.com/v1/forecast?' + query);
}

function show(place, data) {
  const now = data.current;
  $('#place').textContent = place.name + (place.where ? ', ' + place.where : '');
  $('#updated').textContent = 'Updated ' + new Date(now.time).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) + ' local time';
  $('#now-icon').replaceChildren(icon(now.weather_code));
  $('#now-temp').textContent = degrees(now.temperature_2m);
  $('#now-text').textContent = said(now.weather_code)[0];
  $('#feels').textContent = degrees(now.apparent_temperature);
  $('#humidity').textContent = now.relative_humidity_2m + '%';
  $('#wind').textContent = Math.round(now.wind_speed_10m) + ' km/h';
  $('#rain').textContent = now.precipitation + ' mm';

  const d = data.daily;
  const low = Math.min(...d.temperature_2m_min);
  const span = Math.max(...d.temperature_2m_max) - low || 1;
  $('#days').replaceChildren(
    ...d.time.map((iso, i) => {
      const bar = el('i');
      bar.style.left = ((d.temperature_2m_min[i] - low) / span) * 100 + '%';
      bar.style.right = 100 - ((d.temperature_2m_max[i] - low) / span) * 100 + '%';
      return el('li', { class: 't-row' },
        el('span', { class: 't-row-title' }, icon(d.weather_code[i], true), day(iso, i)),
        el('span', { class: 't-row-sub' }, el('span', { class: 't-nowrap', text: said(d.weather_code[i])[0] }), ' · ', el('span', { class: 't-nowrap', text: 'rain ' + (d.precipitation_probability_max[i] ?? 0) + '%' }), ' · ', el('span', { class: 't-nowrap', text: 'wind ' + Math.round(d.wind_speed_10m_max[i] ?? 0) + ' km/h' })),
        el('span', { class: 't-row-end' }, el('span', { class: 't-hint', text: degrees(d.temperature_2m_min[i]) }), el('span', { class: 't-range-bar', 'aria-hidden': 'true' }, bar), el('b', { text: degrees(d.temperature_2m_max[i]) })),
      );
    }),
  );

  const h = data.hourly;
  const from = Math.max(0, h.time.findIndex((iso) => iso >= now.time.slice(0, 13)));
  $('#hours').replaceChildren(
    ...h.time.slice(from, from + 24).map((iso, k) =>
      el('div', { class: 't-hour' }, el('small', { text: k === 0 ? 'Now' : hour(iso) }), icon(h.weather_code[from + k], true), el('b', { text: degrees(h.temperature_2m[from + k]) }), el('small', { text: (h.precipitation_probability[from + k] ?? 0) + '%' })),
    ),
  );
}

const label = (place) => place.name + (place.where ? ', ' + place.where : '');
const recent = () => (Array.isArray(remember('weather:recent')) ? remember('weather:recent') : []);

function drawRecent() {
  const places = recent();
  $('#recent').hidden = places.length < 2;
  $('#recent').replaceChildren(el('span', { class: 't-hint', text: 'Recent:' }), ...places.map((place) => el('button', { class: 't-chip', type: 'button', text: place.name, title: label(place), onclick: () => open(place) })));
}

async function open(place) {
  problem('');
  $('#weather').setAttribute('aria-busy', 'true');
  try {
    show(place, await forecast(place));
    remember('weather:recent', [place, ...recent().filter((p) => label(p) !== label(place))].slice(0, KEEP));
    drawRecent();
  } catch (error) {
    problem('The weather for ' + place.name + ' could not be fetched. ' + error.message);
  } finally {
    $('#weather').removeAttribute('aria-busy');
  }
}

async function search(name) {
  const box = $('#places');
  box.hidden = true;
  problem('');
  try {
    const found = await find(name);
    if (!found.length) return problem('No place called "' + name + '" was found. Try a nearby town.');
    if (found.length === 1) return open(found[0]);
    box.replaceChildren(...found.map((place) => el('button', { class: 't-chip', type: 'button', text: place.name + (place.where ? ', ' + place.where : ''), onclick: () => { box.hidden = true; open(place); } })));
    box.hidden = false;
  } catch (error) {
    problem(error.message);
  }
}

$('#search').addEventListener('submit', (event) => {
  event.preventDefault();
  const name = $('#place-box').value.trim();
  if (name) search(name);
});

drawRecent();
const kept = recent()[0];
if (kept && kept.latitude !== undefined) open(kept);
else find(START_PLACE).then((found) => (found[0] ? open(found[0]) : problem('Search a place to see its weather.')), (error) => problem(error.message));
`;
}

// ------------------------------------------------------------------- menu at the table

function menuHtml(look: Look, name: string, description: string): string {
  return `${head(look, name, description)}
  <body>
    <main class="t-page t-narrow">
      <header class="t-head">
        <div>
          <h1 class="t-title">${esc(name)}</h1>
          <p class="t-lead">${esc(description)}</p>
        </div>
        <span class="t-tag" id="table">Table</span>
      </header>

      <nav class="t-chips t-hscroll" id="chips" aria-label="Menu sections"></nav>
      <div id="menu"></div>

      <div class="t-bar" id="bar" hidden>
        <span><strong id="bar-count">0 items</strong> · <span id="bar-total"></span></span>
        <button class="t-btn" type="button" id="review">Review order</button>
      </div>

      <dialog class="t-sheet" id="sheet" aria-labelledby="sheet-title">
        <form class="t-sheet-body" method="dialog" id="order-form">
          <div class="t-sheet-head">
            <h2 id="sheet-title">Your order</h2>
            <button class="t-btn t-btn-quiet" value="close" type="submit">Close</button>
          </div>
          <ul class="t-list" id="lines"></ul>
          <div class="t-total"><span>Total</span><span id="sheet-total"></span></div>
          <label class="t-field"><span class="t-label">Anything to tell the kitchen? <span class="t-hint">optional</span></span><textarea id="note" maxlength="200" placeholder="Less sugar, no onion…"></textarea></label>
          <div class="t-actions"><button class="t-btn" type="button" id="send">Send order on WhatsApp</button></div>
        </form>
      </dialog>
    </main>
  </body>
</html>
`;
}

function menuJs(currency: string): string {
  return `/* This page's own logic. MENU holds the dishes (SAMPLE: replace them with the real menu, its sections and prices);
   the page, the order and the WhatsApp message are made from it. */
const { $, $$, el, money } = Tool;
const CURRENCY = ${jsString(currency)};
/** The café's WhatsApp number with its country code, digits only (91 then the number in India). Ask the owner: never
    make one up. While it is empty, WhatsApp opens with the order ready and the person picks the chat. */
const WHATSAPP = '';

const MENU = [
  { section: 'Coffee', dishes: [
    { id: 'filter-coffee', name: 'Filter coffee', note: 'Strong decoction, frothed milk', price: 40, veg: true },
    { id: 'cold-coffee', name: 'Cold coffee', note: 'Blended with ice cream', price: 90, veg: true },
  ] },
  { section: 'Breakfast', dishes: [
    { id: 'masala-dosa', name: 'Masala dosa', note: 'With chutney and sambar', price: 80, veg: true },
    { id: 'egg-toast', name: 'Egg toast', note: 'Two eggs, pepper, butter', price: 70, veg: false },
  ] },
  { section: 'Desserts', dishes: [
    { id: 'kesari', name: 'Rava kesari', note: 'Ghee, saffron, cashew', price: 50, veg: true },
  ] },
];

const table = new URLSearchParams(location.search).get('table')?.replace(/[^0-9A-Za-z-]/g, '').slice(0, 6) || '';
const dishes = new Map(MENU.flatMap((s) => s.dishes.map((d) => [d.id, d])));
const keyOf = 'order:' + (table || 'none');
const order = new Map(JSON.parse(sessionStorage.getItem(keyOf) || '[]').filter(([id]) => dishes.has(id)));

$('#table').textContent = table ? 'Table ' + table : 'Scan the QR on your table';

function set(id, count) {
  if (count > 0) order.set(id, Math.min(count, 20));
  else order.delete(id);
  sessionStorage.setItem(keyOf, JSON.stringify([...order]));
  draw();
}

function control(id) {
  const count = order.get(id) || 0;
  if (!count) return el('button', { class: 't-add', type: 'button', text: 'Add', 'aria-label': 'Add ' + dishes.get(id).name, onclick: () => set(id, 1) });
  return el('span', { class: 't-stepper' },
    el('button', { type: 'button', text: '−', 'aria-label': 'One less ' + dishes.get(id).name, onclick: () => set(id, count - 1) }),
    el('output', { text: String(count) }),
    el('button', { type: 'button', text: '+', 'aria-label': 'One more ' + dishes.get(id).name, onclick: () => set(id, count + 1) }),
  );
}

function row(dish) {
  return el('li', { class: 't-row' },
    el('span', { class: 't-row-title' }, el('i', { class: dish.veg ? 't-veg' : 't-veg non', title: dish.veg ? 'Vegetarian' : 'Non-vegetarian', 'aria-label': dish.veg ? 'Vegetarian' : 'Non-vegetarian' }), dish.name),
    el('span', { class: 't-row-sub', text: dish.note || '' }),
    el('span', { class: 't-row-end' }, el('span', { class: 't-price', text: money(dish.price, CURRENCY) }), el('span', { 'data-control': dish.id }, control(dish.id))),
  );
}

const slug = (text) => 's-' + text.toLowerCase().replace(/[^a-z0-9]+/g, '-');
$('#menu').replaceChildren(...MENU.map((s) => el('section', { class: 't-menu-section', id: slug(s.section), 'aria-label': s.section }, el('h2', { text: s.section }), el('ul', { class: 't-list' }, ...s.dishes.map(row)))));
$('#chips').replaceChildren(...MENU.map((s, i) => el('button', { class: 't-chip', type: 'button', text: s.section, 'aria-current': String(i === 0), onclick: () => document.getElementById(slug(s.section)).scrollIntoView({ behavior: 'smooth', block: 'start' }) })));

// The chip of the topmost section in view is marked as the page is scrolled; nothing scrolls by itself.
const chips = $$('#chips .t-chip');
const inView = new Set();
const seen = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (entry.isIntersecting) inView.add(entry.target.id);
    else inView.delete(entry.target.id);
  }
  const index = MENU.findIndex((s) => inView.has(slug(s.section)));
  if (index >= 0) chips.forEach((chip, i) => chip.setAttribute('aria-current', String(i === index)));
}, { rootMargin: '-80px 0px -60% 0px' });
$$('.t-menu-section').forEach((section) => seen.observe(section));

const lines = () => [...order].map(([id, count]) => ({ dish: dishes.get(id), count }));
const total = () => lines().reduce((sum, line) => sum + line.dish.price * line.count, 0);

function draw() {
  for (const holder of $$('[data-control]')) holder.replaceChildren(control(holder.dataset.control));
  const count = lines().reduce((sum, line) => sum + line.count, 0);
  $('#bar').hidden = count === 0;
  $('#bar-count').textContent = count + (count === 1 ? ' item' : ' items');
  $('#bar-total').textContent = money(total(), CURRENCY);
  $('#lines').replaceChildren(...lines().map(({ dish }) => el('li', { class: 't-row' }, el('span', { class: 't-row-title', text: dish.name }), el('span', { class: 't-row-sub', text: money(dish.price, CURRENCY) + ' each' }), el('span', { class: 't-row-end', 'data-control': dish.id }, control(dish.id)))));
  $('#sheet-total').textContent = money(total(), CURRENCY);
  if (!count && $('#sheet').open) $('#sheet').close();
}

$('#review').addEventListener('click', () => $('#sheet').showModal());
$('#send').addEventListener('click', () => {
  const text = [
    'New order' + (table ? ' · Table ' + table : ''),
    ...lines().map(({ dish, count }) => count + ' × ' + dish.name + ' — ' + money(dish.price * count, CURRENCY)),
    'Total: ' + money(total(), CURRENCY),
    $('#note').value.trim() ? 'Note: ' + $('#note').value.trim() : '',
  ].filter(Boolean).join('\\n');
  window.open('https://wa.me/' + WHATSAPP + '?text=' + encodeURIComponent(text), '_blank', 'noopener');
});

draw();
`;
}

// ------------------------------------------------------------------- the files

/** The files of a tool page, by kind: index.html, the tokens, the kit and the page's own script. */
export function toolPageFiles(kind: ToolKind, direction: string, name: string, description: string, request: string, tokens: (look: Look) => string): Record<string, string> {
  const look = lookFor(direction);
  const text = `${name}. ${description}\n${request}`;
  const currency = toolCurrency(text);
  const style = tokens(look).replace('every section reads them (sections.css)', 'every part of the tool kit reads them (tool.css)');
  const page =
    kind === 'menu'
      ? { 'index.html': menuHtml(look, name, description), 'js/app.js': menuJs(currency) }
      : kind === 'weather'
        ? { 'index.html': weatherHtml(look, name, description), 'js/app.js': weatherJs(toolPlace(request || text)) }
        : { 'index.html': calculatorHtml(look, name, description, currency, loanStart(text, currency), PREPAY.test(text)), 'js/app.js': calculatorJs(currency) };
  return { ...page, 'css/style.css': style, 'css/tool.css': TOOL_CSS, 'js/tool.js': TOOL_JS };
}

const WHAT: Record<ToolKind, string> = {
  calculator:
    'a working calculator page. SAMPLE contents: a loan EMI calculator (amount, rate and term with sliders; the monthly figure, three totals and a proportion bar; a year-by-year table). Replace the fields in index.html (one .t-field each), and read(), work() and show() in js/app.js, with this page\'s own; keep the layout, the result panel and the table pattern. Set the opening values the person gave.',
  weather:
    'a working weather page on Open-Meteo (free, no key): search with a choice of places, now (temperature, feels like, humidity, wind, rain), the next 7 days with a temperature range bar, and the next 24 hours. It opens on START_PLACE in js/app.js (write it as "Place, State" so the right one is found) and keeps the last 5 places searched as chips. Add what this page needs (a trek\'s places, units, warnings) in the same parts.',
  menu:
    'a working menu to order from at the table: sections as sticky chips, dishes with a veg mark, price and Add, an order bar, and a sheet that sends the order on WhatsApp with the table number from the link (?table=4). The dishes are SAMPLE data in MENU in js/app.js: replace them with the real menu, its sections and prices. WHATSAPP stays empty unless the person gave the number: never invent one.',
};

/** What create_project says about a tool page. */
export function toolNextSteps(kind: ToolKind, folder: string, direction: string): string {
  const cd = folder === '.' ? '' : `${folder}/`;
  return [
    `Ready in ${folder}: ${WHAT[kind]} Nothing to install and no build.`,
    `Files: ${cd}index.html (the page), js/app.js (its own logic, the only script to change), css/style.css (the tokens of the ${direction} look: colours, fonts, radius), css/tool.css and js/tool.js (the tool kit: its parts .t-panel, .t-field, .t-input, .t-figure, .t-stats, .t-table, .t-row, .t-btn, .t-chips, .t-bar, .t-sheet, and window.Tool with el, money, number, readNumber, pairRanges, onChange, segmented, fetchJson, remember). Read them only to use them; never rewrite css/tool.css or js/tool.js.`,
    'Change the words, the fields and the sums (or the dishes) for this request with edit_file, in a few edits, not by writing the page again. Restyle only through the tokens in css/style.css, below them. Keep: one panel level (no box inside a box), buttons as wide as their words, no autofocus and no scrolling on load.',
    `Then check it with check_page on ${cd}index.html once plain and once with a script that types in the main fields, fix only what it reports, and finish.`,
  ].join('\n');
}
