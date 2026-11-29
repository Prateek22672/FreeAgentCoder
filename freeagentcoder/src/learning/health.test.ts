import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FYX_GUARD_LOG, GUARD_LOG, type GuardEvent, type GuardLog } from '../guard/guardLog';
import { FleetSender } from './fleetSender';
import { HEALTH_ROWS, healthRows, pendingHealth, readSentMarker } from './health';

const day = 86_400_000;
const now = 100 * day;
const at = (daysAgo: number, extra = 0) => now - daysAgo * day + extra;
const log = (product: GuardLog['product'], version: string, events: GuardEvent[]): GuardLog => ({ product, version, events });

describe("what the guards saw, counted for the admin's Device problems (the owner, 30 Nov)", () => {
    it('counts the last seven days by product, version, kind and place', () => {
        const { rows, marker } = healthRows(
            [
                log('fac', '0.7.0', [
                    { kind: 'error', where: 'session.ts:212', at: at(8) },
                    { kind: 'error', where: 'session.ts:212', at: at(2) },
                    { kind: 'error', where: 'session.ts:212', at: at(1) },
                    { kind: 'stuck', where: 'tool:run_command', at: at(1) },
                ]),
                log('fyx', '0.8.59', [{ kind: 'offscreen', where: 'pill.js:88', at: at(0, -5) }]),
            ],
            {},
            now,
        );
        expect(rows).toEqual([
            { product: 'fac', version: '0.7.0', kind: 'error', where: 'session.ts:212', count: 2 },
            { product: 'fac', version: '0.7.0', kind: 'stuck', where: 'tool:run_command', count: 1 },
            { product: 'fyx', version: '0.8.59', kind: 'offscreen', where: 'pill.js:88', count: 1 },
        ]);
        expect(marker).toEqual({ fac: at(1), fyx: at(0, -5) });
    });

    it('never counts an event twice: only what came after the marker', () => {
        const fac = log('fac', '0.7.0', [
            { kind: 'crash', where: 'activate', at: at(3) },
            { kind: 'crash', where: 'activate', at: at(2) },
        ]);
        const first = healthRows([fac], {}, now);
        expect(first.rows[0]!.count).toBe(2);
        expect(healthRows([fac], first.marker, now).rows).toEqual([]);
        fac.events.push({ kind: 'crash', where: 'activate', at: at(1) });
        expect(healthRows([fac], first.marker, now).rows).toEqual([{ product: 'fac', version: '0.7.0', kind: 'crash', where: 'activate', count: 1 }]);
    });

    it('sends at most 40 rows, the most frequent', () => {
        const events: GuardEvent[] = [];
        for (let i = 0; i < 50; i++) {
            // file0.ts once, file1.ts twice ... file49.ts fifty times.
            for (let n = 0; n <= i; n++) {
                events.push({ kind: 'error', where: `file${i}.ts:1`, at: at(1, i * 100 + n) });
            }
        }
        const { rows } = healthRows([log('fac', '0.7.0', events)], {}, now);
        expect(rows).toHaveLength(HEALTH_ROWS);
        expect(rows[0]).toMatchObject({ where: 'file49.ts:1', count: 50 });
        expect(rows.at(-1)).toMatchObject({ where: 'file10.ts:1', count: 11 });
    });

    it('reads both logs from their files, and a log under the wrong name not at all', () => {
        const dir = mkdtempSync(path.join(tmpdir(), 'fac-health-'));
        try {
            writeFileSync(path.join(dir, GUARD_LOG), JSON.stringify(log('fac', '0.7.0', [{ kind: 'orphan', where: 'left-running', at: at(1) }])));
            // Fyx's file claiming to be FreeAgentCoder's: left out.
            writeFileSync(path.join(dir, FYX_GUARD_LOG), JSON.stringify(log('fac', '0.8.59', [{ kind: 'lag', where: 'bar.js:3', at: at(1) }])));
            expect(pendingHealth(now, dir).rows.map((r) => r.product)).toEqual(['fac']);
            rmSync(path.join(dir, FYX_GUARD_LOG));
            // Fyx not on this computer: its log is simply missing.
            expect(pendingHealth(now, dir).rows).toHaveLength(1);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});

describe('the counts go with what this install shares, once, and only while it shares', () => {
    let dir: string;
    let sent: Record<string, unknown>[];
    beforeEach(() => {
        dir = mkdtempSync(path.join(tmpdir(), 'fac-health-send-'));
        vi.stubEnv('FREEAGENTCODER_GUARD_DIR', dir);
        sent = [];
        vi.stubGlobal(
            'fetch',
            vi.fn(async (_url: string, init: { body: string }) => {
                sent.push(JSON.parse(init.body));
                return new Response(null, { status: 204 });
            }),
        );
    });
    afterEach(() => {
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
        rmSync(dir, { recursive: true, force: true });
    });

    const sender = (state: 'on' | 'off') => {
        const stored = new Map<string, unknown>();
        const context = {
            globalState: { get: (key: string, fallback?: unknown) => (stored.has(key) ? stored.get(key) : fallback), update: async (key: string, value: unknown) => void stored.set(key, value) },
            extension: { packageJSON: { version: '0.7.0' } },
        };
        const telemetry = { state, installId: () => '0b5f3c1e-7a2d-4c8e-9f10-123456789abc' };
        return new FleetSender(context as never, telemetry as never);
    };

    it('sends the counts on their own when nothing else waits, and not again', async () => {
        writeFileSync(path.join(dir, GUARD_LOG), JSON.stringify(log('fac', '0.7.0', [{ kind: 'stuck', where: 'model', at: Date.now() - 1_000 }])));
        const fleet = sender('on');
        await fleet.flush(true);
        expect(sent).toHaveLength(1);
        expect(sent[0]!.health).toEqual([{ product: 'fac', version: '0.7.0', kind: 'stuck', where: 'model', count: 1 }]);
        await fleet.flush(true);
        expect(sent).toHaveLength(1);
        expect(readSentMarker(dir).fac).toBeGreaterThan(0);
    });

    it('sends nothing while sharing is off, and what was logged then never goes later', async () => {
        writeFileSync(path.join(dir, GUARD_LOG), JSON.stringify(log('fac', '0.7.0', [{ kind: 'crash', where: 'activate', at: Date.now() - 1_000 }])));
        await sender('off').flush(true);
        expect(sent).toHaveLength(0);
        await sender('on').flush(true);
        expect(sent).toHaveLength(0);
    });
});
