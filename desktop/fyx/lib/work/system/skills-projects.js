'use strict';

/**
 * Your projects and apps (category 5), and installing what a project is missing (9).
 */

const nodePath = require('path');
const { scoreRules, projectHint, ago, day } = require('./words');
const { findProjects, pickProjects, checkProject, applyFix } = require('./projects');
const { gitState, diffStats, commitsSince } = require('./git');
const { recentEditorFiles, homes } = require('./vscode');
const { recentFiles } = require('./lnk');

const now = (ctx) => (ctx.now ? ctx.now() : Date.now());
const short = (p, folder) => (folder && p.toLowerCase().startsWith(folder.toLowerCase()) ? p.slice(folder.length).replace(/^\\+/, '') : p);

/** One line about a project's git: "main · 3 not committed · last commit "Fix cart" 2 h ago". */
function gitLine(g, ctx) {
    if (!g || !g.repo) {
        return 'not a git project';
    }
    if (g.gitMissing) {
        return 'git is not installed, so its history is not known';
    }
    if (g.broken) {
        return `its git repository is damaged (${g.broken})`;
    }
    const bits = [g.detached ? 'no branch (detached HEAD)' : g.branch || 'no branch'];
    const open = (g.files || []).length;
    bits.push(open ? `${open} file${open === 1 ? '' : 's'} not committed` : 'everything committed');
    if (g.noCommits) {
        bits.push('no commits yet');
    } else if (g.last) {
        bits.push(`last commit "${g.last.subject}" ${g.last.at ? ago(g.last.at, now(ctx)) : ''}`.trim());
    }
    if (g.ahead) {
        bits.push(`${g.ahead} not pushed`);
    }
    return bits.join(' · ');
}

/** The project a request means: the named one, else the one used last (optionally preferring one with changes). */
async function oneProject(ctx, hint, { preferChanges = false } = {}) {
    const found = await findProjects(ctx, { limit: 12, hint });
    let list = pickProjects(found.list, hint);
    if (hint && !list.length) {
        return { error: `I couldn't find a project called "${hint}" among your recent ones${found.list.length ? ` (${found.list.slice(0, 4).map((p) => p.name).join(', ')}…)` : ''}`, notes: found.notes };
    }
    if (!list.length) {
        return { error: "I couldn't find any recent projects", notes: found.notes };
    }
    if (preferChanges && !hint) {
        for (const p of list.slice(0, 6)) {
            const g = await gitState(ctx, p.folder);
            if (g.files && g.files.length) {
                return { project: p, git: g, notes: found.notes };
            }
        }
    }
    list = list.slice(0, 1);
    return { project: list[0], git: await gitState(ctx, list[0].folder), notes: found.notes };
}

// ---------------------------------------------------------------------------------------------------------------

const continueWork = {
    id: 'continue-where-i-left-off',
    category: 5,
    title: 'Continue where you left off',
    examples: ['continue where I left off', 'open my last project', 'what was I working on?', 'resume yesterday’s work', 'kal wala project kholo'],
    match(text) {
        const score = scoreRules(text, [
            { all: [/\b(?:continue|resume|carry on|pick up|get back)\b/, /\b(?:where|left|last|work|working|project|coding|yesterday|session)\b/], score: 0.9 },
            { all: [/\bwhere (?:i|we) (?:left|stopped|was)\b/], score: 0.92 },
            { all: [/\b(?:continue|resume) (?:on|with|working on|coding on)\b/], not: [/\b(?:form|download|upload|video|reading)\b/], score: 0.82 },
            { all: [/\b(?:open|start|reopen)\b/, /\b(?:last|recent|previous|yesterday)\b/, /\b(?:project|work|session|workspace|vscode|code)\b/], score: 0.85 },
            { all: [/\bwhat (?:was|am) i (?:working|doing)\b/], score: 0.85 },
            { all: [/\byesterday\b/, /\bproject\b/, /\bopen\b/], score: 0.8 },
        ]);
        return score ? { score, params: { project: projectHint(text) } } : null;
    },
    async plan(params, ctx) {
        const pick = await oneProject(ctx, params.project);
        if (pick.error) {
            return { summary: pick.error, details: pick.notes.slice(0, 3), needsOk: false };
        }
        const { project, git } = pick;
        const files = await recentEditorFiles(ctx, project, { limit: 3 });
        if (files.length < 3) {
            const recentDir = ctx.recentDir || ((ctx.env || process.env).APPDATA && nodePath.join((ctx.env || process.env).APPDATA, 'Microsoft', 'Windows', 'Recent'));
            const inside = project.folder.toLowerCase().replace(/\\?$/, '\\');
            const fromLnk = recentDir ? (await recentFiles(ctx, recentDir, { limit: 60, maxRead: 400 })).map((r) => r.path).filter((p) => p.toLowerCase().startsWith(inside)) : [];
            for (const f of fromLnk) {
                if (files.length >= 3) {
                    break;
                }
                if (files.some((x) => x.toLowerCase() === f.toLowerCase())) {
                    continue;
                }
                try {
                    if ((await ctx.fs.stat(f)).isFile()) {
                        files.push(f);
                    }
                } catch {
                    // Deleted since.
                }
            }
        }
        if (files.length < 3 && git.files) {
            // Last resort: the files with work not committed yet are usually what was being worked on.
            for (const f of git.files.filter((x) => x.kind !== 'deleted')) {
                const full = nodePath.join(project.folder, f.path);
                if (files.length < 3 && !files.some((x) => x.toLowerCase() === full.toLowerCase())) {
                    try {
                        if ((await ctx.fs.stat(full)).isFile()) {
                            files.push(full);
                        }
                    } catch {
                        // A folder of new files.
                    }
                }
            }
        }
        const hasVsCode = typeof ctx.hasVsCode === 'boolean' ? ctx.hasVsCode : (await homes(ctx)).length > 0;
        const lastUsed = project.lastUsed ? `last used ${ago(project.lastUsed, now(ctx))}` : 'used recently';
        const details = [`${project.name}: ${lastUsed}`, gitLine(git, ctx)];
        if (files.length) {
            details.push(`You had open: ${files.map((f) => short(f, project.folder)).join(', ')}`);
        } else {
            details.push('No recent files are known for it');
        }
        if (!hasVsCode) {
            details.push("VS Code isn't installed, so I'll open the folder in File Explorer");
        }
        const n = files.length;
        const summary = hasVsCode ? `Open ${project.name} in VS Code${n ? ` and its ${n === 1 ? 'most recent file' : `${n} most recent files`}` : ''}` : `Open ${project.name}'s folder`;
        const session = `Last session: ${project.name}, ${lastUsed}. ${gitLine(git, ctx)}.${files.length ? ` Open then: ${files.map((f) => nodePath.win32.basename(f)).join(', ')}.` : ''}`;
        return {
            summary,
            details,
            changes: [],
            // Opening changes nothing, but it is the action asked for: the yes opens it (lib/work/index.js runs only then).
            needsOk: true,
            open: hasVsCode ? { kind: 'vscode', folder: project.folder, files } : { kind: 'folder', path: project.folder },
            output: { kind: 'text', text: session },
        };
    },
    async run(plan, ctx) {
        if (!plan.open) {
            return { ok: false, summary: plan.summary };
        }
        if (typeof ctx.open !== 'function') {
            return { ok: false, summary: 'Opening apps is not available here' };
        }
        const r = (await ctx.open(plan.open)) || {};
        return r.ok === false ? { ok: false, summary: `I couldn't open it: ${r.error || 'unknown reason'}` } : { ok: true, summary: plan.summary.replace(/^Open/, 'Opened'), done: 1 };
    },
};

// ---------------------------------------------------------------------------------------------------------------

async function fixPlan(ctx, hint, { only } = {}) {
    const found = await findProjects(ctx, { limit: hint ? 12 : 8, hint });
    const list = pickProjects(found.list, hint);
    if (hint && !list.length) {
        return { error: `I couldn't find a project called "${hint}"`, notes: found.notes };
    }
    const rows = [];
    for (const p of list.slice(0, 8)) {
        const { problems } = await checkProject(ctx, p.folder);
        for (const pr of problems) {
            if (!only || only.includes(pr.id)) {
                rows.push({ project: p, problem: pr });
            }
        }
    }
    return { rows, checked: list.slice(0, 8), notes: found.notes };
}

async function runFixes(plan, ctx) {
    const picked = Array.isArray(plan.picked) ? new Set(plan.picked) : null;
    const todo = (plan.changes || []).filter((c) => c.op === 'fix' && (!picked || picked.has(c.id)));
    // One install per folder, even if two problems point at it.
    const seen = new Set();
    const lines = [];
    let done = 0;
    const failed = [];
    const undo = [];
    for (const c of todo) {
        const key = `${c.fix.kind}|${(c.fix.folder || c.fix.path || '').toLowerCase()}`;
        if (seen.has(key)) {
            continue;
        }
        seen.add(key);
        const r = await applyFix(ctx, c.fix);
        lines.push(`${c.project}: ${r.text}`);
        if (r.ok) {
            done++;
            undo.push(...(r.undo || []));
        } else {
            failed.push({ change: c, error: r.text });
        }
        for (const l of r.lines || []) {
            if (!r.ok) {
                lines.push(`   ${l}`);
            }
        }
    }
    if (!todo.length) {
        return { ok: false, summary: 'Nothing was chosen to fix' };
    }
    return { ok: failed.length === 0, summary: failed.length ? `${done} fixed, ${failed.length} did not work` : `Fixed ${done}`, done, failed, undo, output: { kind: 'text', text: lines.join('\n') } };
}

const health = {
    id: 'project-health',
    category: 5,
    title: 'Check your projects for problems',
    examples: ['check my projects', 'project health', 'is anything wrong with packlight?', 'why won’t my project run', 'scan my repos for problems'],
    match(text) {
        const score = scoreRules(text, [
            { all: [/\bprojects? health\b|\bhealth (?:check|of)\b.*\bprojects?\b/], score: 0.95 },
            { all: [/\b(?:check|scan|look at|audit|inspect)\b/, /\bprojects?\b/], not: [/\bport\b|\bdisk\b|\bserver\b/], score: 0.85 },
            { all: [/\b(?:anything|something|what s?|whats) (?:wrong|broken)\b/, /\b(?:project|repo|code|app)\b/], score: 0.85 },
            { all: [/\b(?:anything|something|whats|what s|what is) (?:wrong|broken) (?:with|in)\b/], not: [/\b(?:laptop|computer|system|internet|wifi|disk|port|server|download)\b/], score: 0.75 },
            { all: [/\bprojects?\b/, /\b(?:not|wont|won t|doesnt|cant)\b/, /\b(?:run|start|build|work|compile)\b/], not: [/\bserver\b/], score: 0.75 },
        ]);
        return score ? { score, params: { project: projectHint(text) } } : null;
    },
    async plan(params, ctx) {
        const r = await fixPlan(ctx, params.project);
        if (r.error) {
            return { summary: r.error, details: r.notes.slice(0, 3), needsOk: false };
        }
        if (!r.checked.length) {
            return { summary: "I couldn't find any projects to check", details: r.notes.slice(0, 3), needsOk: false };
        }
        if (!r.rows.length) {
            return { summary: `${r.checked.length === 1 ? r.checked[0].name : `Your ${r.checked.length} recent projects`} look${r.checked.length === 1 ? 's' : ''} fine`, details: r.checked.map((p) => `${p.name}: no problems found`), needsOk: false, changes: [] };
        }
        const changes = r.rows.map((x, i) => ({ op: 'fix', id: `${i}`, project: x.project.name, problem: x.problem.id, fix: x.problem.fix }));
        const projects = new Set(r.rows.map((x) => x.project.folder)).size;
        return {
            summary: `Found ${r.rows.length} problem${r.rows.length === 1 ? '' : 's'} in ${projects} project${projects === 1 ? '' : 's'}`,
            details: r.rows.slice(0, 8).map((x) => `${x.project.name}: ${x.problem.what} → ${x.problem.fix.label}`),
            changes: changes.filter((c) => c.fix.needsOk),
            needsOk: changes.some((c) => c.fix.needsOk),
            output: { kind: 'table', columns: ['Project', 'Problem', 'Fix'], rows: r.rows.map((x) => [x.project.name, x.problem.what, x.problem.fix.label]) },
        };
    },
    run: runFixes,
};

const NEEDS = ['no-node-modules', 'stale-node-modules', 'old-lockfile', 'no-venv'];

const missingDeps = {
    id: 'missing-dependencies',
    category: 9,
    title: 'Install what a project is missing',
    examples: ['install missing packages', 'cannot find module react', 'npm install in packlight', 'ModuleNotFoundError: No module named flask', 'dependencies missing'],
    match(text) {
        const score = scoreRules(text, [
            { all: [/\b(?:install|missing|reinstall|get)\b/, /\b(?:dependencies|dependency|packages|modules|node_modules|requirements)\b/], score: 0.9 },
            { all: [/\bcannot find module\b|\bmodule not found\b|\bmodulenotfounderror\b|\bno module named\b|\berr_module_not_found\b/], score: 0.92 },
            { all: [/\bnpm (?:i|install|ci)\b|\bpip install\b/], score: 0.85 },
        ]);
        return score ? { score, params: { project: projectHint(text) } } : null;
    },
    async plan(params, ctx) {
        const r = await fixPlan(ctx, params.project, { only: NEEDS });
        if (r.error) {
            return { summary: r.error, details: r.notes.slice(0, 3), needsOk: false };
        }
        const doable = r.rows.filter((x) => x.problem.fix.needsOk);
        const others = r.rows.filter((x) => !x.problem.fix.needsOk);
        if (!r.rows.length) {
            const who = params.project && r.checked.length ? r.checked[0].name : 'Your recent projects';
            return { summary: `${who} ${params.project ? 'has' : 'have'} ${params.project ? 'its' : 'their'} packages installed`, details: r.checked.slice(0, 6).map((p) => `${p.name}: nothing missing`), needsOk: false, changes: [] };
        }
        const changes = [];
        const seen = new Set();
        doable.forEach((x, i) => {
            const key = `${x.problem.fix.kind}|${x.project.folder.toLowerCase()}`;
            if (!seen.has(key)) {
                seen.add(key);
                changes.push({ op: 'fix', id: `${i}`, project: x.project.name, problem: x.problem.id, fix: x.problem.fix });
            }
        });
        const say = (c) => (c.fix.kind === 'npm-install' ? 'npm install' : 'make .venv, then pip install -r requirements.txt');
        return {
            summary: changes.length === 1 ? `Install ${changes[0].project}'s packages (${say(changes[0])})` : `Install packages in ${changes.length} projects`,
            details: [...changes.map((c) => `${c.project}: ${say(c)} in ${c.fix.folder}`), ...others.map((x) => `${x.project.name}: ${x.problem.fix.label}`)].slice(0, 8),
            changes,
            needsOk: changes.length > 0,
            output: { kind: 'text', text: 'It downloads packages from the internet and can take a few minutes. I tell you exactly how it ended.' },
        };
    },
    run: runFixes,
};

// ---------------------------------------------------------------------------------------------------------------

const DOC = /\.(?:md|mdx|txt|rst|adoc)$|^docs?\//i;
const TEST = /(?:^|\/)(?:tests?|__tests__|spec)\/|\.(?:test|spec)\.[a-z]+$/i;
const CONFIG = /(?:^|\/)(?:package(?:-lock)?\.json|yarn\.lock|pnpm-lock\.yaml|tsconfig[^/]*\.json|\.github\/.*|\.gitignore|\.editorconfig|[^/]*\.config\.[cm]?[jt]s|\.eslintrc[^/]*|\.prettierrc[^/]*|requirements\.txt|pyproject\.toml)$/i;

/** "src/agent/chain.ts" → "src/agent"; "README.md" → "(top)". Two levels under the usual code folders. With a base that every
 * changed file shares ("desktop/fyx"), the area is read below it, so one busy sub-project still splits into its parts. */
function areaOf(path, base = '') {
    const rel = base && path.startsWith(`${base}/`) ? path.slice(base.length + 1) : path;
    const parts = rel.split('/');
    if (parts.length === 1) {
        return '(top)';
    }
    if (parts.length > 2 && /^(?:src|lib|packages|apps|app|test|tests|components|pages|server|client)$/i.test(parts[0])) {
        return `${parts[0]}/${parts[1]}`;
    }
    return parts[0];
}

/** The folder every path is under ("desktop/fyx"), or '' when they share none or there is only one file. */
function baseOf(paths) {
    if (paths.length < 2) {
        return '';
    }
    let common = paths[0].split('/').slice(0, -1);
    for (const p of paths.slice(1)) {
        const dirs = p.split('/').slice(0, -1);
        let i = 0;
        while (i < common.length && i < dirs.length && common[i] === dirs[i]) {
            i++;
        }
        common = common.slice(0, i);
    }
    return common.join('/');
}

/** A commit message from what changed: a short subject and one line per area. Plain words, no guessing at intent. */
function suggestMessage(files) {
    if (!files.length) {
        return '';
    }
    const all = (re) => files.every((f) => re.test(f.path));
    const verb = files.every((f) => f.kind === 'new') ? 'Add' : files.every((f) => f.kind === 'deleted') ? 'Remove' : 'Update';
    const base = baseOf(files.map((f) => f.path));
    const areas = new Map();
    for (const f of files) {
        const a = areaOf(f.path, base);
        const s = areas.get(a) || { files: 0, added: 0, removed: 0 };
        s.files++;
        s.added += f.added;
        s.removed += f.removed;
        areas.set(a, s);
    }
    const ranked = [...areas.entries()].sort((a, b) => b[1].added + b[1].removed - (a[1].added + a[1].removed) || b[1].files - a[1].files);
    let subject;
    if (files.length === 1) {
        subject = `${verb} ${files[0].path.split('/').pop()}`;
    } else if (all(DOC)) {
        subject = `${verb} docs: ${files.map((f) => f.path.split('/').pop()).slice(0, 3).join(', ')}`;
    } else if (all(TEST)) {
        subject = `${verb} tests in ${ranked.map(([a]) => a).slice(0, 2).join(' and ')}`;
    } else if (all(CONFIG)) {
        subject = `${verb} project settings (${files.map((f) => f.path.split('/').pop()).slice(0, 3).join(', ')})`;
    } else {
        const names = ranked.map(([a]) => (a === '(top)' ? 'top-level files' : a));
        subject = names.length <= 2 ? `${verb} ${names.join(' and ')}` : `${verb} ${names[0]}, ${names[1]} and ${names.length - 2} more`;
        if (files.some((f) => TEST.test(f.path)) && !names.slice(0, 2).some((n) => /test/i.test(n))) {
            subject += ', with tests';
        }
        if (base) {
            subject += ` in ${base}`;
        }
    }
    const body = ranked.slice(0, 8).map(([a, s]) => `- ${a === '(top)' ? 'top level' : a}: ${s.files} file${s.files === 1 ? '' : 's'} (+${s.added} -${s.removed})`);
    return `${subject}\n\n${body.join('\n')}`;
}

const gitPrep = {
    id: 'git-prep',
    category: 5,
    title: 'What changed, and a commit message',
    examples: ['what did I change?', 'write a commit message', 'prepare my commit for packlight', 'git summary', 'ready to commit?'],
    match(text) {
        const score = scoreRules(text, [
            { all: [/\bcommit (?:message|msg|summary)\b|\b(?:prepare|prep|write|suggest|draft)\b.*\bcommit\b|\bready to commit\b/], score: 0.95 },
            { all: [/\bwhat (?:did i|have i|i|has|have) (?:change|changed)\b|\bwhat changed\b|\bmy changes\b/], not: [/\btoday\b|\bsince\b|\bweek\b/], score: 0.85 },
            { all: [/\bgit (?:diff|status|summary|changes)\b/], score: 0.85 },
            { all: [/\buncommitted\b|\bnot committed\b/], score: 0.8 },
        ]);
        return score ? { score, params: { project: projectHint(text) } } : null;
    },
    async plan(params, ctx) {
        const pick = await oneProject(ctx, params.project, { preferChanges: true });
        if (pick.error) {
            return { summary: pick.error, details: pick.notes.slice(0, 3), needsOk: false };
        }
        const { project, git } = pick;
        if (!git.repo) {
            return { summary: `${project.name} is not a git project, so there is nothing to commit`, needsOk: false };
        }
        if (git.broken || git.gitMissing) {
            return { summary: `I couldn't read ${project.name}'s changes: ${git.broken || 'git is not installed'}`, needsOk: false };
        }
        const d = await diffStats(ctx, project.folder, git);
        if (!d.files.length) {
            return { summary: `${project.name} has nothing to commit: ${gitLine(git, ctx)}`, needsOk: false };
        }
        const added = d.files.reduce((s, f) => s + f.added, 0);
        const removed = d.files.reduce((s, f) => s + f.removed, 0);
        const message = suggestMessage(d.files);
        const areas = new Map();
        const base = baseOf(d.files.map((f) => f.path));
        for (const f of d.files) {
            const a = areaOf(f.path, base);
            const s = areas.get(a) || [0, 0, 0];
            areas.set(a, [s[0] + 1, s[1] + f.added, s[2] + f.removed]);
        }
        const notes = [];
        if (git.detached) {
            notes.push('You are not on a branch (detached HEAD): make a branch before committing, or the commit is easy to lose');
        }
        if (git.noCommits) {
            notes.push('This would be the first commit');
        }
        if (d.files.some((f) => /(?:^|\/)\.env$/i.test(f.path))) {
            notes.push('.env is among the changes: it usually holds keys and should not be committed');
        }
        return {
            summary: `${project.name}: ${d.files.length} file${d.files.length === 1 ? '' : 's'} changed (+${added} -${removed}) on ${git.detached ? 'a detached HEAD' : git.branch || 'no branch'}`,
            details: [...notes, `Suggested message: ${message.split('\n')[0]}`, ...[...areas.entries()].slice(0, 6).map(([a, s]) => `${a === '(top)' ? 'top level' : a}: ${s[0]} files (+${s[1]} -${s[2]})`)].slice(0, 8),
            changes: [],
            needsOk: false,
            message,
            output: { kind: 'table', columns: ['File', 'Added', 'Removed', 'What'], rows: d.files.slice(0, 200).map((f) => [f.path, f.binary ? '-' : f.added, f.binary ? '-' : f.removed, f.binary ? `${f.kind} (binary)` : f.kind]) },
        };
    },
    /** Copies the suggested message; Fyx never commits or pushes. */
    async run(plan, ctx) {
        if (!plan.message) {
            return { ok: false, summary: plan.summary };
        }
        if (!ctx.clipboard || typeof ctx.clipboard.writeText !== 'function') {
            return { ok: true, summary: 'Here is the message (copying is not available here)', output: { kind: 'text', text: plan.message } };
        }
        await ctx.clipboard.writeText(plan.message);
        return { ok: true, summary: 'Copied the commit message. Commit it yourself when you are happy with it.', done: 1, output: { kind: 'text', text: plan.message } };
    },
};

// ---------------------------------------------------------------------------------------------------------------

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "since monday", "since 1 dec", "since 2026-12-01", "last week", "past 3 days", "yesterday", "today" → a time. */
function parseSince(text, nowMs) {
    const t = String(text || '').toLowerCase();
    const start = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const today = new Date(nowMs);
    let m = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(t);
    if (m) {
        return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
    }
    m = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/.exec(t) || /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b/.exec(t);
    if (m) {
        const dayN = Number(/\d/.test(m[1]) ? m[1] : m[2]);
        const mon = MONTHS.indexOf(/\d/.test(m[1]) ? m[2] : m[1]);
        let d = new Date(today.getFullYear(), mon, dayN);
        if (d.getTime() > nowMs) {
            d = new Date(today.getFullYear() - 1, mon, dayN);
        }
        return d.getTime();
    }
    m = /\b(?:past|last)\s+(\d{1,3})\s+(day|week|month)s?\b/.exec(t);
    if (m) {
        const n = Number(m[1]) * (m[2] === 'day' ? 1 : m[2] === 'week' ? 7 : 30);
        return start(new Date(nowMs - n * 86_400_000));
    }
    const dayName = DAYS.find((d) => new RegExp(`\\b(?:since|from|on)\\s+(?:last\\s+)?${d}\\b`).test(t));
    if (dayName) {
        const back = (today.getDay() - DAYS.indexOf(dayName) + 7) % 7 || 7;
        return start(new Date(nowMs - back * 86_400_000));
    }
    if (/\byesterday\b|\bkal\b/.test(t)) {
        return start(new Date(nowMs - 86_400_000));
    }
    if (/\btoday\b|\baaj\b/.test(t)) {
        return start(today);
    }
    if (/\bthis week\b/.test(t)) {
        const back = (today.getDay() + 6) % 7;
        return start(new Date(nowMs - back * 86_400_000));
    }
    if (/\blast week\b|\bthe week\b|\bweekly\b/.test(t)) {
        return start(new Date(nowMs - 7 * 86_400_000));
    }
    if (/\blast month\b|\bthis month\b/.test(t)) {
        return start(new Date(nowMs - 30 * 86_400_000));
    }
    return undefined;
}

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'out', '.next', '.venv', 'venv', 'env', '__pycache__', 'coverage', '.cache', 'vendor', 'target', '.turbo', '.svelte-kit', '.nuxt', 'bin', 'obj']);
const CODE = /\.(?:[cm]?[jt]sx?|py|rb|go|rs|java|kt|cs|cpp|cc|c|h|hpp|php|swift|vue|svelte|html|css|scss|sql|sh|ps1|md|ya?ml|toml)$/i;

/** TODO / FIXME / HACK / XXX lines in a project's code, within a time and file budget. */
async function findTodos(ctx, folder, { maxFiles = 2500, maxMs = 3000, maxSize = 512 * 1024 } = {}) {
    const started = now(ctx);
    const out = [];
    const queue = [folder];
    let files = 0;
    let partial = false;
    while (queue.length) {
        if (files >= maxFiles || now(ctx) - started > maxMs) {
            partial = true;
            break;
        }
        const dir = queue.shift();
        let entries;
        try {
            entries = await ctx.fs.readdir(dir, { withFileTypes: true });
        } catch {
            continue;
        }
        for (const e of entries) {
            const full = nodePath.join(dir, e.name);
            if (e.isDirectory()) {
                if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) {
                    queue.push(full);
                }
            } else if (e.isFile() && CODE.test(e.name) && !/\.min\.[jc]ss?$/i.test(e.name)) {
                files++;
                try {
                    const st = await ctx.fs.stat(full);
                    if (st.size > maxSize) {
                        continue;
                    }
                    const text = await ctx.fs.readFile(full, 'utf8');
                    text.split(/\r?\n/).forEach((line, i) => {
                        const m = /\b(TODO|FIXME|HACK|XXX)\b[:\s(]*(.{0,140})/.exec(line);
                        if (m && out.length < 200) {
                            out.push({ file: short(full, folder).replace(/\\/g, '/'), line: i + 1, tag: m[1], text: m[2].trim().replace(/\*\/\s*$/, '').trim() });
                        }
                    });
                } catch {
                    // Unreadable: skipped.
                }
            }
        }
    }
    return { todos: out, partial, files };
}

const handover = {
    id: 'handover',
    category: 5,
    title: 'A progress summary to hand over',
    examples: ['handover notes for packlight since monday', 'progress report since 1 Dec', 'what have I done this week', 'standup summary', 'status update for the client'],
    match(text) {
        const score = scoreRules(text, [
            { all: [/\bhand ?over\b|\bhand-?off\b|\bhanding over\b/], score: 0.95 },
            { all: [/\b(?:progress|status|weekly|work) (?:report|summary|update|notes)\b/], score: 0.9 },
            { all: [/\bstand ?up\b/], score: 0.8 },
            { all: [/\bwhat (?:have|did) i (?:done|do|worked on|work on)\b/, /\b(?:since|week|month|days)\b/], score: 0.85 },
        ]);
        return score ? { score, params: { project: projectHint(text), since: parseSince(text, Date.now()), sinceText: text } } : null;
    },
    async plan(params, ctx) {
        const t = now(ctx);
        const since = (params.sinceText && parseSince(params.sinceText, t)) || params.since || t - 7 * 86_400_000;
        const pick = await oneProject(ctx, params.project);
        if (pick.error) {
            return { summary: pick.error, details: pick.notes.slice(0, 3), needsOk: false };
        }
        const { project, git } = pick;
        const sinceSay = new Date(since).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
        const lines = [`# ${project.name}: progress since ${sinceSay}`, ''];
        let commits = [];
        if (git.repo && !git.broken && !git.gitMissing && !git.noCommits) {
            const r = await commitsSince(ctx, project.folder, since);
            commits = r.commits;
            if (r.error) {
                lines.push(`(git history could not be read: ${r.error})`, '');
            }
        }
        const changed = new Map();
        for (const c of commits) {
            for (const f of c.files) {
                changed.set(f, (changed.get(f) || 0) + 1);
            }
        }
        const authors = [...new Set(commits.map((c) => c.author))];
        lines.push(commits.length ? `${commits.length} commit${commits.length === 1 ? '' : 's'}${authors.length ? ` by ${authors.join(', ')}` : ''}, ${changed.size} file${changed.size === 1 ? '' : 's'} changed.` : git.repo ? 'No commits in this time.' : 'Not a git project, so there is no commit history.', '');
        if (commits.length) {
            lines.push('## Done');
            for (const c of commits.slice(0, 25)) {
                lines.push(`- ${c.subject} (${day(c.at || t)})`);
            }
            if (commits.length > 25) {
                lines.push(`- and ${commits.length - 25} more`);
            }
            lines.push('');
            const areas = new Map();
            const base = baseOf([...changed.keys()]);
            for (const f of changed.keys()) {
                const a = areaOf(f, base);
                areas.set(a, (areas.get(a) || 0) + 1);
            }
            lines.push('## Where', ...[...areas.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([a, n]) => `- ${a === '(top)' ? 'top level' : a}: ${n} file${n === 1 ? '' : 's'}`), '');
        }
        const open = (git.files || []).length;
        if (open) {
            lines.push('## Not committed yet', ...git.files.slice(0, 12).map((f) => `- ${f.path} (${f.kind})`), ...(open > 12 ? [`- and ${open - 12} more`] : []), '');
        }
        const todo = await findTodos(ctx, project.folder);
        if (todo.todos.length) {
            lines.push(`## Open TODO / FIXME (${todo.todos.length}${todo.partial ? ', more files not read' : ''})`, ...todo.todos.slice(0, 20).map((x) => `- ${x.tag} ${x.file}:${x.line} ${x.text}`), '');
        }
        if (git.repo && (git.detached || git.ahead)) {
            lines.push('## Heads-up', ...(git.detached ? ['- The project is on a detached HEAD (no branch).'] : []), ...(git.ahead ? [`- ${git.ahead} commit${git.ahead === 1 ? ' is' : 's are'} not pushed.`] : []), '');
        }
        const text = lines.join('\n').trim();
        const docs = (ctx.dirs && ctx.dirs.documents) || ctx.home;
        const file = docs ? nodePath.join(docs, `${project.name} handover ${day(t)}.md`) : undefined;
        return {
            summary: `${project.name} since ${sinceSay}: ${commits.length} commit${commits.length === 1 ? '' : 's'}, ${changed.size} file${changed.size === 1 ? '' : 's'} changed, ${todo.todos.length} TODO/FIXME`,
            details: lines.filter((l) => l.startsWith('- ')).map((l) => l.slice(2)).slice(0, 8),
            changes: file ? [{ op: 'write', path: file, content: `${text}\n` }] : [],
            needsOk: Boolean(file),
            output: { kind: 'text', text },
        };
    },
    async run(plan, ctx) {
        if (!plan.changes || !plan.changes.length) {
            return { ok: true, summary: 'Here is the summary', output: plan.output };
        }
        const r = await ctx.apply(plan.changes);
        if (r.failed.length) {
            return { ok: false, summary: `I couldn't save it: ${r.failed[0].error}`, failed: r.failed, output: plan.output };
        }
        const where = r.done[0].path;
        return { ok: true, summary: `Saved the handover as ${nodePath.win32.basename(where)}`, done: 1, undo: r.undo, output: { kind: 'file', path: where } };
    },
};

module.exports = { skills: [continueWork, health, gitPrep, handover, missingDeps], suggestMessage, areaOf, parseSince, findTodos, gitLine, oneProject };
