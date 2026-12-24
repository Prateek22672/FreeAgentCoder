import { InstallLink } from '@/components/InstallLink';
import { Arrow } from '@/components/home/bits';
import { GITHUB, MARKETPLACE, VSCODE_INSTALL } from '@/lib/site';

const COLUMNS: { title: string; links: { label: string; href: string; external?: boolean }[] }[] = [
    {
        title: 'Product',
        links: [
            { label: 'Install for VS Code', href: VSCODE_INSTALL },
            { label: 'Fyxable, in the browser', href: '/fyxable' },
            { label: 'Watch the demo', href: '/demo' },
            { label: 'Ways to use it', href: '/#ways' },
            { label: 'Read a repo', href: '/#brain' },
        ],
    },
    {
        title: 'Start free',
        links: [
            { label: 'AI in VS Code, four ways', href: '/how-to-use-ai-in-vs-code-free' },
            { label: 'Free API keys', href: '/free-ai-api-keys-for-coding' },
            { label: 'What each free limit is', href: '/free-ai-api-limits' },
            { label: 'Get a Gemini key', href: '/free-gemini-api-key-vs-code' },
            { label: 'All guides', href: '/guides' },
        ],
    },
    {
        title: 'Coming from',
        links: [
            { label: 'GitHub Copilot', href: '/free-copilot-alternative' },
            { label: 'Cursor', href: '/free-cursor-alternative' },
            { label: 'Cline', href: '/cline-alternative-vs-code' },
            { label: 'Roo Code', href: '/roo-code-alternative' },
            { label: 'Lovable', href: '/move-off-lovable-keep-building-free' },
        ],
    },
    {
        title: 'More',
        links: [
            { label: 'Code on GitHub', href: GITHUB, external: true },
            { label: 'VS Code Marketplace', href: MARKETPLACE, external: true },
            { label: 'Questions', href: '/#faq' },
            { label: 'Logo and pictures', href: '/brand' },
            { label: 'Privacy', href: '/privacy' },
        ],
    },
];

/** The end of every page: a line to start something with, every link, and the name from edge to edge. The menu makes room for it (SiteNav). */
export function SiteFooter() {
    return (
        <footer className="site-footer">
            <div className="site-footer-in">
                {/* A plain form: the browser itself carries the words over to Fyxable, which starts with them. */}
                <form action="/fyxable" className="site-footer-ask">
                    <label htmlFor="footer-ask">What do you want to make?</label>
                    <div>
                        <input id="footer-ask" name="ask" required maxLength={400} placeholder="A booking page for my barber shop" autoComplete="off" />
                        <button type="submit">
                            Start <Arrow size={17} />
                        </button>
                    </div>
                </form>
                <nav aria-label="Footer" className="site-footer-links">
                    {COLUMNS.map((column) => (
                        <div key={column.title}>
                            <p>{column.title}</p>
                            <ul>
                                {column.links.map((link) => (
                                    <li key={link.label}>
                                        {link.href === VSCODE_INSTALL ? (
                                            <InstallLink>{link.label}</InstallLink>
                                        ) : (
                                            <a href={link.href} {...(link.external ? { target: '_blank', rel: 'noreferrer noopener' } : {})}>
                                                {link.label}
                                            </a>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}
                </nav>
                <p className="site-footer-name" aria-hidden>
                    FreeAgentCoder
                </p>
                <p className="site-footer-end">
                    <span>© 2026 FreeAgentCoder, a Codeloft product</span>
                    <span>Free and open source, MIT licence</span>
                </p>
            </div>
        </footer>
    );
}
