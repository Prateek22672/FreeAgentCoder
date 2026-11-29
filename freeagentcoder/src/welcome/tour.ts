import * as vscode from 'vscode';

/**
 * The 1-minute tour: VS Code's own Getting Started walkthrough (contributes.walkthroughs in package.json), because it is
 * native, every step can be skipped, and VS Code remembers which steps are done. The owner, 30 Nov: new users need "a
 * clear, practical tutorial, simple and skippable", not big paragraphs. It opens by itself once, on a new install, and
 * after that only from "FreeAgentCoder: Getting started" or the home screen's "New here?" line.
 */

/** The walkthrough's id in package.json. */
export const TOUR_ID = 'getStarted';
/** "FreeAgentCoder: Getting started", which reopens it. */
export const TOUR_COMMAND = 'freeagentcoder.getStarted';
/** Set the one time the tour opens by itself, so it never does again. */
export const TOUR_SHOWN = 'freeagentcoder.tourShown';

/** The part of VS Code's globalState the flag needs, so the rule can be tested without VS Code. */
interface Flags {
    get<T>(key: string): T | undefined;
    update(key: string, value: unknown): Thenable<void>;
}

/** Opens the tour in the editor, not to the side: the chat already has the side. */
export function openTour(extensionId: string): Thenable<unknown> {
    return vscode.commands.executeCommand('workbench.action.openWalkthrough', `${extensionId}#${TOUR_ID}`, false);
}

/**
 * Opens the tour by itself at most once: only on a new install (an update has its own "what is new"), only where a person
 * installed it (not the extension's tests, nor a window the release check opened from a copy of the build: those run in
 * Test and Development mode), and never again. The flag is set first, so a tour that fails to open is not tried at every
 * start. True when it opened.
 */
export async function openTourOnce(state: Flags, kind: 'new' | 'update' | 'same', production: boolean, open: () => Thenable<unknown>): Promise<boolean> {
    if (kind !== 'new' || !production || state.get<boolean>(TOUR_SHOWN)) {
        return false;
    }
    await state.update(TOUR_SHOWN, true);
    await Promise.resolve(open()).catch(() => undefined);
    return true;
}
