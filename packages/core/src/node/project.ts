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

/**
 * Rules people bring from other agents (the Cline / Roo / Kilo study, 14 Nov), read in this order: Cline's `.clinerules`
 * (a file or a folder) and `.cline/rules/`, Roo's `.roo/rules/` (else `.roorules`), Kilo's `.kilocode/rules/` and
 * `.kilo/rules/`, Cursor's `.cursor/rules/`, `.windsurfrules`, and Copilot's `.github/instructions/`. File and folder
 * names are conventions, not code: nothing is owed for them.
 */
const RULE_SOURCES: { path: string; folder: boolean; unless?: string }[] = [
  // The dot-agents convention, shared by every agent: its rules, and its memory (what was done, decided, and is next),
  // which FreeAgentCoder also writes when a task stops before it is finished (the owner, 22 Nov).
  { path: '.agents/rules.md', folder: false },
  { path: '.agents/rules', folder: true },
  { path: '.agents/memory', folder: true },
  { path: '.clinerules', folder: false },
  { path: '.clinerules', folder: true },
  { path: '.cline/rules', folder: true },
  { path: '.roo/rules', folder: true },
  { path: '.roorules', folder: false, unless: '.roo/rules' },
  { path: '.kilocode/rules', folder: true },
  { path: '.kilo/rules', folder: true },
  { path: '.cursor/rules', folder: true },
  { path: '.windsurfrules', folder: false },
  { path: '.github/instructions', folder: true },
];
const RULE_FILE = /\.(?:md|mdc|markdown|txt)$/i;

/** Front matter a rule may start with: Cline's `paths:`, Cursor's `globs:` and `alwaysApply:`, Copilot's `applyTo:`. */
function ruleBody(text: string): { body: string; appliesTo?: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) return { body: text.trim() };
  const meta = m[1]!;
  const always = /^alwaysApply:\s*true\s*$/im.test(meta);
  const globs = /^(?:paths|globs|applyTo):\s*(.+)$/im.exec(meta)?.[1]?.replace(/^["'[]|["'\]]$/g, '').trim();
  // A rule for some files only is kept, with where it applies: deciding per task would change the system prompt,
  // which is sent the same on every step (for the cache).
  return { body: text.slice(m[0].length).trim(), appliesTo: !always && globs && globs !== '**' && globs !== '**/*' ? globs : undefined };
}

async function filesUnder(dir: string, depth = 0): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  const out: string[] = [];
  for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, e.name);
    // Cline's workflows are run on request, not followed always.
    if (e.isDirectory() && depth < 3 && e.name !== 'workflows') out.push(...(await filesUnder(full, depth + 1)));
    else if (e.isFile() && RULE_FILE.test(e.name)) out.push(full);
  }
  return out;
}

/** The rules files in a project, in order, without repeats, within one cap: they are sent with every step. */
export async function projectRules(root: string, cap = MAX_INSTRUCTIONS): Promise<{ files: string[]; content: string } | null> {
  const seen = new Set<string>();
  const parts: string[] = [];
  const files: string[] = [];
  let size = 0;
  for (const source of RULE_SOURCES) {
    if (source.unless && existsSync(path.join(root, source.unless))) continue;
    const at = path.join(root, source.path);
    const stat = await fs.stat(at).catch(() => undefined);
    if (!stat || stat.isDirectory() !== source.folder) continue;
    for (const file of source.folder ? await filesUnder(at) : [at]) {
      const text = await fs.readFile(file, 'utf8').catch(() => '');
      const { body, appliesTo } = ruleBody(text);
      if (!body || seen.has(body)) continue;
      seen.add(body);
      const name = path.relative(root, file).replace(/\\/g, '/');
      const part = `### ${name}${appliesTo ? ` (when working on ${appliesTo})` : ''}\n${body}`;
      if (size + part.length > cap) {
        parts.push(`(…more rules in ${name} and after it were left out: they are over the ${cap.toLocaleString('en-US')}-character cap.)`);
        files.push(name);
        return { files, content: parts.join('\n\n') };
      }
      size += part.length;
      parts.push(part);
      files.push(name);
    }
  }
  return parts.length ? { files, content: parts.join('\n\n') } : null;
}

export async function loadProjectInstructions(root: string): Promise<{ file: string; content: string } | null> {
  const own = await instructionsIn(root);
  // Rules from other agents' folders come after the instructions file, inside the same cap.
  const rules = await projectRules(root, Math.max(2_000, MAX_INSTRUCTIONS - (own?.content.length ?? 0))).catch(() => null);
  if (own || rules) {
    const label = [own?.name, rules ? `${rules.files.length} rules file${rules.files.length === 1 ? '' : 's'} (${rules.files.slice(0, 3).join(', ')}${rules.files.length > 3 ? '…' : ''})` : undefined].filter(Boolean).join(' + ');
    const content = [own?.content, rules ? `## Rules from this project's other agent files\n\n${rules.content}` : undefined].filter(Boolean).join('\n\n');
    return { file: label, content };
  }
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
