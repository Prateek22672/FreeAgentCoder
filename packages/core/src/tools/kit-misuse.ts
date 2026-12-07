import type { Workspace } from '../workspace/types';

/**
 * The design kit used the wrong way, which compiles and lints cleanly and then
 * looks broken. A real React portfolio wrote data-k-reveal and data-k-nav-panel
 * (the plain-HTML kit's attributes, which do nothing in React, so its phone
 * menu sat open over the hero), data-lucide icons with no lucide script (they
 * drew nothing), social icons as SVG strings (printed as code), and its own
 * .k-cta (which fought the kit's, and the main button became an orange dot).
 * Read after every write, so the model hears it while the file is fresh.
 */

/**
 * A whole-file rewrite of the section library's stylesheet or the kit: a landing page rewrote css/sections.css from 605
 * lines to 190, every section lost its rules, and the task spent 15 minutes and 884K tokens rewriting its way back.
 */
export function kitRewrite(shown: string, before: string): string | undefined {
  const head = before.slice(0, 200);
  if (!head.startsWith('/* The landing sections.') && !/^\/\*\s*\n?\s*\*?\s*Fyxable kit/.test(head)) return undefined;
  const lines = before.split('\n').length;
  return `Not written: ${shown} is the design kit's own file (${lines} lines), and every section's classes need its rules. Leave it whole. Put this site's colours, fonts and own rules in css/style.css, or change one rule with edit_file.`;
}

const PASS_ON = /^export type \* from ['"](?:\.\.\/)+server\/src\/shared\/api(?:\.js)?['"];?[ \t]*$/m;
/** Content refused once for dropping the line, per file: sent again unchanged, it is let through. */
const passOnRefused = new Set<string>();

/**
 * The full-stack starter's client/src/shared/api.ts passes every server type on in one line. A model rewrote it as a
 * list of names, which dropped the ones sign-in used, and spent 15 steps of builds and rewrites putting them back.
 */
export function passOnDropped(shown: string, before: string, after: string): string | undefined {
  if (!PASS_ON.test(before) || PASS_ON.test(after)) return undefined;
  const key = `${shown}\n${after}`;
  if (passOnRefused.has(key)) return undefined;
  passOnRefused.add(key);
  return `Not changed: ${shown} passes every type in server/src/shared/api.ts on to the client with its "export type * from" line, so a type added there can already be imported from here. Keep that line; add or change types in server/src/shared/api.ts only.`;
}

const STATIC_ATTRIBUTES =/\bdata-k-(?:reveal|stagger|lines|marquee|count|highlight|parallax|tilt|delay|nav[\w-]*|enquiry|frame)\b/g;
const LUCIDE_ATTRIBUTE = /\bdata-lucide=/;
const SVG_STRING = /\b(?:icon|svg|logo)\s*:\s*['"`]\s*<svg\b/i;
const KIT_CLASS = /(?:^|[\s,}])(\.k-[\w-]+)\s*(?=[{,:.\s[>])/gm;

async function exists(workspace: Workspace, file: string): Promise<boolean> {
  return (await workspace.stat(file).catch(() => null))?.type === 'file';
}

/** The project folder holding `file`: the nearest folder up with a package.json or an index.html, at most five up. */
async function projectOf(workspace: Workspace, file: string): Promise<string | undefined> {
  let dir = workspace.dirname(file);
  for (let i = 0; i < 6 && workspace.isInside(dir); i++) {
    if ((await exists(workspace, workspace.join(dir, 'package.json'))) || (await exists(workspace, workspace.join(dir, 'index.html')))) return dir;
    const parent = workspace.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return undefined;
}

async function reactKit(workspace: Workspace, root: string): Promise<boolean> {
  for (const name of ['motion.tsx', 'motion.jsx']) if (await exists(workspace, workspace.join(workspace.join(workspace.join(root, 'src'), 'kit'), name))) return true;
  return false;
}

async function anyKit(workspace: Workspace, root: string): Promise<boolean> {
  return (
    (await reactKit(workspace, root)) ||
    (await exists(workspace, workspace.join(workspace.join(root, 'css'), 'kit.css'))) ||
    (await exists(workspace, workspace.join(workspace.join(workspace.join(root, 'src'), 'kit'), 'kit.css')))
  );
}

/** What is wrong in one written file, or nothing. */
export async function kitMisuse(workspace: Workspace, file: string, source: string): Promise<string[]> {
  const root = await projectOf(workspace, file);
  if (!root) return [];
  const shown = workspace.relative(file);
  const notes: string[] = [];
  if (/\.(?:tsx|jsx)$/i.test(file) && (await reactKit(workspace, root))) {
    const attributes = [...new Set([...source.matchAll(STATIC_ATTRIBUTES)].map((m) => m[0]))];
    if (attributes.length) {
      notes.push(
        `${shown}: ${attributes.slice(0, 4).join(', ')} belong to the plain-HTML kit (js/kit.js); in this React project they do nothing (a hand-made phone menu stays open, reveals never run). Use the components in src/kit instead: <Reveal>, <Stagger>, <Lines>, <Marquee>, <CountUp>, <Frame>, <Timeline>, <EnquiryForm>, and <SiteNav> for the nav with its phone menu.`,
      );
    }
    if (LUCIDE_ATTRIBUTE.test(source)) {
      const index = (await workspace.readFile(workspace.join(root, 'index.html')).catch(() => '')) ?? '';
      if (!/lucide/i.test(index)) {
        notes.push(`${shown}: data-lucide icons need the lucide script, which this page does not load, so they draw nothing. Use small inline <svg> components (or lucide-react, once it is installed).`);
      }
    }
    if (SVG_STRING.test(source)) {
      notes.push(`${shown}: an icon kept as an SVG string shows as code when rendered with {…}. Make each icon a small component that returns the <svg> element.`);
    }
  }
  if (/\.(?:css|scss)$/i.test(file) && !/(?:^|[\\/])(?:kit[\\/]kit|css[\\/]kit)\.css$/i.test(file) && (await anyKit(workspace, root))) {
    const classes = [...new Set([...source.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(KIT_CLASS)].map((m) => m[1]!))];
    if (classes.length) {
      notes.push(
        `${shown}: ${classes.slice(0, 4).join(', ')} ${classes.length === 1 ? 'is a class' : 'are classes'} of the design kit. Styling ${classes.length === 1 ? 'it' : 'them'} here fights the kit's own rules (a real site's main button shrank to a dot): change the kit's look through its tokens (--bg, --ink, --accent, --on-accent, --line, --muted), and give your own classes other names.`,
      );
    }
  }
  return notes;
}

/** Notes for the files just written, or undefined when the kit is used as it should be. */
export async function kitNote(workspace: Workspace, paths: string[]): Promise<string | undefined> {
  const notes: string[] = [];
  for (const file of paths) {
    if (!/\.(?:tsx|jsx|css|scss)$/i.test(file) || /(?:^|[\\/])kit[\\/]/.test(file)) continue;
    const source = await workspace.readFile(file).catch(() => undefined);
    if (source) notes.push(...(await kitMisuse(workspace, file, source)));
  }
  return notes.length ? `Problem with the design kit:\n${notes.map((n) => `- ${n}`).join('\n')}` : undefined;
}
