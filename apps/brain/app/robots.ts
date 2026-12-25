import type { MetadataRoute } from 'next';
import { FEED } from '@/lib/feed';
import { INDEXABLE, SITE_URL } from '@/lib/site';

export default function robots(): MetadataRoute.Robots {
    if (!INDEXABLE) {
        // A temporary address. Nothing here should be indexed under a name the
        // site is about to leave.
        return { rules: [{ userAgent: '*', disallow: '/' }] };
    }
    return {
        rules: [
            {
                userAgent: '*',
                allow: '/',
                // Analyses are built for one visitor, live an hour, and would be thin, duplicate pages.
                // /go/ only counts a click and sends it on to a provider; a crawler's visit would be counted as a person.
                disallow: ['/api/', '/r/', '/go/', '/admin', '/testers', '/testing/'],
            },
        ],
        // The feed too: it lists the newest guides, and search engines read it more often than the sitemap.
        sitemap: [`${SITE_URL}/sitemap.xml`, FEED],
        host: SITE_URL,
    };
}
