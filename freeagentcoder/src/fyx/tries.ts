/**
 * Try Fyx (0.7.1): small jobs someone without Fyx can try from the island at the top of the panel. Each is a chore Fyx
 * does on this computer with no AI model, no tokens and no OK to give (it only looks), so the try is instant and true to
 * what Fyx is. plan.test.ts checks that every one still plans that way; change a prompt there first.
 */
export interface FyxTry {
    /** What the island's button says. */
    label: string;
    /** What is sent, as if typed: the chat shows it as the request. */
    prompt: string;
    /** Only in a git repository. */
    git?: boolean;
}

export const FYX_TRIES: FyxTry[] = [
    { label: 'What’s running on this computer?', prompt: "What's running on this computer?" },
    { label: 'What changed in this project?', prompt: 'What changed in this project?', git: true },
    { label: 'Show my recent commits', prompt: 'Show my recent git commits', git: true },
];

/** The tries this folder can run: the git ones only in a repository. */
export function triesFor(git: boolean): FyxTry[] {
    return FYX_TRIES.filter((t) => git || !t.git);
}
