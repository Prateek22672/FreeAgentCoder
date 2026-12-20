import { execFile, spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { archiveName, archiveProject, backfillArchives, writeIndex } from './archive';
import { gateMarkdown, gateScenarios, scoreReports, type ReportWithTranscripts } from './gate';
import { grade, projectRoot, totals } from './grade';
import { jobFile, writeJob, type ReleaseResult } from './job';
import { compareReports, exitCode, pickBaseline, ran, reportMarkdown, scenarioPassed, type ReleaseReport, type ScenarioReport } from './report';
import { SCENARIOS, type Scenario } from './scenarios';

/**
 * The release check: every scenario in SCENARIOS run by the real agent with
 * the person's own keys, each in a fresh folder and a VS Code window of its
 * own, then graded and compared with the last release.
 *
 *   npm run release-check                        build, then run every scenario
 *   npm run release-check -- --only landing      one scenario (comma-separate more)
 *   npm run release-check -- --pool              on the shared free-trial pool only, not this computer's own keys
 *   node dist/release-check.js --vsix freeagentcoder-0.6.5.vsix   the packaged extension
 *   node dist/release-check.js --installed       the extension installed in VS Code
 *   node dist/release-check.js --schedule 02:30  every night at 02:30 (Windows)
 *   node dist/release-check.js --unschedule
 *   node dist/release-check.js --index         zip earlier runs' projects and rebuild reports/index.html, nothing run
 *   npm run release-check -- --gate [--against <runId,…>]   the quality gate's tasks, scored on the gate (gate.ts)
 *   node dist/release-check.js --score <runId,…> [--against <runId,…>]   score earlier runs on the gate, nothing run
 *
 * Reports go to My Projects/fac-tests/release-check/reports (or --out; runs in fac-tests/runs), with each scenario's project zipped beside its
 * transcript and screenshots, and reports/index.html listing every run; it exits
 * with 1 when a scenario failed or something got worse than the last release.
 */

const EXTENSION = path.resolve(__dirname, '..');
const TASK_NAME = 'FreeAgentCoder release check';
/**
 * Every test lives in one folder beside the repository (My Projects/fac-tests): the runs, and the gallery of reports,
 * pictures and zipped projects, so old runs can be deleted knowing their results are kept (the owner, 5 Dec 2026).
 * Not inside the repository: an agent working in a run folder must not find this repository's git.
 */
const TESTS = process.env.FAC_TESTS ?? path.resolve(EXTENSION, '..', '..', 'fac-tests');
/** What the package ships (see .vscodeignore): a scenario's window runs a copy of exactly this. */
const SHIPPED = ['package.json', 'README.md', 'CHANGELOG.md', 'LICENSE', 'SUPPORT.md', 'dist/extension.js', 'dist/pdf.js', 'dist/ocr.js', 'dist/ocr-worker.js', 'dist/webview.js', 'dist/webview.css', 'dist/fonts', 'media'];

interface Options {
    only?: string[];
    installed: boolean;
    vsix?: string;
    code: string;
    out: string;
    runs: string;
    baseline?: string;
    keep: boolean;
    /** Only the shared free-trial pool: the person's own keys stay out of the measurement. */
    pool: boolean;
    /** Only zip earlier runs' projects and rebuild the index page. */
    index: boolean;
    /** Run the quality gate's tasks (gate.ts), with the front-end app that ran least recently. */
    gate: boolean;
    /** Only score these earlier runs against the gate, nothing run. */
    score?: string[];
    /** The runs a gate score is compared with. */
    against?: string[];
}

function parse(argv: string[]): Options & { schedule?: string; unschedule: boolean } {
    const value = (flag: string) => {
        const at = argv.indexOf(flag);
        return at === -1 ? undefined : argv[at + 1];
    };
    const runs = path.join(TESTS, 'runs');
    const vsix = value('--vsix');
    return {
        only: value('--only')?.split(',').map((s) => s.trim()).filter(Boolean),
        installed: argv.includes('--installed'),
        vsix: vsix ? path.resolve(vsix) : undefined,
        code: value('--code') ?? 'code',
        out: value('--out') ?? path.join(TESTS, 'release-check'),
        runs: value('--runs') ?? runs,
        baseline: value('--baseline'),
        keep: argv.includes('--keep'),
        pool: argv.includes('--pool'),
        index: argv.includes('--index'),
        gate: argv.includes('--gate'),
        score: list(value('--score')),
        against: list(value('--against')),
        schedule: value('--schedule'),
        unschedule: argv.includes('--unschedule'),
    };
}

function list(text: string | undefined): string[] | undefined {
    const items = text?.split(',').map((s) => s.trim()).filter(Boolean);
    return items?.length ? items : undefined;
}

/** A saved report with each scenario's transcript, for the gate's fairness reading. */
async function loadReport(reports: string, runId: string): Promise<ReportWithTranscripts> {
    const report = JSON.parse(await fs.readFile(path.join(reports, `${runId}.json`), 'utf8')) as ReleaseReport;
    const transcripts: Record<string, string> = {};
    for (const scenario of report.scenarios) {
        if (scenario.transcript) {
            transcripts[scenario.id] = await fs.readFile(path.join(reports, scenario.transcript), 'utf8').catch(() => '');
        }
    }
    return { report, transcripts };
}

/** Scores `runs` (and `against`, when given) on the gate; writes gate-<runs>.md beside the reports. */
async function writeGate(reports: string, runs: string[], against: string[] | undefined): Promise<string> {
    const now = scoreReports(await Promise.all(runs.map((id) => loadReport(reports, id))));
    const before = against ? scoreReports(await Promise.all(against.map((id) => loadReport(reports, id)))) : undefined;
    const markdown = gateMarkdown({ now, nowRuns: runs, before, beforeRuns: against });
    const file = path.join(reports, `gate-${runs.join('+')}.md`);
    await fs.writeFile(file, markdown, 'utf8');
    console.log(`\n${markdown}\nGate: ${file}`);
    return file;
}

/** Folders above `dir` whose node_modules a project inside it would quietly use. */
async function leakyParents(dir: string): Promise<string[]> {
    const found: string[] = [];
    for (let at = path.dirname(path.resolve(dir)); ; at = path.dirname(at)) {
        if (await fs.stat(path.join(at, 'node_modules')).then(() => true, () => false)) {
            found.push(path.join(at, 'node_modules'));
        }
        if (path.dirname(at) === at) {
            return found;
        }
    }
}

function quote(arg: string): string {
    return /[\s"&|<>^]/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg;
}

function run(file: string, args: string[]): Promise<void> {
    return new Promise((resolve, reject) => execFile(file, args, { windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (error, _out, stderr) => (error ? reject(new Error(stderr || error.message)) : resolve())));
}

/**
 * The extension a scenario's window runs, in a folder of its own. VS Code keeps
 * one development window per extension folder and reuses it, folder and all:
 * run from the source folder, the check reloaded the development window a
 * person already had open, and every later scenario would reload the last one.
 */
async function prepareHost(options: Options, hosts: string, id: string): Promise<string> {
    const host = path.join(hosts, id);
    await fs.rm(host, { recursive: true, force: true });
    await fs.mkdir(host, { recursive: true });
    if (options.vsix) {
        const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
        await run(tar, ['-xf', options.vsix, '-C', host]);
        return path.join(host, 'extension');
    }
    for (const item of SHIPPED) {
        const from = path.join(EXTENSION, item);
        if (await fs.stat(from).then(() => true, () => false)) {
            await fs.cp(from, path.join(host, item), { recursive: true, filter: (source) => !/[\\/]screenshots([\\/]|$)|\.map$/.test(source) });
        }
    }
    return host;
}

/** Opens `folder` in a new window running `extension`, or the installed extension when there is none. */
function openWindow(options: Options, folder: string, extension: string | undefined): void {
    const args = ['--new-window', '--skip-welcome', '--skip-release-notes', '--disable-workspace-trust', ...(extension ? [`--extensionDevelopmentPath=${extension}`] : []), folder];
    // `code` is a .cmd on Windows, which only a shell runs.
    const child = spawn(process.platform === 'win32' ? [options.code, ...args].map(quote).join(' ') : options.code, process.platform === 'win32' ? [] : args, {
        shell: process.platform === 'win32',
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
    });
    child.unref();
}

/** Whether a window took the job (it deletes the job file) within `ms`. */
async function taken(ms: number): Promise<boolean> {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) {
        if (!(await fs.stat(jobFile()).then(() => true, () => false))) {
            return true;
        }
        await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
    return false;
}

async function waitFor(file: string, ms: number): Promise<ReleaseResult | undefined> {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) {
        const result = await fs
            .readFile(file, 'utf8')
            .then((text) => JSON.parse(text) as ReleaseResult)
            .catch(() => undefined);
        if (result) {
            return result;
        }
        await new Promise((resolve) => setTimeout(resolve, 3_000));
    }
    return undefined;
}

async function runScenario(options: Options, runId: string, scenario: Scenario, reports: string): Promise<{ report: ScenarioReport; version?: string }> {
    const folder = path.join(options.runs, runId, scenario.id);
    await fs.rm(folder, { recursive: true, force: true });
    await fs.mkdir(folder, { recursive: true });
    for (const [file, content] of Object.entries(scenario.seed ?? {})) {
        await fs.mkdir(path.dirname(path.join(folder, file)), { recursive: true });
        await fs.writeFile(path.join(folder, file), content.startsWith('base64:') ? Buffer.from(content.slice(7), 'base64') : Buffer.from(content, 'utf8'));
    }
    const resultFile = path.join(reports, runId, `${scenario.id}.result.json`);
    await fs.mkdir(path.dirname(resultFile), { recursive: true });
    await writeJob({ runId, scenario: scenario.id, title: scenario.title, folder, prompts: scenario.prompts, continues: scenario.continues, minutes: scenario.minutes, resultFile, ...(options.pool ? { keys: 'pool' as const } : {}) });
    console.log(`\n▶ ${scenario.title}\n  ${folder}`);
    const extension = options.installed ? undefined : await prepareHost(options, path.join(options.out, 'hosts', runId), scenario.id);
    // A window takes its job within seconds of opening. One once closed before it did, so a second window is opened.
    let started = false;
    for (let attempt = 0; attempt < 2 && !started; attempt++) {
        openWindow(options, folder, extension);
        started = await taken(120_000);
    }
    // The window stops the agent at the scenario's time limit; a few minutes more covers the window opening and closing.
    const result = started ? await waitFor(resultFile, (scenario.minutes + 6) * 60_000) : undefined;
    const base = { id: scenario.id, title: scenario.title, screenshots: [] as string[], approvals: [] as string[] };
    if (!result) {
        return {
            report: {
                ...base,
                ...totals([]),
                passed: false,
                checks: [],
                turns: 0,
                timedOut: false,
                error: started
                    ? 'the VS Code window started the scenario but never reported back; its transcript is lost. Check the window for an error.'
                    : 'no VS Code window started the scenario, twice. If VS Code asked whether to trust the folder, trust its parent folder once; is `code` on the PATH?',
            },
        };
    }
    const transcript = path.join(reports, runId, `${scenario.id}.md`);
    await fs.writeFile(transcript, `# ${scenario.title}\n${result.transcript}\n`, 'utf8');
    console.log('  graded…');
    const { checks, screenshots } = await grade({ root: await projectRoot(folder), scenario, result, shots: path.join(reports, runId) });
    const report: ScenarioReport = {
        ...base,
        ...totals(result.turns),
        checks,
        turns: result.turns.length,
        approvals: result.approvals,
        timedOut: result.timedOut,
        error: result.error,
        screenshots: screenshots.map((file) => path.relative(reports, file)),
        transcript: path.relative(reports, transcript),
        files: new Set(result.turns.flatMap((t) => t.filesChanged)).size,
        passed: false,
    };
    // A scenario that never ran passes nothing, whatever its checks say about zero tokens.
    report.passed = ran(report) && scenarioPassed(report);
    for (const check of checks) {
        console.log(`  ${check.passed ? '✓' : check.warn ? '⚠' : '✕'} ${check.label}${check.passed ? '' : ` — ${(check.detail ?? '').split('\n')[0]}`}`);
    }
    // The project as the agent left it, kept with the report (the run folder can be cleared; the zip stays).
    const zip = await archiveProject(folder, archiveName(reports, runId, scenario.id));
    console.log(zip ? `  saved: ${zip}` : '  the project could not be zipped; it is still in its folder');
    return { report, version: result.version };
}

async function earlierReports(reports: string, runId: string): Promise<ReleaseReport[]> {
    const out: ReleaseReport[] = [];
    for (const name of await fs.readdir(reports).catch(() => [] as string[])) {
        if (name.endsWith('.json') && name !== `${runId}.json`) {
            const report = await fs
                .readFile(path.join(reports, name), 'utf8')
                .then((text) => JSON.parse(text) as ReleaseReport)
                .catch(() => undefined);
            if (report?.scenarios) {
                out.push(report);
            }
        }
    }
    return out;
}

function schtasks(args: string[]): Promise<string> {
    return new Promise((resolve, reject) => execFile('schtasks', args, { windowsHide: true }, (error, stdout, stderr) => (error ? reject(new Error(stderr || error.message)) : resolve(stdout))));
}

async function schedule(at: string | undefined, remove: boolean): Promise<void> {
    if (process.platform !== 'win32') {
        console.log(`Add a cron line instead:\n  30 2 * * * cd ${quote(EXTENSION)} && npm run release-check >> ~/.freeagentcoder/release-check/nightly.log 2>&1`);
        return;
    }
    if (remove) {
        console.log(await schtasks(['/Delete', '/TN', TASK_NAME, '/F']));
        return;
    }
    if (!at || !/^\d{2}:\d{2}$/.test(at)) {
        throw new Error('Give the time as HH:MM, e.g. --schedule 02:30');
    }
    const log = path.join(TESTS, 'release-check', 'nightly.log');
    await fs.mkdir(path.dirname(log), { recursive: true });
    const command = `cmd /c "cd /d ${quote(EXTENSION)} && npm run release-check >> ${quote(log)} 2>&1"`;
    console.log(await schtasks(['/Create', '/SC', 'DAILY', '/TN', TASK_NAME, '/TR', command, '/ST', at, '/F']));
    console.log(`Every night at ${at}, while you are signed in. Log: ${log}`);
}

/** The owner's bar, shown at the top of the index page: ChatGPT's 1 Dash Gram desk, from the repo's references. */
async function references(): Promise<{ label: string; file: string }[]> {
    const dir = path.join(EXTENSION, '..', 'docs', 'research', 'design_references', 'dashboards-2026-11-15');
    const out: { label: string; file: string }[] = [];
    for (const page of ['dashboard', 'inventory', 'billing', 'pricing']) {
        const file = path.join(dir, `00-chatgpt-1dashgram-${page}.png`);
        if (await fs.access(file).then(() => true, () => false)) {
            out.push({ label: `ChatGPT · ${page}`, file });
        }
    }
    return out;
}

async function main(): Promise<number> {
    const options = parse(process.argv.slice(2));
    if (options.schedule || options.unschedule) {
        await schedule(options.schedule, options.unschedule);
        return 0;
    }
    if (options.index) {
        const reports = path.join(options.out, 'reports');
        const made = await backfillArchives(reports, options.runs);
        const page = await writeIndex(reports, options.runs, await references());
        console.log(`Zipped ${made} earlier project${made === 1 ? '' : 's'}. Every run: ${page}`);
        return 0;
    }
    if (options.score) {
        await writeGate(path.join(options.out, 'reports'), options.score, options.against);
        return 0;
    }
    if (options.gate) {
        const lastRun: Record<string, string> = {};
        for (const report of await earlierReports(path.join(options.out, 'reports'), '')) {
            for (const s of report.scenarios) {
                lastRun[s.id] = [lastRun[s.id] ?? '', report.startedAt].sort().pop()!;
            }
        }
        options.only = gateScenarios(lastRun);
    }
    const unset = SCENARIOS.filter((s) => s.needs && !process.env[s.needs]);
    const scenarios = SCENARIOS.filter((s) => (!options.only || options.only.includes(s.id)) && !unset.includes(s));
    for (const s of unset.filter((s) => options.only?.includes(s.id))) {
        console.log(`Skipped ${s.id}: set ${s.needs} first.`);
    }
    if (!scenarios.length) {
        throw new Error(`No scenario called ${options.only?.join(', ')}. There are: ${SCENARIOS.map((s) => s.id).join(', ')}.`);
    }
    const startedAt = new Date();
    // Local time, as the person reads it: 2026-10-24T02-30.
    const runId = new Date(startedAt.getTime() - startedAt.getTimezoneOffset() * 60_000).toISOString().slice(0, 16).replace(/:/g, '-');
    const reports = path.join(options.out, 'reports');
    await fs.mkdir(reports, { recursive: true });
    const notes: string[] = [];
    const leaks = await leakyParents(path.join(options.runs, runId));
    if (leaks.length) {
        notes.push(`node_modules above the test folders (${leaks.join(', ')}) can make a missing dependency look installed; pass --runs with a folder that has none above it.`);
    }
    notes.push(options.installed ? 'Ran the extension installed in VS Code.' : options.vsix ? `Ran ${path.basename(options.vsix)}.` : 'Ran this build of the extension.');
    console.log(`Each scenario opens a VS Code window of its own ("[Extension Development Host] ${scenarios[0]!.id}" and so on), which closes by itself when the scenario is done.`);
    const ran: ScenarioReport[] = [];
    let version = '';
    try {
        for (const scenario of scenarios) {
            const { report, version: seen } = await runScenario(options, runId, scenario, reports);
            version ||= seen ?? '';
            ran.push(report);
        }
    } finally {
        if (!options.keep) {
            await fs.rm(path.join(options.out, 'hosts', runId), { recursive: true, force: true, maxRetries: 3, retryDelay: 1000 }).catch(() => undefined);
        }
    }
    version ||= String(JSON.parse(await fs.readFile(path.join(EXTENSION, 'package.json'), 'utf8')).version);
    const report: ReleaseReport = { runId, version, startedAt: startedAt.toISOString(), finishedAt: new Date().toISOString(), scenarios: ran, changes: [], notes };
    const baseline = options.baseline
        ? (JSON.parse(await fs.readFile(options.baseline, 'utf8')) as ReleaseReport)
        : pickBaseline(version, await earlierReports(reports, runId), ran.map((s) => s.id));
    if (baseline) {
        report.baseline = { runId: baseline.runId, version: baseline.version };
        report.changes = compareReports(report, baseline);
    }
    const markdown = reportMarkdown(report);
    await fs.writeFile(path.join(reports, `${runId}.json`), JSON.stringify(report, null, 2), 'utf8');
    await fs.writeFile(path.join(reports, `${runId}.md`), markdown, 'utf8');
    await fs.writeFile(path.join(reports, 'latest.md'), markdown, 'utf8');
    console.log(`\n${markdown.split('\n## ')[0]}`);
    for (const change of report.changes) {
        console.log(`${change.kind === 'regression' ? 'Worse' : 'Better'} · ${change.scenario}: ${change.text}`);
    }
    console.log(`\nReport: ${path.join(reports, `${runId}.md`)}`);
    const page = await writeIndex(reports, options.runs, await references()).catch(() => undefined);
    if (page) {
        console.log(`Every run: ${page}`);
    }
    if (options.gate || options.against) {
        await writeGate(reports, [runId], options.against);
    }
    return exitCode(report);
}

main().then(
    (code) => process.exit(code),
    (error: unknown) => {
        console.error(error instanceof Error ? error.message : error);
        process.exit(2);
    },
);
