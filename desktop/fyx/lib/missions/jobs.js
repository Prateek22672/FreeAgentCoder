'use strict';

/**
 * The job hunt (12 Dec 2026, the owner: "if he wants to apply to jobs, the agent asks relevant questions, confirms his
 * interests, opens the right links and applies, and shows how many were found, applied and failed").
 *
 * Only what is safe to automate is automated (research of 12 Dec 2026, design/AGENTIC-PLAN.md):
 *  - Jobs come from companies' own public job boards (Greenhouse, Lever, Ashby): open JSON, no login, no scraping.
 *  - Their application forms need no account, so Fyx can fill them in its own window and send them only with a yes.
 *  - LinkedIn, Indeed, Naukri, Glassdoor, Internshala, Wellfound and the like forbid bots and AI agents in their terms:
 *    Fyx only opens their search for the person, who applies there themself.
 * Nothing here asks a model anything: the job posts are never read by one, so a post's hidden "mention the word X"
 * trap has nothing to talk to.
 */

/** Company job boards that answered with India or remote jobs on 12 Dec 2026 (probed one by one, two rounds). */
const BOARDS = {
    greenhouse: ['airbnb', 'cloudflare', 'coinbase', 'databricks', 'datadog', 'druva', 'elastic', 'figma', 'fivetran', 'gitlab', 'glance', 'grafanalabs', 'groww', 'hackerrank', 'inmobi', 'intercom', 'mongodb', 'observeai', 'okta', 'razorpaysoftwareprivatelimited', 'rubrik', 'samsara', 'slice', 'stripe', 'toast', 'twilio', 'vercel', 'yugabyte', 'zinier', 'zscaler'],
    lever: ['cred', 'fampay', 'meesho', 'mindtickle', 'paytm', 'zeta'],
    ashby: ['atlan', 'elevenlabs', 'harvey', 'notion', 'openai', 'posthog', 'sarvam', 'sentry', 'supabase', 'temporal', 'writer', 'zapier'],
};

const NAMES = {
    grafanalabs: 'Grafana Labs', mongodb: 'MongoDB', gitlab: 'GitLab', posthog: 'PostHog', inmobi: 'InMobi', cred: 'CRED',
    fampay: 'FamPay', mindtickle: 'Mindtickle', databricks: 'Databricks', cloudflare: 'Cloudflare', coinbase: 'Coinbase',
    razorpaysoftwareprivatelimited: 'Razorpay', observeai: 'Observe.AI', openai: 'OpenAI', elevenlabs: 'ElevenLabs',
    sarvam: 'Sarvam AI', hackerrank: 'HackerRank',
};
const companyName = (token) => NAMES[token] || token.replace(/^./, (c) => c.toUpperCase());
/** "Rubrik Job Board" is Rubrik. */
const cleanCompany = (name, token) => String(name || '').replace(/\s+(job board|careers|jobs|hiring)\s*$/i, '').trim() || companyName(token);

const boardUrl = (kind, token) => ({
    greenhouse: `https://boards-api.greenhouse.io/v1/boards/${token}/jobs`,
    lever: `https://api.lever.co/v0/postings/${token}?mode=json`,
    ashby: `https://api.ashbyhq.com/posting-api/job-board/${token}`,
}[kind]);

const isHttps = (u) => /^https:\/\/[^\s"'<>]+$/i.test(String(u || ''));

/** One board's answer as plain job cards. Anything that is not a well-formed https link is dropped. */
function normalize(kind, token, body) {
    const company = companyName(token);
    const out = [];
    if (kind === 'greenhouse') {
        for (const j of (body && body.jobs) || []) {
            const url = `https://job-boards.greenhouse.io/${token}/jobs/${j.id}`;
            out.push({ src: kind, board: token, company: NAMES[token] || cleanCompany(j.company_name, token), id: String(j.id), title: String(j.title || '').trim(), place: (j.location && j.location.name) || '', view: isHttps(j.absolute_url) ? j.absolute_url : url, apply: url, at: Date.parse(j.updated_at || j.first_published || '') || 0 });
        }
    } else if (kind === 'lever') {
        for (const j of Array.isArray(body) ? body : []) {
            const c = j.categories || {};
            const places = [c.location, ...(c.allLocations || [])].filter(Boolean);
            const apply = isHttps(j.applyUrl) ? j.applyUrl : isHttps(j.hostedUrl) ? `${j.hostedUrl}/apply` : '';
            out.push({ src: kind, board: token, company, id: String(j.id), title: j.text, place: [...new Set(places)].join(' / '), remote: j.workplaceType === 'remote', country: j.country || '', view: j.hostedUrl, apply, at: j.createdAt || 0, kind: c.commitment || '' });
        }
    } else if (kind === 'ashby') {
        for (const j of (body && body.jobs) || []) {
            if (j.isListed === false) {
                continue;
            }
            const places = [j.location, ...((j.secondaryLocations || []).map((s) => s.location))].filter(Boolean);
            const apply = isHttps(j.applyUrl) ? j.applyUrl : isHttps(j.jobUrl) ? `${j.jobUrl}/application` : '';
            const country = (j.address && j.address.postalAddress && j.address.postalAddress.addressCountry) || '';
            out.push({ src: kind, board: token, company, id: String(j.id), title: j.title, place: [...new Set(places)].join(' / '), remote: !!j.isRemote || j.workplaceType === 'Remote', country, view: j.jobUrl, apply, at: Date.parse(j.publishedAt || '') || 0, kind: j.employmentType || '' });
        }
    }
    return out.filter((j) => j.title && isHttps(j.apply));
}

/**
 * Every board, a few at a time, each with its own time limit: a slow or broken board is counted, never waited on.
 * @param {(url: string) => Promise<any>} getJson
 */
async function findJobs(getJson, opts = {}) {
    const boards = opts.boards || BOARDS;
    const list = Object.entries(boards).flatMap(([kind, tokens]) => tokens.map((token) => ({ kind, token })));
    const jobs = [];
    const failed = [];
    let at = 0;
    const one = async () => {
        while (at < list.length) {
            const b = list[at++];
            try {
                jobs.push(...normalize(b.kind, b.token, await getJson(boardUrl(b.kind, b.token))));
            } catch {
                failed.push(b.token);
            }
            if (opts.onBoard) {
                opts.onBoard(at, list.length);
            }
        }
    };
    await Promise.all(Array.from({ length: Math.min(opts.together || 6, list.length) }, one));
    return { jobs, boards: list.length, failed };
}

// ---- what the person wants ---------------------------------------------------------------------------------------

const norm = (s) => ` ${String(s || '').toLowerCase().replace(/front[\s-]+end/g, 'frontend').replace(/back[\s-]+end/g, 'backend').replace(/full[\s-]+stack/g, 'fullstack').replace(/[^a-z0-9+#.]+/g, ' ').trim()} `;
const list = (s) => String(s || '').split(/[,;\n/|]+/).map((x) => x.trim()).filter(Boolean);
const GENERIC = new Set(['developer', 'engineer', 'dev', 'sde', 'programmer', 'role', 'job', 'jobs', 'position', 'the', 'a', 'an', 'and', 'of', 'in', 'for']);
const ROLE_WORD = / (developer|engineer|engineering|sde|programmer|swe) /;
/** Words job boards use for the same work: a frontend job is often titled "Software Engineer (UI)". */
const TESTING = ['qa', 'test', 'testing', 'tester', 'sdet', 'quality'];
const ALSO = { frontend: ['frontend', 'ui', 'web', 'react'], react: ['react', 'frontend', 'ui'], fullstack: ['fullstack', 'full'], backend: ['backend', 'server', 'api'], ml: ['ml', 'machine', 'ai'], qa: TESTING, testing: TESTING, tester: TESTING, test: TESTING, sdet: TESTING, devops: ['devops', 'sre', 'reliability', 'infrastructure', 'platform'] };
const hasWord = (title, w) => (ALSO[w] || [w]).some((x) => title.includes(` ${x} `));
/**
 * Languages and frameworks: job titles rarely name them ("Software Engineer, Backend" is often a Java job), so a role made
 * only of these ("Java developer") fits any software role, and one that names the language comes first (audit 12, 12 Dec:
 * "Java developer, Hyderabad" and "Python developer, internship" found nothing among 8,605 live jobs).
 */
const TECH = new Set(['java', 'python', 'go', 'golang', 'node', 'nodejs', 'node.js', 'javascript', 'js', 'typescript', 'ts', 'c++', 'c#', '.net', 'dotnet', 'ruby', 'rails', 'kotlin', 'rust', 'scala', 'php', 'django', 'flask', 'spring', 'angular', 'vue', 'android', 'ios', 'swift', 'flutter', 'mern', 'mean', 'sql']);
/** Titles that say "engineer" but are selling, showing or supporting, not building (audit 12: "SDE" picked a Solutions Engineer). */
const NOT_BUILDING = / (sales|solutions?|customer|account|support|success|presales|demo|marketing|recruiter|recruiting|partner|field|consultant|consulting|implementation|evangelist|advocate) /;
/** A title that writes software, for a role said as a language or as plain "developer"/"SDE" (not SRE, security, ML or data). */
const WRITES_SOFTWARE = / (software|developer|development|sde|swe|backend|frontend|fullstack|full stack|programmer|application|applications|web|mobile|android|ios|api|product engineer|member of technical staff|mts) /;
/** A two-word role must be said as such: "product manager" is not "Product Marketing Manager". */
const asPhrase = (title, words) => {
    const t = title.trim().split(' ');
    return t.some((_, i) => words.every((w, k) => (ALSO[w] || [w]).includes(t[i + k])));
};

const CITY = [
    ['bengaluru', 'bangalore'], ['gurugram', 'gurgaon'], ['mumbai', 'bombay'], ['chennai', 'madras'], ['delhi', 'new delhi', 'ncr'],
    ['hyderabad'], ['pune'], ['noida'], ['kolkata', 'calcutta'], ['ahmedabad'], ['kochi', 'cochin'], ['jaipur'], ['chandigarh'], ['indore'], ['coimbatore'],
];
const cityWords = (place) => {
    const p = norm(place).trim();
    const hit = CITY.find((names) => names.includes(p));
    return hit || [p];
};
const ABROAD = / (us|usa|united states|canada|uk|united kingdom|england|london|europe|emea|germany|berlin|france|paris|brazil|mexico|latam|americas|north america|australia|japan|tokyo|singapore|ireland|dublin|netherlands|amsterdam|spain|poland|israel|new york|san francisco|seattle|toronto) /;

/** The intake answers as the brief the hunt follows. */
function briefOf(a = {}) {
    const cap = [5, 10, 20].includes(Number(a.cap)) ? Number(a.cap) : 10;
    return {
        roles: list(a.roles).slice(0, 5),
        places: list(a.places).slice(0, 6),
        remote: a.remote !== false,
        level: ['intern', 'entry', 'mid', 'senior', 'any'].includes(a.level) ? a.level : 'any',
        skills: list(a.skills).slice(0, 10),
        cap,
        submit: a.submit === 'auto' ? 'auto' : 'ask',
        assist: (Array.isArray(a.assist) ? a.assist : []).filter((s) => ASSIST[s]),
        resume: a.resume || '',
    };
}

/** The brief in one plain sentence, for the confirm screen and the monitor. */
function briefLine(b) {
    const roles = b.roles.length ? b.roles.join(' or ') : 'any role';
    const where = `${b.places.join(', ') || 'anywhere in India'}${b.remote ? ' or remote' : ''}`;
    const level = { intern: 'internships', entry: 'entry level', mid: 'mid level', senior: 'senior', any: '' }[b.level];
    return `${roles}${level ? `, ${level}` : ''}, in ${where}. Up to ${b.cap}, ${b.submit === 'auto' ? 'sent on their own' : 'each one sent only after your OK'}.`;
}

/** How well a job fits the brief; 0 means it does not. */
function scoreJob(b, job, now = Date.now()) {
    // "Sr.Staff Engineer" reads as "sr staff engineer".
    const title = norm(job.title).replace(/\./g, ' ').replace(/\s+/g, ' ');
    let fit = 0;
    if (!b.roles.length) {
        fit = ROLE_WORD.test(title) ? 1 : 0;
    }
    // "Software Development Intern" builds too, though it says neither developer nor engineer.
    const building = (ROLE_WORD.test(title) || / software (development|developer|engineering) /.test(title)) && !NOT_BUILDING.test(title);
    for (const role of b.roles) {
        const r = norm(role);
        const need = r.trim().split(' ').filter((w) => w && !GENERIC.has(w));
        const tech = need.filter((w) => TECH.has(w));
        const rest = need.filter((w) => !TECH.has(w));
        if (!rest.length) {
            // "Java developer", "SDE", "developer": a role that writes software; naming the language counts more.
            const named = tech.some((w) => hasWord(title, w));
            if (building && (named || WRITES_SOFTWARE.test(title))) {
                fit = Math.max(fit, named ? 10 : tech.length ? 5 : 4);
            }
            continue;
        }
        // "Frontend developer" needs "frontend" (or its other words) in the title; "Data analyst" needs those two together.
        const hasAll = rest.every((w) => hasWord(title, w)) && (rest.length < 2 || asPhrase(title, rest));
        // Words said for a building role ("frontend developer") do not fit a selling one ("Frontend Solutions Engineer").
        const saysBuild = / (developer|engineer|dev|sde|programmer) /.test(r);
        if (hasAll && (!saysBuild || building)) {
            fit = Math.max(fit, 10 + tech.filter((w) => hasWord(title, w)).length);
        }
    }
    if (!fit) {
        return 0;
    }
    const senior = / (senior|sr|staff|principal|lead|manager|director|head|architect|vp|iii|iv) /.test(title);
    const intern = / (intern|internship|trainee|apprentice) /.test(title);
    if (b.level === 'intern' && !intern) {
        return 0;
    }
    if (b.level !== 'intern' && b.level !== 'any' && intern) {
        return 0;
    }
    if ((b.level === 'entry' || b.level === 'mid') && senior) {
        return 0;
    }
    if (b.level === 'senior' && !senior) {
        return 0;
    }
    // "Bangalore" alone is in India too (Rubrik's posts say only the city).
    const inCity = CITY.some((names) => names.some((w) => norm(job.place).includes(` ${w} `)));
    const place = norm(`${job.place} ${job.country === 'IN' || inCity ? 'india' : ''}`);
    const remote = job.remote || / (remote|anywhere|worldwide) /.test(place);
    // "Remote, APAC" may include India; "Remote (Japan, Singapore)" names where it is, and India is not one of them.
    const abroad = (ABROAD.test(place) || ABROAD.test(title)) && !/ india /.test(place);
    let where = 0;
    for (const p of b.places) {
        if (cityWords(p).some((w) => place.includes(` ${w} `))) {
            where = Math.max(where, 4);
        }
    }
    if (!where && / india /.test(place) && (!b.places.length || b.places.some((p) => / india /.test(norm(p))))) {
        where = 2;
    }
    // A bare "Remote" from a company abroad usually means remote in its own country: only remote that names India,
    // Asia or the whole world counts.
    if (!where && remote && b.remote && !abroad && / (india|apac|asia|anywhere|worldwide|global) /.test(place)) {
        where = 1;
    }
    if (!where) {
        return 0;
    }
    const skills = b.skills.filter((s) => title.includes(norm(s))).length;
    const fresh = job.at && now - job.at < 14 * 86_400_000 ? 2 : 0;
    return fit + where + skills + fresh;
}

const jobKey = (j) => `${j.src}:${j.board}:${j.id}`;

/** The matches, best first; at most two from one company, none already applied to. */
function pickJobs(b, jobs, done = new Set(), now = Date.now()) {
    const seen = new Set();
    const scored = [];
    for (const j of jobs) {
        const key = jobKey(j);
        // The same opening posted twice (one id per city or per team) is one job.
        const same = `${j.board}|${norm(j.title)}|${norm(j.place)}`;
        if (seen.has(key) || seen.has(same)) {
            continue;
        }
        seen.add(key);
        seen.add(same);
        const score = scoreJob(b, j, now);
        if (score > 0) {
            scored.push({ ...j, key, score, already: done.has(key) });
        }
    }
    scored.sort((x, y) => y.score - x.score || y.at - x.at);
    const per = new Map();
    const picked = [];
    for (const j of scored) {
        if (j.already) {
            continue;
        }
        const n = per.get(j.board) || 0;
        if (n >= 2) {
            continue;
        }
        per.set(j.board, n + 1);
        picked.push(j);
        if (picked.length >= b.cap) {
            break;
        }
    }
    return { matched: scored.length, already: scored.filter((j) => j.already).length, picked };
}

// ---- sites Fyx only opens ---------------------------------------------------------------------------------------

const slug = (s) => norm(s).trim().replace(/\s+/g, '-');
const q = encodeURIComponent;
const ASSIST = {
    linkedin: { name: 'LinkedIn', url: (role, place, b) => `https://www.linkedin.com/jobs/search/?keywords=${q(role)}&location=${q(place || 'India')}${{ intern: '&f_E=1', entry: '&f_E=2', mid: '&f_E=3%2C4', senior: '&f_E=4' }[b.level] || ''}` },
    naukri: { name: 'Naukri', url: (role, place) => `https://www.naukri.com/${slug(role)}-jobs${place ? `-in-${slug(place)}` : ''}` },
    indeed: { name: 'Indeed', url: (role, place) => `https://in.indeed.com/jobs?q=${q(role)}&l=${q(place || 'India')}` },
    internshala: { name: 'Internshala', url: (role, _p, b) => `https://internshala.com/${b.level === 'intern' ? 'internships' : 'jobs'}/${slug(role)}-${b.level === 'intern' ? 'internship' : 'jobs'}` },
};

/** The searches the person runs themself on sites that ban bots: one link a site, for the first role and place. */
function assistLinks(b) {
    const role = b.roles[0] || 'software developer';
    const place = b.places[0] || '';
    return b.assist.map((id) => ({ id, name: ASSIST[id].name, url: ASSIST[id].url(role, place, b) }));
}

// ---- reading the application page -----------------------------------------------------------------------------------

const DONE = /thank(s| you) for (applying|your (application|interest|submission))|application (has been |was )?(submitted|received|sent|complete)|we('ve| have) received your application|successfully (submitted|applied)|your application (is|has been) (in|complete|submitted)|application submitted/i;
const CLOSED = /no longer (accepting|available|open|active)|position (has been |is )?(filled|closed)|job (is )?(closed|expired|not found)|this (job|posting|position) (is )?(closed|unavailable)|page (you.re looking for )?(was )?not found/i;
const LOGIN = /(sign|log) ?in to (apply|continue)|create an account to apply|please (sign|log) ?in/i;
const CODE = /(enter|type) the (security |verification )?code|code (we|that was) (just )?sent|check your (email|inbox) for a (code|link)/i;
const HUMAN = /verify (that )?you are (a )?human|i.?m not a robot|complete the (captcha|security check)|are you a robot/i;

/**
 * What the page is now, from its words and a few facts read off it (no model): sent, closed, a person's step, or ''.
 * @param {{ text: string, captcha?: boolean, password?: boolean, fields?: number }} p
 */
function pageState(p) {
    const text = String(p.text || '').slice(0, 20_000);
    if (p.captcha || HUMAN.test(text)) {
        return 'captcha';
    }
    if (CODE.test(text)) {
        return 'code';
    }
    if (DONE.test(text) && !(p.fields > 3)) {
        return 'sent';
    }
    if (p.password || (LOGIN.test(text) && !(p.fields > 3))) {
        return 'login';
    }
    if (CLOSED.test(text) && !(p.fields > 2)) {
        return 'closed';
    }
    return '';
}

/**
 * Questions only the person answers, whatever Fyx has saved: legal ticks, an employer's AI policy, the voluntary
 * equal-opportunity questions, and essays about why this company. Fyx never fills these; a required one stops the job.
 */
const ONLY_YOU = /\b(i )?(agree|consent|acknowledge|certify|attest)|terms|privacy (policy|notice)|arbitration|ai (policy|usage|use)|use of ai|artificial intelligence|gender|race|ethnic|hispanic|latino|veteran|disabilit|sexual orientation|transgender|pronoun|caste|religion|criminal|convicted|background check|why (do you want|are you interested|would you like|us|this|join)|cover letter|what interests you|tell us (about|why)|anything else/i;

/** A "years of experience" question with ranges as its choices ("0-1", "2-4 years", "5+", "Less than 1"). */
const YEARS_ASKED = /(years?|yrs)\b.*experience|experience.*\b(years?|yrs)\b/i;

/** The choice the person's years fall in, or nothing when no choice clearly fits. The first fitting range wins. */
function yearsChoice(options, years) {
    const n = Number((String(years ?? '').match(/\d+(\.\d+)?/) || [])[0]);
    if (!Array.isArray(options) || String(years ?? '').trim() === '' || !Number.isFinite(n)) {
        return undefined;
    }
    for (const o of options) {
        const t = String(o.text || o.value || '').toLowerCase().replace(/(\d)\s*(?:–|—|-|to)\s*(\d)/g, '$1-$2').trim();
        let m;
        if ((m = t.match(/(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)/))) {
            if (n >= +m[1] && n <= +m[2]) {
                return o;
            }
        } else if ((m = t.match(/\bup ?to\s*(\d+(?:\.\d+)?)/))) {
            if (n <= +m[1]) {
                return o;
            }
        } else if ((m = t.match(/(?:less than|under|below|fewer than|<)\s*(\d+(?:\.\d+)?)/))) {
            if (n < +m[1]) {
                return o;
            }
        } else if ((m = t.match(/(\d+(?:\.\d+)?)\s*\+|(?:more than|over|above)\s*(\d+(?:\.\d+)?)/))) {
            const x = +(m[1] || m[2]);
            if (m[1] ? n >= x : n > x) {
                return o;
            }
        } else if ((m = t.match(/^(\d+(?:\.\d+)?)\s*(years?|yrs?)?$/))) {
            if (n === +m[1]) {
                return o;
            }
        } else if (n === 0 && /^(fresher|no experience|none)$/.test(t)) {
            return o;
        }
    }
    return undefined;
}

/**
 * "Apply to jobs for me" starts a hunt; a reminder, a to-do, or opening a site that mentions applying does not (12 Dec audit,
 * finding 6: "remind me to apply for the TCS job tomorrow at 7pm" opened the hunt and set no reminder).
 */
function wantsJobHunt(line) {
    const s = String(line || '').trim();
    if (/\bremind(er)?\b|\bto-?dos?\b|\badd (a |an )?(task|note)\b|^\s*(note|schedule|open|go to|launch|start)\b(?! (a |my |the )?job (hunt|search))|\b(how|status|update|progress)\b.*\bjob|\bjob\b.*\b(going|status|progress|update)\b/i.test(s)) {
        return false;
    }
    return /\b(apply|applying)\b.*\b(jobs|internships|roles|openings|positions)\b|\b(apply|applying) (to|for) (a |some |few |more )?(jobs?|internships?)( for me)?\b|\bjob (hunt|search)\b|\bfind (me )?(a |some )?(new )?(job|internship)s?\b|\b(look|search|hunt)(ing)? for (a |some )?(new )?(jobs?|internships?)\b|\bhelp me (get|find|apply)\b.*\b(job|internship)s?\b/i.test(s);
}

module.exports = { BOARDS, boardUrl, normalize, findJobs, briefOf, briefLine, scoreJob, pickJobs, jobKey, assistLinks, ASSIST, pageState, ONLY_YOU, companyName, YEARS_ASKED, yearsChoice, wantsJobHunt };
