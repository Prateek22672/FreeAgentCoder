import { toolError, type Tool } from '../tools/types';
import { truncateMiddle } from '../util/text';

interface Args {
  url: string;
  max_chars?: number;
  look_for?: string;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+|#39);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : whole;
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

/** The page as text. With `base`, links written relative to the page (/pricing, about.html) are kept as full addresses. */
export function htmlToText(html: string, base?: string): string {
  let s = html.replace(/<(script|style|noscript|svg|head|template|iframe)\b[\s\S]*?<\/\1>/gi, '');
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/<h([1-6])[^>]*>/gi, (_, n: string) => `\n${'#'.repeat(Number(n))} `);
  s = s.replace(/<li[^>]*>/gi, '\n- ');
  s = s.replace(/<(br|hr)\s*\/?>/gi, '\n');
  s = s.replace(/<\/(p|div|section|article|header|footer|main|li|tr|h[1-6]|pre|blockquote|ul|ol|table)>/gi, '\n');
  s = s.replace(/<a\s[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, text: string) => {
    const label = text.replace(/<[^>]+>/g, '').trim();
    const target = linkTarget(href, base);
    return label ? (target ? `[${label}](${target})` : label) : '';
  });
  s = s.replace(/<[^>]+>/g, '');
  s = decodeEntities(s);
  return s
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function linkTarget(href: string, base?: string): string | undefined {
  const raw = decodeEntities(href.trim());
  if (/^(?:https?|mailto):/i.test(raw)) return raw;
  if (!base || /^(?:#|javascript:|tel:|data:)/i.test(raw)) return undefined;
  try {
    return new URL(raw, base).href;
  } catch {
    return undefined;
  }
}

/** Keys of structured data that only describe pictures and schema plumbing, not the business. */
const NOISE = new Set(['@context', '@id', 'image', 'logo', 'thumbnailUrl', 'potentialAction', 'breadcrumb', 'mainEntityOfPage', 'inLanguage', 'width', 'height']);

/**
 * What a page says about itself in its head: its title, description and structured data (the organisation, who
 * founded it, its prices). A site drawn by its scripts often has little else in what the server sends, and this was
 * thrown away with the rest of the head, so "who founded foliofyx.in" found nothing.
 */
export function pageFacts(html: string): string {
  const head = /<head[^>]*>([\s\S]*?)<\/head>/i.exec(html)?.[1] ?? '';
  const lines: string[] = [];
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1];
  if (title?.trim()) lines.push(`Title: ${decodeEntities(title.replace(/\s+/g, ' ').trim())}`);
  const metas = new Map<string, string>();
  for (const tag of head.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = /\b(?:name|property)=["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    const content = /\bcontent=["']([^"']*)["']/i.exec(tag)?.[1];
    if (key && content?.trim() && !metas.has(key)) metas.set(key, decodeEntities(content.trim()));
  }
  const description = metas.get('description') ?? metas.get('og:description');
  if (description) lines.push(`Description: ${description}`);
  const site = metas.get('og:site_name');
  if (site) lines.push(`Site: ${site}`);
  const data: unknown[] = [];
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      data.push(JSON.parse(m[1]!.trim()));
    } catch {
      // A broken block says nothing.
    }
  }
  if (data.length) {
    const tidy = JSON.stringify(data.length === 1 ? data[0] : data, (key, value) => (NOISE.has(key) ? undefined : value));
    lines.push(`Structured data: ${tidy.length > 3_000 ? `${tidy.slice(0, 3_000)}…` : tidy}`);
  }
  return lines.join('\n');
}

/**
 * A browser that loads the page, runs its scripts and returns the HTML it ends with. A React, Vue or Svelte site sends
 * an empty shell (foliofyx.in: a title, its data and an empty <div id="root">), so only a browser sees its words.
 */
export type PageRenderer = (url: string, signal: AbortSignal) => Promise<string | undefined>;

/** Under this much readable text, a page is taken as a shell its scripts fill in. */
const THIN_TEXT = 400;

export type PageRead = { ok: true; url: string; text: string; rendered: boolean } | { ok: false; error: string };

/** A web page as text a model can read: what it says about itself, then its words and links. */
export async function readPage(address: string, opts: { signal: AbortSignal; render?: PageRenderer; maxChars?: number; pdf?: PdfReader }): Promise<PageRead> {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return { ok: false, error: `Not a valid URL: ${address}` };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { ok: false, error: 'Only http and https URLs can be fetched.' };
  const signal = AbortSignal.any([opts.signal, AbortSignal.timeout(20_000)]);
  let res: Response;
  try {
    res = await fetch(url, {
      signal,
      redirect: 'follow',
      headers: {
        'user-agent': 'Mozilla/5.0 (compatible; Agentic/0.1; +https://github.com/agentic-dev/agentic)',
        accept: 'text/html,text/plain,text/markdown,application/json;q=0.9,*/*;q=0.5',
      },
    });
  } catch (err) {
    return { ok: false, error: `Could not fetch ${url.href}: ${(err as Error).message}` };
  }
  const type = res.headers.get('content-type') ?? '';
  if (!res.ok) {
    // A local API's 404 to a GET was read as "the login route is missing": a task spent 1M tokens on a route that
    // only takes POST. Its own words ("Cannot GET /api/auth/login") and what to send instead say otherwise.
    const local = /^(?:localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)$/i.test(url.hostname);
    if (!local) return { ok: false, error: `${url.href} returned HTTP ${res.status} ${res.statusText}.` };
    const said = (await res.text().catch(() => '')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
    const getOnly =
      res.status === 404 || res.status === 405
        ? ` fetch_url only sends GET, and a route that takes POST (sign-in, sign-up, create) answers ${res.status} to a GET, so this does not show the route is missing. Send the real request with run_command: curl -s -X POST ${url.href} -H "Content-Type: application/json" -d '{...}'.`
        : '';
    return { ok: false, error: `${url.href} returned HTTP ${res.status} ${res.statusText}${said ? ` ("${said}")` : ''}.${getOnly}` };
  }
  // Official rate tables and reports are often PDFs: two a research task needed (a state's stamp duty and fees) were refused.
  if (opts.pdf && (/pdf/.test(type) || (/octet-stream/.test(type) && /\.pdf(?:$|\?)/i.test(url.pathname)))) {
    const bytes = new Uint8Array(await res.arrayBuffer());
    const text = await opts.pdf(bytes, opts.signal).catch(() => undefined);
    if (!text?.trim()) return { ok: false, error: `${url.href} is a PDF with no text to read (a scan, or protected).` };
    return { ok: true, url: res.url, text: truncateMiddle(text, Math.max(1000, Math.min(60_000, opts.maxChars ?? 15_000)), 0.7), rendered: false };
  }
  if (/image|video|audio|octet-stream|pdf|zip/.test(type)) {
    return { ok: false, error: `${url.href} is not a text page (${type}).` };
  }
  const body = await res.text();
  const max = Math.max(1000, Math.min(60_000, opts.maxChars ?? 15_000));
  const html = type.includes('html') || /^\s*<(!doctype|html)/i.test(body);
  if (!html) {
    let text = body;
    if (type.includes('json')) {
      try {
        text = JSON.stringify(JSON.parse(body), null, 2);
      } catch {
        // leave as-is
      }
    }
    return { ok: true, url: res.url, text: truncateMiddle(text, max, 0.7), rendered: false };
  }
  let page = body;
  let words = htmlToText(page, res.url);
  let rendered = false;
  if (words.length < THIN_TEXT && opts.render) {
    const drawn = await opts.render(res.url, opts.signal).catch(() => undefined);
    const drawnWords = drawn ? htmlToText(drawn, res.url) : '';
    if (drawnWords.length > words.length) {
      page = drawn!;
      words = drawnWords;
      rendered = true;
    }
  }
  const facts = pageFacts(page) || pageFacts(body);
  const text = [facts, words].filter(Boolean).join('\n\n');
  return { ok: true, url: res.url, text: truncateMiddle(text, max, 0.7), rendered };
}

/** The text of a PDF, from the host's reader (the core has none of its own). */
export type PdfReader = (bytes: Uint8Array, signal: AbortSignal) => Promise<string | undefined>;

/**
 * Only the passages of a page about `lookFor`, each with a line on either side. A research task read thirteen pages
 * whole, about 4K tokens each, and every later step sent them all again: what it needed from each was a few lines.
 */
export function focusOn(text: string, lookFor: string, max = 4_000): string {
  const terms = lookFor
    .toLowerCase()
    .split(/[^\p{L}\p{N}%.]+/u)
    .filter((t) => t.length >= 3 || /\d/.test(t));
  if (!terms.length) return text;
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const score = (line: string) => terms.filter((t) => line.toLowerCase().includes(t)).length + (/\d/.test(line) ? 0.5 : 0);
  const hits = lines.map((line, i) => ({ i, s: score(line) })).filter((h) => h.s >= Math.min(2, terms.length));
  if (!hits.length) return `Nothing on this page mentions ${lookFor}. Its start:\n${text.slice(0, 1_500)}`;
  const keep = new Set<number>();
  for (const h of hits.sort((a, b) => b.s - a.s)) {
    for (const i of [h.i - 1, h.i, h.i + 1]) if (i >= 0 && i < lines.length) keep.add(i);
    if ([...keep].reduce((n, i) => n + lines[i]!.length + 1, 0) > max) break;
  }
  const out: string[] = [];
  let last = -2;
  for (const i of [...keep].sort((a, b) => a - b)) {
    if (i > last + 1 && out.length) out.push('…');
    out.push(lines[i]!);
    last = i;
  }
  return `Passages about ${lookFor} (${hits.length} of ${lines.length} lines matched):\n${out.join('\n').slice(0, max)}`;
}

/** What the session tells fetch_url: what to look for when the model says nothing (the last search), and when to stop. */
export interface FetchPolicy {
  focus?: () => string | undefined;
  /** A reason not to fetch another page, or undefined to go ahead. */
  stop?: () => string | undefined;
}

/** fetch_url; with `render`, a page its scripts draw is read in a browser; with `pdf`, PDFs are read too. */
export function webFetchTool(render?: PageRenderer, pdf?: PdfReader, policy: FetchPolicy = {}): Tool<Args> {
  return {
    name: 'fetch_url',
    description:
      'Fetch a web page (a site, documentation, an API reference, a GitHub file) and return it as readable text: its title, description and structured data, then its words and links. Pages drawn by scripts are read in a browser. Only http(s) URLs.',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'The full URL' },
        max_chars: { type: 'integer', description: 'Maximum characters to return. Default 15000' },
        look_for: {
          type: 'string',
          description: 'What you need from the page, e.g. "stamp duty registration fee transfer duty %": only the passages about it come back, a fraction of the whole page. Use it for research.',
        },
      },
      required: ['url'],
    },
    kind: 'network',
    label: (a) => `Fetch ${a.url}`,
    url: (a) => a.url,
    async prepare(args, ctx) {
      try {
        const url = new URL(args.url);
        if (url.protocol !== 'http:' && url.protocol !== 'https:') return toolError('Only http and https URLs can be fetched.');
      } catch {
        return toolError(`Not a valid URL: ${args.url}`);
      }
      return {
        run: async () => {
          const stop = policy.stop?.();
          if (stop) return toolError(stop);
          // A model that leaves look_for out still gets the passages about what it searched for, not the whole page.
          const lookFor = args.look_for || policy.focus?.();
          const page = await readPage(args.url, { signal: ctx.signal, render, maxChars: lookFor ? 60_000 : args.max_chars, pdf });
          if (!page.ok) return toolError(page.error);
          const text = lookFor ? focusOn(page.text, lookFor) : page.text;
          return {
            content: `${page.url}${page.rendered ? ' (read in a browser: its scripts draw the page)' : ''}\n\n${text}`,
            summary: `${Math.round(text.length / 1000)}k chars${lookFor ? ` about ${lookFor.slice(0, 40)}` : ''}`,
          };
        },
      };
    },
  };
}

export const fetchUrlTool: Tool<Args> = webFetchTool();
