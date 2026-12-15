/**
 * A business site's own words, given to create_project in one call, so the page comes out finished instead of being
 * edited section by section (14 Dec: a bakery's landing page took 46 requests, most of them rewriting starter words).
 * Only what the person said is shown: a price, a phone or an address that was not given is left off the page, never
 * made up.
 */
export interface SiteWords {
  /** The hero headline; one word in *stars* is set apart. */
  headline?: string;
  /** The small line over the headline. */
  eyebrow?: string;
  /** One or two sentences under the headline. */
  intro?: string;
  /** What is sold or done. */
  offers?: { name: string; text?: string; price?: string }[];
  /** Why someone would choose this place: three or four short points. */
  highlights?: { title: string; text: string }[];
  /** A few sentences about the business. */
  about?: string;
  faqs?: { question: string; answer: string }[];
  address?: string;
  hours?: string;
  phone?: string;
  email?: string;
  /** The main button's words. */
  cta?: string;
}

/** The words as a tool call sends them: strings trimmed and held to a sane length, empty entries dropped. */
export function cleanWords(raw: unknown): SiteWords | undefined {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return undefined;
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const from = value as Record<string, unknown>;
  const text = (v: unknown, max = 200) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim().slice(0, max) : '') || undefined;
  const list = <T>(v: unknown, max: number, one: (item: Record<string, unknown>) => T | undefined): T[] | undefined => {
    const items = (Array.isArray(v) ? v : [])
      .map((item) => one(typeof item === 'string' ? { name: item, title: item } : ((item ?? {}) as Record<string, unknown>)))
      .filter((item): item is T => !!item)
      .slice(0, max);
    return items.length ? items : undefined;
  };
  const words: SiteWords = {
    headline: text(from.headline, 90),
    eyebrow: text(from.eyebrow, 60),
    intro: text(from.intro, 260),
    offers: list(from.offers, 8, (o) => {
      const name = text(o.name, 60);
      return name ? { name, text: text(o.text, 160), price: text(o.price, 30) } : undefined;
    }),
    highlights: list(from.highlights, 6, (h) => {
      const title = text(h.title ?? h.name, 60);
      return title ? { title, text: text(h.text, 160) ?? '' } : undefined;
    }),
    about: text(from.about, 600),
    faqs: list(from.faqs, 6, (f) => {
      const question = text(f.question, 120);
      const answer = text(f.answer, 300);
      return question && answer ? { question, answer } : undefined;
    }),
    address: text(from.address, 120),
    hours: text(from.hours, 80),
    phone: text(from.phone, 30),
    email: text(from.email, 80),
    cta: text(from.cta, 30),
  };
  const given = Object.fromEntries(Object.entries(words).filter(([, v]) => v !== undefined)) as SiteWords;
  // A headline or what is sold: with neither there is no page to finish.
  return given.headline || given.offers ? given : undefined;
}

/** The facts the person gave, as the page lists them. */
export function factsOf(words: SiteWords): [string, string][] {
  return (
    [
      ['Address', words.address],
      ['Hours', words.hours],
      ['Phone', words.phone],
      ['Email', words.email],
    ] as [string, string | undefined][]
  ).filter((fact): fact is [string, string] => !!fact[1]);
}

/** Every string the person gave: the page shows these where it would otherwise mark a fact for the owner to fill. */
export function ownWords(words: SiteWords): Set<string> {
  const all = new Set<string>();
  const walk = (value: unknown): void => {
    if (typeof value === 'string') all.add(value);
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  walk(words);
  return all;
}

/** The pieces a reference design is built from, as its picture has them (referenceScheme.ts). */
export interface Composition {
  nav: 'nav-bar' | 'nav-pill' | 'nav-strip';
  hero: string;
  offers: string;
  points: string;
  gallery: string;
  cta: string;
  footer: string;
}

/** Layouts of offers that need three to look whole. */
const NEEDS_THREE = ['offer-featured', 'offer-track', 'services-cards'];

/** A headline with a word set apart: the person's, or else its last word. */
export function markedHeadline(headline: string): string {
  if (/\*[^*]+\*/.test(headline)) return headline;
  return headline.replace(/([^\s|.,!?]+)([.,!?]*)$/, '*$1*$2');
}

/** What this kind of site calls what it offers, in its navigation. */
export function offerLabel(kind: string, name: string, description: string): string {
  const text = `${name} ${description}`;
  if (kind === 'food') return 'Menu';
  if (kind === 'shop') return 'Shop';
  if (kind === 'course') return 'Courses';
  if (kind === 'agency') return 'Services';
  if (/\b(?:gym|yoga|pilates|fitness|dance|classes)\b/i.test(text)) return 'Classes';
  if (kind === 'property') return 'Stays';
  return 'Services';
}

/**
 * The sections of a finished page: only those the given words can fill. A page wearing a reference design is built
 * from that design's own pieces (14 Dec, the owner: every design came out as the same page in other colours);
 * otherwise each is picked by the site's name, so two sites with the same words still come out differently.
 */
export function finishedSections(kind: string, seed: number, words: SiteWords, heroes: string[] = [], design?: Composition): string[] {
  let h = seed;
  const pick = (choices: string[]): string => {
    const choice = choices[h % choices.length]!;
    h = Math.imul(h ^ (h >>> 13), 2654435761) >>> 0;
    return choice;
  };
  const facts = factsOf(words);
  const offers = words.offers ?? [];
  const priced = offers.filter((o) => o.price).length >= Math.max(2, offers.length - 1);
  // Openings that need no figure of their own: no dashboard drawing, ticket or price tag.
  const openings = ['hero-split', 'hero-center', 'hero-editorial', 'hero-bleed', 'hero-stack', 'hero-collage', ...(facts.length >= 2 ? ['hero-card'] : [])];
  const wanted = heroes.filter((id) => openings.includes(id));
  const hero = design && openings.includes(design.hero) ? design.hero : pick(wanted.length ? wanted : openings);
  const sections: string[] = [design?.nav ?? pick(['nav-bar', 'nav-tab']), hero];
  if (facts.length >= 2 && hero !== 'hero-card' && (kind === 'food' || kind === 'local')) sections.push('info-strip');
  if (offers.length) {
    if (kind === 'food' && priced) sections.push(pick(offers.length >= 4 ? ['menu-list', 'offer-cards'] : ['offer-cards', 'services-list']));
    else if (design && (offers.length >= 3 || !NEEDS_THREE.includes(design.offers))) sections.push(design.offers);
    else if (kind === 'food' || kind === 'shop' || kind === 'property') sections.push(pick(offers.length >= 3 ? ['offer-cards', 'offer-featured', 'offer-track'] : ['offer-cards']));
    else sections.push(pick(offers.length >= 3 ? ['services-cards', 'services-list', 'offer-cards'] : ['services-list', 'offer-cards']));
  }
  // Each grid with the counts that fill its rows: three across, a wide one over three, or two columns of ticks.
  const points = words.highlights?.length ?? 0;
  if (points >= 2) {
    const fit = points === 3 ? ['features-grid'] : points === 4 ? ['features-highlight', 'features-checklist'] : points === 6 ? ['features-grid', 'features-checklist'] : ['features-checklist'];
    // Numbered rows take any count.
    sections.push(design && [...fit, 'features-index'].includes(design.points) ? design.points : pick(fit));
  }
  if (words.about) sections.push('story-split');
  if (kind === 'food' || kind === 'shop' || kind === 'property' || kind === 'local') sections.push(design?.gallery ?? pick(['gallery-grid', 'gallery-masonry']));
  if (words.faqs) sections.push(pick(['faq-accordion', 'faq-split', 'faq-columns']));
  sections.push(facts.length >= 2 ? 'visit-card' : 'contact-form', design?.cta ?? pick(['cta-band', 'cta-big']), design?.footer ?? pick(['footer-simple', 'footer-wordmark', 'footer-minimal']));
  return sections;
}

/** A claim a customer would act on: said by the person, or not on the page. */
const CLAIM = /\b(?:deliver\w*|shipping|ships|free|organic|vegan|halal|award\w*|certified|since|established|founded|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?|daily|(?:every|each)\s+(?:day|morning|evening)|eggless|sourced|frozen|seasonal|nutrition\w*|options?\s+available|local\s+(?:mills?|farms?|producers?|ingredients)|stone[- ]ground|locally[- ]sourced|family[- ](?:run|owned)|home[- ]?made|preservative\w*|licensed|insured|guarantee\w*|for\s+years)\b/gi;

const numbersIn = (text: string): string[] => text.replace(/(\d),(?=\d)/g, '$1').match(/\d+(?:\.\d+)?/g) ?? [];

/** What the person's own words hold: a number, or a word of theirs. */
function heard(said: string) {
  const numbers = new Set(numbersIn(said));
  const words = new Set(said.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
  const has = (word: string) => words.has(word.toLowerCase()) || words.has(word.toLowerCase().replace(/s$/, '')) || words.has(`${word.toLowerCase()}s`);
  const numbered = (text: string) => numbersIn(text).every((n) => numbers.has(n));
  return { has, numbered, lower: said.toLowerCase(), digits: said.replace(/\D/g, '') };
}

/** A claim in it (delivery, a day, "eggless", "sourced") that the person did not make. */
const claimsMore = (text: string, has: (word: string) => boolean): boolean => (text.match(CLAIM) ?? []).some((claim) => !claim.split(/[\s-]+/).every(has));

/**
 * The sentences of a line that claim nothing the person did not say: no figure, day, delivery or name of a place or
 * product of its own. Plain description ("Naturally leavened, baked in small batches") stays.
 */
export function groundText(text: string, said: string): string {
  const { has, numbered } = heard(said);
  return text
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => {
      if (!numbered(sentence)) return false;
      if (claimsMore(sentence, has)) return false;
      // A capitalised word inside a sentence is a name: a place, a brand, an origin.
      const named = sentence.replace(/^[^\p{L}]*\p{L}+/u, '').match(/(?<![\p{L}])\p{Lu}\p{Ll}{2,}/gu) ?? [];
      return named.every(has);
    })
    .join(' ')
    .trim();
}

/**
 * Only what the person gave. Told not to make up a price or a phone, a model did (14 Dec, the bakery run: a phone, an
 * email, an address, hours, prices and a founding year nobody said), so the code takes them out. `said` is everything
 * the person wrote and attached.
 */
export function groundWords(words: SiteWords, said: string, description = ''): { words: SiteWords; left: string[] } {
  const { has, numbered, lower, digits } = heard(said);
  const left = new Set<string>();
  const keep = <T>(value: T | undefined, ok: (value: T) => boolean, what: string): T | undefined => {
    if (value === undefined || ok(value)) return value;
    left.add(what);
    return undefined;
  };
  const line = (text: string | undefined): string | undefined => {
    if (!text) return text;
    const kept = groundText(text, said);
    if (kept !== text) left.add('claims nobody made');
    return kept || undefined;
  };

  const phone = keep(words.phone, (p) => p.replace(/\D/g, '').length >= 6 && digits.includes(p.replace(/\D/g, '').slice(-10)), 'phone number');
  const email = keep(words.email, (e) => lower.includes(e.toLowerCase()), 'email address');
  const hours = keep(words.hours, (h) => (numbersIn(h).length ? numbered(h) : (h.match(/\p{L}{4,}/gu) ?? []).every(has)), 'opening hours');
  // The parts of an address the person named stay ("Pune"); a street they never gave goes.
  const parts = words.address?.split(',').map((part) => part.trim()).filter(Boolean) ?? [];
  const known = parts.filter((part) => numbered(part) && (part.match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 2).every(has));
  if (known.length < parts.length) left.add('address');
  const address = known.join(', ') || undefined;
  // When the person named what they sell, a product they never named does not join it ("Morning Pastries", 14 Dec).
  // With fewer than two of theirs, the model's list is draft wording and stays.
  const named = (words.offers ?? []).filter((o) => (o.name.match(/\p{L}{4,}/gu) ?? []).some(has));
  const listed = named.length >= 2 ? named : words.offers;
  if ((listed?.length ?? 0) < (words.offers?.length ?? 0)) left.add('items nobody named');
  const offers = listed?.map((o) => ({ name: o.name, text: line(o.text), price: keep(o.price, (p) => (numbersIn(p).length ? numbered(p) : lower.includes(p.toLowerCase())), 'prices') }));
  // A card headed with a claim nobody made goes whole ("Stone-ground flour", 14 Dec).
  const highlights = words.highlights?.map((h) => ({ title: h.title, text: line(h.text) ?? '' })).filter((h) => h.text && !claimsMore(h.title, has));
  // A story of the business is the person's or nothing: most of its words have to be theirs.
  const told = (text: string) => {
    const spoken = text.match(/\p{L}{4,}/gu) ?? [];
    return spoken.filter(has).length >= spoken.length * 0.6;
  };
  const about = keep(words.about, told, 'a story about the business');
  const faqs = words.faqs?.map((f) => ({ question: f.question, answer: line(f.answer) ?? '' })).filter((f) => f.answer);

  const given: SiteWords = {
    headline: line(words.headline),
    eyebrow: line(words.eyebrow),
    intro: line(words.intro) ?? (groundText(description, said) || undefined),
    offers,
    highlights: highlights?.length ? highlights : undefined,
    about: line(about),
    faqs: faqs?.length ? faqs : undefined,
    address,
    hours,
    phone,
    email,
    cta: words.cta,
  };
  return { words: JSON.parse(JSON.stringify(given)) as SiteWords, left: [...left] };
}

/** The headline: the person's, or else what they sell; the name alone only when there is nothing else. */
export function headlineOf(words: SiteWords, name: string): string {
  const given = words.headline?.replace(/\*/g, '').trim();
  if (given && given.toLowerCase() !== name.toLowerCase()) return markedHeadline(words.headline!);
  const [first, second] = (words.offers ?? []).map((o) => o.name);
  if (first && second) return `${first} and *${second.toLowerCase()}*`;
  return first ? markedHeadline(first) : name;
}
