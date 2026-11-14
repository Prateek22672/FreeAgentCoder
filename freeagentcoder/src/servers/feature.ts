import * as vscode from 'vscode';
import { devServers, knownServers, portBusy, stopPid } from '@agentic/core/node';
import type { FromWebview, ServerView, ToWebview } from '../shared/protocol';
import { changedSinceStart, proxiedApiPort, reloadsByItself } from './health';
import { recordFor, serverViews, steadyServers, withStates, type StartRecord } from './view';

/**
 * The servers running on this computer, as the panel lists them: found every 10 seconds and after each task, with
 * where each is in its life, whether a site reaches its API, and whether a server needs a restart; and Open, Stop and
 * Refresh. The first feature moved out of the 3,700-line controller (0.6.9 plan, architecture §8): it owns its
 * messages, so it changes without touching the rest.
 */
export interface ServersHost {
    post(message: ToWebview): void;
    /** The servers the agent started in this window (AgentSession.serverStarts). */
    starts(): StartRecord[];
    toast(message: string, level: 'info' | 'error'): void;
    openPreview(url: string): Promise<void>;
}

export class ServersFeature implements vscode.Disposable {
    /** The list as last shown, as JSON: compared to post only changes. */
    private shown = '';
    private timer?: ReturnType<typeof setInterval>;
    /** Stop pressed: these are shown as Stopping, never as failed for having been stopped. */
    private readonly stopping = new Set<number>();
    /** Files changed lately (the tasks' writes and the person's saves), for "restart needed". */
    private readonly recentChanges = new Set<string>();
    /** Each folder's dev-proxy API port, read at most once a minute. */
    private readonly apiPorts = new Map<string, { at: number; port?: number }>();
    /** The listeners of the last scan, so Stop finds how a server was started the way the list did. */
    private listeners: Awaited<ReturnType<typeof devServers>> = [];

    constructor(private readonly host: ServersHost) {}

    /** Keeps the list current: now, every 10 seconds, and after each task. */
    watch(): void {
        void this.refresh(true);
        this.timer ??= setInterval(() => void this.refresh(), 10_000);
    }

    dispose(): void {
        clearInterval(this.timer);
    }

    /**
     * Who started what: the servers remembered by their address, and the starts of this window's tasks. A start whose
     * command did several things ("npm run dev & sleep 10 curl …") never said its address in time and was not
     * remembered, so Stop said "FreeAgentCoder did not start this server" for its own API (14 Nov).
     */
    private starters(): { pid: number; cwd: string; command: string; port?: number }[] {
        const fromTasks = this.host
            .starts()
            .filter((s) => !s.exited && s.pid !== undefined && s.cwd)
            .map((s) => ({ pid: s.pid!, cwd: s.cwd, command: s.command, port: s.port }));
        return [...knownServers(), ...fromTasks];
    }

    /** What is listening now, with no states: for the agent's note on this computer. */
    async list(): Promise<ServerView[]> {
        const started = this.starters();
        // Their ports are tried too where the system lists no listener (see devServers).
        this.listeners = await devServers(started.flatMap((record) => (record.port ? [record.port] : [])));
        return serverViews(this.listeners, started);
    }

    noteChange(file: string): void {
        this.recentChanges.delete(file);
        this.recentChanges.add(file);
        if (this.recentChanges.size > 300) {
            this.recentChanges.delete(this.recentChanges.values().next().value!);
        }
    }

    /** What a running server the agent started can add: its API is up or not, and whether it needs a restart. */
    private async health(list: ServerView[], starts: StartRecord[]): Promise<ServerView[]> {
        return Promise.all(
            list.map(async (row) => {
                const record = row.state === undefined ? starts.find((s) => !s.exited && (s.port === row.port || (row.pid && s.pid === row.pid))) : undefined;
                if (!record) {
                    return row;
                }
                const cached = this.apiPorts.get(record.cwd);
                const fresh = cached && Date.now() - cached.at < 60_000;
                const apiPort = fresh ? cached.port : await proxiedApiPort(record.cwd);
                this.apiPorts.set(record.cwd, { at: fresh ? cached.at : Date.now(), port: apiPort });
                // A port that listens is enough: an HTTP request every ten seconds would fill the API's own log.
                const reaches = apiPort && apiPort !== row.port ? { port: apiPort, ok: await portBusy(apiPort).catch(() => false) } : undefined;
                const restart = (await reloadsByItself(record.command, record.cwd)) === false ? await changedSinceStart(record.cwd, record.startedAt, this.recentChanges) : [];
                return { ...row, ...(reaches ? { reaches } : {}), ...(restart.length ? { restart } : {}) };
            }),
        );
    }

    async refresh(force = false): Promise<void> {
        // A scan that ran out of time never hides a server whose port still answers: the button blinked.
        const shown = JSON.parse(this.shown || '[]') as ServerView[];
        const running = await steadyServers(shown, await this.list().catch(() => undefined), portBusy);
        // Stop pressed: Stopping while its port still answers, then gone, and never shown as failed for it.
        const starts = this.host.starts();
        const states = withStates(running, starts, this.stopping);
        const list = await this.health(states, starts).catch(() => states);
        const json = JSON.stringify(list);
        if (force || json !== this.shown) {
            this.shown = json;
            this.host.post({ type: 'servers', servers: list });
        }
    }

    /** The panel's Open, Stop and Refresh; false for a message that is not about servers. */
    async handle(message: FromWebview): Promise<boolean> {
        switch (message.type) {
            case 'openServer':
                // Only an address the list itself showed: a local dev server.
                if (/^http:\/\/localhost:\d{2,5}\/$/.test(message.url)) {
                    await this.host.openPreview(message.url);
                }
                return true;
            case 'stopServer':
                await this.stop(message.pid);
                return true;
            case 'refreshServers':
                await this.refresh(true);
                return true;
            default:
                return false;
        }
    }

    private async stop(pid: number): Promise<void> {
        const shown = (JSON.parse(this.shown || '[]') as ServerView[]).find((server) => server.pid === pid);
        if (!shown) {
            return;
        }
        if (shown.state === 'starting') {
            // Its own start, not yet serving: stopped at once, nothing to ask, nothing to start again.
            this.stopping.add(shown.pid);
            stopPid(shown.pid);
            this.host.toast(`Stopped ${shown.tool} while it was starting (${shown.project}).`, 'info');
            setTimeout(() => void this.refresh(true), 800);
            return;
        }
        const address = shown.url.replace(/\/$/, '');
        // How FreeAgentCoder started it, so it can be started again; a program it did not start cannot be. Found the way
        // the list found it: by port, else by its folder in the listener's command line.
        const all = this.starters();
        const listener = this.listeners.find((l) => l.pid === shown.pid || l.port === shown.port);
        // Its own start (by port) is stopped with it and can be started again; a start found only by its folder is one
        // that ran several servers at once ("npm run dev" with the site and the API): only this one stops.
        const started = all.filter((r) => r.port === shown.port);
        const together = started.length ? undefined : listener ? recordFor(listener, all) : undefined;
        const again = started.find((r) => r.command && r.cwd);
        if (!again && !together) {
            const choice = await vscode.window.showWarningMessage(
                `Stop ${address}?`,
                { modal: true, detail: `FreeAgentCoder did not start this server (${shown.project} · ${shown.tool}, process ${shown.pid}), so it cannot start it again for you.` },
                'Stop it',
            );
            if (choice !== 'Stop it') {
                return;
            }
        }
        // Shown as Stopping at once, until its port is free; and never as failed for having been stopped.
        this.stopping.add(shown.pid);
        for (const record of started) {
            this.stopping.add(record.pid);
        }
        const list = (JSON.parse(this.shown) as ServerView[]).map((server) => (server.pid === shown.pid ? { ...server, state: 'stopping' as const } : server));
        this.shown = JSON.stringify(list);
        this.host.post({ type: 'servers', servers: list });
        stopPid(shown.pid);
        // The shell FreeAgentCoder started it from goes too, so nothing restarts it.
        for (const record of started) {
            stopPid(record.pid);
        }
        if (again) {
            // A Stop pressed by mistake is one click from undone: the same command, in the same folder, in a terminal.
            void vscode.window.showInformationMessage(`Stopped ${shown.tool} on ${address} (${shown.project}).`, 'Start again').then((choice) => {
                if (choice === 'Start again') {
                    const terminal = vscode.window.createTerminal({ name: `${shown.project} (started again)`, cwd: again.cwd });
                    terminal.show(true);
                    terminal.sendText(again.command);
                    setTimeout(() => void this.refresh(true), 4_000);
                }
            });
        } else if (together) {
            const how = together.command.split(/\s*(?:&&|&|;)\s*/).find((part) => /\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:dev|start)\b/.test(part)) ?? together.command;
            this.host.toast(`Stopped ${shown.tool} on ${address} (${shown.project}). FreeAgentCoder started it with "${how.trim().slice(0, 60)}", which runs the others too: run that again to start it.`, 'info');
        } else {
            this.host.toast(`Stopped ${shown.tool} on ${address} (${shown.project}).`, 'info');
        }
        // Stopping until its port frees, then gone; the next scans settle it.
        setTimeout(() => void this.refresh(true), 800);
        setTimeout(() => void this.refresh(true), 3_000);
    }
}
