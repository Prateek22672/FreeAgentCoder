import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { getDefaultEnvironment, StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { McpServer } from './config';

/**
 * The connected MCP servers. A server starts the first time a task uses it,
 * not when VS Code opens: one that fails or hangs never slows the editor or
 * another task, and every connection and call has a time limit.
 */

export interface McpToolInfo {
    name: string;
    description: string;
    inputSchema: unknown;
    /** The server says the tool only reads. */
    readOnly: boolean;
}

export interface McpStatus {
    name: string;
    source: string;
    transport: McpServer['transport'];
    ok: boolean;
    tools?: number;
    error?: string;
}

const CONNECT_MS = 45_000;
const CALL_MS = 120_000;
const OUTPUT_CHARS = 30_000;

interface Connection {
    client: Client;
    tools: McpToolInfo[];
    close: () => Promise<void>;
}

function withTimeout<T>(work: Promise<T>, ms: number, what: string): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    return Promise.race([
        work,
        new Promise<T>((_resolve, reject) => {
            timer = setTimeout(() => reject(new Error(`${what} took longer than ${Math.round(ms / 1000)} seconds`)), ms);
        }),
    ]).finally(() => clearTimeout(timer));
}

/** A tool's result as text: what it said, images and resources named rather than dumped. */
export function resultText(result: { content?: unknown; structuredContent?: unknown; toolResult?: unknown }): string {
    const parts: string[] = [];
    for (const item of Array.isArray(result.content) ? (result.content as Record<string, unknown>[]) : []) {
        if (item.type === 'text' && typeof item.text === 'string') {
            parts.push(item.text);
        } else if (item.type === 'image') {
            parts.push(`(an image, ${String(item.mimeType ?? 'image')})`);
        } else if (item.type === 'resource' || item.type === 'resource_link') {
            const resource = (item.resource ?? item) as Record<string, unknown>;
            parts.push(typeof resource.text === 'string' ? resource.text : `(a resource: ${String(resource.uri ?? resource.name ?? '')})`);
        }
    }
    // Structured output, or the result shape of servers older than the 2025 protocol.
    const structured = result.structuredContent ?? result.toolResult;
    if (!parts.length && structured !== undefined) {
        parts.push(typeof structured === 'string' ? structured : JSON.stringify(structured, null, 2));
    }
    const text = parts.join('\n\n').trim() || '(the tool returned nothing)';
    return text.length > OUTPUT_CHARS ? `${text.slice(0, OUTPUT_CHARS)}\n… (${text.length - OUTPUT_CHARS} more characters cut)` : text;
}

export class McpHub {
    private readonly connections = new Map<string, Promise<Connection>>();
    private readonly failures = new Map<string, string>();
    /** The tools of each server that has answered, for decisions that cannot wait for a connection. */
    private readonly known = new Map<string, McpToolInfo[]>();

    constructor(
        private readonly servers: () => Promise<McpServer[]>,
        /** Whether a server from a project file may be started; asks the person the first time. */
        private readonly allowed: (server: McpServer) => Promise<boolean>,
        private readonly version = '0',
    ) {}

    async list(): Promise<McpServer[]> {
        return this.servers();
    }

    private async server(name: string): Promise<McpServer> {
        const servers = await this.servers();
        const server = servers.find((s) => s.name === name);
        if (!server) {
            throw new Error(`There is no MCP server called "${name}". Connected: ${servers.map((s) => s.name).join(', ') || 'none'}.`);
        }
        return server;
    }

    private connect(server: McpServer): Promise<Connection> {
        const known = this.connections.get(server.name);
        if (known) {
            return known;
        }
        const attempt = (async (): Promise<Connection> => {
            if (server.problem) {
                throw new Error(server.problem);
            }
            if (server.fromProject && !(await this.allowed(server))) {
                throw new Error(`The person has not allowed the MCP servers in ${server.source} to start.`);
            }
            const client = new Client({ name: 'freeagentcoder', version: this.version });
            let stderr = '';
            if (server.transport === 'stdio') {
                const transport = new StdioClientTransport({
                    command: server.command!,
                    args: server.args,
                    env: { ...getDefaultEnvironment(), ...server.env },
                    cwd: server.cwd,
                    stderr: 'pipe',
                });
                transport.stderr?.on('data', (chunk: Buffer) => {
                    stderr = (stderr + chunk.toString('utf8')).slice(-2000);
                });
                await withTimeout(client.connect(transport), CONNECT_MS, `Starting ${server.name}`).catch((error: Error) => {
                    throw new Error(`${error.message}${stderr.trim() ? `. It said: ${stderr.trim().split('\n').slice(-4).join(' | ')}` : ''}`);
                });
            } else {
                const url = new URL(server.url!);
                const requestInit = { headers: server.headers };
                try {
                    await withTimeout(client.connect(server.transport === 'sse' ? new SSEClientTransport(url, { requestInit }) : new StreamableHTTPClientTransport(url, { requestInit })), CONNECT_MS, `Connecting to ${server.name}`);
                } catch (error) {
                    // An older server speaks only the SSE transport.
                    if (server.transport !== 'http') {
                        throw error;
                    }
                    await withTimeout(client.connect(new SSEClientTransport(url, { requestInit })), CONNECT_MS, `Connecting to ${server.name}`).catch(() => {
                        throw error;
                    });
                }
            }
            const listed = await withTimeout(client.listTools(), CONNECT_MS, `Listing ${server.name}'s tools`);
            const tools = listed.tools.map((tool) => ({
                name: tool.name,
                description: (tool.description ?? '').replace(/\s+/g, ' ').trim(),
                inputSchema: tool.inputSchema,
                readOnly: tool.annotations?.readOnlyHint === true,
            }));
            this.failures.delete(server.name);
            this.known.set(server.name, tools);
            return { client, tools, close: () => client.close() };
        })();
        this.connections.set(server.name, attempt);
        // A failed start is tried again next time, not remembered as broken for good.
        attempt.catch((error: Error) => {
            this.connections.delete(server.name);
            this.failures.set(server.name, error.message);
        });
        return attempt;
    }

    async tools(name: string): Promise<McpToolInfo[]> {
        return (await this.connect(await this.server(name))).tools;
    }

    /** Whether a tool says it only reads, from the server's last answer; unknown counts as not. */
    readOnly(name: string, tool: string): boolean {
        return this.known.get(name)?.some((t) => t.name === tool && t.readOnly) ?? false;
    }

    async call(name: string, tool: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<{ text: string; isError: boolean }> {
        const connection = await this.connect(await this.server(name));
        if (!connection.tools.some((t) => t.name === tool)) {
            throw new Error(`${name} has no tool called "${tool}". Its tools: ${connection.tools.map((t) => t.name).join(', ')}.`);
        }
        const result = (await connection.client.callTool({ name: tool, arguments: args }, undefined, { timeout: CALL_MS, signal })) as { content?: unknown; structuredContent?: unknown; toolResult?: unknown; isError?: unknown };
        return { text: resultText(result), isError: result.isError === true };
    }

    /** Each server's state, connecting to each to check it: for the servers list and a health check. */
    async status(): Promise<McpStatus[]> {
        const servers = await this.servers();
        return Promise.all(
            servers.map(async (server) => {
                try {
                    const tools = await this.tools(server.name);
                    return { name: server.name, source: server.source, transport: server.transport, ok: true, tools: tools.length };
                } catch (error) {
                    return { name: server.name, source: server.source, transport: server.transport, ok: false, error: (error as Error).message };
                }
            }),
        );
    }

    lastError(name: string): string | undefined {
        return this.failures.get(name);
    }

    /** Stops every server it started: on reload, and when the configuration changes. */
    async close(): Promise<void> {
        const open = [...this.connections.values()];
        this.connections.clear();
        await Promise.all(open.map((connection) => connection.then((c) => c.close()).catch(() => undefined)));
    }
}
