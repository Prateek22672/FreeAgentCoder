import type { ThemeReference } from './referenceThemes';
import { matchProduct } from './productDesign';

/**
 * The design director: how a brief is matched to the reference designs (15 Dec 2026, the owner: "picking the right or
 * the best one, and not the same every time"). Before this the pick was words from a free-text "fits" line plus a hash of
 * the project's name, so a pet salon got the same look ten times out of ten, a dental page always the one cyan design, and
 * a gym a software page. Now:
 *
 *  1. The brief is read into a profile: what it is about (domains), how it should feel (moods), and light or dark.
 *  2. Every reference design carries labels (DESIGN_LABELS): the domains it suits and the moods it has. A new reference
 *     cannot be added without them (design-director.test.ts), so the library never grows pictures the picker cannot use.
 *  3. Each design is scored against the profile, and the picks are those that fit nearly as well as the best one: the
 *     project's name chooses among them, and the designs this person was just given are held back, so two pet salons
 *     differ without either getting a look that does not fit.
 *
 * Static knowledge in code, no prompt text: it costs no tokens, and every rule here is one the tests hold.
 */

export const DOMAINS = [
  'food', 'health', 'wellness', 'fitness', 'beauty', 'pet', 'kids', 'education', 'finance', 'crypto', 'commerce', 'sales', 'logistics', 'energy', 'property',
  'legal', 'software', 'security', 'marketing', 'people', 'projects', 'events', 'music', 'fashion', 'hospitality', 'nonprofit', 'nature', 'devices', 'creative',
  'telecom', 'support', 'general',
] as const;
export type Domain = (typeof DOMAINS)[number];

export const MOODS = ['calm', 'warm', 'playful', 'luxe', 'bold', 'technical', 'clean', 'editorial', 'natural', 'energetic'] as const;
export type Mood = (typeof MOODS)[number];

export interface DesignLabel {
  /** What it suits; "general" marks one that suits any product. */
  domains: Domain[];
  /** How it feels, strongest first. */
  moods: Mood[];
}

/**
 * Labels for every reference design, read from its picture, palette, fonts and the product it was drawn for. A design
 * that only fits one kind of product lists only that; "general" is for the ones that suit anything.
 */
export const DESIGN_LABELS: Record<string, DesignLabel> = {
  // Landing pages
  'asha-portfolio-mono': { domains: ['creative'], moods: ['clean', 'editorial'] },
  'crumb-bakery-oat-olive-italic': { domains: ['food', 'hospitality'], moods: ['warm', 'editorial', 'natural'] },
  'crumb-bakery-split-yellow-cta': { domains: ['food'], moods: ['warm', 'playful', 'bold'] },
  'crumb-bakery-italic-photo': { domains: ['food', 'hospitality'], moods: ['warm', 'editorial', 'luxe'] },
  'software-white-black-pill': { domains: ['software', 'legal', 'marketing', 'creative'], moods: ['clean', 'bold'] },
  'finance-mono-electric-blue': { domains: ['finance', 'legal'], moods: ['clean', 'technical'] },
  'logistics-teal-cream': { domains: ['logistics', 'energy', 'nature', 'nonprofit', 'legal', 'property'], moods: ['calm', 'natural', 'clean'] },
  'home-white-violet': { domains: ['devices', 'software', 'security', 'commerce'], moods: ['clean', 'technical', 'playful'] },
  'saas-black-orange': { domains: ['software', 'security', 'marketing'], moods: ['technical', 'bold'] },
  'bi-black-neon-green': { domains: ['crypto', 'fitness', 'music', 'software'], moods: ['bold', 'energetic', 'technical'] },
  'wine-oat-olive-serif': { domains: ['hospitality', 'food', 'fashion', 'beauty', 'property'], moods: ['luxe', 'editorial', 'warm'] },
  'payments-white-cyan': { domains: ['finance', 'health', 'property', 'beauty', 'support'], moods: ['clean', 'calm'] },
  'fintech-grey-black-lime': { domains: ['finance', 'education', 'software', 'commerce'], moods: ['bold', 'clean', 'energetic'] },
  'learning-moss-serif': { domains: ['education', 'wellness', 'nature', 'nonprofit', 'hospitality'], moods: ['calm', 'natural', 'editorial', 'luxe'] },
  'home-warm-beige': { domains: ['beauty', 'pet', 'property', 'creative', 'wellness', 'kids'], moods: ['warm', 'calm', 'luxe'] },
  'fashion-charcoal-arches': { domains: ['fashion', 'music', 'events', 'creative'], moods: ['bold', 'editorial', 'luxe'] },

  // Dashboards
  'intelly-clinic-pastel-tiles': { domains: ['health'], moods: ['calm', 'warm', 'clean'] },
  'alexatel-telecom-dark-lavender': { domains: ['telecom', 'software', 'support'], moods: ['technical', 'bold'] },
  'store-overview-dark-rings': { domains: ['commerce', 'sales', 'general'], moods: ['technical', 'bold'] },
  'vento-analytics-ai-tiles': { domains: ['software', 'finance', 'marketing', 'general'], moods: ['clean', 'technical'] },
  'icarepro-hospital-chips': { domains: ['health'], moods: ['clean', 'calm'] },
  'zenwallet-black-lime': { domains: ['crypto', 'finance'], moods: ['bold', 'technical'] },
  'cryptech-cream-lime-tiles': { domains: ['crypto', 'finance'], moods: ['bold', 'playful'] },
  'trackify-crm-purple-orange': { domains: ['sales', 'marketing', 'general'], moods: ['clean', 'energetic'] },
  'loud-black-violet-lime': { domains: ['finance'], moods: ['bold', 'energetic'] },
  'noble-olive-lime': { domains: ['finance'], moods: ['luxe', 'calm'] },
  'financia-black-neon-yellow': { domains: ['finance'], moods: ['bold', 'technical'] },
  'lumos-cream-orange': { domains: ['energy', 'devices', 'nature'], moods: ['warm', 'clean', 'natural'] },
  'exon-security-black-green': { domains: ['security', 'software'], moods: ['technical', 'bold'] },
  'rinesk-sage-lime': { domains: ['support', 'people', 'general'], moods: ['calm', 'natural', 'clean'] },
  'salezy-blue-hatched': { domains: ['commerce', 'sales', 'general'], moods: ['clean', 'technical'] },
  'opspulse-frosted-yellow': { domains: ['software'], moods: ['technical', 'clean'] },
  'zetcrypto-light-tricolour': { domains: ['crypto', 'finance'], moods: ['clean', 'energetic'] },
  'emaily-lavender-navy-pills': { domains: ['marketing'], moods: ['playful', 'clean'] },
  'quartrevenue-dark-teal': { domains: ['sales', 'commerce', 'general'], moods: ['technical', 'clean'] },
  'orbix-white-ledger': { domains: ['finance', 'legal', 'general'], moods: ['clean', 'technical'] },
  'analytics-pro-pastel-purple': { domains: ['finance', 'software', 'general'], moods: ['calm', 'clean', 'playful'] },
  'rexora-sales-mint-orange': { domains: ['commerce', 'sales'], moods: ['clean', 'energetic', 'playful'] },
  'noteflow-kanban-orange': { domains: ['projects', 'general'], moods: ['clean', 'energetic', 'warm'] },
  'orbix-health-lime-orange': { domains: ['health', 'fitness', 'wellness'], moods: ['clean', 'energetic'] },
  'finexy-green-lime': { domains: ['finance'], moods: ['clean', 'natural', 'energetic'] },
  'company-overview-lavender': { domains: ['sales', 'general'], moods: ['calm', 'clean', 'playful'] },
  'learning-lavender-rail': { domains: ['education', 'kids'], moods: ['playful', 'calm', 'clean'] },
  'hr-cream-yellow-pill': { domains: ['people', 'beauty', 'general'], moods: ['warm', 'playful', 'clean'] },
  'projects-green-hatched': { domains: ['projects', 'nature', 'nonprofit', 'general'], moods: ['natural', 'clean', 'calm'] },
  'sales-cream-black-yellow': { domains: ['commerce'], moods: ['warm', 'bold', 'clean'] },
  'profile-mint-pastel': { domains: ['pet', 'beauty', 'kids', 'creative', 'events', 'general'], moods: ['playful', 'warm', 'calm'] },
  'performance-black-lime': { domains: ['software', 'marketing', 'fitness'], moods: ['bold', 'technical', 'energetic'] },
  'performance-sage-lime': { domains: ['fitness', 'wellness', 'finance', 'general'], moods: ['calm', 'natural', 'clean'] },
  // 15 Dec: collected for the kinds of product the library had one or none for (references-2026-12-15.json).
  'sales-charcoal-gold-serif': { domains: ['sales', 'finance', 'software'], moods: ['luxe', 'calm'] },
  'hr-stone-pine-lavender': { domains: ['people', 'software', 'education', 'support'], moods: ['warm', 'calm', 'clean'] },
  'hr-plum-amber-stone': { domains: ['people', 'finance', 'software'], moods: ['bold', 'warm'] },
  'projects-black-mono-hairline': { domains: ['projects', 'software', 'security'], moods: ['technical', 'calm'] },
  'tasks-cream-tomato-friendly': { domains: ['projects', 'general', 'education'], moods: ['warm', 'playful', 'clean'] },
  'support-warmwhite-cobalt-script': { domains: ['support', 'software', 'marketing', 'sales'], moods: ['bold', 'warm', 'clean'] },
  'telecom-azure-bubble-amber': { domains: ['telecom', 'software'], moods: ['playful', 'energetic', 'bold'] },
  'telecom-offwhite-black-mint-iso': { domains: ['telecom', 'software', 'security'], moods: ['technical', 'bold', 'clean'] },
  'crypto-lemon-light-serif-hairline': { domains: ['crypto', 'finance', 'software'], moods: ['editorial', 'energetic', 'playful'] },
  'energy-indigo-pink-aqua': { domains: ['energy', 'telecom'], moods: ['playful', 'energetic', 'bold'] },
  'devices-sand-condensed-serif': { domains: ['devices', 'wellness'], moods: ['luxe', 'calm', 'warm', 'editorial'] },
  'logistics-olive-chartreuse-leaf': { domains: ['logistics', 'energy', 'nature', 'software'], moods: ['natural', 'calm', 'technical'] },
  'dental-warmwhite-mint-italic': { domains: ['health', 'beauty', 'wellness'], moods: ['clean', 'calm', 'warm', 'editorial'] },
  'therapy-petrol-mist-calm': { domains: ['health', 'wellness', 'people'], moods: ['calm', 'clean'] },
  'vet-white-coral-index': { domains: ['pet', 'health'], moods: ['bold', 'clean', 'playful'] },
  'grooming-butter-plum-coral': { domains: ['pet'], moods: ['playful', 'warm'] },
  'law-parchment-cocoa-serif': { domains: ['legal', 'finance', 'property'], moods: ['luxe', 'editorial', 'warm'] },
  'nails-blush-rose-didone': { domains: ['beauty', 'fashion', 'wellness'], moods: ['luxe', 'editorial', 'calm'] },
  'pilates-plum-blush-serif': { domains: ['wellness', 'fitness', 'beauty'], moods: ['calm', 'luxe', 'warm'] },
  'strength-black-white-wide-grotesk': { domains: ['fitness'], moods: ['bold', 'technical', 'editorial'] },
  'preschool-cream-forest-doodles': { domains: ['kids', 'education'], moods: ['warm', 'playful', 'natural'] },
  'kids-classes-violet-sun-pills': { domains: ['kids', 'education', 'software'], moods: ['playful', 'bold', 'energetic'] },
  'conference-grey-green-mono-grid': { domains: ['events', 'software', 'creative'], moods: ['technical', 'bold', 'clean'] },
  'festival-white-lemon-condensed': { domains: ['music', 'events', 'creative'], moods: ['bold', 'energetic', 'playful'] },
  'logistics-white-amber-cargo-tile': { domains: ['logistics', 'commerce', 'devices'], moods: ['bold', 'clean', 'energetic'] },
  'logistics-charcoal-sand-map': { domains: ['logistics', 'devices', 'energy', 'telecom'], moods: ['technical', 'calm', 'luxe'] },
  'hotel-wine-rose-room-grid': { domains: ['hospitality', 'events'], moods: ['technical', 'warm', 'clean'] },
  'boutique-hotel-cream-green-serif': { domains: ['hospitality', 'events', 'wellness', 'food'], moods: ['luxe', 'editorial', 'warm', 'natural'] },
  'restaurant-white-black-butter-dish': { domains: ['food', 'hospitality', 'commerce'], moods: ['clean', 'bold', 'playful'] },
  'property-navy-violet-listing-pipeline': { domains: ['property', 'projects', 'sales', 'finance'], moods: ['technical', 'luxe'] },
  'label-analytics-navy-dot-matrix': { domains: ['music', 'creative', 'marketing', 'software'], moods: ['clean', 'technical', 'calm'] },
  'fashion-ivory-black-serif': { domains: ['fashion', 'commerce', 'beauty', 'creative'], moods: ['editorial', 'luxe', 'clean'] },
  'vet-white-teal-tiles': { domains: ['pet', 'health', 'wellness'], moods: ['calm', 'clean'] },
  'class-sky-traffic-light': { domains: ['education', 'kids'], moods: ['playful', 'bold', 'energetic'] },
  'legal-parchment-oxblood-serif': { domains: ['legal', 'finance', 'property'], moods: ['luxe', 'editorial', 'warm'] },
  'soc-sage-black-orange': { domains: ['security', 'software', 'devices', 'telecom'], moods: ['technical', 'bold'] },
  'events-cream-brick-poster': { domains: ['events', 'music', 'hospitality', 'creative'], moods: ['bold', 'warm', 'playful'] },
  'charity-white-forest-campaign-cards': { domains: ['nonprofit', 'people', 'projects', 'education'], moods: ['clean', 'calm', 'technical'] },
  'energy-grey-coral-site-map': { domains: ['energy', 'logistics', 'devices', 'property'], moods: ['calm', 'clean', 'technical'] },
  'sales-offwhite-indigo-notched': { domains: ['sales', 'software', 'projects', 'marketing'], moods: ['clean', 'technical', 'editorial'] },
  'clinic-stone-rust-bands': { domains: ['health', 'wellness', 'beauty'], moods: ['warm', 'editorial', 'calm'] },
  'fitness-white-red-highlight': { domains: ['fitness', 'events', 'music'], moods: ['energetic', 'bold', 'playful'] },
  'cafe-charcoal-coral-tiles': { domains: ['food', 'hospitality', 'events', 'commerce'], moods: ['bold', 'energetic', 'playful'] },
  'property-sand-photo-funnel': { domains: ['property', 'hospitality', 'nature'], moods: ['warm', 'calm', 'natural'] },
};

/* ------------------------------------------------------------------ reading a brief */

/** What a brief is about, by the words people use for it. */
const DOMAIN_WORDS: [Domain, RegExp][] = [
  ['food', /\b(?:bakery|bakes?|baking|caf[eé]s?|coffee|restaurants?|bistro|kitchen|food|pizza|sushi|ramen|burger|brewery|deli|patisserie|p[aâ]tisserie|catering|desserts?|ice cream|tea ?room|juice|chocolat\w*|donuts?|bagels?|dhaba|tiffin|canteen|grocer\w*|supermarket|meals?|recipes?|cooking|menu)\b/i],
  ['health', /\b(?:clinic|dental|dentists?|doctors?|medical|hospital|patients?|health\w*|physio\w*|therap\w+|pharmac\w*|chiropract\w*|nurs\w+|diagnos\w+|telehealth|optician|orthodont\w*|vitals?)\b/i],
  ['wellness', /\b(?:yoga|pilates|meditat\w*|mindful\w*|wellness|spa|retreats?|massage|ayurved\w*|sleep|breath\w*)\b/i],
  ['fitness', /\b(?:gym|fitness|workouts?|trainers?|crossfit|bodybuild\w*|sports?|athlet\w*|marathon|boxing|martial|exercise|streaks?|strength|conditioning|personal training|zumba|hiit|cardio)\b/i],
  ['beauty', /\b(?:salons?|barbers?|beauty|hair\w*|nails?|make-?up|cosmetic\w*|skincare|parlou?rs?|lash\w*|stylists?)\b/i],
  ['pet', /\b(?:pets?|dogs?|cats?|puppy|puppies|kittens?|vets?|veterinar\w*|groom(?:ing|ers?)?|kennels?|aquarium)\b/i],
  ['kids', /\b(?:kids?|child\w*|toddlers?|pre-?school|kindergarten|nursery|daycare|play ?school|babys?|babies|parents?|montessori)\b/i],
  ['education', /\b(?:schools?|students?|courses?|learn\w*|tuition|tutor\w*|classroom|coach\w*|academy|teach\w*|lessons?|exams?|universit\w+|college|curriculum|bootcamp|study)\b/i],
  ['finance', /\b(?:financ\w*|bank\w*|money|expenses?|budget\w*|invoic\w*|payments?|accounting|bookkeep\w*|ledger|loans?|insurance|tax|savings?|wallets?|fintech|payroll|billing|spend\w*)\b/i],
  ['crypto', /\b(?:crypto\w*|bitcoin|ethereum|blockchain|nft|web3|coins?|trading|exchange|wallets?)\b/i],
  ['commerce', /\b(?:shops?|stores?|e-?commerce|retail|boutique|merch\w*|marketplace|checkout|cart|inventory|orders?|grocer\w*|sell\w*)\b/i],
  ['sales', /\b(?:crm|leads?|deals?|pipeline|sales|b2b|prospects?|wholesale|distributors?)\b/i],
  ['logistics', /\b(?:logistics|fleet|transport\w*|deliver\w*|courier|warehouse|shipping|freight|supply chain|manufactur\w*|industrial|dispatch|trucks?)\b/i],
  ['energy', /\b(?:solar|energy|electric\w*|power|battery|ev charging|utilit\w*|renewable)\b/i],
  ['property', /\b(?:real estate|propert(?:y|ies)(?!\s+(?:law|lawyers?|tax|attorneys?))|realtors?|apartments?|villas?|rentals?|interior\w*|architect\w*|furniture|construction|landlords?|tenants?|homes? for sale)\b/i],
  ['legal', /\b(?:law|lawyers?|legal|attorneys?|advocates?|notary|compliance|consult\w*|accountants?|audit\w*|law firm)\b/i],
  ['software', /\b(?:saas|software|platform|startups?|api|developers?|ai|machine learning|llm|automation|analytics|cloud|devops|observab\w*|cod(?:e|ing)|programming)\b/i],
  ['security', /\b(?:security|cyber\w*|threats?|firewall|encrypt\w*|vpn|siem|privacy)\b/i],
  ['marketing', /\b(?:marketing|campaigns?|seo|newsletters?|social media|advertis\w*|branding)\b/i],
  ['people', /\b(?:hr|hiring|recruit\w*|employees?|attendance|workforce|onboarding)\b/i],
  ['projects', /\b(?:tasks?|kanban|projects?|sprints?|roadmaps?|to-?do|planner|productivity|workflows?)\b/i],
  ['events', /\b(?:events?|conferences?|summit|festivals?|meetups?|concerts?|expo|hackathon|gala|wedding|tickets?|guest list)\b/i],
  ['music', /\b(?:music|bands?|djs?|clubs?|nightlife|album|gaming|esports|podcasts?)\b/i],
  ['fashion', /\b(?:fashion|clothing|apparel|streetwear|shoes|jewel\w*|accessor\w*|garments?|tailor\w*)\b/i],
  ['hospitality', /\b(?:hotels?|resorts?|restaurants?|dining|wine|winery|vineyard|tasting|travel\w*|tours?|trips?|itinerar\w+|holiday|hostel|guest ?house|packing)\b/i],
  ['nonprofit', /\b(?:charit\w+|non-?profit|ngo|foundation|donat\w*|volunteers?|fundrais\w*)\b/i],
  ['nature', /\b(?:farm\w*|agri\w*|crops?|garden\w*|plants?|nature|eco|sustainab\w*|forest|trees?|organic|green energy|greenhouse)\b/i],
  ['devices', /\b(?:smart home|iot|devices?|gadgets?|hardware|electronics|wearables?|sensors?)\b/i],
  ['creative', /\b(?:portfolio|designers?|design (?:agency|studio|firm)|(?:digital|creative|branding|advertising|web|ux) agenc(?:y|ies)|photograph\w*|artists?|tattoo\w*|creative|illustrat\w*|film|video|animation)\b/i],
  ['telecom', /\b(?:telecom|isp|broadband|mobile operator|tariffs?)\b/i],
  ['support', /\b(?:help ?desk|call cent\w+|customer (?:service|support)|support team|tickets?)\b/i],
];

/** How each kind of product usually feels, when the brief does not say. */
const DOMAIN_MOODS: Partial<Record<Domain, Mood[]>> = {
  food: ['warm', 'natural'],
  health: ['clean', 'calm'],
  wellness: ['calm', 'natural'],
  fitness: ['energetic', 'bold'],
  beauty: ['calm', 'luxe', 'warm'],
  pet: ['playful', 'warm'],
  kids: ['playful', 'warm'],
  education: ['playful', 'calm'],
  finance: ['clean', 'technical'],
  crypto: ['bold', 'technical'],
  commerce: ['clean', 'warm'],
  sales: ['clean', 'energetic'],
  logistics: ['clean', 'natural'],
  energy: ['natural', 'clean'],
  property: ['luxe', 'warm', 'calm'],
  legal: ['clean', 'editorial'],
  software: ['technical', 'clean'],
  security: ['technical', 'bold'],
  marketing: ['playful', 'clean'],
  people: ['warm', 'clean'],
  projects: ['clean', 'energetic'],
  events: ['bold', 'editorial'],
  music: ['bold', 'energetic'],
  fashion: ['editorial', 'luxe', 'bold'],
  hospitality: ['luxe', 'warm'],
  nonprofit: ['warm', 'natural'],
  nature: ['natural', 'calm'],
  devices: ['clean', 'technical'],
  creative: ['editorial', 'bold'],
  telecom: ['technical', 'bold'],
  support: ['calm', 'clean'],
};

/** What a brief says about how it should feel. */
const MOOD_WORDS: [Mood, RegExp][] = [
  ['luxe', /\b(?:luxur\w*|premium|elegan\w*|boutique|upscale|high-?end|exclusive|refined|sophisticated|fine dining)\b/i],
  ['playful', /\b(?:playful|fun|funky|cheerful|colou?rful|whimsical|cute|quirky)\b/i],
  ['bold', /\b(?:bold|loud|vibrant|edgy|striking|punchy|dramatic|neon|statement)\b/i],
  ['technical', /\b(?:tech\w*|futuristic|data-?driven|hacker|cyber\w*|ai-?powered)\b/i],
  ['clean', /\b(?:minimal\w*|clean|simple|modern|crisp|professional|corporate|trustworthy|sleek)\b/i],
  ['calm', /\b(?:calm\w*|soothing|peaceful|serene|zen|relax\w*|gentle|soft|quiet)\b/i],
  ['warm', /\b(?:warm|friendly|cosy|cozy|homely|artisan\w*|handmade|handcrafted|rustic|inviting|comfort\w*|cottage)\b/i],
  ['natural', /\b(?:natural|organic|earthy|botanical|eco-?friendly|sustainab\w*)\b/i],
  ['editorial', /\b(?:editorial|magazine|classic|timeless|serif|literary|heritage|vintage)\b/i],
  ['energetic', /\b(?:energetic|dynamic|sporty|powerful|active|high-?energy|motivat\w*|lively)\b/i],
];

/** How the style a kind of product is known for (UI/UX Pro Max's names, productKnowledge.ts) reads as a feel. */
const STYLE_MOODS: [RegExp, Mood[]][] = [
  [/clay|vibrant|block|memphis|playful|cartoon/i, ['playful', 'bold']],
  [/dark mode|oled|cyber|neon/i, ['technical', 'bold']],
  [/organic|biophilic|nature/i, ['natural', 'calm']],
  [/soft ui|neumorph|wellness/i, ['calm', 'clean']],
  [/minimal|swiss|flat/i, ['clean']],
  [/luxur|liquid glass|elegan|premium|editorial|serif/i, ['luxe', 'editorial']],
  [/motion|aurora|kinetic/i, ['bold']],
  [/accessible|ethical|trust/i, ['clean', 'calm']],
  [/glass|data-?dense/i, ['technical']],
];

export interface Profile {
  /** What it is about, each as strong as the words that say so (0 to 1). */
  domains: Partial<Record<Domain, number>>;
  /** How it should feel (0 to 1): said outright, or what its kind of product usually is. */
  moods: Partial<Record<Mood, number>>;
  /** Only when the brief names it. */
  mode?: 'light' | 'dark';
  /** Which way the product leans when the brief names none: light, except for a trading screen, a security console, a tattoo studio. */
  lean: 'light' | 'dark';
}

/** Said outright: "dark chocolate bakery" and "green and black" do not ask for a dark design. */
const DARK = /\b(?:dark[- ](?:mode|theme|themed|ui|look|design|background|style)|night mode|oled|neon|black (?:background|theme|and (?:gold|white|lime|neon))|go(?:es)? dark|in dark|(?:make|want|prefer|like|use|with|a|in)\s+(?:it\s+|this\s+|an?\s+)?dark\b(?!\s+(?:chocolate|roast|green|blue|red|wood|horse|brown)))\b/i;
/** Words for things that are dark by nature, without asking for it. */
const LEAN_DARK = /\b(?:tattoo\w*|noir|night ?clubs?|nightlife|goth\w*|metal|streetwear|cyber\w*)\b/i;
const LIGHT = /\b(?:light[- ](?:mode|theme|themed|ui|look|design|background|style)|bright and airy|white background|pastel|airy)\b/i;

export function readBrief(text: string): Profile {
  const domains: Profile['domains'] = {};
  for (const [domain, words] of DOMAIN_WORDS) {
    const hits = new Set((text.match(new RegExp(words.source, 'gi')) ?? []).map((w) => w.toLowerCase()));
    if (hits.size) domains[domain] = Math.min(1, 0.6 + 0.2 * hits.size);
  }
  const moods: Profile['moods'] = {};
  const add = (mood: Mood, weight: number) => {
    moods[mood] = Math.min(1, (moods[mood] ?? 0) + weight);
  };
  for (const [mood, words] of MOOD_WORDS) if (words.test(text)) add(mood, 1);
  // What its kind of product usually feels like, strongest domains first.
  for (const [domain, weight] of Object.entries(domains).sort((a, b) => b[1]! - a[1]!).slice(0, 3)) {
    DOMAIN_MOODS[domain as Domain]?.forEach((mood, i) => add(mood, weight! * (i === 0 ? 0.6 : 0.4)));
  }
  // The style its product type is known for: soft, since the type is matched by a few words and can be off.
  const product = matchProduct(text);
  if (product) for (const [style, list] of STYLE_MOODS) if (style.test(product.product.style)) list.forEach((mood) => add(mood, 0.3));
  const dark = DARK.test(text);
  const light = LIGHT.test(text);
  const lean = DARK_DOMAINS.some((d) => domains[d]) || LEAN_DARK.test(text) ? 'dark' : 'light';
  return { domains, moods, mode: dark && !light ? 'dark' : light && !dark ? 'light' : undefined, lean };
}

/* ------------------------------------------------------------------ scoring */

/** Short words that do say what a product is (most of three letters do not: "app", "the", "ops"). */
const SHORT_WORDS = new Set(['pet', 'spa', 'gym', 'crm', 'tax', 'car', 'vet', 'bar', 'law', 'art']);

/** How many of a reference's "fits" words the brief uses (a word counts by its first five letters: clinic, clinics). */
export function themeScore(ref: Pick<ThemeReference, 'fits'>, brief: string): number {
  const text = ` ${brief.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  const words = new Set(ref.fits.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 || SHORT_WORDS.has(w)));
  return [...words].filter((w) => (w.length >= 4 ? text.includes(` ${w.slice(0, 5)}`) : text.includes(` ${w} `) || text.includes(` ${w}s `))).length;
}

export interface Fit {
  score: number;
  /** Each part, for the explanation and the tests. */
  domain: number;
  mood: number;
  mode: number;
  words: number;
}

const WEIGHT = { domain: 4, mood: 3, mode: 1.5, words: 0.15, wordsMax: 0.6 };

/** Kinds of product whose screens are usually dark. */
const DARK_DOMAINS: Domain[] = ['crypto', 'security', 'music', 'telecom'];

/** How well a reference design fits a brief's profile. */
export function fitOf(ref: Pick<ThemeReference, 'id' | 'fits' | 'mode'>, profile: Profile, brief: string): Fit {
  const label = DESIGN_LABELS[ref.id];
  const wanted = Object.entries(profile.domains) as [Domain, number][];
  let domain = 0;
  for (const [name, strength] of wanted) if (label?.domains.includes(name)) domain = Math.max(domain, strength);
  // A brief that names no kind of product is best served by a design that suits any.
  if (!domain && label?.domains.includes('general')) domain = wanted.length ? 0.25 : 0.6;
  const asked = Object.entries(profile.moods) as [Mood, number][];
  const total = asked.reduce((sum, [, weight]) => sum + weight, 0);
  const mood = total ? asked.filter(([name]) => label?.moods.includes(name)).reduce((sum, [, weight]) => sum + weight, 0) / total : 0.5;
  // Said outright, it decides; otherwise the way the kind of product leans.
  // Software looks both ways: only a named mode decides it.
  const mode = profile.mode ? (ref.mode === profile.mode ? 1 : -1) : (profile.domains.software ?? 0) >= 0.6 ? 0 : (ref.mode === profile.lean ? 1 : -1) * (profile.lean === 'dark' ? 0.6 : 0.3);
  const words = Math.min(WEIGHT.wordsMax, themeScore(ref, brief) * WEIGHT.words);
  return { score: WEIGHT.domain * domain + WEIGHT.mood * mood + WEIGHT.mode * mode + words, domain, mood, mode, words };
}

/* ------------------------------------------------------------------ choosing */

/** How far below the best a design may score and still be a good choice. */
const MARGIN = 2;
/** And at least this share of the best: a weak best leaves no room for weaker ones. */
const SHARE = 0.6;
/** How many of a person's latest designs are held back. */
const RECENT = 6;
/** FNV-1a, then mixed: names that differ in their last letters must still land anywhere in 0..1. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * What this person was last given, so the next project differs from them, and what each project was given, so a
 * project keeps its design when the same call is made again. Kept by the editor between sessions (setDesignMemory);
 * without it nothing is remembered and a pick depends only on the brief and the name.
 */
export interface DesignMemory {
  /** The latest picks, newest last. */
  recent: string[];
  /** Project key to the design it wears (scope:seed). */
  picks: Record<string, string>;
}

let memory: DesignMemory | undefined;
let onRemember: ((memory: DesignMemory) => void) | undefined;

export function setDesignMemory(state: DesignMemory | undefined, save?: (memory: DesignMemory) => void): void {
  memory = state ? { recent: state.recent.slice(-RECENT * 4), picks: { ...state.picks } } : undefined;
  onRemember = save;
}

export function designMemory(): DesignMemory | undefined {
  return memory && { recent: [...memory.recent], picks: { ...memory.picks } };
}

/** A project has been set up in this design: kept for the next project and for the project itself. */
export function rememberDesign(scope: string, seed: string, id: string): void {
  if (!memory) return;
  const key = `${scope}:${seed}`;
  if (memory.picks[key] === id) return;
  memory.picks[key] = id;
  memory.recent = [...memory.recent.filter((r) => r !== id), id].slice(-RECENT * 4);
  const keys = Object.keys(memory.picks);
  if (keys.length > 300) for (const old of keys.slice(0, keys.length - 300)) delete memory.picks[old];
  onRemember?.(designMemory()!);
}

export interface Choice<T> {
  ref: T;
  score: number;
  /** The ones that fit nearly as well, best first: other looks to offer. */
  others: { ref: T; score: number }[];
}

/**
 * One design from the scored candidates: among those within reach of the best, the project's name picks, from the ones
 * this person has not just been given. The same project, seed and brief give the same design.
 */
/**
 * The colour family an accent belongs to, as a person would name it: three shops in a row in three different designs
 * all came out blue (16 Dec, #067ff5, #1f76f9, #2578ff) and read as "the same colours again".
 */
export function hueFamily(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 'other';
  const n = parseInt(m[1]!, 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const light = (max + min) / 2;
  const sat = max === min ? 0 : (max - min) / (1 - Math.abs(2 * light - 1));
  if (sat < 0.2 || light < 0.12 || light > 0.94) return 'neutral';
  let hue = max === r ? ((g - b) / (max - min)) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
  hue = (hue * 60 + 360) % 360;
  return hue < 15 || hue >= 345 ? 'red' : hue < 40 ? 'orange' : hue < 80 ? 'yellow' : hue < 165 ? 'green' : hue < 200 ? 'teal' : hue < 240 ? 'blue' : hue < 290 ? 'purple' : 'pink';
}

/** How many of the latest picks' colour families the next pick avoids, when a good fit in another colour exists. */
const RECENT_COLOURS = 2;

export function chooseDesign<T extends { id: string }>(
  scope: string,
  seed: string,
  scored: { ref: T; score: number }[],
  colourOf?: (id: string) => string | undefined,
): Choice<T> | undefined {
  if (!scored.length) return undefined;
  const sorted = [...scored].sort((a, b) => b.score - a.score || a.ref.id.localeCompare(b.ref.id));
  const top = sorted[0]!.score;
  const key = `${scope}:${seed}`;
  const kept = memory?.picks[key];
  const keptOne = kept ? sorted.find((s) => s.ref.id === kept) : undefined;
  const floor = Math.max(top - MARGIN, top * SHARE);
  const pool = sorted.filter((s) => s.score >= floor);
  // Newest first. Among the good fits, one this person has not just had; when they have had them all, the one they had
  // longest ago. So two pet salons in a row differ, and a library with two fits alternates between them.
  const recent = [...(memory?.recent ?? [])].reverse().slice(0, RECENT);
  const unused = pool.filter((s) => !recent.includes(s.ref.id));
  // And, among those, one in another colour than the last few, when the good fits come in more than one.
  const lastColours = new Set(recent.slice(0, RECENT_COLOURS).map((id) => colourOf?.(id)).filter(Boolean));
  const fresh = colourOf ? unused.filter((s) => !lastColours.has(colourOf(s.ref.id))) : [];
  // When the close fits all share those colours, a little further down the list: still a fit, in another colour.
  const wider = colourOf && !fresh.length && lastColours.size
    ? sorted.filter((s) => s.score >= top - 2 * MARGIN && !recent.includes(s.ref.id) && !lastColours.has(colourOf(s.ref.id)))
    : [];
  const among = fresh.length ? fresh : wider.length ? wider : unused.length ? unused : pool.filter((s) => recent.indexOf(s.ref.id) === Math.max(...pool.map((p) => recent.indexOf(p.ref.id))));
  const weights = among.map((s) => Math.exp(1.4 * (s.score - top)));
  const sum = weights.reduce((a, b) => a + b, 0);
  let point = (hash(key) / 0x100000000) * sum;
  let picked = among[0]!;
  for (let i = 0; i < among.length; i++) {
    point -= weights[i]!;
    if (point < 0) {
      picked = among[i]!;
      break;
    }
  }
  const chosen = keptOne ?? picked;
  return { ref: chosen.ref, score: chosen.score, others: pool.filter((s) => s.ref.id !== chosen.ref.id).map((s) => ({ ref: s.ref, score: s.score })) };
}

/**
 * Which designs suit each kind of product: the library's coverage, thin where a domain has one or two. Where it is
 * thin the picker has nothing to vary among, so these are the kinds of design to collect next.
 */
export function coverage(designs: Pick<ThemeReference, 'id' | 'kind'>[], kind: ThemeReference['kind']): Record<Domain, string[]> {
  const out = Object.fromEntries(DOMAINS.map((d) => [d, [] as string[]])) as Record<Domain, string[]>;
  for (const design of designs) {
    if (design.kind !== kind) continue;
    for (const domain of DESIGN_LABELS[design.id]?.domains ?? []) out[domain].push(design.id);
  }
  return out;
}
