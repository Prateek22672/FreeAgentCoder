/**
 * Facts on a real person's site that nobody gave. A model told "real facts
 * only" still wrote "TechCorp Solutions, 2022 — 2024", "StartupXYZ", "15+
 * client projects" and "Bengaluru, India" into the portfolio of someone who
 * had given only their name. A rule it can ignore is not enough, so after the
 * build the editor reads what was written and sends the agent back once with
 * the details that appear nowhere in what the user said or attached.
 */

import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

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

/** Attributes and component props whose values are read on the page: `<Hero name="Alex Chen" title="…" />`. */
const CONTENT_PROPS = /\b(?:name|title|subtitle|heading|description|text|label|caption|quote|author|company|role|tagline|bio|alt|ctaText|location)=(?:"([^"\n]{2,160})"|'([^'\n]{2,160})'|\{\s*["'`]([^"'`\n]{2,160})["'`]\s*\})/g;

/**
 * The words a person would read, one element per line: text from neighbouring
 * elements never runs together ("Raju Sansey" then "TechCorp Solutions" must
 * not read as one organisation that starts with the person's own name). A
 * tag's readable props stay, each on its own line.
 */
function visibleText(source: string): string {
    return source
        .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '\n')
        .replace(/<!--[\s\S]*?-->/g, '\n')
        .replace(/<[^>]+>/g, (tag) => `\n${[...tag.matchAll(CONTENT_PROPS)].map((m) => m[1] ?? m[2] ?? m[3]).join('\n')}\n`)
        .replace(/&mdash;|&ndash;/g, '—')
        .replace(/&amp;/g, '&')
        .replace(/&rsquo;|&#39;/g, "'")
        .replace(/[ \t]+/g, ' ');
}

/**
 * Text without its marked placeholders: "[Years, e.g., 2022 — Present]" and "[your@email.com]" are what the guard itself
 * asks for, and reading them as claims failed a site for following it. A bracket holding a quote is a list in code
 * (['Stripe', 'Google']) and stays.
 */
export function withoutPlaceholders(text: string): string {
    return text.replace(/\[(?:[^\]\n"`']|(?<=\w)'(?=\w))*\]/g, ' ');
}

const YEAR_RANGE = /\b((?:19|20)\d{2})\s*(?:[—–-]|to)\s*((?:19|20)\d{2}|present|now|today)\b/gi;
// "Baking since 2009", "Est. 1998", "designing since 2015": a history nobody gave.
const SINCE = /\b(?:since|est\.?|established(?:\s+in)?|founded(?:\s+in)?|started\s+in)\s+((?:19|20)\d{2})\b/gi;
// "15+ client projects", "5k+ weekly downloads", "60+ accessible components".
const COUNTED =
    /\b(\d{1,4}(?:\.\d+)?)[kKmM]?\+?\s+(?:[a-z-]+\s+){0,2}(?:years?|yrs|projects?|clients?|companies|apps?|applications?|products?|websites?|sites|countries|cities|users|customers|students|awards|teams|brands|startups|components|downloads|installs|stars|followers|subscribers|contributors|repositories|repos|commits|deployments|transactions|members|developers|engineers|partners|events|talks|articles|posts|views|visitors|reviews|certifications|hackathons)\b/gi;
// "Reduces deployment time by 78%", "40% faster", "99.9% uptime".
const PERCENT =
    /\b(?:by|of|to|over|up\s+to|than)\s+(\d{1,3}(?:\.\d+)?)%|\b(\d{1,3}(?:\.\d+)?)%\s+(?:faster|slower|more|less|fewer|increase|decrease|reduction|growth|improvement|uptime|satisfaction|accuracy|conversion|retention|of\s+(?:users|clients|customers))/gi;
// "$2M+ in monthly transactions", "₹10 lakh".
const MONEY = /(?:[$€£₹]\s?(\d[\d,.]*)\s?(?:[kKmMbB]\b|million|billion|lakh|crore)?\+?)/g;
// The names models put on a portfolio when nobody gave one: "Alex Chen, Senior Frontend Engineer".
const STOCK_NAME =
    /\b(Alex|Alexander|Jordan|Sarah|John|Jane|Emily|Michael|David|Chris|Taylor|Morgan|Sam|Maya|Priya|Arjun|Rahul|Aarav|Ethan|Olivia|Emma|Liam|Noah|Ava|Mia|Lucas)\s+(?:Chen|Doe|Smith|Johnson|Rivera|Morgan|Carter|Kim|Lee|Patel|Sharma|Williams|Brown|Miller|Davis|Wilson|Anderson|Taylor|Thompson|Martinez|Garcia|Nguyen|Mehta|Verma|Kapoor|Wright|Parker|Bennett|Hayes|Reed)\b/g;
const ROLE = /\b(?:Senior|Lead|Principal|Staff|Junior|Chief)\s+(?:[A-Z][a-z]+(?:[ -][A-Z][a-z]+)?\s+)?(?:Engineer|Developer|Designer|Manager|Architect|Consultant|Officer)\b/g;
// The site's own data naming where someone worked or studied: `company: 'Stripe'`, `school: "IIT Delhi"`. Real
// employers are the worst thing to invent, and they carry no "Inc." or "Labs" to find them by.
const KEYED = /\b(?:company|employer|organi[sz]ation|client|workplace|university|school|college|institute|degree|role|position|jobTitle)\s*:\s*(['"`])([^'"`\n]{2,60})\1/g;
/** `role: 'listitem'` or `role: 'admin'` in code is an ARIA or app role, not a job. */
const ARIA_OR_APP_ROLE =
    /^(?:button|list|listitem|navigation|dialog|menu|menuitem|link|img|presentation|none|region|banner|main|contentinfo|alert|status|tab|tablist|tabpanel|heading|group|article|complementary|search|form|checkbox|switch|textbox|user|assistant|system|tool|admin|owner|member|viewer|editor|guest)$/i;
const ORGANISATION =
    /\b(?:[A-Z][\w&.-]*[ \t]+){1,3}(?:Solutions|Technologies|Technology|Labs|Inc\.?|Corp\.?|Corporation|LLC|Ltd\.?|Limited|Systems|Consulting|Software|Ventures|Partners|Analytics|Digital|Media|Group)\b|\b(?:StartupXYZ|TechCorp|Acme(?:\s+[A-Z]\w+)?|Company\s+[A-Z]\b|Globex|Initech|Contoso|Fabrikam)\b/g;
// One or two words, then ", Country": "Bengaluru, India", "New York, USA"; never on into the next label.
const PLACE = /\b(?:Based in|Based|Located in|Living in|Lives in|From)\s*[:—-]?\s*([A-Z][a-zà-ÿ]+(?: [A-Z][a-zà-ÿ]+)?(?:,\s*[A-Z][a-zà-ÿ]+)?)/g;
// Groups of two to five digits, so Indian mobiles ("+91 98200 12345") count too; nine digits or more, checked below.
const PHONE = /(?:\+\d{1,3}[\s-]?)?\(?\d{2,5}\)?(?:[\s-]?\d{2,5}){1,3}\b/g;
const EMAIL = /\b[\w.+-]+@(?![\w-]*example\.(?:com|org|net)\b)[\w-]+\.[\w.-]+\b/g;

const has = (said: string, part: string) => said.toLowerCase().includes(part.toLowerCase().trim());
/** A number the user gave as a number: "5" inside "html5" or "2025" is not "5 projects". */
const hasNumber = (said: string, value: string) => new RegExp(`(?<![\\d.])${value.replace(/[.,]/g, '[.,]?')}(?![\\d])`).test(said.replace(/,(?=\d{3})/g, ''));

/**
 * The details in `files` (path to text) that appear nowhere in `said`, at
 * most `limit`: year ranges, counted claims ("15+ client projects", "5k+
 * downloads"), percentages and money, stock names and job titles nobody gave,
 * organisation names, places, phone numbers and email addresses. One claim is
 * reported once, by the first pattern that finds it ("$2M+ in monthly
 * transactions" is money, not also a count).
 */
export function inventedFacts(files: [path: string, text: string][], said: string, limit = 12): string[] {
    const found = new Set<string>();
    for (const [path, source] of files) {
        if (!readable(path)) {continue;}
        const text = withoutPlaceholders(visibleText(source));
        const taken: [number, number][] = [];
        const add = (m: RegExpMatchArray, fact = m[0]) => {
            const start = m.index ?? 0;
            const end = start + m[0].length;
            if (found.size >= limit || taken.some(([a, b]) => start < b && end > a)) {return;}
            taken.push([start, end]);
            found.add(fact.replace(/\s+/g, ' ').trim());
        };
        for (const m of text.matchAll(YEAR_RANGE)) {if (!has(said, m[1]!) || (/^\d/.test(m[2]!) && !has(said, m[2]!))) {add(m);}}
        for (const m of text.matchAll(SINCE)) {if (!has(said, m[1]!)) {add(m);}}
        for (const m of text.matchAll(MONEY)) {if (!hasNumber(said, m[1]!)) {add(m);}}
        for (const m of text.matchAll(PERCENT)) {if (!hasNumber(said, m[1] ?? m[2]!)) {add(m);}}
        for (const m of text.matchAll(COUNTED)) {if (!hasNumber(said, m[1]!)) {add(m);}}
        for (const m of text.matchAll(KEYED)) {if (!/^\[.*\]$|^your\b/i.test(m[2]!.trim()) && !ARIA_OR_APP_ROLE.test(m[2]!.trim()) && !has(said, m[2]!.trim().split(/\s+/)[0]!)) {add(m, m[2]!);}}
        for (const m of text.matchAll(STOCK_NAME)) {if (!has(said, m[1]!)) {add(m);}}
        for (const m of text.matchAll(ROLE)) {if (!has(said, m[0].split(/\s+/).at(-1)!)) {add(m);}}
        for (const m of text.matchAll(ORGANISATION)) {if (!has(said, m[0].split(/\s+/)[0]!)) {add(m);}}
        for (const m of text.matchAll(PLACE)) {if (!has(said, m[1]!.split(/[ ,]+/)[0]!)) {add(m, m[1]!);}}
        for (const m of text.matchAll(PHONE)) {if (m[0].replace(/\D/g, '').length >= 9 && !has(said.replace(/\D/g, ''), m[0].replace(/\D/g, ''))) {add(m);}}
        for (const m of text.matchAll(EMAIL)) {if (!has(said, m[0])) {add(m);}}
    }
    return [...found];
}

/** Where a site keeps its words outside the markup: src/data/projects.ts, content/profile.json. */
// A config.js the screens read their words from counts too (15 Dec: the shop desk's refund ways, "Cash" and "UPI", are
// in src/desk/config.js and shown in a select; vite.config.js and the like are not matched, the name must be config alone).
const CONTENT_DATA = /(?:^|\/)(?:data|content|constants)\/[^/]+\.(?:ts|js|json)$|(?:^|\/)(?:data|content|profile|projects|experience|resume|portfolio|site|config)\.(?:ts|js|json)$/i;

const SKIPPED_DIRS = new Set(['node_modules', 'dist', 'build', 'out', '.git', '.next', '.nuxt', '.svelte-kit', '.vite', '.freeagentcoder', 'coverage', '.turbo', '.vercel']);

/**
 * The site's own files on disk, as [path from the root, text]: what a visitor
 * reads, wherever it was written. A portfolio built over several turns ("continue")
 * had its made-up projects written in the first one, which the check never saw.
 */
export async function siteSources(root: string, maxFiles = 60, maxBytes = 600_000): Promise<[string, string][]> {
    const out: [string, string][] = [];
    let bytes = 0;
    const walk = async (dir: string, rel: string, depth: number): Promise<void> => {
        if (depth > 6 || out.length >= maxFiles || bytes >= maxBytes) {return;}
        const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
        for (const entry of entries) {
            if (out.length >= maxFiles || bytes >= maxBytes) {return;}
            const path = rel ? `${rel}/${entry.name}` : entry.name;
            if (entry.isDirectory()) {
                if (!SKIPPED_DIRS.has(entry.name) && !entry.name.startsWith('.')) {await walk(join(dir, entry.name), path, depth + 1);}
            } else if (entry.isFile() && (/\.(?:html?|tsx|jsx|vue|svelte|astro|mdx?)$/i.test(entry.name) || CONTENT_DATA.test(path)) && readable(path)) {
                const text = await readFile(join(dir, entry.name), 'utf8').catch(() => '');
                if (text.length < 120_000) {
                    out.push([path, text]);
                    bytes += text.length;
                }
            }
        }
    };
    await walk(root, '', 0);
    return out;
}

/** The message that sends the agent back, or undefined when nothing looks made up. */
export function factFeedback(facts: string[]): string | undefined {
    if (!facts.length) {
        return undefined;
    }
    return [
        "Not done yet: this is a real person's site, and these details appear nowhere in what the user said or attached, so they look made up:",
        ...facts.map((fact) => `- "${fact}"`),
        'They are examples: do the same for every detail like them anywhere in the site (each employer, school, year, number, project claim and quote nobody gave), not only these.',
        'Replace each one with a clearly marked placeholder the owner fills in ([Your name], [Your role], [Company], [20XX – 20XX], [Your city], [Project name], [your@email]), in the same place. A placeholder is only for what the person did not say: everything they did say (their name, role, city, what they do) stays on the site in their words, never replaced by "[Your role]". Keep every section, card and its design exactly as it is: change only the words. Do not invent replacements. If one of them came from the user\'s own files, keep it and say where it came from.',
    ].join('\n');
}
