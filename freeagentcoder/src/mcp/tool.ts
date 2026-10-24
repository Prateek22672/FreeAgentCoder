import { toolError, type Tool } from '@agentic/core';
import type { McpHub } from './hub';

/**
 * One tool for every MCP server the person connected. Each server's own tools
 * are listed only when the task asks for them: a GitHub server alone has
 * dozens, and their definitions in every request would cost thousands of
 * tokens a step and crowd out the tools the task needs.
 */

interface Args {
    action: 'servers' | 'tools' | 'call';
    server?: string;
    tool?: string;
    arguments?: Record<string, unknown>;
}

const SCHEMA_CHARS = 900;

export function mcpTool(hub: McpHub): Tool<Args> {
    return {
        name: 'use_mcp',
        description:
            'Use the MCP servers the person connected to FreeAgentCoder (for example GitHub, current library docs, a browser, a database, a deploy host). action "servers" lists them with their tools; action "tools" with a server lists that server\'s tools and the arguments each takes; action "call" runs one tool with its arguments. Look at a server\'s tools before the first call, and prefer a server\'s tool over guessing when it has what the task needs.',
        parameters: {
            type: 'object',
            properties: {
                action: { type: 'string', enum: ['servers', 'tools', 'call'] },
                server: { type: 'string', description: 'The server name, for tools and call' },
                tool: { type: 'string', description: 'The tool name, for call' },
                arguments: { type: 'object', description: 'The tool\'s arguments, for call, as its schema describes' },
            },
            required: ['action'],
        },
        kind: (args) => (args.action === 'call' && !(args.server && args.tool && hub.readOnly(args.server, args.tool)) ? 'exec' : 'read'),
        command: (args) => (args.action === 'call' ? `mcp ${args.server ?? ''} ${args.tool ?? ''}`.trim() : undefined),
        label: (args) => (args.action === 'call' ? `MCP ${args.server}: ${args.tool}` : args.action === 'tools' ? `MCP ${args.server}: list tools` : 'MCP: list servers'),
        async prepare(args, ctx) {
            if (args.action === 'servers') {
                return {
                    run: async () => {
                        const servers = await hub.list();
                        if (!servers.length) {
                            return { content: 'No MCP server is connected. The person adds them with the command "FreeAgentCoder: Connect an MCP server".' };
                        }
                        const lines = await Promise.all(
                            servers.map(async (server) => {
                                try {
                                    const tools = await hub.tools(server.name);
                                    return `${server.name} (${tools.length} tools): ${tools.map((t) => t.name).join(', ')}`;
                                } catch (error) {
                                    return `${server.name}: not available: ${(error as Error).message}`;
                                }
                            }),
                        );
                        return { content: lines.join('\n') };
                    },
                };
            }
            if (!args.server) {
                return toolError('Give server: one of the names action "servers" lists.');
            }
            const server = args.server;
            if (args.action === 'tools') {
                return {
                    run: async () => {
                        try {
                            const tools = await hub.tools(server);
                            return {
                                content: tools
                                    .map((t) => {
                                        const schema = JSON.stringify(t.inputSchema ?? {});
                                        return `- ${t.name}${t.readOnly ? ' (reads only)' : ''}: ${t.description.slice(0, 300)}\n  arguments: ${schema.length > SCHEMA_CHARS ? `${schema.slice(0, SCHEMA_CHARS)}…` : schema}`;
                                    })
                                    .join('\n'),
                            };
                        } catch (error) {
                            return toolError(`${server} is not available: ${(error as Error).message}`);
                        }
                    },
                };
            }
            if (!args.tool) {
                return toolError('Give tool: one of the names action "tools" lists for this server.');
            }
            const tool = args.tool;
            return {
                run: async () => {
                    try {
                        const result = await hub.call(server, tool, args.arguments ?? {}, ctx.signal);
                        return result.isError ? toolError(`${server} ${tool} failed: ${result.text}`) : { content: result.text };
                    } catch (error) {
                        return toolError(`${server} ${tool} could not run: ${(error as Error).message}`);
                    }
                },
            };
        },
    };
}
