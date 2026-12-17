/**
 * What a request rules out is not what it asks for. "No backend, no database, no authentication, no nothing. Simple
 * front-end page on React" got the full-stack guide and was graded "Hard: sign-in and payments" (15 Nov, the owner's
 * jewellery brief): the words after each "no" were read as wanted. They are taken out before a request is matched to a
 * guide or graded. Only these parts of an app are read this way; "no bugs" or "without errors" are left alone.
 */
const PART = String.raw`(?:any\s+|a\s+|an\s+|the\s+|real\s+)?(?:back[\s-]?ends?|servers?|databases?|dbs?|auth\w*|log[\s-]?ins?|logins?|sign[\s-]?(?:ins?|ups?)|accounts?|users?|user\s+accounts?|payments?(?:\s+gateways?)?|apis?|full[\s-]?stack|admin(?:\s+(?:panels?|pages?|areas?|portals?|side|dashboards?|screens?))?|dashboards?)`;
const NEGATION = String.raw`(?:no|without|skip(?:ping)?|minus|not\s+(?:need|needed|needing|require|required|requiring|using)|(?:do\s+not|don'?t|doesn'?t)\s+(?:need|want|add|include|use|require))`;
/** "no backend, no database or auth", "without a server and accounts": the list a negation starts. */
const RULED_OUT = new RegExp(String.raw`\b${NEGATION}\s+${PART}\b(?:\s*(?:,|/|\bor\b|\band\b|\bnor\b)\s*(?:${NEGATION}\s+|no\s+)?${PART}\b)*`, 'gi');

export function withoutRuledOut(text: string): string {
    return text.replace(RULED_OUT, ' ');
}

/**
 * A sentence about what will be built later is not this task: "After receiving the complete requirements and finalizing
 * the deal, we will build the entire full-stack application with backend server" (the owner's brief, 15 Nov) brought in
 * the backend guide for a front end with "no backend". Only a sentence that says it comes later, that it will be built,
 * and names something bigger is dropped; "after he adds items, the cart will show the total" stays.
 */
export function withoutLater(text: string): string {
    const later = /\b(?:after(?:wards)?|later|in\s+(?:the\s+)?future|next\s+(?:phase|stage|version)|eventually|once)\b/i;
    const builds = /\b(?:will|we'?ll|going\s+to|plan\s+to|would)\s+(?:then\s+)?(?:build|make|create|develop|add|do|move\s+to)\b/i;
    const bigger = /\b(?:full[\s-]?stack|back[\s-]?end|server|database|db|auth(?:entication)?|log\s*in|sign[\s-]?in|whole|entire|complete|real\s+(?:app|software))\b/i;
    return text
        .split(/(?<=[.!?])\s+/)
        .filter((sentence) => !(later.test(sentence) && builds.test(sentence) && bigger.test(sentence)))
        .join(' ');
}

/** The request as asked for now: without what it rules out, and without what it says comes later. */
export function asAskedNow(text: string): string {
    return withoutRuledOut(withoutLater(text));
}

/**
 * How many separate things a request asks for: its pieces between commas, full stops, semicolons, lines and "and", of two
 * words or more. A tester's upgrade of a jewellery desk (22 Nov) asked for about thirty in 1,100 characters and was
 * told "2 to 8 minutes"; a one-line "a todo app with add, edit and delete" is one or two.
 */
export function askedItems(text: string): number {
    return asAskedNow(text)
        .split(/[,.;:\n]|\band\b|\bwith\b/i)
        .filter((piece) => piece.trim().split(/\s+/).filter((word) => /[a-z]{2}/i.test(word)).length >= 2).length;
}

/** So many things asked that the work has to go one finished feature at a time. */
export const MANY_ASKED = 14;

/** The request says it is a front end only: never a full-stack app, whatever else it names. */
export function frontEndOnly(text: string): boolean {
    return /\b(?:front[\s-]?end[\s-]?only|only\s+(?:a\s+)?front[\s-]?end|static\s+(?:site|website|page)|client[\s-]?side\s+only)\b/i.test(text) || (/\bno\s+back[\s-]?end\b/i.test(text) && /\bno\s+(?:database|db)\b/i.test(text));
}
