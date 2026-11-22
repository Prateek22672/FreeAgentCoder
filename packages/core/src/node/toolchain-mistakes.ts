import { existsSync, readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';

/**
 * Commands a model learned for an older version of a tool, refused before they
 * run with what works now. A real task spent most of its 513K tokens on
 * `npx tailwindcss init -p`: Tailwind CSS 4, what npm installs today, has no
 * init command and no config file, so npx answers "could not determine
 * executable to run" and the model kept trying variations.
 */

const TAILWIND_INIT = /(?:^|[\s;&|(])(?:npx|bunx|pnpm\s+(?:dlx|exec)|yarn(?:\s+dlx)?)\s+(?:-[-\w=]+\s+)*tailwindcss(@[\w.^~*-]+)?\s+init\b|(?:^|[\s;&|(])(?:\.\/)?(?:node_modules\/\.bin\/)?tailwindcss(?:\.cmd)?\s+init\b/i;
/** A leading `cd <dir> &&`: quoted, or bare with Git Bash's escaped spaces (`cd /c/Users/me/My\ App && …`). */
const CD_FIRST = /^\s*cd\s+("([^"]+)"|'([^']+)'|((?:\\[ ()'"&]|\S)+))\s*(?:&&|;)/;

/**
 * The folder a command's leading `cd` goes to, from `cwd`. A bare path keeps Git Bash's escapes (`My\ App`) and its
 * drive form (`/c/Users/…`, `/mnt/c/…`) on Windows: on 21 Nov `cd /c/Users/…/FreeAgentCoder\ release\ check && npx tsc`
 * was read as the folder "FreeAgentCoder\", so TypeScript looked not installed and the check was refused.
 */
export function cdTarget(command: string, cwd: string, platform: NodeJS.Platform = process.platform): string {
  const cd = CD_FIRST.exec(command);
  if (!cd) return cwd;
  let dir = cd[2] ?? cd[3] ?? cd[4]!.replace(/\\([ ()'"&])/g, '$1');
  if (platform === 'win32') {
    const drive = /^(?:\/mnt)?\/([a-zA-Z])(?=\/|$)/.exec(dir);
    if (drive) dir = `${drive[1]!.toUpperCase()}:${dir.slice(drive[0].length) || '/'}`;
  }
  return path.resolve(cwd, dir);
}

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

/**
 * A project scaffolder run by hand while create_project is on offer. A real
 * task ran `npm create vite@latest`, installed, then spent steps adding
 * Tailwind by hand and never had the design kit; create_project does all of it
 * in one step and proves the result builds.
 */
const HAND_SCAFFOLD =
  /(?:^|[\s;&|(])(?:npm\s+(?:create|init)\s+(?:vite|next-app|react-app)\b|(?:npx|bunx|pnpm\s+dlx|yarn\s+dlx)\s+(?:(?:--yes|-y)\s+)?create-(?:vite|next-app|react-app)\b|(?:yarn|pnpm|bun)\s+create\s+(?:vite|next-app|react-app)\b)/i;

const USE_CREATE_PROJECT =
  'Not run: use create_project to start a new project instead. It sets one up in a single step from a tested configuration and checks that it builds: kind react (Vite, React, TypeScript, Tailwind CSS 4, React Router and the design kit), kind next (Next.js), kind fullstack (that client plus an Express API and MongoDB), or kind static (plain HTML and CSS with the kit, nothing to install). Call create_project with the kind and a folder name.';

/**
 * create_project run as if it were an npm package. A real full-stack task that was not given the tool read "Start with
 * create_project kind fullstack" in its playbook and ran `npm create @freeagentcoder/create-project@latest packlight --
 * --kind fullstack`; it failed, and the agent wrote all 24 files by hand and paused at 1M tokens.
 */
const MADE_UP_STARTER =
  /(?:^|[\s;&|(])(?:npm\s+(?:create|init|exec|i|install)|npx|bunx|bun\s+create|pnpm\s+(?:create|dlx)|yarn\s+(?:create|dlx))\s+(?:-\S+\s+)*(?:@freeagentcoder\/\S*|@?create[-_]project\b)/i;
const STARTER_IS_A_TOOL = 'Not run: create_project is a FreeAgentCoder tool, not an npm package, so there is nothing to install or run. Call the create_project tool itself, with the kind and a folder name.';
const STARTER_NOT_HERE =
  'Not run: create_project is a FreeAgentCoder tool, not an npm package, and this task does not have it. Set the project up by hand as the playbook describes (npm create vite@latest for the client, then the server).';

/**
 * A login answered with something made up. A real task tried `vercel --token=test` and piped "test@test.com" into
 * surge to get past their logins, then cycled through four hosts. Only the user can log in.
 */
const MADE_UP_LOGIN = /--token[=\s]+["']?(?:test|fake|dummy|demo|x{3,}|placeholder|your[_-]?token|token|abc123|123456)["']?(?=\s|$)|\becho\s+["']?[\w.+-]+@(?:test|example|email)\.(?:com|org)["']?\s*\|/i;

/**
 * Every Node.js program on the computer stopped at once. A task ran `taskkill //F //IM node.exe` five times to free a
 * port and a database file its own server held: each also ended the person's other servers, editor tools and an AI
 * assistant's session, and the person approved it each time without knowing that.
 */
const NODE_NAME = String.raw`(?:node|nodejs|npm|npx|tsx|vite|nodemon)(?:\.exe)?`;
/** The name as a whole argument: `pkill -f "vite --port 5173"` names one server and is let through. */
const ALL_OF = String.raw`(?:"${NODE_NAME}"|'${NODE_NAME}'|${NODE_NAME})(?=[\s;&|]|$)`;
const KILL_ALL = new RegExp(
  [
    String.raw`\btaskkill\b[^\n;&|]*?[/-]{1,2}im\s+${ALL_OF}`,
    String.raw`\b(?:killall|pkill)\b(?:\s+-[\w-]+)*\s+${ALL_OF}`,
    String.raw`\b(?:stop-process|spps|kill)\b[^\n;&|]*?-name\s+${ALL_OF}`,
    String.raw`\bget-process\s+(?:-name\s+)?${ALL_OF}\s*\|\s*(?:stop-process|spps|kill)\b`,
    String.raw`\bwmic\s+process\s+where\s+["']?name\s*=\s*['"]?node\.exe['"]?[^\n]*\bdelete\b`,
  ].join('|'),
  'i',
);

export function killAllMistake(command: string): string | undefined {
  return KILL_ALL.test(command)
    ? 'Not run: that stops every Node.js program on this computer, not only this project\'s: the user\'s other servers, editor tools and assistants go with it. Stop what this task started with the process tool (action "stop" and the id it gave, such as p1); a dev server started again frees its own old port first, so nothing else is needed. A file that is "busy" or locked (a SQLite database) is held by this project\'s own server: stop that server with the process tool, then try again. If another program holds a port, tell the user which one (netstat -ano | findstr :5173 gives its PID) and ask before stopping it.'
    : undefined;
}

/**
 * The sqlite3 command line on a file Prisma does not use. A task ran `cd server && sqlite3 dev.db "SELECT * FROM User"`,
 * read "no such table: User", and rebuilt the database twice: Prisma's `file:./dev.db` is relative to
 * prisma/schema.prisma, so the database was server/prisma/dev.db, and server/dev.db an empty file beside it.
 */
const SQLITE_CLI = /(?:^|&&|;|\|\|)\s*sqlite3(?:\.exe)?\s+(?:-\S+\s+)*("([^"]+)"|'([^']+)'|([^\s"'-]\S*))/;
const SQLITE_FILE = /^\s*url\s*=\s*(?:"file:([^"]+)"|env\(\s*"(\w+)"\s*\))/m;

export function prismaSqliteMistake(command: string, cwd: string): string | undefined {
  const cli = SQLITE_CLI.exec(command);
  if (!cli) return undefined;
  const dir = cdTarget(command, cwd);
  const given = path.resolve(dir, cli[2] ?? cli[3] ?? cli[4]!);
  for (const schemaFile of [path.join(dir, 'prisma', 'schema.prisma'), path.join(dir, 'schema.prisma')]) {
    let schema: string;
    try {
      schema = readFileSync(schemaFile, 'utf8');
    } catch {
      continue;
    }
    if (!/provider\s*=\s*"sqlite"/.test(schema)) return undefined;
    const url = SQLITE_FILE.exec(schema);
    let target = url?.[1];
    if (!target && url?.[2]) {
      try {
        const env = readFileSync(path.join(dir, '.env'), 'utf8');
        target = new RegExp(`^\\s*${url[2]}\\s*=\\s*["']?file:([^"'\\s]+)`, 'm').exec(env)?.[1];
      } catch {
        return undefined;
      }
    }
    if (!target) return undefined;
    // Prisma reads a relative SQLite path from the schema's folder, not from where the command runs.
    const database = path.resolve(path.dirname(schemaFile), target);
    if (path.relative(database, given) === '') return undefined;
    try {
      readFileSync(database);
    } catch {
      return undefined;
    }
    const shown = path.relative(dir, database).replace(/\\/g, '/');
    return `Not run: that is not the database this app uses. Prisma's "file:${target}" is relative to ${path.relative(dir, schemaFile).replace(/\\/g, '/')}, so the database is ${shown}; ${path.relative(dir, given).replace(/\\/g, '/')} is another file, which is why it looks empty. Use sqlite3 ${shown} instead (a table named "User" is quoted: SELECT * FROM "User";), or npx prisma studio.`;
  }
  return undefined;
}

export function loginMistake(command: string): string | undefined {
  return MADE_UP_LOGIN.test(command)
    ? 'Not run: that is a made-up credential, and only the user can log in. Ask them to run the login once in the terminal (for Vercel: npx vercel login, which opens the browser), then deploy again. Do not try another host instead.'
    : undefined;
}

/** A scaffold command's new folder: `npm create vite@latest shop -- …`, `npx create-react-app shop`. */
const SCAFFOLD_TARGET = /\b(?:npm|pnpm|yarn|bun)\s+(?:create|init)\s+(?!-)\S+\s+(?:--\s+)?["']?([\w.@-]+)["']?|\bnpx\s+(?:(?:--yes|-y)\s+)?create-[\w-]+(?:@\S+)?\s+["']?([\w.-]+)["']?/i;

/**
 * A new project made inside the open folder under the open folder's own name: `npm create vite@latest test_fyx` run in
 * test_fyx made test_fyx/test_fyx, and the task then lost track of which one held the app (14 Nov). The open folder is
 * the project: it is made here.
 */
export function nestedProjectMistake(command: string, cwd: string): string | undefined {
  const match = SCAFFOLD_TARGET.exec(command);
  const target = match?.[1] ?? match?.[2];
  const here = path.basename(cwd);
  if (!target || target === '.' || target.toLowerCase() !== here.toLowerCase()) return undefined;
  return `Not run: you are already in ${here}, so this would make ${here}/${here}. The open folder is the project: make it here (create_project, or "." as the folder name), or give the new project a different name if it really belongs in a sub-folder.`;
}

export function scaffoldMistake(command: string, offered?: ReadonlySet<string>): string | undefined {
  if (MADE_UP_STARTER.test(command)) return offered?.has('create_project') ? STARTER_IS_A_TOOL : STARTER_NOT_HERE;
  return offered?.has('create_project') && HAND_SCAFFOLD.test(command) ? USE_CREATE_PROJECT : undefined;
}

/** `npx tsc` (not `npx -p typescript tsc`): with no TypeScript installed, npx fetches an unrelated old package called tsc. */
const NPX_TSC = /(?:^|&&|;|\|\|)\s*npx\s+(?:(?:--yes|-y)\s+)?tsc\b/;
const NAMES_TYPESCRIPT = /\s(?:-p|--package)[=\s]+typescript\b|\s--prefix[=\s]/;

/** Folders up to two levels down whose node_modules has TypeScript, for the note to point at. */
function typescriptFolders(root: string): string[] {
  const found: string[] = [];
  const look = (dir: string, depth: number) => {
    let entries: string[] = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name !== 'node_modules' && !e.name.startsWith('.')).map((e) => e.name);
    } catch {
      return;
    }
    for (const name of entries) {
      const sub = path.join(dir, name);
      if (existsSync(path.join(sub, 'node_modules', 'typescript', 'package.json'))) found.push(path.relative(root, sub).replace(/\\/g, '/'));
      else if (depth < 2) look(sub, depth + 1);
      if (found.length >= 4) return;
    }
  };
  look(root, 1);
  return found;
}

/** A tsc run that checks the folder's tsconfig.json as it is: no -p, --project, -b or --build. */
const TSC_PLAIN = /((?:^|&&|;|\|\|)\s*(?:npx\s+(?:(?:--yes|-y)\s+)?)?)tsc((?:\s+(?!-p\b|--project\b|-b\b|--build\b|\d?>)[^\s&;|>]+)*)(?=\s*(?:[&;|]|\d?>|$))/;

/** A tsconfig.json that checks no files itself and only points to others ("files": [], "references": […]), as Vite's does. */
export function referencesOnly(dir: string): boolean {
  try {
    const text = readFileSync(path.join(dir, 'tsconfig.json'), 'utf8');
    return /"files"\s*:\s*\[\s*\]/.test(text) && /"references"\s*:\s*\[\s*\{/.test(text) && !/"include"\s*:/.test(text);
  } catch {
    return false;
  }
}

/**
 * `tsc --noEmit` in a Vite project checks nothing: its tsconfig.json lists no files and only points to tsconfig.app.json
 * and tsconfig.node.json, so tsc finds nothing to check and exits 0 every time. On 15 Nov it passed six times in one
 * task while `npm run build` (tsc -b, which follows the references) failed each time, and the model rewrote whole files
 * blind for 1.5M tokens. Run as `tsc -b` instead, the check the build itself starts with, and say so.
 */
export function typecheckThatChecks(command: string, cwd: string): { command: string; note: string } | undefined {
  const plain = TSC_PLAIN.exec(command);
  if (!plain || !/--noEmit\b/.test(plain[2] ?? '')) return undefined;
  const dir = cdTarget(command, cwd);
  if (!referencesOnly(dir)) return undefined;
  const pretty = /--pretty(?:[=\s]+false)?\b/.exec(plain[2] ?? '')?.[0];
  const fixed = command.slice(0, plain.index) + `${plain[1]}tsc -b${pretty ? ` ${pretty}` : ''}` + command.slice(plain.index + plain[0].length);
  return {
    command: fixed,
    note: 'Ran `tsc -b` instead of `tsc --noEmit`: this tsconfig.json lists no files and only points to tsconfig.app.json and tsconfig.node.json, so `tsc --noEmit` here checks nothing and always passes. `tsc -b` is the check `npm run build` starts with; use it for types in this project.',
  };
}

/**
 * `npx serve -c <folder>`: -c names serve's configuration file, so serve looked for a file called like the folder and
 * stopped ("Could not read configuration from file …"). On 21 Nov it was started that way four times, then the agent
 * tried python's server, all to look at a plain index.html that check_page opens straight from disk.
 */
const SERVE_CONFIG = /\b(?:npx\s+(?:--yes\s+|-y\s+)?)?serve\s+(?:[^|;&]*?\s)?(?:-c|--config)\s+(?!\S*\.json\b)(\S+)/i;

export function serveMistake(command: string): string | undefined {
  const m = SERVE_CONFIG.exec(command);
  if (!m || !/\bserve\b/.test(command.slice(0, m.index + 12))) return undefined;
  return `Not run: serve's -c is its configuration file (a serve.json), not the folder to serve, so this stops with "Could not read configuration". To serve a folder: \`npx serve ${m[1]} -l 8080\` (background=true). For a plain page with no build, no server is needed at all: check_page opens the .html file from disk (give its path).`;
}

export function toolchainMistake(command: string, cwd: string): string | undefined {
  const serve = serveMistake(command);
  if (serve) return serve;
  if (NPX_TSC.test(command) && !NAMES_TYPESCRIPT.test(command)) {
    const dir = cdTarget(command, cwd);
    if (installedMajor(dir, 'typescript') === undefined) {
      const folders = typescriptFolders(dir);
      return (
        'Not run: TypeScript is not installed in this folder, so `npx tsc` would download an unrelated old package also called tsc and fail ("This is not the tsc command you are looking for"). ' +
        (folders.length
          ? `Type-check in the folder that has it: ${folders.map((f) => `\`cd ${f} && npx tsc --noEmit\``).join(' or ')}, or run its own build script (\`npm run build --prefix ${folders[0]}\`).`
          : 'Type-check in the folder whose package.json has typescript (`cd <folder> && npx tsc --noEmit`), or run its build script.')
      );
    }
  }
  const init = TAILWIND_INIT.exec(command);
  if (init) {
    const pinned = init[1] ? Number(init[1].replace(/^@[\^~]?/, '').split('.')[0]) : undefined;
    if (pinned !== undefined && Number.isFinite(pinned) && pinned < 4) return undefined;
    const dir = cdTarget(command, cwd);
    const major = installedMajor(dir, 'tailwindcss');
    if (major !== undefined && major < 4) return undefined;
    return TAILWIND_4;
  }
  return undefined;
}
