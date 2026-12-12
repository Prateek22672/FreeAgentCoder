'use strict';

/**
 * Quick switches for the Control Centre panel (6 Dec 2026): dark mode, the built-in screen's brightness, Bluetooth and Wi-Fi.
 * Windows has no single call for these, so each one runs a small, short-lived program (reg.exe or PowerShell) and reads what it
 * prints. Every function is async, never throws, and answers within about 4 seconds, because a panel must never hang on a slow
 * or missing piece of hardware. On anything but Windows everything says "not available".
 *
 * What goes into a script is only ever a fixed text, a 0/1, a whole number 0..100, or one of two fixed radio names looked up
 * from a table. Anything else is refused before any program starts, so no typed text can reach PowerShell.
 *
 * The program runner is swappable (_setRunner) so the tests need no real Windows settings.
 */
const { execFile } = require('child_process');

const TIMEOUT_MS = 4000;
const POWERSHELL = 'powershell.exe';
// Written with \\ on purpose: this is the real registry path with single backslashes.
const PERSONALIZE = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize';
// The only two radios the panel has, mapped to the names Windows' Radio API uses.
const RADIO_KINDS = new Map([['bluetooth', 'Bluetooth'], ['wifi', 'WiFi']]);

const isWindows = () => process.platform === 'win32';
const psArgs = (script) => ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script];
const lastLine = (out) => String(out).split(/\r?\n/).map((s) => s.trim()).filter(Boolean).pop() || '';

/* ---------- the small PowerShell scripts (fixed text; see the note at the top) ---------- */

// Reading a screen that is not there fails with "not supported" on a desktop PC: that is an answer ("none"), not a fault.
const NO_SUCH_HARDWARE = `$c = ''; try { $c = $_.Exception.NativeErrorCode.ToString() } catch { }; if ($c -in 'NotSupported','InvalidClass','InvalidNamespace','NotFound') { 'none' } else { exit 1 }`;

const READ_BRIGHTNESS = `$ErrorActionPreference = 'Stop'
try {
    $b = @(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness)
    if ($b.Count -eq 0) { 'none' } else { [int]$b[0].CurrentBrightness }
} catch { ${NO_SUCH_HARDWARE} }`;

const writeBrightness = (pct) => `$ErrorActionPreference = 'Stop'
try {
    $m = @(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods)
    if ($m.Count -eq 0) { 'none' } else {
        foreach ($i in $m) { Invoke-CimMethod -InputObject $i -MethodName WmiSetBrightness -Arguments @{ Timeout = [uint32]1; Brightness = [byte]${pct} } | Out-Null }
        'ok'
    }
} catch { ${NO_SUCH_HARDWARE} }`;

// Tells open apps to look at the theme again (without it only apps started later pick up the change).
const BROADCAST_THEME = `$ErrorActionPreference = 'Stop'
Add-Type -Namespace Fyx -Name Win -MemberDefinition '[DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint Msg, UIntPtr wParam, string lParam, uint flags, uint timeout, out UIntPtr result);'
$r = [UIntPtr]::Zero
[void][Fyx.Win]::SendMessageTimeout([IntPtr]0xffff, 0x1A, [UIntPtr]::Zero, 'ImmersiveColorSet', 2, 1000, [ref]$r)`;

// Waiting on a Windows Runtime call from PowerShell needs this wrapper. Each wait is capped so the script ends inside the 4 s.
const WINRT_HEAD = `$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -match '^IAsyncOperation.1$' })[0]
function Await($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); if (-not $t.Wait(1800)) { throw 'timeout' }; $t.Result }`;

// Finds the radio and hands it to `act`. Prints "denied" when Windows will not let this app touch radios, "none" when there is no such radio.
const radioScript = (kindName, act) => `${WINRT_HEAD}
try {
    [Windows.Devices.Radios.Radio, Windows.System.Devices, ContentType = WindowsRuntime] | Out-Null
    [Windows.Devices.Radios.RadioAccessStatus, Windows.System.Devices, ContentType = WindowsRuntime] | Out-Null
    [Windows.Devices.Radios.RadioState, Windows.System.Devices, ContentType = WindowsRuntime] | Out-Null
    $access = Await ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus])
    if ($access.ToString() -ne 'Allowed') { 'denied' } else {
        $list = Await ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
        $radio = $list | Where-Object { $_.Kind.ToString() -eq '${kindName}' } | Select-Object -First 1
        if (-not $radio) { 'none' } else { ${act} }
    }
} catch { exit 1 }`;

const READ_RADIO = '$radio.State.ToString().ToLower()';
const setRadioState = (stateName) => `(Await ($radio.SetStateAsync([Windows.Devices.Radios.RadioState]::${stateName})) ([Windows.Devices.Radios.RadioAccessStatus])).ToString().ToLower()`;

/* ---------- running programs ---------- */

/**
 * The real runner: runs one program with no shell and resolves with what it printed. Rejects on a failed start, a non-zero exit
 * or a timeout (the timeout also kills it). Replaceable in tests with the same shape: (file, args, timeoutMs) => Promise<string>.
 */
function realRunner(file, args, timeoutMs) {
    return new Promise((resolve, reject) => {
        const child = execFile(file, args, { timeout: timeoutMs, windowsHide: true, encoding: 'utf8', maxBuffer: 256 * 1024 }, (err, stdout) => (err ? reject(err) : resolve(String(stdout))));
        if (child.stdin) {
            child.stdin.on('error', () => undefined);
            child.stdin.end();
        }
    });
}

let runner = realRunner;
let budgetMs = TIMEOUT_MS;
// Answers meaning "this computer has no such hardware" are kept for the session so a desktop PC is not asked again and again.
// "Off", "denied" and failures are never kept: those can change or pass.
const noHardware = new Set();
// A question already being asked is shared, so a panel that asks twice quickly does not pile up PowerShell processes.
const inflight = new Map();

/** One call's clock: every program in the call shares the same budget, and the runner is raced against it even if it hangs. */
function startCall() {
    const end = Date.now() + budgetMs;
    return (file, args) => {
        const left = end - Date.now();
        if (left < 20) {
            return Promise.reject(new Error('out of time'));
        }
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('timed out')), left);
            Promise.resolve()
                .then(() => runner(file, args, left))
                .then(
                    (out) => { clearTimeout(timer); resolve(String(out == null ? '' : out)); },
                    (err) => { clearTimeout(timer); reject(err); },
                );
        });
    };
}

/** Shares one running question between callers. `ask` must never reject. */
function shared(key, ask) {
    if (!inflight.has(key)) {
        const p = ask().then((value) => {
            if (inflight.get(key) === p) {
                inflight.delete(key);
            }
            return value;
        });
        inflight.set(key, p);
    }
    return inflight.get(key);
}

/** Tests only: swap the runner (no argument = the real one) and forget every cached answer. opts.timeoutMs shortens the 4 s budget. */
function _setRunner(fn, opts) {
    runner = typeof fn === 'function' ? fn : realRunner;
    budgetMs = opts && opts.timeoutMs > 0 ? opts.timeoutMs : TIMEOUT_MS;
    noHardware.clear();
    inflight.clear();
}

/* ---------- dark mode ---------- */

/** true = apps use dark mode, false = light, null = could not tell. */
async function getDark() {
    if (!isWindows()) {
        return null;
    }
    try {
        const out = await startCall()('reg.exe', ['query', PERSONALIZE, '/v', 'AppsUseLightTheme']);
        const hit = /AppsUseLightTheme\s+REG_DWORD\s+0x([0-9a-f]+)/i.exec(out);
        return hit ? parseInt(hit[1], 16) === 0 : null;
    } catch {
        return null;
    }
}

/** Writes both theme values (0 = dark, 1 = light), then tells open apps. Only true or false are accepted. */
async function setDark(on) {
    if (!isWindows() || typeof on !== 'boolean') {
        return false;
    }
    const run = startCall();
    const value = on ? '0' : '1';
    const write = (name) => run('reg.exe', ['add', PERSONALIZE, '/v', name, '/t', 'REG_DWORD', '/d', value, '/f']);
    const results = await Promise.allSettled([write('AppsUseLightTheme'), write('SystemUsesLightTheme')]);
    if (results.some((r) => r.status !== 'fulfilled')) {
        return false;
    }
    // The values are written, so a failed broadcast is not a failure: apps started later still follow it.
    await run(POWERSHELL, psArgs(BROADCAST_THEME)).catch(() => undefined);
    return true;
}

/* ---------- brightness (the built-in screen only; external monitors do not answer) ---------- */

/** 0..100, or null when there is no built-in screen or it could not be read. */
async function getBrightness() {
    if (!isWindows() || noHardware.has('brightness')) {
        return null;
    }
    return shared('brightness', async () => {
        try {
            const line = lastLine(await startCall()(POWERSHELL, psArgs(READ_BRIGHTNESS)));
            if (line === 'none') {
                noHardware.add('brightness');
                return null;
            }
            return /^\d{1,3}$/.test(line) ? Math.min(100, Number(line)) : null;
        } catch {
            return null;
        }
    });
}

/** Sets the built-in screen. A number is rounded to a whole percent (50.5 -> 51) and held to 0..100; anything else is refused. */
async function setBrightness(pct) {
    if (!isWindows() || typeof pct !== 'number' || !Number.isFinite(pct) || noHardware.has('brightness')) {
        return false;
    }
    const whole = Math.min(100, Math.max(0, Math.round(pct)));
    inflight.delete('brightness');
    try {
        const line = lastLine(await startCall()(POWERSHELL, psArgs(writeBrightness(whole))));
        if (line === 'none') {
            noHardware.add('brightness');
        }
        return line === 'ok';
    } catch {
        return false;
    }
}

/* ---------- Bluetooth and Wi-Fi ---------- */

/** 'on' | 'off' | 'none' (no such radio, not allowed, or could not tell). */
async function getRadio(kind) {
    const kindName = typeof kind === 'string' ? RADIO_KINDS.get(kind) : undefined;
    if (!isWindows() || !kindName || noHardware.has(`radio:${kind}`)) {
        return 'none';
    }
    return shared(`radio:${kind}`, async () => {
        try {
            const line = lastLine(await startCall()(POWERSHELL, psArgs(radioScript(kindName, READ_RADIO))));
            if (line === 'none') {
                noHardware.add(`radio:${kind}`);
            }
            return line === 'on' || line === 'off' ? line : 'none';
        } catch {
            return 'none';
        }
    });
}

/** Turns a radio on or off. Only 'bluetooth' | 'wifi' and a true/false are accepted; true when Windows allowed it. */
async function setRadio(kind, on) {
    const kindName = typeof kind === 'string' ? RADIO_KINDS.get(kind) : undefined;
    if (!isWindows() || !kindName || typeof on !== 'boolean' || noHardware.has(`radio:${kind}`)) {
        return false;
    }
    inflight.delete(`radio:${kind}`);
    try {
        const line = lastLine(await startCall()(POWERSHELL, psArgs(radioScript(kindName, setRadioState(on ? 'On' : 'Off')))));
        if (line === 'none') {
            noHardware.add(`radio:${kind}`);
        }
        return line === 'allowed';
    } catch {
        return false;
    }
}

module.exports = { getDark, setDark, getBrightness, setBrightness, getRadio, setRadio, _setRunner };
