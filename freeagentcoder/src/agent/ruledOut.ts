/**
 * What a request rules out is not what it asks for. "No backend, no database, no authentication, no nothing. Simple
 * front-end page on React" got the full-stack guide and was graded "Hard: sign-in and payments" (15 Nov, the owner's
 * jewellery brief): the words after each "no" were read as wanted. They are taken out before a request is matched to a
 * guide or graded. Only these parts of an app are read this way; "no bugs" or "without errors" are left alone.
 */
const PART = String.raw`(?:any\s+|a\s+|an\s+|the\s+|real\s+)?(?:back[\s-]?ends?|servers?|databases?|dbs?|auth\w*|log[\s-]?ins?|logins?|sign[\s-]?(?:ins?|ups?)|accounts?|users?|user\s+accounts?|payments?(?:\s+gateways?)?|apis?|full[\s-]?stack)`;
const NEGATION = String.raw`(?:no|without|skip(?:ping)?|minus|not\s+(?:need|needed|needing|require|required|requiring|using)|(?:do\s+not|don'?t|doesn'?t)\s+(?:need|want|add|include|use|require))`;
/** "no backend, no database or auth", "without a server and accounts": the list a negation starts. */
const RULED_OUT = new RegExp(String.raw`\b${NEGATION}\s+${PART}\b(?:\s*(?:,|/|\bor\b|\band\b|\bnor\b)\s*(?:${NEGATION}\s+|no\s+)?${PART}\b)*`, 'gi');

export function withoutRuledOut(text: string): string {
    return text.replace(RULED_OUT, ' ');
}

/** The request says it is a front end only: never a full-stack app, whatever else it names. */
export function frontEndOnly(text: string): boolean {
    return /\b(?:front[\s-]?end[\s-]?only|only\s+(?:a\s+)?front[\s-]?end|static\s+(?:site|website|page)|client[\s-]?side\s+only)\b/i.test(text) || (/\bno\s+back[\s-]?end\b/i.test(text) && /\bno\s+(?:database|db)\b/i.test(text));
}
