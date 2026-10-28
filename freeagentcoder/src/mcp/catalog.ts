/**
 * The MCP servers FreeAgentCoder offers to connect, each checked on
 * 2026-10-24: the package is on npm, or the remote address answers. None is on
 * until the person connects it. A server that needs an account sign-in goes
 * through mcp-remote, which opens the browser for it the first time and keeps
 * the sign-in, so no token is pasted anywhere.
 */

export interface CatalogEntry {
    id: string;
    name: string;
    /** What it lets the agent do, in a line. */
    what: string;
    /** The entry written to freeagentcoder.mcpServers. */
    config: Record<string, unknown>;
    /** What gets better once it is connected, in a person's words: why one would connect it. */
    better: string;
    /** A token the person pastes once; kept in VS Code's secret storage, never in settings. `link` opens the page that makes one. */
    secret?: { name: string; prompt: string; where: string; link?: string };
    /** A value that goes into the address or arguments, e.g. a Supabase project ref. Optional to give. */
    value?: { prompt: string; placeholder: string; apply: (config: Record<string, unknown>, value: string) => Record<string, unknown> };
    /** What happens the first time it starts. */
    note?: string;
}

const remote = (url: string) => ({ command: 'npx', args: ['-y', 'mcp-remote@latest', url] });
const SIGN_IN = 'Opens the browser to sign in the first time a task uses it.';

export const CATALOG: CatalogEntry[] = [
    {
        id: 'playwright',
        better: "the agent clicks through your app like a person, so it finds the bugs a quick page check cannot.",
        name: 'Playwright',
        what: 'Drives a real browser: clicks through the app, fills forms, reads the console.',
        config: { command: 'npx', args: ['-y', '@playwright/mcp@latest'] },
        note: 'Downloads a browser the first time.',
    },
    {
        id: 'chrome-devtools',
        better: "slow pages and failing requests get real evidence: the network log, a performance trace, a Lighthouse score.",
        name: 'Chrome DevTools',
        what: "Chrome's DevTools: console, network requests, performance traces and Lighthouse.",
        config: { command: 'npx', args: ['-y', 'chrome-devtools-mcp@latest', '--no-usage-statistics'] },
    },
    {
        id: 'context7',
        better: "code follows the documentation of the exact version of each library you use, so fewer builds break on an old API.",
        name: 'Context7',
        what: 'Current documentation for the exact library and version the project uses.',
        config: { type: 'http', url: 'https://mcp.context7.com/mcp' },
        note: 'Free with a rate limit; no account needed.',
    },
    {
        id: 'cloudflare-docs',
        better: "Workers, Pages and D1 code follows Cloudflare's current documentation instead of what a model remembers.",
        name: 'Cloudflare docs',
        what: "Cloudflare's documentation (Workers, Pages, D1, KV, R2), searched as the agent works.",
        config: { type: 'http', url: 'https://docs.mcp.cloudflare.com/mcp' },
    },
    {
        id: 'github',
        better: "a task can start from an issue, read a failing Actions log and open the pull request itself.",
        name: 'GitHub',
        what: 'Repositories, issues, pull requests and Actions logs.',
        config: { type: 'http', url: 'https://api.githubcopilot.com/mcp/', headers: { Authorization: 'Bearer ${secret:GITHUB_TOKEN}' } },
        secret: {
            name: 'GITHUB_TOKEN',
            prompt: 'A GitHub personal access token',
            where: 'A fine-grained token with read access to the repositories you want, and write access to issues and pull requests only if the agent should open them.',
            link: 'https://github.com/settings/personal-access-tokens/new',
        },
    },
    {
        id: 'supabase',
        better: "the agent sees your real tables and policies, so database code fits your project the first time.",
        name: 'Supabase',
        what: 'Tables, SQL, migrations, logs and docs of a Supabase project (read-only unless you change it).',
        config: remote('https://mcp.supabase.com/mcp?read_only=true'),
        value: {
            prompt: 'The project ref (in the project URL https://<ref>.supabase.co), or leave empty for all your projects',
            placeholder: 'abcdefghijklmnopqrst',
            apply: (config, ref) => (/^[a-z0-9]{10,40}$/.test(ref) ? remote(`https://mcp.supabase.com/mcp?project_ref=${ref}&read_only=true`) : config),
        },
        note: SIGN_IN,
    },
    {
        id: 'vercel',
        better: "when a deploy fails, the agent reads the build log itself instead of asking you to paste it.",
        name: 'Vercel',
        what: 'Deployments, build and runtime logs, projects and domains.',
        config: remote('https://mcp.vercel.com'),
        note: SIGN_IN,
    },
    {
        id: 'netlify',
        better: "deploys, their logs and your site settings are read and fixed without copy and paste.",
        name: 'Netlify',
        what: 'Sites, deploys, environment variables and forms.',
        config: { command: 'npx', args: ['-y', '@netlify/mcp'] },
        note: 'Uses your Netlify login (npx netlify-cli login once in a terminal).',
    },
    {
        id: 'firebase',
        better: "rules, Firestore and hosting are checked against your real project.",
        name: 'Firebase',
        what: 'Auth, Firestore, security rules, hosting and Crashlytics.',
        config: { command: 'npx', args: ['-y', 'firebase-tools@latest', 'mcp'] },
        note: 'Uses your Firebase login (npx firebase-tools login once in a terminal).',
    },
    {
        id: 'cloudflare',
        better: "Workers, Pages and DNS are set up in your account directly.",
        name: 'Cloudflare',
        what: 'Your Cloudflare account: Workers, Pages, DNS, D1, KV and R2.',
        config: remote('https://mcp.cloudflare.com/mcp'),
        note: SIGN_IN,
    },
    {
        id: 'sentry',
        better: "fixes start from the real error and stack trace your users hit.",
        name: 'Sentry',
        what: 'Production errors and their stack traces, as evidence for a fix.',
        config: remote('https://mcp.sentry.dev/mcp'),
        note: SIGN_IN,
    },
    {
        id: 'stripe',
        better: "payments are built against your real test-mode products and prices.",
        name: 'Stripe',
        what: 'Payments objects and the Stripe docs, in test mode first.',
        config: remote('https://mcp.stripe.com'),
        note: SIGN_IN,
    },
    {
        id: 'linear',
        better: "say \"fix ENG-123\" and the agent reads the issue itself.",
        name: 'Linear',
        what: 'Issues and projects, so a task can start from "fix ENG-123".',
        config: remote('https://mcp.linear.app/mcp'),
        note: SIGN_IN,
    },
    {
        id: 'notion',
        better: "the agent works from your specs and notes, not a summary of them.",
        name: 'Notion',
        what: 'Pages and databases: specs and notes the work is based on.',
        config: remote('https://mcp.notion.com/mcp'),
        note: SIGN_IN,
    },
];

/** The ${secret:NAME} values a configuration needs. */
export function secretsIn(config: unknown): string[] {
    return [...new Set([...JSON.stringify(config ?? {}).matchAll(/\$\{secret:([\w.-]+)\}/g)].map((m) => m[1]!))];
}
