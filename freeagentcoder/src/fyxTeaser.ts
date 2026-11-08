/**
 * The home screen's "Coming soon" note about Fyx (0.6.8 shows only this; Fyx itself and its Get button come later).
 * It must not wear out its welcome or promise what someone cannot have:
 *  - on the first five days it is seen, all day on each, then it goes by itself (and the ✕ ends it at any time).
 *    Five visits were used up in minutes: every new chat and every reopened panel was a visit;
 *  - only where Fyx will run: a desktop VS Code on Windows or a Mac, not over SSH or WSL, in a dev container or
 *    Codespaces (a remote window), or in VS Code in the browser.
 */

export const FYX_TEASER_DAYS = 5;

export interface FyxTeaserState {
    dismissed: boolean;
    /** The days it was shown on (YYYY-MM-DD, local). */
    days: string[];
    today: string;
    /** process.platform where the extension runs. */
    platform: string;
    /** vscode.env.remoteName: set in an SSH, WSL, container or Codespaces window. */
    remote: string | undefined;
    /** VS Code in a browser (vscode.dev, github.dev). */
    web: boolean;
}

export function showFyxTeaser(state: FyxTeaserState): boolean {
    if (state.dismissed || state.remote || state.web || (state.days.length >= FYX_TEASER_DAYS && !state.days.includes(state.today))) {
        return false;
    }
    return state.platform === 'win32' || state.platform === 'darwin';
}

/** The days it has been shown on, with today added once. */
export function teaserSeenOn(days: string[], today: string): string[] {
    return days.includes(today) ? days : [...days, today].slice(-FYX_TEASER_DAYS - 1);
}

/** Today on this computer's calendar, as YYYY-MM-DD. */
export function localDay(now = new Date()): string {
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
