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

/**
 * Starts it if it is on, can run here, and is not running. VS Code runs this extension with ELECTRON_RUN_AS_NODE set,
 * which a child inherits: Fyx would start as plain Node and stop at once, so it is taken out.
 */
export function ensureCompanion(context: vscode.ExtensionContext): void {
    const state = companionState(context);
    if (!state.available || !state.on || state.running) {
        return;
    }
    const program = programPath(context);
    if (!fs.existsSync(program)) {
        return;
    }
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    try {
        spawn(program, ['--companion', '--parent', String(process.pid)], { detached: true, stdio: 'ignore', env, windowsHide: false }).unref();
    } catch {
        // Tried again with the next task.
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
    ensureCompanion(context);
    void vscode.window.showInformationMessage('Fyx is beside VS Code now: it shows how a task is going and takes your OK from any app, and closes with VS Code. Nothing was installed.');
    return true;
}

/** Turned off: it is not started again (one running now closes with VS Code, or from its tray icon). */
export async function companionOff(context: vscode.ExtensionContext): Promise<void> {
    await context.globalState.update(ON, false);
}
