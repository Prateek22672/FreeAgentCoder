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

export function serverViews(listening: Listening[], started: Started[]): ServerView[] {
    return listening.map((l) => {
        // The record holds the shell FreeAgentCoder started; the listener is its server, found by port or by folder.
        const record = started.find((s) => s.port === l.port || (s.cwd && (l.command ?? '').toLowerCase().includes(s.cwd.toLowerCase())));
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

/**
 * The list kept steady: a server shown before stays until its port is free. The scan behind it (netstat, then
 * PowerShell for the program's name) runs out of time on a busy computer, and a scan that failed or missed a server
 * hid the green button for ten seconds, then showed it again: it blinked while the servers ran on.
 */
export async function steadyServers(shown: ServerView[], scanned: ServerView[] | undefined, busy: (port: number) => Promise<boolean>): Promise<ServerView[]> {
    const now = scanned ?? [];
    const kept: ServerView[] = [];
    for (const server of shown) {
        if (!now.some((s) => s.port === server.port) && (await busy(server.port).catch(() => false))) {
            kept.push(server);
        }
    }
    return [...now, ...kept].sort((a, b) => a.port - b.port);
}
