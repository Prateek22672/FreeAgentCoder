/**
 * Plan mode: "plan first: a habit tracker with streaks" reads what it needs and writes the plan to one file, changing
 * nothing else; "Build this" then builds it. Lovable, Replit and Bolt each have it: a person checks what will be built
 * (the records and their fields, the routes and who may call them, the screens, the look, how it is proven) before
 * tokens go into building the wrong thing. The plan is also the blueprint the build follows: the records become
 * add_resource calls, so what was planned and what is built and checked use the same names.
 */

export const PLAN_FILE = '.freeagentcoder/plan.md';

/** "plan first: …", "plan it first, …", "/plan …" at the start of a message. */
const PLAN_ASK = /^\s*(?:\/plan\b|plan(?:\s+it)?\s+first\b)[\s:,.-]*/i;

/** The request to plan, when the message asks for a plan first; undefined otherwise (or with nothing to plan). */
export function planRequest(typed: string): string | undefined {
    const m = PLAN_ASK.exec(typed);
    if (!m) {
        return undefined;
    }
    const rest = typed.slice(m[0].length).trim();
    return rest || undefined;
}

/** What plan mode may use: reading, looking things up, and writing the plan file (the write is guarded to it). */
export const PLAN_TOOLS = ['read_file', 'list_dir', 'glob', 'grep', 'search_code', 'library_docs', 'inspect_environment', 'web_search', 'fetch_url', 'write_file', 'todo_write'];

/** The request as the agent gets it in plan mode. */
export function planPrompt(request: string): string {
    return [
        request,
        '',
        `Plan this first and change nothing in the project yet. Read what you need (the project's files and its AGENTS.md if it has one; a new app has nothing to read), then write the plan with write_file to ${PLAN_FILE}, and finish with what it says in a few lines. The plan, in this order, leaving out a part that does not apply (a fix has no records):`,
        '1. What it does: the main jobs from the request, a sentence each.',
        '2. Records: each kind a user keeps, with its fields and their types (text, longtext, number, boolean, date, or choice with its options); these become add_resource calls when it is built, so use the names the screens will show.',
        '3. API: each route, what it takes and gives back, and who may call it (anyone, signed in, the owner only).',
        '4. Screens: each page, what it shows, its loading, empty and error states, and the building blocks it uses.',
        '5. Look: the design family and why (Soft SaaS, Editorial luxe, Airy travel, Night, Warm playful, Clean corporate), or the site direction.',
        '6. Proof: how it is checked once built (diagnose, check_api for each record, a check_page walk of the main job).',
        '7. Open questions: what the request leaves open, each with the answer you would pick.',
        'At most 120 lines, in plain words, with no code.',
    ].join('\n');
}

/** What "Build this" sends. */
export const BUILD_PLAN = `Build the plan in ${PLAN_FILE}, as it is written there (I may have changed it): read it first, then build each part and prove it as its Proof part says.`;
