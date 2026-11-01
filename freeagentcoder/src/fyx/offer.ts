import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { COMPANION_DIR } from './desktop';

/**
 * "Want me on your desktop?": Fyx offers itself once, in its own words, at the moment it would have helped: a task that
 * ran a minute or more while the person was in another app (they came back to check on it). Someone who never leaves
 * VS Code is asked after five tasks instead. One click adds it. Nothing is offered until Fyx has a store page to add it
 * from, nor where it already runs, nor off Windows (its only desktop for now). Offered and taken are counted in the
 * anonymous report.
 */

/** The Microsoft Store page, once Fyx is listed (ms-windows-store://pdp/?ProductId=…). Empty: no offer anywhere. */
export const FYX_STORE_URL = '';
export const GET_FYX_COMMAND = 'freeagentcoder.getFyx';

const OFFERED = 'freeagentcoder.fyx.offered';
const CLICKED = 'freeagentcoder.fyx.clicked';
const TASKS_DONE = 'freeagentcoder.fyx.tasksDone';
/** A minute away during a task is the moment; five tasks for someone who never leaves VS Code. */
export const AWAY_MS = 60_000;
export const OFFER_AFTER = 5;

export function offerState(context: vscode.ExtensionContext): { offered: boolean; clicked: boolean } {
    return { offered: context.globalState.get<boolean>(OFFERED) === true, clicked: context.globalState.get<boolean>(CLICKED) === true };
}

/** Whether Fyx has run on this computer (it keeps its counts file beside today.json). */
export function fyxInstalled(dir = COMPANION_DIR): boolean {
    return fs.existsSync(path.join(dir, 'fyx-usage.json'));
}

export function shouldOffer(s: { url: string; platform: string; tasksDone: number; offered: boolean; installed: boolean; awayMs: number }): boolean {
    return !!s.url && s.platform === 'win32' && !s.installed && !s.offered && (s.awayMs >= AWAY_MS || s.tasksDone >= OFFER_AFTER);
}

/** One click: the store page opens with its Get button. */
export async function getFyx(context: vscode.ExtensionContext): Promise<void> {
    if (!FYX_STORE_URL) {
        await vscode.window.showInformationMessage('Fyx for the desktop is not out yet.');
        return;
    }
    await context.globalState.update(CLICKED, true);
    await vscode.env.openExternal(vscode.Uri.parse(FYX_STORE_URL));
}

/** The words of the offer: about the minutes just spent away when there were some. */
export function offerText(awayMs: number): string {
    const minutes = Math.round(awayMs / 60_000);
    return awayMs >= AWAY_MS
        ? `While you were in another app, that took ${minutes <= 1 ? 'a minute' : `${minutes} minutes`}. Next time I can show you how it's going and take your OK right there, so you don't have to come back to check. Add Fyx to your desktop? One click.`
        : "Want me on your desktop? I'm Fyx: I show you what I'm working on while you're in another app, take your OK from there, and fix whatever you show me with Ctrl+Alt+S. One click to add me.";
}

/** After a finished task: counts it, and makes the offer once when the time is right. */
export async function afterTaskDone(context: vscode.ExtensionContext, awayMs = 0): Promise<void> {
    const tasksDone = (context.globalState.get<number>(TASKS_DONE) ?? 0) + 1;
    await context.globalState.update(TASKS_DONE, tasksDone);
    const state = offerState(context);
    if (!shouldOffer({ url: FYX_STORE_URL, platform: process.platform, tasksDone, offered: state.offered, installed: fyxInstalled(), awayMs })) {
        return;
    }
    await context.globalState.update(OFFERED, true);
    const pick = await vscode.window.showInformationMessage(offerText(awayMs), 'Add Fyx to my desktop', 'Not now');
    if (pick === 'Add Fyx to my desktop') {
        await getFyx(context);
    }
}
