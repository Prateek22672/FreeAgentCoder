/**
 * What a task shows while the model works something out: our mark, its two brackets easing apart and fitting back
 * together round the centre square, beside a word in a teammate's voice. One word for each wait, and a new one every
 * few seconds on a long wait, so a slow answer still reads as work going on. When a tool runs, the status says what it
 * does instead ("Running npm install"): that is worth more than any word.
 */

/** Ours, from the workshop: making things fit. None is Claude Code's. */
export const WORKING_WORDS = [
    'Sketching',
    'Tinkering',
    'Wiring it up',
    'Lining things up',
    'Squaring it away',
    'Untangling',
    'Joining the dots',
    'Measuring twice',
    'Sanding the edges',
    'Fitting the pieces',
    'Sorting it out',
    'Weighing it up',
    'Tightening the bolts',
    'Mapping it out',
    'Threading it through',
    'Piecing it together',
    'Checking the fit',
    'Laying it out',
] as const;

/** How often a long wait gets a new word. */
export const WORD_EVERY_MS = 6_000;

/**
 * The ways the mark moves, each from its own three pieces (styles.css: .working-mark[data-motion]): the brackets
 * easing apart and fitting back, the whole mark turning a quarter, the centre square hopping corner to corner, the
 * brackets sliding past each other, a slow breath, and the square circling inside. A new one comes with each word,
 * so a long wait does not loop one movement.
 */
export const MOTIONS = ['fit', 'turn', 'hop', 'slide', 'breathe', 'orbit'] as const;
export type Motion = (typeof MOTIONS)[number];

/** A movement for the next word, never the one just shown. */
export function nextMotion(previous?: string, random: () => number = Math.random): Motion {
    const choices = MOTIONS.filter((motion) => motion !== previous);
    return choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))]!;
}

/** A word for the next wait, never the one just shown. */
export function nextWord(previous?: string, random: () => number = Math.random): string {
    const choices = WORKING_WORDS.filter((word) => word !== previous);
    return choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))]!;
}

const SVG = 'http://www.w3.org/2000/svg';

/** The mark in its three parts, each moved on its own while the task works (styles.css: .working-mark). */
export function workingMark(): HTMLElement {
    const span = document.createElement('span');
    span.className = 'working-mark';
    span.dataset.motion = 'fit';
    span.setAttribute('aria-hidden', 'true');
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    for (const [part, d] of [
        ['top', 'M2 2h9v3H5v6H2z'],
        ['bottom', 'M14 14H5v-3h6V5h3z'],
        ['core', 'M7 7h2v2H7z'],
    ]) {
        const path = document.createElementNS(SVG, 'path');
        path.setAttribute('class', part!);
        path.setAttribute('d', d!);
        path.setAttribute('fill', 'currentColor');
        path.setAttribute('fill-rule', 'evenodd');
        svg.append(path);
    }
    span.append(svg);
    return span;
}
