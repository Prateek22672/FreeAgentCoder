/**
 * Short messages answered on this computer, at once: greetings, thanks, "how are you", "who are you". A model took
 * 18 to 25 seconds to say hello back, and "ji" (a greeting, or "yes", in Hindi) was read by the interpreter as "Open
 * the folder" and run as a task. These need no model; the reply knows the project and a task left paused.
 *
 * A yes or no to a question the agent just asked is not small talk: "yes" after "Want me to add sign-out too?" is
 * the request to add it, and goes to the agent as one.
 */

import { CONTINUE_PROMPT } from '../lab/release/job';

export interface QuickContext {
    /** The open folder's name. */
    project?: string;
    /** The agent's last reply in this chat, when it was the last turn: a question it ends with is pending. */
    lastReply?: string;
    /** What the last task here was asked to do, when it paused or stopped before finishing. */
    paused?: string;
    /** When that task will pick itself up again ("10:13 PM"), if it will. */
    resumeAt?: string;
    /** This chat has turns already. */
    hasHistory: boolean;
}

/** Answered here, or a request for the agent made from a yes or no. */
export type Quick = { reply: string } | { request: string };

const EDGES = /^[\s\p{P}\p{S}\p{Extended_Pictographic}‍️]+|[\s\p{P}\p{S}\p{Extended_Pictographic}‍️]+$/gu;
const ONLY_SYMBOLS = /^[\s\p{P}\p{S}\p{Extended_Pictographic}‍️]+$/u;

/** Words said to whoever is greeted: "hi there", "hey bro", "hello again". */
const TO_WHOM = String.raw`(?:\s+(?:there|man|bro|buddy|dude|mate|ji|sir|again|all|everyone|guys|team|freeagentcoder|fac|agent))*`;
const whole = (words: string) => new RegExp(`^(?:${words})${TO_WHOM}$`);

const GREETING = whole(
    String.raw`hi+|hey+|heya|hiya|hello+|helo|hlo+|hlw|hii+|yo|sup|wassup|hola|namaste|namaskar|gm|good\s+(?:morning|afternoon|evening|day)`,
);
const HOW = whole(String.raw`how\s+(?:are|r)\s+(?:you|u)(?:\s+doing)?(?:\s+today)?|how(?:'s|\s+is)\s+it\s+going|hows\s+it\s+going|what'?s\s+up|whats\s+up|kaise\s+ho|kaisa\s+hai|kya\s+haal(?:\s+hai)?`);
const THANKS = whole(
    String.raw`thanks?(?:\s+(?:a\s+lot|so\s+much|again))?|thank\s+(?:you|u)(?:\s+so\s+much|\s+very\s+much)?|thx|ty|tysm|much\s+appreciated|appreciate\s+it|dhanyava+d|shukriya`,
);
const BYE = whole(String.raw`bye+|good\s*bye|see\s+(?:you|ya)(?:\s+later)?|cya|good\s+night|gn|ttyl|catch\s+you\s+later`);
const WHO = whole(String.raw`who\s+are\s+(?:you|u)|what\s+are\s+you|what\s+is\s+freeagentcoder|what\s+(?:all\s+)?can\s+(?:you|u)\s+do|what\s+do\s+you\s+do|help`);
const YES = new RegExp(
    String.raw`^(?:y|yes|yeah|yea|yep|yup|ya|sure|sure\s+thing|of\s+course|ok|okay|ok\s+sure|k|kk|go|go\s+ahead|go\s+for\s+it|do\s+it|please|please\s+do|sounds\s+good|alright|absolutely|definitely|haan|han|haa|ha|ji|ji\s+haan|theek\s+hai|thik\s+hai|kar\s+do|karo)(?:\s+(?:please|ji|thanks|sure|do\s+it|go\s+ahead))*$`,
);
const NO = /^(?:n|no|nope|nah|no\s+thanks|no\s+thank\s+you|not\s+now|not\s+yet|later|maybe\s+later|skip|skip\s+it|leave\s+it|don'?t|no\s+need|nahi|nahin|na|mat\s+karo|rehne\s+do)$/;
const ACK = /^(?:cool|nice|great|awesome|perfect|good|got\s+it|gotcha|noted|fine|wow|lol|haha+|hehe+|ohh*(?:\s+ok(?:ay)?)?|ok\s+cool|nice\s+one|great\s+job|good\s+job|well\s+done|amazing|super|excellent|love\s+it|wonderful)$/;
const PONDER = /^(?:h+m+|u+m+|uh+|erm*)$/;

/** "Want me to add sign-out too?" at the end of a reply: the offer, as "add sign-out too". */
const OFFER = /(?:want\s+me\s+to|do\s+you\s+want\s+me\s+to|would\s+you\s+like\s+me\s+to|should\s+i|shall\s+i)\s+([^?\n]{3,200})\?$/i;

function lastSentence(reply: string): string {
    const text = reply.replace(/[*_`]+/g, '').trim();
    const parts = text.split(/(?<=[.!?])\s+|\n+/).filter((part) => part.trim());
    return (parts.at(-1) ?? '').trim();
}

/** The offer the reply ends with, if it ends with one. */
export function offerIn(reply: string): string | undefined {
    return OFFER.exec(lastSentence(reply))?.[1]?.trim();
}

/** The question the reply ends with, if it ends with one. */
function questionIn(reply: string): string | undefined {
    const last = lastSentence(reply);
    return last.endsWith('?') ? last : undefined;
}

function short(text: string, max = 60): string {
    const clean = text.replace(/\s+/g, ' ').trim();
    return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

/** The greeting said back, in the user's own word. */
function hello(text: string): string {
    const first = text.split(/\s+/)[0] ?? '';
    if (/^good$/.test(first)) {
        const when = text.split(/\s+/)[1] ?? '';
        return `Good ${when}`;
    }
    if (first === 'gm') {
        return 'Good morning';
    }
    if (/^hey/.test(first)) {
        return 'Hey';
    }
    if (/^(?:hello|helo|hlo|hlw)/.test(first)) {
        return 'Hello';
    }
    if (/^namas/.test(first)) {
        return 'Namaste';
    }
    if (first === 'hola') {
        return 'Hola';
    }
    return 'Hi';
}

function greet(text: string, context: QuickContext): string {
    const word = hello(text);
    if (context.paused && context.resumeAt) {
        return `${word}! I'll pick up "${short(context.paused)}" again on my own at ${context.resumeAt}, once a key is free. Want me to try now instead?`;
    }
    if (context.paused) {
        return `${word}! The last task here, "${short(context.paused)}", stopped before it finished. Want me to pick it up?`;
    }
    if (context.hasHistory) {
        return `${word} again! What's next?`;
    }
    const where = context.project ? ` in ${context.project}` : '';
    return `${word}! What should we work on${where}? I can build something new, fix a bug, explain how the code works, or run it for you.`;
}

/**
 * The reply to a short message, made here, or the request a yes or no stands for; undefined for anything else,
 * which goes on to the agent as usual.
 */
export function quickReply(message: string, context: QuickContext): Quick | undefined {
    const raw = message.trim();
    if (!raw || raw.length > 80 || raw.includes('\n')) {
        return undefined;
    }
    const text = raw.toLowerCase().replace(EDGES, '').replace(/\s+/g, ' ');
    // A yes or no is an answer when something is waiting for one: a paused task, an offer, a question.
    const yes = YES.test(text);
    const no = NO.test(text);
    if (yes && context.paused) {
        return { request: CONTINUE_PROMPT };
    }
    const offer = context.lastReply ? offerIn(context.lastReply) : undefined;
    if (offer && yes) {
        return { request: `Yes, please go ahead: ${offer}.` };
    }
    if (offer && no) {
        return { reply: "No problem, I'll leave that. Anything else?" };
    }
    const question = context.lastReply ? questionIn(context.lastReply) : undefined;
    if (question && (yes || no)) {
        return { request: `${raw} (my answer to your question: "${question}")` };
    }

    if (GREETING.test(text) || (text === 'ji' && !context.hasHistory)) {
        return { reply: greet(text, context) };
    }
    if (HOW.test(text)) {
        return { reply: "Doing well, thanks for asking! What are we working on today?" };
    }
    if (THANKS.test(text)) {
        return { reply: context.hasHistory ? "You're welcome! Anything else?" : "You're welcome! What should we work on?" };
    }
    if (BYE.test(text)) {
        return { reply: 'See you! This chat is saved, so we can pick up right where we left off.' };
    }
    if (WHO.test(text)) {
        return {
            reply: "I'm FreeAgentCoder, a coding agent right here in VS Code. Describe an app or a site and I'll build it; I also fix bugs, explain code, and run your project and check it in a browser, all on free AI models. What should we start with?",
        };
    }
    if (PONDER.test(text)) {
        return { reply: "Take your time. Tell me what you'd like to do when you're ready." };
    }
    if (yes || no || ACK.test(text)) {
        if (context.paused) {
            return { reply: 'Okay. The last task is paused; say continue when you want me to pick it up.' };
        }
        return { reply: context.hasHistory ? 'Sounds good. Anything else?' : 'What should we work on?' };
    }
    if (ONLY_SYMBOLS.test(raw)) {
        return { reply: `Anything I can help with? I can build, fix, explain or run something${context.project ? ` in ${context.project}` : ''}.` };
    }
    return undefined;
}

/** For a short first message the interpreter tied to nothing it said: ask instead of guessing. */
export function unclearReply(message: string, project?: string): string {
    return `I'm not sure what you mean by "${short(message.trim(), 40)}". What would you like me to do? For example: build something new, fix a bug, or explain how ${project ?? 'this project'} works.`;
}
