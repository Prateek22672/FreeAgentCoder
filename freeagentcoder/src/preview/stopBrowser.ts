import { spawn, type ChildProcess } from 'node:child_process';

/**
 * Stops a browser and every process it started. Killing only the main process leaves its helpers running on Windows,
 * and a helper started with --enable-logging=stderr holds the output pipe open, so the call waiting for the browser's
 * output to close never returns (28 Nov: a page check held a task for 45 minutes).
 */
export function stopBrowser(child: ChildProcess): void {
    if (child.pid === undefined || child.exitCode !== null) {
        return;
    }
    if (process.platform === 'win32') {
        const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
        killer.on('error', () => child.kill());
        return;
    }
    child.kill('SIGKILL');
}

/**
 * Calls `done` once the browser's output is read: when its pipes close, or `graceMs` after the browser itself exited if
 * a helper still holds them open (its output so far is what the check gets). Called at most once.
 */
export function whenBrowserDone(child: ChildProcess, done: () => void, graceMs = 3_000): void {
    let called = false;
    let grace: NodeJS.Timeout | undefined;
    const finish = () => {
        if (called) {
            return;
        }
        called = true;
        clearTimeout(grace);
        done();
    };
    child.on('exit', () => {
        grace = setTimeout(() => {
            child.stdout?.destroy();
            child.stderr?.destroy();
            finish();
        }, graceMs);
    });
    child.on('close', finish);
}
