import type { MetadataRoute } from 'next';
import { ARTICLES, lastChanged } from '@/lib/articles';
import { DEMO, GUIDE_PICTURES, POSTERS, pictureUrl, type PictureName } from '@/lib/media';
import { SITE_URL } from '@/lib/site';

/** The day the pictures and videos went on the site, and the home page was made again around them. */
const PICTURES_ADDED = '2026-12-24';

const pictures = (names: PictureName[]) => names.map((name) => `${SITE_URL}${pictureUrl(name)}`);
const later = (a: string, b: string) => (a > b ? a : b);

export default function sitemap(): MetadataRoute.Sitemap {
    const guides = ARTICLES.map((article) => {
        const images = pictures((GUIDE_PICTURES[article.slug] ?? []).map((entry) => entry.picture));
        return {
            url: `${SITE_URL}/${article.slug}`,
            lastModified: new Date(images.length ? later(article.updated, PICTURES_ADDED) : article.updated),
            changeFrequency: 'monthly' as const,
            priority: 0.8,
            images,
        };
    });
    return [
        // A date only where it is true. "Changed today" on every deploy teaches Google to ignore the dates here.
        { url: SITE_URL, lastModified: new Date(later(lastChanged(), PICTURES_ADDED)), changeFrequency: 'weekly', priority: 1, images: [`${SITE_URL}/media/${DEMO.poster}`, ...pictures(['repo', 'layers', 'impact'])] },
        { url: `${SITE_URL}/guides`, lastModified: new Date(lastChanged()), changeFrequency: 'weekly', priority: 0.9 },
        {
            url: `${SITE_URL}/demo`,
            lastModified: new Date(PICTURES_ADDED),
            changeFrequency: 'monthly',
            priority: 0.9,
            videos: [{ title: DEMO.name, description: DEMO.description, thumbnail_loc: `${SITE_URL}/media/${DEMO.thumbnail}`, content_loc: `${SITE_URL}/media/${DEMO.file}`, duration: DEMO.seconds, publication_date: DEMO.published, family_friendly: 'yes' }],
        },
        { url: `${SITE_URL}/fyxable`, changeFrequency: 'weekly', priority: 0.9 },
        { url: `${SITE_URL}/install`, changeFrequency: 'monthly', priority: 0.8 },
        { url: `${SITE_URL}/brand`, lastModified: new Date(PICTURES_ADDED), changeFrequency: 'monthly', priority: 0.5, images: POSTERS.map((poster) => `${SITE_URL}/media/${poster.file}.jpg`) },
        { url: `${SITE_URL}/privacy`, changeFrequency: 'yearly', priority: 0.3 },
        ...guides,
    ];
}
