'use strict';

// Which skill a request finds: casual words, typos and a little Hinglish for each skill, and requests that belong to
// other areas (or to nobody) that these skills must leave alone. Titles start with [phrasing] / [not-mine].

const test = require('node:test');
const assert = require('node:assert/strict');
const { pickSkill, skillProblems } = require('../lib/work/skill');
const skills = require('../lib/work/system');

const SAID = {
    'continue-where-i-left-off': ['continue where I left off', 'resume my work', 'open my last project', 'what was i working on', 'pick up where we stopped yesterday', 'contnue where i left off', 'kal wala project kholo', 'get back to coding on packlight'],
    'project-health': ['check my projects', 'project health check', 'is anything wrong with packlight?', 'scan my repos for problems', 'my project wont run', 'chek my porjects'],
    'git-prep': ['what did I change?', 'write a commit message', 'prepare my commit', 'git summary', 'ready to commit?', 'wat did i chnage', 'commit msg likh do'],
    handover: ['handover notes for packlight since monday', 'progress report since 1 dec', 'weekly update for the client', 'standup summary', 'what have i done this week', 'hand over doc for shop'],
    'missing-dependencies': ['install missing packages', 'cannot find module react', 'ModuleNotFoundError: No module named flask', 'npm install in packlight', 'deps missing hai', 'install the dependancies'],
    'dev-servers': ['what dev servers are running?', 'stop stale dev servers', "what's on localhost", 'which ports are in use', 'kill my old node servers', 'devserver list', 'sare dev server band karo'],
    'keep-dev-server-running': ['keep my dev server running', 'restart vite if it crashes', 'my server keeps crashing', 'keep packlight running', 'server baar baar band ho jata hai', 'make sure the backend stays up'],
    'port-busy': ['port 3000 is busy', 'EADDRINUSE: address already in use :::5173', 'who is using port 8080', 'kill whatever is on 3000', 'prot 5173 already in use hai', 'port 3000 khali karo'],
    'prepare-my-workspace': ['prepare my workspace', 'start my day', 'open my morning routine', 'save Chrome and VS Code as my work routine', 'kaam shuru karo', 'set up my desk for work', 'run my study routine'],
    'end-of-day': ['end of day summary', 'what did I do today?', 'wrap up my day', 'EOD', 'aaj kya kiya', 'daily recap please', 'im done for the day'],
    'new-project-folders': ['make folders for a new project called Bakery site', 'create folders for my job application at Infosys', 'folder structure for client Acme', 'new course folders for Physics', 'folders for the wedding', 'create new project folders'],
    'disk-full': ['my disk is full', 'free up space', "what's taking up space?", 'C drive is almost full', 'laptop mein jagah nahi hai', 'storage full ho gaya', 'dsik ful', 'show me the largest folders'],
    'slow-laptop': ['my laptop is slow', 'computer is lagging', 'laptop slow ho gaya', "what's using my CPU?", 'pc hang ho raha hai', 'laptp bohot slwo hai', 'high cpu usage', 'why is my system so sluggish'],
    'app-not-opening': ['chrome is not opening', 'excel is not responding', 'vs code froze', 'teams hang ho gaya', 'whatsapp khul nahi raha', "spotify won't open", 'outlook keeps crashing'],
    'failed-downloads': ['clean up failed downloads', 'my download got stuck', 'remove .crdownload files', 'incomplete downloads', 'download atak gaya', 'downloads that didnt finish'],
};

const NOT_MINE = [
    'what is the weather today',
    'send an email to mom',
    'tidy my downloads folder',
    'fill this form with my details',
    'convert this pdf to word',
    'remind me to call the bank at 5',
    'play some music',
    'how many installs today',
    'open notepad',
    'translate this to hindi',
];

test('[phrasing] every skill has what README.md asks', () => {
    assert.equal(skills.length, 15);
    for (const s of skills) {
        assert.deepEqual(skillProblems(s), [], s.id);
    }
    assert.equal(new Set(skills.map((s) => s.id)).size, skills.length);
});

for (const [id, phrases] of Object.entries(SAID)) {
    test(`[phrasing] ${id}: casual words, typos and Hinglish find it`, () => {
        const missed = [];
        for (const p of phrases) {
            const best = pickSkill(p, skills, {});
            if (!best || best.skill.id !== id) {
                missed.push(`${p} → ${best ? best.skill.id : 'nothing'}`);
            }
        }
        assert.deepEqual(missed, [], `${phrases.length - missed.length}/${phrases.length}`);
    });
}

test('[not-mine] requests for other areas or nobody are left alone', () => {
    const grabbed = NOT_MINE.map((p) => [p, pickSkill(p, skills, {})]).filter(([, b]) => b).map(([p, b]) => `${p} → ${b.skill.id}`);
    assert.deepEqual(grabbed, []);
});

test('[phrasing] params: project names, ports and modes come out of the words', () => {
    const get = (id, text) => skills.find((s) => s.id === id).match(text);
    assert.equal(get('continue-where-i-left-off', 'continue on packlight').params.project, 'packlight');
    assert.equal(get('git-prep', 'prepare my commit for bakery shop').params.project, 'bakery shop');
    assert.equal(get('port-busy', 'port 3000 khali karo').params.port, 3000);
    assert.equal(get('dev-servers', 'stop stale dev servers').params.stop, true);
    assert.equal(get('dev-servers', 'what dev servers are running').params.stop, false);
    assert.equal(get('prepare-my-workspace', 'start my evening routine').params.name, 'evening');
    assert.equal(get('app-not-opening', "can't open microsoft word").params.app, 'microsoft word');
});
