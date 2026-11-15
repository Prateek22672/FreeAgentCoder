import { describe, expect, it } from 'vitest';
import { APP_FAMILIES, composeScheme, schemeNotes } from '../src/design/appFamilies';
import { DESIGN_REFERENCES, referenceFor } from '../src/design/references';

describe('the owner\u2019s reference dashboards in the design engine (15 Nov)', () => {
  it('gives every family at least one reference, and every reference a family that exists', () => {
    const ids = new Set(APP_FAMILIES.map((f) => f.id));
    for (const ref of DESIGN_REFERENCES) expect(ids.has(ref.family), ref.id).toBe(true);
    for (const family of APP_FAMILIES.filter((f) => f.id !== 'editorial-luxe')) {
      expect(DESIGN_REFERENCES.some((r) => r.family === family.id), family.id).toBe(true);
    }
  });

  it('writes the chosen reference into the design notes, the same one for the same project', () => {
    const desk = APP_FAMILIES.find((f) => f.id === 'desk')!;
    const scheme = composeScheme(desk, 'jewellery desk');
    const notes = schemeNotes(scheme, desk);
    expect(notes).toContain('Laid out after a reference the owner chose: 1 Dash Gram jewellery desk');
    expect(notes).toContain('never a gradient on a card, tile or chart');
    expect(notes).toContain('text-detail');
    expect(referenceFor('corporate', 'x')).toEqual(referenceFor('corporate', 'x'));
  });

  it('never asks for a gradient', () => {
    for (const ref of DESIGN_REFERENCES) {
      const text = [ref.layout, ...ref.parts].join(' ');
      expect(/(?<!no |never a |not a |free )gradient(?! on)/i.test(text.replace(/gradient-free/g, '')), ref.id).toBe(false);
    }
  });

  it('picks the reference the brief fits, not one a hash lands on', () => {
    // Every seed gives the same answer once the brief decides it.
    for (const seed of ['a', 'b', 'c', 'd']) {
      expect(referenceFor('airy', seed, 'A CRM for our sales team: contacts, deals and follow-ups')?.id).toBe('crm-frosted');
      expect(referenceFor('airy', seed, 'A meditation and journaling app for calm evenings')?.id).toBe('wellness-soft');
      expect(referenceFor('corporate', seed, 'Clinic appointments and patient records')?.id).toBe('clinic-calm');
      expect(referenceFor('corporate', seed, 'Invoices, accounting and investments for a small firm')?.id).toBe('fintech-mono');
    }
  });
});
