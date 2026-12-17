/**
 * Design directions: complete visual languages distilled from real, finished
 * sites (studied in websites/_reports). Each is specific enough to build
 * from: fonts, palette, type, layout, surfaces, motion, and what to avoid.
 * One is chosen per brief and handed to the agent whole, so a site has one
 * coherent voice instead of an average of every pattern.
 */

export interface Direction {
    id: string;
    name: string;
    /** When it fits, for choosing and for the agent. */
    fits: string;
    /** Words in a brief that point here. */
    tags: string[];
    theme: 'dark' | 'light' | 'either';
    spec: string;
}

export const DIRECTIONS: Direction[] = [
    {
        id: 'soft-care',
        name: 'Soft care, light',
        fits: 'clinics, dentists, doctors, physiotherapy and therapy, vets, pharmacies, salons and beauty, home services, tutors, daycare: local places people visit and need to trust',
        tags: ['clinic', 'dental', 'dentist', 'doctor', 'medical', 'health', 'physio', 'therapy', 'therapist', 'counselling', 'vet', 'veterinary', 'pharmacy', 'optician', 'care', 'wellness', 'salon', 'beauty', 'nails', 'barber', 'cleaning', 'plumber', 'electrician', 'tutor', 'daycare', 'nursery', 'family', 'local'],
        theme: 'light',
        spec: `Fonts: Fraunces 500 roman and italic for headings and figures; DM Sans 400/500/600 for the rest (body 400, 17px); DM Mono 400 for small labels.
Palette: warm white #F7F5F0 page, sand #EFEBE3 for alternate sections, deep teal ink #15302B for text and the footer, calm teal #1F7A6B for buttons and marks (#17695C as text), pale mint #DCEDE7 behind icons and the info strip. One accent; no gradients.
Type: hero h1 clamp(2.6rem,5.4vw,4.6rem), lh 1.04, ls -.02em, one word in italic teal; section h2 clamp(2rem,3.6vw,3.2rem); body lh 1.7, max 60ch; labels 13px DM Mono, ls .12em, uppercase.
Layout: photo first. The hero is a split with a real photo of the place or the people (5:6, radius 22) and a floating card with today's hours, the address and the phone; straight under it an info strip (hours, where, call, book). Then the services as photo cards with a line each and a price when known, the team with portraits, what to expect in three steps, reviews with names, questions, a visit block with the opening hours and a photo of the place, and a booking band. Sections 7rem (4rem on phones), 1200px.
Surfaces: soft cards (radius 22, 1px hairline, no shadow), pill buttons, small round icons on pale mint, photos with radius 22.
Motion: gentle: reveals that rise 16px, staggered cards; no parallax, pinned scenes or marquees.
Imagery: warm, natural-light photographs of the real place, the team and the work (a treatment room, a calm patient, the shopfront); never stock handshakes or screens. Until there are photos, soft panels in the palette marked for the owner's photos.
Avoid: dark or neon themes, a centred hero with a pill badge, dot grids, product mock-ups, glass panels, giant type, rows of figures without real numbers, icons as the main imagery.`,
    },
    {
        id: 'quiet-luxury',
        name: 'Quiet luxury editorial',
        fits: 'real estate, architecture, interiors, hotels, restaurants, wine, jewellery, weddings, premium services',
        tags: ['real estate', 'property', 'villa', 'apartment', 'architect', 'interior', 'hotel', 'resort', 'restaurant', 'fine dining', 'wine', 'jewel', 'wedding', 'luxury', 'premium', 'spa', 'boutique', 'developer', 'gallery', 'atelier', 'law', 'wealth', 'residence', 'residential', 'condo', 'master-planned'],
        theme: 'light',
        spec: `Fonts: Instrument Serif 400 roman and italic for headings, figures and the full-screen phone menu; DM Sans 300/400/500/600 for the rest (body 300).
Palette: bone #F4F2EC page, cream #E8E5D8 (text on dark, buttons), warm black #0E0E0E (ink, dark sections, floating cards), gold #C9A96E (hover #E0B97C), stone #8A8578 for italic words and secondary copy. Tints are alphas of these.
Type: wordmark 21vw (18vw under 768px), lh .82, ls -.065em, nowrap, resting on the hero's bottom edge. Statement h2 clamp(4.5rem,8.5vw,9.5rem), lh .88, ls -.055em; section h2 clamp(2.5rem,5vw,5.5rem), lh .95, ls -.04em; each a roman word then an italic word in stone (gold on dark). Body clamp(.95rem,1.2vw,1.08rem) 300, lh 1.9, max 500px. Eyebrows .62rem 500, ls .26em, uppercase gold after a 32x1px gold line.
Layout: hero is a 100svh card, radius 20, in a 10px bone margin: a dark tab nav hanging from the top centre (rgb(0 0 0/.92), blur 16, radius 0 0 16px 16px), a tracked place line top-right, the wordmark bottom-left, a 410px column bottom-right (paragraph, glass phone pill, cream pill, k-cta). Sections 9rem 4rem (5rem 1.25rem on phones), 1360px max, 1fr 1fr grids, 5-6rem gaps. Overlap: a 3:4 image with a 276px dark card hanging 50px off its lower-left corner; ghost italic numerals at 28-48vw and 3% ink. Alternate bone and dark sections; dark ones open with a 1px gold line fading at both ends.
Surfaces: hairlines rgb(10 10 10/.08); italic serif facts in k-cells; pillars numbered I, II, III in italic, gaining a 2px gold left rule on hover; underline inputs that turn gold, in a square card, with interest pills; pill buttons; square gold submit. Shadow only on floating dark cards: 0 48px 80px -24px rgb(0 0 0/.32).
Texture: k-grain at .3 on the hero (--k-grain), .025 on bone; a 5.5% gold glow and a 40px gold dot grid at 7% on dark.
Motion: one curve, cubic-bezier(.16,1,.3,1). Lines on headlines, Reveal (rise 28px) and Stagger (110ms) for copy and cards, WordCycle for one italic gold word, CountUp in facts, Faq. The hero loads in sequence: wordmark at .6s, nav and copy 1.1-1.65s. Images zoom 1.16 to 1 over 2.4s on entering and drift 50px with scroll; on desktop the hero backdrop tilts 1.6deg toward the pointer.
Imagery: photographs of architecture, interiors and landscape in low sun, saturate(.82), under a dark scrim. With none, layered gradients in the palette with grain, a 1px gold inset and an italic caption, marked for the owner's photos.
Avoid: saturated colours, gradient buttons, emoji, icons in circles, bold sans headlines, centred hero copy, shadows on light cards, PillNav.`,
    },
    {
        id: 'studio-dark',
        name: 'Studio editorial, dark',
        fits: 'agencies, studios, creative portfolios, marketing, events, personal brands, music',
        tags: ['agency', 'studio', 'creative', 'marketing', 'brand', 'branding', 'design studio', 'portfolio', 'freelance', 'photographer', 'photography', 'film', 'music', 'artist', 'event', 'festival', 'conference', 'production', 'media', 'collective', 'social media', 'advertising', 'campaign'],
        theme: 'dark',
        spec: `Fonts: Syne 400/700/800 for display and numbers (never 900); Outfit 300-500 for body; Space Grotesk 500/600 for nav and buttons; Fira Code 400 for labels and ids.
Palette: sections step through near-blacks: #050505, #0D0D0D, #111, #0A0A0A, #000; panels #151515. Text in tiers of rgb(245 242 236/.25, .38, .55, .7, 1). One hot accent (default #EE7435, hover #D95F22) for labels, one marquee band, focus and the last line of key headlines. The hero is light: paper #EEE9DF, navy ink #1B2632, oatmeal #C9C1B1, one word in terracotta #A35139.
Type: hero Syne 800 clamp(3rem,7vw,7rem), ls -.06em, lh .95, four short lines, one outlined (1.5px oatmeal stroke, clear fill). Section headlines uppercase clamp(2.5rem,6.5vw,7.5rem), ls -.04em, lh .9, a tonal ramp: 400 italic at 35%, then 800 solid (or 32%, 68% italic, 100%). A proof headline at 12vw. Labels Fira .7rem, ls .2em, accent, numbered after a 40px rule: "03 — Services". Body Outfit 300, lh 1.85, max 36ch.
Layout: each section min-height 100vh, flex column, space-between, padding clamp(5rem,10vw,7rem) 4vw 4vw, hairlines between label, headline and content. Nav: a fixed 78px bar, clear until 40px of scroll, then white 88% with blur 20; uppercase Space Grotesk links (.78rem, ls .14em), a 54px ink button with radius 14. Hero: index label, hairline, headline, sub and two pill buttons left with three stats right, then a fanned deck of 280x360 cards naming clients. Services as index rows (60px 1fr auto: mono id, title with italic tagline, square tags, 2px accent bar on hover). Steps and packages as cells on a 2px gap with ghost numerals at 3%. Contact holds the footer.
Surfaces: square cells, tags, inputs (4% fill, accent on focus) and a full-width accent submit; pills only in the hero. Cards only for showcase items (radius 20, shadow 0 30px 70px rgb(0 0 0/.35), lifting on hover).
Texture: k-grain at .03; an 80px line grid at 2% on one dark section; no glows.
Motion: sections deal over one another: each sticks when its bottom meets the screen's (top: min(0, 100vh - height), rising z-index) while the next slides over, turning from 25deg to 0 about its bottom-left corner. Lines on every headline (80ms), Stagger on rows and cells (60ms), two Marquee bands around the about block (one reversed on the accent), ScrollHighlight for a manifesto in Syne 400, k-wipe on service cells.
Imagery: the type is the image. Showcase cards are flat ink or accent panels with a 4% ghost numeral; supplied photos go inside cards, desaturated.
Avoid: rounded cards everywhere, gradients on text, a second accent, hiding the cursor, emoji, PillNav.`,
    },
    {
        id: 'editorial-light',
        name: 'Editorial light',
        fits: 'B2B software, HR, finance, health, education, consulting, blogs, research, nonprofits',
        tags: ['saas', 'b2b', 'software', 'platform', 'hr', 'hiring', 'recruit', 'finance', 'fintech', 'bank', 'accounting', 'health', 'clinic', 'doctor', 'therapy', 'education', 'course', 'school', 'consult', 'blog', 'newsletter', 'research', 'nonprofit', 'charity', 'legal'],
        theme: 'light',
        spec: `Fonts: Switzer 300/400/500/600 from Fontshare (<link href="https://api.fontshare.com/v2/css?f[]=switzer@300,400,500,600&display=swap" rel="stylesheet">) with Inter as the fallback. Headings are weight 300; that is the look.
Palette: pure white and black, greys only as black alpha (text rgb(0 0 0/.64), faint .3, hairlines .08). One soft accent family; default sage: fill #CAE8A6, dark #3D6B22 for text, #4A8A2A for checks (or derive a pale fill and a dark text tone from the brief's accent). A signature band: linear-gradient(160deg, pale accent, slightly deeper accent) used to bookend the page (hero foot and final CTA) with a line-art SVG motif drawn in thin strokes at 10-30% opacity.
Type: hero h1 clamp(3rem,6.9vw,7rem), weight 300, ls -.03em, lh 1.1. Statement lines clamp(2.8rem,6vw,6.2rem), ls -.045em, lh 1.02. H2 clamp(2rem,4vw,3.8rem). Body 16px weight 400, lh 1.7, at most 68ch a line. Eyebrows 10px, 500, ls .12em, uppercase at 50% black, followed by a 1px rule that runs to the edge.
Layout: container 1280px with 32-64px side padding; sections 96-144px vertical padding. Hero split: white top with the headline bottom-left and, on the right, a 1px x 88px vertical rule, a 280px paragraph and two stacked 250px square CTAs (arrow pushed right); the accent band below it with a 4-column metrics row anchored to its bottom.
Surfaces: zero radius everywhere (square buttons, cells, tags); features as a hairline grid (k-cells) with 01-06 numbers and small line icons, never shadowed cards. One section inverts to black with the same hairline grid at white 8% and big accent numerals.
Motion: restraint. Lines for a four-line statement (stagger 115ms, translateY 60px), Stagger for grid cells (80ms), Reveal elsewhere, StatStrip with CountUp in the metrics row.
Avoid: rounded corners, drop shadows, gradients outside the signature band, bold headings, more than one accent.`,
    },
    {
        id: 'glass-dark',
        name: 'Glass, dark',
        fits: 'developer tools, AI products, APIs, infrastructure, security, crypto, data platforms',
        tags: ['developer', 'dev tool', 'api', 'sdk', 'infrastructure', 'cloud', 'devops', 'ai', 'llm', 'agent', 'model', 'machine learning', 'data', 'analytics', 'security', 'crypto', 'web3', 'blockchain', 'voice', 'automation', 'open source', 'cli'],
        theme: 'dark',
        spec: `Fonts: Inter (Google) 400/500/600, or Geist if the brief asks for it; tabular numbers for stats.
Palette: pure #000 background, white text, greys as white alpha (body /60, labels /40, borders /10, card fill /3). Status colours only for status: emerald #34D399, red #E5484D, amber #E3B341. One accent at most, used sparingly.
Type: h1 clamp(2.6rem,7vw,4.6rem), weight 600, ls -.03em, lh 1.08, with one word filled by a vertical gradient (linear-gradient(#fff,#fff6) with background-clip text). Sub-headline weight 300. Labels 11px uppercase ls .08em.
Layout: container 1152px, 24-40px side padding, sections stacked 80-120px apart. Hero min-height 85vh, centred: an eyebrow pill (border white/10, bg white/5, a green dot), the h1, a paragraph, three buttons (white pill primary, glass outline, ghost text), and below them a glass stat strip (StatStrip inside a container with border white/10 and backdrop-filter blur).
Surfaces: everything round: pill buttons and nav items, 16px cards, 12px inner tiles. Glass recipe: border 1px rgb(255 255 255/.1), background rgb(255 255 255/.03), backdrop-filter blur(20px); hover border /.2 and fill /.05. Primary button glows: box-shadow 0 0 24px rgb(255 255 255/.15), rising on hover. A pipeline strip of chips joined by arrows explains how it works.
Background: beams made of a rotated repeating-linear-gradient of faint white bars, blurred 10px, masked by a radial gradient and drifting slowly (14s alternate), with a black gradient over the lower half for legibility. A 48px line grid masked to fade out from the top is a good second texture.
Motion: shimmer sweep across the primary button on hover (a skewed light band moving from -60% to 130% over 700ms), Reveal and Stagger for cards, CountUp for numbers, a live pulsing status dot.
Avoid: colourful gradients, light sections, square corners, serif fonts.`,
    },
    {
        id: 'cinema',
        name: 'Cinema product launch',
        fits: 'consumer apps, product launches, AI assistants, mobile apps, hardware, startups that want a showpiece',
        tags: ['app', 'launch', 'product', 'startup', 'assistant', 'mobile app', 'download', 'waitlist', 'beta', 'hardware', 'device', 'gadget', 'subscription', 'productivity'],
        theme: 'dark',
        spec: `Fonts: Inter Tight 500/600 (Google) for all display text, the system UI stack for body, ui-monospace for eyebrows (11px uppercase ls .22em at 50% opacity).
Palette: page light grey #EFEFF2; deep black #070708 and panel #181818 for dark scenes; graphite and silver materials; one warm accent (default coral #D97757 with a light tint #FFD2BF, or the brief's accent). Success green #4ADE80 only for checks.
Type: hero clamp(2.9rem,9.2vw,7.4rem), weight 600, lh .95, ls -.035em, written as a two-tone headline: line one white, line two white at 45%. Section h2 clamp(2.2rem,5vw,3.8rem) weight 500, also two-tone. A kinetic marquee line at clamp(5rem,15vw,13rem), ls -.05em.
Layout: the page is a stack of rounded "slides": full-bleed sections drawn as 22-28px rounded cards inset 8-12px from the page edge. Hero: a graphite card (radial-gradient(70% 55% at 50% 118%, #cdcdd48c, transparent 62%), radial-gradient(55% 60% at 0 0, #5c5c64d9, transparent 70%), linear-gradient(165deg,#2c2c31,#151517 45%,#080809)) with the headline top-left, a paragraph and buttons bottom-left, and a live product mock on the right: a dark panel (radius 16, border white/10, shadow 0 40px 90px -30px #000e) that types a request, shows steps appearing with checks, and loops.
Surfaces: materials as CSS: chrome conic-gradient(from 210deg at 62% 45%, #f5f5f7, #9d9da6, #ececf0, #6f6f78, #dcdce2, #a8a8b2, #f5f5f7); a warm card radial coral top-right and violet bottom-left over linear-gradient(135deg,#1a0f1f,#2a1320 45%,#3a1a14). Buttons 12-14px radius; the primary is white with shadow 0 14px 40px -12px rgb(0 0 0/.6) and scales 1.03 on hover.
Motion: Pinned scenes carry the page: the hero content scales from 1 to .8 and drifts down as you scroll; a 3D ring of feature cards turns with progress over a huge Marquee line; a kinetic statement where two halves of a sentence slide in from opposite sides. A rotating-word feature card (WordCycle) whose side mock changes with the word. PillNav that turns light over sections marked data-nav="light".
Avoid: flat white pages, stock illustration, more than one accent, long paragraphs.`,
    },
    {
        id: 'warm-catalog',
        name: 'Warm catalogue',
        fits: 'shops, product catalogues, manufacturers, cafés, bakeries, florists, salons, local services, home and furniture',
        tags: ['shop', 'store', 'catalog', 'catalogue', 'products', 'manufacturer', 'furniture', 'home decor', 'kitchen', 'cafe', 'café', 'coffee', 'bakery', 'florist', 'salon', 'barber', 'tailor', 'local', 'delivery', 'menu', 'grocery', 'organic', 'handmade', 'craft'],
        theme: 'light',
        spec: `Fonts: Inter Tight or Manrope (Google) 400/500/600 with font-feature-settings "ss01","cv11"; headings weight 500 with letter-spacing -0.02em and text-wrap: balance; labels 600.
Palette: warm cream paper #ECEAE3 page, darker cream #E3E0D7 for alternate sections and image wells, white #FFF for cards, warm near-black ink #16150F for text and primary buttons, charcoal #1C1B18 for the footer, the reviews band and the final call to action, hairlines #D6D2C7. The brand accent (default warm yellow #EDCD1F, or the brief's accent) covers about 1% of the page: star ratings, icon tiles, selection. Greys are ink at 40/55/65%.
Type: display h1 clamp(2.4rem,5.6vw,4.8rem) weight 500, lh .98. H2 clamp(2.2rem,4.6vw,4rem) lh 1. Body 17px, relaxed. Eyebrow above every heading: 11px uppercase 600, ls .2em, ink 45%, led by a 32px x 1px line. Ghost step numbers 110px at 9% ink.
Layout: container 1280px with 20-48px side padding; sections 80-112px. The nav starts as a full-width frosted bar and becomes a floating pill once scrolled. The hero is a large visual panel (88vh) with the headline bottom-left and a row of three checkmarked trust points; the content below rises over it as a sheet with rounded top corners. Categories as rounded image-well cards; products as white cards (12px radius) showing the product whole, name clamped to two lines, price, a quick action. A search field and category pills overlap the edge of the section above.
Surfaces: pills for every button, chip and search field. Radii: product cards 12, category cards 16, service cards 24, panels 28-32. Big soft shadows pulled in with negative spread: cards 0 2px 6px rgb(28 27 27/.05), 0 18px 40px -16px rgb(28 27 27/.18); hover 0 22px 50px -32px rgb(20 20 15/.5). Every button lifts 2px on hover; arrows nudge up and right.
Conversion: a glass bottom bar (Call, and an ink "Get a quote" or "Order") floating 16px above the bottom of the screen; a multi-step enquiry wizard with progress pills and a success tick, reachable from the hero, every product and the footer.
Motion: one easing curve (cubic-bezier(.16,1,.3,1)). Reveal rises 18px over .7s, Stagger by column 60-70ms, CountUp for figures, a slow Marquee of reviews or partner names that pauses on hover, WordCycle for one word in the hero.
Imagery: visual wells made from warm gradients with soft shapes and the product name, clearly meant for the owner's photos.
Avoid: cold greys, more than one bright colour, square buttons, hard drop shadows.`,
    },
    {
        id: 'bright-portfolio',
        name: 'Bright and friendly',
        fits: 'playful brands, student and junior portfolios, kids and family, wellness, community, personal sites, creators',
        tags: ['playful', 'fun', 'friendly', 'student', 'kids', 'family', 'community', 'creator', 'youtube', 'influencer', 'wellness', 'yoga', 'pet', 'personal site', 'hobby'],
        theme: 'light',
        spec: `Fonts: Plus Jakarta Sans 400-800 (Google) for everything, or Sora for headings; body 16-17px.
Palette: off-white #F8F9FA page, near-black #111 text, one vivid accent (default violet #8B5CF6) with a second hue for gradients (blue #3B82F6, or fuchsia then orange #F97316). Gradients only on accent words, glows and one hero card: linear-gradient(135deg, violet, fuchsia, orange).
Type: hero in two lines, the name or promise first, the second line at 40% opacity and slightly smaller; clamp(3rem,8vw,6.5rem), weight 800, ls -.04em, lh .95. Section headings in two lines with the second filled by the accent gradient (background-clip text). Small uppercase pills for labels.
Layout: container 1200px; sections 96-128px. Hero full height with a huge soft accent glow (a 600px blurred circle at 20%) that slowly pulses, the headline on the left, a 4:5 visual panel on the right with a gradient glow behind it, and a line like "Based in X • Available worldwide" at the bottom. About as a 12-column bento (a 7-wide and a 5-wide card). Work as very rounded cards with a gradient wash and a ghost initial. A full-width gradient card with a glass box holding "Current focus".
Surfaces: generous rounding (24-32px cards, pill buttons and chips), glass chips with a pulsing green "available" dot, buttons with a coloured shadow matching the accent (0 12px 30px -10px accent at 60%).
Motion: playful but quick: Reveal rising 30px, Stagger 80ms, WordCycle for roles, cards lifting 8px on hover, a bobbing scroll hint.
Avoid: dark sections everywhere, serif fonts, grey corporate tones, tiny type.`,
    },
    {
        id: 'mono-app',
        name: 'Monochrome app',
        fits: 'web apps that should feel like a phone app: trackers, dashboards, booking, fitness, finance, habits, notes, tools',
        tags: ['tracker', 'dashboard', 'booking', 'reservation', 'fitness', 'workout', 'habit', 'budget', 'expense', 'finance app', 'notes', 'todo', 'to-do', 'planner', 'timer', 'parking', 'calendar', 'inventory', 'crm', 'mobile', 'phone app'],
        theme: 'dark',
        spec: `Fonts: Switzer 400-900 from Fontshare (<link href="https://api.fontshare.com/v2/css?f[]=switzer@400,500,600,700,800,900&display=swap" rel="stylesheet">), fallback system-ui. tabular-nums on every number.
Palette: OLED monochrome. bg #000, surface #0D0D0D (cards, inputs, sheets), surface-2 #111 (pills, chips), track #1A1A1A, borders #1C1C1C / #222 / #2A2A2A, text tiers #333 (eyebrows), #555 (secondary), #888, #FFF. No hues except one live green dot #4ADE80. The only emphasis is inversion: the one thing that matters in a region is solid white with black text (the active item, the primary button, the selected tile, the best option). A light theme swaps the tokens and the inversion becomes solid black.
Type: a tiny dim eyebrow (10px, 800, ls 2px, uppercase, #333) over a huge tight title (30px, 900, ls -.5px). Hero numbers 52-56px/900, ls -2px. Card titles 15-17px/800. Body 13-15px. Buttons 15px/900.
Layout: a phone column (max-width 430px, centred on desktop, 100dvh) with 20px gutters, content starting 56px from the top and padded 120px at the bottom to clear a floating tab bar. No top header bar: each screen draws its own large title, with a 42px round icon button or a status chip on the right. Blocks 16-20px apart.
Navigation: a floating blurred bottom tab bar (rgba(10,10,10,.82), backdrop blur, top radius 20) with 3-5 tabs; the active tab is a white pill whose label grows out of it and whose icon pops (scale 1.12, then back). Choices open in a bottom sheet (top radius 28, a 36x4 handle, option rows with chevrons, a text Cancel). The primary action pins just above the tab bar.
Surfaces: everything is a card with a 1px border and almost no shadow. Radii grow with size: badge 6, chip 10, tile 14, input and button 16, stat pill 18, card 22, hero card 26, sheet 28. Inputs: #0D0D0D, radius 16, a leading icon, border and icon turning white on focus, 16px text (so iOS does not zoom).
States: a dashed-border empty card that is also the call to action, a spinner inside the button while saving, an inline error line, bars that fill from 0 over 900ms, live LIVE/AWAY tags, grouped list cards with hairlines between rows and switches (on = white track, black thumb).
Motion: each screen's blocks fade and rise 14px, 60-80ms apart (Stagger); presses squash to .96 (tiles .88); nothing blocks input.
Web details: viewport-fit=cover, env(safe-area-inset-*) padding, overscroll-behavior contain, hidden scrollbars, -webkit-tap-highlight-color transparent, 44px touch targets. Data in localStorage.
Avoid: colour for decoration, a desktop-style top nav, hover-only controls, shadows, tables at phone width.`,
    },
    {
        id: 'playable-paper',
        name: 'Playable paper',
        fits: 'developer and engineer portfolios, computer-science students and graduates, résumé and internship sites, indie makers and side-project hubs, hackathon and project showcases, small developer studios',
        tags: ['developer portfolio', 'software engineer', 'engineer portfolio', 'programmer', 'coder', 'computer science', 'cs student', 'student portfolio', 'graduate', 'internship', 'resume', 'résumé', 'side project', 'indie hacker', 'hackathon', 'interactive portfolio', 'playful portfolio', 'personal portfolio'],
        theme: 'light',
        spec: `Fonts: Manrope 500-800 display; DM Sans 400-700 body; Space Mono 400/700 for labels, dates and the terminal; two guests, one section each: Anton (one condensed caps title), EB Garamond 400 + italic (stories, big numerals). One Google Fonts <link>.
Palette: paper #FCFDFB/#F8F9F5, olive ink #20231E, muted #6B7067, hairline #DDE0D7, soft panel #F0F2EC. One acid accent #C5F564 (or the brief's) only as fill (selection, hovers, active nav, contact block); dark twin #6E9535 for the full stop ending headlines. Project wells in pastels #D3EAA8 #DDD7F1 #F0D6BD #CCDDEA #ECE3CD.
Type: hero = the name or brand in two lines, Manrope 800, ls -.02em, lh 1.05; line one clamp(72px,10.7vw,155px) ink, line two clamp(65px,9.8vw,142px) grey #7E8279, ending in a full stop. H2 Manrope 650 44px, ls -2px, lh 1.2, two short sentences. Labels mono 11-12px, ls .08em, caps, "01 / ABOUT" (number #8A9081); counts zero-padded. Body 16px, lh 1.8, muted, max 520px.
Layout: 1320px max; sections 105px padding, split by 1px hairlines. Hero 100svh: toolbar (greeting, toggles, live clock 28px tabular), centred name, one 15px line, foot row on a hairline (status dot, scroll cue, CV link). Section heads: h2 left, mono note right. About 1fr 1fr gap 100px with a playable terminal. Work 3 columns gap 28px under filter pills. Contact: accent block (radius 8), two-word link clamp(60px,9.1vw,130px) ls -.065em, 110px ink arrow circle turning 45deg on hover.
Surfaces: small radii on the grid (tags 4, buttons 5, wells 7, terminal 11); big only on objects (timeline 22, keyboard 28, reel cards 44). Olive shadows 0 18px 40px #20231E0F.
Texture: none on the paper; tactility comes from objects (5px keycap lips, a canvas dot-matrix, dashed SVG routes, mocks tilted -5 to 4deg).
Motion: ease cubic-bezier(.2,.8,.2,1). Hero letters enter 55ms apart (35px, 7deg, .8s); a hovered letter lifts 12px, tilts 6deg, recolours, pops a glyph. Behind it the work list flows along a curved path, 17px muted at 60% (Marquee if no path). Reveal on cards (26px, .7s), Stagger on the work grid, WordCycle for the greeting, CountUp on serif stats, Pinned for a rolling card reel, PillNav as a dark bottom dock with a k-cta talk button, k-cue by the scroll cue. Sound optional, off by default.
Imagery: no photos needed: each project well holds a hand-built HTML mini mock (245px card, real labels, 6-8px UI text) marked as a concept; reel panels: radial #4A3C63 to #171419 with serif stats.
Avoid: pill badges, stat-card rows, gradient text or buttons, glows, a second bright accent, stock photos, sound on load.`,
    },
    {
        id: 'console-dark',
        name: 'Acid console, dark',
        fits: 'software developers, engineers, data and ML people, computer science students, game and other technical freelancers',
        tags: ['developer', 'software engineer', 'engineer', 'programmer', 'coder', 'full stack', 'full-stack', 'frontend', 'backend', 'devops', 'data scientist', 'machine learning', 'game developer', 'computer science', 'github', 'hacker', 'terminal', 'techy', 'neon'],
        theme: 'dark',
        spec: `Fonts: Chivo 300-900 with true italics for display and body (body 300); Chivo Mono 400-500 for indices and meta. One Google Fonts <link>.
Palette: page #0C0C0E; text #F2F2F0 at 30, 50, 70 and 100%; hairlines 8%, fills 2-5%. One acid accent (default lime #C8FF57, or the brief's) for the role bar, the open toggle, tech lines and the contact arrow. Contact and footer invert.
Type: name clamp(4rem,9vw,10rem), 900, uppercase, lh .82, ls -.05em; first name solid, surname outlined (-webkit-text-stroke 1.5px, transparent fill). Role 20-24px 300 italic at 70% after a 48x2px accent bar. Titles 900 italic uppercase clamp(1.5rem,3vw,2.25rem). Labels 10px 900 uppercase ls .2-.35em. Body 16-18px lh 1.65 at 50-60%.
Layout: container 1400px, page padding 32-56px, sections 96px under a hairline. Hero 7/5: copy, then a 360x480px portrait or monogram panel, radius 40px. Section heads: a pill chip (border 8%, fill 5%, "02 / Skills" 10px 900 ls .2em at 33%) and a 1px line to the edge, 64px above content. About: an 80px rail of numbered section links, a statement, a 3-column facts grid (label 10px at 30%, value 20px). Skills: three columns of hairline rows. Experience: an accordion; rows padded 32px 0 (mono index, company, role, years) end in a 32px circle whose + turns 45deg and fills accent when open. Work: two columns, gap 48px, 16:10 tiles radius 16px.
Surfaces: pills for buttons and chips (11px 700 uppercase ls .2em, padding 16px 32px); the primary, in the text colour, reveals linear-gradient(135deg, accent, text) on hover; the secondary is outlined at 15%. The portrait has two frames turning opposite ways (inset -24px dashed 6%, 30s; inset -48px accent 8%, 20s), an accent block offset 16px behind, shadow 0 40px 100px -20px rgb(0 0 0/.6).
Texture: k-grain .035 on the hero; a 600px accent glow (blur 80px) top-right.
Motion: Stagger 120ms after 250ms, rise 40px over 900ms; Lines for section heads; the giant initial sliding 120px in over 2.5s; the header frosting after 40px (bg 91%) and hiding on scroll down; a k-cue.
Imagery: no photos: the portrait panel is the initials in 900 italic on #141416 inside the frames; tiles carry the project's first letter at 8rem italic, 10%; behind the hero the first initial at 52vw, 3%. Few facts: name, initial, chip heads and the inverted contact (headline 10vw 900 italic lh .85; email 48px 900 by an 80px accent circle) fill the page; link real profiles instead of missing projects; drop empty sections.
Avoid: decorative app chrome, "Open to work" or skill levels nobody gave, Syne, orange, marquees, glass cards.`,
    },
    {
        id: 'index-light',
        name: 'Editorial index, light',
        fits: 'product and UX designers, consultants, strategists, writers, researchers, product managers and senior professionals who want a calm, premium CV-like site',
        tags: ['product designer', 'ux', 'ui designer', 'interaction designer', 'designer', 'consultant', 'strategist', 'product manager', 'writer', 'copywriter', 'editor', 'journalist', 'researcher', 'marketer', 'coach', 'elegant', 'refined', 'clean', 'professional', 'cv'],
        theme: 'light',
        spec: `Fonts: Hanken Grotesk 300-900 for everything (hero 500, titles 900, body 300); DM Mono 400-500 for roles, bracket links and meta. One Google Fonts <link>.
Palette: white #FFFFFF page; ink #111827 for text and the closing sheet; one warm accent (default amber #D97706, or the brief's) only for second lines of titles, arrows and link icons. Greys are ink alpha: lines 6-12%, labels 30-40%, captions 50-60%.
Type: hero h1 clamp(3.75rem,9vw,8rem), 500, lh .9, ls -.05em, in two voices: "I am" at 100%, the first name at 30%. Section titles clamp(2.25rem,5vw,3.75rem) 900 uppercase lh 1 ls -.05em, line two in accent. Labels 12px 900 uppercase ls .4em at 30%: "(02) / Biography". Lead clamp(1.5rem,3vw,2.25rem) 700 lh 1.25; body 18px 300 lh 1.65 at 60%.
Layout: container 1280px, side padding 24-48px, sections 128px under a hairline. After the hero each section is 12 columns: 4 sticky (top 128px) for label and title, 8 for content, gaps 64-96px. Hero: two columns (gap 64px): a meta line (role • city, 10px 700), the headline, a 28rem caption at 50%, two pills (18px 500, 16px 28px; ink and outline); right, a 3:4 panel max 400px, radius 32px, drifting 100px with scroll. Work: two columns, gaps 48px across and 128px down, 16:10 panels radius 32px, the real project count beside the title.
Surfaces: hairlines, not cards. Skills as huge inline words (clamp(1.5rem,4vw,3rem) 900 uppercase, gaps 48/32px) that shift 16px right on hover as an accent arrow turns from -90deg to 0. History rows (48px 0): company 24px 700 uppercase over the role in mono 14px; at right a 2px ink date pill and a 24rem line. Bracket links "[ Live site ]" 12px 900 with an accent icon.
Texture: none on white; an 800x500px accent glow (blur 150px, opacity .2) atop the closing sheet.
Motion: calm. Reveal (rise 30px, 700ms), Stagger 100ms for work, Lines for sticky titles, the header hiding after 150px of downward scroll. The contact is an ink sheet, top radius 48px, pulled 40px over the section above (shadow 0 -20px 50px rgb(0 0 0/.15)): headline clamp(3rem,10vw,8rem) 900 uppercase lh .85, a paper pill (24px 48px) for the email.
Imagery: no photos: the 3:4 panel is ink 5% with the initials at 40% of its height in 900 and the name in mono at its foot; work panels are covers of the title (900, two lines) and a big accent numeral. Few facts: the hero needs only the name; sticky titles and the sheet carry the page; skills only as given; empty sections are left out, never padded.
Avoid: stat cards, availability nobody stated, invented years, rounded cards, gradients, a second accent, a centred hero.`,
    },
    {
        id: 'kinetic-poster',
        name: 'Kinetic poster',
        fits: 'graphic designers, art and creative directors, motion designers, filmmakers, photographers, fashion, music and performing artists who want a loud typographic statement',
        tags: ['graphic designer', 'art director', 'creative director', 'motion designer', 'animator', 'illustrator', 'typographer', 'filmmaker', 'film director', 'video editor', 'fashion', 'stylist', 'actor', 'dancer', 'poster', 'bold', 'brutalist', 'statement'],
        theme: 'either',
        spec: `Fonts: Archivo (variable wdth 62-125, wght 400-900) for display and body; JetBrains Mono 400-500 for "//" labels, tags and meta. Display 900; a name over 9 letters at font-stretch 87.5%. One Google Fonts <link>.
Palette: paper #FFFFFF, ink #0A0A0A and one electric accent (default cobalt #2563EB, or the brief's) for roles, the ring and the square. The contact inverts; a dark theme swaps paper and ink. Rules are ink 2px; soft lines ink 12-25%.
Type: hero name 10vw (15vw on phones), lh .85, ls -.05em, uppercase: first name solid, surname outlined (-webkit-text-stroke 2px, transparent fill). Section heads clamp(3.75rem,8vw,6rem) 900 uppercase lh 1; the work head 10vw lh .8; the contact headline 12vw lh .85, last line outlined 1px. Labels mono 10-12px ls .3em at 40-60%: "// Career history". Body 16-18px 500 lh 1.6.
Layout: full bleed, content 90-95% wide. Hero 12 columns: text 7, a 4:5 visual 5 (75vh on desktop, radius 16px) with a 128px accent ring (2px, 20%, slow spin) off its lower-left and an 80px accent square (20%) off its upper-right. Behind it the first name runs as a band, 240px (phones) to 400px tall, 900 uppercase at 10%. Scroll cue: a 2x80px track with a moving segment. Sections open under a 2px ink rule. Skills in three columns with a 2px left rule. History rows between 2px rules (48px 0): company clamp(2.25rem,6vw,3.75rem) 900 uppercase, role mono 18px accent, years at right, description always shown. Work: 21:8 panels (16:8 on phones) 128px apart, each over a 12-column caption: "Project 01" mono (2), the story (6), links with ↗ (4).
Surfaces: square or 4px corners; pills only for outlined social links (16px 32px, 10px 900). No shadow but the hero visual's.
Texture: none; the band is the texture.
Motion: loud, brief. Marquee for the band (reverse, 30s, no item dots); the role word by word (Stagger 100ms, rise 20px, 500ms); text drifting 200px down and the visual 100px up across the hero (useScrollProgress); the visual 1.2 to 1 over 1s on load; history rows sliding 8px on hover; panel titles in mix-blend-mode difference; Lines for heads.
Imagery: no photos: the hero visual is an ink panel with outlined initials 60% tall; work panels are linear-gradient(135deg,#1F2937,#000) with the title 10vw at 5%, then full size in difference blend. Few facts: name, band, outlined surname and the inverted contact fill two screens alone; skills alternate solid and outlined words; show local time only for a known city; drop empty sections.
Avoid: soft gradients, glows, rounded cards, unasked "Available" pills, text hidden until hover, a second accent.`,
    },
    {
        id: 'swiss-split',
        name: 'Swiss split',
        fits: 'architects, industrial and interior designers, researchers, academics, analysts, engineers outside software, graduates and students who want a structured, grid-led CV',
        tags: ['swiss', 'swiss style', 'minimal', 'minimalist', 'monochrome', 'typographic', 'structured', 'architect', 'architecture', 'industrial designer', 'academic', 'researcher', 'phd', 'professor', 'scientist', 'analyst', 'economist', 'graduate', 'internship', 'self-taught'],
        theme: 'light',
        spec: `Fonts: Schibsted Grotesk 400-900 for everything (titles 900, lead 700, body 400); IBM Plex Mono 400-500 for roles, indices and links. One Google Fonts <link>.
Palette: white #FFFFFF, ink #111827, one signal accent (default red #E5322D, or the brief's) only on second lines of titles, category labels, tech lines and the full stop after the name. Rules are ink 8% between columns and 12% between rows; boxes and pills are solid ink.
Type: sticky titles clamp(3.75rem,8vw,6rem), 900, uppercase, lh .8, ls -.05em, in two lines, the second in accent: "Self / Taught.". Labels 12px 900 uppercase ls .4em at 30%: "01 / Profile". Lead clamp(1.5rem,3vw,2.25rem) 700 lh 1.2. Body 18px lh 1.65 at 70%.
Layout: each section is full height and split by a 1px vertical rule: 5/7 for hero and about, 1/1 for experience, work and contact. The left column (padding 32-80px) holds the sticky label and title. On phones the rule becomes a bottom border and nothing sticks. Hero: the name in two lines (first ink, last accent) left; the role as a lead line, one paragraph and two bracket links right. About: the narrative, then two columns of info blocks (gap 48px), each under a hairline: 12px label, 20px 700 uppercase value. Experience rows (32-48px, rule 12%): company 24px 700 uppercase, role mono 14px at 60%, a 2px ink date pill (12px 900, 4px 16px). Work: boxes with a 2px ink border, padding 32-48px, 64px apart, each with a 40px ink square hanging 16px off its top-left corner holding "01" (12px 900).
Surfaces: square category chips (2px border, 8px 16px, 12px 700 uppercase); pills only for dates and skill chips (2px, 12px 24px), filling with ink on hover. Bracket links "[ Live site ]  [ Source ]" 14px 900. No shadows, no radius on panels.
Texture: none; the grid is the decoration.
Motion: quiet. Reveal (rise 28px, 700ms) per block, Stagger for rows, Lines for titles; the header frosting after 50px (bg 80%, blur 12px) and hiding on scroll down; the phone menu dropping from the top over 500ms on cubic-bezier(.76,0,.24,1), links 100ms apart.
Imagery: no photos: a square ink panel on the hero's right with the initials at half its height in 900, or simply more white; boxes need no images. Few facts: a giant sticky title beside one real paragraph reads as complete; give each real fact its own info block; skip empty sections; the footer splits 5/7: name, year and "Back to top" left, the name 3.75rem outlined at 20% right.
Avoid: floating portraits with typing badges, "Available for projects" chips, glows, gradients, rounded cards, centred layouts, invented numbers.`,
    },
];

export function directionById(id: string): Direction | undefined {
    return DIRECTIONS.find((d) => d.id === id);
}
