import * as vscode from 'vscode';
import type { UpdateView } from './shared/protocol';

/**
 * So people know what they have:
 *  - after an update, what is new in it;
 *  - when a newer version is out, that it is, with a button to update.
 * Each is a card at the top of the panel until it is dismissed (the one after an
 * update for a week at most), and a notification once, for when the panel is
 * closed. Neither appears on a fresh install, which has its own Get started guide.
 *  - once it has helped (three tasks that changed files and finished, or a
 *    thumbs up), a rating on the Marketplace, asked twice at most.
 */

const SEEN = 'freeagentcoder.lastVersion';
const INSTALLED = 'freeagentcoder.installedAt';
const TOLD_LATEST = 'freeagentcoder.toldLatest';
export const EXTENSION_ID = 'PrateekKoratala.freeagentcoder';
/** Where a rating is written: the reviews on the extension's Marketplace page. */
export const REVIEW_URL = `https://marketplace.visualstudio.com/items?itemName=${EXTENSION_ID}&ssr=false#review-details`;
/** What the rating card knows: tasks that went well, when it was last put off, how often it was asked, and whether it is done with. */
export const RATE = 'freeagentcoder.rateAsk';
export interface RateState {
    good: number;
    /** The good-task count when it was last put off ("Not now"). */
    putOffAt?: number;
    asks: number;
    done?: boolean;
}
/** Good tasks before the first ask, and between the first and the second. */
const RATE_AFTER = 3;
const RATE_AGAIN = 12;
/** The version just installed, kept so its card stays on the panel until dismissed. */
export const PENDING = 'freeagentcoder.updateNotice';
/** The card dismissed last: "available:0.6.6" or "installed:0.6.5". */
export const DISMISSED = 'freeagentcoder.updateDismissed';
const WEEK = 7 * 24 * 60 * 60 * 1000;
const KEPT = 'Your keys, chats and settings are kept.';

/**
 * One note per release, in plain words. Only the current version's is shown. A note may have more lines: the first is
 * the headline (all the corner notification shows), and the card on the panel lists the rest under it.
 */
const WHATS_NEW: Record<string, string> = {
    '0.7.1': [
        'FreeAgentCoder 0.7.1: finished apps in minutes, and your site put online from the chat with a link you can share.',
        'Ask for a shop billing desk, a fees desk, a booking desk or a gym desk, and it comes out finished from tested parts.',
        'Say "make it live and give me a link": choose Cloudflare, Netlify or Vercel, press Publish, and the address is in the chat.',
        'Before anything is deleted you are told what you would lose, and typing "undo" brings your files back.',
        KEPT,
    ].join('\n'),
    '0.6.9': [
        'FreeAgentCoder 0.6.9: proof you can see, and an agent that never claims what did not happen. Every task ends with what was really checked (types, build, server, API, page), from the checks themselves.',
        'Builds that do what you asked: a pasted brief is the request, an app with a PDF in it is built as an app, and your project folder is never deleted to start over.',
        'Interfaces with care built in: UI, accessibility and motion rules (after ui-skills) the agent reads and a check after every build, a DESIGN.md in every app, and landing pages that show your app instead of made-up figures.',
        'Change an app that is there: new fields on records you have, with your data kept, from the same tested recipe.',
        'Edits that land the first time, fewer model switches, cheaper follow-ups, and the rules files you bring from Cline, Roo, Kilo or Cursor followed.',
        'Undo one file, restore files and chat together, wrap up a paused task cleanly, and see what fills the context.',
        'A few quick questions before a big build that says little, with the usual answers already picked, and Settings that start with what you need.',
        'Fewer tokens for the same work: reads go to the error, a fast helper answers broad questions about your code, and three things to try when you start.',
        'Works in editors built on an older VS Code (1.90 and up).',
        KEPT,
    ].join('\n'),
    '0.4.0':
        'FreeAgentCoder 0.4.0: Fyx does everyday chores (zip, git, install, run your project) in seconds with zero tokens, tasks work with no key on the free trial, and the free keys that work are listed plainly.',
    '0.4.2':
        'FreeAgentCoder 0.4.2: small builds stay small (a browser game is plain HTML, not a framework set-up), web pages are run in a hidden browser before they are called done, a preview opens when a task ends, and a task pauses at 500K tokens before it can use up your day.',
    '0.5.0':
        'FreeAgentCoder 0.5.0: edits come back with the errors your editor finds, so they are fixed at once; Fix with FreeAgentCoder on any error; @-mention files in the chat; and small builds stay small, with web pages run in a hidden browser before they are called done.',
    '0.6.8': [
        'FreeAgentCoder 0.6.8: our biggest upgrade yet. A full-stack app with sign-in and a database, built and proven working in about 13 minutes in our tests, using about a third of a day’s free trial.',
        'Apps that really work: the server is started and checked, every record is saved, changed and deleted, and every page and button is tried in a browser before it says done.',
        'Apps that look finished: a designed landing page, sign-in pages, a dashboard of your real records, and every page in a side panel.',
        'Add a feature later (a budget a month, a goal a week) and it starts from tested code too, in a few steps.',
        'Plan a task first and build it with one press, and type while it works.',
        'Word, PowerPoint and PDF files changed by page with the original kept, and researched decks with charts and sources.',
        'Steadier on free models: hard tasks get the strongest ones from the first step, fewer tokens on every step, answers never cut off halfway, and edits in long files land the first time.',
        KEPT,
    ].join('\n'),
    '0.6.7':
        'FreeAgentCoder 0.6.7: a bigger free trial (80 requests and 1.4 million tokens a day, up to three times that on a quiet day, and a 600,000-token welcome bonus), and with your own free keys added in Settings → API Keys nothing stops you: no daily cap, faster, private. It also reads the websites you ask about, keeps a task on one model, and makes Excel workbooks and chore scripts. Your keys, chats and settings are kept.',
    '0.6.5':
        'FreeAgentCoder 0.6.5: full-stack apps start with working sign-in, and FreeAgentCoder signs in as a test account to check the pages behind it; a green "running" button shows your dev servers with Open and Stop; a notification when a task needs you while you work elsewhere, and a time estimate for each task; copying from the chat that works, and the whole chat saved as text; MCP servers, skills and platform know-how; and commands that would stop every program on your computer are refused. Your keys, chats and settings are kept.',
    '0.6.4':
        'FreeAgentCoder 0.6.4: websites that look designed (13 design directions distilled from finished sites, a kit of polished components, and no made-up facts), fast again when Gemini is overloaded, new React, full-stack (MERN) and Next.js projects set up in one step and proven to build, and every page checked at a phone’s width too. Your keys, chats and settings are kept.',
    '0.6.3':
        'FreeAgentCoder 0.6.3: it does the work instead of describing it (a broken tool call from Gemini no longer ends a task as "Done"), sets up Tailwind CSS 4 correctly, never invents facts about you, and answers questions about your own setup from your real numbers. Your keys, chats and settings are kept.',
    '0.6.2':
        'FreeAgentCoder 0.6.2: attach any file and it is read completely (Word numbering and headers, PowerPoint charts, Excel formulas, LibreOffice, EPUB, ZIP, e-mail and old .doc/.xls/.ppt files), and a task’s plan now shows as a live workflow. Your keys, chats and settings are kept.',
    '0.6.1':
        'FreeAgentCoder 0.6.1: CROCS Security hides keys and passwords from the model, simple questions use a fraction of the tokens, and, if you choose, the agent learns from every user’s corrections (never your code, files or prompts). Rate a task with 👍 or 👎. Your keys, chats and settings are kept.',
    '0.6.0':
        'FreeAgentCoder 0.6.0: complex tasks start from proven structures and design references, check library docs instead of guessing, use every Gemini model on your key (and free NVIDIA models), fix repeated errors on your strongest model, and pause far less. See Settings → Learning. Your keys, chats and settings are kept.',
    '0.5.1':
        'FreeAgentCoder 0.5.1: now always on screen (left bar, a button at the top right of any editor, and the status bar), and the tab comes back after a restart. Also new: edits come back with your editor’s errors, Fix with FreeAgentCoder on any error, and @-mention files. Your keys, chats and settings are kept.',
};

/**
 * Whether this is a new install: the first ever, or a reinstall. An update
 * is not: it has its own "what is new" note.
 *
 * `installedAt` is when the extension's folder was created, which changes
 * with every install; `previousVersion` is the version last run here.
 */
export function installKind(installedAt: number, seenInstalledAt: number | undefined, version: string, previousVersion: string | undefined): 'new' | 'update' | 'same' {
    if (seenInstalledAt === installedAt) {
        return 'same';
    }
    return previousVersion && previousVersion !== version ? 'update' : 'new';
}

/** Notes this install, and says whether it is a new one. Call before showWhatsNew, which records the version. */
export async function noteInstall(context: vscode.ExtensionContext): Promise<'new' | 'update' | 'same'> {
    // Read now, before anything is awaited: showWhatsNew overwrites the version as soon as the controller starts.
    const previousVersion = context.globalState.get<string>(SEEN);
    const seenInstalledAt = context.globalState.get<number>(INSTALLED);
    let installedAt = 0;
    try {
        installedAt = Math.round((await vscode.workspace.fs.stat(context.extensionUri)).ctime);
    } catch {
        return 'same';
    }
    const kind = installKind(installedAt, seenInstalledAt, String(context.extension.packageJSON.version ?? ''), previousVersion);
    await context.globalState.update(INSTALLED, installedAt);
    return kind;
}

/** True when version a is newer than b ("0.4.1" > "0.4.0"). */
export function isNewer(a: string, b: string): boolean {
    const pa = a.split('.').map((n) => Number(n) || 0);
    const pb = b.split('.').map((n) => Number(n) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        if ((pa[i] ?? 0) !== (pb[i] ?? 0)) {
            return (pa[i] ?? 0) > (pb[i] ?? 0);
        }
    }
    return false;
}

/**
 * The release's news for the welcome popup, from the same note as the card: its headline, then three points at most
 * (the changelog has the rest). Empty for a version with no note.
 */
export function welcomeNews(version: string): string[] {
    const note = WHATS_NEW[version];
    if (!note) {
        return [];
    }
    const [head = '', ...points] = note.split('\n');
    const lead = head.replace(/^FreeAgentCoder [\d.]+: /, '');
    return [lead.charAt(0).toUpperCase() + lead.slice(1), ...points.filter((point) => point !== KEPT).slice(0, 3)];
}

/** The card for the version just installed: its own what's new, for a week or until dismissed. */
export function installedCard(stored: { version: string; at: number } | undefined, current: string, dismissed: string | undefined, now: number): UpdateView | undefined {
    const note = WHATS_NEW[current];
    if (!stored || stored.version !== current || !note || dismissed === `installed:${current}` || now - stored.at > WEEK) {
        return undefined;
    }
    const text = note.replace(/^FreeAgentCoder [\d.]+: /, '');
    return { kind: 'installed', version: current, current, text: text.charAt(0).toUpperCase() + text.slice(1) };
}

/** The card for a newer version on the Marketplace, until it is installed or dismissed. */
export function availableCard(latest: string | undefined, current: string, dismissed: string | undefined): UpdateView | undefined {
    if (!latest || !/^\d+\.\d+\.\d+$/.test(latest) || !isNewer(latest, current) || dismissed === `available:${latest}`) {
        return undefined;
    }
    return { kind: 'available', version: latest, current, text: `It fixes issues and makes tasks faster and steadier. You have ${current}.` };
}

/**
 * The card asking for a rating: after three tasks that changed files and finished (or a thumbs up), never while an
 * update card is showing, and twice at most. "Rate it" ends it; "Not now" waits twelve more good tasks.
 */
export function rateCard(state: RateState | undefined, current: string): UpdateView | undefined {
    if (!state || state.done || state.asks >= 2 || state.good < RATE_AFTER) {
        return undefined;
    }
    if (state.putOffAt !== undefined && state.good < state.putOffAt + RATE_AGAIN) {
        return undefined;
    }
    return {
        kind: 'rate',
        version: current,
        current,
        text: 'Glad it’s been useful. A rating on the Marketplace takes a few seconds and helps other developers find FreeAgentCoder.',
    };
}

/** The version a person started with: set once, on a fresh install, before anything else is stored. */
const FIRST = 'freeagentcoder.firstVersion';

/** Whether this is still the version the person first installed: they are welcomed, not told what is new. */
export function startedWith(state: Pick<vscode.Memento, 'get'>, version: string): boolean {
    return state.get<string>(FIRST) === version;
}

export function showWhatsNew(context: vscode.ExtensionContext): void {
    const current = String(context.extension.packageJSON.version ?? '');
    const previous = context.globalState.get<string>(SEEN);
    if (!previous && context.globalState.get<string>('freeagentcoder.trialId') === undefined) {
        void context.globalState.update(FIRST, current);
    }
    void context.globalState.update(SEEN, current);
    if (!previous || previous === current || !WHATS_NEW[current]) {
        return;
    }
    void context.globalState.update(PENDING, { version: current, at: Date.now() });
    void vscode.window.showInformationMessage(WHATS_NEW[current]!.split('\n')[0]!, 'See what’s new', 'Close').then((choice) => {
        if (choice === 'See what’s new') {
            void vscode.commands.executeCommand('markdown.showPreview', vscode.Uri.joinPath(context.extensionUri, 'CHANGELOG.md'));
        }
    });
}

/** Called with the latest version the site reports. */
export function tellIfOutdated(context: vscode.ExtensionContext, latest: string | undefined): void {
    const current = String(context.extension.packageJSON.version ?? '');
    if (!latest || !/^\d+\.\d+\.\d+$/.test(latest) || !isNewer(latest, current) || context.globalState.get<string>(TOLD_LATEST) === latest) {
        return;
    }
    void context.globalState.update(TOLD_LATEST, latest);
    void vscode.window.showInformationMessage(`FreeAgentCoder ${latest} is available. You have ${current}.`, 'Update').then((choice) => {
        if (choice) {
            void vscode.commands.executeCommand('workbench.extensions.action.showExtensionsWithIds', [EXTENSION_ID]);
        }
    });
}
