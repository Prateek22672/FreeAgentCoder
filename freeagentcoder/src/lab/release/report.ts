import type { CheckOutcome, Totals } from './grade';

/**
 * A release check's report, and what changed since the last release: a check
 * that passed and now fails, or a scenario that now needs far more tokens,
 * time or pauses for Continue, is a regression even when it still passes.
 */

export interface ScenarioReport extends Totals {
    id: string;
    title: string;
    passed: boolean;
    checks: CheckOutcome[];
    turns: number;
    approvals: string[];
    timedOut: boolean;
    error?: string;
    screenshots: string[];
    transcript?: string;
    /** Files the task's tools wrote, all turns together (absent in reports before 0.6.9). */
    files?: number;
}

export interface Change {
    scenario: string;
    kind: 'regression' | 'improvement';
    text: string;
}

export interface ReleaseReport {
    runId: string;
    version: string;
    startedAt: string;
    finishedAt: string;
    scenarios: ScenarioReport[];
    baseline?: { runId: string; version: string };
    changes: Change[];
    notes: string[];
}

/** Whether a scenario passed: every check that is not only a warning. */
export function scenarioPassed(report: Pick<ScenarioReport, 'checks' | 'timedOut' | 'error'>): boolean {
    return !report.error && !report.timedOut && report.checks.every((c) => c.passed || c.warn);
}

/** -1, 0 or 1, comparing "0.6.4" with "0.6.10". */
export function compareVersions(a: string, b: string): number {
    const pa = a.split(/[.-]/).map((n) => Number.parseInt(n, 10) || 0);
    const pb = b.split(/[.-]/).map((n) => Number.parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const d = (pa[i] ?? 0) - (pb[i] ?? 0);
        if (d) {
            return Math.sign(d);
        }
    }
    return 0;
}

/**
 * The report to compare with: the newest from the last release before this
 * version, else the newest earlier run; only one that ran at least one of the
 * same scenarios (a run of only the zip scenario says nothing about a portfolio).
 */
export function pickBaseline(version: string, earlier: ReleaseReport[], scenarios: string[]): ReleaseReport | undefined {
    const covered = (r: ReleaseReport) => r.scenarios.filter((s) => scenarios.includes(s.id) && !s.timedOut && ran(s)).length;
    const comparable = earlier.filter((r) => covered(r) > 0);
    // The run that covers the most of this one: a last release checked on one scenario of five made "nothing got worse"
    // true of one scenario, while a run of the same five, three days old, showed two that did.
    const most = Math.max(0, ...comparable.map(covered));
    const newestFirst = comparable.filter((r) => covered(r) === most).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    return newestFirst.find((r) => compareVersions(r.version, version) < 0) ?? newestFirst[0];
}

const TOKENS_SLACK = 50_000;
const MINUTES_SLACK = 3;

/**
 * Whether a scenario really ran: it has no error and took at least one step. The audit (9 Nov) found scenarios that
 * never ran shown with "✓ Within 1.5M tokens", and "Worse · 148K, up from 0K" against a run that never happened.
 */
export function ran(s: Pick<ScenarioReport, 'error' | 'steps' | 'tokens'>): boolean {
    return !s.error && (s.steps > 0 || s.tokens > 0);
}

export function compareReports(current: ReleaseReport, baseline: ReleaseReport): Change[] {
    const changes: Change[] = [];
    const was = `in ${baseline.version}`;
    for (const now of current.scenarios) {
        const before = baseline.scenarios.find((s) => s.id === now.id);
        // Compared only with a run that happened.
        if (!before || before.error || before.timedOut || !ran(before)) {
            continue;
        }
        const add = (kind: Change['kind'], text: string) => changes.push({ scenario: now.id, kind, text });
        for (const check of now.checks) {
            const old = before.checks.find((c) => c.label === check.label);
            if (old?.passed && !check.passed) {
                add('regression', `"${check.label}" now fails (it passed ${was})${check.detail ? `: ${check.detail.split('\n')[0]}` : ''}`);
            } else if (old && !old.passed && check.passed) {
                add('improvement', `"${check.label}" now passes (it failed ${was})`);
            }
        }
        if (now.error || now.timedOut) {
            add('regression', now.timedOut ? `it ran out of time (it finished ${was})` : `it did not run: ${now.error}`);
            continue;
        }
        if (now.tokens > before.tokens * 1.5 && now.tokens - before.tokens > TOKENS_SLACK) {
            add('regression', `${k(now.tokens)} tokens, up from ${k(before.tokens)} ${was}`);
        } else if (before.tokens > now.tokens * 1.5 && before.tokens - now.tokens > TOKENS_SLACK) {
            add('improvement', `${k(now.tokens)} tokens, down from ${k(before.tokens)} ${was}`);
        }
        if (now.minutes > before.minutes * 1.5 && now.minutes - before.minutes > MINUTES_SLACK) {
            add('regression', `${now.minutes} minutes, up from ${before.minutes} ${was}`);
        }
        if (now.pauses > before.pauses) {
            add('regression', `${now.pauses} pauses for Continue, up from ${before.pauses} ${was}`);
        }
    }
    return changes;
}

const k = (tokens: number) => (tokens >= 1_000_000 ? `${(tokens / 1_000_000).toFixed(2)}M` : `${Math.round(tokens / 1000)}K`);

/** 0 when every scenario passed and nothing got worse, else 1. */
export function exitCode(report: ReleaseReport): number {
    return report.scenarios.every((s) => s.passed) && !report.changes.some((c) => c.kind === 'regression') ? 0 : 1;
}

export function reportMarkdown(report: ReleaseReport): string {
    const passed = report.scenarios.filter((s) => s.passed).length;
    const regressions = report.changes.filter((c) => c.kind === 'regression');
    const lines = [
        `# Release check ${report.version} · ${report.runId}`,
        '',
        `${passed} of ${report.scenarios.length} scenarios passed${report.baseline ? `; compared with ${report.baseline.version} (${report.baseline.runId}): ${regressions.length ? `${regressions.length} regression${regressions.length === 1 ? '' : 's'}` : 'nothing got worse'}` : '; no earlier report to compare with'}.`,
        '',
        '| Scenario | Result | Tokens | Minutes | Steps | Pauses | Files written | Models |',
        '| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |',
        ...report.scenarios.map((s) =>
            ran(s)
                ? `| ${s.title} | ${s.passed ? 'pass' : s.timedOut ? 'out of time' : 'FAIL'} | ${k(s.tokens)} | ${s.minutes} | ${s.steps} | ${s.pauses} | ${s.files ?? '—'} | ${s.models.join(', ').replace(/\|/g, '/') || '—'} |`
                : `| ${s.title} | not run | — | — | — | — | — | — |`,
        ),
    ];
    if (report.changes.length) {
        lines.push('', '## Since the last release', '');
        for (const change of [...regressions, ...report.changes.filter((c) => c.kind === 'improvement')]) {
            lines.push(`- ${change.kind === 'regression' ? 'Worse' : 'Better'} · ${change.scenario}: ${change.text}`);
        }
    }
    for (const s of report.scenarios) {
        lines.push('', `## ${s.title}`, '');
        // A scenario that never ran has no results: no check is shown as passed.
        if (!ran(s)) {
            lines.push(`Not run${s.error ? `: ${s.error}` : ': it took no step.'}`);
            continue;
        }
        for (const check of s.checks) {
            const mark = check.passed ? '✓' : check.warn ? '⚠' : '✕';
            lines.push(`- ${mark} ${check.label}${check.detail ? ` — ${check.detail.split('\n').join(' ').slice(0, 400)}` : ''}`);
        }
        if (s.approvals.length) {
            lines.push(`- ⚠ Asked ${s.approvals.length} question${s.approvals.length === 1 ? '' : 's'} in auto mode (answered no): ${s.approvals.slice(0, 3).join('; ')}`);
        }
        if (s.screenshots.length) {
            lines.push('', ...s.screenshots.map((file) => `![${s.id}](${file.replace(/\\/g, '/').replace(/ /g, '%20')})`));
        }
        if (s.transcript) {
            lines.push('', `Transcript: ${s.transcript}`);
        }
    }
    if (report.notes.length) {
        lines.push('', '## Notes', '', ...report.notes.map((note) => `- ${note}`));
    }
    return `${lines.join('\n')}\n`;
}
