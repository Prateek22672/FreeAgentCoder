/**
 * The section library's markup as React components. The React version of a section is the same design as the plain
 * one, converted, so the two never drift apart. Only for the library's own markup: double-quoted attributes, text
 * already escaped, no comments or scripts.
 */

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const RENAME: Record<string, string> = {
  class: 'className',
  for: 'htmlFor',
  tabindex: 'tabIndex',
  crossorigin: 'crossOrigin',
  autocomplete: 'autoComplete',
  maxlength: 'maxLength',
  minlength: 'minLength',
  readonly: 'readOnly',
  novalidate: 'noValidate',
  enctype: 'encType',
  inputmode: 'inputMode',
  srcset: 'srcSet',
  colspan: 'colSpan',
  rowspan: 'rowSpan',
  autofocus: 'autoFocus',
  playsinline: 'playsInline',
  'stroke-width': 'strokeWidth',
  'stroke-linecap': 'strokeLinecap',
  'stroke-linejoin': 'strokeLinejoin',
  'stroke-dasharray': 'strokeDasharray',
  'fill-rule': 'fillRule',
  'clip-rule': 'clipRule',
  'stop-color': 'stopColor',
  viewbox: 'viewBox',
};
const BOOLEAN = new Set(['required', 'open', 'hidden', 'disabled', 'checked', 'selected', 'multiple', 'autofocus', 'novalidate', 'readonly', 'playsinline', 'muted', 'loop', 'controls']);
/** Attributes whose React props are numbers, after renaming. */
const NUMERIC = new Set(['rows', 'cols', 'tabIndex', 'maxLength', 'minLength', 'colSpan', 'rowSpan', 'size', 'span', 'start']);

type Token = { kind: 'open' | 'close' | 'void' | 'text'; text: string };

const quote = (value: string) => `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const camel = (name: string) => name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

/** A style attribute as a JSX object; custom properties (--n) need the cast, as React's types do not list them. */
function styleObject(css: string): { text: string; custom: boolean } {
  const entries = css
    .split(';')
    .map((rule) => rule.trim())
    .filter(Boolean)
    .map((rule) => {
      const at = rule.indexOf(':');
      return [rule.slice(0, at).trim(), rule.slice(at + 1).trim()] as const;
    });
  const custom = entries.some(([key]) => key.startsWith('--'));
  const body = entries.map(([key, value]) => `${key.startsWith('--') ? quote(key) : camel(key)}: ${quote(value)}`).join(', ');
  return { text: `{{ ${body} }${custom ? ' as CSSProperties' : ''}}`, custom };
}

function convertTag(tag: string): { token: Token; custom: boolean } {
  const close = /^<\/([a-zA-Z][\w-]*)\s*>$/.exec(tag);
  if (close) return { token: { kind: 'close', text: `</${close[1]}>` }, custom: false };
  const name = /^<([a-zA-Z][\w-]*)/.exec(tag)![1]!;
  let custom = false;
  const attrs: string[] = [];
  for (const m of tag.slice(name.length + 1).matchAll(/\s([^\s="'/>]+)(?:="([^"]*)")?/g)) {
    const raw = m[1]!;
    const value = m[2];
    const lower = raw.toLowerCase();
    // A handler written as text (onsubmit="…") is not React's; a section's behaviour belongs in the kit.
    if (/^on[a-z]+$/.test(lower)) throw new Error(`<${name} ${raw}>: an inline handler has no React form; give the kit an attribute for it`);
    if (lower === 'style' && value !== undefined) {
      const style = styleObject(value);
      custom ||= style.custom;
      attrs.push(`style=${style.text}`);
      continue;
    }
    const key = lower.startsWith('data-') || lower.startsWith('aria-') ? lower : (RENAME[lower] ?? raw);
    if (value === undefined) {
      attrs.push(BOOLEAN.has(lower) ? key : `${key}=""`);
      continue;
    }
    // React's types want numbers here: rows="4" on a textarea stopped a salon site's build (TS2322).
    if (NUMERIC.has(key) && /^\d+$/.test(value)) {
      attrs.push(`${key}={${value}}`);
      continue;
    }
    attrs.push(`${key}="${value}"`);
  }
  const selfClosing = VOID.has(name.toLowerCase()) || /\/>$/.test(tag);
  const text = `<${name}${attrs.length ? ` ${attrs.join(' ')}` : ''}${selfClosing ? ' />' : '>'}`;
  return { token: { kind: selfClosing ? 'void' : 'open', text }, custom };
}

/**
 * The markup as JSX, one element to a line where no text sits between two tags (so no space a visitor sees is lost or
 * added), indented by depth. Braces in text become {'{'} and {'}'}; entities stay, as JSX reads them.
 */
export function htmlToJsx(html: string, indent = 0): { jsx: string; roots: number; custom: boolean } {
  const tokens: Token[] = [];
  let custom = false;
  for (const m of html.matchAll(/<\/?[a-zA-Z][^>]*>|[^<]+/g)) {
    const part = m[0];
    if (part.startsWith('<')) {
      const converted = convertTag(part);
      custom ||= converted.custom;
      tokens.push(converted.token);
    } else {
      tokens.push({ kind: 'text', text: part.replace(/[{}]/g, (brace) => `{'${brace}'}`) });
    }
  }
  // An element with nothing inside closes itself: <div className="k-grain" />.
  for (let i = tokens.length - 2; i >= 0; i--) {
    if (tokens[i]!.kind === 'open' && tokens[i + 1]!.kind === 'close') {
      tokens.splice(i, 2, { kind: 'void', text: tokens[i]!.text.replace(/>$/, ' />') });
    }
  }
  let out = '';
  let depth = 0;
  let roots = 0;
  let prev: Token | undefined;
  for (const token of tokens) {
    if (token.kind === 'close') depth--;
    if (depth === 0 && token.kind !== 'close' && token.kind !== 'text') roots++;
    if (!prev) out += '  '.repeat(indent + depth);
    else if (token.kind !== 'text' && prev.kind !== 'text') out += `\n${'  '.repeat(indent + depth)}`;
    out += token.text;
    if (token.kind === 'open') depth++;
    prev = token;
  }
  return { jsx: out, roots, custom };
}

/** "hero-split" as the component's name: HeroSplit. */
export function componentName(id: string): string {
  return id
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

/** One section as its own component file. */
export function sectionComponent(id: string, html: string, what: string): string {
  // A nav with an announcement strip starts with two elements, so it is a fragment, indented one more.
  const converted = htmlToJsx(html, htmlToJsx(html).roots > 1 ? 3 : 2);
  const body = converted.roots > 1 ? `    <>\n${converted.jsx}\n    </>` : converted.jsx;
  return `${converted.custom ? "import type { CSSProperties } from 'react';\n\n" : ''}/** ${what} (${id}, from the section library). Change its words; keep its tags and classes, which src/styles/sections.css styles. */
export function ${componentName(id)}() {
  return (
${body}
  );
}
`;
}
