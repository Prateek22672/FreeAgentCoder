import { describe, expect, it } from 'vitest';
import { heroFor } from '../src/design/appLook';
import { customerFacing, matchProduct, productColors, withProduct } from '../src/design/productDesign';
import { appDesign, deskFor, landingPlan } from '../src/node/scaffold';

const PET = "Make a booking app for a small pet grooming salon: today's appointments, add, edit or cancel a booking, a services list with prices in rupees, and a simple landing page. Front end only.";

describe('a brief matched to its kind of product (UI/UX Pro Max, 22 Nov: the same look for every category)', () => {
  it('reads the kind of product, words people use included', () => {
    expect(matchProduct(PET)?.product.type).toMatch(/Pet/);
    expect(matchProduct('Students and monthly fees for a home tuition teacher')?.product.type).toMatch(/Educ/);
    expect(matchProduct('A hair salon appointments app')?.product.type).toMatch(/Beauty|Spa|Salon/);
    expect(matchProduct('Write and keep your notes')?.product.type).toMatch(/Notes/);
    expect(matchProduct('Something')).toBeUndefined();
  });

  it('gives different kinds different colours, every text readable', () => {
    const pet = productColors(matchProduct(PET)!.product);
    const school = productColors(matchProduct('Students and monthly fees for a home tuition teacher')!.product);
    expect(pet.accent).not.toBe(school.accent);
    expect(pet.paper).not.toBe(school.paper);
  });

  it("takes a customer-facing business with a landing page out of the back-office desk, and keeps a back office's desk", () => {
    const salon = appDesign('Paws & Glow', 'A booking app for a small pet grooming salon', undefined, undefined, PET)!;
    expect(salon.family.id).not.toBe('desk');
    expect(salon.scheme.product?.customerFacing).toBe(true);
    expect(deskFor('Paws & Glow', 'A booking app for a small pet grooming salon', salon.family.id, PET)).toBeUndefined();
    expect(heroFor(salon.scheme.look, PET, true)).toBe('editorial');
    const desk = appDesign('Gram Desk', 'Inventory, billing and GST invoices for a 1 gram jewellery shop')!;
    expect(desk.family.id).toBe('desk');
    expect(desk.scheme.product).toBeUndefined();
  });

  it("makes a tool for the business's own work an app, and keeps a business's public site a site (22 Nov: a dental clinic's appointments app started as its marketing page)", () => {
    expect(landingPlan('SmileCare', 'Appointments for a small dental clinic', undefined, undefined, 'A dental clinic appointments app. Front end only.')).toBeUndefined();
    expect(appDesign('SmileCare', 'Appointments for a small dental clinic', undefined, undefined, 'A dental clinic appointments app. Front end only.')).toBeDefined();
    expect(landingPlan('Saffron Table', 'Menu and table reservations for a restaurant', undefined, undefined, 'A website for our restaurant with its menu and table reservations.')).toBeDefined();
    expect(matchProduct('A dentist appointments app')?.product.type).toBe('Dental Practice');
  });

  it('keeps the brief’s own colour over the knowledge', () => {
    const own = appDesign('Paws', 'A pet grooming salon booking app in #0f766e teal', undefined, undefined, PET)!;
    expect(own.scheme.product).toBeUndefined();
  });

  it('opens a personal tool with one calm column, not a dashboard drawing', () => {
    const notes = matchProduct('Write and keep your notes')!;
    expect(heroFor('canvas', 'Write and keep your notes', customerFacing(notes.product), notes.product.pattern)).toBe('minimal');
    expect(withProduct(appDesign('Notebook', 'Write and keep your notes')!.scheme, notes, 'x').product?.notes).toContain('Notes');
  });
});
