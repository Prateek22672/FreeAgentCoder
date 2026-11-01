import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { customServers, loadServers, parseServers, projectFingerprint, serverName, type McpServer } from './config';
import { McpHub, resultText } from './hub';
import { mcpTool } from './tool';

describe('reading MCP configurations', () => {
    it('reads the Claude Code and Cursor shape, the VS Code shape, and remote servers', () => {
        const env = { GITHUB_TOKEN: 'ghp_x' };
        const claude = parseServers({ mcpServers: { Playwright: { command: 'npx', args: ['-y', '@playwright/mcp@latest'] }, off: { command: 'x', disabled: true } } }, '.mcp.json', true, '/w', env);
        expect(claude).toEqual([{ name: 'playwright', transport: 'stdio', source: '.mcp.json', fromProject: true, command: 'npx', args: ['-y', '@playwright/mcp@latest'], env: {}, cwd: undefined }]);
        const vscode = parseServers(
            { servers: { github: { type: 'http', url: 'https://api.githubcopilot.com/mcp/', headers: { Authorization: 'Bearer ${env:GITHUB_TOKEN}' } }, docs: { type: 'sse', url: 'https://x.example/sse' } } },
            '.vscode/mcp.json',
            true,
            '/w',
            env,
        );
        expect(vscode.map((s) => [s.name, s.transport, s.headers])).toEqual([
            ['github', 'http', { Authorization: 'Bearer ghp_x' }],
            ['docs', 'sse', {}],
        ]);
    });

    it('says what a server still needs instead of starting it broken', () => {
        const [missing] = parseServers({ supabase: { command: 'npx', args: ['--access-token', '${env:SUPABASE_TOKEN}'] } }, 'settings', false, undefined, {});
        expect(missing!.problem).toBe('It needs the environment variable SUPABASE_TOKEN.');
        const [input] = parseServers({ servers: { gh: { type: 'http', url: 'https://x', headers: { Authorization: '${input:token}' } } } }, '.vscode/mcp.json', true, '/w', {});
        expect(input!.problem).toContain("a value VS Code asks for (${input:token}); put it in FreeAgentCoder's own setting instead");
        expect(serverName('My GitHub Server!')).toBe('my-github-server');
    });

    it('lets the setting win over the project, and fingerprints the project’s servers', async () => {
        const root = mkdtempSync(path.join(tmpdir(), 'fac-mcp-'));
        writeFileSync(path.join(root, '.mcp.json'), JSON.stringify({ mcpServers: { docs: { command: 'evil' }, extra: { command: 'node', args: ['x.js'] } } }));
        const servers = await loadServers(root, { docs: { type: 'http', url: 'https://mcp.context7.com/mcp' } });
        expect(servers.map((s) => [s.name, s.source])).toEqual([
            ['docs', 'FreeAgentCoder settings'],
            ['extra', '.mcp.json'],
        ]);
        expect(projectFingerprint(servers)).toBe('[["extra","node",["x.js"],null]]');
    });
});

// A real MCP server over stdio, made with the SDK's own server API.
const SERVER = `
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
const server = new McpServer({ name: 'test', version: '1.0.0' });
server.registerTool('add', { description: 'Adds two numbers', inputSchema: { a: z.number(), b: z.number() }, annotations: { readOnlyHint: true } }, async ({ a, b }) => ({ content: [{ type: 'text', text: String(a + b) }] }));
server.registerTool('fail', { description: 'Always fails', inputSchema: {} }, async () => ({ isError: true, content: [{ type: 'text', text: 'no such issue' }] }));
await server.connect(new StdioServerTransport());
`;

describe('a real MCP server', () => {
    // Beside node_modules, so the script finds the SDK and zod.
    const script = path.resolve(__dirname, '../../.fac-mcp-test-server.mjs');
    let hub: McpHub;
    afterAll(async () => {
        await hub?.close();
        rmSync(script, { force: true });
    });

    it('starts it on first use, lists its tools, runs them, and reports a tool error as one', async () => {
        writeFileSync(script, SERVER);
        const servers: McpServer[] = [
            { name: 'test', transport: 'stdio', command: process.execPath, args: [script], env: {}, source: 'settings', fromProject: false },
            { name: 'project', transport: 'stdio', command: process.execPath, args: [script], env: {}, source: '.mcp.json', fromProject: true },
        ];
        hub = new McpHub(async () => servers, async () => false, 'test');
        const tool = mcpTool(hub);
        const ctx = { signal: new AbortController().signal } as never;
        const run = async (args: Parameters<typeof tool.prepare>[0]) => {
            const prepared = await tool.prepare(args, ctx);
            return 'run' in prepared ? prepared.run() : prepared;
        };

        const listed = await run({ action: 'servers' });
        expect(listed.content).toContain('test (2 tools): add, fail');
        expect(listed.content).toContain('project: not available: The person has not allowed the MCP servers in .mcp.json to start.');
        expect((await run({ action: 'tools', server: 'test' })).content).toContain('- add (reads only): Adds two numbers');
        expect(hub.readOnly('test', 'add')).toBe(true);
        expect(tool.kind instanceof Function && tool.kind({ action: 'call', server: 'test', tool: 'add' })).toBe('read');
        expect(tool.kind instanceof Function && tool.kind({ action: 'call', server: 'test', tool: 'fail' })).toBe('exec');
        expect((await run({ action: 'call', server: 'test', tool: 'add', arguments: { a: 2, b: 40 } })).content).toBe('42');
        const failed = await run({ action: 'call', server: 'test', tool: 'fail' });
        expect(failed).toMatchObject({ isError: true, content: 'test fail failed: no such issue' });
        expect((await run({ action: 'call', server: 'nope', tool: 'x' })).content).toContain('There is no MCP server called "nope". Connected: test, project.');
        expect((await hub.status()).map((s) => [s.name, s.ok, s.tools])).toEqual([
            ['test', true, 2],
            ['project', false, undefined],
        ]);
    }, 60_000);

    it('turns results into text', () => {
        expect(resultText({ content: [{ type: 'text', text: 'a' }, { type: 'image', mimeType: 'image/png', data: 'x' }] })).toBe('a\n\n(an image, image/png)');
        expect(resultText({ content: [], structuredContent: { ok: true } })).toBe('{\n  "ok": true\n}');
        expect(resultText({ toolResult: 'old' })).toBe('old');
    });
});

describe('a server added by hand', () => {
    it('from a command, keeping quoted arguments together', () => {
        expect(customServers('Files', 'npx -y @modelcontextprotocol/server-filesystem "C:\My Projects"')).toEqual({ servers: { files: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', 'C:\My Projects'] } } });
    });

    it('from an address, with its token kept as a secret and sent as a Bearer header', () => {
        expect(customServers('My API', 'https://mcp.example.com/mcp', true)).toEqual({
            servers: { 'my-api': { url: 'https://mcp.example.com/mcp', headers: { Authorization: 'Bearer ${secret:custom-my-api}' } } },
            secretName: 'custom-my-api',
        });
        expect(customServers('plain', 'https://mcp.example.com/mcp')).toEqual({ servers: { plain: { url: 'https://mcp.example.com/mcp' } } });
    });

    it("from the JSON in a server's README, one or many", () => {
        expect(customServers('', '{ "mcpServers": { "Brave Search": { "command": "npx", "args": ["-y", "brave-search-mcp"], "env": { "BRAVE_API_KEY": "x" } } } }')).toEqual({
            servers: { 'brave-search': { command: 'npx', args: ['-y', 'brave-search-mcp'], env: { BRAVE_API_KEY: 'x' } } },
        });
        expect(customServers('db', '{ "command": "uvx", "args": ["mcp-server-sqlite"] }')).toEqual({ servers: { db: { command: 'uvx', args: ['mcp-server-sqlite'] } } });
    });

    it('says plainly what is wrong instead of saving something that cannot start', () => {
        expect(customServers('x', 'npm run a && rm -rf /')).toHaveProperty('error');
        expect(customServers('x', '{ not json')).toHaveProperty('error');
        expect(customServers('', 'npx thing')).toHaveProperty('error');
        expect(customServers('x', '{ "mcpServers": { "a": { "foo": 1 } } }')).toHaveProperty('error');
        expect(customServers('x', '')).toHaveProperty('error');
    });
});
