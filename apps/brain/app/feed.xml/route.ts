import { ARTICLES } from '@/lib/articles';
import { coverUrl } from '@/lib/articles/covers';
import { FEED, FEED_HUB } from '@/lib/feed';
import { DESCRIPTION, PRODUCT, SITE_URL, canonical } from '@/lib/site';

export const dynamic = 'force-static';

/** Text as it may stand in XML. */
const xml = (text: string) => text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toUTCString();

/**
 * The guides as a feed, the newest first: for feed readers, and for search engines, which read a feed far more often than
 * a sitemap. It names a hub (WebSub), so a new guide is announced the minute scripts/indexnow.mjs --send is run.
 */
export function GET(): Response {
    const guides = [...ARTICLES].sort((a, b) => b.updated.localeCompare(a.updated));
    const items = guides.map(
        (guide) => `    <item>
      <title>${xml(guide.h1)}</title>
      <link>${canonical(`/${guide.slug}`)}</link>
      <guid isPermaLink="true">${canonical(`/${guide.slug}`)}</guid>
      <description>${xml(guide.description)}</description>
      <pubDate>${day(guide.published ?? guide.updated)}</pubDate>
      <atom:updated>${guide.updated}T00:00:00Z</atom:updated>
      <media:thumbnail url="${SITE_URL}${coverUrl(guide.slug)}" />
    </item>`,
    );
    const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>${PRODUCT} guides</title>
    <link>${canonical('/guides')}</link>
    <description>${xml(DESCRIPTION)}</description>
    <language>en</language>
    <lastBuildDate>${day(guides[0]!.updated)}</lastBuildDate>
    <atom:link rel="self" type="application/rss+xml" href="${FEED}" />
    <atom:link rel="hub" href="${FEED_HUB}" />
${items.join('\n')}
  </channel>
</rss>
`;
    return new Response(body, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
}
