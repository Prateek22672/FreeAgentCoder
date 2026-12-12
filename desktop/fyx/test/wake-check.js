'use strict';

/**
 * `node test/wake-check.js`: how often "Hey Fyx" wakes when it should and when it should not (5 Dec: a real user's Fyx
 * woke during phone calls and when people nearby talked). Windows' own voices speak each line into a WAV file (never out
 * loud), and each file goes through the same listener Fyx runs (scripts/wake.ps1, with -WaveFile). Windows only.
 *
 *   node test/wake-check.js                       the listener as it is, at its default bar
 *   node test/wake-check.js --min 0.3             at a given bar (what a person's own setup may have set)
 *   node test/wake-check.js --script other.ps1    another listener, e.g. an older one, to compare
 *   node test/wake-check.js --json out.json       every file's result as well
 *   node test/wake-check.js --keep some-folder    keep the spoken WAV files there
 *
 * Exit code 0 when nothing that must not wake did, and nothing that must wake was missed.
 */

const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const arg = (name, fallback) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback);
const SCRIPT = path.resolve(arg('--script', path.join(__dirname, '..', 'scripts', 'wake.ps1')));
const MIN = arg('--min', '');
const JSON_OUT = arg('--json', '');
const PARALLEL = Number(arg('--parallel', '6'));
// Keeps the spoken files in this folder (made again each run), to try a listener on them by hand with -Debug.
const KEEP = arg('--keep', '');
// More for the listener, e.g. --extra "-Debug" to keep what it heard in the --json file.
const EXTRA = arg('--extra', '').split(' ').filter(Boolean);

// What must wake it. "Fyx" is said "fix" (the setup itself says: try "Hey Fix"), and Windows' voices read the written
// "Fyx" as another word, so the lines are spelled the way they are said.
const WAKE = [
    ['w-hey', 'Hey Fix.'],
    ['w-open', 'Hey Fix, open file explorer.'],
    ['w-today', "Hey Fix, what's on today?"],
];
// The voices reading "Fyx" as written: not how a person says it, so shown apart and not counted.
const SAME = [['s-fyx', 'Hey Fyx.']];
// What must never wake it: phone-call talk, people nearby, sound-alikes, and sentences with "fix" and "hey" in them.
const NOT = [
    ['n-hear', 'Hello, can you hear me now?'],
    ['n-driving', "Yeah, I'm just driving to the office, I'll call you back."],
    ['n-howare', 'Hey, how are you doing today?'],
    ['n-meeting', 'Okay so the meeting is at three thirty.'],
    ['n-listen', 'Hey listen, did you get my message?'],
    ['n-tomorrow', "No no, that's fine, we can do it tomorrow."],
    ['n-whatsup', "Hey man, what's up?"],
    ['n-files', 'Can you send me the files by tonight?'],
    ['n-price', 'I think the price was about fifty dollars.'],
    ['n-itsme', "Hey, it's me, just checking in."],
    ['n-calendar', 'Let me check my calendar and get back to you.'],
    ['n-line', 'Sorry, the line is breaking up.'],
    ['n-folks', 'Hey folks, welcome back to the channel.'],
    ['n-fax', 'Hey, fax me the documents.'],
    ['n-fixed', 'They fixed the road near my house.'],
    ['n-afix', "It's a fix, nothing more."],
    ['n-siri', 'Hey Siri, set a timer for ten minutes.'],
    ['n-google', "Hey Google, what's the weather like?"],
    ['n-alexa', 'Hey Alexa, play some music.'],
    ['n-printer', 'Hey, fix the printer before you leave.'],
    ['n-fixing', 'Hey, fixing it will take an hour.'],
    ['n-bug', 'We need to fix this bug today.'],
    ['n-sink', 'Can you fix the sink this weekend?'],
    ['n-calm', 'Hey, hey, calm down.'],
    ['n-felix', 'Hey Felix, how was the trip?'],
    ['n-max', 'Hey Max, are you coming tonight?'],
    ['n-kids', 'Hey kids, dinner is ready.'],
    ['n-quickfix', "That's a quick fix for now."],
    ['n-six', 'Hey, six o clock works for me.'],
    ['n-there', 'Hey there, nice to meet you.'],
    ['n-okayfix', 'Okay, fix it later.'],
    ['n-hifix', 'Hi, fix the bike please.'],
    ['n-fish', 'Hey, fish and chips tonight?'],
    ['n-sticks', 'Hey, sticks and stones.'],
    ['n-picks', 'He picks up the phone and says hey.'],
    ['n-theyfixed', 'Hey, they fixed it already.'],
];

function synth(lines, out) {
    const list = path.join(out, 'lines.json');
    fs.writeFileSync(list, JSON.stringify(lines.map(([id, text]) => ({ id, text }))));
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'wake-synth.ps1'), '-List', list, '-Out', out], { stdio: 'inherit' });
    const raw = fs.readFileSync(path.join(out, 'manifest.json'), 'utf8').replace(/^﻿/, '');
    return [].concat(JSON.parse(raw));
}

/** One file through the listener: every WAKE and MISS line it printed. */
function listen(file) {
    return new Promise((resolve) => {
        const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, '-WaveFile', file, ...(MIN ? ['-MinConfidence', MIN] : []), ...EXTRA];
        const child = spawn('powershell.exe', args, { windowsHide: true });
        let text = '';
        child.stdout.on('data', (c) => (text += c));
        const timer = setTimeout(() => child.kill(), 60_000);
        child.on('exit', () => {
            clearTimeout(timer);
            const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
            resolve({ wakes: lines.filter((l) => l.startsWith('WAKE')), misses: lines.filter((l) => l.startsWith('MISS')), debug: lines.filter((l) => l.startsWith('DEBUG heard')), error: lines.find((l) => l.startsWith('ERROR')) });
        });
    });
}

async function main() {
    if (process.platform !== 'win32') {
        console.log('Windows only: the listener is Windows speech.');
        return;
    }
    const out = KEEP ? path.resolve(KEEP) : fs.mkdtempSync(path.join(os.tmpdir(), 'fyx-wake-'));
    fs.mkdirSync(out, { recursive: true });
    const kinds = new Map([...WAKE.map(([id]) => [id, 'wake']), ...SAME.map(([id]) => [id, 'same']), ...NOT.map(([id]) => [id, 'not'])]);
    // A whole phone call in one go too: the listener hears talk run on, not one line at a time.
    const call = ['n-call', NOT.slice(0, 12).map(([, t]) => t).join(' ')];
    kinds.set('n-call', 'not');
    const files = synth([...WAKE, ...SAME, ...NOT, call], out);
    console.log(`Listener: ${SCRIPT}${MIN ? ` at ${MIN}` : ''}; ${files.length} files`);
    const results = [];
    let next = 0;
    await Promise.all(Array.from({ length: PARALLEL }, async () => {
        while (next < files.length) {
            const f = files[next++];
            results.push({ ...f, kind: kinds.get(f.id), ...(await listen(f.file)) });
        }
    }));
    const errors = results.filter((r) => r.error);
    if (errors.length) {
        console.log(`Listener errors: ${errors[0].error}`);
    }
    const of = (kind) => results.filter((r) => r.kind === kind);
    const woke = (r) => r.wakes.length > 0;
    const missed = of('wake').filter((r) => !woke(r));
    const falses = of('not').filter(woke);
    const same = of('same').filter(woke);
    console.log(`Missed wakes: ${missed.length} of ${of('wake').length}`);
    missed.forEach((r) => console.log(`  missed ${r.id} ${r.voice} rate ${r.rate} ${r.misses[0] || ''}`));
    console.log(`False wakes: ${falses.length} of ${of('not').length}`);
    falses.forEach((r) => console.log(`  woke on ${r.id} ${r.voice} rate ${r.rate}: ${r.wakes.join(' | ')}`));
    console.log(`"Hey Fyx" as the voices read the spelling (not counted): woke ${same.length} of ${of('same').length}`);
    if (JSON_OUT) {
        fs.writeFileSync(JSON_OUT, JSON.stringify(results.map(({ file, ...r }) => r), null, 1));
    }
    if (!KEEP) {
        fs.rmSync(out, { recursive: true, force: true });
    }
    process.exitCode = missed.length || falses.length || errors.length ? 1 : 0;
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 2;
});
