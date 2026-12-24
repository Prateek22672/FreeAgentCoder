import { AnnounceBar } from '@/components/home/AnnounceBar';
import { Arrow, Heading } from '@/components/home/bits';
import { Cost } from '@/components/home/Cost';
import { Designs } from '@/components/home/Designs';
import { FinalCall } from '@/components/home/FinalCall';
import { Hero } from '@/components/home/Hero';
import { Installs } from '@/components/home/Installs';
import { JobTracker } from '@/components/home/JobTracker';
import { ReadRepo } from '@/components/home/ReadRepo';
import { SmallJobs } from '@/components/home/SmallJobs';
import { SmoothScroll } from '@/components/home/SmoothScroll';
import { Story } from '@/components/home/Story';
import { Ways } from '@/components/home/Ways';
import { Words } from '@/components/home/Words';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteNav } from '@/components/SiteNav';
import { StructuredData, brainApp, extensionApp, faqPage, graph, organization, website } from '@/components/StructuredData';
import { TOPICS, articleBySlug } from '@/lib/articles';
import { marketplaceStats } from '@/lib/marketplace';
import { CLI_LIVE } from '@/lib/site';
import './home.css';

/** Answers to what people actually ask before installing. Shown on the page and given to search engines. */
const FAQ = [
    {
        q: 'Is FreeAgentCoder really free?',
        a: 'Yes. The VS Code extension is free and open source (MIT) with no subscription, and it runs on the free tiers of AI providers, so there is nothing to pay. Project Brain is free for public repositories.',
    },
    {
        q: 'Do I need an API key?',
        a: 'Your first five requests each day are free here, so you can see how it works on your own code before committing. After that you paste your own free key — about a minute, no credit card. In VS Code, a free trial runs your first tasks with no key, then you add your own.',
    },
    {
        q: 'Does Project Brain change my repository?',
        a: 'No. It only reads: the source is downloaded, analyzed and held in memory for an hour, and repository code is never executed. Changes are made by the agent in VS Code, on your own copy of the code.',
    },
    {
        q: 'Can I analyze a repository that is not mine?',
        a: 'Yes, any public repository. To change it, fork it on GitHub and clone your fork, or clone it directly to work locally. Your agent edits your copy; nothing is pushed anywhere without you.',
    },
    {
        q: 'Which AI models does it use?',
        a: 'The free tiers of Google Gemini, Groq, NVIDIA and OpenRouter. When one hits its limit, the next takes over by itself. Cohere’s free trial key works in VS Code too, for personal, non-commercial use. Cerebras now needs a card, so it is listed as paid. You can add a paid OpenAI or Anthropic key, but you never have to.',
    },
    {
        q: 'Is it unlimited?',
        a: 'No free tier is unlimited, and we will not claim otherwise. FreeAgentCoder adds no limits of its own; keys from several providers raise your daily ceiling, and it warns you before a task would run out.',
    },
    {
        q: 'Where do my API keys live?',
        a: 'In VS Code they are encrypted in Secret Storage on your machine. On this website your key stays in your browser and is sent over HTTPS only to answer your question — it is never stored on our server or logged.',
    },
    {
        q: 'Is this an alternative to Copilot, Cursor or Claude Code?',
        a: 'It covers the same job — an AI that works through coding tasks — without a subscription, inside the VS Code you already use. The guides below compare each one honestly.',
    },
];

export default async function Home() {
    const market = await marketplaceStats();
    return (
        <div className="home">
            <StructuredData data={graph([organization, website, extensionApp, brainApp, faqPage(FAQ)])} />
            <SmoothScroll />
            {CLI_LIVE && <AnnounceBar />}
            <SiteNav>
                <JobTracker />
            </SiteNav>
            <main>
                <Hero installs={market?.installs} />
                <Words text="An answer is not finished work. FreeAgentCoder reads your code first, makes a plan, runs your tests and fixes what fails. Then it shows you every change." />
                <Story />
                <Cost />
                <SmallJobs />
                <Ways />
                <Designs />
                <Installs count={market?.installs} />
                <ReadRepo />

                <section id="faq" className="questions scroll-mt-10" aria-labelledby="faq-title">
                    <div className="wrap room grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
                        <div className="lg:sticky lg:top-28 lg:self-start">
                            <Heading id="faq-title" title="Straight answers" />
                        </div>
                        <div className="faq-list">
                            {FAQ.map((item) => (
                                <details key={item.q} className="faq">
                                    <summary>
                                        {item.q}
                                        <span aria-hidden>+</span>
                                    </summary>
                                    <p>{item.a}</p>
                                </details>
                            ))}
                        </div>
                    </div>
                </section>

                <section id="guides" className="scroll-mt-10" aria-labelledby="guides-title">
                    <div className="wrap room pb-16">
                        <Heading id="guides-title" title="Guides that check the facts">
                            What is really free, what the limits are and how to set it up. Each one says when it was last checked.
                        </Heading>
                    </div>
                    {/* Plain links on purpose: real page loads, so each guide stays its own indexable page. */}
                    <div className="tiles">
                        {TOPICS.map((topic) => (
                            <div key={topic.id} className="tile">
                                <h3>{topic.title}</h3>
                                <ul>
                                    {topic.slugs.map((slug) => (
                                        <li key={slug}>
                                            <a href={`/${slug}`}>
                                                {articleBySlug(slug)?.h1}
                                                <Arrow size={18} />
                                            </a>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ))}
                    </div>
                </section>

                <FinalCall />
            </main>
            <SiteFooter />
        </div>
    );
}
