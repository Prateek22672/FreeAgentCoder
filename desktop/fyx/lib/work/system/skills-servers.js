'use strict';

/**
 * Dev servers and ports: what is running (5), stopping stale ones the person picks, keeping one running, and "port 3000
 * is busy" (9). Fyx only ever offers to stop a dev server or a program the person started in their own session; never
 * Windows, a service, security software or another person's program (probes.stopVerdict).
 */

const nodePath = require('path');
const { scoreRules, projectHint, ago } = require('./words');
const { processes, ports, portOwners, stopVerdict, stopProcess, devServerOf, splitCommandLine, mySession } = require('./probes');
const { createKeeper } = require('./keeper');
const { findProjects, pickProjects } = require('./projects');
const { findNpm } = require('./commands');

const now = (ctx) => (ctx.now ? ctx.now() : Date.now());
const STALE_AGE = 8 * 3_600_000;

/** Running dev servers, each with why it may be stale. */
async function listDevServers(ctx) {
    const [p, pr] = await Promise.all([ports(ctx), processes(ctx)]);
    const list = pr.list || [];
    const byPid = new Map(list.map((x) => [x.pid, x]));
    const mine = mySession(list, ctx);
    const servers = [];
    for (const l of p.list || []) {
        const proc = byPid.get(l.pid);
        // Only the person's own: not another account's, not one whose details Windows hid.
        if (proc && (proc.denied || (typeof mine === 'number' && typeof proc.sessionId === 'number' && proc.sessionId !== mine))) {
            continue;
        }
        const dev = devServerOf(l, proc);
        if (!dev || servers.some((s) => s.pid === dev.pid && s.port === dev.port)) {
            continue;
        }
        const stale = [];
        if (dev.ppid && !byPid.has(dev.ppid)) {
            stale.push('the terminal that started it is closed');
        }
        if (dev.started && now(ctx) - dev.started > STALE_AGE) {
            stale.push(`running since ${ago(dev.started, now(ctx))}`);
        }
        if (dev.folder) {
            try {
                await ctx.fs.access(dev.folder);
            } catch {
                stale.push('its project folder is gone');
            }
        }
        dev.verdict = stopVerdict(proc, list, ctx);
        dev.stale = stale;
        servers.push(dev);
    }
    // A second server for the same folder is usually a leftover.
    const byFolder = new Map();
    for (const s of servers.filter((x) => x.folder).sort((a, b) => (b.started || 0) - (a.started || 0))) {
        const key = s.folder.toLowerCase();
        if (byFolder.has(key) && byFolder.get(key).pid !== s.pid) {
            s.stale.push('another server runs the same project');
        } else {
            byFolder.set(key, s);
        }
    }
    return { servers, error: p.error || pr.error, note: pr.note, via: p.via };
}

const label = (s) => `${s.tool} on port ${s.port}${s.folder ? ` (${nodePath.win32.basename(s.folder)})` : ''}`;

const devServers = {
    id: 'dev-servers',
    category: 5,
    title: 'Your running dev servers',
    examples: ['what dev servers are running?', 'stop stale dev servers', "what's on localhost", 'which ports are in use', 'kill my old node servers'],
    match(text) {
        const keep = /\b(?:keep|make sure|ensure)\b.*\b(?:running|alive|up)\b/;
        const score = scoreRules(text, [
            { all: [/\b(?:stop|kill|close|end|shut ?down|clean ?up)\b/, /\b(?:dev )?servers?\b|\bnode (?:servers?|processes)\b|\blocalhost\b/], not: [keep, /\bport \d+/], score: 0.9 },
            { all: [/\bdev ?servers?\b|\blocalhost\b|\bservers? (?:running|up)\b|\brunning servers?\b/], not: [keep, /\bport \d+/], score: 0.88 },
            { all: [/\bports?\b/, /\b(?:in use|open|used|listening|running)\b/], not: [/\bport \d+/, keep], score: 0.8 },
        ]);
        if (!score) {
            return null;
        }
        const p = ` ${String(text).toLowerCase()} `;
        return { score, params: { stop: /\b(?:stop|kill|close|end|shut ?down|clean ?up)\b/.test(p), project: projectHint(text) } };
    },
    async plan(params, ctx) {
        const r = await listDevServers(ctx);
        if (r.error && !r.servers.length) {
            return { summary: r.error, needsOk: false };
        }
        let servers = r.servers;
        if (params.project) {
            const h = params.project.toLowerCase();
            servers = servers.filter((s) => (s.folder || '').toLowerCase().includes(h) || s.tool.toLowerCase().includes(h));
        }
        if (!servers.length) {
            return { summary: params.project ? `No dev server for "${params.project}" is running` : 'No dev servers are running', details: r.note ? [r.note] : [], needsOk: false, changes: [] };
        }
        const t = now(ctx);
        const rows = servers.map((s) => [String(s.port), s.tool, s.folder || 'unknown folder', String(s.pid), s.started ? ago(s.started, t) : '', s.stale.join('; ')]);
        const output = { kind: 'table', columns: ['Port', 'What', 'Folder', 'PID', 'Started', 'Why it may be stale'], rows };
        if (!params.stop) {
            return {
                summary: `${servers.length} dev server${servers.length === 1 ? '' : 's'} running: ${servers.map((s) => `${s.tool} ${s.port}`).join(', ')}`,
                details: servers.slice(0, 8).map((s) => `${label(s)}, PID ${s.pid}${s.started ? `, started ${ago(s.started, t)}` : ''}${s.stale.length ? ` (${s.stale[0]})` : ''}`),
                changes: [],
                needsOk: false,
                output,
            };
        }
        const stoppable = servers.filter((s) => s.verdict.ok);
        const refused = servers.filter((s) => !s.verdict.ok);
        if (!stoppable.length) {
            return { summary: "None of the running servers is one I may stop", details: refused.map((s) => `${label(s)}: ${s.verdict.why}`), needsOk: false, output };
        }
        const options = stoppable.map((s) => ({ id: String(s.pid), label: `${label(s)}${s.stale.length ? `: ${s.stale.join(', ')}` : ''}`, picked: s.stale.length > 0 }));
        const ticked = stoppable.filter((s) => s.stale.length);
        if (stoppable.length > 1 && !ticked.length) {
            // None looks stale: Fyx does not guess which one is unwanted.
            return { summary: `${stoppable.length} dev servers are running and none looks stale. Which one? Say "stop the dev server for <project>"`, details: stoppable.map((s) => `${label(s)}, PID ${s.pid}`).slice(0, 8), needsOk: false, changes: [], output };
        }
        return {
            summary: stoppable.length === 1 ? `Stop ${label(stoppable[0])}?` : `Stop ${ticked.length} stale dev server${ticked.length === 1 ? '' : 's'}: ${ticked.map(label).join(', ')}?`,
            details: [...stoppable.map((s) => `${label(s)}, PID ${s.pid}${s.stale.length ? `: ${s.stale.join(', ')}` : ''}`), ...refused.map((s) => `Not offered: ${label(s)} (${s.verdict.why})`)].slice(0, 8),
            changes: stoppable.map((s) => ({ op: 'stop', id: String(s.pid), pid: s.pid, port: s.port, name: s.name, started: s.started, label: label(s) })),
            choose: { many: true, options },
            needsOk: true,
            output,
        };
    },
    async run(plan, ctx) {
        const all = (plan.changes || []).filter((c) => c.op === 'stop');
        // What the person picked; with a plain yes, exactly the ticked (stale) ones the plan named.
        const ticked = new Set(((plan.choose && plan.choose.options) || []).filter((o) => o.picked).map((o) => o.id));
        const picked = Array.isArray(plan.picked) ? all.filter((c) => plan.picked.map(String).includes(c.id)) : all.length === 1 ? all : all.filter((c) => ticked.has(c.id));
        if (!picked.length) {
            return { ok: false, summary: all.length ? 'Pick which servers to stop first' : 'Nothing to stop' };
        }
        // Checked again right before stopping: the same program (name and start time) still holds the same port.
        const fresh = await listDevServers(ctx);
        const lines = [];
        let done = 0;
        const failed = [];
        for (const c of picked) {
            const s = fresh.servers.find((x) => x.pid === c.pid && x.port === c.port);
            if (!s || (c.started && s.started && Math.abs(s.started - c.started) > 2000)) {
                lines.push(`${c.label}: already stopped`);
                continue;
            }
            if (!s.verdict.ok) {
                failed.push({ change: c, error: s.verdict.why });
                lines.push(`${c.label}: not stopped, ${s.verdict.why}`);
                continue;
            }
            const r = await stopProcess(ctx, c.pid);
            if (r.ok) {
                done++;
                lines.push(`${c.label}: stopped`);
            } else {
                failed.push({ change: c, error: r.error });
                lines.push(`${c.label}: ${r.error}`);
            }
        }
        return { ok: failed.length === 0, summary: failed.length ? `Stopped ${done}, ${failed.length} could not be stopped` : `Stopped ${done} dev server${done === 1 ? '' : 's'}`, done, failed, output: { kind: 'text', text: lines.join('\n') } };
    },
};

// ---------------------------------------------------------------------------------------------------------------

const RUNTIME_FILE = /^(?:node|python|pythonw|py|deno|bun|ruby|php|dotnet|hugo)(?:\.exe)?$/i;

/**
 * How a running dev server can be started again: its own runtime (node.exe, python.exe…) with its own arguments, in its
 * project folder. Anything else (a .cmd wrapper, an unknown folder) is watched only, never started by Fyx.
 */
function restartCommand(server) {
    if (!server.commandLine || !server.folder) {
        return undefined;
    }
    const argv = splitCommandLine(server.commandLine);
    if (!argv.length || !RUNTIME_FILE.test(nodePath.win32.basename(argv[0])) || argv.some((a) => /[\r\n]/.test(a)) || argv.length > 40) {
        return undefined;
    }
    return { file: argv[0], args: argv.slice(1), cwd: server.folder };
}

/** The dev script of a project: "dev", else "start", else "serve". */
async function devScript(ctx, folder) {
    try {
        const pkg = JSON.parse(await ctx.fs.readFile(nodePath.join(folder, 'package.json'), 'utf8'));
        return ['dev', 'start', 'serve'].find((s) => pkg.scripts && typeof pkg.scripts[s] === 'string');
    } catch {
        return undefined;
    }
}

const keepRunning = {
    id: 'keep-dev-server-running',
    category: 9,
    title: 'Keep your dev server running',
    examples: ['keep my dev server running', 'restart vite if it crashes', 'my server keeps crashing', 'keep packlight running', 'server baar baar band ho jata hai'],
    match(text) {
        const score = scoreRules(text, [
            { all: [/\b(?:keep|make sure|ensure)\b/, /\b(?:server|vite|next|app|it|project|localhost|backend|frontend)\b/, /\b(?:running|alive|up|on)\b/], score: 0.95 },
            { all: [/\b(?:restart|revive|bring back)\b/, /\b(?:server|vite|next|backend)\b/, /\b(?:if|when|whenever)\b/], score: 0.9 },
            { all: [/\bserver\b/, /\b(?:keeps|keep) (?:crashing|stopping|dying|closing|going down)\b|\bcrashing\b|\bclosed\b.*\bagain\b|\bagain\b.*\bclosed\b/], score: 0.85 },
            { all: [/\bkeep\b/, /\b(?:running|alive)\b/], not: [/\b(?:laptop|computer|music|screen|song|video)\b/], score: 0.8 },
        ]);
        return score ? { score, params: { project: projectHint(text) } } : null;
    },
    async plan(params, ctx) {
        const r = await listDevServers(ctx);
        let servers = r.servers;
        if (params.project) {
            const h = params.project.toLowerCase();
            servers = servers.filter((s) => (s.folder || '').toLowerCase().includes(h) || s.tool.toLowerCase().includes(h));
        }
        if (servers.length > 1) {
            servers = servers.filter((s) => !s.stale.length).slice(0, 1).concat(servers.filter((s) => s.stale.length)).slice(0, 1);
        }
        if (servers.length === 1) {
            const s = servers[0];
            const cmd = restartCommand(s);
            return {
                summary: cmd ? `Keep ${label(s)} running: if it stops, start it again (up to 3 times in 10 minutes)` : `Watch ${label(s)} and tell you if it stops`,
                details: [
                    `Watching PID ${s.pid}${s.folder ? ` in ${s.folder}` : ''}`,
                    cmd ? `If it stops: ${nodePath.win32.basename(cmd.file)} ${cmd.args.map((a) => nodePath.win32.basename(a)).join(' ')}, in the same folder` : "I can't see how it was started (or its folder), so I won't start it myself",
                    'After 3 restarts in 10 minutes I stop trying and show you its last lines',
                ],
                changes: [],
                needsOk: true,
                keeper: { name: label(s), pid: s.pid, port: s.port, ...(cmd || {}) },
            };
        }
        // Nothing running: start the project's own dev script and keep it going.
        const found = await findProjects(ctx, { limit: 12, hint: params.project });
        const projects = pickProjects(found.list, params.project).filter((p) => p);
        for (const p of projects.slice(0, params.project ? 3 : 1)) {
            const script = await devScript(ctx, p.folder);
            if (!script) {
                continue;
            }
            const npm = await findNpm(ctx);
            if (!npm) {
                return { summary: `${p.name}'s dev server is not running, and npm is not installed to start it`, needsOk: false };
            }
            return {
                summary: `Start ${p.name}'s dev server (npm run ${script}) and keep it running`,
                details: [`In ${p.folder}`, 'If it stops, I start it again, up to 3 times in 10 minutes, then tell you why it stopped'],
                changes: [],
                needsOk: true,
                keeper: { name: `${p.name} (npm run ${script})`, file: npm.node, args: [npm.cli, 'run', script], cwd: p.folder },
            };
        }
        return { summary: params.project ? `No dev server for "${params.project}" is running, and I couldn't find its dev script` : 'No dev server is running, and I could not tell which project to start', details: found.notes.slice(0, 2), needsOk: false };
    },
    async run(plan, ctx) {
        if (!plan.keeper) {
            return { ok: false, summary: plan.summary };
        }
        if (!plan.keeper.pid && typeof ctx.spawn !== 'function') {
            return { ok: false, summary: 'Starting programs is not available here' };
        }
        const keeper = createKeeper(plan.keeper, ctx);
        if (ctx.keepers && typeof ctx.keepers.add === 'function') {
            ctx.keepers.add(keeper);
        }
        keeper.start();
        const first = keeper.state().events[0];
        return { ok: true, summary: first ? first.text : plan.summary, done: 1, keeper };
    },
};

// ---------------------------------------------------------------------------------------------------------------

/** The port a request names: "port 3000", ":5173", "EADDRINUSE :::8080", or one bare 4-5 digit number. */
function portFrom(text) {
    const t = String(text || '');
    const m = /\bport\s*(?:no\.?|number)?\s*:?\s*(\d{2,5})\b/i.exec(t) || /:(\d{2,5})\b/.exec(t) || /\b(\d{4,5})\b/.exec(t);
    const n = m ? Number(m[1]) : NaN;
    return n >= 1 && n <= 65535 ? n : undefined;
}

const portBusy = {
    id: 'port-busy',
    category: 9,
    title: 'Free a busy port',
    examples: ['port 3000 is busy', 'EADDRINUSE: address already in use :::5173', 'who is using port 8080', 'kill whatever is on 3000', 'port 3000 already in use hai'],
    match(text) {
        const port = portFrom(text);
        const score = scoreRules(text, [
            { all: [/\beaddrinuse\b|\baddress already in use\b|\bport (?:is )?already in use\b/], score: 0.97 },
            { all: [/\bport\b/, /\b(?:busy|in use|used|taken|occupied|blocked|already|free|kill|stop|who|which|what|holding|using)\b/], score: 0.95 },
            { all: [/\b(?:kill|stop|free|who s|whats|what is|using)\b/, /(?:^| |:)\d{4,5}\b/], not: [/\b(?:gb|mb|kb|rs|inr|usd|rupees|minutes|seconds|files)\b/], score: 0.8 },
        ]);
        return score && port ? { score, params: { port } } : null;
    },
    async plan(params, ctx) {
        const port = params.port;
        if (!port) {
            return { summary: 'Which port? Say it like "port 3000 is busy"', needsOk: false };
        }
        const r = await portOwners(ctx, port);
        if (r.error && !r.owners.length) {
            return { summary: r.error, needsOk: false };
        }
        if (!r.owners.length) {
            return { summary: `Nothing is using port ${port} right now`, details: ['It may have been freed a moment ago: try starting your app again', 'If it still says busy, the app may be using another address (IPv6 ::1 vs 127.0.0.1)'], needsOk: false, changes: [] };
        }
        const all = await ports(ctx);
        const used = new Set((all.list || []).map((l) => l.port));
        const free = Array.from({ length: 20 }, (_, i) => port + 1 + i).find((p) => p <= 65535 && !used.has(p));
        const ok = r.owners.filter((o) => o.verdict.ok);
        const no = r.owners.filter((o) => !o.verdict.ok);
        const describe = (o) => {
            const dev = devServerOf(o.listener, o.proc);
            return `${o.proc ? o.proc.name : 'an unknown program'} (PID ${o.listener.pid})${dev && dev.folder ? ` from ${dev.folder}` : dev ? `, ${dev.tool}` : ''}`;
        };
        if (!ok.length) {
            return {
                summary: `Port ${port} is held by ${no.map(describe).join(', ')}, and I won't stop it`,
                details: [...no.map((o) => `${o.proc ? o.proc.name : `PID ${o.listener.pid}`}: ${o.verdict.why}`), free ? `Port ${free} is free: start your app on that instead` : 'Start your app on another port'],
                changes: [],
                needsOk: false,
                freePort: free,
            };
        }
        return {
            summary: `Port ${port} is used by ${ok.map(describe).join(', ')}. Stop it?`,
            details: [
                ...ok.map((o) => `${describe(o)}${o.proc && o.proc.started ? `, running since ${ago(o.proc.started, now(ctx))}` : ''}`),
                ...ok.filter((o) => o.proc && o.proc.commandLine).map((o) => `Started as: ${o.proc.commandLine.slice(0, 160)}`).slice(0, 2),
                ...no.map((o) => `Also on it, not stopped: ${describe(o)} (${o.verdict.why})`),
                'Anything unsaved in it is lost',
                ...(free ? [`Or leave it and use port ${free}, which is free`] : []),
            ].slice(0, 8),
            changes: ok.map((o) => ({ op: 'stop', pid: o.listener.pid, port, name: o.proc.name, started: o.proc.started })),
            needsOk: true,
            freePort: free,
        };
    },
    async run(plan, ctx) {
        const todo = (plan.changes || []).filter((c) => c.op === 'stop');
        if (!todo.length) {
            return { ok: false, summary: plan.summary };
        }
        const port = todo[0].port;
        const fresh = await portOwners(ctx, port);
        const lines = [];
        let done = 0;
        const failed = [];
        for (const c of todo) {
            const o = fresh.owners.find((x) => x.listener.pid === c.pid);
            if (!o) {
                lines.push(`${c.name} had already let go of the port`);
                continue;
            }
            if (!o.verdict.ok || (o.proc && o.proc.name !== c.name) || (c.started && o.proc && o.proc.started && Math.abs(o.proc.started - c.started) > 2000)) {
                failed.push({ change: c, error: o.verdict.ok ? 'a different program holds it now' : o.verdict.why });
                lines.push(`Did not stop PID ${c.pid}: ${failed[failed.length - 1].error}`);
                continue;
            }
            const r = await stopProcess(ctx, c.pid);
            if (r.ok) {
                done++;
            } else {
                failed.push({ change: c, error: r.error });
                lines.push(`${c.name}: ${r.error}`);
            }
        }
        const after = await portOwners(ctx, port);
        const freeNow = !after.owners.length;
        return {
            ok: freeNow && !failed.length,
            summary: freeNow ? `Port ${port} is free now` : `Port ${port} is still in use${failed.length ? `: ${failed[0].error}` : ''}`,
            done,
            failed,
            output: lines.length ? { kind: 'text', text: lines.join('\n') } : undefined,
        };
    },
};

module.exports = { skills: [devServers, keepRunning, portBusy], listDevServers, restartCommand, portFrom, devScript };
