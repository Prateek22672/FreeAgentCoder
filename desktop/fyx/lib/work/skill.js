'use strict';

/**
 * The ten kinds of work Fyx takes off the person (the owner's list, 9 Dec 2026), and how a request finds its skill.
 * A skill is described in README.md; every skill module exports one object or an array of them.
 */

const CATEGORIES = {
    1: 'Forms and your details',
    2: 'Files and documents',
    3: 'Websites and browser work',
    4: 'Copied text and data',
    5: 'Your projects and apps',
    6: 'Collecting what you need',
    7: 'Spreadsheets and lists',
    8: 'Your day and routines',
    9: 'Fixing small breakdowns',
    10: 'Life admin',
};

/**
 * @typedef {{ summary: string, details?: string[], changes?: object[], needsOk?: boolean, output?: object }} Plan
 * @typedef {{ ok: boolean, summary: string, done?: number, failed?: { change?: object, error: string }[], undo?: object[], output?: object }} Result
 * @typedef {{
 *   id: string, category: number, title: string, examples: string[],
 *   match: (text: string, ctx?: object) => ({ score: number, params: object } | null),
 *   plan: (params: object, ctx: object) => Promise<Plan>,
 *   run?: (plan: Plan, ctx: object) => Promise<Result>,
 * }} Skill
 */

/** The skill a request asks for: the best match at or above `floor`, else undefined. A tie goes to the first listed. */
function pickSkill(text, skills, ctx, floor = 0.6) {
    let best;
    for (const skill of skills) {
        let hit = null;
        try {
            hit = skill.match(String(text || ''), ctx);
        } catch {
            hit = null;
        }
        if (hit && hit.score >= floor && (!best || hit.score > best.score)) {
            best = { skill, score: hit.score, params: hit.params || {} };
        }
    }
    return best;
}

/** Checks a skill has what README.md asks; returns the problems (empty when it is fine). */
function skillProblems(skill) {
    const problems = [];
    if (!skill || typeof skill !== 'object') {
        return ['not an object'];
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(skill.id || '')) {
        problems.push(`bad id "${skill.id}"`);
    }
    if (!CATEGORIES[skill.category]) {
        problems.push(`${skill.id}: category ${skill.category} is not 1-10`);
    }
    if (!skill.title) {
        problems.push(`${skill.id}: no title`);
    }
    if (!Array.isArray(skill.examples) || !skill.examples.length) {
        problems.push(`${skill.id}: no examples`);
    }
    for (const fn of ['match', 'plan']) {
        if (typeof skill[fn] !== 'function') {
            problems.push(`${skill.id}: no ${fn}()`);
        }
    }
    return problems;
}

module.exports = { CATEGORIES, pickSkill, skillProblems };
