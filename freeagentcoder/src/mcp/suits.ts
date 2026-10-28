import { promises as fs } from 'node:fs';
import * as path from 'node:path';

/**
 * Which of the checked servers suit the open project, and why, from what it already uses: a GitHub remote, Supabase
 * or Stripe in its packages, a Vercel or Netlify file, screens to click through. Shown beside the server as a
 * suggestion; nothing connects by itself.
 */
export async function suitsProject(root: string | undefined): Promise<Record<string, string>> {
    if (!root) {
        return {};
    }
    const has = (...parts: string[]) =>
        fs.access(path.join(root, ...parts)).then(
            () => true,
            () => false,
        );
    const read = (...parts: string[]) => fs.readFile(path.join(root, ...parts), 'utf8').catch(() => '');
    const packages = (await Promise.all([read('package.json'), read('client', 'package.json'), read('server', 'package.json')])).join('\n');
    const uses = (name: RegExp) => name.test(packages);
    const python = (await has('requirements.txt')) || (await has('pyproject.toml'));
    const out: Record<string, string> = {};
    if (/github\.com/.test(await read('.git', 'config'))) {out.github = 'it is on GitHub';}
    if (uses(/"@supabase\/(?:supabase-js|ssr)"/) || (await has('supabase'))) {out.supabase = 'it uses Supabase';}
    if ((await has('vercel.json')) || (await has('.vercel'))) {out.vercel = 'it deploys to Vercel';}
    if (await has('netlify.toml')) {out.netlify = 'it deploys to Netlify';}
    if (await has('firebase.json')) {out.firebase = 'it uses Firebase';}
    if ((await has('wrangler.toml')) || (await has('wrangler.jsonc'))) {out.cloudflare = 'it runs on Cloudflare';}
    if (uses(/"@sentry\//)) {out.sentry = 'it reports errors to Sentry';}
    if (uses(/"stripe"|"@stripe\//)) {out.stripe = 'it takes payments with Stripe';}
    if (uses(/"(?:react|react-dom|vue|svelte|next|vite)"/) || (await has('index.html'))) {out.playwright = 'it has screens to click through';}
    if (packages.trim() || python) {out.context7 = python && !packages.trim() ? 'it uses Python packages' : 'it uses npm packages';}
    return out;
}
