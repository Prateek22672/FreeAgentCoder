// Turns the release check's own reports into lib/releaseHistory.json, which the
// admin Versions page reads:
//
//     node apps/brain/scripts/release-history.mjs
//
// Reads %USERPROFILE%/.freeagentcoder/release-check/reports/*.json. Only what the
// charts need is kept: version, run, date and, per scenario, its id, title,
// result, tokens, minutes, steps, pauses, whether it ran out of time, and each
// check's label and result. Never `detail`, paths, screenshots or transcripts,
// because they can hold what the agent saw on this computer.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// Every test lives in My Projects/fac-tests, beside the repository (5 Dec 2026); the old home folder is still read.
const tests = process.env.FAC_TESTS ?? path.join(here, '..', '..', '..', '..', 'fac-tests');
const reports = [path.join(tests, 'release-check', 'reports'), path.join(homedir(), '.freeagentcoder', 'release-check', 'reports')].find((p) => existsSync(p)) ?? path.join(tests, 'release-check', 'reports');
const target = path.join(here, '..', 'lib', 'releaseHistory.json');

const PATHLIKE = /[a-z]:[\\/]|\\\\|\/(?:users|home)\//i;
const text = (value, what) => {
    const clean = String(value ?? '').trim();
    // A label is written by the release check itself; if one ever holds a path, stop rather than publish it.
    if (PATHLIKE.test(clean)) throw new Error(`${what} looks like it holds a path: ${clean}`);
    return clean;
};
const count = (value) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : 0);

if (!existsSync(reports)) {
    console.log(`No reports at ${reports}. Left ${path.basename(target)} as it was.`);
    process.exit(0);
}

const runs = readdirSync(reports)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .flatMap((name) => {
        const report = JSON.parse(readFileSync(path.join(reports, name), 'utf8'));
        if (!report.version || !Array.isArray(report.scenarios)) {
            console.log(`Skipped ${name}: no version or scenarios`);
            return [];
        }
        return [
            {
                runId: text(report.runId || name.replace(/\.json$/, ''), 'runId'),
                version: text(report.version, 'version'),
                date: text(report.startedAt, 'startedAt'),
                scenarios: report.scenarios.map((scenario) => ({
                    id: text(scenario.id, 'scenario id'),
                    title: text(scenario.title, 'scenario title'),
                    passed: scenario.passed === true,
                    tokens: count(scenario.tokens),
                    minutes: count(scenario.minutes),
                    steps: count(scenario.steps),
                    pauses: count(scenario.pauses),
                    timedOut: scenario.timedOut === true,
                    checks: (scenario.checks ?? []).map((check) => ({ label: text(check.label, 'check label'), passed: check.passed === true })),
                })),
            },
        ];
    });

writeFileSync(target, `${JSON.stringify({ runs }, null, 2)}\n`);
console.log(`${runs.length} runs from ${reports}`);
for (const run of runs) console.log(`  ${run.runId}  ${run.version}  ${run.scenarios.length} scenario(s), ${run.scenarios.filter((s) => s.passed).length} passed`);
