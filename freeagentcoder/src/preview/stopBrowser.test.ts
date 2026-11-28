import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import type { ChildProcess } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { whenBrowserDone } from './stopBrowser';

/** A browser process as the check sees it: exits, with its output pipes still held open by a helper. */
function browser(): ChildProcess {
    const child = new EventEmitter() as unknown as ChildProcess & EventEmitter;
    Object.assign(child, { stdout: new PassThrough(), stderr: new PassThrough(), pid: 1, exitCode: null });
    return child;
}

describe('waiting for a browser that exited while a helper holds its pipes (28 Nov: a task held 45 minutes)', () => {
    it('finishes a moment after the exit, without waiting for the pipes to close', async () => {
        const child = browser();
        let done = 0;
        whenBrowserDone(child, () => done++, 20);
        child.emit('exit', 0);
        expect(done).toBe(0);
        await new Promise((resolve) => setTimeout(resolve, 60));
        expect(done).toBe(1);
        // The pipes closing later does not call it again.
        child.emit('close', 0);
        expect(done).toBe(1);
    });

    it('finishes at once when the pipes close as they should', () => {
        const child = browser();
        let done = 0;
        whenBrowserDone(child, () => done++, 20);
        child.emit('exit', 0);
        child.emit('close', 0);
        expect(done).toBe(1);
    });
});
