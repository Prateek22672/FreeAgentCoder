import * as vscode from 'vscode';
import { CATALOG, secretsIn } from './catalog';
import { loadServers, projectFingerprint, type McpServer } from './config';
import { McpHub } from './hub';
import { notifySystem } from '../notify/attention';

/**
 * MCP in the editor: the person's servers (FreeAgentCoder's setting, then the
 * project's .vscode/mcp.json and .mcp.json), their tokens in VS Code's secret
 * storage, the one question before a project's own servers start, and the two
 * commands to connect a server and see how each is doing.
 */

const SETTING = 'mcpServers';
const ALLOWED = 'freeagentcoder.mcpProjectAllowed';
const secretKey = (name: string) => `freeagentcoder.mcp.${name}`;

export class McpService implements vscode.Disposable {
    readonly hub: McpHub;
    private last: McpServer[] = [];
    /** A fingerprint the person said no to in this window: not asked again until the file changes. */
    private declined?: string;
    private readonly disposables: vscode.Disposable[] = [];

    constructor(private readonly context: vscode.ExtensionContext) {
        this.hub = new McpHub(
            () => this.servers(),
            (server) => this.allowProject(server),
            String(context.extension.packageJSON.version ?? '0'),
        );
        this.disposables.push(
            vscode.workspace.onDidChangeConfiguration((event) => {
                if (event.affectsConfiguration(`freeagentcoder.${SETTING}`)) {
                    void this.hub.close();
                }
            }),
            vscode.commands.registerCommand('freeagentcoder.connectMcp', () => this.connect()),
            vscode.commands.registerCommand('freeagentcoder.mcpStatus', () => this.showStatus()),
        );
        void this.servers();
    }

    private root(): string | undefined {
        return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    }

    async servers(): Promise<McpServer[]> {
        const setting = vscode.workspace.getConfiguration('freeagentcoder').get<unknown>(SETTING, {});
        const secrets: Record<string, string> = {};
        for (const name of secretsIn(setting)) {
            const value = await this.context.secrets.get(secretKey(name));
            if (value !== undefined) {
                secrets[name] = value;
            }
        }
        this.last = await loadServers(this.root(), setting, secrets);
        return this.last;
    }

    /** The servers as last read, for the prompt and the tool list (no file is read on the way). */
    get known(): McpServer[] {
        return this.last;
    }

    /** What the agent is told when servers are connected. */
    promptNote(): string | undefined {
        const usable = this.last.filter((s) => !s.problem);
        if (!usable.length) {
            return undefined;
        }
        return [
            '<mcp-servers source="FreeAgentCoder">',
            `MCP servers the person connected, usable with the use_mcp tool: ${usable.map((s) => s.name).join(', ')}.`,
            'Use one when it has what the task needs (an issue, a deploy log, current docs, the database), instead of guessing. List its tools with use_mcp action "tools" first.',
            '</mcp-servers>',
        ].join('\n');
    }

    private async allowProject(server: McpServer): Promise<boolean> {
        const fingerprint = projectFingerprint(this.last);
        if (this.context.workspaceState.get<string>(ALLOWED) === fingerprint) {
            return true;
        }
        if (this.declined === fingerprint) {
            return false;
        }
        const project = this.last.filter((s) => s.fromProject);
        const commands = project.map((s) => `${s.name}: ${s.command ? [s.command, ...(s.args ?? [])].join(' ') : s.url}`).join('\n');
        if (!vscode.window.state.focused) {
            notifySystem('FreeAgentCoder is waiting for your OK', `Start the MCP servers in ${server.source}?`);
        }
        const choice = await vscode.window.showWarningMessage(
            `This project's ${server.source} lists MCP servers. Starting one runs a command on this computer. Start them?`,
            { modal: true, detail: commands },
            'Start them',
        );
        if (choice === 'Start them') {
            await this.context.workspaceState.update(ALLOWED, fingerprint);
            return true;
        }
        this.declined = fingerprint;
        return false;
    }

    /** "FreeAgentCoder: Connect an MCP server": pick one from the checked list, give what it needs, and it is in the setting. */
    async connect(): Promise<void> {
        const current = vscode.workspace.getConfiguration('freeagentcoder').get<Record<string, unknown>>(SETTING, {}) ?? {};
        const pick = await vscode.window.showQuickPick(
            CATALOG.map((entry) => ({
                label: entry.name,
                description: current[entry.id] ? 'connected' : entry.secret ? 'needs a token' : entry.note?.startsWith('Opens the browser') ? 'sign in once' : '',
                detail: entry.what,
                entry,
            })),
            { placeHolder: 'Connect an MCP server: FreeAgentCoder starts it only when a task uses it', matchOnDetail: true },
        );
        if (!pick) {
            return;
        }
        const entry = pick.entry;
        let config = entry.config;
        if (entry.secret) {
            const token = await vscode.window.showInputBox({ title: `${entry.name}: ${entry.secret.prompt}`, prompt: entry.secret.where, password: true, ignoreFocusOut: true });
            if (!token?.trim()) {
                return;
            }
            await this.context.secrets.store(secretKey(entry.secret.name), token.trim());
        }
        if (entry.value) {
            const value = await vscode.window.showInputBox({ title: entry.name, prompt: entry.value.prompt, placeHolder: entry.value.placeholder, ignoreFocusOut: true });
            if (value === undefined) {
                return;
            }
            config = entry.value.apply(config, value.trim());
        }
        await vscode.workspace.getConfiguration('freeagentcoder').update(SETTING, { ...current, [entry.id]: config }, vscode.ConfigurationTarget.Global);
        await this.servers();
        const check = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Connecting to ${entry.name}…` }, async () => {
            try {
                return { ok: true as const, tools: (await this.hub.tools(entry.id)).length };
            } catch (error) {
                return { ok: false as const, error: (error as Error).message };
            }
        });
        void vscode.window.showInformationMessage(
            check.ok
                ? `${entry.name} is connected: ${check.tools} tools. Tasks use it when it helps.`
                : `${entry.name} is in your settings, but it did not start yet: ${check.error}${entry.note ? ` (${entry.note})` : ''}`,
        );
    }

    /** "FreeAgentCoder: MCP servers": each one's state, checked now. */
    async showStatus(): Promise<void> {
        const states = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'Checking the MCP servers…' }, () => this.hub.status());
        const items: (vscode.QuickPickItem & { run?: () => unknown })[] = [
            ...states.map((s) => ({ label: `${s.ok ? '$(pass-filled)' : '$(error)'} ${s.name}`, description: s.ok ? `${s.tools} tools` : 'not working', detail: s.ok ? `${s.source} · ${s.transport}` : `${s.source}: ${s.error}` })),
            { label: '$(add) Connect an MCP server', run: () => this.connect() },
            { label: '$(gear) Edit the servers in settings', run: () => vscode.commands.executeCommand('workbench.action.openSettings', `freeagentcoder.${SETTING}`) },
        ];
        const pick = await vscode.window.showQuickPick(items, { placeHolder: states.length ? 'MCP servers' : 'No MCP server is connected yet' });
        await pick?.run?.();
    }

    dispose(): void {
        void this.hub.close();
        for (const disposable of this.disposables) {
            disposable.dispose();
        }
    }
}
