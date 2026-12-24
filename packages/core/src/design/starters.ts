/**
 * Finished starting sites, written by create_project, so a new portfolio is
 * designed before a model writes a line. Left to itself a model hand-wrote the
 * page and its own nav (whose phone menu stayed open over the hero), printed
 * its icons as SVG source, cut its project titles off inside their cards and
 * turned the main button into a dot, then spent over a million tokens fixing
 * what it broke. The starter is built from the kit only, laid out and checked
 * in a browser at 1440px and 390px, in the look of the direction the brief
 * chose; every word on it lives in src/data/site.ts, which is the one file the
 * model fills with the person's own details.
 */

export interface Look {
  /** The stylesheet with every family and weight the look uses (Google Fonts, or Fontshare for a Fontshare-only look). */
  fonts: string;
  /** A second stylesheet when the families come from two services (a Fontshare heading over a Google body). */
  fontsMore?: string;
  display: string;
  body: string;
  mono: string;
  bg: string;
  ink: string;
  /** The accent as a fill (buttons, marks). */
  accent: string;
  /** Text and icons on the accent. */
  onAccent: string;
  /** The accent where it colours text on the page: a pale accent needs a darker twin to be read. */
  accentText: string;
  theme: 'light' | 'dark';
  displayWeight: number;
  displayCase: 'uppercase' | 'none';
  /** Letter spacing of display type, in em. Never tighter than -0.04em on heavy capitals: tighter, the letters touch. */
  displayTracking: number;
  /** Corner radius of frames and panels, in px. */
  radius: number;
  /** The second line of the name outlined instead of solid. */
  outline: boolean;
  /** Display sizes for a wide face (Syne sets a long name a third wider than most): 1 for an ordinary width. */
  displayScale?: number;
  /** How wide one letter of the name runs, in em, so the longest word of a name always fits its column. */
  glyph: number;
  /** The Frame tones that suit the palette, in turn. */
  tones: ('ink' | 'accent' | 'stone' | 'dusk')[];
  /** A reference design's measured surfaces, line and quiet text; else they are mixed from ink and background. */
  surface?: string;
  surface2?: string;
  line?: string;
  muted?: string;
  /** Corner radius of buttons, in px, when it differs from the frames' rule. */
  buttonRadius?: number;
}

const google = (families: string[]) => `https://fonts.googleapis.com/css2?${families.map((f) => `family=${f}`).join('&')}&display=swap`;

/** The look of each portfolio direction (directions.ts), from its fonts, palette and type. */
export const LOOKS: Record<string, Look> = {
  'index-light': {
    fonts: google(['Hanken+Grotesk:wght@300;400;500;700;900', 'DM+Mono:wght@400;500']),
    display: '"Hanken Grotesk"',
    body: '"Hanken Grotesk"',
    mono: '"DM Mono"',
    bg: '#FFFFFF',
    ink: '#111827',
    accent: '#D97706',
    onAccent: '#FFFFFF',
    accentText: '#B45309',
    theme: 'light',
    displayWeight: 500,
    displayCase: 'none',
    displayTracking: -0.045,
    radius: 6,
    outline: false,
    glyph: 0.6,
    tones: ['stone', 'dusk', 'ink', 'accent'],
  },
  'console-dark': {
    fonts: google(['Chivo:ital,wght@0,300;0,400;0,700;0,900;1,300;1,900', 'Chivo+Mono:wght@400;500']),
    display: '"Chivo"',
    body: '"Chivo"',
    mono: '"Chivo Mono"',
    bg: '#0C0C0E',
    ink: '#F2F2F0',
    accent: '#C8FF57',
    onAccent: '#0C0C0E',
    accentText: '#C8FF57',
    theme: 'dark',
    displayWeight: 900,
    displayCase: 'uppercase',
    displayTracking: -0.035,
    radius: 4,
    outline: true,
    glyph: 0.74,
    tones: ['ink', 'accent', 'dusk', 'ink'],
  },
  'kinetic-poster': {
    fonts: google(['Archivo:wdth,wght@75..125,400..900', 'JetBrains+Mono:wght@400;500']),
    display: '"Archivo"',
    body: '"Archivo"',
    mono: '"JetBrains Mono"',
    bg: '#FFFFFF',
    ink: '#0A0A0A',
    accent: '#2563EB',
    onAccent: '#FFFFFF',
    accentText: '#2563EB',
    theme: 'light',
    displayWeight: 900,
    displayCase: 'uppercase',
    displayTracking: -0.035,
    radius: 4,
    outline: true,
    glyph: 0.74,
    tones: ['accent', 'ink', 'stone', 'dusk'],
  },
  'swiss-split': {
    fonts: google(['Schibsted+Grotesk:wght@400;500;700;900', 'IBM+Plex+Mono:wght@400;500']),
    display: '"Schibsted Grotesk"',
    body: '"Schibsted Grotesk"',
    mono: '"IBM Plex Mono"',
    bg: '#FFFFFF',
    ink: '#111827',
    accent: '#E5322D',
    onAccent: '#FFFFFF',
    accentText: '#D42A25',
    theme: 'light',
    displayWeight: 900,
    displayCase: 'uppercase',
    displayTracking: -0.035,
    radius: 0,
    outline: false,
    glyph: 0.72,
    tones: ['ink', 'stone', 'accent', 'dusk'],
  },
  'studio-dark': {
    fonts: google(['Syne:wght@400;700;800', 'Outfit:wght@300;400;500', 'Fira+Code:wght@400']),
    display: '"Syne"',
    body: '"Outfit"',
    mono: '"Fira Code"',
    bg: '#0D0D0D',
    ink: '#F5F2EC',
    accent: '#EE7435',
    onAccent: '#0D0D0D',
    accentText: '#EE7435',
    theme: 'dark',
    displayWeight: 800,
    displayCase: 'uppercase',
    displayTracking: -0.04,
    radius: 20,
    outline: true,
    displayScale: 0.7,
    glyph: 1.08,
    tones: ['ink', 'accent', 'dusk', 'ink'],
  },
  'playable-paper': {
    fonts: google(['Manrope:wght@500;600;700;800', 'DM+Sans:wght@400;500;700', 'Space+Mono:wght@400;700']),
    display: '"Manrope"',
    body: '"DM Sans"',
    mono: '"Space Mono"',
    bg: '#FCFDFB',
    ink: '#20231E',
    accent: '#C5F564',
    onAccent: '#20231E',
    accentText: '#5C7F2B',
    theme: 'light',
    displayWeight: 800,
    displayCase: 'none',
    displayTracking: -0.02,
    radius: 7,
    outline: false,
    glyph: 0.64,
    tones: ['stone', 'accent', 'dusk', 'stone'],
  },
  'bright-portfolio': {
    fonts: google(['Plus+Jakarta+Sans:wght@400;500;600;700;800']),
    display: '"Plus Jakarta Sans"',
    body: '"Plus Jakarta Sans"',
    mono: 'ui-monospace',
    bg: '#F8F9FA',
    ink: '#111111',
    accent: '#8B5CF6',
    onAccent: '#FFFFFF',
    accentText: '#7C3AED',
    theme: 'light',
    displayWeight: 800,
    displayCase: 'none',
    displayTracking: -0.04,
    radius: 24,
    outline: false,
    glyph: 0.64,
    tones: ['accent', 'dusk', 'stone', 'ink'],
  },
  // The business directions, from their specs (directions.ts), so a landing page in any direction has real tokens.
  'quiet-luxury': {
    fonts: google(['Instrument+Serif:ital@0;1', 'DM+Sans:wght@300;400;500;600', 'DM+Mono:wght@400']),
    display: '"Instrument Serif"',
    body: '"DM Sans"',
    mono: '"DM Mono"',
    bg: '#F4F2EC',
    ink: '#0E0E0E',
    accent: '#C9A96E',
    onAccent: '#0E0E0E',
    accentText: '#8A6A2E',
    theme: 'light',
    displayWeight: 400,
    displayCase: 'none',
    displayTracking: -0.04,
    radius: 20,
    outline: false,
    glyph: 0.5,
    tones: ['stone', 'dusk', 'ink', 'accent'],
  },
  'editorial-light': {
    fonts: 'https://api.fontshare.com/v2/css?f[]=switzer@300,400,500,600&display=swap',
    display: '"Switzer"',
    body: '"Switzer"',
    mono: 'ui-monospace',
    bg: '#FFFFFF',
    ink: '#000000',
    accent: '#CAE8A6',
    onAccent: '#0F1F07',
    accentText: '#3D6B22',
    theme: 'light',
    displayWeight: 300,
    displayCase: 'none',
    displayTracking: -0.035,
    radius: 0,
    outline: false,
    glyph: 0.55,
    tones: ['stone', 'accent', 'ink', 'dusk'],
  },
  'glass-dark': {
    fonts: google(['Inter:wght@400;500;600', 'JetBrains+Mono:wght@400']),
    display: '"Inter"',
    body: '"Inter"',
    mono: '"JetBrains Mono"',
    bg: '#000000',
    ink: '#FFFFFF',
    accent: '#FFFFFF',
    onAccent: '#000000',
    accentText: '#A5B4FC',
    theme: 'dark',
    displayWeight: 600,
    displayCase: 'none',
    displayTracking: -0.035,
    radius: 16,
    outline: false,
    glyph: 0.56,
    tones: ['ink', 'dusk', 'stone', 'accent'],
  },
  cinema: {
    fonts: google(['Inter+Tight:wght@400;500;600', 'JetBrains+Mono:wght@400']),
    display: '"Inter Tight"',
    body: '"Inter Tight"',
    mono: '"JetBrains Mono"',
    bg: '#EFEFF2',
    ink: '#070708',
    accent: '#D97757',
    onAccent: '#FFFFFF',
    accentText: '#B4532F',
    theme: 'light',
    displayWeight: 600,
    displayCase: 'none',
    displayTracking: -0.04,
    radius: 28,
    outline: false,
    glyph: 0.55,
    tones: ['ink', 'accent', 'dusk', 'stone'],
  },
  'soft-care': {
    fonts: google(['Fraunces:ital,opsz,wght@0,9..144,400..600;1,9..144,400..600', 'DM+Sans:wght@400;500;600', 'DM+Mono:wght@400']),
    display: '"Fraunces"',
    body: '"DM Sans"',
    mono: '"DM Mono"',
    bg: '#F7F5F0',
    ink: '#15302B',
    accent: '#1F7A6B',
    onAccent: '#FFFFFF',
    accentText: '#17695C',
    theme: 'light',
    displayWeight: 500,
    displayCase: 'none',
    displayTracking: -0.02,
    radius: 22,
    outline: false,
    glyph: 0.56,
    tones: ['stone', 'accent', 'dusk', 'ink'],
  },
  'warm-catalog': {
    fonts: google(['Manrope:wght@400;500;600;700', 'DM+Mono:wght@400']),
    display: '"Manrope"',
    body: '"Manrope"',
    mono: '"DM Mono"',
    bg: '#ECEAE3',
    ink: '#16150F',
    accent: '#EDCD1F',
    onAccent: '#16150F',
    accentText: '#7A6600',
    theme: 'light',
    displayWeight: 500,
    displayCase: 'none',
    displayTracking: -0.02,
    radius: 16,
    outline: false,
    glyph: 0.56,
    tones: ['stone', 'accent', 'ink', 'dusk'],
  },
  'mono-app': {
    fonts: 'https://api.fontshare.com/v2/css?f[]=switzer@400,500,600,700,800,900&display=swap',
    display: '"Switzer"',
    body: '"Switzer"',
    mono: 'ui-monospace',
    bg: '#000000',
    ink: '#FFFFFF',
    accent: '#FFFFFF',
    onAccent: '#000000',
    accentText: '#FFFFFF',
    theme: 'dark',
    displayWeight: 800,
    displayCase: 'none',
    displayTracking: -0.035,
    radius: 22,
    outline: false,
    glyph: 0.58,
    tones: ['ink', 'stone', 'dusk', 'accent'],
  },
};

/** The look for a direction, or the editorial light one for a direction without its own. */
export function lookFor(direction?: string): Look {
  return (direction && LOOKS[direction]) || LOOKS['index-light']!;
}

const esc = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const INDEX_HTML = (look: Look, name: string, description: string) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${esc(name)}</title>
    <meta name="description" content="${esc(description)}" />
    <meta name="theme-color" content="${look.bg}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link rel="stylesheet" href="${look.fonts}" />${look.fontsMore ? `\n    <link rel="stylesheet" href="${look.fontsMore}" />` : ''}
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`;

const INDEX_CSS = (look: Look) => `@import "tailwindcss";

/* The look: fonts and palette of the design direction. Change the site's look here, nowhere else. */
@theme {
  --font-sans: ${look.body}, ui-sans-serif, system-ui, sans-serif;
  --font-display: ${look.display}, ui-sans-serif, system-ui, sans-serif;
  --font-mono: ${look.mono}, ui-monospace, monospace;
  --color-ink: ${look.ink};
  --color-paper: ${look.bg};
  --color-accent: ${look.accent};
  /* The accent for words (the 404 page's link, text-accent-text): a darker twin when the accent is pale. */
  --color-accent-text: ${look.accentText};
}

/* The tokens the kit (src/kit) and the page read. */
:root {
  color-scheme: ${look.theme};
  --bg: var(--color-paper);
  --ink: var(--color-ink);
  --accent: var(--color-accent);
  --on-accent: ${look.onAccent};
  --accent-text: ${look.accentText};
  --line: color-mix(in srgb, var(--ink) 12%, transparent);
  --muted: color-mix(in srgb, var(--ink) 64%, transparent);
  --faint: color-mix(in srgb, var(--ink) 42%, transparent);
  --panel: color-mix(in srgb, var(--ink) 4%, var(--bg));
  --radius: ${look.radius}px;
  --display-weight: ${look.displayWeight};
  --display-case: ${look.displayCase};
  --display-tracking: ${look.displayTracking}em;
  --display-scale: ${look.displayScale ?? 1};
  --cta-bg: var(--ink);
  --cta-fg: var(--bg);
  --gutter: clamp(20px, 5vw, 64px);
  /* The closing sheet: ink on a light page; a lifted panel on a dark one, where an inverted sheet would put a bright accent on white. */
  --sheet: ${look.theme === 'dark' ? 'color-mix(in srgb, var(--ink) 7%, var(--bg))' : 'var(--ink)'};
  --sheet-ink: ${look.theme === 'dark' ? 'var(--ink)' : 'var(--bg)'};
}

html {
  scroll-behavior: smooth;
}

body {
  background: var(--bg);
  color: var(--ink);
  font-family: var(--font-sans);
  -webkit-font-smoothing: antialiased;
  overflow-x: clip;
}

/*
 * Your own styles go in a layer: element rules (h1, a, button) in @layer base { },
 * your classes in @layer components { }. Outside a layer, CSS beats every
 * Tailwind class in the markup. Tailwind already resets margins and padding.
 * The k- classes belong to the kit: change them through the tokens above.
 */
@layer base {
  ::selection {
    background: var(--accent);
    color: var(--on-accent);
  }
  :focus-visible {
    outline: 2px solid var(--accent-text);
    outline-offset: 3px;
  }
}

@layer components {
  .pf-wrap {
    width: min(1240px, calc(100% - 2 * var(--gutter)));
    margin-inline: auto;
  }
  .pf-label {
    display: flex;
    align-items: center;
    gap: 12px;
    font-family: var(--font-mono);
    font-size: 0.72rem;
    letter-spacing: 0.22em;
    text-transform: uppercase;
    color: var(--faint);
  }
  .pf-label::before {
    content: '';
    width: 32px;
    height: 1px;
    background: currentColor;
  }
  .pf-accent {
    color: var(--accent-text);
  }
  .pf-display {
    font-family: var(--font-display);
    font-weight: var(--display-weight);
    text-transform: var(--display-case);
    letter-spacing: var(--display-tracking);
    line-height: 0.92;
  }

  /* Hero: the name, large, resting on the bottom of the first screen. */
  .pf-hero {
    min-height: 100svh;
    display: grid;
    align-items: end;
    padding: 128px 0 clamp(40px, 8vh, 88px);
  }
  .pf-hero-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
    gap: clamp(32px, 6vw, 88px);
    align-items: end;
  }
  .pf-hero-copy {
    container-type: inline-size;
  }
  /* As large as the design wants, and never wider than its column: the longest word of the name decides. */
  .pf-name {
    margin-top: 22px;
    font-size: min(clamp(3rem, 8.4vw, 8rem), calc(100cqi / (var(--name-chars, 8) * ${look.glyph} * 1.1)));
  }
  .pf-name-second {
    color: var(--faint);
  }
  .pf-outline .pf-name-second {
    color: transparent;
    -webkit-text-stroke: 1.5px var(--ink);
  }
  .pf-intro {
    margin-top: 28px;
    max-width: 34rem;
    font-size: clamp(1.05rem, 1.4vw, 1.25rem);
    line-height: 1.6;
    color: var(--muted);
  }
  .pf-actions {
    margin-top: 36px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 28px;
  }
  .pf-link {
    color: var(--ink);
    text-decoration: none;
    border-bottom: 1px solid var(--line);
    padding-bottom: 3px;
    transition: border-color 0.3s, color 0.3s;
  }
  .pf-link:hover {
    color: var(--accent-text);
    border-color: currentColor;
  }
  .pf-hero-visual .k-frame-caption {
    font-family: var(--font-mono);
    font-size: 0.7rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  /* The band of what the person does, between the hero and the work. */
  .pf-band {
    border-block: 1px solid var(--line);
    padding-block: 22px;
    font-family: var(--font-display);
    font-weight: var(--display-weight);
    text-transform: var(--display-case);
    letter-spacing: var(--display-tracking);
    font-size: calc(clamp(1.4rem, 3vw, 2.4rem) * var(--display-scale));
    color: var(--muted);
  }

  .pf-section {
    padding-block: clamp(88px, 14vw, 168px);
  }
  .pf-head {
    display: grid;
    gap: 20px;
    margin-bottom: clamp(44px, 7vw, 88px);
  }
  .pf-title {
    font-size: calc(clamp(2.4rem, 6vw, 5.2rem) * var(--display-scale));
  }

  /* Work: the first project large, the others two by two. */
  .pf-work {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: clamp(48px, 6vw, 80px) clamp(24px, 4vw, 56px);
  }
  .pf-project-lead {
    grid-column: 1 / -1;
  }
  .pf-project .k-frame-clip {
    background: var(--panel);
  }
  .pf-cover {
    position: absolute;
    inset: 0;
    z-index: 1;
    display: grid;
    place-items: center;
    padding: 8%;
    text-align: center;
    color: #fff;
    font-family: var(--font-display);
    font-weight: var(--display-weight);
    text-transform: var(--display-case);
    letter-spacing: var(--display-tracking);
    font-size: calc(clamp(1.3rem, 3.2vw, 2.6rem) * var(--display-scale));
    line-height: 1;
  }
  .pf-cover[data-tone='stone'] {
    color: #1b1b1b;
  }
  .pf-cover[data-tone='accent'] {
    color: var(--on-accent);
  }
  .pf-project-lead .pf-cover {
    font-size: calc(clamp(1.8rem, 5vw, 4.2rem) * var(--display-scale));
  }
  .pf-project-meta {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 6px 20px;
    margin-top: 22px;
  }
  .pf-index {
    font-family: var(--font-mono);
    font-size: 0.8rem;
    color: var(--accent-text);
    padding-top: 6px;
  }
  .pf-project-title {
    font-family: var(--font-display);
    font-weight: 700;
    font-size: clamp(1.25rem, 2vw, 1.6rem);
    letter-spacing: -0.01em;
  }
  .pf-project-text {
    grid-column: 2;
    color: var(--muted);
    line-height: 1.6;
    max-width: 38rem;
  }
  .pf-tags {
    grid-column: 2;
    font-family: var(--font-mono);
    font-size: 0.75rem;
    letter-spacing: 0.08em;
    color: var(--faint);
  }
  .pf-project .pf-link {
    grid-column: 2;
    justify-self: start;
    margin-top: 8px;
  }

  /* About: a statement and the person's skills. */
  .pf-split {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
    gap: clamp(32px, 7vw, 120px);
    align-items: start;
  }
  .pf-split .pf-head {
    position: sticky;
    top: 120px;
  }
  .pf-statement {
    font-family: var(--font-display);
    font-weight: 600;
    font-size: clamp(1.5rem, 2.8vw, 2.3rem);
    line-height: 1.25;
    letter-spacing: -0.015em;
  }
  .pf-body {
    margin-top: 28px;
    color: var(--muted);
    line-height: 1.75;
    max-width: 40rem;
  }
  .pf-skills {
    margin-top: 44px;
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .pf-skill {
    border: 1px solid var(--line);
    border-radius: 999px;
    padding: 8px 16px;
    font-size: 0.85rem;
  }

  /* Contact: the closing sheet in the ink colour. */
  .pf-contact {
    background: var(--sheet);
    color: var(--sheet-ink);
    --line: color-mix(in srgb, var(--sheet-ink) 16%, transparent);
    --muted: color-mix(in srgb, var(--sheet-ink) 66%, transparent);
    --faint: color-mix(in srgb, var(--sheet-ink) 44%, transparent);
    --accent-text: var(--accent);
    --cta-bg: var(--sheet-ink);
    --cta-fg: var(--sheet);
    border-radius: clamp(16px, 3vw, 40px) clamp(16px, 3vw, 40px) 0 0;
  }
  .pf-contact .pf-link {
    color: var(--sheet-ink);
  }
  .pf-contact .k-form-submit {
    border-radius: var(--radius);
  }
  .pf-contact-title {
    font-size: calc(clamp(2.6rem, 7.5vw, 6.5rem) * var(--display-scale));
    margin-top: 22px;
  }
  .pf-mail {
    display: inline-block;
    margin-top: 40px;
    font-family: var(--font-display);
    font-size: clamp(1.4rem, 3.6vw, 3rem);
    color: var(--sheet-ink);
    text-decoration: none;
    border-bottom: 2px solid var(--accent);
    overflow-wrap: anywhere;
  }
  .pf-contact-grid {
    margin-top: clamp(56px, 8vw, 96px);
    display: grid;
    grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
    gap: clamp(40px, 6vw, 96px);
  }
  .pf-socials {
    display: grid;
    gap: 14px;
    align-content: start;
    list-style: none;
  }
  .pf-footer {
    background: var(--sheet);
    color: color-mix(in srgb, var(--sheet-ink) 50%, transparent);
    font-family: var(--font-mono);
    font-size: 0.72rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    padding: 28px 0 36px;
  }
  .pf-footer .pf-link {
    color: inherit;
  }
  .pf-footer .pf-wrap {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
    border-top: 1px solid color-mix(in srgb, var(--sheet-ink) 14%, transparent);
    padding-top: 24px;
  }

  @media (max-width: 860px) {
    .pf-hero-grid,
    .pf-split,
    .pf-contact-grid {
      grid-template-columns: minmax(0, 1fr);
    }
    .pf-hero-visual {
      max-width: 360px;
    }
    .pf-work {
      grid-template-columns: minmax(0, 1fr);
    }
    .pf-split .pf-head {
      position: static;
    }
  }
}
`;

const SITE_TS = (name: string, description: string) => `/**
 * Every word on the site, in one place. Put the person's own details here:
 * only what they gave (their CV, their words). What they did not give stays a
 * placeholder for them to fill, and an empty list hides its section.
 */
export interface Project {
  title: string;
  /** What it is, who it was for, and the part the person played. */
  summary: string;
  /** Role, year, tools: only what is known. */
  tags: string[];
  /** A link to the live project or its source, if there is one. */
  link?: string;
  /** A photo or screenshot in public/, e.g. '/work/project.jpg'. Without one, a crafted panel shows the title. */
  image?: string;
}

export interface Role {
  years: string;
  role: string;
  company: string;
  text?: string;
}

export const profile = {
  name: ${JSON.stringify(name)},
  role: 'Your role',
  /** Shown only when the person said where they are. */
  location: '',
  intro: ${JSON.stringify(description)},
  /** A portrait in public/, e.g. '/me.jpg'. Without one, a crafted panel holds its place. */
  portrait: '',
  email: 'you@example.com',
  socials: [
    { label: 'LinkedIn', href: '#' },
    { label: 'GitHub', href: '#' },
  ],
  skills: ['Interface design', 'Front-end development', 'Design systems', 'Prototyping'],
  projects: [
    { title: 'Project one', summary: 'What it is, who it was for and the part you played, in two lines.', tags: ['Role', 'Year'] },
    { title: 'Project two', summary: 'A short line on the problem, what you made, and how it turned out.', tags: ['Role', 'Year'] },
    { title: 'Project three', summary: 'Another piece of work worth showing, in a sentence or two.', tags: ['Role', 'Year'] },
  ] as Project[],
  about: {
    lead: 'A sentence or two on how you work and what you care about.',
    body: 'A short paragraph about your background and the kind of work you want to do next. Keep it to what is true; this page is about you.',
  },
  /** Roles in order, newest first: the experience section appears once there is one. */
  experience: [] as Role[],
};

/** The site's name and description, for the page title. */
export const site = {
  name: profile.name,
  description: profile.intro,
  nav: [{ to: '/', label: 'Home' }],
};
`;

const LAYOUT_TSX = (look: Look) => `import { Outlet } from 'react-router';
import { SiteNav } from '../kit/ui';
import { profile } from '../data/site';

const YEAR = new Date().getFullYear();

/** The frame every page shares: the kit's nav (with its phone menu), the page, the footer. */
export function Layout() {
  const links = [
    { href: '#work', label: 'Work' },
    { href: '#about', label: 'About' },
    ...(profile.experience.length ? [{ href: '#experience', label: 'Experience' }] : []),
  ];
  return (
    <>
      <SiteNav variant="bar" brand={profile.name} links={links} cta={{ href: '#contact', label: 'Contact' }} />
      <main id="main">
        <Outlet />
      </main>
      <footer className="pf-footer" data-nav="dark">
        <div className="pf-wrap">
          <span>
            © {YEAR} {profile.name}
          </span>
          <a className="pf-link" href="#top">
            Back to top ↑
          </a>
        </div>
      </footer>
    </>
  );
}
`;

const HOME_TSX = (look: Look) => `import type { CSSProperties } from 'react';
import { Lines, Marquee, Reveal, Stagger } from '../kit/motion';
import { EnquiryForm, Frame, Timeline } from '../kit/ui';
import { profile } from '../data/site';

/** The Frame tones that suit this look, one per project in turn. */
const TONES = ${JSON.stringify(look.tones)} as const;

/** Only a real address becomes a link: "#" or a placeholder like "[https://…]" would be a dead link the page check flags. */
const isRealLink = (href?: string) => ['https://', 'http://', 'mailto:', '/'].some((start) => (href ?? '').startsWith(start));

export function Home() {
  const [first, ...rest] = profile.name.trim().split(/\\s+/);
  const second = rest.join(' ');
  return (
    <>
      <section className="pf-hero${look.outline ? ' pf-outline' : ''}" id="top">
        <div className="pf-wrap pf-hero-grid">
          <div className="pf-hero-copy">
            <p className="pf-label">{profile.location ? profile.role + ' · ' + profile.location : profile.role}</p>
            <Lines
              as="h1"
              className="pf-display pf-name"
              style={{ '--name-chars': Math.max(first.length, ...rest.map((word) => word.length)) } as CSSProperties}
              lines={second ? [first, <span className="pf-name-second">{second}</span>] : [first]}
            />
            <Reveal as="p" delay={220} className="pf-intro">
              {profile.intro}
            </Reveal>
            <Reveal delay={340} className="pf-actions">
              <a className="k-cta" href="#work">
                See the work <i aria-hidden="true">→</i>
              </a>
              <a className="pf-link" href="#contact">
                Get in touch
              </a>
            </Reveal>
          </div>
          <Reveal delay={280} className="pf-hero-visual">
            <Frame src={profile.portrait || undefined} alt={profile.name} ratio="4 / 5" radius={${look.radius}} fallback="${look.tones[0]}" caption={profile.portrait ? undefined : 'Your portrait'} />
          </Reveal>
        </div>
      </section>

      {profile.skills.length > 0 && (
        <div className="pf-band" aria-label="What I do">
          <Marquee items={profile.skills} duration={34} />
        </div>
      )}

      <section className="pf-section" id="work">
        <div className="pf-wrap">
          <header className="pf-head">
            <p className="pf-label">01 / Selected work</p>
            <Lines as="h2" className="pf-display pf-title" lines={['Selected', <span className="pf-accent">work</span>]} />
          </header>
          <Stagger className="pf-work" step={110}>
            {profile.projects.map((project, i) => (
              <article key={project.title + i} className={i === 0 ? 'pf-project pf-project-lead' : 'pf-project'}>
                <Frame src={project.image} alt={project.title} ratio={i === 0 ? '16 / 8' : '4 / 3'} radius={${look.radius}} fallback={TONES[i % TONES.length]}>
                  {project.image ? null : (
                    <span className="pf-cover" data-tone={TONES[i % TONES.length]} aria-hidden="true">
                      {project.title}
                    </span>
                  )}
                </Frame>
                <div className="pf-project-meta">
                  <span className="pf-index">{String(i + 1).padStart(2, '0')}</span>
                  <h3 className="pf-project-title">{project.title}</h3>
                  <p className="pf-project-text">{project.summary}</p>
                  {project.tags.length > 0 && <p className="pf-tags">{project.tags.join('  ·  ')}</p>}
                  {isRealLink(project.link) && (
                    <a className="pf-link" href={project.link} target="_blank" rel="noreferrer">
                      View the project ↗
                    </a>
                  )}
                </div>
              </article>
            ))}
          </Stagger>
        </div>
      </section>

      <section className="pf-section" id="about">
        <div className="pf-wrap pf-split">
          <header className="pf-head">
            <p className="pf-label">02 / About</p>
            <Lines as="h2" className="pf-display pf-title" lines={['About', <span className="pf-accent">me</span>]} />
          </header>
          <div>
            <Reveal as="p" className="pf-statement">
              {profile.about.lead}
            </Reveal>
            <Reveal as="p" delay={120} className="pf-body">
              {profile.about.body}
            </Reveal>
            {profile.skills.length > 0 && (
              <Stagger className="pf-skills" step={60}>
                {profile.skills.map((skill) => (
                  <span key={skill} className="pf-skill">
                    {skill}
                  </span>
                ))}
              </Stagger>
            )}
          </div>
        </div>
      </section>

      {profile.experience.length > 0 && (
        <section className="pf-section" id="experience">
          <div className="pf-wrap">
            <header className="pf-head">
              <p className="pf-label">03 / Experience</p>
              <Lines as="h2" className="pf-display pf-title" lines={['Where I', <span className="pf-accent">have worked</span>]} />
            </header>
            <Timeline steps={profile.experience.map((job, i) => ({ meta: job.years, title: job.role + ', ' + job.company, text: job.text, highlight: i === 0 }))} />
          </div>
        </section>
      )}

      <section className="pf-section pf-contact" id="contact" data-nav="dark">
        <div className="pf-wrap">
          <p className="pf-label">{profile.experience.length > 0 ? '04' : '03'} / Contact</p>
          <Lines as="h2" className="pf-display pf-contact-title" lines={["Let's make", <span className="pf-accent">something good.</span>]} />
          <a className="pf-mail" href={'mailto:' + profile.email}>
            {profile.email}
          </a>
          <div className="pf-contact-grid">
            <EnquiryForm
              variant="line"
              fields={[
                { name: 'name', label: 'Your name', required: true },
                { name: 'email', label: 'Email', type: 'email', required: true },
                { name: 'message', label: 'What are you working on?', type: 'textarea', required: true },
              ]}
              submitLabel="Send"
              success={{ title: 'Thank you.', text: 'Your message is in. I will reply soon.' }}
            />
            <ul className="pf-socials">
              {profile.socials.filter((social) => isRealLink(social.href)).map((social) => (
                <li key={social.label}>
                  <a className="pf-link" href={social.href} target="_blank" rel="noreferrer">
                    {social.label} ↗
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </>
  );
}
`;

/** The files of the portfolio starter, relative to the client folder, written over the plain starter's. */
export function portfolioStarter(direction: string | undefined, name: string, description: string): Record<string, string> {
  const look = lookFor(direction);
  return {
    'index.html': INDEX_HTML(look, name, description),
    'src/index.css': INDEX_CSS(look),
    'src/data/site.ts': SITE_TS(name, description),
    'src/components/Layout.tsx': LAYOUT_TSX(look),
    'src/pages/Home.tsx': HOME_TSX(look),
  };
}

/** What the model is told once a portfolio starter is written. */
export const PORTFOLIO_NEXT = [
  'The portfolio is already designed, built and checked: its nav and phone menu, hero, work, about, experience and contact come from the kit, in the design direction\'s fonts and colours. Do not rewrite src/pages/Home.tsx or src/components/Layout.tsx.',
  "Your job is the words: put the person's own details into src/data/site.ts in one write_file (name, role, intro, projects, skills, about, experience, email, links), only what they said or attached. Leave the placeholders for what they did not give, and the experience list empty unless they named roles.",
  'Change the look only through the tokens at the top of src/index.css (fonts are in index.html). A section the person asked for that is not there goes into Home.tsx as one more <section className="pf-section">, built from the kit components the others use.',
  'Then run the build and check the page in the browser with check_page, at its dev-server address.',
].join('\n');
