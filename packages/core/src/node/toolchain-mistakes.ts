import { readFileSync } from 'node:fs';
import * as path from 'node:path';

/**
 * Commands a model learned for an older version of a tool, refused before they
 * run with what works now. A real task spent most of its 513K tokens on
 * `npx tailwindcss init -p`: Tailwind CSS 4, what npm installs today, has no
 * init command and no config file, so npx answers "could not determine
 * executable to run" and the model kept trying variations.
 */

const TAILWIND_INIT = /(?:^|[\s;&|(])(?:npx|bunx|pnpm\s+(?:dlx|exec)|yarn(?:\s+dlx)?)\s+(?:-[-\w=]+\s+)*tailwindcss(@[\w.^~*-]+)?\s+init\b|(?:^|[\s;&|(])(?:\.\/)?(?:node_modules\/\.bin\/)?tailwindcss(?:\.cmd)?\s+init\b/i;
const CD_FIRST = /^\s*cd\s+("([^"]+)"|'([^']+)'|(\S+))\s*(?:&&|;)/;

const TAILWIND_4 =
  'Not run: `tailwindcss init` exists only in Tailwind CSS 3. Tailwind CSS 4, which npm installs now, has no init command and needs no tailwind.config.js or postcss.config.js. ' +
  'In a Vite project: `npm install -D tailwindcss @tailwindcss/vite`, add `import tailwindcss from "@tailwindcss/vite"` and `tailwindcss()` to the plugins in vite.config.ts, and put `@import "tailwindcss";` as the first line of the main CSS file (src/index.css). ' +
  'Theme colours and fonts go in that CSS file under `@theme { --color-brand: #...; }`. Then use the classes. Only if the project must stay on Tailwind 3, install `tailwindcss@3` first.';

/** The major version of a package installed in `dir` or a parent folder, if any. */
function installedMajor(dir: string, name: string): number | undefined {
  let current = dir;
  for (let i = 0; i < 6; i++) {
    try {
      const pkg = JSON.parse(readFileSync(path.join(current, 'node_modules', name, 'package.json'), 'utf8')) as { version?: string };
      const major = Number(String(pkg.version ?? '').split('.')[0]);
      return Number.isFinite(major) ? major : undefined;
    } catch {
      const parent = path.dirname(current);
      if (parent === current) return undefined;
      current = parent;
    }
  }
  return undefined;
}

export function toolchainMistake(command: string, cwd: string): string | undefined {
  const init = TAILWIND_INIT.exec(command);
  if (init) {
    const pinned = init[1] ? Number(init[1].replace(/^@[\^~]?/, '').split('.')[0]) : undefined;
    if (pinned !== undefined && Number.isFinite(pinned) && pinned < 4) return undefined;
    const cd = CD_FIRST.exec(command);
    const dir = cd ? path.resolve(cwd, cd[2] ?? cd[3] ?? cd[4] ?? '.') : cwd;
    const major = installedMajor(dir, 'tailwindcss');
    if (major !== undefined && major < 4) return undefined;
    return TAILWIND_4;
  }
  return undefined;
}
