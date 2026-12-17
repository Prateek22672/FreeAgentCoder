import { directionById, recipeById } from '@agentic/core';
import { describe, expect, it } from 'vitest';
import { blueprintsFor, isSpec, namesItsFonts, referenceBlock, stackFits, wearsReferenceDesign } from './references';

const SPEC = `ACXIOMCRM CRM Project Documentation. Functional Requirements: Validation, Security, Authorization, API, Reports.
5. Validation Requirements. Client-side validation is required; server-side validation is mandatory.
17.4 Use ASP.NET Core Identity for users, password hashing, roles and lockout. Mandatory module tree.
17.17 Minimum Evaluation Criteria. 17.19 Final Acceptance Scenario. Each module must support CRUD.
${'Opportunity amount must be greater than 0. '.repeat(40)}`;

describe('references', () => {
    it('treats an attached requirements document as a spec and finds the ASP.NET blueprint', () => {
        expect(isSpec('build this project', SPEC)).toBe(true);
        const block = referenceBlock('build this project as per the attached document', SPEC);
        expect(block).toContain('REQUIREMENTS.md');
        expect(block).toContain('override SaveChangesAsync');
        expect(blueprintsFor(SPEC).map((b) => b.id)[0]).toBe('aspnet-mvc');
    });

    it('adds nothing to an ordinary request', () => {
        expect(isSpec('add a dark mode toggle to the header')).toBe(false);
        expect(referenceBlock('add a dark mode toggle to the header')).toBe('');
    });

    it('finds the backend blueprint for a role-based app in another stack', () => {
        expect(blueprintsFor('build an inventory system with role-based access in FastAPI').map((b) => b.id)).toEqual(['api-backend']);
    });

    it('reads "home page" as a landing page only when nothing else says what the site is (17 Dec: a blog got the SaaS layout)', () => {
        const ids = (text: string) => blueprintsFor(text).map((b) => b.id);
        expect(ids('Make a travel blog with Next.js. The home page lists posts newest first, each post has its own page, and each tag has a page of its posts.')).toEqual(['blog-docs']);
        expect(ids('A home page for our new note-taking app')).toEqual(['saas-landing']);
        expect(ids('A landing page and a blog for our startup')).toEqual(['saas-landing', 'blog-docs']);
    });

    it('does not take a shop for an online store (17 Dec: a medical shop\'s stock desk was told to build checkout and Stripe)', () => {
        const ids = (text: string) => blueprintsFor(text).map((b) => b.id);
        expect(ids('Build a stock desk for my medical shop with sign-in')).not.toContain('ecommerce');
        expect(ids('an online shop for handmade candles')).toContain('ecommerce');
        expect(ids('a shopping cart for my bakery site')).toContain('ecommerce');
    });
});

describe('the downloaded library', () => {
    const library = [
        { id: 'crm', kind: 'blueprint' as const, name: 'ASP.NET Core Identity CRM Pattern', tags: ['asp.net core 8', 'crm', 'identity', 'role based access control', 'audit logging'], points: ['Audit inside SaveChangesAsync.'] },
        { id: 'parking', kind: 'design' as const, name: 'Dark Industrial Smart Parking Interface', tags: ['smart parking', 'dark mode', 'realtime dashboard'], points: ['Monochrome surfaces with one signal colour.'] },
    ];

    it('uses a downloaded blueprint before the built-in ones', () => {
        const block = referenceBlock('build a CRM with Identity, role based access control and audit logging in ASP.NET', '', library);
        expect(block).toContain('Audit inside SaveChangesAsync.');
        expect(block).not.toContain('override SaveChangesAsync, read ChangeTracker');
    });

    it('adds a design reference only to work on how something looks', () => {
        expect(referenceBlock('design a dark smart parking dashboard', '', library)).toContain('learn from, not to copy');
        expect(referenceBlock('fix the smart parking slot count bug', '', library)).toBe('');
    });

    it('always picks a design for a new thing with a screen, for the same platform', () => {
        const designs = [
            ...library,
            { id: 'agency', kind: 'design' as const, name: 'Kinetic Brutalist Agency Portfolio', tags: ['next.js', 'marketing agency', 'kinetic typography'], points: ['Oversized type that moves with the scroll.'] },
            { id: 'habits', kind: 'design' as const, name: 'Habit tracker mobile app', tags: ['react native', 'expo', 'mobile ui'], points: ['Thumb-reach bottom actions.'] },
        ];
        expect(referenceBlock('build a playground site for web ideas', '', designs)).toContain('The design direction for this project: ');
        expect(referenceBlock('make an android app to plan meals', '', designs)).toMatch(/Thumb-reach bottom actions\.|Follow the platform/);
        expect(referenceBlock('make a todo website', '', designs)).not.toContain('Thumb-reach');
    });
});

describe('the downloaded library on a long brief', () => {
    // The two entries a travel-packing app's brief was given (as in apps/brain/lib/reference-seed.ts), from words
    // like "core", "based", "workflow", "sidebar", "dashboard" and "accents".
    const seed = [
        {
            id: 'asp-net-core-identity-crm-pattern',
            kind: 'blueprint' as const,
            name: 'ASP.NET Core Identity CRM Pattern',
            tags: ['asp.net core 8', 'mvc', 'ef core', 'sqlite', 'crm', 'identity', 'role based access control', 'audit logging', 'anti forgery', 'lead workflow', 'rate limiting', 'swagger', 'bootstrap 5'],
            points: ['Audit inside SaveChangesAsync.'],
        },
        {
            id: 'hireview-editorial-ai-recruiting-interface',
            kind: 'design' as const,
            name: 'HireView editorial AI recruiting interface',
            tags: ['ai interview', 'recruitment platform', 'next.js', 'fastapi', 'tailwind css', 'warm editorial', 'botanical vector accents', 'slate sidebar', 'proctoring dashboard', 'candidate assessment', 'zustand'],
            points: ['Terracotta on warm paper.'],
        },
    ];
    const brief = [
        'Act as an expert product manager and full-stack developer. Build a fully functional web application called "PackLight".',
        'Core User Workflow: When a user logs in, the primary action is to create a new "Trip".',
        '1. Dashboard/Trips: each trip card displays a progress bar based on added items.',
        '3. Smart Reminders Sidebar: a persistent section that flags high-priority travel items.',
        'Colors: Deep navy blue for structure, sky blue for primary actions, and soft teal accents.',
        'Layout: A clean left sidebar for navigation on desktop.',
    ].join('\n');

    it('gives no ASP.NET blueprint and no recruiting design to a brief that only shares a few words with them', () => {
        const block = referenceBlock(brief, '', seed);
        expect(block).not.toContain('SaveChangesAsync');
        expect(block).not.toContain('Terracotta');
    });

    it("keeps the brief's own colours over the direction's palette", () => {
        expect(referenceBlock(brief, '', seed)).toContain('The user gave their own colours: use exactly those.');
        expect(referenceBlock('build a playground site for web ideas', '', seed)).not.toContain('their own colours');
    });

    it('fits a blueprint built on another stack only to a request that names it', () => {
        expect(stackFits('build a CRM with roles and audit logging in Node', seed[0]!)).toBe(false);
        expect(stackFits('build a CRM with roles and audit logging in ASP.NET Core', seed[0]!)).toBe(true);
        expect(stackFits('build a CRM with roles and audit logging', { name: 'CRM with Express', tags: ['express', 'mongodb'] })).toBe(true);
    });
});

describe('type for a site', () => {
    const fontsOf = (block: string) => /Fonts: [^\n]*/.exec(block)?.[0] ?? '';

    it('varies the fonts across sites in the same direction, and keeps them for the same request', () => {
        // Next.js, so the direction is followed by hand: a page create_project writes wears its reference design's fonts.
        const prompts = Array.from({ length: 24 }, (_, i) => `build a landing page in Next.js for a calm architecture studio number ${i}`);
        const lines = prompts.map((p) => fontsOf(referenceBlock(p)));
        expect(new Set(lines).size).toBeGreaterThanOrEqual(3);
        expect(fontsOf(referenceBlock(prompts[5]!))).toBe(lines[5]);
        for (const line of lines) {
            expect(line).toMatch(/^Fonts: /);
        }
    });

    it("keeps a portfolio's own fonts, which its designed starter is made for", () => {
        let checked = 0;
        for (let i = 0; i < 12; i++) {
            const block = referenceBlock(`craete a portfolio website for a photographer named Sam ${i}`);
            const id = /direction "([a-z-]+)"/.exec(block)?.[1];
            if (!id) {
                continue;
            }
            checked++;
            expect(fontsOf(block)).toBe(directionById(id)!.spec.split('\n')[0]);
        }
        expect(checked).toBeGreaterThan(6);
    });

    it('uses the fonts a brief names, and says so', () => {
        const block = referenceBlock('build a landing page for my bakery, typography: Fraunces for headings and Manrope for text');
        expect(block).toContain('The user named their own fonts: use those');
        expect(namesItsFonts('build a blog where every author has a page')).toBe(false);
    });
});

describe('a business page that wears a reference design', () => {
    it('is given no second look to follow, only the rule about facts', () => {
        const block = referenceBlock('build a landing page for my neighbourhood bakery');
        expect(block).toContain('in one of the reference designs');
        expect(block).not.toContain('The design direction for this project');
        expect(block).not.toContain('Fonts:');
        expect(block).toContain('Real facts only');
        expect(block).not.toContain('Not the generic AI look');
        expect(wearsReferenceDesign('build a landing page for my neighbourhood bakery')).toBe(true);
    });

    it('keeps the library direction when they give their own colours or use another framework', () => {
        for (const asked of ['build a landing page for my bakery, colours: #7a2e2e and cream', 'build a landing page for my bakery in Next.js']) {
            expect(wearsReferenceDesign(asked), asked).toBe(false);
            expect(referenceBlock(asked), asked).toContain('The design direction for this project');
        }
    });
});

describe('built-in domain know-how', () => {
    it('gives a landing page its sections and a design, with no library at all', () => {
        const block = referenceBlock('build a playground site for web ideas with a get started button');
        expect(block).toContain('Product or SaaS landing page');
        expect(block).toContain('never a stock photo');
        // A complete direction from the design library, and the rules every site is held to.
        expect(block).toMatch(/The design direction for this project: .+, made for /);
        expect(block).toMatch(/- Fonts: [\s\S]*- Palette: [\s\S]*- Avoid: /);
        expect(block).toContain('Not the generic AI look');
    });

    it('tells a full-stack app its direction is composed by create_project, not to be restyled by hand', () => {
        const prompt = 'build a playground site for web ideas with a get started button';
        const block = referenceBlock(prompt, '', [], { app: true });
        expect(block).toMatch(/The design direction for this project: .+, made for .+\. Pass direction "[\w-]+" to create_project/);
        expect(block).toContain('never restyle src/index.css or src/styles/look.css');
        // Shorter than the whole spec it replaces: no fonts, palette and avoid lines for the model to redo.
        expect(block).not.toMatch(/- Fonts: /);
        expect(block.length).toBeLessThan(referenceBlock(prompt).length);
    });

    it('fits the domain: a dashboard, a store, a game, a mobile app', () => {
        expect(referenceBlock('create an analytics dashboard for sales')).toMatch(/Admin or analytics dashboard[\s\S]*data-dense dashboard/i);
        expect(referenceBlock('build an online store for shoes with a cart')).toContain('Online store');
        expect(referenceBlock('make a snake game in the browser')).toContain('Browser game');
        expect(referenceBlock('build a react native expo app for habits')).toMatch(/Mobile app \(React Native with Expo\)[\s\S]*(Native-feeling|mobile)/);
    });

    it('fits the new domains: a browser extension, a command-line tool, a chat bot, an API', () => {
        expect(referenceBlock('make a chrome extension that hides YouTube shorts')).toContain('Browser extension');
        expect(referenceBlock('make a chrome extension that hides YouTube shorts')).toContain('create_project kind extension');
        expect(referenceBlock('build a command-line tool to rename photos by date')).toContain('Command-line tool');
        expect(referenceBlock('create a discord bot that welcomes new members')).toContain('Discord, Telegram or Slack bot');
        expect(referenceBlock('build a REST API for a todo app with users')).toContain('REST API service');
        // Words in passing are not the domain.
        expect(referenceBlock('build a landing page for my bakery')).not.toMatch(/Browser extension|Command-line tool|REST API service/);
    });

    it('stays out of small fixes', () => {
        expect(referenceBlock('fix the typo in the footer')).toBe('');
    });

    it('gives a portfolio the portfolio style, never a design made for another topic', () => {
        // The downloaded library as a real install had it, and the two portfolio requests that got
        // "Premium commerce" and "Luxury EB-5 Real Estate Investment Editorial" by chance.
        const downloaded = [
            { id: 'eb5', kind: 'design' as const, name: 'Luxury EB-5 Real Estate Investment Editorial', tags: ['react', 'vite', 'tailwind css', 'real estate', 'eb-5 investment', 'editorial design', 'warm dark luxury', 'parallax hero'], points: ['Warm dark luxury.'] },
            { id: 'agency', kind: 'design' as const, name: 'Kinetic Brutalist Agency Portfolio System', tags: ['next.js', 'gsap', 'marketing agency', 'interactive portfolio', 'dark mode'], points: ['Fanned cards.'] },
        ];
        const first = 'Create a portfolio website in the folder c:\\Users\\Lenovo\\OneDrive\\Desktop\\new. They expect at the end: A complete set of website files (HTML, CSS, optional JS and assets) for a portfolio site placed in the specified folder';
        const second = 'Open the folder at c:\\Users\\Lenovo\\OneDrive\\Desktop\\new and create a portfolio website project inside it. They expect at the end: the website files (HTML, CSS, possibly JS) placed in the opened folder and a preview link to the running site';
        for (const prompt of [first, second]) {
            const block = referenceBlock(prompt, '', downloaded);
            // One of the looks the design library has for portfolios, whichever this request lands on.
            const names = recipeById('portfolio')!.directions.map((id) => directionById(id)!.name);
            expect(names.some((name) => block.includes(`The design direction for this project: ${name}, made for `))).toBe(true);
            expect(block).not.toMatch(/Premium commerce|EB-5/);
            // The 0.6.4 portfolio made up "3 years experience, 12 projects delivered".
            expect(block).toContain('Real facts only');
        }
    });

    it('never gives a website a phone app design because they share a stack', () => {
        // The entry as the library has it, and the request that got its vehicle tiles and slot grids.
        const parking = {
            id: 'dark-industrial-smart-parking-interface-system',
            kind: 'design' as const,
            name: 'Dark Industrial Smart Parking Interface System',
            tags: ['react native', 'expo', 'nativewind', 'tailwind css', 'smart parking', 'geofencing', 'dark mode', 'realtime dashboard', 'slot reservation', 'firebase', 'mobile ui', 'monochrome'],
            points: ['Lay out slot grids and vehicle selectors using square-proportioned micro-tiles (62x62).'],
        };
        const block = referenceBlock('craete a portfolio website in react and tailwind with best ui ever i want', '', [parking]);
        expect(block).not.toMatch(/Smart Parking|micro-tiles/);
        const names = recipeById('portfolio')!.directions.map((id) => directionById(id)!.name);
        expect(names.some((name) => block.includes(`The design direction for this project: ${name}, made for `))).toBe(true);
        // A dark React dashboard is still not a parking app: the stack and the style say nothing about the subject.
        expect(referenceBlock('build a dark mode react dashboard with tailwind css', '', [parking])).not.toContain('Smart Parking');
        // The app it was made for still gets it.
        expect(referenceBlock('build a smart parking mobile app in react native with slot reservation', '', [parking])).toContain('micro-tiles');
    });

    it('starts a portfolio from the designed starter, in the look of the direction chosen for it', () => {
        const block = referenceBlock('craete a portfolio website in react and tailwind with best ui ever i want');
        const id = /starter "portfolio" and direction "([\w-]+)"/.exec(block)?.[1];
        expect(recipeById('portfolio')!.directions).toContain(id);
        expect(block).toContain(`The design direction for this project: ${directionById(id!)!.name}, made for `);
        // Plain HTML or another framework asked for: no React starter.
        expect(referenceBlock('create a portfolio website in plain html and css')).not.toContain('starter "portfolio"');
        expect(referenceBlock('build my portfolio in next.js')).not.toContain('starter "portfolio"');
        // Not a portfolio: no starter.
        expect(referenceBlock('build a landing page for my bakery')).not.toContain('starter "portfolio"');
    });

    it('still uses a downloaded design when it is about the same thing', () => {
        const downloaded = [{ id: 'eb5', kind: 'design' as const, name: 'Luxury EB-5 Real Estate Investment Editorial', tags: ['real estate', 'eb-5 investment', 'editorial design', 'warm dark luxury'], points: ['Warm dark luxury.'] }];
        expect(referenceBlock('build a website for my real estate investment firm, warm dark luxury feel', '', downloaded)).toContain('EB-5');
    });
});
