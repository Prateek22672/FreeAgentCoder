/**
 * Page recipes: what a given kind of site needs, in order, with what each
 * section must do. Directions say how it looks; recipes say what is on it.
 * Section names match the onboarding's choices where they overlap.
 */

export interface Recipe {
    id: string;
    name: string;
    tags: string[];
    /** Directions that suit it, best first. */
    directions: string[];
    /** The directions suit it equally (the request's words and the person choose), instead of best first. */
    even?: boolean;
    plan: string;
}

export const RECIPES: Recipe[] = [
    {
        id: 'saas',
        name: 'Product or SaaS landing page',
        tags: ['saas', 'software', 'platform', 'app', 'tool', 'product', 'startup', 'api', 'ai', 'waitlist', 'launch'],
        directions: ['cinema', 'glass-dark', 'editorial-light'],
        plan: `1. Nav: brand, 3-4 anchor links, one primary button (PillNav).
2. Hero: a headline under ten words that says the outcome, one sub-line, a primary and a secondary action, a trust line (a number, a rating or "no card needed"), and a live product mock that shows the product doing its job.
3. Proof strip: logos as styled wordmarks or a StatStrip of three real-sounding numbers.
4. Features: 3-6 benefits, each a title that names the gain and one sentence on how; laid out the direction's way (hairline grid, bento, or a rotating-word card).
5. How it works: three or four numbered steps.
6. A deeper moment: one pinned or showcase section that demonstrates the product (a pipeline, a before/after, a ring of capabilities).
7. Pricing: two or three plans with the recommended one marked, a one-line note on what is always included, and annual/monthly only if asked.
8. FAQ: five or six real objections answered plainly (Faq).
9. Final call to action that repeats the promise in new words.
10. Footer: brand, three short link columns, small print.`,
    },
    {
        id: 'agency',
        name: 'Agency or studio site',
        tags: ['agency', 'studio', 'creative', 'marketing', 'branding', 'consult', 'collective', 'production'],
        directions: ['studio-dark', 'quiet-luxury', 'editorial-light'],
        plan: `Every section is at least one screen tall, carries a numbered mono label (01-08) and a hairline under it, and deals over the previous one (StackSections or the sticky recipe in the direction).
1. Nav: a fixed bar, clear at the top and frosted after 40px, with uppercase links and a solid "Start a project" button.
2. Hero (light paper): index label and brand, hairline; a four-line statement with one outlined line and one word in the hero accent; one sentence and two pill buttons on the left, three figures on the right; hairline; a fanned deck of 5-6 client or project cards (sector, name, country, ghost number); a centred scroll hint.
3. About (darkest): a three-line tonal headline; a marquee band of disciplines; mission and a numbered approach list beside a manifesto paragraph that lights up as it is read; a second marquee on the accent, reversed; four pillars as cells.
4. Services: a two-line ramp headline; 6-8 index rows (id, title, italic tagline, three tags, accent bar on hover; the description fades in on hover on desktop).
5. Selected work: 4-6 cases in a pinned horizontal track (sector, year, one outcome figure, tags, a visual panel); a native swipe row on phones.
6. Packages: two or three packs as cells, the featured one with a square badge, item rows with dots, a "best for" line and a button.
7. Process: six steps as 3x2 cells with ghost numerals.
8. Proof: a 12vw two-line headline (second line outlined), a bordered strip of four figures, and short quotes or a list of client names.
9. Contact (black): a three-line headline with the last line in the accent; details as label and value rows beside a square boxed form (name and email two-up, company, goal) with a full-width accent submit and a success state; the footer strip (brand, tagline, small print) sits inside this section.`,
    },
    {
        id: 'portfolio',
        name: 'Personal portfolio',
        tags: ['portfolio', 'resume', 'cv', 'personal', 'freelance', 'designer', 'developer portfolio', 'photographer', 'artist', 'writer'],
        directions: ['console-dark', 'index-light', 'kinetic-poster', 'swiss-split', 'studio-dark', 'playable-paper', 'bright-portfolio'],
        even: true,
        plan: `This is a real person: every fact on the page comes from what they said or what their files hold. Never invent years, employers, clients, degrees, numbers, testimonials, availability or skill levels; a section with nothing real in it is left out, and the direction's typography and structure carry the page.
1. Nav: the name as the brand, then Work, About, Contact (only the sections that exist).
2. Hero: the person's name large, what they do in one line, the city and availability only if they said so, one action.
3. Selected work: each project the person named, with only the details they gave (title, role, year, link, outcome when known); a typographic cover when there is no image; the first one larger.
4. About: a short story in first person from what they said, and the tools or skills they listed as tag chips.
5. Experience: a timeline of the roles they listed (years, title, organisation, one achievement each when given); leave it out if none.
6. Testimonials: only if the person supplied them, word for word; otherwise leave it out.
7. Contact: a direct email link and the social links they gave, and a short form.
8. Footer.`,
    },
    {
        id: 'property',
        name: 'Real estate, hospitality or premium business',
        tags: ['real estate', 'property', 'villa', 'apartment', 'developer', 'hotel', 'resort', 'restaurant', 'spa', 'wedding', 'interior', 'architect', 'luxury', 'boutique'],
        directions: ['quiet-luxury', 'editorial-light', 'studio-dark'],
        plan: `1. Hero card (100svh, inside a 10px margin, radius 20): the place or brand as a wordmark resting on the bottom edge; a hanging tab nav that scrolls away with the hero; a short tracked line of place, category and credential top-right; bottom-right a 410px column with one sentence of promise, a call button showing the number, a primary Enquire pill and a View pill with an arrow circle. On phones the wordmark sits mid-screen, copy and buttons stack at the bottom, and a menu button opens a full-screen menu.
2. Story (light): a ruled eyebrow; a statement headline (name in roman, one italic word) with an uppercase subline ending in a cycling word; left, two short paragraphs (one phrase emphasised), a three-figure facts strip and a text link; right, a tall photo with a dark card hanging off its lower-left corner and a small tag on its top-right; below, three numbered pillars (I, II, III). A huge faint "01" drifts behind.
3. Journey (light): from first call to keys, booking or the day itself, in 5-10 steps as an alternating timeline with timing pills, the final step in the accent; a one-card stepper on phones.
4. Enquiry (dark, mid-page): a two-voice headline, one reassuring sentence, direct contact rows (call, email, response time), and three key terms as dot rows; beside it a square form card: interest pills naming the actual offers, name, email, phone or country, message, a one-line trust note, a full-width accent submit, and a success state.
5. Offer (light): a header row with the headline left and an outline Enquire pill right; three to six cards, each with a three-image carousel, a status tag, name, "place · type", one key fact (size, price from or capacity) and an outline action.
6. Benefits (dark, dot grid): a headline and one paragraph beside a swipeable deck of four benefit cards (two-voice titles, dots, Next); a 4:3 photo with an italic caption on the other side.
7. Proof (light, split, 90vh): a two-voice headline, a short trust note with a small thumbnail, a text link and three inline figures over a hairline; a full-height drifting photo with a floating dark card; the section's bottom corners round 20px.
8. FAQ (light): six or seven real objections with the questions in the display serif, closed by a dark rounded card with one italic line and one accent button.
9. Footer (dark): a fading accent hairline, a brand paragraph (2fr) and two link columns, a contact strip between hairlines, copyright and a one-line disclaimer.
Rhythm: light, light, light, dark, light, dark, light, light, dark. Never two dark sections in a row; every dark one opens with the accent hairline. For hotels and restaurants, 3 is "your stay" or "your evening", 5 is rooms or the menu, 6 is the experience.`,
    },
    {
        id: 'shop',
        name: 'Shop, catalogue or local business',
        tags: ['shop', 'store', 'catalog', 'catalogue', 'products', 'ecommerce', 'bakery', 'cafe', 'café', 'coffee', 'tea', 'florist', 'boutique', 'salon', 'gym', 'studio class', 'local', 'candle', 'clothing', 'fashion', 'skincare', 'cosmetics', 'food', 'restaurant menu', 'subscription box', 'handmade', 'delivery'],
        directions: ['warm-catalog', 'quiet-luxury', 'bright-portfolio'],
        plan: `1. Nav with a cart or contact button, and a bottom action bar on phones.
2. Hero: what is sold and why it is better, one action, and a featured product panel.
3. Categories: 3-6 category cards.
4. Featured products: a grid of product cards (name, short line, price, a quick action), with a search or filter row above if there are many.
5. Why us: three or four promises (quality, delivery, guarantee).
6. Reviews: three short reviews with names.
7. Visit or order: hours, location, delivery areas, and an enquiry form.
8. FAQ.
9. Footer.
State lives in the browser: a working cart or enquiry list kept in localStorage.`,
    },
    {
        id: 'app',
        name: 'Web app that feels like a phone app',
        tags: ['app', 'tracker', 'dashboard', 'booking', 'habit', 'budget', 'fitness', 'notes', 'todo', 'planner', 'timer', 'inventory', 'crm', 'manager', 'calculator', 'quiz', 'game'],
        directions: ['mono-app', 'glass-dark', 'editorial-light'],
        plan: `Build an app, not a landing page.
1. Shell: a phone column with a floating bottom tab bar of 3-5 tabs (the main list or board, add or browse, insights, profile or settings). Each tab is its own component in src/screens/.
2. Home: the one number or item that matters most as a hero card, a status strip, then the list of items as cards, each with a status pill and one action. An empty state that is a dashed card and the call to action.
3. Add or edit: a short form (or a bottom sheet) with sensible defaults, validation shown inline, and a pinned primary button.
4. Insights: a summary card with a big number and a bar, a plain-SVG bar chart of the last 7 or 12 periods with the peak highlighted, and a one-line takeaway.
5. Profile or settings: grouped list cards with switches, and a destructive action that asks first.
6. Data: real working state kept in localStorage behind a small store module (src/store.js) with seed data that shows every state, so it is useful the moment it opens.`,
    },
    {
        id: 'event',
        name: 'Event or launch page',
        tags: ['event', 'conference', 'festival', 'meetup', 'workshop', 'webinar', 'concert', 'launch party', 'summit'],
        directions: ['studio-dark', 'cinema', 'glass-dark'],
        plan: `1. Nav with a ticket button.
2. Hero: the event name huge, date and place, a live countdown, and the ticket action.
3. Marquee of speakers, artists or themes.
4. About the event and who it is for, with three figures (days, talks, attendees).
5. Line-up or speakers as cards.
6. Schedule as a day-by-day list.
7. Tickets: two or three tiers.
8. Venue and travel.
9. FAQ.
10. Footer.`,
    },
];

export function recipeById(id: string): Recipe | undefined {
    return RECIPES.find((r) => r.id === id);
}
