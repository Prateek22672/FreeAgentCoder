import type { IconName } from './icons';

/**
 * What "/" at the start of the message box offers: everything the panel can do, in one list that narrows as you type,
 * as Claude Code's does. Each command does something real; main.ts says what.
 */
export type SlashId =
    | 'attach'
    | 'mention'
    | 'web'
    | 'plan'
    | 'explain'
    | 'fix'
    | 'run'
    | 'test'
    | 'online'
    | 'new'
    | 'chats'
    | 'copy'
    | 'export'
    | 'undo'
    | 'model'
    | 'mode'
    | 'keys'
    | 'mcp'
    | 'usage'
    | 'health';

export interface SlashCommand {
    id: SlashId;
    group: 'Add to the message' | 'Ask for' | 'This chat' | 'Settings';
    label: string;
    description: string;
    icon: IconName;
    /** Other words a person might type for it. */
    also?: string;
}

export const SLASH_COMMANDS: SlashCommand[] = [
    { id: 'attach', group: 'Add to the message', label: 'Attach files', description: 'Screenshots, PDFs, Word, PowerPoint, Excel or text', icon: 'paperclip', also: 'upload image screenshot pdf' },
    { id: 'mention', group: 'Add to the message', label: 'Mention a project file', description: 'Points the task at one file', icon: 'file', also: 'context @' },
    { id: 'web', group: 'Add to the message', label: 'Read a web page', description: 'Paste a link and say what to do with it', icon: 'globe', also: 'link url browse internet' },
    { id: 'plan', group: 'Ask for', label: 'Plan it first', description: 'Writes a plan to check, changing nothing; then Build this', icon: 'layers', also: 'blueprint outline think design spec' },
    { id: 'explain', group: 'Ask for', label: 'Explain this project', description: 'How it is laid out and what each part does', icon: 'bulb', also: 'understand structure' },
    { id: 'fix', group: 'Ask for', label: 'Find and fix bugs', description: 'Reads the code, fixes what is broken, checks it', icon: 'target', also: 'debug error broken' },
    { id: 'run', group: 'Ask for', label: 'Run it', description: 'Starts the project and shows it to you', icon: 'terminal', also: 'start preview open' },
    { id: 'test', group: 'Ask for', label: 'Test the project', description: 'Opens it and checks every screen works', icon: 'check', also: 'check verify' },
    { id: 'online', group: 'Ask for', label: 'Put it online', description: 'Gives you a live link; asks before it deploys', icon: 'external', also: 'deploy publish live host link' },
    { id: 'new', group: 'This chat', label: 'New chat', description: 'Starts fresh; this one stays in your chats', icon: 'plus', also: 'clear reset' },
    { id: 'chats', group: 'This chat', label: 'All chats', description: 'Open an earlier conversation', icon: 'history', also: 'history previous' },
    { id: 'copy', group: 'This chat', label: 'Copy the conversation', description: 'All of it, as text', icon: 'copy' },
    { id: 'export', group: 'This chat', label: 'Export this chat', description: 'Saves all of it as a file in the project, to share or zip', icon: 'download', also: 'save history share download' },
    { id: 'undo', group: 'This chat', label: 'Undo the last changes', description: 'Restores the files the last task changed', icon: 'undo', also: 'revert restore' },
    { id: 'model', group: 'Settings', label: 'Choose the model', description: 'Auto, Fyx or one you pick', icon: 'layers', also: 'ai provider' },
    { id: 'mode', group: 'Settings', label: 'Permissions', description: 'What it may do without asking', icon: 'shield', also: 'mode auto manual edit ask' },
    { id: 'keys', group: 'Settings', label: 'Keys', description: 'Add or check your free AI keys', icon: 'key', also: 'api' },
    { id: 'mcp', group: 'Settings', label: 'Connect a tool', description: 'GitHub, Supabase, a browser and more (MCP)', icon: 'grid', also: 'mcp server integration github' },
    { id: 'usage', group: 'Settings', label: 'Usage', description: 'Tokens used and prompts left today', icon: 'gauge', also: 'tokens limit' },
    { id: 'health', group: 'Settings', label: 'Key health', description: 'Which keys work right now and when the rest return', icon: 'health', also: 'status limit' },
];

/** The command being typed: "/" as the message's first character, and what follows it up to the caret, on one line. */
export function slashAt(text: string, caret: number): string | undefined {
    const match = /^\/([^\n/]{0,40})$/.exec(text.slice(0, caret));
    return match ? match[1]! : undefined;
}

/**
 * The commands that fit what was typed, best first: a label word that starts with it, then a word anywhere that does,
 * then the text anywhere. "/" alone lists them all in their groups' order.
 */
export function filterCommands(query: string, commands = SLASH_COMMANDS): SlashCommand[] {
    const q = query.trim().toLowerCase();
    if (!q) {
        return commands;
    }
    const scored: { command: SlashCommand; score: number }[] = [];
    for (const command of commands) {
        const label = command.label.toLowerCase();
        const words = `${label} ${command.id} ${command.also ?? ''}`.toLowerCase();
        const score = label.startsWith(q) || command.id.startsWith(q)
            ? 0
            : label.split(/\s+/).some((w) => w.startsWith(q))
              ? 1
              : words.split(/\s+/).some((w) => w.startsWith(q))
                ? 2
                : `${words} ${command.description.toLowerCase()}`.includes(q)
                  ? 3
                  : -1;
        if (score >= 0) {
            scored.push({ command, score });
        }
    }
    return scored.sort((a, b) => a.score - b.score).map((s) => s.command);
}
