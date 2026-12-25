import type { Metadata } from 'next';
import Link from 'next/link';
import { StructuredData, graph, organization, website } from '@/components/StructuredData';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteNav } from '@/components/SiteNav';
import { CoverImage } from '@/components/guide/CoverImage';
import { TOPICS, articleBySlug } from '@/lib/articles';
import { COVERS, coverUrl } from '@/lib/articles/covers';
import { SITE_URL, canonical } from '@/lib/site';

const TITLE = 'Free AI Coding Guides for VS Code';
const DESCRIPTION =
    'Plain guides to free AI coding in VS Code: free API keys and their real limits, setup steps, and honest comparisons with Cline, Codex, Copilot and Cursor.';

export const metadata: Metadata = {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: '/guides' },
    openGraph: { type: 'website', title: TITLE, description: DESCRIPTION, url: canonical('/guides'), images: ['/opengraph-image'] },
    twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION, images: ['/opengraph-image'] },
};

/** Every guide, by what the reader came for. */
export default function GuidesPage() {
    const url = canonical('/guides');
    const listed = TOPICS.flatMap((topic) => topic.slugs);

    return (
        <>
        <SiteNav />
        <main className="mx-auto max-w-[1180px] px-4 pb-20 sm:px-6">
            <StructuredData
                data={graph([
                    organization,
                    website,
                    {
                        '@type': 'CollectionPage',
                        '@id': `${url}#page`,
                        name: TITLE,
                        description: DESCRIPTION,
                        url,
                        isPartOf: { '@id': `${SITE_URL}/#website` },
                        inLanguage: 'en',
                        mainEntity: {
                            '@type': 'ItemList',
                            itemListElement: listed.map((slug, i) => ({ '@type': 'ListItem', position: i + 1, url: canonical(`/${slug}`), name: articleBySlug(slug)?.h1, image: `${SITE_URL}${coverUrl(slug, 800)}` })),
                        },
                    },
                    {
                        '@type': 'BreadcrumbList',
                        itemListElement: [
                            { '@type': 'ListItem', position: 1, name: 'FreeAgentCoder', item: SITE_URL },
                            { '@type': 'ListItem', position: 2, name: 'Guides', item: url },
                        ],
                    },
                ])}
            />

            <header className="pt-10">
                <h1 className="max-w-[17ch] font-display text-[clamp(38px,6.4vw,76px)] font-semibold leading-[0.98] tracking-tight text-fg">Guides to free AI coding in VS Code</h1>
                <p className="mt-6 max-w-[56ch] text-[18px] leading-relaxed text-muted">{listed.length} questions people really ask, each answered in the first lines and then in pictures. What is free, what the limits are, and what to press.</p>
                <nav aria-label="Topics" className="guide-topics">
                    {TOPICS.map((topic) => <a key={topic.id} href={`#${topic.id}`}>{topic.title}</a>)}
                </nav>
            </header>

            {TOPICS.map((topic, i) => (
                <section key={topic.id} id={topic.id} className="mt-16 scroll-mt-20">
                    <h2 className="font-display text-[clamp(24px,3vw,34px)] font-semibold tracking-tight text-fg">{topic.title}</h2>
                    <p className="mt-2 text-[16px] text-muted">{topic.about}</p>
                    <ul className="guide-cards mt-6">
                        {topic.slugs.map((slug, n) => {
                            const article = articleBySlug(slug);
                            const cover = COVERS[slug];
                            return article ? (
                                <li key={slug}>
                                    <Link href={`/${slug}`}>
                                        {cover && <CoverImage slug={slug} cover={cover} plain first={i === 0 && n < 3} />}
                                        <strong>{article.h1}</strong>
                                        <span>{article.dek}</span>
                                    </Link>
                                </li>
                            ) : null;
                        })}
                    </ul>
                </section>
            ))}
        </main>
        <SiteFooter />
        </>
    );
}
