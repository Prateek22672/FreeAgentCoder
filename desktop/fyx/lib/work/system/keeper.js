'use strict';

/**
 * "Keep my dev server running": a watcher that notices the server stop, keeps its last lines, starts the same command
 * in the same folder again (at most 3 times in 10 minutes), checks its port answers, and says plainly when it gives up.
 *
 *   const k = createKeeper({ name: 'vite', file, args, cwd, port: 5173, pid }, ctx); k.start(); … k.stop();
 *
 * `pid` adopts a server already running (Fyx did not start it, so its earlier output is not visible; Fyx watches it
 * with ctx.alive(pid) every `pollMs`). Without `pid` the keeper starts it at once with ctx.spawn.
 *
 * ctx: spawn(file, args, { cwd, onLine, onExit }) → { pid, stop() }; probe(url) → { ok }; alive(pid) → boolean;
 * now(); wait(ms) (a promise; tests make it instant); report(event) with event { kind, text, lines? }:
 *   started | up | restarting | slow | gave-up | stopped | cant-start
 */

const DEFAULTS = { maxRestarts: 3, windowMs: 10 * 60_000, logLines: 20, readyMs: 30_000, pollMs: 5000, backoffMs: [1000, 3000, 5000], probeEveryMs: 1000 };

function createKeeper(config, ctx) {
    const cfg = { ...DEFAULTS, ...config };
    const name = cfg.name || 'the dev server';
    const now = () => (ctx.now ? ctx.now() : Date.now());
    const wait = ctx.wait || ((ms) => new Promise((r) => setTimeout(r, ms)));
    const report = (event) => {
        events.push(event);
        try {
            (cfg.onReport || ctx.report || (() => undefined))(event);
        } catch {
            // A report that fails must never stop the watching.
        }
    };
    const events = [];
    const lines = [];
    const restarts = [];
    let handle;
    let pid = cfg.pid;
    let status = 'idle';
    let stopped = false;
    let generation = 0;
    let settle;
    const done = new Promise((r) => {
        settle = r;
    });

    const keepLine = (line) => {
        lines.push(String(line).slice(0, 400));
        if (lines.length > cfg.logLines) {
            lines.shift();
        }
    };

    function launch() {
        const gen = ++generation;
        status = 'running';
        lines.length = 0;
        let exited = false;
        const onExit = (info) => {
            if (exited) {
                return;
            }
            exited = true;
            // Handled after spawn() returns, even when the program ends at once.
            Promise.resolve().then(() => exitedWith(info || {}, gen));
        };
        try {
            handle = ctx.spawn(cfg.file, cfg.args || [], { cwd: cfg.cwd, onLine: keepLine, onExit });
            pid = handle && handle.pid;
        } catch (error) {
            onExit({ code: null, error: String((error && error.message) || error) });
            return;
        }
        if (cfg.port && ctx.probe) {
            checkPort(gen);
        }
    }

    async function checkPort(gen) {
        const until = now() + cfg.readyMs;
        while (!stopped && gen === generation && status === 'running') {
            const r = await ctx.probe(`http://127.0.0.1:${cfg.port}/`).catch(() => ({ ok: false }));
            if (stopped || gen !== generation || status !== 'running') {
                return;
            }
            if (r && r.ok) {
                report({ kind: 'up', text: `${name} is answering on port ${cfg.port}` });
                return;
            }
            if (now() >= until) {
                report({ kind: 'slow', text: `${name} is running, but port ${cfg.port} is not answering after ${Math.round(cfg.readyMs / 1000)} s`, lines: lines.slice(-5) });
                return;
            }
            await wait(cfg.probeEveryMs);
        }
    }

    async function exitedWith(info, gen) {
        if (stopped || gen !== generation) {
            return;
        }
        status = 'stopped-itself';
        const t = now();
        while (restarts.length && t - restarts[0] > cfg.windowMs) {
            restarts.shift();
        }
        const how = info.error ? `could not start: ${info.error}` : info.code === 0 ? 'ended by itself' : typeof info.code === 'number' ? `stopped with code ${info.code}` : info.adopted ? 'stopped' : 'stopped';
        const last = lines.slice(-5);
        if (!cfg.file) {
            status = 'gave-up';
            report({ kind: 'gave-up', text: `${name} ${how}. I didn't start it, so I don't know the command to start it again; start it once from Fyx and I can keep it running.` });
            settle({ status });
            return;
        }
        if (restarts.length >= cfg.maxRestarts) {
            status = 'gave-up';
            const minutes = Math.round(cfg.windowMs / 60_000);
            report({
                kind: 'gave-up',
                text: `${name} ${how} again. It stopped ${restarts.length + 1} times in ${minutes} minutes, so I left it off; something in it needs fixing.${last.length ? ' Its last lines are below.' : ''}`,
                lines: last,
            });
            settle({ status });
            return;
        }
        restarts.push(t);
        const n = restarts.length;
        report({ kind: 'restarting', text: `${name} ${how}${last.length ? `: "${last[last.length - 1]}"` : ''}. Starting it again (${n} of ${cfg.maxRestarts}).`, lines: last });
        await wait(cfg.backoffMs[Math.min(n - 1, cfg.backoffMs.length - 1)]);
        if (stopped || gen !== generation) {
            return;
        }
        launch();
    }

    async function watchAdopted() {
        const gen = ++generation;
        status = 'running';
        const alive = ctx.alive || (() => true);
        while (!stopped && gen === generation) {
            await wait(cfg.pollMs);
            if (stopped || gen !== generation) {
                return;
            }
            let up = true;
            try {
                up = await alive(pid);
            } catch {
                up = true;
            }
            if (!up) {
                exitedWith({ code: null, adopted: true }, gen);
                return;
            }
        }
    }

    return {
        start() {
            if (status !== 'idle') {
                return;
            }
            if (!cfg.file && !cfg.pid) {
                status = 'gave-up';
                report({ kind: 'cant-start', text: `I don't know how ${name} was started, so I can't start it again` });
                settle({ status });
                return;
            }
            if (cfg.pid) {
                report({
                    kind: 'started',
                    text: cfg.file
                        ? `Watching ${name}${cfg.port ? ` on port ${cfg.port}` : ''}. If it stops, I start it again (up to ${cfg.maxRestarts} times in ${Math.round(cfg.windowMs / 60_000)} minutes).`
                        : `Watching ${name}${cfg.port ? ` on port ${cfg.port}` : ''}. I can't see how it was started, so if it stops I'll tell you rather than start it again.`,
                });
                watchAdopted();
            } else {
                report({ kind: 'started', text: `Started ${name}${cfg.cwd ? ` in ${cfg.cwd}` : ''} and watching it.` });
                launch();
            }
        },
        stop({ server = false } = {}) {
            if (stopped) {
                return;
            }
            stopped = true;
            generation++;
            if (server && handle && handle.stop) {
                handle.stop();
            }
            status = 'stopped';
            report({ kind: 'stopped', text: server ? `Stopped ${name} and stopped watching it.` : `Stopped watching ${name}; it keeps running.` });
            settle({ status });
        },
        state: () => ({ status, pid, restarts: restarts.length, lines: lines.slice(), events: events.slice() }),
        done,
    };
}

module.exports = { createKeeper, DEFAULTS };
