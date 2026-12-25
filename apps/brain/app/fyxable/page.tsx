import type { Metadata } from 'next';
import Link from 'next/link';
import { StructuredData, faqPage, graph, organization, website } from '@/components/StructuredData';
import { Playground } from '@/components/playground/Playground';
import { signInWith } from '@/lib/account/setup';
import { LOOK_SCRIPT } from '@/lib/look';
import { SITE_URL, canonical } from '@/lib/site';
import './fyxable.css';

const DESCRIPTION =
    'Describe an app, watch it run in your browser, then carry on in VS Code. Free, on your own free API keys: no credits, no install and no account.';

export const metadata: Metadata = {
    title: { absolute: 'Fyxable: Free AI App Builder in Your Browser' },
    description: DESCRIPTION,
    alternates: { canonical: '/fyxable' },
};

/** Read when the site is built: new sign-in settings show after the next deployment. */
const SIGN_IN = signInWith();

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
        q: 'How do I carry on in VS Code?',
        a: 'Press “Put on GitHub”, then “Open it in VS Code”: VS Code copies the project to your computer and opens it. Or download the zip and open its folder. The FreeAgentCoder extension works there on the same free keys.',
    },
    {
        q: 'Can I continue a project from Lovable or Bolt?',
        a: 'Yes, if its code is in a public GitHub repository. Choose “From GitHub” and paste its address, and the project is read first so the agent knows how it is built.',
    },
    {
        q: 'Where is my project kept?',
        a: SIGN_IN.length
            ? 'In this browser, on your computer: every project you make waits under “My work”. Log in with GitHub or Google and it is saved online too, so you can carry on with it on another computer. An account is never needed.'
            : 'In this browser, on your computer: every project you make waits under “My work”. If you clear the browser’s data they go too, so export what you want to keep.',
    },
];

/**
 * What Fyxable is, in words. The app itself starts only in the browser, so
 * without this a search engine received an empty page.
 */
function About() {
    return (
        <section aria-labelledby="about-fyxable" className="fz-about">
            <div>
                <div>
                    <h2 id="about-fyxable">A free AI app builder that runs in your browser</h2>
                    <p>
                        Say what you want to make: a website, a small app, or an app that uses AI. Fyxable writes the code and shows the result next to the chat. Ask for a change in plain words and see it straight away. There
                        is nothing to install and no account is needed.
                    </p>
                    <p>Or open one of the twelve finished designs. Type over the words and pick other colours; that uses no AI at all.</p>
                    <p>
                        It is good for a first version, a portfolio, a landing page or trying out an idea. For a larger project with a database and tests, put the code on GitHub and carry on in VS Code with{' '}
                        <Link href="/free-ai-coding-agent-vscode">FreeAgentCoder</Link>, our free agent. Coming from another builder? See{' '}
                        <Link href="/move-off-lovable-keep-building-free">how to move off Lovable and keep building free</Link>.
                    </p>
                </div>
                <dl>
                    {FAQ.map((item) => (
                        <div key={item.q}>
                            <dt>{item.q}</dt>
                            <dd>{item.a}</dd>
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
            <script dangerouslySetInnerHTML={{ __html: LOOK_SCRIPT }} />
            <Playground signIn={SIGN_IN}>
                <About />
            </Playground>
        </>
    );
}
