import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { COMPANION_DIR } from './desktop';
import { fyxInstalled } from './offer';

/**
 * Fyx beside VS Code, for someone without the full app (the owner's call, 6 Nov): a portable Fyx this extension starts
 * with `--companion --parent <this process>`. Nothing is installed and nothing starts with Windows. It shows the
 * task's progress and takes its OK from any app, and quits when every VS Code window that started it has closed. The
 * full app, once installed, takes over: the companion is never started beside it.
 */

declare const __FYX_COMPANION__: string | undefined;

/**
 * Where the portable Fyx comes from: its public download (a release asset), set at release time as FYX_COMPANION_URL,
 * or for a test build a local .exe (FYX_TEST_COMPANION). Empty: the card does not offer it.
 */
export const COMPANION_SOURCE = typeof __FYX_COMPANION__ === 'string' ? __FYX_COMPANION__ : '';
const ON = 'freeagentcoder.fyx.companion';
const ALIVE = 'fyx-companion-alive';

export interface CompanionState {
    /** It can be had: a download or a test copy, on Windows, without the full app. */
    available: boolean;
    /** The person turned it on. */
    on: boolean;
    /** It is running now (its heartbeat is fresh). */
    running: boolean;
}

/** Its heartbeat, written every 30 seconds while it runs and removed when it quits. */
export function companionRunning(dir = COMPANION_DIR, now = Date.now()): boolean {
    try {
        const beat = Number(fs.readFileSync(path.join(dir, ALIVE), 'utf8'));
        return Number.isFinite(beat) && now - beat < 90_000;
    } catch {
        return false;
    }
}

export function companionState(context: vscode.ExtensionContext): CompanionState {
    return {
        available: !!COMPANION_SOURCE && process.platform === 'win32' && !fyxInstalled(),
        on: context.globalState.get<boolean>(ON) === true,
        running: companionRunning(),
    };
}

/** The program: the test copy where it is, else the downloaded one in the extension's own storage. */
function programPath(context: vscode.ExtensionContext): string {
    return /^[a-z]:\\.*\.exe$/i.test(COMPANION_SOURCE) ? COMPANION_SOURCE : path.join(context.globalStorageUri.fsPath, 'fyx-companion', 'Fyx-Companion.exe');
}

/** Downloads the portable Fyx once (about 150 MB), with progress; false when it could not be had. */
async function fetchProgram(context: vscode.ExtensionContext, target: string): Promise<boolean> {
    if (fs.existsSync(target)) {
        return true;
    }
    if (!/^https:\/\//i.test(COMPANION_SOURCE)) {
        return false;
    }
    return vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'Getting Fyx for beside VS Code', cancellable: true }, async (progress, cancel) => {
        const controller = new AbortController();
        cancel.onCancellationRequested(() => controller.abort());
        try {
            const response = await fetch(COMPANION_SOURCE, { signal: controller.signal, redirect: 'follow' });
            if (!response.ok || !response.body) {
                return false;
            }
            const total = Number(response.headers.get('content-length')) || 0;
            await fs.promises.mkdir(path.dirname(target), { recursive: true });
            const partial = `${target}.part`;
            const out = fs.createWriteStream(partial);
            let got = 0;
            let shown = 0;
            const reader = response.body.getReader();
            for (;;) {
                const { done, value } = await reader.read();
                if (done) {
                    break;
                }
                got += value.length;
                out.write(Buffer.from(value));
                const percent = total ? Math.floor((got / total) * 100) : 0;
                if (percent > shown) {
                    progress.report({ increment: percent - shown, message: `${Math.round(got / 1_048_576)} MB` });
                    shown = percent;
                }
            }
            await new Promise<void>((resolve, reject) => out.end((error?: Error | null) => (error ? reject(error) : resolve())));
            await fs.promises.rename(partial, target);
            return true;
        } catch {
            return false;
        }
    });
}

/** FreeAgentCoder's "Turn off": Fyx closes the pill when this file is newer than its start (Fyx 0.8.24). */
const STOP = 'fyx-companion-stop';
/** Written by Fyx when the person closes it (its orb's ×, its menu, the tray). */
const CLOSED = 'fyx-companion-closed';
const SESSION_START = Date.now();
/** A window reloaded soon after: still the same sitting, so it stays closed. */
const RELOAD_GAP = 60 * 60 * 1000;

/**
 * Closed by the person: not started again by itself until VS Code starts again (the owner, 22 Nov: it came and went on
 * its own; it is to stay until the person closes it, and stay closed then).
 */
export function closedByPerson(dir = COMPANION_DIR, sessionStart = SESSION_START, now = Date.now()): boolean {
    try {
        const at = fs.statSync(path.join(dir, CLOSED)).mtimeMs;
        return at > sessionStart || now - at < RELOAD_GAP;
    } catch {
        return false;
    }
}

/**
 * Starts the program. VS Code runs this extension with ELECTRON_RUN_AS_NODE set, which a child inherits: Fyx would
 * start as plain Node and stop at once, so it is taken out. An old stop file is cleared first.
 */
function launch(program: string): void {
    try {
        fs.rmSync(path.join(COMPANION_DIR, STOP), { force: true });
    } catch {
        // Fyx only heeds a stop file newer than its own start.
    }
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    try {
        spawn(program, ['--companion', '--parent', String(process.pid)], { detached: true, stdio: 'ignore', env, windowsHide: false }).unref();
    } catch {
        // Tried again with the next task.
    }
}

/** Starts it if it is on, can run here, is not running, and is already on this computer. */
export function ensureCompanion(context: vscode.ExtensionContext): void {
    const state = companionState(context);
    if (!state.available || !state.on || state.running || closedByPerson()) {
        return;
    }
    const program = programPath(context);
    if (fs.existsSync(program)) {
        launch(program);
    }
}

let startedThisSession = false;

/**
 * A task starting: Fyx beside VS Code comes up by itself, so a person sees it without hunting for a button (the owner,
 * 22 Nov: "make it work without clicking"). The first time, it says what it is with a way to turn it off; turned off,
 * it never starts by itself again. Once a session, and never while a release check runs (the caller's choice).
 */
export async function companionOnTask(context: vscode.ExtensionContext): Promise<void> {
    const state = companionState(context);
    const choice = context.globalState.get<boolean>(ON);
    if (!state.available || state.running || choice === false || (choice === undefined && startedThisSession) || closedByPerson()) {
        return;
    }
    const program = programPath(context);
    if (!fs.existsSync(program)) {
        // One download a session at most.
        if (startedThisSession) {
            return;
        }
        startedThisSession = true;
        if (!(await fetchProgram(context, program))) {
            return;
        }
    }
    startedThisSession = true;
    launch(program);
    if (choice === undefined) {
        await context.globalState.update(ON, true);
        const pick = await vscode.window.showInformationMessage(
            'Fyx beta is beside VS Code now: a small orb that follows your task over any app and takes your OK there. Close it with its × any time. Nothing was installed, and it closes with VS Code.',
            'Keep it',
            'Turn off',
        );
        if (pick === 'Turn off') {
            await companionOff(context);
        }
    }
}

/** "Try it beside VS Code": fetched if needed, turned on, and started. */
export async function tryCompanion(context: vscode.ExtensionContext): Promise<boolean> {
    if (!companionState(context).available) {
        return false;
    }
    const program = programPath(context);
    if (!(await fetchProgram(context, program))) {
        void vscode.window.showWarningMessage('Fyx for beside VS Code could not be downloaded just now. Try again in a moment.');
        return false;
    }
    await context.globalState.update(ON, true);
    // Asked for in so many words: a close earlier today does not hold it back.
    try {
        fs.rmSync(path.join(COMPANION_DIR, CLOSED), { force: true });
    } catch {
        // Then it starts with the next VS Code.
    }
    ensureCompanion(context);
    void vscode.window.showInformationMessage('Fyx beta is beside VS Code now: switch to any app while a task runs, and it shows how it is going and takes your OK there. Nothing was installed, and it closes with VS Code.');
    return true;
}

/** Turned off: the one running closes now, and it is not started again until the person turns it on. */
export async function companionOff(context: vscode.ExtensionContext): Promise<void> {
    await context.globalState.update(ON, false);
    try {
        await fs.promises.mkdir(COMPANION_DIR, { recursive: true });
        await fs.promises.writeFile(path.join(COMPANION_DIR, STOP), String(Date.now()));
    } catch {
        // It still closes with VS Code.
    }
}
