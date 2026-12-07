import { describe, expect, it } from 'vitest';
import { deskLayoutTsx, pickNav } from '../src/design/deskFrame';

describe('the desk frame per project (the owner, 28 Nov: "the dashboard could be more like a side bar as well")', () => {
  it('picks a frame that suits the family, the same for the same name, and not the last one given', () => {
    const names = ['Tuition Desk', 'Fee Book', 'Class Ledger', 'Bloom Yoga', 'Little Steps', 'Crumb Bakery'];
    const picks = new Set(names.map((name) => pickNav('warm-playful', 'pill', name)));
    expect([...picks].every((nav) => ['pill', 'sidebar'].includes(nav))).toBe(true);
    expect(picks.size).toBe(2);
    expect(pickNav('warm-playful', 'pill', 'Fee Book')).toBe(pickNav('warm-playful', 'pill', 'Fee Book'));
    const first = pickNav('desk', 'sidebar', 'Gold Desk');
    expect(pickNav('desk', 'sidebar', 'Gold Desk', [first])).not.toBe(first);
    // A family it does not know keeps its own.
    expect(pickNav('unknown', 'top', 'Anything')).toBe('top');
  });

  it('gives the side panel a button that opens and closes it, kept in the browser', () => {
    const layout = deskLayoutTsx('sidebar');
    expect(layout).toContain("import { useState } from 'react';");
    expect(layout).toContain("localStorage.getItem('desk.panel') === 'closed'");
    expect(layout).toContain("aria-label={closed ? 'Open the side panel' : 'Close the side panel'}");
    expect(layout).toContain("'md:grid-cols-[76px_minmax(0,1fr)]'");
    // The bars have no panel to close.
    expect(deskLayoutTsx('top')).not.toContain('desk.panel');
  });
});
