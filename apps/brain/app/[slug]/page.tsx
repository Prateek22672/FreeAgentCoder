import type { Metadata } from 'next';
import { Fragment, type ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteNav } from '@/components/SiteNav';
import { StructuredData, faqPage, graph, imageObject, organization, website } from '@/components/StructuredData';
import { Icon } from '@/components/icons';
import { ARTICLES, articleBySlug, headingId, relatedTo, type Block } from '@/lib/articles';
import { contextWords, readFreeModels } from '@/lib/openrouterFree';
import { InstallLink } from '@/components/InstallLink';
import { GUIDE_PICTURES, PICTURES, pictureUrl, type PictureName } from '@/lib/media';
import { PRODUCT, SITE_URL, canonical } from '@/lib/site';

type Params = Promise<{ slug: string }>;

export const dynamicParams = false;

export function generateStaticParams() {
    return ARTICLES.map((article) => ({ slug: article.slug }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
    const { slug } = await params;
    const article = articleBySlug(slug);
    if (!article) return {};
    const url = canonical(`/${article.slug}`);
    // The site adds " · FreeAgentCoder" to every title. On a long one that only pushes the end out of the search result.
    const long = `${article.title} · ${PRODUCT}`.length > 60;
    return {
        title: long ? { absolute: article.title } : article.title,
        description: article.description,
        alternates: { canonical: `/${article.slug}` },
        openGraph: { type: 'article', title: article.title, description: article.description, url, publishedTime: article.published, modifiedTime: article.updated },
        twitter: { card: 'summary_large_image', title: article.title, description: article.description },
    };
}

/** Inline links, bold and code in article text: [label](url), **bold**, `code`. */
const TOKEN = /\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]*)\)|\*\*([^*]+)\*\*|`([^`]+)`/g;

function Rich({ text }: { text: string }) {
    const parts: ReactNode[] = [];
    let last = 0;
    for (const match of text.matchAll(TOKEN)) {
        const [whole, label, href, bold, code] = match;
        const at = match.index ?? 0;
        if (at > last) {
            parts.push(text.slice(last, at));
        }
        if (href) {
            parts.push(
                href.startsWith('http') ? (
                    <a key={at} href={href} target="_blank" rel="noreferrer noopener" className="font-medium text-accent underline underline-offset-2 hover:opacity-80">
                        {label}
                    </a>
                ) : (
                    <Link key={at} href={href} className="font-medium text-accent underline underline-offset-2 hover:opacity-80">
                        {label}
                    </Link>
                ),
            );
        } else if (bold) {
            // Bold often wraps code, so its contents go through again.
            parts.push(
                <strong key={at} className="font-semibold text-fg">
                    <Rich text={bold} />
                </strong>,
            );
        } else if (code) {
            parts.push(
                <code key={at} className="rounded bg-code px-1 py-px font-mono text-[13px] text-fg">
                    {code}
                </code>,
            );
        }
        last = at + whole.length;
    }
    parts.push(text.slice(last));
    return <>{parts}</>;
}

const longDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** OpenRouter's free models that can code, as OpenRouter lists them on the day the page is made. */
async function FreeModels() {
    const { models, readOn } = await readFreeModels();
    return (
        <>
            <Content
                block={{
                    type: 'table',
                    headers: ['Model', 'ID to copy', 'Context', 'Reads images', 'Added'],
                    rows: models.map((m) => [m.name, `\`${m.id}\``, contextWords(m.context), m.images ? 'Yes' : 'No', longDate(m.added)]),
                }}
            />
            <p className="mt-2 text-[13px] text-faint">
                {models.length} models, read from OpenRouter on {longDate(readOn)}. Only free models that support tools are shown.
            </p>
        </>
    );
}

function Content({ block }: { block: Block }) {
    switch (block.type) {
        case 'p':
            return <p className="mt-4 text-[15px] leading-relaxed text-muted"><Rich text={block.text} /></p>;
        case 'h2':
            return (
                <h2 id={headingId(block.text)} className="mt-10 scroll-mt-6 font-display text-xl font-semibold tracking-tight text-fg">
                    {block.text}
                </h2>
            );
        case 'free-models':
            return <FreeModels />;
        case 'ul':
            return (
                <ul className="mt-4 space-y-2">
                    {block.items.map((item) => (
                        <li key={item} className="flex gap-2.5 text-[15px] leading-relaxed text-muted">
                            <Icon name="check" size={15} className="mt-1 shrink-0 text-accent" />
                            <span><Rich text={item} /></span>
                        </li>
                    ))}
                </ul>
            );
        case 'ol':
            return (
                <ol className="mt-4 space-y-2">
                    {block.items.map((item, i) => (
                        <li key={item} className="flex gap-3 text-[15px] leading-relaxed text-muted">
                            <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-line-strong font-mono text-[11px] text-faint">{i + 1}</span>
                            <span><Rich text={item} /></span>
                        </li>
                    ))}
                </ol>
            );
        case 'table':
            return (
                <div className="scroll-thin mt-5 overflow-x-auto rounded-lg border border-line">
                    <table className="w-full text-[14px]">
                        <thead>
                            <tr className="bg-panel text-left">
                                {block.headers.map((h) => (
                                    <th key={h} className="px-3 py-2 font-medium text-fg">
                                        {h}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {block.rows.map((row, i) => (
                                <tr key={i} className="border-t border-line align-top">
                                    {row.map((cell, j) => (
                                        <td key={j} className={j === 0 ? 'px-3 py-2 font-medium text-fg' : 'px-3 py-2 text-muted'}>
                                            <Rich text={cell} />
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            );
        case 'callout':
            return (
                <p className="mt-5 rounded-lg border border-line bg-panel px-4 py-3 text-[14px] leading-relaxed text-muted">
                    <Rich text={block.text} />
                </p>
            );
    }
}

/** A picture in a guide, a little wider than the text. Pressing it opens it full size. */
function Picture({ name }: { name: PictureName }) {
    const { alt, caption } = PICTURES[name];
    return (
        <figure className="my-8 md:-mx-10">
            <a href={pictureUrl(name)} aria-label="Open the picture full size">
                {/* eslint-disable-next-line @next/next/no-img-element -- already the right sizes and format */}
                <img
                    src={pictureUrl(name)}
                    srcSet={`${pictureUrl(name, 800)} 800w, ${pictureUrl(name)} 1600w`}
                    sizes="(min-width: 768px) 800px, 94vw"
                    width={1600}
                    height={1000}
                    alt={alt}
                    loading="lazy"
                    decoding="async"
                    className="h-auto w-full rounded-[18px]"
                />
            </a>
            <figcaption className="mt-3 text-[13.5px] text-faint md:px-10">{caption}</figcaption>
        </figure>
    );
}

export default async function ArticlePage({ params }: { params: Params }) {
    const { slug } = await params;
    const article = articleBySlug(slug);
    if (!article) notFound();
    const others = relatedTo(article.slug);
    const sections = article.blocks.flatMap((block) => (block.type === 'h2' ? [block.text] : []));
    const url = canonical(`/${article.slug}`);
    const pictures = GUIDE_PICTURES[article.slug] ?? [];
    /** The picture that closes the section this block ends, if it ends one. */
    const pictureAfter = (index: number): PictureName | undefined => {
        const next = article.blocks[index + 1];
        if (next && next.type !== 'h2') return undefined;
        const heading = article.blocks.slice(0, index + 1).findLast((block) => block.type === 'h2');
        return pictures.find((entry) => heading?.type === 'h2' && entry.in === heading.text)?.picture;
    };

    return (
        <>
        <SiteNav />
        <main className="mx-auto max-w-3xl px-4 pb-20 sm:px-6">
            <StructuredData
                data={graph([
                    organization,
                    website,
                    {
                        '@type': 'TechArticle',
                        '@id': `${url}#article`,
                        headline: article.h1,
                        description: article.description,
                        ...(article.published ? { datePublished: article.published } : {}),
                        dateModified: article.updated,
                        image: [`${url}/opengraph-image`, ...pictures.map((entry) => imageObject(entry.picture))],
                        author: { '@id': `${SITE_URL}/#organization` },
                        mainEntityOfPage: url,
                        publisher: { '@id': `${SITE_URL}/#organization` },
                        inLanguage: 'en',
                    },
                    faqPage(article.faq, `/${article.slug}`),
                    {
                        '@type': 'BreadcrumbList',
                        itemListElement: [
                            { '@type': 'ListItem', position: 1, name: 'FreeAgentCoder', item: SITE_URL },
                            { '@type': 'ListItem', position: 2, name: 'Guides', item: canonical('/guides') },
                            { '@type': 'ListItem', position: 3, name: article.h1, item: url },
                        ],
                    },
                ])}
            />

            <article className="pt-8">
                <Link href="/guides" className="text-[12px] font-semibold uppercase tracking-wider text-accent hover:underline">
                    Guides
                </Link>
                <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-fg sm:text-4xl" style={{ viewTransitionName: `guide-${article.slug}` }}>{article.h1}</h1>
                <p className="mt-4 text-lg leading-relaxed text-muted">{article.dek}</p>
                <p className="mt-3 text-[12.5px] text-faint">Updated {longDate(article.updated)}</p>

                {sections.length > 3 && (
                    <nav aria-label="On this page" className="mt-6 rounded-lg border border-line bg-panel px-4 py-3.5">
                        <p className="text-[13px] font-medium text-fg">On this page</p>
                        <ul className="mt-2 grid gap-x-6 gap-y-1.5 text-[14px] sm:grid-cols-2">
                            {sections.map((text) => (
                                <li key={text}>
                                    <a href={`#${headingId(text)}`} className="text-muted hover:text-accent">
                                        {text}
                                    </a>
                                </li>
                            ))}
                        </ul>
                    </nav>
                )}

                {article.blocks.map((block, i) => {
                    const picture = pictureAfter(i);
                    return (
                        <Fragment key={i}>
                            <Content block={block} />
                            {picture && <Picture name={picture} />}
                        </Fragment>
                    );
                })}

                <section className="mt-12">
                    <h2 className="font-display text-xl font-semibold tracking-tight text-fg">Questions</h2>
                    <dl className="mt-4 divide-y divide-line rounded-lg border border-line bg-panel px-4">
                        {article.faq.map((item) => (
                            <div key={item.q} className="py-4">
                                <dt className="text-[15px] font-medium text-fg">{item.q}</dt>
                                <dd className="mt-1.5 text-[14.5px] leading-relaxed text-muted">{item.a}</dd>
                            </div>
                        ))}
                    </dl>
                </section>

                <section className="mt-12 rounded-xl border border-accent/40 bg-panel p-6">
                    <h2 className="font-display text-xl font-semibold tracking-tight text-fg">Try it on your own code</h2>
                    <p className="mt-2 text-[15px] text-muted">Paste a GitHub repository to see how it is built, or install the free VS Code extension.</p>
                    <div className="mt-5 flex flex-wrap gap-3">
                        <Link href="/" className="inline-flex h-10 items-center gap-2 rounded-md bg-accent px-4 text-sm font-semibold text-accent-fg hover:brightness-110">
                            Analyze a repository <Icon name="arrowRight" size={15} />
                        </Link>
                        <InstallLink className="inline-flex h-10 items-center gap-2 rounded-md border border-line-strong px-4 text-sm text-fg hover:bg-panel-2">
                            <Icon name="code" size={15} /> Install for VS Code
                        </InstallLink>
                    </div>
                </section>

                <nav className="mt-12" aria-label="More guides">
                    <h2 className="text-[12px] font-semibold uppercase tracking-wider text-faint">Read next</h2>
                    <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                        {others.map((other) => (
                            <li key={other.slug}>
                                <Link href={`/${other.slug}`} className="block rounded-lg border border-line bg-panel px-4 py-3 hover:border-accent">
                                    <span className="text-[14px] font-medium text-fg">{other.h1}</span>
                                    <span className="mt-0.5 block text-[13px] text-faint">{other.dek.slice(0, 90)}…</span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                    <Link href="/guides" className="mt-4 inline-flex items-center gap-1.5 text-[14px] font-medium text-accent hover:underline">
                        All guides <Icon name="arrowRight" size={14} />
                    </Link>
                </nav>
            </article>
        </main>
        <SiteFooter />
        </>
    );
}
