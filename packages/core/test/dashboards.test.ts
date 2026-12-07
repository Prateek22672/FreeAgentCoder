import { describe, expect, it } from 'vitest';
import { APP_KIT_TSX } from '../src/design/appKit';
import { APP_WIDGETS_TSX } from '../src/design/appWidgets';
import { DASHBOARDS, dashboardTsx, pickDashboard, type DashboardId } from '../src/design/dashboards';
import { deskKitTsx, deskSections, deskSiteTs } from '../src/design/deskFrame';
import { missingNames } from '../src/tools/imports';
import { syntaxError } from '../src/util/syntax';
import { MemoryWorkspace } from '../src/workspace/memory';

const TUITION = 'Make a small app for a home tuition teacher: a list of students with their class and phone, monthly fees marked paid or due in rupees, a reminder list of who still owes this month, and a simple dashboard of the month’s collection. Front end only, save in the browser.';
const PET = "Make a booking app for a small pet grooming salon: today's appointments, add, edit or cancel a booking (ask before cancelling), a services list with prices in rupees. Front end only, save in the browser.";
const JEWEL = 'A billing desk for my jewellery shop: inventory of items with stock and SKU, billing with GST invoices, restock alerts.';
const HABITS = 'A habit tracker: daily habits, streaks, goals for the week and progress over months.';
const ANALYTICS = 'An analytics app for a marketing team: campaign metrics, traffic and engagement reports and charts.';
const ORDERS = 'Track repair orders for my phone shop: each order is pending, in progress or done, with the customer and amount.';

describe('the first screen in one of several layouts (the owner, 28 Nov: every dashboard looked the same)', () => {
  const sections = deskSections(TUITION);

  it('writes every layout as code that parses and imports only what the kit has', async () => {
    const ws = new MemoryWorkspace({
      'src/components/ui.tsx': APP_KIT_TSX,
      'src/components/widgets.tsx': APP_WIDGETS_TSX,
      'src/components/desk.tsx': deskKitTsx(),
      'src/data/site.ts': deskSiteTs('Tuition Tracker', 'Fees and students', 'Teaching desk'),
    });
    for (const layout of DASHBOARDS) {
      const page = dashboardTsx(layout.id, sections, TUITION);
      expect(syntaxError('src/pages/Home.tsx', page), layout.id).toBeUndefined();
      expect(await missingNames(ws, '/src/pages/Home.tsx', page), layout.id).toEqual([]);
      // No gradients and no emoji in any of them (the owner's rules).
      expect(/gradient/i.test(page), layout.id).toBe(false);
      expect(/\p{Extended_Pictographic}/u.test(page.replace(/[©®™]/g, '')), layout.id).toBe(false);
    }
  });

  it('picks for what the app keeps, and says why', () => {
    const tuition = pickDashboard(TUITION, 'warm-playful');
    expect(['headline', 'lanes']).toContain(tuition.layout.id);
    expect(tuition.why).toMatch(/money|things in states/);
    expect(['agenda', 'rail']).toContain(pickDashboard(PET, 'warm-playful').layout.id);
    expect(['register', 'ledger', 'bento']).toContain(pickDashboard(JEWEL, 'desk').layout.id);
    expect(pickDashboard(HABITS, 'warm-playful').layout.id).toBe('progress');
    expect(pickDashboard(ANALYTICS, 'soft-saas').layout.id).toBe('bento');
    expect(['lanes', 'register']).toContain(pickDashboard(ORDERS, 'corporate').layout.id);
  });

  it('gives six different apps at least four different layouts, not one for all', () => {
    const picks = [TUITION, PET, JEWEL, HABITS, ANALYTICS, ORDERS].map((brief) => pickDashboard(brief, 'soft-saas').layout.id);
    expect(new Set(picks).size).toBeGreaterThanOrEqual(4);
  });

  it('keeps away from the layouts the person was just given, when another fits as well', () => {
    const first = pickDashboard(TUITION, 'warm-playful').layout.id;
    const next = pickDashboard(TUITION, 'warm-playful', [first]).layout.id;
    expect(next).not.toBe(first);
    // But never for a poor fit: a habit tracker keeps Progress even right after one.
    expect(pickDashboard(HABITS, 'warm-playful', ['progress' as DashboardId]).layout.id).toBe('progress');
  });

  it('names status lanes in the app’s own states', () => {
    expect(dashboardTsx('lanes', sections, TUITION)).toContain('["Due","Paid","Overdue"]');
    expect(dashboardTsx('lanes', deskSections(PET), PET)).toContain('["Upcoming","Today","Done"]');
  });
});
