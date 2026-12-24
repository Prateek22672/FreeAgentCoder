import type { Metadata } from 'next';
import { InstallLink } from '@/components/InstallLink';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteNav } from '@/components/SiteNav';
import { StructuredData, graph, organization, videoObject, website } from '@/components/StructuredData';
import { WatchVideo } from '@/components/WatchVideo';
import { BUILD, DEMO } from '@/lib/media';
import { SITE_URL, canonical } from '@/lib/site';
import '../home.css';

const TITLE = 'Demo: a free AI coding agent at work in VS Code';
const DESCRIPTION = 'Watch FreeAgentCoder take one task from a sentence to tested code in VS Code: it plans, edits, runs the tests and lists every change. Silent, 21 seconds.';

export const metadata: Metadata = {
    title: { absolute: TITLE },
    description: DESCRIPTION,
    alternates: { canonical: '/demo' },
    openGraph: { type: 'video.other', title: TITLE, description: DESCRIPTION, url: canonical('/demo'), images: [`/media/${DEMO.thumbnail}`], videos: [{ url: `/media/${DEMO.file}`, width: DEMO.width, height: DEMO.height, type: 'video/mp4' }] },
    twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION, images: [`/media/${DEMO.thumbnail}`] },
};

/** The page whose main content is the video: search engines only show a video in results from a page like this. */
export default function DemoPage() {
    const url = canonical('/demo');
    return (
        <div className="home">
            <StructuredData
                data={graph([
                    organization,
                    website,
                    videoObject(DEMO, url),
                    {
                        '@type': 'BreadcrumbList',
                        itemListElement: [
                            { '@type': 'ListItem', position: 1, name: 'FreeAgentCoder', item: SITE_URL },
                            { '@type': 'ListItem', position: 2, name: 'Demo', item: url },
                        ],
                    },
                ])}
            />
            <SiteNav />
            <main>
                <section>
                    <WatchVideo video={DEMO}>
                        <h1 className="home-h2 pt-14 md:pt-20">Watch it finish a task</h1>
                        <p className="home-lead mt-7">One request, from plain words to tested code. The project is a sample, the panel is the real extension, and the film is sped up. It has no sound.</p>
                    </WatchVideo>
                </section>

                <section className="wrap room grid max-w-[1320px] grid-cols-1 items-center gap-14 md:grid-cols-[minmax(0,1fr)_360px] md:gap-20" aria-labelledby="build-title">
                    <div>
                        <h2 id="build-title" className="home-h2 home-h2-small">
                            A whole app from one sentence
                        </h2>
                        <p className="home-lead mt-7">This one builds a fees desk for a tuition class. It picks a design, builds the screens, checks each page and puts the app online on a free plan. 30 seconds, sped up.</p>
                        <div className="mt-9 flex flex-wrap gap-3">
                            <InstallLink className="btn btn-dark">Install for VS Code</InstallLink>
                            <a href="/fyxable" className="btn btn-light">
                                Try it in the browser
                            </a>
                        </div>
                    </div>
                    <video controls muted playsInline preload="none" poster={`/media/${BUILD.poster}`} width={BUILD.width} height={BUILD.height} aria-label={BUILD.name} className="mx-auto block h-auto w-full max-w-[360px] bg-[#1a1016]">
                        <source src={`/media/${BUILD.file}`} type="video/mp4" />
                    </video>
                </section>
            </main>
            <SiteFooter />
        </div>
    );
}
