import { bestMatches, FONT_LIBRARY, fontsFor, landingKind, LOOKS, pickDirection, pickRecipe, readAsk } from '@agentic/core';
import { landingPlan } from '@agentic/core/node';
import { BUILT_IN_DESIGNS, DOMAIN_BLUEPRINTS } from './domains';
import { asksForSomethingNew } from './intent';
import { asAskedNow, frontEndOnly } from './ruledOut';
import type { RemoteReference } from './remoteConfig';

/**
 * Know-how the agent looks up instead of rediscovering: how strong solutions
 * to a kind of project are put together (blueprints), and how to work when the
 * request is a requirements document (the spec method). Studied from reference
 * solutions and kept short, because every step of the task resends them.
 */

export interface Blueprint {
    id: string;
    name: string;
    /** Matched against the request and any attached document. */
    match: RegExp;
    points: string[];
}

const ASPNET_MVC: Blueprint = {
    id: 'aspnet-mvc',
    name: 'ASP.NET Core MVC business app (CRM, ERP, inventory, HR)',
    match: /\b(?:asp\.?net|\.net\s*(?:core|\d)|razor|entity\s*framework|ef\s*core|c#|csharp)\b/i,
    points: [
        'Folders: Controllers/ (MVC) and Controllers/Api/, Models/ (entities, enums with the workflow rules), Data/ (DbContext, seed), Services/ (business rules), Validation/ (custom attributes), ViewModels/ (form models and API DTOs, never entities), Views/ with Shared/_Layout, _Pager and _Alerts.',
        'SQLite by default so it runs with no install; switching to SQL Server is one line. Seed roles and one demo login per role, and list them in the README.',
        'Program.cs: ASP.NET Core Identity with the password policy and lockout (e.g. 5 tries, 15 minutes); HttpOnly, SameSite cookies; a fallback authorization policy so every page needs login unless marked [AllowAnonymous]; a rate limiter on the login API.',
        'Audit once, centrally: override SaveChangesAsync, read ChangeTracker entries that were Added, Modified or Deleted, and add audit rows with user, action, entity, record id, old and new values, time and IP. The audit screen is read-only.',
        'Row-level access once, centrally: an IQueryable extension (e.g. ForUser) that limits a sales user to their own records, used by every list, details, edit, report and API query, so another user\'s id returns 404.',
        '[ValidateAntiForgeryToken] on every POST. Validation twice: data annotations plus custom attributes (NotPastDate, GreaterThan) for the client, and the same rules again in a service on the server. Unique indexes plus a duplicate check; the API answers 409.',
        'Status changes as an explicit table of allowed transitions; conversions (lead to customer and opportunity) inside one transaction with an audit row.',
        'API controllers with [ApiController], DTOs, and the right codes (200, 201, 400, 401, 403, 404, 409); Swagger in development. Dashboard numbers from the same scoped queries; Chart.js draws data passed from the server.',
        'Done means dotnet build with no warnings, the app starts, and every acceptance step has been walked.',
    ],
};

const API_BACKEND: Blueprint = {
    id: 'api-backend',
    name: 'Backend with users, roles and records (Node or Python)',
    match: /\b(?:role[-\s]?based|rbac|roles?\s+(?:and|&)\s+permissions?|audit\s*(?:log|trail)|crm|erp|inventory|admin\s+panel|multi[-\s]?tenant)\b/i,
    points: [
        'Layers: routes or controllers (HTTP only), services (business rules), a data layer (ORM models and migrations), schemas for input and output (zod or pydantic), and one error handler that returns a consistent JSON error.',
        'Cross-cutting rules written once: an auth middleware, a role and ownership check used by every query, and audit records written by an ORM hook, not by each route.',
        'Passwords with argon2 or bcrypt, lockout after repeated failures, rate-limited login, secrets from environment variables, and no hashes or tokens in any response or log.',
        'Seed data and one demo account per role; README with run steps and the demo logins.',
    ],
};

export const BLUEPRINTS: Blueprint[] = [ASPNET_MVC, API_BACKEND, ...DOMAIN_BLUEPRINTS];

/** The blueprints that fit, best first; at most two, to keep every step cheap. */
export function blueprintsFor(text: string): Blueprint[] {
    const fits = BLUEPRINTS.filter((b) => b.match.test(text));
    // "The home page lists posts newest first" is a page of a blog, not a product's landing page: a Next.js blog took the
    // SaaS layout (a hero, Subscribe, tiles saying "Read Hampi →") for its post list (17 Dec). "Home page" alone counts
    // only when nothing else says what the site is.
    const named = /\b(?:landing\s*page|marketing\s+(?:site|page)|saas|startup|product\s+(?:site|page)|waitlist|launch\s+page|playground)\b/i.test(text);
    const isSomething = fits.some((b) => SITE_KINDS.includes(b.id));
    return fits.filter((b) => b.id !== 'saas-landing' || named || !isSomething).slice(0, 2);
}

/** Blueprints that say what a site or app is, so a bare "home page" beside one is that site's first page. */
const SITE_KINDS = ['dashboard', 'ecommerce', 'portfolio', 'blog-docs', 'realtime-chat', 'mobile-expo', 'browser-game', 'ml-app', 'booking', 'browser-extension', 'cli-tool', 'chat-bot'];

const SPEC_WORDS = /\b(?:requirements?|acceptance|mandatory|must|shall|functional|specification|assignment|evaluation\s+criteria|module|checklist|validation\s+rules?)\b/gi;

/** A request that is, or comes with, a requirements document. */
export function isSpec(prompt: string, documentText = ''): boolean {
    const text = `${prompt}\n${documentText}`;
    const hits = text.match(SPEC_WORDS)?.length ?? 0;
    return (documentText.length > 1_500 && hits >= 4) || (prompt.length > 600 && hits >= 6);
}

export const SPEC_METHOD = [
    'This request is a requirements document. Work like an engineer delivering against a spec:',
    '1. Before any code, write REQUIREMENTS.md: every numbered requirement, business rule and acceptance step from the document as a checklist row (id, requirement, where it will be done), marking the mandatory ones.',
    '2. Use the stack the document names. Do not swap it for another.',
    '3. Follow the document\'s own implementation order. Build the cross-cutting parts once, centrally (authentication, authorization, validation, audit, error handling), before the features that rely on them.',
    '4. Seed realistic demo data and one login per role.',
    '5. When it is built, walk the acceptance scenario step by step with real commands (build, run, call the API, tests) and tick each REQUIREMENTS.md row with its evidence. Fix every row that fails.',
    '6. Finish with EXPLAIN.md: the request flow, a requirement → file → how table, and a demo script. Say plainly anything not done.',
].join('\n');

const DESIGN_REQUEST = /\b(?:website|web\s*site|web\s*page|landing|home\s*page|portfolio|dashboard|ui|ux|design|redesign|frontend|front-end|interface|theme|layout|look|styl(?:e|es|ing)|beautiful|modern|premium)\b/i;
/** Something new that people will look at: a design reference sets its level of craft. */
const NEW_UI = /\b(?:build|create|make|develop|generate|design)\b[\s\S]{0,60}?\b(?:app|application|site|page|game|store|shop|blog|playground|portfolio)\b/i;
const MOBILE = /\b(?:mobile|android|ios|iphone|react\s*native|expo|flutter|phone\s+app)\b/i;

/** Work on how something looks, or a new thing with a screen. */
export function wantsDesign(text: string): boolean {
    return DESIGN_REQUEST.test(text) || NEW_UI.test(text);
}

const DASHBOARD = /\b(?:dashboard|admin\s*(?:panel|portal)?|analytics|back\s*office|crm|internal\s+tool|console|monitoring)\b/i;

/** Words about how a thing is built or styled in general, which say nothing about what it is for. */
const STACK_WORDS = new Set(
    'react native expo nativewind tailwind tailwindcss css html js javascript typescript ts vite next next.js nextjs nuxt vue svelte angular gsap framer motion three.js shadcn firebase supabase node express mongodb ui ux mobile web dark light mode theme design system interface modern responsive frontend front-end component components best'.split(
        ' ',
    ),
);

/** A design's name or tag without its stack and style words: "Dark Industrial Smart Parking Interface System" is about smart parking. */
function subjectWords(text: string): string {
    return text
        .split(/\s+/)
        .filter((word) => !STACK_WORDS.has(word.toLowerCase().replace(/[^a-z0-9.+-]/g, '')))
        .join(' ');
}

export interface Design {
    name: string;
    points: string[];
    /** A complete direction from the design library (followed whole), not a reference to learn from. */
    fits?: string;
    /** The library direction's id. */
    id?: string;
    /** The page recipe it was chosen for (portfolio, saas…). */
    recipe?: string;
}

/**
 * The design for a request. A downloaded design made for the same topic comes
 * first (the admin's library, updated without a release). A dashboard or a
 * native mobile app gets the built-in style made for it. Everything else, every
 * website and web app, gets a complete direction from the design library,
 * distilled from finished professional sites, chosen by what the request is
 * and how it should feel, and varied by the request among the ones that fit
 * about equally, so two people asking for "a portfolio" get different sites.
 * Before, the fallback was a five-line style, and sites came out generic.
 */
function designFor(text: string, library: RemoteReference[]): Design[] {
    // A design is chosen by what the site is about, not by its stack: "a portfolio website in react and tailwind
    // with best ui" shared "react", "tailwind" and "ui" with a smart-parking phone app and got its vehicle tiles.
    const fits = library.filter((r) => MOBILE.test(text) || !r.tags.some((tag) => MOBILE.test(tag)));
    const remote = bestMatches(fits, text, (r) => ({ name: subjectWords(r.name), tags: r.tags.map(subjectWords).filter(Boolean) }), 1, REFERENCE_MATCH);
    if (remote.length) {
        return remote;
    }
    const special = BUILT_IN_DESIGNS.filter((r) => (MOBILE.test(text) ? r.id === 'native-mobile' : DASHBOARD.test(text) && r.id === 'data-dense'));
    if (special.length) {
        return special;
    }
    const ask = readAsk(text);
    const recipe = pickRecipe(ask);
    const direction = pickDirection(ask, recipe, text);
    const points = direction.spec.split('\n');
    // The direction's own fonts or one of its alternatives, the same for this request every time. A portfolio keeps
    // the own ones (the designed starter is measured for them), and so does a brief that names its fonts.
    const fonts = recipe.id === 'portfolio' || namesItsFonts(text) ? undefined : fontsFor(direction.id, text);
    if (fonts && points[0]?.startsWith('Fonts:')) {
        points[0] = fonts;
    }
    return [{ name: direction.name, points, fits: direction.fits, id: direction.id, recipe: recipe.id }];
}

/** The brief chooses its own type: a family from the library named where fonts are discussed. */
export function namesItsFonts(text: string): boolean {
    return /\b(?:fonts?|typefaces?|typography)\b/i.test(text) && FONT_LIBRARY.some((family) => new RegExp(`\\b${family.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(text));
}

/**
 * What every website build is held to, whatever its direction. Each rule is a
 * way real builds went wrong: the same navy, indigo and purple-glow page for
 * everyone, and "3 years experience, 12 projects delivered" made up for a
 * real person.
 */
export const HOUSE_RULES = [
    'Not the generic AI look: no navy or near-black page with an indigo or violet button and a purple glow unless the direction says so, no centred hero with a pill badge above it, no row of three stat cards, no gradient text, no icons in coloured circles, no emoji as icons, no big rounded corners on every box (small radii on the grid, large ones only on a few objects, hairlines instead of boxes).',
    'One idea per section, taken from its content, not the same card grid with a fade-up repeated: experience as a route or a timeline you follow, skills as a keyboard or a specimen sheet, contact as one giant link, work as panels that each show the project. Motion has a reason (a headline rising line by line, a scene that moves with the scroll), never only a fade on every element.',
    'Real facts only: every number, year, employer, client, project and quote comes from the user or the project. With few facts, use fewer, richer sections, and mark what the owner should add ("Add a project here") instead of inventing it.',
    "Type and space make it premium: the direction's display face set large with tight tracking, generous space between sections, an asymmetric layout, and real content or crafted visual panels in place of photos. Check it at 390px and 1440px.",
    'Start a new site with create_project (kind static for a plain site, kind react for one with app state): it brings the kit the direction names (Lines, Reveal, Stagger, Marquee, the nav and its phone menu…), as data-k attributes in a plain site and as src/kit components in React. Never hand-write the reveal, nav or menu scripts the kit already has: they cost many steps and break.',
];

/** Asked for a plain page: no React starter then. */
const PLAIN_PAGE = /\b(?:plain|vanilla|static)\s+(?:html|site|website|page)|\bhtml(?:,|\s+and)\s+css\b|\bno\s+(?:framework|react|build)\b/i;
/** Asked for another framework, where the React starter does not belong. */
const OTHER_STACK = /\b(?:next(?:\.js|js)?|vue|nuxt|svelte|angular|astro|flutter|wordpress|django|laravel)\b/i;

/**
 * A portfolio starts from the designed starter, in the look of the direction chosen for it: the model then fills
 * the words instead of hand-writing a page, its nav and its menu (which a real run broke in six ways).
 */
function portfolioStart(text: string, design: Design | undefined): string | undefined {
    if (design?.recipe !== 'portfolio' || !design.id || !LOOKS[design.id] || PLAIN_PAGE.test(text) || OTHER_STACK.test(text) || !asksForSomethingNew(text)) {
        return undefined;
    }
    return `Start this portfolio with one call: create_project with kind "react", starter "portfolio" and direction "${design.id}". It writes a finished site in this direction (nav and phone menu, hero, work, about, experience, contact), built from the kit and checked in a browser. Then put the person's own details into src/data/site.ts in one write_file, keep the layout, and leave placeholders for what they did not give.`;
}

/**
 * Whether create_project will write this business's page in one of the reference designs (referenceThemes.ts). The task
 * is then given no other look to follow: a direction's palette and fonts beside the page's own made the model restyle it.
 */
export function wearsReferenceDesign(prompt: string, documentText = ''): boolean {
    const text = asAskedNow(`${prompt}\n${documentText}`);
    return asksForSomethingNew(text) && !OWN_COLOURS.test(prompt) && !namesItsFonts(prompt) && !OTHER_STACK.test(text) && !!landingPlan('', text, undefined, undefined, prompt)?.theme;
}

export interface Matched {
    blueprints: { name: string; points: string[] }[];
    designs: Design[];
}

/**
 * How closely a downloaded reference must fit: a whole tag found (2) and two of its words, or four of its words. At 3,
 * a travel-packing app's brief got an ASP.NET CRM blueprint from "Core User Workflow" and "based on added items"
 * ("asp.net core", "role based access control", "lead workflow"), and a recruiting site's terracotta design from
 * "sidebar", "dashboard" and "accents".
 */
const REFERENCE_MATCH = 4;

/** Stacks other than the JavaScript ones FreeAgentCoder starts projects in: a reference built on one fits only a request that names it. */
const OTHER_STACKS: [RegExp, RegExp][] = [
    [/\basp\.?net\b|\.net\b|\bc#|\bblazor\b|\bentity framework\b/i, /\basp\.?net\b|\.net\b|\bc#|\bcsharp\b|\bblazor\b|\bdotnet\b/i],
    [/\bdjango\b|\bflask\b|\bfastapi\b/i, /\bdjango\b|\bflask\b|\bfastapi\b|\bpython\b/i],
    [/\blaravel\b|\bphp\b|\bwordpress\b/i, /\blaravel\b|\bphp\b|\bwordpress\b/i],
    [/\brails\b|\bruby\b/i, /\brails\b|\bruby\b/i],
    [/\bspring\b|\bjava\b|\bkotlin\b/i, /\bspring\b|\bjava\b(?!script)|\bkotlin\b/i],
    [/\bgolang\b|\bgo\s+(?:api|server|backend)\b/i, /\bgolang\b|\bgo\b/i],
    [/\bflutter\b|\bdart\b/i, /\bflutter\b|\bdart\b/i],
];

export function stackFits(text: string, reference: { name: string; tags: string[] }): boolean {
    const about = `${reference.name} ${reference.tags.join(' ')}`;
    return OTHER_STACKS.every(([inReference, inRequest]) => !inReference.test(about) || inRequest.test(text));
}

/** The brief gives its own colours ("Colors: deep navy blue…", "#0f2a44"): they win over any direction's palette. */
const OWN_COLOURS = /\b(?:colou?rs?|palette|colou?r\s+scheme)\s*(?::|[-–—]\s)|#[0-9a-f]{6}\b/i;

/**
 * The library entries that fit: the downloaded ones first, the built-in
 * blueprints when none of those fit. A design reference only for work on how
 * something looks.
 */
export function matchLibrary(asked: string, library: RemoteReference[] = []): Matched {
    // What the request asks for now: "no backend" and "after the deal we will build the full-stack app" brought in the
    // backend guide for a front end (15 Nov), resent with every request.
    const text = asAskedNow(asked);
    // A front end only never gets a server's guide: an upgrade asked "front end only, saved in the browser" was given
    // "Backend with users, roles and records" for its words "record" and "log" (rc2 release check, 22 Nov).
    const serverSide = (r: { name: string; tags?: string[] }) => /\b(?:backend|server|database|full[\s-]?stack|api)\b/i.test(`${r.name} ${(r.tags ?? []).join(' ')}`);
    const frontOnly = frontEndOnly(asked);
    const remote = bestMatches(
        library.filter((r) => r.kind !== 'design' && stackFits(text, r) && !(frontOnly && serverSide(r))),
        text,
        (r) => r,
        2,
        REFERENCE_MATCH,
    );
    // How a kind of project is built helps when building one, not when fixing a bug in it ("cart.js" is not a store).
    const building = asksForSomethingNew(text) || isSpec(text);
    // A page the kit builds for a business that is not software (a bakery, a clinic) has its own design: the SaaS blueprint's
    // "pricing in 2-3 tiers" and "a mock window, never a stock photo" fought it, and a bakery page came out with classes
    // nothing styled. landingKind is the same reading create_project uses to pick that design.
    const kind = landingKind(text);
    const notSoftware = kind !== undefined && kind !== 'saas' && kind !== 'app';
    const builtIn = blueprintsFor(text).filter((b) => (building || !DOMAIN_BLUEPRINTS.includes(b)) && !(notSoftware && b.id === 'saas-landing') && !(frontOnly && serverSide(b)));
    const blueprints = remote.length ? remote : builtIn;
    // A web page "shown on a mobile phone" is not a native app: its platform conventions only when one is named.
    const native = /\b(?:react\s*native|expo|flutter|swift\s*ui|kotlin|android\s+app|ios\s+app|iphone\s+app|native\s+app|play\s+store|app\s+store)\b/i.test(text);
    const designs = (wantsDesign(text) ? designFor(text, library.filter((r) => r.kind === 'design')) : []).filter((d) => native || d.id !== 'native-mobile');
    return { blueprints, designs };
}

/** The block added to the task: the spec method when it applies, and the references that fit. */
export function referenceBlock(prompt: string, documentText = '', library: RemoteReference[] = [], options: { app?: boolean } = {}): string {
    const parts: string[] = [];
    if (isSpec(prompt, documentText)) {
        parts.push(SPEC_METHOD);
    }
    const matched = matchLibrary(`${prompt}\n${documentText}`, library);
    for (const blueprint of matched.blueprints) {
        parts.push(`How strong solutions of this kind are built (${blueprint.name}):\n${blueprint.points.map((p) => `- ${p}`).join('\n')}`);
    }
    if (matched.designs.length && OWN_COLOURS.test(prompt)) {
        parts.push("The user gave their own colours: use exactly those. Take only layout, type, spacing and motion from the design below, never its palette.");
    }
    if (matched.designs.length && namesItsFonts(prompt)) {
        parts.push('The user named their own fonts: use those, at the sizes and weights the design below gives its type.');
    }
    const wears = !options.app && matched.designs.some((d) => d.fits && d.recipe !== 'portfolio') && wearsReferenceDesign(prompt, documentText);
    for (const design of matched.designs) {
        if (wears && design.fits) {
            parts.push(
                'Start with create_project: kind "static" for a plain site, kind "react" for one with app state. It writes the finished page for this business in one of the reference designs kept for it, and that design\'s colours, fonts and corners are the page\'s tokens. Keep them, solid colours only: rewrite the words and photos for this business, drop the sections it does not need, and do not restyle it to another look.',
            );
            continue;
        }
        if (options.app && design.fits) {
            // An app made with create_project gets its look in code from the direction: told to restyle it by hand, a
            // real run read every page and restyled them, and spent its steps there instead of on the app.
            parts.push(
                `Start with create_project: kind "react" for an app that keeps its data in the browser (localStorage), kind "fullstack" when it needs accounts or a server. Never hand-write the app as plain HTML, CSS and JS: the starter brings the kit, the design and the checks. The design direction for this project: ${design.name}, made for ${design.fits}. Pass direction "${design.id}" to create_project: it composes the app's own palette, fonts, landing page, sign-in pages and building blocks in this direction, ready and checked, and writes the design up in AGENTS.md. After that the design is set: build every screen with its tokens and the kit in src/components/ui.tsx, rewrite the words in src/data/site.ts for the brief, and never restyle src/index.css or src/styles/look.css.`,
            );
            continue;
        }
        parts.push(
            design.fits
                ? `The design direction for this project: ${design.name}, made for ${design.fits}. Follow it exactly: it is a complete visual language taken from finished, professional sites, so do not mix in other styles or fall back to a generic look.\n${design.points.map((p) => `- ${p}`).join('\n')}`
                : `A design reference to learn from, not to copy (${design.name}). Adapt its level of craft to this brief:\n${design.points.map((p) => `- ${p}`).join('\n')}`,
        );
    }
    if (matched.designs.length) {
        // A reference design brings its own layout and type; only the rules about the facts still apply to it.
        const rules = wears ? HOUSE_RULES.filter((rule) => rule.startsWith('Real facts')) : HOUSE_RULES;
        parts.push(`Every site is held to these:\n${rules.map((rule) => `- ${rule}`).join('\n')}`);
    }
    const starter = portfolioStart(`${prompt}\n${documentText}`, matched.designs[0]);
    if (starter) {
        parts.push(starter);
    }
    return parts.length ? `<reference source="FreeAgentCoder">\n${parts.join('\n\n')}\n</reference>` : '';
}
