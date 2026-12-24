import { toolError, type Tool, type WrittenFile } from '../tools/types';
import { headingRule, whyLook, lookAnchors, lookFontTags, lookFontHrefs, newLookChoice, recolour, remapColour, siteAnchors, swapFonts, swapQuotedFont } from '../util/newLook';
import { notUiFile } from '../util/restyle';
import { parseColour, readSiteDesign } from '../util/siteDesign';
import { displayPath, type Workspace } from '../workspace/types';

/**
 * apply_look: a site that already exists gets a new look in one step (21 Dec 2026). The colours and fonts of every page
 * move to another design from the library by code, so a model spends its steps on the layouts, not on finding every
 * colour. Only the look is written: stylesheets, pages and components; never the site's logic or data (7books keeps its
 * readers' own themes in lib/presets.js).
 */

const SKIPPED = new Set(['node_modules', 'dist', 'build', 'out', '.git', '.next', 'coverage', 'vendor', '.freeagentcoder', '.vercel', 'fx', 'public']);
const UI_FILE = /\.(?:[jt]sx|vue|svelte|astro|html?|css|scss|less)$/i;
const MAX_FILES = 300;

const join = (...parts: string[]) => parts.filter(Boolean).join('/');

async function uiFiles(ws: Workspace, folder: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (dir: string, depth: number) => {
    if (depth > 8 || out.length >= MAX_FILES) return;
    for (const entry of await ws.listDir(ws.resolve(dir || '.')).catch(() => [])) {
      if (entry.symlink || entry.name.startsWith('.')) continue;
      const file = join(dir, entry.name);
      if (entry.type === 'dir') {
        if (!SKIPPED.has(entry.name) && !/(?:^|[-_.])(?:backend|server|api)$/i.test(entry.name)) await walk(file, depth + 1);
      } else if (UI_FILE.test(entry.name) && !notUiFile(file, folder)) out.push(file);
    }
  };
  await walk(folder, 0);
  return out;
}

export const applyLookTool: Tool<{ folder?: string; design?: string }> = {
  name: 'apply_look',
  description:
    "Give a site that already exists a new look in one step: every colour and font in its stylesheets, pages and components moves to another design from FreeAgentCoder's library by code (each colour keeps its place between the page, the text and the accent), the new fonts are loaded, and headings take the design's heading font. Nothing a page does is touched. Call it once, first, then restyle the layouts page by page.",
  parameters: {
    type: 'object',
    properties: {
      folder: { type: 'string', description: "The site's folder, when it is not the workspace itself" },
      design: { type: 'string', description: 'The id of the design to wear (the one named in the brief); left out, one is picked for the site' },
    },
  },
  kind: 'write',
  label: () => 'Give the site its new look',
  async prepare(args, ctx) {
    const ws = ctx.workspace;
    const site = await readSiteDesign(ws, args.folder || undefined).catch(() => undefined);
    if (!site) return toolError('Not applied: apply_look is for a web site or app (React, Vue, Svelte, Next.js or plain HTML pages), and none was found here. Pass its folder if it is one level down.');
    const from = siteAnchors(site);
    if (!from || !site.stylesheets.length) return toolError('Not applied: this site has no colours of its own to move (no accent colour found in its stylesheets). Change its look in its stylesheet with small edits instead.');
    for (const sheet of site.stylesheets) {
      const css = (await ws.readFile(ws.resolve(sheet)).catch(() => '')) ?? '';
      const had = /\/\* New look: ([^.]+)\./.exec(css);
      if (had) return toolError(`Not applied: this site already has its new look ("${had[1]}", in ${sheet}). Moving its colours again would move them twice. Restyle the pages toward it with small edits.`);
    }
    const seed = site.folder || ws.root.split(/[\\/]/).pop() || 'site';
    const choice = newLookChoice(site, site.about ?? seed, seed, args.design || undefined);
    if (!choice) return toolError('Not applied: no design in the library suits this site. Change its look by hand.');
    const ref = choice.ref;
    const to = lookAnchors(ref);
    const font = site.fonts[0];

    return {
      run: async () => {
        const written: WrittenFile[] = [];
        let colours = 0;
        let fonts = 0;
        const put = async (file: string, content: string) => {
          const abs = ws.resolve(file);
          const was = await ws.readFile(abs).catch(() => null);
          if (was === null || was === content) return;
          ctx.checkpoints.record(abs, was);
          await ws.writeFile(abs, content);
          written.push({ path: displayPath(ws, abs), before: was, after: content });
        };

        // The stylesheet that holds the palette (or the first): every colour near the look moves, and its fonts.
        const sheets: string[] = [];
        for (const sheet of site.stylesheets) sheets.push((await ws.readFile(ws.resolve(sheet)).catch(() => '')) ?? '');
        const main = Math.max(0, sheets.findIndex((css) => /@theme\b|:root\s*\{[^}]*--[\w-]+\s*:\s*#/.test(css)));
        // Exactly the old look's colours, everywhere else: a page's own colours (a chart's, a window's dots) stay.
        const exact = new Map<string, string>();
        for (const value of [from.page, from.ink, from.accent, from.surface, ...site.colours.map((c) => c.value)]) {
          const hex = value ? parseColour(value)?.hex : undefined;
          const next = hex ? remapColour(hex, from, to) : undefined;
          if (hex && next) exact.set(hex, next);
        }
        const near = (hex: string) => remapColour(hex, from, to);
        const known = (hex: string) => exact.get(hex);

        const bodyStack = `ui-sans-serif, system-ui, sans-serif`;
        const head = site.link?.how === 'import' ? site.link.page : site.link?.how === 'tags' ? site.link.pages[0] : undefined;
        for (let i = 0; i < site.stylesheets.length; i++) {
          let css = sheets[i]!;
          const coloured = recolour(css, i === main ? near : known, i === main);
          css = coloured.text;
          colours += coloured.count;
          if (font) {
            const swapped = swapFonts(css, font, ref.fonts.body);
            css = swapped.text;
            fonts += swapped.count;
          }
          if (i === main) {
            // No page head to load the fonts from (a Next.js layout): the stylesheet loads them, before anything else.
            if (!head) css = `${lookFontHrefs(ref).map((href) => `@import url("${href}");`).join('\n')}\n${css}`;
            // The mark a second call stops at: colours already moved must not move again.
            css += headingRule(ref, `"${ref.fonts.body}", ${bodyStack}`) || `\n/* New look: ${ref.name}. */\n`;
          }
          await put(site.stylesheets[i]!, css);
        }

        // Pages and components: the old look's own colours and the font named in quotes.
        const done = new Set(site.stylesheets);
        const left = new Map<string, number>();
        const files = await uiFiles(ws, site.folder);
        // The page head that loads the fonts, wherever it is (public/index.html in a Create React App).
        if (head && !files.includes(head)) files.push(head);
        for (const file of files) {
          if (done.has(file)) continue;
          const text = (await ws.readFile(ws.resolve(file)).catch(() => '')) ?? '';
          let next = recolour(text, known);
          colours += next.count;
          if (font) {
            const swapped = swapQuotedFont(next.text, font, ref.fonts.body);
            fonts += swapped.count;
            next = { text: swapped.text, count: next.count };
          }
          // Colours near the old look that are not its own (a lighter tint written once): listed for the model.
          for (const m of text.matchAll(/#[0-9a-fA-F]{6}\b/g)) {
            const hex = m[0].toLowerCase();
            if (!exact.has(hex) && near(hex)) left.set(hex, (left.get(hex) ?? 0) + 1);
          }
          let out = next.text;
          if (file === head) {
            if (!/fonts\.googleapis\.com|api\.fontshare\.com/.test(out) || !out.includes(ref.fonts.body.replace(/ /g, '+'))) {
              out = out.replace(/(\s*)<\/head>/i, (_m, space: string) => `\n    ${lookFontTags(ref)}${space}</head>`);
            }
            out = out.replace(/(<meta\b[^>]*name\s*=\s*["']theme-color["'][^>]*content\s*=\s*["'])([^"']+)(["'])/i, (m, a: string, value: string, b: string) => {
              const hex = parseColour(value)?.hex;
              return hex && hex === parseColour(from.page)?.hex ? `${a}${ref.palette.page}${b}` : m;
            });
          }
          await put(file, out);
        }

        const leftover = [...left].sort((a, b) => b[1] - a[1]).slice(0, 6);
        const why = whyLook(site.about ?? '', ref.id);
        return {
          content: [
            `New look applied: "${ref.name}" (${why}). ${colours} colour${colours === 1 ? '' : 's'} and ${fonts} font setting${fonts === 1 ? '' : 's'} moved in ${written.length} file${written.length === 1 ? '' : 's'}.`,
            `Colours: page ${from.page} → ${to.page}, text ${from.ink} → ${to.ink}, accent ${from.accent} → ${to.accent}${from.surface ? `, cards ${from.surface} → ${to.surface}` : ''}. Text on the accent: ${ref.palette.onAccent}.`,
            font ? `Fonts: ${font} → ${ref.fonts.body}${ref.fonts.heading !== ref.fonts.body ? `, headings in ${ref.fonts.heading}` : ''}, loaded ${head ? `in ${head}` : `at the top of ${site.stylesheets[main]}`}.` : `Fonts: ${ref.fonts.body}${ref.fonts.heading !== ref.fonts.body ? `, headings ${ref.fonts.heading}` : ''} loaded; set them where the site sets its font.`,
            ...(leftover.length ? [`Left as they were (close to the old look, not its own colours; change them if they belong to it): ${leftover.map(([hex, n]) => `${hex} (${n})`).join(', ')}.`] : []),
            '',
            `Next: restyle the pages toward the new design (its corners, shadows, spacing, hero and section layouts), one page at a time with small edits. Where text sits on the accent, use ${ref.palette.onAccent}. Do not call apply_look again.`,
          ].join('\n'),
          summary: `new look: ${ref.name}`,
          written,
        };
      },
    };
  },
};
