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
}

export const TEMPLATES: Template[] = [
    { id: 'slow-pour', name: 'Slow Pour', kind: 'Coffee shop page' },
    { id: 'big-idea', name: 'Big Idea', kind: 'Social media post' },
    { id: 'night-bus', name: 'Nightbus', kind: 'App landing page' },
    { id: 'supper-menu', name: 'Osteria', kind: 'Restaurant menu' },
    { id: 'daybook', name: 'Daybook', kind: 'Studio dashboard' },
    { id: 'garden-party', name: 'Garden Party', kind: 'Invitation' },
    { id: 'late-set', name: 'Late Set', kind: 'Event poster' },
    { id: 'folio', name: 'Folio', kind: 'Photo portfolio' },
    { id: 'one-page-cv', name: 'One-page CV', kind: 'Résumé' },
    { id: 'deep-hour', name: 'Deep Hour', kind: 'Focus timer' },
    { id: 'five-slides', name: 'Five Slides', kind: 'Presentation' },
    { id: 'small-steps', name: 'Small Steps', kind: 'Habit tracker' },
];

export const templateUrl = (id: string) => `/fyxable?design=${id}`;
