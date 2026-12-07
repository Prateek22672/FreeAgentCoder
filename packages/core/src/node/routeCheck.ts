import type { Workspace } from '../workspace/types';
import type { Problem } from './diagnose';

/**
 * Express routes that are never reached: a fixed path declared after a parameter path of the same shape on the same
 * router. Express tries them in order, so in a real run GET /summary sat below GET /:id, "summary" went to the record
 * lookup as an id, and the model rewrote the route and its check over and over without seeing why. Types, builds and
 * a start all pass with it.
 */

const SOURCE = /\.[cm]?[jt]s$/;
const ROUTE = /\b(\w+)\.(get|post|put|patch|delete|all)\(\s*(['"`])(\/[^'"`]*)\3/g;

const segments = (path: string) => path.replace(/\/+$/, '').split('/').filter(Boolean);

/** Whether a route declared earlier takes every request a later one would: same method (or all), same shape. */
function catches(earlier: string[], later: string[]): boolean {
  if (earlier.length !== later.length || !earlier.some((s) => s.startsWith(':'))) return false;
  return earlier.every((s, i) => s.startsWith(':') || s === later[i]);
}

export async function routeCheck(ws: Workspace, part: { dir: string; name: string }, files: string[]): Promise<Problem[]> {
  const problems: Problem[] = [];
  for (const file of files.filter((f) => SOURCE.test(f) && !/[\\/](?:node_modules|dist|client)[\\/]/.test(f) && !/\.test\.[cm]?[jt]s$/.test(f))) {
    const text = await ws.readFile(file).catch(() => undefined);
    if (!text || !/\b(?:Router|express)\(\)/.test(text)) continue;
    const seen: { router: string; method: string; path: string; parts: string[]; line: number }[] = [];
    for (const m of text.matchAll(ROUTE)) {
      const [, router, method, , path] = m as unknown as [string, string, string, string, string];
      const line = text.slice(0, m.index).split('\n').length;
      const parts = segments(path);
      const before = seen.find((s) => s.router === router && (s.method === method || s.method === 'all') && catches(s.parts, parts) && s.path !== path);
      if (before) {
        const word = parts.find((p, i) => before.parts[i]!.startsWith(':') && !p.startsWith(':'));
        const verb = method.toUpperCase();
        problems.push({
          part: part.name,
          stage: 'routes',
          file: ws.relative(file),
          line,
          message: `${verb} ${path} is never reached: ${before.method.toUpperCase()} ${before.path} on line ${before.line} is declared first and catches it${word ? `, with "${word}" as its ${before.parts.find((p) => p.startsWith(':'))!.slice(1)}` : ''}. Move ${verb} ${path} above line ${before.line}.`,
        });
      }
      seen.push({ router, method, path, parts, line });
    }
  }
  return problems;
}
