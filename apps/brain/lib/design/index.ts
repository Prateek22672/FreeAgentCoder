import { directionById, DIRECTIONS, JSX_KIT, KIT_JSX, kitApi, pickDirection, pickRecipe, recipeById, RECIPES } from '@agentic/core';
import type { Brief } from '../brief';

/**
 * The design library for the playground: the shared one in @agentic/core
 * (directions, recipes and the kit, also used by the VS Code extension), plus
 * what only the playground needs: its JavaScript projects, its brief and how
 * it lays out a site.
 */

export { DIRECTIONS, RECIPES, pickDirection, pickRecipe };

/** The kit, as the playground's JavaScript projects get it. */
export const KIT_FILES: Record<string, string> = KIT_JSX;

/** The kit's own files; the agent imports them and never rewrites them. */
export const KIT_PREFIX = 'src/kit/';

export function hasKit(files: Record<string, string>): boolean {
    return Object.keys(KIT_FILES).every((file) => file in files);
}

/** Goals whose projects are built on the kit. */
export function usesKit(brief: Brief | undefined): boolean {
    return brief?.goal === 'website' || brief?.goal === 'app' || brief?.goal === 'ml';
}

export const KIT_API = kitApi(JSX_KIT);

/** The design part of the agent's instructions for a website or app brief. */
export function designBrief(brief: Brief, kit: boolean): string {
    const recipe = pickRecipe(brief);
    // Varied by the idea among the directions that fit equally, so two portfolios are not the same site.
    const direction = pickDirection(brief, recipe, brief.idea);
    const sections = brief.sections?.length ? `\nThe person chose these sections, in this order, which replace the recipe's list where they differ: ${brief.sections.join(', ')}.` : '';
    const accent = brief.accent ? `\nThe person chose the accent ${brief.accent}: use it in place of the direction's accent.` : '';
    const fonts = brief.fonts ? `\nThe person chose the fonts ${brief.fonts}: use them in place of the direction's fonts.` : '';
    const theme = brief.theme && direction.theme !== 'either' && brief.theme.toLowerCase() !== direction.theme ? `\nThe person asked for a ${brief.theme.toLowerCase()} theme: keep the direction's structure and voice, and invert its palette.` : '';
    return [
        `# Design direction: ${direction.name}`,
        `Made for ${direction.fits}. Follow it exactly: it is a complete visual language taken from finished, professional sites.`,
        direction.spec + accent + fonts + theme,
        `# Page plan: ${recipe.name}`,
        recipe.plan + sections,
        kit ? `# ${KIT_API}` : '',
        `# How to build it
- Structure: src/styles.css holds the design tokens (CSS custom properties for every colour, the fonts, the type scale, spacing, radii and shadows) and the base styles; each section is its own component in src/sections/ with its own small CSS file next to it, imported by the component; src/App.jsx only composes the sections in order. Load the direction's fonts with one <link> in index.html, with preconnect.
- ${recipe.id === 'portfolio' ? 'This is a real person. Never invent numbers, years, employers, clients, degrees, testimonials, availability or skill levels: write copy only from what they said, in their voice, and where facts are missing let the direction\'s typography and structure carry the page and leave the section out.' : 'Write real copy for this business, in its own voice: specific names, numbers, places, products and promises that fit the idea.'} Never lorem ipsum, "Your Company", "Feature 1" or leftovers from the starter.
- Make the first build complete: every section in the plan, the nav, the footer, phone and desktop layouts. A full first version is worth more than a careful half.
- Check before answering: no section left as a stub, every import points to a file you wrote or a kit file, every kit component is used with the props shown, the page works at 390px and at 1440px.`,
    ]
        .filter(Boolean)
        .join('\n\n');
}

export { directionById, recipeById };
