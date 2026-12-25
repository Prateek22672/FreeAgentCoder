import type { Metadata } from 'next';
import { Inter_Tight } from 'next/font/google';
import { FEED } from '@/lib/feed';
import { DESCRIPTION, INDEXABLE, PRODUCT, SITE_URL } from '@/lib/site';
import './globals.css';

/** The site's typeface: headings everywhere, and every word on the home page. A single file with every weight in it. */
const cine = Inter_Tight({ subsets: ['latin'], variable: '--font-cine', display: 'swap' });

export const metadata: Metadata = {
    metadataBase: new URL(SITE_URL),
    title: {
        default: 'Free AI Coding Agent for VS Code · FreeAgentCoder',
        template: `%s · ${PRODUCT}`,
    },
    description: DESCRIPTION,
    applicationName: PRODUCT,
    keywords: [
        'free ai coding agent',
        'ai coding agent for vs code',
        'free ai code assistant vscode',
        'free copilot alternative',
        'free cursor alternative',
        'free claude code alternative',
        'open source ai coding agent',
        'chat with github repo',
        'github repo analyzer ai',
        'understand codebase ai',
        'code impact analysis',
        'free gemini api key',
        'byok ai coding',
    ],
    authors: [{ name: PRODUCT }],
    creator: PRODUCT,
    category: 'technology',
    alternates: { canonical: '/' },
    openGraph: {
        type: 'website',
        siteName: PRODUCT,
        title: 'Free AI Coding Agent for VS Code · FreeAgentCoder',
        description: DESCRIPTION,
        url: SITE_URL,
        locale: 'en_US',
    },
    twitter: { card: 'summary_large_image', title: 'Free AI Coding Agent for VS Code', description: DESCRIPTION },
    robots: INDEXABLE
        ? { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 } }
        : { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="en" suppressHydrationWarning className={cine.variable}>
            <body className="min-h-screen">
                {/* Here and not in the metadata above: a page's own "alternates" would leave it out. React moves it to the head. */}
                <link rel="alternate" type="application/rss+xml" title={`${PRODUCT} guides`} href={FEED} />
                {children}
            </body>
        </html>
    );
}
