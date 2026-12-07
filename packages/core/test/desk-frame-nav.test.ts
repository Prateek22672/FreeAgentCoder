import { describe, expect, it } from 'vitest';
import { deskLayoutTsx, DESK_LAYOUT_TSX, type DeskNav } from '../src/design/deskFrame';
import { syntaxError } from '../src/util/syntax';

const NAVS: DeskNav[] = ['sidebar', 'top', 'pill'];

describe("the desk frame follows the family's navigation (the owner, 28 Nov)", () => {
  it('writes a frame that parses for every navigation', () => {
    for (const nav of NAVS) {
      expect(syntaxError('src/components/Layout.tsx', deskLayoutTsx(nav)), nav).toBeUndefined();
    }
  });

  it('never lays the accent across a bar: it sits only on the mark and the current item', () => {
    for (const nav of NAVS) {
      const frame = deskLayoutTsx(nav);
      // A header (the top bar) never takes the accent as its background - that read as a ten-year-old government site.
      expect(/<header[^>]*\bbg-accent\b/.test(frame), nav).toBe(false);
      // Its bars are light and translucent with a hairline under them.
      expect(frame, nav).toMatch(/<header[^>]*border-b border-line bg-surface\/90 backdrop-blur/);
      // No gradient anywhere (the owner's solid-colours rule).
      expect(/gradient/i.test(frame), nav).toBe(false);
    }
  });

  it('puts the name at the top of a full-height side panel, with no top bar on a computer', () => {
    const frame = deskLayoutTsx('sidebar');
    expect(frame).toContain('sticky top-0 flex h-svh');
    // The only top bar is the phone's.
    expect(frame).toMatch(/<header className="[^"]*md:hidden/);
    expect(frame.indexOf('{brand}')).toBeGreaterThan(-1);
    expect(frame).toContain('Workspace');
  });

  it('gives the top and pill families the parts in the bar, the pill one in a rounded group with the current item filled', () => {
    const top = deskLayoutTsx('top');
    const pill = deskLayoutTsx('pill');
    for (const frame of [top, pill]) {
      expect(frame).toContain('aria-label="Sections"');
      expect(frame).not.toContain('<aside');
    }
    expect(pill).toContain('rounded-full border border-line bg-surface-2 p-1');
    expect(pill).toContain("bg-accent font-semibold text-on-accent shadow-card");
    expect(top).toContain('bg-accent-soft font-semibold text-accent-text');
  });

  it('keeps a tab bar along the bottom on a phone in every frame', () => {
    for (const nav of NAVS) {
      expect(deskLayoutTsx(nav), nav).toMatch(/fixed inset-x-0 bottom-0[^"]*md:hidden/);
    }
  });

  it('keeps DESK_LAYOUT_TSX as the sidebar frame', () => {
    expect(DESK_LAYOUT_TSX).toBe(deskLayoutTsx('sidebar'));
  });
});
