'use strict';

/**
 * The work engine as main.js sees it: every skill in lib/work, found by its words with no model, planned without
 * changing anything, run only after the person's yes, with an undo kept for every file change.
 *
 *   const work = createWork({ ctx })                 ctx as README.md describes (fs, dirs, run, clipboard, vault, …)
 *   work.route(line, extra)  → { id, reply, confirm?, details, title } | undefined   (undefined: not work Fyx knows)
 *   work.answer(id, yes)     → { reply, undo? }
 *   work.undo(undoId)        → { reply }
 *   work.list()              → [{ id, category, title, examples }]
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pickSkill, skillProblems, CATEGORIES } = require('./skill');
const { applyChanges } = require('./changes');

const AREAS = ['forms', 'files', 'data', 'system', 'web', 'day', 'admin'];
const KEEPS_MS = 10 * 60 * 1000;

/** Every skill exported by a module in the work folders: one object, an array, or `skills`. Broken ones are left out and said. */
function loadSkills(root = __dirname, log = () => {}) {
    const skills = [];
    const seen = new Set();
    for (const area of AREAS) {
        const dir = path.join(root, area);
        let names = [];
        try {
            names = fs.readdirSync(dir).filter((n) => n.endsWith('.js') && !n.endsWith('.test.js'));
        } catch {
            continue;
        }
        // An area that lists its skills in one file (skills.js or index.js) is read from that file only.
        const list = names.find((n) => n === 'skills.js') || names.find((n) => n === 'index.js');
        if (list) {
            names = [list];
        }
        for (const name of names.sort()) {
            let mod;
            try {
                mod = require(path.join(dir, name));
            } catch (e) {
                log(`work: ${area}/${name} did not load: ${e.message}`);
                continue;
            }
            const found = Array.isArray(mod) ? mod : Array.isArray(mod && mod.skills) ? mod.skills : mod && typeof mod.match === 'function' ? [mod] : [];
            for (const skill of found) {
                const problems = skillProblems(skill);
                if (problems.length) {
                    log(`work: ${area}/${name}: ${problems.join('; ')}`);
                    continue;
                }
                if (seen.has(skill.id)) {
                    if (!skills.includes(skill)) {
                        log(`work: two skills are called ${skill.id}; the first is kept`);
                    }
                    continue;
                }
                seen.add(skill.id);
                skills.push(skill);
            }
        }
    }
    return skills;
}

function createWork({ ctx, skills = loadSkills(__dirname, ctx.log || (() => {})) }) {
    const waiting = new Map();
    const undos = new Map();
    const full = { ...ctx, apply: ctx.apply || ((changes) => applyChanges(changes, ctx)) };

    const say = (plan) => {
        const extra = (plan.details || []).slice(0, 8);
        return { reply: plan.summary, details: extra };
    };

    // Things to pick between: each is a plan of its own, run by tapping its card.
    const offer = (skill, choices, extra) => choices.map(({ plan, ...card }) => {
        const key = `w:${crypto.randomUUID()}`;
        waiting.set(key, { skill, plan, extra, at: Date.now() });
        return { ...card, key };
    });

    return {
        skills,
        list() {
            return skills.map((s) => ({ id: s.id, category: s.category, area: CATEGORIES[s.category], title: s.title, examples: s.examples }));
        },

        /**
         * One skill's own look, by id: what it found, with nothing waiting for a yes and nothing else on hold touched. For Fyx's own
         * background looks (the health watch asks why the laptop is slow), which must not wipe a question the person has open.
         */
        async peek(id, params = {}, extra = {}) {
            const skill = skills.find((s) => s.id === id);
            if (!skill) {
                return undefined;
            }
            try {
                const plan = await skill.plan(params, { ...full, ...extra });
                return plan && plan.summary && !plan.pass ? { id, ...say(plan) } : undefined;
            } catch {
                return undefined;
            }
        },

        /** The skill a request asks for, planned (nothing changed yet). Undefined when no skill fits: Fyx's other rules and models go on. */
        async route(line, extra = {}) {
            const here = { ...full, ...extra };
            const hit = pickSkill(line, skills, here);
            if (!hit) {
                return undefined;
            }
            let plan;
            try {
                plan = await hit.skill.plan(hit.params, here);
            } catch (e) {
                return { id: hit.skill.id, title: hit.skill.title, reply: plainError(e), details: [], failed: true };
            }
            // The skill looked and has nothing: the request goes on to Fyx's other rules and models.
            if (plan && plan.pass) {
                return undefined;
            }
            if (!plan || !plan.summary) {
                return { id: hit.skill.id, title: hit.skill.title, reply: 'I could not work that out.', details: [], failed: true };
            }
            const out = { id: hit.skill.id, title: hit.skill.title, ...say(plan), output: plan.output };
            if (plan.choices && plan.choices.length) {
                waiting.clear();
                out.choices = offer(hit.skill, plan.choices, extra);
            } else if (plan.needsOk && typeof hit.skill.run === 'function') {
                const key = `w:${crypto.randomUUID()}`;
                waiting.clear();
                waiting.set(key, { skill: hit.skill, plan, extra, at: Date.now() });
                out.confirm = key;
            }
            return out;
        },

        /** The person's yes or no. A plan runs once, and not after ten minutes: the page or folder may have changed. */
        async answer(key, yes) {
            const w = waiting.get(String(key));
            waiting.delete(String(key));
            if (!yes) {
                return { reply: 'Okay, I left it.' };
            }
            if (!w || Date.now() - w.at > KEEPS_MS) {
                return { reply: 'That was a while ago, so I left it. Ask again if you still want it.' };
            }
            // What was waiting before this run goes with it; a question asked while it was running stays.
            const old = [...waiting.keys()];
            let result;
            try {
                result = await w.skill.run(w.plan, { ...full, ...w.extra });
            } catch (e) {
                if (full.log) {
                    full.log(`work ${w.skill.id}: ${(e && e.stack) || e}`);
                }
                return { reply: plainError(e) };
            }
            const out = { reply: result.summary || (result.ok ? 'Done.' : 'That did not work.'), output: result.output, ok: !!result.ok };
            old.forEach((k) => waiting.delete(k));
            if (result.choices && result.choices.length) {
                out.choices = offer(w.skill, result.choices, w.extra);
            }
            if (Array.isArray(result.undo) && result.undo.length) {
                const id = `u:${crypto.randomUUID()}`;
                undos.set(id, { changes: result.undo, at: Date.now(), title: w.skill.title });
                // Only the latest few: undo is for "that was wrong", right after.
                while (undos.size > 10) {
                    undos.delete(undos.keys().next().value);
                }
                out.undo = id;
            }
            return out;
        },

        /** Puts things back as they were before a run (the undo list changes.js kept). */
        async undo(id) {
            const u = undos.get(String(id));
            undos.delete(String(id));
            if (!u) {
                return { reply: 'There is nothing left to undo there.' };
            }
            const back = await full.apply(u.changes);
            const putBack = Array.isArray(back.done) ? back.done.length : Number(back.done) || 0;
            return { reply: back.failed && back.failed.length ? `Put back ${putBack} of ${u.changes.length}. ${back.failed[0].error}` : 'Put back as it was.' };
        },
    };
}

function plainError(e) {
    const text = String((e && e.message) || e || '').trim();
    if (!text) {
        return 'Something went wrong there.';
    }
    // A skill's own plain sentence is shown as it is; a programming error is not shown to the person.
    return /^[A-Z][^\n]{3,200}[.!?]$/.test(text) && !/\b(undefined|null|TypeError|ReferenceError|ENOENT|EPERM|stack)\b/.test(text) ? text : 'Something went wrong there, so I stopped. Nothing was changed after that.';
}

module.exports = { createWork, loadSkills, plainError };
