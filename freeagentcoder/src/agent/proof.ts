import type { CommandRun } from './playbooks';

/**
 * The proof a task ends with (master plan §5.2 #14, "prove it's done"): one line of what was really checked and how it
 * went: types ✓ build ✓ server ✓ API ✓ page ✓. Only checks the task ran count, each by its latest run; one that ran
 * before the last change is marked so, since it may not hold for the final code. Built from tool results, never from
 * what the reply says (the 9 Nov audit found "✓" lines for checks that never ran).
 */
export interface ProofItem {
    label: string;
    ok: boolean;
    /** It ran before the last change to the files. */
    stale?: boolean;
    detail?: string;
}

const KINDS: { label: string; test: RegExp }[] = [
    { label: 'Types', test: /\btsc\b[^|&;]*--noEmit|\bvue-tsc\b|\bmypy\b|\bpyright\b|\b(?:flutter|dart) analyze\b|\bcargo check\b/ },
    { label: 'Lint', test: /\beslint\b|\b(?:npm|pnpm|yarn|bun)(?: run)? lint\b|\bruff\b|\bflake8\b/ },
    { label: 'Tests', test: /\b(?:npm|pnpm|yarn|bun)(?: run)? test\b|\bvitest\b|\bjest\b|\bpytest\b|\bgo test\b|\bcargo test\b|\bflutter test\b|\bdotnet test\b/ },
    { label: 'Build', test: /\b(?:npm|pnpm|yarn|bun) run build\b|\bvite build\b|\bnext build\b|\bflutter build\b|\bcargo build\b|\bgo build\b|\bdotnet build\b/ },
    { label: 'Server starts', test: /^diagnose: server start$/ },
    { label: 'API', test: /^check_api$/ },
];

export function proofOf(
    runs: (CommandRun & { seq: number })[],
    lastEditSeq: number,
    browser: { page?: { ok: boolean; seq: number }; pressed?: { ok: boolean; seq: number; problems?: string } } = {},
): ProofItem[] {
    const items: ProofItem[] = [];
    for (const kind of KINDS) {
        const last = runs.filter((run) => !run.background && kind.test.test(run.command)).at(-1);
        if (!last) {
            continue;
        }
        const ok = last.exitCode === 0;
        items.push({ label: kind.label, ok, ...(last.seq < lastEditSeq ? { stale: true } : {}), ...(ok ? {} : { detail: last.exitCode === null ? 'did not finish' : `exit ${last.exitCode}` }) });
    }
    // The browser checks remember the last edit they saw, not their own place in the order.
    if (browser.page) {
        items.push({ label: 'Page loads', ok: browser.page.ok, ...(browser.page.seq < lastEditSeq ? { stale: true } : {}) });
    }
    if (browser.pressed) {
        items.push({ label: 'Buttons pressed', ok: browser.pressed.ok, ...(browser.pressed.seq < lastEditSeq ? { stale: true } : {}), ...(browser.pressed.problems ? { detail: browser.pressed.problems } : {}) });
    }
    return items;
}
