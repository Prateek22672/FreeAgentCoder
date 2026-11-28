import { spawn, type ChildProcess } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { stopBrowser } from './stopBrowser';

/**
 * A live connection to a browser already on the computer, over a private pipe. There is no open port, so nothing else
 * on the computer can reach it, and it runs in a throwaway profile: none of the person's logins, cookies or extensions.
 */

export type BrowserEvent = { method: string; params: Record<string, unknown>; sessionId?: string };

export class BrowserPipe {
    private next = 1;
    private buffer = Buffer.alloc(0);
    private readonly waiting = new Map<number, { resolve: (value: Record<string, unknown>) => void; reject: (error: Error) => void }>();
    private readonly listeners = new Set<(event: BrowserEvent) => void>();
    private closed = false;
    private readonly gone: Promise<void>;

    private constructor(
        private readonly child: ChildProcess,
        private readonly input: Writable,
        output: Readable,
        private readonly profile: string,
    ) {
        output.on('data', (chunk: Buffer) => this.receive(chunk));
        output.on('error', () => undefined);
        input.on('error', () => undefined);
        this.gone = new Promise((resolve) => child.once('close', () => resolve()));
        void this.gone.then(() => {
            this.closed = true;
            for (const wait of this.waiting.values()) {
                wait.reject(new Error('The browser closed.'));
            }
            this.waiting.clear();
        });
    }

    /** Starts the browser: hidden, or a real window when the person is watching. */
    static async open(browser: string, options: { visible?: boolean; width?: number; height?: number } = {}): Promise<BrowserPipe> {
        const profile = await fs.mkdtemp(path.join(tmpdir(), 'fac-test-'));
        const child = spawn(
            browser,
            [
                ...(options.visible ? ['--window-position=60,40'] : ['--headless=new', '--disable-gpu']),
                '--remote-debugging-pipe',
                '--no-first-run',
                '--no-default-browser-check',
                '--disable-extensions',
                '--disable-sync',
                '--disable-background-networking',
                '--disable-features=Translate,MediaRouter',
                '--mute-audio',
                `--user-data-dir=${profile}`,
                `--window-size=${options.width ?? 1280},${options.height ?? 820}`,
                'about:blank',
            ],
            // The browser reads commands from the fourth stream and answers on the fifth.
            { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: !options.visible },
        );
        const pipe = new BrowserPipe(child, child.stdio[3] as Writable, child.stdio[4] as Readable, profile);
        child.once('error', () => void pipe.close());
        return pipe;
    }

    get isClosed(): boolean {
        return this.closed;
    }

    /** Calls for every event from the browser; the returned function stops it. */
    on(listener: (event: BrowserEvent) => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    send<T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}, sessionId?: string, timeoutMs = 15_000): Promise<T> {
        if (this.closed) {
            return Promise.reject(new Error('The browser closed.'));
        }
        const id = this.next++;
        return new Promise<T>((resolve, reject) => {
            const timer = setTimeout(() => {
                this.waiting.delete(id);
                reject(new Error(`The browser did not answer ${method}.`));
            }, timeoutMs);
            this.waiting.set(id, {
                resolve: (value) => {
                    clearTimeout(timer);
                    resolve(value as T);
                },
                reject: (error) => {
                    clearTimeout(timer);
                    reject(error);
                },
            });
            this.input.write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
        });
    }

    async close(): Promise<void> {
        if (!this.closed) {
            // The browser and its helpers: killed alone, the helpers stayed running after each test (stopBrowser.ts).
            stopBrowser(this.child);
            await Promise.race([this.gone, new Promise((resolve) => setTimeout(resolve, 3000))]);
        }
        // The browser can hold its profile for a moment after it exits.
        void fs.rm(this.profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 }).catch(() => undefined);
    }

    private receive(chunk: Buffer): void {
        this.buffer = Buffer.concat([this.buffer, chunk]);
        for (let end = this.buffer.indexOf(0); end >= 0; end = this.buffer.indexOf(0)) {
            const text = this.buffer.toString('utf8', 0, end);
            this.buffer = this.buffer.subarray(end + 1);
            let message: { id?: number; method?: string; params?: Record<string, unknown>; result?: Record<string, unknown>; error?: { message?: string }; sessionId?: string };
            try {
                message = JSON.parse(text);
            } catch {
                continue;
            }
            if (message.id !== undefined) {
                const wait = this.waiting.get(message.id);
                this.waiting.delete(message.id);
                if (message.error) {
                    wait?.reject(new Error(message.error.message ?? 'The browser refused.'));
                } else {
                    wait?.resolve(message.result ?? {});
                }
            } else if (message.method) {
                for (const listener of this.listeners) {
                    listener({ method: message.method, params: message.params ?? {}, sessionId: message.sessionId });
                }
            }
        }
    }
}
