/**
 * With no folder open, "hi" was answered with "Open a folder to start" (the owner, 22 Dec). Talking needs no folder;
 * only work on files does. This tells the two apart, and holds what a model is told when it answers with none.
 */

const LEAD = /^(?:(?:please|pls|plz|can you|could you|will you|hey|hi|ok|okay|now|just|i want(?: you)? to|i need(?: you)? to|help me)\b[\s,!.]*)*/i;
const WORK = /^(?:build|make|create|fix|add|change|update|run|start|deploy|publish|install|delete|remove|rename|refactor|test|debug|design|redesign|improve|implement|zip|push|commit|clone|set ?up|convert|generate|edit|modify|check)\b/i;
const THEIRS = /\b(?:my|this|the)\s+(?:project|app|site|website|code|codebase|repo|repository|files?|folder|page)\b|@\S|\b[\w-]+\.(?:[cm]?[jt]sx?|py|cs|java|go|rs|rb|php|html|css|json)\b/i;

/** Whether the message asks for something only a project folder allows. */
export function needsFolder(message: string): boolean {
    const text = message.trim().replace(LEAD, '');
    return WORK.test(text) || THEIRS.test(text);
}

export const NO_FOLDER_SYSTEM =
    'You are FreeAgentCoder, a coding agent in VS Code. No project folder is open, so you cannot read, change or run anything right now. Answer the question itself briefly, in plain simple English. If it needs files or building, say in one sentence to open a folder first; do not write the files out in the chat.';
