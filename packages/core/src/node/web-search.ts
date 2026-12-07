import { toolError, type Tool } from '../tools/types';
import { decodeEntities } from './fetch-url';

/**
 * web_search: what a search engine lists for a query, as titles, addresses and the lines under them, so a task can
 * find the pages worth reading (with fetch_url) instead of guessing addresses or figures. An analysis deck made
 * without it used a registration rate it never checked (6.5%; Andhra Pradesh charges 7.5%).
 *
 * DuckDuckGo's plain HTML results: no key, no account, nothing to install.
 */

interface Args {
  query: string;
  max_results?: number;
}

export interface SearchHit {
  title: string;
  url: string;
  snippet: string;
}

const text = (html: string) => decodeEntities(html.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

/** The real address behind a DuckDuckGo result link ("//duckduckgo.com/l/?uddg=https%3A…"). */
function target(href: string): string | undefined {
  const raw = decodeEntities(href);
  const wrapped = /[?&]uddg=([^&]+)/.exec(raw);
  let url = wrapped ? decodeURIComponent(wrapped[1]!) : raw;
  if (url.startsWith('//')) url = `https:${url}`;
  if (!/^https?:\/\//i.test(url) || /duckduckgo\.com\/y\.js|[?&]ad_provider=/.test(url)) return undefined;
  return url;
}

/** The results on a DuckDuckGo HTML page, ads left out. */
export function parseSearchResults(html: string): SearchHit[] {
  const hits: SearchHit[] = [];
  const seen = new Set<string>();
  for (const block of html.split(/<div\s+class="result\b/i).slice(1)) {
    if (/^[^"]*\bresult--ad\b/.test(block)) continue;
    const link = /<a\b[^>]*\bclass="result__a"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
    const href = link && /\bhref="([^"]+)"/i.exec(link[0]);
    const url = href && target(href[1]!);
    if (!link || !url || seen.has(url)) continue;
    seen.add(url);
    const snippet = /<(?:a|div)\b[^>]*\bclass="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|div)>/i.exec(block);
    hits.push({ title: text(link[1]!), url, snippet: snippet ? text(snippet[1]!) : '' });
  }
  return hits;
}

export async function searchWeb(query: string, signal: AbortSignal, max = 8): Promise<SearchHit[] | { error: string }> {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  let res: Response;
  try {
    res = await fetch(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', accept: 'text/html' },
    });
  } catch (err) {
    return { error: `The search did not answer: ${(err as Error).message}` };
  }
  if (!res.ok) return { error: `The search answered HTTP ${res.status}.` };
  return parseSearchResults(await res.text()).slice(0, max);
}

export const webSearchTool: Tool<Args> = {
  name: 'web_search',
  description:
    'Search the web: returns the top results as title, address and a line of each. Use it to find current figures, rates, rules and reports, then read the pages that matter with fetch_url, and cite them. Prefer official sources (government, regulators, the company itself) for rates and rules.',
  parameters: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'What to search for, with the place and year when they matter, e.g. "Andhra Pradesh stamp duty registration charges 2026"' },
      max_results: { type: 'integer', description: 'How many results, 1 to 10. Default 8' },
    },
    required: ['query'],
  },
  kind: 'network',
  label: (a) => `Search the web for "${a.query}"`,
  url: (a) => `https://html.duckduckgo.com/html/?q=${encodeURIComponent(a.query ?? '')}`,
  async prepare(args, ctx) {
    if (!args.query?.trim()) return toolError('Give a query.');
    return {
      run: async () => {
        const found = await searchWeb(args.query, ctx.signal, Math.max(1, Math.min(10, args.max_results ?? 8)));
        if ('error' in found) return toolError(found.error);
        if (!found.length) return { content: `No results for "${args.query}". Try other words.`, summary: '0 results' };
        const lines = found.map((h, i) => `${i + 1}. ${h.title}\n   ${h.url}${h.snippet ? `\n   ${h.snippet}` : ''}`);
        return { content: `Results for "${args.query}":\n\n${lines.join('\n\n')}\n\nRead the ones that matter with fetch_url before using their figures.`, summary: `${found.length} results` };
      },
    };
  },
};
