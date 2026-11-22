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

/** The icon fix's result, with the router fix applied to its content too. */
export async function withRouterImports<T extends { content: string }>(ws: Workspace, abs: string, fixed: T): Promise<T & { router: boolean }> {
  const router = await fixRouterImports(ws, abs, fixed.content);
  return { ...fixed, content: router.content, router: router.fixed };
}

export function routerNote(found: { router?: boolean }): string {
  return found.router ? ' Its imports from react-router-dom now come from react-router: this project has React Router 7, where everything is in react-router, and no react-router-dom.' : '';
}
