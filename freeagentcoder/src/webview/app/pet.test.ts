import { describe, expect, it } from 'vitest';
import { PET_ART } from './pet';

describe('Bit, the pixel pet', () => {
    it('every picture is 14 pixels wide, in the four colours only', () => {
        for (const [name, rows] of Object.entries(PET_ART)) {
            for (const row of rows) {
                expect(row, name).toHaveLength(14);
                expect(row, name).toMatch(/^[.cskd]+$/);
            }
        }
    });

    it('its eyes sit on the cream face', () => {
        PET_ART.eyes.forEach((row, y) =>
            [...row].forEach((ch, x) => {
                if (ch === 'd') {
                    expect(PET_ART.body[y]?.[x]).toBe('k');
                }
            }),
        );
    });

    it('the umbrella is the same both sides', () => {
        for (const row of PET_ART.umbrella) {
            expect(row).toBe([...row].reverse().join(''));
        }
    });
});
