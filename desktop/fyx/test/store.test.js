'use strict';

// The Microsoft Store pieces: starting with Windows through the package's startup task, "Report this answer", and the
// voice download that shows its size, can be cancelled and leaves no half file.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const startup = require('../lib/startupTask');
const report = require('../lib/report');
const voice = require('../lib/voice');

test('startup task: the script only ever carries the fixed task id and a known action', () => {
    const text = startup.script('enable');
    assert.match(text, /GetAsync\('FyxStartup'\)/);
    assert.match(text, /'enable' -eq 'enable'/);
    assert.throws(() => startup.script("x'; Remove-Item C:\\ -Recurse; '"), /Unknown startup action/);
    // Encoded as PowerShell expects: UTF-16LE in base64.
    assert.strictEqual(Buffer.from(startup.encode('hi'), 'base64').toString('utf16le'), 'hi');
});

test('startup task: what Windows answers becomes what Settings shows', () => {
    assert.deepStrictEqual(startup.parse('noise\r\nSTATE Enabled\r\n'), { state: 'Enabled' });
    assert.deepStrictEqual(startup.parse('ERROR Element not found.'), { error: 'Element not found.' });
    assert.ok(startup.parse('').error);
    assert.ok(startup.parse('STATE Sideways').error);
    assert.deepStrictEqual(startup.view({ state: 'Enabled' }), { known: true, on: true, canToggle: true });
    assert.deepStrictEqual(startup.view({ state: 'Disabled' }), { known: true, on: false, canToggle: true });
    // Turned off by the person in Windows: Fyx cannot turn it back on, so it must not offer a switch.
    const byUser = startup.view({ state: 'DisabledByUser' });
    assert.strictEqual(byUser.canToggle, false);
    assert.ok(byUser.why);
    assert.strictEqual(startup.view({ state: 'EnabledByPolicy' }).canToggle, false);
    // Outside a package (or any failure): not known, so no switch either.
    assert.deepStrictEqual(startup.view({ error: 'no identity' }).known, false);
});

test('startup task: set() asks for the right action and reports what Windows says after', async () => {
    const asked = [];
    const task = startup.createStartupTask({ run: async (action) => (asked.push(action), action === 'enable' ? 'STATE Enabled' : 'STATE Disabled') });
    assert.strictEqual((await task.set(true)).on, true);
    assert.strictEqual((await task.set(false)).on, false);
    assert.strictEqual((await task.read()).on, false);
    assert.deepStrictEqual(asked, ['enable', 'disable', 'read']);
    assert.strictEqual(task.last().known, true);
});

test('report: only the question, answer, reason, note and version, clipped to what the site keeps', () => {
    const made = report.reportBody({ question: ' q ', answer: 'a'.repeat(5000), reason: 'wrong', note: '', version: '0.8.67', settings: { secret: 1 } });
    assert.deepStrictEqual(Object.keys(made.body).sort(), ['answer', 'note', 'question', 'reason', 'version']);
    assert.strictEqual(made.body.question, 'q');
    assert.strictEqual(made.body.answer.length, report.LIMITS.answer);
    assert.ok(report.reportBody({ question: 'q', answer: 'a', reason: 'spam' }).error);
    assert.ok(report.reportBody({ question: '', answer: 'a', reason: 'other' }).error);
});

test('report: sent once to the site, and every outcome is said in words', async () => {
    const calls = [];
    const ok = await report.sendReport('https://site.test', { question: 'q', answer: 'a', reason: 'harmful', note: 'n', version: '1' }, async (url, init) => (calls.push({ url, body: JSON.parse(init.body) }), { ok: true, status: 200 }));
    assert.strictEqual(ok.ok, true);
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(calls[0].url, 'https://site.test/api/fyx/report');
    assert.deepStrictEqual(calls[0].body, { question: 'q', answer: 'a', reason: 'harmful', note: 'n', version: '1' });
    assert.strictEqual((await report.sendReport('https://s', { question: 'q', answer: 'a', reason: 'other' }, async () => ({ ok: false, status: 429 }))).ok, false);
    assert.strictEqual((await report.sendReport('https://s', { question: 'q', answer: 'a', reason: 'other' }, async () => ({ ok: false, status: 503 }))).ok, false);
    const offline = await report.sendReport('https://s', { question: 'q', answer: 'a', reason: 'other' }, async () => {
        throw new Error('offline');
    });
    assert.strictEqual(offline.ok, false);
    // Nothing goes out when the reason is missing.
    let sent = false;
    await report.sendReport('https://s', { question: 'q', answer: 'a' }, async () => ((sent = true), { ok: true }));
    assert.strictEqual(sent, false);
});

/** A fake download: each file in chunks, slowly enough to cancel part way. */
function fakeHub({ slow = 0, model = 400 } = {}) {
    const seen = [];
    const fetcher = async (url, { signal }) => {
        seen.push(url);
        const size = url.endsWith('.onnx') ? model : 30;
        const chunk = Buffer.alloc(10, 1);
        const body = (async function* () {
            for (let sent = 0; sent < size; sent += chunk.length) {
                if (slow) {
                    await new Promise((resolve) => setTimeout(resolve, slow));
                }
                if (signal.aborted) {
                    throw Object.assign(new Error('aborted'), { name: 'AbortError' });
                }
                yield chunk;
            }
        })();
        return { ok: true, status: 200, headers: { get: (h) => (h === 'content-length' ? String(size) : null) }, body };
    };
    return { fetcher, seen };
}

const listAll = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map(String) : []);

test('voice download: says its size before starting, then every part lands whole, with progress', async () => {
    assert.ok(voice.DOWNLOAD_MB >= 150 && voice.DOWNLOAD_MB <= 160);
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fyx-voice-'));
    const { fetcher, seen } = fakeHub();
    const progress = [];
    const out = await voice.fetchModel({ folder, fetcher, onProgress: (p) => progress.push(p.percent) });
    assert.deepStrictEqual(out, { ok: true });
    assert.strictEqual(seen.length, voice.PARTS.length);
    assert.ok(seen.every((u) => u.startsWith('https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/')));
    assert.strictEqual(progress.at(-1), 100);
    assert.ok(progress.every((p, i) => i === 0 || p >= progress[i - 1]), 'progress only goes up');
    const files = listAll(folder);
    assert.ok(files.some((f) => f.endsWith('model_fp16.onnx')));
    assert.ok(!files.some((f) => f.endsWith('.partial')));
    fs.rmSync(folder, { recursive: true, force: true });
});

test('voice download: Cancel stops it, leaves no half file, and it can be tried again', async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fyx-voice-'));
    const slow = fakeHub({ slow: 5, model: 2000 });
    const going = voice.fetchModel({ folder, fetcher: slow.fetcher });
    assert.strictEqual(voice.downloading(), true);
    // A second press while it runs joins the same download rather than starting another.
    assert.strictEqual(voice.fetchModel({ folder, fetcher: slow.fetcher }), going);
    await new Promise((resolve) => setTimeout(resolve, 120));
    assert.strictEqual(voice.cancelDownload(), true);
    assert.deepStrictEqual(await going, { cancelled: true });
    assert.strictEqual(voice.downloading(), false);
    assert.ok(!listAll(folder).some((f) => f.endsWith('.partial') || f.endsWith('.onnx')), 'nothing half done is left');
    // Tried again, it completes.
    const again = await voice.fetchModel({ folder, fetcher: fakeHub().fetcher });
    assert.deepStrictEqual(again, { ok: true });
    assert.ok(listAll(folder).some((f) => f.endsWith('model_fp16.onnx')));
    assert.strictEqual(voice.cancelDownload(), false);
    fs.rmSync(folder, { recursive: true, force: true });
});

test('voice download: a part that stops short is thrown away, never kept as if whole', async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fyx-voice-'));
    const short = async () => ({ ok: true, status: 200, headers: { get: () => '100' }, body: (async function* () { yield Buffer.alloc(10); })() });
    await assert.rejects(voice.fetchModel({ folder, fetcher: short }), /part way/);
    assert.deepStrictEqual(listAll(folder).filter((f) => /\.(json|onnx|partial)$/.test(f)), []);
    fs.rmSync(folder, { recursive: true, force: true });
});
