'use strict';

/**
 * What Fyx calls the person (12 Dec 2026, the owner: "how do you want me to call you is most important ... it creates a bossy feel to
 * the user and an assistant feel for Fyx: BOSS, dude, sir, ma'am, dear, their name, Agent, any other popular one, custom").
 * Their own choice, asked once in the setup and changeable in Customize. Until they choose, it is their first name, as before.
 * Fyx never guesses Sir or Ma'am: a title is only used when the person picks it.
 */

const CALL_OPTIONS = [
    { id: 'name', word: '' },
    { id: 'boss', word: 'Boss' },
    { id: 'sir', word: 'Sir' },
    { id: 'maam', word: 'Ma’am' },
    { id: 'chief', word: 'Chief' },
    { id: 'captain', word: 'Captain' },
    { id: 'dude', word: 'Dude' },
    { id: 'bro', word: 'Bro' },
    { id: 'buddy', word: 'Buddy' },
    { id: 'dear', word: 'Dear' },
    { id: 'agent', word: 'Agent' },
    { id: 'custom', word: '' },
];
const IDS = new Set(CALL_OPTIONS.map((o) => o.id));

/** A custom word as it may be kept: letters, numbers, spaces, ' . - only, at most 20 characters. */
function cleanCustom(text) {
    return String(text || '').replace(/[^\p{L}\p{N} .'’-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 20);
}

/** The settings patch for a choice, or null when it is not a choice Fyx knows. */
function callPatch(id, custom) {
    if (!IDS.has(id)) {
        return null;
    }
    if (id === 'custom') {
        const word = cleanCustom(custom);
        return word ? { callMe: 'custom', callMeCustom: word } : null;
    }
    return { callMe: id, callMeCustom: undefined };
}

/** The word Fyx says: the chosen one, or the first name when the choice is the name (or nothing was chosen yet, or it is empty). */
function callName(settings, firstName) {
    const s = settings || {};
    const name = String(firstName || '').trim();
    if (s.callMe === 'custom') {
        return cleanCustom(s.callMeCustom) || name;
    }
    const pick = CALL_OPTIONS.find((o) => o.id === s.callMe);
    return (pick && pick.word) || name;
}

module.exports = { CALL_OPTIONS, callName, callPatch, cleanCustom };
