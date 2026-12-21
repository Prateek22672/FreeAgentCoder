/**
 * Fyx: everyday tasks done on this machine without an AI model.
 *
 * Zipping a folder, git chores, installing packages, running a script: these
 * have one right answer, so asking a model to work them out wastes minutes and
 * thousands of tokens. Fyx recognises them, plans the exact commands for this
 * platform and shell, and hands them to the same agent loop, so they show up as
 * ordinary command cards, ask the same permissions and can be stopped the same
 * way. Anything it is not sure about goes to the model as before.
 *
 * Pure: everything it needs about the project comes in through `FyxContext`.
 */

export type ShellKind = 'bash' | 'powershell' | 'sh' | 'cmd';

export interface FyxContext {
    platform: NodeJS.Platform;
    shell: ShellKind;
    /** Folder names at the project root. */
    dirs: string[];
    /** File names at the project root. */
    files: string[];
    packageManager?: 'npm' | 'pnpm' | 'yarn' | 'bun';
    /** Script names from the root package.json. */
    scripts: string[];
    git: boolean;
    /** Projects in folders one level down, for a repository whose app is not at the root. */
    subprojects?: { dir: string; packageManager: 'npm' | 'pnpm' | 'yarn' | 'bun'; scripts: string[]; dependencies?: string[]; installed?: boolean }[];
    /** The packages the root package.json depends on (and its dev dependencies), when there is one. */
    dependencies?: string[];
    /** Where this project's dev server is running now, if it is. */
    serving?: string;
    /** The project folder's own name ("new2"), which a request may use for the whole project. */
    name?: string;
    /** The port the project's dev server wants (5173 for Vite), when known. */
    devPort?: number;
    /** The dev servers running on this computer, when the request asks what is running. */
    running?: { url: string; project: string; tool: string }[];
    /** This chat, already written in full to `file` in the project, when the request asks for it as a file. */
    chatExport?: { file: string; turns: number };
}

export interface FyxStep {
    /** The command run_command runs; for a tool step, what it does in words (for tests and the log). */
    command: string;
    /** Long-running: dev servers and watchers. */
    background?: boolean;
    timeout?: number;
    /** A tool other than run_command (make_zip), called with `args`. */
    tool?: string;
    args?: Record<string, unknown>;
}

export interface FyxPlan {
    /** A short name for the kind of task, for counts and the panel. */
    kind: string;
    /** One line shown before the commands run. */
    intro: string;
    steps: FyxStep[];
    /** What to say when every step succeeded. */
    done: string;
    /** Open the app's preview when it is done ("open the link"). */
    open?: boolean;
}

/** Requests that ask for judgement, code or explanation go to the model, even if they mention a chore. */
const NEEDS_A_MODEL =
    // A question is not a chore: "still how much time to complete the project and run it locally" started the dev server.
    // Nor is a site's look: "a completely new look: different colours and fonts … Run it locally" only started it (21 Dec).
    /\bhow\s+(?:much|long|many|far)\b|\bstill\b|\bwhen\b|\b(?:is|are|did|has|have)\s+(?:it|you|this|the)\b|\bdone\s*\?|\b(fix|bug|error|why|explain|how (do|does|can|to)|implement|refactor|design|component|page|function|class|test cases?|write (a|an|the|some)|review|optimi[sz]e|improve|debug|migrate|convert .* to|translate|summari[sz]e|then|after that|and also)\b|\b(?:look|looks|colou?rs?|fonts?|ui|ux|theme|aesthetic|creative|re-?design|re-?style|makeover|animations?)\b/i;
const MAX_WORDS = 28;
/**
 * Signs that a message is not a chore: it hands over a path ("flutter zip is here: C:\\…\\flutter.zip" was
 * read as "zip the flutter folder" and made a 1.6 GB file), says where a file already is, or asks for a link.
 */
const NOT_A_CHORE = /(?<![A-Za-z])[A-Za-z]:[\\/]|\\\\|(?:^|\s)~?\/[\w.-]+\/|\b(?:link|url|localhost)\b|\b(?:zip|archive|installer|folder|file)\b[^.?!]{0,24}\b(?:is|was|are)\s+(?:here|there|at|in|on)\b/i;

/** Safe to put inside double quotes in bash, PowerShell and cmd. */
const SAFE_NAME = /^[\w.@+\-/ ]{1,120}$/;
const q = (value: string) => `"${value}"`;

function words(prompt: string): number {
    return prompt.trim().split(/\s+/).length;
}

/** Finds a folder the request names: exact, then without a trailing "s", then case-insensitive. */
function findDir(text: string, ctx: FyxContext): string | undefined {
    const lower = text.toLowerCase();
    // Dependency and tool folders are named to be left out or kept, not zipped on their own.
    const byLength = ctx.dirs.filter((d) => !HEAVY.includes(d)).sort((a, b) => b.length - a.length);
    for (const dir of byLength) {
        const name = dir.toLowerCase();
        const pattern = new RegExp(`(^|[\\s"'\`/])${escape(name)}s?([\\s"'\`/.,]|$)`);
        if (pattern.test(lower)) {return dir;}
    }
    return undefined;
}

function escape(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** A name the request gives its output: "named X", "called X", "as X", "into X.zip". */
function namedOutput(text: string): string | undefined {
    const pattern = /\b(?:named|called|as|into|to)\s+["'`]?([\w.@+\-]+?)(?:\.zip)?["'`]?(?=\s+(?:file|archive|zip|in|inside)\b|[\s.,!]*$)/gi;
    for (const match of text.matchAll(pattern)) {
        const name = match[1];
        if (name && !/^(a|an|the|zip|file|archive|this|current|folder|here)$/i.test(name)) {return name;}
    }
    return undefined;
}

const HEAVY = ['node_modules', '.git', '.venv', 'venv', '__pycache__', '.next', '.turbo'];

/**
 * Never in an archive meant to be shared: the editor's own files, secrets and curl's saved sign-ins. Zips already in
 * the folder stay in (4 Dec: aws-ml's data came as 2.8 GB of .zip files); make_zip leaves out only the one it writes.
 */
const PRIVATE = ['.freeagentcoder', '.env', '.env.local', '.env.*.local', '.env.production', '.env.development', 'cookies*.txt'];
const SECRETS = PRIVATE.filter((name) => name.startsWith('.env'));

/** "make a zip", "zip it", "create a zip file": the project itself. */
const BARE_ZIP = /^(?:please\s+|pls\s+)?(?:(?:can|could)\s+you\s+)?(?:make|create|creat|craete|give\s+me|do|build)?\s*(?:a\s+|the\s+)?zip(?:\s+(?:file|it|this|archive|of\s+it|of\s+everything))?\s*[.!?]*$/i;

/**
 * "delete the zip", "delete packlight.zip", "remove the dist folder": something at the project root, deleted as a
 * plain delete, which goes to the trash and comes back with Undo. "delete the curret the packlight zip" was read as
 * a zip request and made a new zip instead.
 */
const DELETE = /^(?:please\s+|pls\s+)?(?:(?:can|could)\s+you\s+)?(?:delete|remove|erase|trash|get\s+rid\s+of)\s+(.+?)\s*[.!]*$/i;
const FILLER = /\b(?:the|that|this|these|those|current|curret|currnet|old|my|our|file|files|folder|directory|dir|please|pls|now|it)\b/gi;

function deletePlan(text: string, ctx: FyxContext): FyxPlan | undefined {
    const asked = DELETE.exec(text.trim())?.[1];
    if (!asked) {return undefined;}
    const what = asked.replace(FILLER, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    const entries = [...ctx.files, ...ctx.dirs];
    let target = entries.find((name) => name.toLowerCase() === what);
    if (!target && /\bzips?\b/.test(what)) {
        // "the zip", "the packlight zip": the one zip there is, or the one starting with the name given.
        const base = what.replace(/\bzips?\b/, '').trim();
        const zips = ctx.files.filter((name) => /\.zip$/i.test(name) && (!base || name.toLowerCase().startsWith(base)));
        target = zips.length === 1 ? zips[0] : undefined;
    }
    if (!target || !SAFE_NAME.test(target) || target === '.git' || /^\.env/i.test(target)) {return undefined;}
    return { kind: 'delete', intro: `Deleting ${target}.`, steps: [{ command: `rm -rf ${q(target)}` }], done: `Deleted ${target}. Undo changes brings it back.` };
}

function zipPlan(text: string, ctx: FyxContext): FyxPlan | undefined {
    if (!/\b(zip|compress|archive)\b/i.test(text) || /\b(unzip|extract|decompress|delete|remove|erase|trash)\b/i.test(text)) {return undefined;}
    const whole = /\b(this|the|current|whole|entire)\s+(project|folder|directory|repo|workspace)\b|\beverything\b/i.test(text) || BARE_ZIP.test(text.trim());
    // "new2 zip" in the folder new2: the project, by its own name ("new2 zip" went to a model).
    // Spaces, hyphens and underscores alike: "make a zip file for the new test-2" in new-test-2 went to a model, which
    // zipped node_modules for minutes (15 Nov).
    const loose = (value: string) => ` ${value.toLowerCase().replace(/[\s_\-"'`.,!?]+/g, ' ').trim()} `;
    const named = !!ctx.name && SAFE_NAME.test(ctx.name) && loose(text).includes(loose(ctx.name));
    const dir = findDir(text, ctx) ?? (whole || named ? '.' : undefined);
    if (!dir || !SAFE_NAME.test(dir)) {return undefined;}
    const rootName = ctx.name && SAFE_NAME.test(ctx.name) && !/[\\/]/.test(ctx.name) ? ctx.name : undefined;
    const base = namedOutput(text) ?? (dir === '.' ? (rootName ?? 'project') : dir);
    if (!SAFE_NAME.test(base)) {return undefined;}
    const out = `${base}.zip`;
    const keepAll = /\binclud(e|ing)\b.*\b(node_modules|everything|all files|\.git)\b|\bwith node_modules\b/i.test(text);
    const keepSecrets = /\binclud(e|ing)\b.*\.env\b|\bwith\s+(?:the\s+)?\.env\b/i.test(text);
    const skipped = [
        keepAll ? '' : ' Left out node_modules, .git and other rebuildable folders; say "include node_modules" to keep them.',
        keepSecrets ? '' : ' Left out .env files (they hold secrets).',
    ].join('');
    const what = dir === '.' ? 'the project' : dir;
    // Inside, one folder named after the project. Zipping "." stored every entry as "./client/…", and Windows opened
    // that zip as empty ("there is no files inside the new2.zip?"). make_zip names the top folder after the folder.
    const top = dir === '.' && rootName ? rootName : dir;
    // make_zip, not a shell zip (4 Dec): tar was cut off at its 10-minute limit on a 59 GB folder and gave no progress.
    // It leaves out the heavy folders and secrets by itself; keep_all with a list leaves out only what is still wanted out.
    const args: Record<string, unknown> = { folder: dir, output: out };
    if (keepAll || keepSecrets) {
        args.keep_all = true;
        args.exclude = [...(keepAll ? [] : HEAVY), ...PRIVATE.filter((name) => !keepSecrets || !SECRETS.includes(name))];
    }
    return {
        kind: 'zip',
        intro: `Zipping ${what} into ${out}.`,
        steps: [{ command: `make_zip ${q(dir)} into ${q(out)}`, tool: 'make_zip', args }],
        done: `Zipped ${what} into ${out}, in this folder, and checked that it opens; it opens to the folder ${top}.${skipped}`,
    };
}

function unzipPlan(text: string, ctx: FyxContext): FyxPlan | undefined {
    if (!/\b(unzip|extract|decompress)\b/i.test(text)) {return undefined;}
    const file = ctx.files.find((f) => /\.zip$/i.test(f) && text.toLowerCase().includes(f.toLowerCase().replace(/\.zip$/, '')));
    if (!file || !SAFE_NAME.test(file)) {return undefined;}
    const target = /\b(?:into|to|in)\s+(?:a\s+folder\s+(?:named|called)\s+)?["'`]?([\w.@+\-]+)["'`]?\s*(?:folder)?\s*$/i.exec(text)?.[1];
    const dest = target && SAFE_NAME.test(target) && target.toLowerCase() !== file.toLowerCase() ? target : file.replace(/\.zip$/i, '');
    const mkdir = `node -e ${q(`require('fs').mkdirSync('${dest}',{recursive:true})`)}`;
    const command =
        ctx.platform === 'win32' || ctx.platform === 'darwin'
            ? `${ctx.platform === 'win32' ? 'C:/Windows/System32/tar.exe' : 'tar'} -x -f ${q(file)} -C ${q(dest)}`
            : `unzip -q -o ${q(file)} -d ${q(dest)}`;
    return { kind: 'unzip', intro: `Extracting ${file} into ${dest}.`, steps: [{ command: mkdir }, { command, timeout: 600 }], done: `Extracted ${file} into ${dest}.` };
}

function quoted(text: string): string | undefined {
    return /["“'`]([^"”'`]{1,200})["”'`]/.exec(text)?.[1]?.trim();
}

/** A commit message the request spells out: in quotes, or after "message", "saying" or a colon. */
function commitMessage(text: string): string | undefined {
    const message = quoted(text) ?? /\b(?:message|saying|msg)\s*:?\s+(.{2,200})$/i.exec(text)?.[1] ?? /:\s*(.{2,200})$/.exec(text)?.[1];
    const clean = message?.trim().replace(/[.]+$/, '');
    return clean && !/["`$\\]/.test(clean) ? clean : undefined;
}

const BRANCH = /^[\w.\-/]{1,100}$/;

function gitPlan(text: string, ctx: FyxContext): FyxPlan | undefined {
    const t = text.toLowerCase();
    const clone = /\b(clone|fork)\b.*?(https?:\/\/github\.com\/[\w.\-]+\/[\w.\-]+?)(?:\.git)?(?:\s|$)/i.exec(text);
    if (clone) {
        const url = clone[2]!;
        if (/\bfork\b/i.test(text)) {
            return {
                kind: 'git-fork',
                intro: `Forking ${url} to your GitHub account and cloning your fork.`,
                steps: [{ command: `gh repo fork ${q(url)} --clone`, timeout: 300 }],
                done: `Forked ${url} and cloned your fork here. This uses the GitHub CLI (gh); if it is not installed, get it from cli.github.com and sign in with "gh auth login".`,
            };
        }
        return { kind: 'git-clone', intro: `Cloning ${url}.`, steps: [{ command: `git clone ${q(url)}`, timeout: 600 }], done: `Cloned ${url}.` };
    }
    if (!/\bgit\b|\bcommit\b|\bpush\b|\bpull\b|\bbranch(es)?\b|\bstash\b|\bcheckout\b|\bwhat('s| has)? changed\b|\bstatus\b/.test(t)) {return undefined;}
    // A new repository, a named folder, a URL or public/private is the agent's job (it has the github tool). 4 Dec:
    // "create a new repo named aws and push the aws-ml folder" became a plain `git push` of the workspace's own repo.
    const aboutRepo = /https?:\/\/|git@|\b(?:new|create|creat|make|making)\b[^.?!]*\brepo(?:sitory)?\b|\brepo(?:sitory)?\b[^.?!]*\b(?:named|called)\b|\b(?:public|private|visibility)\b/i.test(text);
    const pushesAFolder = /\bpush/i.test(text) && (/\bfolder\b|\bdirectory\b/i.test(text) || !!findDir(text, ctx));
    if (aboutRepo || pushesAFolder) {
        return undefined;
    }
    if (!ctx.git && !/\bgit init\b|\binit(ialise|ialize)? (a )?(git|repo)/.test(t)) {
        return undefined;
    }
    if (/\bgit init\b|\binit(ialise|ialize)? (a )?(git|repo)/.test(t)) {
        return { kind: 'git-init', intro: 'Starting a git repository here.', steps: [{ command: 'git init' }], done: 'Started a git repository in this folder.' };
    }
    if (/\bcommit\b/.test(t)) {
        const message = commitMessage(text);
        if (!message) {return undefined;} // Writing the message needs the model.
        const steps: FyxStep[] = [{ command: 'git add -A' }, { command: `git commit -m ${q(message)}` }];
        const push = /\bpush\b/.test(t);
        if (push) {steps.push({ command: 'git push', timeout: 300 });}
        return {
            kind: push ? 'git-commit-push' : 'git-commit',
            intro: push ? 'Committing every change and pushing it.' : 'Committing every change.',
            steps,
            done: push ? `Committed every change as "${message}" and pushed it.` : `Committed every change as "${message}".`,
        };
    }
    if (/\bpush\b/.test(t) && !/\bforce\b/.test(t)) {return { kind: 'git-push', intro: 'Pushing this branch.', steps: [{ command: 'git push', timeout: 300 }], done: 'Pushed this branch.' };}
    if (/\bpull\b/.test(t)) {return { kind: 'git-pull', intro: 'Pulling the latest changes.', steps: [{ command: 'git pull', timeout: 300 }], done: 'Pulled the latest changes.' };}
    const branchName = /\b(?:branch|checkout|switch(?: to)?)\s+(?:called\s+|named\s+)?["'`]?([\w.\-/]+)["'`]?\s*$/i.exec(text)?.[1];
    if (/\b(new|create|make)\b.*\bbranch\b/.test(t) && branchName && BRANCH.test(branchName)) {
        return { kind: 'git-branch', intro: `Creating the branch ${branchName}.`, steps: [{ command: `git switch -c ${q(branchName)}` }], done: `Created and switched to ${branchName}.` };
    }
    if (/\b(switch|checkout|change|go)\b.*\bbranch\b|\bswitch to\b|\bcheckout\b/.test(t) && branchName && BRANCH.test(branchName) && !/^(branch|the|a)$/.test(branchName)) {
        return { kind: 'git-switch', intro: `Switching to ${branchName}.`, steps: [{ command: `git switch ${q(branchName)}` }], done: `Switched to ${branchName}.` };
    }
    if (/\b(list|show|which|what)\b.*\bbranch(es)?\b/.test(t)) {return { kind: 'git-branches', intro: 'Listing branches.', steps: [{ command: 'git branch -a' }], done: 'Those are the branches, with the current one starred.' };}
    if (/\bstash\b/.test(t)) {
        const pop = /\b(pop|apply|restore|bring back|unstash)\b/.test(t);
        return pop
            ? { kind: 'git-stash-pop', intro: 'Restoring the last stash.', steps: [{ command: 'git stash pop' }], done: 'Restored the last stash.' }
            : { kind: 'git-stash', intro: 'Stashing the current changes.', steps: [{ command: 'git stash push -u' }], done: 'Stashed the current changes, including new files. Say "pop the stash" to bring them back.' };
    }
    if (/\b(status|what changed|what('s| has) changed|changes)\b/.test(t)) {return { kind: 'git-status', intro: 'Checking what changed.', steps: [{ command: 'git status --short --branch' }], done: 'That is what changed since the last commit.' };}
    if (/\b(log|history|last|recent)\b.*\bcommits?\b|\bgit log\b/.test(t)) {return { kind: 'git-log', intro: 'Showing recent commits.', steps: [{ command: 'git log --oneline -n 15' }], done: 'Those are the 15 most recent commits.' };}
    return undefined;
}

type PackageManager = NonNullable<FyxContext['packageManager']>;

interface Project {
    /** "." for the root, otherwise the folder it lives in. */
    dir: string;
    pm: PackageManager;
    scripts: string[];
    /** Its packages, when known. */
    dependencies?: string[];
    /** Its node_modules is there: false when it was never installed. */
    installed?: boolean;
}

/** Which project a request means: one it names, else the root one, else the only one in a subfolder. */
function projectFor(text: string, ctx: FyxContext): Project | undefined {
    const subs = (ctx.subprojects ?? []).map((p) => ({ dir: p.dir, pm: p.packageManager, scripts: p.scripts, dependencies: p.dependencies, installed: p.installed }));
    const named = subs.find((p) => new RegExp(`(^|[\\s"'\`/])${escape(p.dir.toLowerCase())}([\\s"'\`/.,]|$)`).test(text.toLowerCase()));
    if (named) {return named;}
    if (ctx.packageManager) {return { dir: '.', pm: ctx.packageManager, scripts: ctx.scripts, dependencies: ctx.dependencies, installed: ctx.dirs.includes('node_modules') };}
    return subs.length === 1 ? subs[0] : undefined;
}

/** The command for `args` in a project, run from the root: every package manager can point at a folder, in any shell. */
function inProject(project: Project, args: string): string {
    if (project.dir === '.') {return `${project.pm} ${args}`;}
    const at = q(project.dir);
    switch (project.pm) {
        case 'npm':
            return `npm --prefix ${at} ${args}`;
        case 'pnpm':
            return `pnpm --dir ${at} ${args}`;
        case 'yarn':
            return `yarn --cwd ${at} ${args}`;
        case 'bun':
            return `bun --cwd ${at} ${args}`;
    }
}

function packagePlan(text: string, ctx: FyxContext): FyxPlan | undefined {
    const project = projectFor(text, ctx);
    if (!project) {return undefined;}
    const { pm } = project;
    const where = project.dir === '.' ? '' : ` in ${project.dir}`;
    const t = text.toLowerCase();
    const add = pm === 'npm' ? 'install' : 'add';
    const remove = pm === 'npm' ? 'uninstall' : 'remove';
    if (/\b(install|add)\b/.test(t) && /\b(dependencies|deps|packages|node[_ ]modules|requirements)\b/.test(t) && !/\b(add|install)\s+(the\s+)?(package|library|dependency)\s+\w/.test(t)) {
        return { kind: 'install', intro: `Installing dependencies${where} with ${pm}.`, steps: [{ command: inProject(project, 'install'), timeout: 600 }], done: `Installed the dependencies${where} with ${pm}.` };
    }
    const devClause = /\s+(?:as\s+(?:a\s+)?dev(?:elopment)?\s+dependenc(?:y|ies)|to\s+(?:the\s+)?dev\s+dependencies)\s*$/i;
    const devAsked = devClause.test(text);
    const named = /\b(install|add|uninstall|remove)\s+(?:the\s+)?(?:(?:package|library|dependency|dev dependency)\s+)?((?:@?[\w.\-]+\/)?[\w.\-]+(?:@[\w.\-^~]+)?(?:\s*,?\s*(?:and\s+)?(?:@?[\w.\-]+\/)?[\w.\-]+(?:@[\w.\-^~]+)?)*)\s*(?:as a dev(?:elopment)? dependency|to (?:the )?(?:project|dev dependencies))?\s*$/i.exec(
        text.trim().replace(devClause, ''),
    );
    if (named) {
        const removing = /^(uninstall|remove)$/i.test(named[1]!);
        const names = named[2]!.split(/\s*,\s*|\s+and\s+|\s+/).filter((n) => n && !/^(the|package|packages|library|dependency)$/i.test(n));
        // Package names only: an ordinary word means this is a sentence about the code, for the model.
        const ordinary = /^(a|an|some|new|my|our|this|that|it|to|for|with|in|on|feature|page|button|login|logout|form|support|function|component|api|route|test|tests|file|files|folder)$/i;
        if (!names.length || names.length > 6 || names.some((n) => ordinary.test(n) || !/^(@?[\w.\-]+\/)?[\w.\-]+(@[\w.\-^~]+)?$/.test(n))) {return undefined;}
        // Only what the project really has is removed: "remove unused imports" ran `npm uninstall unused imports`,
        // which "worked" and left the code as it was. A request that says "package" is taken at its word.
        const saysPackage = /\b(?:uninstall|package|packages|library|dependency|dependencies)\b/i.test(text);
        const has = (n: string) => project.dependencies?.some((d) => d.toLowerCase() === n.replace(/(?!^)@.*$/, '').toLowerCase());
        if (removing && !saysPackage && !names.every(has)) {return undefined;}
        const dev = !removing && devAsked ? (pm === 'npm' ? ' --save-dev' : ' -D') : '';
        const list = names.join(' ');
        return {
            kind: removing ? 'remove-package' : 'add-package',
            intro: `${removing ? 'Removing' : 'Adding'} ${list}${where} with ${pm}.`,
            steps: [{ command: inProject(project, `${removing ? remove : add} ${list}${dev}`), timeout: 600 }],
            done: `${removing ? 'Removed' : 'Added'} ${list}.`,
        };
    }
    // "can you run again", "run it", "restart the server": the project's dev server, as plainly as "run the website".
    const local =
        /\b(run|start|launch|serve|open|spin up|fire up|boot)\b.*\b(website|site|app|project|server|frontend|front end|backend|back end|locally|local ?host)\b/.test(t) ||
        /\b(?:run|start|restart|rerun|re-run|relaunch)\s+(?:it|this|that|again|it\s+again|the\s+(?:project|server|dev\s+server|site))\b|\b(?:restart|rerun)\b/.test(t);
    const script = /\b(?:run|start|launch|serve)\b\s*(?:the\s+)?(dev|start|build|test|tests|lint|format|preview|typecheck|check)?\b/.exec(t);
    if (script || local) {
        const asked = script?.[1] === 'tests' ? 'test' : script?.[1];
        const wanted = asked ?? (local || /\b(start|launch|serve)\b/.test(t) ? (project.scripts.includes('dev') ? 'dev' : 'start') : undefined);
        if (!wanted || !project.scripts.includes(wanted)) {return undefined;}
        const background = wanted === 'dev' || wanted === 'start' || wanted === 'preview';
        const args = pm === 'npm' ? (wanted === 'test' || wanted === 'start' ? wanted : `run ${wanted}`) : `run ${wanted}`;
        // Never installed (14 Nov: "run it" started Vite in a folder with no node_modules, it failed to load its config,
        // and Fyx said it was running): its packages go in first.
        const install = project.installed === false && (project.dependencies?.length ?? 0) > 0 ? [{ command: inProject(project, 'install'), timeout: 600 }] : [];
        return {
            kind: `run-${wanted}`,
            intro: background ? `${install.length ? `Installing its packages, then starting` : 'Starting'} ${wanted}${where} in the background.` : `${install.length ? 'Installing its packages, then running' : 'Running'} ${wanted}${where}.`,
            steps: [...install, { command: inProject(project, args), background, timeout: background ? undefined : 600 }],
            done: background
                ? `Started ${wanted}${where} in the background; it keeps running while you work.`
                : `Ran ${wanted}${where}.`,
        };
    }
    return undefined;
}

/** File chores through Node, which behaves the same in every shell. Deleting is left to the model and its safety checks. */
function filePlan(text: string, ctx: FyxContext): FyxPlan | undefined {
    const node = (code: string) => `node -e ${q(code)}`;
    const make = /\b(?:create|make|add)\s+(?:a\s+)?(?:new\s+)?(folder|directory|file)\s+(?:named\s+|called\s+)?["'`]?([\w.\-/@+]+)["'`]?\s*$/i.exec(text.trim());
    if (make) {
        const name = make[2]!;
        if (!SAFE_NAME.test(name) || name.includes('..')) {return undefined;}
        const folder = /folder|directory/i.test(make[1]!);
        return folder
            ? { kind: 'mkdir', intro: `Creating the folder ${name}.`, steps: [{ command: node(`require('fs').mkdirSync('${name}',{recursive:true})`) }], done: `Created the folder ${name}.` }
            : {
                  kind: 'touch',
                  intro: `Creating the file ${name}.`,
                  steps: [{ command: node(`const f=require('fs'),p=require('path');f.mkdirSync(p.dirname('${name}'),{recursive:true});f.writeFileSync('${name}','',{flag:'a'})`) }],
                  done: `Created the empty file ${name}.`,
              };
    }
    const move = /\b(rename|move|copy|duplicate)\s+["'`]?([\w.\-/@+ ]+?)["'`]?\s+(?:to|into|as)\s+["'`]?([\w.\-/@+]+)["'`]?\s*$/i.exec(text.trim());
    if (move) {
        const [, verb, from, to] = move as unknown as [string, string, string, string];
        const known = [...ctx.dirs, ...ctx.files].some((n) => n.toLowerCase() === from.toLowerCase().split('/')[0]);
        if (!known || !SAFE_NAME.test(from) || !SAFE_NAME.test(to) || from.includes('..') || to.includes('..')) {return undefined;}
        const copying = /copy|duplicate/i.test(verb);
        return {
            kind: copying ? 'copy' : 'move',
            intro: `${copying ? 'Copying' : 'Moving'} ${from} to ${to}.`,
            steps: [{ command: node(copying ? `require('fs').cpSync('${from}','${to}',{recursive:true,errorOnExist:true,force:false})` : `require('fs').renameSync('${from}','${to}')`) }],
            done: `${copying ? 'Copied' : 'Moved'} ${from} to ${to}.`,
        };
    }
    return undefined;
}

function infoPlan(text: string, ctx: FyxContext): FyxPlan | undefined {
    const t = text.toLowerCase();
    if (/\b(todo|todos|fixme)\b/.test(t) && /\b(find|list|show|search|where)\b/.test(t) && ctx.git) {
        return { kind: 'todos', intro: 'Finding TODO and FIXME notes.', steps: [{ command: 'git grep -n -I -E "TODO|FIXME"' }], done: 'Those are the TODO and FIXME notes in tracked files.' };
    }
    if (/\b(count|how many)\b.*\blines\b/.test(t)) {
        const script =
            "const f=require('fs'),p=require('path');const skip=new Set(['node_modules','.git','dist','build','.next','.venv','venv','__pycache__']);const by={};let n=0;(function w(d){for(const e of f.readdirSync(d,{withFileTypes:true})){if(skip.has(e.name))continue;const x=p.join(d,e.name);if(e.isDirectory())w(x);else{const ext=p.extname(e.name)||e.name;if(!/^\\.(js|jsx|ts|tsx|mjs|cjs|py|java|kt|go|rs|rb|php|cs|cpp|c|h|swift|dart|vue|svelte|css|scss|html|sql|sh)$/.test(ext))continue;const c=f.readFileSync(x,'utf8').split('\\n').length;by[ext]=(by[ext]||0)+c;n+=c}}})('.');for(const[k,v]of Object.entries(by).sort((a,b)=>b[1]-a[1]))console.log(k.padEnd(8),v);console.log('total   ',n)";
        return { kind: 'count-lines', intro: 'Counting lines of code.', steps: [{ command: `node -e ${q(script)}` }], done: 'Those are the lines of code by language, leaving out dependencies and build output.' };
    }
    if (/\b(biggest|largest|heaviest)\b.*\b(files?|folders?)\b|\b(folder|project|directory)\s+size\b|\bhow big\b/.test(t)) {
        const script =
            "const f=require('fs'),p=require('path');function s(x){const st=f.lstatSync(x);if(!st.isDirectory())return st.size;let t=0;for(const e of f.readdirSync(x))t+=s(p.join(x,e));return t}const r=f.readdirSync('.').map(e=>[e,s(e)]).sort((a,b)=>b[1]-a[1]);for(const[e,b]of r.slice(0,15))console.log((b/1048576).toFixed(1).padStart(9)+' MB  '+e);console.log('total '+(r.reduce((a,x)=>a+x[1],0)/1048576).toFixed(1)+' MB')";
        return { kind: 'sizes', intro: 'Measuring what takes up space.', steps: [{ command: `node -e ${q(script)}`, timeout: 300 }], done: 'Those are the biggest items in this folder.' };
    }
    return undefined;
}

/** "open the link", "open lick", "show me the site", "where is the link": the running app, opened. */
const OPEN_REQUEST =
    /^(?:(?:can|could|will)\s+you\s+|please\s+|pls\s+)?(?:open|show|view|see|give\s+me|share|send|where\s+is|whats|what\s+is)\s+(?:me\s+)?(?:it|(?:the|my|this|that)\s+(?:local\s+)?(?:link|lick|url|site|website|preview|app|page|portfolio|project|address)|(?:link|lick|url|site|website|preview|app|page|portfolio|address))(?:\s+(?:again|now|please|pls|locally|link|in\s+(?:the\s+)?browser))*\s*[.!?]*$/i;

/** "links?", "link pls", "url?", "where is it running": the address, asked with one word (33K tokens went to a model for it). */
const BARE_LINK = /^(?:the\s+|my\s+|app\s+|site\s+|website\s+)?(?:links?|lick|urls?|localhost|address)\s*(?:please|pls|plz)?\s*[?.!]*$|^(?:where(?:'s|\s+is)\s+it\s+running|(?:which|what)\s+port)\s*[?.!]*$/i;

/** "link?", "open it", "where is it running": the address of the app, asked in a word. */
export function asksForTheLink(prompt: string): boolean {
    const text = prompt.trim().replace(/\s+/g, ' ');
    return OPEN_REQUEST.test(text) || BARE_LINK.test(text);
}

/** What serves pages (Vite, Next.js…), as against an API, among the running servers' tools. */
const PAGE_TOOL = /\b(?:vite|next|nuxt|astro|svelte|angular|webpack|parcel|react|remix|gatsby|expo|flutter|static)\b/i;

/**
 * This project's app among the servers running on the computer: one whose project ("packlight · client") names this
 * folder or a project in it, its page before its API, or else the only page server running.
 */
function runningHere(ctx: FyxContext): string | undefined {
    const servers = (ctx.running ?? []).filter((server) => /^https?:/i.test(server.url));
    const ours = new Set([ctx.name, ...(ctx.subprojects ?? []).map((p) => p.dir)].filter(Boolean).map((n) => n!.toLowerCase()));
    const here = servers.filter((server) => server.project.toLowerCase().split(/\s*·\s*/).some((part) => ours.has(part)));
    const pages = (list: typeof servers) => list.filter((server) => PAGE_TOOL.test(server.tool));
    const pick = pages(here)[0] ?? here[0] ?? (pages(servers).length === 1 ? pages(servers)[0] : undefined);
    return pick?.url;
}

function openPlan(text: string, ctx: FyxContext): FyxPlan | undefined {
    if (!asksForTheLink(text)) {return undefined;}
    // What this chat started, or else what is running on the computer for this project (a dev server whose address
    // came late was not known, and "link?" went to a model for two minutes).
    const serving = ctx.serving ?? runningHere(ctx);
    if (serving) {
        return { kind: 'open', intro: `Opening ${serving}.`, steps: [], done: `It is running at ${serving}; the preview is open.`, open: true };
    }
    // Nothing running yet: start it, then open it.
    const run = packagePlan('run the website locally', ctx);
    return run?.kind === 'run-dev' || run?.kind === 'run-start' ? { ...run, open: true } : undefined;
}

/**
 * "stop the old server", "close port 5173", "free the ports": whatever listens on those ports is stopped, on the
 * user's word (it may be a server FreeAgentCoder did not start, so only when asked). Ports named in the request,
 * else the project's dev port (and the next five, for "ports" or "servers").
 */
function stopPortPlan(text: string, ctx: FyxContext): FyxPlan | undefined {
    const t = text.toLowerCase();
    if (!/\b(?:stop|kill|close|free|end|shut\s*down|clear)\b/.test(t) || !/\b(?:ports?|servers?|dev\s+servers?|old\s+(?:tasks?|servers?|apps?)|previous\s+(?:tasks?|servers?|ports?))\b/.test(t)) {return undefined;}
    const named = [...t.matchAll(/\b(\d{4,5})\b/g)].map((m) => Number(m[1])).filter((n) => n >= 1024 && n < 65_536);
    const plural = /\b(?:ports|servers|all|every|previous|old)\b/.test(t);
    const ports = named.length ? [...new Set(named)] : ctx.devPort ? Array.from({ length: plural ? 6 : 1 }, (_, i) => ctx.devPort! + i) : [];
    if (!ports.length || ports.length > 10) {return undefined;}
    const list = ports.join(',');
    const script =
        `const {execSync}=require('child_process');const ports=[${list}];const win=process.platform==='win32';const found=[];` +
        `if(win){for(const l of execSync('netstat -ano').toString().split(/\\r?\\n/)){const c=l.trim().split(/\\s+/);const port=+String(c[1]||'').split(':').pop();if(c[0]==='TCP'&&c[3]==='LISTENING'&&ports.includes(port)&&+c[4]>0)found.push([port,c[4]])}}` +
        `else{for(const p of ports){try{for(const id of execSync('lsof -t -nP -iTCP:'+p+' -sTCP:LISTEN').toString().trim().split(/\\s+/))if(id)found.push([p,id])}catch(e){}}}` +
        `const done=new Set();for(const [port,id] of found){if(done.has(id))continue;done.add(id);try{win?execSync('taskkill /PID '+id+' /T /F',{stdio:'ignore'}):process.kill(+id);console.log('Stopped process '+id+' on port '+port)}catch(e){console.log('Could not stop process '+id+' on port '+port)}}` +
        `if(!found.length)console.log('Nothing was listening on port '+ports.join(', '))`;
    return {
        kind: 'stop-ports',
        intro: `Stopping what listens on port ${ports.join(', ')}.`,
        steps: [{ command: `node -e ${q(script)}` }],
        done: `Port ${ports.join(', ')} ${ports.length === 1 ? 'is' : 'are'} free now, so the next start uses ${ports[0]}.`,
    };
}

const PLANNERS = [deletePlan, zipPlan, unzipPlan, gitPlan, stopPortPlan, packagePlan, filePlan, infoPlan];

/** A plan when the request is one Fyx can do on its own, otherwise undefined and the model takes it. */
/** "what's running", "show running ports", "which servers are running", "running links": the list, with no model. */
const RUNNING_REQUEST =
    /^(?:(?:can|could)\s+you\s+)?(?:show|list|see|check|give\s+me|tell\s+me|what(?:'s|\s+is|\s+are)|which)?\s*(?:me\s+)?(?:the\s+|all\s+(?:the\s+)?|my\s+)?(?:running|open|active|current|live)\s+(?:ports?|servers?|dev\s+servers?|apps?|links?|urls?|sites?)(?:\s+(?:and|with)\s+(?:their\s+)?(?:links?|ports?|urls?))?(?:\s+(?:now|here|locally))?\s*[?.!]*$|^(?:what(?:'s|\s+is|\s+are)|which\s+(?:ports?|servers?|apps?)\s+(?:are|is))\s+(?:running|open|live)(?:\s+(?:now|here|locally|on\s+(?:my|this)\s+(?:computer|machine|pc|laptop)))?\s*[?.!]*$/i;

/**
 * The same question asked as people ask it: "any ports are opened now?" and "any ports are live?" went to a model,
 * which said it could not see the computer, while the app ran on 5173 and 4000.
 */
const RUNNING_QUESTION = [
    /^(?:are\s+)?(?:there\s+)?any\s+(?:ports?|servers?|dev\s+servers?|apps?)\s+(?:are\s+|is\s+)?(?:open(?:ed)?|running|live|active|up|listening|in\s+use)(?:\s+(?:now|right\s+now|here|locally|on\s+(?:my|this)\s+(?:computer|machine|pc|laptop)))?\s*[?.!]*$/i,
    /^(?:any|are\s+there\s+any)\s+(?:open|live|running|active)\s+(?:ports?|servers?)(?:\s+(?:now|right\s+now))?\s*[?.!]*$/i,
    /^(?:is|are)\s+(?:my|the|this|our)\s+(?:app|server|site|website|project|dev\s+server|backend|frontend|api|client)s?\s+(?:running|live|up|open|still\s+running)(?:\s+(?:now|right\s+now|locally))?\s*[?.!]*$/i,
    /^what(?:'s|\s+is)\s+(?:running|open|live)\s+on\s+(?:localhost|(?:my|this)\s+(?:computer|machine|pc|laptop))\s*[?.!]*$/i,
    /^which\s+ports?\s+(?:are|is)\s+(?:open(?:ed)?|in\s+use|running|live|used|being\s+used|listening)(?:\s+(?:now|right\s+now))?\s*[?.!]*$/i,
];

function isRunningAsk(text: string): boolean {
    const asked = text.trim().replace(/\s+/g, ' ');
    return RUNNING_REQUEST.test(asked) || RUNNING_QUESTION.some((pattern) => pattern.test(asked));
}

export function asksWhatIsRunning(prompt: string): boolean {
    return isRunningAsk(prompt);
}

function runningPlan(text: string, ctx: FyxContext): FyxPlan | undefined {
    if (!ctx.running || !isRunningAsk(text)) {return undefined;}
    // A table: three things about each, read down as well as across. A "|" in a name would break its row.
    const cell = (text: string) => text.replace(/\|/g, '/');
    const done = ctx.running.length
        ? `Running on this computer:\n\n| Address | Project | Tool |\n| --- | --- | --- |\n${ctx.running.map((server) => `| ${server.url} | ${cell(server.project)} | ${cell(server.tool)} |`).join('\n')}\n\nOpen or stop each one from the green "running" button at the bottom of the chat.`
        : 'No dev server is running on this computer.';
    return { kind: 'running', intro: 'Checking what runs on this computer.', steps: [], done };
}

/**
 * "give this hole chat history into a .txt", "export the chat as markdown". A model only sees its own folded notes of a
 * long chat, so it wrote 61 lines of them as "the entire conversation"; the editor has every message and step.
 */
const CHAT_EXPORT =
    /^(?:(?:can|could|will)\s+you\s+|please\s+|pls\s+)?(?:give|save|export|put|write|copy|convert|turn|make|dump|download|store|create|get)\b(?:\s+(?:me|us|out))?(?:\s+(?:a|the|this|that|our|my|all|whole|hole|full|entire|complete|of))*\s+(?:chats?|conversations?|transcripts?)\b/i;
const AS_FILE = /\b(?:txt|text|\.?md|markdown|files?|documents?|export|download)\b/i;

/** The format a request wants this chat in, when it asks for the chat as a file. */
export function wantsChatExport(prompt: string): 'txt' | 'md' | undefined {
    const text = prompt.trim();
    if (!CHAT_EXPORT.test(text) || !AS_FILE.test(text) || text.includes('\n')) {return undefined;}
    return /\b(?:\.?md|markdown)\b/i.test(text) ? 'md' : 'txt';
}

function chatExportPlan(text: string, ctx: FyxContext): FyxPlan | undefined {
    if (!ctx.chatExport || !wantsChatExport(text)) {return undefined;}
    const { file, turns } = ctx.chatExport;
    return {
        kind: 'chat-export',
        intro: `Saving this chat as ${file}.`,
        steps: [],
        done: `Saved the whole chat as ${file} in this folder: ${turns} request${turns === 1 ? '' : 's'}, with every reply and step.`,
    };
}

export function planFyx(prompt: string, ctx: FyxContext): FyxPlan | undefined {
    const text = prompt.trim().replace(/\s+/g, ' ');
    if (!text || text.includes('\n')) {return undefined;}
    const chat = chatExportPlan(text, ctx) ?? runningPlan(text, ctx);
    if (chat) {return chat;}
    // Opening the app is asked with words ("link", "localhost") that send other requests to the model.
    const open = openPlan(text, ctx);
    if (open) {return open;}
    if (words(text) > MAX_WORDS || NEEDS_A_MODEL.test(text) || NOT_A_CHORE.test(text)) {return undefined;}
    for (const planner of PLANNERS) {
        const plan = planner(text, ctx);
        if (plan) {return plan;}
    }
    return undefined;
}
