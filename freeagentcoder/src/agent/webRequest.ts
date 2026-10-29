import type { Understanding } from './understand';

/**
 * Questions about a web page or site, not this project: "Read this page: https://foliofyx.in", then "who is the founder
 * of it?" and "pricing plans for this?". They were read as questions about the code: the agent got only file tools and
 * "answer from the code", searched the project and said it does not mention the site. Now the page is read first and
 * the answer comes from it, with the site's other pages a fetch away.
 */

/** Common endings of site names, so "foliofyx.in" counts and "styles.css" or "build.sh" does not. */
const ENDINGS = 'com|in|co|io|ai|app|dev|org|net|me|xyz|site|tech|us|uk|de|fr|info|biz|cloud|store|shop|page|link|live|pro|gg|tv|ly|so|es|nl|ca|au|jp|br|edu|gov';
const FULL = /\bhttps?:\/\/[^\s<>"'`)\]]+/gi;
const BARE = new RegExp(String.raw`(?<![\w@./-])((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:${ENDINGS})(?:\.[a-z]{2})?)(\/[^\s<>"'\`)\]]*)?(?![\w.-]*[a-z0-9])`, 'gi');
const LOCAL = /^(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|[^/]+\.local)$/i;
/** With a bare name, words that make it a site the user asks about, not a library ("socket.io is used here"). */
const ABOUT_A_SITE = /\b(?:site|website|web\s*page|page|link|url|domain|home\s*page|company|startup|business|service|pricing|price|plans?|founders?|founded|ceo|owner|team|about|reviews?|read|open|visit|check\s+out|look\s+at|scrape|extract|summari[sz]e|go\s+to)\b/i;
/** Kinds of work that may name a site but are about this project: change the footer link, build a site like it. */
const PROJECT_WORK = new Set(['build', 'change', 'fix', 'design', 'refactor', 'data', 'documents', 'run', 'setup', 'chore', 'correction']);

/** The web addresses a text names, full and as written ("foliofyx.in" becomes https://foliofyx.in/), local ones left out. */
export function webTargets(text: string): { full: string[]; bare: string[] } {
    const full: string[] = [];
    const bare: string[] = [];
    const add = (list: string[], raw: string) => {
        const address = raw.replace(/[.,;:!?]+$/, '');
        try {
            const url = new URL(address);
            if (!LOCAL.test(url.hostname) && !full.concat(bare).includes(url.href)) {
                list.push(url.href);
            }
        } catch {
            // Not an address.
        }
    };
    for (const m of text.matchAll(FULL)) {
        add(full, m[0]);
    }
    const rest = text.replace(FULL, ' ');
    for (const m of rest.matchAll(BARE)) {
        add(bare, `https://${m[1]}${m[2] ?? ''}`);
    }
    return { full, bare };
}

/**
 * The pages to read when the request is about a web page or site, at most two; none when it is about this project.
 * A full address in a question is enough; a bare site name needs words that make it a site ("pricing", "founder").
 */
export function webRequest(prompt: string, understood?: Pick<Understanding, 'kind' | 'request' | 'inputs'>): string[] {
    if (understood && PROJECT_WORK.has(understood.kind)) {
        return [];
    }
    const text = [prompt, understood?.request ?? '', ...(understood?.inputs ?? [])].join('\n');
    const { full, bare } = webTargets(text);
    const pages = full.length ? full : ABOUT_A_SITE.test(text) ? bare : [];
    return pages.slice(0, 2);
}

/** The turn's own instructions: an answer from the site, in plain words, not a coding report. */
export const WEB_SYSTEM = [
    'You are FreeAgentCoder, a friendly assistant inside VS Code. The user is asking about a web page or site, not about their project. The page is below, read just now.',
    'Answer from what the site says: lead with the answer in a sentence or two, then the details that make it useful (plans with their prices and limits, names, dates, what it does, links).',
    'When the answer is not on that page, fetch_url the site’s own pages that would have it (about, team, pricing or plans, docs, contact, blog), picked from the links on the page: at most four more.',
    'Quote names and figures exactly as the site has them, and say which page each came from. If the site does not say, say so plainly and suggest where it might be (its about page, LinkedIn, a press release). Never guess, and never answer from the project’s files.',
    'Match the user’s language and tone. No emoji unless the user uses them. No "Changes" or "Verification" sections: this is an answer, not a code report.',
].join(' ');

/** The pages as they go with the request. */
export function pagesBlock(pages: { url: string; text: string; rendered?: boolean; error?: string }[]): string {
    return pages
        .map((page) =>
            page.error
                ? `## ${page.url}\nCould not be read: ${page.error}`
                : `## ${page.url}${page.rendered ? ' (read in a browser: its scripts draw the page)' : ''}\n<page url="${page.url}">\n${page.text}\n</page>`,
        )
        .join('\n\n');
}
