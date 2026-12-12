'use strict';

/**
 * Starting with Windows when Fyx comes from the Microsoft Store (an MSIX package). There, app.setLoginItemSettings does
 * nothing: a packaged app starts at sign-in only through the startup task its manifest declares (store/appx-extensions.xml,
 * task "FyxStartup"), and only Windows' StartupTask API turns that task on or off. Electron cannot reach that API, so a
 * short PowerShell run does. It is started by Fyx, so it runs inside Fyx's package with Fyx's identity, which the API
 * needs; outside a package the API refuses, and Fyx says so instead of pretending.
 *
 * What the person sees is always read back from Windows, never assumed: a switch is shown only when Fyx could read the
 * task, and when Windows says only the person can change it (they turned it off in Settings or Task Manager, or a policy
 * decides), Fyx says that and opens Settings > Apps > Startup instead of showing a switch that would do nothing.
 */

const { execFile } = require('node:child_process');

const TASK_ID = 'FyxStartup';
const SETTINGS_PAGE = 'ms-settings:startupapps';
const ACTIONS = ['read', 'enable', 'disable'];
const STATES = ['Disabled', 'DisabledByUser', 'Enabled', 'DisabledByPolicy', 'EnabledByPolicy'];

/**
 * The PowerShell for one action. Only the fixed task id and an action from ACTIONS are ever put in it, so nothing from
 * outside can change what runs. "IAsyncOperation?1" matches the generic AsTask overload without typing a backtick.
 */
function script(action) {
    if (!ACTIONS.includes(action)) {
        throw new Error(`Unknown startup action: ${action}`);
    }
    return [
        "$ErrorActionPreference = 'Stop'",
        'try {',
        '  Add-Type -AssemblyName System.Runtime.WindowsRuntime',
        '  $null = [Windows.ApplicationModel.StartupTask, Windows.ApplicationModel, ContentType = WindowsRuntime]',
        "  $asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation?1' } | Select-Object -First 1",
        "  function Wait-Op($op, [Type]$type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); if (-not $t.Wait(15000)) { throw 'Windows did not answer in time' }; $t.Result }",
        `  $task = Wait-Op ([Windows.ApplicationModel.StartupTask]::GetAsync('${TASK_ID}')) ([Windows.ApplicationModel.StartupTask])`,
        '  $state = [string]$task.State',
        `  if ('${action}' -eq 'enable' -and $state -eq 'Disabled') { $state = [string](Wait-Op ($task.RequestEnableAsync()) ([Windows.ApplicationModel.StartupTaskState])) }`,
        `  elseif ('${action}' -eq 'disable' -and $state -eq 'Enabled') { $task.Disable(); $state = [string]$task.State }`,
        "  [Console]::Out.WriteLine('STATE ' + $state)",
        '} catch {',
        "  [Console]::Out.WriteLine('ERROR ' + $_.Exception.Message)",
        '}',
    ].join('\n');
}

/** PowerShell's -EncodedCommand takes UTF-16LE in base64, which keeps every quote and brace out of the shell's way. */
const encode = (text) => Buffer.from(text, 'utf16le').toString('base64');

/** What the script printed, as { state } or { error }. */
function parse(stdout) {
    const line = String(stdout || '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l.startsWith('STATE ') || l.startsWith('ERROR '));
    if (!line) {
        return { error: 'No answer from Windows.' };
    }
    if (line.startsWith('ERROR ')) {
        return { error: line.slice(6).trim() || 'Windows refused.' };
    }
    const state = line.slice(6).trim();
    return STATES.includes(state) ? { state } : { error: `Unknown state: ${state}` };
}

/**
 * What Settings and the tray show for a reading. known: Fyx could read the task at all. on: it starts with Windows.
 * canToggle: Fyx's own switch really changes it. why: said when only Windows Settings can change it.
 */
function view(result) {
    switch (result?.state) {
        case 'Enabled':
            return { known: true, on: true, canToggle: true };
        case 'Disabled':
            return { known: true, on: false, canToggle: true };
        case 'DisabledByUser':
            return { known: true, on: false, canToggle: false, why: 'It was turned off in Windows, so only Windows can turn it back on.' };
        case 'DisabledByPolicy':
            return { known: true, on: false, canToggle: false, why: 'Your organisation has turned this off.' };
        case 'EnabledByPolicy':
            return { known: true, on: true, canToggle: false, why: 'Your organisation has turned this on.' };
        default:
            return { known: false, on: false, canToggle: false, why: 'Fyx could not read this from Windows.' };
    }
}

function defaultRun(action) {
    return new Promise((resolve) => {
        execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encode(script(action))], { windowsHide: true, timeout: 25000 }, (error, stdout) => {
            resolve(error && !stdout ? '' : String(stdout));
        });
    });
}

/** read() and set(on), each answering with view(): what Windows says now, after any change. */
function createStartupTask({ run = defaultRun } = {}) {
    let last = null;
    const ask = async (action) => {
        last = view(parse(await run(action)));
        return last;
    };
    return {
        read: () => ask('read'),
        set: (on) => ask(on ? 'enable' : 'disable'),
        last: () => last,
    };
}

module.exports = { TASK_ID, SETTINGS_PAGE, STATES, script, encode, parse, view, createStartupTask };
