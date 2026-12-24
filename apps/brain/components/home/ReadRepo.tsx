'use client';

import { useState } from 'react';
import { RepoForm } from '@/components/RepoForm';
import { PICTURES, pictureUrl, type PictureName } from '@/lib/media';
import { Heading } from './bits';
import { TiltStage } from './TiltStage';

const EXAMPLES = ['expressjs/express', 'vercel/swr', 'shadcn-ui/taxonomy'];

const VIEWS: { picture: PictureName; title: string; body: string }[] = [
    { picture: 'repo', title: 'What it is made of', body: 'Files, parts and the tools it uses.' },
    { picture: 'layers', title: 'How it fits together', body: 'Each layer, with links to its files.' },
    { picture: 'impact', title: 'What a change would touch', body: 'Every file it could reach, and a plan.' },
];

/** The other tool on this site: read any public repository. The pictures are real results for a public project. */
export function ReadRepo() {
    const [view, setView] = useState(0);
    return (
        <section id="brain" className="wrap room scroll-mt-10" aria-labelledby="brain-title">
            <Heading id="brain-title" title="See how any repo is built before you change it" />
            <div className="mt-12 grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
                <p className="home-lead rise">Paste a public GitHub repo. It is read in a few seconds, never run and never stored.</p>
                <div className="rise">
                    <RepoForm examples={EXAMPLES} />
                </div>
            </div>
            <div className="rise mt-16">
                <TiltStage className="repo-field" max={2}>
                    <div className="repo-views">
                        {VIEWS.map(({ picture }, i) => (
                            // eslint-disable-next-line @next/next/no-img-element -- already the right sizes and format
                            <img
                                key={picture}
                                src={pictureUrl(picture)}
                                srcSet={`${pictureUrl(picture, 800)} 800w, ${pictureUrl(picture)} 1600w`}
                                sizes="(min-width: 1200px) 1136px, 94vw"
                                width={1600}
                                height={1000}
                                alt={PICTURES[picture].alt}
                                aria-hidden={i !== view}
                                data-on={i === view ? '' : undefined}
                                loading="lazy"
                                decoding="async"
                            />
                        ))}
                    </div>
                </TiltStage>
                <div className="repo-tabs" role="group" aria-label="Choose a picture">
                    {VIEWS.map((item, i) => (
                        <button key={item.picture} type="button" aria-pressed={i === view} onClick={() => setView(i)}>
                            <b>{item.title}</b>
                            <span>{item.body}</span>
                        </button>
                    ))}
                </div>
                <p className="mt-5 text-[14px] text-muted">A real result, for the public project shadcn-ui/taxonomy.</p>
            </div>
        </section>
    );
}
