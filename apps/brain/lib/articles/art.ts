/**
 * The pictures inside the guides, as plain data. They are drawn on the page by components/guide/Art.tsx in real text, so
 * they can be read on a phone, by a screen reader and by a search engine. (The owner, 25 Dec 2026: "make sure those guides
 * are pictorial and clear enough and helpful".)
 */

/** One small screen inside a step. */
export type Screen =
    | { type: 'terminal'; lines: string[] }
    | { type: 'button'; label: string; beside?: string[] }
    | { type: 'field'; label: string; value: string }
    | { type: 'menu'; items: string[]; pick: number }
    | { type: 'browser'; url: string; text: string }
    | { type: 'files'; names: string[]; pick?: number }
    | { type: 'chat'; you: string; it?: string }
    | { type: 'done'; text: string };

export type Art =
    /** An error message, with what each part of it means beside it. */
    | { kind: 'message'; from: string; lines: { text: string; note?: string }[] }
    /** What to press, one small screen after another. */
    | { kind: 'steps'; steps: { screen: Screen; title: string; text?: string }[] }
    /** Amounts beside each other. `share` is the length of the bar, 0 to 100. */
    | { kind: 'bars'; title: string; bars: { name: string; share: number; value: string }[] }
    /** When something starts again. `hour` is where the hand points, in 24 hours UTC. */
    | { kind: 'clock'; title: string; hour: number; places: [place: string, time: string][] }
    /** Which way is yours. */
    | { kind: 'choose'; ask: string; ways: { when: string; go: string }[] }
    /** One thing after another, and what takes over. */
    | { kind: 'chain'; nodes: { name: string; state: 'ok' | 'busy' | 'off'; note: string }[] }
    /** Two or three things side by side. */
    | { kind: 'sides'; sides: { title: string; tone: 'good' | 'bad' | 'plain'; items: string[] }[] };

/**
 * How much of the row a bar takes. The amount stands beside it, so the longest one stops at two thirds, and every other
 * keeps its proportion to it. (A limit in the stylesheet drew 72, 77 and 97 as one length, 25 Dec 2026.)
 */
export const barWidth = (share: number) => Math.round(Math.min(Math.max(share, 2), 100) * 6.8) / 10;

/** The poster at the top of a guide: a scene, one or two big words, and a line. */
export interface Cover {
    scene: SceneName;
    big: string;
    small: string;
    field: Field;
}

export type Field = 'orange' | 'peach' | 'yellow' | 'mint' | 'teal' | 'ink' | 'paper' | 'rose';

export type SceneName =
    | 'gate'
    | 'clock'
    | 'key'
    | 'keys'
    | 'window'
    | 'chat'
    | 'terminal'
    | 'undo'
    | 'box'
    | 'shield'
    | 'leak'
    | 'page'
    | 'code'
    | 'plug'
    | 'laptop'
    | 'swap'
    | 'map'
    | 'gauge';

/** Every word in a picture, for the tests and for the plain text version. */
export function wordsOf(art: Art): string[] {
    switch (art.kind) {
        case 'message':
            return [art.from, ...art.lines.flatMap((line) => [line.text, line.note ?? ''])];
        case 'steps':
            return art.steps.flatMap((step) => [step.title, step.text ?? '']);
        case 'bars':
            return [art.title, ...art.bars.flatMap((bar) => [bar.name, bar.value])];
        case 'clock':
            return [art.title, ...art.places.flat()];
        case 'choose':
            return [art.ask, ...art.ways.flatMap((way) => [way.when, way.go])];
        case 'chain':
            return art.nodes.flatMap((node) => [node.name, node.note]);
        case 'sides':
            return art.sides.flatMap((side) => [side.title, ...side.items]);
    }
}
