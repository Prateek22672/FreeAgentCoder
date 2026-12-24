import type { Workspace } from '../workspace/types';

/**
 * An import from react-router-dom in a project that has React Router 7 (react-router) and not the older package: every
 * name it had is in react-router now, so the import is given that package. On 22 Nov a release check's build failed on
 * "react-router-dom", and the model installed the old package beside the new one.
 */
export async function fixRouterImports(ws: Workspace, abs: string, content: string): Promise<{ content: string; fixed: boolean }> {
  if (!/['"]react-router-dom['"]/.test(content) || !/\.[cm]?[jt]sx?$/i.test(abs)) return { content, fixed: false };
  let dir = ws.dirname(abs);
  for (let i = 0; i < 5; i++) {
    const text = await ws.readFile(ws.join(dir, 'package.json')).catch(() => undefined);
    if (text !== undefined) {
      let deps: Record<string, unknown> = {};
      try {
        const pkg = JSON.parse(text) as { dependencies?: Record<string, unknown>; devDependencies?: Record<string, unknown> };
        deps = { ...pkg.dependencies, ...pkg.devDependencies };
      } catch {
        return { content, fixed: false };
      }
      if (!deps['react-router'] || deps['react-router-dom']) return { content, fixed: false };
      return { content: content.replace(/(['"])react-router-dom\1/g, '$1react-router$1'), fixed: true };
    }
    const up = ws.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return { content, fixed: false };
}

/**
 * What, in a file of a React Router app, loads a whole new page instead of changing screen: setting window.location to a
 * path, a plain <a href="/…">, or a redirect component made by hand on window.location. The built app then opens on
 * "Not found" (15 Dec: the shop upgrade wrote its own <Navigate> this way, and the dev server hid it).
 */
export function pageReloads(path: string, content: string): string | undefined {
  if (!/\.[cm]?[jt]sx?$/i.test(path) || !/['"]react-router(?:-dom)?['"]/.test(content)) return undefined;
  const moved = /\blocation(?:\.href)?\s*=(?!=)|\blocation\.(?:assign|replace)\(/;
  const toPath = /\blocation(?:\.href)?\s*=\s*['"`]\/(?!\/)[^'"`]|\blocation\.(?:assign|replace)\(\s*['"`]\/(?!\/)[^'"`]/.test(content);
  const ownRedirect = /\b(?:function|const)\s+(?:Navigate|Redirect)\b/.test(content) && moved.test(content);
  if (toPath || ownRedirect) return 'it sets window.location to change screen';
  return /<a\b[^>]*\shref=(["'])\/(?!\/)[^"'.]+\1/.test(content) ? 'it links to a screen with a plain <a href="/…">' : undefined;
}

/** How to put it right, said the same at the write and at the end. */
export const ROUTE_INSTEAD = 'That loads a whole new page, so the built app opens on "Not found": change screens with <Navigate>, <Link> or useNavigate() from react-router.';

/** The icon fix's result, with the router fix applied to its content too. */
export async function withRouterImports<T extends { content: string }>(ws: Workspace, abs: string, fixed: T): Promise<T & { router: boolean; reload?: string }> {
  const router = await fixRouterImports(ws, abs, fixed.content);
  return { ...fixed, content: router.content, router: router.fixed, reload: pageReloads(abs, router.content) };
}

export function routerNote(found: { router?: boolean; reload?: string }): string {
  const imports = found.router ? ' Its imports from react-router-dom now come from react-router: this project has React Router 7, where everything is in react-router, and no react-router-dom.' : '';
  return imports + (found.reload ? ` Fix this: ${found.reload}. ${ROUTE_INSTEAD}` : '');
}
