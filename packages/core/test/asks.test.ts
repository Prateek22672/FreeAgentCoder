import { describe, expect, it } from 'vitest';
import { asksOf, unmetAsks, unmetAsksFeedback } from '../src/agent/asks';

const CAFE = 'Make a QR menu for my cafe, Filter Kaapi House in Chennai. Customers scan the QR on their table and see the menu by category (coffee, tiffin, sweets) with a veg mark and the price in rupees, add items to an order, and send the order to us on WhatsApp with their table number, which comes from the QR link (like ?table=4). Just the menu page, no admin or login.';
const EMI = "Make me an EMI calculator page: loan amount, interest rate and years, the monthly EMI, total interest, a year-by-year table of principal and interest paid, and what changes if I prepay a lump sum in a year I choose. Just this one page, nothing saved anywhere.";
const WEATHER = 'Make a small weather page to plan treks: search a place by name, then show the next 7 days with chance of rain, min and max temperature and wind, using Open-Meteo. Remember my last 5 places in the browser, and say so plainly if the weather cannot be fetched.';

const names = (text: string) => asksOf(text).map((f) => f.name);

describe("the product manager's look at the asks (17 Dec)", () => {
  it('reads the features the person named, in their order', () => {
    expect(names(CAFE)).toEqual(['the veg marks', 'sending it on WhatsApp', 'the table number from the QR link']);
    expect(names(EMI)).toEqual(['the prepayment']);
    expect(names(WEATHER)).toEqual(['the chance of rain', 'the wind', 'keeping it in the browser']);
  });

  it('leaves out what the person said no to', () => {
    expect(names('A shop desk, no charts and without WhatsApp, just the bills')).toEqual([]);
    expect(names("I don't need dark mode. Add a CSV export of the bills")).toEqual(['the CSV or Excel export']);
  });

  it('finds a missed ask, and nothing when the code does it', () => {
    expect(unmetAsks(EMI, 'function work({ amount, rate, years }) { return emi; }').map((f) => f.name)).toEqual(['the prepayment']);
    expect(unmetAsks(EMI, 'const lump = readNumber($("#lump"));')).toEqual([]);
    expect(unmetAsks(CAFE, "el('i', { class: 't-veg' }); window.open('https://wa.me/' + n); new URLSearchParams(location.search).get('table')")).toEqual([]);
    expect(unmetAsks(WEATHER, 'precipitation_probability_max wind_speed_10m_max localStorage.setItem')).toEqual([]);
  });

  it('holds a shop to its own words: the MRP (17 Dec: a medical shop desk had only a price)', () => {
    const PHARMACY = 'Medicines have a batch number, an expiry date, the MRP and strips in stock. A sale screen sells whole strips or loose tablets.';
    expect(names(PHARMACY)).toEqual(['batch numbers', 'expiry dates', 'the MRP', 'loose tablets']);
    expect(unmetAsks(PHARMACY, 'batchNo expiryDate price looseTablets').map((f) => f.name)).toEqual(['the MRP']);
    expect(unmetAsks(PHARMACY, 'batchNo expiryDate mrp looseTablets')).toEqual([]);
  });

  it('says nothing when no code was written', () => {
    expect(unmetAsks(CAFE, '')).toEqual([]);
  });

  it('names each miss in plain words', () => {
    const { feedback, notice } = unmetAsksFeedback(unmetAsks(CAFE, '<h1>Menu</h1>'));
    expect(feedback).toContain('the veg marks, sending it on WhatsApp and the table number from the QR link');
    expect(notice).toMatch(/^The veg marks, sending it on WhatsApp and the table number from the QR link were asked for and not built yet/);
  });
});
