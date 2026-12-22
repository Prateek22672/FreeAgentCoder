/**
 * A message asking for the earlier files back ("undo changes revert to original", "undo everything"). It is answered
 * with the checkpoint list, which puts them back exactly and needs no model: on 22 Dec a model took such a message
 * as a new task and ran `git restore .` and `rm -rf` on a backend that was in no commit.
 *
 * Narrow on purpose. "Undo the header colour", "add an undo button" and anything naming one thing go to the agent.
 */

const LEAD = /^(?:(?:hey|hi|ok|okay|pls|plz|please|bro|man|no|so|now|just|can you|could you)\b[\s,!.]*)*/i;
const VERB = /^(?:undo|revert|roll\s?back|restore)\b\s*/i;
/** What may follow the verb and still mean "all of it". */
const WHOLE = [
    /^$/,
    /^(?:it|that|this|all|everything)(?:\s+(?:you|u)\s+(?:did|changed|made))?(?:\s+back)?$/,
    /^(?:(?:all|the|my|your|these|those|that|this|recent|last|code|of|every)\s+)*(?:changes?|edits?)\b.*$/,
    /^(?:(?:it|that|this|all|everything|the (?:code|project|files|app))\s+)?(?:back\s+)?to\s+(?:the\s+|its\s+)?(?:original|how it was|what it was|previous (?:state|version)|before)\b.*$/,
];
/** It names one thing to take back, so the agent reads the files and does that. */
const ONE_THING = /\b(?:button|feature|colou?r|header|footer|font|logo|page|file|component|function|line|layout|style|navbar|sidebar|image|text|name|database|commit)\b|\bin\s+\S+\.\w+/i;

export function asksToUndo(message: string): boolean {
    const text = message.trim().replace(LEAD, '');
    if (text.length > 140 || !VERB.test(text) || ONE_THING.test(text)) {
        return false;
    }
    const rest = text
        .replace(VERB, '')
        .toLowerCase()
        .replace(/[\s.!?,]*(?:please|pls|plz|now|asap|quickly|fast|as (?:fast|soon|quick) as (?:you|u) can)[\s.!?]*$/g, '')
        .replace(/[\s.!?,]+$/, '');
    return !/^restore\b/i.test(text) ? WHOLE.some((shape) => shape.test(rest)) : /\b(?:original|checkpoint|how it was|previous version)\b/.test(rest);
}
