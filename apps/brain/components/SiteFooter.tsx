import { InstallLink } from '@/components/InstallLink';
import { Logo } from '@/components/Logo';
import { GITHUB, MARKETPLACE, VSCODE_INSTALL } from '@/lib/site';

const COLUMNS: { title: string; links: { label: string; href: string; external?: boolean }[] }[] = [
    {
        title: 'Product',
        links: [
            { label: 'Install for VS Code', href: VSCODE_INSTALL },
            { label: 'Watch the demo', href: '/demo' },
            { label: 'Ways to use it', href: '/#ways' },
            { label: 'Fyxable', href: '/fyxable' },
            { label: 'Read a repo', href: '/#brain' },
        ],
    },
    {
        title: 'Guides',
        links: [
            { label: 'Free API keys', href: '/free-ai-api-keys-for-coding' },
            { label: 'Free API limits', href: '/free-ai-api-limits' },
            { label: 'AI in VS Code', href: '/how-to-use-ai-in-vs-code-free' },
            { label: 'Leaving Cline', href: '/cline-alternative-vs-code' },
            { label: 'All guides', href: '/guides' },
        ],
    },
    {
        title: 'More',
        links: [
            { label: 'GitHub', href: GITHUB, external: true },
            { label: 'Marketplace', href: MARKETPLACE, external: true },
            { label: 'Logo and pictures', href: '/brand' },
            { label: 'Questions', href: '/#faq' },
            { label: 'Privacy', href: '/privacy' },
        ],
    },
];

export function SiteFooter() {
    return (
        <footer className="site-footer">
            <div className="mx-auto max-w-[1560px] px-5 pt-20 sm:px-8 lg:px-11">
                <div className="flex flex-col gap-12 md:flex-row md:justify-between">
                    <div>
                        <Logo size={44} className="text-[#d97757]" />
                        <p className="mt-6 max-w-[17rem] text-[19px] font-medium leading-snug tracking-[-0.015em]">A free, open-source AI coding agent for VS Code.</p>
                    </div>
                    <nav aria-label="Footer" className="grid grid-cols-2 gap-x-10 gap-y-10 sm:grid-cols-3 sm:gap-x-16">
                        {COLUMNS.map((column) => (
                            <div key={column.title}>
                                <p className="text-[14px] font-semibold text-fg">{column.title}</p>
                                <ul className="mt-4 space-y-3 text-[15px] text-muted">
                                    {column.links.map((link) => (
                                        <li key={link.label}>
                                            {link.href === VSCODE_INSTALL ? (
                                                <InstallLink className="transition-colors hover:text-fg">{link.label}</InstallLink>
                                            ) : (
                                                <a href={link.href} {...(link.external ? { target: '_blank', rel: 'noreferrer noopener' } : {})} className="transition-colors hover:text-fg">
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
                <p className="mt-20 flex flex-col gap-2 border-t border-line pt-6 text-[14px] text-muted sm:flex-row sm:justify-between">
                    <span>© 2026 FreeAgentCoder, a Codeloft product</span>
                    <span>Open source under the MIT licence</span>
                </p>
            </div>
            <p className="site-footer-name" aria-hidden>
                FreeAgentCoder
            </p>
        </footer>
    );
}
