'use strict';

/**
 * Test support only: a pretend Windows that answers the fixed commands in commands.js from plain data, so the skills'
 * tests can run anywhere and simulate bad conditions (a missing cmdlet, access denied, PID 4, a process that dies).
 * Never used by Fyx itself.
 */

const { SCRIPTS, encode } = require('./commands');

const SCRIPT_OF = new Map(Object.entries(SCRIPTS).map(([k, v]) => [encode(v), k]));

/**
 * @param {{
 *   procs?: { pid, ppid?, name, commandLine?, exe?, sessionId?, memory?, cpu?, cpuBefore?, started?, responding?, window?, title?, denied?, protected? }[],
 *   listeners?: { port, pid, address? }[],
 *   broken?: { powershell?: boolean, netstat?: boolean, tasklist?: boolean, cmdlets?: string[] },
 *   startup?: number,
 *   npm?: (args, opts) => { code, stdout?, stderr?, error? },
 *   python?: (file, args, opts) => { code, stdout?, stderr?, error? },
 * }} world
 */
function fakeMachine(world = {}) {
    const procs = (world.procs || []).map((p) => ({ sessionId: 1, ...p }));
    const listeners = world.listeners || [];
    const broken = world.broken || {};
    const calls = [];
    const missingCmdlet = (name) => ({ code: 1, stdout: '', stderr: `${name} : The term '${name}' is not recognized as the name of a cmdlet, function, script file, or operable program.\r\n    + CategoryInfo          : ObjectNotFound: (${name}:String) [], CommandNotFoundException` });
    const iso = (ms) => (ms ? new Date(ms).toISOString() : null);

    function powershell(script) {
        if (broken.powershell) {
            return { code: -1, stdout: '', stderr: '', error: 'ENOENT' };
        }
        const cmdlets = broken.cmdlets || [];
        if (script === 'processes') {
            if (cmdlets.includes('Get-CimInstance')) {
                return missingCmdlet('Get-CimInstance');
            }
            const rows = procs.map((p) => ({
                ProcessId: p.pid,
                ParentProcessId: p.ppid ?? 0,
                Name: p.name,
                CommandLine: p.denied ? null : p.commandLine ?? null,
                ExecutablePath: p.denied ? null : p.exe ?? null,
                SessionId: p.sessionId,
                WorkingSetSize: p.memory ?? 0,
                KernelModeTime: 0,
                UserModeTime: Math.round((p.cpu || 0) * 1e7),
                Started: iso(p.started),
            }));
            return { code: 0, stdout: JSON.stringify(rows.length === 1 ? rows[0] : rows), stderr: '' };
        }
        if (script === 'ports') {
            if (cmdlets.includes('Get-NetTCPConnection')) {
                return missingCmdlet('Get-NetTCPConnection');
            }
            return { code: 0, stdout: JSON.stringify(listeners.map((l) => ({ LocalAddress: l.address || '0.0.0.0', LocalPort: l.port, OwningProcess: l.pid }))), stderr: '' };
        }
        if (script === 'windows') {
            if (cmdlets.includes('Get-Process')) {
                return missingCmdlet('Get-Process');
            }
            return { code: 0, stdout: JSON.stringify(procs.map((p) => ({ Id: p.pid, ProcessName: p.name.replace(/\.exe$/i, ''), Responding: p.responding !== false, MainWindowTitle: p.title || '', Window: p.window || 0, Path: p.denied ? null : p.exe ?? null, SessionId: p.sessionId, Started: iso(p.started) }))), stderr: '' };
        }
        if (script === 'sample') {
            if (cmdlets.includes('Get-Process')) {
                return missingCmdlet('Get-Process');
            }
            const rows = procs.map((p) => ({ Id: p.pid, Name: p.name.replace(/\.exe$/i, ''), Cpu: p.denied ? null : (p.cpuBefore || 0) + (p.cpu || 0), Before: p.denied ? null : p.cpuBefore || 0, Ws: p.memory || 0, SessionId: p.sessionId }));
            return { code: 0, stdout: JSON.stringify({ procs: rows, startup: world.startup ?? null, ms: 1000 }), stderr: '' };
        }
        return { code: 1, stdout: '', stderr: 'unknown script' };
    }

    async function run(file, args, opts = {}) {
        calls.push({ file, args, opts });
        const base = String(file).split(/[\\/]/).pop().toLowerCase();
        if (base === 'powershell.exe') {
            const script = SCRIPT_OF.get(args[3]);
            return powershell(script);
        }
        if (base === 'netstat.exe') {
            if (broken.netstat) {
                return { code: -1, stdout: '', stderr: '', error: 'ENOENT' };
            }
            const v6 = args.length === 1;
            const lines = ['', 'Active Connections', '', '  Proto  Local Address          Foreign Address        State           PID'];
            for (const l of listeners) {
                const addr = l.address || '0.0.0.0';
                const isV6 = addr.includes(':');
                if (isV6 && !v6) {
                    continue;
                }
                lines.push(`  TCP    ${isV6 ? `[${addr}]` : addr}:${l.port}${' '.repeat(8)}${isV6 ? '[::]:0' : '0.0.0.0:0'}              ${world.listenWord || 'LISTENING'}       ${l.pid}`);
            }
            lines.push('  TCP    192.168.1.5:50123      142.250.1.1:443        ESTABLISHED     5000');
            return { code: 0, stdout: lines.join('\r\n'), stderr: '' };
        }
        if (base === 'tasklist.exe') {
            if (broken.tasklist) {
                return { code: -1, stdout: '', stderr: '', error: 'ENOENT' };
            }
            return { code: 0, stdout: procs.map((p) => `"${p.name}","${p.pid}","${p.sessionId === 0 ? 'Services' : 'Console'}","${p.sessionId}","${Math.round((p.memory || 0) / 1024).toLocaleString('en-US')} K"`).join('\r\n'), stderr: '' };
        }
        if (base === 'taskkill.exe') {
            const pid = Number(args[1]);
            const i = procs.findIndex((p) => p.pid === pid);
            if (i < 0) {
                return { code: 128, stdout: '', stderr: `ERROR: The process "${pid}" not found.` };
            }
            if (procs[i].protected) {
                return { code: 1, stdout: '', stderr: `ERROR: The process with PID ${pid} could not be terminated.\r\nReason: Access is denied.` };
            }
            procs.splice(i, 1);
            for (let j = listeners.length - 1; j >= 0; j--) {
                if (listeners[j].pid === pid) {
                    listeners.splice(j, 1);
                }
            }
            return { code: 0, stdout: `SUCCESS: The process with PID ${pid} has been terminated.`, stderr: '' };
        }
        if (base === 'node.exe' && /npm-cli\.js$/i.test(args[0] || '')) {
            return world.npm ? world.npm(args, opts) : { code: 0, stdout: 'added 12 packages in 3s', stderr: '' };
        }
        if (/^(?:py|python)\.exe$/.test(base)) {
            return world.python ? world.python(file, args, opts) : { code: 0, stdout: 'ok', stderr: '' };
        }
        return { code: -1, stdout: '', stderr: `${file} is not on this fake machine`, error: 'ENOENT' };
    }

    return { run, calls, procs, listeners };
}

/** A clock for tests: now() moves only when told, and every wait(ms) moves it by ms at once. */
function fakeClock(start = new Date(2026, 11, 9, 18, 30).getTime()) {
    let t = start;
    return {
        now: () => t,
        wait: async (ms) => {
            t += ms;
        },
        advance: (ms) => {
            t += ms;
        },
    };
}

module.exports = { fakeMachine, fakeClock };
