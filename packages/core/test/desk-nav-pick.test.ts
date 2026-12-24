import { describe, expect, it } from 'vitest';
import { deskLayoutTsx, pickNav } from '../src/design/deskFrame';

describe('where the menu of an app goes (the owner, 16 Dec: "prioritize a dashboard like left sidebar and labels")', () => {
  it('is the side panel, whatever the app is for', () => {
    for (const brief of ['A tuition desk for students and fees', 'A railway ticket booking desk', 'Our top menu items and their stock', 'A navbar with the shop name']) {
      expect(pickNav(brief), brief).toBe('sidebar');
    }
    expect(pickNav('Billing desk, no top bar please')).toBe('sidebar');
  });

  it('is what the person asked for when they say so', () => {
    expect(pickNav('A shop desk with a top navigation bar')).toBe('top');
    expect(pickNav('Put the tabs at the top')).toBe('top');
    expect(pickNav('no sidebar, a pill menu across the top')).toBe('pill');
    expect(pickNav('a slim icon rail on the left')).toBe('rail');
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
