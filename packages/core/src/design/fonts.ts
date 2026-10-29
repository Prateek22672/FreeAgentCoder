import { FONT_LIBRARY, type FontFamily } from './fontLibrary';

/**
 * Type for the sites FreeAgentCoder builds, from a library of 179 families that any site may use (Google Fonts
 * under SIL OFL, Fontshare under the ITF Free Font License), with the weights and italics each really has.
 *
 * Every design direction keeps its own fonts as its first choice and has alternatives with the same character and
 * the same use of weights, so two sites in one direction need not share a typeface. A request is matched to the same
 * choice every time, and different requests vary. Portfolios started from the designed starter keep the direction's
 * own fonts, which the starter is measured for.
 */

export { FONT_LIBRARY, type FontFamily, type FontKind, type FontSource } from './fontLibrary';

const BY_NAME = new Map(FONT_LIBRARY.map((family) => [family.name, family]));

export function fontFamily(name: string): FontFamily | undefined {
    return BY_NAME.get(name);
}

/** The weights (and italics) one role in a Fonts line needs. */
export interface FontNeed {
    weights: number[];
    italics?: number[];
}

/** One family in a role, with what it is used at. */
export interface FontUse extends FontNeed {
    name: string;
}

const googleFamily = (use: FontUse): string => {
    const name = use.name.replace(/ /g, '+');
    const weights = [...new Set(use.weights)].sort((a, b) => a - b);
    const italics = [...new Set(use.italics ?? [])].sort((a, b) => a - b);
    if (!italics.length) return `family=${name}:wght@${weights.join(';')}`;
    return `family=${name}:ital,wght@${[...weights.map((w) => `0,${w}`), ...italics.map((w) => `1,${w}`)].join(';')}`;
};

/**
 * The stylesheet addresses for some families at the weights they are used at: one for Google Fonts, one for
 * Fontshare (where an italic is its weight plus one). The same family named twice is asked for once.
 */
export function fontHrefs(uses: FontUse[]): string[] {
    const merged = new Map<string, FontUse>();
    for (const use of uses) {
        const seen = merged.get(use.name);
        merged.set(use.name, seen ? { name: use.name, weights: [...seen.weights, ...use.weights], italics: [...(seen.italics ?? []), ...(use.italics ?? [])] } : use);
    }
    const google = [...merged.values()].filter((use) => fontFamily(use.name)?.source === 'google');
    const fontshare = [...merged.values()].filter((use) => fontFamily(use.name)?.source === 'fontshare');
    const hrefs: string[] = [];
    if (google.length) hrefs.push(`https://fonts.googleapis.com/css2?${google.map(googleFamily).join('&')}&display=swap`);
    if (fontshare.length) {
        const parts = fontshare.map((use) => {
            const weights = [...new Set([...use.weights, ...(use.italics ?? []).map((w) => w + 1)])].sort((a, b) => a - b);
            return `f[]=${fontFamily(use.name)!.slug}@${weights.join(',')}`;
        });
        hrefs.push(`https://api.fontshare.com/v2/css?${parts.join('&')}&display=swap`);
    }
    return hrefs;
}

/** The <link> tags for some families, ready for the page's <head>. */
export function fontLinkTags(uses: FontUse[]): string {
    return fontHrefs(uses)
        .map((href) => `<link href="${href}" rel="stylesheet">`)
        .join('');
}

/** Whether a family has every weight and italic a role needs. */
export function fontHas(name: string, need: FontNeed): boolean {
    const family = fontFamily(name);
    return !!family && need.weights.every((w) => family.weights.includes(w)) && (need.italics ?? []).every((w) => family.italics.includes(w));
}

interface DirectionFonts {
    /** The weights each role in the line uses. */
    needs: Record<string, FontNeed>;
    /** The Fonts line for an alternative: {role} is a family, {link} the tags that load them. */
    line: string;
    /** Alternatives with the direction's character, each naming a family for every role. */
    alternatives: Record<string, string>[];
}

/**
 * The alternatives for each direction (directions.ts). kinetic-poster (Archivo's width axis is the look) and
 * playable-paper (a cast of five faces) keep their own fonts only.
 */
const DIRECTION_FONTS: Record<string, DirectionFonts> = {
    'soft-care': {
        needs: { display: { weights: [500], italics: [500] }, text: { weights: [400, 500, 600] } },
        line: 'Fonts: {display} 500 roman and italic for headings and figures; {text} 400/500/600 for the rest (body 400, 17px). Load them with {link}.',
        alternatives: [
            { display: 'Fraunces', text: 'DM Sans' },
            { display: 'Newsreader', text: 'Figtree' },
            { display: 'Lora', text: 'Nunito Sans' },
            { display: 'Source Serif 4', text: 'Albert Sans' },
            { display: 'Gambetta', text: 'General Sans' },
        ],
    },
    'quiet-luxury': {
        needs: { display: { weights: [400], italics: [400] }, text: { weights: [300, 400, 500, 600] } },
        line: 'Fonts: {display} 400 roman and italic for headings, figures and the full-screen phone menu; {text} 300/400/500/600 for the rest (body 300). Load them with {link}.',
        alternatives: [
            { display: 'Zodiak', text: 'General Sans' },
            { display: 'Gambetta', text: 'Switzer' },
            { display: 'Cormorant Garamond', text: 'Manrope' },
            { display: 'Bodoni Moda', text: 'Albert Sans' },
            { display: 'Sentient', text: 'Switzer' },
            { display: 'Playfair Display', text: 'Jost' },
            { display: 'Libre Caslon Text', text: 'Karla' },
        ],
    },
    'studio-dark': {
        needs: { display: { weights: [400, 700, 800] }, text: { weights: [300, 400, 500] }, ui: { weights: [500, 600] }, mono: { weights: [400] } },
        line: 'Fonts: {display} 400/700/800 for display and numbers (never 900); {text} 300-500 for body; {ui} 500/600 for nav and buttons; {mono} 400 for labels and ids. Load them with {link}.',
        alternatives: [
            { display: 'Cabinet Grotesk', text: 'Satoshi', ui: 'General Sans', mono: 'JetBrains Mono' },
            { display: 'Unbounded', text: 'Onest', ui: 'Space Grotesk', mono: 'DM Mono' },
            { display: 'Bricolage Grotesque', text: 'Figtree', ui: 'Instrument Sans', mono: 'Geist Mono' },
            { display: 'Panchang', text: 'General Sans', ui: 'Switzer', mono: 'Azeret Mono' },
        ],
    },
    'editorial-light': {
        needs: { text: { weights: [300, 400, 500, 600] } },
        line: 'Fonts: {text} 300/400/500/600 ({link}) with Inter as the fallback. Headings are weight 300; that is the look.',
        alternatives: [{ text: 'General Sans' }, { text: 'Author' }, { text: 'Inter Tight' }, { text: 'Albert Sans' }, { text: 'Hanken Grotesk' }, { text: 'Figtree' }],
    },
    'glass-dark': {
        needs: { text: { weights: [400, 500, 600] } },
        line: 'Fonts: {text} 400/500/600 ({link}), or Geist if the brief asks for it; tabular numbers for stats.',
        alternatives: [{ text: 'General Sans' }, { text: 'Sora' }, { text: 'Onest' }, { text: 'Manrope' }, { text: 'Golos Text' }, { text: 'Mona Sans' }],
    },
    cinema: {
        needs: { display: { weights: [500, 600] } },
        line: 'Fonts: {display} 500/600 ({link}) for all display text, the system UI stack for body, ui-monospace for eyebrows (11px uppercase ls .22em at 50% opacity).',
        alternatives: [{ display: 'General Sans' }, { display: 'Switzer' }, { display: 'Instrument Sans' }, { display: 'Clash Grotesk' }, { display: 'Funnel Display' }],
    },
    'warm-catalog': {
        needs: { text: { weights: [400, 500, 600] } },
        line: 'Fonts: {text} 400/500/600 ({link}); headings weight 500 with letter-spacing -0.02em and text-wrap: balance; labels 600.',
        alternatives: [{ text: 'Plus Jakarta Sans' }, { text: 'Figtree' }, { text: 'Albert Sans' }, { text: 'Instrument Sans' }, { text: 'Rethink Sans' }, { text: 'Wix Madefor Text' }],
    },
    'bright-portfolio': {
        needs: { display: { weights: [700, 800] }, text: { weights: [400, 500, 600, 700, 800] } },
        line: 'Fonts: {display} 700/800 for headings and {text} 400-800 for everything else ({link}); body 16-17px.',
        alternatives: [
            { display: 'Bricolage Grotesque', text: 'Plus Jakarta Sans' },
            { display: 'Unbounded', text: 'Onest' },
            { display: 'Cabinet Grotesk', text: 'Figtree' },
            { display: 'Urbanist', text: 'Urbanist' },
        ],
    },
    'mono-app': {
        needs: { text: { weights: [400, 500, 600, 700, 800, 900] } },
        line: 'Fonts: {text} 400-900 ({link}), fallback system-ui. tabular-nums on every number.',
        alternatives: [{ text: 'Inter' }, { text: 'Figtree' }, { text: 'Onest' }, { text: 'Red Hat Display' }, { text: 'Hanken Grotesk' }, { text: 'Hubot Sans' }],
    },
    'console-dark': {
        needs: { text: { weights: [300, 400, 700, 900], italics: [300, 900] }, mono: { weights: [400, 500] } },
        line: 'Fonts: {text} 300-900 with true italics for display and body (body 300); {mono} 400-500 for indices and meta. Load them with {link}.',
        alternatives: [
            { text: 'Epilogue', mono: 'Azeret Mono' },
            { text: 'Archivo', mono: 'JetBrains Mono' },
            { text: 'Public Sans', mono: 'IBM Plex Mono' },
            { text: 'Work Sans', mono: 'DM Mono' },
            { text: 'Red Hat Display', mono: 'Martian Mono' },
        ],
    },
    'index-light': {
        needs: { text: { weights: [300, 400, 500, 700, 900] }, mono: { weights: [400, 500] } },
        line: 'Fonts: {text} 300-900 for everything (hero 500, titles 900, body 300); {mono} 400-500 for roles, bracket links and meta. Load them with {link}.',
        alternatives: [
            { text: 'Figtree', mono: 'Geist Mono' },
            { text: 'Albert Sans', mono: 'DM Mono' },
            { text: 'Onest', mono: 'JetBrains Mono' },
            { text: 'Red Hat Display', mono: 'IBM Plex Mono' },
        ],
    },
    'swiss-split': {
        needs: { text: { weights: [400, 700, 900] }, mono: { weights: [400, 500] } },
        line: 'Fonts: {text} 400-900 for everything (titles 900, lead 700, body 400); {mono} 400-500 for roles, indices and links. Load them with {link}.',
        alternatives: [
            { text: 'Inter Tight', mono: 'JetBrains Mono' },
            { text: 'Archivo', mono: 'Azeret Mono' },
            { text: 'Public Sans', mono: 'IBM Plex Mono' },
            { text: 'Libre Franklin', mono: 'DM Mono' },
        ],
    },
};

/** For tests and tools: every alternative, by direction. */
export function directionFontAlternatives(): Record<string, { needs: Record<string, FontNeed>; alternatives: Record<string, string>[] }> {
    return Object.fromEntries(Object.entries(DIRECTION_FONTS).map(([id, d]) => [id, { needs: d.needs, alternatives: d.alternatives }]));
}

/** A stable number for a text, so a request keeps its fonts and different requests vary. */
function hash(text: string): number {
    let h = 7;
    for (const ch of text.trim().toLowerCase()) h = (h * 33 + ch.charCodeAt(0)) >>> 0;
    return h;
}

/** A direction's Fonts line written out for one set of families. */
export function fontsLine(directionId: string, families: Record<string, string>): string | undefined {
    const d = DIRECTION_FONTS[directionId];
    if (!d) return undefined;
    const uses = Object.entries(d.needs).map(([role, need]) => ({ name: families[role]!, ...need }));
    const link = fontLinkTags(uses);
    return d.line.replace(/\{(\w+)\}/g, (_, role: string) => (role === 'link' ? link : (families[role] ?? role)));
}

/**
 * The Fonts line for a site in a direction: the direction's own (undefined) or one of its alternatives, chosen by
 * the request so it stays the same for it. The own fonts are one of the choices, as often as each alternative.
 */
export function fontsFor(directionId: string, request: string): string | undefined {
    const d = DIRECTION_FONTS[directionId];
    if (!d) return undefined;
    const pick = hash(`${directionId}:${request}`) % (d.alternatives.length + 1);
    return pick === 0 ? undefined : fontsLine(directionId, d.alternatives[pick - 1]!);
}
