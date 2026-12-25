/**
 * Tells Bing and the other IndexNow search engines which pages changed, so they
 * come and read them within hours instead of weeks. Google does not take part:
 * for Google, use "Request indexing" in Search Console.
 *
 * Run it after the site is live, never before (it checks):
 *   node scripts/indexnow.mjs            shows what would be sent
 *   node scripts/indexnow.mjs --send     sends it
 *
 * It sends the public page addresses from the live sitemap and nothing else.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = 'https://www.freeagentcoder.com';
const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const keyFile = readdirSync(publicDir).find((name) => /^[0-9a-f]{32}\.txt$/.test(name));
if (!keyFile) throw new Error('No IndexNow key file in public/.');
const key = readFileSync(path.join(publicDir, keyFile), 'utf8').trim();

const live = await fetch(`${SITE}/${keyFile}`);
if (!live.ok || (await live.text()).trim() !== key) {
    console.error(`The key file is not live at ${SITE}/${keyFile} yet (status ${live.status}). Deploy the site first.`);
    process.exit(1);
}

const sitemap = await (await fetch(`${SITE}/sitemap.xml`)).text();
const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
console.log(urlList.join('\n'));

if (!process.argv.includes('--send')) {
    console.log(`\n${urlList.length} pages. Nothing sent. Add --send to send them.`);
    process.exit(0);
}

const response = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: new URL(SITE).host, key, keyLocation: `${SITE}/${keyFile}`, urlList }),
});
console.log(`\nIndexNow answered ${response.status}${response.ok ? ': accepted.' : `: ${await response.text()}`}`);

// The feed's hub passes the news on to those who follow the feed. Google reads feeds and hubs, which IndexNow does not reach.
const feed = `${SITE}/feed.xml`;
if ((await fetch(feed)).ok) {
    const hub = await fetch('https://pubsubhubbub.appspot.com/', { method: 'POST', body: new URLSearchParams({ 'hub.mode': 'publish', 'hub.url': feed }) });
    console.log(`The feed's hub answered ${hub.status}${hub.ok ? ': told.' : `: ${(await hub.text()).slice(0, 200)}`}`);
}
process.exit(response.ok ? 0 : 1);
