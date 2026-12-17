import { DIRECTIONS, directionById, type Direction } from './directions';
import { RECIPES, recipeById, type Recipe } from './recipes';
import { usedNotRead } from './sections';

/**
 * The design library, shared by the editor and the site's playground: for a
 * website or app, the direction (how it looks) and the recipe (what is on it),
 * chosen from the request's words, plus the kit every such project starts
 * with. Distilled from finished, professional sites (websites/_reports), so a
 * site gets one complete visual language instead of the average of all of
 * them, which is the generic look: navy, an indigo button, a purple glow.
 */

export { DIRECTIONS, directionById, type Direction } from './directions';
export { RECIPES, recipeById, type Recipe } from './recipes';
export { KIT_JSX, KIT_STATIC, KIT_TSX } from './kitFiles';
export { LOOKS, lookFor, portfolioStarter, PORTFOLIO_NEXT, type Look } from './starters';
export { componentName } from './jsx';
export { describeSignature, KIND_NAMES, landingDirection, landingHtml, landingKind, landingPhotoNotes, landingReact, photoQuery, placeholderTexts, planLanding, type Picture, sectionCatalog, signatureAttributes, signatureFor, tokensCss, type Signature, usedAtTheTable, usedNotRead } from './sections';
export { cleanWords, type SiteWords } from './siteWords';
export { SECTIONS_CSS } from './sectionStyles';
export { TOOL_CSS, TOOL_JS, toolCurrency, toolDirection, toolKind, toolNextSteps, toolPageFiles, toolPlace, type ToolKind } from './toolPage';
export { APP_FAMILIES, appFamily, briefColour, composeScheme, pickAppFamily, designMd, schemeCss, schemeNotes, type AppFamily, type AppFamilyId, type AppScheme } from './appFamilies';
export { contrast, hexOklch, oklchHex, readable, type Oklch } from './color';
export { APP_KIT_TSX, KIT_API } from './appKit';
export { APP_SECTIONS_TSX } from './appSections';
export { APP_WIDGETS_TSX } from './appWidgets';
export { DESK_LAYOUT_TSX, deskLayoutTsx, pickNav, type DeskNav, deskAppTs, deskHomeTsx, deskKitTsx, deskNotes, deskPageTsx, deskRouterTsx, deskSections, deskSiteTs, deskTagline, type DeskSection } from './deskFrame';
export { DASHBOARDS, dashboardTsx, pickDashboard, signalsOf, type DashboardId, type DashboardLayout, type DashboardPick } from './dashboards';
export { DESIGN_RECIPES, type DesignRecipe, type RecipeSlot } from './designRecipes';
export { recipeHomeTsx, recipeOf, recipeShape } from './recipeHome';
export { APP_MENU_TS, AUTH_SHELL_TSX, heroFor, landingAppTokens, LOOK_CSS, LOOK_DASHBOARD_TSX, LOOK_LOGIN_TSX, LOOK_SIGNUP_TSX, LOOKS_FOR, lookHomeTsx, lookLayoutTsx, lookSiteTs, landingKey, pickLanding, PART_SETS, FAMILY_PARTS, pickPartSet, partsKey, partsAttrs, type PartSet, type HeroKind, type LandingLayout, type LookStyle } from './appLook';
export { FONT_LIBRARY, fontFamily, fontHas, fontHrefs, fontLinkTags, fontsFor, fontsLine, type FontFamily, type FontKind, type FontSource, type FontUse } from './fonts';

/** What the pickers read: the playground's brief, or what the editor reads from a request. */
export interface DesignAsk {
  goal?: string;
  /** The idea, in the person's words. */
  idea: string;
  /** Landing page, portfolio, shop… */
  kind?: string;
  style?: string;
  theme?: string;
}

const STYLE_HINTS: Record<string, string[]> = {
  minimal: ['editorial-light', 'index-light', 'swiss-split', 'quiet-luxury', 'glass-dark', 'mono-app'],
  bold: ['kinetic-poster', 'studio-dark', 'cinema', 'glass-dark'],
  playful: ['bright-portfolio', 'playable-paper', 'warm-catalog'],
  corporate: ['editorial-light', 'swiss-split', 'warm-catalog', 'glass-dark'],
  editorial: ['quiet-luxury', 'index-light', 'editorial-light', 'kinetic-poster', 'studio-dark'],
  techy: ['console-dark', 'glass-dark', 'playable-paper'],
};

/** Words every request of a kind has: they say what is being made, not who it is for or how it should feel. */
const GENERIC = new Set(['portfolio', 'personal', 'personal portfolio', 'website', 'site', 'brand', 'business', 'app']);

/**
 * How well a request's words fit a list of tags: 3 for a phrase found, 2 for
 * a word. A tag matches as the start of a word ("architect" in "architecture",
 * "jewel" in "jewellery"), except a short one, which must be the whole word,
 * or "ai" would be found in "Aisha", "spa" in "space" and "tea" in "team".
 */
function score(text: string, tags: string[]): number {
  return tags.reduce((sum, tag) => {
    const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const found = new RegExp(`\\b${escaped}${tag.length <= 3 ? '\\b' : ''}`, 'i').test(text);
    return sum + (found ? (tag.includes(' ') ? 3 : 2) : 0);
  }, 0);
}

/** The recipe for a request: the page plan that fits what is being made. */
export function pickRecipe(ask: DesignAsk): Recipe {
  if (ask.goal === 'app' || ask.goal === 'ml') return recipeById('app')!;
  const text = `${ask.kind ?? ''} ${ask.idea}`;
  const kind = (ask.kind ?? '').toLowerCase();
  if (/portfolio/.test(kind)) return recipeById('portfolio')!;
  if (/shop/.test(kind)) return recipeById('shop')!;
  if (/event/.test(kind)) return recipeById('event')!;
  if (/business/.test(kind) && !/agency|studio/i.test(ask.idea)) {
    // A business site is the place-led recipe when it is about a venue, else the agency one.
    return score(ask.idea, recipeById('property')!.tags) >= score(ask.idea, recipeById('agency')!.tags) ? recipeById('property')! : recipeById('agency')!;
  }
  const ranked = RECIPES.filter((r) => r.id !== 'app')
    .map((r) => ({ r, s: score(text, r.tags) }))
    .sort((a, b) => b.s - a.s);
  return ranked[0]!.s > 0 ? ranked[0]!.r : recipeById('saas')!;
}

/** The looks for a page people use rather than read: plain working surfaces, never a showpiece. */
const TOOL_DIRECTIONS = ['mono-app', 'editorial-light', 'warm-catalog'];

/** A stable number for a text, so the same request keeps its look and different ones vary. */
function hash(text: string): number {
  let h = 0;
  for (const ch of text.trim().toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

/**
 * The direction for a request. The recipe's suitable directions come first;
 * the words, style and theme then pick among all of them, so a dark bakery or
 * a playful studio still gets a fitting look. With `vary`, directions that fit
 * about as well as the best one are chosen between by that text, so two
 * people asking for "a portfolio" do not get the same site.
 */
export function pickDirection(ask: DesignAsk, recipe: Recipe = pickRecipe(ask), vary?: string): Direction {
  const text = `${ask.kind ?? ''} ${ask.idea}`;
  const style = (ask.style ?? '').toLowerCase();
  const theme = (ask.theme ?? '').toLowerCase();
  const tool = usedNotRead(ask.idea);
  let words = 0;
  const ranked = DIRECTIONS.map((d) => {
    let s = score(text, d.tags);
    // How much the request says about this direction beyond what kind of site it is.
    const w = score(text, d.tags.filter((tag) => !GENERIC.has(tag)));
    words = Math.max(words, w);
    const place = recipe.directions.indexOf(d.id);
    if (place >= 0) s += recipe.even ? 4 : 6 - place * 2;
    const hinted = STYLE_HINTS[style]?.indexOf(d.id) ?? -1;
    if (hinted >= 0) s += 4 - hinted;
    if (theme && d.theme !== 'either') s += d.theme === theme ? 2 : -3;
    if (d.id === 'mono-app' && recipe.id !== 'app' && !tool) s -= 8;
    // A page used, not read (a calculator, a converter, the weather, a café's QR menu) wears a calm working look. As
    // a website it got the Cinema launch look: a 7-day weather page came out a dark movie poster with radial
    // gradients, its nav dark on dark and its search box squeezed beside a three-line caption (17 Dec).
    if (tool) s += TOOL_DIRECTIONS.includes(d.id) ? 6 : -20;
    return { d, s, w };
  }).sort((a, b) => b.s - a.s);
  const best = ranked[0]!;
  if (!vary) return best.d;
  // A request that names who it is for or what it is about ("an architect", "my restaurant") is chosen among the
  // directions made for that; one that only says how it should feel, among those close to the best; one that says
  // neither, among every direction the recipe suits.
  const close = words >= 2
    ? ranked.filter((r) => r.w >= 2 && r.s >= best.s - 3)
    : ranked.filter((r) => r.s > 0 && r.s >= best.s - (ask.style || ask.theme ? 2 : 4));
  return close.length ? close[hash(vary) % close.length]!.d : best.d;
}

const STYLE_WORDS: [string, RegExp][] = [
  ['minimal', /\b(?:minimal(?:ist)?|clean|simple|calm|quiet|understated)\b/i],
  ['bold', /\b(?:bold|striking|loud|edgy|brutalist|kinetic|daring|creative)\b/i],
  ['playful', /\b(?:playful|fun|friendly|colou?rful|cute|bright|cheerful)\b/i],
  ['corporate', /\b(?:corporate|professional|business-like|trustworthy|enterprise)\b/i],
  ['editorial', /\b(?:editorial|elegant|luxur(?:y|ious)|premium|classy|sophisticated|magazine|refined)\b/i],
  ['techy', /\b(?:techy|hacker|terminal|futuristic|neon|cyber(?:punk)?)\b/i],
];

/** What a request in plain words asks for, read the way the playground's onboarding would have asked it. */
export function readAsk(text: string): DesignAsk {
  const site = /\b(?:web\s*site|site|landing|home\s*page|portfolio|page|blog|shop|store)\b/i.test(text);
  const app = /\b(?:app|application|tracker|planner|todo|to-do|habit|notes|calculator|budget|journal)\b/i.test(text);
  const kind = /\b(?:portfolio|resume|cv|personal\s+(?:site|website|page)|about\s+me)\b/i.test(text)
    ? 'portfolio'
    : /\b(?:shop|store|e-?commerce|catalog(?:ue)?|products?\s+page)\b/i.test(text)
      ? 'shop'
      : /\b(?:event|conference|festival|meetup|summit|wedding|launch\s+party)\b/i.test(text)
        ? 'event'
        : undefined;
  // An app that also asks for "a simple landing page" is still an app: two or more things to do to its records (add,
  // edit, cancel…). On 21 Nov a pet salon's booking app was read as a website, got the SaaS launch recipe and its
  // Cinema direction (dark, a terminal mock-up, giant type), and was hand-written without the app's kit.
  const actions = new Set((text.match(/\b(?:add|edit|update|delete|remove|cancel|mark|reschedule|book|track|manage)\b/gi) ?? []).map((w) => w.toLowerCase()));
  return {
    goal: app && (!site || actions.size >= 2) ? 'app' : 'website',
    idea: text,
    kind,
    style: STYLE_WORDS.find(([, words]) => words.test(text))?.[0],
    theme: /\bdark\b/i.test(text) ? 'dark' : /\blight\b/i.test(text) ? 'light' : undefined,
  };
}

/** Where the kit lives in a project, for the two kinds of project it is added to. */
export interface KitLayout {
  /** How components import it: './kit/motion.jsx' for JavaScript projects, '../kit/motion' style paths for TypeScript. */
  ext: '.jsx' | '';
  /** The file that imports kit.css once. */
  main: string;
  /** The stylesheet that defines the tokens the kit reads. */
  tokens: string;
}

export const JSX_KIT: KitLayout = { ext: '.jsx', main: 'src/main.jsx', tokens: 'src/styles.css' };
export const TSX_KIT: KitLayout = { ext: '', main: 'src/main.tsx', tokens: 'src/index.css' };

/** How to use the kit, for the agent's instructions; the components and classes are the same in both kinds of project. */
export function kitApi(layout: KitLayout): string {
  const from = (name: string) => `src/kit/${name}${layout.ext}`;
  return `The kit (already in the project, in src/kit/; import from it and never rewrite or re-create these files):
- src/kit/kit.css is imported once in ${layout.main}. It reads your tokens: --bg, --ink, --accent, --on-accent, --line, --muted, so define those on :root in ${layout.tokens}.
- import { Lines, Reveal, Stagger, WordCycle, Marquee, CountUp, Pinned, Parallax, PointerTilt, useScrollProgress, useParallax, span, ease, ScrollHighlight, useInView } from ${from('motion')} (a relative path from the importing file)
  <Lines as="h1" lines={['Built to', <em>outlast</em>, 'trends.']} className="..." /> masked line reveal, one line per entry, staggered.
  <Reveal as="p" delay={120}>…</Reveal> fades and rises in on entering the view.  <Stagger className="grid">{cards}</Stagger> reveals children in turn.
  <WordCycle words={['homes','studios','cafés']} className="accent" /> cycles a word inside a sentence; the sentence reflows.
  <Marquee items={['Design','Build','Launch']} duration={28} reverse={false} /> an endless band; speeds up with scrolling.
  <CountUp to={240} format={(n) => Math.round(n) + '+'} /> counts up when seen.
  <Pinned height="260vh">{(p) => <Scene progress={p} />}</Pinned> a sticky full-screen scene driven by scroll progress p (0..1); span(p, a, b) maps part of it to 0..1 and ease() decelerates.
  <ScrollHighlight text="…" accent={['purpose']} /> words light up as it is read.
  <Parallax distance={80} className="ghost-numeral">01</Parallax> drifts with the scroll.  <PointerTilt max={1.6} shift={20}>{backdrop}</PointerTilt> tilts a hero toward the mouse.
- import { SiteNav, Frame, Timeline, EnquiryForm, Field, Choices, PillNav, Faq, StatStrip } from ${from('ui')}
  <SiteNav variant="bar" brand="Name" links={[{ href: '#work', label: 'Work' }]} cta={{ href: '#contact', label: 'Contact' }} /> the site's own nav: "bar" frosts after 40px of scroll, "tab" hangs from the top edge of a position:relative hero; the section on screen is marked; a full-screen menu on phones; its text reads light or dark by what is painted under it (over a photo, mark the section data-nav="dark"). Use it rather than PillNav unless the direction names PillNav.
  <Frame src="/img/a.jpg" alt="…" ratio="3 / 4" radius={4} drift={50} tone="saturate(.82)" scrim="bottom" caption="…" outside={<Card />} /> every image: zooms in when first seen, drifts with the scroll. Without src it is a crafted panel in the site's colours (fallback="ink|accent|stone|dusk"), marked for the owner's photo.
  <Timeline steps={[{ meta: '2024', title: '…', text: '…', highlight: true }]} align="alternate" /> alternating cards on a spine; one rail on phones.
  <EnquiryForm variant="line" fields={[{ name: 'name', label: 'Name', required: true }, { name: 'email', label: 'Email', type: 'email', required: true }, { name: 'message', label: 'Message', type: 'textarea' }]} choices={{ name: 'topic', label: 'About', options: ['…'] }} submitLabel="Send" success={{ title: '…', text: '…' }} /> checks the fields, keeps submissions in localStorage, then thanks the person ("box" for boxed fields).
  <PillNav brand="Name" links={[…]} cta={…} /> a floating pill nav, only when the direction asks for one.  <Faq items={[{ q, a }]} />  <StatStrip stats={[{ value: <CountUp to={12} />, label: 'Years' }]} /> (only real figures).
- import { StackSections, StackSection, HorizontalScroll } from ${from('scroll')}
  <StackSections tilt={25}><StackSection id="about" nav="dark" style={{ background: '#050505' }}>…</StackSection>…</StackSections> sections stick and the next slides over, turning from 25deg to flat; no overflow:hidden on an ancestor (use overflow-x: clip on body).
  <HorizontalScroll header={<h2>Work</h2>} counter itemWidth="clamp(280px, 30vw, 420px)">{cards}</HorizontalScroll> the section pins while its row slides sideways; a swipe row on phones.
- CSS classes: k-cells (1px hairline grid; set grid-template-columns), k-cta (pill button: <a className="k-cta">Book <i>→</i></a>; set --cta-bg and --cta-fg), k-wipe (hover fill), k-glass, k-grain (place inside a position:relative section), k-cue (scroll cue line), k-outline (outlined display text).
- Everything in the kit already honours prefers-reduced-motion.`;
}

/**
 * How to use the kit on a plain HTML page: the same classes as the React kit,
 * switched on by attributes, so the model writes markup and never the
 * reveal, nav or menu scripts it used to write and then debug for many steps.
 */
export function staticKitApi(): string {
  return `The kit (already in the project: css/kit.css and js/kit.js, linked from index.html; never edit those two files). Add the attributes and classes below and kit.js does the rest; without JavaScript everything still shows.
- Tokens: kit.css reads --bg, --ink, --accent, --on-accent, --line, --muted: define them on :root in css/style.css from the direction's palette.
- Motion: <h1 data-k-lines><span>Built to</span><span><em>outlast</em></span></h1> each child rises as a line.  <p data-k-reveal="120"> fades and rises in (a delay in ms).  <div data-k-stagger="90"> reveals its children in turn.  <div data-k-marquee="28" data-reverse><span>Design</span><span>Build</span></div> an endless band.  <span data-k-count="240" data-suffix="+">240+</span> counts up (real figures only).  <p data-k-highlight="purpose">…</p> words light up as it is read.  <span class="ghost" aria-hidden="true" data-k-parallax="80">01</span> drifts with the scroll.  <div data-k-tilt="1.6"> leans toward the mouse.
- Nav: <header class="k-site-nav k-site-nav-bar"><a class="k-site-brand" href="#top">Name</a><nav class="k-site-links" aria-label="Main"><a href="#work">Work</a>…</nav><a class="k-site-cta" href="#contact">Contact</a></header> frosts on scroll, reads light or dark by what is painted under it (over a photo, mark the section data-nav="dark"), marks the section on screen, and builds a full-screen phone menu from its own links: write no menu markup or menu script. "k-site-nav k-site-nav-tab" hangs from the top edge of a position:relative hero instead.
- Images: <figure class="k-frame"><div class="k-frame-clip" style="aspect-ratio:3/4;border-radius:4px"><img class="k-frame-img" src="…" alt="…" loading="lazy"></div></figure> zooms in when first seen. With no photo, put <div class="k-frame-fallback" data-tone="ink" role="img" aria-label="A place for a photo"><div class="k-grain"></div></div> in the clip (tones: ink, accent, stone, dusk).
- Timeline: <ol class="k-timeline k-timeline-alternate"><li class="k-step"><span class="k-step-node">01</span><div class="k-step-card"><span class="k-step-meta">2024</span><h3 class="k-step-title">…</h3><div class="k-step-text">…</div></div></li></ol> (add "highlight" to a step for the accent).
- Stacked sections: <div class="k-stack" data-tilt="25"><section class="k-stack-section" id="about" data-nav="dark"><div class="k-stack-panel" style="background:#050505">…</div></section>…</div> each sticks while the next slides over it; the body needs overflow-x: clip and no ancestor may have overflow: hidden.
- Sideways track: <section class="k-hs"><div class="k-hs-frame"><div class="k-hs-head"><h2>Work</h2></div><div class="k-hs-track" style="gap:24px;padding-inline:4vw"><div class="k-hs-item" style="width:clamp(280px,30vw,420px)">…</div>…</div></div></section> pins while the row slides; a swipe row on phones.
- Form: <form class="k-form k-form-line" data-k-enquiry data-success="Thank you.|We reply within two days."><fieldset class="k-choices"><legend>About</legend><label><input type="radio" name="topic" value="A">A</label>…</fieldset><div class="k-field k-field-line"><input id="f-email" name="email" type="email" required placeholder=" "><label for="f-email">Email</label></div>…<button class="k-form-submit" type="submit">Send</button></form> checks required and email fields, keeps a copy, then thanks the person ("k-form-box" and "k-field-box" for boxed fields).
- Pure CSS: k-cells (1px hairline grid), <a class="k-cta" href="#contact">Book <i>→</i></a> (pill with an arrow circle; set --cta-bg and --cta-fg), k-wipe (hover fill), k-glass, k-grain (inside a position:relative section), k-cue (scroll cue), k-outline (outlined display text), <div class="k-faq"><details><summary>Question</summary><div class="k-faq-a"><div>Answer</div></div></details></div>.`;
}
export { DESIGN_REFERENCES, referenceFor, referenceNotes, type DesignReference } from './references';
export { REFERENCE_THEMES, type ThemeReference } from './referenceThemes';
export { landingChoice, landingKindsOf, landingThemeFor, landingTouches, referenceScheme, setThemesOff, themeById, themeChoice, themeFor, themeLook, themeNotes, themeScore } from './referenceScheme';
export { DESIGN_LABELS, DOMAINS, MOODS, coverage, designMemory, fitOf, readBrief, rememberDesign, setDesignMemory, type DesignLabel, type DesignMemory, type Domain, type Mood, type Profile } from './director';
export { customerFacing, matchProduct, productColors, productFonts, productNotes, withProduct, type ProductMatch } from './productDesign';
