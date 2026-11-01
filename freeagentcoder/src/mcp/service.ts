import * as vscode from 'vscode';
import type { McpCatalogView, McpServerView } from '../shared/protocol';
import { CATALOG, secretsIn, type CatalogEntry } from './catalog';
import { customServers, loadServers, projectFingerprint, serverName, type McpServer } from './config';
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

    private setting(): Record<string, unknown> {
        return vscode.workspace.getConfiguration('freeagentcoder').get<Record<string, unknown>>(SETTING, {}) ?? {};
    }

    /** What connecting a server asks for, in two or three words. */
    private static needs(entry: CatalogEntry): string | undefined {
        return entry.secret ? 'a token' : entry.note?.startsWith('Opens the browser') ? 'a sign-in the first time' : undefined;
    }

    /** The checked servers, which are connected, what each improves and which suit the open project, for Settings. */
    catalog(suits: Record<string, string> = {}): McpCatalogView[] {
        const current = this.setting();
        return CATALOG.map((entry) => ({
            id: entry.id,
            name: entry.name,
            what: entry.what,
            needs: McpService.needs(entry),
            connected: entry.id in current,
            better: entry.better,
            note: entry.note,
            secret: entry.secret ? { prompt: entry.secret.prompt, where: entry.secret.where, link: entry.secret.link } : undefined,
            value: entry.value ? { prompt: entry.value.prompt, placeholder: entry.value.placeholder } : undefined,
            suits: suits[entry.id],
        }));
    }

    /** Servers already suggested in this window, so each hint is said once. */
    private readonly hinted = new Set<string>();

    /**
     * One optional line when a task uses a service whose server is not connected: what connecting it would add, and
     * where. Said once per server and window, and never more than one at a time: a suggestion, not a push.
     */
    hintFor(platforms: string[]): string | undefined {
        const current = this.setting();
        for (const name of platforms) {
            const entry = CATALOG.find((e) => e.name.toLowerCase() === name.toLowerCase());
            if (!entry || entry.id in current || this.hinted.has(entry.id)) {
                continue;
            }
            this.hinted.add(entry.id);
            return `Optional: connect ${entry.name} in Settings → MCP servers, and ${entry.better}`;
        }
        return undefined;
    }

    /** Each connected server, checked now, for Settings. */
    async views(): Promise<McpServerView[]> {
        const states = await this.hub.status();
        return states.map((s) => ({ name: s.name, source: s.source, transport: s.transport, ok: s.ok, tools: s.tools, error: s.error, removable: s.source === 'FreeAgentCoder settings' }));
    }

    /** Takes a server out of FreeAgentCoder's setting, with the token it used. A project file's servers stay the project's. */
    async remove(name: string): Promise<boolean> {
        const current = this.setting();
        const key = Object.keys(current).find((k) => serverName(k) === name);
        if (!key) {
            return false;
        }
        const choice = await vscode.window.showWarningMessage(`Remove the MCP server "${name}"? You can connect it again at any time.`, { modal: true }, 'Remove');
        if (choice !== 'Remove') {
            return false;
        }
        const tokens = secretsIn(current[key]);
        const rest = { ...current };
        delete rest[key];
        await vscode.workspace.getConfiguration('freeagentcoder').update(SETTING, rest, vscode.ConfigurationTarget.Global);
        // A token another server still uses is kept.
        for (const token of tokens.filter((t) => !secretsIn(rest).includes(t))) {
            await this.context.secrets.delete(secretKey(token));
        }
        await this.hub.close();
        await this.servers();
        return true;
    }

    /** "FreeAgentCoder: Connect an MCP server": pick one from the checked list (or the one given), give what it needs, and it is in the setting. */
    async connect(id?: string, given?: { secret?: string; value?: string }): Promise<{ ok: boolean; message: string } | undefined> {
        const current = this.setting();
        let entry = id ? CATALOG.find((e) => e.id === id) : undefined;
        if (!entry) {
            const pick = await vscode.window.showQuickPick(
                CATALOG.map((e) => ({ label: e.name, description: current[e.id] ? 'connected' : (McpService.needs(e) ?? ''), detail: e.what, entry: e })),
                { placeHolder: 'Connect an MCP server: FreeAgentCoder starts it only when a task uses it', matchOnDetail: true },
            );
            if (!pick) {
                return undefined;
            }
            entry = pick.entry;
        }
        let config = entry.config;
        // From the panel: what it needs was asked there, beside the server, and nothing pops up.
        if (given) {
            if (entry.secret) {
                if (!given.secret?.trim()) {
                    return { ok: false, message: `Paste the ${entry.secret.prompt.replace(/^An? /, '').toLowerCase()} first.` };
                }
                await this.context.secrets.store(secretKey(entry.secret.name), given.secret.trim());
            }
            if (entry.value) {
                config = entry.value.apply(config, (given.value ?? '').trim());
            }
        } else if (entry.secret) {
            const token = await vscode.window.showInputBox({ title: `${entry.name}: ${entry.secret.prompt}`, prompt: entry.secret.where, password: true, ignoreFocusOut: true });
            if (!token?.trim()) {
                return;
            }
            await this.context.secrets.store(secretKey(entry.secret.name), token.trim());
        }
        if (entry.value && !given) {
            const value = await vscode.window.showInputBox({ title: entry.name, prompt: entry.value.prompt, placeHolder: entry.value.placeholder, ignoreFocusOut: true });
            if (value === undefined) {
                return undefined;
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
        const message = check.ok
            ? `Connected: ${check.tools} tools. Tasks use it when it helps.`
            : `Saved, but it did not start yet: ${check.error}${entry.note ? ` (${entry.note})` : ''}`;
        if (!given) {
            void vscode.window.showInformationMessage(`${entry.name}: ${message}`);
        }
        return { ok: check.ok, message };
    }

    /**
     * A server the person adds by hand in Settings (a command, an address, or a README's JSON): saved in the setting,
     * its token in VS Code's secret storage, then started once to show it works.
     */
    async addCustom(name: string, input: string, token?: string): Promise<{ ok: boolean; message: string }> {
        const made = customServers(name, input, !!token?.trim());
        if ('error' in made) {
            return { ok: false, message: made.error };
        }
        const current = this.setting();
        const taken = Object.keys(made.servers).find((key) => Object.keys(current).some((k) => serverName(k) === key));
        if (taken) {
            return { ok: false, message: `There is already a server called ${taken}: remove it first, or give this one another name.` };
        }
        if (made.secretName && token?.trim()) {
            await this.context.secrets.store(secretKey(made.secretName), token.trim());
        }
        await vscode.workspace.getConfiguration('freeagentcoder').update(SETTING, { ...current, ...made.servers }, vscode.ConfigurationTarget.Global);
        await this.servers();
        const counts: string[] = [];
        for (const key of Object.keys(made.servers)) {
            try {
                counts.push(`${key}, ${(await this.hub.tools(key)).length} tools`);
            } catch (error) {
                return { ok: false, message: `Saved, but ${key} did not start: ${(error as Error).message}. Check the command or address, then press Check again.` };
            }
        }
        return { ok: true, message: `Connected: ${counts.join('; ')}. Tasks use it when it helps.` };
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
