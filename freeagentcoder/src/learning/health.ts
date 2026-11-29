import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { FYX_GUARD_LOG, GUARD_LOG, guardDir, isGuardVersion, readGuardLog, type GuardKind, type GuardLog } from '../guard/guardLog';

/**
 * What the guards saw on this computer, for the admin's "Device problems" (the owner, 30 Nov: "make abnormal behaviour
 * from testers' devices visible in the admin pages so we see what we missed"): FreeAgentCoder's log and Fyx's, counted
 * by product, version, kind and place. Counts only, sent with the rest of what this install shares and only while it
 * shares. A small marker says how far each log has been counted, so an event is never counted twice.
 */

export interface HealthRow {
    product: 'fac' | 'fyx';
    version: string;
    kind: GuardKind;
    where: string;
    count: number;
}

/** How far back events are counted. */
export const HEALTH_DAYS = 7;
/** At most this many rows a batch: the most frequent. */
export const HEALTH_ROWS = 40;
const SENT_FILE = 'guard-sent.json';

/** The newest event already counted, per log. */
export type HealthMarker = Partial<Record<HealthRow['product'], number>>;

/**
 * The counts from the last seven days not counted before, the most frequent 40, and the marker to keep once they are
 * sent. The marker moves past every event read, so with more than 40 kinds of problem the rarest wait for no one: they
 * are dropped, not counted later.
 */
export function healthRows(logs: (GuardLog | undefined)[], sent: HealthMarker, now: number): { rows: HealthRow[]; marker: HealthMarker } {
    const since = now - HEALTH_DAYS * 86_400_000;
    const groups = new Map<string, HealthRow>();
    const marker: HealthMarker = { ...sent };
    for (const log of logs) {
        if (!log || !isGuardVersion(log.version)) {
            continue;
        }
        const after = Math.max(since, sent[log.product] ?? 0);
        for (const event of log.events) {
            if (event.at <= after || event.at > now) {
                continue;
            }
            const key = [log.product, log.version, event.kind, event.where].join('|');
            const row = groups.get(key) ?? { product: log.product, version: log.version, kind: event.kind, where: event.where, count: 0 };
            row.count++;
            groups.set(key, row);
            marker[log.product] = Math.max(marker[log.product] ?? 0, event.at);
        }
    }
    const rows = [...groups.values()].sort((a, b) => b.count - a.count).slice(0, HEALTH_ROWS);
    return { rows, marker };
}

/** Each log, if its file holds the product it should: a log under the wrong name is not read as the other's. */
function logOf(file: string, product: GuardLog['product']): GuardLog | undefined {
    const log = readGuardLog(file);
    return log?.product === product ? log : undefined;
}

export function readSentMarker(dir = guardDir()): HealthMarker {
    try {
        const raw = JSON.parse(readFileSync(path.join(dir, SENT_FILE), 'utf8')) as HealthMarker;
        return {
            ...(Number.isFinite(raw.fac) ? { fac: raw.fac } : {}),
            ...(Number.isFinite(raw.fyx) ? { fyx: raw.fyx } : {}),
        };
    } catch {
        return {};
    }
}

export function writeSentMarker(marker: HealthMarker, dir = guardDir()): void {
    try {
        mkdirSync(dir, { recursive: true });
        writeFileSync(path.join(dir, SENT_FILE), JSON.stringify(marker), 'utf8');
    } catch {
        // Then the same counts go again with the next batch: the admin sees them twice rather than not at all.
    }
}

/** What both guards' logs hold that has not been sent, with the marker to keep once it has. */
export function pendingHealth(now = Date.now(), dir = guardDir()): { rows: HealthRow[]; marker: HealthMarker } {
    return healthRows([logOf(path.join(dir, GUARD_LOG), 'fac'), logOf(path.join(dir, FYX_GUARD_LOG), 'fyx')], readSentMarker(dir), now);
}

/** Sharing is off: everything logged until now is marked as done, so it never leaves this computer later. */
export function skipHealth(now = Date.now(), dir = guardDir()): void {
    writeSentMarker({ fac: now, fyx: now }, dir);
}
