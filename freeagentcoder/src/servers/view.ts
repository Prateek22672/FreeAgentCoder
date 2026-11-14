import type { ServerView } from '../shared/protocol';

/**
 * The dev servers running on this computer, as the panel lists them: the
 * address, the project it belongs to, what runs it, and whether FreeAgentCoder
 * started it. A person had no way to see that two servers from an earlier
 * test still held 5173 and 4000, or to stop them without a terminal.
 */

export interface Listening {
    port: number;
    pid: number;
    command?: string;
    program?: string;
}

export interface Started {
    pid: number;
    cwd: string;
    port?: number;
}

const TOOLS: [RegExp, string][] = [
    [/\bvite\b/i, 'Vite'],
    [/\bnext(?:\.js)?\b[^\n]*\b(?:dev|start)\b|[\\/]next[\\/]dist/i, 'Next.js'],
    [/\bastro\b/i, 'Astro'],
    [/\bng\s+serve\b|@angular/i, 'Angular'],
    [/\breact-scripts\b/i, 'Create React App'],
    [/\btsx\b/i, 'Node (tsx)'],
    [/\bnodemon\b/i, 'Node (nodemon)'],
    [/\bts-node\b/i, 'Node (ts-node)'],
    [/\b(?:uvicorn|fastapi)\b/i, 'Python (uvicorn)'],
    [/\bflask\b/i, 'Python (Flask)'],
    [/\bmanage\.py\b/i, 'Django'],
    [/\bhttp-server\b|\bserve\b|\blive-server\b/i, 'Static server'],
];

/** What runs it: Vite, Next.js, a Node server. */
export function toolOf(command = '', program = ''): string {
    for (const [pattern, name] of TOOLS) {
        if (pattern.test(command)) {
            return name;
        }
    }
    return /python/i.test(program) ? 'Python' : /java/i.test(program) ? 'Java' : /dotnet/i.test(program) ? '.NET' : 'Node';
}

/** The project a command runs in, from the path it names: "new2 · client" for …\new2\client\node_modules\…\vite.js. */
export function projectOf(command = '', cwd?: string): string | undefined {
    const name = (dir: string) => {
        const parts = dir.split(/[\\/]+/).filter(Boolean);
        const last = parts.at(-1);
        const parent = parts.at(-2);
        return last && parent && /^(?:client|server|frontend|backend|web|api|app)$/i.test(last) ? `${parent} · ${last}` : last;
    };
    if (cwd) {
        return name(cwd);
    }
    const inModules = /([A-Za-z]:[\\/][^"]*?|\/[^"\s]*?)[\\/]node_modules[\\/]/.exec(command)?.[1];
    if (inModules) {
        return name(inModules);
    }
    const script = /([A-Za-z]:[\\/][^"\s]+|\/[^"\s]+)[\\/][^\\/"\s]+\.(?:m?js|ts|py)\b/.exec(command)?.[1];
    return script ? name(script) : undefined;
}

/** A path as compared: one kind of slash, one case (Windows). */
const pathKey = (p: string) => p.replace(/\\/g, '/').toLowerCase();

/** The record of the start a listener belongs to: by its port, else by its folder in the listener's command line. */
export function recordFor<T extends Started>(l: Pick<Listening, 'port' | 'command'>, started: T[]): T | undefined {
    const command = pathKey(l.command ?? '');
    return started.find((s) => s.port === l.port) ?? started.find((s) => !!s.cwd && command.includes(pathKey(s.cwd)));
}

export function serverViews(listening: Listening[], started: Started[]): ServerView[] {
    return listening.map((l) => {
        // The record holds the shell FreeAgentCoder started; the listener is its server, found by port or by folder.
        const record = recordFor(l, started);
        return {
            port: l.port,
            url: `http://localhost:${l.port}/`,
            pid: l.pid,
            // The folder in its own command line is the closest ("new2 · server"); the folder it was started from next.
            project: projectOf(l.command) ?? projectOf('', record?.cwd) ?? `port ${l.port}`,
            tool: toolOf(l.command, l.program),
            ours: !!record,
        };
    });
}

/** The header button's words: how many run, start or failed ("2 running · 1 starting"). */
export function runningWords(list: ServerView[]): string {
    const count = (state: ServerView['state']) => list.filter((s) => s.state === state).length;
    const parts = [count(undefined) ? `${count(undefined)} running` : '', count('starting') ? `${count('starting')} starting` : '', count('failed') ? `${count('failed')} failed` : ''].filter(Boolean);
    return parts.join(' · ') || (count('stopping') ? 'Stopping…' : '');
}

/** A server FreeAgentCoder started, as its session saw it (AgentSession.serverStarts). */
export interface StartRecord {
    pid?: number;
    command: string;
    cwd: string;
    startedAt: number;
    port?: number;
    exited: boolean;
    exitCode: number | null;
    /** Still coming up: a server command that has not said it is ready. */
    starting: boolean;
    address?: string;
    errors: string[];
}

/** How long a failed start stays in the list, so the person sees it and why, before it goes by itself. */
export const FAILED_SHOWN_MS = 10 * 60_000;
/** A start that never said where it serves, after this long, is not a server the panel can name. */
const STARTING_SHOWN_MS = 10 * 60_000;

const portIn = (address?: string) => {
    const port = Number(/:(\d{2,5})\b/.exec(address ?? '')?.[1]);
    return Number.isFinite(port) && port > 0 ? port : undefined;
};

/**
 * The running list with what the panel could not see before: a server FreeAgentCoder started that is still coming
 * up (Starting), or that stopped with an error (Failed, with why), and the ones Stop was pressed on (Stopping) until
 * their port is free. A server someone stopped on purpose is never shown as failed: only one that printed an error and
 * stopped, or stopped with an error code before it ever served.
 */
export function withStates(running: ServerView[], starts: StartRecord[], stopping: Set<number>, now = Date.now()): ServerView[] {
    const out: ServerView[] = running.map((server) => (stopping.has(server.pid) ? { ...server, state: 'stopping' } : server));
    for (const start of starts) {
        if (start.pid !== undefined && stopping.has(start.pid)) {
            continue;
        }
        const port = start.port ?? portIn(start.address);
        if (port !== undefined && running.some((server) => server.port === port)) {
            continue;
        }
        const project = projectOf('', start.cwd) ?? 'project';
        const tool = toolOf(start.command);
        const url = start.address ? `${start.address.replace(/\/+$/, '')}/` : '';
        if (!start.exited) {
            if (start.starting && now - start.startedAt < STARTING_SHOWN_MS) {
                out.push({ port: port ?? 0, url, pid: start.pid ?? 0, project, tool, ours: true, state: 'starting', detail: start.command });
            }
            continue;
        }
        const crashed = start.errors.length > 0 || (!start.address && start.exitCode !== null && start.exitCode !== 0);
        if (crashed && now - start.startedAt < FAILED_SHOWN_MS) {
            out.push({ port: port ?? 0, url: '', pid: start.pid ?? 0, project, tool, ours: true, state: 'failed', detail: start.errors[0] ?? `It stopped before it served (exit ${start.exitCode}).` });
        }
    }
    return out;
}

/**
 * The list kept steady: a server shown before stays until its port is free. The scan behind it (netstat, then
 * PowerShell for the program's name) runs out of time on a busy computer, and a scan that failed or missed a server
 * hid the green button for ten seconds, then showed it again: it blinked while the servers ran on.
 */
export async function steadyServers(shown: ServerView[], scanned: ServerView[] | undefined, busy: (port: number) => Promise<boolean>): Promise<ServerView[]> {
    const now = scanned ?? [];
    const kept: ServerView[] = [];
    // Only running ones are kept by their port: a starting or failed row is drawn again from the session each time.
    for (const server of shown.filter((s) => s.state === undefined || s.state === 'stopping')) {
        if (!now.some((s) => s.port === server.port) && (await busy(server.port).catch(() => false))) {
            kept.push(server);
        }
    }
    return [...now, ...kept].sort((a, b) => a.port - b.port);
}
