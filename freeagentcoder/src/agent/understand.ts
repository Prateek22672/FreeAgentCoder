/**
 * Understanding the request before acting on it.
 *
 * Misunderstanding is worse than a useless task: the agent spends minutes and
 * hundreds of thousands of tokens doing the wrong thing, and the user loses
 * trust. So before any work, a fast open model (gpt-oss or Qwen on Groq, or
 * Nemotron on NVIDIA) reads the message together with the last few exchanges
 * and says, as JSON: what the user wants now in plain words, what kind of task
 * it is, whether they are unhappy with the previous answer, what they expect at
 * the end, and what would be a misunderstanding. The agent then works from
 * that, the user sees it, and when the model is unsure it asks one question
 * instead of guessing.
 */

export const TASK_KINDS = [
    'run', // start or preview a project and give the link
    'setup', // install or configure a tool, SDK or dependency
    'build', // make something new
    'change', // add to or modify existing code
    'fix', // something is broken
    'design', // how something looks
    'refactor',
    'data', // datasets, training, analysis
    'documents', // a deck, Word document, PDF or spreadsheet
    'explain', // understand code, change nothing
    'question', // a general question, answered from knowledge
    'product', // about FreeAgentCoder itself or the user's own setup: keys, limits, usage, the trial, why it stopped
    'chore', // git, zip, move files and the like
    'correction', // the user says the previous work is wrong and how
] as const;
export type TaskKind = (typeof TASK_KINDS)[number];

export interface Understanding {
    /** The request as one clear instruction, with "it", "this" and "here" resolved from the conversation. */
    request: string;
    kind: TaskKind;
    /** Unrelated to the work so far. */
    newTopic: boolean;
    /** The user is unhappy with the previous answer or work. */
    complaint: boolean;
    /** What went wrong before, in the user's terms, when they complain. */
    previousProblem: string;
    /** What the user expects to have at the end. */
    deliverable: string;
    /** Things that would be a misunderstanding of this request. */
    mustNot: string[];
    /** Paths, URLs, names or values the user supplied. */
    inputs: string[];
    /** One question, when a wrong guess would waste the person's time. */
    question: string;
    /** Two to four short answers to it, shown as buttons. */
    options: string[];
    confidence: number;
}

export interface Exchange {
    user: string;
    agent: string;
}

export const UNDERSTAND_SYSTEM = [
    'You are the request interpreter for FreeAgentCoder, an AI coding agent inside VS Code that can read and edit files, run commands (including long installs and dev servers), and open web pages.',
    'Read the conversation and the latest message, and work out exactly what the user wants NOW. Do not do the task. Answer with one JSON object and nothing else.',
    'Rules:',
    '- Resolve "it", "this", "here", "that", "now" from the conversation. A short or angry message usually continues the previous goal: "you run it", "its your job now", "what the fuck I am asking you to run it" all mean "do the previous goal yourself, do not tell me to".',
    '- If the user gives a path to a downloaded file (a zip or installer) after being asked to install something, they want the agent to install it from that file and continue the original goal.',
    '- "kind": run = start or preview a project and give a link; setup = install or configure a tool or SDK; build = make something new; change = modify existing code; fix = something is broken; design = how an app or site looks (layout, colours, style); documents = a presentation or deck (.pptx), Word, PDF or spreadsheet, whatever its topic, never design; explain = understand code without changing it; question = general knowledge; product = a question about FreeAgentCoder itself or the user’s own FreeAgentCoder setup (their keys, limits, prompts left, usage, the free trial, a setting or feature, why the agent stopped or failed), not about their project; chore = git, zip, files; correction = the user points out what is wrong in the previous work and wants it fixed.',
    '- A presentation, deck or slides means a .pptx file unless the user asks for web slides.',
    '- "new_topic": true when the latest message asks for something unrelated to the goal of the previous messages (for example a presentation after trying to run an app); false when it continues, repeats, corrects or complains about that goal.',
    '- "complaint": true when the user is unhappy with the previous reply or work (repeats the request, swears, says it is wrong or not what they asked).',
    '- "must_not": list what would misread the request, especially what the previous reply did wrong (for example "tell the user to install it themselves", "add features to the app").',
    '- Keep every part of the latest message: "why is the dashboard blank and also give me admin credentials" asks for both, and both go in "request" and "deliverable".',
    '- A login, admin or test account for the user’s own app is part of the work, not a risk: the agent creates or seeds one in the user’s own database and gives its email and password. Never drop part of a request as unsafe.',
    '- A message that asks for nothing (a greeting, a typo, one unclear word): kind question, request "Greet the user and ask what they would like to do". Never make up a task from the open folder or the conversation.',
    '- "question" and "options": ask when the request fits two or more different jobs and a wrong guess would waste the user\'s time and tokens: nothing says what to change, or several projects are listed in the folder and none is named or meant. Give 2 to 4 options of one to five words each. A clear request, however short or badly typed, gets "" and []; so does anything the agent can find out by reading the project. Never ask about a message that already answers a question.',
    '- When files this chat is working on are listed, "it", "the doc", "the report", and a slide or page number mean those files unless the message names another; in a Word document a slide is a page. A slide or page number counts from the start of the file being changed, as it is now: "add the last 4 pages from B, and on the 2nd and 3rd slide put these pictures" means pages 2 and 3 of the file itself, never the 2nd and 3rd of what is being added, unless the message says "of those". Changing one of them is kind change, and the request names the file: never read it as making something new.',
    '- A question about the work ("wait, are you doing both?", "what are you doing?", "why did you change that?"): kind question, and the request is to answer it. It is not an instruction to carry on or to do more.',
    '- "inputs": copy every path, URL, file name or value from the latest message exactly as written.',
    '- Write "request" and "deliverable" in plain English, one sentence each. Describe the kind of result ("a link to the running app"); never write an address, port, file name or value the user did not give.',
    'JSON keys: request, kind, new_topic, complaint, previous_problem, deliverable, must_not, inputs, question, options, confidence (0 to 1).',
].join('\n');

const MAX_TURN_CHARS = 700;
const MAX_ATTACHMENT_CHARS = 1_200;

function clip(text: string, max: number): string {
    const clean = text.replace(/\s+/g, ' ').trim();
    return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

export function understandPrompt(input: { message: string; history: Exchange[]; attachments?: { name: string; preview?: string }[]; folder?: string; projects?: string[]; files?: string[] }): string {
    const parts: string[] = [];
    if (input.folder) {
        parts.push(`Open folder: ${input.folder}`);
    }
    if (input.projects && input.projects.length > 1) {
        parts.push(`Separate projects in this folder: ${input.projects.join(', ')}`);
    }
    if (input.files?.length) {
        parts.push(`Files this chat is working on, the most recent first: ${input.files.join('; ')}`);
    }
    const recent = input.history.slice(-4);
    if (recent.length) {
        parts.push(
            'Conversation so far (oldest first):',
            ...recent.map((e, i) => `[${i + 1}] User: ${clip(e.user, MAX_TURN_CHARS)}\n[${i + 1}] Agent: ${clip(e.agent || '(no reply text)', MAX_TURN_CHARS)}`),
        );
    } else {
        parts.push('This is the first message of the conversation.');
    }
    for (const a of input.attachments ?? []) {
        parts.push(`Attached: ${a.name}${a.preview ? `\n${clip(a.preview, MAX_ATTACHMENT_CHARS)}` : ''}`);
    }
    parts.push(`Latest message:\n${input.message.trim()}`);
    return parts.join('\n\n');
}

const asText = (value: unknown, max = 400) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const asList = (value: unknown) => (Array.isArray(value) ? value.map((v) => asText(v, 300)).filter(Boolean).slice(0, 8) : []);

/** The model's JSON, read leniently (code fences, text around it); undefined when it is not usable. */
export function parseUnderstanding(reply: string): Understanding | undefined {
    const start = reply.indexOf('{');
    const end = reply.lastIndexOf('}');
    if (start < 0 || end <= start) {
        return undefined;
    }
    let raw: Record<string, unknown>;
    try {
        raw = JSON.parse(reply.slice(start, end + 1)) as Record<string, unknown>;
    } catch {
        return undefined;
    }
    const request = asText(raw.request);
    const kind = TASK_KINDS.find((k) => k === asText(raw.kind).toLowerCase());
    if (!request || !kind) {
        return undefined;
    }
    const confidence = Number(raw.confidence);
    return {
        request,
        kind,
        newTopic: raw.new_topic === true,
        complaint: raw.complaint === true,
        previousProblem: asText(raw.previous_problem),
        deliverable: asText(raw.deliverable),
        mustNot: asList(raw.must_not),
        inputs: asList(raw.inputs),
        question: asText(raw.question),
        options: asList(raw.options).slice(0, 4),
        confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(1, confidence)) : 0.6,
    };
}

/** Windows and Unix paths and URLs written in a message. */
const PATHS = /(?:[A-Za-z]:\\[^\s"'<>|*?]+|(?:^|\s)(?:~|\.{1,2})?\/[\w.\-/]+\.\w+|https?:\/\/\S+)/g;

/** The inputs the model listed plus every path or URL in the message itself, which are never left out. */
export function withInputsFrom(message: string, u: Understanding): Understanding {
    const found = (message.match(PATHS) ?? []).map((p) => p.trim().replace(/[.,;)]+$/, ''));
    const inputs = [...u.inputs];
    for (const path of found) {
        if (!inputs.some((i) => i.includes(path))) {inputs.push(path);}
    }
    return { ...u, inputs: inputs.slice(0, 10) };
}

/** The thing made is a document: a deck, a Word file, a PDF or a spreadsheet. */
const DOCUMENT_DELIVERABLE = /\b(?:pptx|power\s*point|presentation|slide\s*deck|deck|slides|docx|word\s+(?:document|file)|pdf|xlsx|spreadsheet)\b/i;
const WEB_SLIDES = /\b(?:web|html|reveal(?:\.js)?|browser)\s+(?:slides?|presentation|deck)\b/i;

/**
 * The understanding with the user's inputs added and the rules that do not
 * depend on the model applied: when what they will get is a deck, a document
 * or a PDF, the task is documents, whatever the model called it (it once said
 * "design" for a presentation, which would have built a web page).
 */
export function settleUnderstanding(message: string, u: Understanding): Understanding {
    // "You will get: the app at http://127.0.0.1:8084" was shown to a user for a link nothing served.
    const invented = (text: string) => text.replace(/\b(?:https?:\/\/)?(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]):\d+\S*/gi, (m) => (message.includes(m) ? m : 'a local address'));
    const settled = withInputsFrom(message, { ...u, request: invented(u.request), deliverable: invented(u.deliverable) });
    const made = `${u.deliverable} ${u.request}`;
    // "wait are you doing for both of them?" was read as an instruction, and 20 steps and 478K tokens went on doing both.
    if (ABOUT_THE_WORK.test(message)) {
        return { ...settled, kind: 'question', question: '', options: [] };
    }
    // Sign-in details the app already has: a quick look-up, checked by signing in, not a build. "give login credientials"
    // was called documents, graded hard for "login", given the documents guide and a 3 to 6 minute estimate, and its
    // answer was sent back twice for building nothing: 3 minutes and 169K tokens for two lines.
    if (asksForLogin(message)) {
        return { ...settled, kind: 'chore' };
    }
    if ((settled.kind === 'design' || settled.kind === 'build') && DOCUMENT_DELIVERABLE.test(made) && !WEB_SLIDES.test(`${message} ${made}`)) {
        return { ...settled, kind: 'documents' };
    }
    // Documents only when a document is named: anything else the model called that is a question or a change.
    if (settled.kind === 'documents' && !DOCUMENT_NAMED.test(`${message} ${made}`)) {
        return { ...settled, kind: ASKING.test(message) ? 'explain' : 'change' };
    }
    return settled;
}

/** A question put to the agent about what it is doing, not a request for anything new. */
const ABOUT_THE_WORK = /^\s*(?:(?:wait|hold\s+on|hey|hmm+|ok|okay|so)\b[\s,.:-]*)*(?:are|were|did|have|why|what|which|is)\b[^?\n]*\b(?:you|u|ur)\b[^?\n]*\?\s*$/i;

/** Words that name a document of some kind. */
const DOCUMENT_NAMED = /\b(?:pptx?|power\s*point|slides?|slide\s*deck|deck|presentation|pdf|docx?|word\s+(?:doc|document|file)|xlsx|csv|spreadsheets?|workbooks?|excel|report|infographic|poster|brochure|handout|resume|cv|invoice|certificate|letter)\b/i;
const ASKING = /^\s*(?:what|where|which|who|how|why|when|is|are|does|do|can|show|tell|give|list|explain)\b|\?\s*$/i;

/**
 * Asking for a sign-in the app already has ("give login credientials", "what's the admin password", "test account
 * details?"), not asking to build, change or fix one.
 */
export function asksForLogin(message: string): boolean {
    const t = message.toLowerCase();
    return (
        /\b(?:log[\s-]?in|sign[\s-]?in|admin|demo|test|user)\b/.test(t) &&
        /\b(?:cred\w*|passwords?|pass|accounts?|username|login details|details)\b/.test(t) &&
        /\b(?:give|gimme|share|send|tell|show|what|where|which|need|want|get|provide|pls|plz|please)\b|\?\s*$/.test(t) &&
        !/\b(?:add|build|implement|create|make|set ?up|integrate|change|reset|fix|remove|delete|hash|encrypt)\b/.test(t)
    );
}

const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];

/** Edits between two words, a swap of neighbours counting as one: "biuld" is one from "build". */
function editDistance(a: string, b: string): number {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) {
        d[0]![j] = j;
    }
    for (let i = 1; i <= a.length; i++) {
        for (let j = 1; j <= b.length; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
            }
        }
    }
    return d[a.length]![b.length]!;
}

/** The same word, another form of it ("deploy", "deploying"), or a slip of the keys ("biuld"). */
function sameWord(a: string, b: string): boolean {
    if (a === b) {
        return true;
    }
    const shorter = Math.min(a.length, b.length);
    if (shorter >= 3 && (a.startsWith(b) || b.startsWith(a))) {
        return true;
    }
    const allowed = shorter >= 5 ? 2 : shorter >= 3 ? 1 : 0;
    return allowed > 0 && editDistance(a, b) <= allowed;
}

/**
 * A short message whose understanding shares no word with it was made up from something else. "ji" was read as
 * "Open the folder at c:\…\zip-chore in the workspace", from the folder's path alone, and the agent ran `code .`.
 * Longer messages, and anything with a path or address in it, are left to the model.
 */
export function madeUp(message: string, u: Understanding): boolean {
    const said = wordsOf(message);
    if (said.length > 3 || (message.match(PATHS) ?? []).length > 0) {
        return false;
    }
    const read = wordsOf(`${u.request} ${u.deliverable} ${u.inputs.join(' ')}`);
    return !said.some((word) => read.some((other) => sameWord(word, other)));
}

/** Whether to ask instead of act: only an explicit question with low confidence. */
export function shouldAsk(u: Understanding): boolean {
    return !!u.question && (u.confidence < 0.45 || u.options.length >= 2);
}

/** The block the agent works from, ahead of the user's own words. */
export function understandingBlock(u: Understanding): string {
    const lines = [
        '<understood source="FreeAgentCoder">',
        'Before this task, the editor worked out from the conversation what the user wants. Work from this; the user\'s own words follow and win if they disagree.',
        `What the user wants now: ${u.request}`,
    ];
    if (u.deliverable) {lines.push(`They expect at the end: ${u.deliverable}`);}
    if (u.inputs.length) {lines.push(`What they gave you: ${u.inputs.join('; ')}`);}
    if (u.complaint) {lines.push(`They are unhappy with the previous reply${u.previousProblem ? `: ${u.previousProblem}` : ''}. Do not repeat it; do the work yourself instead of telling them to.`);}
    if (u.mustNot.length) {lines.push(`A misunderstanding would be: ${u.mustNot.join('; ')}.`);}
    lines.push('</understood>');
    return lines.join('\n');
}

/** Kinds whose work is planned and checked (the deep tier); the rest are answered quickly. */
export function tierFor(kind: TaskKind): 'fast' | 'deep' {
    return kind === 'question' || kind === 'product' || kind === 'explain' || kind === 'chore' ? 'fast' : 'deep';
}

/** The specialist method for a kind, when there is one. */
export function specialistFor(kind: TaskKind): string | undefined {
    switch (kind) {
        case 'fix':
        case 'design':
        case 'refactor':
        case 'data':
        case 'build':
        case 'explain':
            return kind;
        default:
            return undefined;
    }
}

/** Proven structures and design references help only when something new is being made. */
export function wantsReferences(kind: TaskKind): boolean {
    return kind === 'build' || kind === 'design' || kind === 'documents';
}

/** A local search for "likely relevant files" helps code work, not running, installing or answering. */
export function wantsFileSearch(kind: TaskKind): boolean {
    return kind === 'change' || kind === 'fix' || kind === 'refactor' || kind === 'design' || kind === 'correction' || kind === 'explain';
}

/** The conversation as plain exchanges, from what the chat panel shows: the user's own words and the agent's replies. */
export function exchangesFrom(messages: { type: string; turnId?: string; prompt?: string; content?: string; delta?: string; quiet?: boolean }[]): Exchange[] {
    const byTurn = new Map<string, Exchange>();
    for (const m of messages) {
        if (!m.turnId) {continue;}
        // A greeting answered here is not part of the work.
        if (m.type === 'turnStart' && typeof m.prompt === 'string' && !m.quiet) {
            byTurn.set(m.turnId, { user: m.prompt, agent: '' });
        } else if (m.type === 'assistant' && typeof m.content === 'string') {
            const e = byTurn.get(m.turnId);
            if (e && m.content.trim()) {e.agent = m.content.trim();}
        }
    }
    return [...byTurn.values()];
}
