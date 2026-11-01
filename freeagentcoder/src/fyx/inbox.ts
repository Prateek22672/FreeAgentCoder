import { createHmac, timingSafeEqual } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { COMPANION_DIR, linkKey } from './desktop';

/**
 * Answers from Fyx on the desktop to this window's agent, without bringing VS Code to the front: Allow or Deny the
 * OK it waits on, Stop, or the next task. Fyx writes ~/.freeagentcoder/inbox/<window>.<nonce>.json; the window reads,
 * removes and checks each one. A command counts only when it is signed with the secret in link.key (made by Fyx, read
 * by the two of them), names this window, is no older than two minutes, and was never seen before. desktop/fyx/
 * lib/inbox.js writes the same format.
 */

export type InboxAction = 'allow' | 'allow-rest' | 'deny' | 'stop' | 'queue';
const ACTIONS = new Set<InboxAction>(['allow', 'allow-rest', 'deny', 'stop', 'queue']);

export interface InboxCommand {
    action: InboxAction;
    window: string;
    /** The approval it answers. */
    id: string;
    /** The next task, for queue. */
    text: string;
    at: number;
    nonce: string;
}

const MAX_AGE_MS = 2 * 60 * 1000;

export function signCommand(c: InboxCommand, secret: string): string {
    return createHmac('sha256', `fyx-inbox:${secret}`).update(JSON.stringify([c.action, c.window, c.id, c.text, c.at, c.nonce])).digest('hex');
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
    };
    if (!ACTIONS.has(c.action) || c.window !== window || !/^[a-f0-9-]{8,64}$/i.test(c.nonce) || seen.has(c.nonce)) {
        return undefined;
    }
    if (!Number.isFinite(c.at) || c.at < now - MAX_AGE_MS || c.at > now + 30_000) {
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

/** Watches the inbox for this window's commands, once Fyx is linked (nothing is made or watched before that). */
export function watchInbox(window: string, onCommand: (c: InboxCommand) => void, dir = path.join(COMPANION_DIR, 'inbox')): { dispose(): void } {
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
            const names = (await fs.promises.readdir(dir).catch(() => [] as string[])).filter((n) => n.startsWith(`${window}.`) && n.endsWith('.json'));
            for (const name of names) {
                const file = path.join(dir, name);
                const text = await fs.promises.readFile(file, 'utf8').catch(() => '');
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
