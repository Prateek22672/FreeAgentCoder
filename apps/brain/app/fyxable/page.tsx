import type { Metadata } from 'next';
import Link from 'next/link';
import { StructuredData, faqPage, graph, organization, website } from '@/components/StructuredData';
import { Playground } from '@/components/playground/Playground';
import { SITE_URL, canonical } from '@/lib/site';

const DESCRIPTION =
    'Describe an app and an AI agent builds it and runs it live in your browser. Free, on your own free API keys: no credits, no install. Export your code any time.';

export const metadata: Metadata = {
    title: { absolute: 'Fyxable: Free AI App Builder in Your Browser' },
    description: DESCRIPTION,
    alternates: { canonical: '/fyxable' },
};

const FAQ = [
    {
        q: 'Is Fyxable really free?',
        a: 'Yes. A few requests a day work with no key. After that it runs on your own free key from Gemini, Groq or OpenRouter, so there are no credits to buy. Each provider’s free limit still applies.',
    },
    {
        q: 'Can I take my code with me?',
        a: 'Yes, at any time. Download the project as a zip, or export it to your own GitHub account. It is a normal project that opens in any editor.',
    },
    {
        q: 'Can I continue a project from Lovable or Bolt?',
        a: 'Yes, if its code is in a public GitHub repository. Paste the link under "Import from GitHub", and the project is read first so the agent knows how it is built.',
    },
    {
        q: 'Where is my project kept?',
        a: 'In this browser, on your computer. If you clear the browser’s data the project goes too, so export what you want to keep.',
    },
];

/**
 * What Fyxable is, in words. The app itself starts only in the browser, so
 * without this a search engine received an empty page.
 */
function About() {
    return (
        <section aria-labelledby="about-fyxable" className="border-t border-line bg-bg">
            <div className="mx-auto max-w-3xl px-4 py-16">
                <h2 id="about-fyxable" className="font-display text-2xl font-semibold tracking-tight text-fg">
                    A free AI app builder that runs in your browser
                </h2>
                <p className="mt-4 text-[15px] leading-relaxed text-muted">
                    Say what you want to make: a website, a small app, or an app that uses AI. Fyxable suggests a path, asks how it should look, then writes the code and runs it next to the chat. Ask for a change in plain
                    words and see it straight away. There is nothing to install and no account to create.
                </p>
                <p className="mt-4 text-[15px] leading-relaxed text-muted">
                    It is good for a first version, a portfolio, a landing page or trying out an idea. For a larger project with a database and tests, export the code and carry on in VS Code with{' '}
                    <Link href="/free-ai-coding-agent-vscode" className="font-medium text-accent underline underline-offset-2">
                        FreeAgentCoder
                    </Link>
                    , our free agent. Coming from another builder? See{' '}
                    <Link href="/move-off-lovable-keep-building-free" className="font-medium text-accent underline underline-offset-2">
                        how to move off Lovable and keep building free
                    </Link>
                    .
                </p>
                <dl className="mt-10 divide-y divide-line rounded-lg border border-line bg-panel px-4">
                    {FAQ.map((item) => (
                        <div key={item.q} className="py-4">
                            <dt className="text-[15px] font-medium text-fg">{item.q}</dt>
                            <dd className="mt-1.5 text-[14.5px] leading-relaxed text-muted">{item.a}</dd>
                        </div>
                    ))}
                </dl>
            </div>
        </section>
    );
}

export default function FyxablePage() {
    return (
        <>
            <StructuredData
                data={graph([
                    organization,
                    website,
                    {
                        '@type': 'WebApplication',
                        '@id': `${canonical('/fyxable')}#app`,
                        name: 'Fyxable',
                        description: DESCRIPTION,
                        applicationCategory: 'DeveloperApplication',
                        browserRequirements: 'Requires JavaScript',
                        url: canonical('/fyxable'),
                        isAccessibleForFree: true,
                        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
                        publisher: { '@id': `${SITE_URL}/#organization` },
                    },
                    faqPage(FAQ, '/fyxable'),
                ])}
            />
            <Playground>
                <About />
            </Playground>
        </>
    );
}
