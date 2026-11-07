/** Kept apart from extTrial (server-only storage) so it can be checked anywhere. */
/** A trial address the extension will accept: "" (this site), or https on a workers.dev host, ending in /v1. */
export function cleanTrialUrl(value: string): string | undefined {
    const text = value.trim();
    if (!text) return '';
    try {
        const url = new URL(text);
        if (url.protocol !== 'https:' || !/^[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/i.test(url.hostname) || url.username || url.password || url.search || url.hash) return undefined;
        const path = url.pathname.replace(/\/+$/, '');
        return path.endsWith('/v1') ? `${url.origin}${path}` : undefined;
    } catch {
        return undefined;
    }
}
