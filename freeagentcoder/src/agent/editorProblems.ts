import * as path from 'node:path';
import * as vscode from 'vscode';
import { fieldIssues, toolError, wiringIssues, type Tool } from '@agentic/core';
import { typeCheck, type Problem as CoreProblem, type ShellInfo } from '@agentic/core/node';
import { CHECKED_FILES, editNote, introduced, listProblems, type Problem } from './problems';

/**
 * Waiting for a language server: for its first report (longer when the file has
 * just been put in a tab, as a server may be starting), then for it to go
 * quiet, and never longer than the cap.
 */
const FIRST_REPORT_MS = 2_000;
const FIRST_REPORT_SHOWN_MS = 5_000;
const SETTLE_MS = 350;
const MAX_WAIT_MS = 6_000;
/** File types whose language server has not answered this many times in a row are no longer waited on. */
const MAX_MISSES = 2;

function problemsOf(root: string, uri: vscode.Uri, diagnostics: readonly vscode.Diagnostic[], warnings: boolean): Problem[] {
    const file = path.relative(root, uri.fsPath).split(path.sep).join('/');
    return diagnostics
        .filter((d) => d.severity === vscode.DiagnosticSeverity.Error || (warnings && d.severity === vscode.DiagnosticSeverity.Warning))
        .map((d) => ({
            file,
            line: d.range.start.line + 1,
            column: d.range.start.character + 1,
            severity: d.severity === vscode.DiagnosticSeverity.Error ? 'error' : 'warning',
            message: d.message,
            source: d.source,
            code: typeof d.code === 'object' ? String(d.code.value) : d.code !== undefined ? String(d.code) : undefined,
        }));
}

/** Resolves once diagnostics for these files have been reported and gone quiet, or the wait runs out. */
function settled(uris: vscode.Uri[], signal: AbortSignal, firstReportMs = FIRST_REPORT_MS): Promise<boolean> {
    const watched = new Set(uris.map((u) => u.toString()));
    return new Promise((resolve) => {
        let reported = false;
        let quiet: ReturnType<typeof setTimeout> | undefined;
        const finish = () => {
            clearTimeout(first);
            clearTimeout(cap);
            clearTimeout(quiet);
            listener.dispose();
            signal.removeEventListener('abort', finish);
            resolve(reported);
        };
        const listener = vscode.languages.onDidChangeDiagnostics((event) => {
            if (event.uris.some((u) => watched.has(u.toString()))) {
                reported = true;
                clearTimeout(first);
                clearTimeout(quiet);
                quiet = setTimeout(finish, SETTLE_MS);
            }
        });
        const first = setTimeout(finish, firstReportMs);
        const cap = setTimeout(finish, MAX_WAIT_MS);
        signal.addEventListener('abort', finish, { once: true });
    });
}

function inTab(uri: vscode.Uri): boolean {
    const target = uri.toString();
    return vscode.window.tabGroups.all.some((group) => group.tabs.some((tab) => tab.input instanceof vscode.TabInputText && tab.input.uri.toString() === target));
}

/**
 * Opens a file for the language servers without showing it. Putting each file the agent wrote in a tab took over the
 * person's editor ("why is it opening every file in front of me?"): the chat already says which file is being written.
 * Servers that check open documents (Python, ESLint and most others) still check it; VS Code's TypeScript server checks
 * only files in tabs, so its errors come from the project's type check instead.
 */
async function openUnseen(uri: vscode.Uri): Promise<boolean> {
    try {
        await vscode.workspace.openTextDocument(uri);
        return true;
    } catch {
        return false;
    }
}

const typeOf = (uri: vscode.Uri) => path.extname(uri.fsPath).toLowerCase();

/**
 * After the agent edits files, the errors the editor finds in them, so the
 * model fixes them while the change is fresh instead of finding them at the
 * end. A file not in a tab is shown in a preview tab so it gets checked. When
 * the file was already checked, only errors the change introduced are
 * reported.
 */
export function editorProblemsAfterEdit(root: string, enabled: () => boolean = () => true): (paths: string[], signal: AbortSignal) => Promise<string | undefined> {
    const misses = new Map<string, number>();
    return async (paths, signal) => {
        if (!enabled()) {
            return undefined;
        }
        const candidates = paths
            .filter((p) => CHECKED_FILES.test(p))
            .map((p) => vscode.Uri.file(p))
            .filter((u) => (misses.get(typeOf(u)) ?? 0) < MAX_MISSES);
        // Files already in a tab are checked as they are; of the rest, the first is opened unseen.
        const tabbed = candidates.filter(inTab);
        const shown = candidates.find((u) => !inTab(u));
        const uris = shown ? [...tabbed, shown] : tabbed;
        if (!uris.length) {
            return undefined;
        }
        // Read before the language server catches up: for a file in a tab, this is how it was checked before the edit.
        const before = tabbed.flatMap((u) => problemsOf(root, u, vscode.languages.getDiagnostics(u), false));
        const baseline = !shown;
        const waiting = settled(uris, signal, shown ? FIRST_REPORT_SHOWN_MS : FIRST_REPORT_MS);
        if (shown && !(await openUnseen(shown))) {
            uris.pop();
        }
        const reported = await waiting;
        for (const u of uris) {
            misses.set(typeOf(u), reported ? 0 : (misses.get(typeOf(u)) ?? 0) + 1);
        }
        if (!reported || signal.aborted) {
            return undefined;
        }
        const after = uris.flatMap((u) => problemsOf(root, u, vscode.languages.getDiagnostics(u), false));
        return editNote(baseline ? introduced(before, after) : after, baseline);
    };
}

const TYPESCRIPT = /\.[cm]?tsx?$/i;

/** tsc's problems in the editor's shape. One with no file (a check that timed out) is said against the project. */
function fromTypeCheck(problems: CoreProblem[]): Problem[] {
    return problems.map((p) => ({ file: p.file ?? (p.part === '.' ? 'the project' : p.part), line: p.line ?? 1, column: 1, severity: 'error', message: p.message, source: 'tsc', code: p.code }));
}

/**
 * The agent's way to ask what the editor reports, for one file or the whole project. TypeScript is answered by the
 * project's own type check, as its build runs it: VS Code's TypeScript server checks only files open in a tab, so the
 * editor's "none" for files the agent wrote unseen was no check at all. On 22 Nov "Problems in the project (none)" came
 * twice right before a build failed on type errors, and the agent believed it (the owner: "FAKE diagnosis").
 */
export function getProblemsTool(shell?: ShellInfo): Tool<{ path?: string; warnings?: boolean }> {
    return {
        name: 'get_problems',
        description:
            "Type, lint and syntax errors in the project, with file and line (warnings=true adds warnings): TypeScript from the project's type check, other files from the editor's language servers. Faster than a build. A path checks one file; without it, the whole project.",
        parameters: {
            type: 'object',
            properties: {
                path: { type: 'string', description: 'A file, relative to the project root. Leave out for the whole project.' },
                warnings: { type: 'boolean', description: 'Include warnings. Default false.' },
            },
        },
        kind: 'read',
        label: (args) => (args.path ? `Problems in ${args.path}` : 'Problems in the project'),
        paths: (args, workspace) => (args.path ? [workspace.resolve(args.path)] : []),
        async prepare(args, ctx) {
            const workspace = ctx.workspace;
            const file = args.path ? workspace.resolve(args.path) : undefined;
            if (file && (await workspace.stat(file))?.type !== 'file') {
                return toolError(`${workspace.relative(file)} does not exist.`);
            }
            return {
                run: async () => {
                    let problems: Problem[];
                    // Components never given what they call: no type check sees it in JavaScript (22 Nov, a jewellery
                    // desk's "no errors" while every sale threw "onCompleteSale is not a function").
                    const named = file ? workspace.relative(file).split(path.sep).join('/') : undefined;
                    const wired: Problem[] = [
                        ...(await wiringIssues(workspace).catch(() => []))
                            .filter((i) => !named || i.parent === named || i.componentFile === named)
                            .map((i) => ({ file: i.parent, line: i.line, column: 1, severity: 'error' as const, message: `Not wired: ${i.message}`, source: 'wiring' })),
                        // One field under two names (paymentMode and paymentMethod): what one screen saves, another never shows.
                        ...(await fieldIssues(workspace).catch(() => []))
                            .filter((i) => !named || i.message.includes(named))
                            .map((i) => ({ file: i.file, line: i.line, column: 1, severity: 'error' as const, message: `Not wired: ${i.message}`, source: 'wiring' })),
                    ];
                    // TypeScript in the project: its type check answers for it, not the editor (see above).
                    const checked = shell && (!file || TYPESCRIPT.test(file)) ? await typeCheck(workspace, shell, ctx) : undefined;
                    if (checked) {
                        const relative = file ? workspace.relative(file).split(path.sep).join('/') : undefined;
                        const types = fromTypeCheck(checked.problems).filter((p) => !relative || p.file === relative || p.file === 'the project');
                        // The editor's for everything else (CSS, JSON, Python…); never its TypeScript, which tsc has said.
                        const others = file
                            ? []
                            : vscode.languages
                                  .getDiagnostics()
                                  .filter(([uri]) => uri.scheme === 'file' && workspace.isInside(uri.fsPath) && !/[\\/]node_modules[\\/]/.test(uri.fsPath) && !TYPESCRIPT.test(uri.fsPath))
                                  .flatMap(([uri, list]) => problemsOf(workspace.root, uri, list, !!args.warnings));
                        problems = [...wired, ...types, ...others];
                        const errors = problems.filter((p) => p.severity === 'error').length;
                        const where = relative ?? 'the project';
                        return {
                            content: problems.length
                                ? `${checked.ran.join(' and ')} (as the build runs it) and the editor found:\n${listProblems(problems, 60)}`
                                : `No ${args.warnings ? 'errors or warnings' : 'errors'} in ${where}: ${checked.ran.join(' and ')} passed (as the build runs it), and the editor reports none in other files.`,
                            summary: problems.length ? `${errors} error${errors === 1 ? '' : 's'}${problems.length > errors ? `, ${problems.length - errors} warnings` : ''}` : 'none (type check passed)',
                        };
                    }
                    if (file) {
                        const uri = vscode.Uri.file(file);
                        const waiting = settled([uri], ctx.signal, FIRST_REPORT_SHOWN_MS);
                        if (!inTab(uri)) {
                            await openUnseen(uri);
                            await waiting;
                        } else if (!vscode.languages.getDiagnostics(uri).length) {
                            await waiting;
                        }
                        problems = problemsOf(workspace.root, uri, vscode.languages.getDiagnostics(uri), !!args.warnings);
                    } else {
                        problems = vscode.languages
                            .getDiagnostics()
                            .filter(([uri]) => uri.scheme === 'file' && workspace.isInside(uri.fsPath) && !/[\\/]node_modules[\\/]/.test(uri.fsPath))
                            .flatMap(([uri, list]) => problemsOf(workspace.root, uri, list, !!args.warnings));
                    }
                    problems = [...wired, ...problems];
                    const errors = problems.filter((p) => p.severity === 'error').length;
                    const where = args.path ?? 'the files the editor has checked';
                    return {
                        content: problems.length ? listProblems(problems, 60) : `No ${args.warnings ? 'errors or warnings' : 'errors'} reported in ${where}.`,
                        // Only what the editor has checked: never shown as a clean bill for the project.
                        summary: problems.length ? `${errors} error${errors === 1 ? '' : 's'}${problems.length > errors ? `, ${problems.length - errors} warnings` : ''}` : 'none in the files the editor checked',
                    };
                },
            };
        },
    };
}
