/**
 * Facts on a real person's site that nobody gave. A model told "real facts
 * only" still wrote "TechCorp Solutions, 2022 — 2024", "StartupXYZ", "15+
 * client projects" and "Bengaluru, India" into the portfolio of someone who
 * had given only their name. A rule it can ignore is not enough, so after the
 * build the editor reads what was written and sends the agent back once with
 * the details that appear nowhere in what the user said or attached.
 */

/** A request for a site about a real person: their portfolio, CV or personal page. */
export function isPersonalSite(prompt: string): boolean {
    return /\b(?:portfolio|resume|résumé|\bcv\b|personal\s+(?:site|website|page|brand)|about\s+me|my\s+name\s+is|i\s+am\s+a)\b/i.test(prompt);
}

/** What the editor added to a request (understood, brief, references), so only the user's own words remain. */
export function usersWords(agentPrompt: string): string {
    return agentPrompt.replace(/<(understood|task-brief|reference|lessons|project-context)\b[^>]*source="FreeAgentCoder"[^>]*>[\s\S]*?<\/\1>/gi, ' ');
}

/** Files whose text is the site's content; the kit and stylesheets hold none. */
function readable(path: string): boolean {
    return /\.(?:html?|tsx|jsx|vue|svelte|astro|md|mdx|json|ts|js)$/i.test(path) && !/(?:^|\/)(?:kit\/|js\/kit\.js$|node_modules\/|dist\/)/.test(path) && !/\.(?:d\.ts|config\.\w+)$/.test(path);
}

/**
 * The words a person would read, one element per line: text from neighbouring
 * elements never runs together ("Raju Sansey" then "TechCorp Solutions" must
 * not read as one organisation that starts with the person's own name).
 */
function visibleText(source: string): string {
    return source
        .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '\n')
        .replace(/<!--[\s\S]*?-->/g, '\n')
        .replace(/<[^>]+>/g, '\n')
        .replace(/&mdash;|&ndash;/g, '—')
        .replace(/&amp;/g, '&')
        .replace(/&rsquo;|&#39;/g, "'")
        .replace(/[ \t]+/g, ' ');
}

const YEAR_RANGE = /\b((?:19|20)\d{2})\s*(?:[—–-]|to)\s*((?:19|20)\d{2}|present|now|today)\b/gi;
const COUNTED = /\b(\d{1,4})\+?\s+(?:[a-z-]+\s+){0,2}(?:years?|yrs|projects?|clients?|companies|apps?|products?|websites?|sites|countries|users|customers|students|awards|teams|brands|startups)\b/gi;
const ORGANISATION =
    /\b(?:[A-Z][\w&.-]*[ \t]+){0,3}(?:Solutions|Technologies|Technology|Labs|Inc\.?|Corp\.?|Corporation|LLC|Ltd\.?|Limited|Systems|Consulting|Software|Ventures|Partners|Analytics|Digital|Media|Group)\b|\b(?:StartupXYZ|TechCorp|Acme(?:\s+[A-Z]\w+)?|Company\s+[A-Z]\b|Globex|Initech|Contoso|Fabrikam)\b/g;
// One or two words, then ", Country": "Bengaluru, India", "New York, USA"; never on into the next label.
const PLACE = /\b(?:Based in|Based|Located in|Living in|Lives in|From)\s*[:—-]?\s*([A-Z][a-zà-ÿ]+(?: [A-Z][a-zà-ÿ]+)?(?:,\s*[A-Z][a-zà-ÿ]+)?)/g;
const PHONE = /(?:\+\d{1,3}[\s-]?)?\(?\d{3,5}\)?[\s-]?\d{3,4}[\s-]?\d{3,4}\b/g;
const EMAIL = /\b[\w.+-]+@(?![\w-]*example\.(?:com|org|net)\b)[\w-]+\.[\w.-]+\b/g;

const has = (said: string, part: string) => said.toLowerCase().includes(part.toLowerCase().trim());

/**
 * The details in `files` (path to text) that appear nowhere in `said`, at
 * most `limit`: year ranges, counted claims ("15+ client projects"),
 * organisation names, places, phone numbers and email addresses.
 */
export function inventedFacts(files: [path: string, text: string][], said: string, limit = 8): string[] {
    const found = new Set<string>();
    const add = (fact: string) => {
        if (found.size < limit) {found.add(fact.replace(/\s+/g, ' ').trim());}
    };
    for (const [path, source] of files) {
        if (!readable(path)) {continue;}
        const text = visibleText(source);
        for (const m of text.matchAll(YEAR_RANGE)) {if (!has(said, m[1]!) || (/^\d/.test(m[2]!) && !has(said, m[2]!))) {add(m[0]);}}
        for (const m of text.matchAll(COUNTED)) {if (!has(said, m[1]!)) {add(m[0]);}}
        for (const m of text.matchAll(ORGANISATION)) {if (!has(said, m[0].split(/\s+/)[0]!)) {add(m[0]);}}
        for (const m of text.matchAll(PLACE)) {if (!has(said, m[1]!.split(/[ ,]+/)[0]!)) {add(m[1]!);}}
        for (const m of text.matchAll(PHONE)) {if (m[0].replace(/\D/g, '').length >= 9 && !has(said.replace(/\D/g, ''), m[0].replace(/\D/g, ''))) {add(m[0]);}}
        for (const m of text.matchAll(EMAIL)) {if (!has(said, m[0])) {add(m[0]);}}
    }
    return [...found];
}

/** The message that sends the agent back, or undefined when nothing looks made up. */
export function factFeedback(facts: string[]): string | undefined {
    if (!facts.length) {
        return undefined;
    }
    return [
        "Not done yet: this is a real person's site, and these details appear nowhere in what the user said or attached, so they look made up:",
        ...facts.map((fact) => `- "${fact}"`),
        'Remove each one, or put a clearly marked placeholder the owner fills in its place ([Company], [20XX – 20XX], [Your city], [your@email]). A section with nothing real in it is left out. Do not invent replacements. If one of them came from the user\'s own files, keep it and say where it came from.',
    ].join('\n');
}
