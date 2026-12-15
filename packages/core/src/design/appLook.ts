import type { AppFamilyId } from './appFamilies';

/**
 * The look of an app's own pages (its landing page, its frame, sign-in and sign-up, the dashboard), from 30 landing
 * pages and dashboards a person chose as the standard (docs/research/new_references): the hero proves the product with
 * cards floating off it, glass over a deep picture or a glow, one accent used boldly, very large type, pills. Five
 * styles, each a set of rules over the project's own colours and fonts (composeScheme), so no two apps look alike:
 *   material   Material 3 in the app's own colour: tonal surfaces from its accent, 28px and 16px corners, pills, no gradient
 *   glass      a deep gradient made from the ink and the accent, frosted cards on it, white type
 *   glow       near black, one soft glow of the accent behind the product
 *   canvas     a soft canvas with the hero in a big rounded frame, ink pill buttons, cards floating with a shadow
 *   editorial  warm paper, a headline that ends in italic serif, the product in an arch-topped frame
 * The plain black-on-white starter (a heading and a line of text) is gone. Everything is plain CSS on the colour
 * variables every React starter has, with fallbacks, so a business site's sign-in pages get it too.
 */

export type LookStyle = 'glass' | 'glow' | 'canvas' | 'editorial' | 'material';

/**
 * The styles each family wears well; one is picked per project. The first calm one (material, canvas or editorial) is
 * the family's own unless the brief asks for a loud look. Material 3 (the owner, 22 Nov: "modern and clean, material
 * kind of design with smooth and perfect edges") is the calm look of the app and desk families, in each app's own
 * colour and fonts, so no two look alike.
 */
export const LOOKS_FOR: Record<AppFamilyId, LookStyle[]> = {
  'soft-saas': ['material', 'canvas', 'glow'],
  'editorial-luxe': ['editorial', 'glass'],
  airy: ['material', 'glass', 'canvas'],
  night: ['glow', 'glass'],
  'warm-playful': ['material', 'canvas', 'editorial'],
  corporate: ['material', 'canvas', 'glass'],
  desk: ['material', 'canvas', 'editorial'],
};

/** The looks that are calm: the family's default unless the brief asks for neon, glass or glow. */
export const CALM_LOOKS: readonly LookStyle[] = ['material', 'canvas', 'editorial'];

/** src/styles/look.css. The style is the data-look attribute on <html> (canvas when there is none). */
export const LOOK_CSS = String.raw`/*
 * This app's look: its hero, frame, sign-in pages and cards. The style is data-look on <html> in index.html
 * (material, canvas, editorial, glass or glow); the colours and fonts are the tokens in index.css. Change those, not these rules.
 */
:root {
  --look-surface: var(--color-surface, color-mix(in oklab, var(--color-paper) 82%, white));
  --look-line: var(--color-line, color-mix(in oklab, var(--color-ink) 12%, transparent));
  --look-muted: var(--color-muted, color-mix(in oklab, var(--color-ink) 64%, var(--color-paper)));
  --look-on-accent: var(--color-on-accent, #ffffff);
  --look-radius: var(--radius-card, 18px);
  --look-serif: var(--font-serif, "Instrument Serif", Georgia, serif);
  --look-display: var(--font-display, inherit);
  /* The hero band of a dark style: deep, from the ink and the accent, so white type always reads on it. */
  /* The darkest colour of the app (--look-deep-base from index.css), else its ink deepened. */
  --look-deep: var(--look-deep-base, color-mix(in oklab, var(--color-ink) 70%, black));
  --look-hero-bg:
    radial-gradient(55% 75% at 78% 18%, color-mix(in oklab, var(--color-accent) 58%, black), transparent 72%),
    radial-gradient(45% 55% at 8% 96%, color-mix(in oklab, var(--color-accent) 34%, black), transparent 70%),
    linear-gradient(165deg, var(--look-deep), color-mix(in oklab, var(--look-deep) 70%, black));
  --look-hero-ink: #ffffff;
  --look-hero-muted: rgb(255 255 255 / 0.74);
  --look-key: color-mix(in oklab, var(--color-accent) 62%, white);
  --look-card: rgb(255 255 255 / 0.1);
  --look-card-line: rgb(255 255 255 / 0.22);
  --look-card-ink: #ffffff;
  --look-card-muted: rgb(255 255 255 / 0.72);
  --look-blur: blur(18px);
  --look-shadow: 0 24px 60px -24px rgb(0 0 0 / 0.55);
  --look-primary-bg: var(--color-accent);
  --look-primary-ink: var(--look-on-accent);
}

/* canvas, and the default: the hero in a rounded frame on a soft canvas, ink pill buttons, white floating cards. */
:root:not([data-look]),
[data-look="canvas"] {
  --look-hero-bg: var(--look-surface);
  --look-hero-ink: var(--color-ink);
  --look-hero-muted: var(--look-muted);
  --look-key: var(--color-accent-text);
  --look-card: var(--look-surface);
  --look-card-line: var(--look-line);
  --look-card-ink: var(--color-ink);
  --look-card-muted: var(--look-muted);
  --look-blur: none;
  --look-shadow: 0 1px 2px rgb(16 24 40 / 0.06), 0 22px 48px -22px rgb(16 24 40 / 0.28);
  --look-primary-bg: var(--color-ink);
  --look-primary-ink: var(--color-paper);
}

[data-look="glow"] {
  --look-hero-bg:
    radial-gradient(48% 42% at 50% 78%, color-mix(in oklab, var(--color-accent) 52%, black), transparent 72%),
    linear-gradient(180deg, var(--look-deep), color-mix(in oklab, var(--look-deep) 70%, black));
  --look-card: rgb(255 255 255 / 0.06);
  --look-card-line: rgb(255 255 255 / 0.13);
}

[data-look="editorial"] {
  --look-hero-bg: linear-gradient(180deg, var(--color-paper), color-mix(in oklab, var(--color-paper) 88%, var(--color-accent)));
  --look-hero-ink: var(--color-ink);
  --look-hero-muted: var(--look-muted);
  --look-key: var(--color-accent-text);
  --look-card: var(--look-surface);
  --look-card-line: var(--look-line);
  --look-card-ink: var(--color-ink);
  --look-card-muted: var(--look-muted);
  --look-blur: none;
  --look-shadow: 0 18px 40px -24px rgb(40 30 20 / 0.35);
  --look-primary-bg: var(--color-ink);
  --look-primary-ink: var(--color-paper);
}

/*
 * material: Material 3's way, in this app's own colour and fonts. Tonal surfaces made from its accent (one colour makes
 * the whole scheme, as Material You does), soft large corners (28px for big surfaces, 16px for cards), pill buttons and
 * a pill for the current item, a light lift instead of a deep shadow, and no gradient, glow or blur anywhere.
 */
[data-look="material"] {
  --md-tint: color-mix(in oklab, var(--color-accent) 5%, var(--color-paper));
  --md-container: color-mix(in oklab, var(--color-accent) 10%, var(--color-paper));
  --md-container-high: color-mix(in oklab, var(--color-accent) 15%, var(--color-paper));
  --md-secondary: color-mix(in oklab, var(--color-accent) 22%, var(--color-paper));
  --md-on-secondary: color-mix(in oklab, var(--color-accent) 42%, var(--color-ink));
  --md-outline: color-mix(in oklab, var(--color-ink) 26%, var(--color-paper));
  --look-hero-bg: var(--md-container);
  --look-hero-ink: var(--color-ink);
  --look-hero-muted: var(--look-muted);
  --look-key: var(--color-accent-text);
  --look-card: var(--look-surface);
  --look-card-line: transparent;
  --look-card-ink: var(--color-ink);
  --look-card-muted: var(--look-muted);
  --look-blur: none;
  --look-shadow: 0 1px 2px rgb(0 0 0 / 0.1), 0 2px 6px 2px rgb(0 0 0 / 0.05);
  --look-primary-bg: var(--color-accent);
  --look-primary-ink: var(--look-on-accent);
  --look-radius: 16px;
}

@layer components {
  .look-band { background: var(--look-hero-bg); color: var(--look-hero-ink); }
  .look-band .look-quiet { color: var(--look-hero-muted); }
  :root:not([data-look]) .look-hero, [data-look="canvas"] .look-hero {
    margin: 12px; border-radius: calc(var(--look-radius) * 1.6); box-shadow: 0 1px 0 var(--look-line), 0 30px 80px -50px rgb(16 24 40 / 0.35);
  }
  .look-hero { position: relative; overflow: hidden; }

  /* The header: a band of the hero's colour (dark styles), a frame of its own (canvas), or plain paper (editorial). */
  .look-header { position: relative; z-index: 2; }
  /* On the first page of a dark style, the header lies over the hero, in its colours. */
  [data-look="glass"] .look-header-home, [data-look="glow"] .look-header-home { position: absolute; inset: 0 0 auto; color: var(--look-hero-ink); }
  [data-look="glass"] .look-header-home .look-btn.look-quiet-btn, [data-look="glow"] .look-header-home .look-btn.look-quiet-btn { color: var(--look-hero-ink); }
  .look-nav { display: flex; flex-wrap: wrap; gap: 4px; padding: 4px; border-radius: 999px; background: var(--look-card); border: 1px solid var(--look-card-line); -webkit-backdrop-filter: var(--look-blur); backdrop-filter: var(--look-blur); }
  .look-nav a, .look-nav button { padding: 6px 14px; border-radius: 999px; color: var(--look-hero-muted); font-size: 0.875rem; }
  .look-nav a:hover, .look-nav button:hover { color: var(--look-hero-ink); }
  .look-nav a[aria-current="page"] { background: var(--look-hero-ink); color: var(--look-deep); font-weight: 600; }
  :root:not([data-look]) .look-nav a[aria-current="page"], [data-look="canvas"] .look-nav a[aria-current="page"], [data-look="editorial"] .look-nav a[aria-current="page"] { background: var(--color-ink); color: var(--color-paper); }

  .look-eyebrow { display: inline-flex; align-items: center; gap: 8px; padding: 5px 12px; border-radius: 999px; border: 1px solid var(--look-card-line); background: var(--look-card); color: var(--look-hero-muted); font-size: 0.75rem; letter-spacing: 0.08em; text-transform: uppercase; -webkit-backdrop-filter: var(--look-blur); backdrop-filter: var(--look-blur); }
  .look-title { font-family: var(--look-display); font-size: clamp(2.6rem, 6.4vw, 5.6rem); line-height: 0.98; letter-spacing: -0.035em; text-wrap: balance; }
  .look-title .look-key { color: var(--look-key); }
  [data-look="editorial"] .look-title .look-key, [data-look="glass"] .look-title .look-key { font-family: var(--look-serif); font-style: italic; font-weight: 400; letter-spacing: -0.01em; color: inherit; }

  .look-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; padding: 0 22px; border-radius: 999px; background: var(--look-primary-bg); color: var(--look-primary-ink); font-weight: 600; transition: transform 0.15s ease, opacity 0.15s ease; }
  .look-btn:hover { opacity: 0.92; transform: translateY(-1px); }
  .look-btn.look-quiet-btn { background: transparent; color: var(--look-hero-ink); border: 1px solid var(--look-card-line); }
  .look-btn:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 3px; }

  /* Cards on the hero: frosted on the dark styles, white and lifted on the light ones. */
  .look-card { background: var(--look-card); color: var(--look-card-ink); border: 1px solid var(--look-card-line); border-radius: var(--look-radius); box-shadow: var(--look-shadow); -webkit-backdrop-filter: var(--look-blur); backdrop-filter: var(--look-blur); }
  .look-card .look-quiet { color: var(--look-card-muted); }

  /* The product as proof: a browser frame with cards floating off its corners. */
  .look-proof { position: relative; max-width: 980px; margin-inline: auto; }
  .look-frame { border-radius: calc(var(--look-radius) + 6px); padding: 10px; }
  .look-frame-bar { display: flex; gap: 6px; padding: 4px 6px 10px; }
  .look-frame-bar span { width: 9px; height: 9px; border-radius: 999px; background: var(--look-card-line); }
  .look-screen { border-radius: var(--look-radius); background: var(--color-paper); color: var(--color-ink); padding: 18px; }
  [data-look="editorial"] .look-frame { border-radius: 999px 999px var(--look-radius) var(--look-radius); padding-top: 48px; }
  .look-float { position: absolute; z-index: 1; padding: 14px 16px; min-width: 190px; }
  .look-float-a { left: -36px; bottom: 18%; transform: rotate(-4deg); }
  .look-float-b { right: -30px; top: 14%; transform: rotate(3deg); }
  @media (max-width: 760px) {
    .look-float { position: static; transform: none; margin-top: 12px; }
  }

  /* Features in a bento: one wide card, the rest square. */
  .look-bento { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); }
  @media (min-width: 900px) {
    .look-bento { grid-template-columns: 2fr 1fr 1fr; }
    .look-bento > :first-child { grid-row: span 2; }
    .look-bento > :nth-child(4):last-child { grid-column: span 2; }
  }
  .look-icon { display: inline-grid; place-items: center; width: 42px; height: 42px; border-radius: 12px; background: color-mix(in oklab, var(--color-accent) 16%, transparent); color: var(--color-accent-text); }
  .look-step-n { font-family: var(--look-display); font-size: 0.8rem; letter-spacing: 0.1em; color: var(--look-muted); }

  /* Sign-in and sign-up: the form on one side, the picture of the product on the other. */
  .look-auth { display: grid; min-height: calc(100svh - 72px); }
  @media (min-width: 900px) { .look-auth { grid-template-columns: minmax(420px, 1fr) 1.15fr; } }
  .look-auth-form { display: flex; flex-direction: column; justify-content: flex-start; padding: clamp(24px, 6vw, 72px); }
  @media (min-width: 900px) { .look-auth-form { justify-content: center; } }
  .look-auth-phone { margin: 12px 12px 0; border-radius: calc(var(--look-radius) * 1.2); padding: 20px 22px; }
  @media (min-width: 900px) { .look-auth-phone { display: none; } }
  .look-auth-side { display: none; position: relative; margin: 12px; border-radius: calc(var(--look-radius) * 1.6); padding: clamp(28px, 4vw, 56px); overflow: hidden; }
  @media (min-width: 900px) { .look-auth-side { display: flex; flex-direction: column; justify-content: space-between; } }
  /* Solid, as every quiet surface (the owner's rule: no gradients). */
  :root:not([data-look]) .look-auth-side, [data-look="canvas"] .look-auth-side { background: color-mix(in oklab, var(--color-accent) 10%, var(--look-surface)); }
  .look-field { display: grid; gap: 6px; font-size: 0.875rem; font-weight: 500; }
  .look-field input { min-height: 46px; border-radius: 12px; border: 1px solid var(--color-line-strong, color-mix(in oklab, var(--color-ink) 28%, transparent)); background: var(--look-surface); padding: 0 14px; font-size: 1rem; color: var(--color-ink); }
  .look-field input:focus { outline: 2px solid var(--color-accent); outline-offset: 1px; border-color: transparent; }

  /* The signed-in app's frame (AppShell in widgets.tsx): its side panel in the look's band, the pages on paper. */
  .look-app-side { display: flex; flex-direction: column; gap: 14px; padding: 16px 16px 12px; }
  @media (min-width: 768px) { .look-app-side { position: sticky; top: 0; height: 100svh; gap: 28px; padding: 28px 18px 20px; } }
  :root:not([data-look]) .look-app-side, [data-look="canvas"] .look-app-side, [data-look="editorial"] .look-app-side { border-right: 1px solid var(--look-line); }
  .look-app-nav { display: flex; gap: 4px; margin: 0 -4px; padding: 0 4px 2px; overflow-x: auto; }
  @media (min-width: 768px) { .look-app-nav { flex-direction: column; overflow: visible; } }
  .look-app-nav a { display: flex; align-items: center; gap: 10px; padding: 9px 12px; border-radius: 12px; white-space: nowrap; font-size: 0.9rem; color: var(--look-hero-muted); transition: background 0.15s ease, color 0.15s ease; }
  .look-app-nav a:hover { color: var(--look-hero-ink); background: color-mix(in oklab, currentColor 9%, transparent); }
  .look-app-nav a[aria-current="page"] { background: var(--look-hero-ink); color: var(--look-deep); font-weight: 600; }
  :root:not([data-look]) .look-app-nav a[aria-current="page"], [data-look="canvas"] .look-app-nav a[aria-current="page"], [data-look="editorial"] .look-app-nav a[aria-current="page"] { background: var(--color-ink); color: var(--color-paper); }
  .look-app-dot { flex: none; width: 7px; height: 7px; border-radius: 999px; background: currentColor; opacity: 0.5; }
  .look-app-nav a[aria-current="page"] .look-app-dot { background: var(--color-accent); opacity: 1; }
  .look-app-foot { display: none; }
  @media (min-width: 768px) { .look-app-foot { display: grid; gap: 12px; margin-top: auto; padding-top: 18px; border-top: 1px solid var(--look-card-line); } }
  .look-app-avatar { display: inline-grid; flex: none; place-items: center; width: 34px; height: 34px; border-radius: 999px; background: var(--color-accent); color: var(--look-on-accent); font-size: 0.875rem; font-weight: 600; }

  .look-footer { border-top: 1px solid var(--look-line); }
  [data-look="glass"] .look-footer, [data-look="glow"] .look-footer { border-top: 0; }

  /* The sections (src/components/sections.tsx). */
  .look-beam { position: absolute; top: 0; bottom: 0; left: 64%; width: 3px; background: linear-gradient(180deg, transparent, color-mix(in oklab, var(--color-accent) 75%, white) 58%, transparent 96%); box-shadow: 0 0 46px 14px color-mix(in oklab, var(--color-accent) 42%, transparent); pointer-events: none; display: none; }
  [data-look="glass"] .look-beam { display: block; }
  @media (max-width: 760px) { [data-look="glass"] .look-beam { display: none; } }
  .look-glow { position: absolute; inset: 6% 4% -12%; background: radial-gradient(closest-side, color-mix(in oklab, var(--color-accent) 58%, transparent), transparent); filter: blur(46px); opacity: 0.9; pointer-events: none; }
  .look-proof > .look-frame { position: relative; z-index: 1; }
  .look-float-c { right: -24px; bottom: 6%; transform: rotate(-3deg); }
  .look-split { box-shadow: 0 1px 0 var(--look-line), 0 40px 90px -60px rgb(20 20 30 / 0.45); border: 1px solid var(--look-line); }
  .look-arch { border-radius: 999px 999px var(--look-radius) var(--look-radius); box-shadow: var(--look-shadow); }
  /* Solid, as every surface (the owner's rule): the place for the business's own photo until it is set. */
  .look-arch-fill { background: color-mix(in oklab, var(--color-accent) 16%, var(--color-paper)); }
  .look-eyebrow-page { border-color: var(--look-line); background: var(--look-surface); color: var(--look-muted); -webkit-backdrop-filter: none; backdrop-filter: none; }
  .look-steps-line { display: none; position: absolute; top: 28px; left: 18%; right: 18%; border-top: 2px dashed var(--look-line); }
  @media (min-width: 640px) { .look-steps-line { display: block; } }
  .look-popular { background: var(--look-deep); color: #ffffff; }
  .look-popular .look-quiet { color: rgb(255 255 255 / 0.72); }
  .look-popular .look-key { color: color-mix(in oklab, var(--color-accent) 62%, white); }
  .look-popular .look-btn { background: var(--color-accent); color: var(--look-on-accent); box-shadow: 0 10px 30px -8px color-mix(in oklab, var(--color-accent) 70%, transparent); }
  .look-popular .look-btn.look-quiet-btn { background: transparent; color: #ffffff; border-color: rgb(255 255 255 / 0.3); box-shadow: none; }
  .look-cta { background: var(--color-accent); color: var(--look-on-accent); }
  .look-cta .look-btn { background: var(--color-ink); color: var(--color-paper); }
  .look-cta-card { position: absolute; z-index: 0; width: 160px; padding: 12px 14px; border-radius: 16px; background: var(--look-surface); color: var(--color-ink); box-shadow: 0 20px 40px -20px rgb(0 0 0 / 0.4); }
  .look-wordmark { margin: 40px 0 0; padding: 0 16px; font-family: var(--look-display); font-size: clamp(4rem, 17vw, 15rem); line-height: 0.8; letter-spacing: -0.05em; white-space: nowrap; overflow: hidden; opacity: 0.92; }

  /* The chips of a hero's picture. */
  .look-chip { width: fit-content; padding: 8px 14px; border-radius: 999px; background: var(--look-surface); color: var(--color-ink); font-size: 0.9rem; font-weight: 600; box-shadow: 0 1px 2px rgb(16 24 40 / 0.08); }

  /* Material 3. */
  [data-look="material"] .look-hero { margin: 12px; border-radius: 28px; }
  [data-look="material"] .look-nav { background: var(--md-container-high); border-color: transparent; }
  [data-look="material"] .look-nav a[aria-current="page"] { background: var(--md-secondary); color: var(--md-on-secondary); }
  [data-look="material"] .look-btn { min-height: 44px; padding: 0 24px; font-weight: 600; letter-spacing: 0.01em; transition: background-color 0.2s ease, box-shadow 0.2s ease; }
  [data-look="material"] .look-btn:hover { transform: none; opacity: 1; background: color-mix(in oklab, var(--look-primary-bg) 88%, var(--look-primary-ink)); box-shadow: var(--look-shadow); }
  [data-look="material"] .look-btn.look-quiet-btn { border: 1px solid var(--md-outline); color: var(--color-accent-text); }
  [data-look="material"] .look-btn.look-quiet-btn:hover { background: color-mix(in oklab, var(--color-accent) 8%, transparent); box-shadow: none; }
  [data-look="material"] .look-eyebrow { background: var(--md-secondary); color: var(--md-on-secondary); border-color: transparent; letter-spacing: 0.04em; }
  [data-look="material"] .look-card { border-radius: 16px; }
  [data-look="material"] .look-frame { border-radius: 28px; }
  [data-look="material"] .look-screen { border-radius: 20px; }
  [data-look="material"] .look-arch { border-radius: 28px; box-shadow: none; }
  [data-look="material"] .look-arch-fill { background: var(--md-secondary); }
  [data-look="material"] .look-float { transform: none; }
  [data-look="material"] .look-glow, [data-look="material"] .look-beam { display: none; }
  [data-look="material"] .look-icon { border-radius: 16px; background: var(--md-secondary); color: var(--md-on-secondary); }
  [data-look="material"] .look-auth-side, [data-look="material"] .look-auth-phone { background: var(--md-container); border-radius: 28px; }
  [data-look="material"] .look-field input { border-color: var(--md-outline); background: transparent; }
  [data-look="material"] .look-app-side { background: var(--md-tint); }
  @media (min-width: 768px) { [data-look="material"] .look-app-side { border-right: 0; } }
  [data-look="material"] .look-app-nav a { border-radius: 999px; padding: 10px 16px; }
  [data-look="material"] .look-app-nav a:hover { background: color-mix(in oklab, var(--color-ink) 8%, transparent); }
  [data-look="material"] .look-app-nav a[aria-current="page"] { background: var(--md-secondary); color: var(--md-on-secondary); }
  [data-look="material"] .look-app-nav a[aria-current="page"] .look-app-dot { background: var(--md-on-secondary); }
  [data-look="material"] .look-popular { background: var(--color-accent); color: var(--look-on-accent); }
  [data-look="material"] .look-popular .look-quiet { color: color-mix(in oklab, var(--look-on-accent) 78%, transparent); }
  [data-look="material"] .look-popular .look-key { color: var(--look-on-accent); }
  [data-look="material"] .look-popular .look-btn { background: var(--look-on-accent); color: var(--color-accent-text); box-shadow: none; }
  [data-look="material"] .look-cta { background: var(--md-container-high); color: var(--color-ink); border-radius: 28px; }
  [data-look="material"] .look-cta .look-btn { background: var(--color-accent); color: var(--look-on-accent); }
  [data-look="material"] .look-cta-card { border-radius: 16px; box-shadow: var(--look-shadow); }
  [data-look="material"] .look-footer { border-top: 0; background: var(--md-tint); }
}

/*
 * The family's set of parts (data-tiles and data-cards on <html>, from PART_SETS): one anatomy for every figure tile
 * and one surface for every card and panel in the app, so the parts match each other and differ from family to family
 * (the owner, 28 Nov: "the components are the same every time").
 */
/* Tiles: icon on the left of the figure, in a row. */
[data-tiles="inline"] .kpi { display: grid; grid-template-columns: auto minmax(0, 1fr); column-gap: 14px; align-items: center; }
[data-tiles="inline"] .kpi-icon { grid-row: span 3; margin: 0; width: 44px; height: 44px; border-radius: 999px; }
[data-tiles="inline"] .kpi-value { margin-top: 0; font-size: 1.6rem; }
/* Tiles: the figure first and large, its name under it, the icon small and quiet in the corner. */
[data-tiles="figure"] .kpi { display: flex; flex-direction: column; }
[data-tiles="figure"] .kpi-value { order: -1; margin-top: 0; font-size: 2.6rem; line-height: 1; }
[data-tiles="figure"] .kpi-label { margin-top: 10px; }
[data-tiles="figure"] .kpi-icon { position: absolute; top: 16px; right: 16px; margin: 0; background: transparent; opacity: 0.55; }
/* Tiles: flat, no border or shadow, a rule of the accent down the left. */
[data-tiles="rule"] .kpi { border: 0; box-shadow: none; background: var(--color-surface-2); border-left: 3px solid var(--color-accent); border-radius: 12px; }
[data-tiles="rule"] .kpi-icon { display: none; }
/* Cards and panels: a soft lift and no border. */
[data-cards="lift"] .card, [data-cards="lift"] .panel { border-color: transparent; box-shadow: 0 1px 2px color-mix(in oklab, var(--color-ink) 6%, transparent), 0 8px 24px -12px color-mix(in oklab, var(--color-ink) 18%, transparent); }
/* Cards and panels: filled with the second surface, no border, no shadow. */
[data-cards="fill"] .card, [data-cards="fill"] .panel { border-color: transparent; box-shadow: none; background: var(--color-surface-2); }
/* Cards and panels: a hairline only, no shadow. */
[data-cards="line"] .card, [data-cards="line"] .panel { box-shadow: none; }
/* Buttons: one shape for all of them, the kit's and the desk's main action alike. */
[data-buttons="pill"] .btn { border-radius: 999px; }
[data-buttons="rounded"] .btn { border-radius: 12px; }
[data-buttons="square"] .btn { border-radius: 8px; }
/* Tables: striped rows, or hairlines only (the default). */
[data-tables="striped"] .records-table tbody tr:nth-child(even) > td { background: color-mix(in oklab, var(--color-surface-2) 70%, transparent); }
[data-tables="striped"] .records-table tbody tr > td:first-child { border-radius: 8px 0 0 8px; }
[data-tables="striped"] .records-table tbody tr > td:last-child { border-radius: 0 8px 8px 0; }
/* Badges and status pills: a soft tint (the default), an outline in their colour, a dot before the word, or a square tag. */
[data-badges="outline"] .kit-badge, [data-badges="outline"] .kit-pill { background: transparent; box-shadow: inset 0 0 0 1px color-mix(in oklab, currentColor 45%, transparent); }
[data-badges="dot"] .kit-badge, [data-badges="dot"] .kit-pill { background: transparent; padding-inline: 0; gap: 6px; }
[data-badges="dot"] .kit-badge::before, [data-badges="dot"] .kit-pill::before { content: ''; width: 7px; height: 7px; border-radius: 999px; background: currentColor; flex: none; }
[data-badges="square"] .kit-badge, [data-badges="square"] .kit-pill { border-radius: 6px; }
/* Form fields: a box (the default), filled with the second surface, or an underline only. */
[data-fields="filled"] .kit-field { background: var(--color-surface-2); border-color: transparent; }
[data-fields="filled"] .kit-field:hover { border-color: var(--color-line); }
[data-fields="line"] .kit-field { border-width: 0 0 1px; border-radius: 0; background: transparent; padding-inline: 2px; }
[data-fields="line"] .kit-field:focus { outline: none; border-bottom: 2px solid var(--color-accent); }

/*
 * A reference design's own shape (designDna.ts): the current page in the menu, the menu's darkness, tiles that are
 * tinted, led by one in the accent or boxless, a large title and the app in a rounded panel.
 */
[data-active="ink"] .desk-link[aria-current="page"] { background: var(--color-ink); color: var(--color-paper); box-shadow: none; }
[data-active="accent"] .desk-link[aria-current="page"] { background: var(--color-accent); color: var(--color-on-accent); }
[data-active="tint"] .desk-link[aria-current="page"] { background: var(--color-accent-soft); color: var(--color-accent-text); box-shadow: none; }
/* A dark side panel or rail whatever the page is: its own tokens, so everything in it follows. */
[data-side="dark"] .desk-side { --color-paper: #15161b; --color-surface: #15161b; --color-surface-2: #262933; --color-ink: #f5f6f8; --color-muted: #a7abb7; --color-line: #2b2e38; --color-card-line: #2b2e38; --color-accent-soft: #2a2d38; --color-accent-text: #ffffff; color: var(--color-ink); color-scheme: dark; }
/* Tiles: each its own pale colour, from the design's chart colours. */
[data-tiles="tint"] .kpi, [data-tiles="tint"] .part { border-color: transparent; box-shadow: none; }
[data-tiles="tint"] :is(.kpi, .part):nth-child(4n+1) { background: color-mix(in srgb, var(--color-chart-1) 20%, var(--color-surface)); }
[data-tiles="tint"] :is(.kpi, .part):nth-child(4n+2) { background: color-mix(in srgb, var(--color-chart-2) 20%, var(--color-surface)); }
[data-tiles="tint"] :is(.kpi, .part):nth-child(4n+3) { background: color-mix(in srgb, var(--color-chart-3) 20%, var(--color-surface)); }
[data-tiles="tint"] :is(.kpi, .part):nth-child(4n+4) { background: color-mix(in srgb, var(--color-chart-4) 20%, var(--color-surface)); }
[data-tiles="tint"] .kpi-icon { background: var(--color-surface); color: var(--color-ink); }
/* Tiles: the first one solid accent, the rest plain. */
[data-tiles="lead"] :is(.kpi, .part):first-child { --color-surface: var(--color-accent); --color-ink: var(--color-on-accent); --color-muted: color-mix(in srgb, var(--color-on-accent) 80%, var(--color-accent)); --color-accent-soft: color-mix(in srgb, var(--color-on-accent) 18%, var(--color-accent)); --color-accent-text: var(--color-on-accent); background: var(--color-accent); border-color: transparent; }
/* Tiles: no boxes, the numbers large on the page with a hairline between them. */
[data-tiles="strip"] .kpi { background: transparent; border: 0; border-left: 1px solid var(--color-line); border-radius: 0; box-shadow: none; padding-block: 4px; }
[data-tiles="strip"] .kpi:first-child { border-left: 0; padding-left: 0; }
[data-tiles="strip"] .kpi-icon { display: none; }
[data-tiles="strip"] .kpi-value { margin-top: 6px; font-size: 2.9rem; line-height: 1; }
@media (max-width: 1279px) { [data-tiles="strip"] .kpi:nth-child(odd) { border-left: 0; padding-left: 0; } }
/* Tiles: the icons each in a colour of their own. */
[data-tiles="chip"] .kpi:nth-child(4n+2) .kpi-icon { background: color-mix(in srgb, var(--color-chart-2) 18%, var(--color-surface)); color: color-mix(in srgb, var(--color-chart-2) 60%, var(--color-ink)); }
[data-tiles="chip"] .kpi:nth-child(4n+3) .kpi-icon { background: color-mix(in srgb, var(--color-chart-3) 18%, var(--color-surface)); color: color-mix(in srgb, var(--color-chart-3) 60%, var(--color-ink)); }
[data-tiles="chip"] .kpi:nth-child(4n+4) .kpi-icon { background: color-mix(in srgb, var(--color-chart-4) 18%, var(--color-surface)); color: color-mix(in srgb, var(--color-chart-4) 60%, var(--color-ink)); }
/* A large greeting of a title. */
[data-title="large"] .desk-head h1 { font-size: clamp(2rem, 4.2vw, 3rem); letter-spacing: -0.02em; }
/* The whole app in one rounded panel on a backdrop. */
@media (min-width: 768px) {
  [data-shell="on"] body { background: color-mix(in srgb, var(--color-accent) 22%, var(--color-surface-2)); }
  [data-shell="on"] .desk-app { margin: 16px; min-height: calc(100svh - 32px); border-radius: 28px; overflow: clip; box-shadow: 0 30px 60px -36px color-mix(in srgb, var(--color-ink) 45%, transparent); }
  [data-shell="on"] .desk-side > div { top: 16px; height: calc(100svh - 32px); }
}
`;

/** Each family's set of parts: how its figure tiles, cards, buttons, tables, badges and fields look, the same on every page. */
export interface PartSet {
  tiles: 'chip' | 'inline' | 'figure' | 'rule' | 'tint' | 'lead' | 'strip';
  cards: 'line' | 'lift' | 'fill';
  buttons: 'pill' | 'rounded' | 'square';
  tables: 'lines' | 'striped';
  badges: 'soft' | 'outline' | 'dot' | 'square';
  fields: 'box' | 'filled' | 'line';
}

/**
 * The parts that suit each family, the first of each its usual one. A project gets one of each, from its name and away
 * from the last two sets given on this computer (pickPartSet), so two booking apps of one family no longer match part
 * for part (the owner, 28 Nov: "the components are the same every time").
 */
export const FAMILY_PARTS: Record<string, { [K in keyof PartSet]: PartSet[K][] }> = {
  desk: { tiles: ['chip', 'inline', 'rule'], cards: ['line', 'lift'], buttons: ['rounded', 'square'], tables: ['lines', 'striped'], badges: ['soft', 'outline', 'square'], fields: ['box', 'filled'] },
  'soft-saas': { tiles: ['inline', 'chip', 'figure'], cards: ['lift', 'line'], buttons: ['rounded', 'pill'], tables: ['lines', 'striped'], badges: ['soft', 'dot'], fields: ['box', 'filled'] },
  'editorial-luxe': { tiles: ['figure', 'rule'], cards: ['line', 'fill'], buttons: ['square', 'pill'], tables: ['lines'], badges: ['outline', 'dot'], fields: ['line', 'box'] },
  airy: { tiles: ['figure', 'inline'], cards: ['lift', 'line'], buttons: ['pill', 'rounded'], tables: ['striped', 'lines'], badges: ['soft', 'dot'], fields: ['filled', 'box'] },
  night: { tiles: ['rule', 'figure', 'inline'], cards: ['fill', 'line'], buttons: ['rounded', 'pill'], tables: ['striped', 'lines'], badges: ['soft', 'outline'], fields: ['filled', 'box'] },
  'warm-playful': { tiles: ['inline', 'chip'], cards: ['fill', 'lift'], buttons: ['pill', 'rounded'], tables: ['striped', 'lines'], badges: ['soft', 'dot'], fields: ['filled', 'box'] },
  corporate: { tiles: ['rule', 'chip', 'inline'], cards: ['line', 'lift'], buttons: ['square', 'rounded'], tables: ['striped', 'lines'], badges: ['square', 'soft', 'outline'], fields: ['box', 'line'] },
};

const PART_KEYS: (keyof PartSet)[] = ['tiles', 'cards', 'buttons', 'tables', 'badges', 'fields'];

/** Each family's usual set: the first part of each kind. */
export const PART_SETS: Record<string, PartSet> = Object.fromEntries(
  Object.entries(FAMILY_PARTS).map(([family, options]) => [family, Object.fromEntries(PART_KEYS.map((key) => [key, options[key][0]])) as unknown as PartSet]),
);

/** A part set as one word for the history: chip-line-rounded-lines-soft-box. */
export const partsKey = (parts: PartSet): string => PART_KEYS.map((key) => parts[key]).join('-');

/** The <html> attributes that switch a part set on (look.css). */
export const partsAttrs = (parts: PartSet): string => PART_KEYS.map((key) => `data-${key}="${parts[key]}"`).join(' ');

/**
 * One part of each kind for this project: chosen from its name (the same name gives the same set), among the parts
 * that suit its family, and never one of the last two sets given (the next choice in turn is taken instead).
 */
export function pickPartSet(family: string, seed: string, recent: string[] = []): PartSet {
  const options = FAMILY_PARTS[family] ?? FAMILY_PARTS.desk!;
  let hash = 2166136261;
  for (const ch of seed.toLowerCase()) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619) >>> 0;
  // Mixed, so every bit depends on every letter (the lowest bit alone gave six names one frame).
  hash = (hash ^ (hash >>> 16)) >>> 0;
  hash = Math.imul(hash, 0x85ebca6b) >>> 0;
  hash = (hash ^ (hash >>> 13)) >>> 0;
  const avoid = new Set(recent.slice(0, 2));
  // Combinations in a fixed order from the seed's starting point: the first one not given lately.
  const sizes = PART_KEYS.map((key) => options[key].length);
  const total = sizes.reduce((a, b) => a * b, 1);
  for (let step = 0; step < total; step++) {
    let n = (hash + step * 7919) % total;
    const parts = {} as Record<keyof PartSet, string>;
    PART_KEYS.forEach((key, i) => {
      parts[key] = options[key][n % sizes[i]!]!;
      n = Math.floor(n / sizes[i]!);
    });
    if (!avoid.has(partsKey(parts as unknown as PartSet))) return parts as unknown as PartSet;
  }
  return PART_SETS[family] ?? PART_SETS.desk!;
}

/**
 * The roles the kit, the widgets and the look use that a business site's own stylesheet (the landing library's) does
 * not have, made from its colours: so a full-stack app whose home page is a designed site gets the same dashboard,
 * sign-in pages and records pages, in that site's palette. Status colours lean towards the ink, so they read on a light
 * page and a dark one alike.
 */
export const landingAppTokens = (theme: 'light' | 'dark') => `
:root {
  --look-deep-base: ${theme === 'dark' ? 'color-mix(in oklab, var(--bg) 80%, black)' : 'color-mix(in oklab, var(--ink) 70%, black)'};
}
/* The app's own pages (dashboard, sign-in, records) use these too: made from the site's tokens above. */
@theme inline {
  --color-surface-2: color-mix(in oklab, var(--ink) 8%, var(--bg));
  --color-line-strong: color-mix(in oklab, var(--ink) 34%, var(--bg));
  --color-card-line: var(--line);
  --color-accent-soft: color-mix(in oklab, var(--accent) 15%, var(--bg));
  --color-success: color-mix(in oklab, #16a34a 62%, var(--ink));
  --color-warning: color-mix(in oklab, #d97706 62%, var(--ink));
  --color-danger: color-mix(in oklab, #dc2626 62%, var(--ink));
  --color-chart-1: var(--accent);
  --color-chart-2: color-mix(in oklab, #2f7dd1 80%, var(--ink));
  --color-chart-3: color-mix(in oklab, #c2410c 80%, var(--ink));
  --color-chart-4: color-mix(in oklab, #15803d 80%, var(--ink));
  --color-chart-5: color-mix(in oklab, #7c3aed 80%, var(--ink));
  --radius-card: var(--radius, 18px);
  --shadow-card: 0 1px 2px rgb(0 0 0 / 0.06), 0 10px 28px -14px rgb(0 0 0 / 0.18);
}
@layer utilities {
  .font-display { font-family: var(--font-display), system-ui, sans-serif; }
}
`;

/** One short word or two of a headline, for the key word's treatment: the last word, without its full stop. */
function splitTitle(title: string): [string, string] {
  const words = title.trim().replace(/[.!]+$/, '').split(/\s+/);
  if (words.length < 3) return [title.trim(), ''];
  const key = words.slice(-1).join(' ');
  return [words.slice(0, -1).join(' '), key];
}

const NOT_A_THING = /^(?:app|apps|application|tracker|manager|planner|hub|pro|desk|studio|book|board|kit|tool|tools|online|my|the|a|an|your|daily|simple|smart|mini|lite|plus|web|site|dashboard|portal|system|platform|organiser|organizer|log|keeper|journal|list|space|base|box|jar|bin|vault|bank|shelf|binder|folder|center|centre|corner|nest|cloud|go|now|ai)$/i;

/** "Notes App" → notes, "Habit Tracker" → habits, "Recipe Box" → recipes: what the app keeps, for its hero's drawing. */
export function thingOf(name: string, description: string): { one: string; many: string } {
  const plural = (word: string) => (/(?:s|x|ch|sh)$/i.test(word) ? `${word}es` : /[^aeiou]y$/i.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`);
  const single = (word: string) => (/ies$/i.test(word) ? `${word.slice(0, -3)}y` : /(?:ss|us|is)$/i.test(word) ? word : word.replace(/(?:(?<=(?:x|ch|sh))es|s)$/i, ''));
  const verb = /\b(?:track|tracks|tracking|manage|manages|managing|log|logs|logging|organi[sz]e|keep|keeps|save|saves|plan|plans|collect|collects|store|stores|sell|sells|book|books|share|shares|write|writes|record|records|list|lists|find|finds)\s+(?:(?:your|my|their|the|all|daily|every|new|own|team's|family's)\s+)*([a-z]{3,}s)\b/i.exec(description);
  if (verb && !NOT_A_THING.test(verb[1]!)) return { one: single(verb[1]!.toLowerCase()), many: verb[1]!.toLowerCase() };
  const as = (word: string) => {
    const w = word.toLowerCase();
    return /s$/.test(w) && !/(?:ss|us|is)$/.test(w) ? { one: single(w), many: w } : { one: w, many: plural(w) };
  };
  // "Students and monthly fees for a tuition teacher" → students (22 Nov: it read "Items").
  const leading = /^\s*(?:(?:the|your|my|our)\s+)?([a-z]{3,}s)\b/i.exec(description);
  if (leading && !NOT_A_THING.test(leading[1]!) && !UNCOUNTED.test(leading[1]!) && !/(?:ss|us|is)$/i.test(leading[1]!)) return as(leading[1]!);
  // "a money tracker with budgets, goals…" → budgets (21 Nov: it read "Items").
  const kept = /\bwith\s+(?:(?:your|my|their|its|daily|simple|smart)\s+)*([a-z]{3,}s)\b/i.exec(description);
  if (kept && !NOT_A_THING.test(kept[1]!) && !UNCOUNTED.test(kept[1]!)) return as(kept[1]!);
  // "a task board", "a habit tracker", "Notes App": the word before the kind of app (21 Nov: "Taskbloom" read
  // "Taskblooms", the brand name taken for the thing).
  const kind = /\b([a-z]{3,})\s+(?:tracker|manager|planner|board|log|list|app|organi[sz]er|journal|keeper|box|book|hub|desk)\b/i.exec(`${description} ${name}`);
  if (kind && !NOT_A_THING.test(kind[1]!) && !UNCOUNTED.test(kind[1]!)) return as(kind[1]!);
  // A name of words people use ("Recipe Box", "Notes"), never a coined brand on its own ("Vault", "Taskbloom").
  const words = name.split(/[\s-]+/).filter((w) => /^[a-z]{3,}$/i.test(w) && !NOT_A_THING.test(w));
  const last = words.at(-1);
  if (!last || (words.length === 1 && name.trim().split(/\s+/).length === 1 && !new RegExp(`\\b${last}`, 'i').test(description))) return { one: 'item', many: 'items' };
  return as(last);
}

/** Words that do not count ("money", "time", "small teams"): never the thing an app keeps. */
const UNCOUNTED = /^(?:money|time|cash|spending|progress|work|stuff|data|info|information|teams?|people|friends|families|users|customers|clients|small|personal|simple)$/i;

/** The hero's drawing of this app: its own sections and words, small believable figures, marked a preview. */
export function previewOf(name: string, description: string, accounts: boolean) {
  const { one, many } = thingOf(name, description);
  const Many = many[0]!.toUpperCase() + many.slice(1);
  return {
    menu: ['Home', Many, 'This week', accounts ? 'Account' : 'Settings'],
    figures: [
      { label: Many, value: '24', delta: '+5 this week' },
      { label: 'This week', value: '5', delta: '+2 on last week' },
      { label: 'Done', value: '18', delta: '3 to go' },
      { label: 'Waiting', value: '3', delta: '1 due today' },
    ],
    chart: `${Many} over the year`,
    list: [`A new ${one} added`, `Two ${many} done today`, `One ${one} waiting on you`, 'Your week at a glance'],
  };
}

/** src/data/site.ts for an app with a designed landing page: every word of the page in one place, to rewrite for the brief. */
export function lookSiteTs(name: string, description: string, accounts: boolean, customerFacing = false, photo?: { src: string; alt: string }): string {
  const preview = previewOf(name, description, accounts);
  const short = description.trim().replace(/[.!]+$/, '');
  const words = short.split(/\s+/).length;
  const asTitle = words >= 3 && words <= 6 ? short : name;
  const [title, key] = splitTitle(asTitle);
  const site = {
    name,
    description,
    nav: [{ to: '/', label: 'Home' }],
    hero: {
      // The name over a short promise; a long description is the line under the name instead.
      eyebrow: asTitle === name ? undefined : name,
      title,
      key,
      sub:
        asTitle === name
          ? description
          : accounts
            ? 'Create your account in a minute; what you add stays yours, on any screen.'
            : 'It opens in any browser, on any screen, with nothing to install.',
      primary: customerFacing ? { label: 'Book a visit', to: '/' } : accounts ? { label: 'Create your account', to: '/signup' } : { label: 'Get started', to: '/' },
      secondary: customerFacing ? { label: 'See services and prices', to: '/' } : accounts ? { label: 'Sign in', to: '/login' } : undefined,
      // The business's own photo: its file in public/ (e.g. /salon.jpg) and what it shows. Empty, site.art is drawn.
      image: photo ?? { src: '', alt: '' },
    },
    // A business people book (a salon, a clinic, a restaurant): what its customers get from these pages, said plainly
    // and true of the app itself; no made-up praise, ratings or years (22 Nov: a pet salon read like a SaaS site).
    features: customerFacing
      ? [
          { title: 'Book in a minute', text: 'Pick a service and a time that suits you.' },
          { title: 'Prices upfront', text: 'Every service with its price, before you come.' },
          { title: 'Change or cancel', text: 'Move or cancel a visit yourself.' },
          { title: 'Find us easily', text: 'Where we are, how to reach us, and our hours.' },
        ]
      : accounts
      ? [
          { title: 'Yours, behind your own sign-in', text: 'Everything you add is kept with your account, and nobody else can see it or change it.' },
          { title: 'Saved as you go', text: 'Every change is stored straight away, so it is there next time.' },
          { title: 'On any screen', text: 'The same app on a phone, a tablet or a laptop.' },
          { title: 'Quick to use', text: 'The main things are one or two taps away.' },
        ]
      : [
          { title: 'Nothing to install', text: 'It opens in the browser, ready to use.' },
          { title: 'On any screen', text: 'The same app on a phone, a tablet or a laptop.' },
          { title: 'Quick to use', text: 'The main things are one or two taps away.' },
          { title: 'Made to grow', text: 'New parts fit in without starting again.' },
        ],
    steps: customerFacing
      ? [
          { title: 'Pick a service', text: 'With its price and how long it takes.' },
          { title: 'Choose a time', text: 'Any free slot that suits you.' },
          { title: 'See you there', text: 'Your booking is kept; change it any time.' },
        ]
      : accounts
      ? [
          { title: 'Create your account', text: 'An email and a password, or Google.' },
          { title: 'Add your first one', text: 'It takes a few seconds.' },
          { title: 'See it all in one place', text: 'Come back any time; it is all there.' },
        ]
      : [
          { title: 'Open it', text: 'In any browser.' },
          { title: 'Use it', text: 'The main things come first.' },
          { title: 'Come back any time', text: 'It is always one link away.' },
        ],
    cta: customerFacing ? { title: 'Ready for a visit?', label: 'Book a visit', to: '/' } : accounts ? { title: 'Ready when you are.', label: 'Create your account', to: '/signup' } : { title: 'Ready when you are.', label: 'Get started', to: '/' },
    preview,
    // What the drawn picture of the hero lists when there is no photo: a day's times for a place people book, else
    // the app's own latest happenings.
    art: customerFacing
      ? { title: 'Pick a time', rows: [{ label: '10:00', value: 'Free' }, { label: '11:30', value: 'Booked' }, { label: '14:00', value: 'Free' }, { label: '16:30', value: 'Free' }] }
      : { title: preview.menu[2]!, rows: preview.list.map((label, i) => ({ label, value: ['New', 'Done', 'Waiting', 'Open'][i] ?? 'Open' })) },
  };
  return `/**
 * Every word of the site in one place: the name, the navigation and the landing page (hero, features, steps, the
 * closing call to action). Rewrite the words for what this app is for, and keep every key and its shape: Layout reads
 * nav (add a { to, label } for each page), Home reads hero, features, steps, cta, preview and art. preview and art
 * are the hero's drawings of the product: name this app's own sections, figures and latest events in them (no invented
 * customers, prices or ratings; the drawings say "Preview" or "Example").
 */
export const site = ${JSON.stringify(site, null, 2)};
`;
}

/** client/src/data/app.ts: the signed-in app's sections, in its side panel and on its dashboard. */
export const APP_MENU_TS = `/**
 * The signed-in app's sections, in the order of its side panel (AppShell in src/components/widgets.tsx) and on the
 * dashboard: add_resource adds each records page here. A page listed here opens in the app's frame when signed in.
 * A records page also names its list in the API and its fields, so the dashboard shows the person's real records:
 * title (what each is called), amount (a number to add up), group (a choice to break them down by), date (when).
 */
export interface AppSection {
  to: string;
  label: string;
  api?: string;
  title?: string;
  amount?: string;
  group?: string;
  date?: string;
}

export const appSections: AppSection[] = [
  { to: '/dashboard', label: 'Overview' },
];
`;

/** The app's frame: the header (a pill navigation on the hero's band), the page, a designed footer; signed in, AppShell. */
export function lookLayoutTsx(accounts: boolean): string {
  return String.raw`import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { BigFooter } from './sections';
import { site } from '../data/site';
` +
    (accounts ? "import { AppShell } from './widgets';\nimport { appSections } from '../data/app';\nimport { useAuth } from '../lib/auth';\n" : '') +
    String.raw`
/** The frame every page shares: the header on the hero's band, the page, the footer. */
export function Layout() {
` +
    (accounts ? '  const { user, signOut } = useAuth();\n' : '') +
    String.raw`  const { pathname } = useLocation();
  const home = pathname === '/';
` +
    (accounts
      ? String.raw`  // The signed-in app has a frame of its own: the side panel with its sections, and no landing header or footer.
  if (user && appSections.some((section) => pathname === section.to || pathname.startsWith(section.to + '/'))) {
    return (
      <AppShell brand={site.name} sections={appSections} account={user.name || user.email} onSignOut={() => void signOut()}>
        <Outlet />
      </AppShell>
    );
  }
`
      : '') +
    String.raw`  return (
    <div className="relative flex min-h-svh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-ink focus:px-4 focus:py-2 focus:text-paper">
        Skip to content
      </a>
      <header className={'look-header ' + (home ? 'look-header-home' : 'look-band')}>
        <nav aria-label="Main" className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
          <Link to="/" className="font-display text-lg font-semibold">
            {site.name}
          </Link>
          {/* The pills only when there is somewhere to go: a lone "Home" looked unfinished. */}
          {(site.nav.length > 1` +
    (accounts ? ' || !!user' : '') +
    String.raw`) && (
            <div className="look-nav">
              {site.nav.map((item) => (
                <NavLink key={item.to} to={item.to} end>
                  {item.label}
                </NavLink>
              ))}
` +
    (accounts
      ? String.raw`              {user && <NavLink to="/dashboard">Dashboard</NavLink>}
            </div>
          )}
          <div className="flex items-center gap-2">
            {user ? (
              <button type="button" onClick={() => void signOut()} className="look-btn look-quiet-btn">
                Sign out
              </button>
            ) : (
              <>
                <Link to="/login" className="look-btn look-quiet-btn">
                  Sign in
                </Link>
                <Link to="/signup" className="look-btn">
                  Create account
                </Link>
              </>
            )}
          </div>
`
      : String.raw`            </div>
          )}
`) +
    String.raw`        </nav>
      </header>
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      {home ? (
      <BigFooter
        name={site.name}
        description={site.description}
        columns={[
          { title: 'Explore', links: site.nav },` +
    (accounts ? String.raw`
          { title: 'Account', links: [{ label: 'Sign in', to: '/login' }, { label: 'Create account', to: '/signup' }] },` : '') +
    String.raw`
        ]}
      />
      ) : (
        <footer className="look-footer px-5 py-6 text-center text-sm text-muted">
          {site.name} · {site.description}
        </footer>
      )}
    </div>
  );
}
`;
}

/** The hero each look opens with, and the one for apps that control things (devices, rooms, a home). */
export type HeroKind = 'glass-kpi' | 'product-glow' | 'floating' | 'split' | 'editorial' | 'minimal';

export function heroFor(look: LookStyle, brief: string, customerFacing = false, pattern = ''): HeroKind {
  if (/\b(?:smart home|home automation|devices?|thermostat|iot|lights?|rooms?|appliances?|sensors?)\b/i.test(brief)) return 'split';
  // A business customers visit or book (a salon, a clinic, a restaurant): its first screen is about it, with a picture
  // and its next step, never a drawing of a software dashboard (22 Nov: a pet salon looked like a SaaS site).
  if (customerFacing) return 'editorial';
  // The landing pattern the design knowledge recommends for this kind of product: a story for a course or a cause,
  // one calm column for a personal tool, the product's dashboard only where the product is its data.
  if (/storytelling|social proof|trust|testimonial|community/i.test(pattern)) return 'editorial';
  if (/minimal|single column|simple/i.test(pattern)) return 'minimal';
  return look === 'glass' ? 'glass-kpi' : look === 'glow' ? 'product-glow' : look === 'editorial' ? 'editorial' : 'floating';
}

const HERO_CALL: Record<HeroKind, string> = {
  'glass-kpi': '<HeroGlassKpi hero={hero} preview={site.preview} />',
  'product-glow': '<HeroProductGlow hero={hero} brand={site.name} preview={site.preview} />',
  floating: '<HeroFloatingCards hero={hero} brand={site.name} preview={site.preview} />',
  split: '<HeroSplitControl hero={hero} />',
  editorial: '<HeroEditorial hero={hero} image={hero.image} art={site.art} points={features} pick={{ label: features[0]!.title, title: steps[0]!.title, note: steps[0]!.text }} />',
  minimal: '<HeroMinimal hero={hero} points={features} />',
};

const HERO_NAME: Record<HeroKind, string> = {
  'glass-kpi': 'HeroGlassKpi',
  'product-glow': 'HeroProductGlow',
  floating: 'HeroFloatingCards',
  split: 'HeroSplitControl',
  editorial: 'HeroEditorial',
  minimal: 'HeroMinimal',
};

/**
 * How a landing page lays its words out after the hero (the owner, 28 Nov: every one came out hero, bento, three steps,
 * panel). Each part has its own designs in sections.tsx; the facts strip says only what is true of any such app.
 */
export interface LandingLayout {
  features: 'bento' | 'rows' | 'grid';
  steps: 'row' | 'timeline';
  cta: 'panel' | 'band';
  facts?: readonly string[];
}

const DEFAULT_LANDING: LandingLayout = { features: 'bento', steps: 'row', cta: 'panel' };
const FEATURES_PART = { bento: 'FeatureBento', rows: 'FeatureRows', grid: 'FeatureGrid' } as const;
const STEPS_PART = { row: 'Steps', timeline: 'StepsTimeline' } as const;
const CTA_PART = { panel: 'CtaPanel', band: 'CtaBand' } as const;

/** A short name for a layout, to remember what was given lately. */
export const landingKey = (l: LandingLayout) => `${l.features}-${l.steps}-${l.cta}`;

/**
 * The layout for this landing page: a business people visit gets rows (each thing it offers given room) or a quiet grid,
 * a timeline for how a visit goes and a band to book; a product gets any of the three feature designs. Among those that
 * fit, the project's own seed decides, away from the last two given. True facts only: kept on this device for a front
 * end, an account for an app with sign-in, and that it works on a phone.
 */
export function pickLanding(customerFacing: boolean, accounts: boolean, frontEnd: boolean, seed: string, recent: string[] = []): LandingLayout {
  const all: LandingLayout[] = [];
  for (const features of customerFacing ? (['rows', 'grid'] as const) : (['bento', 'rows', 'grid'] as const)) {
    for (const steps of ['row', 'timeline'] as const) {
      for (const cta of customerFacing ? (['band', 'panel'] as const) : (['panel', 'band'] as const)) all.push({ features, steps, cta });
    }
  }
  const fresh = all.filter((l) => !recent.slice(0, 2).includes(landingKey(l)));
  const pool = fresh.length ? fresh : all;
  const h = [...`landing:${seed}`].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
  const chosen = pool[h % pool.length]!;
  const facts = ['Works on your phone and computer', accounts ? 'Your own account, from anywhere' : frontEnd ? 'Kept on this device' : '', 'Opens in your browser'].filter(Boolean);
  // The strip only where the hero leaves room for it: a product page, every other time.
  return { ...chosen, facts: !customerFacing && h % 2 === 0 ? facts : undefined };
}

/** The landing page: the look's hero with the product as proof, then its features, how it works and the next step. */
export function lookHomeTsx(accounts: boolean, hero: HeroKind = 'floating', layout: LandingLayout = DEFAULT_LANDING): string {
  const parts = [FEATURES_PART[layout.features], STEPS_PART[layout.steps], CTA_PART[layout.cta], ...(layout.facts?.length ? ['FactStrip'] : [])];
  return (
    "import { useEffect, useState } from 'react';\n".slice(0, accounts ? undefined : 0) +
    (accounts ? "import { api } from '../lib/api';\nimport type { HealthAnswer } from '../shared/api';\n" : '') +
    `import { ${[...parts, HERO_NAME[hero]].sort().join(', ')} } from '../components/sections';\n` +
    "import { site } from '../data/site';\n" +
    String.raw`
/**
 * The first page, made of the sections in src/components/sections.tsx with the words from src/data/site.ts. The hero
 * draws the product (sample figures, not data); show the app's own screens there as they are built.
 */
export function Home() {
` +
    (accounts
      ? String.raw`  // Whether the API and its database answer: the proof the two halves are wired (said only when they do not).
  const [problem, setProblem] = useState('');
  useEffect(() => {
    api<HealthAnswer>('/health')
      .then((health) => setProblem(health.ok && health.database === 'connected' ? '' : 'The API answers, but its database is not ready yet.'))
      .catch((error: Error) => setProblem('The API is not reachable: ' + error.message));
  }, []);
`
      : '') +
    String.raw`  const { hero, features, steps, cta } = site;
  return (
    <>
      ` +
    HERO_CALL[hero] +
    (accounts
      ? String.raw`
      {problem && (
        <p role="status" className="mx-auto mt-4 max-w-6xl px-5 text-sm text-danger">
          {problem}
        </p>
      )}`
      : '') +
    (layout.facts?.length ? `\n      <FactStrip facts={${JSON.stringify(layout.facts)}} />` : '') +
    `\n      <${FEATURES_PART[layout.features]} eyebrow="Why it helps" title="What it does for you" features={features} />` +
    `\n      <${STEPS_PART[layout.steps]} title="How it works" steps={steps} />` +
    `\n      <${CTA_PART[layout.cta]} title={cta.title} action={{ label: cta.label, to: cta.to }} />` +
    String.raw`
    </>
  );
}
`
  );
}

/** Sign-in and sign-up share this: the form on one side, the product's picture on the other. */
export const AUTH_SHELL_TSX = String.raw`import type { ReactNode } from 'react';
import { site } from '../data/site';

/** The sign-in and sign-up pages: the form on the left, the app's own band with a word about it on the right. */
export function AuthShell({ title, lede, children, aside }: { title: string; lede: string; children: ReactNode; aside: ReactNode }) {
  return (
    <div className="look-auth">
      <div className="look-band look-auth-phone">
        <p className="font-display text-lg">{site.name}</p>
        <p className="look-quiet mt-1 text-sm">{site.description}</p>
      </div>
      <section className="look-auth-form">
        <div className="mx-auto w-full max-w-sm">
          <h1 className="font-display text-4xl tracking-tight">{title}</h1>
          <p className="mt-2 text-ink/70">{lede}</p>
          <div className="mt-8">{children}</div>
        </div>
      </section>
      <aside className="look-band look-auth-side" aria-label={site.name}>
        <span className="look-eyebrow self-start">{site.name}</span>
        <div>
          <p className="look-title max-w-xl text-5xl">{site.description}</p>
          <div className="look-card mt-10 max-w-sm p-5">{aside}</div>
        </div>
      </aside>
    </div>
  );
}
`;

const FORM_PARTS = String.raw`        {error && (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}`;

/** The sign-in page in the look. Same behaviour as before: email and password, or Google, then back where it was asked. */
export const LOOK_LOGIN_TSX = String.raw`import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { AuthShell } from '../components/AuthShell';
import { GoogleButton } from '../components/GoogleButton';
import { useAuth } from '../lib/auth';

/** Sign in with email and password, or Google when it is set up, then back to the page that asked for it. */
export function Login() {
  const { signIn, signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const back = (location.state as { from?: string } | null)?.from ?? '/dashboard';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const attempt = async (signInNow: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await signInNow();
      navigate(back, { replace: true });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not sign in. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void attempt(() => signIn(email, password));
  };

  return (
    <AuthShell
      title="Welcome back"
      lede="Sign in to pick up where you left off."
      aside={
        <>
          <p className="text-sm font-semibold">Everything where you left it</p>
          <p className="look-quiet mt-1 text-sm">Your account keeps what you add, on any screen.</p>
        </>
      }
    >
      <GoogleButton onCredential={(credential) => void attempt(() => signInWithGoogle(credential))} />
      <form onSubmit={submit} className="mt-4 grid gap-4" noValidate>
        <label className="look-field">
          Email
          <input type="email" name="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
        </label>
        <label className="look-field">
          Password
          <input type="password" name="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
        </label>
` + FORM_PARTS + String.raw`
        <button type="submit" disabled={busy} className="look-btn w-full disabled:opacity-60">
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <p className="mt-6 text-sm text-ink/70">
        New here?{' '}
        <Link to="/signup" className="font-medium text-accent-text hover:underline">
          Create an account
        </Link>
      </p>
    </AuthShell>
  );
}
`;

/** The sign-up page in the look. */
export const LOOK_SIGNUP_TSX = String.raw`import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { AuthShell } from '../components/AuthShell';
import { GoogleButton } from '../components/GoogleButton';
import { useAuth } from '../lib/auth';

/** Create an account with a name, email and password (or Google), signed in straight after. */
export function Signup() {
  const { signUp, signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const attempt = async (signUpNow: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await signUpNow();
      navigate('/dashboard', { replace: true });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not create the account. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void attempt(() => signUp(name, email, password));
  };

  return (
    <AuthShell
      title="Create your account"
      lede="It takes a minute; you are signed in straight after."
      aside={
        <>
          <p className="text-sm font-semibold">Yours alone</p>
          <p className="look-quiet mt-1 text-sm">What you add is kept with your account, and nobody else can see it.</p>
        </>
      }
    >
      <GoogleButton onCredential={(credential) => void attempt(() => signInWithGoogle(credential))} />
      <form onSubmit={submit} className="mt-4 grid gap-4" noValidate>
        <label className="look-field">
          Name
          <input name="name" autoComplete="name" required value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="look-field">
          Email
          <input type="email" name="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
        </label>
        <label className="look-field">
          Password
          <input type="password" name="password" autoComplete="new-password" required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} />
          <span className="text-xs font-normal text-ink/60">At least 8 characters.</span>
        </label>
` + FORM_PARTS + String.raw`
        <button type="submit" disabled={busy} className="look-btn w-full disabled:opacity-60">
          {busy ? 'Creating your account…' : 'Create account'}
        </button>
      </form>
      <p className="mt-6 text-sm text-ink/70">
        Have an account?{' '}
        <Link to="/login" className="font-medium text-accent-text hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
`;

/**
 * The signed-in start page: the dashboard frame with tiles, a forecast, a ring, a ranking, a calendar and tasks, so the
 * app looks finished from its first sign-in. The figures are a sample, and say so; the app's own replace them.
 */
export const LOOK_DASHBOARD_TSX = String.raw`import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Card, Pill } from '../components/ui';
import { AreaChart, DashboardShell, Donut, KpiTile, MiniCalendar, RankedList, TaskList } from '../components/widgets';
import { appSections, type AppSection } from '../data/app';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { ListAnswer } from '../shared/api';

/**
 * The signed-in start page, in the app's frame (AppShell). Once the app has records pages (src/data/app.ts, which
 * add_resource fills in), it shows the person's own records: a tile each with its count and trend, the weeks, a
 * breakdown, the latest and a calendar. Before that, a sample of the layout, marked so.
 */

type Item = Record<string, unknown> & { id: string; createdAt?: string };

const RECORDS = appSections.filter((section) => section.api);
const WEEKS = 8;
const WEEK = 7 * 24 * 60 * 60 * 1000;

/** When a record happened: its own date field, else when it was added. */
function timeOf(item: Item, field?: string): number {
  const raw = (field ? item[field] : undefined) ?? item.createdAt;
  return Date.parse(String(raw ?? ''));
}

/** How many a week, oldest first, the last WEEKS weeks. */
function perWeek(items: Item[], field?: string): number[] {
  const counts: number[] = Array.from({ length: WEEKS }, () => 0);
  const now = Date.now();
  for (const item of items) {
    const ago = Math.floor((now - timeOf(item, field)) / WEEK);
    if (ago >= 0 && ago < WEEKS) counts[WEEKS - 1 - ago] = (counts[WEEKS - 1 - ago] ?? 0) + 1;
  }
  return counts;
}

function thisMonth(items: Item[], field?: string): Item[] {
  const now = new Date();
  return items.filter((item) => {
    const at = new Date(timeOf(item, field));
    return at.getFullYear() === now.getFullYear() && at.getMonth() === now.getMonth();
  });
}

const number = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 2 });
const nameOf = (item: Item, section: AppSection) => String((section.title ? item[section.title] : undefined) ?? item.title ?? item.name ?? 'Untitled');
const sumOf = (items: Item[], field: string) => items.reduce((total, item) => total + (Number(item[field]) || 0), 0);
/** A field's name as words: spentOn, "spent on". */
const words = (field: string) => field.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
const dayOf = (time: number) => new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export function Dashboard() {
  const { user } = useAuth();
  const first = user?.name?.split(' ')[0] ?? '';
  const title = first ? 'Good to see you, ' + first : 'Overview';
  const here = useLocation().pathname;
  const pages = appSections.filter((section) => section.to !== here);
  const [lists, setLists] = useState<Record<string, Item[]> | undefined>(undefined);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    if (!RECORDS.length) return;
    const controller = new AbortController();
    Promise.all(RECORDS.map(async (section) => [section.to, (await api<ListAnswer<Item>>(section.api!, { signal: controller.signal })).data] as const))
      .then((pairs) => setLists(Object.fromEntries(pairs)))
      .catch((error: Error) => {
        if (!controller.signal.aborted) setProblem(error.message);
      });
    return () => controller.abort();
  }, []);

  if (!RECORDS.length) return <SampleDashboard title={title} pages={pages} />;

  const items = (section: AppSection) => lists?.[section.to] ?? [];
  const grouped = RECORDS.find((section) => section.group);
  const groups = new Map<string, number>();
  for (const item of grouped ? items(grouped) : []) {
    const key = String(item[grouped!.group!] ?? 'Other');
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  const latest = RECORDS.flatMap((section) => items(section).map((item) => ({ item, section, at: timeOf(item) })))
    .filter((entry) => !Number.isNaN(entry.at))
    .sort((a, b) => b.at - a.at)
    .slice(0, 6);
  const days = RECORDS.flatMap((section) => thisMonth(items(section), section.date).map((item) => new Date(timeOf(item, section.date)).getDate()));
  const labels = [7, 5, 3, 1, 0].map((ago) => (ago === 0 ? 'This week' : dayOf(Date.now() - ago * WEEK)));
  const others = pages.filter((section) => !section.api);

  // A tile for each kind of record, then, while there is room in the row, more of the first one's real figures.
  const tiles: { label: string; value: string; note: string; to: string; trend?: number[] }[] = RECORDS.map((section) => {
    const all = items(section);
    return {
      label: section.label,
      value: number(all.length),
      note: section.amount ? number(sumOf(thisMonth(all, section.date), section.amount)) + ' this month' : perWeek(all, section.date)[WEEKS - 1] + ' this week',
      to: section.to,
      trend: perWeek(all, section.date).slice(-7),
    };
  });
  const lead = RECORDS[0]!;
  const leadItems = items(lead);
  if (lead.amount) {
    tiles.push({ label: 'Total ' + words(lead.amount), value: number(sumOf(leadItems, lead.amount)), note: 'All ' + lead.label.toLowerCase(), to: lead.to });
  }
  tiles.push({ label: 'This week', value: number(perWeek(leadItems, lead.date)[WEEKS - 1] ?? 0), note: lead.label + ', last week ' + (perWeek(leadItems, lead.date)[WEEKS - 2] ?? 0), to: lead.to });
  const top = [...groups].sort((a, b) => b[1] - a[1])[0];
  if (grouped && top) {
    tiles.push({ label: 'Most often', value: top[0], note: top[1] + ' of ' + items(grouped).length + ' ' + grouped.label.toLowerCase(), to: grouped.to });
  }
  tiles.splice(4);

  return (
    <DashboardShell title={title}>
      {problem && (
        <p role="alert" className="mb-4 rounded-card border border-card-line bg-surface p-4 text-sm text-danger">
          Your records did not load: {problem}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-busy={!lists}>
        {tiles.map((tile) => (
          <Link key={tile.label} to={tile.to} className="block rounded-card transition hover:-translate-y-0.5">
            <KpiTile label={tile.label} value={lists ? tile.value : '…'} note={lists ? tile.note : 'Loading…'} trend={tile.trend} />
          </Link>
        ))}
      </div>
      {others.length > 0 && (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {others.map((section) => (
            <Link key={section.to} to={section.to} className="rounded-card border border-card-line bg-surface p-5 font-semibold text-ink shadow-card">
              {section.label}
            </Link>
          ))}
        </div>
      )}
      <div className="mt-4 grid gap-4 xl:grid-cols-[1.7fr_1fr]">
        <Card>
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-ink">The last {WEEKS} weeks</h2>
            <span className="text-xs text-muted">Added a week</span>
          </div>
          <div className="mt-4">
            <AreaChart labels={labels} series={RECORDS.map((section) => ({ name: section.label, values: perWeek(items(section), section.date) }))} />
          </div>
        </Card>
        <Card>
          {grouped ? (
            <>
              <h2 className="font-semibold text-ink">
                {grouped.label} by {grouped.group}
              </h2>
              <div className="mt-4">
                {groups.size ? (
                  <Donut label={grouped.label + ' by ' + grouped.group} total={number(items(grouped).length)} parts={[...groups].map(([name, value]) => ({ name, value }))} />
                ) : (
                  <p className="text-sm text-muted">Nothing to break down yet.</p>
                )}
              </div>
            </>
          ) : (
            <>
              <h2 className="font-semibold text-ink">Most added</h2>
              <div className="mt-4">
                <RankedList items={RECORDS.map((section) => ({ name: section.label, value: items(section).length }))} />
              </div>
            </>
          )}
        </Card>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <h2 className="font-semibold text-ink">Latest</h2>
          {latest.length ? (
            <ul className="mt-3 grid gap-2">
              {latest.map(({ item, section, at }) => (
                <li key={section.to + item.id} className="flex items-center justify-between gap-3 text-sm">
                  <Link to={section.to} className="min-w-0 truncate font-medium text-ink hover:underline">
                    {nameOf(item, section)}
                  </Link>
                  <span className="flex-none text-muted">
                    {section.label} · {dayOf(at)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted">
              {lists ? 'Nothing added yet. ' : 'Loading… '}
              {lists && (
                <Link to={RECORDS[0]!.to} className="font-medium text-accent-text underline">
                  Add the first one
                </Link>
              )}
            </p>
          )}
        </Card>
        <Card>
          <MiniCalendar marked={[...new Set(days)]} />
        </Card>
      </div>
    </DashboardShell>
  );
}

/** Before the app has records pages: the layout with sample figures, marked so. */
function SampleDashboard({ title, pages }: { title: string; pages: AppSection[] }) {
  const [tasks, setTasks] = useState([
    { id: '1', text: 'Add the first one', done: false },
    { id: '2', text: 'Invite someone to try it', done: false },
    { id: '3', text: 'Sign in on your phone', done: true },
  ]);
  return (
    <DashboardShell title={title} actions={<Pill tone="warning">Sample data</Pill>}>
      {pages.length > 0 && (
        <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {pages.map((section) => (
            <Link
              key={section.to}
              to={section.to}
              className="flex items-center justify-between gap-4 rounded-card border border-card-line bg-surface p-5 shadow-card transition hover:-translate-y-0.5"
            >
              <span>
                <span className="block font-semibold text-ink">{section.label}</span>
                <span className="block text-sm text-muted">Add, see and change your {section.label.toLowerCase()}</span>
              </span>
              <span aria-hidden="true" className="grid h-10 w-10 flex-none place-items-center rounded-full bg-accent text-xl text-on-accent">
                +
              </span>
            </Link>
          ))}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile label={pages[0]?.label ?? 'All'} value="24" note="+5 this week" trend={[4, 6, 5, 8, 7, 9, 11]} />
        <KpiTile label="This week" value="5" note="+2 on last week" trend={[6, 5, 7, 6, 8, 9, 8]} />
        <KpiTile label="Done" value="18" note="3 to go" trend={[3, 4, 6, 5, 7, 8, 9]} />
        <KpiTile label="Waiting" value="3" note="1 due today" trend={[9, 8, 8, 7, 6, 6, 5]} />
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-[1.7fr_1fr]">
        <Card>
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-ink">Over the year</h2>
            <span className="text-xs text-muted">Actual and expected</span>
          </div>
          <div className="mt-4">
            <AreaChart
              labels={['Jan', 'Mar', 'May', 'Jul', 'Sep', 'Nov']}
              series={[
                { name: 'Actual', values: [12, 18, 15, 22, 28, 26, 34, 38, 36, 44, 48, 52] },
                { name: 'Expected', values: [10, 14, 16, 19, 22, 25, 28, 31, 34, 37, 40, 43] },
              ]}
            />
          </div>
        </Card>
        <Card>
          <h2 className="font-semibold text-ink">By kind</h2>
          <div className="mt-4">
            <Donut label="By kind" total="146" parts={[{ name: 'High', value: 34 }, { name: 'Medium', value: 45 }, { name: 'Low', value: 67 }]} />
          </div>
        </Card>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <h2 className="font-semibold text-ink">Most active</h2>
          <div className="mt-4">
            <RankedList items={[{ name: 'Morning', value: 65 }, { name: 'Afternoon', value: 42 }, { name: 'Evening', value: 39 }]} />
          </div>
        </Card>
        <Card>
          <MiniCalendar marked={[3, 9, 16, 21]} />
        </Card>
        <Card>
          <h2 className="font-semibold text-ink">Today</h2>
          <div className="mt-3">
            <TaskList items={tasks} onToggle={(id) => setTasks((list) => list.map((t) => (t.id === id ? { ...t, done: !t.done } : t)))} />
          </div>
        </Card>
      </div>
    </DashboardShell>
  );
}
`;
