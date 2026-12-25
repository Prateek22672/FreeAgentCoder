import { InstallLink } from '@/components/InstallLink';
import { Logo } from '@/components/Logo';
import { GITHUB, MARKETPLACE, VSCODE_INSTALL } from '@/lib/site';

const COLUMNS: { title: string; links: { label: string; href: string; external?: boolean }[] }[] = [
    {
        title: 'Product',
        links: [
            { label: 'Install in VS Code', href: VSCODE_INSTALL },
            { label: 'How to install', href: '/install' },
            { label: 'Fyxable', href: '/fyxable' },
            { label: 'Watch the demo', href: '/demo' },
            { label: 'Read a repo', href: '/#brain' },
            { label: 'Questions', href: '/#faq' },
        ],
    },
    {
        title: 'Guides',
        links: [
            { label: 'Free API keys', href: '/free-ai-api-keys-for-coding' },
            { label: 'Free API limits', href: '/free-ai-api-limits' },
            { label: 'Leave Copilot', href: '/free-copilot-alternative' },
            { label: 'Leave Lovable', href: '/move-off-lovable-keep-building-free' },
            { label: 'All guides', href: '/guides' },
        ],
    },
    {
        title: 'Resources',
        links: [
            { label: 'GitHub', href: GITHUB, external: true },
            { label: 'Marketplace', href: MARKETPLACE, external: true },
            { label: 'Gemini key', href: '/free-gemini-api-key-vs-code' },
            { label: 'Logo and pictures', href: '/brand' },
            { label: 'Privacy', href: '/privacy' },
        ],
    },
];

/** The end of every page, quiet and light: the name, the links and one line. It takes the colours of the page it is on. */
export function SiteFooter() {
    return (
        <footer className="site-footer">
            <div className="site-footer-top">
                <div>
                    <Logo size={26} />
                    <p className="site-footer-name">FreeAgentCoder</p>
                    <p>A free, open-source AI coding agent for VS Code.</p>
                </div>
                <nav aria-label="Footer">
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
            </div>
            <p className="site-footer-end">
                <span>© 2026 FreeAgentCoder</span>
                <span>Free and open source · On your own free keys</span>
            </p>
        </footer>
    );
}
