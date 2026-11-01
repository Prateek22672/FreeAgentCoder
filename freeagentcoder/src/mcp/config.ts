import { promises as fs } from 'node:fs';
import * as path from 'node:path';

/**
 * The MCP servers this person has connected: FreeAgentCoder's own setting
 * (written as Claude Code, Cursor and Cline write theirs), and the project's
 * .vscode/mcp.json and .mcp.json. A server from a project file runs a command
 * that file names, so it starts only after the person allows it; none is
 * started until a task uses it.
 */

export interface McpServer {
    name: string;
    transport: 'stdio' | 'http' | 'sse';
    command?: string;
    args?: string[];
    env?: Record<string, string>;
    cwd?: string;
    url?: string;
    headers?: Record<string, string>;
    /** Where it is configured: "FreeAgentCoder settings", ".vscode/mcp.json". */
    source: string;
    /** From a file in the project: started only once the person allows the project's servers. */
    fromProject: boolean;
    /** Why it cannot start as written, e.g. a value VS Code would have asked for. */
    problem?: string;
}

const asText = (value: unknown) => (typeof value === 'string' ? value : undefined);
const asList = (value: unknown) => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : undefined);
const asMap = (value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(Object.entries(value as Record<string, unknown>).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
        : undefined;

/** A name the model can type: letters, digits, dashes. */
export function serverName(name: string): string {
    return name.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'server';
}

/**
 * Fills in ${env:NAME} and ${workspaceFolder}; an ${input:…} (VS Code asks for
 * it when it starts the server) or a missing variable is reported instead.
 */
function substitute(value: string, env: NodeJS.ProcessEnv, root: string | undefined, missing: string[], secrets: Record<string, string>): string {
    return value.replace(/\$\{(env:|input:|secret:)?([\w.-]+)\}/g, (whole, kind: string | undefined, name: string) => {
        if (kind === 'secret:') {
            const found = secrets[name];
            if (found === undefined) {
                missing.push(`the token ${name}: connect it again (Settings, MCP servers) to store it`);
            }
            return found ?? '';
        }
        if (kind === 'env:') {
            const found = env[name];
            if (found === undefined) {
                missing.push(`the environment variable ${name}`);
            }
            return found ?? '';
        }
        if (kind === 'input:') {
            missing.push(`a value VS Code asks for (${whole}); put it in FreeAgentCoder's own setting instead`);
            return '';
        }
        if (name === 'workspaceFolder' && root) {
            return root;
        }
        return whole;
    });
}

/** The servers in one config: { mcpServers: {...} } (Claude Code, Cursor, Cline), { servers: {...} } (VS Code), or the map itself. */
export function parseServers(raw: unknown, source: string, fromProject: boolean, root?: string, env: NodeJS.ProcessEnv = process.env, secrets: Record<string, string> = {}): McpServer[] {
    if (!raw || typeof raw !== 'object') {
        return [];
    }
    const container = raw as Record<string, unknown>;
    const map = (container.mcpServers ?? container.servers ?? container) as Record<string, unknown>;
    if (!map || typeof map !== 'object') {
        return [];
    }
    const out: McpServer[] = [];
    for (const [rawName, value] of Object.entries(map)) {
        if (!value || typeof value !== 'object') {
            continue;
        }
        const entry = value as Record<string, unknown>;
        if (entry.disabled === true) {
            continue;
        }
        const missing: string[] = [];
        // A project file cannot read the person's stored tokens: only their own setting can.
        const fill = (text: string | undefined) => (text === undefined ? undefined : substitute(text, env, root, missing, fromProject ? {} : secrets));
        const type = (asText(entry.type) ?? '').toLowerCase();
        const url = fill(asText(entry.url) ?? asText(entry.serverUrl));
        const transport: McpServer['transport'] = url ? (type === 'sse' ? 'sse' : 'http') : 'stdio';
        const server: McpServer = {
            name: serverName(rawName),
            transport,
            source,
            fromProject,
            ...(transport === 'stdio'
                ? {
                      command: fill(asText(entry.command)),
                      args: asList(entry.args)?.map((arg) => fill(arg)!),
                      env: Object.fromEntries(Object.entries(asMap(entry.env) ?? {}).map(([k, v]) => [k, fill(v)!])),
                      cwd: fill(asText(entry.cwd)),
                  }
                : { url, headers: Object.fromEntries(Object.entries(asMap(entry.headers) ?? {}).map(([k, v]) => [k, fill(v)!])) }),
        };
        if (transport === 'stdio' && !server.command) {
            missing.push('a command to run');
        }
        if (missing.length) {
            server.problem = `It needs ${[...new Set(missing)].join(' and ')}.`;
        }
        out.push(server);
    }
    return out;
}

/** Every configured server: the setting's first, then the project's (a name already taken is skipped). */
export async function loadServers(root: string | undefined, setting: unknown, secrets: Record<string, string> = {}): Promise<McpServer[]> {
    const servers = parseServers(setting, 'FreeAgentCoder settings', false, root, process.env, secrets);
    if (root) {
        for (const file of ['.vscode/mcp.json', '.mcp.json']) {
            const text = await fs.readFile(path.join(root, file), 'utf8').catch(() => undefined);
            if (text === undefined) {
                continue;
            }
            let raw: unknown;
            try {
                // VS Code's mcp.json may carry comments.
                raw = JSON.parse(text.replace(/^\s*\/\/.*$/gm, ''));
            } catch {
                continue;
            }
            for (const server of parseServers(raw, file, true, root)) {
                if (!servers.some((s) => s.name === server.name)) {
                    servers.push(server);
                }
            }
        }
    }
    return servers;
}

/** A fingerprint of the project's servers: allowing them once holds until the file names a different command. */
export function projectFingerprint(servers: McpServer[]): string {
    return JSON.stringify(servers.filter((s) => s.fromProject).map((s) => [s.name, s.command, s.args, s.url]));
}

/** One program and its arguments, quotes kept together; undefined when it chains or redirects (that is a shell, not a server). */
export function splitCommand(line: string): string[] | undefined {
    const parts: string[] = [];
    let current = '';
    let quote: string | undefined;
    let started = false;
    for (const ch of line.trim()) {
        if (quote) {
            if (ch === quote) {
                quote = undefined;
            } else {
                current += ch;
            }
        } else if (ch === '"' || ch === "'") {
            quote = ch;
            started = true;
        } else if (/\s/.test(ch)) {
            if (started) {
                parts.push(current);
                current = '';
                started = false;
            }
        } else if (/[;&|<>`]/.test(ch)) {
            return undefined;
        } else {
            current += ch;
            started = true;
        }
    }
    if (quote) {
        return undefined;
    }
    if (started) {
        parts.push(current);
    }
    return parts.length ? parts : undefined;
}

/**
 * A server the person adds by hand, from what they have: a command ("npx -y @scope/server --flag"), an address
 * ("https://…/mcp", with an optional token sent as a Bearer header and kept in VS Code's secret storage), or the JSON a
 * server's README gives ({ "mcpServers": { … } }, { "servers": { … } }, or one server's own object).
 */
export function customServers(name: string, input: string, hasToken = false): { servers: Record<string, unknown>; secretName?: string } | { error: string } {
    const text = input.trim();
    const key = serverName(name || '');
    if (!text) {
        return { error: 'Paste a command, an address or the JSON from the server’s instructions.' };
    }
    if (text.startsWith('{')) {
        let raw: unknown;
        try {
            raw = JSON.parse(text);
        } catch {
            return { error: 'That JSON does not read: check its brackets and commas.' };
        }
        const container = raw as Record<string, unknown>;
        const one = typeof container.command === 'string' || typeof container.url === 'string' || typeof container.serverUrl === 'string';
        const map = (one ? { [key]: container } : (container.mcpServers ?? container.servers ?? container)) as Record<string, unknown>;
        const servers: Record<string, unknown> = {};
        for (const [n, v] of Object.entries(map ?? {})) {
            if (v && typeof v === 'object' && (typeof (v as Record<string, unknown>).command === 'string' || typeof (v as Record<string, unknown>).url === 'string' || typeof (v as Record<string, unknown>).serverUrl === 'string')) {
                servers[serverName(n)] = v;
            }
        }
        if (one && !name.trim()) {
            return { error: 'Give it a name.' };
        }
        return Object.keys(servers).length ? { servers } : { error: 'No server in that JSON: each needs a "command" or a "url".' };
    }
    if (!name.trim()) {
        return { error: 'Give it a name.' };
    }
    if (/^https?:\/\//i.test(text)) {
        try {
            new URL(text);
        } catch {
            return { error: 'That address does not read as a web address.' };
        }
        const secretName = `custom-${key}`;
        return { servers: { [key]: { url: text, ...(hasToken ? { headers: { Authorization: `Bearer \${secret:${secretName}}` } } : {}) } }, ...(hasToken ? { secretName } : {}) };
    }
    const parts = splitCommand(text);
    if (!parts) {
        return { error: 'One program and its arguments, please: no &&, |, ; or redirections. For anything more, paste its JSON.' };
    }
    return { servers: { [key]: { command: parts[0], args: parts.slice(1) } } };
}
