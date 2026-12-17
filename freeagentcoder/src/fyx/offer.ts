import { execFile, spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { COMPANION_DIR } from './desktop';
import { downloadTo } from './download';

/**
 * "Add Fyx to your desktop": offered in Fyx's own words at a moment it would have helped, never as an advert.
 *
 * - away: a task ran a minute or more while the person was in another app (they came back to check on it);
 * - browser: they opened their app in the browser to check it (if something is wrong there, Ctrl+Alt+S shows it);
 * - screenshot: they pasted a screenshot (Fyx sends part of the screen in one step, from any app);
 * - tasks: someone who does none of that, after five tasks.
 *
 * Each moment is used once at most, never twice within three days, and after two "Not now"s never again. Nothing is
 * offered until Fyx has a store page to add it from, nor where it already runs, nor off Windows (its only desktop for
 * now). Offered and taken are counted in the anonymous report.
 */

declare const __FYX_URL__: string | undefined;

/**
 * Where "Get Fyx" goes: the Microsoft Store page, once Fyx is listed (ms-windows-store://pdp/?ProductId=…). Empty: no
 * offer anywhere. Until then only a test build has one, a local installer named when it is built (FYX_TEST_INSTALLER).
 */
export const FYX_STORE_URL = typeof __FYX_URL__ === 'string' ? __FYX_URL__ : '';
export const GET_FYX_COMMAND = 'freeagentcoder.getFyx';

export type OfferMoment = 'away' | 'browser' | 'screenshot' | 'tasks';

const OFFERS = 'freeagentcoder.fyx.offers';
const NOT_NOW = 'freeagentcoder.fyx.notNow';
const CLICKED = 'freeagentcoder.fyx.clicked';
const OPENED = 'freeagentcoder.fyx.opened';
const NEW_OVER = 'freeagentcoder.fyx.newOver';
const NEW_SINCE = 'freeagentcoder.fyx.newSince';
const TASKS_DONE = 'freeagentcoder.fyx.tasksDone';
/** A minute away during a task is the moment; five tasks for someone who shows no other one. */
export const AWAY_MS = 60_000;
export const OFFER_AFTER = 5;
const GAP_MS = 3 * 24 * 60 * 60 * 1000;
const MAX_NOT_NOW = 2;

export interface OfferState {
    url: string;
    platform: string;
    installed: boolean;
    clicked: boolean;
    /**
     * Fyx beside VS Code can be tried and has not been: the offer is the pill, with nothing to install (the owner, 22
     * Nov: try it first, be impressed, then install). Once it has been tried, the offer is the full app again.
     */
    pill?: boolean;
    /** When each moment was used to offer it. */
    offers: Partial<Record<OfferMoment, number>>;
    notNow: number;
    now: number;
}

export function offerState(context: vscode.ExtensionContext): { offered: boolean; clicked: boolean; opened: boolean } {
    const offers = context.globalState.get<Partial<Record<OfferMoment, number>>>(OFFERS) ?? {};
    return { offered: Object.keys(offers).length > 0, clicked: context.globalState.get<boolean>(CLICKED) === true, opened: context.globalState.get<boolean>(OPENED) === true };
}

/**
 * Whether the new-chat page still says "New" about Fyx: until it is installed, the person waves it away, or two weeks
 * have gone by. Opening its card once used to end it, so it was seen once and easily missed after that.
 */
/**
 * The tab at the panel's edge stays, tucked to its orb, until the person closes it with its × or has Fyx: it went
 * after two weeks, and opening the card once hid it too, so the way back to Fyx was gone (the owner, 28 Nov: "visible,
 * not hidden, unless they click the cross").
 */
export function fyxIsNew(context: vscode.ExtensionContext, now = Date.now()): boolean {
    if (context.globalState.get<boolean>(NEW_OVER) === true || fyxInstalled()) {
        return false;
    }
    if (context.globalState.get<number>(NEW_SINCE) === undefined) {
        void context.globalState.update(NEW_SINCE, now);
    }
    return true;
}

export async function fyxCardOpened(context: vscode.ExtensionContext): Promise<void> {
    await context.globalState.update(OPENED, true);
}

export async function fyxNewDismissed(context: vscode.ExtensionContext): Promise<void> {
    await context.globalState.update(NEW_OVER, true);
}

const TRIAL = 'freeagentcoder.fyxTrial';

/**
 * Where Try Fyx stands on this computer (0.7.1): tried once (the island offers it no more), or waiting to hear when Fyx
 * is out. Once a public download exists, a "waiting" is answered once: "out", then it is only "tried".
 */
export function fyxTrial(context: vscode.ExtensionContext, out: boolean): 'tried' | 'waiting' | 'out' | undefined {
    const step = context.globalState.get<'tried' | 'waiting'>(TRIAL);
    if (step === 'waiting' && out) {
        void context.globalState.update(TRIAL, 'tried');
        return 'out';
    }
    return step === 'tried' || step === 'waiting' ? step : undefined;
}

/** A try was pressed (never undoing a "waiting"), or "tell me when it's out". */
export async function fyxTrialStep(context: vscode.ExtensionContext, step: 'tried' | 'waiting'): Promise<void> {
    if (step === 'tried' && context.globalState.get(TRIAL)) {
        return;
    }
    await context.globalState.update(TRIAL, step);
}

interface FyxUsage {
    exe?: unknown;
    keys?: { bar?: unknown; show?: unknown };
}

function fyxUsage(dir: string): FyxUsage | undefined {
    try {
        return JSON.parse(fs.readFileSync(path.join(dir, 'fyx-usage.json'), 'utf8'));
    } catch {
        return undefined;
    }
}

/** Fyx writes a heartbeat every 30 seconds while it runs and removes it when it quits. */
function fyxRunning(dir: string, now: number): boolean {
    try {
        const beat = Number(fs.readFileSync(path.join(dir, 'fyx-alive'), 'utf8'));
        return Number.isFinite(beat) && now - beat < 90_000;
    } catch {
        return false;
    }
}

/** A file that may be unreadable to us (a Store app's folder is) still counts: only "no such file" means gone. */
function isThere(file: string): boolean {
    try {
        fs.statSync(file);
        return true;
    } catch (e) {
        const code = (e as NodeJS.ErrnoException).code;
        return code !== 'ENOENT' && code !== 'ENOTDIR';
    }
}

/**
 * Whether the Fyx app is on this computer: running now, or its program still where it said it lives or where its
 * installer puts it. Fyx's data files stay behind after an uninstall (so a new install keeps the to-dos), so they say
 * nothing about this.
 */
export function fyxInstalled(dir = COMPANION_DIR, now = Date.now(), appData = process.env.LOCALAPPDATA): boolean {
    return fyxRunning(dir, now) || !!fyxProgram(dir, appData);
}

/**
 * Fyx comes up with VS Code (the owner, 28 Nov: "once they open the agent, Fyx should appear without manually turning
 * it on"): the installed app, started when it is not running; Fyx then says FreeAgentCoder is ready, on its island or
 * beside its button. Windows only; the caller keeps it out of release-check windows and honours the setting.
 */
export function startFyxWithVSCode(dir = COMPANION_DIR, now = Date.now()): boolean {
    if (process.platform !== 'win32' || fyxRunning(dir, now)) {
        return false;
    }
    const exe = fyxProgram(dir);
    if (!exe) {
        return false;
    }
    // Without VS Code's ELECTRON_RUN_AS_NODE, or Fyx starts as plain Node and quits at once (as for the installer).
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    try {
        spawn(exe, [], { detached: true, stdio: 'ignore', env }).unref();
        return true;
    } catch {
        return false;
    }
}

/** Where the installed Fyx program is: where it said it lives, or where its installer puts it; undefined when neither. */
function fyxProgram(dir = COMPANION_DIR, appData = process.env.LOCALAPPDATA): string | undefined {
    const exe = fyxUsage(dir)?.exe;
    // A program in a temporary folder is the pill (a portable copy unpacks itself there), never the installed app: Fyx
    // 0.8.24 wrote its own path once it showed, and the card said "Installed, not running" and hid the pill (22 Nov).
    // Exactly where a portable copy unpacks itself: a folder with a long random name straight inside the temp folder.
    const temporary = (file: string) => {
        const folder = path.dirname(path.resolve(file));
        return path.dirname(folder).toLowerCase() === path.resolve(os.tmpdir()).toLowerCase() && /^[A-Za-z0-9]{20,}$/.test(path.basename(folder));
    };
    const said = typeof exe === 'string' && path.isAbsolute(exe) && /\.exe$/i.test(exe) && !exe.startsWith('\\\\') && !temporary(exe) ? exe : '';
    return [said, appData ? path.join(appData, 'Programs', 'fyx-desktop', 'Fyx.exe') : ''].find((file) => !!file && isThere(file));
}

/** Fyx for the panel's button and card: out (has a store page), on this computer, running now, and its shortcuts. */
/** Which desktop this is, for the Get Fyx button's words and download (30 Nov 2026: Macs were sent the Windows installer). */
export const fyxOs = (platform = process.platform): 'win' | 'mac' | 'linux' => (platform === 'darwin' ? 'mac' : platform === 'win32' ? 'win' : 'linux');

/**
 * Fyx's download for this computer: Windows the installer Get Fyx runs; a Mac the .dmg for its chip; Linux the AppImage.
 * The Mac and Linux files are kept beside the Windows one under names that never change (publish-update.js).
 */
export function fyxDownloadFor(platform = process.platform, arch = process.arch, url = FYX_STORE_URL): string {
    const os = fyxOs(platform);
    if (os === 'win' || !/^https:\/\//i.test(url)) {
        return url;
    }
    const folder = url.replace(/\/[^/]*$/, '');
    return os === 'mac' ? `${folder}/Fyx-mac-${arch === 'arm64' ? 'arm64' : 'x64'}.dmg` : `${folder}/Fyx-linux-x64.AppImage`;
}

export function fyxState(dir = COMPANION_DIR, now = Date.now(), appData = process.env.LOCALAPPDATA): { out: boolean; installed: boolean; running: boolean; os: 'win' | 'mac' | 'linux'; keys: { bar: string; show: string } } {
    const usage = fyxUsage(dir);
    const running = fyxRunning(dir, now);
    const key = (value: unknown, fallback: string) => (typeof value === 'string' && /^[\w+ ]{3,40}$/.test(value) ? value : fallback);
    return {
        out: !!FYX_STORE_URL,
        os: fyxOs(),
        installed: fyxInstalled(dir, now, appData),
        running,
        keys: { bar: key(usage?.keys?.bar, 'Ctrl+Alt+Space'), show: key(usage?.keys?.show, 'Ctrl+Alt+S') },
    };
}

/** Whether this moment may bring the offer. */
export function mayOffer(moment: OfferMoment, s: OfferState): boolean {
    if ((!s.url && !s.pill) || s.platform !== 'win32' || s.installed || (s.clicked && !s.pill) || s.notNow >= MAX_NOT_NOW || s.offers[moment]) {
        return false;
    }
    const last = Math.max(0, ...Object.values(s.offers).map(Number));
    return s.now - last >= GAP_MS;
}

/** The words for each moment: what Fyx would have done just then (the pill's when it can be tried, else the app's). */
export function offerText(moment: OfferMoment, awayMs = 0, pill = false): string {
    const minutes = Math.round(awayMs / 60_000);
    if (pill) {
        const lead =
            moment === 'away'
                ? `While you were in another app, that took ${minutes <= 1 ? 'a minute' : `${minutes} minutes`}.`
                : moment === 'browser'
                  ? 'Checking it in the browser?'
                  : "That's done.";
        // "Beta" is said on Fyx's card only (the owner, 22 Nov).
        return `${lead} Fyx, made for FreeAgentCoder developers: it shows how a task is going over any app and takes your OK right there. Try it beside VS Code: nothing to install, and it closes when VS Code does.`;
    }
    switch (moment) {
        case 'away':
            return `While you were in another app, that took ${minutes <= 1 ? 'a minute' : `${minutes} minutes`}. Next time I can show you how it's going and take your OK right there, so you don't have to come back to check. Add Fyx to your desktop? One click.`;
        case 'browser':
            return "Checking it in the browser? If something looks wrong there, press Ctrl+Alt+S with Fyx, drag a box round it, and I'll fix it: no screenshot to paste, nothing to describe. Add Fyx to your desktop? One click.";
        case 'screenshot':
            return 'Next time, skip the screenshot: with Fyx on your desktop, Ctrl+Alt+S picks that part of any screen and sends it to me in one step. Add Fyx? One click.';
        default:
            return "Want me on your desktop too? I'm Fyx: I show you how a task is going while you're in another app, take your OK from there, and fix whatever you show me with Ctrl+Alt+S. One click to add me.";
    }
}

/** The pill, as the controller knows it: whether it can be tried and has not been, and how to start it. */
export interface PillOffer {
    untried: boolean;
    start: () => Promise<boolean>;
}

function state(context: vscode.ExtensionContext, pill?: PillOffer): OfferState {
    return {
        url: FYX_STORE_URL,
        platform: process.platform,
        installed: fyxInstalled(),
        clicked: context.globalState.get<boolean>(CLICKED) === true,
        pill: !!pill?.untried,
        offers: context.globalState.get<Partial<Record<OfferMoment, number>>>(OFFERS) ?? {},
        notNow: context.globalState.get<number>(NOT_NOW) ?? 0,
        now: Date.now(),
    };
}

/** The installer, started without VS Code's ELECTRON_RUN_AS_NODE: Fyx started with it set runs as plain Node and quits. */
/**
 * Fyx beside VS Code (the portable copy, run from Temp) closed first: it is also Fyx.exe, and the installer, told to close
 * a running Fyx, stuck on it and left a Start menu entry pointing into Temp (the owner, 29 Nov: "the app shows in Start
 * but not in Installed apps").
 */
function stopCompanion(): Promise<void> {
    if (process.platform !== 'win32') {
        return Promise.resolve();
    }
    return new Promise((resolve) => {
        const script = "Get-Process -Name Fyx -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*\\Temp\\*' } | ForEach-Object { taskkill /PID $_.Id /T /F 2>$null | Out-Null }";
        execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 20_000 }, () => resolve());
    });
}

/**
 * Starts the installer, again a few times while Windows still holds the fresh download (its virus scan keeps a large new
 * file busy for a moment, and the start then failed with nothing said).
 */
async function runInstaller(file: string): Promise<boolean> {
    // The installer starts Fyx when it is done ("installed, but it never opened", 22 Nov, when the variable came along).
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    await stopCompanion();
    for (let attempt = 0; attempt < 12; attempt++) {
        const started = await new Promise<boolean>((resolve) => {
            try {
                const child = spawn(file, [], { detached: true, stdio: 'ignore', env });
                child.once('error', () => resolve(false));
                child.once('spawn', () => resolve(true));
                child.unref();
            } catch {
                resolve(false);
            }
        });
        if (started) {
            void vscode.window.showInformationMessage('Installing Fyx. It starts by itself when it is ready.');
            return true;
        }
        await new Promise((resolve) => setTimeout(resolve, 5_000));
    }
    return false;
}

/** How Get Fyx is going, for the island to show: the download's progress, then the installer at work, or a failure. */
export type FyxInstallStep = { stage: 'downloading'; got: number; total: number } | { stage: 'installing' } | { stage: 'failed' };

/**
 * One click installs Fyx on this laptop (the owner, 29 Nov: "it used to start the download to install Fyx inside the laptop,
 * with its progress, not just an .exe to start"): on Windows the installer is fetched inside VS Code, its progress shown on
 * the island as it comes, then started, and it installs and opens Fyx by itself. Elsewhere, or when the download fails, its
 * page opens in the browser.
 */
export async function getFyx(context: vscode.ExtensionContext, onStep?: (step: FyxInstallStep) => void): Promise<void> {
    if (!FYX_STORE_URL) {
        await vscode.window.showInformationMessage('Fyx for the desktop is not out yet.');
        return;
    }
    await context.globalState.update(CLICKED, true);
    // A Mac or Linux opens its own download (a .dmg for its chip, or the AppImage), never the Windows installer.
    if (process.platform !== 'win32') {
        await vscode.env.openExternal(vscode.Uri.parse(fyxDownloadFor()));
        return;
    }
    if (/^[a-z]:\\.*\.exe$/i.test(FYX_STORE_URL)) {
        onStep?.({ stage: (await runInstaller(FYX_STORE_URL)) ? 'installing' : 'failed' });
        return;
    }
    if (process.platform === 'win32' && /^https:\/\/.+\.exe(?:\?.*)?$/i.test(FYX_STORE_URL)) {
        // A file of its own each time: an earlier copy can still be held by Windows (its scan, or an installer left open),
        // and writing over it failed the download. Earlier copies go when they can.
        const folder = path.join(context.globalStorageUri.fsPath, 'fyx-setup');
        for (const old of await fs.promises.readdir(folder).catch(() => [] as string[])) {
            await fs.promises.rm(path.join(folder, old), { force: true }).catch(() => undefined);
        }
        const setup = path.join(folder, `Fyx-Setup-${Date.now()}.exe`);
        let last = 0;
        onStep?.({ stage: 'downloading', got: 0, total: 0 });
        const got = await downloadTo(FYX_STORE_URL, setup, 'Getting Fyx for your desktop', (done, total) => {
            // Told at most every half second: the island moves smoothly without a message per chunk.
            if (Date.now() - last > 500) {
                last = Date.now();
                onStep?.({ stage: 'downloading', got: done, total });
            }
        });
        if (got && (await runInstaller(setup))) {
            onStep?.({ stage: 'installing' });
            return;
        }
        onStep?.({ stage: 'failed' });
        void vscode.window.showWarningMessage('Fyx could not be downloaded just now, so its download opens in your browser instead.');
    }
    await vscode.env.openExternal(vscode.Uri.parse(FYX_STORE_URL));
}

/** The offer, if this moment may bring it: the pill to try when it can be, else the app to add. */
export async function offerAt(context: vscode.ExtensionContext, moment: OfferMoment, awayMs = 0, pill?: PillOffer): Promise<void> {
    const s = state(context, pill);
    if (!mayOffer(moment, s)) {
        return;
    }
    await context.globalState.update(OFFERS, { ...s.offers, [moment]: s.now });
    const yes = s.pill ? 'Try it beside VS Code' : 'Add Fyx to my desktop';
    const pick = await vscode.window.showInformationMessage(offerText(moment, awayMs, s.pill), yes, 'Not now');
    if (pick === yes) {
        if (s.pill) {
            await pill!.start();
        } else {
            await getFyx(context);
        }
    } else if (pick === 'Not now') {
        await context.globalState.update(NOT_NOW, s.notNow + 1);
    }
}

/**
 * After a finished task: the moment it was, if any (away first, then a pasted screenshot, then a number of tasks: the
 * first when the pill can be tried, since trying it costs nothing; five for the app, which is an install).
 */
export async function afterTaskDone(context: vscode.ExtensionContext, awayMs = 0, hadScreenshot = false, pill?: PillOffer): Promise<void> {
    const tasksDone = (context.globalState.get<number>(TASKS_DONE) ?? 0) + 1;
    await context.globalState.update(TASKS_DONE, tasksDone);
    const moment: OfferMoment | undefined = awayMs >= AWAY_MS ? 'away' : hadScreenshot ? 'screenshot' : tasksDone >= (pill?.untried ? 1 : OFFER_AFTER) ? 'tasks' : undefined;
    if (moment) {
        await offerAt(context, moment, awayMs, pill);
    }
}
