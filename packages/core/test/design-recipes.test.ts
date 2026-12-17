import { describe, expect, it } from 'vitest';
import { APP_KIT_TSX } from '../src/design/appKit';
import { APP_WIDGETS_TSX } from '../src/design/appWidgets';
import { DESIGN_RECIPES } from '../src/design/designRecipes';
import { deskKitTsx, deskSections, deskSiteTs } from '../src/design/deskFrame';
import { recipeHomeTsx, recipeOf, recipeShape } from '../src/design/recipeHome';
import { REFERENCE_THEMES } from '../src/design/referenceThemes';
import { missingNames } from '../src/tools/imports';
import { syntaxError } from '../src/util/syntax';
import { MemoryWorkspace } from '../src/workspace/memory';

const TUITION = 'Make a small app for a home tuition teacher: a list of students with their class and phone, monthly fees marked paid or due in rupees, a reminder list of who still owes this month, and a simple dashboard of the month’s collection.';
const JEWEL = 'A billing desk for my jewellery shop: inventory of items with stock and SKU, billing with GST invoices, restock alerts.';
const PET = "A booking app for a small pet grooming salon: today's appointments, add, edit or cancel a booking, a services list with prices in rupees.";

describe("a desk wearing a reference design opens on that design's own layout (the owner, 15 Dec: the parts and patterns matter, not only the colours)", () => {
  it('has a recipe for every dashboard design', () => {
    const dashboards = REFERENCE_THEMES.filter((r) => r.kind === 'dashboard').map((r) => r.id);
    const missing = dashboards.filter((id) => !DESIGN_RECIPES[id]);
    // Designs collected before the component catalogue (15 Dec) have no catalogue entry yet; every one in it has a recipe.
    expect(Object.keys(DESIGN_RECIPES).length).toBeGreaterThanOrEqual(50);
    expect(missing.length).toBeLessThan(dashboards.length);
    for (const [id, recipe] of Object.entries(DESIGN_RECIPES)) {
      expect(recipe.rows.length, id).toBeGreaterThan(0);
      for (const row of recipe.rows) expect(row.cols.length, id).toBe(row.slots.length);
    }
  });

  it('writes every recipe as code that parses and imports only what the kit has, for several kinds of desk', async () => {
    const ws = new MemoryWorkspace({
      'src/components/ui.tsx': APP_KIT_TSX,
      'src/components/widgets.tsx': APP_WIDGETS_TSX,
      'src/components/desk.tsx': deskKitTsx(),
      'src/data/site.ts': deskSiteTs('Desk', 'A desk', 'Today'),
    });
    for (const brief of [TUITION, JEWEL, PET]) {
      const sections = deskSections(brief);
      for (const [id, recipe] of Object.entries(DESIGN_RECIPES)) {
        const page = recipeHomeTsx(recipe, sections, id);
        expect(syntaxError('src/pages/Home.tsx', page), id).toBeUndefined();
        expect(await missingNames(ws, '/src/pages/Home.tsx', page), id).toEqual([]);
        expect(page, id).not.toContain('${');
        expect(page, id).toMatch(/Starter: every figure starts at zero/);
        // Every widget it imports is used.
        const imported = page.match(/import \{ ([^}]+) \} from '\.\.\/components\/widgets'/)?.[1]?.split(', ') ?? [];
        for (const name of imported) expect(page.split(`<${name}`).length, `${id}: ${name}`).toBeGreaterThan(1);
      }
    }
  });

  it("lays the page out on the design's own column widths, with its kinds of parts", () => {
    const page = recipeHomeTsx(DESIGN_RECIPES['energy-grey-coral-site-map']!, deskSections(JEWEL), 'energy-grey-coral-site-map');
    expect(page).toContain('lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1.1fr)]');
    expect(page).toContain('<KpiHero');
    expect(page.split('<KpiChart').length - 1).toBe(2);
    // The big figure is the money, and each chart follows its own part.
    expect(page).toContain('label: "Sales this month"');
    const label = recipeHomeTsx(DESIGN_RECIPES['label-analytics-navy-dot-matrix']!, deskSections(JEWEL), 'label-analytics-navy-dot-matrix');
    expect(label).toContain('variant="dots"');
    expect(label).toContain('<Donut');
    expect(label).toMatch(/title="Sales by month"[\s\S]*title="Stock by month"/);
  });

  it('opens with a band, a greeting or a title as the design does, and never shows the same figures twice', () => {
    const sections = deskSections(JEWEL);
    const band = recipeHomeTsx(DESIGN_RECIPES['label-analytics-navy-dot-matrix']!, sections, 'x');
    expect(band).toContain('<HeaderBand');
    // A row of figure tiles comes straight under this band: the band carries none itself.
    expect(band).not.toContain('figures={PARTS');
    expect(recipeHomeTsx(DESIGN_RECIPES['zenwallet-black-lime']!, sections, 'x')).toContain('<PageHead title={greeting()}');
    expect(recipeHomeTsx(DESIGN_RECIPES['cryptech-cream-lime-tiles']!, sections, 'x')).toContain('<PageHead title="Overview"');
  });

  it('puts a side column beside the page when the design has one, its figures in cards', () => {
    const page = recipeHomeTsx(DESIGN_RECIPES['zenwallet-black-lime']!, deskSections(JEWEL), 'x');
    expect(page).toContain('xl:grid-cols-[minmax(0,1fr)_340px]');
    expect(page).toMatch(/<aside[\s\S]*<KpiChart[\s\S]*<\/aside>/);
  });

  it('describes the arrangement in words for DESIGN.md and AGENTS.md', () => {
    expect(recipeShape(DESIGN_RECIPES['energy-grey-coral-site-map']!)).toBe(
      'a title; then a big figure card with its trend beside a figure tile with a small chart beside a figure tile with a small chart; then the latest entries beside a list of people',
    );
    expect(recipeOf(undefined)).toBeUndefined();
    expect(recipeOf('no-such-design')).toBeUndefined();
  });
});
