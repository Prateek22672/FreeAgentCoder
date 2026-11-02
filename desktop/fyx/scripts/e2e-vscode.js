'use strict';

/**
 * `npm run test:e2e`: Fyx and FreeAgentCoder for real, with a real VS Code. It starts a VS Code of its own (its own profile
 * and home folder in a temporary folder, nothing of the person's touched) with the extension from this repository, and
 * talks to it only the way Fyx does: signed files, no vscode:// link, so VS Code has nothing to ask permission about.
 * "hi" is answered on the computer, with no model, so it uses no keys and no quota.
 *
 * 1. A task for a project with VS Code closed: left for the window that opens it. Does that window take it?
 * 2. Does what the agent said come back, the way the widget reads it?
 * 3. A task to the open window, and the chat brought forward.
 */

const { execFileSync, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { sendCommand } = require('../lib/inbox');
const { readLive, currentTask } = require('../lib/live');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (check, ms) => {
    const started = Date.now();
    for (;;) {
        const value = check();
        if (value) {
            return { value, ms: Date.now() - started };
        }
        if (Date.now() - started > ms) {
            return { value: null, ms };
        }
        await wait(250);
    }
};

const exe = [process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'Microsoft VS Code', 'Code.exe'), process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft VS Code', 'Code.exe')].find((p) => p && fs.existsSync(p));
if (!exe) {
    console.log('E2E no VS Code found');
    process.exit(1);
}

const top = fs.mkdtempSync(path.join(os.tmpdir(), 'fyx-e2e-'));
const companion = path.join(top, '.freeagentcoder');
const inbox = path.join(companion, 'inbox');
const liveDir = path.join(companion, 'live');
const project = path.join(top, 'pack2');
fs.mkdirSync(companion, { recursive: true });
fs.mkdirSync(project);
fs.writeFileSync(path.join(project, 'README.md'), '# pack2\n');
const secret = crypto.randomBytes(32).toString('hex');
fs.writeFileSync(path.join(companion, 'link.key'), secret);

const results = [];
const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });

const env = { ...process.env, USERPROFILE: top, HOME: top };
delete env.ELECTRON_RUN_AS_NODE;

async function main() {
    // 1. VS Code closed: the task is there first, and VS Code is started by its own program, as Fyx does.
    sendCommand(inbox, secret, { action: 'queue', window: 'any', text: 'hi', folder: project });
    const child = spawn(exe, ['--user-data-dir', path.join(top, 'profile'), '--extensions-dir', path.join(top, 'extensions'), `--extensionDevelopmentPath=${path.resolve(__dirname, '..', '..', '..', 'freeagentcoder')}`, '--disable-workspace-trust', '--skip-release-notes', '--skip-welcome', '--new-window', project], { env, stdio: 'ignore' });
    try {
        const window = await until(() => readLive(liveDir)[0], 90_000);
        check('the extension started and says it is there', window.value, `after ${Math.round(window.ms / 1000)} s`);
        if (!window.value) {
            return;
        }
        check('it says which project it has', window.value.project === 'pack2' && window.value.folder?.toLowerCase() === project.toLowerCase(), `${window.value.project} ${window.value.folder}`);
        const now = () => currentTask(readLive(liveDir));
        check('the widget would say Connected, with the project', now().connected && now().project === 'pack2');

        const taken = await until(() => fs.readdirSync(inbox).length === 0, 60_000);
        check('the window took the task left for it', taken.value, `after ${Math.round(taken.ms / 1000)} s`);
        const answered = await until(() => now().recent.find((r) => r.task === 'hi'), 60_000);
        check('what it did came back', answered.value, JSON.stringify(answered.value || {}).slice(0, 160));
        check('with what the agent said', answered.value?.reply, answered.value?.reply?.slice(0, 80));
        check('and how it ended', answered.value?.state === 'answered', answered.value?.state);
        check('nothing is left looking busy', !now().status, JSON.stringify(now().status || {}).slice(0, 120));

        // 2. To the window that is open now, by its name.
        const id = now().connected && readLive(liveDir)[0].window;
        sendCommand(inbox, secret, { action: 'queue', window: id, text: 'thanks' });
        const second = await until(() => now().recent.find((r) => r.task === 'thanks'), 45_000);
        check('a task to the open window', second.value, `after ${Math.round(second.ms / 1000)} s: ${second.value?.reply?.slice(0, 70) || ''}`);
        check('the newest comes first', now().recent[0]?.task === 'thanks');

        // Started again for the same project, as Fyx does to bring it forward: the same window, not a new one.
        spawn(exe, ['--user-data-dir', path.join(top, 'profile'), '--extensions-dir', path.join(top, 'extensions'), project], { env, stdio: 'ignore' });
        await wait(6000);
        check('bringing the project forward opens no second window', readLive(liveDir).length === 1, `${readLive(liveDir).length} window(s)`);

        // 3. The chat brought forward, and a forged task ignored.
        sendCommand(inbox, secret, { action: 'focus', window: id });
        await until(() => fs.readdirSync(inbox).length === 0, 10_000);
        check('the chat was asked to come forward', fs.readdirSync(inbox).length === 0);
        sendCommand(inbox, 'b'.repeat(64), { action: 'queue', window: id, text: 'forged task' });
        await until(() => fs.readdirSync(inbox).length === 0, 10_000);
        await wait(3000);
        check('a task not signed with the secret was ignored', !now().recent.some((r) => r.task === 'forged task'));
    } finally {
        // Only what this test started: the VS Code running on this temporary folder.
        try {
            execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
        } catch {
            // Already gone.
        }
        await wait(1500);
        try {
            execFileSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${path.basename(top)}*' -and $_.Name -eq 'Code.exe' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -Confirm:$false }`], { stdio: 'ignore' });
        } catch {
            // Nothing left.
        }
    }
}

main()
    .catch((error) => check('the test itself', false, error.message))
    .finally(async () => {
        await wait(1000);
        fs.rmSync(top, { recursive: true, force: true, maxRetries: 8, retryDelay: 400 });
        for (const r of results) {
            console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`);
        }
        console.log(`E2E ${results.filter((r) => r.ok).length} of ${results.length} passed`);
        process.exit(results.every((r) => r.ok) ? 0 : 1);
    });
