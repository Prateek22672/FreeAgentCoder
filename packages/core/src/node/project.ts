import { existsSync, promises as fs } from 'node:fs';
import * as path from 'node:path';

/** Instruction files other agents use too, so existing repos work out of the box. */
export const INSTRUCTION_FILES = ['AGENTS.md', 'AGENTIC.md', 'CLAUDE.md', '.github/copilot-instructions.md', '.cursorrules'];

const MAX_INSTRUCTIONS = 12_000;

async function instructionsIn(dir: string): Promise<{ name: string; content: string } | null> {
  for (const name of INSTRUCTION_FILES) {
    try {
      const content = await fs.readFile(path.join(dir, name), 'utf8');
      if (content.trim()) return { name, content: content.length > MAX_INSTRUCTIONS ? `${content.slice(0, MAX_INSTRUCTIONS)}\n…(truncated)` : content };
    } catch {
      // not present
    }
  }
  return null;
}

export async function loadProjectInstructions(root: string): Promise<{ file: string; content: string } | null> {
  const own = await instructionsIn(root);
  if (own) return { file: own.name, content: own.content };
  // A project made in a folder of the one open (create_project's "spendwise/"): its AGENTS.md, when it is the only one.
  const folders = (await fs.readdir(root, { withFileTypes: true }).catch(() => []))
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules')
    .slice(0, 40);
  const found: { folder: string; name: string; content: string }[] = [];
  for (const e of folders) {
    if (!existsSync(path.join(root, e.name, 'package.json')) || !existsSync(path.join(root, e.name, 'AGENTS.md'))) continue;
    const notes = await instructionsIn(path.join(root, e.name));
    if (notes) found.push({ folder: e.name, ...notes });
  }
  if (found.length !== 1) return null;
  const { folder, name, content } = found[0]!;
  return { file: `${folder}/${name}`, content: `(For the project in ${folder}/: its paths are inside that folder.)\n\n${content}` };
}

export function isGitRepo(root: string): boolean {
  let dir = path.resolve(root);
  for (;;) {
    if (existsSync(path.join(dir, '.git'))) return true;
    const parent = path.dirname(dir);
    if (parent === dir) return false;
    dir = parent;
  }
}

export const INIT_PROMPT = `Create an AGENTS.md file in the project root that will help AI coding agents work in this repository. First explore: read the README, package/dependency manifests, build and test configuration, and a few representative source files. Then write a concise AGENTS.md (under ~60 lines) covering:
- What the project is, in one or two sentences.
- How to install, build, run, test and lint it (exact commands).
- The layout: the important folders and what lives where.
- Code conventions that aren't obvious from a quick look (style, patterns, libraries to use or avoid).
- Gotchas: environment variables, generated files not to edit, anything surprising.
Only include what you verified in the code. If AGENTS.md already exists, improve it instead of replacing useful content.`;
