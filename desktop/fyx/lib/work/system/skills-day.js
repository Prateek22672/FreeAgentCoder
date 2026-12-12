'use strict';

/**
 * Your day and routines (category 8): opening a saved routine, saving one from what the person lists, the end-of-day
 * summary, and standard folders for something new.
 *
 * A routine is data: { name, apps: string[], folders: string[], urls: string[], projects: string[], devServers: string[] }
 * kept by main.js through ctx.routines ({ list(), save(routine) }).
 */

const nodePath = require('path');
const { scoreRules, plain } = require('./words');
const { findProjects, pickProjects } = require('./projects');
const { gitState, commitsSince } = require('./git');
const { findNpm } = require('./commands');
const { findApp } = require('../../apps');

const now = (ctx) => (ctx.now ? ctx.now() : Date.now());

async function routinesOf(ctx) {
    try {
        return (ctx.routines && (await ctx.routines.list())) || [];
    } catch {
        return [];
    }
}

/** "save chrome, vs code, C:\Notes, https://mail.google.com and packlight as my morning routine" → a routine. */
async function parseRoutine(text, ctx) {
    const raw = String(text || '');
    const nameM = /\bas (?:my |the )?([\p{L}\p{N} '-]{1,30}?)\s*routine\b/iu.exec(raw) || /\b([\p{L}\p{N}-]{2,20}) routine\b/iu.exec(raw);
    const name = (nameM ? nameM[1] : 'work').trim().toLowerCase().replace(/^(?:a|my|the|this)\s+/, '') || 'work';
    let body = raw
        .replace(/\bas (?:my |the )?[\p{L}\p{N} '-]{1,30}?\s*routine\b.*$/iu, '')
        .replace(/^\s*(?:please\s+)?(?:save|make|create|set ?up|remember|add)\s+(?:a\s+)?(?:new\s+)?(?:routine\s+(?:with|of|for)?\s*)?/i, '')
        .replace(/^\s*(?:this|these|that)\s*:?\s*/i, '');
    // Paths and links keep their dots and colons; list words split on commas, "and", "+", ";", new lines.
    const items = body.split(/\s*(?:,|;|\+|\n|\band\b|\bthen\b|&)\s*/i).map((s) => s.trim().replace(/^(?:open|start|my|the|also)\s+/i, '').replace(/[.!]+$/, '').trim()).filter(Boolean);
    const routine = { name, apps: [], folders: [], urls: [], projects: [], devServers: [] };
    const unsure = [];
    const projects = (await findProjects(ctx, { limit: 30 })).list;
    let startApps = [];
    try {
        startApps = typeof ctx.startApps === 'function' ? await ctx.startApps() : ctx.startApps || [];
    } catch {
        startApps = [];
    }
    for (const item0 of items) {
        const item = item0.replace(/^["“']|["”']$/g, '');
        const lower = item.toLowerCase();
        if (/^(?:https?:\/\/|www\.)\S+$/i.test(item) || /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/\S*)?$/i.test(item)) {
            routine.urls.push(/^https?:\/\//i.test(item) ? item : `https://${item}`);
            continue;
        }
        if (/^[a-z]:\\|^\\\\|^~[\\/]/i.test(item)) {
            routine.folders.push(item.replace(/^~(?=[\\/])/, ctx.home || '~'));
            continue;
        }
        const dev = /^(?:the\s+)?(.+?)\s+(?:dev\s*server|server|npm run dev)$/i.exec(item) || /^(?:dev\s*server|npm run dev)\s+(?:for|of|in)\s+(.+)$/i.exec(item);
        if (dev) {
            const p = pickProjects(projects, dev[1].replace(/\s+project$/i, ''))[0];
            if (p) {
                routine.devServers.push(p.name);
                continue;
            }
            unsure.push(item);
            continue;
        }
        const projName = item.replace(/\s+(?:project|repo)$/i, '').replace(/^(?:project|repo)\s+/i, '');
        const proj = (/\b(?:project|repo)\b/i.test(item) || !findApp(lower, startApps)) && pickProjects(projects, projName).find((p) => p.name.toLowerCase() === projName.toLowerCase() || /\b(?:project|repo)\b/i.test(item));
        if (proj) {
            routine.projects.push(proj.name);
            continue;
        }
        if (/^(?:desktop|downloads|documents|pictures)(?:\s+folder)?$/i.test(lower)) {
            const key = lower.replace(/\s+folder$/, '');
            routine.folders.push((ctx.dirs && ctx.dirs[key]) || key);
            continue;
        }
        const app = findApp(lower, startApps);
        if (app || !startApps.length) {
            // Without the Start menu list (tests, a locked-down PC) the name is kept as said and checked when opened.
            routine.apps.push(app ? app.label : item);
            continue;
        }
        unsure.push(item);
    }
    return { routine, unsure };
}

const isEmpty = (r) => !['apps', 'folders', 'urls', 'projects', 'devServers'].some((k) => (r[k] || []).length);

const prepare = {
    id: 'prepare-my-workspace',
    category: 8,
    title: 'Prepare your workspace',
    examples: ['prepare my workspace', 'start my day', 'open my morning routine', 'save Chrome, VS Code and packlight as my morning routine', 'kaam shuru karo'],
    match(text) {
        const p = plain(text);
        const save = /\b(?:save|make|create|set ?up|remember)\b.*\broutines?\b/.test(p) && !/\b(?:open|start|run)\s+(?:my\s+)?\w*\s*routines?\b/.test(p.replace(/\bsave\b.*/, ''));
        const score = scoreRules(text, [
            { all: [/\b(?:save|make|create|set ?up|remember)\b/, /\broutines?\b/], score: 0.95 },
            { all: [/\bstart (?:my|the) (?:day|work|morning|workday)\b/], score: 0.92 },
            { all: [/\b(?:prepare|set ?up|get ready|ready)\b/, /\b(?:workspace|work ?space|desk|work|setup)\b/], not: [/\bfolders?\b/], score: 0.88 },
            { all: [/\b(?:open|start|run|do|load)\b/, /\broutines?\b/], score: 0.9 },
            { all: [/\bkaam\b/, /\b(?:shuru|start)\b/], score: 0.8 },
        ]);
        if (!score) {
            return null;
        }
        const nameM = /\b(morning|evening|night|work|study|office|weekend|coding|focus)\b/.exec(p);
        return { score, params: { mode: save ? 'save' : 'start', name: nameM ? nameM[1] : '', text: String(text) } };
    },
    async plan(params, ctx) {
        if (params.mode === 'save') {
            const { routine, unsure } = await parseRoutine(params.text, ctx);
            if (isEmpty(routine)) {
                return { summary: 'Tell me what goes in it, like "save Chrome, VS Code, packlight and its dev server as my morning routine"', details: unsure.length ? [`Not sure what these are: ${unsure.join(', ')}`] : [], needsOk: false };
            }
            const had = (await routinesOf(ctx)).some((r) => r.name === routine.name);
            return {
                summary: `${had ? 'Replace' : 'Save'} your ${routine.name} routine`,
                details: [
                    ...(routine.apps.length ? [`Apps: ${routine.apps.join(', ')}`] : []),
                    ...(routine.projects.length ? [`Projects in VS Code: ${routine.projects.join(', ')}`] : []),
                    ...(routine.devServers.length ? [`Dev servers: ${routine.devServers.join(', ')}`] : []),
                    ...(routine.folders.length ? [`Folders: ${routine.folders.join(', ')}`] : []),
                    ...(routine.urls.length ? [`Websites: ${routine.urls.join(', ')}`] : []),
                    ...(unsure.length ? [`Left out (not sure what they are): ${unsure.join(', ')}`] : []),
                ],
                changes: [],
                needsOk: true,
                routine,
            };
        }
        const routines = await routinesOf(ctx);
        if (!routines.length) {
            return { summary: 'You have no routine saved yet', details: ['Say what to open, like "save Chrome, VS Code, packlight and its dev server as my morning routine"'], needsOk: false };
        }
        const hour = new Date(now(ctx)).getHours();
        const routine =
            (params.name && routines.find((r) => r.name === params.name)) ||
            (hour < 12 && routines.find((r) => r.name === 'morning')) ||
            (hour >= 17 && routines.find((r) => /evening|night/.test(r.name))) ||
            routines.find((r) => /work|office|morning/.test(r.name)) ||
            routines[0];
        const projects = (await findProjects(ctx, { limit: 30 })).list;
        const open = [];
        const start = [];
        const problems = [];
        for (const a of routine.apps || []) {
            open.push({ kind: 'app', name: a });
        }
        for (const f of routine.folders || []) {
            try {
                await ctx.fs.access(f);
                open.push({ kind: 'folder', path: f });
            } catch {
                problems.push(`Folder not found: ${f}`);
            }
        }
        for (const u of routine.urls || []) {
            if (/^https?:\/\/[^\s]+$/i.test(u)) {
                open.push({ kind: 'url', url: u });
            } else {
                problems.push(`Not a web address: ${u}`);
            }
        }
        for (const name of routine.projects || []) {
            const p = pickProjects(projects, name)[0];
            if (p) {
                open.push({ kind: 'vscode', folder: p.folder, label: p.name });
            } else {
                problems.push(`Project not found: ${name}`);
            }
        }
        for (const name of routine.devServers || []) {
            const p = pickProjects(projects, name)[0];
            let script;
            try {
                const pkg = JSON.parse(await ctx.fs.readFile(nodePath.join(p.folder, 'package.json'), 'utf8'));
                script = ['dev', 'start', 'serve'].find((s) => pkg.scripts && pkg.scripts[s]);
            } catch {
                script = undefined;
            }
            if (p && script) {
                start.push({ folder: p.folder, script, label: p.name });
            } else {
                problems.push(`No dev server to start for ${name}`);
            }
        }
        const what = [...open.map((o) => o.name || o.label || o.url || nodePath.win32.basename(o.path || '')), ...start.map((s) => `${s.label} dev server`)];
        return {
            summary: `Open your ${routine.name} routine: ${what.slice(0, 5).join(', ')}${what.length > 5 ? ` and ${what.length - 5} more` : ''}`,
            details: [...what.map((w) => `Open ${w}`), ...problems].slice(0, 8),
            changes: [],
            // Starting a dev server runs the project's own code: that waits for a yes.
            needsOk: start.length > 0,
            open,
            start,
        };
    },
    async run(plan, ctx) {
        if (plan.routine) {
            if (!ctx.routines || typeof ctx.routines.save !== 'function') {
                return { ok: false, summary: 'Saving routines is not available here' };
            }
            await ctx.routines.save(plan.routine);
            return { ok: true, summary: `Saved your ${plan.routine.name} routine. Say "start my ${plan.routine.name} routine" to open it.`, done: 1 };
        }
        const lines = [];
        let done = 0;
        const failed = [];
        for (const item of plan.open || []) {
            const name = item.name || item.label || item.url || item.path;
            try {
                const r = typeof ctx.open === 'function' ? (await ctx.open(item)) || {} : { ok: false, error: 'opening is not available here' };
                if (r.ok === false) {
                    failed.push({ change: item, error: r.error || 'did not open' });
                    lines.push(`${name}: ${r.error || 'did not open'}`);
                } else {
                    done++;
                }
            } catch (error) {
                failed.push({ change: item, error: String(error.message || error) });
            }
        }
        for (const s of plan.start || []) {
            const npm = await findNpm(ctx);
            if (!npm || typeof ctx.spawn !== 'function') {
                failed.push({ change: s, error: npm ? 'starting programs is not available here' : 'npm is not installed' });
                lines.push(`${s.label} dev server: ${npm ? 'starting programs is not available here' : 'npm is not installed'}`);
                continue;
            }
            try {
                ctx.spawn(npm.node, [npm.cli, 'run', s.script], { cwd: s.folder });
                done++;
            } catch (error) {
                failed.push({ change: s, error: String(error.message || error) });
            }
        }
        return { ok: failed.length === 0, summary: failed.length ? `Opened ${done}; ${failed.length} did not open` : `Opened ${done} thing${done === 1 ? '' : 's'}`, done, failed, output: lines.length ? { kind: 'text', text: lines.join('\n') } : undefined };
    },
};

// ---------------------------------------------------------------------------------------------------------------

/** Files changed today in a folder that is not a git project (newest first), within a small budget. */
async function touchedToday(ctx, folder, since, { maxEntries = 3000, maxMs = 1500 } = {}) {
    const started = now(ctx);
    const skip = new Set(['node_modules', '.git', 'dist', 'build', '.next', '.venv', 'venv', '__pycache__', 'coverage', '.cache']);
    const out = [];
    const queue = [folder];
    let seen = 0;
    while (queue.length && seen < maxEntries && now(ctx) - started < maxMs) {
        const dir = queue.shift();
        let entries;
        try {
            entries = await ctx.fs.readdir(dir, { withFileTypes: true });
        } catch {
            continue;
        }
        for (const e of entries) {
            seen++;
            const full = nodePath.join(dir, e.name);
            if (e.isDirectory()) {
                if (!skip.has(e.name) && !e.name.startsWith('.')) {
                    queue.push(full);
                }
            } else if (e.isFile()) {
                try {
                    const st = await ctx.fs.stat(full);
                    if (st.mtimeMs >= since) {
                        out.push(full);
                    }
                } catch {
                    // Gone.
                }
            }
        }
    }
    return out;
}

const endOfDay = {
    id: 'end-of-day',
    category: 8,
    title: 'Your end-of-day summary',
    examples: ['end of day summary', 'what did I do today?', 'wrap up my day', 'EOD', 'aaj kya kiya'],
    match(text) {
        const score = scoreRules(text, [
            { all: [/\bend of (?:the )?day\b|\bwrap(?:ping)? up\b|\bdone for (?:the )?day\b|\bday (?:summary|recap|report)\b|\bdaily (?:summary|recap|report)\b|\blog(?:ging)? off\b/], score: 0.92 },
            { all: [/\bwhat (?:did|have) i (?:do|done|did|finish|finished|work on|worked on)\b/, /\btoday\b/], score: 0.9 },
            { all: [/\btoday\b/, /\b(?:summary|recap|work|progress|commits?)\b/], not: [/\bweather\b|\bcalendar\b|\bmeetings?\b/], score: 0.8 },
            { all: [/\btoday\b/, /\bwhat\b/, /\bkiya\b/], score: 0.85 },
        ]);
        return score ? { score, params: {} } : null;
    },
    async plan(params, ctx) {
        const t = now(ctx);
        const d = new Date(t);
        const since = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        const found = await findProjects(ctx, { limit: 10 });
        const rows = [];
        let commitCount = 0;
        let fileCount = 0;
        for (const p of found.list.filter((x) => !x.lastUsed || x.lastUsed >= since - 86_400_000).slice(0, 8)) {
            const g = await gitState(ctx, p.folder);
            let commits = [];
            let files = [];
            if (g.repo && !g.broken && !g.gitMissing) {
                if (!g.noCommits) {
                    commits = (await commitsSince(ctx, p.folder, since)).commits;
                }
                const changed = new Set(commits.flatMap((c) => c.files));
                for (const f of g.files || []) {
                    try {
                        const st = await ctx.fs.stat(nodePath.join(p.folder, f.path));
                        if (st.mtimeMs >= since) {
                            changed.add(f.path);
                        }
                    } catch {
                        if (f.kind === 'deleted') {
                            changed.add(f.path);
                        }
                    }
                }
                files = [...changed];
            } else if (!g.repo) {
                files = (await touchedToday(ctx, p.folder, since)).map((f) => nodePath.relative(p.folder, f));
            }
            if (commits.length || files.length) {
                rows.push({ project: p, commits, files, open: (g.files || []).length });
                commitCount += commits.length;
                fileCount += files.length;
            }
        }
        let todos = [];
        try {
            todos = typeof ctx.todos === 'function' ? (await ctx.todos()) || [] : [];
        } catch {
            todos = [];
        }
        const doneToday = todos.filter((x) => x.done && (!x.doneAt || x.doneAt >= since));
        const pending = todos.filter((x) => !x.done);
        const lines = [`Today, ${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}`, ''];
        if (rows.length) {
            for (const r of rows) {
                lines.push(`${r.project.name}: ${r.commits.length} commit${r.commits.length === 1 ? '' : 's'}, ${r.files.length} file${r.files.length === 1 ? '' : 's'} changed${r.open ? `, ${r.open} not committed` : ''}`);
                for (const c of r.commits.slice(0, 5)) {
                    lines.push(`  - ${c.subject}`);
                }
            }
        } else {
            lines.push('No project files changed today.');
        }
        lines.push('');
        if (todos.length) {
            lines.push(`To-dos: ${doneToday.length} done, ${pending.length} left`);
            for (const x of doneToday.slice(0, 5)) {
                lines.push(`  ✓ ${x.text}`);
            }
            for (const x of pending.slice(0, 5)) {
                lines.push(`  ○ ${x.text}`);
            }
        }
        const uncommitted = rows.filter((r) => r.open);
        if (uncommitted.length) {
            lines.push('', `Before you stop: ${uncommitted.map((r) => r.project.name).join(', ')} ${uncommitted.length === 1 ? 'has' : 'have'} work not committed.`);
        }
        const bits = [];
        bits.push(`${commitCount} commit${commitCount === 1 ? '' : 's'}`);
        bits.push(`${fileCount} file${fileCount === 1 ? '' : 's'} changed${rows.length ? ` in ${rows.length} project${rows.length === 1 ? '' : 's'}` : ''}`);
        if (todos.length) {
            bits.push(`${doneToday.length} to-do${doneToday.length === 1 ? '' : 's'} done, ${pending.length} left`);
        }
        const text = lines.join('\n').trim();
        return { summary: `Today: ${bits.join(', ')}`, details: lines.filter((l) => l && !l.startsWith('Today')).slice(0, 8), changes: [], needsOk: false, output: { kind: 'text', text } };
    },
    async run(plan, ctx) {
        if (ctx.clipboard && typeof ctx.clipboard.writeText === 'function' && plan.output) {
            await ctx.clipboard.writeText(plan.output.text);
            return { ok: true, summary: 'Copied your day summary', done: 1, output: plan.output };
        }
        return { ok: true, summary: plan.summary, output: plan.output };
    },
};

// ---------------------------------------------------------------------------------------------------------------

const TEMPLATES = {
    software: { label: 'a software project', folders: ['src', 'docs', 'tests', 'assets', 'scripts', 'notes'] },
    job: { label: 'a job application', folders: ['CV and cover letters', 'Applications', 'Interview prep', 'Offers and contracts', 'Certificates', 'Letters and emails'] },
    client: { label: 'client work', folders: ['01 Brief', '02 Contracts and invoices', '03 From the client', '04 Work in progress', '05 Delivered', '06 Meetings and notes'] },
    study: { label: 'a course', folders: ['Notes', 'Assignments', 'Readings', 'Exams and revision', 'Projects'] },
    event: { label: 'an event', folders: ['Plans and checklists', 'Bookings and tickets', 'Budget and receipts', 'People and contacts', 'Photos'] },
    general: { label: 'a project', folders: ['Documents', 'Notes', 'From others', 'Drafts', 'Final', 'Archive'] },
};

const RESERVED = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** A name Windows accepts: no < > : " / \ | ? *, no trailing dots or spaces, not a reserved device name. */
function safeName(s) {
    const n = String(s || '')
        .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/[. ]+$/, '')
        .slice(0, 80);
    return !n || RESERVED.test(n) ? '' : n;
}

function templateOf(p) {
    if (/\b(?:job|interview|resume|cv|career|hiring)\b/.test(p) || /\bapplication\b/.test(p) && !/\b(?:app|software|web|mobile)\b/.test(p.replace(/\bapplication\b/g, ''))) {
        return 'job';
    }
    if (/\b(?:client|freelance|agency|customer)\b/.test(p)) {
        return 'client';
    }
    if (/\b(?:course|study|semester|class|exam|college|university|school|subject)\b/.test(p)) {
        return 'study';
    }
    if (/\b(?:event|wedding|trip|party|travel|vacation|holiday|birthday)\b/.test(p)) {
        return 'event';
    }
    if (/\b(?:code|coding|software|app|website|site|web|repo|api|python|react|node|mobile|saas|startup)\b/.test(p)) {
        return 'software';
    }
    return 'general';
}

const newFolders = {
    id: 'new-project-folders',
    category: 8,
    title: 'Folders for something new',
    examples: ['make folders for a new project called Bakery site', 'create folders for my job application at Infosys', 'set up a folder structure for client Acme', 'new course folders for Physics', 'folders for the wedding'],
    match(text) {
        const score = scoreRules(text, [
            { all: [/\bfolder (?:structure|setup|template)\b/], score: 0.9 },
            { all: [/\bfolders? for\b/, /\b(?:project|application|job|client|course|study|semester|event|wedding|trip|business|new)\b/], not: [/\b(?:tidy|clean|sort)\b/], score: 0.85 },
            { all: [/\b(?:make|create|set ?up|new|start|organi[sz]e)\b/, /\bfolders?\b/, /\b(?:project|application|job|client|course|study|semester|event|wedding|trip|business|new)\b/], not: [/\b(?:tidy|clean|sort|organi[sz]e my)\b.*\b(?:downloads|desktop)\b/], score: 0.88 },
        ]);
        if (!score) {
            return null;
        }
        const raw = String(text);
        const stop = String.raw`(?=\s+(?:in|on|under|inside)\s+(?:my\s+)?(?:documents|desktop|downloads|[a-z]:\\)|[,.!?]|$)`;
        const called = new RegExp(String.raw`\b(?:called|named)\s+["“']?([\p{L}\p{N}][^"”'\n,]{0,60}?)["”']?${stop}`, 'iu').exec(raw);
        // Else the last "for …" / "at …": "folders for my job application at Infosys" → "Infosys".
        const forAt = [...raw.matchAll(new RegExp(String.raw`\b(?:for|at)\s+["“']?([\p{L}\p{N}][^"”'\n,]{0,60}?)["”']?${stop}`, 'giu'))].map((m) => m[1]);
        const generic = /^(?:(?:a|an|my|the)\s+)?(?:new\s+)?(?:project|application|job application|course|event|client|wedding|trip|job)(?:\s+(?:at|for)\b.*)?$/i;
        const where = /\b(?:in|on|under|inside)\s+(?:my\s+)?(documents|desktop|downloads)\b/i.exec(raw) || /\b(?:in|under|inside)\s+([a-z]:\\[^,\n]*)/i.exec(raw);
        let name = called ? called[1].trim() : '';
        if (!name) {
            for (const candidate of forAt) {
                const inner = /\b(?:at|for)\s+(.+)$/i.exec(candidate);
                const c = (inner ? inner[1] : candidate).trim();
                if (!generic.test(c)) {
                    name = c;
                }
            }
        }
        name = name.replace(/^(?:a|an|my|the)\s+(?:new\s+)?(?:project|application|job application|course|event|client)\s*/i, '').replace(/^(?:client|course|project)\s+/i, '').trim();
        return { score, params: { kind: templateOf(plain(text)), name, where: where ? where[1] : '' } };
    },
    async plan(params, ctx) {
        const tpl = TEMPLATES[params.kind] || TEMPLATES.general;
        const name = safeName(params.name);
        if (!name) {
            return { summary: `What should the new folder be called? Say "make folders for ${tpl.label} called …"`, needsOk: false };
        }
        const where = params.where || 'documents';
        const base = /^[a-z]:\\/i.test(where) ? where.replace(/[\\ ]+$/, '') : (ctx.dirs && ctx.dirs[where.toLowerCase()]) || (ctx.home && nodePath.join(ctx.home, where[0].toUpperCase() + where.slice(1)));
        if (!base) {
            return { summary: "I don't know where your Documents folder is", needsOk: false };
        }
        const root = nodePath.join(base, name);
        let had = [];
        try {
            had = (await ctx.fs.readdir(root)).map((n) => n.toLowerCase());
        } catch {
            had = null;
        }
        const missing = tpl.folders.filter((f) => !had || !had.includes(f.toLowerCase()));
        if (had && !missing.length) {
            return { summary: `${name} already has all of these folders`, details: tpl.folders, needsOk: false, changes: [] };
        }
        const changes = [...(had ? [] : [{ op: 'mkdir', path: root }]), ...missing.map((f) => ({ op: 'mkdir', path: nodePath.join(root, f) }))];
        return {
            summary: had ? `Add ${missing.length} folders to ${name} (it is already there)` : `Make "${name}" in ${nodePath.win32.basename(base) || base} with ${tpl.folders.length} folders for ${tpl.label}`,
            details: [root, ...missing.map((f) => `  ${f}`)].slice(0, 8),
            changes,
            needsOk: true,
            output: { kind: 'files', items: changes.map((c) => ({ path: c.path, why: 'new folder' })) },
        };
    },
    async run(plan, ctx) {
        const r = await ctx.apply(plan.changes || []);
        return { ok: r.failed.length === 0, summary: r.failed.length ? `Made ${r.done.length} folders; ${r.failed.length} failed: ${r.failed[0].error}` : `Made ${r.done.length} folders`, done: r.done.length, failed: r.failed, undo: r.undo, output: plan.changes && plan.changes[0] ? { kind: 'file', path: plan.changes[0].path } : undefined };
    },
};

module.exports = { skills: [prepare, endOfDay, newFolders], parseRoutine, safeName, TEMPLATES, templateOf };
