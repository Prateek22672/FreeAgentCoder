import { CATALOG } from './catalog';

/**
 * A server worth connecting, said in the chat at the moment it would have helped: the end of a task about what that
 * server sees (the app's screens for Playwright, the database for Supabase, issues for GitHub…), in a project it suits,
 * when it is not connected yet. Each server is suggested once, and no more than one tip a day, so it reads as help and
 * never as an advert. Connecting stays the person's click.
 */

const ABOUT: { id: string; words: RegExp }[] = [
    { id: 'github', words: /\b(?:issues?|pull requests?|prs?|github|commits?|review comments?)\b/i },
    { id: 'supabase', words: /\b(?:database|db|tables?|schema|supabase|sql|queries|query|rls|row level|migrations?)\b/i },
    { id: 'stripe', words: /\b(?:payments?|stripe|checkout|subscriptions?|billing)\b/i },
    { id: 'sentry', words: /\b(?:sentry|crash\w*|exceptions?|errors? in production|production errors?)\b/i },
    { id: 'vercel', words: /\b(?:deploy\w*|vercel|production|go live|live site)\b/i },
    { id: 'netlify', words: /\b(?:deploy\w*|netlify|production|go live|live site)\b/i },
    { id: 'cloudflare', words: /\b(?:deploy\w*|cloudflare|workers?|production)\b/i },
    { id: 'firebase', words: /\b(?:firebase|firestore|database|db|hosting)\b/i },
    { id: 'playwright', words: /\b(?:page|pages|site|website|app|screens?|buttons?|forms?|ui|log ?in|sign ?in|sign ?up|layout|click\w*|navigation|menu|modal|responsive|mobile)\b/i },
    { id: 'context7', words: /\b(?:docs?|documentation|latest version|upgrade|deprecated|how (?:do|to) (?:i )?use|api (?:of|for))\b/i },
];

const DAY = 24 * 60 * 60 * 1000;

export interface TipInput {
    /** What the person asked, and the understood request. */
    text: string;
    /** The task left a page to look at (a preview or a running site). */
    web: boolean;
    /** Servers that suit this project, with why (see suits.ts). */
    suits: Record<string, string>;
    /** Servers already connected, by name. */
    connected: ReadonlySet<string>;
    /** When each server was suggested before. */
    shown: Record<string, number>;
    now: number;
}

/** The one server to suggest now, with its words, or nothing. */
export function mcpTip(input: TipInput): { id: string; text: string } | undefined {
    if (Object.values(input.shown).some((at) => input.now - at < DAY)) {
        return undefined;
    }
    for (const { id, words } of ABOUT) {
        if (!input.suits[id] || input.connected.has(id) || input.shown[id]) {
            continue;
        }
        const fits = id === 'playwright' ? input.web || words.test(input.text) : words.test(input.text);
        const entry = CATALOG.find((e) => e.id === id);
        if (fits && entry) {
            // What connecting takes, as the server needs it: a token once, a sign-in in the browser, or nothing.
            const needs = entry.secret ? ' It asks for a token once, kept in VS Code’s secret storage.' : entry.note ? ` ${entry.note}` : ' Free; it starts only when a task uses it.';
            return { id, text: `Tip: connect ${entry.name} and ${entry.better}${needs}` };
        }
    }
    return undefined;
}
