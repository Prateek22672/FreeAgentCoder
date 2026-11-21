import { promises as fs } from 'node:fs';
import * as path from 'node:path';

/**
 * Elements a plain page's scripts look for that the page does not have. On 21 Nov a pet salon's app.js was written for a
 * page with #view-landing, #view-appointments and #nav-toggle; index.html had none of them, so the script stopped at the
 * first null, the page sat on "Loading…", and the agent found the eight missing ids one at a time over about 100 steps
 * and 2M tokens. Said once, all together, right after the write.
 */

/** Ids a script looks up: getElementById('x'), querySelector('#x'), querySelectorAll('#x'), $('#x'). */
const LOOKED_UP = /getElementById\(\s*['"`]([\w-]+)['"`]\s*\)|querySelector(?:All)?\(\s*['"`]#([\w-]+)['"`]\s*\)|\$\(\s*['"`]#([\w-]+)['"`]\s*\)/g;
/** Ids a page or a script makes: id="x" in markup or a template, el.id = 'x', setAttribute('id', 'x'). */
const MADE = /\bid\s*=\s*["']([\w-]+)["']|\.id\s*=\s*['"`]([\w-]+)['"`]|setAttribute\(\s*['"]id['"]\s*,\s*['"`]([\w-]+)['"`]/g;

export function missingIds(pages: string[], scripts: string[]): string[] {
  const made = new Set<string>();
  for (const text of [...pages, ...scripts]) for (const m of text.matchAll(MADE)) made.add((m[1] ?? m[2] ?? m[3])!);
  const missing: string[] = [];
  for (const text of scripts) {
    for (const m of text.matchAll(LOOKED_UP)) {
      const id = (m[1] ?? m[2] ?? m[3])!;
      if (!made.has(id) && !missing.includes(id)) missing.push(id);
    }
  }
  return missing;
}

/** Files a plain page is made of, in a folder and one level down (js/, scripts/), never node_modules. */
async function pageFiles(dir: string): Promise<{ pages: string[]; scripts: { name: string; text: string }[] }> {
  const pages: string[] = [];
  const scripts: { name: string; text: string }[] = [];
  const visit = async (folder: string, depth: number) => {
    for (const entry of await fs.readdir(folder, { withFileTypes: true }).catch(() => [])) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) {
        if (depth < 1 && !/^(?:node_modules|dist|build|\.git|\.next|\.vite)$/.test(entry.name)) await visit(full, depth + 1);
      } else if (/\.html?$/i.test(entry.name)) {
        pages.push(await fs.readFile(full, 'utf8').catch(() => ''));
      } else if (/\.m?js$/i.test(entry.name) && !/\.min\.js$/i.test(entry.name)) {
        scripts.push({ name: path.relative(dir, full).split(path.sep).join('/'), text: await fs.readFile(full, 'utf8').catch(() => '') });
      }
    }
  };
  await visit(dir, 0);
  return { pages, scripts };
}

/**
 * After a write to a plain page or its script (a folder with an .html file and no package.json): the ids its scripts
 * look for that no page or script makes, as one note for the tool result, or undefined.
 */
export async function pageIdNote(paths: string[]): Promise<string | undefined> {
  const dirs = [...new Set(paths.filter((p) => /\.(?:html?|m?js)$/i.test(p)).map((p) => path.dirname(p)))];
  for (const start of dirs) {
    // The page's own folder: the written file's, or its parent for js/app.js.
    for (const dir of [start, path.dirname(start)]) {
      const hasPackage = await fs.stat(path.join(dir, 'package.json')).then(() => true, () => false);
      if (hasPackage) break;
      const { pages, scripts } = await pageFiles(dir);
      if (!pages.length || !scripts.length) continue;
      const missing = missingIds(pages, scripts.map((s) => s.text));
      if (!missing.length) return undefined;
      const which = scripts.filter((s) => missingIds(pages, [s.text]).length).map((s) => s.name);
      return `The page has no element for ${missing.length === 1 ? 'this id' : `these ${missing.length} ids`} that ${which.join(', ')} look${which.length === 1 ? 's' : ''} up: ${missing.map((id) => `#${id}`).join(', ')}. Each is null when the script runs, and the script stops at the first one it uses (the page stays on "Loading…"). Add them to the page or change the script, all in one go, before checking the page again.`;
    }
  }
  return undefined;
}
