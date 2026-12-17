import { describe, expect, it } from 'vitest';
import { eyesToward, pokeMove } from './pet';

describe('Fyxie, the pet on a new chat', () => {
    it('a poke makes it squint; three quick ones make it dizzy, and the count starts again', () => {
        let pokes: number[] = [];
        const moves: string[] = [];
        for (const at of [0, 400, 800, 1_200]) {
            const next = pokeMove(pokes, at);
            pokes = next.pokes;
            moves.push(next.move);
        }
        expect(moves).toEqual(['poke', 'poke', 'dizzy', 'poke']);
    });

    it('pokes far apart never make it dizzy', () => {
        let pokes: number[] = [];
        const moves = [0, 3_000, 6_000].map((at) => {
            const next = pokeMove(pokes, at);
            pokes = next.pokes;
            return next.move;
        });
        expect(moves).toEqual(['poke', 'poke', 'poke']);
    });

    it('its eyes look toward the pointer and never leave its face', () => {
        expect(eyesToward(0, 0)).toEqual([0, 0]);
        const [x, y] = eyesToward(1_000, 0);
        expect(x).toBeCloseTo(0.05);
        expect(y).toBeCloseTo(0);
        const [nx, ny] = eyesToward(-3, 4);
        expect(nx).toBeLessThan(0);
        expect(ny).toBeGreaterThan(0);
        expect(Math.abs(nx)).toBeLessThan(0.05);
        for (const [dx, dy] of [[5_000, 5_000], [-9_999, 1], [0, -800]] as const) {
            const [ex, ey] = eyesToward(dx, dy);
            expect(Math.abs(ex)).toBeLessThanOrEqual(0.05);
            expect(Math.abs(ey)).toBeLessThanOrEqual(0.035);
        }
    });
});
