'use strict';

/**
 * The computer's health, watched quietly (12 Dec 2026, the owner: "show the CPU usage or anything which needs monitoring, but
 * many don't until it's a headache ... monitor and solve them for them when they see and click").
 *
 * Reading only: the processor's busy share, free memory, free space on the drive, how long since a restart. Nothing is stored
 * beyond the last few minutes, nothing leaves the computer. A problem is raised only when it has lasted (a processor busy for
 * three minutes, not for three seconds), and told to the person at most twice a day. What fixes it is never done here: each issue
 * carries the plain sentence to say to Fyx ("why is my laptop slow", "free up space"), and the work engine's own skill shows what
 * it would do and waits for the yes (lib/work/system/skills-fixes.js).
 */

const GB = 1024 ** 3;
const EVERY = 10_000;
/** How many looks are kept: three minutes at one look every ten seconds, and a little more for the small graph. */
const KEEP = 36;

const round1 = (n) => Math.round(n * 10) / 10;
const pctOf = (a, b) => (b > 0 ? (a / b) * 100 : 0);
const avg = (list) => (list.length ? list.reduce((s, x) => s + x, 0) / list.length : 0);

/**
 * What is wrong now, from the looks so far (oldest first). Each issue: id, level ('info' | 'warn' | 'bad'), title, line, say
 * (what to ask Fyx to fix it; '' when there is nothing to do but the person's own restart), and since (when it was first seen).
 * @param {{ at: number, cpu: number, ramFree: number, ramTotal: number, diskFree?: number, diskTotal?: number, uptime: number }[]} looks
 * @param {{ drive?: string, seen?: Map<string, number> }} [opts]
 */
function assess(looks, { drive = 'C:', seen = new Map() } = {}) {
    const out = [];
    if (!looks.length) {
        return out;
    }
    const last = looks[looks.length - 1];
    const since = (id, now) => {
        if (!seen.has(id)) {
            seen.set(id, now);
        }
        return seen.get(id);
    };
    const keepIf = (id, on) => {
        if (!on) {
            seen.delete(id);
        }
        return on;
    };

    // The processor: busy for three minutes running, not a burst.
    const recent = looks.filter((l) => last.at - l.at <= 3 * 60_000);
    const spanOk = recent.length >= 12 && last.at - recent[0].at >= 150_000;
    const cpuAvg = avg(recent.map((l) => l.cpu));
    if (keepIf('cpu', spanOk && cpuAvg >= 80 && Math.min(...recent.map((l) => l.cpu)) >= 50)) {
        out.push({
            id: 'cpu',
            level: cpuAvg >= 92 ? 'bad' : 'warn',
            title: 'The processor is working very hard',
            line: `Busy ${Math.round(cpuAvg)}% of the time for the last ${Math.max(3, Math.round((last.at - recent[0].at) / 60_000))} minutes`,
            say: 'why is my laptop slow',
            since: since('cpu', recent[0].at),
        });
    }

    // Memory: nearly full for a while.
    const ramRecent = looks.filter((l) => last.at - l.at <= 2 * 60_000);
    const ramFreePct = pctOf(last.ramFree, last.ramTotal);
    const ramLow = ramRecent.length >= 8 && ramRecent.every((l) => pctOf(l.ramFree, l.ramTotal) < 12);
    if (keepIf('ram', ramLow)) {
        out.push({
            id: 'ram',
            level: ramFreePct < 6 ? 'bad' : 'warn',
            title: 'Memory is nearly full',
            line: `${round1(last.ramFree / GB)} GB free of ${round1(last.ramTotal / GB)} GB; Windows slows down when it runs short`,
            say: 'why is my laptop slow',
            since: since('ram', ramRecent[0].at),
        });
    }

    // The drive: little room left slows everything and stops updates.
    if (last.diskTotal) {
        const free = last.diskFree / GB;
        const pct = pctOf(last.diskFree, last.diskTotal);
        if (keepIf('disk', pct < 10 || free < 10)) {
            out.push({
                id: 'disk',
                level: pct < 5 || free < 4 ? 'bad' : 'warn',
                title: `${drive} is almost full`,
                line: `${round1(free)} GB left of ${Math.round(last.diskTotal / GB)} GB`,
                say: 'free up space',
                since: since('disk', last.at),
            });
        }
    }

    // A long run since the last restart: Windows keeps running across "Shut down" (Fast startup), only Restart clears it.
    const days = last.uptime / 86_400;
    if (keepIf('uptime', days >= 10)) {
        out.push({
            id: 'uptime',
            level: 'info',
            title: `On for ${Math.floor(days)} days without a restart`,
            line: 'Choose Restart (not Shut down) when you can; it clears most slowdowns',
            say: '',
            since: since('uptime', last.at),
        });
    }
    return out;
}

/**
 * The watcher: look() takes one reading, view() is what the dashboard shows, due() the issue worth telling the person about.
 * Everything it touches comes in, so it is tested without a computer.
 * @param {{ os: { cpus(): {times: object}[], totalmem(): number, freemem(): number, uptime(): number }, statfs?: (p: string) => Promise<{bsize: number, blocks: number, bavail: number}>,
 *   drivePath?: string, drive?: string, now?: () => number, metrics?: () => {type: string, cpu?: {percentCPUUsage: number}, memory?: {workingSetSize: number, privateBytes?: number}}[] }} deps
 */
function createHealth({ os, statfs, drivePath = '', drive = 'C:', now = Date.now, metrics = () => [] }) {
    const looks = [];
    const seen = new Map();
    const told = new Map();
    const snoozed = new Map();
    const causes = new Map();
    let lastTimes;
    let disk = {};
    let diskAt = 0;

    const total = (c) => Object.values(c.times).reduce((s, x) => s + x, 0);

    return {
        EVERY,

        /** One reading. */
        async look() {
            const at = now();
            const cpus = os.cpus();
            const sum = cpus.reduce((s, c) => s + total(c), 0);
            const idle = cpus.reduce((s, c) => s + c.times.idle, 0);
            let cpu = 0;
            const first = !lastTimes;
            if (lastTimes && sum > lastTimes.sum) {
                cpu = Math.max(0, Math.min(100, (1 - (idle - lastTimes.idle) / (sum - lastTimes.sum)) * 100));
            }
            lastTimes = { sum, idle };
            // The drive changes slowly: asked again once a minute.
            if (statfs && drivePath && at - diskAt >= 60_000) {
                diskAt = at;
                try {
                    const s = await statfs(drivePath);
                    disk = { diskFree: s.bavail * s.bsize, diskTotal: s.blocks * s.bsize };
                } catch {
                    disk = {};
                }
            }
            // The first look only sets the starting point: the processor's busy share is the change between two looks.
            if (first) {
                return;
            }
            looks.push({ at, cpu, ramFree: os.freemem(), ramTotal: os.totalmem(), uptime: os.uptime(), ...disk });
            while (looks.length > KEEP) {
                looks.shift();
            }
        },

        /** What is wrong now, each with what was found to be the cause when that is known. */
        issues() {
            const list = assess(looks, { drive, seen });
            return list.map((i) => ({ ...i, cause: causes.get(i.id) || '', snoozed: (snoozed.get(i.id) || 0) > now() }));
        },

        /** Said once what is behind a problem ("Chrome is using 62% of the processor"). */
        setCause(id, text) {
            causes.set(id, String(text || '').slice(0, 240));
        },
        hasCause: (id) => causes.has(id),

        /** The issue to tell the person about now: a real one, not told in six hours, not put off, at most two a day. */
        due() {
            const at = now();
            const dayAgo = [...told.values()].filter((t) => at - t < 24 * 60 * 60_000).length;
            if (dayAgo >= 2) {
                return null;
            }
            return this.issues().find((i) => i.level !== 'info' && !i.snoozed && (!told.has(i.id) || at - told.get(i.id) >= 6 * 60 * 60_000)) || null;
        },
        told(id) {
            told.set(id, now());
        },
        /** "Not now": left alone for the rest of the day. */
        snooze(id) {
            snoozed.set(id, now() + 24 * 60 * 60_000);
        },

        /** What the dashboard draws: the numbers now, a short run of each for the small graph, the issues and what Fyx itself uses. */
        view() {
            const last = looks[looks.length - 1];
            if (!last) {
                return { ready: false, issues: [] };
            }
            const mine = metrics();
            const fyxCpu = mine.reduce((s, m) => s + (m.cpu ? m.cpu.percentCPUUsage : 0), 0);
            // Private memory, as Task Manager shows it: Electron's processes share pages, so adding up their working sets counts the same memory again and again.
            const fyxRam = mine.reduce((s, m) => s + (m.memory ? (m.memory.privateBytes || m.memory.workingSetSize) * 1024 : 0), 0);
            return {
                ready: true,
                cpu: Math.round(last.cpu),
                ram: { used: Math.round(pctOf(last.ramTotal - last.ramFree, last.ramTotal)), free: last.ramFree, total: last.ramTotal },
                disk: last.diskTotal ? { drive, used: Math.round(pctOf(last.diskTotal - last.diskFree, last.diskTotal)), free: last.diskFree, total: last.diskTotal } : null,
                uptimeDays: Math.floor(last.uptime / 86_400),
                uptimeHours: Math.floor((last.uptime % 86_400) / 3600),
                spark: { cpu: looks.map((l) => Math.round(l.cpu)), ram: looks.map((l) => Math.round(pctOf(l.ramTotal - l.ramFree, l.ramTotal))) },
                fyx: { cpu: round1(fyxCpu), ram: fyxRam },
                issues: this.issues(),
            };
        },
    };
}

module.exports = { createHealth, assess, EVERY };
