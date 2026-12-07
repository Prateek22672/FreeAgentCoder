import { APP_KIT_TSX } from '../design/appKit';
import { APP_SECTIONS_TSX } from '../design/appSections';
import { APP_WIDGETS_TSX } from '../design/appWidgets';

/**
 * The app's kit, read as create_project wrote it: its parts and their props in a few lines, not 450. A pet salon's model
 * read ui.tsx, widgets.tsx and sections.tsx whole (about 1,200 lines) and sent them again with every later step, about
 * 2M of its 2.2M tokens (28 Nov). The code itself still comes back for a short range asked for by line number.
 */

const KITS: [RegExp, string][] = [
  [/[\\/]components[\\/]ui\.tsx$/i, APP_KIT_TSX],
  [/[\\/]components[\\/]widgets\.tsx$/i, APP_WIDGETS_TSX],
  [/[\\/]components[\\/]sections\.tsx$/i, APP_SECTIONS_TSX],
];

const normal = (text: string) => text.replace(/\r\n/g, '\n').trimEnd();

/** Whether this is one of the kit's files, unchanged. */
export function isKitFile(path: string, text: string): boolean {
  const kit = KITS.find(([re]) => re.test(path))?.[1];
  return kit !== undefined && normal(kit) === normal(text);
}

/** Each exported part with its props, one line each, the long type annotations kept short. */
export function kitParts(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const fn = /^export function (\w+)(?:<[^>]*>)?\((.*)\)(?::[^{]+)?\s*\{\s*$/.exec(line);
    if (fn) {
      const props = fn[2]!.length > 260 ? `${fn[2]!.slice(0, 257)}…` : fn[2]!;
      out.push(`- ${fn[1]}(${props})`);
      continue;
    }
    const alias = /^export const (\w+) = (\w+);/.exec(line);
    if (alias) out.push(`- ${alias[1]}: the same as ${alias[2]}`);
    const reexport = /^export \{([^}]+)\} from '\.\/(\w+)'/.exec(line);
    if (reexport) out.push(`- also from here (they are in ${reexport[2]}.tsx): ${reexport[1]!.trim()}`);
    const type = /^export type (\w+) =/.exec(line);
    if (type) out.push(`- type ${type[1]}`);
  }
  return out;
}

/** What a read of an unchanged kit file returns. */
export function kitCard(shown: string, text: string): string {
  const lines = text.split(/\r?\n/).length;
  return [
    `${shown} is the app's kit as create_project wrote it, unchanged (${lines} lines), so here are its parts and their props instead of the code:`,
    ...kitParts(text),
    '',
    `Use them as they are (import them from this file by a relative path); they carry the app's design. To change one, read just its lines with offset and limit (up to 80 lines), or grep for its name.`,
  ].join('\n');
}
