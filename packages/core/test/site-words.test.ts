import { describe, expect, it } from 'vitest';
import { cleanWords, landingHtml, landingReact, LOOKS, planLanding, signatureFor, type SiteWords } from '../src/design';
import { groundWords, headlineOf } from '../src/design/siteWords';
import { landingPlan, nextSteps } from '../src/node/scaffold';

const BAKERY: SiteWords = {
  headline: 'Slow sourdough and *custom* cakes',
  offers: [
    { name: 'Sourdough loaf', text: 'Baked each morning.' },
    { name: 'Custom cakes', text: 'Made to your design.' },
    { name: 'Cake boxes' },
  ],
};
const FULL: SiteWords = {
  ...BAKERY,
  intro: 'Bread and cakes in Pune.',
  about: 'Two sisters who bake.',
  highlights: [
    { title: 'Long ferment', text: 'Two days.' },
    { title: 'Made to order', text: 'Cakes your way.' },
    { title: 'Small batches', text: 'Every morning.' },
  ],
  faqs: [{ question: 'Do you take orders?', answer: 'Yes, two days ahead.' }],
  address: '4 Lane 5, Pune',
  hours: 'Tue to Sun, 8 to 6',
  phone: '020 1234 5678',
};

const KINDS = ['food', 'saas', 'app', 'agency', 'local', 'property', 'shop', 'event', 'course', 'nonprofit'];

const page = (kind: string, name: string, words: SiteWords) => {
  const sections = planLanding(kind, `${name}|x`, [], words);
  return { sections, html: landingHtml(kind, LOOKS['warm-catalog']!, name, 'A business.', sections, signatureFor(name, LOOKS['warm-catalog']!, kind), [], words) };
};

/** Every link to a part of the page goes to a part that is there. */
const deadLinks = (html: string) => {
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  return [...html.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]!).filter((to) => !ids.has(to));
};

describe('a finished page from the owner’s words', () => {
  it('shows only what was given: no placeholder, no made-up fact, no dead link, in every kind', () => {
    for (const kind of KINDS) {
      for (const name of ['Crumb & Co', 'North', 'Juniper Room', 'Asha']) {
        for (const words of [BAKERY, FULL]) {
          const { html } = page(kind, name, words);
          expect(html.match(/ data-fill="/g), `${kind} ${name}`).toBeNull();
          // What the starter words put where only the owner can say: none of it on a finished page.
          expect(html.replace(/<!--[\s\S]*?-->/g, ''), `${kind} ${name}`).not.toMatch(/—|Item name|Street and number|Days and opening|The phone number|Customer name|Member name|A short quote|What it is and|From \d/);
          expect(html).not.toMatch(/★|<dl class="facts"><\/dl>|<p class="trust"><\/p>/);
          expect(deadLinks(html), `${kind} ${name}`).toEqual([]);
          expect(html).toContain('Sourdough loaf');
        }
      }
    }
  });

  it('lists the facts that were given, and asks by a form when there are none', () => {
    const full = page('food', 'Crumb & Co', FULL);
    expect(full.html).toContain('020 1234 5678');
    expect(full.sections).toContain('visit-card');
    expect(full.html).toContain('Two sisters who bake.');
    expect(full.html).toContain('Do you take orders?');
    const bare = page('food', 'Crumb & Co', BAKERY);
    expect(bare.sections).toContain('contact-form');
    expect(bare.sections.join(' ')).not.toMatch(/quote|proof|pricing|team|stats|logo|faq/);
  });

  it('gives two businesses different pages from the same words', () => {
    const designs = new Set(['Crumb & Co', 'North', 'Juniper Room', 'Asha', 'Little Oven', 'Harbour'].map((n) => page('food', n, FULL).sections.join(' ')));
    expect(designs.size).toBeGreaterThan(3);
  });

  it('writes the same words into a React site', () => {
    const sections = planLanding('food', 'x', [], FULL);
    const files = landingReact('food', LOOKS['warm-catalog']!, 'Crumb & Co', 'A bakery.', sections, signatureFor('Crumb & Co', LOOKS['warm-catalog']!), [], { words: FULL });
    const all = Object.values(files).join('\n');
    expect(all).toContain('Sourdough loaf');
    expect(all).not.toContain('data-fill=');
  });

  it('takes the words as a model sends them, and says the page is done', () => {
    expect(cleanWords(JSON.stringify({ headline: ' Fresh  bread ', offers: ['Loaf', { name: '' }] }))).toEqual({ headline: 'Fresh bread', offers: [{ name: 'Loaf' }] });
    expect(cleanWords({ phone: '123' })).toBeUndefined();
    expect(cleanWords('not json')).toBeUndefined();
    const plan = landingPlan('Crumb & Co', 'A bakery in Pune', undefined, undefined, 'Make a landing page', BAKERY)!;
    const next = nextSteps('static', '.', plan);
    expect(next).toContain('finished with the words you gave');
    expect(next.length).toBeLessThan(900);
  });
});

describe('only the facts the person gave', () => {
  const SAID = 'Make a landing page for my bakery Crumb & Co in Pune. We sell sourdough bread and custom cakes.';
  // As a model sent them in the 14 Dec run.
  const MADE_UP: SiteWords = {
    headline: 'Crumb & Co',
    eyebrow: 'Artisan bakery in Pune',
    intro: 'We bake sourdough bread and custom cakes fresh every morning. Real ingredients, slow fermentation, no shortcuts.',
    offers: [
      { name: 'Sourdough Loaves', text: 'Country, whole wheat and rye. Naturally leavened, 24-hour fermentation.', price: '₹180–₹280' },
      { name: 'Custom Cakes', text: 'Celebration cakes made to order.', price: 'From ₹1,200' },
    ],
    highlights: [
      { title: 'Real Ingredients', text: 'Stone-ground flour, cultured butter, Belgian chocolate.' },
      { title: 'Custom Orders', text: 'Need a cake for Saturday? Order by Wednesday. We deliver across Pune.' },
      { title: 'Small Batches', text: 'Shaped by hand in small batches.' },
    ],
    about: 'Crumb & Co started in 2022 from a home kitchen in Koregaon Park. Today we supply cafés across the city.',
    address: 'Koregaon Park, Pune, Maharashtra 411001',
    hours: 'Tue–Sun 7:30 AM – 7:00 PM',
    phone: '+91 98765 43210',
    email: 'hello@crumbandco.in',
    cta: 'Place an order',
  };

  it('takes off a phone, prices, hours, a street and a story nobody gave', () => {
    const { words, left } = groundWords(MADE_UP, SAID);
    expect(words.phone ?? words.email ?? words.hours ?? words.about).toBeUndefined();
    expect(words.address).toBe('Pune');
    expect(words.offers?.map((o) => o.price)).toEqual([undefined, undefined]);
    expect(words.offers?.[0]?.text).toBe('Country, whole wheat and rye.');
    expect(words.highlights).toEqual([{ title: 'Small Batches', text: 'Shaped by hand in small batches.' }]);
    expect(words.intro).toContain('slow fermentation');
    expect(left).toEqual(expect.arrayContaining(['phone number', 'email address', 'prices', 'opening hours', 'address', 'a story about the business']));
  });

  it('keeps what the person did say', () => {
    const said = `${SAID} Call 98765 43210 or hello@crumbandco.in. A loaf is Rs 180. We open 8 to 6, at 4 Lane 5, Pune. We started in a home kitchen and now bake every day.`;
    const { words, left } = groundWords({ offers: [{ name: 'Loaf', price: 'Rs 180' }], phone: '+91 98765 43210', email: 'hello@crumbandco.in', hours: '8 to 6', address: '4 Lane 5, Pune', about: 'We started in a home kitchen and now bake every day.' }, said);
    expect(left).toEqual([]);
    expect(words).toMatchObject({ phone: '+91 98765 43210', hours: '8 to 6', address: '4 Lane 5, Pune', offers: [{ name: 'Loaf', price: 'Rs 180' }] });
    expect(words.about).toContain('home kitchen');
  });

  it('heads a page with what is sold when the headline is only the name', () => {
    expect(headlineOf({ headline: 'Crumb & Co', offers: [{ name: 'Sourdough bread' }, { name: 'Custom cakes' }] }, 'Crumb & Co')).toBe('Sourdough bread and *custom cakes*');
  });
});

describe('only what the person sells', () => {
  it('leaves out an item nobody named', () => {
    const { words, left } = groundWords(
      { offers: [{ name: 'Sourdough Loaves' }, { name: 'Custom Cakes' }, { name: 'Morning Pastries' }], intro: 'Sourdough and cakes. Fresh daily from our kitchen.' },
      'Make a landing page for my bakery Crumb & Co in Pune. We sell sourdough bread and custom cakes.',
    );
    expect(words.offers?.map((o) => o.name)).toEqual(['Sourdough Loaves', 'Custom Cakes']);
    expect(words.intro).toBe('Sourdough and cakes.');
    expect(left).toContain('items nobody named');
  });

  it('keeps a draft list when the person named nothing they sell', () => {
    const { words } = groundWords({ offers: [{ name: 'Haircut' }, { name: 'Colour' }] }, 'Make a landing page for my salon Ember.');
    expect(words.offers).toHaveLength(2);
  });
});

describe('claims about how it is made', () => {
  it('leaves out an ingredient claim nobody made, and keeps one the person made', () => {
    const intro = 'Cakes made to order. We use stone-ground flour.';
    expect(groundWords({ offers: [{ name: 'Cakes' }], intro }, 'We sell cakes.').words.intro).toBe('Cakes made to order.');
    expect(groundWords({ offers: [{ name: 'Cakes' }], intro }, 'We sell cakes made with stone ground flour.').words.intro).toBe(intro);
  });
});

describe('claims the bakery run let through', () => {
  it('takes off eggless options, local mills and a card headed by a claim', () => {
    const { words } = groundWords(
      {
        offers: [{ name: 'Custom cakes', text: 'Celebration cakes designed with you. Eggless options available.' }],
        highlights: [
          { title: 'Stone-ground flour', text: 'More flavour.' },
          { title: 'Made to order', text: 'Cakes baked after you confirm. No frozen sheets.' },
          { title: 'Freshness', text: 'Sourced from local mills.' },
        ],
      },
      'Make a landing page for my bakery Crumb & Co in Pune. We sell sourdough bread and custom cakes.',
    );
    expect(words.offers?.[0]?.text).toBe('Celebration cakes designed with you.');
    expect(words.highlights).toEqual([{ title: 'Made to order', text: 'Cakes baked after you confirm.' }]);
  });
});
