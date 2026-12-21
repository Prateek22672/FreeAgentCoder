import { FX_KIT } from '../design/kitFiles';
import { toolError, type Tool, type WrittenFile } from '../tools/types';
import { mix, parseColour, readSiteDesign, type SiteDesign } from '../util/siteDesign';
import { motionAdded } from '../util/styleKeep';
import { displayPath } from '../workspace/types';

/**
 * add_motion: a site that already exists gets smooth, premium motion in one step, and keeps its design (20 Dec 2026).
 * Asked to improve a finished site's UI, a model rewrote its stylesheet for its animations, renamed the class its
 * reveals waited for, and left the page worse after 7.7M tokens. Motion here is two files of ours, switched on by
 * attributes, in a layer of their own: nothing of the site's is rewritten, and taking the two lines out undoes it.
 */

type PageEffect = 'reveal' | 'smooth' | 'orbs' | 'progress';
const SWITCH: Record<PageEffect, string> = { reveal: 'data-fx-auto', smooth: 'data-fx-smooth', orbs: 'data-fx-orbs', progress: 'data-fx-progress' };
const SAID: Record<PageEffect, string> = {
  reveal: 'below the first screen, headings, text, pictures and cards rise in out of a soft blur as they scroll into view',
  smooth: 'smooth, eased wheel scrolling',
  orbs: 'soft light orbs drifting behind the page',
  progress: 'a thin reading-progress line at the top',
};
const DEFAULT: PageEffect[] = ['reveal', 'smooth'];
const KIT_MARK = 'fx/fx.js';


/** The kit's colours, taken from the site's own: its accent for the progress line, its tints for the orbs and the glass. */
function siteColours(design: SiteDesign): string {
  // A black-and-white site leads with black (or white): its text colour, never the kit's own rust (21 Dec, a new look
  // in black pills got a rust scroll line).
  const named = design.colours.find((c) => /accent|primary|brand|cta/i.test(c.name))?.value;
  const accent = design.accent ?? parseColour(named ?? '')?.hex ?? design.ink ?? (design.dark ? '#f4f4f5' : '#111111');
  const second =
    design.colours
      .map((c) => parseColour(c.value)?.hex)
      .filter((hex): hex is string => !!hex && hex !== accent)
      .map((hex) => ({ hex, rgb: parseColour(hex)!.rgb }))
      .sort((a, b) => Math.max(...b.rgb) - Math.min(...b.rgb) - (Math.max(...a.rgb) - Math.min(...a.rgb)))[0]?.hex ?? accent;
  const vars = design.dark
    ? {
        '--fx-accent': accent,
        '--fx-orb-1': mix(accent, '#000000', 0.1),
        '--fx-orb-2': mix(accent, '#000000', 0.35),
        '--fx-orb-3': mix(second, '#000000', 0.2),
        '--fx-orb-4': mix(accent, '#ffffff', 0.2),
        '--fx-orb-opacity': '0.32',
        '--fx-glass': 'rgba(255, 255, 255, 0.06)',
        '--fx-glass-edge': 'rgba(255, 255, 255, 0.14)',
        '--fx-glow': 'rgba(255, 255, 255, 0.16)',
      }
    : {
        '--fx-accent': accent,
        '--fx-orb-1': mix(accent, '#ffffff', 0.55),
        '--fx-orb-2': mix(accent, '#ffffff', 0.75),
        '--fx-orb-3': mix(second, '#ffffff', 0.6),
        '--fx-orb-4': mix(accent, '#ffffff', 0.45),
      };
  const from = design.stylesheets[0] ? ` (read from ${design.stylesheets[0]})` : '';
  return `\n/* This site's own colours${from}. Change them here, or set any --fx-* value in the site's own :root. */\n@layer fx {\n    :root {\n${Object.entries(vars)
    .map(([k, v]) => `        ${k}: ${v};`)
    .join('\n')}\n    }\n}\n`;
}

/** The <html> tag with the page-wide switches added (as JSX attributes in a Next.js layout). */
function switched(text: string, effects: PageEffect[], jsx: boolean): string {
  return text.replace(/<html\b[^>]*>/i, (tag) => {
    let out = tag;
    for (const effect of effects) {
      const name = SWITCH[effect];
      if (new RegExp(`\\s${name}(?=[\\s=/>])`).test(out)) continue;
      out = out.replace(/\s*\/?>$/, (end) => ` ${name}${jsx ? '=""' : ''}${end.trim() === '/>' ? ' />' : '>'}`);
    }
    return out;
  });
}

/** `lines` after the last import of a script (or at its top), in the script's own quotes and semicolons. */
function afterImports(text: string, lines: string): string {
  const imports = [...text.matchAll(/^import\s[^\n]*$/gm)];
  const doubles = imports.filter((m) => /"[^"]*"\s*;?\s*$/.test(m[0])).length;
  if (doubles > imports.length / 2) lines = lines.replace(/'/g, '"');
  if (imports.length && imports.every((m) => !/;\s*$/.test(m[0]))) lines = lines.replace(/;$/gm, '');
  const last = imports[imports.length - 1];
  if (!last) return `${lines}\n${text}`;
  const at = last.index + last[0].length;
  return `${text.slice(0, at)}\n${lines}${text.slice(at)}`;
}

const dirOf = (file: string) => file.split('/').slice(0, -1).join('/');
const join = (...parts: string[]) => parts.filter(Boolean).join('/');

export const addMotionTool: Tool<{ folder?: string; page?: PageEffect[] }> = {
  name: 'add_motion',
  description:
    "Give a site that already exists smooth, premium motion in one step, keeping its design: parts rise in out of a soft blur as they scroll into view, wheel scrolling glides, and (when asked) soft light orbs drift behind the page; colours follow the site's own. Writes two small files and links them; nothing of the site is rewritten. Then put data-fx attributes (tilt, glow, magnetic, stagger, count, float, glass) on the elements that should move. Use it instead of writing keyframes or scroll code.",
  parameters: {
    type: 'object',
    properties: {
      folder: { type: 'string', description: "The site's folder, when it is not the workspace itself" },
      page: {
        type: 'array',
        items: { type: 'string', enum: ['reveal', 'smooth', 'orbs', 'progress'] },
        description: 'Page-wide effects to switch on (default reveal and smooth). orbs: lights behind the page; progress: a reading line at the top.',
      },
    },
  },
  kind: 'write',
  label: () => 'Add motion to the site',
  async prepare(args, ctx) {
    const ws = ctx.workspace;
    const design = await readSiteDesign(ws, args.folder || undefined).catch(() => undefined);
    if (!design) return toolError('Not added: add_motion is for a web site or app (React, Vue, Svelte, Next.js or plain HTML pages), and none was found here. Pass its folder if it is one level down.');
    const link = design.link;
    if (!link) return toolError(`Not added: this ${design.kind} site starts its pages in a way add_motion does not change safely (SvelteKit, Nuxt, Astro or the pages router). Keep its motion as it is.`);
    if (link.how === 'next') {
      const layout = await ws.readFile(ws.resolve(link.entry)).catch(() => '');
      if (!/<body\b[^>]*>/.test(layout) || !/<html\b/.test(layout)) return toolError(`Not added: ${link.entry} has no <html> and <body> tags to switch the kit on from.`);
    }
    const asked = (Array.isArray(args.page) ? args.page : DEFAULT).filter((e): e is PageEffect => e in SWITCH);
    const notes: string[] = [];
    const effects = asked.filter((e) => {
      if (e === 'orbs' && design.orbs) {
        notes.push('This site already draws its own lights behind the page, so the kit\'s orbs stay off.');
        return false;
      }
      return true;
    });
    if (design.motion.some((m) => /\breveal\b/.test(m)) && effects.includes('reveal')) notes.push('Parts the site already reveals itself (.reveal) keep their own animation.');

    return {
      run: async () => {
        const written: WrittenFile[] = [];
        const put = async (file: string, content: string) => {
          const abs = ws.resolve(file);
          const was = await ws.readFile(abs).catch(() => null);
          if (was === content) return;
          ctx.checkpoints.record(abs, was);
          await ws.writeFile(abs, content);
          written.push({ path: displayPath(ws, abs), before: was, after: content });
        };
        const css = FX_KIT['fx.css']! + siteColours(design);
        // Ours, not the site's: its linter and type checks leave it alone.
        const js = `/* eslint-disable */\n// @ts-nocheck\n${FX_KIT['fx.js']!}`;
        let where: string;
        let switches: string;

        if (link.how === 'import') {
          const dir = join(dirOf(link.entry), 'fx');
          await put(join(dir, 'fx.css'), css);
          await put(join(dir, 'fx.js'), js);
          const entry = (await ws.readFile(ws.resolve(link.entry)).catch(() => '')) ?? '';
          if (!entry.includes(KIT_MARK)) await put(link.entry, afterImports(entry, "import './fx/fx.css';\nimport './fx/fx.js';"));
          if (link.page) {
            const page = await ws.readFile(ws.resolve(link.page)).catch(() => '');
            if (page) await put(link.page, switched(page, effects, false));
          }
          where = `${dir}/fx.css and fx.js, imported from ${link.entry}`;
          switches = link.page ? `the <html> tag in ${link.page}` : 'the <html> tag of the page';
        } else if (link.how === 'next') {
          const layout = (await ws.readFile(ws.resolve(link.entry)).catch(() => '')) ?? '';
          const dir = join(dirOf(link.entry), 'fx');
          const ts = /\.tsx$/.test(link.entry);
          await put(join(dir, 'fx.css'), css);
          await put(join(dir, 'fx.js'), js);
          await put(join(dir, ts ? 'Fx.tsx' : 'Fx.jsx'), "'use client';\nimport './fx.js';\n\n/** Switches the motion kit on in the browser (see fx.js for its attributes). */\nexport default function Fx() {\n  return null;\n}\n");
          let next = layout;
          if (!/from\s+['"]\.\/fx\/Fx['"]/.test(next)) {
            next = afterImports(next, "import './fx/fx.css';\nimport Fx from './fx/Fx';");
            next = next.replace(/<body\b[^>]*>/, (tag) => `${tag}\n        <Fx />`);
          }
          await put(link.entry, switched(next, effects, true));
          where = `${dir}/ (fx.css, fx.js and the Fx component in ${link.entry})`;
          switches = `the <html> tag in ${link.entry}`;
        } else {
          const dir = join(dirOf(link.pages[0] ?? ''), 'fx');
          await put(join(dir, 'fx.css'), css);
          await put(join(dir, 'fx.js'), js);
          for (const pagePath of link.pages) {
            let page = (await ws.readFile(ws.resolve(pagePath)).catch(() => '')) ?? '';
            if (!page) continue;
            if (!page.includes(KIT_MARK)) {
              const tags = '  <link rel="stylesheet" href="fx/fx.css">\n  <script src="fx/fx.js" defer></script>\n';
              page = /<\/head>/i.test(page) ? page.replace(/<\/head>/i, `${tags}</head>`) : `${tags}${page}`;
            }
            await put(pagePath, switched(page, effects, false));
          }
          where = `${dir}/fx.css and fx.js, linked from ${link.pages.length === 1 ? link.pages[0] : `its ${link.pages.length} pages`}`;
          switches = 'the <html> tag of each page';
        }
        motionAdded(ws.root);

        const on = effects.length ? effects.map((e) => SAID[e]).join('; ') : 'nothing page-wide yet';
        return {
          content: [
            `Motion added: ${where}. Switched on for every page: ${on}.${design.accent ? ` Colours follow the site (${design.accent}).` : ''}`,
            ...notes,
            '',
            'Now make the parts that matter move, with attributes only (no keyframes, no scroll code):',
            '- data-fx="tilt glow" on cards, screenshots and pictures that should feel alive',
            '- data-fx="magnetic" on the main call-to-action button',
            '- data-fx="stagger" on a grid or list: its children rise in one after another',
            '- data-fx="reveal" on a part that should rise in on its own; data-fx-skip on one that must never move',
            '- data-fx="count" on a figure that counts up ("12,400+"); "float" on a small decorative badge; "glass" on a panel over a picture or the orbs',
            `Page-wide switches go on ${switches}: data-fx-auto (reveal), data-fx-smooth, data-fx-orbs, data-fx-progress. Speed, distance and blur are --fx-dur, --fx-rise and --fx-blur in fx.css. Do not edit fx.js.`,
          ].join('\n'),
          summary: `motion added: ${effects.join(', ') || 'kit only'}`,
          written,
        };
      },
    };
  },
};
