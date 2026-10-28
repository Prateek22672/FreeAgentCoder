import { describe, expect, it } from 'vitest';
import { KIND_NAMES, landingHtml, LOOKS, planLanding } from '../src/design';

const look = Object.values(LOOKS)[0]!;

describe('the section plan of a designed page', () => {
  it('never says the same thing twice: no headline or feature appears in two sections', () => {
    for (const kind of Object.keys(KIND_NAMES)) {
      for (let n = 0; n < 60; n++) {
        const name = `Site ${n}`;
        const sections = planLanding(kind, `${name}|A ${kind} business.`);
        const html = landingHtml(kind, look, name, `A ${kind} business.`, sections);
        const headlines = [...html.matchAll(/<h2 class="h2"[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => m[1]!.replace(/<[^>]+>/g, ''));
        expect(headlines.filter((t, i) => headlines.indexOf(t) !== i), `${kind} ${sections.join(' ')}`).toEqual([]);
      }
    }
  });

  it('keeps a full page: a nav, a design per slot and a footer, when the first choice would repeat', () => {
    const counts = Object.keys(KIND_NAMES).map((kind) => planLanding(kind, 'Ledgerly|Invoices for small teams.').length);
    for (const count of counts) expect(count).toBeGreaterThanOrEqual(8);
    for (const kind of Object.keys(KIND_NAMES)) {
      for (let n = 0; n < 60; n++) {
        const sections = planLanding(kind, `Site ${n}|A ${kind} business.`);
        expect(sections[0], kind).toMatch(/^nav-/);
        expect(sections.at(-1), kind).toMatch(/^footer-/);
      }
    }
  });
});
