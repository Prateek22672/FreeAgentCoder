import { describe, expect, it } from 'vitest';
import { factFeedback, inventedFacts, isPersonalSite, usersWords } from './facts';

// What a real 0.6.4 run wrote for someone who had given only their name.
const PAGE = `<section class="about"><div class="about-block"><span class="about-block-label">Based</span><p class="about-block-value">Bengaluru, India</p></div>
<div class="about-block"><span class="about-block-label">Currently</span><p class="about-block-value">Open to opportunities</p></div></section>
<ul class="experience-list"><li><h3 class="experience-company">TechCorp Solutions</h3><span class="experience-date-pill">2022 — 2024</span><p>Senior Full Stack Developer</p></li>
<li><h3 class="experience-company">StartupXYZ</h3><span class="experience-date-pill">2020 &mdash; 2022</span></li>
<li><p class="experience-desc">Delivered 15+ client projects: e-commerce, dashboards, marketing sites.</p></li></ul>
<a href="mailto:raju.sansey@example.com">raju.sansey@example.com</a><footer><p>Raju Sansey.</p><p>© 2025</p></footer>`;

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
        const said = 'portfolio for me. I worked at TechCorp Solutions from 2022 to 2024 and at StartupXYZ 2020-2022, I am based in Bengaluru and did 15 client projects.';
        expect(inventedFacts([['index.html', PAGE]], said)).toEqual([]);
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
