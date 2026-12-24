import type { Metadata } from 'next';
import Link from 'next/link';
import { StructuredData, graph, organization, website } from '@/components/StructuredData';
import { InstallLink } from '@/components/InstallLink';
import { Logo } from '@/components/Logo';
import { TOPICS, articleBySlug } from '@/lib/articles';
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
        <main className="mx-auto max-w-3xl px-4 pb-20 sm:px-6">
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
                            itemListElement: listed.map((slug, i) => ({ '@type': 'ListItem', position: i + 1, url: canonical(`/${slug}`), name: articleBySlug(slug)?.h1 })),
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

            <header className="flex h-14 items-center justify-between">
                <Link href="/" className="flex items-center gap-2 font-display text-[15px] font-semibold text-fg">
                    <Logo /> FreeAgentCoder
                </Link>
                <InstallLink className="rounded-md bg-fg px-3 py-1.5 text-[13px] font-semibold text-bg hover:opacity-90">Install extension</InstallLink>
            </header>

            <h1 className="pt-10 font-display text-3xl font-semibold tracking-tight text-fg sm:text-4xl">Guides to free AI coding in VS Code</h1>
            <p className="mt-4 text-lg leading-relaxed text-muted">What is really free, what the limits are, and how to set it up. Each guide answers one question and gives the date it was checked.</p>

            {TOPICS.map((topic) => (
                <section key={topic.id} id={topic.id} className="mt-12 scroll-mt-6">
                    <h2 className="font-display text-xl font-semibold tracking-tight text-fg">{topic.title}</h2>
                    <p className="mt-1.5 text-[15px] text-muted">{topic.about}</p>
                    <ul className="mt-4 divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel">
                        {topic.slugs.map((slug) => {
                            const article = articleBySlug(slug);
                            return article ? (
                                <li key={slug}>
                                    <Link href={`/${slug}`} className="block px-4 py-3.5 hover:bg-panel-2">
                                        <span className="text-[15px] font-medium text-fg">{article.h1}</span>
                                        <span className="mt-1 block text-[13.5px] leading-relaxed text-muted">{article.description}</span>
                                    </Link>
                                </li>
                            ) : null;
                        })}
                    </ul>
                </section>
            ))}
        </main>
    );
}
