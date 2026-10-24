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
    /** A token the person pastes once; kept in VS Code's secret storage, never in settings. */
    secret?: { name: string; prompt: string; where: string };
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
        name: 'Playwright',
        what: 'Drives a real browser: clicks through the app, fills forms, reads the console.',
        config: { command: 'npx', args: ['-y', '@playwright/mcp@latest'] },
        note: 'Downloads a browser the first time.',
    },
    {
        id: 'chrome-devtools',
        name: 'Chrome DevTools',
        what: "Chrome's DevTools: console, network requests, performance traces and Lighthouse.",
        config: { command: 'npx', args: ['-y', 'chrome-devtools-mcp@latest', '--no-usage-statistics'] },
    },
    {
        id: 'context7',
        name: 'Context7',
        what: 'Current documentation for the exact library and version the project uses.',
        config: { type: 'http', url: 'https://mcp.context7.com/mcp' },
        note: 'Free with a rate limit; no account needed.',
    },
    {
        id: 'cloudflare-docs',
        name: 'Cloudflare docs',
        what: "Cloudflare's documentation (Workers, Pages, D1, KV, R2), searched as the agent works.",
        config: { type: 'http', url: 'https://docs.mcp.cloudflare.com/mcp' },
    },
    {
        id: 'github',
        name: 'GitHub',
        what: 'Repositories, issues, pull requests and Actions logs.',
        config: { type: 'http', url: 'https://api.githubcopilot.com/mcp/', headers: { Authorization: 'Bearer ${secret:GITHUB_TOKEN}' } },
        secret: {
            name: 'GITHUB_TOKEN',
            prompt: 'A GitHub personal access token',
            where: 'github.com, Settings, Developer settings, Personal access tokens, Fine-grained tokens: read access to the repositories you want, and write access to issues and pull requests only if the agent should open them.',
        },
    },
    {
        id: 'supabase',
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
        name: 'Vercel',
        what: 'Deployments, build and runtime logs, projects and domains.',
        config: remote('https://mcp.vercel.com'),
        note: SIGN_IN,
    },
    {
        id: 'netlify',
        name: 'Netlify',
        what: 'Sites, deploys, environment variables and forms.',
        config: { command: 'npx', args: ['-y', '@netlify/mcp'] },
        note: 'Uses your Netlify login (npx netlify-cli login once in a terminal).',
    },
    {
        id: 'firebase',
        name: 'Firebase',
        what: 'Auth, Firestore, security rules, hosting and Crashlytics.',
        config: { command: 'npx', args: ['-y', 'firebase-tools@latest', 'mcp'] },
        note: 'Uses your Firebase login (npx firebase-tools login once in a terminal).',
    },
    {
        id: 'cloudflare',
        name: 'Cloudflare',
        what: 'Your Cloudflare account: Workers, Pages, DNS, D1, KV and R2.',
        config: remote('https://mcp.cloudflare.com/mcp'),
        note: SIGN_IN,
    },
    {
        id: 'sentry',
        name: 'Sentry',
        what: 'Production errors and their stack traces, as evidence for a fix.',
        config: remote('https://mcp.sentry.dev/mcp'),
        note: SIGN_IN,
    },
    {
        id: 'stripe',
        name: 'Stripe',
        what: 'Payments objects and the Stripe docs, in test mode first.',
        config: remote('https://mcp.stripe.com'),
        note: SIGN_IN,
    },
    {
        id: 'linear',
        name: 'Linear',
        what: 'Issues and projects, so a task can start from "fix ENG-123".',
        config: remote('https://mcp.linear.app/mcp'),
        note: SIGN_IN,
    },
    {
        id: 'notion',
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
