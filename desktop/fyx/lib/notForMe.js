'use strict';

/**
 * "That exam is not for me, I did not apply": the mail it means comes off the widget. All of it is worked out here, because
 * a model never sees what a mail says, so no model could know which mail is meant.
 */

const SAYS_NOT_MINE = /\b(?:(?:is\s+)?not\s+(?:for\s+)?me|(?:is|was)n['’]?t\s+(?:for\s+)?me|not\s+mine|did(?:n['’]?t|\s+not)\s+appl\w*|never\s+applied|did(?:n['’]?t|\s+not)\s+get\s+(?:shortlisted|selected|in)|not\s+(?:been\s+)?(?:shortlisted|selected)|wasn['’]?t\s+(?:shortlisted|selected)|not\s+interested|not\s+relevant)\b/i;
const SAYS_REMOVE = /\b(?:remove|hide|drop|dismiss|ignore|skip|stop\s+showing|don['’]?t\s+show|do\s+not\s+show)\b/i;
/** About something else that can be removed. */
const OTHER_THINGS = /\b(?:to-?dos?|tasks?|widget|button|sphere|for\s+(?:an?\s+)?hour)\b/i;
/** "That's not for me", with nothing named, means what is on top. */
const POINTS_AT_IT = /\b(?:that|this|it|one|exam|test|mail|e-?mail|interview|assessment)\b|that['’]s/i;
const SAYS_MORE_THAN_THE_NAME = new Set(['the', 'and', 'you', 'can', 'for', 'not', 'did', 'get', 'got', 'was', 'that', 'this', 'its', 'mine', 'remove', 'hide', 'drop', 'dismiss', 'ignore', 'skip', 'stop', 'show', 'showing', 'dont', 'today', 'tomorrow', 'mail', 'email', 'mails', 'applied', 'apply', 'follow', 'shortlisted', 'selected', 'please', 'from', 'off', 'list', 'also']);

const wordsOf = (text) => new Set((String(text || '').toLowerCase().replace(/['’]/g, '').match(/[a-z0-9]{3,}/g) || []).filter((w) => !SAYS_MORE_THAN_THE_NAME.has(w)));

/** The mail on the widget this line means, or undefined when it does not mean one. */
function mailMeant(line, cards) {
    const text = String(line || '').trim();
    const notMine = SAYS_NOT_MINE.test(text);
    if (!cards?.length || (!notMine && !SAYS_REMOVE.test(text)) || OTHER_THINGS.test(text)) {
        return undefined;
    }
    const said = wordsOf(text);
    let best;
    let most = 0;
    for (const card of cards) {
        const known = wordsOf(`${card.subject} ${card.from} ${card.label} ${card.headline}`);
        const shared = [...said].filter((w) => known.has(w)).length;
        if (shared > most) {
            most = shared;
            best = card;
        }
    }
    return best || (notMine && POINTS_AT_IT.test(text) ? cards[0] : undefined);
}

/** Said back: on their side, never "that's a shame". Not being picked is not something to be sorry about. */
function kindWords(line) {
    if (/\b(?:shortlisted|selected|rejected)\b/i.test(line)) {
        return 'No problem at all. It’s off your list, and on to the next one!';
    }
    if (/\bappl(?:y|ied)\b/i.test(line)) {
        return 'Ah, my mistake! I’ve taken it off your list.';
    }
    return 'Done, it’s off your list.';
}

module.exports = { mailMeant, kindWords };
