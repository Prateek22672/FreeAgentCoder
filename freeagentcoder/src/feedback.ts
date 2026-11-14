import { hideSecrets } from '@agentic/core';

/**
 * "Report a problem": a GitHub issue, filled in and opened in the browser, where the person reads it and decides to
 * send it. Nothing is sent from here. It carries the version, the editor and the system, and the error's own words
 * when there is one, with secrets hidden; never the chat. 0.6.8 had no way people used to tell us (0 issues, 0
 * questions on the Marketplace).
 */

export const ISSUES = 'https://github.com/Prateek22672/FreeAgentCoder-Codeloft/issues/new';

export interface ReportContext {
    version: string;
    vscode: string;
    platform: string;
    /** The error or what went wrong, when the report starts from one. */
    title?: string;
    details?: string;
}

/** The new-issue address with its title and body filled in, kept well under the length browsers take. */
export function reportUrl(context: ReportContext): string {
    const details = context.details ? hideSecrets(context.details).trim().slice(0, 1_500) : '';
    const body = [
        '**What happened, or what would help**',
        '',
        '<!-- In your own words. Please leave out keys, passwords and anything private. -->',
        '',
        ...(details ? ['**The error**', '', '```', details, '```', ''] : []),
        `FreeAgentCoder ${context.version} · VS Code ${context.vscode} · ${context.platform}`,
    ].join('\n');
    const title = context.title ? hideSecrets(context.title).trim().slice(0, 120) : '';
    const query = new URLSearchParams({ ...(title ? { title } : {}), body, labels: context.title ? 'bug' : 'feedback' });
    return `${ISSUES}?${query.toString()}`;
}
