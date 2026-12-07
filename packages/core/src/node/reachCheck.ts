import type { Workspace } from '../workspace/types';
import type { Problem } from './diagnose';

/**
 * Pages nobody can reach: a route in the router that no link, menu entry or redirect anywhere points to. A real run
 * built an expenses page with its add form, all checks green, and left it out of every menu: the person signed in,
 * saw a dashboard of sample figures, and found no way to add an expense. Only links count (to=, to:, href=, navigate,
 * redirect); an API call such as api('/expenses') is not a way there.
 */

const ROUTER = /(?:^|[\\/])(?:router|routes|App)\.[jt]sx?$/;
const ROUTE_PATH = /\bpath:\s*['"`]([^'"`]+)['"`]|<Route\b[^>]*\bpath=["']([^"']+)["']/g;
/** Pages reached without a link of the app's own: the start, sign-in and its kin, and anything with a parameter. */
const SELF_EVIDENT = /^(?:|\*|\/|login|signup|sign-?in|sign-?up|register|logout|forgot[\w-]*|reset[\w-]*|verify[\w-]*|auth(?:\/.*)?|callback|404|not-?found)$/i;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Each way code can point at a page: a link's to or href, a menu entry's to, navigate() or a redirect. */
function linksTo(path: string): RegExp {
  const target = `/?(?:[\\w-]+/)*${escape(path)}(?=[\`'"/?#])`;
  return new RegExp(`(?:\\b(?:to|href)['"]?\\s*[:=]\\s*\\{?\\s*|\\bnavigate\\(\\s*|\\bredirect\\(\\s*)['"\`]${target}`);
}

export async function reachCheck(ws: Workspace, part: { dir: string; name: string }, files: string[]): Promise<Problem[]> {
  const sources = files.filter((f) => /\.[jt]sx?$/.test(f) && !/[\\/](?:node_modules|dist)[\\/]/.test(f));
  const routers = sources.filter((f) => ROUTER.test(f));
  const texts = new Map<string, string>();
  for (const file of sources) {
    const text = await ws.readFile(file).catch(() => undefined);
    if (text !== undefined) texts.set(file, text);
  }
  const menu = [...texts.keys()].some((f) => /[\\/]src[\\/]data[\\/]app\.ts$/.test(f));
  const problems: Problem[] = [];
  for (const router of routers) {
    const text = texts.get(router) ?? '';
    if (!/createBrowserRouter|<Route\b|RouterProvider|createRoutesFromElements/.test(text)) continue;
    const seen = new Set<string>();
    for (const m of text.matchAll(ROUTE_PATH)) {
      const path = (m[1] ?? m[2] ?? '').replace(/^\/+|\/+$/g, '');
      if (seen.has(path) || SELF_EVIDENT.test(path) || path.includes(':')) continue;
      seen.add(path);
      const link = linksTo(path);
      const reached = [...texts].some(([file, code]) => (file !== router || /<Navigate\b/.test(code)) && link.test(code.replace(/\bpath:\s*['"`][^'"`]*['"`]/g, '')));
      if (reached) continue;
      problems.push({
        part: part.name,
        stage: 'design',
        file: ws.relative(router),
        message: `/${path} is a page nobody can reach: no link, menu entry or redirect points to it. ${
          menu
            ? `Add { to: '/${path}', label: '…' } to src/data/app.ts: it shows in the signed-in app's side panel and as a tile on the dashboard.`
            : 'Link to it from the navigation or from the page it belongs to.'
        }`,
      });
    }
  }
  return problems;
}
