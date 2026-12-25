import type { Cover } from './art';

/** How wide a letter is beside its height, in this font at this weight and spacing. */
const LETTER = 0.545;
const ROOM = { wide: 760, high: 630 };

/** The lines a text takes at a size, broken at spaces the way the browser breaks it. */
function linesAt(text: string, size: number): number {
    let lines = 1;
    let used = 0;
    for (const word of text.split(' ')) {
        const wide = word.length * size * LETTER;
        if (used && used + size * 0.24 + wide > ROOM.wide) {
            lines++;
            used = wide;
        } else {
            used += (used ? size * 0.24 : 0) + wide;
        }
    }
    return lines;
}

/** The largest size at which the big words fit beside the drawing and under the mark. */
export function sizeOf(cover: Cover): number {
    const longest = Math.max(...cover.big.split(' ').map((word) => word.length));
    const small = linesAt(cover.small, 72) * 78 + 36;
    for (let size = 300; size > 100; size -= 4) {
        if (longest * size * LETTER <= ROOM.wide && linesAt(cover.big, size) * size * 0.9 + small <= ROOM.high) return size;
    }
    return 100;
}
