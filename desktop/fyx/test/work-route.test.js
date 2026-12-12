'use strict';

// Which skill a request reaches, across every area: work requests find theirs, and everyday questions to Fyx's model
// are never taken over by a skill (they must reach the model as before).

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { loadSkills } = require('../lib/work');
const { pickSkill } = require('../lib/work/skill');

const problems = [];
const skills = loadSkills(path.join(__dirname, '..', 'lib', 'work'), (l) => problems.push(l));
const ctx = { dirs: {}, now: () => Date.now() };
const route = (line) => {
    const hit = pickSkill(line, skills, ctx);
    return hit ? hit.skill.id : undefined;
};

test('every skill loads cleanly', () => {
    assert.deepEqual(problems, []);
    assert.ok(skills.length >= 40, `only ${skills.length} skills`);
});

test('everyday questions stay with the model', () => {
    const everyday = [
        'what is the capital of france', 'tell me a joke', 'write an email to my boss asking for leave', 'how are you',
        'what is the weather today', 'explain recursion simply', 'translate good morning to hindi', 'who won the match yesterday',
        'what time is it in london', 'summarise this mail', 'reply to the last mail', 'how do i center a div',
        'play some music', 'set a timer for 10 minutes', 'remind me to call mom at 6', 'open chrome', 'what do i have today',
        'is my build done', 'how many calories in a banana', 'give me ideas for a birthday gift',
    ];
    const taken = everyday.map((l) => [l, route(l)]).filter(([, id]) => id);
    assert.deepEqual(taken, []);
});

test('work requests reach their skill', () => {
    const want = {
        'fill this form': 'fill-form',
        'fill in my details here': 'fill-form',
        'remember what I filled in this form': 'learn-form',
        'remember my PAN is ABCDE1234F': 'remember-detail',
        'what do you know about me': 'what-you-know',
        'forget my phone number': 'what-you-know',
        'use this as my resume': 'add-document',
        'save this table as excel': 'page-table',
        'copy all emails on this page': 'page-collect',
        'copy the text of this page': 'page-text',
    };
    const wrong = Object.entries(want).map(([l, id]) => [l, route(l), id]).filter(([, got, id]) => got !== id);
    assert.deepEqual(wrong, []);
});
