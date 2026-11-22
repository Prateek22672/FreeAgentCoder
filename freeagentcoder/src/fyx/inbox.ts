import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { COMPANION_DIR, linkKey, sameFolder } from './desktop';

/**
 * Everything Fyx on the desktop asks of FreeAgentCoder: Allow or Deny the OK it waits on, Stop, a new task, the chat in
 * front, the person's keys. Not through a vscode:// link, which makes VS Code ask "Allow this extension to open this URI?"
 * each time: Fyx writes ~/.freeagentcoder/inbox/<window>.<nonce>.json, and the window reads, removes and checks each one.
 * A command counts only when it is signed with the secret in link.key (made by Fyx, read by the two of them), names this
 * window, is no older than two minutes, and was never seen before. With VS Code closed, or the project not open, it is
 * addressed to "any" window, for whichever opens that project first, and Fyx starts VS Code. desktop/fyx/lib/inbox.js
 * writes the same format.
 */

/** ask: open VS Code's own "Ask Fyx" box here (see sendAsk below). */
/** get-fyx: the pill's "Get Fyx for desktop", which opens the download this build knows (Fyx 0.8.24). */
export type InboxAction = 'allow' | 'allow-rest' | 'deny' | 'stop' | 'queue' | 'focus' | 'share-keys' | 'ask' | 'get-fyx';
const ACTIONS = new Set<InboxAction>(['allow', 'allow-rest', 'deny', 'stop', 'queue', 'focus', 'share-keys', 'ask', 'get-fyx']);
export const ANY_WINDOW = 'any';

export interface InboxCommand {
    action: InboxAction;
    window: string;
    /** The approval it answers; for queue, the screen grab that goes with the task. */
    id: string;
    /** The next task, for queue. */
    text: string;
    at: number;
    nonce: string;
    /** For a window not open yet: the project it is for. Only a window with this folder takes it. */
    folder?: string;
}

const MAX_AGE_MS = 2 * 60 * 1000;
/** VS Code may have to start first. */
const MAX_AGE_ANY_MS = 5 * 60 * 1000;

export function signCommand(c: InboxCommand, secret: string): string {
    const signed = [c.action, c.window, c.id, c.text, c.at, c.nonce, ...(c.folder ? [c.folder] : [])];
    return createHmac('sha256', `fyx-inbox:${secret}`).update(JSON.stringify(signed)).digest('hex');
}

/** The command, if it is genuine, fresh, new and for this window; otherwise nothing. */
export function readCommand(raw: unknown, secret: string, window: string, now: number, seen: Set<string>): InboxCommand | undefined {
    if (!raw || typeof raw !== 'object') {
        return undefined;
    }
    const r = raw as Record<string, unknown>;
    const c: InboxCommand = {
        action: r.action as InboxAction,
        window: typeof r.window === 'string' ? r.window : '',
        id: typeof r.id === 'string' ? r.id.slice(0, 100) : '',
        text: typeof r.text === 'string' ? r.text.slice(0, 2000) : '',
        at: Number(r.at),
        nonce: typeof r.nonce === 'string' ? r.nonce : '',
        ...(typeof r.folder === 'string' && r.folder ? { folder: r.folder } : {}),
    };
    if (!ACTIONS.has(c.action) || (c.window !== window && c.window !== ANY_WINDOW) || !/^[a-f0-9-]{8,64}$/i.test(c.nonce) || seen.has(c.nonce)) {
        return undefined;
    }
    if (!Number.isFinite(c.at) || c.at < now - (c.window === ANY_WINDOW ? MAX_AGE_ANY_MS : MAX_AGE_MS) || c.at > now + 30_000) {
        return undefined;
    }
    const sig = Buffer.from(typeof r.sig === 'string' ? r.sig : '', 'hex');
    const expected = Buffer.from(signCommand(c, secret), 'hex');
    if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) {
        return undefined;
    }
    seen.add(c.nonce);
    return c;
}

/**
 * Whether an "any" command is this window's to take. With a project named, only that project's window; otherwise whichever
 * window sees it first. Windows race for it by renaming the file, so one window takes it, once.
 */
export function isMine(folder: string | undefined, root: string | undefined): boolean {
    return !folder || (!!root && sameFolder(folder, root));
}

/** Watches the inbox for this window's commands, once Fyx is linked (nothing is made or watched before that). */
export function watchInbox(window: string, onCommand: (c: InboxCommand) => void, dir = path.join(COMPANION_DIR, 'inbox'), root: () => string | undefined = () => undefined): { dispose(): void } {
    const seen = new Set<string>();
    let busy = false;
    let watcher: fs.FSWatcher | undefined;
    const sweep = async () => {
        if (busy) {
            return;
        }
        busy = true;
        try {
            const secret = await linkKey(path.dirname(dir));
            if (!secret) {
                return;
            }
            if (!watcher) {
                await fs.promises.mkdir(dir, { recursive: true });
                watcher = fs.watch(dir, () => void sweep());
            }
            const names = (await fs.promises.readdir(dir).catch(() => [] as string[])).filter((n) => (n.startsWith(`${window}.`) || n.startsWith(`${ANY_WINDOW}.`)) && n.endsWith('.json'));
            for (const name of names) {
                let file = path.join(dir, name);
                let text = await fs.promises.readFile(file, 'utf8').catch(() => '');
                if (name.startsWith(`${ANY_WINDOW}.`)) {
                    let wanted: { folder?: unknown; at?: unknown } = {};
                    try {
                        wanted = JSON.parse(text);
                    } catch {
                        // Half written: looked at again in a moment.
                        continue;
                    }
                    const old = Date.now() - Number(wanted.at) > MAX_AGE_ANY_MS;
                    if (!old && !isMine(typeof wanted.folder === 'string' ? wanted.folder : undefined, root())) {
                        continue;
                    }
                    const claimed = `${file}.${window}.taken`;
                    if (!(await fs.promises.rename(file, claimed).then(() => true, () => false))) {
                        continue;
                    }
                    file = claimed;
                    text = await fs.promises.readFile(file, 'utf8').catch(() => '');
                }
                await fs.promises.rm(file, { force: true });
                let raw: unknown;
                try {
                    raw = JSON.parse(text);
                } catch {
                    continue;
                }
                const command = readCommand(raw, secret, window, Date.now(), seen);
                if (command) {
                    onCommand(command);
                }
            }
        } catch {
            // Tried again in a moment.
        } finally {
            busy = false;
        }
    };
    // The watch answers at once; a slow look now and then catches what it misses, and notices Fyx being linked.
    const timer = setInterval(() => void sweep(), 3_000);
    void sweep();
    return {
        dispose() {
            watcher?.close();
            clearInterval(timer);
        },
    };
}

/**
 * The other way: what the person typed into VS Code's own "Ask Fyx" box, for Fyx to answer. Fyx's shortcut opens that box
 * (the "ask" command) while VS Code is in front and typing is on, so VS Code keeps the focus the whole time: the box is
 * VS Code's own, and nothing on the desktop takes the keyboard. Written to ~/.freeagentcoder/asks/<nonce>.json and signed
 * with link.key like the inbox; desktop/fyx/lib/inbox.js takeAsks reads the same format.
 */
export interface AskForFyx {
    text: string;
    window: string;
    at: number;
    nonce: string;
}

export function signAsk(a: AskForFyx, secret: string): string {
    return createHmac('sha256', `fyx-ask:${secret}`).update(JSON.stringify([a.text, a.window, a.at, a.nonce])).digest('hex');
}

export async function sendAsk(text: string, window: string, secret: string, now = Date.now(), dir = path.join(COMPANION_DIR, 'asks')): Promise<AskForFyx> {
    const a: AskForFyx = { text: text.trim().slice(0, 2000), window, at: now, nonce: randomBytes(16).toString('hex') };
    await fs.promises.mkdir(dir, { recursive: true });
    const file = path.join(dir, `${a.nonce}.json`);
    await fs.promises.writeFile(`${file}.tmp`, JSON.stringify({ ...a, sig: signAsk(a, secret) }));
    // Renamed into place whole, so Fyx never reads half a file.
    await fs.promises.rename(`${file}.tmp`, file);
    return a;
}
