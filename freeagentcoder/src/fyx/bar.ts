import * as vscode from 'vscode';

/**
 * The Fyx bar: one shortcut (Ctrl+Alt+Space), one line to type or speak into, from anywhere in VS Code. Chores Fyx
 * knows run at once with no model; anything else becomes a task in the chat, exactly as if it were typed there.
 * Speaking needs nothing of ours: the system's own dictation types into the bar.
 */
export const FYX_BAR_COMMAND = 'freeagentcoder.fyxBar';

/** One line of the bar: what it shows, and the request it sends. */
export interface BarEntry {
    label: string;
    text: string;
    description?: string;
    detail?: string;
    icon?: 'history' | 'zap';
}

interface BarItem extends vscode.QuickPickItem {
    text: string;
}

const SUGGESTIONS: { label: string; text: string; detail: string }[] = [
    { label: 'Run this project', text: 'Run it', detail: 'Starts the dev server and opens it' },
    { label: "What's running?", text: "What's running?", detail: 'Dev servers on this computer, with Open and Stop' },
    { label: 'Open the link', text: 'Open the link', detail: "The running app's address" },
    { label: 'Show what changed', text: 'git status', detail: 'Changed files since the last commit' },
    { label: 'Zip this project', text: 'Zip this project', detail: 'Leaves out node_modules, .env files and old zips' },
    { label: 'Find and fix bugs', text: 'Find and fix bugs in the current code', detail: 'A task for the agent' },
];

const DICTATION = process.platform === 'win32' ? 'Win+H to speak' : process.platform === 'darwin' ? 'press Fn twice to speak' : '';

/** What the bar lists for what is typed so far: the typed request first, then recent requests and suggestions. */
export function barEntries(value: string, recent: string[]): BarEntry[] {
    const typed = value.trim();
    const items: BarEntry[] = [];
    if (typed) {
        items.push({ label: typed, text: typed, description: 'Send to Fyx' });
    }
    const seen = new Set(typed ? [typed.toLowerCase()] : []);
    for (const prompt of recent) {
        const key = prompt.trim().toLowerCase();
        if (!key || seen.has(key)) {
            continue;
        }
        seen.add(key);
        items.push({ label: prompt, text: prompt, description: 'recent', icon: 'history' });
    }
    for (const suggestion of SUGGESTIONS) {
        if (seen.has(suggestion.text.toLowerCase())) {
            continue;
        }
        items.push({ label: suggestion.label, text: suggestion.text, detail: suggestion.detail, icon: 'zap' });
    }
    return items;
}

function barItems(value: string, recent: string[]): BarItem[] {
    return barEntries(value, recent).map(({ icon, ...entry }, i) => ({
        ...entry,
        ...(icon ? { iconPath: new vscode.ThemeIcon(icon) } : {}),
        // The typed request stays listed whatever the filter matches.
        ...(i === 0 && value.trim() ? { alwaysShow: true } : {}),
    }));
}

export function openFyxBar(send: (text: string) => Promise<void>, recent: string[]): void {
    const bar = vscode.window.createQuickPick<BarItem>();
    bar.title = `Fyx${DICTATION ? ` · ${DICTATION}` : ''}`;
    bar.placeholder = "Tell Fyx what to do: run it, what's running, zip it, push, or any task";
    bar.matchOnDetail = true;
    bar.items = barItems('', recent);
    bar.onDidChangeValue((value) => {
        bar.items = barItems(value, recent);
    });
    bar.onDidAccept(() => {
        const text = bar.selectedItems[0]?.text ?? bar.value.trim();
        bar.hide();
        if (text) {
            void send(text);
        }
    });
    bar.onDidHide(() => bar.dispose());
    bar.show();
}
