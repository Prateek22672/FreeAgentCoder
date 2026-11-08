/**
 * Whether the free trial's Cloudflare Worker is healthy, as the admin shows it next to the "Free trial address": it
 * answers, it reaches this site's storage, and it can unlock the pool's keys (its /health, worker/index.ts). Asked only
 * when the admin page opens and an address is set.
 */

export interface WorkerHealth {
    state: 'live' | 'down';
    /** What is wrong, in words, when it is down. */
    detail?: string;
    checkedAt: number;
}

export interface WorkerHealthReport {
    ok?: boolean;
    store?: boolean;
    keys?: boolean;
}

/** The Worker's own report, in words: green only when it answers, reaches the storage and unlocks the keys. */
export function healthFromReport(report: WorkerHealthReport, now = Date.now()): WorkerHealth {
    if (report.ok && report.store && report.keys) return { state: 'live', checkedAt: now };
    const missing = [!report.store && 'it cannot reach this site’s storage', !report.keys && 'it cannot unlock the pool’s keys'].filter(Boolean);
    return { state: 'down', detail: missing.length ? missing.join(' and ') : 'it answered, but not as healthy', checkedAt: now };
}

export async function workerHealth(trialUrl: string, fetcher: typeof fetch = fetch, now = Date.now()): Promise<WorkerHealth> {
    try {
        const response = await fetcher(`${new URL(trialUrl).origin}/health`, { cache: 'no-store', signal: AbortSignal.timeout(6_000) });
        if (!response.ok) return { state: 'down', detail: `it answered HTTP ${response.status}`, checkedAt: now };
        return healthFromReport((await response.json()) as WorkerHealthReport, now);
    } catch {
        return { state: 'down', detail: 'it did not answer within 6 seconds', checkedAt: now };
    }
}
