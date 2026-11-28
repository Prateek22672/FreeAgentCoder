import { describe, expect, it } from 'vitest';
import { FAMILY_PARTS, LOOK_CSS, PART_SETS, partsAttrs, partsKey, pickPartSet } from '../src/design/appLook';
import { APP_KIT_TSX } from '../src/design/appKit';

describe('a set of parts per project, not one per family (the owner, 28 Nov: "the components are the same every time")', () => {
  it('keeps each family to the parts that suit it, its usual one first', () => {
    for (const [family, options] of Object.entries(FAMILY_PARTS)) {
      const usual = PART_SETS[family]!;
      for (const key of Object.keys(options) as (keyof typeof options)[]) {
        expect(options[key][0], `${family} ${key}`).toBe(usual[key]);
        expect(options[key]).toContain(pickPartSet(family, 'Any name')[key]);
      }
    }
  });

  it('gives two projects of one family different sets, and the same name the same set', () => {
    const names = ['Paws & Bubbles', 'Tuition Desk', 'Bloom Yoga', 'Little Steps Daycare', 'Crumb Bakery', 'Fit Studio'];
    const keys = new Set(names.map((name) => partsKey(pickPartSet('warm-playful', name))));
    expect(keys.size).toBeGreaterThan(2);
    expect(partsKey(pickPartSet('warm-playful', 'Crumb Bakery'))).toBe(partsKey(pickPartSet('warm-playful', 'Crumb Bakery')));
    // Every part picked is one the family allows.
    for (const name of names) {
      const parts = pickPartSet('warm-playful', name);
      for (const key of Object.keys(parts) as (keyof typeof parts)[]) expect(FAMILY_PARTS['warm-playful']![key]).toContain(parts[key]);
    }
  });

  it('never gives one of the last two sets again', () => {
    const first = partsKey(pickPartSet('desk', 'Gold Desk'));
    const second = partsKey(pickPartSet('desk', 'Gold Desk', [first]));
    expect(second).not.toBe(first);
    const third = partsKey(pickPartSet('desk', 'Gold Desk', [second, first]));
    expect([first, second]).not.toContain(third);
  });

  it('switches every part on from <html>, and the kit carries the hooks the look styles', () => {
    const attrs = partsAttrs(PART_SETS.airy!);
    expect(attrs).toBe('data-tiles="figure" data-cards="lift" data-buttons="pill" data-tables="striped" data-badges="soft" data-fields="filled"');
    for (const rule of ['[data-badges="outline"] .kit-badge', '[data-badges="dot"] .kit-pill::before', '[data-fields="filled"] .kit-field', '[data-fields="line"] .kit-field']) expect(LOOK_CSS).toContain(rule);
    for (const hook of ["'kit-badge ", "'kit-pill ", "'kit-field "]) expect(APP_KIT_TSX).toContain(hook);
  });
});
