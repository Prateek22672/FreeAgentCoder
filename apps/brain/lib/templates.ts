/**
 * The finished designs in public/templates: `<id>.html` is the page itself (one file, nothing to build) and `<id>.webp` its
 * picture, 720 by 960. In the order they stand on the ring of the home page, so that neighbours differ in colour.
 * test/templates.test.ts checks that each one is there.
 */
export interface Template {
    id: string;
    name: string;
    /** What it is, in a few words: "Coffee shop page". */
    kind: string;
    /** Why it works: the first line belongs to the spot marked data-n="1" in the page, and so on. */
    notes: string[];
}

export const TEMPLATES: Template[] = [
    {
        id: 'slow-pour',
        name: 'Slow Pour',
        kind: 'Coffee shop page',
        notes: [
            'The two words are the whole poster. Set this large, they need no picture to hold the page.',
            'One drawing in the page’s own colours does more than a stock photo of coffee.',
            'Three products, three fields of colour. You tell them apart before you read a word.',
        ],
    },
    {
        id: 'big-idea',
        name: 'Big Idea',
        kind: 'Social media post',
        notes: [
            'Three short words, stacked and heavy. It reads in the second someone scrolls past.',
            'One thing breaks the grid, so the eye goes there next.',
            'The tape turns the slogan around: first the point, then the permission.',
        ],
    },
    {
        id: 'night-bus',
        name: 'Nightbus',
        kind: 'App landing page',
        notes: [
            'The promise in five words, on the colour of the hour it is about.',
            'The road is the picture and the footer of this part, so the page never stops moving down.',
            'Three steps in three colours. Anyone can tell how it works without reading the small text.',
        ],
    },
    {
        id: 'supper-menu',
        name: 'Osteria',
        kind: 'Restaurant menu',
        notes: [
            'The name grows out of the plate, so the drawing and the title are one thing.',
            'Two columns and a lot of air: a menu is read at arm’s length.',
            'Dish on the left, price on the right, one thin line. No dots, no currency sign to count.',
        ],
    },
    {
        id: 'daybook',
        name: 'Daybook',
        kind: 'Studio dashboard',
        notes: [
            'The heading says what today is like. A greeting would have said nothing.',
            'Boxes of different sizes: the biggest one is what you came for.',
            'One bar is in colour, because only one day needs a look.',
        ],
    },
    {
        id: 'garden-party',
        name: 'Garden Party',
        kind: 'Invitation',
        notes: [
            'A soft serif and its italic: two voices from one family.',
            'The flowers are plain shapes, so they stay sharp on a phone and on paper.',
            'When, where and what to bring. An invitation has three questions to answer.',
        ],
    },
    {
        id: 'late-set',
        name: 'Late Set',
        kind: 'Event poster',
        notes: [
            'Circles and quarters, repeated. The pattern is what people remember of the night.',
            'The name in the heaviest letters on the page, under the pattern, not on it.',
            'The facts sit small in two corners, where people look for them last.',
        ],
    },
    {
        id: 'folio',
        name: 'Folio',
        kind: 'Photo portfolio',
        notes: [
            'The second line steps to the side, and the headline gets a rhythm.',
            'Pictures of different heights keep a grid from looking like a shop.',
            'The page ends with a question. That is easier to answer than a contact form.',
        ],
    },
    {
        id: 'one-page-cv',
        name: 'One-page CV',
        kind: 'Résumé',
        notes: [
            'The name is the logo. Everything else stays quiet.',
            'Work comes first and gets the most room. It is what people open a CV for.',
            'Dates in one column, so a reader can follow the years with one look.',
        ],
    },
    {
        id: 'deep-hour',
        name: 'Deep Hour',
        kind: 'Focus timer',
        notes: [
            'The circles breathe with the timer. You feel the time without reading it.',
            'The numbers are the page. There is nothing else to look at, which is the point.',
            'Three lengths to pick from. More would be one more thing to decide.',
        ],
    },
    {
        id: 'five-slides',
        name: 'Five Slides',
        kind: 'Presentation',
        notes: [
            'One sentence a slide, as large as it goes.',
            'The small bar shows how far along the talk is, so nobody has to ask.',
        ],
    },
    {
        id: 'small-steps',
        name: 'Small Steps',
        kind: 'Habit tracker',
        notes: [
            'A short name in heavy letters, and the week’s score right beside it.',
            'Seven round spots a row: you see the gap, and you want to fill it.',
            'Adding a habit takes one box and one button, at the end of the list, where you look for it.',
        ],
    },
];

export const templateUrl = (id: string) => `/fyxable?design=${id}`;

export const templateById = (id: string | null | undefined): Template | undefined => TEMPLATES.find((t) => t.id === id);
