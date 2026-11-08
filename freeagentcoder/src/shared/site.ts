/**
 * The project's own site, in one place.
 *
 * Two things point here: where anonymous counts are sent, and the "get a free
 * key" buttons. The buttons go through a redirect so the one number that
 * cannot be measured any other way — how many people who installed actually
 * reach the point of getting a key — is visible without asking anyone's
 * permission. The provider's real address is always shown next to the button,
 * so nothing is disguised and there is a way through if the site is down.
 */

export const SITE_URL = 'https://brain-rho-roan.vercel.app';

/**
 * The free trial for people with no key yet: an OpenAI-compatible endpoint on
 * the project's site, backed by its own keys, with a daily allowance.
 */
export const TRIAL_URL = `${SITE_URL}/api/trial/v1`;
/**
 * The trial's address: the one the site's daily settings name, when it is ours, else the site's own. The trial can
 * move off the site (its waiting on models used up the site's free hosting) without a new release. Only https, and
 * only the site or a Cloudflare Workers address, so a bad setting cannot send prompts anywhere else.
 */
export function trialAddress(configured?: string): string {
    if (!configured) {
        return TRIAL_URL;
    }
    try {
        const url = new URL(configured.trim());
        const host = url.hostname.toLowerCase();
        const ours = host === new URL(SITE_URL).hostname || /^[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(host);
        if (url.protocol !== 'https:' || !ours || url.username || url.password || url.search || url.hash) {
            return TRIAL_URL;
        }
        return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
    } catch {
        return TRIAL_URL;
    }
}

/** The pseudo-provider and key id the trial uses inside the extension. */
export const TRIAL_PROVIDER = 'trial';

/** Where a "get a free key" button sends someone, counted on the way past. */
export function getKeyUrl(provider: string, version: string): string {
    const id = encodeURIComponent(provider.toLowerCase());
    return `${SITE_URL}/go/${id}?v=${encodeURIComponent(version)}`;
}
