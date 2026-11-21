import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import type { ReleaseReport, ScenarioReport } from './report';

/**
 * Every release-check run kept and shown in one place (the owner, 21 Nov: "save every test output and its files made,
 * as full or zip, and show me"): each scenario's project is zipped beside its report, without node_modules and .git,
 * and reports/index.html lists every run, newest first, with its numbers, checks, screenshots, transcript and zip.
 * A plain local page: no server, no upload, nothing leaves this computer.
 */

/** Folders that are installed or generated, never the work itself. */
const LEFT_OUT = ['node_modules', '.git', '.vite', '.next', '.turbo', 'coverage', '.freeagentcoder'];

function tarPath(): string {
    return process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
}

async function exists(file: string): Promise<boolean> {
    return fs.access(file).then(
        () => true,
        () => false,
    );
}

/** Zips a scenario's project folder (bsdtar writes a .zip from its name), leaving out installed and generated folders. */
export async function archiveProject(folder: string, zip: string): Promise<string | undefined> {
    if (!(await exists(folder))) {
        return undefined;
    }
    await fs.mkdir(path.dirname(zip), { recursive: true });
    await fs.rm(zip, { force: true });
    const args = ['-a', '-c', '-f', zip, ...LEFT_OUT.flatMap((name) => ['--exclude', name]), '-C', folder, '.'];
    const ok = await new Promise<boolean>((resolve) => {
        execFile(tarPath(), args, { windowsHide: true, maxBuffer: 16 * 1024 * 1024, timeout: 300_000 }, (error) => resolve(!error));
    });
    return ok && (await exists(zip)) ? zip : undefined;
}

/** The zip's name for a scenario of a run, inside that run's report folder. */
export function archiveName(reports: string, runId: string, scenario: string): string {
    return path.join(reports, runId, `${scenario}-project.zip`);
}

/** Zips the project of every saved run that has its folder and no zip yet; returns how many were made. */
export async function backfillArchives(reports: string, runs: string): Promise<number> {
    let made = 0;
    for (const report of await allReports(reports)) {
        for (const scenario of report.scenarios) {
            const zip = archiveName(reports, report.runId, scenario.id);
            if (await exists(zip)) {
                continue;
            }
            if (await archiveProject(path.join(runs, report.runId, scenario.id), zip)) {
                made++;
            }
        }
    }
    return made;
}

async function allReports(reports: string): Promise<ReleaseReport[]> {
    const out: ReleaseReport[] = [];
    for (const name of await fs.readdir(reports).catch(() => [] as string[])) {
        if (!/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}\.json$/.test(name)) {
            continue;
        }
        const report = await fs
            .readFile(path.join(reports, name), 'utf8')
            .then((text) => JSON.parse(text) as ReleaseReport)
            .catch(() => undefined);
        if (report?.scenarios) {
            out.push(report);
        }
    }
    return out.sort((a, b) => b.runId.localeCompare(a.runId));
}

const esc = (text: unknown) =>
    String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

/** A path inside reports/ as a link from index.html there. */
const href = (relative: string) => relative.split(path.sep).join('/').split('/').map(encodeURIComponent).join('/');

/** An absolute path on this computer as a link the browser opens. */
const fileUrl = (absolute: string) => `file:///${absolute.split(path.sep).join('/').split('/').map(encodeURIComponent).join('/').replace(/^([A-Za-z])%3A/, '$1:')}`;

function tokens(n: number): string {
    return n >= 1_000_000 ? `${(n / 1_000_000).toFixed(2)}M` : `${Math.round(n / 1000)}K`;
}

function scenarioHtml(report: ReleaseReport, s: ScenarioReport, reports: string, runs: string, zips: Set<string>): string {
    const zip = path.relative(reports, archiveName(reports, report.runId, s.id));
    const folder = path.join(runs, report.runId, s.id);
    const checks = s.checks
        .map((c) => `<li class="${c.passed ? 'ok' : c.warn ? 'warn' : 'bad'}"><span>${c.passed ? '✓' : c.warn ? '⚠' : '✕'}</span> ${esc(c.label)}${c.passed || !c.detail ? '' : `<small>${esc(c.detail.split('\n')[0]!.slice(0, 300))}</small>`}</li>`)
        .join('');
    const shots = s.screenshots
        .map((shot) => `<a href="${href(shot)}"><img src="${href(shot)}" alt="${esc(path.basename(shot))}" loading="lazy"></a>`)
        .join('');
    const links = [
        s.transcript ? `<a href="${href(s.transcript)}">Transcript</a>` : '',
        zips.has(zip) ? `<a href="${href(zip)}">Project (zip)</a>` : '',
        `<a href="${esc(fileUrl(folder))}">Project folder</a>`,
    ]
        .filter(Boolean)
        .join(' · ');
    return `<article class="scenario">
  <header><h3>${esc(s.title)}</h3><span class="pill ${s.passed ? 'ok' : 'bad'}">${s.passed ? 'PASS' : 'FAIL'}</span></header>
  <dl class="numbers">
    <div><dt>Tokens</dt><dd>${tokens(s.tokens)}</dd></div><div><dt>Minutes</dt><dd>${s.minutes}</dd></div><div><dt>Steps</dt><dd>${s.steps}</dd></div>
    <div><dt>Requests</dt><dd>${s.requests ?? '—'}</dd></div><div><dt>Pauses</dt><dd>${s.pauses}</dd></div><div><dt>Files</dt><dd>${s.files ?? '—'}</dd></div>
  </dl>
  <p class="models">${esc((s.models ?? []).join(' · ') || 'no model recorded')}</p>
  ${s.error ? `<p class="error">${esc(s.error)}</p>` : ''}
  <ul class="checks">${checks}</ul>
  ${shots ? `<div class="shots">${shots}</div>` : ''}
  <p class="links">${links}</p>
</article>`;
}

/** Writes reports/index.html from every saved run. */
export async function writeIndex(reports: string, runs: string, references: { label: string; file: string }[] = []): Promise<string> {
    const all = await allReports(reports);
    const zips = new Set<string>();
    for (const report of all) {
        for (const s of report.scenarios) {
            const zip = archiveName(reports, report.runId, s.id);
            if (await exists(zip)) {
                zips.add(path.relative(reports, zip));
            }
        }
    }
    const runsHtml = all
        .map((report) => {
            const passed = report.scenarios.filter((s) => s.passed).length;
            const changes = report.changes.length
                ? `<ul class="changes">${report.changes.map((c) => `<li class="${c.kind === 'regression' ? 'bad' : 'ok'}">${c.kind === 'regression' ? 'Worse' : 'Better'} · ${esc(c.scenario)}: ${esc(c.text)}</li>`).join('')}</ul>`
                : '';
            return `<section class="run" id="run-${esc(report.runId)}">
  <header><h2>${esc(report.runId.replace('T', ' ').replace(/-(\d{2})$/, ':$1'))}</h2><span>${esc(report.version)} · ${passed} of ${report.scenarios.length} passed${report.baseline ? ` · compared with ${esc(report.baseline.runId)}` : ''}</span></header>
  ${report.notes.length ? `<p class="notes">${report.notes.map(esc).join(' ')}</p>` : ''}
  ${changes}
  ${report.scenarios.map((s) => scenarioHtml(report, s, reports, runs, zips)).join('\n')}
</section>`;
        })
        .join('\n');
    const refs = references.length
        ? `<section class="refs"><h2>The bar</h2><div class="shots">${references.map((r) => `<a href="${esc(fileUrl(r.file))}"><img src="${esc(fileUrl(r.file))}" alt="${esc(r.label)}" loading="lazy"><span>${esc(r.label)}</span></a>`).join('')}</div></section>`
        : '';
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Release check runs</title>
<style>
  :root { --bg: #f3f5f1; --card: #fff; --ink: #18211c; --muted: #5d6a62; --line: #dbe1d8; --ok: #2c7a4d; --ok-bg: #e2efe6; --bad: #a8402c; --bad-bg: #f6e4de; --warn: #8a5d0c; --warn-bg: #f4ead4; color-scheme: light; }
  @media (prefers-color-scheme: dark) { :root { --bg: #111613; --card: #18201c; --ink: #e7ede8; --muted: #9daba3; --line: #2b3631; --ok: #7bc99b; --ok-bg: #17291f; --bad: #e79581; --bad-bg: #2e1a15; --warn: #e2bd6c; --warn-bg: #2c2415; color-scheme: dark; } }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--ink); font: 15px/1.5 'Segoe UI', system-ui, sans-serif; }
  main { max-width: 1180px; margin: 0 auto; padding: 24px 16px 64px; display: grid; gap: 28px; }
  h1 { margin: 0; font-size: 28px; } h2 { margin: 0; font-size: 20px; } h3 { margin: 0; font-size: 16px; }
  .lede { margin: 6px 0 0; color: var(--muted); }
  .run { display: grid; gap: 12px; }
  .run > header, .scenario > header { display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: baseline; justify-content: space-between; }
  .run > header span, .notes, .models { color: var(--muted); font-size: 13px; }
  .scenario { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 16px 18px; display: grid; gap: 10px; }
  .pill { padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; }
  .pill.ok, li.ok span { background: var(--ok-bg); color: var(--ok); } .pill.bad, li.bad span { background: var(--bad-bg); color: var(--bad); } li.warn span { background: var(--warn-bg); color: var(--warn); }
  .numbers { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 8px; margin: 0; }
  .numbers div { background: var(--bg); border-radius: 10px; padding: 8px 10px; } dt { font-size: 11px; text-transform: uppercase; letter-spacing: .1em; color: var(--muted); } dd { margin: 0; font-size: 18px; font-weight: 700; font-variant-numeric: tabular-nums; }
  .checks { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
  .checks li span { display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 6px; font-size: 12px; margin-right: 6px; }
  .checks small { display: block; color: var(--muted); margin: 2px 0 0 28px; word-break: break-word; }
  .changes { margin: 0; padding-left: 18px; } .changes .bad { color: var(--bad); } .changes .ok { color: var(--ok); }
  .error { color: var(--bad); margin: 0; }
  .shots { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr)); gap: 10px; }
  .shots a { display: grid; gap: 4px; color: var(--muted); font-size: 12px; text-decoration: none; }
  .shots img { width: 100%; height: auto; border: 1px solid var(--line); border-radius: 10px; background: var(--bg); }
  .links a, a { color: var(--ok); }
</style>
</head>
<body>
<main>
  <header><h1>Release check runs</h1><p class="lede">Every run of the release check on this computer, newest first: what it cost, what each check found, the screenshots, the transcript, and the project it built (zipped without node_modules). Rebuilt after every run; the files are in this folder.</p></header>
  ${refs}
  ${runsHtml || '<p>No runs yet.</p>'}
</main>
</body>
</html>
`;
    const file = path.join(reports, 'index.html');
    await fs.writeFile(file, html, 'utf8');
    return file;
}
