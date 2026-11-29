import { execFile } from 'node:child_process';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { mayNotify } from '../notify/attention';
import { guardDir, logGuard, logGuardError, useGuardLog, type GuardKind } from './guardLog';
import { CHILDREN_DIR, ChildList, sweepLeftBehind } from './orphans';
import { beginStart, endStart, processAlive, setSafeMode, STARTS_FILE } from './safeMode';
import { STUCK_MS, StuckWatch } from './stuck';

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
 *
 * Part two (the owner, 30 Nov: "a guard that monitors glitches, loops and faults with rules and solutions"):
 *
 * - A task with no progress for eight minutes: said once, with Stop and Keep waiting (stuck.ts).
 * - Processes a task left running: stopped as VS Code closes, and at the next start after a window that crashed (orphans.ts).
 * - A start that failed three times in ten minutes: the next is a safe one, without the extras (safeMode.ts).
 * - Every rule that fires, and every error from our own code that nothing caught, goes in the guard's log (guardLog.ts),
 *   which installs that share send as counts, so the admin sees what testers' devices ran into.
 *
 * Never a sound: every word from the guard is a quiet VS Code notice, one of a kind at a time (guardNotice).
 */

/** How old a browser of ours may be before it is taken for left behind. */
const LEFT_BEHIND_MINUTES = 10;
const SWEEP_EVERY_MS = 5 * 60_000;
/** How often a working task is looked at for a stall. */
const STALL_CHECK_MS = 60_000;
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

/** The browser sweep, with what it stopped in the guard's log. */
function sweepAndNote(): void {
    void sweepBrowsers().then((stopped) => {
        if (stopped) {
            logGuard('orphan', 'browser');
        }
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

/**
 * A word from the guard: through the same limit as every notification (notify/attention.ts), so never more than one
 * every 90 seconds and one of each kind in ten minutes, shown in VS Code without a sound. Undefined when held back, so
 * the rule can try again at its next look.
 */
export function guardNotice(kind: GuardKind, text: string, ...actions: string[]): Thenable<string | undefined> | undefined {
    if (!mayNotify(`FreeAgentCoder guard: ${kind}`, '')) {
        return undefined;
    }
    return vscode.window.showInformationMessage(`FreeAgentCoder: ${text}`, ...actions);
}

/** Errors from our own code that nothing caught, in the guard's log by where they came from (never their words). */
function watchErrors(context: vscode.ExtensionContext): void {
    const note = (reason: unknown) => {
        try {
            logGuardError(reason);
        } catch {
            // The guard must never become a fault of its own.
        }
    };
    process.on('uncaughtException', note);
    process.on('unhandledRejection', note);
    context.subscriptions.push({
        dispose: () => {
            process.off('uncaughtException', note);
            process.off('unhandledRejection', note);
        },
    });
}

/**
 * Starts the guard for this window, before anything else starts: the start is written down (safeMode.ts), and the
 * caller says how it ended with `done` or `failed`. In a safe start the sweeps stay off.
 */
export function startGuard(context: vscode.ExtensionContext): { done(): void; failed(error: unknown): void } {
    const dir = guardDir();
    useGuardLog(String(context.extension.packageJSON.version ?? ''), context.extensionPath, dir);
    const starts = path.join(dir, STARTS_FILE);
    const start = beginStart(starts, process.pid, Date.now(), processAlive);
    setSafeMode(start.safe);
    watchErrors(context);
    void checkSounds(context);
    if (start.safe) {
        logGuard('safe-mode', 'activate');
        if (start.tell) {
            void guardNotice(
                'safe-mode',
                'starting failed three times in ten minutes, so this time it started without its extras (Fyx beside VS Code and the background clean-ups). Chat and tasks work as usual; the next start after ten quiet minutes is a normal one.',
            );
        }
    } else {
        sweepAndNote();
        const timer = setInterval(sweepAndNote, SWEEP_EVERY_MS);
        context.subscriptions.push({ dispose: () => clearInterval(timer) });
        // What a window that crashed left running, stopped once at the start (only what it wrote down, see orphans.ts).
        void sweepLeftBehind(path.join(dir, CHILDREN_DIR)).then((stopped) => {
            if (stopped) {
                logGuard('orphan', 'left-running');
            }
        });
    }
    return {
        done: () => endStart(starts, process.pid, Date.now(), false),
        failed: (error) => {
            logGuardError(error, 'crash', 'activate');
            endStart(starts, process.pid, Date.now(), true);
        },
    };
}

/**
 * The guard's watch on a window's tasks (the controller passes every message a task posts to `saw`): a stall is said
 * once with Stop and Keep waiting, and the processes the tasks have running are kept on this window's list, stopped
 * when it closes.
 */
export function watchTasks(task: {
    busy: () => boolean;
    stop: () => void;
    /** Nobody is watching (a release check): the stall is logged, not said. */
    unattended: () => boolean;
    children: () => { pid: number; program: string; startedAt: number }[];
}): { saw(message: { type: string; tool?: string; callId?: string }): void; dispose(): void } {
    const stuck = new StuckWatch();
    const running = new ChildList(path.join(guardDir(), CHILDREN_DIR));
    const timer = setInterval(() => {
        const now = Date.now();
        const where = stuck.stalled(task.busy(), now);
        if (!where) {
            return;
        }
        if (stuck.firstSight()) {
            logGuard('stuck', where, now);
        }
        if (task.unattended()) {
            stuck.markAsked();
            return;
        }
        const asked = guardNotice('stuck', `the task has made no progress for ${STUCK_MS / 60_000} minutes (no tool call, no model reply). Stop it, or keep waiting?`, 'Stop', 'Keep waiting');
        if (!asked) {
            // Held back by the limit on notices: asked at the next look instead.
            return;
        }
        stuck.markAsked();
        void asked.then((choice) => {
            if (choice === 'Stop' && task.busy()) {
                task.stop();
            } else if (choice === 'Keep waiting') {
                stuck.waitMore(Date.now());
            }
        });
    }, STALL_CHECK_MS);
    return {
        saw: (message) => {
            stuck.saw(message, Date.now());
            // A background start or stop happens in a tool call; the list is brought up to date as each one ends.
            if (message.type === 'toolEnd' || message.type === 'turnEnd') {
                running.note(task.children());
            }
        },
        dispose: () => {
            clearInterval(timer);
            running.close();
        },
    };
}
