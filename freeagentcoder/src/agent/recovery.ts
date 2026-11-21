import { isDailyLimit } from '../usage/forecast';

const TEMPORARY =
    /rate limit|rate-limited|cooling down|too many requests|timed out|timeout|network|fetch failed|ECONNRESET|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|socket hang up|server error|overloaded|unavailable|stream ended early|\b50[0-4]\b/i;
const OFFLINE = /fetch failed|ECONN|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|socket hang up|network/i;
const FINAL = /larger than any configured model|too small for this task|declined to continue|No model is configured/i;
const AUTH = /invalid api key|api key not valid|unauthori[sz]ed|authentication|\b401\b|\b403\b/i;

/** Whether an error means the conversation no longer fits any model, which summarizing it can fix. */
export function isContextTooLarge(message: string): boolean {
    return /larger than any configured model/i.test(message);
}

function failureReasons(message: string): string[] {
    return message.startsWith('Every model failed') ? message.split('\n').slice(1).filter((line) => line.trim()) : [message];
}

/** Whether a turn-ending error is temporary enough to wait out and resume automatically. */
export function recoveryFor(message: string, attempt: number): { delayMs: number; explanation: string; action: string } | undefined {
    if (attempt >= 2 || FINAL.test(message)) {
        return undefined;
    }
    // A daily limit won't come back in a minute or two, so waiting only delays the real message.
    const waitable = failureReasons(message).filter((line) => TEMPORARY.test(line) && !isDailyLimit(line));
    if (!waitable.length) {
        return undefined;
    }
    const delayMs = attempt === 0 ? 30_000 : 90_000;
    return {
        delayMs,
        explanation: waitable.every((line) => OFFLINE.test(line)) ? 'The connection to the AI providers dropped.' : 'Every model is busy or rate-limited right now.',
        action: `Waited ${delayMs / 1000}s and resumed the task`,
    };
}

/**
 * Continues a task sends itself after its token limit while it makes progress, before it waits for the user. Ten, not
 * three: stopped after three, a pet salon's app sat half built with the page broken, and the person tested it thinking
 * it was done (the owner, 22 Nov: "pausing at the crucial step… he assumes the product has been completed"). A part with
 * no progress still stops at once, so this only lets a task that is getting somewhere finish.
 */
export const MAX_BUDGET_RESUMES = 10;

/**
 * After a task paused at its token limit: go on by itself, or say why not. Asked once, a task should finish
 * without the user pressing Continue; but a part that changed no file and passed no check was going round in
 * circles (one loaded the same page 30 times), and more of it would not help.
 */
export function afterTokenLimit(part: { worked?: boolean; files: number }, resumedSoFar: number): { resume: true; why: string } | { resume: false; note: string } {
    const progress = !!part.worked || part.files > 0;
    if (progress && resumedSoFar < MAX_BUDGET_RESUMES) {
        return { resume: true, why: part.files ? `it changed ${part.files} file${part.files === 1 ? '' : 's'} in that part, so it is making progress` : 'it is making progress' };
    }
    return {
        resume: false,
        note: progress
            ? `Not finished yet. It went on by itself ${MAX_BUDGET_RESUMES} times and is still working, so it stopped to ask before using more: press Continue to finish it, or Wrap up for what works and what is left.`
            : 'Not finished yet. The last part changed no files and passed no check, so more of the same is unlikely to help: say what to look at, or press Continue to try once more.',
    };
}

/** Every model failed only for limits (a daily limit, a rate limit, a busy spell), which end by themselves. */
export function isLimitFailure(message: string): boolean {
    const reasons = failureReasons(message);
    return reasons.length > 0 && reasons.every((line) => isDailyLimit(line) || TEMPORARY.test(line));
}

/** A turn-ending error in plain language: what happened, what to do, and whether a key fixes it. */
export function explainError(message: string): { title: string; hint: string; action?: 'openKeys' } {
    const reasons = failureReasons(message);
    const all = (test: (line: string) => boolean) => reasons.length > 0 && reasons.every(test);
    if (/No model is configured/i.test(message)) {
        return { title: 'No API key is ready to use', hint: 'Add a free key in Settings → API Keys and we’re off. It takes about a minute, and no card is needed.', action: 'openKeys' };
    }
    if (/too small for this task/i.test(message)) {
        return {
            title: 'Sorry, the models free right now are too small for this task',
            hint: "Only models that take a few thousand tokens per request can answer at the moment: Groq's free tier, or the free trial while its larger models are busy. Add a free Gemini key in Settings → API Keys (it takes about 1M tokens per request), then press Continue.",
            action: 'openKeys',
        };
    }
    if (isContextTooLarge(message)) {
        return {
            title: 'Sorry, this conversation got too long for your models',
            hint: 'Start a new chat and pick up from there; nothing in your project is lost. A free Gemini key helps a lot here: it takes about 1M tokens at once.',
            action: 'openKeys',
        };
    }
    if (all((line) => isDailyLimit(line))) {
        return {
            title: "Sorry, today's free limits on your keys are used up",
            hint: 'They reset within a day. Want to keep going now? Add a key from a provider you haven’t used today and press Continue.',
            action: 'openKeys',
        };
    }
    if (all((line) => AUTH.test(line))) {
        return { title: 'Your keys were rejected by their providers', hint: 'They may have expired or been revoked. Test or replace them in Settings → API Keys and we’ll carry on.', action: 'openKeys' };
    }
    if (all((line) => OFFLINE.test(line))) {
        return { title: "Couldn't reach the AI providers", hint: 'Looks like the connection dropped. Check your internet, then send your message again. Nothing was lost.' };
    }
    if (all((line) => TEMPORARY.test(line))) {
        return {
            title: 'Every model is busy or rate-limited',
            hint: 'Sorry, I waited but none freed up. Try again in a few minutes, or add a key from another provider so one is always free.',
            action: 'openKeys',
        };
    }
    if (/Every model failed/i.test(message)) {
        return {
            title: 'None of your keys could complete this request',
            hint: "Sorry about that. Each key's status and last error are in Settings → Health, and a key from another provider usually fixes it.",
            action: 'openKeys',
        };
    }
    // The agent's own stops are deliberate: say what it stopped for, not "an unexpected error".
    if (/^Stopped\b/.test(message)) {
        const repeated = /^Stopped: the same error came back (\d+) times \((.+?)\)\./.exec(message);
        if (repeated) {
            return {
                title: `Stopped: the same mistake came back ${repeated[1]} times`,
                hint: `It was: ${repeated[2]}. More tries would not have helped, so the task stopped instead of going round in circles. Nothing is lost: say what to try, or press Continue for one more go.`,
            };
        }
        const failing = /^Stopped after (\d+) steps in a row where every tool call failed \(last: (.+)\)\./.exec(message);
        if (failing) {
            return {
                title: `Stopped after ${failing[1]} failed steps in a row`,
                hint: `The last one: ${failing[2]}. Nothing is lost: say what to do differently, or press Continue.`,
            };
        }
        const cut = message.search(/[.(]/);
        return { title: cut > 0 ? message.slice(0, cut).trim() : message, hint: cut > 0 ? message.slice(cut).replace(/^[.(\s]+/, '').trim() : 'Nothing is lost: send a message to carry on.' };
    }
    return { title: 'Sorry, the task stopped because of an unexpected error', hint: 'Send your message again and I’ll retry. If it keeps happening, Settings → Logs has the details.' };
}
