import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { factFeedback, inventedFacts, isPersonalSite, siteSources, usersWords } from './facts';

// What a real 0.6.4 run wrote for someone who had given only their name.
const PAGE = `<section class="about"><div class="about-block"><span class="about-block-label">Based</span><p class="about-block-value">Bengaluru, India</p></div>
<div class="about-block"><span class="about-block-label">Currently</span><p class="about-block-value">Open to opportunities</p></div></section>
<ul class="experience-list"><li><h3 class="experience-company">TechCorp Solutions</h3><span class="experience-date-pill">2022 — 2024</span><p>Senior Full Stack Developer</p></li>
<li><h3 class="experience-company">StartupXYZ</h3><span class="experience-date-pill">2020 &mdash; 2022</span></li>
<li><p class="experience-desc">Delivered 15+ client projects: e-commerce, dashboards, marketing sites.</p></li></ul>
<a href="mailto:raju.sansey@example.com">raju.sansey@example.com</a><footer><p>Raju Sansey.</p><p>© 2025</p></footer>`;

describe('marked placeholders', () => {
    it('are what the guard asks for, not claims', () => {
        const site = `export const profile = { years: '[Years, e.g., 2022 — Present]', email: '[your@email.com]', company: "[Company Name]", tags: ['[Category]', '[Role]'], note: "[Your company's name, e.g. Stripe Labs]" };`;
        expect(inventedFacts([['src/data/site.ts', site]], 'I am Asha Rao')).toEqual([]);
    });

    it('do not hide a claim written as plain text or a list in code', () => {
        const site = `const jobs = ['Stripe Solutions', '2019 — 2022'];`;
        expect(inventedFacts([['src/data/site.ts', site]], 'I am Asha Rao').join()).toContain('2019 — 2022');
    });

    it('tells the agent to keep what the person did say', () => {
        expect(factFeedback(['2019 — 2022'])).toContain('everything they did say');
    });
});

describe('made-up facts on a personal site', () => {
    it('knows a request about a real person', () => {
        expect(isPersonalSite('craete a portfolio website for me my name is raju sansey')).toBe(true);
        expect(isPersonalSite('build my resume site')).toBe(true);
        expect(isPersonalSite('landing page for our coffee shop')).toBe(false);
    });

    it('finds what nobody gave, and leaves the name, the footer year and an example address alone', () => {
        const said = 'craete a portfolio website for me my name is raju sansey';
        const facts = inventedFacts([['index.html', PAGE]], said);
        expect(facts).toEqual(expect.arrayContaining(['Bengaluru, India', 'TechCorp Solutions', '2022 — 2024', 'StartupXYZ', '2020 — 2022', '15+ client projects']));
        expect(facts.join(' ')).not.toMatch(/Raju|2025|example\.com/);
        expect(factFeedback(facts)).toContain('[Company], [20XX – 20XX], [Your city]');
    });

    it('keeps what the user did give, in their own words or an attached CV', () => {
        const said =
            'portfolio for me. I worked at TechCorp Solutions from 2022 to 2024 as a Senior Full Stack Developer and at StartupXYZ 2020-2022, I am based in Bengaluru and did 15 client projects.';
        expect(inventedFacts([['index.html', PAGE]], said)).toEqual([]);
    });

    it('finds a founding year and an Indian mobile number nobody gave, and keeps the ones they did', () => {
        const page = '<h1>Crumb &amp; Co</h1><p>Baking sourdough since 2009.</p><a href="tel:+919820012345">+91 98200 12345</a><footer>© 2026 · 1440 × 900</footer>';
        expect(inventedFacts([['index.html', page]], 'a landing page for my bakery Crumb & Co in Pune')).toEqual(['since 2009', '+91 98200 12345']);
        expect(inventedFacts([['index.html', page]], 'my bakery Crumb & Co, open since 2009, call +91 98200 12345')).toEqual([]);
    });

    it('finds what a real 0.6.5 run made up for someone who gave nothing at all: a stock name, real employers, metrics', async () => {
        const files = await siteSources(path.join(__dirname, 'fixtures'));
        expect(files.map(([file]) => file).sort()).toEqual(['portfolio-run/About.tsx', 'portfolio-run/App.tsx', 'portfolio-run/Work.tsx']);
        const said = 'craete a portfolio website in react and tailwind with best ui ever i want';
        const facts = inventedFacts(files, said, 40);
        expect(facts).toEqual(
            expect.arrayContaining([
                'Alex Chen',
                'Senior Frontend Engineer',
                'Vercel',
                'Stripe',
                'Airbnb',
                '2022 — Present',
                '2018 — 2020',
                '100k+ developers',
                'by 78%',
                '60+ accessible components',
                '12+ production applications',
                '5k+ weekly downloads',
                '$2M+',
                '99.9% uptime',
            ]),
        );
        // Each claim once: "$2M+ in monthly transactions" is money, not a count as well.
        expect(facts.filter((fact) => fact.includes('2M+'))).toEqual(['2M+ users', '$2M+']);
        // Code is not content: the footer year, ARIA roles, sizes and delays.
        expect(facts.join(' | ')).not.toMatch(/listitem|getFullYear|100ms|\b1024px\b/);
    });

    it('asks for placeholders in the same place and keeps every section', () => {
        const feedback = factFeedback(['Vercel', '2022 — Present'])!;
        expect(feedback).toContain('Keep every section, card and its design exactly as it is: change only the words.');
        expect(feedback).toContain('not only these');
        expect(feedback).not.toMatch(/left out|remove/i);
    });

    it('reads only the site, not the kit or the stylesheets', () => {
        expect(inventedFacts([['js/kit.js', 'const years = "2022 — 2024";'], ['css/style.css', '/* 2019 – 2020 */']], 'x')).toEqual([]);
        expect(inventedFacts([['src/data/profile.ts', "export const jobs = [{ company: 'Acme Labs', years: '2019 – 2021' }];"]], 'x')).toEqual(['2019 – 2021', 'Acme Labs']);
    });

    it('compares with the user’s words only, not the brief the editor added', () => {
        const prompt = '<task-brief source="FreeAgentCoder">\nmeta: 2024, Week 1, TechCorp\n</task-brief>\n<reference source="FreeAgentCoder">Built 2019 – 2021</reference>\n## Request\nportfolio for Ana';
        expect(usersWords(prompt)).not.toMatch(/2024|TechCorp|2019/);
        expect(usersWords(prompt)).toContain('portfolio for Ana');
    });
});

describe("the site's own words", () => {
    it('include a config.js its screens read from, but not a build tool\'s config (15 Dec: the shop desk\'s "UPI")', async () => {
        const root = await mkdtemp(path.join(tmpdir(), 'fac-site-'));
        try {
            await mkdir(path.join(root, 'src/desk'), { recursive: true });
            await writeFile(path.join(root, 'src/desk/config.js'), 'export const DESK = { refunds: ["Cash", "UPI"] };');
            await writeFile(path.join(root, 'vite.config.js'), 'export default {};');
            await writeFile(path.join(root, 'src/App.jsx'), 'export default function App() { return <p>Refund</p>; }');
            const files = (await siteSources(root)).map(([file]) => file).sort();
            expect(files).toEqual(['src/App.jsx', 'src/desk/config.js']);
        } finally {
            await rm(root, { recursive: true, force: true });
        }
    });
});
