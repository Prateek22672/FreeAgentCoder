'use strict';

/**
 * Looking at the computer, read only: running processes, listening ports, who holds a port, and whether a process is
 * one Fyx may ever offer to stop. Each probe has a second way when the first is missing (an old Windows without
 * Get-NetTCPConnection, a locked-down PowerShell): ports come from netstat (0.1 s, measured 9 Dec 2026) or
 * Get-NetTCPConnection (2-4 s); processes from Win32_Process or tasklist (no command lines then).
 *
 * `ctx.processes()` / `ctx.ports()` may be injected instead (main.js can cache them); the shapes are the ones below.
 */

const nodePath = require('path');
const { exec, ps } = require('./commands');

/**
 * @typedef {{ pid: number, ppid?: number, name: string, commandLine?: string|null, exe?: string|null, sessionId?: number,
 *   memory?: number, cpuMs?: number, started?: number, denied?: boolean }} Proc
 * @typedef {{ port: number, address: string, pid: number }} Listener
 */

const asArray = (x) => (Array.isArray(x) ? x : x == null ? [] : [x]);

/** Win32_Process rows → Proc. A row with no command line and no path was hidden from us (another user, protected). */
function fromCim(rows) {
    return asArray(rows)
        .filter((r) => r && Number.isInteger(r.ProcessId))
        .map((r) => ({
            pid: r.ProcessId,
            ppid: r.ParentProcessId,
            name: String(r.Name || ''),
            commandLine: r.CommandLine || null,
            exe: r.ExecutablePath || null,
            sessionId: typeof r.SessionId === 'number' ? r.SessionId : undefined,
            memory: Number(r.WorkingSetSize) || 0,
            cpuMs: ((Number(r.KernelModeTime) || 0) + (Number(r.UserModeTime) || 0)) / 10_000,
            started: r.Started ? Date.parse(r.Started) || undefined : undefined,
            denied: !r.CommandLine && !r.ExecutablePath,
        }));
}

/** tasklist /FO CSV /NH → Proc (no command lines, no parents). Memory is "12,345 K" in any locale's digits grouping. */
function fromTasklist(text) {
    const out = [];
    for (const line of String(text || '').split(/\r?\n/)) {
        const cells = [...line.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
        if (cells.length >= 5 && /^\d+$/.test(cells[1])) {
            out.push({ pid: Number(cells[1]), name: cells[0], sessionId: /^\d+$/.test(cells[3]) ? Number(cells[3]) : undefined, memory: (Number(cells[4].replace(/\D/g, '')) || 0) * 1024, commandLine: null, exe: null, limited: true });
        }
    }
    return out;
}

/** Every running process, or { error } when neither way works. */
async function processes(ctx) {
    if (typeof ctx.processes === 'function') {
        return { list: await ctx.processes(), via: 'injected' };
    }
    const cim = await ps(ctx, 'processes');
    if (cim.ok) {
        return { list: fromCim(cim.data), via: 'Win32_Process' };
    }
    const tl = await exec(ctx, 'tasklist', ['/FO', 'CSV', '/NH']);
    if (tl.code === 0 && tl.stdout.trim()) {
        return { list: fromTasklist(tl.stdout), via: 'tasklist', note: 'Windows did not give command lines, so folders are unknown' };
    }
    return { list: [], error: `I couldn't list running programs (${cim.error || 'no PowerShell'}; tasklist: ${tl.stderr.trim() || 'not available'})` };
}

/** netstat -ano → listeners. Locale-proof: a TCP row whose remote side is "*:0" is listening, whatever the state word. */
function fromNetstat(text) {
    const out = [];
    for (const line of String(text || '').split(/\r?\n/)) {
        const cols = line.trim().split(/\s+/);
        if (cols.length < 5 || !/^TCP/i.test(cols[0]) || !/:0$/.test(cols[2]) || !/^\d+$/.test(cols[cols.length - 1])) {
            continue;
        }
        const local = cols[1];
        const cut = local.lastIndexOf(':');
        const port = Number(local.slice(cut + 1));
        if (cut > 0 && port > 0) {
            out.push({ port, address: local.slice(0, cut).replace(/^\[|\]$/g, ''), pid: Number(cols[cols.length - 1]) });
        }
    }
    return dedupe(out);
}

function fromNetTcp(rows) {
    return dedupe(asArray(rows).filter((r) => r && r.LocalPort).map((r) => ({ port: Number(r.LocalPort), address: String(r.LocalAddress || ''), pid: Number(r.OwningProcess) })));
}

/** One row per port and process (IPv4 and IPv6 rows of one server become one). */
function dedupe(list) {
    const seen = new Map();
    for (const l of list) {
        const key = `${l.port}/${l.pid}`;
        if (!seen.has(key)) {
            seen.set(key, { ...l, addresses: [l.address] });
        } else if (!seen.get(key).addresses.includes(l.address)) {
            seen.get(key).addresses.push(l.address);
        }
    }
    return [...seen.values()].sort((a, b) => a.port - b.port);
}

/**
 * Listening TCP ports. `order` says which way first; the other is the fallback.
 * @returns {Promise<{ list: Listener[], via?: string, error?: string }>}
 */
async function ports(ctx, { order = ['netstat', 'powershell'] } = {}) {
    if (typeof ctx.ports === 'function') {
        return { list: await ctx.ports(), via: 'injected' };
    }
    const problems = [];
    for (const how of order) {
        if (how === 'netstat') {
            // One run lists TCP over IPv4 and IPv6 (and UDP, skipped).
            const r = await exec(ctx, 'netstat', ['-ano']);
            if (r.code === 0 && /TCP/i.test(r.stdout)) {
                return { list: fromNetstat(r.stdout), via: 'netstat' };
            }
            problems.push(`netstat: ${r.missing ? 'not available' : r.stderr.trim() || 'no output'}`);
        } else {
            const r = await ps(ctx, 'ports');
            if (r.ok) {
                return { list: fromNetTcp(r.data), via: 'Get-NetTCPConnection' };
            }
            problems.push(`Get-NetTCPConnection: ${r.missingCmdlet ? 'not on this Windows' : r.error}`);
        }
    }
    return { list: [], error: `I couldn't see which ports are in use (${problems.join('; ')})` };
}

/** Programs that are Windows itself, security, or what the desktop needs. Never offered for stopping. */
const CRITICAL = new Set(
    [
        'system', 'system idle process', 'secure system', 'registry', 'memory compression', 'smss.exe', 'csrss.exe', 'wininit.exe',
        'winlogon.exe', 'services.exe', 'lsass.exe', 'lsaiso.exe', 'svchost.exe', 'dwm.exe', 'fontdrvhost.exe', 'spoolsv.exe',
        'msmpeng.exe', 'nissrv.exe', 'securityhealthservice.exe', 'mpdefendercoreservice.exe', 'audiodg.exe', 'sihost.exe', 'ctfmon.exe',
        'taskhostw.exe', 'runtimebroker.exe', 'explorer.exe', 'startmenuexperiencehost.exe', 'shellexperiencehost.exe', 'searchhost.exe',
        'searchindexer.exe', 'wudfhost.exe', 'conhost.exe', 'dllhost.exe', 'lsm.exe', 'wlanext.exe', 'smartscreen.exe', 'textinputhost.exe',
        'applicationframehost.exe', 'userinit.exe', 'logonui.exe', 'wmiprvse.exe', 'trustedinstaller.exe', 'tiworker.exe', 'msiexec.exe',
    ],
);

/** This app's own session (Windows session id), from the process list. */
function mySession(list, ctx) {
    if (typeof ctx.sessionId === 'number') {
        return ctx.sessionId;
    }
    const me = list.find((p) => p.pid === (ctx.pid || process.pid));
    return me && typeof me.sessionId === 'number' ? me.sessionId : undefined;
}

/**
 * Whether Fyx may offer to stop this process, and if not, why (in plain words).
 * @param {Proc|undefined} proc
 * @param {Proc[]} list every process (to know this session)
 */
function stopVerdict(proc, list, ctx) {
    if (!proc) {
        return { ok: false, why: 'it is not running any more' };
    }
    if (proc.pid <= 4) {
        return { ok: false, why: 'it is Windows itself (System)' };
    }
    const name = proc.name.toLowerCase();
    if (CRITICAL.has(name) || CRITICAL.has(`${name}.exe`)) {
        return { ok: false, why: `${proc.name} is part of Windows, and stopping it can crash the computer` };
    }
    if (proc.sessionId === 0) {
        return { ok: false, why: `${proc.name} is a Windows service, not something you started` };
    }
    const mine = mySession(list, ctx);
    if (typeof mine === 'number' && typeof proc.sessionId === 'number' && proc.sessionId !== mine) {
        return { ok: false, why: `${proc.name} belongs to another person signed in on this computer` };
    }
    if (proc.pid === (ctx.pid || process.pid)) {
        return { ok: false, why: 'that is Fyx itself' };
    }
    if (proc.denied) {
        // Windows hid its details from this account: it may be an administrator's or another person's program.
        return { ok: false, why: `Windows would not show me what ${proc.name} is (it may be an administrator's program)` };
    }
    return { ok: true };
}

/**
 * Splits a Windows command line the way programs read it (CommandLineToArgvW rules: quotes, backslashes before quotes).
 * "C:\Program Files\nodejs\node.exe" "C:\a b\vite.js" --port 5173 → ['C:\Program Files\nodejs\node.exe', 'C:\a b\vite.js', '--port', '5173']
 */
function splitCommandLine(line) {
    const out = [];
    let cur = '';
    let inQuotes = false;
    let started = false;
    const s = String(line || '');
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (c === '\\') {
            let n = 0;
            while (s[i + n] === '\\') {
                n++;
            }
            if (s[i + n] === '"') {
                cur += '\\'.repeat(Math.floor(n / 2));
                if (n % 2 === 1) {
                    cur += '"';
                    i += n;
                } else {
                    i += n - 1;
                }
            } else {
                cur += '\\'.repeat(n);
                i += n - 1;
            }
            started = true;
        } else if (c === '"') {
            if (inQuotes && s[i + 1] === '"') {
                cur += '"';
                i++;
            } else {
                inQuotes = !inQuotes;
            }
            started = true;
        } else if (/\s/.test(c) && !inQuotes) {
            if (started) {
                out.push(cur);
                cur = '';
                started = false;
            }
        } else {
            cur += c;
            started = true;
        }
    }
    if (started) {
        out.push(cur);
    }
    return out;
}

/** Dev tools recognised from a command line, and what to call them. */
const DEV_TOOLS = [
    [/\bvite(?:\.js|\.mjs)?\b/i, 'vite'],
    [/\bnext(?:\.js)?\b.*\b(?:dev|start)\b|next[\\/]dist[\\/]bin[\\/]next/i, 'next'],
    [/react-scripts[\\/ ].*\bstart\b|react-scripts\b/i, 'react-scripts'],
    [/webpack(?:-dev-server)?\b.*\b(?:serve|dev)\b|webpack-dev-server/i, 'webpack'],
    [/\bnodemon\b/i, 'nodemon'],
    [/\bts-node-dev\b|\btsx\b.*watch/i, 'node (watch)'],
    [/\bastro\b.*\bdev\b/i, 'astro'],
    [/\bnuxi?\b.*\bdev\b/i, 'nuxt'],
    [/\bsvelte-kit\b|\bsveltekit\b/i, 'sveltekit'],
    [/\bremix\b.*\bdev\b/i, 'remix'],
    [/\bparcel\b/i, 'parcel'],
    [/\bng(?:\.js)?\b.*\bserve\b|@angular[\\/]cli/i, 'angular'],
    [/\bexpo\b.*\bstart\b/i, 'expo'],
    [/\bwrangler\b.*\bdev\b/i, 'wrangler'],
    [/\b(?:live-server|http-server|serve)(?:\.js)?\b/i, 'static server'],
    [/\bmanage\.py\b.*\brunserver\b/i, 'django'],
    [/\bflask\b.*\brun\b|-m\s+flask\b/i, 'flask'],
    [/\buvicorn\b/i, 'uvicorn'],
    [/\bgunicorn\b|\bwaitress-serve\b/i, 'python server'],
    [/-m\s+http\.server\b/i, 'python http.server'],
    [/\bstreamlit\b.*\brun\b/i, 'streamlit'],
    [/\bjupyter(?:-lab|-notebook)?\b|\bjupyter\b.*\b(?:lab|notebook)\b/i, 'jupyter'],
    [/\bhugo\b.*\bserver\b/i, 'hugo'],
    [/\bjekyll\b.*\bserve\b/i, 'jekyll'],
    [/\bphp\b.*\s-S\s/i, 'php -S'],
    [/\brails\b.*\b(?:s|server)\b/i, 'rails'],
    [/\bdotnet\b.*\b(?:watch|run)\b/i, 'dotnet'],
    [/\bbun\b.*\b(?:dev|run|--hot)\b/i, 'bun'],
    [/\bdeno\b.*\b(?:task|run)\b/i, 'deno'],
];

const RUNTIMES = /^(?:node|python|pythonw|py|deno|bun|ruby|php|java|javaw|dotnet|hugo|caddy)(?:\.exe)?$/i;

/** Whether a listener is a dev server someone started: a known runtime plus a known tool or a usual dev port. */
function devServerOf(listener, proc) {
    if (!proc || !RUNTIMES.test(proc.name)) {
        return undefined;
    }
    const cmd = proc.commandLine || '';
    const tool = (DEV_TOOLS.find(([re]) => re.test(cmd)) || [])[1];
    const devPort = (listener.port >= 3000 && listener.port <= 9999) || listener.port === 1313 || listener.port === 4321;
    if (!tool && !devPort) {
        return undefined;
    }
    return { port: listener.port, pid: proc.pid, name: proc.name, tool: tool || proc.name.replace(/\.exe$/i, ''), commandLine: cmd || null, folder: folderOf(proc), started: proc.started, ppid: proc.ppid, sessionId: proc.sessionId };
}

/**
 * The project a process runs in, from its command line: the folder above node_modules, above a .venv, or the folder
 * of a script it was given. Windows does not show another program's working folder, so this is a good guess, said so.
 */
function folderOf(proc) {
    const argv = splitCommandLine(proc.commandLine || '');
    const parts = [proc.exe || '', ...argv].filter(Boolean);
    for (const part of parts) {
        const norm = part.replace(/\//g, '\\');
        const nm = /^(.*?)\\node_modules\\/i.exec(norm);
        if (nm && /^[a-z]:\\|^\\\\/i.test(nm[1]) && !/\\(?:nodejs|npm|nvm|volta|pnpm|yarn)(?:\\|$)/i.test(nm[1]) && !/\\AppData\\Roaming\\npm$/i.test(nm[1])) {
            return nm[1];
        }
        const venv = /^(.*?)\\(?:\.venv|venv|env)\\Scripts\\/i.exec(norm);
        if (venv && /^[a-z]:\\/i.test(venv[1])) {
            return venv[1];
        }
    }
    // A script given by full path: node C:\work\api\server.js, python C:\site\manage.py runserver.
    for (const part of argv.slice(1)) {
        if (/^[a-z]:\\.+\.(?:m?js|cjs|ts|py)$/i.test(part)) {
            return nodePath.win32.dirname(part);
        }
    }
    return undefined;
}

/** Who listens on `port`: [{ listener, proc, verdict }] (empty when nobody does). */
async function portOwners(ctx, port) {
    const [p, pr] = await Promise.all([ports(ctx), processes(ctx)]);
    const list = pr.list || [];
    const owners = (p.list || [])
        .filter((l) => l.port === port)
        .map((l) => {
            const proc = list.find((x) => x.pid === l.pid) || (l.pid === 4 ? { pid: 4, name: 'System', sessionId: 0 } : l.pid === 0 ? { pid: 0, name: 'System Idle Process', sessionId: 0 } : undefined);
            return { listener: l, proc, verdict: stopVerdict(proc, list, ctx) };
        });
    return { owners, error: p.error, procError: pr.error, via: p.via, procVia: pr.via };
}

/** Stops one process the person chose (taskkill /PID n /F), then checks it is gone. */
async function stopProcess(ctx, pid) {
    const r = await exec(ctx, 'taskkill', ['/PID', String(pid), '/F']);
    if (r.refused) {
        return { ok: false, error: 'Fyx does not stop that process' };
    }
    if (r.code !== 0) {
        const denied = /access is denied|zugriff verweigert|accès refusé/i.test(r.stderr);
        const gone = /not found|nicht gefunden|introuvable/i.test(r.stderr);
        return gone ? { ok: true, already: true } : { ok: false, error: denied ? 'Windows did not allow it (it may need an administrator)' : r.stderr.trim() || `taskkill failed (${r.code})` };
    }
    return { ok: true };
}

module.exports = { processes, ports, portOwners, stopVerdict, stopProcess, splitCommandLine, devServerOf, folderOf, fromCim, fromTasklist, fromNetstat, fromNetTcp, CRITICAL, mySession, asArray };
