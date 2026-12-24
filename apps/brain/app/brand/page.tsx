import type { Metadata } from 'next';
import { CopyCommand } from '@/components/home/CopyCommand';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteNav } from '@/components/SiteNav';
import { StructuredData, graph, organization, website } from '@/components/StructuredData';
import { BUILD, DEMO, POSTERS } from '@/lib/media';
import { DESCRIPTION, SITE_URL, canonical } from '@/lib/site';
import '../home.css';

const TITLE = 'FreeAgentCoder logo, pictures and videos';
const ABOUT = 'Download the FreeAgentCoder logo, icon, screenshots and demo videos, with the colours and a short description to copy. Free to use when you write about it.';

export const metadata: Metadata = {
    title: { absolute: TITLE },
    description: ABOUT,
    alternates: { canonical: '/brand' },
    openGraph: { type: 'website', title: TITLE, description: ABOUT, url: canonical('/brand'), images: [`/media/${POSTERS[0]!.file}.jpg`] },
    twitter: { card: 'summary_large_image', title: TITLE, description: ABOUT, images: [`/media/${POSTERS[0]!.file}.jpg`] },
};

const LOGOS: { name: string; dark?: boolean; show: string; size: string; alt: string; files: [string, string][] }[] = [
    { name: 'Logo with the name', show: 'freeagentcoder-wordmark-dark.png', size: 'w-[78%]', alt: 'FreeAgentCoder logo with its name in dark letters', files: [['PNG', 'freeagentcoder-wordmark-dark.png']] },
    { name: 'On a dark background', dark: true, show: 'freeagentcoder-wordmark-light.png', size: 'w-[78%]', alt: 'FreeAgentCoder logo with its name in white letters', files: [['PNG', 'freeagentcoder-wordmark-light.png']] },
    { name: 'Logo alone', show: 'freeagentcoder-logo.svg', size: 'w-[88px]', alt: 'The FreeAgentCoder logo: two square brackets around a small square, in orange', files: [['SVG, orange', 'freeagentcoder-logo.svg'], ['SVG, white', 'freeagentcoder-logo-white.svg']] },
    { name: 'App icon', show: 'freeagentcoder-icon-512.png', size: 'w-[104px] rounded-[24px]', alt: 'The FreeAgentCoder app icon: the white logo on an orange square', files: [['PNG, 512 by 512', 'freeagentcoder-icon-512.png']] },
];

const COLOURS = [
    { name: 'Orange, for the logo', hex: '#D97757', ink: '#121214' },
    { name: 'Bright orange, for backgrounds', hex: '#F26B3E', ink: '#121214' },
    { name: 'Ink', hex: '#121214', ink: '#FFFFFF' },
    { name: 'Peach', hex: '#FFC9B0', ink: '#121214' },
];

const WORDS = [
    'FreeAgentCoder is a free, open-source AI coding agent for VS Code.',
    DESCRIPTION,
];

const Download = ({ file, children }: { file: string; children: string }) => (
    <a href={`/media/${file}`} download className="font-medium underline decoration-black/25 underline-offset-4 hover:decoration-black">
        {children}
    </a>
);

/** Everything someone needs to write about FreeAgentCoder, or to put it in a list. */
export default function BrandPage() {
    const url = canonical('/brand');
    const image = (file: string, name: string, width: number, height: number) => ({ '@type': 'ImageObject', contentUrl: `${SITE_URL}/media/${file}`, name, width, height, creditText: 'FreeAgentCoder', creator: { '@id': `${SITE_URL}/#organization` } });
    return (
        <div className="home">
            <StructuredData
                data={graph([
                    organization,
                    website,
                    {
                        '@type': 'CollectionPage',
                        '@id': `${url}#page`,
                        name: TITLE,
                        description: ABOUT,
                        url,
                        isPartOf: { '@id': `${SITE_URL}/#website` },
                        inLanguage: 'en',
                        hasPart: [image('freeagentcoder-icon-512.png', 'FreeAgentCoder icon', 512, 512), ...POSTERS.map((p) => image(`${p.file}.jpg`, p.name, 1920, 1200))],
                    },
                ])}
            />
            <SiteNav />
            <main className="pb-32">
                <div className="page-top">
                    <div className="wrap pb-16 pt-14 md:pb-24 md:pt-20">
                        <h1 className="home-h2 max-w-[9em]">Logo, pictures and videos</h1>
                        <p className="home-lead mt-7">Writing about FreeAgentCoder, or adding it to a list? Everything here is free to use for that.</p>
                    </div>
                </div>

                <section className="wrap mt-20" aria-labelledby="logo-title">
                    <h2 id="logo-title" className="brand-h2">
                        Logo
                    </h2>
                    <ul className="mt-6 grid gap-5 sm:grid-cols-2">
                        {LOGOS.map((logo) => (
                            <li key={logo.name}>
                                <div className={`grid h-[clamp(220px,24vw,340px)] place-items-center border ${logo.dark ? 'border-transparent bg-[#131315]' : 'border-line bg-white'}`}>
                                    {/* eslint-disable-next-line @next/next/no-img-element -- the file itself is what is on offer */}
                                    <img src={`/media/${logo.show}`} alt={logo.alt} className={logo.size} />
                                </div>
                                <p className="mt-3.5 flex flex-wrap gap-x-5 text-[15.5px]">
                                    <span className="mr-auto text-muted">{logo.name}</span>
                                    {logo.files.map(([kind, file]) => (
                                        <Download key={file} file={file}>
                                            {kind}
                                        </Download>
                                    ))}
                                </p>
                            </li>
                        ))}
                    </ul>
                    <p className="mt-8 max-w-[40rem] text-[16.5px] leading-relaxed text-muted">Please keep its shape and its colours, and leave some room around it. The name is one word with three capitals: FreeAgentCoder.</p>
                </section>

                <section className="mt-28" aria-labelledby="colour-title">
                    <h2 id="colour-title" className="brand-h2 wrap">
                        Colours
                    </h2>
                    <ul className="colours mt-10">
                        {COLOURS.map((colour) => (
                            <li key={colour.hex} style={{ background: colour.hex, color: colour.ink }}>
                                <b>{colour.name}</b>
                                <code>{colour.hex}</code>
                            </li>
                        ))}
                    </ul>
                </section>

                <section className="wrap mt-28" aria-labelledby="words-title">
                    <h2 id="words-title" className="brand-h2">
                        In a sentence
                    </h2>
                    <div className="mt-6 grid gap-4">
                        {WORDS.map((text) => (
                            <CopyCommand key={text} command={text} className="!flex w-full !items-start !rounded-none border border-line !bg-white !p-5 !text-fg [&_button]:!text-muted [&_button]:hover:!bg-black/5 [&_code]:!flex-1 [&_code]:!whitespace-normal [&_code]:!font-[inherit] [&_code]:!text-[17px] [&_code]:!leading-relaxed" />
                        ))}
                    </div>
                </section>

                <section className="wrap mt-28" aria-labelledby="pictures-title">
                    <h2 id="pictures-title" className="brand-h2">
                        Pictures
                    </h2>
                    <ul className="mt-6 grid gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
                        {POSTERS.map((poster) => (
                            <li key={poster.file}>
                                {/* eslint-disable-next-line @next/next/no-img-element -- already the right size and format */}
                                <img src={`/media/${poster.file}-800.webp`} alt={poster.alt} width={800} height={500} loading="lazy" decoding="async" className="h-auto w-full" />
                                <p className="mt-3 flex justify-between gap-4 text-[15.5px]">
                                    <span className="text-muted">{poster.name}</span>
                                    <Download file={`${poster.file}.jpg`}>JPG</Download>
                                </p>
                            </li>
                        ))}
                    </ul>
                </section>

                <section className="wrap mt-28" aria-labelledby="videos-title">
                    <h2 id="videos-title" className="brand-h2">
                        Videos
                    </h2>
                    <ul className="mt-6 border-t border-line-strong text-[17px]">
                        {[DEMO, BUILD].map((video) => (
                            <li key={video.file} className="flex flex-wrap items-baseline gap-x-6 gap-y-1 border-b border-line py-5">
                                <span className="mr-auto font-medium">{video.name}</span>
                                <span className="text-muted">
                                    {video.seconds} seconds, {video.width} by {video.height}, no sound
                                </span>
                                <Download file={video.file}>MP4</Download>
                            </li>
                        ))}
                    </ul>
                    <p className="mt-6 text-[16.5px] text-muted">
                        You can also{' '}
                        <a href="/demo" className="font-medium text-fg underline decoration-black/25 underline-offset-4 hover:decoration-black">
                            watch them here
                        </a>
                        .
                    </p>
                </section>
            </main>
            <SiteFooter />
        </div>
    );
}
