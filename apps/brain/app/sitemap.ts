import type { MetadataRoute } from 'next';
import { ARTICLES, lastChanged } from '@/lib/articles';
import { SITE_URL } from '@/lib/site';

export default function sitemap(): MetadataRoute.Sitemap {
    const guides = ARTICLES.map((article) => ({
        url: `${SITE_URL}/${article.slug}`,
        lastModified: new Date(article.updated),
        changeFrequency: 'monthly' as const,
        priority: 0.8,
    }));
    return [
        // A date only where it is true. "Changed today" on every deploy teaches Google to ignore the dates here.
        { url: SITE_URL, lastModified: new Date(lastChanged()), changeFrequency: 'weekly', priority: 1 },
        { url: `${SITE_URL}/guides`, lastModified: new Date(lastChanged()), changeFrequency: 'weekly', priority: 0.9 },
        { url: `${SITE_URL}/fyxable`, changeFrequency: 'weekly', priority: 0.9 },
        { url: `${SITE_URL}/install`, changeFrequency: 'monthly', priority: 0.8 },
        { url: `${SITE_URL}/privacy`, changeFrequency: 'yearly', priority: 0.3 },
        ...guides,
    ];
}
