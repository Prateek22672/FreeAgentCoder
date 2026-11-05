'use strict';

/**
 * Opening an app by what people call it: "file explorer", "vs code", "chrome", "spotify". Windows' own apps that the
 * Start menu lists oddly are known here; everything else is found in the Start menu (Get-StartApps), so any installed
 * app opens without a list of paths. Only apps are opened: never a command or a path someone dictated.
 */

const KNOWN = [
    { names: ['file explorer', 'explorer', 'files', 'my files', 'this pc', 'my computer', 'folders'], command: 'explorer.exe', label: 'File Explorer' },
    { names: ['settings', 'windows settings', 'system settings', 'pc settings'], uri: 'ms-settings:', label: 'Settings' },
    { names: ['calculator', 'calc'], command: 'calc.exe', label: 'Calculator' },
    { names: ['notepad'], command: 'notepad.exe', label: 'Notepad' },
    { names: ['task manager'], command: 'taskmgr.exe', label: 'Task Manager' },
    { names: ['paint', 'ms paint'], command: 'mspaint.exe', label: 'Paint' },
    { names: ['snipping tool', 'screenshot', 'screen snip'], uri: 'ms-screenclip:', label: 'Snipping Tool' },
    { names: ['terminal', 'windows terminal', 'command prompt', 'cmd', 'powershell'], command: 'wt.exe', fallback: 'powershell.exe', label: 'Terminal' },
    { names: ['control panel'], command: 'control.exe', label: 'Control Panel' },
];

/** Names people use for apps listed under another name. */
const ALIASES = { 'vs code': 'visual studio code', vscode: 'visual studio code', code: 'visual studio code', chrome: 'google chrome', word: 'word', excel: 'excel', teams: 'microsoft teams', edge: 'microsoft edge', browser: 'microsoft edge' };

const norm = (s) => String(s || '').toLowerCase().replace(/^(?:the|my)\s+/, '').replace(/\s+app$/, '').replace(/[^a-z0-9+#]+/g, ' ').trim();

/**
 * @param {string} name what the person called it
 * @param {{ Name: string, AppID: string }[]} startApps the Start menu's apps, or on a Mac what is in Applications
 * @param {{ windowsApps?: boolean }} how whether Windows' own apps are there to be opened
 * @returns {{ kind: 'command', value: string, fallback?: string, label: string } | { kind: 'uri', value: string, label: string } | { kind: 'appid', value: string, label: string } | undefined}
 */
function findApp(name, startApps = [], { windowsApps = true } = {}) {
    const wanted = norm(name);
    if (!wanted) {
        return undefined;
    }
    const known = windowsApps && KNOWN.find((k) => k.names.includes(wanted));
    if (known) {
        return known.uri ? { kind: 'uri', value: known.uri, label: known.label } : { kind: 'command', value: known.command, ...(known.fallback ? { fallback: known.fallback } : {}), label: known.label };
    }
    const target = ALIASES[wanted] || wanted;
    const apps = startApps.filter((a) => a && a.Name && a.AppID).map((a) => ({ app: a, n: norm(a.Name) }));
    // Uninstallers and help pages share the app's words; never open those.
    const usable = apps.filter((a) => !/\b(?:uninstall|readme|help|documentation|release notes|website)\b/.test(a.n));
    const pick =
        usable.find((a) => a.n === target) ||
        usable.filter((a) => a.n.startsWith(`${target} `) || a.n.endsWith(` ${target}`)).sort((a, b) => a.n.length - b.n.length)[0] ||
        usable.filter((a) => target.length >= 3 && a.n.includes(target)).sort((a, b) => a.n.length - b.n.length)[0];
    return pick ? { kind: 'appid', value: pick.app.AppID, label: pick.app.Name } : undefined;
}

module.exports = { findApp, norm };
