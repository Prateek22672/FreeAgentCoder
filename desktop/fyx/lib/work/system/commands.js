'use strict';

/**
 * The only commands these skills run, each with the arguments it allows. Everything goes through `exec()`, which
 * refuses anything not on this list and hands `ctx.run(file, args, { cwd, timeoutMs })` an argument array, never a
 * shell string. PowerShell gets only the fixed scripts below (as -EncodedCommand), so nothing a person types ever
 * becomes part of a script; numbers (a PID, a port) are checked to be plain integers first.
 */

const nodePath = require('path');

/** Fixed PowerShell scripts. No double quotes, no text from the person. */
const SCRIPTS = {
    processes:
        "$ErrorActionPreference='Stop'; Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine,ExecutablePath,SessionId,WorkingSetSize,KernelModeTime,UserModeTime,@{n='Started';e={if($_.CreationDate){$_.CreationDate.ToString('o')}}} | ConvertTo-Json -Compress",
    ports: "$ErrorActionPreference='Stop'; Get-NetTCPConnection -State Listen | Select-Object LocalAddress,LocalPort,OwningProcess | ConvertTo-Json -Compress",
    windows:
        "$ErrorActionPreference='Stop'; Get-Process | Select-Object Id,ProcessName,Responding,MainWindowTitle,@{n='Window';e={[int64]$_.MainWindowHandle}},Path,SessionId,@{n='Started';e={try{$_.StartTime.ToString('o')}catch{$null}}} | ConvertTo-Json -Compress",
    // CPU sampled twice, one second apart, in one PowerShell start; plus how many apps start with Windows.
    sample:
        "$ErrorActionPreference='Stop'; $a=@{}; Get-Process | ForEach-Object { $a[$_.Id]=$_.CPU }; Start-Sleep -Milliseconds 1000; $p = Get-Process | ForEach-Object { [pscustomobject]@{Id=$_.Id;Name=$_.ProcessName;Cpu=$_.CPU;Before=$a[$_.Id];Ws=$_.WorkingSet64;SessionId=$_.SessionId} }; $s=$null; try { $s=@(Get-CimInstance Win32_StartupCommand).Count } catch {}; [pscustomobject]@{procs=$p;startup=$s;ms=1000} | ConvertTo-Json -Compress -Depth 3",
};

const encode = (script) => Buffer.from(script, 'utf16le').toString('base64');
const ENCODED = new Map(Object.entries(SCRIPTS).map(([k, v]) => [encode(v), k]));

const isInt = (s) => /^\d{1,10}$/.test(String(s));
const same = (args, list) => args.length === list.length && list.every((v, i) => args[i] === v);

/** Read-only git subcommands only: nothing that commits, pushes, checks out, resets or writes the index. */
const GIT_READ = new Set(['status', 'rev-parse', 'log', 'diff', 'symbolic-ref', 'show']);
const GIT_BLOCKED = /^--?(?:output|exec|ext-diff|upload-pack|receive-pack|config|git-dir|work-tree)/;

const COMMANDS = {
    git: {
        timeoutMs: 15_000,
        file: () => 'git',
        allow: (args) => {
            // ['-c', 'core.quotepath=false', '--no-optional-locks', '-C', folder, sub, ...]
            let i = 0;
            while (i < args.length && args[i].startsWith('-')) {
                if (args[i] === '-c') {
                    if (!/^(?:core\.quotepath=false|color\.ui=false|log\.showsignature=false)$/.test(args[i + 1] || '')) {
                        return false;
                    }
                    i += 2;
                } else if (args[i] === '-C') {
                    i += 2;
                } else if (args[i] === '--no-optional-locks' || args[i] === '--no-pager') {
                    i += 1;
                } else {
                    return false;
                }
            }
            return GIT_READ.has(args[i]) && !args.slice(i + 1).some((a) => GIT_BLOCKED.test(a));
        },
    },
    netstat: { timeoutMs: 10_000, file: () => 'netstat.exe', allow: (args) => same(args, ['-ano']) || same(args, ['-ano', '-p', 'TCP']) },
    tasklist: { timeoutMs: 10_000, file: () => 'tasklist.exe', allow: (args) => same(args, ['/FO', 'CSV', '/NH']) },
    // Stopping one process the person chose; never a tree, never by name.
    taskkill: { timeoutMs: 10_000, file: () => 'taskkill.exe', allow: (args) => args.length === 3 && args[0] === '/PID' && isInt(args[1]) && Number(args[1]) > 4 && args[2] === '/F' },
    // Exactly the fixed flags and one of the fixed scripts.
    powershell: {
        timeoutMs: 20_000,
        file: () => 'powershell.exe',
        allow: (args) => args.length === 4 && same(args.slice(0, 3), ['-NoProfile', '-NonInteractive', '-EncodedCommand']) && ENCODED.has(args[3]),
    },
    npm: {
        timeoutMs: 10 * 60_000,
        file: async (ctx, opts) => (opts && opts.npm && opts.npm.node) || (await findNpm(ctx))?.node,
        // [npm-cli.js, 'install', '--no-audit', '--no-fund'] or [npm-cli.js, 'run', script]
        allow: (args) =>
            args.length >= 2 &&
            /npm-cli\.js$/i.test(args[0]) &&
            (same(args.slice(1), ['install', '--no-audit', '--no-fund']) || (args[1] === 'run' && args.length === 3 && /^[\w:.-]{1,40}$/.test(args[2]))),
    },
    python: {
        timeoutMs: 10 * 60_000,
        file: async (ctx, opts) => (opts && opts.python) || (await findPython(ctx)),
        allow: (args) => same(args, ['-m', 'venv', '.venv']) || same(args, ['-3', '-m', 'venv', '.venv']) || same(args, ['-m', 'pip', 'install', '-r', 'requirements.txt']),
    },
};
/** The PowerShell arguments for one of SCRIPTS. */
const psArgs = (name) => ['-NoProfile', '-NonInteractive', '-EncodedCommand', encode(SCRIPTS[name])];

/**
 * Runs a command from the list. Never throws: { code, stdout, stderr, missing?, timedOut?, refused? }.
 * `missing` is set when the program is not on this computer; `refused` when the call is not on the list.
 */
async function exec(ctx, id, args, opts = {}) {
    const cmd = COMMANDS[id];
    if (!cmd) {
        return { code: -1, stdout: '', stderr: `"${id}" is not one of the commands Fyx runs`, refused: true };
    }
    const list = (args || []).map(String);
    if (!cmd.allow(list)) {
        return { code: -1, stdout: '', stderr: `Fyx does not run ${id} that way`, refused: true };
    }
    if (typeof ctx.run !== 'function') {
        return { code: -1, stdout: '', stderr: 'running programs is not available here', missing: true };
    }
    let file;
    try {
        file = await cmd.file(ctx, opts);
    } catch {
        file = undefined;
    }
    if (!file) {
        return { code: -1, stdout: '', stderr: `${id} is not installed on this computer`, missing: true };
    }
    try {
        const r = (await ctx.run(file, list, { timeoutMs: opts.timeoutMs || cmd.timeoutMs, cwd: opts.cwd })) || {};
        const stderr = String(r.stderr || '');
        const missing = r.error === 'ENOENT' || /ENOENT|is not recognized as (?:the name|an internal)/i.test(r.error || '');
        const timedOut = r.error === 'TIMEOUT' || r.timedOut === true;
        return { code: typeof r.code === 'number' ? r.code : missing || timedOut ? -1 : 0, stdout: String(r.stdout || ''), stderr, missing, timedOut };
    } catch (error) {
        const code = error && error.code;
        return { code: -1, stdout: '', stderr: String((error && error.message) || error), missing: code === 'ENOENT', timedOut: code === 'ETIMEDOUT' || (error && error.killed) === true };
    }
}

/** Runs one fixed PowerShell script and parses its JSON (an array always). `undefined` when it could not run. */
async function ps(ctx, name, opts = {}) {
    const r = await exec(ctx, 'powershell', psArgs(name), opts);
    if (r.code !== 0 || !r.stdout.trim()) {
        return { ok: false, error: r.missing ? 'PowerShell is not available' : firstLine(r.stderr) || 'PowerShell gave nothing back', missingCmdlet: /is not recognized|CommandNotFoundException|not found/i.test(r.stderr) };
    }
    try {
        const data = JSON.parse(r.stdout.trim().replace(/^﻿/, ''));
        return { ok: true, data };
    } catch {
        return { ok: false, error: 'PowerShell gave back something unreadable' };
    }
}

const firstLine = (s) => String(s || '').split(/\r?\n/).map((l) => l.trim()).find(Boolean) || '';

/** PATH folders, in order. */
function pathDirs(ctx) {
    const env = ctx.env || process.env;
    const raw = env.PATH || env.Path || '';
    return raw.split(';').map((d) => d.trim().replace(/^"|"$/g, '')).filter(Boolean);
}

const exists = (ctx, p) => ctx.fs.access(p).then(() => true, () => false);

/**
 * npm without a shell: Node's own node.exe and npm's npm-cli.js beside it (npm.cmd cannot be started without a shell
 * on Node 18.20+/20.12+). nvm-windows and the official installer both lay it out this way.
 */
async function findNpm(ctx) {
    if (ctx.npm) {
        return ctx.npm;
    }
    for (const dir of pathDirs(ctx)) {
        const node = nodePath.join(dir, 'node.exe');
        const cli = nodePath.join(dir, 'node_modules', 'npm', 'bin', 'npm-cli.js');
        if ((await exists(ctx, node)) && (await exists(ctx, cli))) {
            return { node, cli };
        }
    }
    return undefined;
}

/**
 * A real Python: never the WindowsApps alias, which opens the Microsoft Store instead of running anything.
 * The py launcher comes first (it is how python.org installs on Windows).
 */
async function findPython(ctx) {
    if (ctx.python) {
        return ctx.python;
    }
    const env = ctx.env || process.env;
    const tries = [];
    if (env.SystemRoot || env.windir) {
        tries.push(nodePath.join(env.SystemRoot || env.windir, 'py.exe'));
    }
    if (env.LOCALAPPDATA) {
        tries.push(nodePath.join(env.LOCALAPPDATA, 'Programs', 'Python', 'Launcher', 'py.exe'));
    }
    for (const dir of pathDirs(ctx)) {
        if (/\\Microsoft\\WindowsApps\\?$/i.test(dir)) {
            continue;
        }
        tries.push(nodePath.join(dir, 'python.exe'));
    }
    for (const t of tries) {
        if (await exists(ctx, t)) {
            return t;
        }
    }
    return undefined;
}

module.exports = { COMMANDS, SCRIPTS, exec, ps, psArgs, encode, findNpm, findPython, firstLine, pathDirs };
