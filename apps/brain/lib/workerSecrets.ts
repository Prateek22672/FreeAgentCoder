/**
 * Hands the free-trial Worker (worker/) the settings this site's trial runs on, from this site's own environment to
 * Cloudflare's API, server to server. Vercel keeps them as "Sensitive", so nobody can read them back to copy by hand,
 * and they must match exactly: another salt would count every person twice, another pool secret could not unlock a
 * key. No value is ever shown, logged or returned: only the names that were sent.
 */

/** What the trial reads (lib/kv.ts, lib/keypool.ts, lib/extTrial.ts), in the order the site prefers them. */
const NAMES = [
    'SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
    'SUPABASE_SECRET_KEY',
    'KV_REST_API_URL',
    'KV_REST_API_TOKEN',
    'UPSTASH_REDIS_REST_URL',
    'UPSTASH_REDIS_REST_TOKEN',
    'KEY_POOL_SECRET',
    'BRAIN_TRIAL_SALT',
] as const;

/** The settings to send: those this site has. ADMIN_PASSWORD only stands in for a missing KEY_POOL_SECRET, as in keypool.ts. */
export function workerSecretNames(env: Record<string, string | undefined>): string[] {
    const names: string[] = NAMES.filter((name) => env[name]?.trim());
    if (!env.KEY_POOL_SECRET?.trim() && env.ADMIN_PASSWORD?.trim()) names.push('ADMIN_PASSWORD');
    return names;
}

export interface WorkerTarget {
    /** The Cloudflare account's id: 32 hex characters, in the dashboard's address and in wrangler's output. */
    account: string;
    /** The Worker's name, as in worker/wrangler.toml. */
    script: string;
    /** A Cloudflare API token allowed to edit Workers scripts. Used for this call only, never stored. */
    token: string;
}

export function workerTargetProblem(target: WorkerTarget): string | undefined {
    if (!/^[0-9a-f]{32}$/i.test(target.account)) return 'The Cloudflare account ID is 32 letters and digits (it is in the dashboard address after dash.cloudflare.com/).';
    if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(target.script)) return 'The Worker name is lowercase letters, digits and dashes, as in worker/wrangler.toml.';
    if (target.token.length < 20 || /\s/.test(target.token)) return 'Paste the whole Cloudflare API token.';
    return undefined;
}

/** Sends each setting this site has to the Worker as a secret. Returns the names sent and the names that failed, with Cloudflare's reason. */
export async function sendWorkerSecrets(
    target: WorkerTarget,
    env: Record<string, string | undefined> = process.env,
    fetcher: typeof fetch = fetch,
): Promise<{ sent: string[]; failed: { name: string; why: string }[] }> {
    const url = `https://api.cloudflare.com/client/v4/accounts/${target.account}/workers/scripts/${target.script}/secrets`;
    const sent: string[] = [];
    const failed: { name: string; why: string }[] = [];
    for (const name of workerSecretNames(env)) {
        try {
            const response = await fetcher(url, {
                method: 'PUT',
                headers: { authorization: `Bearer ${target.token}`, 'content-type': 'application/json' },
                body: JSON.stringify({ name, text: env[name]!.trim(), type: 'secret_text' }),
                signal: AbortSignal.timeout(20_000),
            });
            const body = (await response.json().catch(() => ({}))) as { success?: boolean; errors?: { message?: string }[] };
            if (response.ok && body.success !== false) sent.push(name);
            else failed.push({ name, why: (body.errors?.[0]?.message ?? `HTTP ${response.status}`).slice(0, 200) });
        } catch (error) {
            failed.push({ name, why: error instanceof Error ? error.message.slice(0, 200) : 'could not reach Cloudflare' });
        }
    }
    return { sent, failed };
}
