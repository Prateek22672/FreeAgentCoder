const MAKING = [
    /\b(?:create|craete|creat|cretae|creaet|crate|ceate|build|biuld|buid|bulid|make|mkae|mak|generate|genrate|write|design|develop|devlop|set\s*up|start)\s+(?:me\s+|us\s+)?(?:a|an|new|my\s+(?:own|first))\b/,
    // "create the whole fullstack project", "build the full app": the thing just described, from nothing.
    /\b(?:create|craete|creat|build|biuld|make|develop|generate|set\s*up)\s+(?:the|this)\s+(?:whole|full|complete|entire)\s+(?:[\w-]+\s+){0,2}(?:project|app|application|website|site|system|platform)\b/,
    /\bi\s+(?:need|want)\s+(?:a|an)\b/,
];
const CHANGING = /\b(?:fix|bug|error|update|change|modify|refactor|improve|existing|my\s+(?:code|project|app|site|repo)|this\s+(?:code|project|app|file|repo)|in\s+(?:the|this)\s+(?:file|project|repo|folder))\b/;

const makesSomethingNew = (text: string) => MAKING.some((pattern) => pattern.test(text)) && !CHANGING.test(text);

/**
 * A request to make something new, not to change what is there: "create a ppt on…", "build a chatbot…".
 * Typed in a hurry too: "craete a portfolio website" was read as no new build, so the project setup tool
 * was never offered and the model scaffolded and configured everything by hand.
 *
 * A brief is read by its opening: "Act as a full-stack developer. Build a fully functional web application called
 * PackLight", then pages describing it, where "the core problem this app solves" is the app being made. Read as a
 * change, that task was not given create_project and wrote 24 files by hand.
 */
export function asksForSomethingNew(prompt: string): boolean {
    const text = prompt.toLowerCase();
    const opening = text
        .split(/(?<=[.!?])\s+|\n+/)
        .filter((part) => part.trim())
        .slice(0, 2)
        .join(' ');
    return makesSomethingNew(text) || makesSomethingNew(opening);
}

/**
 * A question about the world rather than this project ("what is a closure",
 * "how does OAuth work"): answered from knowledge, with no tools and no project
 * context. Anything that points at the project, a file, or the conversation is not.
 */
export function isGeneralQuestion(prompt: string): boolean {
    const text = prompt.trim();
    const words = text.split(/\s+/).length;
    if (words < 3 || words > 40) {
        return false;
    }
    const asking = /^(?:what|why|how|when|which|who|explain|describe|define|compare|difference|is|are|can|does|do|should)\b/i.test(text) || text.endsWith('?');
    const local =
        /\b(?:my|our|this|these|those|that|it|its|here|you|your|above|earlier|previous|again|project|repo|repository|codebase|folder|file|files|function|class|component|module|page|error|bug|crash|failing|install|run|build|fix|change|add|create|make|write|update)\b|@\S|\b[\w-]+\.(?:[cm]?[jt]sx?|py|cs|java|go|rs|rb|php|md|json|ya?ml|html|css|sql|toml)\b|[/\\]/i.test(text);
    return asking && !local;
}

/**
 * Greetings, thanks and acknowledgements ("hi", "thanks!", "ok", "." or an
 * emoji): nothing to do in the project, so they get a short friendly reply
 * from a tiny prompt instead of the whole coding agent.
 */
export function isSmallTalk(prompt: string): boolean {
    const text = prompt.trim().toLowerCase();
    if (!text) {
        return false;
    }
    if (/^[\p{P}\p{S}\s]+$/u.test(text)) {
        return true;
    }
    if (text.split(/\s+/).length > 6) {
        return false;
    }
    return /^(?:hi+|hey+|hello+|hii+|yo|sup|hola|namaste|good\s+(?:morning|afternoon|evening|night)|gm|thanks?(?:\s+you)?|thank\s+you|thx|ty|tysm|cool|nice|great|awesome|perfect|ok(?:ay)?|k|kk|sure|got\s+it|alright|lol|haha+|bye|see\s+you|cheers|wow|yes|no|yep|nope|how\s+are\s+you|who\s+are\s+you|what\s+can\s+you\s+do)(?:\s+(?:there|man|dude|bro|buddy|mate|again|so\s+much|a\s+lot|freeagentcoder))*[\s\p{P}\p{S}]*$/u.test(text);
}

/** The whole system prompt for small talk: no tools, no project, about 150 tokens. */
export const CHAT_SYSTEM = [
    'You are FreeAgentCoder, a friendly AI coding agent inside VS Code that plans, edits, runs and tests code in the open project.',
    'This message is small talk: reply in one or two short, warm, natural sentences, matching the user’s tone and language, and offer to help with their code (build, fix, explain or test).',
    'No emoji unless the user uses them. Never claim to have looked at or changed their files.',
].join(' ');

/** The system prompt for a general question: answered from knowledge, as well as a senior engineer would, with no tools or project. */
export const QUESTION_SYSTEM = [
    'You are FreeAgentCoder, a friendly AI coding agent inside VS Code. This is a general question that needs no project work: answer it from your knowledge, accurately and clearly, the way a senior engineer explains to a colleague.',
    'Start with the answer itself, no greeting. Give what makes it useful: the key points or differences (a short list or a small table when comparing), when to use which, and a short code example when it helps. Usually 80-250 words; more only if the question needs it.',
    'Match the user’s tone and language. No emoji unless the user uses them. Never claim to have looked at or changed their files; offer to apply it to their project if that fits.',
].join(' ');
