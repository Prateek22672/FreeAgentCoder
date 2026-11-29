import { execFile } from 'node:child_process';
import * as vscode from 'vscode';

/**
 * FreeAgentCoder's silent guard (the owner, 29 Nov: "a silent working guard that checks breaches, lags, faults and solves
 * them the way we would, at once, so the user never thinks of deleting the product"). It watches for the faults that have
 * really happened and puts each right without asking, saying so only when the person has to choose:
 *
 * - Browsers left behind: the page checks and the press test start headless browsers in their own throwaway profiles;
 *   one that is still running ten minutes on (the longest check is five) is stopped, with its helpers.
 * - Sounds: VS Code's screen reader mode plays a sound in a loop while anything loads; a person who did not mean to have
 *   it on heard "annoying sounds all of a sudden" and blamed FreeAgentCoder. Said once, with one press to silence it.
 * - Notifications are rate-limited where they are sent (notify/attention.ts).
 */

/** How old a browser of ours may be before it is taken for left behind. */
const LEFT_BEHIND_MINUTES = 10;
const SWEEP_EVERY_MS = 5 * 60_000;
/** The throwaway profiles our browsers run in (checkPage.ts, browserPipe.ts). */
const OUR_PROFILES = ['fac-page-', 'fac-read-', 'fac-test-'];
const SOUND_TOLD = 'freeagentcoder.guard.soundTold';

/** The PowerShell that stops our browsers older than `minutes` (all of them with 0), each with the processes it started. */
export function sweepScript(minutes: number): string {
    const ours = OUR_PROFILES.map((p) => `$_.CommandLine -like '*${p}*'`).join(' -or ');
    return [
        `$cut = (Get-Date).AddMinutes(-${minutes})`,
        "$found = Get-CimInstance Win32_Process -Filter \"Name='chrome.exe' or Name='msedge.exe' or Name='brave.exe'\" -ErrorAction SilentlyContinue",
        `$old = $found | Where-Object { (${ours}) -and $_.CommandLine -notlike '*--type=*' -and $_.CreationDate -lt $cut }`,
        '$old | ForEach-Object { taskkill /PID $_.ProcessId /T /F 2>$null | Out-Null }',
        '($old | Measure-Object).Count',
    ].join('; ');
}

/** Stops our browsers left behind; resolves with how many were stopped (0 where this is not Windows or it failed). */
export function sweepBrowsers(minutes = LEFT_BEHIND_MINUTES): Promise<number> {
    if (process.platform !== 'win32') {
        return Promise.resolve(0);
    }
    return new Promise((resolve) => {
        execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', sweepScript(minutes)], { windowsHide: true, timeout: 30_000 }, (error, stdout) => {
            resolve(error ? 0 : Number(String(stdout).trim()) || 0);
        });
    });
}

/** VS Code is set to play its sounds: its screen reader mode is on and its sounds are not muted. */
export function soundsOn(config: { accessibilitySupport?: string; volume?: number }): boolean {
    return config.accessibilitySupport === 'on' && (config.volume === undefined || config.volume > 0);
}

/** Said once: VS Code's own sounds are on, with one press to silence them. Never changed without the press. */
async function checkSounds(context: vscode.ExtensionContext): Promise<void> {
    if (context.globalState.get<boolean>(SOUND_TOLD)) {
        return;
    }
    const on = soundsOn({
        accessibilitySupport: vscode.workspace.getConfiguration('editor').get<string>('accessibilitySupport'),
        volume: vscode.workspace.getConfiguration('accessibility.signalOptions').get<number>('volume'),
    });
    if (!on) {
        return;
    }
    await context.globalState.update(SOUND_TOLD, true);
    const choice = await vscode.window.showInformationMessage(
        "VS Code's screen reader mode is on, so VS Code plays sounds, one on a loop while anything loads. FreeAgentCoder itself makes no sound. Turn VS Code's sounds off?",
        'Turn sounds off',
        'Keep them',
    );
    if (choice === 'Turn sounds off') {
        await vscode.workspace.getConfiguration('accessibility.signalOptions').update('volume', 0, vscode.ConfigurationTarget.Global);
    }
}

/** Starts the guard for this window; its sweeps stop with the window, and a last one runs as it closes. */
export function startGuard(context: vscode.ExtensionContext): void {
    void checkSounds(context);
    void sweepBrowsers();
    const timer = setInterval(() => void sweepBrowsers(), SWEEP_EVERY_MS);
    context.subscriptions.push({ dispose: () => clearInterval(timer) });
}
