/** One place for the facts every page needs: the canonical URL, the links, and the pitch. */

/**
 * The canonical home. Set NEXT_PUBLIC_SITE_URL in the deployment once the real
 * domain is connected; until then a Vercel deployment uses its own address, so
 * canonical tags, the sitemap and link previews always agree with where the
 * site actually is.
 */
function canonicalUrl(): string {
    const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
    if (configured) {
        return configured;
    }
    const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || process.env.VERCEL_URL?.trim();
    return vercel ? `https://${vercel}` : 'https://freeagentcoder.com';
}

export const SITE_URL = canonicalUrl().replace(/\/$/, '');

/**
 * A deployment on its temporary Vercel address is kept out of search: pages
 * indexed under a name the site is about to leave become duplicates of the
 * real ones, and that is a mess to undo. Connecting the domain turns indexing
 * on by itself.
 */
export const INDEXABLE = !/(^|\.)vercel\.app$/i.test(new URL(SITE_URL).hostname);

export const EXTENSION_ID = 'PrateekKoratala.freeagentcoder';
export const MARKETPLACE = `https://marketplace.visualstudio.com/items?itemName=${EXTENSION_ID}`;
/** Opens VS Code on the extension, as the Marketplace's own Install button does. */
export const VSCODE_INSTALL = `vscode:extension/${EXTENSION_ID}`;
/** The link that makes VS Code copy a repository to the computer and open it. */
export const openInVSCode = (url: string) => `vscode://vscode.git/clone?url=${encodeURIComponent(`${url.replace(/\/$/, '')}.git`)}`;
export const GITHUB = 'https://github.com/Prateek22672/FreeAgentCoder-Codeloft';
export const CLI_COMMAND = 'npm install -g freeagentcoder';
/**
 * Whether the terminal version is on npm. Turn on only after `npm view freeagentcoder` shows OUR package: the bar at the
 * top of the home page and the copy button appear with it, and before that the command fails for whoever copies it.
 */
export const CLI_LIVE: boolean = false;
/** The address people may write to, shown on the privacy page. */
export const CONTACT_EMAIL = 'freeagentcoder@gmail.com';
export const PRODUCT = 'FreeAgentCoder';
export const TAGLINE = 'Your codebase has a brain.';

export const DESCRIPTION =
    'Free, open-source AI coding agent for VS Code. It plans, edits, runs and tests your code on free Gemini, Groq, NVIDIA and OpenRouter keys. No subscription.';

export const canonical = (path = '/') => `${SITE_URL}${path === '/' ? '' : path}`;
