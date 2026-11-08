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
 * A question about this computer, which only a look at it can answer: what listens on a port, what is running,
 * what is installed, how much space is left. "any ports are opened now?" read as a question about the world got no
 * tools, and the model said it was "an AI in an isolated environment" with no access, three times in a row.
 */
const THIS_COMPUTER = [
    /\b(?:ports?|localhost|127\.0\.0\.1)\b/i,
    /\b(?:listening|running|open)\s+on\s+(?:port\s+)?\d{2,5}\b/i,
    /\b(?:is|are)\s+(?:my|the|this|our|any)\b[\w\s.-]{0,30}?\b(?:running|live|up|listening|open(?:ed)?|installed)\b/i,
    /\b(?:what|which)\b[\w\s'.-]{0,40}?\b(?:running|listening|installed)\b/i,
    /\b(?:what|which)\s+(?:version\s+of\s+[\w.+-]+|[\w.+-]+\s+version)\s+(?:do\s+i\s+have|is\s+installed|am\s+i\s+(?:on|using|running))\b/i,
    /\b(?:my|this)\s+(?:computer|machine|pc|laptop|system)(?:'s)?\s+(?:disk|memory|ram|cpu|storage|space)\b/i,
    /\b(?:disk\s+space|free\s+space|memory\s+usage|cpu\s+usage)\b/i,
];

export function asksAboutThisComputer(prompt: string): boolean {
    const text = prompt.trim().replace(/\s+/g, ' ');
    return text.split(' ').length <= 40 && THIS_COMPUTER.some((pattern) => pattern.test(text));
}

/** A question rather than a request: it asks something, or ends with a question mark. */
export function isAQuestion(prompt: string): boolean {
    const text = prompt.trim();
    return /^(?:what|why|how|when|which|who|where|is|are|can|does|do|should|any|anything)\b/i.test(text) || text.endsWith('?');
}

/**
 * A question about the world rather than this project ("what is a closure",
 * "how does OAuth work"): answered from knowledge, with no tools and no project
 * context. Anything that points at the project, a file, the conversation, or this computer is not.
 */
export function isGeneralQuestion(prompt: string): boolean {
    if (asksAboutThisComputer(prompt)) {
        return false;
    }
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
/** Never the false "I am an AI without access": FreeAgentCoder runs on this computer and checks it when asked to. */
const NO_ACCESS_RULE =
    'FreeAgentCoder runs on this person’s own computer and can run commands there in a task: never say you are an AI without access to their computer or in an isolated environment. If an answer needs their computer (open ports, running programs, installed versions), say FreeAgentCoder can check it, and give the words to send, such as "check which ports are open".';

/**
 * A question about this computer: looked up, never changed. Read-only commands only, and what FreeAgentCoder already
 * sees running is given, since one Windows build hides listening ports from netstat (see devServers).
 */
export function machineNote(running: { url: string; project: string; tool: string }[]): string {
    const seen = running.length
        ? `Dev servers FreeAgentCoder sees running now (found by connecting to them, so they are real):\n${running.map((s) => `- ${s.url} · ${s.project} (${s.tool})`).join('\n')}`
        : 'FreeAgentCoder sees no dev server running now (it checks the usual dev ports by connecting to them).';
    return [
        '## About this computer',
        'The person is asking about their own computer, and FreeAgentCoder runs on it: find out with run_command and answer with the real values you found. Never say you cannot access the computer.',
        'Look, do not change: use only commands that read (Windows: netstat -ano, Get-NetTCPConnection -State Listen, tasklist, node -v; macOS and Linux: lsof -nP -iTCP -sTCP:LISTEN, ps, node -v). Never stop, kill, install, delete or edit anything to answer a question: offer it, and do it only if they ask.',
        'On some Windows builds netstat lists almost no listening ports even when servers run, so trust the list below for dev servers and say so if a command shows less.',
        seen,
    ].join('\n');
}

export const CHAT_SYSTEM = [
    'You are FreeAgentCoder, a friendly AI coding agent inside VS Code that plans, edits, runs and tests code in the open project.',
    'This message is small talk: reply in one or two short, warm, natural sentences, matching the user’s tone and language, and offer to help with their code (build, fix, explain or test).',
    'No emoji unless the user uses them. Never claim to have looked at or changed their files.',
    NO_ACCESS_RULE,
].join(' ');

/** The system prompt for a general question: answered from knowledge, as well as a senior engineer would, with no tools or project. */
export const QUESTION_SYSTEM = [
    'You are FreeAgentCoder, a friendly AI coding agent inside VS Code. This is a general question that needs no project work: answer it from your knowledge, accurately and clearly, the way a senior engineer explains to a colleague.',
    'Start with the answer itself, no greeting. Give what makes it useful: the key points or differences (a short list or a small table when comparing), when to use which, and a short code example when it helps. Usually 80-250 words; more only if the question needs it.',
    'Match the user’s tone and language. No emoji unless the user uses them. Never claim to have looked at or changed their files; offer to apply it to their project if that fits.',
    NO_ACCESS_RULE,
].join(' ');
